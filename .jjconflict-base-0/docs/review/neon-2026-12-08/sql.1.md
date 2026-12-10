# Neon review: the SQL layer: build, transform, pull-up, naming (call 1 of 4)

Call `sql.1`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer cut off at the output limit (finish_reason length); the findings below are those it wrote before the cut.

## Scope

- `packages/engine/src/sql/build.ts`

## Findings (verbatim)

1. **`amongIdentity`, `exprText`, `distinctAmong`, `distinctConjuncts` (`packages/engine/src/sql/build.ts`, `fromSourceKinds`, `declaredAlias`)**
   - **Why it matters:** Multiple real correctness bugs, performance bugs, and a representation violation (untyped reflection instead of exhaustive AST dispatch):
     1. **Lexical-capture bug in `amongIdentity`:** Pass 1 builds one flat `places = new Map<string, string>()` across the entire `a.rows` tree with no lexical scoping, and Pass 2 rewrites every `{ kind: "column", table }` matching `places`. If an inner subquery in `a.rows` declares an alias that collides with an outer correlated alias referenced elsewhere in `a.rows`, Pass 2 corrupts the outer correlated reference into `#n`. Two `Among` memberships correlating to different outer aliases (`a0.y` vs `a1.y`) then get the same `amongIdentity`, and `distinctAmong` silently drops a required predicate.
     2. **Key-order bug in `exprText`:** `JSON.stringify` serializes JS object keys in insertion order, whereas TypeScript object types are unordered. Two structurally equal `Expr` values constructed with keys in different order produce different `exprText`, violating its contract ("two expressions of one text are one expression").
     3. **Performance bugs:** `amongIdentity` runs `JSON.stringify(a.rows, ...)` twice—Pass 1 formats the entire AST into a JSON string solely to populate `places` and discards the string, and Pass 2 serializes again while cloning `{ ...v, ... }` on every column and `FromSource`. `exprText` only memoizes the root in `exprTexts` without reading cached child strings ($O(N^2)$ on nested expressions). Both `distinctAmong` and `distinctConjuncts` still run full serialization and allocate a `Set` when `length <= 1`.
     4. **Type-system bypass:** `declaredAlias(v: unknown)` duck-types `v` with `"kind" in v` and a manually duplicated `fromSourceKinds` table instead of exhaustive typed dispatch over AST tags.
   - **Concrete change:** Replace both `JSON.stringify` encoders with one typed, exhaustive, canonical AST serializer (`encodeExpr(e, scope)` / `encodeSelect(q, scope)`):
     ```ts
     type AliasScope = ReadonlyMap<string, string>

     // Single-pass lexical encoding of a SelectCore: bind `from` aliases into a child scope
     // BEFORE encoding targets, where, among, groupBy, having. Outer correlated aliases are
     // never captured by inner subqueries, and fields are emitted in a fixed canonical order.
     const encodeCore = (c: SelectCore, outer: AliasScope, nextId: { n: number }): string => {
       const scope = new Map(outer)
       const from = encodeFrom(c.from, scope, nextId) // binds only this level's aliases in order
       return `core(${c.distinct},...${from},${encodeTargets(c.targets, scope, nextId)},...)`
     }
     ```
     - For `exprText(e)`, memoize every `Expr` node in `exprTexts` recursively (`encodeExpr` reads `exprTexts` for closed/unscoped sub-expressions), eliminating $O(N^2)$ re-serialization and object-key-order sensitivity.
     - Short-circuit `distinctAmong` and `distinctConjuncts` on `length <= 1` (`if (among.length <= 1) return among`), and in `withAmong` skip `distinctAmong` when `c.among.length === 0 && among.length === 1`.
   - **Deletes & bugs prevented:** Deletes `fromSourceKinds`, `declaredAlias`, Pass 1's discarded `JSON.stringify`, Pass 2's `{ ...v }` cloning, and the `bigint` string-replacer hack. Makes outer-alias capture in `distinctAmong`, JS property-order divergence in `exprText`, and missed AST variants at compile time impossible.

> **Verdict: ADAPTED** (S-LOWER, small, P4). Neon's alias-capture bug does not exist: aliases are minted unique per statement (sql/build.ts:940-946 states it), and a key-order difference in the JSON text only loses a dedupe, conservatively (sql/bind.ts:3114, 3250, 4754). The real defect is representational: the key is JSON.stringify of an AST with `declaredAlias(unknown)` duck typing (build.ts:911-972). Replace it with a typed, exhaustive structural key over the AST variants. At `packages/engine/src/sql/build.ts:911`.

> **Status:** fixed 5246fc3f, e209ab37 — exprText and amongIdentity key by structure: sql/build.ts structuralText writes every object's fields in the order of their names, so two values of one structure are one key whichever order their builders wrote them in, and a membership's aliases come from a typed walk of its rows' FROM sources (sql/identity.ts declaredPlaces, a Transform), declaredAlias and fromSourceKinds deleted; the identity code lives in sql/identity.ts, exprText staying in build.ts. The alias-capture bug does not exist, as the verdict reads, and Neon's per-node memoization is not taken. Generated SQL byte-identical. Witness: test/unit/sql/identity.test.ts.

2. **`readsSet`, `fromReadsSets`, `keyedRead`, `keyedSet`, `DefinedCte`, `cteRead` (`packages/engine/src/sql/build.ts`)**
   - **Why it matters:** **Compiler soundness bug** plus boolean-flag proof erasure and runtime re-validation:
     1. `readsSet` is `source.kind !== "derived" || isSetQuery(source.query)`, claiming every `FromSource` except `derived` produces a set. Twenty lines later, `DefinedCte` explicitly declares `readonly set: boolean` because a CTE's rows may repeat (`set: false`). Reading a non-set CTE (or duplicate-bearing `values` / `function` source) through `keyedRead` or `keyedSet` silently stamps `rows: "keyed"` (a set proof) onto a multiset core.
     2. Using `source.kind !== "derived"` violates exhaustive tag dispatch: any new `FromSource` variant defaults to "is a set".
     3. `DefinedCte` uses a boolean flag `set: boolean`, and `cteRead` collapses both cases to `OperandSelect`, erasing the `Select` proof when `defined.set === true` and forcing callers into `setQueryOf(...)`.
     4. `keyedSet` validates `fromReadsSets(from)` at runtime and calls `defect(...)`.
   - **Concrete change:** Put set-ness into `FromSource` and `DefinedCte` directly:
     ```ts
     // On FromSource: cte / values / function carry their set-ness (or split SetFromSource vs OperandFromSource)
     export type SetFromSource =
       | Exclude<FromSource, { readonly kind: "derived" | "cte" | "values" | "function" }>
       | { readonly kind: "derived"; readonly query: Select; readonly alias: string; readonly lateral: boolean }
       | { readonly kind: "cte"; readonly name: string; readonly alias: string | undefined; readonly set: true }
       | { readonly kind: "values"; /* ... */ readonly set: true }
       | { readonly kind: "function"; /* ... */ readonly set: true }

     export type SetFromItem =
       | SetFromSource
       | { readonly kind: "joins"; readonly first: SetFromSource; readonly steps: NonEmptyReadonlyArray<SetJoinStep> }

     export type DefinedCte =
       | { readonly kind: "set"; readonly name: string; readonly columns: ReadonlyArray<string> }
       | { readonly kind: "operand"; readonly name: string; readonly columns: ReadonlyArray<string> }

     export const keyedSet = (
       targets: ReadonlyArray<Target>,
       from: ReadonlyArray<SetFromItem>,
       where: Expr | undefined
     ): SetCore => provedCore("keyed", targets, from, where)

     export const setCteRead = (alias: string, defined: Extract<DefinedCte, { readonly kind: "set" }>): Select =>
       select(provedCore("keyed", defined.columns.map((c) => target(col(alias, c))), [setCteRefAs(defined.name, alias)], undefined))
     ```
     And replace `readsSet` with an exhaustive `switch (source.kind)` returning `source is SetFromSource` (only needed for `keyedRead` over arbitrary `FromItem`s).
   - **Deletes & bugs prevented:** Deletes the runtime `defect(...)` and `what: string` parameter from `keyedSet`, deletes the boolean `DefinedCte.set` flag, and deletes downstream `setQueryOf` calls after reading a set CTE. Makes stamping `rows: "keyed"` on a multiset CTE/source or forgetting a new `FromSource` kind in `readsSet` a compile error.

> **Verdict: ACCEPTED** (S-LOWER, large, P2). readsSet (sql/build.ts:1221) answers set for cte, function, arrays and values sources, but a CteBody is an OperandSelect (sql/ast.ts:1389) that may hold duplicates, and keyedRead over cteRefAs(held) (lower/shapes/region/index.ts:1378, 1437) can then stamp `keyed` on a multiset, a wrong-answer risk wherever set-ness licenses a rewrite. Make it an exhaustive switch and have a CTE source carry its set-ness from where the CTE is built, as Neon proposes. At `packages/engine/src/sql/build.ts:1221`.

> **Status:** fixed e52340bb, 97c6d0f9 — readsSet is an exhaustive switch over FromSource's kind, a CTE's and a function's source carrying its rows (sql/ast.ts SourceRows), stated by each builder, and DefinedCte's `set` its `rows`, read under an alias through definedRefAs. keyedSet's runtime check is kept and the SetFromSource split of the types not taken; point 3 is moot, no reader of cteRead asking setQueryOf. Generated SQL byte-identical but for two qti-pie library functions named anew, their definitions' digests holding their sources' rows. Witness: test/unit/sql/rows.test.ts.

3. **`amongCondition` and `Among` (`packages/engine/src/sql/build.ts`, `sql/ast.ts`)**
   - **Why it matters:** Violates "make illegal states unrepresentable" and "parse, don't validate" and hides a real semantic bug:
     1. Because `Among` stores an unconstrained `OperandSelect` in `rows` alongside a separate `columns` array, `amongCondition` performs **10 runtime `defect(...)` checks** (`body.kind !== "core"`, `groupBy`, `having`, `among`, `targets.length !== among.columns.length`, `with`, `orderBy`, `limit`, `offset`, plus a redundant `key === undefined` check inside `mapNonEmpty`).
     2. **Silent bug:** `amongCondition` never checks `body.distinct` and discards it when building

> **Verdict: ADAPTED** (S-LOWER, small, P4). The finding is cut off in the file, but the code it names is real: amongCondition (sql/build.ts:1021-1060) checks the rows query's shape at runtime with defects. DISTINCT does not matter under EXISTS (only DISTINCT ON would, and nothing builds it). Type Among.rows as a dedicated from/where/per-column-targets shape so the checks disappear. At `packages/engine/src/sql/build.ts:1021`.

> **Status:** fixed a3b01562 — Among holds its rows as their parts, each column's key beside its value (sql/ast.ts AmongColumn `key`) and the rows' FROM and WHERE, so a membership's rows are one DISTINCT core of a target per column by their type: sql/build.ts amongRows states that query once per membership for each reader of the rows, the several-column EXISTS reads FROM, WHERE and keys directly, and amongCondition's ten checks and two defects are gone. The DISTINCT point is moot, as the verdict reads. Generated SQL byte-identical; a committed snapshot records the memberships, so its shape moves (core/format.ts recordShapes.snapshot) and one of the previous shape is refused by its format. Witness: compile-time (rows of any other shape have no spelling) and test/unit/deploy/record-shape.test.ts.
