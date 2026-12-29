# GLOF Sentinel

An open, reproducible tracker of glacial lake area in Gilgit-Baltistan and Chitral, Pakistan, built from free Sentinel satellite imagery.

> **Unofficial.** This is a research and awareness tool, not a warning service. Follow NDMA/GBDMA/PMD advisories. All areas are estimates.

**Status:** early development. See [PLAN.md](PLAN.md) for the design, first test results and milestones.

## First results

![Shisper Lake: measured and published area](docs/images/shisper_series.png)

Clear, full-lake measurements of Shisper Lake match published areas closely on the few dates that can be compared. Lakes choked with ice after a flood are still overestimated, and are marked low confidence. See [milestone 2](docs/milestone-2.md) for the misses as well as the matches.

## Setup

Needs Python 3.12. Docker is only needed for the database tests.

```powershell
py -3.12 -m venv .venv
.venv\Scripts\python -m pip install -r pipeline\requirements.lock
.venv\Scripts\python -m pip install --no-deps -e pipeline
```

Data sources and licences are listed in [data/README.md](data/README.md). Progress: [milestone 1](docs/milestone-1.md), [milestone 2](docs/milestone-2.md).
