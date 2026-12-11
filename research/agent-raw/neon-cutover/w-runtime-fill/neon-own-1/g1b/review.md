**Holds**

In `packages/engine/src/ir/law.ts :: generationOver`, every `"column"` leaf is replaced directly with the pre-existing `ScalarExpr` from `terms` (already built by `builtExpr`, and kept as-is if identical to `e`). For every other node (including `"param"`, `"literal"`, and `"value"` leaves, as well as all compound nodes), `yield* mapArgs<LiveArgs, LiveArgs>(e)` folds each argument bottom-up via `Fold`'s per-vertex memoization and rebuilds `spec`: when `sameArgs(e, spec)` holds (no argument changed), `e` itself is returned unchanged; when any argument changed, `builtExpr(spec, e.id)` rebuilds the node so its `deps` and `effects` are derived from the new arguments.

**Also seen**
None.