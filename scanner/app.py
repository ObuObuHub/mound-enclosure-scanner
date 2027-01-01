"""The page of the scanner and what answers it: a small server on this computer, a Colab notebook, or the browser itself (see browser/)."""
import base64
import collections
import glob
import hashlib
import itertools
import json
import os
import re
import shutil
import threading

import numpy as np

from . import export, own, pictures, record, scan, shaded
from .tiles import Tiles

HERE = os.path.dirname(os.path.abspath(__file__))
LARGEST = 10                # km: the side of the largest square
PART = 3 << 20              # bytes of a page handed over at a time: a notebook passes little more in one answer
ENDING, BEFORE = "_scan1", "_model1"      # of the names of the folders of scans: of this scanner, and of the one that looked for enclosures only
# seconds a km2 of terrain takes in each step, before a scan has told; "cpu" on the two cores of a free notebook
PACE = {"cuda": {"terrain": 0.1, "mounds": 0.1, "enclosures": 0.15}, "mps": {"terrain": 0.2, "mounds": 0.2, "enclosures": 0.4}, "cpu": {"terrain": 0.2, "mounds": 1.0, "enclosures": 9.8}}
CALLS = "area where locate bring cut earlier start again look stop result page forget".split()


def page(given):
    """The page as one HTML file, its scripts and styles inside, with what it is given: {mode, slow, scan}."""
    def inside(name):
        with open(os.path.join(HERE, name), encoding="utf-8") as f:
            return f.read()
    html = re.sub(r'<link rel="stylesheet" href="([\w.]+)">', lambda m: f"<style>{inside(m[1])}</style>", inside("index.html"))
    html = re.sub(r'<script src="([\w.]+)"></script>', lambda m: f"<script>{inside(m[1])}</script>", html)
    # the 3D reads its ground in a worker, which a page of one file has to hold as text
    with open(os.path.join(HERE, "browser", "heights.json"), encoding="utf-8") as f:
        given = {**given, "terrain": inside("stereo.js") + inside("terrain.js"), "heights": json.load(f)}
    before, mark, after = html.partition("/*GIVEN*/null")
    if not mark:
        raise ValueError("index.html has no place for what it is given")
    return before + json.dumps(given, ensure_ascii=False).replace("</", "<\\/") + after


def map_page(done):
    """What was found, as a page that opens anywhere without the scanner."""
    return page({"mode": "file", "scan": shown(done), **({"zones": shaded.zones(), "names": names(done.box), "west": shaded.west()} if done.romania else {})})


def names(box=None, beyond=30000):
    """The towns and villages that the map names (see country.js): the larger first, `counts` of which are seats of counties, and those or
    towns. With a box, only the ones at most `beyond` metres outside it."""
    with open(os.path.join(HERE, "names.json"), encoding="utf-8") as f:
        every = json.load(f)
    if box is None:
        return every
    places = every["places"].split(";")
    at = np.array([p.split(",")[1:] for p in places], float) / 1000 + (43, 20)
    e, n = pictures.from_wgs.transform(at[:, 1], at[:, 0])
    near = np.flatnonzero((e > box[0] - beyond) & (n > box[1] - beyond) & (e < box[2] + beyond) & (n < box[3] + beyond))
    return {"counts": [int((near < c).sum()) for c in every["counts"]], "places": ";".join(places[i] for i in near)}


def shown(s, have=()):
    """A scan as the page shows it: the places, the tables, the relief and the heights; the parts of the ground that
    the page has already are left out."""
    places = s.places()
    parts = [{"name": name, "bounds": bounds, "relief": pictures.text(image), "heights": {**reading, "data": pictures.text(packed)}}
             for name, bounds, image, reading, packed in s.parts(have)]
    return {**heading(s), "when": s.when, "places": places, "ground": s.ground(), "parts": parts, "projection": pictures.projection(s.box, s.plane, s.theirs),
            "whole": s.state == "done", "control": s.ordinary, "files": {language: {kind: pictures.text(content) for kind, content in export.made(s, places, language).items() if kind != "csv"} for language in export.WORDS}}


def heading(s):
    """The size, the name and the borders of a scan, and what was searched for."""
    west, south, east, north = s.box
    return {"name": s.name, "kinds": s.kinds, "km": None if s.commune or s.mine else (east - west) / 1000, "km2": s.mine["km2"] if s.mine else scan.km2(s.pieces), "own": bool(s.mine),
            "outline": s.outline(), "romania": s.romania, "system": s.system, "plane": s.abroad}


class App:
    """Answers the pages. One scan runs at a time."""

    def __init__(self, searches, cache, folder):
        self.searches, self.tiles, self.folder = searches, Tiles(cache), os.path.expanduser(folder)
        self.device = searches["mounds"].answer.device
        self.scans, self.cutting, self.pages = {}, {}, {}
        self.pace = scan.kept(self.folder, "paces.json") or PACE.get(self.device, {})
        self._lock = threading.Lock()
        for f in glob.glob(os.path.join(self.folder, "terrain", "new_*")):       # handed over in part, then left
            shutil.rmtree(f, ignore_errors=True)

    def setup(self, mode):
        return {"mode": mode, "slow": self.device == "cpu", "zones": shaded.zones(), "names": names(), "west": shaded.west()}

    def answer(self, name, args):
        try:
            if name not in CALLS:
                raise KeyError(name)
            with self._lock:
                return getattr(self, name)(**args)
        except Exception as e:
            import traceback
            traceback.print_exc()
            return {"error": f"{type(e).__name__}: {e}"}

    # ── choosing ─────────────────────────────────────────────────────────────────────────────────────────────────
    def _asked(self, lat, lon, km, beside=False):
        """The ground asked for: (id, rectangle, commune, name of the place); None where there is no terrain. `beside`: a square that nearly
        meets one scanned before is moved to meet it."""
        lat, lon = float(lat), float(lon)
        here = record.commune_at(*pictures.from_wgs.transform(lon, lat))
        if km == "commune":
            if not here:
                return None
            id, box = f"c{here.siruta}", scan.box_of(here)
        else:
            box = scan.box_around(lat, lon, min(float(km), LARGEST))
            if beside:
                box = scan.beside(box, [asked["box"] for _, _, asked in self._made() if not asked["commune"] and not asked["own"]])
            id = "_".join(map(str, box))
        return (id, box, here if km == "commune" else None, here.title if here else "") if record.in_romania(box) else None

    def _lidar(self, box, commune):
        """Resolution of the terrain model in a rectangle or a commune, that of the largest part first."""
        west, south, east, north = box
        seen = collections.Counter()
        for e, n in itertools.product(np.linspace(west, east, 9)[1:-1], np.linspace(south, north, 9)[1:-1]):
            if not commune or record.inside(commune.rings, e, n):
                lon, lat = pictures.to_wgs.transform(e, n)
                square = int(n // 1000), int(e // 1000)
                seen[shaded.HEIGHTS if self.tiles.exists(*square) and not shaded.bare(*square) else shaded.zone(lat, lon)] += 1
        return [cell for cell, _ in seen.most_common() if cell]

    def _minutes(self, parts):
        """How long they would take at the pace of the last scans, for each choice of kinds: {"mounds enclosures": minutes}. A choice is missing
        while the pace of one of its steps is unknown."""
        choices = [kinds for n in range(len(scan.KINDS)) for kinds in itertools.combinations(scan.KINDS, n + 1)]
        return {" ".join(kinds): sum(scan.read_km2(part, kinds) for part in parts) * sum(self.pace[step] for step in ("terrain", *kinds)) / 60
                for kinds in choices if all(step in self.pace for step in ("terrain", *kinds))}

    def area(self, lat, lon, km, beside=False):
        """What a scan here would cover, and in how many minutes."""
        asked = self._asked(lat, lon, km, beside)
        if not asked:
            return {"error": "outside"}
        _, box, commune, name = asked
        parts = scan.pieces(box, commune)
        return {"name": name, "km2": scan.km2(parts), "minutes": self._minutes(parts), "outline": scan.outline(box, commune), "lidar": self._lidar(box, commune)}

    def where(self, points):
        """The commune or town each point (latitude, longitude) belongs to; None outside Romania."""
        here = [record.commune_at(*pictures.from_wgs.transform(lon, lat)) for lat, lon in points]
        return [c and {"siruta": c.siruta, "name": c.name, "county": c.county} for c in here]

    def locate(self, east, north):
        """Stereo 70 -> latitude, longitude. Surveyors write the north first, so when only one order falls in Romania it is taken."""
        orders = [(float(east), float(north)), (float(north), float(east))]
        e, n = next(((e, n) for e, n in orders if record.commune_at(e, n)), orders[0])
        lon, lat = pictures.to_wgs.transform(e, n)
        return {"lat": lat, "lon": lon}

    # ── a terrain model of the user's own ────────────────────────────────────────────────────────────────────────
    def _terrain(self, id):
        if not re.fullmatch(r"\w+", id):
            raise ValueError(f"not a terrain model: {id}")
        return os.path.join(self.folder, "terrain", id)

    def bring(self, key, name, at, data):
        """A part of a file, handed over by the page."""
        folder = self._terrain("new_" + key)
        os.makedirs(folder, exist_ok=True)
        with open(os.path.join(folder, os.path.basename(name)), "r+b" if at else "wb") as f:
            f.seek(at)
            f.write(base64.b64decode(data))
        return {}

    def cut(self, key):
        """Makes tiles of the files brought, in the background; answers with what there is to scan, or why it cannot be."""
        if key not in self.cutting:
            state = self.cutting[key] = {"wait": True, "share": 0.0}
            threading.Thread(target=self._cut, args=(self._terrain("new_" + key), state), daemon=True).start()
        state = self.cutting[key]
        return dict(state) if state["wait"] else self.cutting.pop(key)["answer"]

    def _cut(self, folder, state):
        try:
            paths = sorted(f.path for f in os.scandir(folder))
            sums = [hashlib.sha1() for _ in paths]
            for path, h in zip(paths, sums):
                with open(path, "rb") as f:
                    while part := f.read(1 << 20):
                        h.update(part)
            grids, middle = own.read(paths)
            id = "own_" + hashlib.sha1("".join([h.hexdigest() for h in sums] + [str(middle)] * bool(middle)).encode()).hexdigest()[:12]      # the same files are the same terrain
            about = own.cut(grids, middle, self._terrain(id), lambda share: state.update(share=round(share, 3)))
            answer = {"id": id, "name": about["name"], "km2": about["km2"], "minutes": self._minutes(scan.pieces(about["box"])), "outline": about["outline"], "guessed": about["guessed"]}
        except own.TerrainError as e:
            answer = {"error": str(e), "problem": e.problem, "about": e.about}
        except Exception as e:
            import traceback
            traceback.print_exc()
            answer = {"error": f"{type(e).__name__}: {e}"}
        shutil.rmtree(folder, ignore_errors=True)       # the tiles are enough
        state.update(answer=answer, wait=False)

    # ── scanning ─────────────────────────────────────────────────────────────────────────────────────────────────
    def _open(self, id, box, kinds=(), commune=None, name="", mine=None):
        """The scan of this ground. A kind of places that was not searched for in it before is added."""
        if id in self.scans:
            return self.scans[id].widen(kinds)
        tiles = Tiles(self.tiles.cache, self._terrain(mine["id"])) if mine else self.tiles
        self.scans[id] = scan.Scan(box, self._kept(id), tiles, self.searches, kinds, commune, name, mine, self.pace)

    def _run(self, id):
        """One scan at a time."""
        self.halt()
        self.pages.pop(id, None)
        self.scans[id].start()
        return {"id": id, **heading(self.scans[id])}

    def halt(self):
        for s in self.scans.values():
            s.stop()

    def _known(self, id):
        """A scan of this run or made before."""
        if not re.fullmatch(r"\w+", id) or not self.reopen(id):
            raise ValueError(f"not a scan: {id}")
        return self.scans[id]

    def _kept(self, id, ending=ENDING):
        """The folder of a scan."""
        return os.path.join(self.folder, id + ending)

    def reopen(self, id):
        """Is there such a scan, of this run or made before? One made before is taken from its folder; of one that the scanner for enclosures
        made, only what was asked for."""
        made = id not in self.scans and next(((folder, asked) for folder in (self._kept(id), self._kept(id, BEFORE)) if (asked := scan.kept(folder, "scan.json"))), None)
        if made and (not made[1]["own"] or (about := scan.kept(self._terrain(made[1]["own"]), "own.json"))):
            folder, asked = made
            mine = asked["own"] and {"id": asked["own"], **about}
            self._open(id, asked["box"], asked.get("kinds", ["enclosures"]), asked["commune"] and record.commune(asked["commune"]), scan.kept(folder, "name.json") or "", mine)
            self.scans[id].settle()
        return id in self.scans

    def start(self, lat=0, lon=0, km=0, beside=False, name="", own=None, kinds=tuple(scan.KINDS)):
        """Scan a square, a commune or a terrain of the user's own."""
        if own:
            mine = {"id": own, **scan.kept(self._terrain(own), "own.json")}
            self._open(own, mine["box"], kinds, None, mine["name"], mine)
            return self._run(own)
        asked = self._asked(lat, lon, km, beside)
        if not asked:
            return {"error": "outside"}
        id, box, commune, here = asked
        self._open(id, box, kinds, commune, here if commune else name or here)
        return self._run(id)

    def _made(self):
        """Scans made before: (id, folder, what was asked for)."""
        made = {}
        for ending in (BEFORE, ENDING):
            for f in os.scandir(self.folder) if os.path.isdir(self.folder) else ():
                asked = f.name.endswith(ending) and scan.kept(f.path, "scan.json")
                if asked:
                    made[f.name.removesuffix(ending)] = f.path, asked
        return [(id, *rest) for id, rest in made.items()]

    def earlier(self):
        """Scans made before, the latest first."""
        out = []
        for id, folder, asked in self._made():
            mine = asked["own"] and scan.kept(self._terrain(asked["own"]), "own.json")
            if asked["own"] and not mine:
                continue
            west, _, east, _ = asked["box"]
            out.append({"id": id, "name": scan.kept(folder, "name.json") or "", "km": None if asked["commune"] or mine else (east - west) / 1000, "own": bool(mine), "kinds": asked.get("kinds", ["enclosures"]),
                        "outline": mine["outline"] if mine else scan.outline(asked["box"], asked["commune"] and record.commune(asked["commune"])),
                        "when": os.path.getmtime(os.path.join(folder, "scan.json"))})
        return sorted(out, key=lambda s: -s["when"])[:20]

    def again(self, id, kinds=()):
        """Go on with a scan that was stopped, also one made before, or search it for more kinds of places."""
        self._known(id).widen(kinds)
        return self._run(id)

    def stop(self, id):
        self._known(id).stop()
        return {}

    def look(self, id):
        """Progress, and how many places of each kind were found so far."""
        s = self._known(id)
        if s.stretched:                                 # its files have to be read again
            return {"error": "closed"}
        if s.pace != self.pace:
            self.pace = s.pace
            scan.keep(self.folder, "paces.json", self.pace)
        return {"progress": s.progress(), "found": {kind: len(places) for kind, places in s.found().items() if kind in s.kinds}, "ground": s.ground()}

    def result(self, id, have=()):
        """What was found, without the parts of the ground that the page has already."""
        return {"id": id, **shown(self._known(id), have)}

    def forget(self, id):
        """Deletes a scan."""
        s = self._known(id)
        s.stop()
        for ending in (ENDING, BEFORE):
            shutil.rmtree(self._kept(id, ending), ignore_errors=True)
        del self.scans[id]
        self.pages.pop(id, None)
        return {}

    def page(self, id, start=0):
        """What was found as one file, in parts; the first part makes it."""
        if not start or id not in self.pages:
            self.pages[id] = map_page(self._known(id)).encode()
        content = self.pages[id]
        return {"data": base64.b64encode(content[start:start + PART]).decode(), "size": len(content), "next": start + PART}


def serve(app, port=8765, show=True):
    """Run the page on this computer only."""
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

    class Handler(BaseHTTPRequestHandler):
        def send(self, status, kind, body):
            self.send_response(status)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            if self.path.split("?")[0] == "/":
                return self.send(200, "text/html; charset=utf-8", page(app.setup("server")).encode())
            self.send(404, "text/plain", b"not found")

        def do_POST(self):
            if self.headers.get("X-Scanner") != "1":          # other web pages cannot send this header here
                return self.send(403, "text/plain", b"refused")
            args = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or "{}")
            self.send(200, "application/json", json.dumps(app.answer(self.path.removeprefix("/api/"), args)).encode())

        def log_message(self, *args):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    address = f"http://127.0.0.1:{port}/"
    print(f"The scanner is open at {address}\nPress Ctrl+C to close it.", flush=True)
    if show:
        import webbrowser
        threading.Timer(0.5, webbrowser.open, [address]).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


def colab(folder="/content"):
    """Show the page under the notebook cell; what was found opens in a tab of its own."""
    import __main__
    from google.colab import output
    from IPython.display import HTML, JSON, clear_output, display

    from .networks import searches

    earlier = getattr(__main__, "_scanner", None)
    if earlier:         # the cell was run again: a scan that is still going would slow down the next one
        earlier.halt()
    app = __main__._scanner = App(searches(), os.path.join(folder, "tiles"), os.path.join(folder, "scans"))
    output.register_callback("scanner", lambda name, args: JSON(json.loads(json.dumps(app.answer(name, args)))))
    clear_output(wait=True)         # what was written while it was starting
    display(HTML(page(app.setup("colab"))))
