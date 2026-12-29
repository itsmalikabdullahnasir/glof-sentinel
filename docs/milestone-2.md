# Milestone 2 results: Shisper Lake, 2018-2024

29 December 2026. Method version `s2-0.2`.

![Measured and published lake area](images/shisper_series.png)

**In short:** clear, full lakes now match the published areas closely, but on only three dates. Lakes choked with ice after a flood are still badly overestimated. The method is not yet proven on data it has not seen.

## What was measured

429 Sentinel-2 acquisitions, October 2018 to September 2024:

| Result | Scenes |
|---|---|
| Area measured | 167 (63 high, 14 medium, 90 low confidence) |
| Too cloudy | 244 |
| Frozen | 18 |

The reference is Lovell & Muhammad (2025), who mapped the lake by hand on the same type of imagery. See [data sources](../data/README.md).

## First test: goal missed

I chose the thresholds on the 2021-22 season only, committed them (`f47b47a`), and then ran the other years.

- **Full lakes:** 35% mean error over 4 dates. The goal was 15%.
- One reading that was 34% too low was marked high confidence.

Causes found in the images:

| Cause | Fix in 0.2 |
|---|---|
| The search area cut off the upper end of the lake in 2019 | Boundary now combines 2019 and 2022 imagery |
| Glacier ice split the lake and only the largest part was counted | All parts of at least 0.003 km² are counted |
| Bare lake ice in deep shadow was read as a tiny lake | Recorded as frozen |

## After the fixes

These fixes were made after seeing the test years, so **this is not an independent test**.

| Published period | Published km² | Measured km² | Confidence | Error |
|---|---|---|---|---|
| Late May 2019 | 0.29 | 0.29 ± 0.04 | high | 0% |
| Late May 2020 | 0.32 | 0.32 ± 0.03 | high | -1% |
| 10 May 2021 | 0.40 | 0.35 ± 0.07 | low | -12% |
| 20 May 2021, draining | 0.20 | 0.30 ± 0.03 | low | +52% |
| Late July 2021, small | 0.05 | 0.01 ± 0.01 | low | -77% |
| 10 May 2022, after flood (tuning season) | 0.09 | 0.22 ± 0.03 | low | +148% |
| May-June 2022, nearly empty (tuning season) | 0.02 | 0.03 ± 0.01 | low | +32% |

- **Full lakes:** 4% mean error, over 3 dates.
- **Not measured:** December 2019 and February 2020 (frozen), June 2020 and 5 May 2022 (cloud).
- **No-lake period, July 2022 to September 2024:** 49 of 69 usable scenes correctly gave zero. The other 20 showed a false lake, all low confidence, the largest 0.20 km².

## Known limits

- **Ice left behind by a flood looks like a lake.** Low confidence catches the cases checked here, but the area itself is wrong.
- **High confidence can still be about 20% too large.** 6 May 2019 measured 0.35 km², above the study's 0.29 maximum for that season. Some glacier ice at the edge was counted as water.
- **The stated uncertainty is too small for ice-filled lakes.** It covers the outline, threshold and nearby cloud, not mistaking ice for water.
- **More than half of the scenes are cloudy,** and the 2022 peak was one of them. A flood can happen between usable images.
- **This is one unusual lake.** Shisper is full of glacier ice. Clear lakes such as Karambar should be easier, but that is untested.

## Rules this sets for later milestones

- Low-confidence areas are shown greyed out and never trigger a flag.
- A flag needs a clear high or medium confidence change, and always a person's review.
- The method stays fixed until it is tested on Karambar and Attabad, or on the study authors' own outlines.

## Reproduce

```powershell
.venv\Scripts\python pipeline\scripts\fetch_crops.py shisper 2018-10-01/2024-09-30 43SDA
.venv\Scripts\python pipeline\scripts\measure_lake.py shisper
.venv\Scripts\python pipeline\scripts\validate_shisper.py
.venv\Scripts\python pipeline\scripts\plot_shisper.py   # needs matplotlib
```

Full series and both validation tables are in [results](results).
