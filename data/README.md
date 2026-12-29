# Data sources

`lakes.geojson` is built by `pipeline/scripts/build_seed_lakes.py`. Each polygon is the **maximum search area** for a lake, not its measured outline.

| Lake | Extent source |
|---|---|
| Karambar, Attabad | HKH-PK-2020 inventory outline plus 100 m |
| Shisper | Sentinel-2 water outline, 5 May 2022, plus 50 m |
| Passu, Badswat | Sentinel-2 water outline, 17 August 2026, plus 100 m |

## HKH-PK-2020 glacial lake inventory

- Siddique et al., [Zenodo, doi:10.5281/zenodo.15476013](https://doi.org/10.5281/zenodo.15476013), CC BY 4.0, made from September 2020 PlanetScope imagery.
- Save `HKH-PK.zip` in `data/raw/` (not committed). MD5: `3a853833bfe35de751abcb93e544c15e`.
- The Zenodo page says the projection is EPSG:4326. The file is actually UTM zone 43N (EPSG:32643), so the code reads the projection from the file.
- 103 of its 8,808 polygons have invalid geometry and are repaired on load.
- It has no outline for Shisper, Passu or Badswat.

## Sentinel-2

Contains modified Copernicus Sentinel data (2022, 2026), read through Microsoft Planetary Computer.

## Notes from checking the lakes by eye

- Attabad's northern arm is now mostly silt, so only its main basin is a good stable comparison.
- Water in Passu Lake is partly muddy, and the simple water index misses some of it.
