# GLOF Sentinel

An open, reproducible tracker of glacial lake area in Gilgit-Baltistan and Chitral, Pakistan, built from free Sentinel satellite imagery.

> **Unofficial.** This is a research and awareness tool, not a warning service. Follow NDMA/GBDMA/PMD advisories. All areas are estimates.

**Status:** early development. See [PLAN.md](PLAN.md) for the design, first test results and milestones.

## Results so far

On 30 randomly chosen lakes that were never used to design it, the method passed all four checks set in advance:

| Check | Pass mark | Result |
|---|---|---|
| Typical area error | 15% or less | 4.3% |
| Lakes within 25% of the inventory area | at least 70% | 88% |
| Trusted scenes that are far too small | at most 5% | 2.6% |
| Lakes with a trusted reading | at least 24 of 30 | 25 |

This covers one autumn (2020) and lakes of at least 0.01 km².

**It cannot yet be relied on for ice-choked lakes such as Shisper**, where a glacier has repeatedly dammed a lake that then burst. Almost all readings there are low confidence, including those during the 2022 flood:

![Shisper Lake: measured and published area](docs/images/shisper_series.png)

**Winter gives few readings.** Most lakes are frozen, cloudy or in mountain shadow from November to March, and are recorded that way with no area. Shadow used to be mistaken for water. On 1,028 readings of dry ground in an unseen winter, the current version gave no trusted false lake, against 16 before. The winter test as a whole still failed one check, on a lake that had really shrunk. April and May are untested. See [milestone 3](docs/milestone-3.md) for the full results, including earlier versions that failed.

## Setup

Needs Python 3.12. Docker is only needed for the database tests.

```powershell
py -3.12 -m venv .venv
.venv\Scripts\python -m pip install -r pipeline\requirements.lock
.venv\Scripts\python -m pip install --no-deps -e pipeline
```

Data sources and licences are listed in [data/README.md](data/README.md). Progress: [milestone 1](docs/milestone-1.md), [milestone 2](docs/milestone-2.md), [milestone 3](docs/milestone-3.md).
