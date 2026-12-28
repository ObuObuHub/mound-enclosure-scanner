"""Terrain tiles: the national LiDAR model (LAKI III, 0.5 m), in squares of 1 km, brought to cells of 2 m.

A tile is an ASCII grid inside `<north km>_<east km>.zip`, in Stereo 70 (EPSG:3844), downloaded once from the project's public copy
and kept in cells of 2 m; or a .npy array of heights, as own.py writes them.
"""
import collections
import functools
import json
import os
import pickle
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor

import numpy as np

MIRROR = "https://github.com/ObuObuHub/tumulus-lidar-tiles/releases/download"
AGENT = {"User-Agent": "enclosure-scanner"}
CELLS = 500                 # to a kilometre


class DownloadError(RuntimeError):
    """It exists, but it could not be fetched."""


def coarser(grid, k):
    """Mean of each k x k cells, over those that were measured."""
    shape, ok = (grid.shape[0] // k, k, grid.shape[1] // k, k), np.isfinite(grid)
    count = ok.reshape(shape).sum((1, 3))
    total = np.where(ok, grid, 0).reshape(shape).sum((1, 3))
    return np.where(count > 0, total / np.maximum(count, 1), np.nan).astype(np.float32)


def heights(path):
    """Heights of a square kilometre in cells of 2 m; NaN = not measured."""
    if path.endswith(".npy"):
        grid = np.array(np.load(path, mmap_mode="r"), np.float32)
    else:
        with zipfile.ZipFile(path) as z:
            raw = z.read(next(n for n in z.namelist() if n.lower().endswith(".asc")))
        header, at = {}, 0
        while True:                              # the header ends at the first line that starts with a number
            end = raw.find(b"\n", at)
            word = raw[at:end if end > 0 else None].split()
            if len(word) != 2 or not word[0][:1].isalpha():
                break
            header[word[0].decode().lower()] = float(word[1].replace(b",", b"."))
            at = end + 1
        rows, cols = int(header["nrows"]), int(header["ncols"])
        grid = np.fromstring(raw[at:].replace(b",", b"."), sep=" ", dtype=np.float32)
        if grid.size < rows * cols:
            raise ValueError(f"{path}: {grid.size} heights for a grid of {rows} x {cols}")
        grid = grid[:rows * cols].reshape(rows, cols)
        grid[grid == header.get("nodata_value", -9999)] = np.nan
    k = min(grid.shape) // CELLS                 # some grids have one more row and column, shared with the neighbour
    if k not in (1, 2, 4, 8) or min(grid.shape) - k * CELLS > 9:
        raise ValueError(f"{path}: {grid.shape} cells to a kilometre")
    grid = grid[:k * CELLS, :k * CELLS]
    return coarser(grid, k) if k > 1 else grid


def fetch(url, path, tries=3):
    """Download to `path`, whole or not at all. False if the server says the file does not exist."""
    part = f"{path}.{os.getpid()}.{threading.get_ident()}.part"
    for attempt in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=60) as r, open(part, "wb") as f:
                size = r.headers.get("Content-Length")
                while block := r.read(1 << 20):
                    f.write(block)
            if size and os.path.getsize(part) != int(size):
                raise OSError("incomplete download")
            os.replace(part, path)
            return True
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return False
            problem = e
        except (OSError, socket.timeout) as e:
            problem = e
        if attempt < tries - 1:
            time.sleep(2 ** attempt)
    raise DownloadError(f"{url}: {problem}")


class Tiles:
    """Where the terrain comes from: a folder of tiles that is only read (`mine`), or the public copy, kept in `cache`."""

    def __init__(self, cache=None, mine=None):
        self.cache, self.mine = os.path.expanduser(cache or "~/.cache/enclosure-scanner"), mine
        self._index, self._lock, self._recent = None, threading.Lock(), collections.OrderedDict()
        os.makedirs(self.cache, exist_ok=True)

    @functools.cached_property
    def pictures(self):
        """The ground beyond the tiles, worked back from shaded pictures (see shaded.py)."""
        from .shaded import Pictures
        return None if self.mine else Pictures(os.path.join(self.cache, "pictures"))

    def index(self):
        """Tiles of the public copy: {'<n>_<e>': [release, id]}."""
        with self._lock:
            if self._index is None:
                path = os.path.join(self.cache, "index.json")
                old = os.path.exists(path)
                if not old or time.time() - os.path.getmtime(path) > 7 * 86400:
                    try:
                        fetch(f"{MIRROR}/index/index.json", path)
                    except DownloadError:
                        if not old:
                            raise
                with open(path) as f:
                    self._index = json.load(f)
            return self._index

    def exists(self, n, e):
        """Are there heights for this square kilometre?"""
        return os.path.exists(os.path.join(self.mine, f"{n}_{e}.npy")) if self.mine else f"{n}_{e}" in self.index()

    def _path(self, key):
        """The file of a tile, downloaded if needed."""
        name = "{}_{}".format(*key)
        if self.mine:
            return os.path.join(self.mine, name + ".npy")
        kept, packed = (os.path.join(self.cache, name + ext) for ext in (".npy", ".zip"))
        if os.path.exists(kept):
            return kept
        if not os.path.exists(packed) and not fetch(f"{MIRROR}/{self.index()[name][0]}/{name}.zip", packed):
            raise DownloadError(f"{name}: not in the public copy")
        return packed

    def answer(self, name, *about):
        """What reading the terrain asks for (see steps.py)."""
        return self.load(*about) if name == "tiles" else self.pictures.fetch(name, *about)

    def load(self, keys, progress=lambda share: None):
        """{(n, e): heights} of the tiles that exist, and the list of those that could not be fetched or read."""
        out, failed, paths = {}, [], {}
        want = [k for k in keys if k not in self._recent and self.exists(*k)]
        with ThreadPoolExecutor(8) as threads:
            jobs = {key: threads.submit(self._path, key) for key in want}
            for done, (key, job) in enumerate(jobs.items(), 1):
                try:
                    paths[key] = job.result()
                except DownloadError as e:
                    print(e, file=sys.stderr, flush=True)
                    failed.append(key)
                progress(done / len(want))
        for key, z in zip(paths, _read_all(list(paths.values()))):
            if z is None:                        # damaged: drop our own copy, so that the next run fetches it again
                failed.append(key)
                if not self.mine:
                    os.remove(paths[key])
                continue
            self._recent[key] = z
            if paths[key].endswith(".zip"):
                np.save(paths[key][:-4] + ".npy", z)
                os.remove(paths[key])
        for key in keys:
            if key in self._recent:
                out[key] = self._recent[key]
                self._recent.move_to_end(key)
        while len(self._recent) > 120:           # neighbouring pieces share their border tiles
            self._recent.popitem(last=False)
        return out, failed


def _read_all(paths):
    """Heights of these files, in the same order; None for a damaged one. Reading the text grids keeps Python busy, so many files are
    shared among separate processes, which run this file."""
    workers = min(5, os.cpu_count() or 1)
    if workers < 2 or sum(p.endswith(".zip") for p in paths) < 6:
        return [_or_none(p) for p in paths]

    def apart(part):
        return pickle.loads(subprocess.run([sys.executable, os.path.abspath(__file__)], input=pickle.dumps(part), stdout=subprocess.PIPE, check=True).stdout)

    out = [None] * len(paths)
    with ThreadPoolExecutor(workers) as threads:
        for k, part in enumerate(threads.map(apart, [paths[k::workers] for k in range(workers)])):
            out[k::workers] = part
    return out


def _or_none(path):
    try:
        return heights(path)
    except (ValueError, KeyError, OSError, StopIteration, zipfile.BadZipFile) as e:
        print(f"unreadable tile: {path}: {e}", file=sys.stderr, flush=True)
        return None


if __name__ == "__main__":
    pickle.dump([_or_none(p) for p in pickle.load(sys.stdin.buffer)], sys.stdout.buffer, protocol=5)
