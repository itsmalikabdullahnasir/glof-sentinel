# Milestone 1 results

29 December 2026

| Item | State |
|---|---|
| Public repo and Python package | Done |
| Five seed lakes | Done; each outline checked against imagery |
| Database schema, access rules, seed data | Done; tested in a local PostGIS database |
| Hosted Supabase project | Created later the same day; see [milestone 5](milestone-5.md) |
| Supabase security advisors | Run on the hosted project: nothing about the tables or access rules |

## Seed lakes

| Lake | Outline area | Outline from |
|---|---|---|
| Shisper | 0.38 km² | Sentinel-2, 5 May 2022 |
| Passu | 0.08 km² | Sentinel-2, 17 August 2026 |
| Badswat | 0.91 km² | Sentinel-2, 17 August 2026 |
| Karambar | 2.65 km² | 2020 inventory |
| Attabad | 3.93 km² | 2020 inventory |

These outlines only set where the pipeline searches. They are not validated measurements.

## Findings

- The inventory is in UTM zone 43N, although its Zenodo page says EPSG:4326.
- It has no outline for Shisper, Passu or Badswat, so Karambar and Attabad will be the inventory comparison lakes.
- Part of Passu Lake is muddy and is missed by the simple water index. Milestone 2 needs to handle this.

## Run the checks

```bash
cd pipeline && ../.venv/Scripts/python -m pytest
bash supabase/tests/run_local.sh   # from the repo root, needs Docker
```

The database test uses a small stand-in for Supabase's login functions. It must be repeated on the hosted project.
