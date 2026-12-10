# Neon review: analysis: theory, families, upkeep and the schema analysis (call 4 of 6)

Call `theory-rest.4`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `packages/engine/src/analysis/schema.ts (lines 1 to 599; the rest of the file is reviewed in another call)`

## Findings (verbatim)

1. **Collapse `claimedRows` and `claimsMemberships` into one checked scope pass; fix silent prefix truncation in `at`, the `O(|scope| * |holdings|)` scan, and unchecked `ClaimsMembership.filter`**
   - **Defect:** `packages/engine/src/analysis/schema.ts`: `claimedRows`, `ClaimsMembership`, `claimsMemberships`.
     1. *Two representations of one concept + deferred checking:* `claimedRows` checks each unit's `owner.query` once against `base` into `Owning { unit, dag: checked.dag }` and builds a `Restriction` pairing member fields with `owner.fields`. Then `claimsMemberships` loops over `role.scope` and `unit.members` a second time, throws that checked DAG away, resolves `member.fields` to `LawField`s only to extract `f.name` back out and reach past `base` into pre-checked `role.base.relations[member.relation]?.fields[f.name]?.desc`, and synthesizes an **unchecked** `filter: QueryDesc` via `claimsFilter(key, owner, role.loc)`.
     2. *Silent prefix-truncation bug:* In `claimedRows`, `at` zips `fields` with `owner.fields` via `mapNonEmpty(fields, (left, i) => ({ left, right: defined(owner.fields[i], ...) }))`. If `fields.length > owner.fields.length`, `defined` throws; if `fields.length < owner.fields.length`, `mapNonEmpty` **silently drops trailing columns of `owner.fields`**, producing a partial-key `Restriction` that leaks rows across unit boundaries.
     3. *Quadratic scan + sentinel probing:* Inside `for (const { unit, owner } of role.scope)`, `claimedRows` scans every entry of `base.holdings` (`O(|role.scope| * |base.holdings|)` per role) and probes `holding.kind === "stored" ? holding.relation.unit : undefined` followed by `held?.kind === "unit"`.
   - **Why it matters:** Violates *one implementation per concept*, *parse at the boundary; never re-validate inside*, and first-principles performance bounds. Re-wrapping raw `owner.query` per member relation forces `write/entry/precheck.ts` to re-check `owner.query` for every write compilation (and hides malformed `claimsFilter` queries until a write compiles), the parallel-array zip allows silent scope corruption on arity mismatch, and scanning all holdings per scope unit scales quadratically in schema size.
   - **Concrete change:**
     - Index unit-scoped stored derived holdings once when constructing the base schema:
       ```ts
       readonly holdingsByUnit: ReadonlyMap<
       	string,
       	ReadonlyArray<{ readonly name: string; readonly fields: NonEmptyReadonlyArray<string> }>
       >
       ```
     - Add an exact-length zip `zipNonEmptyExact<A, B, C>(as, bs, f, label)` that calls `defect` whenever `as.length !== bs.length`.
     - Replace `ClaimsMembership.filter: QueryDesc` with the already-checked `Owning` and paired key columns (or, if `write/entry/precheck.ts` shares one precheck evaluator with `FilteredEntry`, check `claimsFilter` once into `AdmittedQuery` in the same `CheckSession` rather than carrying raw `QueryDesc`):
       ```ts
       export interface ClaimsMembership {
       	readonly target: RelationInfo
       	readonly owner: Owning
       	readonly on: NonEmptyReadonlyArray<{
       		readonly field: LawField
       		readonly ownerField: string
       	}>
       }

       interface RoleScope {
       	readonly worldRows: WorldRows
       	readonly memberships: ReadonlyMap<string, ClaimsMembership>
       }
       ```
     - Merge `claimedRows` and `claimsMemberships` into a single `analyzeRoleScope(role: OwnedRole, base: RealitySchema): RoleScope` that checks each unit's `owner.query` once, looks up `base.holdingsByUnit.get(unit.name)` in `O(1)`, and populates both `worldRows.restricted` and `memberships` in one traversal using `zipNonEmptyExact`.
   - **What this deletes and prevents:** Deletes `claimsMemberships`, `claimsFilter` (if prechecks evaluate `Owning.dag` directly), the `role.base.relations[...]?.fields[...]?.desc` reach-back, the nested `base.holdings` scan and `undefined` sentinel branch, and the duplicate `role.scope` loop. Makes partial-key silent truncation, unchecked `QueryDesc` leakage into `CheckedSchema`, and per-write re-checking of `owner.query` impossible.

> **Verdict: ADAPTED** (S-MODEL, small, P4). The positional pairing in claimedRows (analysis/schema.ts:335-370) cannot truncate: owner.fields is the unit heading (schema/scope.ts:33-39) and member and declared fields share its arity. Still pair by field name so the invariant is structural; the scope-by-holdings scan cost is negligible. At `packages/engine/src/analysis/schema.ts:335`.

> **Status:** fixed ef145f5b — the owner's head is its unit's heading by name: UnitOwner's `fields` copy is deleted, claimedRows pairs each member's and stored relation's key field with the unit heading field of its position and the owner head field of that name (unitPairs), another arity a defect rather than a dropped or thrown field, and claimsFilter binds each key field to the owner head field it names (`owner`), no positional zip. The holdings scan stays (negligible, per the verdict). Generated SQL byte-identical (own config; qti-pie pantry and ledger).

2. **Split `CheckedSchema` / `CheckedWorld` into `RealitySchema` and `RoleSchema` (make role-over-role and level-within-role unrepresentable; delete `noClaimed`)**
   - **Defect:** `packages/engine/src/analysis/schema.ts`: `CheckedWorld`, `RealityWorld`, `RoleWorld`, `RealityReading`, `SchemaRelation`, `noClaimed`.
     - `RoleWorld.base` and `RealityReading`'s `within.installation` are both typed as the conflated `CheckedSchema`, even though `RoleEntry`'s `whole` arm holds `relation: BaseRelation` (excluding `WorldRelation`), `claimedRows` reads `base.holdings`, and `ordinaryOf` reads `base.relations`—all of which prove a role's base and an installation are strictly reality schemas, never roles.
     - Because `CheckedSchema` serves both worlds, reality must carry the dummy empty map `noClaimed: ReadonlyMap<string, ClaimsMembership> = new Map()` for a role-only concept (even though `writes` already lives on `RoleWorld`), and reality consumers are exposed to `SchemaRelation = BaseRelation | WorldRelation`.
   - **Why it matters:** Violates *make illegal states unrepresentable* (no `kind` plus fields only some kinds use) and *no fallbacks* (`noClaimed` sentinel map for absent role scope).
   - **Concrete change:** Split `CheckedSchema` into two distinct types that both implement `SchemaReading`:
     ```ts
     export type RealityReading =
     	| { readonly kind: "analyzed" }
     	| { readonly kind: "within"; readonly installation: RealitySchema }

     export interface RoleWorld {
     	readonly role: OwnedRole
     	readonly base: RealitySchema
     	readonly entries: ReadonlyMap<string, RoleEntry>
     	readonly writes: ReadonlyMap<string, RoleWrite>
     	readonly worldRows: WorldRows
     	readonly claims: ReadonlyMap<string, ClaimsMembership>
     }
     ```
     With `RealitySchema` holding reality-only state (`relations`, `closed`, `holdings`, `holdingsByUnit`, `served`, `reading`, `BaseRelation` lookup) and `RoleSchema` holding `RoleWorld` (constructed via `base.checkRole(role)`).
   - **What this deletes and prevents:** Deletes `CheckedWorld`, `RealityWorld`, `SchemaRelation`, `noClaimed`, and every `world.kind === "role" ? ... : ...` branch on `CheckedSchema`. Makes constructing a role over a role, reading a reality level within a role, accessing holdings/closed tables on a role, reading `claims`/`writes` on reality, and encountering `WorldRelation` in reality code compile-time errors.

> **Verdict: ADAPTED** (S-MODEL, small, P4). CheckedSchema is already generic over its world (analysis/schema.ts:635), so a class split is unnecessary. Type RoleWorld.base (schema.ts:288-293) and RealityReading.installation (schema.ts:317-319) as CheckedSchema<RealityWorld> to rule out role over role and level within role, move claims onto RoleWorld and delete noClaimed (schema.ts:378, 1003, 1070). At `packages/engine/src/analysis/schema.ts:288`.

> **Status:** fixed ef145f5b — RoleWorld `base` and RealityReading `installation` are CheckedSchema<RealityWorld>, so a role over a role and a level within a role do not type-check; roleOver takes a reality receiver; RoleWorld holds `claims`, and noClaimed, claimsMembership and #claimed are deleted (write/frontend/compile.ts claimsOf reads the role's world). Generated SQL byte-identical.

3. **Delete `ordinaryOf` and stop turning trusted `OwnedRole` invariant failures into user `MalformedDescription` refusals (fixes wrong error message in `claimsMemberships`)**
   - **Defect:** `packages/engine/src/analysis/schema.ts`: `ordinaryOf`, `checkedEntryOf`, `claimsMemberships`, `roleWrites`.
     - **Real bug:** `ordinaryOf` hardcodes `refuse("MalformedDescription", loc, \`a write into an ordinary relation of the base, not ${name}\`)`, and `claimsMemberships` calls it for a unit member (`member.relation`), emitting a false error message about a write when the subject is a unit member of `role.scope`.
     - **Boundary violation:** `roleWrites`'s own comment acknowledges *"Ownership analyzed each entry over the base's description, so a name it gives is one the base declares."* Every relation and field name in `OwnedRole` was already validated by `schema/own.ts` against `role.base`. Yet `ordinaryOf` and `checkedEntryOf` re-validate those names as user-facing `MalformedDescription` refusals, while `claimsMemberships` immediately below uses `defined(...)` (internal `defect`) for the exact same ownership guarantee.
   - **Why it matters:** Violates *parse at the boundary; never re-validate inside* (never defend against a trusted component) and grizzle's compiler-error discipline: a broken ownership postcondition or a mismatched `(role, base)` argument is an internal compiler error (`defect`), never a user `MalformedDescription`.
   - **Concrete change:**
     - Delete `ordinaryOf`.
     - Verify `role.base === base.owned` once at the single entry point (`base.checkRole(role)`) via `defect` if mismatched.
     - Resolve owned names in `checkedEntryOf`, `roleWrites`, and `analyzeRoleScope` with `defined(...)`:
       ```ts
       const target = defined(
       	base.relations.get(owned.target),
       	`owned target ${owned.target} in base schema`
       )
       const field = (name: string): LawField =>
       	defined(target.fields.get(name), `owned field ${target.name}.${name}`)
       ```
   - **What this deletes and prevents:** Deletes `ordinaryOf` and three spurious `refuse("MalformedDescription", ...)` paths. Eliminates the misleading write-error message on unit members and prevents internal ownership bugs or mismatched `(role, base)` pairs from being disguised as user schema errors.

> **Verdict: ACCEPTED** (S-MODEL, small, P4). ordinaryOf (analysis/schema.ts:381) reports a broken ownership invariant as MalformedDescription with a write-specific message, and claimsMemberships reuses it for unit members (schema.ts:429-460), where the message is wrong. The invariant is ownership's: read it with defined or defect. At `packages/engine/src/analysis/schema.ts:381`.

> **Status:** fixed bddd0860 — ordinaryOf reads ownership's invariant with defined (a defect naming the relation), never a MalformedDescription with a write's message; checkedEntryOf's field lookup likewise, and claimsMemberships takes a key field's type from the relation it already holds rather than a second lookup in role.base.

4. **Promote `WritableEntry`'s filter state to a top-level discriminated union; delete `FilteredEntry`'s intersection hack and `entryRows`'s per-call object copy**
   - **Defect:** `packages/engine/src/analysis/schema.ts`: `CheckedEntry`, `FilteredEntry`, `HeldRows`, `entryRows`, `RoleWrite`, `roleWriteRows`, `checkedEntryOf` (and `WritableEntry` in `#compiler/schema/entry.ts`).
     - Because `WritableEntry<R, F>` nests `filter: { kind: "none" } | { kind: "query", ... }` inside a flat struct, TypeScript cannot narrow `entry` by switching on `entry.filter.kind`. To work around this, `FilteredEntry` is defined as an intersection hack (`CheckedEntry & { readonly filter: Extract<CheckedEntry["filter"], { readonly kind: "query" }> }`) and `entryRows` allocates a shallow copy `{ ...entry, filter }` on every call purely to satisfy the typechecker.
     - `RoleWrite` duplicates `name`, `mode`, `loc` in both arms and stores the target `RelationInfo` under two different paths (`write.relation` vs `write.writable.target`), while `checkedEntryOf`, `entryRows`, and `roleWriteRows` repeatedly re-dispatch over `filter.kind` and `write.kind`.
   - **Why it matters:** Violates *discriminated unions whose arms carry exactly their own fields*, *no `{ kind: "none" }` sentinel fields*, and *immutable by default: frozen values are shared by reference, never defensively copied*.
   - **Concrete change:**
     - Discriminate `WritableEntry<R, F>` at the top level (removing `EntryFilter`'s `"none"` variant):
       ```ts
       interface WritableEntryBase<R, F> {
       	readonly entry: string
       	readonly target: R
       	readonly head: ReadonlyMap<string, WritableHead<F>>
       	readonly fixed: ReadonlyArray<FixedField<F>>
       }

       export type UnfilteredWritableEntry<R, F> = WritableEntryBase<R, F> & {
       	readonly kind: "unfiltered"
       }

       export type FilteredWritableEntry<R, F> = WritableEntryBase<R, F> & {
       	readonly kind: "filtered"
       	readonly filter: QueryEntryFilter<F>
       }

       export type WritableEntry<R, F> =
       	| UnfilteredWritableEntry<R, F>
       	| FilteredWritableEntry<R, F>

       export type CheckedEntry = WritableEntry<RelationInfo, LawField>
       export type FilteredEntry = FilteredWritableEntry<RelationInfo, LawField>
       ```
     - Factor common fields out of `RoleWrite`:
       ```ts
       export interface RoleWrite {
       	readonly name: string
       	readonly mode: WriteMode
       	readonly target: RelationInfo
       	readonly loc: SourceLoc
       	readonly access:
       		| { readonly kind: "whole" }
       		| { readonly kind: "rows"; readonly writable: CheckedEntry }
       }
       ```
     - `entryRows` switches exhaustively on `entry.kind` and shares `entry` by reference with zero copying (`return { kind: "filtered", entry }`), and `checkedEntryOf` switches exhaustively on `owned.kind`.
   - **What this deletes and prevents:** Deletes `EntryFilter`'s `{ kind: "none" }` sentinel, the `FilteredEntry` intersection/Extract hack, the `{ ...entry, filter }` copy in `entryRows`, and the duplicated `name`/`mode`/`loc` fields and divergent `relation` vs `writable.target` paths on `RoleWrite`. Makes accessing `.filter` on an unfiltered entry a compile error and eliminates defensive copying.

> **Verdict: ACCEPTED** (S-MODEL, small, P4). FilteredEntry is an intersection type (analysis/schema.ts:253), entryRows copies {...entry, filter} per call (schema.ts:270-278), and RoleWrite restates fields (schema.ts:232-246). Make the filter state a discriminated union on WritableEntry and drop the copy. At `packages/engine/src/analysis/schema.ts:253`.

> **Status:** fixed bddd0860 — WritableEntry is a union on `kind`, `unfiltered` or `filtered` with its EntryFilter (no `none` arm), so FilteredEntry is that arm, not an intersection, and entryRows returns the entry without copying it; RoleWrite holds its `target` relation once beside its `whole` or `rows` arm, so roleWrites and WrittenEntry (physical/ddl/roles.ts) and the per-arm switches in write/frontend/compile.ts, member-facts.ts and adapter/served/refusals.ts are deleted. Generated SQL byte-identical.

5. **Partition `OwnedField` into written vs generated fields once to eliminate the temporal-coupling lie in `unwrittenRead` and the conflated `undefined` / decoupled `above` predicate in `GenerationRow`**
   - **Defect:** `packages/engine/src/analysis/schema.ts`: `unwrittenRead`, `GenerationRow`.
     - `unwrittenRead(f: OwnedField)` returns `undefined` (meaning "caller-written / allowed") for `case "generated"`, relying purely on a comment-documented pass ordering (*"which `generatedRule` refuses first"*).
     - `GenerationRow.written: (field: string) => ScalarType | undefined` repeats the exact same conflation, returning `undefined` for *both* a generated field and a nonexistent field.
     - `GenerationRow` also decouples `closed: ClosedRelations` (a map) from `above: (relation: string) => boolean` (a closure), making the illegal state "relation present in `closed` AND `above(rel) === true`" representable and forcing callers to respect an implicit check order.
   - **Why it matters:** Violates *parse, don't validate* and *make illegal states unrepresentable*. Any pass reordering or reuse of `unwrittenRead` / `GenerationRow` silently treats a generated column as caller-written or missing, and two decoupled closed-relation structures can drift out of sync.
   - **Concrete change:**
     - Partition a stored relation's fields once before checking generated expressions:
       ```ts
       type OwnedGeneratedField = Extract<OwnedField, { readonly writing: { readonly kind: "generated" } }>
       type OwnedWrittenField = Exclude<OwnedField, OwnedGeneratedField>
       ```
     - Narrow `unwrittenRead` to `OwnedWrittenField`:
       ```ts
       const unwrittenRead = (f: OwnedWrittenField): UnwrittenRead | undefined => {
       	switch (f.writing.kind) {
       		case "drawn":
       		case "accumulated":
       		case "place":
       		case "instant":
       			return f.writing.kind
       		case "caller":
       			return undefined
       	}
       }
       ```
     - Replace `GenerationRow`'s closures with explicit, disjoint data tables built from the partition:
       ```ts
       interface GenerationRow {
       	readonly written: ReadonlyMap<string, ScalarType>
       	readonly generated: ReadonlySet<string>
       	readonly closed: ClosedRelations
       	readonly aboveLevel: ReadonlySet<string> // disjoint from closed by construction
       }
       ```
       (Or combine `closed` and `aboveLevel` into one `ReadonlyMap<string, { readonly kind: "usable"; readonly relation: ClosedRelation } | { readonly kind: "aboveLevel" }>` where the typing boundary projects the `"usable"` arm.)
   - **What this deletes and prevents:** Deletes the lying `case "generated": return undefined` branch in `unwrittenRead` and the two per-relation closures (`written`, `above`) in `GenerationRow`. Makes passing a generated field to `unwrittenRead` a compile error and eliminates silent pass-order bugs between `generatedRule` and `keyGeneratedRule`.

> **Verdict: ACCEPTED** (S-MODEL, small, P4). unwrittenRead's generated to undefined (analysis/schema.ts:496-506) is right only because an earlier pass refuses generated reads, and GenerationRow's closures conflate an unknown field with a generated one (schema.ts:537-541). Partition written and generated fields once and pass the partition. At `packages/engine/src/analysis/schema.ts:496`.

> **Status:** fixed 298c320b — an ordinary relation's fields are partitioned once by how they are written (analysis/schema.ts partitionWritings: each generated field's expression, each other field's WrittenWriting), so unwrittenRead takes a WrittenWriting and has no generated arm, and #ordinaryInfo no longer filters the fields per rule. GenerationRow is data, not closures: the written fields' types by name, read from #lawFields' typed fields rather than typed again per leaf, and the closed relations above as a Set; a generation's leaf that names no written field, unknown or generated, is refused "a written field of r" by one lookup, generatedRule having refused a generated read first. Generated SQL byte-identical (own config, qti-pie pantry and ledger).

6. **Memoize `ClosedTable` on the schema and index `LawField`s by name to eliminate per-write `Map` rebuilds and nested linear scans**
   - **Defect:** `packages/engine/src/analysis/schema.ts`: `closedTableOf`, `generatedReadsOf`, `keyedBy`, `checkedEntryOf`, `claimsMemberships`.
     1. `closedTableOf` executes `new Map(Array.from(checked.closed, ([name, c]) => [name, c.host] as const))` on every call—including every in-process write compilation (as its own comment notes)—allocating an intermediate tuple array and a new `Map` over immutable data even though `once` (`#compiler/core/lazy.ts`) is already imported in this file.
     2. `generatedReadsOf` runs `reads.some((r) => fields.some((x) => x.name === r && !equalityIsIdentity(x.type)))`—an `O(|G| * |R| * |F|)` nested linear scan that re-evaluates `equalityIsIdentity` on every read of every generated field.
     3. `keyedBy` is curried to run across every key of a relation, yet executes `declared.find((f) => f.name === k)` inside the inner function (`O(|K| * |W| * |F|)`) instead of indexing `declared` once in the outer closure.
     4. `RelationInfo` exposes only `heading: ReadonlyArray<LawField>`, forcing `checkedEntryOf` to allocate a throwaway `new Map(target.heading.map(...))` per writable entry and `claimsMemberships` to run linear `target.heading.find(...)` per unit key field.
   - **Why it matters:** Violates first-principles complexity bounds (a performance regression is a bug) and *immutable by default: frozen values are shared by reference, never defensively copied*.
   - **Concrete change:**
     - Expose a `once`-memoized `readonly closedTable: ClosedTable` on `RealitySchema` (built directly from the map iterable without `Array.from`), and delete `closedTableOf`.
     - Add `readonly fields: ReadonlyMap<string, LawField>` (populated in canonical heading order) to `RelationInfo`, replacing the throwaway `Map` in `checkedEntryOf` and `target.heading.find` in `claimsMemberships`.
     - Precompute `byName` once in `keyedBy`'s outer closure:
       ```ts
       const keyedBy = (relation: string, loc: SourceLoc, declared: ReadonlyArray<LawField>) => {
       	const byName = new Map(declared.map((f) => [f.name, f] as const))
       	return (key: DeclaredKey): NonEmptyReadonlyArray<LawField> =>
       		mapNonEmpty(
       			key,
       			(k) =>
       				byName.get(k) ??
       				refuse("MalformedDescription", loc, `a key over fields of ${relation}; ${k} is not one`)
       		)
       }
       ```
     - Precompute `nonIdentity` once in `generatedReadsOf`:
       ```ts
       const generatedReadsOf = (fields: ReadonlyArray<LawField>): ReadonlyArray<GeneratedRead> => {
       	const nonIdentity = new Set(
       		fields.filter((x) => !equalityIsIdentity(x.type)).map((x) => x.name)
       	)
       	return fields.flatMap((f): ReadonlyArray<GeneratedRead> => {
       		const generation = generationOf(f)
       		if (generation === undefined) return []
       		const reads = fieldReads([generation])
       		return reads.some((r) => nonIdentity.has(r))
       			? []
       			: [Object.freeze({ field: f.name, reads })]
       	})
       }
       ```
   - **What this deletes and prevents:** Deletes `closedTableOf`, per-entry `byName` `Map` allocation in `checkedEntryOf`, and three linear field scans across `claimsMemberships`, `keyedBy`, and `generatedReadsOf`. Brings closed-table lookup on write compilation to `O(1)` with zero allocation and field lookups from `O(|F|)` per field reference to `O(1)`.

> **Verdict: ADAPTED** (S-MODEL, small, P3). closedTableOf (analysis/schema.ts:597) is rebuilt for every write compile, and write/frontend/compile.ts:1447 re-runs closedIndexOf over every closed row (also program/evaluate.ts:610, decode.ts:186). Memoize the closed table and its index once on CheckedSchema. Drop the nested LawField scan items: they are bounded by schema arity. At `packages/engine/src/analysis/schema.ts:597`.

> **Status:** fixed 298c320b — CheckedSchema memoizes its closed table (`closedTable()`), and closedTableOf's export (with plan/change.ts's re-export) and every caller's rebuild are deleted: write/frontend/compile.ts, program/evaluate.ts, program/decode.ts, program/preview.ts, physical/install/plan.ts, write/program/served.ts and grizzle's adapter/served/project.ts read the one table. The index needs no memo of its own: runtime/write/fill.ts's `indexes` WeakMap already indexes each closed relation once, keyed by the rows the memoized table holds (check/schema.ts ClosedRelation `host`), so closedIndexOf only maps names to the indexes made. The nested LawField scan items are left, bounded by schema arity as the verdict reads them. Generated SQL byte-identical.
