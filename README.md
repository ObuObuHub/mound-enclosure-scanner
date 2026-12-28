# Mound and enclosure scanner

Finds burial mounds and earthwork enclosures in airborne LiDAR, anywhere in Romania or in your own terrain model.

## [Open the scanner](https://obuobuhub.github.io/mound-enclosure-scanner/)

It runs in your browser, on a computer, a tablet or a phone, with nothing to install: choose a place, what to look for, and a square
or a whole commune. What was found is shown on the relief, beside a satellite picture or the military map of 1916–1959. Each place
opens in four views side by side, relief, satellite, military map and 3D, with a profile of the ground, its size and coordinates, and
the registered site it belongs to, if there is one.

*Download* gives an Excel table, points for Google Earth and GPS, GeoJSON for GIS, the terrain model (GeoTIFF) where its heights are
published, and the page itself, which opens anywhere.

*Scan my own terrain model* takes a GeoTIFF or an ASCII grid from any country, in any coordinate system, with cells of 5 m or finer.

<sub>Or [in Google Colab](https://colab.research.google.com/github/ObuObuHub/mound-enclosure-scanner/blob/main/demo.ipynb).</sub>

[![A mound in a page saved from the scanner](assets/figs/scanner.jpg)](https://obuobuhub.github.io/mound-enclosure-scanner/)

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

## LiDAR resolution

![Resolution of the LiDAR terrain models across Romania](assets/figs/resolution.png)

The scanner opens with this map and gives the resolution before each scan. The finer it is, the more is found: of the mounds that still
rise 1 m or more, about three in four at 0.5 m and about half at 5 m.

Outside the four counties whose heights are published (Dolj, Gorj, Mehedinți and Caraș-Severin) the relief is worked back from shaded
pictures, so heights there are approximate, as a rule too low.

## On your computer

```
pip install -r requirements.txt
python -m scanner
```

opens the scanner in your browser. Scans are kept in `~/lidar-scans`; terrain is downloaded as needed.

## Data and credits

- **Terrain:** *LAKI III* airborne LiDAR, © ANCPI, for the counties of Dolj, Gorj, Mehedinți and Caraș-Severin, from
  [`tumulus-lidar-tiles`](https://github.com/ObuObuHub/tumulus-lidar-tiles); in the browser, averaged to cells of 2 m. For the rest of
  Romania, *RO-LiDAR GeoQuickView*, A. Hegyi ([arXiv:2606.08876](https://arxiv.org/abs/2606.08876)), data © ANCPI, read from its web maps
  as needed; the broad shape of the land from [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (Mapzen), produced using
  Copernicus data and information funded by the European Union (EU-DEM), and SRTM, courtesy of the U.S. Geological Survey.
- **Mounds and enclosures used in training:** listed in the two studies.
- **In the scanner:** satellite pictures, powered by [Esri](https://www.esri.com); military maps 1:20,000 (*Planuri Directoare de
  Tragere*, 1916–1959) from [geo-spatial.org](https://www.geo-spatial.org/vechi/articole/eHarta), eHarta, CC BY-SA; registered sites from
  RAN, National Institute of Heritage; borders of communes © ANCPI, CC BY 4.0; base map and place search © OpenStreetMap contributors; maps
  drawn with [Leaflet](https://leafletjs.com).
- Author: **Chiper-Leferman Andrei** (ObuObuHub). Special thanks to **Dr. Alexandru Hegyi** and **Dr. Mehdi Nourelahi** for their guidance
  and advice.

## Cite

The study behind the places you use:

- Mounds: Chiper-Leferman, A. (2026). *Detecting burial mounds in Romanian LiDAR*. Zenodo. https://doi.org/10.5281/zenodo.25642065
- Enclosures: Chiper-Leferman, A. (2026). *Detecting earthwork enclosures in LiDAR with few training examples*.
  https://github.com/ObuObuHub/enclosure-lidar-detector

## License

Code: **MIT** ([LICENSE](LICENSE)). Model weights, docs and figures: **CC-BY-4.0**, with attribution to Chiper-Leferman Andrei.
