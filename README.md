# Mound and enclosure scanner

Finds burial mounds and earthwork enclosures in LiDAR and other terrain models: anywhere in Romania, or in your own.

## [Open the scanner](https://obuobuhub.github.io/mound-enclosure-scanner/)

It runs in your browser, on a computer, a tablet or a phone, with nothing to install, in English or
[Romanian](https://obuobuhub.github.io/mound-enclosure-scanner/?lang=ro). The map is the relief of the whole country. A line that can
be moved divides it in two, with the relief, satellite pictures or an old military map on either side: Romanian 1:20,000 (1916–1959) and
1:25,000 (1975–1992), Soviet 1:50,000 and, for Oltenia and Muntenia, Szathmári's of 1864, 1:57,600.

[![The relief of Romania beside the military topographic map of 1975–1992](assets/figs/country.jpg)](https://obuobuhub.github.io/mound-enclosure-scanner/)

Choose a place, what to look for, and a square or a whole commune. The scanned ground is coloured by its local height, in colours that
can be switched off, and what was found is marked on it. Each place opens in four views side by side: relief, satellite pictures of
several years, military maps and 3D, with the relief or the satellite picture on it. The title of a view changes what it shows, so that
two old maps can stand beside the relief. Next to them are a profile of the ground, its size and its coordinates.

[![A mound in a page saved from the scanner](assets/figs/scanner.jpg)](https://obuobuhub.github.io/mound-enclosure-scanner/)

The *3D* button above the map raises the ground that it shows: all that was scanned, with what was found standing on it, or any other square of
the country, 250 m to 10 km wide. A click on a place opens it from there. Cells go from 0.5 m, for one place, to 8 m, for a square of 10 km;
seen from near, the part in view is read again in finer ones, down to 0.5 m, with a sharper satellite picture. Opened large, the 3D is a table
to work at:

[![A profile across Sarmizegetusa Regia, in 3D](assets/figs/site.jpg)](https://obuobuhub.github.io/mound-enclosure-scanner/?e=368255&n=459468&size=500&name=Sarmizegetusa+Regia)

- **Measuring, along and up.** A profile gives the horizontal and the slope distance, the level difference, the slope, the azimuth and the
  section of the ground. An outline gives the area, the perimeter, the length and width, the height above its base and the volume. A point
  gives its coordinates and its altitude. What is drawn on the ground shows on the maps as well.
- **Light and relief.** Hillshade with a chosen azimuth and elevation, or from several directions; vertical exaggeration, micro-relief, smoothing
  and contours. A slider shows the relief beside the satellite picture.
- **Files.** A picture with its measures and sources (PNG); what was drawn, for QGIS (GeoJSON), Google Earth (KML) and CAD (DXF), and its
  coordinates (CSV); the terrain model (GeoTIFF) where its heights are published; a solid for 3D printing (STL). Outlines in GeoJSON and KML
  can be opened and edited.

How the ground is worked out is described in [*3D site model*](https://github.com/ObuObuHub/lidar-site-3d#heights).

*Download* gives an Excel table, points for Google Earth and GPS, GeoJSON for GIS, the terrain model (GeoTIFF) where its heights are
published, and the page itself, which opens anywhere.

*Scan my own terrain model* takes a GeoTIFF or an ASCII grid from any country, in any coordinate system, with cells of 5 m or finer.

<sub>Or [in Google Colab](https://colab.research.google.com/github/ObuObuHub/mound-enclosure-scanner/blob/main/demo.ipynb).</sub>

## What it looks for

| | Burial mounds | Enclosures |
|---|---|---|
| Shapes | mounds 16 m across or wider | circular, semicircular and promontory enclosures; ring ditches |
| *Strong* signal | a probable mound | at most one like it per 10 km² of ground without known sites |
| *Medium* | worth a second look | at most one per 3 km² |
| *Weak* | on a slope steeper than 6°, where the search was not tested | at most one per km² |
| Measured | height, diameter, volume, slope of the ground | distance across |
| Learned from | 1,959 mounds of Denmark and south-west Romania | 363 enclosures of Poland, Germany, Czechia and Scotland |
| Tested in | [*Detecting burial mounds in Romanian LiDAR*](https://github.com/ObuObuHub/tumulus-lidar-detector/blob/main/STUDY.md) | [*Detecting earthwork enclosures in LiDAR with few training examples*](https://github.com/ObuObuHub/enclosure-lidar-detector) |

A signal is a place to check, not a site: only fieldwork confirms it. In south-west Romania, places near a mound used in training are
judged by a version of the model that has not seen it.

## Terrain resolution

![Resolution of the terrain models across Romania](assets/figs/resolution.png)

The scanner opens with this map and gives the resolution before each scan. At 0.5 m and 1 m the terrain model is airborne LiDAR, with
patches of 5 m in the 1 m part; elsewhere it comes
[mostly from aerial photographs](https://www.cartografie.ro/index.php/ro/avize-receptii/item/248-generarea-actualizarea-modelului-digital-al-terenului-pentru-intreaga-suprafata-a-romaniei),
with LiDAR along some of the rivers. The finer it is, the more is found: of the mounds that still rise 1 m or more, about three in four at
0.5 m and about half at 5 m.

Where the map says 0.5 m the scanner reads measured heights: Dolj, Gorj, Mehedinți and Caraș-Severin (LAKI III), Arad, Bihor, Hunedoara and
part of Alba (LAKI II). For the rest of the country only shaded pictures of the terrain are available at present, and the relief is worked
back from them. Heights there are approximate and as a rule too low: in the west, where both can be compared, mounds came out at 0.6 of their
measured height (median of 51).

## On your computer

```
pip install -r requirements.txt
python -m scanner
```

opens the scanner in your browser. Scans are kept in `~/lidar-scans`; terrain is downloaded as needed.

## Data and credits

- **Terrain:** *LAKI III* airborne LiDAR, © ANCPI, for the counties of Dolj, Gorj, Mehedinți and Caraș-Severin, from
  [`tumulus-lidar-tiles`](https://github.com/ObuObuHub/tumulus-lidar-tiles); in the browser, averaged to cells of 2 m. *LAKI II* airborne
  LiDAR, © ANCPI, for Arad, Bihor, Hunedoara and part of Alba, from [Mapterhorn](https://mapterhorn.com/attribution), under the Romanian Open
  Government License (OGL-ROU-1.0). For the rest of Romania, and for most of the relief on the map,
  [*RO-LiDAR GeoQuickView*](https://experience.arcgis.com/experience/a48e1284ad9f4b4cb8bb75bd96f57d49/page/webapp), A. Hegyi ([arXiv:2606.08876](https://arxiv.org/abs/2606.08876)), data
  © ANCPI, read from its web maps as needed; the broad shape of the land from [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (Mapzen), produced using
  Copernicus data and information funded by the European Union (EU-DEM), and SRTM, courtesy of the U.S. Geological Survey.
- **Mounds and enclosures used in training:** listed in the two studies.
- **In the scanner:** satellite pictures, powered by [Esri](https://www.esri.com), the earlier ones from its
  [World Imagery Wayback](https://livingatlas.arcgis.com/wayback/) archive; old maps from
  [geo-spatial.org](https://www.geo-spatial.org/vechi/articole/eHarta), eHarta, CC BY-SA: *Planuri Directoare de Tragere* 1:20,000
  (1916–1959), its sheets joined in `romania-20k-tiles` ([1](https://github.com/ObuObuHub/romania-20k-tiles-1), [2](https://github.com/ObuObuHub/romania-20k-tiles-2), [3](https://github.com/ObuObuHub/romania-20k-tiles-3), [4](https://github.com/ObuObuHub/romania-20k-tiles-4), [5](https://github.com/ObuObuHub/romania-20k-tiles-5), [6](https://github.com/ObuObuHub/romania-20k-tiles-6), [7](https://github.com/ObuObuHub/romania-20k-tiles-7), [8](https://github.com/ObuObuHub/romania-20k-tiles-8)),
  Soviet maps 1:50,000 and 1:100,000, Austrian map 1:200,000 (1910), each filled from the others where a sheet is missing;
  the topographic map 1:25,000 (1975–1992, Direcția Topografică Militară; most sheets surveyed in
  [1974–1978](https://www.geomil.ro/maps/20)), from
  [Institutul Național al Patrimoniului](https://culturalia.ro/), Culturalia, CC BY-SA 4.0, its sheets joined in `romania-25k-tiles`
  ([1](https://github.com/ObuObuHub/romania-25k-tiles-1), [2](https://github.com/ObuObuHub/romania-25k-tiles-2), [3](https://github.com/ObuObuHub/romania-25k-tiles-3), [4](https://github.com/ObuObuHub/romania-25k-tiles-4), [5](https://github.com/ObuObuHub/romania-25k-tiles-5), [6](https://github.com/ObuObuHub/romania-25k-tiles-6), [7](https://github.com/ObuObuHub/romania-25k-tiles-7), [8](https://github.com/ObuObuHub/romania-25k-tiles-8), [9](https://github.com/ObuObuHub/romania-25k-tiles-9));
  Szathmári's map of Wallachia 1:57,600 (1864), its sheets put together by [Mihai Ilie](https://github.com/iliemihai/harta-1864);
  borders of communes © ANCPI, CC BY 4.0; names of places (`scanner/names.json`,
  ODbL), place search and the map abroad © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors; maps drawn with
  [Leaflet](https://leafletjs.com).
- Author: **Chiper-Leferman Andrei** (ObuObuHub). Special thanks to **Dr. Alexandru Hegyi** and **Dr. Mehdi Nourelahi** for their guidance
  and advice.

## Cite

The study behind the places you use:

- Mounds: Chiper-Leferman, A. (2026). *Detecting burial mounds in Romanian LiDAR*. Zenodo. https://doi.org/10.5281/zenodo.25642065
- Enclosures: Chiper-Leferman, A. (2026). *Detecting earthwork enclosures in LiDAR with few training examples*.
  https://github.com/ObuObuHub/enclosure-lidar-detector

## License

Code: **MIT** ([LICENSE](LICENSE)). Model weights, docs and figures: **CC-BY-4.0**, with attribution to Chiper-Leferman Andrei; the figures
with old maps: **CC-BY-SA-3.0**, with attribution to geo-spatial.org as well.
