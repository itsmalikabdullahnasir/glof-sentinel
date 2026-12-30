# Data sources

`lakes.geojson` is built by `pipeline/scripts/build_seed_lakes.py`. Each polygon is the **maximum search area** for a lake, not its measured outline.

| Lake | Extent source |
|---|---|
| Karambar, Attabad, Borith | HKH-PK-2020 inventory outline plus 100 m |
| Shisper | Sentinel-2 water outlines, 31 May 2019 and 5 May 2022 combined, plus 50 m |
| Passu, Badswat | Sentinel-2 water outline, 17 August 2026, plus 100 m |

## HKH-PK-2020 glacial lake inventory

- Siddique et al., [Zenodo, doi:10.5281/zenodo.15476013](https://doi.org/10.5281/zenodo.15476013), CC BY 4.0, made from September 2020 PlanetScope imagery.
- Save `HKH-PK.zip` in `data/raw/` (not committed). MD5: `3a853833bfe35de751abcb93e544c15e`.
- The Zenodo page says the projection is EPSG:4326. The file is actually UTM zone 43N (EPSG:32643), so the code reads the projection from the file.
- 103 of its 8,808 polygons have invalid geometry and are repaired on load.
- It has no outline for Shisper, Passu or Badswat.

## Sentinel-2

Contains modified Copernicus Sentinel data (2018-2024, 2026), read through Microsoft Planetary Computer.

## Elevation

Copernicus DEM GLO-30 (European Space Agency, from the TanDEM-X mission of DLR and Airbus), read through Microsoft Planetary Computer and used to find mountain shadow. The elevation files are not committed. It was measured between 2010 and 2015, so it does not show newer lakes such as Attabad's full extent or Shisper. 

[Its licence](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf) asks for this credit: produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30.

## Surface water history

JRC Global Surface Water 1984-2020 (European Commission Joint Research Centre and Google), read through Microsoft Planetary Computer. It was used once, to choose dry test sites with no recorded water. The sites are in `validation/dry_sites.geojson`.

## Notes from checking the lakes by eye

- Attabad's northern arm is now mostly silt, so only its main basin is a good stable comparison.
- Water in Passu Lake is partly muddy, and the simple water index misses some of it.

## Files made for the website

| File | Made by | Content |
|---|---|---|
| `summary.json` | `summarise.py` | Latest trusted area and late summer comparison of each lake |
| `views/` | `export_views.py` | One late summer image and lake outline per lake and year |
| `land/` | `export_land.py` | The ground around each lake for the 3D view: heights as a PNG (metres above the lowest point = (red × 256 + green) / 10), a satellite picture and `land.json`. Contains Copernicus DEM GLO-30 and modified Sentinel-2 data |
| `settlements.json` | `find_settlements.py` | OpenStreetMap places near the river, up to 30 km below each lake. Not a flood zone. © OpenStreetMap contributors, ODbL |
| `lake_notes.json` | written by hand | A short note on each lake |
| `validation/hand_outlines.geojson` | drawn by hand | Chatiboi on 1 October 2025, where the method counted glacier ice as water |

## Published Shisper areas

`validation/shisper_published.csv` holds areas quoted in the text of Lovell & Muhammad (2025), *Journal of Glaciology*, [doi:10.1017/jog.2024.80](https://doi.org/10.1017/jog.2024.80), CC BY 4.0. The paper often gives a period ("late May") and not a day, so the `start` and `end` dates are my reading of its wording. `use` separates the season used to design the method from the ones used to test it.

The authors' mapped outlines are at [doi:10.17029/f65b69a0-180f-470f-b79e-61c71b18e147](https://doi.org/10.17029/f65b69a0-180f-470f-b79e-61c71b18e147) (CC BY 4.0). The site blocks automated downloads, so they are not used yet.

## Lake watch list

The 14 lakes added in December 2026 were picked from the potentially dangerous glacial lakes monitored by SUPARCO: [map, 2 July 2026](https://space4climate.gov.pk/glof-status-update/) and [area table, 5 August 2026](https://space4climate.gov.pk/glof-monitoring-status-05-august-2026/). Only the choice of lakes and the lake numbers (`suparco_id`) come from there. It gives no coordinates, so each lake was matched to the 2020 inventory by map position and area. A lake being on that list is SUPARCO's judgement, not a hazard rating by this project. Some lake names come from OpenStreetMap (© OpenStreetMap contributors, ODbL). "Lake near ..." means that no name was found.
