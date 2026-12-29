"""The list of places as files: tables, Google Earth, phone GPS, GIS."""
import csv
import io
import json
import time
import zipfile
from xml.sax.saxutils import escape

from .shaded import HEIGHTS, LIDAR

KINDS = {"mound": "mound", "ring": "circular enclosure", "semicircle": "semicircular enclosure", "promontory": "promontory enclosure", "ditch": "ring ditch"}
COLOURS = {"strong": "ff00c8ff", "medium": "ffffffff", "weak": "ffb4b4b4"}
COLUMNS = {
    "nr": "M: mounds, E: enclosures; each from the strongest down",
    "kind": "What the place looks like",
    "strength": "Mounds: strong = probable, medium = worth a second look, weak = on a hillside, where the search was not tested. Enclosures: from the false alarms",
    "height_m": "Mounds: height above the ground around",
    "diameter_m": "Mounds: diameter of the base. Enclosures: of the circle or window in which the place was seen, not a measurement",
    "volume_m3": "Mounds: volume above the ground around",
    "slope_deg": "Mounds: slope of the ground around",
    "altitude_m": "Altitude of the terrain model",
    "false_alarms_per_100_km2": "Enclosures: signals at least as strong as this one on ground without known sites",
    "other_shapes": "Enclosures: other shapes seen at the same place",
    "same_spot": "Mounds: the enclosures around it. Enclosures: the mounds inside",
    "lidar": "Resolution of the terrain model",
    "heights": "measured, or approximate where they were worked back from shaded pictures",
    "lat": "WGS 84", "lon": "WGS 84", "east": "In the system named in crs", "north": "In the system named in crs", "crs": "Coordinate system of east and north",
    "commune": "Commune or town", "county": "County", "siruta": "Code of the commune",
    "ran_code": "National Archaeological Record of Romania: code of the registered site at most 250 m away", "ran_name": "Its name", "ran_distance_m": "Distance to it, 0 inside its borders"}
STUDIES = {
    "mounds": 'Chiper-Leferman, A. (2026). Detecting burial mounds in Romanian LiDAR. Zenodo. https://doi.org/10.5281/zenodo.25642065',
    "enclosures": 'Chiper-Leferman, A. (2026). Detecting earthwork enclosures in LiDAR with few training examples. https://github.com/ObuObuHub/enclosure-lidar-detector'}


def resolution(cell):
    """"1+5" -> "1 m, in places 5 m"."""
    return cell and ", in places ".join(f"{m} m" for m in cell.split("+"))


def record(p):
    """Everything known about a place, in the order of COLUMNS."""
    site, mound = p["site"] or {}, p["kind"] == "mound"
    return dict(zip(COLUMNS, (
        p["id"], KINDS[p["shape"]], p["level"], p["height"] if mound else None, p["base"] if mound else 2 * p["radius"], p["volume"] if mound else None,
        p["slope"] if mound else None, p["altitude"], None if mound else round(100 * p["rate"], 1), ", ".join(KINDS[s] for s in p["also"]), ", ".join(p["here"]), resolution(p["lidar"]),
        "measured" if p["lidar"] in (None, HEIGHTS) else "approximate", p["lat"], p["lon"], p["x"], p["y"], p["crs"], p["commune"], p["county"], p["siruta"],
        site.get("code"), (site["name"] or "mound marked on the map of the register") if site else None, site.get("distance"))))


def _line(p):
    site, about = p["site"], "" if p["lidar"] in (None, HEIGHTS) else "about "
    size = f"{about}{p['height']:.1f} m high" + (f", {p['base']} m across" if p["base"] else "") if p["kind"] == "mound" else f"about {2 * p['radius']} m across"
    return f"{KINDS[p['shape']].capitalize()}, {p['level']} signal, {size}" + (f". At the same spot: {', '.join(p['here'])}" if p["here"] else "") + (f". {'LiDAR' if p['lidar'] in LIDAR else 'Terrain model'} {resolution(p['lidar'])}" if p["lidar"] else "") + (
        f". RAN {site['code']} {site['name']}" if site and site["code"] else "")


def table(s, places):
    """CSV; for programs also the score that the model gave each place."""
    out = io.StringIO()
    w = csv.writer(out, lineterminator="\n")
    w.writerow([*COLUMNS, "score"])
    w.writerows([*record(p).values(), p["score"]] for p in places)
    return out.getvalue()


def about(s, places):
    """Where the list comes from, line by line: what a reader needs to check it or to repeat it."""
    ground, (west, south, east, north) = s.ground(), s.box
    source = f"The user's own: {s.mine['name']}" if s.mine else "; ".join(
        f"ANCPI, {' and '.join(ground['surveys'])}, 0.5 m, read in cells of 2 m" if cell == HEIGHTS else f"RO-LiDAR GeoQuickView (A. Hegyi), data ANCPI, {resolution(cell)}: heights worked back from shaded pictures" for cell in ground["lidar"])
    rows = [("Area", s.name), ("Borders", f"{west} to {east} E, {south} to {north} N, Stereo 70 (EPSG:3844)"), ("Scanned", f"{ground['scanned']:.1f} of {ground['asked']:.1f} km2"),
            ("Date", time.strftime("%Y-%m-%d", time.localtime(s.when))), ("Terrain", source)]
    rows += [(f"Search for {kind}", f"model {s.searches[kind].version}. {STUDIES[kind]}") for kind in s.kinds]
    if s.sites is not None and s.romania:
        rows.append(("Registered sites", "National Archaeological Record of Romania (RAN), National Institute of Heritage"))
    return rows + [("", ""), *((name, text) for name, text in COLUMNS.items() if any(record(p)[name] not in (None, "") for p in places))]


def excel(s, places):
    """The table for Excel, whose reading of CSV depends on the language of the computer, with a second sheet that says where the list comes from."""
    main, doc, pack = ("http://schemas.openxmlformats.org/" + x for x in ("spreadsheetml/2006/main", "officeDocument/2006/relationships", "package/2006/"))
    lists = [list(COLUMNS)] + [["" if v is None else v for v in record(p).values()] for p in places]
    used = [i for i in range(len(COLUMNS)) if not places or any(row[i] != "" for row in lists[1:])]
    sheets = {"Places": [[row[i] for i in used] for row in lists], "About": about(s, places)}

    def sheet(rows, headed):
        """Its first row is bold and stays in sight, or else its first column is bold."""
        def cell(v, i, r):
            if v == "":
                return ""
            at = f'{chr(65 + i)}{r}'
            if isinstance(v, (int, float)):
                return f'<c r="{at}"><v>{v}</v></c>'
            return f'<c r="{at}" t="inlineStr"{" s=" + chr(34) + "1" + chr(34) if (r == 1 if headed else i == 0) else ""}><is><t>{escape(v)}</t></is></c>'
        wide = "".join(f'<col min="{i + 1}" max="{i + 1}" width="{min(50 if headed else 150, 3 + max(len(str(row[i])) for row in rows))}" customWidth="1"/>' for i in range(len(rows[0])))
        body = "".join(f'<row r="{r}">{"".join(cell(v, i, r) for i, v in enumerate(row))}</row>' for r, row in enumerate(rows, 1))
        still = '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' if headed else ""
        return f'<worksheet xmlns="{main}"><sheetViews><sheetView workbookViewId="0">{still}</sheetView></sheetViews><cols>{wide}</cols><sheetData>{body}</sheetData></worksheet>'

    numbered = list(enumerate(sheets, 1))
    parts = {
        "[Content_Types].xml": f'<Types xmlns="{pack}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                               '<Default Extension="xml" ContentType="application/xml"/>' + "".join(
                                   f'<Override PartName="/xl/{path}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.{kind}+xml"/>'
                                   for path, kind in (("workbook", "sheet.main"), ("styles", "styles"), *((f"worksheets/sheet{i}", "worksheet") for i, _ in numbered))) + "</Types>",
        "_rels/.rels": f'<Relationships xmlns="{pack}relationships"><Relationship Id="rId1" Type="{doc}/officeDocument" Target="xl/workbook.xml"/></Relationships>',
        "xl/workbook.xml": f'<workbook xmlns="{main}" xmlns:r="{doc}"><sheets>{"".join(f"""<sheet name="{name}" sheetId="{i}" r:id="rId{i}"/>""" for i, name in numbered)}</sheets></workbook>',
        "xl/_rels/workbook.xml.rels": f'<Relationships xmlns="{pack}relationships">' + "".join(
            f'<Relationship Id="rId{i}" Type="{doc}/worksheet" Target="worksheets/sheet{i}.xml"/>' for i, _ in numbered) + f'<Relationship Id="rId9" Type="{doc}/styles" Target="styles.xml"/></Relationships>',
        "xl/styles.xml": f'<styleSheet xmlns="{main}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
                         '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
                         '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs>'
                         '<cellXfs count="2"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
        **{f"xl/worksheets/sheet{i}.xml": sheet(sheets[name], name == "Places") for i, name in numbered}}
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for name, text in parts.items():
            z.writestr(name, '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + text)
    return out.getvalue()


def kml(s, places):
    style = "".join(f'<Style id="{k}"><IconStyle><color>{c}</color><Icon><href>http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png'
                    f"</href></Icon></IconStyle></Style>" for k, c in COLOURS.items())
    marks = "".join(f"<Placemark><name>{p['id']}</name><description>{escape(_line(p))}</description><styleUrl>#{p['level']}</styleUrl>"
                    f"<Point><coordinates>{p['lon']},{p['lat']}</coordinates></Point></Placemark>\n" for p in places)
    return f'<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>{escape(s.name or "Scan")}</name>{style}\n{marks}</Document></kml>\n'


def gpx(s, places):
    marks = "".join(f'<wpt lat="{p["lat"]}" lon="{p["lon"]}"><name>{p["id"]}</name><desc>{escape(_line(p))}</desc></wpt>\n' for p in places)
    return f'<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="mound-enclosure-scanner" xmlns="http://www.topografix.com/GPX/1/1">\n{marks}</gpx>\n'


def geojson(s, places):
    return json.dumps({"type": "FeatureCollection", "features": [
        {"type": "Feature", "geometry": {"type": "Point", "coordinates": [p["lon"], p["lat"]]}, "properties": {**record(p), "score": p["score"]}} for p in places]}, ensure_ascii=False)


FORMATS = {"csv": table, "xlsx": excel, "kml": kml, "gpx": gpx, "geojson": geojson}


def made(s, places):
    """The list of a scan in all these forms: {kind: bytes}."""
    return {kind: c if isinstance(c := form(s, places), bytes) else c.encode() for kind, form in FORMATS.items()}
