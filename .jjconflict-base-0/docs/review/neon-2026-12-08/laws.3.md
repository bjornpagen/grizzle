# Neon review: the laws model and the law IR (call 3 of 4)

Call `laws.3`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `packages/engine/src/ir/law.ts`

## Findings (verbatim)

1. **Five parallel key representations on `StoredRelationOf`/`LawRelation`, leaky `KeyName`, and empty `keyNames` on `ClosedTheoryRelation`** (`packages/engine/src/ir/law.ts`: `LawRelation`, `StoredRelationOf`, `RelationInfo`, `ClosedTheoryRelation`, `StoredDerivedRelation`, `KeyName`, `declaredKeySet`, `declaredKeyOf`)
   > **Status:** fixed cd0bf415 and 29750e7b — a relation's keys are `primary` (PrimaryKeyShape: scalar, or a range key with at least one scalar) and `candidates` (KeyShape, scalar or range), each its LawField handles, named by its constraint or index (NamedKey) only on RelationInfo and StoredDerivedRelation, unnamed on ClosedTheoryRelation; primaryKey, keys, primaryFields, keyFields, keyNames, KeyName and TableRelation are gone; declaredKeyOf runs over TheoryTable's relationKeys alone; names, where the relational IR and write results need them, derive by keyFieldNames / relationKeyNames, and N-CHECKER's DeclaredDeltaKeys stays derived. Generated output byte-identical.
   - **Why it matters:** Violates "one implementation per concept" and "make illegal states unrepresentable." Every relation carries up to five unsynchronized copies of the same keys (`primaryKey`, `keys`, `primaryFields`, `keyFields`, `keyNames`). `KeyName` combines `primary: boolean`, `range: RangeField | undefined`, and `named: Identity<"primaryKey" | "key" | "derivedKey">`, admitting: (a) `primary: true` with `Identity<"key">` or `primary: false` with `Identity<"primaryKey">`; (b) zero or multiple primary keys in `keyNames`; (c) a primary range key with zero scalar columns (illegal in PostgreSQL, SQLSTATE 42601); (d) a `range` handle absent from `fields`, or a `RangeField` in `fields` with `range: undefined`, forcing `declaredKeySet` to `.filter((c) => c.field !== range)`. Putting `keyNames` on `LawRelation` (base of `ClosedTheoryRelation`, which installs no table and has no SQL constraint identities) weakens `LawRelation.keyNames` and `TableRelation.keyNames` to possibly-empty `ReadonlyArray` and lets callers pass a `ClosedTheoryRelation` to `declaredKeyOf`, silently returning `undefined` even for its own primary key.
   - **Concrete change:** Split primary vs. candidate keys and scalar vs. range shapes, attach constraint/index identities only on installed tables (`RelationInfo` and `StoredDerivedRelation`), keep un-named shapes on `ClosedTheoryRelation`, and restrict `declaredKeyOf` to `TheoryTable`:
     ```ts
     export type PrimaryKeyShape =
     	| { readonly kind: "scalar"; readonly fields: NonEmptyReadonlyArray<LawField> }
     	| {
     			readonly kind: "range"
     			readonly fields: NonEmptyReadonlyArray<LawField>
     			readonly scalars: NonEmptyReadonlyArray<LawField>
     			readonly range: RangeField
     	  }

     export type CandidateKeyShape =
     	| { readonly kind: "scalar"; readonly fields: NonEmptyReadonlyArray<LawField> }
     	| {
     			readonly kind: "range"
     			readonly fields: NonEmptyReadonlyArray<LawField>
     			readonly scalars: ReadonlyArray<LawField>
     			readonly range: RangeField
     	  }

     export type PrimaryKeySpec<Named extends "primaryKey" | "derivedKey" = "primaryKey"> =
     	PrimaryKeyShape & { readonly named: Identity<Named> }

     export type CandidateKeySpec<Named extends "key" | "derivedKey" = "key"> =
     	CandidateKeyShape & { readonly named: Identity<Named> }

     export type TableKeySpec<
     	Primary extends "primaryKey" | "derivedKey" = "primaryKey",
     	Candidate extends "key" | "derivedKey" = "key"
     > = PrimaryKeySpec<Primary> | CandidateKeySpec<Candidate>

     // On RelationInfo:
     readonly primary: PrimaryKeySpec<"primaryKey">
     readonly candidateKeys: ReadonlyArray<CandidateKeySpec<"key">>
     // On StoredDerivedRelation:
     readonly primary: PrimaryKeySpec<"derivedKey">
     readonly candidateKeys: ReadonlyArray<CandidateKeySpec<"derivedKey">>
     // On ClosedTheoryRelation:
     readonly primary: PrimaryKeyShape
     readonly candidateKeys: ReadonlyArray<CandidateKeyShape>

     export const tableKeys = <R extends TheoryTable>(
     	relation: R
     ): NonEmptyReadonlyArray<R["primary"] | R["candidateKeys"][number]> => [
     	relation.primary,
     	...relation.candidateKeys
     ]

     export const declaredKeyOf = <R extends TheoryTable>(
     	relation: R,
     	key: KeyColumnSet
     ): R["primary"] | R["candidateKeys"][number] | undefined =>
     	tableKeys(relation).find((k) => sameKey(keyShapeSet(relation.name, k), key))
     ```
     Where any consumer still needs a `DeclaredKey` (string names), derive it from `relation.primary` / `relation.candidateKeys` via one pure projection helper (just like `fieldNames` and `headingColumns`).
   - **What it deletes & prevents:** Deletes `KeyName`, `LawRelation.keyNames`, and four redundant properties on `StoredRelationOf` (`primaryKey`, `keys`, `primaryFields`, `keyFields`), plus the `.filter((c) => c.field !== range)` work in `declaredKeySet`. Makes key-list drift, missing/duplicate primary keys, primary/candidate identity-brand swaps, zero-scalar primary range keys, and `declaredKeyOf(closedRelation, ...)` silent misses impossible to write.

> **Verdict: ACCEPTED** (S-MODEL, large, P4). StoredRelationOf carries primaryKey, keys, primaryFields and keyFields (ir/law.ts:268-274) beside keyNames (:206, :294), kept consistent only by their builders. KeyName admits a primary flag that disagrees with its Identity kind, and closed relations get an empty keyNames. Neon's split into primary and candidate key shapes, with identities only on installed tables, removes the copies; it is large because primaryFields alone has about 139 uses. At `packages/engine/src/ir/law.ts:268`.

2. **Decoupled key kind, column kind (`RangeColumn`), and identity brand on `PrimaryKey`, `WithoutOverlaps`, `PeriodForeignKey`, and `ReverseIndexOn`** (`packages/engine/src/ir/law.ts`: `NativeBody`, `RangeKeyScalars`, `ReverseIndexOn`, `FieldColumn`, `rangeKeySet`)
   > **Status:** fixed eda37a90 — WithoutOverlaps holds one RangeKeySpec (primary: field scalars, a range field, Identity<"primaryKey">; unique: native scalars, a NativeRangeColumn, Identity<"key">), PrimaryKey is named by Identity<"primaryKey"> alone, PERIOD ranges and rangeKeySet take NativeRangeColumn, ReverseIndexOn is btree / gist {scalars, range} / hash, read through reverseColumns; RangeKeyScalars deleted, KeyName and OwnedKey split by `primary`.
   - **Why it matters:** `FieldColumn<F extends LawField = LawField>` was explicitly parameterized for `FieldColumn<RangeField>` (per its own JSDoc), yet none of the range natives use it. As a result:
     - `PrimaryKey.named` accepts `Identity<"key">`.
     - `WithoutOverlaps` decouples `key.kind` (`"primary" | "unique"`) from `named` (`Identity<"primaryKey" | "key">`), allows `LawColumn`s inside a `PRIMARY KEY (... WITHOUT OVERLAPS)`, and accepts any non-range `LawField` as `range`.
     - `PeriodForeignKey` accepts any non-range `LawField` as `range` or `targetRange`.
     - `ReverseIndexOn` merges `"btree"` and `"gist"` into `{ method: "btree" | "gist"; columns: NonEmptyReadonlyArray<NativeColumn> }`, admitting a GiST reverse index with no trailing range column (contradicting its own doc: "ending in a PERIOD reference's range").
   - **Concrete change:** Name `LawColumnRef` and `RangeColumn`, couple `named` and `range` inside `RangeKeySpec`, narrow `PrimaryKey.named`, and split `ReverseIndexOn` into three arms:
     ```ts
     export interface LawColumnRef {
     	readonly kind: "law"
     	readonly column: ColumnIdent
     }
     export type NativeColumn = FieldColumn | LawColumnRef
     export type RangeColumn = FieldColumn<RangeField> | LawColumnRef

     export type RangeKeySpec =
     	| {
     			readonly kind: "primary"
     			readonly scalars: NonEmptyReadonlyArray<LawField>
     			readonly range: RangeField
     			readonly named: Identity<"primaryKey">
     	  }
     	| {
     			readonly kind: "unique"
     			readonly scalars: ReadonlyArray<NativeColumn>
     			readonly range: RangeColumn
     			readonly named: Identity<"key">
     	  }

     // In NativeBody:
     | {
     		readonly kind: "PrimaryKey"
     		readonly relation: RelationInfo
     		readonly columns: NonEmptyReadonlyArray<LawField>
     		readonly named: Identity<"primaryKey">
       }
     | {
     		readonly kind: "WithoutOverlaps"
     		readonly relation: RelationInfo
     		readonly key: RangeKeySpec
       }

     type ReverseIndexOn =
     	| { readonly method: "btree"; readonly columns: NonEmptyReadonlyArray<NativeColumn> }
     	| {
     			readonly method: "gist"
     			readonly scalars: ReadonlyArray<NativeColumn>
     			readonly range: RangeColumn
     	  }
     	| { readonly method: "hash"; readonly columns: readonly [NativeColumn] }
     ```
     Also narrow `rangeKeySet`'s `range` parameter from `NativeColumn` to `RangeColumn`.
   - **What it deletes & prevents:** Deletes `RangeKeyScalars` and the loose `range` + `named` fields on `WithoutOverlaps`. Makes `PrimaryKey` with a candidate-key identity, primary `WithoutOverlaps` over nullable/law columns or with `Identity<"key">`, non-range fields in range positions (`WithoutOverlaps`, `PeriodForeignKey`, `rangeKeySet`), and GiST reverse indexes without a trailing range column unrepresentable.

> **Verdict: ACCEPTED** (S-ISO, small, P4). The PrimaryKey and Unique arms of NativeBody (ir/law.ts:769-878) carry a range key's range as a bare field instead of FieldColumn<RangeField> (:521), and both type `named` as Identity<'primaryKey' | 'key'> (:776, :857). A gist ReverseIndex is representable without a range (:875-890). Narrowing each arm makes these states unwritable at no runtime cost. At `packages/engine/src/ir/law.ts:769`.

3. **Real bugs, silent fallback, and repeated $O(F^2)$ work in `textDigestsOf` and `digestsOf`** (`packages/engine/src/ir/law.ts`: `textDigestsOf`, `digestsOf`, `RelationInfo`, `StoredDerivedRelation`, `ClosedTheoryRelation`)
   > **Status:** fixed c4297e85 — StoredRelationOf carries `digests`, decided once in analysis/schema.ts (closed relations share one frozen `noDigests`), digestsOf and Checker#declaredDigests deleted; textDigestsOf is one O(F) pass by name and by term (core/canonical.ts unwrap, no `!id.ok` fallback, no dead guards) and gives every text of a shared term its digest (witness test/unit/physical/shared-term-digests). Sub-point 4 kept as a name map: every reader (ir/digest-lineage.ts, check/carry.ts, sql/bind.ts owedDigests) is name-keyed lineage and carry IR, so handles would be looked up back to names. Its names are branded since 5fbf7858 (lane N-IR-NAMES): StoredRelationOf `digests` and every lineage map are ReadonlyMap<FieldName, FieldName> (core/field-name.ts); the physical maps that name installed columns stay string.
   - **Why it matters:** Four bugs/violations sit together here:
     1. **Missed-match bug:** `fields.find(...)` stops at the first matching text field. If two generated text fields share the same generation expression `e` and a digest field is `sha256(e)`, the second text field is silently omitted from the map.
     2. **Silent fallback on `unknown`:** `identity(desc: unknown)` discards `ExprDesc`'s type and turns `!id.ok` from `descIdentity` into `undefined`, silently dropping a declared digest instead of failing loudly (violating "no fallbacks" and "parse at the boundary"). It also runs `descIdentity(read)` eagerly before checking `read.kind === "field"` (wasting work on the 99% case) and keeps dead `read === undefined` / `read?.kind` guards after already checking `w.desc.args.length !== 1`.
     3. **Performance bug ($O(F^2)$ repeated recomputation + allocation):** `StoredDerivedRelation` precomputes `digests`, and `RelationInfo` precomputes `inPlace`, `generated`, `unit`, and `determined` once in `analysis/schema.ts`, yet `RelationInfo` omits `digests`. Every call to `digestsOf(relation)` (checker, bind, index engine, families) reruns $O(F^2)$ `textDigestsOf(relation.fields)` plus inner-loop `descIdentity(tw.desc)` calls from scratch, and every call on a `ClosedTheoryRelation` allocates a fresh `new Map()`.
     4. **Discarded handle:** Returning `ReadonlyMap<string, string>` forces every caller to look the digest's `LawField` handle back up by name, violating `LawField`'s "no later pass looks the name up again" contract.
   - **Concrete change:** Store `readonly digests: ReadonlyMap<string, LawField>` directly on `StoredRelationOf` (computed once in `analysis/schema.ts` for `RelationInfo`, carried by lineage as handles on `StoredDerivedRelation`, and referencing one shared frozen `emptyDigests` map on `ClosedTheoryRelation`), delete `digestsOf`, and rewrite `textDigestsOf` to $O(F)$ with no silent fallback and no dead guards:
     ```ts
     const requiredIdentity = (desc: ExprDesc): string => {
     	const id = descIdentity(desc)
     	if (!id.ok) {
     		throw new Error(`typed ExprDesc has no identity: ${String(id.error)}`) // or typed ICE helper
     	}
     	return String(id.value)
     }

     export const textDigestsOf = (
     	fields: ReadonlyArray<LawField>
     ): ReadonlyMap<string, LawField> => {
     	const textByName = new Map<string, LawField>()
     	const generatedTextByTerm = new Map<string, Array<LawField>>()
     	for (const f of fields) {
     		if (baseOf(f.type).carrier !== "text") {
     			continue
     		}
     		textByName.set(f.name, f)
     		if (f.writing.kind === "generated" || f.writing.kind === "keyGenerated") {
     			const key = requiredIdentity(f.writing.desc)
     			const group = generatedTextByTerm.get(key)
     			if (group === undefined) {
     				generatedTextByTerm.set(key, [f])
     			} else {
     				group.push(f)
     			}
     		}
     	}
     	const digests = new Map<string, LawField>()
     	for (const digest of fields) {
     		const w = digest.writing
     		if (
     			(w.kind !== "generated" && w.kind !== "keyGenerated") ||
     			w.desc.kind !== "compute" ||
     			w.desc.fn !== "sha256" ||
     			w.desc.args.length !== 1
     		) {
     			continue
     		}
     		const [read] = w.desc.args as readonly [ExprDesc] // better: narrow args via tuple/guard without cast
     		const targets =
     			read.kind === "field"
     				? (() => {
     						const t = textByName.get(read.field)
     						return t === undefined ? [] : [t]
     					})()
     				: (generatedTextByTerm.get(requiredIdentity(read)) ?? [])
     		for (const t of targets) {
     			if (!digests.has(t.name)) {
     				digests.set(t.name, digest)
     			}
     		}
     	}
     	return digests
     }
     ```
     (Check `w.desc.args` with a small `single(args)` helper returning `[T] | undefined` instead of any cast, preserving the repository's zero-cast rule.)
   - **What it deletes & prevents:** Deletes `digestsOf`, eliminates per-call $O(F^2)$ recomputation and `Map` allocations, deletes dead `read === undefined`/`read?.kind` guards and silent `!id.ok` swallowing, and fixes missed digests when multiple generated text fields share one expression.

> **Verdict: ADAPTED** (S-MODEL, small, P4). digestsOf recomputes textDigestsOf over the relation's fields on every call (ir/law.ts:133-188), from callers such as check/checker.ts:5193, physical/ddl/context.ts:897 and physical/access/catalog.ts:349, and keeps only the first match. Better: compute the digest map once, where analysis/schema.ts builds RelationInfo, and store it on the relation. A missed match yields a refusal, not a wrong answer, so this is cleanup. At `packages/engine/src/ir/law.ts:133`.

4. **Parallel unlinked `columns`/`targetColumns` arrays on `ForeignKey` and `PeriodForeignKey`, and positional key/payload packing in `ClosedCheck.pairs`** (`packages/engine/src/ir/law.ts`: `NativeBody` arms `ForeignKey`, `PeriodForeignKey`, `ClosedCheck`)
   > **Status:** fixed 7b3b3f6e — ForeignKey holds NonEmpty NativePair {source, target}, PeriodForeignKey pairs plus a range pair, ClosedCheck keyPairs (NonEmpty) and payloadPairs; columns/targetColumns/targetRange and the mixed pairs deleted, with unmatched.ts's index lookup and the readers' zips; the plan pairs a side or an axis base once (pairColumns).
   - **Why it matters:** `ClosedCheck` already represents column correspondences as `pairs`, yet `ForeignKey` and `PeriodForeignKey` right beside it hold two separate arrays `columns` and `targetColumns` with no type-level guarantee that `columns.length === targetColumns.length`. Downstream code must zip by index and either defend against `undefined` or silently truncate/misalign. Meanwhile, `ClosedCheck.pairs` packs target key pairs and target payload pairs into one flat array and relies on a JSDoc convention ("the target's key fields first, in key order") for mixed-radix index construction.
   - **Concrete change:** Use paired structures uniformly across all three arms:
     ```ts
     export interface ColumnPair<
     	S extends NativeColumn = NativeColumn,
     	T extends NativeColumn = NativeColumn
     > {
     	readonly source: S
     	readonly target: T
     }

     // In NativeBody:
     | {
     		readonly kind: "ForeignKey"
     		readonly relation: RelationInfo
     		readonly target: RelationInfo
     		readonly pairs: NonEmptyReadonlyArray<ColumnPair>
     		readonly deferrable: boolean
       }
     | {
     		readonly kind: "PeriodForeignKey"
     		readonly relation: RelationInfo
     		readonly target: RelationInfo
     		readonly pairs: ReadonlyArray<ColumnPair>
     		readonly range: ColumnPair<RangeColumn, RangeColumn>
     		readonly deferrable: boolean
       }
     | {
     		readonly kind: "ClosedCheck"
     		readonly relation: RelationInfo
     		readonly target: ClosedTheoryRelation
     		readonly side: CellSide<TypedLiteral>
     		readonly keyPairs: NonEmptyReadonlyArray<ColumnPair<NativeColumn, FieldColumn>> // or target: LawField
     		readonly payloadPairs: ReadonlyArray<ColumnPair<NativeColumn, FieldColumn>>
     		readonly guard: ReadonlyArray<RowGuard>
       }
     ```
   - **What it deletes & prevents:** Deletes separate `columns` / `targetColumns` / `targetRange` fields and every downstream zip-by-index guard or `pairs.slice(0, target.primaryFields.length)` split. Makes mismatched FK arity and misplaced key/payload boundaries in `ClosedCheck` impossible to write.

> **Verdict: ACCEPTED** (S-ISO, large, P4). ForeignKey natives hold columns and targetColumns as two arrays aligned by index (ir/law.ts:834, :870), and ClosedCheck (:818) splits its pairs the same way. A length mismatch is therefore representable, and every reader zips by convention. A non-empty array of {from, to} pairs makes the mismatch unwritable; the readers span laws and physical, hence large. At `packages/engine/src/ir/law.ts:834`.

5. **Duplicate `TableRelation` vs. `TheoryTable` abstraction, and `mutable: boolean` smeared onto `StoredRelationOf` beside `RelationInfo.inPlace`** (`packages/engine/src/ir/law.ts`: `TableRelation`, `TheoryTable`, `StoredRelationOf`, `RelationInfo`, `ClosedTheoryRelation`, `StoredDerivedRelation`, `NativeBody`)
   > **Status:** fixed 4a85de99, 427f4b3c and e25d62d2 — `mutable` sits on RelationInfo alone and `inPlace` is deleted (since aff2b462 it restated `mutable`: an immutable relation's in-place fields were always none, so inPlaceRead and targetChanges' in-place disjunct read an empty list); it stays one boolean, not the proposed { immutable } | { mutable, inPlace } union, since no reader of `inPlace` is left. TableRelation is deleted: the seven natives only an ordinary relation carries take RelationInfo, Unique, TableCheck and either-table readers TheoryTable, and write/unmatched.ts's defect() on the primary key is gone. PeriodForeignKey's always-true `deferrable` is deleted too.
   - **Why it matters:**
     1. `StoredRelationOf` puts `mutable: boolean` on `ClosedTheoryRelation` (compile-time constants, never mutable) and `StoredDerivedRelation` (rebuilt by judge upkeep, never updated in place). On `RelationInfo`, `mutable: boolean` sits beside `inPlace: ReadonlyArray<string>`, admitting the illegal state `{ mutable: false, inPlace: ["col"] }`.
     2. `TableRelation<Named>` is an unsealed structural interface whose default instantiation (`"primaryKey" | "key"`) is satisfied ONLY by `RelationInfo` and whose `"derivedKey"` instantiation is satisfied ONLY by `StoredDerivedRelation` — duplicating the closed union `TheoryTable = RelationInfo | StoredDerivedRelation` while discarding `kind: "relation"` and weakening `keyNames` back to `ReadonlyArray` on the seven `NativeBody` arms that only ever hold a `RelationInfo`.
   - **Concrete change:** Remove `mutable` from `StoredRelationOf`, represent mutability on `RelationInfo` alone as a discriminated union carrying `inPlace` as `LawField` handles, and delete `TableRelation` (use `RelationInfo` on ordinary-relation natives and `TheoryTable` on `Unique` and `TableCheck`):
     ```ts
     export type RelationMutability =
     	| { readonly kind: "immutable" }
     	| { readonly kind: "mutable"; readonly inPlace: ReadonlyArray<LawField> }

     // On RelationInfo (removed from StoredRelationOf):
     readonly ident: RelationIdent
     readonly mutability: RelationMutability
     ```
   - **What it deletes & prevents:** Deletes `TableRelation`, deletes always-false `mutable` on `ClosedTheoryRelation` and `StoredDerivedRelation`, and deletes `RelationInfo.inPlace` as an independent field. Makes immutable relations with non-empty `inPlace`, mutable closed/derived relations, and unsealed `TableRelation` stubs impossible to represent.

> **Verdict: ACCEPTED** (S-MODEL, large, P4). StoredRelationOf carries `mutable: boolean` (ir/law.ts:275), while RelationInfo separately lists `inPlace` (:304): two records of one statement that can disagree. TableRelation's installed-identity fields (:221) are restated across relation kinds. One discriminated writing mode removes the disagreement; about 51 `.mutable` reads move, hence large. At `packages/engine/src/ir/law.ts:275`.

6. **Non-installed `RosterDomain` inside `NativeBody`, and schema-scoped `Domain` mixed with table-scoped natives** (`packages/engine/src/ir/law.ts`: `NativeBody`, `NativeObject`, `DomainNative`, `NativeOf`)
   > **Status:** fixed cc64c258 — NativeObject is TableNative, every arm on a table: RosterDomain and Domain left NativeBody and NativePlan; a roster-discharged containment is a `roster` LawPlan (LawModel.rosterLaws) and a declared domain a `domain` one (LawModel.domains, DomainNative { law, base, check } by declared name), both held at the statement through enforcedOf; 13 `case "RosterDomain"` and 13 `case "Domain"` branches and the namespace filters in domains.ts, install/plan.ts, range/storage.ts and decide.ts deleted. Generated output byte-identical.
   - **Why it matters:** `RosterDomain`'s own JSDoc admits it "installs nothing and carries the laws for the evidence catalog alone." Placing a non-installed bookkeeping record inside `NativeObject` forces every DDL emitter, migration differ, and installed-catalog checker to maintain dead `case "RosterDomain"` skip branches. Likewise, mixing schema-scoped `Domain` (no `relation`) into the same flat union as the 9 table-scoped natives (every one with `relation`) forces every table-level pass to filter out `Domain` and re-narrow `relation`.
   - **Concrete change:** Remove `RosterDomain` from `NativeBody` (track roster-discharged law IDs directly in the law model's evidence/discharge structure as `ReadonlyArray<{ readonly roster: HeldName; readonly lawIds: NonEmptyReadonlyArray<LawId> }>`), and partition installed natives into `TableNative` and `DomainNative`:
     ```ts
     export type TableNative = { readonly lawIds: NonEmptyReadonlyArray<LawId> } & TableNativeBody
     export type DomainNative = {
     	readonly lawIds: NonEmptyReadonlyArray<LawId>
     	readonly kind: "Domain"
     	readonly base: ScalarType
     	readonly check: DomainCheck
     }
     export type NativeObject = TableNative | DomainNative
     ```
   - **What it deletes & prevents:** Deletes the phantom `RosterDomain` arm and every "ignore `RosterDomain`" branch across DDL, diffing, and catalog inspection; table-level passes take `TableNative` directly without filtering out `Domain` or guarding on missing `relation`.

> **Verdict: ACCEPTED** (S-ISO, large, P4). NativeBody (ir/law.ts:769-878) includes a RosterDomain arm (:806) next to the Domain check arm (:784-793). The first is installed type structure, not a law's enforcement, so every exhaustive switch over natives must handle a kind that discharges nothing. Moving installed types out of the native union narrows every law reader. At `packages/engine/src/ir/law.ts:806`.

7. **`LawIndexRequest` uses `blocks` + raw `fixed: number` and bare `string` relation names, and `SuffixColumn` admits non-text fields** (`packages/engine/src/ir/law.ts`: `LawIndexRequest`, `LawIndexKey`, `SuffixColumn`)
   > **Status:** fixed 1317b198 — LawIndexRequest's `blocks` + `fixed: number` replaced by LawIndexKeys, `equality` (non-empty blocks) or `ranged` (blocks, then non-empty ranged keys), a block a run of LawEqualityKeys so no suffix key stands among the equalities; SuffixColumn.of is FieldColumn<TextField>, proven text where routineRequests parses an access request's key; `relation` and the enforcement justification's `of` are StoredRelationName (not the TheoryTable handle: every IndexRequest reader reads `relation` over both arms, and AccessIndexRequest names its relation by text). keyRoles, lawBlocks, blocksOf and the duplicated installed-relation rewrites deleted (coverage.ts lawStated, accessStated, installedRequest). Generated output byte-identical.
   - **Why it matters:** Counting equality keys across nested `blocks` with a detached integer `fixed: number` admits negative counts, counts past the end of `blocks`, counts splitting the middle of an unordered equality block, and `SuffixColumn`s ("a key past its request's equalities") placed inside the equality prefix. `SuffixColumn.of: FieldColumn` admits non-text fields (e.g., `int4` or `daterange`). `LawIndexRequest.relation` is bare `string` even though its own JSDoc boasts every key uses handles "never a name looked up again," and `justification.of` is bare `string` instead of `StoredRelationName`.
   - **Concrete change:** Define `TextField`, narrow `SuffixColumn.of`, replace `blocks` + `fixed` with a structural equality/ranged union, and type `relation` and `justification.of`:
     ```ts
     export interface TextField extends LawField {
     	readonly type: Extract<ScalarType, { readonly carrier: "text" }> // or branded text scalar type
     }
     export interface SuffixColumn {
     	readonly kind: "suffix"
     	readonly of: FieldColumn<TextField>
     }
     export interface EqualityIndexKey {
     	readonly column: NativeColumn | ComputedColumn
     	readonly dir: Direction
     	readonly opclass: IndexOpclass
     }
     export type LawIndexBlocks =
     	| {
     			readonly kind: "equality"
     			readonly fixed: NonEmptyReadonlyArray<NonEmptyReadonlyArray<EqualityIndexKey>>
     	  }
     	| {
     			readonly kind: "ranged"
     			readonly fixed: ReadonlyArray<NonEmptyReadonlyArray<EqualityIndexKey>>
     			readonly trailing: NonEmptyReadonlyArray<NonEmptyReadonlyArray<LawIndexKey>>
     	  }

     export interface LawIndexRequest {
     	readonly relation: TheoryTable
     	readonly keys: LawIndexBlocks
     	readonly method: IndexMethod
     	readonly role: "lawMaintenance"
     	readonly use: string
     	readonly justification:
     		| { readonly kind: "law"; readonly law: LawId }
     		| { readonly kind: "enforcement"; readonly of: StoredRelationName }
     }
     ```
   - **What it deletes & prevents:** Deletes `fixed: number` and every bounds/alignment check on it. Makes out-of-range `fixed`, mid-block `fixed`, suffix keys inside equality blocks, empty key lists, non-text suffix keys, and unverified relation name lookups impossible to write.

> **Verdict: ACCEPTED** (S-PLAN, large, P4). LawIndexRequest (ir/law.ts:677-690) describes an index by separate block and fixed-count numbers and names its relation by a bare string. SuffixColumn (:639-645) admits a suffix over a non-text column. Typing the request over the relation's handle and its column shapes makes these requests unwritable; the index planner consumes it. At `packages/engine/src/ir/law.ts:677`.

8. **Unresolved reads on `FieldWriting` forcing AST traversal, linear string lookup, and a `defined(...)` crash site in `keyHeads`** (`packages/engine/src/ir/law.ts`: `FieldWriting`, `keyHeads`)
   > **Status:** fixed c86f24c8 — FieldWriting's generation arm is GenerationWriting {kind, desc, expr, reads}, each read resolved once to the handle of a field no generation writes (analysis/schema.ts #lawFields, total since a generation reads only written fields); keyHeads, withGenerationInputs and heldBy take no relation, and keyHeads' fieldReads walk, name lookup and defined() crash, withGenerationInputs' worklist and defect(), changesThrough's fixpoint and four more defined() lookups are gone (generatedReadsOf, copies, refill, put proof, frontend compile, family scan and backfill read `writing.reads`).
   - **Why it matters:** `LawField` promises "no later pass looks the name up again," and both `RowGuard` and `ComputedColumn` carry pre-resolved `reads` handles. `FieldWriting`'s `generated | keyGenerated` arm does not, so `keyHeads` is forced to accept `relation: RelationInfo`, re-walk `fieldReads([f.writing.expr])`, linearly search `relation.fields.find((g) => g.name === name)`, and assert with `defined(...)` — the sole runtime invariant crash assertion in `ir/law.ts`. Because generated and key-generated fields read caller fields alone, caller `LawField` handles already exist with no cycle when generated `LawField`s are constructed in `analysis/schema.ts`.
   - **Concrete change:** Store resolved `reads` in first-read order on `FieldWriting` and simplify `keyHeads`:
     ```ts
     export type FieldWriting =
     	| { readonly kind: "caller" | "drawn" | "instant" }
     	| {
     			readonly kind: "generated" | "keyGenerated"
     			readonly desc: ExprDesc
     			readonly expr: ScalarExpr
     			readonly reads: ReadonlyArray<LawField>
     	  }
     	| { readonly kind: "place"; readonly order: PlaceOrderDesc }
     	| { readonly kind: "accumulated"; readonly start: TypedLiteral }

     export const keyHeads = (key: ReadonlyArray<LawField>): ReadonlyArray<LawField> => {
     	const heads: Array<LawField> = []
     	const add = (f: LawField): void => {
     		if (!heads.includes(f)) {
     			heads.push(f)
     		}
     	}
     	for (const f of key) {
     		if (f.writing.kind !== "keyGenerated") {
     			add(f)
     		}
     	}
     	for (const f of key) {
     		if (f.writing.kind === "keyGenerated") {
     			for (const read of f.writing.reads) {
     				add(read)
     			}
     		}
     	}
     	return heads
     }
     ```
   - **What it deletes & prevents:** Deletes the `defined` and `fieldReads` imports from `ir/law.ts`, deletes the `relation` parameter from `keyHeads`, deletes the O(F) name lookup and runtime throw, and makes a key generation referencing a nonexistent field unrepresentable downstream.

> **Verdict: ACCEPTED** (S-MODEL, small, P4). FieldWriting (ir/law.ts:94-110) records a key generation's reads by name only, so keyHeads (:335-360) resolves them back to LawFields through defined(), an invariant crash if the two ever disagree. Storing the resolved LawFields on the writing removes both the lookup and the crash path. At `packages/engine/src/ir/law.ts:94`.

9. **Unsealed `ColumnKey` minter and brand immediately discarded inside `KeyColumnSet`** (`packages/engine/src/ir/law.ts`: `ColumnKey`, `columnKeyOf`, `KeyColumnSet`, `scalarKeySet`, `rangeKeySet`)
   > **Status:** fixed 030d9a14 — columnKeyOf is private to ir/law.ts, minted only through fieldColumnKey (a field or any { name }) and the private lawColumnKey (a law column's identifier); its 187 outside uses in 38 files moved to fieldColumnKey, and KeyColumnSet keeps StoredRelationName and ColumnKey (nameSet and nonEmptyNameSet keep the brand they are given). Generated output byte-identical.
   - **Why it matters:** A `LawField`'s `ColumnKey` is `field.name` (declared name), whereas a `LawColumn`'s `ColumnKey` is `column: ColumnIdent` (SQL identifier starting with `__`). Exporting `columnKeyOf = nominal<string, ColumnKey>()` violates "a brand is minted only in its declaring module": any caller can pass `field.column` (`ColumnIdent`) to `columnKeyOf` and silently mint a wrong `ColumnKey` that never matches `columnKey(fieldColumn(field))`. Worse, `KeyColumnSet` immediately widens `ColumnKey` back to `string` (`columns: NonEmptyCanonicalSet<string>`, `range: string`, `scalars: CanonicalSet<string>`) and uses bare `string` for `relation`, discarding the brand at its very first use.
   - **Concrete change:** Make `columnKeyOf` module-private (mint `ColumnKey` only through `columnKey`, plus `fieldColumnKey(f: LawField)` and `lawColumnKey(c: ColumnIdent)` if callers need them without wrapping a `NativeColumn`), and preserve `ColumnKey` and `StoredRelationName` in `KeyColumnSet`:
     ```ts
     const columnKeyOf = nominal<string, ColumnKey>()
     export const fieldColumnKey = (field: Pick<LawField, "name">): ColumnKey =>
     	columnKeyOf(field.name)
     export const lawColumnKey = (column: ColumnIdent): ColumnKey => columnKeyOf(column)
     export const columnKey = (c: NativeColumn): ColumnKey =>
     	c.kind === "field" ? fieldColumnKey(c.field) : lawColumnKey(c.column)

     export type KeyColumnSet =
     	| {
     			readonly kind: "scalar"
     			readonly relation: StoredRelationName
     			readonly columns: NonEmptyCanonicalSet<ColumnKey>
     	  }
     	| {
     			readonly kind: "range"
     			readonly relation: StoredRelationName
     			readonly range: ColumnKey
     			readonly scalars: CanonicalSet<ColumnKey>
     	  }
     ```
   - **What it deletes & prevents:** Deletes the unchecked public `columnKeyOf` export and the widening to `string` in `KeyColumnSet`. Makes passing a `LawField`'s SQL `ColumnIdent` where a `ColumnKey` is expected a compile error and preserves key-column identity through `KeyColumnSet` and deduplication.

> **Verdict: ACCEPTED** (S-ISO, small, P4). columnKeyOf (ir/law.ts:541) is an exported nominal minter, so any module can mint a ColumnKey from an arbitrary string (write/family/removals.ts passes field names directly), and KeyColumnSet (:565-611) holds its columns at that widened type. Minting keys only from a relation's own fields keeps key sets honest. At `packages/engine/src/ir/law.ts:541`.

10. **Empty-array sentinel `guard: []` in `LawColumnValue`, and unconstrained term list in `DomainCheck`** (`packages/engine/src/ir/law.ts`: `LawColumnValue`, `DomainCheck`, `DomainCheckTerm`)
    > **Status:** fixed 99dde8b1 and db6fd16f — LawColumnValue is total / guarded (NonEmpty guard) / drawn, the empty guard decided once in generatedColumnValue, every guard.length and first===undefined test deleted (99dde8b1); DomainCheck is unchecked / pattern / predicate / both, DomainCheckTerm and every term-list walk deleted (db6fd16f). Generated output byte-identical.
    - **Why it matters:**
      - In `LawColumnValue`, `guard: ReadonlyArray<ScalarExpr>` overloads `guard.length === 0` to mean a fundamentally different PostgreSQL column — `NOT NULL` total column (`term`) vs. nullable partial column (`CASE WHEN g1 AND ... THEN term ELSE NULL END`) — forcing every DDL and nullability pass to test `guard.length === 0`.
      - In `DomainCheck`, the JSDoc states a domain carries at most one base `pattern` first and at most one `predicate` second, yet `terms: NonEmptyReadonlyArray<DomainCheckTerm>` admits duplicate patterns, duplicate predicates, and predicate-before-pattern order (which breaks canonical domain SQL and definition deduplication).
    - **Concrete change:** Split `LawColumnValue` into `"total"`, `"guarded"` (with `NonEmptyReadonlyArray`), and `"drawn"`, and replace `DomainCheck.terms` with a 4-arm union:
      ```ts
      export type LawColumnValue =
      	| { readonly kind: "total"; readonly term: ScalarExpr }
      	| {
      			readonly kind: "guarded"
      			readonly guard: NonEmptyReadonlyArray<ScalarExpr>
      			readonly term: ScalarExpr
      	  }
      	| { readonly kind: "drawn"; readonly draws: Drawn }

      export type DomainCheck =
      	| { readonly kind: "unchecked" }
      	| { readonly kind: "pattern"; readonly regex: RegexRef }
      	| { readonly kind: "predicate"; readonly predicate: ExprTable }
      	| {
      			readonly kind: "both"
      			readonly regex: RegexRef
      			readonly predicate: ExprTable
      	  }
      ```
    - **What it deletes & prevents:** Deletes `DomainCheckTerm`, deletes every `guard.length === 0` nullability check on `LawColumnValue`, and deletes term-order/uniqueness assumptions on `DomainCheck`. Makes empty `CASE WHEN` generation, duplicate domain patterns/predicates, and inverted domain-check order unrepresentable.

> **Verdict: ACCEPTED** (S-ISO, small, P4). LawColumnValue (ir/law.ts:701-718) spells 'no guard' as an empty guard list rather than an arm of its own. DomainCheck (:918-928) types its terms as a plain non-empty list whose order domainCheck sets only by construction (laws/model/model.ts:725). A separate unguarded arm and an ordered term type make both states explicit. At `packages/engine/src/ir/law.ts:711`.

11. **Three direct contract contradictions: `LawField.position`, `Domain.name`, and `plainFields`** (`packages/engine/src/ir/law.ts`: `LawField.position`, `NativeBody` arm `Domain`, `plainFields`)
    > **Status:** fixed 06fc0d06 — LawField.position's doc says it indexes `fields` in declared order, never `heading`; the Domain arm's doc says one native stands per declared domain, by its declared name, the installed name its definition's (one native per name, as LawModel.domains now holds it, cc64c258); plainFields takes NonEmptyReadonlyArray<FieldColumn<F> | law>, generic, no flatMap or length test, undefined only at a law column.
    - **Why it matters:**
      1. `LawField.position` (line 68) documents "Its position in its relation's fields **and heading**," directly contradicting `StoredRelationOf` (lines 246, 255) which states `fields` is declared order and `heading` is canonical order. Any consumer trusting `LawField.position` to index `relation.heading` silently reads the wrong column whenever declared order differs from canonical order.
      2. `NativeBody` arm `Domain` (lines 650–658) documents "the installation names the domain by its definition, which domains of one definition share, **so the native holds the domain and never the domain's name**" — immediately followed by `readonly name: DeclaredName`. If two declared domains share one definition-keyed `Domain` native, a singular `name` silently drops the second domain's name; if the native is per-domain, the doc contradicts the code.
      3. `plainFields` (lines 600–606) documents "The fields of native columns when every one is a field... undefined when one is a law column," yet accepts `ReadonlyArray` and returns `undefined` on `[]` (no law columns), drops `F extends LawField`, and allocates a 1-element array per column via `flatMap`.
    - **Concrete change:**
      - Rename `LawField.position` to `fieldIndex` (branded `FieldIndex` if desired) so it unambiguously indexes `relation.fields` (and closed `rows`/`values`), never `heading`.
      - On `Domain`, remove `readonly name: DeclaredName` if deduplicated by `(base, check)` (or hold `names: NonEmptyReadonlyArray<DeclaredName>` if diagnostics need every sharing domain's declared name); if keyed by declared name, fix the deduplication/doc to match.
      - Narrow `plainFields` to `NonEmptyReadonlyArray` and short-circuit without per-element allocations:
        ```ts
        export const plainFields = <F extends LawField>(
        	columns: NonEmptyReadonlyArray<FieldColumn<F> | { readonly kind: "law" }>
        ): NonEmptyReadonlyArray<F> | undefined => {
        	const fields: Array<F> = []
        	for (const c of columns) {
        		if (c.kind === "law") {
        			return undefined
        		}
        		fields.push(c.field)
        	}
        	return isNonEmpty(fields) ? fields : undefined
        }
        ```
    - **What it deletes & prevents:** Deletes `flatMap` singleton allocations in `plainFields`, removes the empty-array contract bug, eliminates arbitrary dropped `DeclaredName` on shared `Domain` natives, and removes the wrong-order indexing trap on `LawField.position`.

> **Verdict: ACCEPTED** (S-ISO, small, P4). The Domain native's doc says it never holds the domain's name, yet the arm has `name: DeclaredName` (ir/law.ts:785-791). plainFields' doc promises undefined only when a law column is present, but it also returns undefined for an empty list (:690-698). LawField.position's doc (:71-72) overstates the order it promises. Correcting the docs, or the types where callers rely on them, is a small cleanup. At `packages/engine/src/ir/law.ts:72`.

12. **Duplicate `FamilyId` vs. `FamilyName`, NUL-delimited `familyKey`, and unbranded `TableCheckOrigin.declared.name`** (`packages/engine/src/ir/law.ts`: `FamilyId`, `familyKey`, `familyNameOf`, `TableCheckOrigin`)
   > **Status:** fixed 5e053754 — FamilyId and familyNameOf deleted (its 25 calls with it), families keyed by a FamilyKey brand only ir/law.ts familyKey mints, not a TupleMap key, since the key crosses into texts a tuple does not reach (ir/products.ts filledRowsKey, ir/fill.ts layoutKey, sql/ast.ts UpdateRegion `slots`); the owner kept a string, since FamilyName is the shape of public CompileError causes and decoded program data; TableCheckOrigin's declared arm named by DeclaredName. Generated SQL byte-identical; core/format.ts recordShapes.served restated, a served file differing in its format alone.
    - **Why it matters:** `law.ts` imports `FamilyName` from `#compiler/core/causes.ts` and immediately redefines the exact same `{ owner: string; count: string }` shape as `FamilyId`, adding `familyNameOf` to convert between them. `familyKey` packs `(owner, count)` into an unbranded `string` via `\u0000` concatenation (sentinel delimiter), right in the same file that uses `KeyTuple` (`TupleMap`) for composite keys. `TableCheckOrigin`'s `declared.name` is bare `string` even though `DeclaredName` is already imported in `law.ts`.
    - **Concrete change:** Delete `FamilyId` (use `FamilyName` with `owner: StoredRelationName` everywhere, keeping `familyNameOf` only if needed to project a subtype down to `{ owner, count }`), replace `familyKey` with a `TupleMap` key `export const familyTuple = (id: FamilyName): readonly [StoredRelationName, string] => [id.owner, id.count]` (or a branded `FamilyKey` if callers use `Map`), and type `TableCheckOrigin`'s `declared` arm with `readonly name: DeclaredName`.
    - **What it deletes & prevents:** Deletes `FamilyId` and `\u0000`-sentinel string packing, unifying family identity and composite map keys onto one representation per concept and preventing unbranded names on declared table checks.

> **Verdict: ACCEPTED** (S-ISO, large, P4). FamilyId (ir/law.ts:720-735) restates core/causes.ts FamilyName field for field, with familyNameOf converting between them. familyKey (:726) joins owner and count with a NUL into a string key used in about 77 places, and TableCheckOrigin (:894-897) names a declared check by a bare string. One FamilyName with a tuple key (TupleMap, as keyTuple does at :617) removes both the copy and the string encoding. At `packages/engine/src/ir/law.ts:720`.
