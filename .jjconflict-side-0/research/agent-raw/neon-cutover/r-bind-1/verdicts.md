# Verdicts: r-bind-1

Status: exhausted (Neon v2 out of output on thinking; no answer used) | Cost: $0.00

Reviewer and verifier: NCUT-b11, against the read-only tree at fb02f4a4 (packages/engine/src/sql/bind.ts read whole for the r-bind slices).

## Questions

| Q | Answer | Mechanism / finding |
|---|--------|---------------------|
| 1 | Holds | Every conjunct the binding moves into a seek is an equality, membership or range that was a WHERE/inner-ON conjunct of the same level (tableEntry `stated` = [where, ons], a LEFT JOIN's read only its own ON) and is printed back as a conjunct of that level (readConditions); conjuncts it drops are proven true of every row reached: impliedMembership (equality to a row of the same once-computed CTE), restatesFix (identity types only, bindsAtValue), outsideRange (a bound folding false at the point), gatedBinding (CASE/NULLIF keeps `x = v AND x <> p` exact, NULLs included). innerHoisted moves only inner-join ON conjuncts not reading their step, valid in a flat inner/left chain. |
| 2 | Holds | Fixes (equalityFixes/fixesAt) bind a column at a value only where its type's equality is identity (ir/scalar.ts equalityIsIdentityOf: floats excluded) and the value is typed at the column's own type or base; a column held at two values is fixed at none; LEFT entries are never fixable (levelFixes over `inner` only, a LEFT ON read with its own fixes). Ordering.implied walks only typed classes of one declared type (`typed`, `alike`), so `x <= y AND y < $1` gives `x < $1` only over one total B-tree order; implied ranges offered to a LEFT read are implied by WHERE comparisons that reject null-extended rows anyway. |
| 3 | Holds | `before`/`fixed` admit only relations of enclosing levels (enclosingIn: depth < env.depth) or earlier items of the level (earlierIn: place < this place); a value reading an earlier item makes the read a probe (LATERAL) or keeps it a level conjunct. A derived table reads earlier items only where it is bound LATERAL (derivedEntry `reads = reading === false ? outer : here`, pushing(() => false) otherwise). #drivenOrder moves a table only past crosswise entries that do not read it and stops at any ON/LEFT step, so every entry still reads only entries before it. |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---------|---------|----------|------------------|-------------|
| own-1 | contradictoryClass and gatedBinding read a class's `=` and a `<>` point as exact across operand types (a float compared with a numeric would fold a satisfiable WHERE to false) | DISPROVED | data | `packages/engine/src/sql/bind.ts :: orderingOf.contradictory / meets / gatedBinding`: The fold compares constants pairwise (scalar/compute/cast.ts foldCompare: exact for integer/numeric pairs, float8 for any pair with a float), so a class {f float8, i int8} bound `= 9007199254740993` and `= 9007199254740992` would be called contradictory although PostgreSQL's int8->float8 comparison makes both equal. Unreachable: columnOf/relabeled see through no converting cast, so a member joins a class only as a bare column; sql/uncast.ts strips only casts that keep the value exactly (same type, domain to base, integer widening, which is exact); every comparison the lowering writes is typed at one type (cx.equal/factFieldEq take the type; literals print typed, sql/print.ts typedLiteral; floatSpecial and -0 are `unfoldable`). No lawful lowering states a bare float-vs-exact equality. | Drop |
