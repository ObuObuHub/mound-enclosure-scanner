"""A terrain model of the user's own: any grid that GDAL reads, in any coordinate system, cut into the tiles of the scanner."""
import json
import math
import os
import zipfile
import zlib

import numpy as np
from pyproj import CRS, Transformer

from . import pictures, record
from .tiles import CELLS, coarser

GRIDS = (".tif", ".tiff", ".asc", ".img", ".vrt")
COARSEST = 5.5                  # m; between cells that wide the heights are interpolated
MOST = 400                      # km2 at a time
KNOTS = np.linspace(0, 1000, 21)


class TerrainError(ValueError):
    """A file the scanner cannot use, and why: one of the problems that words.js puts into words."""

    def __init__(self, problem, **about):
        super().__init__(" ".join([problem, *(f"{k}={v}" for k, v in about.items())]))
        self.problem, self.about = problem, about


def opened(path):
    import rasterio
    return rasterio.open(path)


class Grid:
    """One file: its heights and the way to its cells."""

    def __init__(self, path, name):
        import rasterio
        self.name = name
        try:
            self.file = opened(path)
            crs = self.file.crs and CRS.from_wkt(self.file.crs.to_wkt())
        except (rasterio.errors.RasterioError, ValueError) as e:
            raise TerrainError("unreadable", file=name) from e
        f, self.guessed = self.file, False
        if crs is None:                             # an ASCII grid does not name its system: within these numbers it is Stereo 70
            w, s, e, n = f.bounds
            if not (100_000 < w < e < 900_000 and 200_000 < s < n < 800_000):
                raise TerrainError("crs", file=name)
            crs, self.guessed = CRS.from_epsg(pictures.STEREO70), True
        self.crs = crs.sub_crs_list[0] if crs.is_compound else crs
        unit = self.crs.axis_info[0].unit_name
        if unit not in ("metre", "degree"):
            raise TerrainError("units", file=name, unit=unit)
        if f.count != 1 or np.dtype(f.dtypes[0]).kind != "f" and f.scales[0] == 1:
            raise TerrainError("whole", file=name)
        self.stereo70 = _stereo70(self.crs)

    def lay(self, plane):
        """The way between the cells and the plane that the terrain is scanned in, and how wide the cells are there."""
        # both Romanian definitions of Stereo 70 are the same grid, though by way of WGS 84 one of them lands 130 m away
        steps = [] if self.stereo70 and plane is pictures.ROMANIA else [plane.to_wgs, Transformer.from_crs(pictures.WGS84, self.crs, always_xy=True)]
        self._there, self._back = steps, [Transformer.from_crs(self.crs, pictures.WGS84, always_xy=True), plane.from_wgs] if steps else []
        f, c, r = self.file, self.file.width / 2, self.file.height / 2
        x, y = self.to_plane(*(f.transform * (np.array([c, c + 1, c]), np.array([r, r, r + 1]))))
        if not np.isfinite(x + y).all():
            raise TerrainError("crs", file=self.name)
        self.cell = math.sqrt(abs((x[1] - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (y[1] - y[0])))
        if self.cell > COARSEST:
            raise TerrainError("coarse", file=self.name, cell=round(self.cell, 1))

    def to_plane(self, x, y):
        for step in self._back:
            x, y = step.transform(x, y)
        return np.asarray(x), np.asarray(y)

    def from_plane(self, e, n):
        for step in self._there:
            e, n = step.transform(e, n)
        return np.asarray(e), np.asarray(n)

    def _edge(self, steps=9):
        """Points along the edge of the file, in its own numbers."""
        t = np.linspace(0, 1, steps)[:-1]
        c, r = np.r_[t, t * 0 + 1, 1 - t, t * 0] * self.file.width, np.r_[t * 0, t, t * 0 + 1, 1 - t] * self.file.height
        return self.file.transform * (c, r)

    def border(self):
        """Outline of the file in the plane, as a closed line of points."""
        return np.c_[self.to_plane(*self._edge())]

    def around(self):
        """The same outline in longitude and latitude."""
        lon, lat = Transformer.from_crs(self.crs, pictures.WGS84, always_xy=True).transform(*self._edge())
        if not np.isfinite(lon + lat).all():
            raise TerrainError("crs", file=self.name)
        return lon, lat

    def square(self, kn, ke, cells=CELLS):
        """Heights of one square kilometre in cells of 2 m, between the four nearest of the file; None if it has none here."""
        import rasterio
        from rasterio.windows import Window
        f, k = self.file, max(1, round(1000 / cells / self.cell))
        e, n = np.meshgrid(ke * 1000 + KNOTS, kn * 1000 + 1000 - KNOTS)
        col, row = ~f.transform * self.from_plane(e, n)
        c0, r0 = (max(0, int(math.floor(v.min())) - 2 * k) for v in (col, row))
        c1, r1 = (min(most, int(math.ceil(v.max())) + 2 * k) for v, most in ((col, f.width), (row, f.height)))
        if c1 - c0 < k or r1 - r0 < k:
            return None
        try:
            z = f.read(1, window=Window(c0, r0, c1 - c0, r1 - r0), masked=True)
        except (rasterio.errors.RasterioError, zlib.error) as e:
            raise TerrainError("unreadable", file=self.name) from e
        z = z.astype(np.float32).filled(np.nan) * f.scales[0] + f.offsets[0]
        z[(z < -500) | (z > 9000)] = np.nan          # a mark for "nothing here" that the file does not name
        if not np.isfinite(z).any():
            return None
        if k > 1:
            z = coarser(z[:len(z) // k * k, :z.shape[1] // k * k], k)
        middle = (np.arange(cells) + 0.5) * 20 / cells
        i, part = middle.astype(int), middle % 1
        u, v = (((_between(knots, i, part) - first) / k - 0.5) for knots, first in ((col, c0), (row, r0)))
        j, i, total, weight = np.floor(u + 1e-3).astype(int), np.floor(v + 1e-3).astype(int), np.zeros((cells, cells), np.float32), np.zeros((cells, cells), np.float32)
        u, v = np.clip(u - j, 0, 1).astype(np.float32), np.clip(v - i, 0, 1).astype(np.float32)
        for di, down in ((0, 1 - v), (1, v)):
            for dj, right in ((0, 1 - u), (1, u)):
                w = down * right
                if w.max() < 2e-3:                   # cells that lie exactly on those of the file
                    continue
                a, b = i + di, j + dj
                here = (a >= 0) & (a < z.shape[0]) & (b >= 0) & (b < z.shape[1])
                value = np.where(here, z[np.where(here, a, 0), np.where(here, b, 0)], np.nan)
                ok = np.isfinite(value)
                total += np.where(ok, value, 0) * w
                weight += ok * w
        return np.where(weight >= 0.5, total / np.maximum(weight, 1e-6), np.nan).astype(np.float32)


def _between(knots, i, part):
    """The numbers known every 50 m, for every cell."""
    rows = knots[i] * (1 - part)[:, None] + knots[i + 1] * part[:, None]
    return rows[:, i] * (1 - part) + rows[:, i + 1] * part


def _stereo70(crs):
    step = crs.coordinate_operation
    known = {p.name: p.value for p in step.params} if step else {}
    return {"Latitude of natural origin": 46, "Longitude of natural origin": 25, "False easting": 500000, "False northing": 500000}.items() <= known.items()


def read(paths):
    """The grids in the files, laid on the plane they are scanned in, and the middle of that plane (None: Stereo 70)."""
    try:
        import rasterio  # noqa: F401
    except ImportError as e:
        raise TerrainError("library") from e
    grids = [Grid(*found) for path in paths for found in _inside(path)]
    if not grids:
        raise TerrainError("unreadable", file=os.path.basename(paths[0]) if paths else "?")
    middle = _middle(grids)
    for g in grids:
        g.lay(pictures.plane(middle))
    return grids, middle


def _middle(grids):
    """The middle of what lies wholly abroad: latitude, longitude; None for what is, at least in part, in Romania."""
    if any(g.stereo70 for g in grids):
        return None
    lon, lat = np.hstack([g.around() for g in grids])
    e, n = pictures.from_wgs.transform(lon, lat)
    if np.isfinite(e + n).all() and record.in_romania((e.min(), n.min(), e.max(), n.max())):
        return None
    lon = lon[0] + (lon - lon[0] + 180) % 360 - 180                     # also where the longitudes start again
    return round(float(lat.min() + lat.max()) / 2, 4), round((float(lon.min() + lon.max()) / 2 + 180) % 360 - 180, 4)


def cut(grids, middle, folder, report=lambda share: None):
    """Cut what was read into tiles in `folder`, together with own.json: the rectangle to scan, the km2 with heights, the borders, the
    coordinate system of the files and, abroad, the middle of the plane."""
    finest = min(g.cell for g in grids)
    borders, squares = [g.border() for g in grids], {}
    for g, line in zip(grids, borders):
        (w, s), (e, n) = np.floor(line.min(0) / 1000).astype(int), np.ceil(line.max(0) / 1000).astype(int)
        if (e - w) * (n - s) > 4 * MOST + 100:
            raise TerrainError("large", km2=round(float((np.ptp(line, 0) / 1000).prod())), most=MOST)
        for kn in range(s, n):
            for ke in range(w, e):
                squares.setdefault((kn, ke), []).append(g)
    os.makedirs(folder, exist_ok=True)
    measured = 0
    for done, ((kn, ke), here) in enumerate(sorted(squares.items())):
        whole = None
        for g in here:
            z = g.square(kn, ke)
            if z is not None:
                whole = z if whole is None else np.where(np.isnan(whole), z, whole)
        if whole is not None and np.isfinite(whole).any():
            measured += float(np.isfinite(whole).mean())
            if measured > MOST:
                raise TerrainError("larger", most=MOST)
            np.save(os.path.join(folder, f"{kn}_{ke}.npy"), whole)
        report((done + 1) / len(squares))
    if not measured:
        raise TerrainError("empty", file=grids[0].name)
    (w, s), (e, n) = np.vstack(borders).min(0), np.vstack(borders).max(0)
    first, more = os.path.splitext(grids[0].name)[0], len(grids) - 1
    about = {"name": f"{first} +{more}" if more else first, "box": [2 * math.floor(w / 2), 2 * math.floor(s / 2), 2 * math.ceil(e / 2), 2 * math.ceil(n / 2)],
             "km2": round(measured, 2), "cell": round(finest, 2), "crs": grids[0].crs.to_wkt(), "system": grids[0].crs.name, "guessed": any(g.guessed for g in grids),
             "outline": pictures.rings(borders, pictures.plane(middle)), **({"plane": middle} if middle else {})}
    with open(os.path.join(folder, "own.json"), "w", encoding="utf-8") as f:
        json.dump(about, f, ensure_ascii=False)
    return about


def _inside(path):
    """The grids of a file, as (path for GDAL, name): itself, or those in a .zip."""
    name = os.path.basename(path)
    if path.lower().endswith(".zip"):
        with zipfile.ZipFile(path) as z:
            return [(f"/vsizip/{path}/{n}", os.path.basename(n)) for n in z.namelist() if n.lower().endswith(GRIDS)]
    return [(path, name)] if name.lower().endswith(GRIDS) else []


def coordinates(about):
    """east, north as it was scanned -> coordinates in the system of the files; None where that is Stereo 70 itself, or latitude and longitude."""
    crs = CRS.from_wkt(about["crs"])
    if crs.is_geographic or _stereo70(crs):
        return None
    onward, plane = Transformer.from_crs(pictures.WGS84, crs, always_xy=True), pictures.plane(about.get("plane"))
    return lambda e, n: onward.transform(*plane.to_wgs.transform(e, n))


def stretched(about):
    """Was this terrain, which lies abroad, cut in Stereo 70, as the scanner did at first? Its lengths are wrong."""
    return not about.get("plane") and not _stereo70(CRS.from_wkt(about["crs"])) and not record.in_romania(about["box"])
