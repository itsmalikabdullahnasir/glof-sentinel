# GLOF Sentinel

An open, reproducible tracker of glacial lake area in Gilgit-Baltistan and Chitral, Pakistan, built from free Sentinel satellite imagery.

> **Unofficial.** This is a research and awareness tool, not a warning service. Follow NDMA/GBDMA/PMD advisories. All areas are estimates.

**Website: https://glof-sentinel.vercel.app** (copy on [GitHub Pages](https://itsmalikabdullahnasir.github.io/glof-sentinel/))

![Film of the tracked lakes, all at one scale](docs/images/website_film.jpg)

## The problem

Glacial lakes in northern Pakistan can burst and flood the valleys below. Official lists and maps exist, but it is hard to find open data on how large each lake is now, how it changed and how certain that is. This project measures 20 lakes from every new satellite image and publishes all results, including the failures.

![Chatiboi Glacier lake in 2025 and 2026](docs/images/website_lake.jpg)

## How it fits together

```mermaid
flowchart LR
  PC[Planetary Computer<br/>Sentinel-2 and elevation] --> P[Python pipeline]
  GH[GitHub Actions<br/>every Wednesday] --> P
  P -->|commits CSV, outlines, images| D[data folder]
  D --> W[Next.js site on Vercel]
  W --> V[Map, lake pages, downloads]
  P -.->|private flags| DB[(Supabase)]
  DB -.-> A[Admin review page]
```

The dotted part is private and only used to review sudden changes. The public site does not need it. [PLAN.md](PLAN.md) has the design and first tests.

## The valley below, a game

![A night round of the game](docs/images/website_game.jpg)

On [the play page](https://glof-sentinel.vercel.app/play) a lake breaks its dam and you warn the villages by phone, siren or runner before the water comes. Some alarms are false. There are three valleys and a round takes two to three minutes.

- The water is a real flow simulation on the drawn valley ([water.ts](web/src/game/water.ts)). The rules are in [rules.ts](web/src/game/rules.ts), and tests check that the two agree.
- Village names and river distances come from OpenStreetMap. **Everything else is simplified for play**, people and times included. It is not a flood map.

## Turn the water

![A flood runs through the valley of Passu in the game](docs/images/website_flood.jpg)

On [the flood page](https://glof-sentinel.vercel.app/flood) water runs over the real mountains in 3D, and you draw walls and dig channels to keep homes dry. There are 12 valleys, or you pour water wherever you like. The water follows the local inertia equations of the flood model [LISFLOOD-FP 8.0](https://gmd.copernicus.org/articles/14/3577/2021/) and is checked in `web/tests/flood.test.ts` (no water is lost, a pond stays still, an even slope matches Manning's formula). The homes and the floods are made up. **It is not a flood map.** `web/scripts/flood-levels.mjs` places the homes and plays every level with a careless, a random and a careful player.

## The lakes in 3D

![The lake in the Rupal valley, below Nanga Parbat](docs/images/website_3d.jpg)

`/3d` shows the ground around every lake as a model you can turn: a 12 km square with the heights
of the Copernicus elevation model, true to scale, and the colours of the late summer Sentinel-2
image. The two year film runs on the water. `pipeline/scripts/export_land.py` makes the squares.
Limits: the heights were measured from 2010 to 2015, so newer ground such as fresh moraines is not in
them, and the lake surface is drawn flat at one height.

## The films

The home page and each lake page play two years of trusted readings. Only the areas and the two late summer outlines are measured. On other days the shore is moved in or out from those outlines until it covers the measured area ([shore.ts](web/src/lib/shore.ts)). Shisper and Passu have no trusted reading with water, so they have no film.

## Results so far

On 30 randomly chosen lakes that were never used to design it, the method passed all four checks set in advance:

| Check | Pass mark | Result |
|---|---|---|
| Typical area error | 15% or less | 4.3% |
| Lakes within 25% of the inventory area | at least 70% | 88% |
| Trusted scenes that are far too small | at most 5% | 2.6% |
| Lakes with a trusted reading | at least 24 of 30 | 25 |

This covers one autumn (2020) and lakes of at least 0.01 km². The shadow check was added after this test.

**It cannot yet be relied on for ice-choked lakes such as Shisper**, where a glacier has repeatedly dammed a lake that then burst. Almost all readings there are low confidence, including those during the 2022 flood:

![Shisper Lake: measured and published area](docs/images/shisper_series.png)

**Winter gives few readings.** Most lakes are frozen, cloudy or in mountain shadow from November to March, and are recorded that way with no area. Shadow used to be mistaken for water. On 1,028 readings of dry ground in an unseen winter, the current version gave no trusted false lake, against 16 before. The winter test as a whole still failed one check, on a lake that had really shrunk. April and May are untested. See [milestone 3](docs/milestone-3.md) for the full results, including earlier versions that failed.

## Twenty lakes over two years

The tracker now covers 20 lakes, 7 of them in Chitral. The 14 newest come from the list of potentially dangerous lakes that Pakistan's space agency, SUPARCO, [monitors](https://space4climate.gov.pk/glof-monitoring-status-05-august-2026/).

![Measured area of 20 lakes, 2025 and 2026](docs/images/two_years.png)

- **The lake at Chatiboi Glacier grew by nearly half** between October 2025 and October 2026, as the ice melted back. The automatic comparison missed this, because the method counted the glacier front as water in 2025. The growth was found by eye.
- **No other lake showed a clear change** between late summer 2025 and 2026. Passu had no trusted summer reading to compare.
- **Shisper held no lake** in either summer.
- **Cloud shadow still causes false jumps:** 7 of 903 trusted readings showed sudden growth that was not real. One reading is never enough to act on.

Details: [summary table](docs/results/two_year/summary.md) and [milestone 3, part 5](docs/milestone-3.md#part-5-twenty-lakes-over-two-years).

## Weekly update

[![Weekly lake update](https://github.com/itsmalikabdullahnasir/glof-sentinel/actions/workflows/weekly.yml/badge.svg)](https://github.com/itsmalikabdullahnasir/glof-sentinel/actions/workflows/weekly.yml)

Every Wednesday a [GitHub job](.github/workflows/weekly.yml) looks for new images of all 20 lakes, measures them and saves the results in [data/observations](data/observations), one CSV file per lake. Vercel then rebuilds the website, and [another job](.github/workflows/pages.yml) refreshes the copy on GitHub Pages. [last_run.json](data/observations/last_run.json) shows when it last ran. See [milestone 4](docs/milestone-4.md).

To run it on your own computer after the setup below:

```powershell
.venv\Scripts\python pipeline\scripts\weekly_update.py
```

## Setup

Needs Python 3.12, and Node.js 22 or newer for the website. Docker and the Supabase CLI are only needed for the database tests.

```powershell
py -3.12 -m venv .venv
.venv\Scripts\python -m pip install -r pipeline\requirements.lock
.venv\Scripts\python -m pip install --no-deps -e pipeline
```

Website, at http://localhost:3000:

```powershell
npm --prefix web ci
npm --prefix web run dev
```

Tests:

```powershell
.venv\Scripts\python -m pytest pipeline\tests
npm --prefix web test
npm --prefix web run build
```

Settings are only needed for the private review page; see [.env.example](.env.example).

## Limitations

- **Not a warning system.** A lake can fill or burst between two images, and cloud can hide it for weeks.
- Most lakes give no trusted area from December to April.
- Unreliable for lakes full of ice (Shisper) and where glacier ice meets the water (Chatiboi in 2025).
- It measures area, not depth, volume or how strong the dam is, so it does not say how dangerous a lake is.
- SUPARCO's list gives no coordinates. Lakes were matched by map position and size, and SUPARCO has not confirmed the matches.

## Sources and licences

Data sources and licences are listed in [data/README.md](data/README.md). Progress: [milestone 1](docs/milestone-1.md), [milestone 2](docs/milestone-2.md), [milestone 3](docs/milestone-3.md), [milestone 4](docs/milestone-4.md), [milestone 5](docs/milestone-5.md).
