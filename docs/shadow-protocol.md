# Winter shadow protocol

Written on 29 December 2026, before downloading or viewing any winter image of the sample lakes.

## Problem

Method s2-1.0 can report a dry valley in mountain shadow as a lake. On 26 November 2022 it gave Shisper 0.72 km² at medium confidence, months after the lake had gone.

## Fix to be built

Work out which ground was in mountain shadow from elevation data and the sun's position at the moment of each image. Water claimed there cannot be trusted.

## Sample

The same 60 lakes as the [redesign](redesign-protocol.md). No lakes are added.

- **Design:** the 30 design lakes, November 2020 to March 2021, plus Shisper, Karambar, Attabad and Borith.
- **Test:** the 30 test lakes, November 2021 to March 2022. Their autumn 2020 images have been used before; their winter images have not.
- **Images:** up to 10 per lake, spread evenly over the winter, from scenes under 50% cloud.
- **Dry sites:** the outline of each lake is moved onto dry ground within 2 km. Any lake reported there is false. Up to four per lake, flattest ground first: two that are mostly in shadow at midwinter and two chosen without looking at shadow. A site must average under 25° slope, and hold no inventory lake and no water ever recorded by the JRC surface water map (1984-2020). They are chosen from elevation and map data only, by a script, before any winter image of the test lakes is downloaded. List: [dry_sites.geojson](../data/validation/dry_sites.geojson).

## Rules

1. Only design data may be used to choose the method and its settings.
2. The method is committed before the test script runs.
3. The test runs once. Its score is published whatever it is.

## Pass marks

"Trusted" means high or medium confidence. A false lake is one larger than a fifth of the lake whose outline was moved.

| Check | Pass mark |
|---|---|
| No false lakes | At most 1% of dry-site images give a trusted false lake |
| No false loss | At most 5% of trusted winter readings of real lakes are more than 40% too small |
| Good readings kept | At least 70% of the winter lake readings that s2-1.0 trusted and got within 25% are still trusted and within 25% |
| Autumn not harmed | The autumn 2020 test still passes all four of its marks |

The fix passes only if all four pass. If s2-1.0 itself gives fewer than 10 trusted false lakes on the test's dry sites, the first check shows nothing, and the test counts as inconclusive.

## Known limits of this test

- The autumn check reuses images already seen, so it only guards against damage.
- The true area of a frozen lake is unknown. Lakes are compared with the September 2020 inventory.
- The surface water map has 30 m pixels and misses small streams, so a few "false" lakes may be real water.
- The fix and the choice of shady sites use the same elevation data. The two sites chosen without shadow guard against errors in it.
