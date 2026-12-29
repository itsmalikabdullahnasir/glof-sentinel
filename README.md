# GLOF Sentinel

An open, reproducible tracker of glacial lake area in Gilgit-Baltistan and Chitral, Pakistan, built from free Sentinel satellite imagery.

> **Unofficial.** This is a research and awareness tool, not a warning service. Follow NDMA/GBDMA/PMD advisories. All areas are estimates.

**Status:** early development. See [PLAN.md](PLAN.md) for the design, first test results and milestones.

## Setup

Needs Python 3.12. Docker is only needed for the database tests.

```powershell
py -3.12 -m venv .venv
.venv\Scripts\python -m pip install -r pipeline\requirements.lock
.venv\Scripts\python -m pip install --no-deps -e pipeline
```

Data sources and licences are listed in [data/README.md](data/README.md). Progress: [milestone 1](docs/milestone-1.md).
