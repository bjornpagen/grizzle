# Verdicts: r-bind-3

Status: exhausted (Neon v2 out of output on thinking; no answer used) | Cost: $0.00

Reviewer and verifier: NCUT-b11, against the read-only tree at fb02f4a4 (packages/engine/src/sql/bind.ts read whole for the r-bind slices).

## Questions

| Q | Answer | Mechanism / finding |
|---|--------|---------------------|
| 1 | Holds | As r-bind-1 Q1. Here: derivedEntry pushes a conjunct reading earlier items only when the table becomes LATERAL (else pushing(() => false)); a LEFT JOIN's derived table takes only its ON; probeEntry moves an inner step's ON to the level WHERE and a LEFT step's whole ON into the probe (step ON then true), so the probe's filter holds exactly what the ON held; the empty-level rewrite (core `empty`) applies only to a top level whose WHERE emptyArm proves empty with no aggregate outside a GROUP BY, entries all planned beneath, no target sublink. |
| 2 | Holds | A probe prints LIMIT 1 only for ProbeBy `key`, chosen when its `=` bindings (op "=" alone, not IN/ANY/among, and only column keys, never computed ones) hold a unique key whole (holdsKey); its filter (non-equality bindings, a LEFT JOIN's ON) is in the probe's WHERE, before the LIMIT. A unique index admits at most one row equal at those columns under the column's own operator, so LIMIT 1 drops no matching row. Every other probe is `rows` (OFFSET 0, every row). |
| 3 | Holds | rangeSideOf reads the side from the operator (leftSide) and flips it when the key is the right operand; strict only for < and >; rangedOf keeps every bound conjunct of the chosen key (the B-tree keeps the tightest), a key bound by equality is never ranged, and implied bounds are added only where not already stated (boundText). pointGaps splits `<>` points into strict gaps, LEAST/GREATEST and `ranked` keep a NULL point excluding every value. outsideRange drops a `<>` only where a bound folds false at the point. |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---------|---------|----------|------------------|-------------|
| own-1 | A key probe's LIMIT 1 drops a second matching row when its key equality compares across types (numeric column = float8 value) | DISPROVED | data | `packages/engine/src/sql/bind.ts :: probeEntry (keyed => ProbeBy key)`: Two distinct numeric keys (0.1, 0.1000000000000000055) both equal a float8 0.1 under PostgreSQL's numeric->float8 comparison, so a unique key could match two rows. Unreachable: a probe's binding is a bare column (relabeled: no converting cast) equal to a value the lowering types at the column's type; sql/uncast.ts strips only value-preserving casts (identity, domain, exact integer widening). With the column's own `=` a unique index admits one row. | Drop |
