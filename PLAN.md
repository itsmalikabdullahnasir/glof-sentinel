# GLOF Sentinel: plan

Status: **approved** (29 December 2026) and built. The website is live at https://glof-sentinel.vercel.app. Still open: the first upload to the private Supabase database, and seeing the first scheduled weekly run. Results: [milestone 1](docs/milestone-1.md), [2](docs/milestone-2.md), [3](docs/milestone-3.md), [4](docs/milestone-4.md), [5](docs/milestone-5.md).

This is the original plan. What was built differs in four ways:

- **The public site reads files, not the database.** The weekly job commits its results to this repository and Vercel rebuilds the site. The database only holds private flags for review.
- **Settlements** are in `data/settlements.json`, so the `villages` and `lake_villages` tables are empty.
- **The "new water body" flag was not built.** The program only looks inside the search area of known lakes.
- **Radar is not used in the weekly job,** because it was only reliable at Karambar.

An open, weekly, reproducible tracker of glacial lake area in Gilgit-Baltistan and Chitral.

> Unofficial. Follow NDMA/GBDMA/PMD advisories. All areas are estimates with stated uncertainty.

## 1. What I tested before writing this

### Data access

Checked at Shisper Lake, without an account or API key.

| Source | Result |
|---|---|
| Sentinel-2 L2A | Works. 87 items in 2026, 35 with under 30% tile cloud. Latest: 27 Dec 2026 |
| Sentinel-1 RTC | Works. 91 items in 2026. Latest: 28 Dec 2026 |
| Sentinel-1 GRD | Works. 100 items in 2026. Latest: 28 Dec 2026 |
| PlanetScope lake inventory, Sept 2020 | [Zenodo record](https://doi.org/10.5281/zenodo.15476013): 8,808 lakes, shapefile, 4.6 MB, CC BY 4.0. Downloaded and checked |

### Trial measurement: Shisper Lake, May 2022

Compared with the manually mapped areas in [Lovell & Muhammad (2025)](https://doi.org/10.1017/jog.2024.80). All values are km².

| Date | Published | NDWI > 0 | NDWI > 0.1 | NDWI + Otsu | MNDWI + Otsu |
|---|---|---|---|---|---|
| 5 May (full) | 0.38 ± 4% | 0.35 | 0.15 | 0.34 | 0.31 |
| 10 May (mostly drained) | 0.09 ± 6% | 0.27 | 0.11 | 1.85 | 0.25 |
| 25 May (nearly empty) | about 0.02 ± 25% | 0.13 | 0.001 | 1.88 | 0.16 |

My columns use the scene classification (SCL) cloud mask. The published figures came to me through an automated reading of the paper, so I will check them against its data files in milestone 2.

What this shows:

1. **A full lake is measurable.** NDWI was within about 10% of the published area.
2. **No single threshold worked on all three dates.** After drainage, wet sediment and stranded ice probably look like water. Otsu fails when there is little water in the crop, because it splits other surfaces instead.
3. **The snow mask must not be applied blindly.** SCL labelled 68% of the detected lake as snow/ice (class 11) on 5 May, and the same label covered the lake centre on 10 and 25 May. Masking snow, as the brief suggests, would have removed most of the lake.
4. **Clouds can hide part of a lake.** On 5 May, NDWI > 0 gave 0.35 km² with the cloud mask and 0.40 without it.

This is one lake over three dates, so it guides the design but does not prove accuracy.

## 2. Changes from the brief

| Brief | Plan | Reason |
|---|---|---|
| Otsu threshold | A fixed threshold on smoothed NDWI | Findings 1 and 2, and the milestone 2 tests |
| SCL masks cloud and snow | SCL masks cloud and shadow only; snow/ice becomes a warning flag | Finding 3 |
| Largest water body touching the seed point | All water bodies inside a hand-checked maximum lake extent | Glacier ice can split a lake; the extent stops the mask spreading down the valley |
| Sentinel-1 GRD | Sentinel-1 RTC first, GRD only as a fallback | RTC is already terrain-corrected, which matters in steep valleys |
| Radar covers frozen weeks | Frozen lakes are recorded as `frozen` with no area | Radar sees through cloud, but does not reliably show water under ice |
| Flag growth only | Also flag sudden shrinkage | A rapid drop can mean the lake has drained in a flood |
| 24 lakes unfrozen (June 2026) | Quote as a dated figure | [Tribune](https://tribune.com.pk/story/2631768/unfrozen-glacial-lakes-in-pakistan-rise-to-105) reported 105 by late September |

## 3. Architecture

```mermaid
flowchart LR
  PC[Planetary Computer<br/>Sentinel-2 and Sentinel-1] --> P[Python pipeline]
  L[lakes.geojson] --> P
  GH[GitHub Actions<br/>weekly + manual] --> P
  P -->|service key| DB[(Supabase Postgres + PostGIS)]
  P --> ST[(Supabase Storage<br/>PNG + GeoJSON)]
  DB --> W[Next.js on Vercel]
  ST --> W
  W --> V[Public map, charts, CSV/JSON]
  W --> A[Admin flag review]
```

- **Pipeline:** Python 3.12 (already installed), `pystac-client`, `odc-stac`, `scipy`, `shapely`, `pytest`. It reads only the pixels around each lake, never whole scenes.
- **Website:** Next.js App Router, TypeScript, Tailwind, shadcn/ui, MapLibre GL.
- **Dry-run mode:** the pipeline can write to local files, so milestone 2 needs no cloud services.

```text
glof-sentinel/
  pipeline/    Python package and tests
  data/        lakes.geojson and source notes
  supabase/    migrations
  web/         Next.js app
  .github/     weekly workflow
```

## 4. Measurement method

1. Search for new scenes. Keep one per acquisition: the archive holds duplicates from different processing versions, and the newest version wins.
2. Convert to reflectance, applying the -1000 offset for processing baseline 04.00 and later. Missing this would create a false jump in the time series.
3. Mask cloud and shadow. Record how much of the maximum lake extent was visible.
4. Give each pixel a water probability from a small logistic model, keep those above 0.3, and drop specks. This replaced fixed NDWI thresholds, which failed on dark lakes. All parts of a split lake are counted.
5. Reject or downgrade observations with poor visibility, snow/ice labels, or disagreement between the two indices.
6. If Sentinel-2 is unusable that week, try Sentinel-1 using the same orbit direction each time. Mark lakes in radar shadow as unsuitable.
7. Save area, uncertainty, confidence, outline and quick-look image.

**Uncertainty:** half a pixel (±5 m) along the outline, the approach used in the Shisper paper, plus the spread between the two indices.

**Confidence:** high, medium or low, from visibility, index agreement, snow/ice labels and source. The rules will be published on the Methods page.

**Flags:** only from medium or high confidence observations, and always as private review items.

- Growth over 25% in 4 weeks, larger than the combined uncertainty, and confirmed by a second usable scene, because cloud shadow can look like water (seen in the two-year history).
- Shrinkage over 40%, confirmed by a second usable scene or radar, because thin cloud can hide water.
- A new water body over 0.01 km² upstream of a settlement.

These limits are starting values. I will tune them on the two-year history. The 52-week comparison uses the same season, because lakes grow every summer.

## 5. Lakes

### Five seed lakes

| Lake | Approx. lat, lon | Role |
|---|---|---|
| Shisper | 36.358, 74.568 | Ice-dammed; has published areas for validation. Located in imagery |
| Passu | 36.457, 74.880 | Glacial lake. Confirmed in imagery |
| Badswat | 36.547, 74.035 | River lake behind a debris fan. Confirmed in 2018 and 2026 imagery |
| Karambar | 36.878, 73.701 | High-altitude lake; tests freezing. Confirmed in imagery |
| Attabad | 36.312, 74.850 | **Control:** landslide-dammed, not glacial. Its northern arm floods in summer and dries by autumn, so only the main basin is a stable comparison |

Borith was added as an unseen test lake. Milestone 3 added 14 more from the SUPARCO watch list, 7 of them in Chitral; see [part 5](docs/milestone-3.md#part-5-twenty-lakes-over-two-years). The redesigned method has already passed on a held-out random sample of inventory lakes. Each one is checked by eye. I have not yet confirmed a separate lake at Ghulkin.

### Validation

| Target | Compared with |
|---|---|
| Shisper, 2019-2022 | Dated areas in Lovell & Muhammad (2025) |
| Karambar and Attabad | September 2020 outlines in the Zenodo inventory. Passu, Badswat and Shisper are not in it |

Report bias, mean absolute error and outline overlap, separately for full and partly drained lakes. **Goal:** within 15% for clear, full lakes. If it misses, the real figure gets published.

## 6. Data model

| Table | Main columns | Access |
|---|---|---|
| `lakes` | name, max_extent, seed_point, region, lake_type, is_control, inventory_source | Public read |
| `observations` | lake_id, acquired_at, source, scene_id, status, area_m2, uncertainty_m2, visible_pct, confidence, method_version, outline_url, quicklook_url | Public read |
| `villages` | name, geom, osm_id | Public read |
| `lake_villages` | lake_id, village_id, distance_km | Public read |
| `flags` | lake_id, observation_id, rule, value, status, reviewed_by, reviewed_at | Admin only |
| `pipeline_runs` | started_at, finished_at, status, counts, error | Admin only |

- RLS is on for every table. Only the pipeline's service key inserts data; an admin can update a flag's review status.
- `status` is `ok`, `cloudy`, `frozen` or `failed`, so gaps are visible instead of silently missing.
- A unique key on lake, scene and method version makes reruns safe.
- An area cannot be stored without its uncertainty and confidence, or for a cloudy or frozen scene.
- `villages` is separate because one village can sit below several lakes.
- Downstream villages come from OpenStreetMap and are filtered by valley and elevation. The site will call them "nearby downstream settlements", not a flood-zone prediction.

## 7. Milestones

| # | Work | Done when |
|---|---|---|
| 1 | Public repo, Supabase project, migrations, 5 seed lakes | Tables exist, RLS is tested and security advisors are clean |
| 2 | Sentinel-2 pipeline for Shisper, run locally, with tests on a small saved crop | Validation table is produced, including the drained dates |
| 3 | Sentinel-1 fallback, confidence score, 2-year backfill for seed lakes, then expand to about 20 | Every week has a measurement or a stated reason for the gap |
| 4 | Weekly GitHub Actions job and upload | A manual run and a scheduled run both succeed; a rerun adds no duplicates |
| 5 | Map, lake pages with image slider, admin review, downloads, Methods page, README | Live on Vercel after you approve the production deploy |

Work is committed and pushed in small steps as each piece is finished. Each milestone ends with a short results note.

## 8. Limits and risks

| Risk | Response |
|---|---|
| Drained lakes are overestimated | Test this case explicitly; mark low confidence instead of guessing |
| Weekly checks can miss a fast drainage | State clearly that this is not an early warning system |
| Small lakes: 0.01 km² is only 100 pixels | Show uncertainty; set a minimum size after validation |
| Supabase free limits and inactivity pausing | Confirm current limits in milestone 1; compress images; alert on failed runs |
| GitHub can disable scheduled jobs in inactive public repos | Each run commits its results, which counts as activity. Show "last updated" on the site; document how to re-enable |
| Planetary Computer changes or goes down | Keep the data source behind one interface so it can be replaced |

## 9. Sources and licences

- Sentinel-1 and Sentinel-2: Copernicus Sentinel data; the RTC product is CC BY 4.0. Exact attribution text to be confirmed in milestone 1.
- Lake inventory: HKH-PK-2020, Zenodo, CC BY 4.0.
- Validation: Lovell & Muhammad, *Journal of Glaciology*, 2025, CC BY 4.0. Licence of the separate GIS files to be checked.
- Places and base map: OpenStreetMap contributors, ODbL.
- Context: [Dawn, June 2026](https://www.dawn.com/news/2008714), on Suparco's 130 lakes.

## 10. What approval covers

Approving this plan means I will:

1. Create the **public** GitHub repo `itsmalikabdullahnasir/glof-sentinel`.
2. Create one free Supabase project, `glof-sentinel`, using your open slot. `cyber-recon` and `DastarKhan` stay untouched.
3. Download the 4.6 MB lake inventory from Zenodo.
4. Install the Python and Node packages inside this folder.

I will still ask before production deploys, deletions or anything that costs money.
