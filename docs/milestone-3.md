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
- **Shadow:** on 26 November 2022 a dry valley floor at Shisper was reported as a 0.72 km² lake at medium confidence. The satellite's cloud shadow label was right and the model overrode it. This section first blamed mountain shadow, which was wrong. Both kinds of shadow are dealt with in [part 4](#part-4-winter-shadow).
- **Seasons:** the 30-lake test covers one autumn. It does not test winter, summer melt or drainage.
- **Test design:** search areas came from the inventory outlines, so errors farther than 100 m from a lake are not counted.

Data: [test result](results/sample_test_s2-1.0.md), [design score](results/design_score_s2-1.0.md), and the other `s2-1.0` files in [results](results).

# Part 4: winter shadow

29 December 2026. Optical method `s2-1.1`. Rules and pass marks: [shadow protocol](shadow-protocol.md), committed before any winter image was downloaded (`38f64c9`).

**In short:** the fix removed every trusted false lake, but the test as a whole **failed**, because one check was missed. The miss comes from one lake that really did shrink over the winter.

## Result on unseen winter images

The method was locked in `4a45051`, then the test ran once: 299 images of the 30 test lakes and their 103 dry sites, November 2021 to March 2022.

| Check | Pass mark | s2-1.0 | s2-1.1 | Verdict |
|---|---|---|---|---|
| Trusted false lakes on dry ground | at most 1% | 16 of 1,028 | **0 of 1,028** | pass |
| Trusted lake readings far too small | at most 5% | 2 of 7 | **2 of 7** | **FAIL** |
| Good readings kept | at least 70% | - | **4 of 4** | pass |
| Autumn 2020 test, repeated | all four marks | pass | **pass** | pass |

False lakes at any confidence fell from 140 to 5.

**The failed check.** Both small readings are of inv2166, in March 2022: 0.177 and 0.167 km² against 0.313 in the inventory. Looking at the images afterwards, the lake level fell steadily from November, and the measured outline follows the water's edge. The mark assumed that lakes keep their September 2020 size all winter, which was a mistake in the test design. The verdict stays as it is, because a pass mark changed after seeing the result proves nothing.

## What changed

- **Mountain shadow:** worked out for each image from elevation data and the sun's position. Water and dry ground look the same there, so possible water in shadow counts as hidden, and a mostly hidden lake is recorded as "shaded" with no area.
- **Lake edges:** a lake with up to a quarter of its area in shadow keeps that part, with more uncertainty.
- **Cloud shadow:** the satellite's label is believed when it also covers much of the land around the search area.

The water model is unchanged. See the protocol for how the settings were chosen.

## Known lakes

| Lake | Change from s2-1.0 |
|---|---|
| Shisper | The false 0.72 km² lake is gone, and no false lake after the 2022 flood is trusted. 17 of 72 scenes still show one at low confidence. Accuracy on full-lake dates is unchanged (30% mean error) |
| Attabad | **Winter coverage is lost:** 22 trusted readings from November to March became 1, because the lake lies in a deep gorge. Steadiness from July to October rose from 79% to 84%, still below the 90% mark. It is still 16.5% above the inventory |
| Karambar | Areas unchanged. Six tiny false winter readings became "frozen" |
| Borith | No change |

Radar at Attabad now just passes the usable mark on one orbit (overlap 0.71, area error +11%), because the shaded outlines it was calibrated on are gone. That margin is too thin to rely on.

## Limits

- **Winter readings are rare.** Only 7 of 299 test images gave a trusted lake area, from 2 of the 30 lakes. The rest were mostly frozen or cloudy. The test says a lot about false lakes and very little about winter lake sizes.
- **Images of one site are not independent.** The 16 false lakes of the old method came from the dry sites around only 5 lakes.
- **Shaded water is not measured.** A lake that forms in deep winter shadow would be missed until the sun reaches it.
- **April and May** were not tested.

Data: [test result](results/winter_test_s2-1.1.md) and the other `s2-1.1` files in [results](results).

# Part 5: twenty lakes over two years

29 December 2026. Optical method `s2-1.1`, unchanged. 4,202 images of 20 lakes, 30 December 2024 to 27 or 28 December 2026.

**In short:** Chatiboi grew by nearly half in a year, and the automatic comparison missed it. No other lake changed clearly. Cloud shadow still produces a few trusted false jumps.

## What was measured

| Result | Images |
|---|---|
| Lake area given | 1,766, of which 1,063 trusted (high or medium confidence) |
| Cloudy | 1,744 |
| Frozen | 656 |
| In mountain shadow | 36 |

There was no usable satellite pass in 25 of 2,080 lake-weeks. Every other week has a measurement or a stated reason for the gap.

![Measured area of 20 lakes](images/two_years.png)

The rule for comparing late summer 2025 with 2026 was committed before any result was seen. Its results are in the [summary table](results/two_year/summary.md), with every reading beside it.

## What the images show

All of this was checked by eye after the run, so it explains the results but does not test the method.

- **Chatiboi, Chitral:** the rule said "no clear change" (0.249 to 0.277 km²), and that is wrong. In 2025 the glacier still covered part of the search area, and the method counted its dark front as water. Outlined by hand, the water covered about 0.20 km² on 1 October 2025, give or take 0.03. On 4 October 2026 it measured 0.28 km², when the outline matched the shore. That is growth of about 45%. All 2025 areas for this lake are too large, including the trusted ones.
- **Badswat:** the late summer median rose from 0.72 to 0.88 km², which is within the uncertainty. The lake swings between about 0.35 and 0.90 km² every year, so the dates of the clear images matter.
- **Shisper:** no lake in either summer. The four largest readings, up to 0.36 km², are all cloud shadow and all low confidence.
- **Passu:** a small, muddy lake that fills each summer to about 0.07 to 0.08 km². Every summer reading is low confidence, so it cannot be compared.
- **Seasonal lakes:** Rama, Madak Lasht, Chatorkhand, Kharmang and Attabad all shrink from late summer. They must be compared at the same time of year.

## Trusted readings that jump

Of 903 trusted readings with at least three trusted neighbours within 20 days (Shisper and Passu left out), 18 differ from those neighbours by more than 20%.

- **7 are false growth from cloud shadow:** Bashkar Gol, Zhagi Chhat, Suroor Ojorik, Rupal and three at Madak Lasht. One of them was rated high confidence and showed more than twice the real area.
- **The other 3 upward jumps are real** changes, at Badswat and Chatorkhand.
- **The 8 downward ones** are a mix of ice or new snow over part of the lake, missed water, and real change.

A growth flag will therefore need a second image that agrees, as shrinkage flags already did. [PLAN.md](../PLAN.md) is updated.

## Limits

- **Glacier fronts:** the method cannot separate bare glacier ice from water. Chatiboi's search area follows the ice edge of 4 October 2026, so if the glacier retreats further, new water outside it will be missed until the area is redrawn. If it advances, ice will be counted as water again.
- **Lakes that outgrow their search area** are cut off at its edge, 100 to 150 m beyond the 2020 outline.
- **Winter:** most lakes give no trusted reading from December to April.
- **Lake matching:** SUPARCO publishes no coordinates, so the match to its list is mine. Areas agree well (typically within 4%), but nobody at SUPARCO has confirmed it.
- **Two summers** are too few to show a trend.
