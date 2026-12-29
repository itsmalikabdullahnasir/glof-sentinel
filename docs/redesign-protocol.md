# Redesign protocol

Written on 29 December 2026, before downloading or viewing any image of these lakes.

## Sample

60 lakes drawn at random (seed 20261229) from the 2,057 inventory lakes of at least 0.01 km², at least 5 km apart: 20 small (0.01-0.03 km²), 20 medium (0.03-0.1) and 20 large (over 0.1). Half of each size is for design and half for the test. Karambar, Attabad and Borith are excluded. List: [sample_lakes.geojson](../data/validation/sample_lakes.geojson).

- **Images:** Sentinel-2, 20 August to 10 October 2020, close to the inventory's September 2020 date.
- **Truth:** all inventory outlines inside each search area (the lake outline plus 100 m).

## Rules

1. Only the 30 design lakes, plus Shisper, Karambar, Attabad and Borith, may be used to choose the method and its settings.
2. Candidates are compared by leaving whole lakes out, so a lake never helps score itself.
3. The method is committed before the test script runs on the 30 test lakes.
4. The test runs once. Its score is published whatever it is.

## Pass marks

Using high and medium confidence scenes only. A lake's measured area is the median of those scenes.

| Check | Pass mark |
|---|---|
| Typical error | Median absolute area error of 15% or less |
| Consistency | At least 70% of measured lakes within 25% of the inventory area |
| No false loss | At most 5% of trusted scenes more than 40% too small |
| Coverage | At least 24 of 30 lakes have a trusted scene |

The method passes only if all four pass.

Result: all four passed. See [milestone 3, part 3](milestone-3.md#part-3-the-redesign).

## Known limits of this test

- The search area is drawn from the same outline used as truth, which keeps far-away mistakes out of the score.
- Half a 10 m pixel of edge error is about 20% of the area of the smallest lakes.
- It covers one autumn, so it does not test winter ice, summer melt or drainage.
- The inventory was drawn by hand from sharper images and has its own errors.
