# Verdicts: r-page-lower
Status: none (v2 exhausted) | Neon answers used: none | Cost: $0.00

## Questions

| Q | Answer | Mechanism or finding |
|---|---|---|
| 1 | Holds | seekRanges splits keys into runs of one direction and builtin operator, each seek = earlier keys '=' their boundaries AND the run's row comparison past them (the lexicographic expansion grouped), longest equality prefix first; zero-sign keys follow all values, matching ir/compare.ts factOrderKeys' ORDER BY. Mixed directions are a UNION ALL of seeks each LIMIT k under the outer ORDER BY LIMIT k (rows.ts pagedRows). Driven windows rest on driver.ts's stated proof; test/pg/page/generated-optimized.test.ts checks windows against the full sorted result. |
| 2 | Holds | The anchor is the row's decoded values re-encoded by each comparator's scalarCodec (exact parse, canonical text): text as itself, numeric's exact decimal, int8 instants as digits, a float's -0 written '-0' (values/float.ts floatText), cast to the comparator's base type. |
| 3 | Holds | One size placeholder (CountSlot) bounds the rows statement and every attachment; heading groups keep rows with fewer than k predecessors across every group's first k (retainedGroupRows), the same cut the runtime merge makes; positioned groups take the union's [o, o+k) (positionedGroupRows). |

## Findings

No finding: none from Neon (v2 exhausted) and none of my own survived verification.
