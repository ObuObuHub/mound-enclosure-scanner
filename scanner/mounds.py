"""The search for burial mounds: from heights in cells of 2 m to places, each with its measurements and its score.

A small network looks at the whole ground, 16 m apart, and proposes the tops of what may be a mound. It then looks at each top again,
exactly centred, in 8 positions. What is left is measured in 24 ways (measure.py), two of them the answers of networks, and a judge
weighs the measurements. The model has five versions; around the mounds it learned from, a place is judged by one that has not learned
from its square of 10 km.

The search is written in steps (steps.py). The networks answer from PyTorch on a computer (networks.py), from ONNX Runtime in the browser
(browser/worker.js).
"""
import math

import numpy as np

from . import measure
from .relief import box_mean, fill, squares
from .steps import follow, turned

MARGIN = 320       # m of terrain needed around the searched ground
SEE = 96           # cells of 2 m across that the network sees
EDGE = 16          # cells around them that its input is worked out from
STEP = 8           # cells between two looks
BLOCK = 128        # looks across that are worked out at a time
FLOOR = -6.0       # looks below this score are never the best view of a mound
APART = 40         # m between two proposals
BESIDE = 30        # m: proposals this close together are the same place
TWINS = 80         # m: up to here, two places are two mounds only if the ground drops between them
DIP = 0.2          # m
HOPELESS = {1: 3.0, 2: 2.0, 4: 1.2}     # after so many of the 8 positions, how far below its limit the mean score of a place may still be
SPENT = 0, 0.4, 0.6, 0.68, 0.76, 0.82, 0.88, 0.94, 1.0     # share of the second look that is over after each position
SQUARE = 10000     # m: the ground is shared among the versions of the model in squares of this side
KINDS = "probable", "look", "hillside"

# Relief worked back from pictures: by the resolution of its terrain model, the lowest mounds that are listed (m), as most shapes lower than
# this are steps of the terrain model itself, and the least search score of a place where the judge of coarse relief weighs it
LOWEST, COARSE = {"1+5": 0.7, "2+5": 0.7, "3": 0.7, "5": 0.7}, {"2+5": -2, "5": -0.83}

_dy, _dx = np.mgrid[-20:21, -20:21]
_NEAR = (np.hypot(_dy, _dx) <= 20).ravel()
_PLANE = np.c_[_dy.ravel(), _dx.ravel(), np.ones(_dy.size)].astype(np.float32)
_FIT = np.linalg.pinv(_PLANE).astype(np.float32)
_y, _x = np.mgrid[:146, :146]
_GROUND = np.c_[_x.ravel(), _y.ravel(), np.ones(_y.size)].astype(float)


class Mounds:
    """The search and what it needs of the model besides the networks."""

    def __init__(self, about, answer=None):
        self.version, self.regions, self.limits, self.answer = about["version"], about["regions"], about["limits"], answer
        self.judges, self.coarse, self.shapes = ([{k: np.array(v) for k, v in part.items()} for part in about["judges"]],
                                                 {k: np.array(v) for k, v in about["coarse"].items()}, {k: np.array(v) for k, v in about["shapes"].items()})

    def scan(self, *ground, **about):
        return follow(self.steps(*ground, **about), self.answer)

    def version_for(self, e, n):
        """Which version of the model judges this place: one that has not learned from its square."""
        a, b = int(e // SQUARE), int(n // SQUARE)
        return self.regions.get(f"{a}_{b}", (a + b) % len(self.judges))

    def steps(self, area, lidar=lambda layer: None, report=lambda share: None):
        """Places in the rectangle of the area that may be mounds, best first. `lidar` names the resolution of the terrain model that a picture
        layer was made from (see shaded.py); None for heights."""
        west, south, east, north = area.box
        lines = lambda a, b: [a, *range((a // SQUARE + 1) * SQUARE, b, SQUARE), b]
        parts = [(a, c, b, d) for c, d in zip(lines(south, north), lines(south, north)[1:]) for a, b in zip(lines(west, east), lines(west, east)[1:])]
        whole, done, out = (east - west) * (north - south), 0, []
        for a, c, b, d in parts:
            size = (b - a) * (d - c) / whole
            out += yield from self._part(area.around(a, c, b, d, MARGIN), lidar, lambda share: report(done + size * share))
            done += size
        return out

    def _part(self, area, lidar, report):
        if not np.isfinite(area.z).any():
            return []
        west, south, east, north = area.box
        version = self.version_for(west, south)
        xy = yield from self._propose(area, version, lambda share: report(0.3 * share))
        xy = xy[_within(xy, west - TWINS, south - TWINS, east + TWINS, north + TWINS)]
        read = lambda places: [lidar(area.source(*(2 * int(v // 2) for v in (e - 20, n - 20, e + 20, n + 20)))) for e, n in places]
        limits = np.array([COARSE.get(cell, self.limits["propose"]) for cell in read(xy)])
        first, crop = yield from self._closer(area, xy, limits, version, lambda share: report(0.3 + 0.4 * share))
        good = first >= limits
        xy, first = xy[good], first[good]
        kept = distinct(xy, first)
        xy, first = xy[kept], first[kept]
        x = yield from self._assess(area, xy, first, crop, lambda share: report(0.7 + 0.3 * share))
        cells = read(xy)
        score = np.array([measure.judged(m, self.coarse if cell in COARSE else self.judges[version]) for m, cell in zip(x, cells)])
        at = {name: x[:, i] for i, name in enumerate(measure.NAMES)}
        ok = np.isfinite(score) & (at["gap80"] <= 0.02) & (at["gap200"] <= 0.05) & (score >= self.limits["look"]) & (at["width"] >= self.limits["narrow"])
        ok &= np.round(at["height"], 1) >= [LOWEST.get(cell, -np.inf) for cell in cells]
        xy, x, score = xy[ok], x[ok], score[ok]
        return [self._place(*xy[i], x[i], float(score[i])) for i in _mounds(area, xy, distinct(xy, score)) if _within(xy[i:i + 1], *area.box)[0]]

    def _place(self, e, n, x, score):
        at = dict(zip(measure.NAMES, x.tolist()))
        kind = "hillside" if at["slope"] > self.limits["slope"] else "probable" if score >= self.limits["probable"] else "look"      # the score was not tested on hillsides
        return {"e": int(e), "n": int(n), "kind": kind, "score": round(score, 2), "height": round(at["height"], 1), "width": round(at["width"]), "slope": round(at["slope"], 1)}

    # ── the first look ───────────────────────────────────────────────────────────────────────────────────────────
    def _propose(self, area, version, report):
        """Tops of the shapes that may be mounds, as (east, north) in m; also a little outside the searched ground."""
        ok = np.isfinite(area.z)
        z = fill(np.where(ok, area.z - np.float32(np.median(area.z[ok])), np.nan)).astype(np.float32)
        rows, cols = _looks(area.y1 - SEE, z.shape[0]), _looks(-area.x0 - SEE, z.shape[1])
        if not len(rows) or not len(cols):
            return np.zeros((0, 2))
        total = np.pad(ok.cumsum(0, dtype=np.int64).cumsum(1), ((1, 0), (1, 0)))
        r, c = rows[:, None], cols[None, :]
        share = (total[r + SEE, c + SEE] - total[r, c + SEE] - total[r + SEE, c] + total[r, c]) / SEE ** 2
        ground, scores = np.pad(z, EDGE, mode="edge"), np.empty(share.shape, np.float32)
        blocks = [(a, b) for a in range(0, len(rows), BLOCK) for b in range(0, len(cols), BLOCK)]
        for k, (a, b) in enumerate(blocks, 1):
            high, wide = (STEP * (min(BLOCK, len(side) - at) - 1) + SEE + 2 * EDGE for side, at in ((rows, a), (cols, b)))
            scores[a:a + BLOCK, b:b + BLOCK] = (yield f"sweep-{version}", ground[None, None, rows[a]:rows[a] + high, cols[b]:cols[b] + wide])[0, 0]
            report(k / len(blocks))
        scores[share < 0.8] = -np.inf                       # a look needs measured terrain
        best = _best_looks(scores)
        tops = _tops(z, rows[best[:, 0]] + SEE // 2, cols[best[:, 1]] + SEE // 2)
        return np.c_[area.x0 + 2 * tops[:, 1] + 1, area.y1 - 2 * tops[:, 0] - 1].astype(float)

    # ── the second look ──────────────────────────────────────────────────────────────────────────────────────────
    def _closer(self, area, places, limits, version, report, batch=128):
        """The score of each place, exactly centred: the mean of 8 positions of the ground under the network. Places that can no longer reach their
        limit are dropped on the way. Also how to cut out the ground around a place."""
        ground = np.pad(area.between(), 73, constant_values=np.nan)
        crop = lambda e, n: _level(squares(ground, 146, [int((area.y1 - 1 - n) / 2)], [int((e - area.x0 - 1) / 2)])[0])
        total, left = np.zeros(len(places)), np.arange(len(places))
        for q in range(8):
            for i in range(0, len(left), batch):
                part = np.pad(np.stack([crop(*places[k])[10:136, 10:136] for k in left[i:i + batch]]), ((0, 0), (1, 1), (1, 1)), mode="edge")
                total[left[i:i + batch]] += yield f"centre-{version}", turned(part[:, None], q % 4, q >= 4)
                report(SPENT[q] + (SPENT[q + 1] - SPENT[q]) * min(1, (i + batch) / len(left)))
            if q + 1 in HOPELESS:
                hopeful = total[left] / (q + 1) >= limits[left] - HOPELESS[q + 1]
                total[left[~hopeful]], left = -np.inf, left[hopeful]
        return total / 8, crop

    # ── the measurements ─────────────────────────────────────────────────────────────────────────────────────────
    def _assess(self, area, places, first, crop, report):
        """The 24 measurements of each place; NaN where too little terrain was measured."""
        out = np.full((len(places), len(measure.NAMES)), np.nan)
        for i, ((e, n), score) in enumerate(zip(places, first)):
            even = 2 * round(e / 2), 2 * round(n / 2)
            window = area.window(*even, 80)
            gap = np.isnan(window)
            if gap.mean() > 0.7 or gap[60:100, 60:100].all():
                continue
            gaps = gap[60:100, 60:100].mean(), np.repeat(np.repeat(gap[30:130, 30:130], 2, 0), 2, 1)[measure.WITHIN].mean()
            window = np.where(gap, np.nanmedian(window), window).astype(np.float32)
            out[i, 2:] = measure.measure(window, crop(e, n), gaps, self.shapes)
            views = measure.stamps(window)
            p = max((yield "shape", np.stack(views).astype(np.float32)).tolist()) if views else 0
            p = min(max(p, 0.001), 0.999)
            out[i, :2] = score, math.log(p / (1 - p))
            report((i + 1) / len(places))
        return out


def _within(xy, west, south, east, north):
    return (xy[:, 0] >= west) & (xy[:, 0] < east) & (xy[:, 1] >= south) & (xy[:, 1] < north)


def _looks(origin, cells):
    """First cells of the looks. Their middles lie on a fixed 16 m grid of the map, whatever ground is searched."""
    return np.arange(origin % (2 * STEP) // 2, cells - SEE + 1, STEP)


def _best_looks(s):
    """Greedy choice: the best look, then the best one more than APART m away from it, and so on."""
    reach = APART // (2 * STEP)
    near = [(i, j) for i in range(-reach, reach + 1) for j in range(-reach, reach + 1) if np.hypot(i, j) * 2 * STEP <= APART]
    free, out = np.pad(s >= FLOOR, reach), []
    for k in np.argsort(-s, axis=None, kind="stable").tolist():
        i, j = divmod(k, s.shape[1])
        if s[i, j] < FLOOR:
            break
        if free[i + reach, j + reach]:
            out.append((i, j))
            for a, b in near:
                free[i + reach + a, j + reach + b] = False
    return np.array(out, int).reshape(-1, 2)


def _tops(z, row, col, batch=512):
    """Move each proposal to the highest point of the local relief within 40 m (the slope of the ground removed)."""
    out, z = [np.zeros((0, 2), int)], np.pad(z, 24, mode="edge")
    for i in range(0, len(row), batch):
        r, c = row[i:i + batch] + 24, col[i:i + batch] + 24
        w = np.pad(squares(z, 41, r - 20, c - 20), ((0, 0), (4, 4), (4, 4)), mode="edge")
        s = np.pad(w.cumsum(1, dtype=np.float64).cumsum(2), ((0, 0), (1, 0), (1, 0)))
        flat = ((s[:, 9:, 9:] - s[:, :-9, 9:] - s[:, 9:, :-9] + s[:, :-9, :-9]) / 81).astype(np.float32).reshape(len(w), -1)
        flat -= (flat @ _FIT.T) @ _PLANE.T
        flat[:, ~_NEAR] = -np.inf
        k = flat.argmax(1)
        out.append(np.c_[r - 44 + k // 41, c - 44 + k % 41])
    return np.unique(np.concatenate(out), axis=0)


def _level(crop):
    """146 x 146 heights around the middle one; gaps follow the general slope of the ground."""
    ok = np.isfinite(crop)
    if ok.all():
        return crop - crop[73, 73]
    if ok.sum() < 3:
        return np.zeros(crop.shape, np.float32)
    fit = np.linalg.lstsq(_GROUND[ok.ravel()], crop[ok], rcond=None)[0]
    crop = np.where(ok, crop, (_GROUND @ fit).reshape(crop.shape))
    return (crop - np.median(crop)).astype(np.float32)


def distinct(xy, score, apart=BESIDE):
    """Indices of the places left when only the best of those close together is kept, best first."""
    kept, cells = [], {}
    for i in np.argsort(-np.asarray(score), kind="stable").tolist():
        e, n = xy[i]
        a, b = int(e // apart), int(n // apart)
        if all(math.hypot(xy[j][0] - e, xy[j][1] - n) > apart for u in (-1, 0, 1) for v in (-1, 0, 1) for j in cells.get((a + u, b + v), ())):
            kept.append(i)
            cells.setdefault((a, b), []).append(i)
    return kept


def _mounds(area, xy, order):
    """Drop a place when the ground does not drop between it and a better one: it lies on the foot of the same mound."""
    kept = []
    for i in order:
        if all(math.hypot(*(xy[i] - xy[j])) > TWINS or _dip(area, xy[i], xy[j]) >= DIP for j in kept):
            kept.append(i)
    return kept


def _dip(area, a, b, reach=100):
    """How far the ground drops between two places, in m, below the lower of their tops."""
    e, n = np.rint((a + b) / 2)
    z = fill(area.fine(e, n, reach)).astype(np.float64)
    y, x = np.mgrid[-reach:reach, -reach:reach] + 0.5
    ring = (np.hypot(y, x) >= 60) & (np.hypot(y, x) <= 95)
    fit = np.linalg.lstsq(np.c_[x[ring], y[ring], np.ones(ring.sum())], z[ring], rcond=None)[0]
    z = box_mean(z - (fit[0] * x + fit[1] * y + fit[2]), 2)
    tops = [np.unravel_index(np.where(np.hypot(y - (n - north), x - (east - e)) <= 8, z, -np.inf).argmax(), z.shape) for east, north in (a, b)]
    row, col = (np.rint(np.linspace(*side, 80)).astype(int) for side in zip(*tops))
    return min(z[t] for t in tops) - z[row, col].min()
