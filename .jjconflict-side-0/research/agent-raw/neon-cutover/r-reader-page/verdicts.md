# Verdicts: r-reader-page
Status: none (v2 exhausted) | Neon answers used: none | Cost: $0.00

## Questions

| Q | Answer | Mechanism or finding |
|---|---|---|
| 1 | Holds | Keyset windows seek strictly past the anchor in the completed (total) order, values then float zero signs (seek.ts), and the runtime holds each group to its LIMIT and strictly increasing fetch order (page/execute.ts groupCandidates, inOrder) and merges heading groups by the same comparators (template.ts fetchComparison = identity.ts compareFacts, text by code point as C.UTF-8). A positioned window ('at') is OFFSET at the statement's snapshot by contract, so positions shift under concurrent writes between calls, as any OFFSET does; keyset anchors are the stable form. |
| 2 | Holds | executionOf binds form.slots in placeholder order; relation slots write the column at slot.part of the normalized facts by field name (relations.ts declaredArray / normalArray over specOver(columns)); a page placeholder takes its fill by kind and comparator position (execute.ts anchoredBinding). Each read's intake is its own statement's (RowIntake per PreparedStatement), rows split by part tag (execution.ts taggedRun). |
| 3 | Holds | runRead is Effect.scoped over ctx.pool.lease; an interrupted flight is abandoned with CancelRequest and its session retired (wire/batch.ts header, Interruption); a window reads its whole answer before emitting. |

## Findings

No finding: none from Neon (v2 exhausted) and none of my own survived verification.
