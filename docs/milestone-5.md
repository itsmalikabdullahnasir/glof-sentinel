# Milestone 5: website

29 December 2026. **The public site is live** at https://glof-sentinel.vercel.app. The private review page is connected to a hosted database, which the weekly job fills.

## What is there

| Page | Content |
|---|---|
| Lakes | Map of all 20 lakes, what changed, and the latest trusted area of each |
| One page per lake | Two late summer images with a slider, area over time, settlements down the valley, CSV download |
| How it works | The method, its test results including the failed check, and where it fails |
| Data | Every measurement as a download, with sources and licences |
| Review (not linked) | Private list of sudden changes for an admin to confirm or dismiss |

The site is built from the files in [`data`](../data) and needs no database. The weekly job commits new files, and Vercel then rebuilds the site.

## Tests

| Test | Result |
|---|---|
| Every page and download on the live site | 45 addresses answer; a wrong address gives the "not found" page |
| Weekly job, then site | [Started by hand](https://github.com/itsmalikabdullahnasir/glof-sentinel/actions/runs/52552399733): no new images, its commit started a new production build |
| Desktop and phone width | Checked by eye in one browser (Chromium); no page is wider than the screen |
| Upload to a local Supabase | 4,202 readings and 3 flags; a rerun added no readings |
| Upload to the hosted Supabase | [First run](https://github.com/itsmalikabdullahnasir/glof-sentinel/actions/runs/52557630466): 20 lakes, 4,202 readings, 3 flags. [Second run](https://github.com/itsmalikabdullahnasir/glof-sentinel/actions/runs/52557978240): no new readings |
| Who can see flags | The public and normal accounts cannot; an admin can see and review them |
| Hosted database, as a visitor | Flags and run records are refused, and so is adding a lake |
| Review page | Sign in, wrong password, change password, reset by email, expired link, confirm and reopen work on the local database |

To repeat the database tests: `supabase start`, then `bash supabase/tests/upload_local.sh`.

## Flags

A flag needs two trusted images in a row that differ from the median of the four weeks before by more than 25% growth or 40% shrinkage, and by at least 0.01 km². On the two-year history this gives 3 flags, all real summer filling, and none of the 7 false jumps from cloud shadow. The limits were set with that same history in view, so this does not prove how they do on new data.

Without the database key the job uploads nothing and does not print flags, because its logs are public.

## Not done

- **Leaked password check.** The security advisors suggest one thing: turning on the check of new passwords against known leaks. There is one account, so this is left as it is.
- **A run started by the schedule** has not been seen yet. The first is due on Wednesday 30 December 2026.
- **"New water body upstream of a settlement"** from the plan is not built. The program only looks inside the search area of known lakes.
- **Radar** is not used on the site. It is only reliable at Karambar.
- Not tested with a screen reader, or in Safari or Firefox.
