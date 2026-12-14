# Verdicts: r-decode-order
Status: exhausted (Neon v2 cut off on length, no answer; reviewed by NCUT-b12) | Cost: $0.00

## Questions

| Q | Answer | Mechanism / finding |
|---|---|---|
| 1 | Holds | Result order is the SQL ORDER BY of each delivered statement (C.UTF-8 code points, numeric order); the one host-side order of results, a heterogeneous union's k-way merge (runtime/lower/union.ts mergeHeadingGroups, driven by grizzle adapter/reader/run.ts groupOrder), compares by scalar/values/identity.ts compareValues: text by compareCodePoints, numeric by Numeric.compare (scale-free), floats NaN last, ties broken by group index then compareFacts (zero sign last), matching the group statements' ORDER BY. |
| 2 | Holds | runtime/read/record.ts fieldReader reads each field by its own column's conversion at the layout position the layout names; numeric through its canonical Numeric, floats keep -0 (codec/read.ts), variants by variantLayout's attribute positions (digest attributes via sha256FromText), sets by bit position = code; an attachment 'one' throws UnlawfulDelivery rather than dropping a second child. |
| 3 | Holds | core/canonical.ts is the compile-artifact identity, not value equality; value identity (identity.ts canonicalText/factIdentity) deliberately tells -0 from +0 (settled float semantics, scalar/values/float.ts) while compareValues follows PG equality; numeric has no display scale, text is NFC and C.UTF-8 equality is byte equality. |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---|---|---|---|---|
| own-1 | core/order.ts compareStrings orders by UTF-16 code unit, not C.UTF-8 code point | DISPROVED | other | `packages/engine/src/core/order.ts :: compareStrings`: UTF-16 order differs from code point order only between surrogate pairs and U+E000..U+FFFF, but compareStrings reads only compile-time names and canonical texts (schema/own.ts, check/*, sql/requests.ts, live/notify.ts column names); no result row is ordered by it. Result rows are ordered by SQL ORDER BY and, for union merges, by identity.ts compareValues (text: compareCodePoints). | Drop |
