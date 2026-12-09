# Neon review: the checker (call 1 of 5)

Call `checker.1`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `packages/engine/src/check/checker.ts (lines 1 to 1210; the rest of the file is reviewed in another call)`

## Findings (verbatim)

1. **Cross-query `SourceLoc` leakage, mutable `Map` sharing, broken `Set<ParamUse>` deduplication, and `NodeFacts` duplication in `ClosedImport` (`packages/engine/src/check/checker.ts`: `ClosedImport`, `NodeFacts`, `ParamUse`, `recordedUse`, `HeadLiteral`, `ImportJournal`)**
   - **Why it matters:**
     - *Bug (wrong diagnostic location across queries):* `ClosedImport` is cached across the whole compile via `closedReading`, which intentionally omits `CheckOptions.label` so `read getFoo` and `read getBar` share closed imports. Yet `ParamUse.loc` and `HeadLiteral`'s `"bare"` arm (`loc: SourceLoc`) store the first reader's `SourceLoc` (rooted at `getFoo`). When `getBar` adopts the cached `ClosedImport` and hits a parameter type conflict in `recordedUse` or a bare-literal retyping refusal (`DomainLiteral`) in a union, the refusal blames `getFoo` instead of `getBar`.
     - *Bug (mutable shared state):* `ClosedImport.literals` and `NodeFacts.literals` expose mutable `Map<string, HeadLiteral>` (violating "immutable by default"). Any reader mutating an adopted node's entry mutates the session-cached `ClosedImport` for every later query.
     - *Doc contradiction & bug (`ImportJournal.uses`):* `ImportJournal`'s contract claims "nothing twice", but `Set<ParamUse>` deduplicates by object identity; two imports (or two sites) recording equal `ParamUse` values produce distinct objects and both remain in the set.
     - *Duplicate shape:* `ClosedImport` copies all four fields of `NodeFacts` (`literals`, `unions`, `delivered`, `attached`) instead of embedding it.
   - **Concrete change:**
     Strip caller-rooted `SourceLoc` from cached `ParamUse` (passing the adopting import's `loc`—or rebasing a relative path from the import root onto the adopter's `loc` via `childLoc`—at adoption), store a relative `path` on cached `BareLiteral`, key `ImportJournal.uses` by canonical value, make `literals` a `ReadonlyMap`, and embed `NodeFacts` in `ClosedImport`:
     ```ts
     type ParamUse =
     	| { readonly kind: "scalar"; readonly name: string; readonly type: ScalarType }
     	| { readonly kind: "relation"; readonly name: string; readonly heading: Heading }
     	| { readonly kind: "bound"; readonly name: string }

     const recordedUse = (cell: ParamCell, use: ParamUse, loc: SourceLoc): ParamId => {
     	switch (use.kind) {
     		case "scalar":
     			return cell.use(use.type, loc)
     		case "relation":
     			return cell.relationUse(use.heading, loc)
     		case "bound":
     			return cell.boundUse(loc)
     	}
     }

     interface NodeFacts {
     	readonly literals: ReadonlyArray<readonly [RelNode, ReadonlyMap<string, HeadLiteral>]>
     	readonly unions: ReadonlyArray<readonly [RelNode, UnionArms]>
     	readonly delivered: ReadonlyArray<readonly [RelNode, Heading]>
     	readonly attached: ReadonlyArray<readonly [RelNode, ReadonlySet<string>]>
     }

     interface ImportJournal {
     	readonly uses: Map<string, ParamUse> // keyed by canonicalTextOf(use)
     	readonly searches: Map<SearchKey, RelNode>
     	readonly reads: Map<ClosedImportKey, RelNode>
     }

     export interface ClosedImport {
     	readonly node: RelNode
     	readonly facts: NodeFacts
     	readonly imports: ReadonlyArray<readonly [ClosedImportKey, RelNode]>
     	readonly declared: ReadonlyArray<Declared>
     	readonly searches: ReadonlyArray<readonly [SearchKey, RelNode]>
     	readonly uses: ReadonlyArray<ParamUse>
     }
     ```
   - **What it deletes & prevents:** Deletes the four duplicated fields on `ClosedImport`, caller-rooted `loc` on `ParamUse`, and reference-identity `Set<ParamUse>`. Makes cross-query `SourceLoc` contamination, cross-query mutation of cached literal maps, and forgetting to sync `NodeFacts` with `ClosedImport` unrepresentable.

2. **Missed `isInstantType` check on second endpoint and unsound asymmetric range typing in `rangeFromEnds` (`packages/engine/src/check/checker.ts`: `rangeFromEnds`)**
   - **Why it matters:**
     - *Bug (missed refusal):* `rangeFromEnds` refuses `isInstantType(first.nominal)` but never checks `isInstantType(last.nominal)`. Because `rangeType` accepts `int4`, `int8`, `date`, and domains over them (which is why `isInstantType(first.nominal)` must be checked even when `ranged.ok` holds), `r.range(baseValue, instantValue)` satisfies `ranged.ok`, `!isInstantType(first.nominal)`, and `compatible(last.nominal, first.nominal)`, silently admitting an instant as the upper endpoint.
     - *Bug (unsound & order-dependent typing):* `rangeType(first.nominal, undefined, ...)` derives the range type from `first.nominal` alone while only requiring `compatible(last.nominal, first.nominal)`. For two compatible types with different refinements (e.g. `PositiveInt4` and `int4`, or `PositiveInt4` and `NegativeInt4`), `r.range(posInt, anyInt)` types the result as a range over `PositiveInt4` even though `last` is not positive, and `r.range(a, b)` produces a different type from `r.range(b, a)`.
   - **Concrete change:**
     Validate both endpoints symmetrically (refusing instants on either), compute their common endpoint type via `agreedType`, and construct the range over that common type:
     ```ts
     const rangeFromEnds = (
     	args: readonly [ResolvedExpr, ResolvedExpr],
     	env: LowerEnv<Resolved>,
     	patterns: PatternDfas,
     	at: SourceLoc
     ): { readonly call: ProducerCallOver<ScalarExpr>; readonly type: ScalarType } => {
     	const first = unwrap(lowerTerm(args[0], env))
     	const last = unwrap(lowerTerm(args[1], env))
     	const checkEndpoint = (nominal: ScalarType, index: 0 | 1): void => {
     		const loc = childLoc(at, index)
     		if (!rangeType(nominal, undefined, loc).ok || isInstantType(nominal)) {
     			refuse(
     				"MalformedDescription",
     				loc,
     				`a range endpoint for range, int4, int8, date or a domain over one, not ${typeLabel(nominal)}`
     			)
     		}
     	}
     	checkEndpoint(first.nominal, 0)
     	checkEndpoint(last.nominal, 1)
     	const common =
     		agreedType([first.nominal, last.nominal], patterns) ??
     		refuse("MalformedDescription", childLoc(at, 1), "endpoints of one type for range")
     	const ranged = rangeType(common, undefined, at)
     	if (!ranged.ok) {
     		return refuse("MalformedDescription", at, `a range over ${typeLabel(common)}`)
     	}
     	return {
     		call: { producer: producerKinds.range, args: [first.expr, last.expr] },
     		type: ranged.value
     	}
     }
     ```
   - **What it deletes & prevents:** Deletes the asymmetric `first.nominal`-only check. Makes instant smuggling in `args[1]` and unsound domain narrowing of range bounds impossible.

3. **Unescaped delimiter collisions and unbranded closed/correlated key conflation in `importedKey`, `boundPart`, and `ImportKey` (`packages/engine/src/check/checker.ts`: `boundPart`, `importedKey`, `ImportKey`, `ImportJournal`, `ClosedImport`)**
   - **Why it matters:**
     - *Bug (cache key collision):* `importedKey` joins entries with `" "` and `"="` (`${param}=${part.text}`), and `boundPart` formats `p:${value.cell.name}` and `c:${value.node}:${value.name}` with no escaping, even though `canonicalTextOf` is already called inside the `"literal"` arm. Bindings whose parameter or column names contain `" "`, `"="`, or `":"` collide: `{ a: param("x b=p:y") }` and `{ a: param("x"), b: param("y") }` both produce `"q0 a=p:x b=p:y"`, aliasing two distinct imports to one DAG node.
     - *Illegal state representable (SKILL.md #1, #4):* `ImportKey` uses `{ text: string; closed: boolean }` instead of a discriminated union of branded keys, and `ImportJournal.reads`, `ImportJournal.searches`, and `ClosedImport.imports` all take bare `string`. A correlated key (which embeds a DAG-local `NodeId`) can be passed to session-wide closed-import storage or mixed with search keys without a type error.
   - **Concrete change:**
     Serialize structured key data once with `canonicalTextOf`, and split `ImportKey` into a union over nominal brands:
     ```ts
     export type ClosedImportKey = string & { readonly __brand: "ClosedImportKey" }
     type CorrelatedImportKey = string & { readonly __brand: "CorrelatedImportKey" }
     export type SearchKey = string & { readonly __brand: "SearchKey" }

     type ImportKey =
     	| { readonly kind: "closed"; readonly key: ClosedImportKey }
     	| { readonly kind: "correlated"; readonly key: CorrelatedImportKey }

     type KeyTerm =
     	| readonly ["p", string]
     	| readonly ["l", LiteralDesc, Typing]
     	| readonly ["c", NodeId, string]
     	| readonly ["q", number, ReadonlyArray<readonly [string, KeyTerm]>]

     const importedTerm = (
     	session: CheckSession,
     	query: ResolvedQuery,
     	values: ReadonlyMap<string, BindValue>
     ): { readonly term: KeyTerm; readonly closed: boolean } => {
     	let closed = true
     	const entries: Array<readonly [string, KeyTerm]> = []
     	for (const [param, value] of [...values].toSorted(([a], [b]) => compareStrings(a, b))) {
     		const part = boundTerm(session, value)
     		closed = closed && part.closed
     		entries.push([param, part.term])
     	}
     	return { term: ["q", session.place(query), entries], closed }
     }

     const importedKey = (
     	session: CheckSession,
     	query: ResolvedQuery,
     	values: ReadonlyMap<string, BindValue>
     ): ImportKey => {
     	const { term, closed } = importedTerm(session, query, values)
     	const text = canonicalTextOf(term)
     	return closed
     		? { kind: "closed", key: text as ClosedImportKey } // minted via Brand.nominal in its owner module
     		: { kind: "correlated", key: text as CorrelatedImportKey }
     }
     ```
     (Using the repository's `Brand.nominal` helper rather than a cast.)
   - **What it deletes & prevents:** Deletes the hand-rolled unescaped string grammar (`q`, `p:`, `l:`, `c:`, `r(...)`, `=`, `" "`) and the `closed: boolean` flag on `ImportKey`. Makes delimiter collisions in import keys and storing a DAG-local correlated import in the session-wide `ClosedImport` cache impossible.

4. **Duplicate reading vocabularies (`QueryRead` vs `RootRole`) admit impossible pairs and split the `ClosedImport` cache between `"rows"` and `"page"` (`packages/engine/src/check/checker.ts`: `QueryRead`, `CheckOptions`, `RootRole`, `closedReading`)**
   - **Why it matters:**
     - *Illegal state representable & duplicate vocabulary (SKILL.md #1, #5):* `QueryRead` (`"rows" | "page" | "readBack" | "membership" | "region"`) repeats five of `RootRole`'s seven arms, while `"member"` and `"relation"` pass `options.read: "rows"` alongside a separate `RootRole`. Nothing prevents mismatched combinations such as `options.read: "readBack"` with `origin.role: { kind: "page" }`.
     - *Performance bug:* `closedReading(options)` keys `session.closedImports` on `${options.read} ${canonicalTextOf(options.clock)}`. Yet `ScopeOrigin`'s own contract states "only the root writes a member or reads a page"—an import's origin is `{ kind: "import" }`, never a page. Keying by `options.read` splits `"rows"` and `"page"` into separate cache entries, forcing every closed definition shared between a rows query and a paginated query to be re-checked from scratch.
   - **Concrete change:**
     Delete `QueryRead`, carry `role: RootRole` as the single source of truth on `CheckOptions`, and derive the ambient source mode exhaustively for `closedReading` (and delta/membership checks):
     ```ts
     export interface CheckOptions {
     	readonly role: RootRole
     	readonly label: string
     	readonly clock: ClockBinding
     	readonly session: CheckSession
     }

     type AmbientReading = "ordinary" | "readBack" | "region" | "membership"

     const ambientReading = (role: RootRole): AmbientReading => {
     	switch (role.kind) {
     		case "rows":
     		case "page":
     		case "member":
     		case "relation":
     			return "ordinary"
     		case "readBack":
     			return "readBack"
     		case "region":
     			return "region"
     		case "membership":
     			return "membership"
     	}
     }

     const closedReading = (options: CheckOptions): ClosedReadingKey =>
     	closedReadingKey(canonicalTextOf([ambientReading(options.role), options.clock]))
     ```
   - **What it deletes & prevents:** Deletes `QueryRead` and any second `RootRole` parameter passed beside `CheckOptions`. Makes `options.read`/`origin.role` disagreement unrepresentable and eliminates redundant re-checking of closed imports across `"rows"` and `"page"` queries.

5. **Column-name collision bug in `producedColumn` and duplicated fresh-column naming (`packages/engine/src/check/checker.ts`: `producedColumn`, `aggregateColumns`)**
   - **Why it matters:**
     - *Bug (duplicate column in heading):* `aggregateColumns` loops until `!taken.has(column)`, but `producedColumn` does only `keyColumns.includes(name) ? `__produced_${name}` : name` without testing whether `__produced_${name}` is already in `keyColumns`. If `keyColumns` contains both `span` and `__produced_span` (e.g., from a parent correlation or prior stage), `producedColumn` emits a colliding heading column name.
     - *Duplicate concept:* `freshColumnName` is already imported from `#compiler/check/scan.ts`, alongside two separate inline naming implementations (`aggregateColumns` and `producedColumn`).
   - **Concrete change:**
     Replace both inline schemes with one collision-free placement helper (preserving exact existing names `__agg_<name>_2` and `__produced_<name>` when free, and stepping `_2`, `_3`, ... when taken):
     ```ts
     const freshPlaced = (
     	taken: Set<string>,
     	name: string,
     	prefix: string,
     	firstNumbered: boolean
     ): string => {
     	let column = name
     	if (taken.has(column)) {
     		column = firstNumbered ? `${prefix}${name}_2` : `${prefix}${name}`
     		for (let n = firstNumbered ? 3 : 2; taken.has(column); n++) {
     			column = `${prefix}${name}_${n}`
     		}
     	}
     	taken.add(column)
     	return column
     }

     const producedColumn = (
     	keyColumns: ReadonlyArray<string>,
     	[name, head]: readonly [string, ProducerHead]
     ): Placed<ProducerHead> => ({
     	name,
     	column: freshPlaced(new Set(keyColumns), name, "__produced_", false),
     	head
     })
     ```
     (Or route both through `freshColumnName` if its suffixing matches golden outputs.)
   - **What it deletes & prevents:** Deletes the one-shot `includes` check in `producedColumn` and duplicate collision loops. Makes duplicate heading column names from range producers impossible.

6. **`boundConstant` fails to enforce a bound constant's stated refinement at wider use types and re-parses on every use (`packages/engine/src/check/checker.ts`: `ScalarBinding`, `boundConstant`)**
   - **Why it matters:**
     - *Bug (missed domain/regex check):* `ScalarBinding`'s `"literal"` arm holds unparsed `value: LiteralDesc` plus `stated: Typing`. In `boundConstant`, when `constant.stated` is `{ kind: "typed", type: S }` and the imported parameter is used at a wider compatible `type` (e.g., `compareType(S)` = `baseOf(S)` or `wildcardText` for a regex text), `compatible(S, type)` passes and `schema.literal(constant.value, type, ...)` validates only against the wider `type`—never checking `constant.value` against `S`. An invalid typed literal such as `PositiveInt4.literal(-5)` or `Email.literal("not-an-email")` bound to a compared parameter passes silently.
     - *Parse, don't validate (SKILL.md #2):* Holding raw `LiteralDesc` discards parse proof and re-parses/re-validates the constant (including regex checks) at every single use inside the import.
   - **Concrete change:**
     Parse stated-type bound constants once at bind time into a `TypedLiteral`, splitting `ScalarBinding`'s `"literal"` arm into `"typedLiteral"` and `"bareLiteral"`, and skip re-parsing in `boundConstant` whenever `subsumes(type, constant.type)`:
     ```ts
     type ScalarBinding =
     	| { readonly kind: "param"; readonly cell: ParamCell }
     	| {
     			readonly kind: "typedLiteral"
     			readonly value: LiteralDesc
     			readonly literal: TypedLiteral
     			readonly type: ScalarType
     			readonly loc: SourceLoc
     	  }
     	| {
     			readonly kind: "bareLiteral"
     			readonly value: LiteralDesc
     			readonly loc: SourceLoc
     	  }
     	| { readonly kind: "column"; readonly outer: Outer }

     const boundConstant = (
     	schema: SchemaReading,
     	constant: Extract<ScalarBinding, { readonly kind: "typedLiteral" | "bareLiteral" }>,
     	type: ScalarType,
     	patterns: PatternAutomata
     ): ExprSpec => {
     	if (constant.kind === "bareLiteral") {
     		return literalSpec(schema.literal(constant.value, type, constant.loc, patterns, "stored"), type)
     	}
     	if (!compatible(constant.type, type)) {
     		refuse(
     			"MalformedDescription",
     			constant.loc,
     			`a bound constant of ${typeLabel(type)}, not ${typeLabel(constant.type)}`
     		)
     	}
     	const literal = subsumes(type, constant.type)
     		? constant.literal
     		: schema.literal(constant.value, type, constant.loc, patterns, "stored")
     	return literalSpec(literal, type)
     }
     ```
   - **What it deletes & prevents:** Deletes deferred/skipped validation of `stated.type` and redundant re-parsing at wider or identical use sites. Makes accepting an invalid typed literal in a `bind` map impossible.

7. **Module-global untyped `WeakMap<object, Map<...>>` cache (`deltaKeysOf` / `deltaKeys`) with order-dependent ignored thunk (`packages/engine/src/check/checker.ts`: `deltaKeysOf`, `deltaKeys`)**
   - **Why it matters:**
     - *Weak types & misplaced ownership (SKILL.md #2, #5):* `deltaKeys` accepts `info: object` (erasing the relation type completely), stores results in a module-global mutable `WeakMap<object, Map<"declared" | "none", ReadonlyArray<DeclaredKey>>>`, allocates a dynamic `Map` per relation for a static 2-case pair, and takes a `keys: () => ReadonlyArray<DeclaredKey>` thunk that is silently ignored on every call after the first—even for `"none"`, which is always empty. Its own doc comment calls the result "the schema's own object", and it was spliced right between `boundConstant`'s doc comment and `boundConstant`.
   - **Concrete change:**
     Compute and freeze `{ readonly declared: ReadonlyArray<DeclaredKey>; readonly none: readonly [] }` once per relation inside `SchemaReading` (preserving distinct per-relation frozen array identity for `logical/props.ts leafProps`), exposed via a typed accessor on the relation descriptor (or `SchemaReading.deltaKeys(relation, reading)`), and delete `deltaKeysOf` and `deltaKeys` from `checker.ts`.
   - **What it deletes & prevents:** Deletes module-global mutable state (`deltaKeysOf`), the `info: object` erasure, the dynamic 2-entry `Map`, and the order-dependent `keys` thunk. Makes passing a non-relation object or silently dropping a conflicting key computation impossible.

8. **Duplicate types and helpers: `LiteralTyping` vs `Typing`, `groupColumnType` vs `agreedType` vs `commonColumnsOf`, and vestigial `Binding` wrapper on `Slot` (`packages/engine/src/check/checker.ts`: `LiteralTyping`, `groupColumnType`, `agreedType`, `commonColumnsOf`, `Binding`, `Outer`, `Slot`, `ScalarBinding`)**
   - **Why it matters:**
     - *One implementation per concept:*
       1. `LiteralTyping` (`{ kind: "fixed"; type: ScalarType } | { kind: "bare" }`) is an exact renamed duplicate of `Typing` (`{ kind: "typed"; type: ScalarType } | { kind: "untyped" }`), already imported from `#compiler/scalar/compute/term.ts`.
       2. `groupColumnType` re-implements `agreedType`'s `sameTypes` / `compatibleTypes` / `refinement.common` dispatch verbatim. Likewise `commonColumnsOf` repeats `sameTypes(known) ? undefined : refinement.common(known, patterns)` and encodes "already uniform" as `widen: undefined` (violating SKILL.md #1), even though callers must still compare each group's type against `widen` whenever only some groups need widening (e.g., `int4` vs `PositiveInt4`).
       3. `Binding` (`{ readonly type: ScalarType }`) is a 1-field wrapper on `UserSlot` and `HiddenSlot`, forcing callers to branch on `slot.kind` just to read a `Slot`'s `ScalarType`, while `ScalarBinding`'s `"column"` arm duplicates `Outer`'s three fields.
   - **Concrete change:**
     - Delete `LiteralTyping` and use `Typing` (`typed` / `untyped`).
     - Define `groupColumnType` directly in terms of `agreedType`, and have `commonColumnsOf` return `Heading` (`ReadonlyArray<HeadingColumn>`) via `agreedType` (or `groupColumnType`):
       ```ts
       const groupColumnType = (
       	types: NonEmptyReadonlyArray<ScalarType>,
       	column: HeadingColumn,
       	loc: SourceLoc,
       	patterns: PatternDfas
       ): ScalarType =>
       	agreedType(types, patterns) ??
       	refuse(
       		"MalformedDescription",
       		loc,
       		`arms of one heading with one type per column; ${column.name} is ${types.map(typeLabel).join(" and ")}`
       	)
       ```
     - Delete `Binding`, place `readonly type: ScalarType` directly on every `Slot` (with `Outer` narrowed to `{ readonly node: NodeId; readonly name: string }`, or shared between `ParentSlot`, `ParamSlot`, and `ScalarBinding`'s `"column"` arm):
       ```ts
       type TypedSlot<Kind extends string> = SlotOf<Kind> & { readonly type: ScalarType }
       type UserSlot = TypedSlot<"user">
       type ParentSlot = TypedSlot<"parent"> & { readonly outer: OuterRef; readonly head: NodeId }
       type ParamSlot = TypedSlot<"param"> & { readonly outer: OuterRef }
       type HiddenSlot = TypedSlot<"hidden">
       ```
   - **What it deletes & prevents:** Deletes `LiteralTyping`, `Binding`, the duplicated `sameTypes`/`compatibleTypes`/`refinement.common` branches, the `widen: undefined` sentinel, and any `slotType(slot)` switch. Makes drift between parallel literal-typing and common-type computations impossible.
