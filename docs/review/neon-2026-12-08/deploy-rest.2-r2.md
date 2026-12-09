# Neon review: deploy: migration plan, ledger, rendering, snapshots, with their contract (call 2 of 2)

Call `deploy-rest.2-r2`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `packages/engine/src/deploy/snapshot/types.ts (with line numbers)`

## Findings (verbatim)

Note: Only `packages/engine/src/deploy/snapshot/types.ts` was attached from the `packages/engine/src/deploy` manifest; all findings below are evidenced directly in that file, and each notes where call-site or implementation checks depend on unshown files.

1. **Pre-init empty snapshot is conflated with installed snapshots, triplicating root/top-level identity and recording dead `laws` on the root level**
   > **Status:** fixed (this commit) — the empty snapshot before a first migration is its own variant (EmptySnapshot { kind, root, fingerprint }); a committed snapshot's levels are NonEmpty and its `schemaName`/`schema` are gone (the root is `levels[0]`, levelsRoot), `theory.schema` went at f1354045; a draft starts from a PriorSnapshot, read once into what the database holds (InstallationState); the root levels keep their laws, which declared.ts reads.
   1. **Defect**: `SnapshotMembers<M>` (used by both `SnapshotContent` and committed `DeploySnapshot`) tries to represent both an installed schema and the pre-init empty snapshot ("none before the first migration") in one flat record. That forces four structural flaws:
      - `levels` is `ReadonlyArray<SnapshotLevel>` instead of guaranteed non-empty, allowing `levels: []` alongside populated `theory.relations` (which traps at runtime in `levelSchemaOf`'s `defined(snapshot.levels[r.level], ...)`).
      - Because `levels` may be empty, `schemaName` and `schema` are duplicated at the top of `SnapshotMembers` even though every installed snapshot already stores them in `levels[0].name` and `levels[0].schema`.
      - `SnapshotTheory.schema` ("The owned schema's fingerprint") duplicates `levels[levels.length - 1].fingerprint` ("the owned fingerprint of the schema it tops").
      - Every `SnapshotLevel` carries `laws: ReadonlyArray<DescribedLaw>`, whose sole stated purpose is naming refusals from levels *above* a served `Db`. As the JSDoc itself admits, "the root states none above anything, and records the laws of its own alike"—so every installation (including every single-level app) serializes and fingerprints dead root `DescribedLaw` records into `snapshot.json`.
   2. **Where**: `packages/engine/src/deploy/snapshot/types.ts:142-167, 175-180, 206-229, 239, 251-253`
   3. **Change**: Separate the pre-init empty state from installed snapshots, split root vs extension levels so only extension levels carry `laws`, and delete the duplicated `schemaName`, `schema`, and `theory.schema` fields:
      ```ts
      export interface RootLevel {
      	readonly name: string
      	readonly schema: string // SchemaIdent once branded (Finding 6)
      	readonly fingerprint: SchemaFingerprint
      }

      export interface ExtensionLevel extends RootLevel {
      	readonly laws: ReadonlyArray<DescribedLaw>
      }

      export interface InstalledLevels {
      	readonly root: RootLevel
      	readonly extensions: ReadonlyArray<ExtensionLevel>
      }

      export interface EmptySnapshot {
      	readonly kind: "empty"
      	readonly schemaName: string
      	readonly schema: string
      	readonly fingerprint: SchemaFingerprint
      }

      export type MigrationBase = EmptySnapshot | ({ readonly kind: "installed" } & DeploySnapshot)
      ```
      On `SnapshotMembers<M>`: replace `schemaName`, `schema`, and `levels: ReadonlyArray<SnapshotLevel>` with `readonly levels: InstalledLevels`, and delete `SnapshotTheory.schema` (derive the top owned fingerprint as `(levels.extensions.at(-1) ?? levels.root).fingerprint`, root name as `levels.root.name`, root schema as `levels.root.schema`). Update `snapshot/build.ts`, `snapshot/read.ts`, `deploy/diff/*`, and `deploy/ledger/*` (unshown; also verify no unshown tooling consumer reads `levels[0].laws`).
   4. **Deletes**: `SnapshotMembers.schemaName`, `SnapshotMembers.schema`, `SnapshotTheory.schema`, `SnapshotLevel` (replaced by `RootLevel`/`ExtensionLevel`), the `laws` payload on every root level in `snapshot.json`, and the fake empty `SnapshotTheory`/`RecordedManifest`/`LivePlan` scaffolding constructed for pre-init snapshots.
   5. **Makes impossible**: Committed snapshots with `levels: []`, populated relations under empty `levels`, disagreement between `schemaName`/`levels[0].name`, `schema`/`levels[0].schema`, or `theory.schema`/`levels.at(-1).fingerprint`, and shipping unread root `DescribedLaw` entries in single-level and root `snapshot.json` files.

> **Verdict: ADAPTED** (S-PLAN, large, P4). schemaName and schema duplicate levels[0] (types.ts:211-214; build.ts:1139) only because emptySnapshot has levels: [] (read.ts:29-44). The claim that root laws are dead is wrong: declared.ts:827 reads every level's laws. Better: give the source before the first migration its own variant, make an installed snapshot's levels NonEmpty, and derive the root name and schema from levels[0], keeping the root's laws. At `packages/engine/src/deploy/snapshot/types.ts:211`.

2. **`SnapshotDerived` and `SnapshotMembers.live` break the `snapshot.json` / `manifest.json` runtime split, shipping reviewer-only reports in `ServedSnapshot` and contradicting the contract**
   > **Status:** fixed f7467cd2 — the installation's report (`liveDerived`, `proved`, SnapshotReport) is manifest.json's `report`, out of snapshot.json, SnapshotDerived and ServedSnapshot, and DbLayer.make's parse reads neither; `live: LivePlan` is the content's, and stays in snapshot.json under the fingerprint.
   1. **Defect**: The file-split contract states that `snapshot.json` holds only what an application imports for `DbLayer.make` (`ServedSnapshot`) plus the fingerprint ("Nothing else of a snapshot reaches an application"), while `manifest.json` holds everything else. Two parts of `snapshot/types.ts` directly violate this contract:
      - `ServedSnapshot.derived` is typed as `SnapshotFile["derived"]` (`SnapshotDerived`), which embeds two pure reviewer-inspection records whose own JSDocs state **"No compile reads it."**: `liveDerived` (lines 419–423) and `proved` (lines 425–429). Every application importing `snapshot.json` bundles, parses, and retains dead audit data, and any change to reviewer diagnostic shapes breaks the runtime `snapshot.json` format.
      - `SnapshotMembers.live: LivePlan` (lines 223–228) says "`snapshot.json` holds it, under the fingerprint", yet `ServedSnapshot` (lines 277–289) does not expose `LivePlan` (it reads `derived.live: LiveSource`, line 411).
      Because `SnapshotFile` (lines 263–266) models only the merged `{ snapshot, derived }` view and no type in `snapshot/types.ts` states which fields live in `snapshot.json` vs `manifest.json`, runtime and tooling/review fields have drifted across the boundary.
   2. **Where**: `packages/engine/src/deploy/snapshot/types.ts:29-51, 223-228, 255-289, 395-458`
   3. **Change**: Split `SnapshotDerived` into runtime facts vs reviewer notes, and reify the two on-disk file shapes in `snapshot/types.ts` so `core/format.ts`, `snapshot/build.ts`, `snapshot/read.ts`, and `snapshot/served.ts` (all unshown; confirm whether `build.ts` currently puts `live: LivePlan` in `snapshot.json` or whether line 225 is stale) share one typed partition:
      ```ts
      export interface ServedDerived extends CompileFacts {
      	readonly tables: SnapshotTables
      	readonly live: LiveSource
      	readonly params: InstalledParams
      	readonly planned: PlannedGraph
      	readonly indexSet: IndexSet
      	readonly borrows: InstalledBorrows
      	readonly roles: ReadonlyArray<RoleOfLogin>
      }

      export interface SnapshotNotes {
      	readonly liveDerived: Readonly<Record<string, LiveDerived>>
      	readonly proved: Readonly<Record<string, NonEmptyReadonlyArray<ProvedRelation>>>
      }
      ```
      Narrow `ServedSnapshot.derived` to `ServedDerived`, place `SnapshotNotes` (and `live: LivePlan`) in `manifest.json`'s type, and expose explicit `SnapshotJson` / `ManifestJson` record shapes instead of an unpartitioned `SnapshotFile`.
   4. **Deletes**: `liveDerived`, `proved`, and `live: LivePlan` from `snapshot.json` and `ServedSnapshot`, the contradictory prose claims in `snapshot/types.ts`, and the implicit ad-hoc field split duplicated between `build.ts`, `read.ts`, `served.ts`, and `core/format.ts` (unshown).
   5. **Makes impossible**: Shipping reviewer-only diagnostics into application runtimes, silent drift between what `snapshot.json` contains and what `ServedSnapshot` reads, and format-breaking runtime `snapshot.json` changes caused by edits to human-review explanation types.

> **Verdict: ADAPTED** (S-PLAN, small, P4). liveDerived and proved are documented as read by no compile (types.ts:418-429), yet they ship in snapshot.json and servedDerived requires them (served.ts:85-102). LivePlan's live does belong in snapshot.json (build.ts runtimeForm), so that part of the doc is right. Better: move liveDerived and proved to manifest.json, the reviewer's file, and stop requiring them in the served layer. At `packages/engine/src/deploy/snapshot/types.ts:418`.

3. **`ServedSnapshot` shreds the level stack into three unlinked parallel arrays (`schemas`, `fingerprints`, `above`)**
   > **Status:** fixed 58ca3a77 — ServedSnapshot's levels are one sequence split at the served level: `base`, never empty, the root to the served level by schema, and `above`, each level with its name, schema and laws; servedAt refuses a level the snapshot does not record, and the unread `fingerprints` array is gone.
   1. **Defect**: `ServedSnapshot` represents a single ordered stack of levels (base levels up to the served level, followed by levels above it) as three separate `ReadonlyArray`s: `schemas: ReadonlyArray<string>`, `fingerprints: ReadonlyArray<SchemaFingerprint>`, and `above: ReadonlyArray<Pick<SnapshotLevel, "name" | "laws">>`. The type admits `schemas.length !== fingerprints.length`, empty `schemas`/`fingerprints`, `above.length >= schemas.length`, and `above` disagreeing with the suffix of `schemas`/`fingerprints`.
   2. **Where**: `packages/engine/src/deploy/snapshot/types.ts:277-289`
   3. **Change**: Replace the three parallel arrays with a contiguous two-part stack of level records (combining cleanly with `RootLevel`/`ExtensionLevel` from Finding 1):
      ```ts
      export type ServedLevelRef = Pick<RootLevel, "schema" | "fingerprint">

      export interface ServedSnapshot {
      	readonly fingerprint: SchemaFingerprint
      	/** Levels at and below the served level, root first, ending at the served level. */
      	readonly base: NonEmptyReadonlyArray<ServedLevelRef>
      	/** Extension levels strictly above the served level, root first. */
      	readonly above: ReadonlyArray<ExtensionLevel>
      	readonly constraintToLaw: ConstraintLaws
      	readonly codes: Codebook
      	readonly derived: ServedDerived
      }
      ```
      Update `snapshot/served.ts` and `adapter/`/`witness/keylaw.ts` callers (unshown).
   4. **Deletes**: The parallel `schemas` and `fingerprints` arrays on `ServedSnapshot`, the `Pick<SnapshotLevel, "name" | "laws">` projection for `above`, and the multi-array mapping allocations in `snapshot/served.ts` (unshown).
   5. **Makes impossible**: Mismatched `schemas`/`fingerprints` lengths, empty served level stacks, `above` containing more entries than levels exist (or including the root level), and positional drift between a level's schema, fingerprint, and laws.

> **Verdict: ACCEPTED** (S-PLAN, small, P4). ServedSnapshot keeps schemas, fingerprints and above as parallel arrays (types.ts:277-289). They are built at served.ts:229-231 and 249-266 and read in lockstep at packages/grizzle/src/adapter/witness/keylaw.ts:172-175 and served/project.ts:564. A single stack of levels, each carrying its schema and fingerprint and split at the served level, makes misaligned indexes unwritable. At `packages/engine/src/deploy/snapshot/types.ts:277`.

4. **`SnapshotRelationOf` leaks `mutable` onto `"closed"` and `"derived"` arms and overloads `level` with two different meanings**
   > **Status:** fixed ef01f7ef — SnapshotRelation's arms carry exactly their members: `mutable` on the stored relation alone, a roster's and a stored derived relation's records state none, and the derived arm's unread `level` is gone, so `level` means the declaring level only (DeclaredRelation, which levelSchemaOf takes); the per-level relation maps of r3 are not made, as S-NEON's verdict holds.
   1. **Defect**: All three arms of `SnapshotRelation` intersect with `SnapshotRelationOf<K>`, which attaches:
      - `readonly mutable: boolean` to `"closed"` (a roster domain, immutable by definition) and `"derived"` (a derived relation, never declared `mutable(R)`), making `{ kind: "closed", mutable: true }` and `{ kind: "derived", mutable: true }` representable.
      - `readonly level: number` with two distinct documented meanings: "The schema level that declares it" (for `"relation"` and `"closed"`) vs "a derived relation's level over what it reads" (for `"derived"`). Because `"derived"` reuses the `level` field name with a different meaning, `levelSchemaOf` must guard against it with `r: Exclude<SnapshotRelation, { readonly kind: "derived" }>`.
   2. **Where**: `packages/engine/src/deploy/snapshot/types.ts:100-132, 175-180`
   3. **Change**: Dissolve `SnapshotRelationOf` and single-use `SnapshotHeading` into three explicit arms carrying only their own fields, with a distinct field name for a derived relation's read level (exact semantics to confirm in unshown `snapshot/build.ts`):
      ```ts
      export type SnapshotRelation =
      	| {
      			readonly kind: "relation"
      			readonly ident: RelationIdent
      			readonly mutable: boolean
      			readonly level: number
      			readonly fields: ReadonlyArray<SnapshotField>
      			readonly primaryKey: ReadonlyArray<string>
      			readonly attnums: number
      	  }
      	| {
      			readonly kind: "closed"
      			readonly ident: RelationIdent
      			readonly level: number
      			readonly codes: RosterCodes
      	  }
      	| {
      			readonly kind: "derived"
      			readonly ident: RelationIdent
      			readonly readLevel: number
      			readonly meaning: string
      	  }
      ```
      Then `levelSchemaOf` accepts `Extract<SnapshotRelation, { readonly level: number }>` directly. Update `snapshot/build.ts`, `snapshot/read.ts`, `deploy/diff/*`, and `deploy/locks/demand.ts` (unshown).
   4. **Deletes**: `SnapshotRelationOf`, `SnapshotHeading`, dummy `mutable: false` fields on every `"closed"` and `"derived"` record (and in `manifest.json`), and the `Exclude<SnapshotRelation, { readonly kind: "derived" }>` exclusion in `levelSchemaOf`.
   5. **Makes impossible**: Mutable rosters or mutable derived relations, and indexing `snapshot.levels` with a derived relation's non-declaring level.

> **Verdict: ACCEPTED** (S-PLAN, small, P4). mutable is always false on the closed and derived arms (build.ts:302, 325). level means a relation's own level on one arm and another level on the others (types.ts:100-107), and levelSchemaOf resolves it with a panic (types.ts:175-180). Move mutable onto the relation arm and give the derived arm's level its own field. At `packages/engine/src/deploy/snapshot/types.ts:100`.

5. **`IndexKeyColumn` attaches `direction: "asc" | "desc" | "none"` per column instead of making orderability a property of `SnapshotIndex` (and `laws`/`reasons` admit empty arrays)**
   > **Status:** fixed 1377738e — SnapshotIndex is `ordered` (a B-tree, each key with its `asc`/`desc` direction, OrderedSnapshotIndexKey) or `unordered` (GiST, HNSW, hash, its keys alone), so no `"none"` direction and no index mixing the two; `laws` and `reasons` stay possibly empty, as S-NEON's verdict holds, since no producer is proved to yield one.
   1. **Defect**: `IndexKeyColumn` carries `readonly direction: "asc" | "desc" | "none"` on every column, using `"none"` as a sentinel for unordered access methods ("GiST, HNSW, hash"). In PostgreSQL, whether key columns carry sort direction is a property of the index as a whole, not an independent per-column choice. Placing `"none"` on each column admits illegal mixed indexes (e.g. column 0 `"asc"`, column 1 `"none"`), repeats `"direction": "none"` on every column of an unordered index, and forces per-column `direction === "none"` checks downstream. Additionally, in the same cluster of types, `IndexedColumn` (`kind: "law"`) uses `laws: ReadonlyArray<LawId>` and `SnapshotIndex` uses `reasons: ReadonlyArray<PhysicalReason>`, admitting a law column demanded by zero laws and an installed index with zero justifications (whereas adjacent fields in the same types use `NonEmptyReadonlyArray`; confirm producers in unshown `snapshot/objects.ts`).
   2. **Where**: `packages/engine/src/deploy/snapshot/types.ts:345-376`
   3. **Change**: Separate directionless key expressions from ordered key columns and lift ordered vs unordered onto `SnapshotIndex`, tightening `laws` and `reasons` to non-empty arrays:
      ```ts
      export type IndexedColumn =
      	| { readonly kind: "field"; readonly field: string }
      	| {
      			readonly kind: "law"
      			readonly holds: LawColumnHolds
      			readonly laws: NonEmptyReadonlyArray<LawId>
      	  }

      export type IndexKeyExpr =
      	| IndexedColumn
      	| { readonly kind: "suffix"; readonly of: IndexedColumn }
      	| {
      			readonly kind: "computed"
      			readonly text: string
      			readonly reads: NonEmptyReadonlyArray<IndexedColumn>
      	  }

      export type OrderedIndexKeyColumn = IndexKeyExpr & { readonly direction: "asc" | "desc" }

      export type SnapshotIndex = (
      	| { readonly kind: "ordered"; readonly columns: NonEmptyReadonlyArray<OrderedIndexKeyColumn> }
      	| { readonly kind: "unordered"; readonly columns: NonEmptyReadonlyArray<IndexKeyExpr> }
      ) & { readonly reasons: NonEmptyReadonlyArray<PhysicalReason> }
      ```
      Update `snapshot/objects.ts` and explain consumers (unshown).
   4. **Deletes**: The `"none"` sentinel from `direction`, every per-column `direction === "none"` branch downstream, `"direction": "none"` fields on unordered indexes in `snapshot.json`, and empty-list guards for law-column `laws` and index `reasons`.
   5. **Makes impossible**: Mixed ordered/unordered columns in one index, ordered indexes with directionless columns, unordered indexes with `asc`/`desc` columns, law columns with no owning law, and unjustified indexes.

> **Verdict: ADAPTED** (S-PLAN, small, P4). direction is stored per column (types.ts:359), but the producer decides it per index: WITHOUT OVERLAPS and exclude indexes set every column to none (build.ts:683-700). Lift ordered versus unordered onto SnapshotIndex, with directions only on the ordered arm. Do not tighten reasons and laws to NonEmpty until every producer is proved to yield at least one. At `packages/engine/src/deploy/snapshot/types.ts:359`.

6. **Installed PostgreSQL schema and role identifiers are unbranded `string` beside declared names, and `SnapshotLogin` is a redundant 1-field wrapper**
   > **Status:** fixed f1354045 — a level's schema is `Identifier<"schema">`, each login its `Identifier<"login">` (SnapshotLogin folded), a field's type `typeDigest` and its writing's digest a RecordedDigest minted once (types.ts recordedDigest), and a law's check digest and a derived relation's meaning the DagDigest ir/dag.ts mints.
   1. **Defect**: `snapshot/types.ts` uses installed-identifier brands `ColumnIdent` (line 95) and `RelationIdent` (line 103), but leaves installed PostgreSQL schema names (`SnapshotLevel.schema`, `SnapshotMembers.schema`, `ServedSnapshot.schemas`, `levelSchemaOf` return) and PostgreSQL role names (`SnapshotLogin.role`, explicitly documented as coming from `core/identity.ts identity.login`) as raw `string`—directly beside declared grizzle schema names (`name: string`, `schemaName: string`) and declared login keys. That contradicts CONTRIBUTING.md's "Names come from the naming door" rule. Furthermore, `SnapshotLogin` is a single-field wrapper `{ readonly role: string }` used solely as the value of `logins: Readonly<Record<string, SnapshotLogin>>`.
   2. **Where**: `packages/engine/src/deploy/snapshot/types.ts:5, 162-167, 175-187, 211-212, 219, 280`
   3. **Change**: Use branded `SchemaIdent` and `RoleIdent` (declared in `core/ids.ts`, minted in `core/identity.ts`, decoded at the snapshot decoder—those files were not attached, so add them there if not already present) on all installed PG schema and role fields and on `levelSchemaOf`'s return type, and replace `readonly logins: Readonly<Record<string, SnapshotLogin>>` with `readonly logins: Readonly<Record<string, RoleIdent>>`. Update `snapshot/build.ts`, `snapshot/read.ts`, `deploy/diff/*`, and `deploy/admission/roles.ts` (unshown).
   4. **Deletes**: `SnapshotLogin`, every `.role` dereference and `{ role }` wrapper object in `logins` JSON and callers.
   5. **Makes impossible**: Silently passing a declared schema name (`schemaName` / `level.name`) where an installed PostgreSQL schema identifier is required (or vice versa), or passing a declared login name where an installed PostgreSQL role identifier is required.

> **Verdict: ACCEPTED** (S-PLAN, small, P4). Installed schema and role identifiers are plain strings (types.ts:164, 185-187), while ColumnIdent and RelationIdent are branded Identifier kinds (core/ids.ts:154-206). Brand them through the naming door and fold the one-field SnapshotLogin wrapper. At `packages/engine/src/deploy/snapshot/types.ts:164`.

7. **`writingFacts` encodes a 4-state partition of `SnapshotWriting["kind"]` as 3 independent booleans, including a 1-member `keyGeneration` flag that discards narrowing**
   > **Status:** fixed 2d5cb5d0 — a writing kind's class is one of four, `WritingClass` (`retained`, `derived`, `keyGenerated`, `filled`), the `writingClass` table total over the kinds, where three booleans could state four impossible classes; diff/declared.ts and diff/diff.ts read the class.
   1. **Defect**: `writingFacts` maps the 7 `SnapshotWriting["kind"]` variants to `{ drawnAgain: boolean; filled: boolean; keyGeneration: boolean }`. Of the 8 representable boolean combinations, 4 are impossible (`drawnAgain: false` with `filled: true` or `keyGeneration: true`, and `filled: true` with `keyGeneration: true`). Worse, `keyGeneration` is `true` for literally one kind (`"keyGenerated"`), duplicating `writing.kind === "keyGenerated"` while throwing away TypeScript's narrowing of `SnapshotWriting` (so callers reading `writingFacts[w.kind].keyGeneration` or `.filled` lose static access to `w.digest`).
   2. **Where**: `packages/engine/src/deploy/snapshot/types.ts:60-87`
   3. **Change**: Replace the 3-boolean table with a single 4-valued classification map (and check `w.kind === "keyGenerated"` directly where narrowing is needed):
      ```ts
      export type WritingClass = "retained" | "derived" | "keyGenerated" | "filled"

      export const writingClass: Readonly<Record<SnapshotWriting["kind"], WritingClass>> = {
      	caller: "retained",
      	instant: "retained",
      	place: "derived",
      	generated: "derived",
      	keyGenerated: "keyGenerated",
      	drawn: "filled",
      	accumulated: "filled"
      }
      ```
      Update callers in `deploy/diff/declared.ts` and `deploy/diff/backfill.ts` (unshown).
   4. **Deletes**: The 3-boolean record type and redundant `keyGeneration` flag on every entry of `writingFacts`.
   5. **Makes impossible**: Adding a new `SnapshotWriting["kind"]` with an incoherent combination of `drawnAgain`/`filled`/`keyGeneration`, and re-narrowing `SnapshotWriting` after checking `keyGeneration`.

> **Verdict: REJECTED**. writingFacts (types.ts:73-87) is a constant, total table over the writing kinds: its mapped type forces one entry per kind, it holds no state, and no value can construct an impossible combination. keyGeneration is read in one place (diff.ts:4494). At `packages/engine/src/deploy/snapshot/types.ts:73`.

8. **`ProvedRelation.sides` represents a 2-element subset as `ReadonlyArray<"added" | "removed">`**
   > **Status:** fixed f7467cd2 — `ProvedRelation.sides` is `ProbedSides`, `"none" | "added" | "removed" | "both"`, read from a total table by whether a block reads each side (laws/model/model.ts probedSides).
   1. **Defect**: `ProvedRelation.sides` represents which of the two write sides (`"added"`, `"removed"`) a rule still reads—a subset of a 2-element set (exact cardinality 4)—as `ReadonlyArray<"added" | "removed">`. That admits duplicates (`["added", "added"]`), unbounded length, and non-canonical ordering (`["removed", "added"]` vs `["added", "removed"]`) in serialized JSON.
   2. **Where**: `packages/engine/src/deploy/snapshot/types.ts:460-474`
   3. **Change**: Replace `readonly sides: ReadonlyArray<"added" | "removed">` with a closed 4-value union:
      ```ts
      export type ProvedSides = "none" | "added" | "removed" | "both"

      export interface ProvedRelation {
      	readonly relation: string
      	readonly covers: NonEmptyReadonlyArray<ProvedCover>
      	readonly sides: ProvedSides
      }
      ```
      Update the producer in `snapshot/build.ts` and any readers (unshown).
   4. **Deletes**: Array construction, deduplication, and ordering logic for `ProvedRelation.sides` in `snapshot/build.ts` (unshown).
   5. **Makes impossible**: Duplicate side entries, order-dependent snapshot diffs on `sides`, and non-exhaustive checks over the four side combinations.

> **Verdict: REJECTED**. sides (types.ts:473) is built by filtering the literal ['added', 'removed'] (laws/model/model.ts:1516-1518), so it is canonical and free of duplicates by construction. It is a review record that nothing branches on. At `packages/engine/src/deploy/snapshot/types.ts:473`.
