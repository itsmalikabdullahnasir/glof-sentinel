# Milestone 3, part 1: testing on Karambar and Attabad

29 December 2026. The method below was later replaced; see part 3 for the current one.

**In short:** the first run failed on Karambar and exposed a real flaw. After a fix, Karambar passed a new test on unseen 2025-26 images. Attabad failed that test because its northern arm really does flood and dry out each year. Thin cloud is now the main known source of wrong readings.

## Test 1: September 2020 outlines

Pass mark, committed before the run (`16e20e7`): median of high and medium confidence scenes from 15 August to 15 October 2020 within 15% of the inventory area.

| Lake | Inventory km² | `s2-0.2`, unchanged | `s2-0.3`, after the fix |
|---|---|---|---|
| Karambar | 2.65 | 1.43 (-46%), **fail** | 2.45 (-8%), pass |
| Attabad | 3.93 | 4.39 (+12%), pass | 4.42 (+13%), pass |

- **Karambar's flaw:** its water is so clear and deep that several scenes record almost zero light in both bands. The water index became 0 ÷ 0 and was read as dry land. Version 0.3 accepts very dark pixels when the scene classification also says water.
- **Attabad's difference:** at least part of it comes from the inventory outline, which leaves out a shaded strip of water on the south shore.
- **Not independent:** the fix was made after seeing these images, and both search areas were drawn from the same inventory outlines.

## Test 2: steadiness in 2025-26

Pass marks, committed before the run (`06ed705`), for high and medium confidence scenes from July to October: at least 90% within 15% of the lake's own median, and Karambar's median within 15% of the inventory.

| Lake | Scenes | Median km² | Within 15% of median | Result |
|---|---|---|---|---|
| Karambar | 26 | 2.53 (5% below inventory) | 92% | pass |
| Attabad | 37 | 3.49 | 70% | **fail** |

### Why Attabad failed

I wrongly assumed the whole lake is steady. Splitting it after the test shows where the change is:

| Part | Median km², July-October | Within 15% of median |
|---|---|---|
| Main basin | 3.01 | 95% |
| Northern arm | 0.61 (range 0.27 to 1.52) | 16% |

The arm fills with muddy water in summer and is mostly bare silt by autumn, in both years. The images confirm it. From now on only the main basin should be used as the steady comparison.

## Weakness found: thin cloud

Thin cloud or mist that the scene classification misses can hide water, so the lake seems to shrink.

- Karambar, 20 July 2026: 1.90 km², 25% too low, but marked **high** confidence.
- Attabad, 12 December 2025: 1.37 km² against about 3.3 in November, marked medium confidence.

Without a fix, this could raise false "lake is draining" flags.

## What this means for the rest of milestone 3

1. Detect thin cloud over the lake and lower the confidence.
2. Require a second usable scene, or radar, before raising a shrinkage flag.
3. Count all hidden pixels inside the search area in the uncertainty, not only those touching the lake.
4. Use Attabad's main basin as the steady comparison.
5. Test the changed method on a lake it has not seen.

Data: [2020 comparison](results/inventory_validation_s2-0.3.md), [stability](results/stability_s2-0.3.md) and full series in [results](results).

# Part 2: thin cloud, radar and the Borith test

29 December 2026. Optical method `s2-0.4`, radar method `s1-0.1`.

**In short:** Borith, a lake never used in the design, **failed all four checks**. The water index does not work reliably on dark lakes. The method is not ready to expand to 20 lakes.

## Thin cloud detection

A pixel is now treated as unclear when the scene classification says water or shadow but the index says land, or when its colour is flat and bluish like haze. Unclear pixels lower the confidence and add to the uncertainty.

- All the misleading thin cloud and shadow readings found in part 1 are now low confidence or rejected.
- Karambar, July-October 2025-26: 100% of trusted readings are within 15% of their median, up from 92%.
- Another flaw was fixed: on very dark water some bands are stored as 0, which was read as missing data.

## Radar

Radar can confirm that water is still there. It never says a lake has gone, because wind can make water look like land. Each lake calibrates its own viewing directions on 2025 images and is tested on 2026.

| Lake | Usable directions | Result |
|---|---|---|
| Karambar | 2 of 2 | Confirmed the lake in 6 of 6 checks; area about 8% too large |
| Attabad | 0 of 3 | Rejected: overlap 0.55 to 0.64, below the 0.70 needed |
| Borith | 0 of 3 | Rejected: overlap 0.54 to 0.68 |
| Shisper | none | Floating ice hides the lake even when full. It never wrongly confirmed water after the 2022 flood |

Radar is safe to use, but so far it helps only at Karambar. Calibration depends on the optical outlines, so poor outlines at Borith may also have hurt its score.

## Borith test

Pass marks and method were committed before the run (`0e1b793`).

| Check | Result | Verdict |
|---|---|---|
| Size, autumn 2020, within 15% of 0.127 km² | No usable scene | **fail** |
| Steady, July-October 2025-26, at least 90% within 15% | 86% of only 7 scenes | **fail** |
| No false drainage | 3 of 34 scenes more than 40% too low | **fail** |
| Radar confirms the lake | No usable direction | **fail** |

Two of the false drainage readings said "no lake" with **high** confidence.

**Cause:** the lake is easy to see in every image checked, and hardly changes. The index compares two bands, and on dark water with slight haze or glare the two are almost equal, so the result is close to random. Winter readings, when the water is brighter, match the inventory (0.12 to 0.13 km²).

## A simpler rule, tried afterwards

Exploratory only, chosen after seeing every lake: call a pixel water if it is less than half as bright in infrared as the brighter ground around it.

| Lake | Result |
|---|---|
| Borith, July-October 2025-26 | 32 scenes, median 0.132 km², 100% within 15% |
| Karambar, July-October 2025-26 | 23 scenes, median 2.643 km², 100% within 15% |
| Karambar, autumn 2020 | 2% below the inventory |
| Attabad, July-October 2025-26 | 94% within 15% |
| Shisper | **Fails:** false lake in all 62 clear scenes after the lake had gone, up to 0.51 km² |

Darkness suits clear lakes and the index suits ice-filled ones. Neither works for both.

## What to do next

Three lakes in a row have each exposed a new flaw, so fixing one lake at a time is not converging. Before adding lakes to the site:

1. Take a random sample of about 60 lakes from the 2020 inventory, of mixed size and type.
2. Use 30 to design one method that combines both rules, and lock it.
3. Test it once on the other 30, and publish that score.

Data: [Borith](results/borith_validation_s2-0.4.md), [radar](results/radar_check_s1-0.1.md) and full series in [results](results).

# Part 3: the redesign

29 December 2026. Optical method `s2-1.0`. Rules and pass marks: [redesign protocol](redesign-protocol.md), committed before any image was downloaded (`f72b625`).

**In short:** the new method **passed all four checks** on 30 random lakes it had never seen. It suits ordinary mountain lakes in late summer and autumn. It is **not** yet reliable for ice-choked lakes such as Shisper.

## Result on 30 unseen lakes

The method was locked in `bbab254`, then the test ran once.

| Check | Pass mark | New method | Old method, same lakes |
|---|---|---|---|
| Typical area error | 15% or less | **4.3%** | 13.9% |
| Lakes within 25% | at least 70% | **88%** | 100% |
| Trusted scenes far too small | at most 5% | **2.6%** (3 of 114) | 0% (0 of 17) |
| Lakes with a trusted scene | at least 24 of 30 | **25** | 8 |

The old method was run afterwards for comparison. It looks consistent only because it trusted few readings, on 8 lakes.

**A scoring error, found afterwards.** The inventory lists some lakes twice (103 overlapping pairs in 8,808 outlines) and the scorer added both copies. This affected two test lakes and no design lakes. With overlaps merged, 92% of lakes are within 25%, no trusted scene is far too small, and the other two results do not change. The official score above is the original one.

**Remaining misses.** At inv6524 (+44%) and inv969 (+27%) the measured outline follows the visible water, while the inventory outline leaves part of it out. Three of the five lakes with no trusted reading are only about 0.01 km², the smallest size sampled.

## What changed

- **Water rule:** a small logistic model with 12 inputs: six band brightnesses, three band ratios, and three measures of how dark a pixel is next to the ground around it. All its numbers are in [water_model.json](../pipeline/src/glof_sentinel/water_model.json).
- **Cloud shadow label:** ignored where the model is confident of water, because it is often painted over dark lakes by mistake.
- **Frozen:** reported only when no water is found. Snow on the ground nearby used to trigger it.
- **Choice of model:** 36 variants were compared on the design lakes with whole lakes held out. More complex models were no more accurate and did worse at Shisper.

## Known lakes

These lakes were used in the design, so this is a check for damage, not a test.

| Lake | Result |
|---|---|
| Borith | July-October 2025-26: 100% within 15% of the median (0.126 km²). It failed every check before |
| Karambar | July-October 2025-26: 100% within 15%. Autumn 2020: 0.8% below the inventory |
| Attabad | **Misses both marks:** 79% within 15%, and 16.5% above the inventory. Part of this is real, as its northern arm floods in summer |
| Shisper, after the lake had gone | **Worse than before:** 18 of 72 scenes show a false lake. One is medium confidence and 0.72 km², see the limits below |

Radar still works only at Karambar, where its area error fell from 8% to 2-4%.

## Limits

- **Shisper:** of the readings above 0.05 km², only 5 of 59 are trusted, and at least one of those 5 is false. No published full-lake date has a trusted reading, and the mean error on those dates is 30% (n=4), against 4% (n=3) for the old method. The 2022 drainage shows up only in low confidence readings, and on 10 May the lake was still measured at more than twice the published area. The method cannot yet be relied on to detect a flood there.
- **Shadow:** deep shadow looks the same as deep water. On 26 November 2022 a dry, shaded valley floor at Shisper was reported as a 0.72 km² lake at medium confidence. The shadow label was right and the model overrode it. So readings from November to May should not be trusted yet. A unit test marks this as a known failure. Elevation data, sun angle or a second scene could help.
- **Seasons:** the 30-lake test covers one autumn. It does not test winter, summer melt or drainage.
- **Test design:** search areas came from the inventory outlines, so errors farther than 100 m from a lake are not counted.

Data: [test result](results/sample_test_s2-1.0.md), [design score](results/design_score_s2-1.0.md), and the other `s2-1.0` files in [results](results).
