# Verdicts: Neon review of 6a2f8a27 (NC-PLAN-REFUSALS step 3, test-only), re-run narrow
Status: stop (both slices) | Cost: $1.78 (a $0.92, b $0.86). The lane's earlier whole-diff and split calls ran out of output.

| Slice | Question | Answer | Verdict |
|---|---|---|---|
| a (schema.ts, domain.ts) | planted arm genuinely unorderable for every drawn value? | Holds | agrees with the landed witness (UnorderableStratum, write-expect mutant red at 869f7f2c) |
| b (expect, harness, facts, changeset, tests) | prediction exact, nothing loosened? | Holds | agrees |

Also seen (slice a), all test-support robustness, other, recorded for after the pin: holdIn ranks selection "pred" over
c.computed while buildWSchema still wraps computed sources (a WContainment both computed and pred is typeable and would be
mispredicted; make the two exclusive in WContainment's type); containedOf returns undefined for a missing or non-bigint pred
value instead of failing (read through bigintOf); "natural" literals admit negative bigints (bigintOf, literalOfKind);
containmentOf's nonEmptyArgumentsOf always non-empty (to.fields should be NonEmptyReadonlyArray).
