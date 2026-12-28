"""The scanner behind the page in the browser: the same package, with everything it asks for answered by the worker (see steps.py)."""
import asyncio
import glob
import io
import json
import os
import struct
import traceback
import zipfile
import zlib

import numpy as np
from PIL import Image
from pyodide.ffi import create_proxy, to_js

from scanner import app, own, record, scan, shaded, tiles
from scanner.enclosures import Enclosures
from scanner.mounds import Mounds
from scanner.steps import follow_async

SCANS, HERE = "/scans", os.path.dirname(os.path.abspath(__file__))


class Answers:
    """Networks, terrain and the register, from the worker's side."""
    device = "browser"

    def __init__(self, page, ground):
        self.page, self.ground = page, ground

    async def __call__(self, name, *about):
        if self.page.writing.size:                  # what is ready is safe before the work goes on: the page may be left at any time
            await self.page.written()
        return await getattr(self, "_" + name, self._network)(name, *about)

    async def _network(self, name, x):
        numbers = create_proxy(np.ascontiguousarray(x, np.float32).ravel())
        try:
            return _array(await self.page.network(name, numbers, to_js(list(x.shape))))
        finally:
            numbers.destroy()

    async def _kept(self, _):
        pass

    async def _circles(self, _, z, report):
        report = create_proxy(report)
        try:
            return _array(await self.page.circles(to_js(z.ravel()), *z.shape, report))
        finally:
            report.destroy()

    async def _rest(self, _):
        self.page.rest()

    async def _pictures(self, _, address, name, zoom, places, read):
        got = await self._files([address.format(y=row, x=col) for row, col in places], shaded.AT_ONCE)
        return [content and read(Image.open(io.BytesIO(content))) for content in got]

    async def _listing(self, _, address, name):
        try:
            return json.loads((await self._files([address], 1))[0])
        except Exception:
            return None

    async def _register(self, _, address):
        try:
            return json.loads(await self.page.register(address))
        except Exception as e:
            raise record.RegisterError(str(e)) from e

    async def _tiles(self, _, keys, report):
        recent = self.ground._recent
        want = [k for k in keys if k not in recent and self.ground.exists(*k)]
        failed = []
        if self.ground.mine:
            recent.update({k: tiles.heights(self.ground._path(k)) for k in want})
        else:
            for key, content in zip(want, await self._files([self.ground.address(*k) for k in want], 8, report)):
                if content is None:
                    failed.append(key)
                else:
                    recent[key] = self.ground.unpacked(content)
        out = {key: recent[key] for key in keys if key in recent}
        for key in list(recent)[:-120]:
            del recent[key]
        return out, failed

    async def _files(self, addresses, most, report=None):
        if not addresses:
            return []
        report = report and create_proxy(report)
        try:
            return [bytes(content.to_py()) if content else None for content in await self.page.files(to_js(addresses), most, report)]
        except Exception as e:
            raise tiles.DownloadError(str(e)) from e
        finally:
            if report:
                report.destroy()


class Heights(tiles.Tiles):
    """LAKI III as the browser can read it (heights.json tells where): a square kilometre a file, in cells of 2 m and steps of 2 cm."""

    def __init__(self, about):
        super().__init__("/cache")
        self.about = about
        self._index = {(int(n), e): k for k, part in enumerate(about["parts"]) for n, rows in part["rows"].items() for a, b in rows for e in range(a, b + 1)}

    def exists(self, n, e):
        return (n, e) in self._index

    def address(self, n, e):
        return f"{self.about['parts'][self._index[n, e]]['address']}{n}_{e}.tile"

    def unpacked(self, content):
        """A height to start from, then a lossless picture: the differences between neighbouring heights, and where nothing was measured."""
        high, low, gap = np.moveaxis(np.asarray(Image.open(io.BytesIO(content[4:])).convert("RGB")).astype(np.int32), 2, 0)
        d = high << 8 | low
        z = np.frombuffer(content[:4], "<f4")[0] + (d >> 1 ^ -(d & 1)).cumsum(0).cumsum(1) * np.float32(self.about["step"])
        return np.where(gap > 0, np.nan, z).astype(np.float32)


class Unpacked:
    """A file of the user's own. The library that reads it here cannot unpack a GeoTIFF packed with Deflate, so its blocks are unpacked by hand."""

    def __init__(self, path):
        import rasterio
        self.path, self.file, self.blocks = path, rasterio.open(path), {}
        self.packed = self.file.driver == "GTiff" and self.file.tags(ns="IMAGE_STRUCTURE").get("COMPRESSION") == "DEFLATE"
        if self.packed:
            self.order, self.foretold = self._header()

    def __getattr__(self, name):
        return getattr(self.file, name)

    def read(self, band, window, masked):
        f = self.file
        if not self.packed:
            return f.read(band, window=window, masked=masked)
        (high, wide), r0, c0 = f.block_shapes[0], int(window.row_off), int(window.col_off)
        r1, c1 = r0 + int(window.height), c0 + int(window.width)
        empty = f.nodata if f.nodata is not None else 0
        out = np.full((r1 - r0, c1 - c0), empty, f.dtypes[0])
        for i in range(r0 // high, (r1 - 1) // high + 1):
            for j in range(c0 // wide, (c1 - 1) // wide + 1):
                b = self._block(i, j)
                if b is not None:
                    t, l = max(r0, i * high), max(c0, j * wide)
                    part = b[t - i * high:r1 - i * high, l - j * wide:c1 - j * wide]
                    out[t - r0:t - r0 + part.shape[0], l - c0:l - c0 + part.shape[1]] = part
        return np.ma.masked_where(out == empty if f.nodata is not None else np.zeros(out.shape, bool), out)

    def _header(self):
        """The order of the bytes, and how the numbers were foretold before they were packed (tag 317)."""
        head = self._bytes(0, 16)
        order = "<" if head[:2] == b"II" else ">"
        big = struct.unpack(order + "H", head[2:4])[0] == 43
        at = struct.unpack(order + ("Q" if big else "I"), head[8:16] if big else head[4:8])[0]
        first, size, value = (8, 20, 12) if big else (2, 12, 8)
        many = struct.unpack(order + ("Q" if big else "H"), self._bytes(at, first))[0]
        tags = self._bytes(at + first, many * size)
        return order, next((struct.unpack(order + "H", tags[k + value:k + value + 2])[0] for k in range(0, len(tags), size) if struct.unpack(order + "H", tags[k:k + 2])[0] == 317), 1)

    def _block(self, i, j):
        if (i, j) not in self.blocks:
            at, size = (self.file.get_tag_item(f"BLOCK_{what}_{j}_{i}", "TIFF", bidx=1) for what in ("OFFSET", "SIZE"))
            self.blocks[i, j] = self._numbers(self._bytes(int(at), int(size))) if at and size else None
            for old in list(self.blocks)[:-256]:
                del self.blocks[old]
        return self.blocks[i, j]

    def _bytes(self, at, size):
        archive, _, name = self.path.removeprefix("/vsizip/").partition(".zip/")
        if name:
            with zipfile.ZipFile(archive + ".zip") as z, z.open(name) as f:
                f.seek(at)
                return f.read(size)
        with open(self.path, "rb") as f:
            f.seek(at)
            return f.read(size)

    def _numbers(self, content):
        kind, wide, raw = np.dtype(self.file.dtypes[0]), self.file.block_shapes[0][1], np.frombuffer(zlib.decompress(content), np.uint8)
        rows = raw.size // (wide * kind.itemsize)
        raw = raw[:rows * wide * kind.itemsize]
        if self.foretold == 3:                  # differences between bytes, those of the same weight kept together, the heaviest first
            return raw.reshape(rows, -1).cumsum(1, dtype=np.uint8).reshape(rows, kind.itemsize, wide)[:, ::-1].transpose(0, 2, 1).copy().view(kind).reshape(rows, wide)
        if self.foretold == 2:                  # differences between neighbours, as whole numbers
            whole = f"u{kind.itemsize}"
            return raw.view(self.order + whole).astype(whole).reshape(rows, wide).cumsum(1, dtype=whole).view(kind)
        return raw.view(kind.newbyteorder(self.order)).astype(kind).reshape(rows, wide)


def _array(answer):
    return np.asarray(answer.data.to_py(), np.float32).reshape(answer.dims.to_py())


class _Told(dict):
    """How far the cutting of the user's terrain is, told to the page along the way."""

    def __init__(self, page):
        super().__init__()
        self.page = page

    def update(self, **more):
        super().update(**more)
        if "share" in more:
            self.page.cutting(more["share"])


class Scanner(app.App):
    """Answers the page as the scanner does on a computer. The browser keeps the scans; the user's own terrain stays only while the page is open."""
    page_side = None

    async def call(self, name, args, files=None):
        args = json.loads(args)
        id = args.get("id") or name == "start" and (args.get("own") or next(iter(self._asked(args["lat"], args["lon"], args["km"], args["beside"]) or ()), None))
        if id:
            await self.page_side.recall(id)
        if name == "cut":
            await self.page_side.open(files)
            told = _Told(self.page_side)
            self._cut("/brought", told)
            answer = told["answer"]
            if "id" in answer:
                self._note(os.path.join(self._terrain(answer["id"]), "own.json"))
        else:
            answer = self.answer(name, args)
        if name == "forget":
            await self.page_side.forget(id)
        return json.dumps(answer)

    def _note(self, path):
        with open(path, "rb") as f:
            self.page_side.keep(path, to_js(f.read()))

    def _run(self, id):
        mine = self.scans[id].mine
        if mine and not glob.glob(os.path.join(self._terrain(mine["id"]), "*.npy")):
            return {"error": "closed"}
        return super()._run(id)


def begin(page):
    mounds, enclosures, where = (json.load(open(os.path.join(HERE, name + ".json"))) for name in ("mounds", "enclosures", "heights"))
    running, write = [], scan.keep

    def keep(folder, name, content):
        write(folder, name, content)
        made._note(os.path.join(folder, name))

    def start(self):
        """One scan at a time: the one before is told to stop, and this one waits for it."""
        async def go(before):
            await asyncio.gather(*before, return_exceptions=True)
            try:
                await follow_async(self.work(), Answers(page, self.tiles))
            except Exception:
                traceback.print_exc()
        self._stop.clear()
        self.state = "running"
        self.thread = asyncio.ensure_future(go(list(running)))
        running[:] = [self.thread]
    finished = scan.Scan._scan

    def safe(self, piece):
        """What a piece holds is shown once it is safe in the browser."""
        result = yield from finished(self, piece)
        yield "kept",
        return result
    scan.Scan.start, scan.Scan._scan, scan.keep, own.opened, scan.PIECE = start, safe, keep, Unpacked, page.piece
    answer = Answers(page, None)
    made = Scanner({"mounds": Mounds(mounds, answer), "enclosures": Enclosures(enclosures, answer)}, "/cache", SCANS)
    made.tiles, made.page_side = Heights(where), page
    return made
