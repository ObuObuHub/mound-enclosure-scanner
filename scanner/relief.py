"""Terrain of an area in cells of 2 m, put together from tiles. Rows run from north to south."""
import numpy as np

CELL = 2                    # m


class Area:
    """Heights of the rectangle west-east x south-north (m, Stereo 70, even numbers) with a margin around it, so that places near its edge
    are judged like all others; NaN where nothing was measured."""

    def __init__(self, tiles, west, south, east, north, margin):
        self.box = west, south, east, north
        self.x0, self.y1 = west - margin, north + margin
        self.z = np.full(((north - south + 2 * margin) // CELL, (east - west + 2 * margin) // CELL), np.nan, np.float32)
        for (n, e), tile in tiles.items():
            _paste(self.z, tile, (self.y1 - (n + 1) * 1000) // CELL, (e * 1000 - self.x0) // CELL, len(tile))
        self.layer = np.full(self.z.shape, -1, np.int8)         # the picture layer each cell comes from (see shaded.py); -1 = heights

    def around(self, west, south, east, north, margin):
        """A rectangle inside this area, with less of the ground around it."""
        out = self.cut(*self.part(west - margin, south - margin, east + margin, north + margin))
        out.box = west, south, east, north
        return out

    def cut(self, rows, cols):
        """These rows and columns; what is written there is written here."""
        out = object.__new__(Area)
        out.x0, out.y1, out.z, out.layer = self.x0 + cols.start * CELL, self.y1 - rows.start * CELL, self.z[rows, cols], self.layer[rows, cols]
        out.box = out.extent
        return out

    @property
    def extent(self):
        """The rectangle with its margin."""
        h, w = self.z.shape
        return self.x0, self.y1 - h * CELL, self.x0 + w * CELL, self.y1

    @staticmethod
    def tiles_needed(west, south, east, north, margin):
        """Keys (north km, east km) of the tiles that touch the rectangle and its margin."""
        return [(n, e) for n in range((south - margin) // 1000, (north + margin - 1) // 1000 + 1)
                for e in range((west - margin) // 1000, (east + margin - 1) // 1000 + 1)]

    def beyond(self, published):
        """Cells that lie outside the published heights: square kilometres that have none, and the empty part of the tiles next to them.
        Other gaps, such as lakes, stay gaps."""
        h, w = self.z.shape
        rows, cols = (h + 9) // 10, (w + 9) // 10                    # in blocks of 20 m
        gap = np.pad(np.isnan(self.z), ((0, 10 * rows - h), (0, 10 * cols - w)), constant_values=True).reshape(rows, 10, cols, 10).mean((1, 3)) > 0.5
        out, (west, south, east, north) = np.zeros((rows, cols), bool), self.extent
        for n in range(south // 1000, (north - 1) // 1000 + 1):
            for e in range(west // 1000, (east - 1) // 1000 + 1):
                if not all(published(n + a, e + b) for a in (0, -1, 1) for b in (0, -1, 1)):
                    _paste(out, True, (self.y1 - (n + 1) * 1000) // 20, (e * 1000 - self.x0) // 20, 50)
        out &= gap
        while True:                                                  # from there on, through everything empty
            wider = _spread(out) & gap
            if (wider == out).all():
                break
            out = wider
        return np.repeat(np.repeat(_spread(out), 10, 0), 10, 1)[:h, :w] & np.isnan(self.z)

    def beside(self, cells, reach=400):
        """Rows and columns of the rectangle that holds these cells and `reach` m around them."""
        r, ends = reach // CELL, ((np.flatnonzero(cells.any(axis)), cells.shape[1 - axis]) for axis in (1, 0))
        return tuple(slice(max(k[0] // 10 * 10 - r, 0), min(k[-1] // 10 * 10 + 10 + r, size)) for k, size in ends)

    def complete(self, z, layer, beyond):
        """Take the relief worked back from pictures where no heights are published. Along the border the pictures are raised or lowered to meet
        the heights, so that no step shows between them."""
        new = beyond & np.isnan(self.z) & np.isfinite(z)
        both = np.isfinite(self.z) & np.isfinite(z)
        if new.any() and both.any():
            z = z + box_mean(box_mean(fill(np.where(both, self.z - z, np.nan)), 12), 12)
        self.z[new], self.layer[new] = z[new], layer[new]

    def part(self, west, south, east, north):
        """Rows and columns of a rectangle of even metres."""
        return slice((self.y1 - north) // CELL, (self.y1 - south) // CELL), slice((west - self.x0) // CELL, (east - self.x0) // CELL)

    def window(self, e, n, half):
        """The square reaching `half` cells to each side of the point (e, n); NaN outside the area."""
        return _cut(self.z, round((self.y1 - n) / CELL) - half, round((e - self.x0) / CELL) - half, 2 * half)

    def fine(self, e, n, half):
        """The square reaching `half` m to each side of the point, in cells of 1 m."""
        row, col, size = round(self.y1 - n) - half, round(e - self.x0) - half, half + 3
        z = _enlarged(_cut(self.z, row // 2 - 1, col // 2 - 1, size))
        return z[row % 2 + 2:row % 2 + 2 + 2 * half, col % 2 + 2:col % 2 + 2 + 2 * half]

    def between(self):
        """Cells of 2 m whose middles are the corners of the usual ones, each worked out from the 4 x 4 around it; beside a gap, at the edge and
        where the relief comes from pictures, the mean of the four nearest that were measured."""
        corners = lambda grid: [grid[a:len(grid) - 1 + a, b:grid.shape[1] - 1 + b] for a in (0, 1) for b in (0, 1)]
        near = np.stack(corners(self.z))
        known = np.isfinite(near)
        mean = np.where(known, near, 0).sum(0) / np.where(known.any(0), known.sum(0), np.nan)
        fine = _halfway(_halfway(self.z).T).T
        return np.where(np.isfinite(fine) & (np.maximum.reduce(corners(self.layer)) < 0), fine, mean).astype(np.float32)

    def source(self, west, south, east, north):
        """Number of the picture layer most of a rectangle was read from; -1 for heights."""
        return int(np.bincount(self.layer[self.part(west, south, east, north)].ravel() + 1).argmax()) - 1


def _spread(m):
    """The marked cells and their eight neighbours."""
    m = np.pad(m, 1)
    m = m[:, :-2] | m[:, 1:-1] | m[:, 2:]
    return m[:-2] | m[1:-1] | m[2:]


def _paste(grid, tile, top, left, size):
    r0, r1, c0, c1 = max(0, top), min(grid.shape[0], top + size), max(0, left), min(grid.shape[1], left + size)
    if r1 > r0 and c1 > c0:
        grid[r0:r1, c0:c1] = tile if np.isscalar(tile) else tile[r0 - top:r1 - top, c0 - left:c1 - left]


def _cut(grid, row, col, size):
    """A square of a grid; NaN outside it."""
    if row >= 0 and col >= 0 and row + size <= grid.shape[0] and col + size <= grid.shape[1]:
        return grid[row:row + size, col:col + size]
    out = np.full((size, size), np.nan, np.float32)
    r0, r1, c0, c1 = max(0, row), min(grid.shape[0], row + size), max(0, col), min(grid.shape[1], col + size)
    if r1 > r0 and c1 > c0:
        out[r0 - row:r1 - row, c0 - col:c1 - col] = grid[r0:r1, c0:c1]
    return out


def _halfway(z):
    """Values halfway between neighbouring rows, from the two rows on each side; between the outermost two, their mean."""
    out = (z[:-1] + z[1:]) / 2
    out[1:-1] += (z[1:-2] + z[2:-1] - z[:-3] - z[3:]) / 16
    return out


def _enlarged(z):
    """Cells of 2 m -> cells of 1 m, a quarter of the way to the neighbour."""
    z = np.pad(z, 1, mode="edge")
    for _ in range(2):
        near, far = np.repeat(z[1:-1], 2, 0), np.empty((2 * (len(z) - 2), z.shape[1]), np.float32)
        far[::2], far[1::2] = z[:-2], z[2:]
        z = np.where(np.isfinite(far), 0.75 * near + 0.25 * far, near).T
    return z.astype(np.float32)


def squares(grid, size, rows, cols):
    """The squares of a grid that begin at these rows and columns."""
    return np.stack([grid[r:r + size, c:c + size] for r, c in zip(rows, cols)])


def box_mean(a, r):
    """Mean over (2r + 1)^2 cells; at the border, over the cells that exist."""
    h, w = a.shape
    base = float(a.flat[0])                      # sums are taken around a reference height, so they stay exact
    s = np.zeros((h + 1, w + 1))
    s[1:, 1:] = (a.astype(np.float64) - base).cumsum(0).cumsum(1)
    y, x = np.arange(h), np.arange(w)
    y0, y1, x0, x1 = np.maximum(y - r, 0), np.minimum(y + r + 1, h), np.maximum(x - r, 0), np.minimum(x + r + 1, w)
    total = s[y1][:, x1] - s[y0][:, x1] - s[y1][:, x0] + s[y0][:, x0]
    return (total / ((y1 - y0)[:, None] * (x1 - x0)[None, :]) + base).astype(np.float32)


def fill(z):
    """Fill the gaps with the mean of ever wider surroundings, so that no false step appears at their edge."""
    ok = np.isfinite(z)
    if ok.all():
        return z
    if not ok.any():
        return np.zeros_like(z)
    base, out, left = float(np.median(z[ok])), np.where(ok, z, 0).astype(np.float32), ~ok
    a, b = np.where(ok, z - base, 0).astype(np.float32), ok.astype(np.float32)
    for r in (3, 8, 20, 60, 150):
        share = box_mean(b, r)
        new = left & (share > 0.02)
        out[new] = box_mean(a, r)[new] / share[new] + base
        left &= ~new
    out[left] = base
    return out
