# Neon review: deploy: migration plan, ledger, rendering, snapshots, with their contract (call 3 of 4)

Call `deploy-rest.3`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `packages/engine/src/deploy/ledger/ledger.ts`

## Findings (verbatim)

1. **`fileNameDomainObject` builds its manifest `ident` in bare `schema` instead of `installedTypes(schema)`, contradicting `fileNameDomainDdl` and `fileNameDomainRevoke` (`packages/engine/src/deploy/ledger/ledger.ts`: `fileNameDomainObject`, `fileNameDomainName`, `bookkeepingObject`, `ledgerIdent`, `headIdent`, `proofsIdent`, `ledgerPrivilegesIdent`)**
   - **Why it matters**: `fileNameDomainName(schema)` places `__ledger_file_name` in `installedTypes(schema)`, and both `fileNameDomainDdl` and `fileNameDomainRevoke` use `fileNameDomainName(schema)`. Yet `fileNameDomainObject` constructs `ident: qualifiedIdent("domain", schema, identifierOf(identity.ledgerFileName()))` using bare `schema`. Whenever `installedTypes(schema) !== schema`, the manifest object's identity is in the wrong schema relative to its own `CREATE DOMAIN` / `REVOKE` DDL and relative to the `fileNameType(schema)` references in `ledgerTable` and `headTable`—breaking `namedEdges` dependency wiring and drift-check identity matching. The SQL doc comments on `ledgerTable`, `proofsTable`, and `headTable` carry the same stale `"<schema>"."__ledger_file_name"` / `"<schema>"."__sha256"` contradiction. The root cause is rebuilding `qualifiedIdent` from raw `(schema, name)` strings in five places instead of deriving `ident` from the `ObjectName` already carried by the DDL AST.
   - **Concrete change**:
     ```ts
     const objectIdent = (kind: "table" | "domain", name: ObjectName): string =>
     	qualifiedIdent(kind, name.schema, name.name)

     const bookkeepingObject = (create: CreateTable, of: string): PhysicalObject<SqlStatement> => ({
     	kind: "ledger",
     	ident: objectIdent("table", create.table),
     	ddl: [create, revokedFromPublic(["ALL"], { kind: "TABLE", names: [create.table] })],
     	reasons: [{ kind: "enforcement", of }],
     	state: "needed",
     	phase: "setup"
     })

     export const fileNameDomainObject = (schema: string): PhysicalObject<SqlStatement> => {
     	const ddl = fileNameDomainDdl(schema)
     	return {
     		kind: "domain",
     		ident: objectIdent("domain", ddl.name),
     		ddl: [ddl],
     		reasons: [
     			{
     				kind: "enforcement",
     				of: "the bound of every name the migrations ledger records, a file name's"
     			}
     		],
     		state: "needed",
     		phase: "setup"
     	}
     }

     export const proofsIdent = (schema: string): string =>
     	objectIdent("table", proofsName(schema))

     const ledgerPrivilegesIdent = (name: ObjectName): string =>
     	namedIdent("privileges", `${name.schema}.${name.name}`)
     ```
     Update the SQL comments on `ledgerTable`, `proofsTable`, and `headTable` to name `installedTypes(schema)`.
   - **What it deletes & prevents**: Deletes `ledgerIdent`, `headIdent`, and `bookkeepingObject`'s redundant `ident` parameter. Makes `ident` vs. DDL `ObjectName` schema/name drift structurally impossible.

2. **`ledgerState` silently misclassifies damaged ledgers and loses complete-vs-partial distinction in `LedgerState` / `RecordedFolder` (`packages/engine/src/deploy/ledger/ledger.ts`: `ledgerState`, `LedgerState`, `RecordedFolder`, `completedFiles`)**
   - **Why it matters**: Multiple concrete bugs let corrupted ledger rows pass without `MalformedArtifact`, and the parsed output type fails to carry the proof downstream (violating parse-don't-validate and make-illegal-states-unrepresentable):
     - `if (completedFiles(folder).length === head.files) complete.push(folder); else partial = folder` treats `completed.length > head.files` and `head.files < 0` as a valid `partial` folder (and allocates a throwaway mapped array via `completedFiles(folder)` just to read `.length`).
     - Out-of-range, negative, duplicate, or gapped file ordinals are never checked: `{ ordinal: 0, files: 1 }` plus `{ ordinal: 99, files: 1 }` (or two `{ ordinal: 1 }` rows when `files: 2`) is accepted as **complete**; `{ ordinal: 0, files: 2 }` plus only `{ ordinal: 2 }` is treated as `partial` by `ledgerState` while `recordHead` (`$3 = $4`, i.e. `2 = 2`) marks `complete = true`—a silent split-brain between the two definitions of completeness.
     - Duplicate folder rows (`ordinal === 0` twice with different `meta` digests) are silently swallowed: `list.find` takes the first and `list.filter(r => r.ordinal !== folderOrdinal)` discards the second.
     - Snapshot chain continuity is never verified: `empty` is used only as a fallback when `complete` is empty, so broken chains (`folder.source !== prevTarget`) pass unchallenged.
     - `LedgerState` uses `partial: RecordedFolder | undefined` and reuses one `RecordedFolder` type for both complete and partial folders, so callers do not exhaustively dispatch on ledger status and can treat a partial folder as complete (or carry redundant `files` that disagrees with `completed.length` on a complete folder).
   - **Concrete change**:
     ```ts
     export interface CompleteFolder {
     	readonly folder: FolderName
     	readonly source: SchemaFingerprint
     	readonly target: SchemaFingerprint
     	readonly meta: Sha256Hex
     	readonly completed: ReadonlyArray<RecordedFile> // ordinals proven to be 1..completed.length
     }

     export interface PartialFolder {
     	readonly folder: FolderName
     	readonly source: SchemaFingerprint
     	readonly target: SchemaFingerprint
     	readonly files: number // proven strictly > completed.length (so >= 1)
     	readonly meta: Sha256Hex
     	readonly completed: ReadonlyArray<RecordedFile> // ordinals proven to be 1..completed.length
     }

     export type LedgerState =
     	| {
     			readonly kind: "complete"
     			readonly latest: SchemaFingerprint
     			readonly complete: ReadonlyArray<CompleteFolder>
     	  }
     	| {
     			readonly kind: "partial"
     			readonly latest: SchemaFingerprint
     			readonly complete: ReadonlyArray<CompleteFolder>
     			readonly partial: PartialFolder
     	  }
     ```
     In `ledgerState`, track `let expectedSource = empty`, and for each folder verify:
     1. Exactly one folder row (`heads.length === 1`).
     2. `head.source === expectedSource`.
     3. `head.files >= 0`, `completed.length <= head.files`, and `completed.every((r, i) => r.ordinal === i + 1)` (proving no negatives, no duplicates, no gaps, no `ordinal > files`, and exact equivalence with `recordHead`'s `ordinal = files` rule).
     4. Advance `expectedSource = head.target` when `completed.length === head.files`; otherwise return the `"partial"` arm (refusing any folder after it).
   - **What it deletes & prevents**: Deletes `RecordedFolder`, `partial | undefined`, the redundant `files` field on complete folders, and the throwaway `completedFiles(folder).length` allocation. Makes over-full/gapped/out-of-range/duplicate/discontinuous ledgers unaccepted and makes forgetting to handle a partial ledger or confusing a partial folder with a complete folder a compile error.

3. **Hard-cutover the sentinel-overloaded, 2NF-violating `ledgerTable` into normalized `<ledger>` (folders) and `<ledger_files>` (files), with FKs from `<ledger_files>` and `<ledger_head>` (`packages/engine/src/deploy/ledger/ledger.ts`: `folderFile`, `ledgerTable`, `headTable`, `insertRow`, `redraftUpdate`, `LedgerRow`, `ledgerState`, `bookkeepingTables`)**
   - **Why it matters**: `ledgerTable` crams two distinct entities—folder metadata `(folder -> source, target, files, meta)` and completed files `((folder, ordinal) -> file, digest)`—into one table using magic sentinels (`ordinal = 0`, `file = "meta.json"`), overloading `digest` across two meanings, and duplicating `(source, target, files)` onto every file row (violating 2NF and representation-first rules against sentinels and fields only some kinds use). Because of that schema:
     - PostgreSQL cannot forbid orphan file rows, disagreeing `(source, target, files)` across rows of one folder, `ordinal > files`, or sentinel misuse—forcing `ledgerState` to re-validate those invariants at runtime.
     - `<ledger_head>` cannot even declare a `FOREIGN KEY` to `<ledger>` because `folder` alone is not unique in `ledgerTable`.
     - `redraftUpdate` has to update every row of the folder with a `CASE WHEN ordinal = 0 THEN $3 ELSE digest END` branch to patch the overloaded `digest` column.
     - `insertRow(schema, "folder" | "file")` multiplexes two shapes into one table with conditional `ON CONFLICT DO NOTHING` and hardcoded `0` / `"meta.json"` literals.
     Under settled migration bankruptcy, no backwards compatibility or converter is kept.
   - **Concrete change**: Split into two 3NF bookkeeping tables and link `<ledger_head>`:
     - `<schema>.<ledger>` (folders): `folder` (`__ledger_file_name`, `PRIMARY KEY`), `source` (`__sha256`), `target` (`__sha256`), `files` (`integer`, `CHECK (files >= 0)`), `meta` (`__sha256`). Keeps the fence locks (`ACCESS SHARE NOWAIT` / `ACCESS EXCLUSIVE`) and login `SELECT` grant unchanged.
     - `<schema>.<ledger_files>` (completed files): `folder` (`__ledger_file_name`, `FOREIGN KEY REFERENCES <schema>.<ledger>(folder)`), `ordinal` (`integer`, `CHECK (ordinal >= 1)`), `file` (`__ledger_file_name`), `digest` (`__sha256`), `PRIMARY KEY (folder, ordinal)`.
     - `<schema>.<ledger_head>`: add `FOREIGN KEY (folder) REFERENCES <schema>.<ledger>(folder)`.
     - Publish both `<ledger>` and `<ledger_files>` in the live source publication so every migration transaction (0-file folder, file, or redraft) emits a change.
     - Replace `insertRow(schema, "folder" | "file")` with direct table inserts: `recordFolder` into `<ledger>` (`ON CONFLICT (folder) DO NOTHING`) and `recordFile` into `<ledger_files>` (4 columns, no repeated `source`/`target`/`files`).
     - Replace `redraftUpdate` with a 1-row PK update: `UPDATE <ledger> SET target = $2, meta = $3 WHERE folder = $1`.
     - Replace the single denormalized `rows` query with `folderRows` (ordered by `folder`) and `fileRows` (ordered by `folder, ordinal`), feeding typed `(folders, files)` directly into `ledgerState`.
   - **What it deletes & prevents**: Deletes `folderFile = "meta.json"`, `folderOrdinal = 0` sentinel handling, `insertRow`'s `"folder" | "file"` branch, `redraftUpdate`'s `CASE` expression and multi-row write, `ledgerState`'s missing-folder-row / `ordinal === 0` filter / `source`-`target`-`files` disagreement guards, and redundant storage of `source`/`target`/`files` on every file row. Makes orphan file rows, duplicate folder rows, disagreeing folder facts, dangling head rows, and sentinel confusion unrepresentable in PostgreSQL.

4. **Collapse three ad-hoc bookkeeping column representations into one tag-dispatched column spec and eliminate positional value arrays (`packages/engine/src/deploy/ledger/ledger.ts`: `ledgerColumns`, `ledgerColumnTypes`, `ledgerColumn`, `ledgerText`, `ledgerDigests`, `insertRow`, `proofColumns`, `proofDigests`, `isProofDigest`, `proofsTable`, `proofRows`, `recordProofs`, `recordHead`, `text`, `integer`, `nameColumn`, `digestColumn`)**
   - **Why it matters**: All three bookkeeping tables represent their columns differently, and two of them decouple `INSERT`/`UPDATE` values from the column roster:
     - `ledger` uses `ledgerColumnTypes` for `CREATE TABLE` and `SELECT`, exports a **mutable** `LedgerColumn[]` from `ledgerColumns.filter(...)`, and then ignores `ledgerColumnTypes` in `insertRow`—hardcoding two positional 7-element `values` tuples (with a misleading `next = (type: typeof types.text)` annotation) that silently bind the wrong parameters to the wrong columns if `ledgerColumns` changes order.
     - `proofs` uses a parallel string list `proofDigests` plus an O(N) boolean predicate `isProofDigest(c)` repeated in three ternaries (`proofsTable`, `proofRows`, `recordProofs`).
     - `head` imports `ledgerHeadColumns` from `physical/ddl/ledger.ts` for `headTable` and `recordHead.columns`, yet hardcodes a positional 4-element `values` tuple and a manual 3-column `doUpdate` list in `recordHead`—silently misaligning if `ledgerHeadColumns` is reordered or extended.
   - **Concrete change**: Define one closed column-kind table keyed by tag, and drive `CREATE TABLE`, `SELECT`, `INSERT`, and `DO UPDATE` exhaustively from the column keys:
     ```ts
     type BookkeepingColumnKind = "text" | "name" | "integer" | "digest"

     const columnKind = {
     	text: {
     		ddl: (_schema: string, name: string): ColumnDef => ({
     			name, type: types.text, collation: cUtf8Collation, generated: undefined
     		}),
     		readText: (e: Expr): Expr => e,
     		fromText: (e: Expr): Expr => e,
     		param: (n: number): Expr => param(n, types.text)
     	},
     	name: {
     		ddl: (schema: string, name: string): ColumnDef => ({
     			name, type: fileNameType(schema), collation: undefined, generated: undefined
     		}),
     		readText: (e: Expr): Expr => e,
     		fromText: (e: Expr): Expr => e,
     		param: (n: number): Expr => param(n, types.text)
     	},
     	integer: {
     		ddl: (_schema: string, name: string): ColumnDef => ({
     			name, type: types.integer, collation: undefined, generated: undefined
     		}),
     		readText: (e: Expr): Expr => cast(e, types.text),
     		fromText: (e: Expr): Expr => cast(e, types.integer),
     		param: (n: number): Expr => param(n, types.integer)
     	},
     	digest: {
     		ddl: (schema: string, name: string): ColumnDef => ({
     			name, type: digestType(schema), collation: undefined, generated: undefined
     		}),
     		readText: hexOfDigest,
     		fromText: digestOfHex,
     		param: digestParam
     	}
     } as const satisfies Record<BookkeepingColumnKind, unknown>
     ```
     Drive `proofsTable`, `proofRows`, `recordProofs`, and the ledger table(s) through `columnKind[spec[c]]`, typing exported rosters (`ledgerDigests`) as `ReadonlyArray<...>`. In `recordHead`, map `ledgerHeadColumns` through a closed record:
     ```ts
     const headValues: { readonly [C in LedgerHeadColumn]: Expr } = {
     	head: lit.bool(true),
     	folder: param(1, types.text),
     	target: digestParam(2),
     	complete: eq(param(3, types.integer), param(4, types.integer))
     }
     // rows: [mapNonEmpty(ledgerHeadColumns, (c) => headValues[c])]
     // doUpdate set: ledgerHeadColumns.filter((c) => c !== "head").map((column) => ({ column, value: excluded(column) }))
     ```
   - **What it deletes & prevents**: Deletes `text`, `integer`, `nameColumn`, `digestColumn`, `ledgerColumn`, `ledgerText`, `proofDigests`, `isProofDigest`, `insertRow`'s `next` helper and positional tuples, `recordHead`'s positional tuple, and mutable `ledgerDigests`. Makes column-order / column-type drift across DDL, reads, and writes a compile error.

5. **Delete post-hoc AST patching in `ledgerPublished` / `publishingLedger` (`packages/engine/src/deploy/ledger/ledger.ts`: `publishingLedger`, `ledgerPublished`)**
   - **Why it matters**: `ledgerPublished` takes a `PhysicalObject<SqlStatement>`, maps over `ddl`, and only modifies statements where `statement.kind === "createPublication"`, leaving all others untouched. If `publication.ddl` contains no `createPublication` statement, `ledgerPublished` silently returns the publication unchanged—disabling live-source watch invalidation on migrations with zero compile or runtime error. Calling it twice silently appends duplicate table entries. This is control-flow patching caused by constructing `CREATE PUBLICATION` incomplete in `physical/ddl/live.ts` and mutating its AST later.
   - **Concrete change**: Pass the ledger's published table `ObjectName`(s) into the live publication builder in `physical/ddl/live.ts` so `CREATE PUBLICATION` is constructed whole in one place, and delete `publishingLedger` and `ledgerPublished` from `ledger.ts`. (If the boundary must remain a transform in `ledger.ts`, narrow its signature to `(schema: string, pub: CreatePublication) => CreatePublication` so the `statement.kind === "createPublication"` guard and silent no-op path vanish.)
   - **What it deletes & prevents**: Deletes `publishingLedger`, `ledgerPublished`, and the `statement.kind` guard. Makes an unpublished ledger in the live source publication—or a duplicate publication entry—impossible to produce silently.

6. **Derive `ledgerStatements` and `runnerStatements` from one AST record, fix the `fence` lock-mode collision, and simplify `bookkeepingTables` (`packages/engine/src/deploy/ledger/ledger.ts`: `runnerStatements`, `ledgerStatements`, `LedgerStatements`, `bookkeepingTables`, `ledgerObject`, `headObject`, `proofsObject`)**
   - **Why it matters**:
     - `runnerStatements(schema)` (fed to `deploy/locks/demand.ts` to compute migration lock counts) and `ledgerStatements(schema)` (executed by the apply runner) construct the same five SQL ASTs independently. Adding or modifying a runner statement in `ledgerStatements` without updating `runnerStatements` silently undercounts migration transaction locks.
     - The property name `fence` means opposite lock modes on the two exports: `ACCESS SHARE NOWAIT` on `LedgerStatements.fence`, and `ACCESS EXCLUSIVE` on `runnerStatements().fence` (which `LedgerStatements` calls `exclusive`). That violates closed vocabulary / one concept per name.
     - `BookkeepingTable` independently stores `{ name, table, object }` and forces three identical wrapper functions (`ledgerObject`, `headObject`, `proofsObject`), even though `object` is always `bookkeepingObject(table(schema), of)`.
   - **Concrete change**:
     ```ts
     const ledgerAst = (schema: string) => ({
     	recordFolder: insertFolder(schema),
     	redraftFolder: redraftUpdate(schema),
     	recordFile: insertFile(schema),
     	recordHead: recordHead(schema),
     	rows: ledgerRows(schema),
     	fence: ledgerLock(schema, "ACCESS SHARE", "nowait"),
     	exclusive: ledgerLock(schema, "ACCESS EXCLUSIVE", "wait"),
     	advise: provedSelect("oneRow", [targetAs(localSetting(adviceSettingName, 1), "c1")], [], undefined),
     	guard: provedSelect("oneRow", [targetAs(guardCall(schema), "c1")], [], undefined),
     	enter: enterQuery(schema)
     })

     export const runnerStatements = (
     	schema: string
     ): { readonly exclusive: LockTable; readonly rows: ReadonlyArray<SqlStatement> } => {
     	const ast = ledgerAst(schema)
     	return {
     		exclusive: ast.exclusive,
     		rows: [ast.recordFolder, ast.recordFile, ast.redraftFolder, ast.recordHead]
     	}
     }
     ```
     Emit `ledgerStatements(schema)` by mapping `emitted` over `ledgerAst(schema)`. Build `bookkeepingTables` through one helper:
     ```ts
     const bookkeepingTable = (
     	name: string,
     	table: (schema: string) => CreateTable,
     	of: string
     ): BookkeepingTable => ({
     	name,
     	table,
     	object: (schema) => bookkeepingObject(table(schema), of)
     })
     ```
   - **What it deletes & prevents**: Deletes duplicate AST construction between `ledgerStatements` and `runnerStatements`, the `fence` vs. `exclusive` naming collision, and `ledgerObject`, `headObject`, `proofsObject`. Prevents lock-demand accounting from silently drifting out of sync with the apply runner's actual statements.

7. **Brand digests/names and replace comment-only `$1..$N` statement contracts with typed parameter binders (`packages/engine/src/deploy/ledger/ledger.ts`: `LedgerStatements`, `ProofStatements`, `LedgerRow`, `RecordedFile`, `RecordedFolder`, `recordProofs`)**
   - **Why it matters**:
     - `LedgerRow` and `RecordedFolder` brand `source` and `target` as `SchemaFingerprint`, yet leave SHA-256 digests (`digest`, `meta`) and file/folder names (`folder`, `file`) as bare `string`, allowing silent swaps between `folder`, `file`, `meta`, and `digest` (violating SKILL.md Rule 4).
     - Every statement in `LedgerStatements` and `ProofStatements` is an unparameterized `EmittedSql` whose `$1..$N` positional contract exists only in JSDoc comments. Callers can swap `fence` with `exclusive`, swap `source` with `target`, swap `ordinal` with `files` in `recordHead`, swap `claims` with `advice` in `enter`, or pass unequal-length parallel arrays to `ProofStatements.record` (`$1`, `$2`, `$3` unnested in lockstep—PostgreSQL silently pads shorter arrays with `NULL` until a runtime `23502` crash).
   - **Concrete change**:
     - Mint nominal brands (in `#compiler/core/ids.ts`, alongside `SchemaFingerprint`): `FolderName`, `MigrationFileName`, `Sha256Hex`, and use them on ledger/proof row and folder types.
     - Type parameterized statements with a bound parameter encoder alongside `sql`:
       ```ts
       export interface ParameterizedSql<in Args> {
       	readonly sql: EmittedSql
       	readonly params: (args: Args) => ReadonlyArray<string | number | ReadonlyArray<string>>
       }

       export interface ProofRow {
       	readonly object: string
       	readonly ddl: Sha256Hex
       	readonly description: Sha256Hex
       }
       ```
       For example, `ProofStatements.record: ParameterizedSql<ReadonlyArray<ProofRow>>` transposes `rows` into `[objects, ddls, descriptions]` inside `params`, `LedgerStatements.recordHead` binds `{ folder: FolderName; target: SchemaFingerprint; ordinal: number; files: number }`, and `LedgerStatements.enter` binds `{ snapshot: SchemaFingerprint; role: string; claims: string; advice: string }`.
   - **What it deletes & prevents**: Deletes comment-only positional parameter contracts and caller-side manual SoA transposition for `ProofStatements.record`. Makes parameter arity errors, positional argument swaps, digest/name mixups, and mismatched parallel proof arrays compile errors.

8. **Enforce nonempty strings on `fileNameDomainDdl` to close the contract gap with `LedgerRow` (`packages/engine/src/deploy/ledger/ledger.ts`: `fileNameDomainDdl`, `LedgerRow`)**
   - **Why it matters**: `LedgerRow` relies on PostgreSQL constraints so "every text is nonempty and every integer at least zero as written, and read back without a check." While `ledgerTable` enforces `ordinal >= 0` and `files >= 0`, `fileNameDomainDdl` only declares `extent: "atMost", bytes: fileNameMaxBytes`, permitting empty string `""` in every `folder` and `file` column of `<ledger>` and `<ledger_head>`.
   - **Concrete change**: Add a lower-bound `octets` constraint (`extent: "atLeast", bytes: 1`, or the AST's nonempty domain constraint) to `fileNameDomainDdl`'s `constraints` array so PostgreSQL enforces `1 <= octet_length(VALUE) <= fileNameMaxBytes`.
   - **What it deletes & prevents**: Removes the contradiction between `LedgerRow`'s stated database guarantee and `__ledger_file_name`'s DDL, making empty folder or file names unrepresentable in PostgreSQL.
