# Winter test images, method s2-1.1

| Check | s2-1.0 | New method | Pass mark | Verdict |
|---|---|---|---|---|
| No false lakes | 16 of 1028 | 0 of 1028 (0.0%) | at most 1% | pass |
| No false loss | 2 of 7 | 2 of 7 | at most 5% | FAIL |
| Good readings kept | 4 | 4 of 4 | at least 70% | pass |

Autumn 2020 images of the same lakes, already seen before:

| Check | Result | Pass mark | Verdict |
|---|---|---|---|
| Typical error | 4.3% | 15% or less | pass |
| Consistency | 92% of lakes within 25% | at least 70% | pass |
| No false loss | 0 of 111 scenes (0.0%) | at most 5% | pass |
| Coverage | 25 of 30 lakes | at least 24 | pass |

**Overall: FAIL**

| Readings | s2-1.0 | New method |
|---|---|---|
| Lakes: ok | 49 | 25 |
| Lakes: cloudy | 92 | 92 |
| Lakes: shaded | 0 | 10 |
| Lakes: frozen | 158 | 172 |
| Dry sites, shady at midwinter: ok | 151 | 6 |
| Dry sites, shady at midwinter: cloudy | 98 | 98 |
| Dry sites, shady at midwinter: shaded | 0 | 82 |
| Dry sites, shady at midwinter: frozen | 211 | 274 |
| Other dry sites: ok | 50 | 33 |
| Other dry sites: cloudy | 167 | 167 |
| Other dry sites: shaded | 0 | 10 |
| Other dry sites: frozen | 351 | 358 |
| False lakes at any confidence | 140 | 5 |

Trusted false lakes, s2-1.0:

- inv1772-dry1, 20211229: 0.057 km²
- inv6304-dry1, 20211108: 0.074 km²
- inv6304-dry2, 20211108: 0.065 km²
- inv1172-dry2, 20211101: 0.080 km²
- inv1172-dry4, 20211101: 0.080 km²
- inv1172-dry2, 20211111: 0.096 km²
- inv1172-dry4, 20211111: 0.102 km²
- inv1172-dry1, 20220110: 0.101 km²
- inv1172-dry2, 20220110: 0.103 km²
- inv1172-dry4, 20220110: 0.103 km²
- inv1024-dry3, 20211101: 0.107 km²
- inv1024-dry2, 20211114: 0.108 km²
- inv1024-dry3, 20211114: 0.123 km²
- inv1024-dry1, 20211229: 0.109 km²
- inv1024-dry2, 20211229: 0.132 km²
- inv94-dry1, 20211128: 0.127 km²

Trusted false lakes, s2-1.1:

- none

Trusted lake readings:

| Lake | Date | Inventory km² | s2-1.0 | New |
|---|---|---|---|---|
| inv741 | 20211101 | 0.568 | 0.636 high | 0.636 medium |
| inv2166 | 20211108 | 0.313 | 0.282 high | 0.276 high |
| inv2166 | 20220216 | 0.313 | 0.226 medium | 0.226 medium |
| inv2166 | 20211123 | 0.313 | 0.277 medium | 0.277 medium |
| inv2166 | 20211203 | 0.313 | 0.273 medium | 0.273 medium |
| inv2166 | 20220313 | 0.313 | 0.177 high | 0.177 high |
| inv2166 | 20220323 | 0.313 | 0.167 high | 0.167 high |
