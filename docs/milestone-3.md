# Milestone 3, part 1: testing on Karambar and Attabad

29 December 2026. Radar, the confidence update and more lakes are still to come.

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
