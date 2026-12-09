# Neon review: grizzle's test suite: the oracle runner and reference evaluator (call 1 of 8)

Call `tests-oracle.1`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `test/support/oracle/runner.ts (lines 1 to 613; the rest of the file is reviewed in another call)`

## Findings (verbatim)

1. **Shared connection and transaction poisoning on DDL failure in `installations` (`test/support/oracle/runner.ts`: `installations`, `runStaged`, and `OracleSeat.lasting`)**
   - **Why it matters:** `install` pipelines `[...seat.lasting.open, ...filledSql(plan.drafted, seat.database), ...seat.lasting.close]` into `runStaged(seat.lasting.connection, ...)` with no error or interruption cleanup. When any DDL statement in `filledSql(...)` fails, PostgreSQL enters aborted-transaction state and discards all remaining messages in the pipeline (and `pipeline` stops at the first error), so `seat.lasting.close` never runs. `seat.lasting.connection` is left stuck in an aborted transaction (`25P02`) and/or un-reset session state (role/settings). Every subsequent `planOf` call on that `OracleSeat`—including every shrinking candidate of the failing property and any later test sharing the seat—fails immediately with `25P02`, corrupting shrinking and cascading false failures. Representationally, `OracleSeat.lasting` exposes raw `{ connection, open, close }` arrays for callers to splice manually instead of an atomic bracketed operation (violating SKILL.md Move 1, "Make the state impossible").
   - **Concrete change:** Replace the exposed `seat.lasting.{ connection, open, close }` fields on `OracleSeat` with a single bracketed operation backed by `Effect.acquireUseRelease` / `Effect.onExit`:
     ```ts
     readonly commit: <S extends string, E>(
     	statements: ReadonlyArray<Staged<S>>,
     	failed: (refusal: { readonly stage: S; readonly message: string }) => E
     ) => Effect.Effect<void, E>
     ```
     Inside `commit`, execute `open`, run `statements`, run `close` on success, and unconditionally run `ROLLBACK` (plus any session reset reversing `open`) on failure or interruption. In `installations`, replace the manual `[...seat.lasting.open, ...filledSql(plan.drafted, seat.database), ...seat.lasting.close]` splice with `seat.lasting.commit(staged("install", filledSql(plan.drafted, seat.database)), ...)`.
   - **What it deletes and prevents:** Deletes manual `open`/`close` array splicing in callers and makes leaving `seat.lasting.connection` in an aborted transaction or leaked session state impossible to write.

2. **Delimiter collision, incomplete domain identity, duplicated compiler logic, and concurrent lost-update race in `paramTypesKey` / `installations` (`test/support/oracle/runner.ts`: `paramTypesKey`, `installations`)**
   - **Why it matters:**
     - **Delimiter collision bug:** `paramTypesKey` joins domain names with `" "` (`Arr.join(Arr.dedupe(Arr.sort(names, Order.String)), " ")`). PostgreSQL quoted identifiers—and grizzle's identifier dictionaries—allow spaces and newlines, so a single domain `"a b"` and two domains `["a", "b"]` collide to `"a b"`, silently reusing an installation missing required domains (`42704`).
     - **Incomplete domain identity:** `types.domains` is keyed only by `c.domain.name`, ignoring domain base types/checks if two queries over the same `GenSchema` define different parameter domains under the same name.
     - **Duplicated concept & silent drift:** `paramTypesKey` hardcodes `servedTypesOf("the case's query", params, [])` directly in `runner.ts`, copying the query-place string and third argument from `oraclePlanUnder` (`test/support/oracle/install/drafted.ts`) and manually plucking `.patternDomains` and `.domains`. If `oraclePlanUnder` changes its place string or `servedTypesOf` gains another field, `paramTypesKey` silently produces wrong cache hits with no compile error (violating "one implementation per concept" and CONTRIBUTING.md's "Facts the test needs are derived, never copied").
     - **Two-level mutable map & race:** Nesting a mutable JS `Map<string, RealInstallPlan>` inside Effect's structural `MutableHashMap<GenSchema, ...>` adds `Option.flatMapNullishOr` / `getOrElse(() => new Map())` plumbing and creates a lost-update and double-install race if two fibers call `planOf` concurrently for the same `schema`.
   - **Concrete change:** Move the parameter-types key builder next to `oraclePlanUnder` in `test/support/oracle/install/drafted.ts` so both share the exact query-place constant and `servedTypesOf` call, returning a structural `Data.struct` of sorted, deduplicated `Data.array`s (storing `Data.struct({ place: d.place, regex: d.regex })` for pattern domains and full structural domain definitions—not just `.name`—and destructuring `servedTypesOf` exhaustively). Flatten `installed` in `installations` to a single structural map keyed by `Data.struct({ schema, types })`, with in-flight deduplication (`Deferred`) and serialized commits on `seat.lasting`:
     ```ts
     type InstallKey = Data.ReadonlyStruct<{
     	readonly schema: GenSchema
     	readonly types: OracleParamTypesKey
     }>
     const installed = MutableHashMap.empty<
     	InstallKey,
     	Deferred.Deferred<RealInstallPlan, InstallationFailed>
     >()
     ```
   - **What it deletes and prevents:** Deletes `paramTypesKey`, the hardcoded `"the case's query"` string in `runner.ts`, the nested JS `Map<string, RealInstallPlan>`, and `Option.flatMapNullishOr`. Makes delimiter collisions, domain-definition conflation, `servedTypesOf` drift, and concurrent cache races impossible to write.

3. **Silent `?? []` fallback in `factSet` contradicting `factsOf`, plus uncoupled `QueryCase.facts` silently dropping orphan relations and extra columns (`test/support/oracle/runner.ts`: `factsOf`, `restoredCase`, `factSet`)**
   - **Why it matters:** `factsOf` states that a relation absent from `c.facts` is a defect of the case and throws `new Error(...)`, yet `factSet` thirty lines below silently papers over the exact same missing entry with `const rows = c.facts[relation.name] ?? []`. Worse, both `factSet` and `restoredCase` iterate only `c.schema.relations` and `relation.columns`, so an extra/misspelled relation key in `c.facts` and any trailing column beyond `relation.columns.length` in a `StoredRow` are silently dropped. This violates SKILL.md Move 2 ("Parse at the boundary; never re-validate inside") and Move 3 ("No fallbacks; typed error instead of substituted value or thrown `Error`"), allowing broken fixtures or generator bugs to silently run against empty or truncated tables.
   - **Concrete change:** Introduce a single boundary parser/constructor `caseFacts(schema, raw)` producing a validated `CaseFacts` (stored on `QueryCase`, keeping `c.schema` separate so `Installations` still hashes `GenSchema`), which checks once that `Object.keys(raw)` is an exact bijection with `schema.relations` and every row satisfies `row.length === relation.columns.length`, returning a typed `Data.TaggedError` on defect (or carrying `ReadonlyArray<{ readonly relation: GenRelation; readonly rows: ReadonlyArray<StoredRow> }>`). Rewrite `factSet` immutably with `Rec.fromEntries` over those validated entries:
     ```ts
     export const factSet = (c: QueryCase): FactSet =>
     	Rec.fromEntries(
     		Arr.map(c.facts.entries, ({ relation, rows }) => [
     			relation.name,
     			Arr.map(rows, (row) =>
     				Rec.fromEntries(
     					Arr.map(relation.columns, (col, i) => [col.name, storedInput(row[i], col.type)])
     				)
     			)
     		])
     	)
     ```
     (Or, if `row[i]` needs a checked tuple/index under `noUncheckedIndexedAccess`, pair each cell with its column once in `caseFacts` as `ReadonlyArray<{ readonly column: GenColumn; readonly value: SpelledValue }>` so `elementAt(row, i, ...)` disappears too.)
   - **What it deletes and prevents:** Deletes `factsOf`, its raw `throw new Error`, `factSet`'s `?? []` fallback, `factSet`'s mutable `out` record, and repeated `c.facts[name]` / `elementAt(row, i)` lookups in `factSet` and `restoredCase`. Makes missing relation facts, misspelled/orphan relation keys, and wrong-width rows unrepresentable after case construction.

4. **Untagged `RunnerSide` union with boolean sentinel `reference: true` and unsound `"reference" in side` type predicate (`test/support/oracle/runner.ts`: `Lowering`, `ReferenceSide`, `RunnerSide`, `reference`, `isReference`)**
   - **Why it matters:** `Lowering` carries no discriminant tag while `ReferenceSide` carries `reference: true`, distinguished by `const isReference = (side: RunnerSide): side is ReferenceSide => "reference" in side`. Because `Lowering` is an open structural interface that does not forbid a `reference` property, any `Lowering` object bearing `{ reference: false }` or `{ reference: undefined }` typechecks as a `Lowering` yet satisfies `"reference" in side === true` at runtime, silently diverting a lowering run to the reference evaluator. It also forbids exhaustive `switch` dispatch, even though `SideRun` seventy lines below already uses `kind: "lowered" | "reference"`. Violates SKILL.md Move 1, Move 6, and "no lying type predicates".
   - **Concrete change:** Align `RunnerSide` with `SideRun`'s exact discriminant tags:
     ```ts
     export interface Lowering {
     	readonly kind: "lowered"
     	readonly name: string
     	readonly lower: (input: LoweringInput) => Engine.Result<SentProgram, CompileError>
     }

     interface ReferenceSide {
     	readonly kind: "reference"
     	readonly name: "reference"
     }

     export type RunnerSide = Lowering | ReferenceSide

     export const reference: ReferenceSide = { kind: "reference", name: "reference" }
     ```
     Replace every `if (isReference(side))` check with an exhaustive `switch (side.kind)` covering `"lowered"` and `"reference"`.
   - **What it deletes and prevents:** Deletes the `reference: true` boolean sentinel and the `isReference` type predicate. Makes misrouting a `Lowering` into the reference branch impossible and turns any future `RunnerSide` variant into a compile error at every dispatch site.

5. **`LoweringInput` exposes runtime `facts` and argument values to compile-time query lowerings (`test/support/oracle/runner.ts`: `LoweringInput`, `conservativeProgram`)**
   - **Why it matters:** `LoweringInput` passes `{ readonly case: QueryCase; readonly names: PhysicalNames }` to `Lowering.lower`, handing every compiler lowering the database's stored rows (`c.facts`) and runtime parameter values, and forcing each lowering to recompute `genParamDecls(c.query)`. By SKILL.md Insight 8 ("A type signature is an enforced specification" / Wadler's parametricity), a lowering's signature should make fact- or argument-dependent compilation unrepresentable and statically prove that a program compiled once is valid across both the first reading and the restored second reading.
   - **Concrete change:** Restrict `LoweringInput` to compile-time artifacts only:
     ```ts
     export interface LoweringInput {
     	readonly schema: GenSchema
     	readonly query: QueryCase["query"]
     	readonly params: ReadonlyArray<ParamDecl>
     	readonly names: PhysicalNames
     }
     ```
     Compute `params = genParamDecls(c.query)` once per case (reusing it for both `caseInstallation` and `LoweringInput`).
   - **What it deletes and prevents:** Deletes redundant `genParamDecls(c.query)` calls in `conservativeProgram` and every other lowering, and makes inspecting stored rows or runtime parameter values during query lowering unrepresentable by type.

6. **Flat `OracleFailure` forces dummy `side` for `"plan"`, allows contradictory `"reference"` sides, and loses `InstallationFailed`'s `"install"` stage (`test/support/oracle/runner.ts`: `OracleFailure`, `InstallationFailed`)**
   - **Why it matters:** `OracleFailure` combines `{ stage: "plan" | "lower" | "execute" | "reference"; side: string; message: string }` in one flat struct, while `InstallationFailed` separately defines `{ stage: "plan" | "install"; message: string }`. Schema planning has no side (forcing a sentinel `side` string like `""` or `"oracle"`), `stage: "reference"` permits illegal payloads such as `{ stage: "reference", side: "conservative" }`, and `"install"` does not exist on `OracleFailure` so DDL installation failures must be misreported as `"plan"` or `"execute"`. Violates SKILL.md Move 1 ("no `kind` plus fields that only some kinds use; no `""` sentinels").
   - **Concrete change:** Model the failure location as a discriminated union whose arms carry only their own fields, preserving `"install"` so `InstallationFailed` lifts losslessly (or folds into it directly):
     ```ts
     type FailureAt =
     	| { readonly stage: "plan" }
     	| { readonly stage: "install" }
     	| { readonly stage: "lower"; readonly side: string }
     	| { readonly stage: "execute"; readonly side: string }
     	| { readonly stage: "reference" }

     class OracleFailure extends Data.TaggedError("OracleFailure")<{
     	readonly at: FailureAt
     	readonly message: string
     }> {}
     ```
   - **What it deletes and prevents:** Deletes sentinel `side` strings for `"plan"`/`"install"` and redundant `"reference"` side strings; makes invalid `(stage, side)` pairs and stage mislabelling unrepresentable.

7. **Unparsed `name: string` in `Placement["named"]` and split placement types across `Placement` and `RunOptions` (`test/support/oracle/runner.ts`: `Placement`, `RunOptions`, `defaultRunOptions`, `planned`, `namedPlacement`, `caseInstallation`)**
   - **Why it matters:** Three coupled defects:
     - `Placement["named"]` stores a raw `name: string`, so `planned` re-parses `identity.schema(parsedSchemaName(name))` on every single case and invalid schema names (like `""`) remain representable in `Placement` until runtime (violating SKILL.md Move 2 "Parse at the boundary" and Move 4 "Brand what is distinct").
     - The three placement modes are split across two types—2-arm `Placement` (`"named" | "installed"`) and 1-field wrapper `RunOptions { readonly schema: { readonly kind: "fresh" } | Placement }` with `defaultRunOptions`—forcing a separate `"fresh"` branch outside `caseInstallation` before delegating `"named" | "installed"` to `caseInstallation`. (Also, `planned`'s doc comment cites a non-existent `owner` parameter.)
   - **Concrete change:** Have `seat.schema(label)` (or `namedPlacement` / `installations`) parse and brand the schema name once into `SchemaIdentity`, unify all three placement arms in `Placement`, delete `RunOptions` and `defaultRunOptions`, and dispatch all three arms exhaustively in `caseInstallation` (whose callers already hold `Scope.Scope | OracleSeat`):
     ```ts
     export type Placement =
     	| { readonly kind: "fresh" }
     	| { readonly kind: "named"; readonly schema: SchemaIdentity }
     	| { readonly kind: "installed"; readonly installations: Installations }

     const planned = (
     	schema: GenSchema,
     	params: ReadonlyArray<ParamDecl>,
     	target: SchemaIdentity
     ): Effect.Effect<RealInstallPlan, InstallationFailed> => ...
     ```
   - **What it deletes and prevents:** Deletes `RunOptions`, `defaultRunOptions`, per-case `parsedSchemaName` calls in `planned`, and the split `"fresh"` branch outside `caseInstallation`. Makes unparsed/invalid schema names in `Placement` and missed placement arms impossible to write.

8. **`Staged` widens stage tags to `string`, destroying exhaustive error mapping in `runStaged` (`test/support/oracle/runner.ts`: `Staged`, `staged`, `runStaged`, `installations`)**
   - **Why it matters:** `Staged` types `stage` as `string`, so `runStaged` hands `{ readonly stage: string; readonly message: string }` to `failed` (and discards the structured `SqlError` / SQLSTATE by stringifying immediately). Because the literal stage type is erased, `installations` has to ignore `stage` and re-hardcode `stage: "install"` in its `failed` callback, and any multi-stage pipeline must switch on unchecked strings with a fallback. Violates SKILL.md Move 4 and Move 6.
   - **Concrete change:** Parameterize `Staged`, `staged`, and `runStaged` over the stage literal union `S extends string`:
     ```ts
     export interface Staged<S extends string> {
     	readonly stage: S
     	readonly sql: string
     }

     export const staged = <S extends string>(
     	stage: S,
     	statements: ReadonlyArray<string>
     ): ReadonlyArray<Staged<S>> => Arr.map(statements, (sql) => ({ stage, sql }))

     export const runStaged = <S extends string, E>(
     	session: PgConnection,
     	statements: ReadonlyArray<Staged<S>>,
     	failed: (refusal: { readonly stage: S; readonly sql: string; readonly error: SqlError }) => E
     ): Effect.Effect<void, E> => ...
     ```
   - **What it deletes and prevents:** Deletes hardcoded stage repetition (e.g., `({ message }) => new InstallationFailed({ stage: "install", message })` becomes `({ stage, sql, error }) => new InstallationFailed({ stage, message: ... })`) and string-fallback switches in multi-stage pipelines. Makes misspelling or forgetting a pipeline stage a compile error.

9. **`SentProgram` duplicates `PartedStatement<ConservativeParamSlot>` and drops proof of the `checkedStatements` structural audit (`test/support/oracle/runner.ts`: `SentProgram`, `sentConservative`)**
   - **Why it matters:** `SentProgram` re-declares the exact three fields of `#compiler/lower/shapes/index.ts`'s `PartedStatement<ConservativeParamSlot>` (literally citing it in its doc comment), risking silent structural drift. At the same time, `sentConservative` calls `checkedStatements([sent.statement.ast], "conservative program statement")` and returns an unbranded `SentProgram`—throwing away the audit proof (SKILL.md Move 2, "Parse, don't validate"). As a result, either non-conservative `Lowering`s (such as optimized lowerings) can silently bypass the structural SQL audit altogether, or the runner re-audits `conservative`'s output redundantly.
   - **Concrete change:** Alias `PartedStatement` directly (`export type SentProgram = PartedStatement<ConservativeParamSlot>`) instead of re-declaring its fields, and run the post-merge `checkedStatements([sent.statement.ast], ...)` once at the runner's lowering boundary (or behind a single branded `AuditedSentProgram` constructor minted exclusively by `checkedStatements`), deleting the post-merge audit from `sentConservative` while keeping `conservativeProgram`'s pre-merge `flight(program.roots)` audit on the intermediate per-relation statements.
   - **What it deletes and prevents:** Deletes the duplicate `SentProgram` interface definition and per-lowering post-merge audit calls. Makes structural drift from `PartedStatement` and unaudited lowered statements from non-conservative lowerings impossible.

10. **`CaseName` home-rolls `Option<string>`, `LabelledCase extends QueryCase` mixes metadata into domain data, and its doc cites banned hand-built cases (`test/support/oracle/runner.ts`: `LabelledCase`, `CaseName`, `OracleOutcome.name`)**
    - **Why it matters:** `CaseName` defines `{ kind: "unlabelled" } | { kind: "labelled"; label: string }` in a file that already imports `Option` from `"effect"` (violating SKILL.md's "Libraries as they are meant to be used"). Inheriting `LabelledCase extends QueryCase` embeds report metadata inside `QueryCase`, so `restoredCase` spreads `label` onto `QueryCase` while `OracleOutcome` stores a second copy in `name: CaseName` (allowing the two to diverge) and requires a parallel `runLabelledOracle` entry point. Additionally, `LabelledCase`'s doc explicitly describes `"A hand-built case with the name its suite reports it by (runLabelledOracle)"`, directly conflicting with CONTRIBUTING.md Doctrine #2 banning hand-built example lists.
    - **Concrete change:** Delete `CaseName` and change `OracleOutcome.name` to `Option.Option<string>`. If `LabelledCase` / `runLabelledOracle` serves only hand-built example lists, delete both and migrate callers to generated searches/boxes; if parametric boxes attach derived cell names, replace inheritance with composition (`{ readonly label: string; readonly case: QueryCase }`) and collapse `runLabelledOracle` into `runOracle` taking `name: Option.Option<string>`.
    - **What it deletes and prevents:** Deletes `CaseName`, inheritance-coupled `label` on `QueryCase`, and the parallel `runLabelledOracle` path. Eliminates label divergence between `outcome.case` and `outcome.name` and removes an invitation to write banned hand-built examples.

11. **`rosterCodecOf` takes an unnarrowed `ScalarType` and throws a raw `Error` on non-roster carriers (`test/support/oracle/runner.ts`: `rosterCodecOf`)**
    - **Why it matters:** `rosterCodecOf(type: ScalarType, codes: Codebook)` accepts the entire `ScalarType` union, calls `rosterOf(type)`, checks `if (roster === undefined)`, and throws a raw `new Error(...)`. That guard and exception exist solely because callers pass an unnarrowed `ScalarType` alongside a handle/set literal instead of narrowing `type` by `type.carrier`, leaving mismatched `(ScalarType, TypedLiteral)` pairs representable until runtime (violating SKILL.md Move 1, 2, and 3).
    - **Concrete change:** Dispatch on `type.carrier` at the encoding boundary (or narrow the parameter to the roster-bearing arms of `ScalarType` where `roster` is a required field, calling `codecOf(codes, type.roster)` directly).
    - **What it deletes and prevents:** Deletes `rosterCodecOf`, its `roster === undefined` guard, and its raw `throw new Error`. Makes requesting a roster codec for a non-roster scalar type a compile error.
