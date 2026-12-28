"""The search for earthwork enclosures: from heights in cells of 2 m to signals, places whose relief looks like one.

Two networks work one after the other. The first is small: it sees the ground as height above the surroundings and searches it
with cells of several sizes. The second, a ResNet18 that started from ordinary photographs, looks at every place the first one
proposes, in the coloured relief, twice as fine. Circular ditches are searched apart, by the curvature of the ground along the
radius, and judged by a third, very small network.

The search is written in steps (steps.py). The networks answer from PyTorch on a computer (networks.py), from ONNX Runtime in the browser
(browser/worker.js).
"""
import math

import numpy as np
from PIL import Image

from .steps import follow, turned

CELL = 2.0                      # m, cells of the heights given to the search
MARGIN = 1000                   # m of terrain needed around the searched ground
CELLS = 2.0, 3.0, 4.5, 6.75, 10.125     # m, cells the first network searches with
SHAPES = "ring", "semicircle", "promontory"
DITCH = "ditch"
SEE = 96                        # cells across that the first network sees
EDGE = 31                       # cells around them that its input is worked out from
STEP = 8                        # cells between two neighbouring windows
BLOCK = 128                     # windows across that are searched at a time
EFFORT = 0.38, 0.25, 0.19, 0.12, 0.06   # share of the first network's work that each size of cell takes
CLOSER, AROUND = 192, 47        # the same two for the second network
CUT = 336                       # cells cut out for the second network
UNIT = 0.005                    # m, heights cut out are rounded to this
RADII, WIDTHS, WAYS = 30 * 1.1 ** np.arange(23), (4.0, 8.0, 16.0), 24      # of the circles of ditch: m, m, directions
APART = 4                       # cells between two middles that are tried


def _in_cells(z, cell):
    """Heights in cells of 2 m -> cells of `cell` m, each the mean of what it covers."""
    if abs(cell - CELL) < 1e-6:
        return z
    h, w = z.shape
    return np.asarray(Image.fromarray(np.ascontiguousarray(z, np.float32)).resize((round(w * CELL / cell), round(h * CELL / cell)), Image.BILINEAR))


def _on_lines(shape, corner, apart):
    """The part of a grid whose borders lie on lines of the map `apart` m from each other, and how far its corner is from that of the grid."""
    if corner is None:
        return (slice(None), slice(None)), 0, 0
    (h, w), (east, north) = shape, corner
    right, down = -east % apart, north % apart
    size = lambda cells, off: max(0, (cells * 2 - off) // apart * apart // 2)
    return (slice(down // 2, down // 2 + size(h, down)), slice(right // 2, right // 2 + size(w, right))), right, down


def _share(marked, k, step):
    """Mean over k x k cells, every `step` cells."""
    s = np.zeros((marked.shape[0] + 1, marked.shape[1] + 1))
    s[1:, 1:] = marked.cumsum(0, dtype=np.float64).cumsum(1)
    s = s[:, k:] - s[:, :-k]
    return (s[k:] - s[:-k])[::step, ::step] / k ** 2


def _highest(a, axes, reach=2):
    """The largest value within `reach` cells along these axes."""
    for axis in axes:
        a = np.moveaxis(a, axis, 0)
        out = a.copy()
        for k in range(1, reach + 1):
            np.maximum(out[k:], a[:-k], out[k:])
            np.maximum(out[:-k], a[k:], out[:-k])
        a = np.moveaxis(out, 0, axis)
    return a


def _between(z, row, col):
    """Values between the cells of the last two axes of `z`; beyond the edge, those at the edge."""
    row, col = np.clip(row, 0, z.shape[-2] - 1), np.clip(col, 0, z.shape[-1] - 1)
    i, j = np.floor(row).astype(int), np.floor(col).astype(int)
    a, b = (row - i).astype(np.float32), (col - j).astype(np.float32)
    k, m = np.minimum(i + 1, z.shape[-2] - 1), np.minimum(j + 1, z.shape[-1] - 1)
    return z[..., i, j] * (1 - a) * (1 - b) + z[..., i, m] * (1 - a) * b + z[..., k, j] * a * (1 - b) + z[..., k, m] * a * b


class Enclosures:
    """The search and what it needs of the model besides the networks. Positions are in m from the north-western corner: x to the east, y to the south."""

    def __init__(self, about, answer=None):
        self.version, self.recipe, self.answer = about["version"], about["recipe"], answer
        self.control = {where: {kind: np.array(table) for kind, table in tables.items() if kind != "km2"} for where, tables in about["control"].items()}
        self.ground = {where: tables["km2"] for where, tables in about["control"].items()}      # km2 of ground without known sites on which false alarms were counted

    def scan(self, *ground, **about):
        return follow(self.steps(*ground, **about), self.answer)

    def steps(self, z, measured, corner=None, report=lambda share: None):
        """Heights without gaps in cells of 2 m, and which of them were measured -> signals [(x, y, radius in m, shape, score)]. The radius of a
        ditch is that of its circle; of the others, an eighth of the window in which the networks saw the place.

        `corner` is the position of the north-western corner on the map (east, north, whole even metres). With it the windows keep to fixed
        lines of the map, so a place is judged alike whatever the borders of the scan."""
        found = yield from self._propose(z, measured, corner, lambda share: report(0.65 * share))
        found = yield from self._look(z, found, lambda share: report(0.65 + 0.05 * share))
        ditches = yield from self._ditches(z, measured, corner, lambda share: report(0.7 + 0.3 * share))
        report(1.0)
        return [(x, y, SEE / 8 * cell, SHAPES[k], score) for k, places in enumerate(found) for x, y, cell, score in places] + ditches

    def rate(self, shape, score, where="romania"):
        """How often a signal at least this strong turns up on ordinary ground: signals to a km2 on ground without known sites, 1,120 km2 of
        Romania or, `where` = "elsewhere", 762 km2 of Wales and Brandenburg."""
        scores, rates = self.control[where][shape].T
        i = np.searchsorted(-scores, -score)                    # the tables run from the strongest signal down
        return 0.0 if i == 0 and score > scores[0] else float(rates[i]) if i < len(rates) else math.inf

    # ── the first network ────────────────────────────────────────────────────────────────────────────────────────
    def _propose(self, z, measured, corner, report):
        """For each shape the places above its floor, as [x, y, cell, score]."""
        found = [[], [], []]
        for step, cell in enumerate(CELLS):
            part, right, down = _on_lines(z.shape, corner, int(STEP * cell * (1 if STEP * cell % 2 == 0 else 2)))
            before = sum(EFFORT[:step])
            seen = yield from self._search(_in_cells(z[part], cell), _in_cells(measured[part].astype(np.float32), cell), cell, lambda share: report(before + EFFORT[step] * share))
            for k, places in enumerate(seen):
                found[k] += [(x + right, y + down, cell, score) for x, y, cell, score in places]
            report(before + EFFORT[step])
        out = []
        for places, floor in zip(found, self.recipe["floor"]):
            kept = []                                            # seen at several sizes or from several windows: only the best
            for x, y, cell, score in sorted(places, key=lambda p: -p[3]):
                if all(math.hypot(x - a, y - b) >= max(100, 12 * c) for a, b, c, _ in kept):
                    kept.append((x, y, cell, score))
            out.append([[round(x), round(y), cell, round(score, 3)] for x, y, cell, score in kept if round(score, 3) >= floor])
        return out

    def _search(self, z, measured, cell, report):
        h, w = z.shape
        if min(h, w) < SEE:
            return [], [], []
        ground, side = np.pad((z - np.median(z)).astype(np.float32), EDGE, mode="edge"), SEE + 2 * EDGE
        rows, cols = (h - SEE) // STEP + 1, (w - SEE) // STEP + 1
        score, blocks = np.empty((3, rows, cols), np.float32), [(a, b) for a in range(0, rows, BLOCK) for b in range(0, cols, BLOCK)]
        for n, (a, b) in enumerate(blocks, 1):
            high, wide = min(BLOCK, rows - a), min(BLOCK, cols - b)
            seen = yield "search", ground[None, None, STEP * a:STEP * (a + high - 1) + side, STEP * b:STEP * (b + wide - 1) + side]
            score[:, a:a + high, b:b + wide] = seen[0]
            report(n / len(blocks) / 3)
        score[:, _share(measured, SEE, STEP)[:rows, :cols] < 0.9] = -99
        most = max(6, int(4 * (rows * STEP * cell) * (cols * STEP * cell) / 1e6))
        peak = _highest(score, (1, 2))
        windows = {}
        for k in range(3):
            i, j = np.nonzero((score[k] == peak[k]) & (score[k] > -6))
            for n in np.argsort(-score[k][i, j], kind="stable")[:most]:
                windows.setdefault((int(i[n]), int(j[n])), set()).add(k)
        if not windows:
            return [], [], []
        order = sorted(windows)
        r, c = STEP * np.array([a for a, _ in order]), STEP * np.array([b for _, b in order])
        cut = lambda rr, cc: np.stack([ground[a:a + side, b:b + side] for a, b in zip(rr.tolist(), cc.tolist())])[:, None]
        best, br, bc = np.full((len(order), 3), -99.0), np.repeat(r[:, None], 3, 1), np.repeat(c[:, None], 3, 1)
        for n, (a, b) in enumerate([(0, 0), (-4, 0), (4, 0), (0, -4), (0, 4)]):     # the middle may lie between two windows
            rr, cc = np.clip(r + a, 0, h - SEE), np.clip(c + b, 0, w - SEE)
            v = yield from self._judge(cut(rr, cc), 1, lambda share: report(1 / 3 + 2 / 3 * (n + share) / 13))
            t = v > best
            best[t], br[t], bc[t] = v[t], np.repeat(rr[:, None], 3, 1)[t], np.repeat(cc[:, None], 3, 1)[t]
        spots = [sorted({(int(br[n, k]), int(bc[n, k])) for n, key in enumerate(order) if k in windows[key]}) for k in range(3)]
        every = sorted(set().union(*spots))
        v = yield from self._judge(cut(np.array([a for a, _ in every]), np.array([b for _, b in every])), 8, lambda share: report(1 / 3 + 2 / 3 * (5 + 8 * share) / 13))
        v = dict(zip(every, v))
        return [[((b + SEE // 2) * cell, (a + SEE // 2) * cell, cell, float(v[a, b][k])) for a, b in spots[k]] for k in range(3)]

    def _judge(self, windows, turns, report):
        """Mean answer of the first network in 1 or 8 positions of each window."""
        out = []
        for i in range(0, len(windows), 192):
            part, total = windows[i:i + 192], 0.0
            for q in range(turns):
                total = total + (yield "judge", turned(part, q % 4, q >= 4))
                report(min(1.0, (i + len(part) * (q + 1) / turns) / len(windows)))
            out.append(total / turns)
        return np.concatenate(out)

    # ── the second network ───────────────────────────────────────────────────────────────────────────────────────
    def _look(self, z, found, report):
        """The same places, with the scores of the two networks put together."""
        spots, scores, side = sorted({(x, y, cell) for places in found for x, y, cell, _ in places}), {}, CLOSER + 2 * AROUND
        line, edge = np.arange(CUT) - CUT / 2 + 0.5, (CUT - side) // 2
        for i in range(0, len(spots), 12):
            cuts = []
            for x, y, cell in spots[i:i + 12]:
                u = line * (cell / 2)
                q = _between(z, *np.meshgrid((y + u) / CELL - 0.5, (x + u) / CELL - 0.5, indexing="ij"))
                cuts.append((np.clip(np.round((q - np.median(q)) / UNIT), -32767, 32767) * UNIT).astype(np.float32)[edge:edge + side, edge:edge + side])
            v, total = np.stack(cuts)[:, None], 0.0
            for q in range(4):
                total = total + (yield "look", turned(v, q, q % 2 == 1))
            scores.update(zip(spots[i:i + 12], total / 4))
            report(min(1.0, (i + 12) / len(spots)))
        return [[[x, y, cell, a + b * score + c * float(scores[x, y, cell][k])] for x, y, cell, score in places]
                for k, (places, (a, b, c)) in enumerate(zip(found, self.recipe["join"]))]

    # ── circular ditches ─────────────────────────────────────────────────────────────────────────────────────────
    def _ditches(self, z, measured, corner, report):
        part, right, down = _on_lines(z.shape, corner, 8)
        circles = yield from _circles(z[part], measured[part], report)
        if not len(circles):
            return []
        circles[:, :2] += right, down
        windows, radii = _windows_of(z, circles)
        seen = []
        for i in range(0, len(circles), 128):
            lower = yield "raised", windows[i:i + 128]
            seen.append((yield "ditch", _unrolled(np.clip(np.rint(lower * 63), 0, 127) / 63, radii[i:i + 128])))
        upside = _smoothed(-z)
        ratio = np.array([_platform(upside, x, y, r) for x, y, r, _ in circles])
        a, b, c, d = self.recipe["ditch"]
        return [(float(x), float(y), float(r), DITCH, float(v)) for (x, y, r, _), v in zip(circles, a + b * circles[:, 3] + c * np.concatenate(seen) + d * ratio)]


def _circles(z, measured, report, per_km2=15, floor=0.9):
    """Circles of ditch, the clearest first: [x, y, radius, score], in m."""
    h, w = z.shape
    if min(h, w) < SEE:
        return np.zeros((0, 4))
    votes = yield "circles", (z - np.median(z)).astype(np.float32), report         # for every radius and middle, how clearly a ditch runs all around at that distance
    first, (rows, cols) = APART // 2, votes.shape[1:]
    known = _share(np.pad(measured.astype(np.float32), 30), 61, 1)[first::APART, first::APART][:rows, :cols] > 0.8
    a = np.where(known, votes, np.float32(-9))
    k, i, j = np.nonzero((a > 0.6) & (a == _highest(a, (0, 1, 2))))
    t = np.c_[(j * APART + first + 0.5) * 2, (i * APART + first + 0.5) * 2, RADII[k], a[k, i, j]]
    kept, most = [], max(8, int(per_km2 * h * w * 4 / 1e6))
    for q in t[np.argsort(-t[:, 3], kind="stable")]:            # one circle seen with neighbouring radii or middles stays one
        if q[3] < floor or len(kept) >= most:
            break
        if not any(math.hypot(q[0] - p[0], q[1] - p[1]) < 0.5 * max(q[2], p[2]) and 0.6 < q[2] / p[2] < 1.67 for p in kept):
            kept.append(q)
    return np.array(kept).reshape(-1, 4)


_SIZES = 2 * 1.2 ** np.arange(11)       # m, cells for the pictures of circles: 24 of them to the diameter


def _windows_of(z, circles, size=158):
    """The ground around each circle upside down, the middle of the circle in its middle, and the radius in cells."""
    windows, radii = np.zeros((len(circles), 1, size, size), np.float32), np.zeros(len(circles), np.float32)
    for n, (x, y, r, _) in enumerate(circles):
        cell = float(_SIZES[np.abs(np.log(_SIZES / max(2.0, r / 12))).argmin()])
        half = size * cell / 2 / CELL                       # in cells of 2 m
        reach = math.ceil(half + 2 * cell / CELL)
        i, j = int(y // CELL), int(x // CELL)
        near = z[np.clip(np.arange(i - reach, i + reach + 1), 0, z.shape[0] - 1)][:, np.clip(np.arange(j - reach, j + reach + 1), 0, z.shape[1] - 1)]
        u, v = x / CELL - j + reach, y / CELL - i + reach
        w = np.asarray(Image.fromarray(-near).resize((size, size), Image.BILINEAR, box=(u - half, v - half, u + half, v + half)))
        windows[n], radii[n] = w - np.median(w), r / cell
    return windows, radii


def _unrolled(pictures, radii, ways=64, rings=32):
    """The pictures around their circles: 64 directions by 32 distances from the middle."""
    far, turn = np.exp(np.linspace(math.log(0.3), math.log(2.4), rings)), np.arange(ways)[:, None] * 2 * math.pi / ways
    return np.stack([_between(p, 47.5 - r * far * np.sin(turn), 47.5 + r * far * np.cos(turn)) for p, r in zip(pictures, radii)]).astype(np.float32)


def _smoothed(z):
    p = np.pad(z, 1, mode="edge")
    return sum(p[i:i + z.shape[0], j:j + z.shape[1]] for i in range(3) for j in range(3)) / 9


def _platform(z, x, y, r):
    """How far the ground inside a circle stands from the ground outside it, against the depth of the ditch. `z` is the relief upside down."""
    ways = np.arange(64) * 2 * np.pi / 64
    cos, sin = np.cos(ways)[:, None], np.sin(ways)[:, None]
    m = int(2.6 * r / 2) + 8
    x0, y0 = max(0, int(x / 2) - m), max(0, int(y / 2) - m)
    z, x, y = z[y0:int(y / 2) + m, x0:int(x / 2) + m], x - 2 * x0, y - 2 * y0
    far = np.arange(max(2.0, 0.3 * r), 2.2 * r, max(2.0, r / 24))
    col, row = np.clip((x + far * cos) / 2 - 0.5, 0, z.shape[1] - 1.001), np.clip((y - far * sin) / 2 - 0.5, 0, z.shape[0] - 1.001)
    i, j = row.astype(int), col.astype(int)
    a, b = row - i, col - j
    line = z[i, j] * (1 - a) * (1 - b) + z[i + 1, j] * a * (1 - b) + z[i, j + 1] * (1 - a) * b + z[i + 1, j + 1] * a * b
    k, n = int(round(float(np.clip(0.3 * r, 8, 24)) / (far[1] - far[0]))), len(far)
    rise = line - (line[:, np.maximum(np.arange(n) - k, 0)] + line[:, np.minimum(np.arange(n) + k, n - 1)]) / 2
    near = (far >= 0.7 * r) & (far <= 1.4 * r)
    weighed = np.full_like(line, -99.0)
    weighed[:, near] = rise[:, near] - 0.3 * np.abs(far[near] / r - 1) * np.abs(rise[:, near])
    top, every = weighed.argmax(1), np.arange(64)
    d = far[top]
    slope, *_ = np.linalg.lstsq(np.c_[d * cos[:, 0], d * sin[:, 0], np.ones(64)], line[every, top], rcond=None)
    level = line - (far * cos * slope[0] + far * sin * slope[1] + slope[2])
    inside, outside = np.float32(np.median(level[:, far < 0.65 * r]) - np.median(level[:, far > 1.6 * r])), np.float32(np.median(rise[every, top]))
    return np.clip(-inside / (max(outside, 0) + 0.05), -4, 4)
