# Verdicts: r-runtime-lower
Status: exhausted (Neon v2 cut off on length, no answer; reviewed by NCUT-b12) | Cost: $0.00

## Questions

| Q | Answer | Mechanism / finding |
|---|---|---|
| 1 | Holds | Every reader positions columns from runtime/lower/tree.ts statementOutput (parent key, then deliveredHeading, then fused columns: own(i)=key.length+i, fusedAt(j)=heading.length+j); record.ts columnAt reads the Layout's map by name; fused.ts reads element fields in element-heading order, jsonb objects by keys f1..fn, which jsonb orders by length then bytes = numeric order. |
| 2 | Holds | record.ts fillsOf binds a oneOf to the arm owning the largest heading the layout delivers; query/build/query.ts unionRecords guarantees no two heading groups share a heading, so the layout's own heading is the unique maximum; ties are unreachable. |
| 3 | Holds | Attachment rows are stitched by the attachment statement's parent key (tree.ts StatementRole attachment parentKey, recomputed in the same statement/snapshot); program/records.ts keys each attachment relation by the carried parent key (fresh names apart from the child's columns) plus its place for an array, and reads back with the same key and ORDER BY place. |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---|---|---|---|---|
| own-1 | A fused child column correlated to a parent float column delivers the parent's zero sign | DISPROVED | data | `packages/engine/src/lower/shapes/attach/index.ts :: fusedLayout; packages/engine/src/runtime/lower/fused.ts :: fusedTexts`: fusedLayout's doc says equal values decode to one host value ('a float's -0 and 0 one zero'), which is false for floats (scalar/values/float.ts keeps -0). Probe on PG 19.0 at fb02f4a4 (r-optimize/own-1.probe, programs headed and owned: P{k,x float8} with x=-0/+0, children C{j,y} with y=+0/-0, attached by match(C,{j, y: p.x}) and by where(eq(y, p.x))): every child delivered its own stored zero under both parents, so no parent cell substitution showed. The doc line is wrong but no wrong value was delivered. | Drop |
| own-2 | oneOf binding ties to the second arm when two arms deliver headings of one size | DISPROVED | data | `packages/engine/src/runtime/read/record.ts :: fillsOf`: A tie needs two headings of one key set (any heading of /layout/ keys inside the layout equals it); query/build/query.ts HeadingGroup/unionRecords: 'No two groups of a query share a heading', and records.ts requireOneHeading for records. | Drop |
