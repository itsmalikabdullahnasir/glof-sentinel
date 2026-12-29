# Milestone 4: weekly job

29 December 2026. **Done except for two things:** a run started by the schedule has not been seen yet, and the database upload waits for a hosted Supabase project.

## What it does

[`weekly.yml`](../.github/workflows/weekly.yml) runs every Wednesday at 03:17 UTC (08:17 in Pakistan) and can be started by hand from the Actions tab. It:

1. runs the test suite;
2. looks for new Sentinel-2 images of all 20 lakes over the last 30 days;
3. measures the ones not yet recorded, with method `s2-1.1`;
4. adds them to [`data/observations`](../data/observations), one CSV file per lake;
5. refreshes the lake summary and the late summer images and outlines for the website, and commits everything;
6. uploads readings and private flags to the database, if there is one.

[`last_run.json`](../data/observations/last_run.json) says when it last ran, how many images it added and what went wrong, if anything.

## Tests

| Test | Result |
|---|---|
| Refill 9 to 28 December from the live archive, on my computer | 125 readings added, all identical to the earlier ones |
| [First run on GitHub](https://github.com/itsmalikabdullahnasir/glof-sentinel/actions/runs/52542214607), same starting point | 125 added; all 4,202 readings identical to those from my computer |
| [Second run on GitHub](https://github.com/itsmalikabdullahnasir/glof-sentinel/actions/runs/52542538917) | 0 added, no duplicates |
| A failed image, a reprocessed image, a long break, a quiet archive | covered by the test suite with a stand-in archive |
| A run started by the schedule | **not seen yet**; the first is due on Wednesday 30 December 2026 |

A run takes about a minute.

## How it handles trouble

| Problem | What happens |
|---|---|
| Run twice | Each satellite pass is recorded once, even if the archive reprocesses the image |
| One image cannot be read | The rest are saved, the run shows as failed, and the next run tries again for up to 30 days |
| Some weeks are missed | The next run searches back to a week before the last record |
| The archive changes or goes quiet | The run fails if no image is newer than 14 days |
| The method changes | Images still inside the search period are measured again under the new version number. Older ones need a separate backfill |

## Not included

- **Flags in public.** Growth and shrinkage flags are private review items. This repository and its run logs are public, so flags only go to the database. See [milestone 5](milestone-5.md#flags).
- **Radar.** It is only reliable at Karambar.
