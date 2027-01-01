"""Terrain of the rest of Romania, beyond the tiles of LAKI III: heights where LAKI II was flown, elsewhere relief worked back from shaded
pictures.

The heights of LAKI II (Arad, Bihor, Hunedoara, part of Alba) come from Mapterhorn, a public web map of elevation. For the other counties
no heights can be downloaded. RO-LiDAR GeoQuickView (A. Hegyi, arXiv:2606.08876) shows the terrain models that ANCPI has published for the
whole country as relief lit from the north-west. How bright a spot is tells how much the ground there leans towards the light, so shapes up
to some 300 m across can be worked back from the pictures. The lay of the land beyond that comes from a public elevation model with 30 m
cells (AWS Terrain Tiles).
"""
import collections
import functools
import json
import math
import os
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image

from .steps import follow

CELL = 2                    # m
REACH = 400                 # m of picture read around a rectangle; what lies farther does not change its relief
BLOCK = 1024                # cells worked back at a time
SMOOTH = 120                # m: shapes are taken from the picture up to about 2.5 times as wide, the rest from the elevation model
STEEPEST = -0.6, 0.45       # slopes away from and towards the light beyond which the pictures are black or white
AT_ONCE = 6                 # requests at a time: the pictures are one person's voluntary work

PICTURES = "https://tiles.arcgis.com/tiles/{}/arcgis/rest/services/{}/MapServer/tile/{}/{}/{}"
LISTED = 128                # tiles a side: the map tells square by square of this size which pictures it has
ELEVATION = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{}/{}/{}.png"
_LAKI2, _ANCPI = "Q2Kmg0bQDn3rySgn", "wCvLzGFkz06gCfBg"
EDGE = 20037508.342789244   # m: half the width of the Web Mercator map

# lidar: resolution in m of the terrain model shown ("1+5": 1 m, in places 5 m); flat: brightness of level ground;
# gain: brightness for a slope of 1 towards the light; box: west, south, east, north in degrees
Layer = collections.namedtuple("Layer", "lidar owner name zoom flat gain box")
LAYERS = (                  # the finest first; each fills what the ones before it leave empty
    Layer("1", _LAKI2, "AR", 16, 146.3, 209, (20.67, 45.86, 22.77, 46.70)),
    Layer("1", _LAKI2, "BH", 16, 146.3, 209, (21.37, 46.36, 22.83, 47.61)),
    Layer("1", _LAKI2, "HD", 16, 146.3, 209, (22.32, 45.23, 23.60, 46.37)),
    Layer("1", _LAKI2, "AB", 16, 146.3, 209, (22.66, 45.44, 23.82, 46.59)),
    Layer("1+5", _ANCPI, "1m", 16, 162, 180, (20.27, 44.04, 29.10, 48.60)),
    Layer("2+5", _ANCPI, "Ro2m", 16, 160, 300, (21.75, 43.41, 29.27, 47.80)),
    Layer("3", _LAKI2, "Banat_3_5_H_tif", 16, 146.3, 209, (20.03, 44.29, 23.06, 46.42)),
    Layer("5", _ANCPI, "Ro5m", 15, 160, 345, (19.63, 43.37, 30.37, 48.16)),
)
HEIGHTS = "0.5"             # LAKI III and LAKI II, whose heights are read
LIDAR = "0.5", "1", "1+5"   # airborne LiDAR; "1+5": the surveys of the river basins (ANCPI, sources of the national terrain model)
LAKI2 = "https://tiles.mapterhorn.com/{}/{}/{}.webp"        # heights as colours, 512 pixels a side; at level 15, 1.65 m a pixel, in steps of 6 cm
_HERE = os.path.dirname(os.path.abspath(__file__))


@functools.lru_cache(1)
def zones():
    """Resolution of the terrain model over the country, for the map: one outline for each, in degrees."""
    with open(os.path.join(_HERE, "resolution.geojson")) as f:
        return json.load(f)


@functools.lru_cache(1)
def _strips():
    with open(os.path.join(_HERE, "strips.json")) as f:
        return {(n, e) for n0, e0, n1, e1 in json.load(f) for n in range(n0, n1 + 1) for e in range(e0, e1 + 1)}


def bare(n, e):
    """Is this square kilometre one of those that LAKI III was published without? They are straight strips, 900 m wide, across the
    survey and squares along its border."""
    return (n, e) in _strips()


@functools.lru_cache(1)
def west():
    """The squares of the web map (level 15) that lie wholly inside LAKI II: row -> runs of columns, for the page as well."""
    with open(os.path.join(_HERE, "west.json")) as f:
        return json.load(f)


def flown(row, col):
    """Does this square of the web map (level 15) lie wholly inside LAKI II?"""
    return any(a <= col <= b for a, b in west().get(str(row), ()))


def settled(z, west, north):
    """Heights in cells of 2 m, those of LAKI II each brought back to where it was measured: for pictures, without the lines of that survey.

    On their way from the survey's grid (1 m, UTM zone 34) to that of Stereo 70 the heights went to the nearest point. They stand up to half a
    metre from their place, and where the nearest point changes, every 20 m, all slopes show a line. Both grids are known; how strong the
    lines are and where they begin differs between parts of the survey and is read from the ground, about every km (as in detail.js)."""
    from . import pictures
    (h, w), k, side = z.shape, 33, 2 * EDGE / 2 ** 15
    e, n = np.meshgrid(np.linspace(west, west + w * CELL, k), np.linspace(north, north - h * CELL, k))
    if not any(flown(int((EDGE - y) // side), int((x + EDGE) // side)) for x, y in zip(*(a.flat for a in pictures.ROMANIA.to_mercator.transform(e, n)))):
        return z
    from pyproj import Transformer
    near, out = lambda a: pictures._flat(a, 3), z.copy()
    slopes = lambda a: [(a[1:-1, 2:] - a[1:-1, :-2]) / 2 / CELL, (a[:-2, 1:-1] - a[2:, 1:-1]) / 2 / CELL]
    stands = z - near(z)
    stands, smooth = stands - near(stands), near(z)
    parts = [np.array_split(np.arange(size), max(1, round(size / 500))) for size in (h, w)]
    shape, seen = _line()
    further = [a - b for a, b in zip(Transformer.from_crs(pictures.STEREO70, 32634, always_xy=True).transform(e, n), (e, n))]
    for off, broad, fine in zip(further, slopes(np.pad(near(smooth), 1, mode="edge")), slopes(np.pad(smooth, 1, mode="edge"))):
        at = np.asarray(Image.fromarray((off - off[0, 0]).astype(np.float32)).transform(
            (w, h), Image.AFFINE, ((k - 1) / w, 0, 0.5, 0, (k - 1) / h, 0.5), Image.BILINEAR)) + off[0, 0] % 1
        for r in parts[0]:
            for c in parts[1]:
                here = slice(r[0], r[-1] + 1), slice(c[0], c[-1] + 1)
                s, b, a = stands[here], broad[here], at[here] % 1
                ok = np.abs(s) < 0.5
                place = (a[ok] * 50).astype(int) % 50
                like = seen @ np.bincount(place, (s * b)[ok], 50)
                strong = np.maximum(like, 0) / np.maximum(seen ** 2 @ np.bincount(place, (b * b)[ok], 50), 1e-9)
                begins = int((like * strong).argmax())
                out[here] -= min(1, strong[begins]) * shape[((a - begins / 50) % 1 * 200).astype(int) % 200] * fine[here]
    return out


@functools.lru_cache(1)
def _line():
    """By how much heights in cells of 2 m stand beside their place along the 20 m between two lines, in 200 steps (m), and what stands out of
    the ground around because of it, in 50 steps, for each of 50 places where the 20 m may begin."""
    def wide(a, cells):
        r = 10 * cells
        return np.convolve(np.r_[a[-r:], a, a[:r]], np.ones(2 * r + 1) / (2 * r + 1), "valid")
    shape = wide(wide(0.5 - (np.arange(200) + 0.5) / 200, 1), 1)
    seen = shape - wide(shape, 3)
    seen = (seen - wide(seen, 3))[2::4]
    return shape, np.array([np.roll(seen, k) for k in range(50)])


def zone(lat, lon):
    """Resolution of the terrain model at a point; None outside Romania."""
    from .record import within
    for f in reversed(zones()["features"]):              # the strips without heights lie over the zone of LAKI III
        if sum(within(np.array(ring), lon, lat) for part in f["geometry"]["coordinates"] for ring in part) % 2:
            return f["properties"]["lidar"]
    return None


class Pictures:
    """The relief of a rectangle from the pictures; what was downloaded is kept in a folder."""

    def __init__(self, cache):
        self.cache = cache

    def relief(self, *box):
        return follow(self.steps(*box), self.fetch)

    def steps(self, west, south, east, north, report=lambda share: None):
        """Of a rectangle in Stereo 70 (even metres), in cells of 2 m from north to south: heights, slope towards the light, and
        the number of the layer each cell comes from. Without a picture: NaN, NaN and -1. The pictures are asked for with `yield`."""
        box = west - REACH, south - REACH, east + REACH, north + REACH
        lean, layer = yield from self._lean(*box, report)
        r = REACH // CELL
        inner = slice(r, -r), slice(r, -r)
        if not np.isfinite(lean[inner]).any():
            return np.full_like(lean[inner], np.nan), lean[inner], layer[inner]
        z = _shapes(np.nan_to_num(lean)) + (yield from self._land(west, south, east, north))
        return np.where(np.isfinite(lean[inner]), z, np.nan).astype(np.float32), lean[inner], layer[inner]

    def heights(self, west, south, east, north):
        """Heights of a rectangle in cells of 2 m where LAKI II has them; NaN elsewhere."""
        z = yield from self._sampled(LAKI2.format(15, "{x}", "{y}"), "laki2", 15, _elevation, west, south, east, north, CELL, 512, flown)
        return z.astype(np.float32)

    # ── slope towards the light ──────────────────────────────────────────────────────────────────────────────────
    def _lean(self, west, south, east, north, report=lambda share: None):
        shape = (north - south) // CELL, (east - west) // CELL
        lean, layer = np.full(shape, np.nan, np.float32), np.full(shape, -1, np.int8)
        (w, e), (s, n) = _degrees([west, west, east, east], [south, north, south, north])
        for i, y in enumerate(LAYERS):
            left = np.isnan(lean)
            if not left.any():
                break
            if y.box[0] > e or y.box[2] < w or y.box[1] > n or y.box[3] < s:
                continue
            rows, cols = np.flatnonzero(left.any(1)), np.flatnonzero(left.any(0))
            r0, r1, c0, c1 = rows[0], rows[-1] + 1, cols[0], cols[-1] + 1
            grey = yield from self._sampled(PICTURES.format(y.owner, y.name, y.zoom, "{y}", "{x}"), y.name, y.zoom, _grey,
                                            west + c0 * CELL, north - r1 * CELL, west + c1 * CELL, north - r0 * CELL, CELL)
            grey -= y.flat
            grey /= y.gain
            np.clip(grey, *STEEPEST, out=grey)
            use = left[r0:r1, c0:c1] & np.isfinite(grey)
            lean[r0:r1, c0:c1][use], layer[r0:r1, c0:c1][use] = grey[use], i
            report(np.isfinite(lean).mean())
        return lean, layer

    # ── the lay of the land ──────────────────────────────────────────────────────────────────────────────────────
    def _land(self, west, south, east, north, cell=20):
        """The elevation model without its small shapes, brought to cells of 2 m."""
        far = 3 * SMOOTH // cell * cell + cell
        z = yield from self._sampled(ELEVATION.format("{z}", "{x}", "{y}").replace("{z}", "13"), "elevation", 13, _elevation,
                                     west - far, south - far, east + far + cell, north + far + cell, cell)
        z = z.astype(np.float64)
        if np.isnan(z).any():
            z = np.where(np.isnan(z), np.nanmean(z), z)
        r = far // cell
        k = np.exp(-0.5 * (np.arange(-r, r + 1) * cell / SMOOTH) ** 2)
        k /= k.sum()
        for _ in range(2):
            z = np.apply_along_axis(np.convolve, 0, z, k, "valid").T
        size = (east - west) // CELL, (north - south) // CELL
        base, k = z.mean(), CELL / cell
        # the first row of the grid is half a cell below its northern edge, `cell` further north than the rectangle
        return base + np.asarray(Image.fromarray((z - base).astype(np.float32)).transform(
            size, Image.AFFINE, (k, 0, 0, 0, k, 1), Image.BILINEAR))

    # ── web maps ─────────────────────────────────────────────────────────────────────────────────────────────────
    def _sampled(self, address, name, zoom, read, west, south, east, north, cell, side=256, there=lambda row, col: True):
        """A web map, its squares `side` pixels wide, brought to cells of `cell` m in Stereo 70, between its four nearest pixels."""
        from . import pictures
        h, w, knots = round((north - south) / cell), round((east - west) / cell), 33
        e, n = np.meshgrid(np.linspace(west, east, knots), np.linspace(north, south, knots))
        x, y = pictures.ROMANIA.to_mercator.transform(e, n)
        pixel = 2 * EDGE / side / 2 ** zoom
        col, row = (x + EDGE) / pixel, (EDGE - y) / pixel
        i0, i1, j0, j1 = (int(v) // side for v in (col.min() - 1, col.max() + 1, row.min() - 1, row.max() + 1))
        places = [(j, i) for j in range(j0, j1 + 1) for i in range(i0, i1 + 1) if there(j, i)]
        if "/tile/" in address:
            for top in range(j0 // LISTED * LISTED, j1 + 1, LISTED):
                for left in range(i0 // LISTED * LISTED, i1 + 1, LISTED):
                    j, i = max(j0, top), max(i0, left)
                    size = min(i1 + 1, left + LISTED) - i, min(j1 + 1, top + LISTED) - j
                    listing = yield "listing", address.split("/tile/")[0] + "/tilemap/{}/{}/{}/{}/{}?f=json".format(zoom, j, i, *size), name
                    places = _there(places, listing, j, i, *size)
        if not places:
            return np.full((h, w), np.nan)
        parts = yield "pictures", address, name, zoom, places, read
        whole = np.full((side * (j1 - j0 + 1), side * (i1 - i0 + 1)), np.nan, np.float32)
        for j, i in reversed(places):
            part = parts.pop()
            if part is not None:
                whole[side * (j - j0):side * (j - j0 + 1), side * (i - i0):side * (i - i0 + 1)] = part
        spread = lambda a: np.asarray(Image.fromarray(a.astype(np.float32)).transform(
            (w, h), Image.AFFINE, ((knots - 1) / w, 0, 0.5, 0, (knots - 1) / h, 0.5), Image.BILINEAR))
        cs, rs, out = spread(col - side * i0), spread(row - side * j0), np.empty((h, w))
        for top in range(0, h, 256):                         # strip by strip: a phone has little memory
            strip = slice(top, top + 256)
            c, r = cs[strip] - 0.5, rs[strip] - 0.5
            j, i = np.clip(np.floor(r).astype(np.int32), 0, len(whole) - 2), np.clip(np.floor(c).astype(np.int32), 0, whole.shape[1] - 2)
            v, u = r - j, c - i
            out[strip] = (whole[j, i] * (1 - v) + whole[j + 1, i] * v) * (1 - u) + (whole[j, i + 1] * (1 - v) + whole[j + 1, i + 1] * v) * u
        return out

    def fetch(self, asked, *about):
        return self._listing(*about) if asked == "listing" else self._pictures(*about)

    def _listing(self, address, name):
        """What a web map says of a square of it: where it has pictures. None if it does not say."""
        from .tiles import DownloadError, fetch
        path = os.path.join(self.cache, name, address.split("/tilemap/")[1].split("?")[0].replace("/", "_") + ".json")
        os.makedirs(os.path.dirname(path), exist_ok=True)
        try:
            if os.path.exists(path) or fetch(address, path, tries=2):
                with open(path) as f:
                    return json.load(f)
        except (DownloadError, ValueError):
            pass
        return None

    def _pictures(self, address, name, zoom, places, read):
        """The pictures at these places of a web map; None where the map has nothing."""
        with ThreadPoolExecutor(AT_ONCE) as threads:
            jobs = [threads.submit(self._tile, address, name, zoom, *p, read) for p in places]
            try:
                return [job.result() for job in jobs]
            except Exception:
                threads.shutdown(cancel_futures=True)        # one could not be fetched: the rest are not asked for in vain
                raise

    def _tile(self, address, name, zoom, row, col, read):
        from .tiles import fetch
        path = os.path.join(self.cache, name, f"{zoom}_{row}_{col}")
        if not os.path.exists(path):
            os.makedirs(os.path.dirname(path), exist_ok=True)
            if not fetch(address.format(y=row, x=col), path, tries=5):
                open(path, "wb").close()                 # the map has nothing here; remembered, so that it is not asked again
        if not os.path.getsize(path):
            return None
        try:
            with Image.open(path) as picture:
                return read(picture)
        except OSError:                                  # damaged: the next run fetches it again
            os.remove(path)
            raise


def _there(places, listing, top, left, width, height):
    """The places without those where the map says that it has no picture."""
    listing = listing or {}
    if listing.get("error", {}).get("code") == 422:                   # none in the whole square
        nothing = {(j, i) for j in range(top, top + height) for i in range(left, left + width)}
    elif "data" in listing:
        at = listing["location"]
        nothing = {(at["top"] + k // at["width"], at["left"] + k % at["width"]) for k, there in enumerate(listing["data"]) if not there}
    else:
        nothing = ()
    return [p for p in places if p not in nothing]


def _grey(picture):
    a = np.asarray(picture.convert("RGBA")).astype(np.float32)
    return np.where(a[..., 3] > 250, a[..., :3].mean(2), np.nan)


def _elevation(picture):
    a = np.asarray(picture.convert("RGB")).astype(np.float32)
    return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768


def _degrees(e, n):
    from . import pictures
    lon, lat = pictures.to_wgs.transform(e, n)
    return (min(lon), max(lon)), (min(lat), max(lat))


@functools.lru_cache(1)
def _filter(noise=1.5):
    """The heights that a slope at one point stands for in the ground around it, up to REACH m away; as the Fourier transform of a BLOCK.

    Across the light the picture says nothing: there the heights follow from the other directions, held back where the slope is only noise.
    (How much to hold back was set on 170 km2 of the Jijia Hills, where the relief is known.)"""
    kx, ky = np.fft.rfftfreq(BLOCK, CELL)[None], -np.fft.fftfreq(BLOCK, CELL)[:, None]
    k, along = np.hypot(kx, ky), math.sqrt(0.5) * (ky - kx)     # the light comes from the north-west
    small = 1 - np.exp(-2 * (math.pi * SMOOTH * k) ** 2)        # the wider shapes are left to the elevation model
    around = np.fft.irfft2(1j * along * small / (2 * np.pi * (along ** 2 + noise * k ** 3 + 1e-11)), s=(BLOCK, BLOCK))
    x = np.fft.fftfreq(BLOCK, 1 / BLOCK) * CELL
    fade = np.clip(2 * np.hypot(x, x[:, None]) / REACH - 1, 0, 1)                                       # from half way on
    return np.fft.rfft2(around * np.cos(fade * math.pi / 2) ** 2)


def _shapes(lean):
    """Heights whose slope towards the light is the given one, without the outer REACH m. What lies farther away does not change them, so the
    same ground has the same heights however it is cut."""
    r = REACH // CELL
    out, step = np.empty((lean.shape[0] - 2 * r, lean.shape[1] - 2 * r), np.float32), BLOCK - 2 * r
    for top in range(0, out.shape[0], step):                    # block by block: a phone has little memory
        for left in range(0, out.shape[1], step):
            part = out[top:top + step, left:left + step]
            d = np.fft.rfft2(lean[top:top + BLOCK, left:left + BLOCK].astype(np.float64), s=(BLOCK, BLOCK))
            part[:] = np.fft.irfft2(d * _filter(), s=(BLOCK, BLOCK))[r:r + part.shape[0], r:r + part.shape[1]]
    return out
