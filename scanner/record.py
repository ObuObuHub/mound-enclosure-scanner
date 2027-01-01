"""Where a place lies: its commune."""
import collections
import functools
import math
import os

import numpy as np

COMMUNES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "communes.npz")


class Commune(collections.namedtuple("Commune", "siruta name county rings")):
    title = property(lambda self: f"{self.name}, {self.county}")


@functools.lru_cache(1)
def _communes():
    """Borders of all communes and towns of Romania in Stereo 70, simplified to some tens of metres.
    Source: ANCPI, administrative units, 7 March 2024 (CC BY 4.0)."""
    with np.load(COMMUNES) as d:
        steps, ends = np.c_[d["steps_e"], d["steps_n"]].astype(np.int64), np.cumsum(d["points"] - 1)
        rings = [10.0 * np.vstack([f, f + part.cumsum(0)]) for f, part in zip(d["first"].astype(np.int64), np.split(steps, ends[:-1]))]
        return dict(rings=rings, owner=d["owner"].astype(int), low=np.array([r.min(0) for r in rings]), high=np.array([r.max(0) for r in rings]),
                    siruta=d["siruta"], name=bytes(d["name"]).decode().split("\n"), county=bytes(d["county"]).decode().split("\n"))


def commune_at(e, n):
    """The commune or town a point (Stereo 70) belongs to; None outside Romania."""
    c = _communes()
    near = np.flatnonzero((c["low"] <= (e, n)).all(1) & (c["high"] >= (e, n)).all(1))
    inside = collections.Counter(c["owner"][i] for i in near if within(c["rings"][i], e, n))
    return next((_commune(k) for k, times in inside.items() if times % 2), None)


def in_romania(box):
    """Does any of a rectangle (Stereo 70) lie in Romania?"""
    w, s, e, n = box
    return any(commune_at(x, y) for x in np.linspace(w, e, 5) for y in np.linspace(s, n, 5))


def commune(siruta):
    return next((_commune(k) for k in np.flatnonzero(_communes()["siruta"] == int(siruta))), None)


def _commune(k):
    c = _communes()
    return Commune(int(c["siruta"][k]), c["name"][k], c["county"][k], [c["rings"][i] for i in np.flatnonzero(c["owner"] == k)])


def within(ring, e, n):
    """Is the point inside this closed line?"""
    a, b = ring, np.roll(ring, -1, 0)
    cross = (a[:, 1] > n) != (b[:, 1] > n)
    a, b = a[cross], b[cross]
    return bool(np.count_nonzero(e < a[:, 0] + (n - a[:, 1]) * (b[:, 0] - a[:, 0]) / (b[:, 1] - a[:, 1])) % 2)


def inside(rings, e, n):
    return sum(within(r, e, n) for r in rings) % 2 == 1


def part_in(rings, west, south, east, north):
    """Smallest rectangle of even metres around the part of a commune that lies in the given one; None if there is none."""
    found = []
    for p in rings:
        for axis, limit, sign in ((0, west, 1), (0, east, -1), (1, south, 1), (1, north, -1)):
            if not len(p):
                break
            q = np.roll(p, -1, 0)
            a, b = sign * (p[:, axis] - limit), sign * (q[:, axis] - limit)
            cut = (a >= 0) != (b >= 0)
            share = np.where(cut, a / np.where(cut, a - b, 1), 0)[:, None]
            keep = np.empty((2 * len(p), 2))
            keep[::2], keep[1::2] = p, p + share * (q - p)
            use = np.empty(2 * len(p), bool)
            use[::2], use[1::2] = a >= 0, cut
            p = keep[use]
        if len(p):
            found.append(p)
    if not found:
        return None
    (w, s), (e, n) = np.vstack(found).min(0), np.vstack(found).max(0)
    box = max(west, 2 * math.floor(w / 2)), max(south, 2 * math.floor(s / 2)), min(east, 2 * math.ceil(e / 2)), min(north, 2 * math.ceil(n / 2))
    return box if box[0] < box[2] and box[1] < box[3] else None
