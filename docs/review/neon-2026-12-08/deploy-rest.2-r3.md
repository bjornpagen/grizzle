# Neon review: deploy: migration plan, ledger, rendering, snapshots, with their contract (call 2 of 2)

Call `deploy-rest.2-r3`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `packages/engine/src/deploy/snapshot/types.ts`

## Findings (verbatim)

1. **`SnapshotFile` leaves `derived: SnapshotDerived` outside `manifest.json`'s seal, breaking the snapshot integrity model**
   > **Status:** fixed f7467cd2 — manifest.json's seal digests both files whole, the record with the derived facts and the report beside it (build.ts sealedForm, read.ts sealedValue), so a hand edit of snapshot.json's derived facts or manifest.json's report reads as no snapshot; witnessed by manifest.test.ts's two hand-edit commits, each killed by the seal leaving its member out.
   - **Defect:** `packages/engine/src/deploy/snapshot/types.ts` — `SnapshotFile`, `DeploySnapshot`, `SnapshotDerived`. `SnapshotFile` puts `derived: SnapshotDerived` "outside the seal and the fingerprint", so `manifest.json`'s seal covers only `DeploySnapshot` while leaving the other half of `snapshot.json` unauthenticated.
   - **Why it matters:** `CONTRIBUTING.md` ("Code rules: The engine is pure" and "Fully type-safe") states that `snapshot.json` is trusted via `trustedJson` (without Effect Schema validation) *once its fingerprint and seal hold*, and forbids trusting any value before its integrity is checked. `SnapshotDerived` carries safety- and authorization-critical compile inputs that a served compile trusts directly: `borrows: InstalledBorrows` (lock order and every role's allowed writes), `roles: ReadonlyArray<RoleOfLogin>` (the allowlist for `UninstalledRole`), `params: InstalledParams`, `indexSet: IndexSet`, `closed: ClosedNames`, `fkCycles`, `references`, `textDomains`, `library`, `tables`, `live`, and `planned`. Corrupting or hand-editing any of these in `snapshot.json` silently passes `snapshotSeal`. Keeping `derived` outside the *fingerprint* avoids churning DB ledgers, and under migration bankruptcy (`AGENTS.md`) `SnapshotFile` already treats any change to `SnapshotDerived` as a format change — so leaving `derived` outside the *seal* has no upside and opens an integrity hole across half of `snapshot.json`.
   - **Concrete change:** Seal `SnapshotFile` as a whole (covering both `snapshot` and `derived` in `manifest.json`'s seal, while keeping `fingerprint` over `SnapshotContent` so DB ledgers and folder `meta.json` stay unchanged):
     ```ts
     /**
      * What a committed snapshot's two files hold: DeploySnapshot (under fingerprint) and SnapshotDerived
      * (derived runtime compile facts), both covered together by manifest.json's seal.
      */
     export interface SnapshotFile {
     	readonly snapshot: DeploySnapshot
     	readonly derived: SnapshotDerived
     }
     ```
     Deletes the split-trust contract ("half of `snapshot.json` sealed, half unsealed") and makes tampered or stale `borrows`, `roles`, `params`, `indexSet`, `closed`, and `tables` passing `snapshotSeal` into `trustedJson` impossible.

> **Verdict: REJECTED**. derived sits in snapshot.json outside manifest.json's seal (types.ts:263-265), but it is not an untrusted input: snapshot.json is committed generate output, and grizzle check holds it to the compile's own derived facts (packages/grizzle/src/cli/check.ts:238 derivedHolds), so an edited file is refused. At `packages/engine/src/deploy/snapshot/types.ts:265`.

2. **`SnapshotMembers` collapses the pre-init empty snapshot and installed snapshots into one flat shape, duplicating root identity and top fingerprint while admitting `levels: []` on installed snapshots**
   > **Status:** fixed (this commit) — the empty snapshot before a first migration is its own variant (EmptySnapshot { kind, root, fingerprint }); a committed snapshot's levels are NonEmpty and its `schemaName`/`schema` are gone (the root is `levels[0]`, levelsRoot), `theory.schema` went at f1354045; a draft starts from a PriorSnapshot, read once into what the database holds (InstallationState); the root levels keep their laws, which declared.ts reads.
   - **Defect:** `packages/engine/src/deploy/snapshot/types.ts` — `SnapshotMembers<M>`, `SnapshotContent`, `DeploySnapshot`, `SnapshotTheory`. `SnapshotMembers` keeps `levels: ReadonlyArray<SnapshotLevel>` (possibly empty "before the first migration") alongside top-level `schemaName: string`, `schema: string`, and `theory.schema: SchemaFingerprint`.
   - **Why it matters:** Violates representation-first ("make illegal states unrepresentable", single source of truth). For every installed snapshot (`SnapshotContent` and every committed `DeploySnapshot` on disk), `schemaName` duplicates `levels[0].name`, `schema` duplicates `levels[0].schema`, and `theory.schema` duplicates `levels[levels.length - 1].fingerprint` — allowing the copies to disagree. Conversely, an empty snapshot (`levels: []`) can carry non-empty `theory.relations` (crashing `levelSchemaOf`), `logins`, `manifest`, `workload`, `accessPaths`, or `live`, and forces downstream consumers of committed/served snapshots to tolerate `levels: []`.
   - **Concrete change:** Separate `EmptySnapshot` from installed snapshots (`SnapshotMembers<M>`), tighten `levels` to `NonEmptyReadonlyArray`, and delete `schemaName`, `schema` from `SnapshotMembers` and `schema` from `SnapshotTheory`:
     ```ts
     export interface EmptySnapshot {
     	readonly kind: "empty"
     	readonly schemaName: string
     	readonly schema: SchemaIdent
     	readonly fingerprint: SchemaFingerprint
     }

     export interface SnapshotTheory {
     	readonly laws: Readonly<Record<string, SnapshotLaw>>
     	readonly spellings: Readonly<Record<string, string>>
     }

     interface SnapshotMembers<M> {
     	readonly levels: NonEmptyReadonlyArray<SnapshotLevel>
     	readonly theory: SnapshotTheory
     	readonly manifest: M
     	readonly constraintToLaw: ConstraintLaws
     	readonly logins: Readonly<Record<string, SnapshotLogin>>
     	readonly workload: WorkloadAccess
     	readonly accessPaths: ReadonlyArray<StoredIndexRequest>
     	readonly live: LivePlan
     }

     export type DiffFromSnapshot = EmptySnapshot | DeploySnapshot
     ```
     (Where `DeploySnapshot` carries `readonly kind: "installed"`, root name is `levels[0].name`, root schema is `levels[0].schema`, and owned schema fingerprint is `levels[levels.length - 1].fingerprint`. `diff` converts `EmptySnapshot` into empty diff tables once at its entry point.) Deletes 3 redundant fields (`schemaName`, `schema`, `theory.schema`) and fake empty `theory`/`manifest`/`logins`/`workload`/`live` construction; makes disagreeing root/fingerprint copies, empty-level committed snapshots, and non-empty pre-init snapshots unrepresentable.

> **Verdict: ADAPTED** (S-PLAN, large, P4). Duplicates deploy-rest.2-r2#1 and gets the same verdict. schemaName and schema duplicate levels[0] (types.ts:211-214) only because emptySnapshot has levels: [] (read.ts:29-44). Give the source before the first migration its own variant, make installed levels NonEmpty, and derive the root's name and schema, keeping root laws, which declared.ts:827 reads. At `packages/engine/src/deploy/snapshot/types.ts:211`.

3. **`ServedSnapshot` splits the ordered level sequence into three uncoordinated arrays (`schemas`, `fingerprints`, `above`)**
   > **Status:** fixed 58ca3a77 — ServedSnapshot's levels are one sequence split at the served level: `base`, never empty, the root to the served level by schema, and `above`, each level with its name, schema and laws; servedAt refuses a level the snapshot does not record, and the unread `fingerprints` array is gone.
   - **Defect:** `packages/engine/src/deploy/snapshot/types.ts` — `ServedSnapshot` (`schemas: ReadonlyArray<string>`, `fingerprints: ReadonlyArray<SchemaFingerprint>`, `above: ReadonlyArray<Pick<SnapshotLevel, "name" | "laws">>`).
   - **Why it matters:** Violates representation-first ("make illegal states unrepresentable", "choose coordinates that delete special cases"). `schemas` and `fingerprints` are parallel arrays with nothing enforcing `schemas.length === fingerprints.length` or non-emptiness; `above` is a disconnected suffix array with nothing preventing `above.length >= schemas.length` or misalignment with the served base levels. `served.ts` must also project `levels` into three separate mapped arrays and downstream code must correlate them by numeric index.
   - **Concrete change:** Partition the level sequence at the served level into a non-empty `base` prefix and an `above` suffix of structured level records (reusing the lean runtime `LevelHeader` from item 4):
     ```ts
     export type BaseServedLevel = Pick<LevelHeader, "schema" | "fingerprint">

     export interface ServedSnapshot {
     	readonly fingerprint: SchemaFingerprint
     	/** Levels at and below the served level, root first. */
     	readonly base: NonEmptyReadonlyArray<BaseServedLevel>
     	/** Levels strictly above the served level, root first. */
     	readonly above: ReadonlyArray<LevelHeader>
     	readonly constraintToLaw: ConstraintLaws
     	readonly codes: Codebook
     	readonly derived: SnapshotDerived
     }
     ```
     Deletes the parallel `schemas` and `fingerprints` arrays and the remapped `above` projection; makes length mismatch, 0-level served snapshots, and overlapping or oversized `above` suffixes unrepresentable.

> **Verdict: ACCEPTED** (S-PLAN, small, P4). Duplicates deploy-rest.2-r2#3. The parallel schemas, fingerprints and above arrays (types.ts:277-289) are built at served.ts:229-231 and 249-266 and read in lockstep at packages/grizzle/src/adapter/witness/keylaw.ts:172-175. Make them one level stack split at the served level. At `packages/engine/src/deploy/snapshot/types.ts:277`.

4. **`SnapshotRelationOf` leaks `mutable: boolean` onto `"closed"` and `"derived"` arms and stores an unchecked `level: number` index with two meanings, forcing the runtime panic helper `levelSchemaOf`**
   > **Status:** fixed ef01f7ef — SnapshotRelation's arms carry exactly their members: `mutable` on the stored relation alone, a roster's and a stored derived relation's records state none, and the derived arm's unread `level` is gone, so `level` means the declaring level only (DeclaredRelation, which levelSchemaOf takes); the per-level relation maps of r3 are not made, as S-NEON's verdict holds.
   - **Defect:** `packages/engine/src/deploy/snapshot/types.ts` — `SnapshotRelationOf`, `SnapshotRelation`, `levelSchemaOf`, and the `defined` import on line 1.
   - **Why it matters:** Violates representation-first ("no arm carries another's fields", "parse at the boundary; never re-validate inside") and the settled closed-by-default rule:
     - Neither `"closed"` (a roster domain) nor `"derived"` relations can ever be mutable (`mutable(R)` applies only to base stored relations), yet `SnapshotRelationOf` places `mutable: boolean` on all three arms, making `{ kind: "closed", mutable: true }` and `{ kind: "derived", mutable: true }` representable.
     - `level: number` is punned across arms: declaring level on `"relation" | "closed"` vs. level over read inputs on `"derived"`, forcing `levelSchemaOf` to accept `Exclude<SnapshotRelation, { readonly kind: "derived" }>`.
     - Storing `level: number` as an unchecked array index into `snapshot.levels` forces `levelSchemaOf` to guard every lookup with `defined(snapshot.levels[r.level], ...)` — the sole runtime import and panic in `types.ts`.
   - **Concrete change:** Delete `SnapshotRelationOf`, move `mutable: boolean` exclusively onto the stored relation record, separate the lean runtime `LevelHeader` (held by `snapshot.json` and `ServedSnapshot`) from the full in-memory `SnapshotLevel` (assembled once at the `read.ts` parse boundary by joining `snapshot.json`'s level headers with `manifest.json`'s per-level relation maps), and delete `levelSchemaOf` and the `defined` import:
     ```ts
     export interface LevelHeader {
     	readonly name: string
     	readonly schema: SchemaIdent
     	readonly fingerprint: SchemaFingerprint
     	readonly laws: ReadonlyArray<DescribedLaw>
     }

     export interface SnapshotStoredRelation extends SnapshotHeading {
     	readonly kind: "relation"
     	readonly ident: RelationIdent
     	readonly mutable: boolean
     }

     export interface SnapshotRoster {
     	readonly kind: "closed"
     	readonly ident: RelationIdent
     	readonly codes: RosterCodes
     }

     export interface SnapshotDerivedRelation {
     	readonly kind: "derived"
     	readonly ident: RelationIdent
     	readonly meaning: ContentDigest
     }

     export interface SnapshotLevel extends LevelHeader {
     	/** Stored relations and rosters declared at this level (living in `this.schema`). */
     	readonly relations: Readonly<Record<string, SnapshotStoredRelation | SnapshotRoster>>
     	/** Derived relations whose highest read input lives at this level. */
     	readonly derived: Readonly<Record<string, SnapshotDerivedRelation>>
     }
     ```
     Deletes `SnapshotRelationOf`, `level: number`, `levelSchemaOf`, `defined`, and the `mutable` field on rosters and derived relations; keeps `snapshot.json` lean (holding `LevelHeader` alone); makes mutable rosters/derived relations, punned `level` semantics, and out-of-bounds level lookups impossible.

> **Verdict: ADAPTED** (S-PLAN, small, P4). Duplicates deploy-rest.2-r2#4. mutable is always false on the closed and derived arms (build.ts:302, 325), and level carries two meanings that levelSchemaOf resolves with a panic (types.ts:100-107, 175-180). Keep that fix: mutable on the relation arm and a distinct field for the derived arm's level. Reject the extra restructuring of relations into per-level maps, which is churn with no defect behind it. At `packages/engine/src/deploy/snapshot/types.ts:100`.

5. **`SnapshotDerived` and `ServedSnapshot` ship human-only audit reports (`liveDerived`, `proved`) in the runtime application bundle (`snapshot.json`), contradicting `ServedSnapshot`'s contract**
   > **Status:** fixed f7467cd2 — the installation's report (`liveDerived`, `proved`, SnapshotReport) is manifest.json's `report`, out of snapshot.json, SnapshotDerived and ServedSnapshot, and DbLayer.make's parse reads neither; `live: LivePlan` is the content's, and stays in snapshot.json under the fingerprint.
   - **Defect:** `packages/engine/src/deploy/snapshot/types.ts` — `SnapshotDerived` (`liveDerived`, `proved`) and `ServedSnapshot` (`derived: SnapshotFile["derived"]`).
   - **Why it matters:** Direct doc-vs-code contradiction and unnecessary runtime bundle/cold-start parse cost. `snapshotFileName` and `ServedSnapshot` state that `snapshot.json` holds what an application imports for `DbLayer.make` and *"Nothing else of a snapshot reaches an application"*, while `manifestFileName` holds everything else. Yet `SnapshotDerived` — written to `snapshot.json` and loaded into `ServedSnapshot.derived` — includes `liveDerived` and `proved`, whose own JSDocs both state **"No compile reads it"** (they exist solely for human consumers/reviewers). Every application importing `snapshot.json` pays bundle size and startup JSON parse cost for diagnostic prose (`detail: string`, `LiveDerived`, `ProvedRelation`) that neither runtime nor served compile ever reads.
   - **Concrete change:** Move `liveDerived` and `proved` out of `SnapshotDerived` (and out of `snapshot.json`) into a tooling report section in `manifest.json`, and type `ServedSnapshot.derived` directly as `SnapshotDerived`:
     ```ts
     export interface ManifestReport {
     	readonly liveDerived: Readonly<Record<string, LiveDerived>>
     	readonly proved: Readonly<Record<string, NonEmptyReadonlyArray<ProvedRelation>>>
     }

     export interface SnapshotDerived extends CompileFacts {
     	readonly tables: SnapshotTables
     	readonly live: LiveSource
     	readonly params: InstalledParams
     	readonly planned: PlannedGraph
     	readonly indexSet: IndexSet
     	readonly borrows: InstalledBorrows
     	readonly roles: ReadonlyArray<RoleOfLogin>
     }
     ```
     Deletes unused reviewer reports from `snapshot.json` and `ServedSnapshot`, restoring `ServedSnapshot`'s stated contract and shrinking every application's imported snapshot payload.

> **Verdict: ADAPTED** (S-PLAN, small, P4). Duplicates deploy-rest.2-r2#2. liveDerived and proved (types.ts:418-429) ship in snapshot.json and servedDerived requires them (served.ts:85-102). Move both to manifest.json and drop the served layer's requirement. LivePlan's live stays in snapshot.json, where the runtime reads it. At `packages/engine/src/deploy/snapshot/types.ts:418`.

6. **`IndexKeyColumn` uses a `"none"` sentinel for `direction`, admitting mixed ordered/unordered columns in one `SnapshotIndex`; `IndexedColumn ("law").laws` and `SnapshotIndex.reasons` also admit empty arrays**
   > **Status:** fixed 1377738e — SnapshotIndex is `ordered` (a B-tree, each key with its `asc`/`desc` direction, OrderedSnapshotIndexKey) or `unordered` (GiST, HNSW, hash, its keys alone), so no `"none"` direction and no index mixing the two; `laws` and `reasons` stay possibly empty, as S-NEON's verdict holds, since no producer is proved to yield one.
   - **Defect:** `packages/engine/src/deploy/snapshot/types.ts` — `IndexedColumn`, `IndexKeyColumn`, `SnapshotIndex`.
   - **Why it matters:** Violates representation-first ("no sentinels", "make illegal states unrepresentable"). Ordering is an index-level property (ordered B-tree vs. unordered GiST/HNSW/hash), never per-column. Placing `direction: "asc" | "desc" | "none"` on each `IndexKeyColumn` admits illegal PostgreSQL states where one index mixes `"asc"` and `"none"` columns, forces ordered-index consumers to handle an impossible `"none"` arm, hides index ordering behind inspecting `columns[0].direction`, and emits redundant `"direction": "none"` on every column of every unordered index. Likewise, a law column is added only for one or more laws (`laws: ReadonlyArray<LawId>`) and every installed index has at least one justification (`reasons: ReadonlyArray<PhysicalReason>`), yet both allow `[]` while neighboring types in the same file already use `NonEmptyReadonlyArray`.
   - **Concrete change:** Split `IndexKeyExpr` from column direction, make `SnapshotIndex` a discriminated union on `kind: "ordered" | "unordered"`, and tighten `laws` and `reasons` to `NonEmptyReadonlyArray`:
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

     export type SnapshotIndex =
     	| {
     			readonly kind: "ordered"
     			readonly columns: NonEmptyReadonlyArray<OrderedIndexKeyColumn>
     			readonly reasons: NonEmptyReadonlyArray<PhysicalReason>
     	  }
     	| {
     			readonly kind: "unordered"
     			readonly columns: NonEmptyReadonlyArray<IndexKeyExpr>
     			readonly reasons: NonEmptyReadonlyArray<PhysicalReason>
     	  }
     ```
     Deletes the `"none"` sentinel and every redundant `"direction": "none"` entry; makes mixed ordered/unordered index columns, lawless law-columns, and unjustified indexes unrepresentable, and enables exhaustive dispatch on `index.kind`.

> **Verdict: ADAPTED** (S-PLAN, small, P4). Duplicates deploy-rest.2-r2#5. The producer sets direction per index (build.ts:683-700), so lift orderability onto SnapshotIndex (types.ts:359). Do not make reasons and laws NonEmpty until every producer is proved to yield one. At `packages/engine/src/deploy/snapshot/types.ts:359`.

7. **`writingFacts` encodes a 4-way classification of `SnapshotWriting["kind"]` as three independent booleans (4 impossible states + redundant `keyGeneration` flag)**
   > **Status:** fixed 2d5cb5d0 — a writing kind's class is one of four, `WritingClass` (`retained`, `derived`, `keyGenerated`, `filled`), the `writingClass` table total over the kinds, where three booleans could state four impossible classes; diff/declared.ts and diff/diff.ts read the class.
   - **Defect:** `packages/engine/src/deploy/snapshot/types.ts` — `writingFacts` (`{ drawnAgain: boolean; filled: boolean; keyGeneration: boolean }`).
   - **Why it matters:** Textbook violation of representation-first ("replace clusters of booleans with a sum type"). Three booleans admit 8 states when only 4 are valid: `filled` and `keyGeneration` are mutually exclusive and both imply `drawnAgain`, leaving 4 impossible combinations expressible. In addition, `keyGeneration` is `true` for only a single kind (`"keyGenerated"`), duplicating `writing.kind === "keyGenerated"` while throwing away TypeScript narrowing on `writing` (`digest` is not narrowed).
   - **Concrete change:** Replace `writingFacts` with a single closed 4-way tag table:
     ```ts
     export type WritingClass = "retained" | "derived" | "keyGenerated" | "filled"

     export const writingClass: { readonly [K in SnapshotWriting["kind"]]: WritingClass } = {
     	caller: "retained",
     	instant: "retained",
     	place: "derived",
     	generated: "derived",
     	keyGenerated: "keyGenerated",
     	drawn: "filled",
     	accumulated: "filled"
     }
     ```
     Deletes 21 boolean flags and all 4 illegal flag states; prevents misconfigured flags when adding a new `SnapshotWriting` kind and allows a single exhaustive `switch (writingClass[w.kind])`.

> **Verdict: REJECTED**. Duplicates deploy-rest.2-r2#7. writingFacts (types.ts:73-87) is a constant table over the writing kinds whose mapped type is total, so no impossible state can be constructed. keyGeneration is read once (diff.ts:4494). At `packages/engine/src/deploy/snapshot/types.ts:73`.

8. **`ProvedRelation.sides` uses an unbounded `ReadonlyArray<"added" | "removed">` for a 4-state powerset**
   > **Status:** fixed f7467cd2 — `ProvedRelation.sides` is `ProbedSides`, `"none" | "added" | "removed" | "both"`, read from a total table by whether a block reads each side (laws/model/model.ts probedSides).
   - **Defect:** `packages/engine/src/deploy/snapshot/types.ts` — `ProvedRelation.sides` (`ReadonlyArray<"added" | "removed">`).
   - **Why it matters:** Violates representation-first ("make illegal states unrepresentable", "exhaustive dispatch over tags"). A subset of `{"added", "removed"}` has exactly 4 states, but an array admits duplicates (`["added", "added"]`), unbounded length, and ordering drift (`["removed", "added"]` vs `["added", "removed"]`), requiring `.includes(...)` checks and canonical sorting/deduplication instead of exhaustive dispatch.
   - **Concrete change:**
     ```ts
     export type ProvedSides = "none" | "added" | "removed" | "both"

     export interface ProvedRelation {
     	readonly relation: string
     	readonly covers: NonEmptyReadonlyArray<ProvedCover>
     	readonly sides: ProvedSides
     }
     ```
     Deletes array deduplication/ordering invariants on `sides` and makes duplicate or misordered side lists unrepresentable.

> **Verdict: REJECTED**. Duplicates deploy-rest.2-r2#8. sides is the literal ['added', 'removed'] filtered (laws/model/model.ts:1516-1518), so it is canonical by construction, and it is a review record that nothing branches on. At `packages/engine/src/deploy/snapshot/types.ts:473`.

9. **Installed PostgreSQL schema/role identifiers and SHA-256 digests are unbranded `string`s beside declared names, breaking the naming-door brand boundary**
   > **Status:** fixed f1354045 — a level's schema is `Identifier<"schema">`, each login its `Identifier<"login">` (SnapshotLogin folded), a field's type `typeDigest` and its writing's digest a RecordedDigest minted once (types.ts recordedDigest), and a law's check digest and a derived relation's meaning the DagDigest ir/dag.ts mints.
   - **Defect:** `packages/engine/src/deploy/snapshot/types.ts` — `SnapshotLevel.schema` (beside declared `name: string`), `SnapshotLogin.role` (documented as minted by `core/identity.ts identity.login`), `SnapshotWriting.digest`, `SnapshotField.type` (a SHA-256 digest of canonical `ScalarType`, beside `name: string`), `SnapshotLaw.digest` (beside `shape: string`), and `SnapshotRelation` (`"derived"` `meaning: string`).
   - **Why it matters:** Violates `CONTRIBUTING.md` ("Names come from the naming door") and representation-first ("Brand what is distinct"). `SnapshotField.column` (`ColumnIdent`) and `SnapshotRelationOf.ident` (`RelationIdent`) are already branded, yet installed PostgreSQL schema and role names remain bare `string`, so declared level/login names and installed PostgreSQL schema/role identifiers can be silently swapped. Likewise, `SnapshotField.type` (whose name reads like a type name despite holding a digest) and `SnapshotLaw.digest` are indistinguishable from arbitrary strings and shapes.
   - **Concrete change:** Define `SchemaIdent` and `RoleIdent` (minted exclusively in `core/identity.ts`, matching `ColumnIdent` and `RelationIdent`) and `ContentDigest` in `core/ids.ts` (matching `SchemaFingerprint`), and apply them across `types.ts`:
     - `LevelHeader.schema: SchemaIdent`
     - `SnapshotLogin.role: RoleIdent`
     - `SnapshotWriting` (`"generated" | "keyGenerated" | "drawn" | "accumulated"`): `digest: ContentDigest`
     - `SnapshotField`: `typeDigest: ContentDigest` (replacing misnamed `type: string`)
     - `SnapshotLaw` (`"migration" | "trigger"`): `digest: ContentDigest`
     - `SnapshotDerivedRelation`: `meaning: ContentDigest`
     Makes passing a declared level/login name where an installed PostgreSQL schema/role identifier is required — or confusing a canonical shape/type name with a digest — a compile error.

> **Verdict: ADAPTED** (S-PLAN, small, P4). Duplicates deploy-rest.2-r2#6 for the identifiers: brand installed schema and role identifiers (types.ts:164, 185-187) through the naming door. For the SHA-256 digest fields (SnapshotField's type digest, a law's digest), one digest brand shared with the ledger's digests is enough; a separate brand per use is not needed. At `packages/engine/src/deploy/snapshot/types.ts:164`.
