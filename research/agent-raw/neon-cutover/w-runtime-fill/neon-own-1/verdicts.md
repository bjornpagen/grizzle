# Verdicts: own-1 diff review (NC-KEYGEN-REFUSAL, commit 5cc6ef27)
Status: split-a stop; whole, split-b, b1, b2, c1, c2, e, f1, f2 length with 0 chars (exhausted); d answered an empty diff (my error, resent as e). Cost: see call.log fourth fields.

| # | Finding (split-a) | Verdict | Check & Evidence | Disposition |
|---|---|---|---|---|
| 1 | A cast over a substituted narrower term becomes an upcast builtExpr refuses | DISPROVED | ir/scalar.ts subsumes is equality along the sub's domain chain; a cast in a generation whose target subsumes a term narrower than its column but not the column is a narrowing cast, which a generation must guard (checked: Type.cast(p, narrower) in a key generation is refused PartialOperation at the schema), and the guarded cast reads Logic.when's binder, a value leaf generationOver keeps as it is | Drop |
| 2 | ExprId collisions between the generation's and the terms' ids | DISPROVED | ir/expr.ts predicateTable names expressions by object identity (Map<ScalarExpr, ExprId>), not by id; lowering keys no cache by expression id (grep of lower/conservative) | Drop |
| 3 | Inlined term bypasses written()'s storage cast / narrower pgType | DISPROVED | written() is a plain SQL cast into the column type (write/family/keyset.ts); the IR's own law stands a subsumed expression where its supertype is asked with no node (builtExpr), the same law every query lowering relies on; any divergence would be refused by the key's CHECK, never stored | Drop |
| 4 | Volatile terms evaluated twice | DISPROVED | ir/expr.ts Volatility is "immutable" | "stable" only; the clock is transaction_timestamp (stable within the call), so the record's CTE evaluates the duplicated term to one value | Drop |
| 5 | Rebuilt nodes bypass builtExpr / unmapped columns leak | DISPROVED | generationOver rebuilds every changed node through builtExpr and every column through defined(terms.get), reads checked all present first | Drop |

## Re-review of 8cc2f179 by hunk (minimal briefs, one Holds/Breaks question each)

| Slice | Part | Status | Answer | Verdict |
|---|---|---|---|---|
| g2 | compile.ts strataComputed closure and refusal | stop | Holds | — |
| g3 | protocol.ts generations filter | stop | Holds; Also seen: stale `stamped` comment; a key generation over a carried and a stamped field computed before the stamp | comment PROVED, landed 128c581f; second DISPROVED: a computed-plus-stated read is refused at compile (strataComputed), and a key generation may not read an instant or a place (analysis/schema.ts unwrittenRead, keyGeneratedRule) |
| g1b | law.ts generationOver: every changed node rebuilt by builtExpr, unchanged kept | stop | Holds | — |
| g1, g1a, g1c | law.ts generationOver: value equality over the terms | length, 0 chars (g1c with ir/expr.ts spec, mapArgs, builtExpr, ir/fold.ts and ir/proof.ts attached) | none | covered by split-a findings 1-5 (all DISPROVED above); no Neon verdict |

## Value equality by expression arm (h1-h3, parallel, minimal briefs)

| Slice | Arms | Status | Answer |
|---|---|---|---|
| h1 | column, value, param, literal | stop, $0.53 | Holds; nothing else seen |
| h2 | op (every form), cast, domainCast | stop, $0.82 | Holds; nothing else seen |
| h3 | cond, cases, closedAt, closedHas, closedRow, call, variant | stop, $0.66 | Holds; nothing else seen |

Every part of 8cc2f179 now has a Neon verdict: Holds throughout; the one PROVED item (stale comment) landed as 128c581f.
