"""The list of places as files: tables, Google Earth, phone GPS, GIS; in each of the languages of the page."""
import csv
import io
import json
import os
import time
import zipfile
from xml.sax.saxutils import escape

from .shaded import HEIGHTS, LIDAR

with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "words.js"), encoding="utf-8") as _f:
    WORDS = json.loads(_f.read().partition("const WORDS = ")[2].rstrip().removesuffix(";"))        # {language: words}
COLOURS = {"strong": "ff00c8ff", "medium": "ffffffff", "weak": "ffb4b4b4"}
STUDIES = {
    "mounds": 'Chiper-Leferman, A. (2026). Detecting burial mounds in Romanian LiDAR. Zenodo. https://doi.org/10.5281/zenodo.25642065',
    "enclosures": 'Chiper-Leferman, A. (2026). Detecting earthwork enclosures in LiDAR with few training examples. https://github.com/ObuObuHub/enclosure-lidar-detector'}


def resolution(cell, w):
    """"1+5" -> "1 m, in places 5 m"."""
    if not cell:
        return cell
    a, _, b = cell.replace(".", w["decimal"]).partition("+")
    return (w["cells"] if b else w["cell"]).format(a=a, b=b).replace("\u00a0", " ")


def kind(shape, w):
    return w["shapes"][shape].lower()


def record(p, w):
    """Everything known about a place, in the order of the columns."""
    site, mound, said = p["site"] or {}, p["kind"] == "mound", w["tables"]
    return dict(zip(said["columns"], (
        p["id"], kind(p["shape"], w), w["levels"][p["level"]], p["height"] if mound else None, p["base"] if mound else 2 * p["radius"], p["volume"] if mound else None,
        p["slope"] if mound else None, p["altitude"], None if mound else round(100 * p["rate"], 1), ", ".join(kind(s, w) for s in p["also"]), ", ".join(p["here"]), resolution(p["lidar"], w),
        said["measured" if p["lidar"] in (None, HEIGHTS) else "approximate"], p["lat"], p["lon"], p["x"], p["y"], p["crs"], p["commune"], p["county"], p["siruta"],
        site.get("code"), (site["name"] or said["marked"]) if site else None, site.get("distance"))))


def _line(p, w):
    site, size = p["site"], w["across"].format(d=2 * p["radius"])
    if p["kind"] == "mound":
        size = w["high"].format(h=f"{p['height']:.1f}".replace(".", w["decimal"])) + (", " + w["wide"].format(d=p["base"]) if p["base"] else "")
        size = size if p["lidar"] in (None, HEIGHTS) else w["about"].format(v=size)
    return ". ".join(filter(None, (
        w["tables"]["line"].format(kind=w["shapes"][p["shape"]], level=w["levels"][p["level"]], size=size), p["here"] and f"{w['facts']['here']}: {', '.join(p['here'])}",
        p["lidar"] and f"{'LiDAR' if p['lidar'] in LIDAR else w['facts']['terrain']} {resolution(p['lidar'], w)}", site and site["code"] and f"RAN {site['code']} {site['name']}")))


def table(s, places, w):
    """CSV; for programs also the score that the model gave each place."""
    out = io.StringIO()
    to = csv.writer(out, lineterminator="\n")
    to.writerow([*w["tables"]["columns"], w["tables"]["score"]])
    to.writerows([*record(p, w).values(), p["score"]] for p in places)
    return out.getvalue()


def about(s, used, w):
    """Where the list comes from, line by line: what a reader needs to check it or to repeat it. `used`: the columns that hold something."""
    said, ground, (west, south, east, north) = w["tables"], s.ground(), s.box
    names, decimal = said["rows"], lambda km2: f"{km2:.1f}".replace(".", w["decimal"])
    source = said["own"].format(name=s.mine["name"]) if s.mine else "; ".join(
        said["ancpi"].format(surveys=said["and"].join(w["surveys"].get(a, a) for a in ground["surveys"])) if cell == HEIGHTS else said["shaded"].format(a=resolution(cell, w)) for cell in ground["lidar"])
    rows = [(names["area"], s.name), (names["borders"], said["borders"].format(west=west, east=east, south=south, north=north)), (names["scanned"], said["scanned"].format(a=decimal(ground["scanned"]), b=decimal(ground["asked"]))),
            (names["date"], time.strftime("%Y-%m-%d", time.localtime(s.when))), (names["terrain"], source)]
    rows += [(names[k], said["model"].format(v=s.searches[k].version, study=STUDIES[k])) for k in s.kinds]
    if s.sites is not None and s.romania:
        rows.append((names["sites"], said["register"]))
    return rows + [("", ""), *((name, said["columns"][name]) for name in used)]


def excel(s, places, w):
    """The table for Excel, whose reading of CSV depends on the language of the computer, with a second sheet that says where the list comes from."""
    main, doc, pack = ("http://schemas.openxmlformats.org/" + x for x in ("spreadsheetml/2006/main", "officeDocument/2006/relationships", "package/2006/"))
    said = w["tables"]
    lists = [list(said["columns"])] + [["" if v is None else v for v in record(p, w).values()] for p in places]
    used = [i for i in range(len(lists[0])) if not places or any(row[i] != "" for row in lists[1:])]
    sheets = {said["places"]: [[row[i] for i in used] for row in lists], said["about"]: about(s, [lists[0][i] for i in used] if places else [], w)}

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
        **{f"xl/worksheets/sheet{i}.xml": sheet(sheets[name], i == 1) for i, name in numbered}}
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for name, text in parts.items():
            z.writestr(name, '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + text)
    return out.getvalue()


def kml(s, places, w):
    style = "".join(f'<Style id="{k}"><IconStyle><color>{c}</color><Icon><href>http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png'
                    f"</href></Icon></IconStyle></Style>" for k, c in COLOURS.items())
    marks = "".join(f"<Placemark><name>{p['id']}</name><description>{escape(_line(p, w))}</description><styleUrl>#{p['level']}</styleUrl>"
                    f"<Point><coordinates>{p['lon']},{p['lat']}</coordinates></Point></Placemark>\n" for p in places)
    return f'<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>{escape(s.name or w["tables"]["scan"])}</name>{style}\n{marks}</Document></kml>\n'


def gpx(s, places, w):
    marks = "".join(f'<wpt lat="{p["lat"]}" lon="{p["lon"]}"><name>{p["id"]}</name><desc>{escape(_line(p, w))}</desc></wpt>\n' for p in places)
    return f'<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="mound-enclosure-scanner" xmlns="http://www.topografix.com/GPX/1/1">\n{marks}</gpx>\n'


def geojson(s, places, w):
    return json.dumps({"type": "FeatureCollection", "features": [
        {"type": "Feature", "geometry": {"type": "Point", "coordinates": [p["lon"], p["lat"]]}, "properties": {**record(p, w), w["tables"]["score"]: p["score"]}} for p in places]}, ensure_ascii=False)


FORMATS = {"csv": table, "xlsx": excel, "kml": kml, "gpx": gpx, "geojson": geojson}


def made(s, places, language="en"):
    """The list of a scan in all these forms: {kind: bytes}."""
    return {name: c if isinstance(c := form(s, places, WORDS[language]), bytes) else c.encode() for name, form in FORMATS.items()}
