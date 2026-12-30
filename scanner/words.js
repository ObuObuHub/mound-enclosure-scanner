/* The words of the page and of the files it gives, in each of its languages. What follows the "=" is JSON: Python reads it too (see export.py). */
const WORDS = {
  "en": {
    "language": "English", "locale": "en-GB", "decimal": ".",
    "flag": "<clipPath id='union'><path d='M22.5 15h22.5v15zv15h-22.5zh-22.5v-15zv-15h22.5z'/></clipPath><path d='M0 0h45v30H0z' fill='#012169'/><path d='M0 0L45 30M45 0L0 30' stroke='#fff' stroke-width='6'/><path d='M0 0L45 30M45 0L0 30' stroke='#c8102e' stroke-width='4' clip-path='url(#union)'/><path d='M22.5 0v30M0 15h45' stroke='#fff' stroke-width='10'/><path d='M22.5 0v30M0 15h45' stroke='#c8102e' stroke-width='6'/>",

    "title": "Mound and enclosure scanner", "place": "Village, town or coordinates", "find": "Search", "own": "Scan my own terrain model", "studies": "Studies:", "earlier": "Earlier scans", "forget": "Delete",
    "size": "Size of the area", "km": "{k} km", "commune": "Commune", "whole": "whole commune", "square": "{k} × {k} km", "cover": "{a} km²", "here": "Selected area",
    "scan": "Scan", "stop": "Stop", "stopping": "Stopping", "resume": "Continue", "again": "Try again", "fresh": "New scan", "open": "Open the map",
    "kinds": {"mounds": "Mounds", "enclosures": "Enclosures"},
    "too": {"mounds": "Search for mounds too", "enclosures": "Search for enclosures too"},
    "counted": {
      "mounds": {"one": "{n} mound", "other": "{n} mounds"}, "enclosures": {"one": "{n} enclosure", "other": "{n} enclosures"},
      "strong": {"one": "{n} strong", "other": "{n} strong"}, "medium": {"one": "{n} medium", "other": "{n} medium"}, "weak": {"one": "{n} weak", "other": "{n} weak"}
    },

    "fine": "Terrain resolution", "lidar": "LiDAR\u00a0{a}", "model": "terrain model {a}", "cell": "{a}\u00a0m", "cells": "{a}\u00a0m, in places {b}\u00a0m",
    "under": "less than a minute", "minutes": "about {m} min", "hours": "about {h} hours", "left": "{time} left",
    "steps": {"terrain": "Reading the terrain", "mounds": "Searching for mounds", "enclosures": "Searching for enclosures"},
    "loading": "Loading the scanner", "making": "Preparing the map", "reading": "Reading {name}", "cutting": "Preparing the terrain",

    "views": {"relief": "Relief", "satellite": "Satellite", "old": "Military map", "solid": "3D"},
    "ages": {"plans": ["1:20,000", ", 1916–1959"], "soviet": ["Soviet", ", 1:50,000"], "szathmari": ["Szathmári", ", 1:57,600, 1864"]},
    "maps": {
      "plans": "Planuri Directoare de Tragere 1:20,000, 1916–1959; Soviet maps 1:50,000 and 1:100,000",
      "soviet": "Soviet maps 1:50,000 and 1:100,000; Austrian map 1:200,000",
      "szathmari": "Szathmári's map 1:57,600, 1864: M. Ilie; Soviet maps 1:50,000 and 1:100,000"
    },
    "otherMaps": "Other military maps", "hues": "Local relief", "huesFull": "Red: higher than the ground around; blue: lower", "curtain": "Compare with the relief", "ran": "RAN sites", "ranFull": "National Archaeological Record of Romania", "ruler": "Measure a distance", "metres": "{d} m", "kilometres": "{d} km",
    "base": "Relief: RO-LiDAR GeoQuickView (A. Hegyi), data © ANCPI. Names: © OpenStreetMap contributors", "streets": "© OpenStreetMap contributors",
    "terrain": "Terrain: {name}", "heights": "© ANCPI, {a}", "through": "LAKI II: Mapterhorn", "pictured": "RO-LiDAR GeoQuickView (A. Hegyi), data © ANCPI", "surveys": {},

    "download": "Download", "terrainFile": "terrain",
    "files": {"xlsx": "Excel table", "kml": "Google Earth (KML)", "gpx": "GPS (GPX)", "geojson": "QGIS (GeoJSON)", "tif": "Terrain (GeoTIFF)", "html": "This page"},

    "shapes": {"mound": "Mound", "ring": "Circular enclosure", "semicircle": "Semicircular enclosure", "promontory": "Promontory enclosure", "ditch": "Ring ditch"}, "point": "Point",
    "levels": {"strong": "strong", "medium": "medium", "weak": "weak"},
    "card": "{level}, {size}", "high": "{h} m high", "wide": "{d} m across", "across": "about {d} m across", "about": "about {v}",
    "none": "Nothing found.", "nonePart": "Nothing found in the part that was scanned.", "nothing": "There is no terrain data here.",
    "partly": "Stopped before the whole area was scanned.", "nodata": "{a} of {b} km² have no terrain data and were not scanned.", "failed": "{a} of {b} km² could not be downloaded and were not scanned.",
    "silent": "The register of archaeological sites did not answer.",

    "facts": {"strength": "Signal", "rate": "False alarms", "size": "Size", "height": "Height", "base": "Diameter", "altitude": "Altitude", "commune": "Commune", "site": "Registered site", "here": "At the same spot", "terrain": "Terrain model"},
    "chance": "1 per {k} km²", "rarer": "none in {k} km²", "away": "{d} m away", "known": "Registered: {name}", "near": "{d} m from {name}",
    "unplaced": "position not recorded", "unnamed": "Unnamed site", "marked": "mound marked on the RAN map",
    "back": "Close", "before": "Previous", "after": "Next", "copy": "Copy", "copied": "Copied", "googleMaps": "Open in Google Maps",
    "turn": "The place in 3D", "times": "vertical exaggeration × {x}", "larger": "Open large", "smaller": "Close", "picture": "Save as picture",
    "winds": "N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW", "step": "contour interval {d} m", "profile": "profile: vertical exaggeration × {x}", "lit": "light from {d}",
    "noMap": "This picture could not be loaded.", "years": "Satellite pictures of other years", "noYears": "Not all years could be loaded.", "taken": "satellite picture of {d}", "flat": "This browser cannot draw in 3D.",

    "notFound": "No place called “{q}” was found in Romania.", "searchDown": "The place search is not answering. Tap the map instead.", "outside": "There is no terrain data outside Romania.",
    "slow": "Running without a graphics card. For a faster scan choose Runtime, Change runtime type, T4 GPU.", "blocked": "The browser blocked the new tab. Allow pop-ups for this page, then open the map again.",
    "lost": "The scanner is not answering.", "rerun": "If the notebook was disconnected, choose Runtime, Run all.", "broken": "The scanner could not be loaded: {e}", "broke": "The scan stopped because of an error: {e}",
    "closed": "The files of this terrain model are no longer open. Choose them again.", "guessed": "The file does not name its coordinate system; read as Stereo 70.",
    "problems": {
      "library": "Reading your own terrain needs one more library: pip install rasterio",
      "unreadable": "{file} could not be read as a terrain model. Use a GeoTIFF or an ASCII grid.",
      "crs": "{file} does not say which coordinate system it uses. Save it from QGIS as a GeoTIFF.",
      "units": "{file} is measured in {unit}; the scanner needs metres.",
      "coarse": "The cells of {file} are {cell} m wide; the scanner needs 5 m or finer.",
      "whole": "{file} holds whole numbers, not heights to the centimetre.",
      "large": "This terrain covers {km2} km²; the scanner takes up to {most} km² at a time. Cut out a part of it in QGIS.",
      "larger": "This terrain covers more than {most} km²; the scanner takes up to {most} km² at a time. Cut out a part of it in QGIS.",
      "empty": "There are no heights in {file}."
    },

    "tables": {
      "places": "Places", "about": "About", "scan": "Scan", "line": "{kind}, {level} signal, {size}", "measured": "measured", "approximate": "approximate", "marked": "mound marked on the map of the register",
      "columns": {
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
        "lat": "WGS 84",
        "lon": "WGS 84",
        "east": "In the system named in crs",
        "north": "In the system named in crs",
        "crs": "Coordinate system of east and north",
        "commune": "Commune or town",
        "county": "County",
        "siruta": "Code of the commune",
        "ran_code": "National Archaeological Record of Romania: code of the registered site at most 250 m away",
        "ran_name": "Its name",
        "ran_distance_m": "Distance to it, 0 inside its borders"
      },
      "score": "score",
      "rows": {"area": "Area", "borders": "Borders", "scanned": "Scanned", "date": "Date", "terrain": "Terrain", "mounds": "Search for mounds", "enclosures": "Search for enclosures", "sites": "Registered sites"},
      "borders": "{west} to {east} E, {south} to {north} N, Stereo 70 (EPSG:3844)", "scanned": "{a} of {b} km2", "own": "The user's own: {name}", "and": " and ",
      "ancpi": "ANCPI, {surveys}, 0.5 m, read in cells of 2 m", "shaded": "RO-LiDAR GeoQuickView (A. Hegyi), data ANCPI, {a}: heights worked back from shaded pictures",
      "model": "model {v}. {study}", "register": "National Archaeological Record of Romania (RAN), National Institute of Heritage"
    }
  },

  "ro": {
    "language": "Română", "locale": "ro-RO", "decimal": ",",
    "flag": "<path d='M0 0h15v30H0z' fill='#002b7f'/><path d='M15 0h15v30H15z' fill='#fcd116'/><path d='M30 0h15v30H30z' fill='#ce1126'/>",

    "title": "Scanner de tumuli și incinte", "place": "Localitate sau coordonate", "find": "Căutare", "own": "Model de teren propriu", "studies": "Studii:", "earlier": "Scanări anterioare", "forget": "Ștergere",
    "size": "Dimensiunea zonei", "km": "{k} km", "commune": "Comuna", "whole": "toată comuna", "square": "{k} × {k} km", "cover": "{a} km²", "here": "Zona selectată",
    "scan": "Scanare", "stop": "Oprire", "stopping": "Se oprește", "resume": "Continuare", "again": "Reîncercare", "fresh": "Scanare nouă", "open": "Deschiderea hărții",
    "kinds": {"mounds": "Tumuli", "enclosures": "Incinte"},
    "too": {"mounds": "Căutați și tumuli", "enclosures": "Căutați și incinte"},
    "counted": {
      "mounds": {"one": "{n} tumul", "few": "{n} tumuli", "other": "{n} de tumuli"}, "enclosures": {"one": "{n} incintă", "few": "{n} incinte", "other": "{n} de incinte"},
      "strong": {"one": "{n} puternic", "few": "{n} puternice", "other": "{n} puternice"}, "medium": {"one": "{n} mediu", "few": "{n} medii", "other": "{n} medii"}, "weak": {"one": "{n} slab", "few": "{n} slabe", "other": "{n} slabe"}
    },

    "fine": "Rezoluția modelului de teren", "lidar": "LiDAR\u00a0{a}", "model": "model de teren {a}", "cell": "{a}\u00a0m", "cells": "{a}\u00a0m, pe alocuri {b}\u00a0m",
    "under": "sub un minut", "minutes": "circa {m} min", "hours": "circa {h} ore", "left": "mai durează {time}",
    "steps": {"terrain": "Se citește modelul de teren", "mounds": "Se caută tumuli", "enclosures": "Se caută incinte"},
    "loading": "Se încarcă scannerul", "making": "Se pregătește harta", "reading": "Se citește {name}", "cutting": "Se pregătește modelul de teren",

    "views": {"relief": "Relief", "satellite": "Satelit", "old": "Hartă militară", "solid": "3D"},
    "ages": {"plans": ["Planuri de tragere", ", 1:20.000, 1916–1959"], "soviet": ["Sovietică", ", 1:50.000"], "szathmari": ["Szathmári", ", 1:57.600, 1864"]},
    "maps": {
      "plans": "Planurile Directoare de Tragere 1:20.000, 1916–1959; hărțile sovietice 1:50.000 și 1:100.000",
      "soviet": "Hărțile sovietice 1:50.000 și 1:100.000; harta austriacă 1:200.000",
      "szathmari": "Harta lui Szathmári 1:57.600, 1864: M. Ilie; hărțile sovietice 1:50.000 și 1:100.000"
    },
    "otherMaps": "Alte hărți militare", "hues": "Relief local", "huesFull": "Roșu: mai sus decât terenul din jur; albastru: mai jos", "curtain": "Comparație cu relieful", "ran": "Situri RAN", "ranFull": "Repertoriul Arheologic Național", "ruler": "Măsurarea distanței", "metres": "{d} m", "kilometres": "{d} km",
    "base": "Relief: RO-LiDAR GeoQuickView (A. Hegyi), date © ANCPI. Toponime: © contribuitorii OpenStreetMap", "streets": "© contribuitorii OpenStreetMap",
    "terrain": "Teren: {name}", "heights": "© ANCPI, {a}", "through": "LAKI II: Mapterhorn", "pictured": "RO-LiDAR GeoQuickView (A. Hegyi), date © ANCPI", "surveys": {"LAKI II, from Mapterhorn": "LAKI II, prin Mapterhorn"},

    "download": "Descărcare", "terrainFile": "teren",
    "files": {"xlsx": "Tabel Excel", "kml": "Google Earth (KML)", "gpx": "GPS (GPX)", "geojson": "QGIS (GeoJSON)", "tif": "Model de teren (GeoTIFF)", "html": "Această pagină"},

    "shapes": {"mound": "Tumul", "ring": "Incintă circulară", "semicircle": "Incintă semicirculară", "promontory": "Promontoriu barat", "ditch": "Șanț circular"}, "point": "Punct",
    "levels": {"strong": "puternic", "medium": "mediu", "weak": "slab"},
    "card": "semnal {level}\n{size}", "high": "{h} m înălțime", "wide": "{d} m diametru", "across": "circa {d} m", "about": "circa {v}",
    "none": "Nu s-a găsit nimic.", "nonePart": "Nu s-a găsit nimic în partea scanată.", "nothing": "Aici nu există date de teren.",
    "partly": "Scanarea a fost oprită înainte de a acoperi toată zona.", "nodata": "Pentru {a} din {b} km² nu există date de teren; nu au fost scanați.", "failed": "{a} din {b} km² nu au putut fi descărcați și nu au fost scanați.",
    "silent": "Repertoriul Arheologic Național nu a răspuns.",

    "facts": {"strength": "Semnal", "rate": "Alarme false", "size": "Dimensiune", "height": "Înălțime", "base": "Diametru", "altitude": "Altitudine", "commune": "Localizare", "site": "Sit înscris", "here": "În același loc", "terrain": "Model de teren"},
    "chance": "1 la {k} km²", "rarer": "niciuna pe {k} km²", "away": "la {d} m", "known": "În RAN: {name}", "near": "la {d} m de {name}",
    "unplaced": "coordonate neprecizate", "unnamed": "Sit fără denumire", "marked": "tumul marcat pe harta RAN",
    "back": "Închidere", "before": "Locul anterior", "after": "Locul următor", "copy": "Copiere", "copied": "Copiat", "googleMaps": "Deschidere în Google Maps",
    "turn": "Locul în 3D", "times": "exagerare verticală × {x}", "larger": "Mărire", "smaller": "Închidere", "picture": "Salvare ca imagine",
    "winds": "N NNE NE ENE E ESE SE SSE S SSV SV VSV V VNV NV NNV", "step": "echidistanța curbelor de nivel {d} m", "profile": "profil: exagerare verticală × {x}", "lit": "iluminare dinspre {d}",
    "noMap": "Imaginea nu a putut fi încărcată.", "years": "Imagini satelitare din alți ani", "noYears": "Nu toți anii s-au încărcat.", "taken": "imagine satelitară din {d}", "flat": "Acest browser nu poate afișa în 3D.",

    "notFound": "„{q}” nu s-a găsit în România.", "searchDown": "Căutarea localităților nu răspunde. Alegeți locul direct pe hartă.", "outside": "În afara României nu există date de teren.",
    "slow": "Rulează fără placă grafică. Pentru o scanare mai rapidă, alegeți Execuție (Runtime), Schimbați tipul execuției (Change runtime type), T4 GPU.", "blocked": "Browserul a blocat fila nouă. Permiteți ferestrele pop-up pentru această pagină, apoi deschideți din nou harta.",
    "lost": "Scannerul nu răspunde.", "rerun": "Dacă notebookul a fost deconectat, alegeți Execuție (Runtime), Executați-le pe toate (Run all).", "broken": "Scannerul nu a putut fi încărcat: {e}", "broke": "Scanarea s-a oprit din cauza unei erori: {e}",
    "closed": "Fișierele acestui model de teren nu mai sunt deschise. Alegeți-le din nou.", "guessed": "Fișierul nu își precizează sistemul de coordonate; a fost citit ca Stereo 70.",
    "problems": {
      "library": "Pentru un model de teren propriu mai este necesară o bibliotecă: pip install rasterio",
      "unreadable": "{file} nu a putut fi citit ca model de teren. Folosiți un fișier GeoTIFF sau ASCII Grid.",
      "crs": "{file} nu își precizează sistemul de coordonate. Salvați-l din QGIS ca GeoTIFF.",
      "units": "{file} are ca unitate de măsură „{unit}”; scannerul are nevoie de metri.",
      "coarse": "{file} are celule de {cell} m; scannerul are nevoie de celule de cel mult 5 m.",
      "whole": "{file} conține numai numere întregi; scannerul are nevoie de altitudini cu precizie de centimetri.",
      "large": "Modelul de teren acoperă {km2} km²; scannerul primește cel mult {most} km² o dată. Decupați o parte din el în QGIS.",
      "larger": "Modelul de teren acoperă peste {most} km²; scannerul primește cel mult {most} km² o dată. Decupați o parte din el în QGIS.",
      "empty": "{file} nu conține altitudini."
    },

    "tables": {
      "places": "Locuri", "about": "Despre", "scan": "Scanare", "line": "{kind}, semnal {level}, {size}", "measured": "măsurate", "approximate": "aproximative", "marked": "tumul marcat pe harta RAN",
      "columns": {
        "nr": "M: tumuli, E: incinte; fiecare de la semnalul cel mai puternic la cel mai slab",
        "tip": "Tipul, după forma din relief",
        "semnal": "Tumuli: puternic = tumul probabil, mediu = merită reverificat, slab = pe versant, unde căutarea nu a fost testată. Incinte: după frecvența alarmelor false",
        "inaltime_m": "Tumuli: înălțimea față de terenul din jur",
        "diametru_m": "Tumuli: diametrul bazei. Incinte: al cercului sau al ferestrei în care a fost văzut locul, nu o măsurătoare",
        "volum_m3": "Tumuli: volumul deasupra terenului din jur",
        "panta_grade": "Tumuli: panta terenului din jur",
        "altitudine_m": "Altitudinea din modelul de teren",
        "alarme_false_la_100_km2": "Incinte: semnale cel puțin la fel de puternice pe teren fără situri cunoscute",
        "alte_forme": "Incinte: alte forme văzute în același loc",
        "acelasi_loc": "Tumuli: incintele din jur. Incinte: tumulii din interior",
        "rezolutie": "Rezoluția modelului de teren",
        "inaltimi": "măsurate, sau aproximative unde au fost reconstituite din imagini cu relief umbrit",
        "lat": "WGS 84",
        "lon": "WGS 84",
        "est": "În sistemul din coloana crs",
        "nord": "În sistemul din coloana crs",
        "crs": "Sistemul de coordonate pentru est și nord",
        "comuna": "Comuna sau orașul",
        "judet": "Județul",
        "siruta": "Codul SIRUTA al comunei",
        "cod_ran": "Repertoriul Arheologic Național: codul sitului înscris aflat la cel mult 250 m",
        "denumire_ran": "Denumirea sitului",
        "distanta_ran_m": "Distanța până la sit, 0 în interiorul limitelor lui"
      },
      "score": "scor",
      "rows": {"area": "Zona", "borders": "Limite", "scanned": "Suprafață scanată", "date": "Data", "terrain": "Teren", "mounds": "Căutarea tumulilor", "enclosures": "Căutarea incintelor", "sites": "Situri înscrise"},
      "borders": "{west}–{east} E, {south}–{north} N, Stereo 70 (EPSG:3844)", "scanned": "{a} din {b} km²", "own": "Model de teren propriu: {name}", "and": " și ",
      "ancpi": "ANCPI, {surveys}, 0,5 m, citit în celule de 2 m", "shaded": "RO-LiDAR GeoQuickView (A. Hegyi), date ANCPI, {a}: altitudini reconstituite din imagini cu relief umbrit",
      "model": "model {v}. {study}", "register": "Repertoriul Arheologic Național (RAN), Institutul Național al Patrimoniului"
    }
  }
};
