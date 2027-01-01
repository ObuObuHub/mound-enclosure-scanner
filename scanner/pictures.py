"""What people see: the coloured relief of the scanned ground, laid over the map, and its heights, for the views in 3D."""
import base64
import functools
import io
import zlib

import numpy as np
from PIL import Image
from pyproj import CRS, Transformer

from .relief import CELL, fill

STEREO70, WGS84, MERCATOR = 3844, 4326, 3857


class Plane:
    """A grid in metres that terrain is read and measured in: the ways from it to the globe and to the web map, and back."""

    def __init__(self, system):
        way = functools.partial(Transformer.from_crs, always_xy=True)
        self.to_wgs, self.from_wgs = way(system, WGS84), way(WGS84, system)             # east, north -> lon, lat
        self.to_mercator, self.from_mercator = way(system, MERCATOR), way(MERCATOR, system)


ROMANIA = Plane(STEREO70)
to_wgs, from_wgs = ROMANIA.to_wgs, ROMANIA.from_wgs
_mercator_to_wgs = Transformer.from_crs(MERCATOR, WGS84, always_xy=True)


def plane(middle=None):
    """Stereo 70. For a terrain model abroad, where that would stretch lengths and turn the north, the same kind of projection around its
    own middle (latitude, longitude); its numbers are far from those of Romania. stereo.js has both for the page."""
    return _around(*middle) if middle else ROMANIA


@functools.lru_cache(16)
def _around(lat, lon):
    return Plane(CRS(f"+proj=sterea +lat_0={lat} +lon_0={lon} +k=1 +x_0=5000000 +y_0=5000000 +datum=WGS84 +units=m +no_defs +type=crs"))

BESIDE = 260    # m of heights kept around the scanned ground, for views of places near its border
AROUND = 150    # m of relief drawn around it: the map cuts them off, the small picture of a place shows them


def coloured(z):
    """Heights in cells of 2 m -> the relief as the second network sees it: what rises above the ground around is orange, what lies below
    it blue, and the light comes from the north-west."""
    t = _flat(z - np.median(z), 3)
    above, wide = t - _flat(t, 31), np.pad(t, 1, mode="edge")
    east, south = (wide[1:-1, 2:] - wide[1:-1, :-2]) / 2, (wide[2:, 1:-1] - wide[:-2, 1:-1]) / 2
    c = np.clip(above / (np.sqrt(_flat(above * above, 63) + 0.03 ** 2) * 2.2), -1, 1)
    light = np.clip(0.62 + (east + south) * 0.504 / (np.sqrt(_flat(east * east + south * south, 63) + 0.03 ** 2) * 2.2), 0.15, 1)
    up, down = np.clip(c, 0, 1), np.clip(-c, 0, 1)
    return np.stack([np.clip((200 * (1 - up - down) + a * up + b * down) * light * 1.25, 0, 255) for a, b in ((235, 80), (110, 120), (70, 215))], 2)


def _flat(a, k):
    """Mean over k x k cells; the border goes on outwards."""
    for _ in range(2):
        s = np.pad(np.pad(a, ((k // 2, k // 2), (0, 0)), mode="edge").cumsum(0, dtype=np.float64), ((1, 0), (0, 0)))
        a = ((s[k:] - s[:-k]) / k).astype(np.float32).T
    return a


def overlay(area, settled=lambda z, west, north: z, plane=ROMANIA):
    """The relief of a piece as a picture that fits the map (WebP, transparent where nothing was measured), and its bounds.
    `settled` may put heights back in their place for the picture, given the western and northern edge of them all.

    Web maps use another projection than the terrain, turned by about one degree here, so every pixel is looked up."""
    a, b, c, d = area.box
    west, south, east, north = a - AROUND, b - AROUND, c + AROUND, d + AROUND
    ring = np.array([(e, n) for e in (west, (west + east) / 2, east) for n in (south, (south + north) / 2, north)], float)
    x, y = plane.to_mercator.transform(*ring.T)
    left, right, bottom, top = x.min() - 10, x.max() + 10, y.min() - 10, y.max() + 10
    pixel = CELL * (right - left) / (east - west)
    size = max(2, round((right - left) / pixel)), max(2, round((top - bottom) / pixel))
    k = 33                                       # exact positions on a coarse net, linear between its knots
    e, n = plane.from_mercator.transform(*np.meshgrid(np.linspace(left, right, k), np.linspace(top, bottom, k)))
    spread = lambda a: np.asarray(Image.fromarray(a.astype(np.float32)).transform(
        size, Image.AFFINE, ((k - 1) / size[0], 0, 0.5, 0, (k - 1) / size[1], 0.5), Image.BILINEAR))
    more = BESIDE - AROUND                       # the colours of a point depend on the ground some 100 m around it
    rows, cols = area.part(west - more, south - more, east + more, north + more)
    z = area.z[rows, cols]
    col, row = spread(e - west + more) / CELL - 0.5, spread(north + more - n) / CELL - 0.5
    j, i = np.clip(np.floor(col).astype(int), 0, z.shape[1] - 2), np.clip(np.floor(row).astype(int), 0, z.shape[0] - 2)
    u, v, tint = (col - j)[..., None], (row - i)[..., None], coloured(settled(fill(z), west - more, north + more))
    picture = (tint[i, j] * (1 - u) + tint[i, j + 1] * u) * (1 - v) + (tint[i + 1, j] * (1 - u) + tint[i + 1, j + 1] * u) * v
    metres = lambda a: a * CELL + 1 - more
    inside = (metres(col) >= 0) & (metres(col) < east - west) & (metres(row) >= 0) & (metres(row) < north - south)
    alpha = np.where(inside & np.isfinite(z)[np.rint(row).astype(int).clip(0, z.shape[0] - 1), np.rint(col).astype(int).clip(0, z.shape[1] - 1)], 255, 0)
    out = io.BytesIO()
    Image.fromarray(np.dstack([picture, alpha]).round().clip(0, 255).astype(np.uint8), "RGBA").save(out, "WEBP", quality=74, alpha_quality=60, method=3)
    (w, s), (e, n) = _mercator_to_wgs.transform(left, bottom), _mercator_to_wgs.transform(right, top)
    return out.getvalue(), [[round(s, 7), round(w, 7)], [round(n, 7), round(e, 7)]]


def heights(area):
    """Heights of a piece and BESIDE m around it, packed: (bytes, what is needed to read them).

    Each height is written in steps of 1 cm as its difference from what its three neighbours to the north and west foretell, the low bytes
    first, then the high ones; at the end one bit a cell, 1 where nothing was measured and the height is only filled in."""
    west, south, east, north = area.box
    rows, cols = area.part(west - BESIDE, south - BESIDE, east + BESIDE, north + BESIDE)
    z = area.z[rows, cols]
    gap, z = np.isnan(z), fill(z)
    low, step = float(z.min()), max(0.01, float(np.ptp(z)) / 65000)
    v = np.rint((z - low) / step).astype(np.int64)
    d = np.diff(np.diff(v, axis=0, prepend=0), axis=1, prepend=0).astype(np.int16).astype(np.int32)
    d = (d << 1 ^ d >> 31).astype(np.uint16)
    content = (d & 255).astype(np.uint8).tobytes() + (d >> 8).astype(np.uint8).tobytes() + np.packbits(gap).tobytes()
    return zlib.compress(content, 6), {"west": west - BESIDE, "north": north + BESIDE, "rows": z.shape[0], "cols": z.shape[1], "beside": BESIDE, "cell": CELL, "low": round(low, 3), "step": step}


def projection(box, plane=ROMANIA, theirs=None):
    """Stereo 70, or the plane of a terrain model abroad, <-> Web Mercator within some tens of km, as polynomials of the third degree for the
    page, exact to some centimetres; and the way from there to the system of the user's files, where `theirs` gives it."""
    west, south, east, north = box
    reach = max(east - west, north - south) / 2 + 1000
    e0, n0 = (west + east) / 2, (south + north) / 2
    e, n = (a.ravel() for a in np.meshgrid(np.linspace(e0 - reach, e0 + reach, 9), np.linspace(n0 - reach, n0 + reach, 9)))
    x, y = plane.to_mercator.transform(e, n)
    x0, y0 = plane.to_mercator.transform(e0, n0)

    def fit(u, v, to):
        terms = np.stack([u ** i * v ** j for i in range(4) for j in range(4 - i)], 1)
        return [np.linalg.lstsq(terms, a, rcond=None)[0].tolist() for a in to]
    s = 1e4                                      # both sides in units of 10 km around the middle
    out = {"middle": [e0, n0, x0, y0], "there": fit((e - e0) / s, (n - n0) / s, (x - x0, y - y0)), "back": fit((x - x0) / s, (y - y0) / s, (e - e0, n - n0))}
    if theirs:
        (u, v), (u0, v0) = theirs(e, n), theirs(e0, n0)
        out["theirs"] = {"middle": [u0, v0], "there": fit((e - e0) / s, (n - n0) / s, (u - u0, v - v0))}
    return out


def outline(west, south, east, north, plane=ROMANIA):
    """Corners of a rectangle as [lat, lon], with points along the sides."""
    side = np.linspace(0, 1, 5)[:-1]
    e = np.r_[west + (east - west) * side, east + 0 * side, east - (east - west) * side, west + 0 * side]
    n = np.r_[south + 0 * side, south + (north - south) * side, north + 0 * side, north - (north - south) * side]
    lon, lat = plane.to_wgs.transform(e, n)
    return [[round(a, 6), round(b, 6)] for a, b in zip(lat, lon)]


def rings(borders, plane=ROMANIA):
    """Closed lines as [lat, lon]."""
    return [[[round(a, 5), round(b, 5)] for b, a in zip(*plane.to_wgs.transform(*np.asarray(r, float).T))] for r in borders]


def text(content):
    return base64.b64encode(content).decode()
