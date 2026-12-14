import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type * as Result from "@bjornpagen/grizzle-text/base/result"
import type { PlanAdvice } from "#compiler/core/advice.ts"
import { catchRefusal, Refusal, unwrap } from "#compiler/core/canonical.ts"
import { movedClockSetting } from "#compiler/core/clock.ts"
import { type CompileError, malformedArtifact } from "#compiler/core/errors.ts"
import {
	dataStepRecheckName,
	formerInternalName,
	type Identity,
	identifierOf,
	identity,
	type InstallationKey,
	internalsPrefix,
	internalsSchema
} from "#compiler/core/identity.ts"
import type { IdentityKind } from "#compiler/core/ids.ts"
import type { SchemaFingerprint } from "#compiler/core/ids.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { compareNumbers, mapInput } from "#compiler/core/order.ts"
import {
	enterParameters,
	type ParameterName,
	parameters,
	type StatementParameters
} from "#compiler/core/parameters.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { fileNameMaxBytes } from "#compiler/deploy/ledger/layout.ts"
import {
	compareOrdinals,
	type FolderOrdinal,
	splitFolderName
} from "#compiler/deploy/ledger/ordinal.ts"
import type { Installed } from "#compiler/deploy/snapshot/objects.ts"
import type { PhysicalObject } from "#compiler/ir/products.ts"
import { revokedFromPublic } from "#compiler/physical/ddl/definer.ts"
import {
	digestType,
	fileNameType,
	headAdmits,
	type LedgerHeadColumn,
	ledgerFilesTableName,
	ledgerHeadColumns,
	ledgerHeadTableName,
	ledgerHeadType,
	ledgerHeadValueColumns,
	ledgerPublishedTables,
	ledgerRunColumn,
	ledgerRunTableName,
	ledgerTableName,
	proofsTableName,
	snapshotAdmission,
	snapshotRefusal
} from "#compiler/physical/ddl/ledger.ts"
import { claimsEntryName, sessionSealName } from "#compiler/physical/ddl/session.ts"
import { namedIdent, qualifiedIdent } from "#compiler/physical/obligations/graph.ts"
import type {
	Collation,
	ColumnDef,
	CreateDomain,
	CreateTable,
	Delete,
	EmittedSql,
	Expr,
	Grant,
	Insert,
	LockTable,
	ManifestStatement,
	ObjectName,
	PublishedTable,
	Select,
	SqlStatement,
	Target,
	Update,
	ManifestAlterTable,
	Revoke
} from "#compiler/sql/ast.ts"
import { lex, type Token } from "#compiler/sql/lexer.ts"
import { identityHooks, Transform } from "#compiler/sql/transform.ts"
import { installedTypes } from "#compiler/sql/type-schemas.ts"

import {
	arrays,
	asc,
	call,
	cast,
	col,
	cUtf8Collation,
	digestOfHex,
	eq,
	ge,
	gt,
	hexOfDigest,
	lit,
	objectName,
	param,
	provedSelect,
	qualifiedCall,
	subquery,
	table,
	tableCol,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { costChosen, emit, printedCatalog } from "#compiler/sql/emit.ts"
import { assignments, ungenerated } from "#compiler/sql/generation.ts"
import { emptyNameMap } from "#compiler/sql/naming.ts"
import { adviceSettingName } from "#compiler/sql/print.ts"
import { writtenSublink } from "#compiler/sql/written.ts"

const ledgerName = (schema: string): ObjectName => objectName(schema, ledgerTableName)

const filesName = (schema: string): ObjectName => objectName(schema, ledgerFilesTableName)

const proofsName = (schema: string): ObjectName => objectName(schema, proofsTableName)

const headName = (schema: string): ObjectName => objectName(schema, ledgerHeadTableName)

const runName = (schema: string): ObjectName => objectName(schema, ledgerRunTableName)

/** The graph identity in a snapshot manifest of the object `name` of `kind`, read off the name its statement creates it
 * by, as every created object's is (physical/obligations/created.ts createdIdents), so no bookkeeping object's identity
 * is spelled apart from what creates it. */
const objectIdent = (kind: "table" | "domain", name: ObjectName): string =>
	qualifiedIdent(kind, name.schema, name.name)

/** The graph identity of the logins' SELECT on the ledger of `schema` (ledgerPrivilegesObject). */
const ledgerPrivilegesIdent = (schema: string): string => {
	const name = ledgerName(schema)
	return namedIdent("privileges", `${name.schema}.${name.name}`)
}

/** The bytes a digest's text parameter $n spells (sql/build.ts digestOfHex). */
const digestParam = (n: number): Expr => digestOfHex(param(n, types.text))

/**
 * A statement's text with its parameters' binder (core/parameters.ts StatementParameters `bind`): the values a caller
 * sends it, $1 to $n, from a record of them by name.
 */
export interface BoundSql<P extends string> extends EmittedSql {
	readonly bind: <V>(values: { readonly [K in P]: V }) => ReadonlyArray<V>
}

/**
 * A statement's text whose parameters are arrays read in lockstep, one row per element, with their binder
 * (StatementParameters `bindRows`): the arrays a caller sends it, $1 to $n, each the values of its parameter of the
 * rows, in their order, so no two arrays it is sent differ in length.
 */
export interface RowsBoundSql<P extends string> extends EmittedSql {
	readonly bind: <V>(
		rows: ReadonlyArray<{ readonly [K in P]: V }>
	) => ReadonlyArray<ReadonlyArray<V>>
}

/**
 * The kind of a column of grizzle's bookkeeping tables: a text, in the ledger's collation; a folder's or a file's name,
 * of the ledger's file name domain (fileNameDomainDdl); an integer; or a SHA-256 digest, a snapshot's fingerprint or a
 * text's digest, stored as its 32 bytes under the installation's digest domain (core/identity.ts digestDomain,
 * physical/ddl/context.ts), written from the hex the shell holds it in and read back as that hex (sql/build.ts
 * digestOfHex, hexOfDigest). The digest domain is created in Setup among the installation's domains, and the
 * bookkeeping tables right after it (deploy/snapshot/build.ts targetState); their objects' statements name it, so the
 * manifest's edges hold them after it (physical/obligations/graph.ts namedEdges).
 */
type ColumnKind = "text" | "name" | "integer" | "digest"

/**
 * What a column of a kind is, read off its kind alone (columnKinds): its CREATE TABLE's column of `schema`, its value
 * as a read of the rows renders it, a text (`read`), a text a write's arrays hold read as the column's value
 * (`fromText`), and the parameter $n a write binds it by (`param`).
 */
interface KindOfColumn {
	readonly column: (schema: string, name: string) => ColumnDef
	readonly read: (value: Expr) => Expr
	readonly fromText: (text: Expr) => Expr
	readonly param: (n: number) => Expr
}

/**
 * A column of grizzle's bookkeeping tables as its CREATE TABLE makes it, written by grizzle alone and at default
 * compression (sql/ast.ts ColumnCompression): the bookkeeping is every installation's frame, which no migration
 * changes (deploy/diff/diff.ts refuses an installed ledger object that moved, a new installation), and each value it
 * holds is a short name, a count or a 32-byte digest, which no row of it moves out of line or compresses.
 */
const bookkeepingColumn = (
	name: string,
	type: TypeRef,
	collation: Collation | "default"
): ColumnDef => ({
	name,
	type,
	collation,
	compression: "default",
	generated: { kind: "plain" }
})

/** Each column kind (ColumnKind): what its CREATE TABLE, its reads and its writes make it, the one record of them. */
const columnKinds: { readonly [K in ColumnKind]: KindOfColumn } = {
	text: {
		column: (_, name) => bookkeepingColumn(name, types.text, cUtf8Collation),
		read: (value) => value,
		fromText: (text) => text,
		param: (n) => param(n, types.text)
	},
	name: {
		column: (schema, name) => bookkeepingColumn(name, fileNameType(schema), "default"),
		read: (value) => value,
		fromText: (text) => text,
		param: (n) => param(n, types.text)
	},
	integer: {
		column: (_, name) => bookkeepingColumn(name, types.integer, "default"),
		read: (value) => cast(value, types.text),
		fromText: (text) => cast(text, types.integer),
		param: (n) => param(n, types.integer)
	},
	digest: {
		column: (schema, name) => bookkeepingColumn(name, digestType(schema), "default"),
		read: hexOfDigest,
		fromText: digestOfHex,
		param: digestParam
	}
}

/**
 * A bookkeeping table's columns: in table order (`order`), and each one's kind (`kinds`), keyed by the column, so its
 * CREATE TABLE, its rows read and its every write are read off this one record, and no write lines its values up with
 * the columns by position.
 */
interface BookkeepingColumns<C extends string> {
	readonly order: NonEmptyReadonlyArray<C>
	readonly kinds: { readonly [K in C]: ColumnKind }
}

/** The CREATE TABLE columns of `columns` in `schema`, in table order. */
const columnDefs = <C extends string>(
	schema: string,
	columns: BookkeepingColumns<C>
): NonEmptyReadonlyArray<ColumnDef> =>
	mapNonEmpty(columns.order, (c) => columnKinds[columns.kinds[c]].column(schema, c))

/** A read of `columns` under `alias`, each as its text (KindOfColumn `read`), named c1 to cn in table order. */
const readColumns = <C extends string>(
	columns: BookkeepingColumns<C>,
	alias: string
): ReadonlyArray<Target> =>
	columns.order.map((c, i) =>
		targetAs(columnKinds[columns.kinds[c]].read(col(alias, c)), `c${i + 1}`)
	)

/** The row a write of `columns` inserts, each column's parameter (KindOfColumn `param`) numbered by the write's `p`. */
const parameterRow = <C extends string>(
	columns: BookkeepingColumns<C>,
	p: StatementParameters<C>
): NonEmptyReadonlyArray<Expr> =>
	mapNonEmpty(columns.order, (c) => columnKinds[columns.kinds[c]].param(p.number(c)))

/** The ledger's folders' columns (ledgerTable): the rows statement's `folders` columns c1 to c5. */
const ledgerFolderColumns = {
	order: ["folder", "source", "target", "files", "meta", "started"],
	kinds: {
		folder: "name",
		source: "digest",
		target: "digest",
		files: "integer",
		meta: "digest",
		started: "integer"
	}
} as const satisfies BookkeepingColumns<string>

/** The ledger's files' columns (filesTable): the rows statement's `files` columns c1 to c4. */
const ledgerFileColumns = {
	order: ["folder", "ordinal", "file", "digest"],
	kinds: { folder: "name", ordinal: "integer", file: "name", digest: "digest" }
} as const satisfies BookkeepingColumns<string>

/** The drift check's proofs' columns (proofsTable): the proof rows statement's columns c1 to c3. */
const proofColumns = {
	order: ["object", "ddl", "description"],
	kinds: { object: "text", ddl: "digest", description: "digest" }
} as const satisfies BookkeepingColumns<string>

/** The parameters of the proofs' write (ProofStatements `record`), their columns in table order, each an array. */
const proofParameters = parameters(proofColumns.order)

/** The ledger's file name domain of `schema` (fileNameDomainDdl), in the schema of the installation's types. */
const fileNameDomainName = (schema: string): ObjectName =>
	objectName(installedTypes(schema), identifierOf(identity.ledgerFileName()))

/**
 * The migrations ledger's file name domain in `schema` (core/identity.ts ledgerFileName): text of at most a file name's
 * bytes (deploy/ledger/layout.ts fileNameMaxBytes), compared in the ledger's collation, which every folder's and file's
 * name the ledger and its head record is typed by (ColumnKind `name`): each is one entry of a migration folder's
 * directory, which no file system grizzle writes to holds longer. Its CHECK states the bound as data (sql/ast.ts
 * DomainConstraint `octets`), so a row of the ledger or of its head is of a known width, within TOAST_TUPLE_THRESHOLD,
 * and the lock count of a migration reads off the tables' own types that the runner's rows store no value out of line
 * (deploy/locks/demand.ts Locks write). Created in Setup before the tables it types (fileNameDomainObject), PUBLIC
 * holding nothing on it (fileNameDomainRevoke).
 */
export const fileNameDomainDdl = (schema: string): CreateDomain => ({
	kind: "createDomain",
	name: fileNameDomainName(schema),
	base: types.text,
	collation: cUtf8Collation,
	constraints: [
		{
			kind: "octets",
			name: identifierOf(identity.domainCheck(identity.ledgerFileName())),
			extent: "atMost",
			bytes: fileNameMaxBytes
		}
	]
})

/** The migrations ledger `<schema>.<ledger>` (identity.ledger), its folders, one row each.
 *
 * Each declared schema keeps its own ledger in its own PostgreSQL schema, so two declared schemas in one database each
 * keep their own snapshot and ledger. The ledger is two grizzle-owned tables, its folders and its files (filesTable),
 * every column NOT NULL with a primary key, like every table:
 *
 *   CREATE DOMAIN "<schema>"."__ledger_file_name" AS text COLLATE pg_catalog.pg_c_utf8
 *     CONSTRAINT "check" CHECK (VALUE IS NOT DISTINCT FROM NULL OR (octet_length(VALUE) <= 255) IS TRUE)
 *   CREATE TABLE "<schema>"."<ledger>" (
 *     "folder" "<schema>"."__ledger_file_name" NOT NULL,     -- <ordinal>_<name>
 *     "source" "<schema>"."__sha256" NOT NULL,               -- the folder's source snapshot fingerprint
 *     "target" "<schema>"."__sha256" NOT NULL,               -- the folder's target snapshot fingerprint
 *     "files" integer NOT NULL,                               -- how many SQL files the folder holds
 *     "meta" "<schema>"."__sha256" NOT NULL,                 -- SHA-256 of the folder's meta.json
 *     CONSTRAINT "<ledger key>" PRIMARY KEY ("folder"),
 *     CONSTRAINT "<ledger check of files>" CHECK (("files" >= 0) IS TRUE)
 *   )
 *
 * Each name, a folder's or a file's, is of the ledger's file name domain (fileNameDomainDdl), at most a file name's
 * bytes, so no row of the ledger passes TOAST_TUPLE_THRESHOLD. Each digest, a snapshot's fingerprint or a text's, is its
 * 32 bytes under the installation's digest domain (ColumnKind `digest`).
 *
 * A folder's row is inserted, if absent, in the transaction of the folder's first file (ON CONFLICT DO NOTHING), or
 * alone for a folder with no file, such as an untouched custom migration, and a file's row in its files (filesTable)
 * inside that file's own transaction, after its statements, so a file is recorded exactly when its effects committed.
 * A no-transaction file runs each statement alone and its row is inserted in a transaction of its own once the last
 * statement succeeded, so a failure reruns the whole file, which only drafted statements make safe (decide.ts resumed). A folder is applied
 * once every one of its files has a row; the latest applied folder's target is the database's snapshot, and a folder
 * whose source is not that fingerprint fails before any statement runs.
 *
 * A folder's row records too how many of its files have started (`started`): every transaction that records a file
 * of it, or that enters a no-transaction file before its first statement runs, sets the row's target, its meta.json's
 * digest and `started` to the draft that runs that file, the file counted (enterFile). So `started` is the count of
 * recorded files, or one more while a no-transaction file's statements run alone, some of them committed and the file
 * unrecorded; and a partial folder resumed under a redraft takes the redraft's target and digest in the first
 * transaction of it that commits, the ledger's meta always the draft whose statements last ran. A row is never
 * deleted, and no other write updates one.
 *
 * The ledger is created by the first migration of its schema: the drafted Setup file creates the schema and the
 * ledger, so the first file's row can be recorded in the same transaction. Before that the database holds
 * the schema's empty snapshot (`emptySnapshot`). Its PUBLIC privileges are revoked at once, and every
 * login holds SELECT on its folders, granted in Publish beside its other grants: the privilege LOCK ... IN ACCESS SHARE
 * MODE needs, which the fence (see `snapshotGuardDdl`) takes as the login, before any role is entered. */
export const ledgerTable = (schema: string): CreateTable => ({
	kind: "createTable",
	persistence: "logged",
	table: ledgerName(schema),
	columns: columnDefs(schema, ledgerFolderColumns),
	primaryKey: {
		kind: "primaryKey",
		name: identifierOf(identity.ledgerKey()),
		columns: [{ column: "folder", withoutOverlaps: false }]
	},
	secondary: [
		{
			kind: "check",
			name: identifierOf(identity.ledgerCheck("files")),
			predicate: ge(tableCol("files"), lit.int(0n, types.integer))
		},
		{
			kind: "check",
			name: identifierOf(identity.ledgerCheck("started")),
			predicate: ge(tableCol("started"), lit.int(0n, types.integer))
		}
	]
})

/**
 * The migrations ledger's files `<schema>.<ledger files>` (identity.ledgerFiles), beside its folders (ledgerTable): one
 * row for each file of a folder that completed, every column NOT NULL with a primary key, like every table:
 *
 *   CREATE TABLE "<schema>"."<ledger files>" (
 *     "folder" "<schema>"."__ledger_file_name" NOT NULL,     -- the file's folder
 *     "ordinal" integer NOT NULL,                             -- NN of the file NN-<words>.sql
 *     "file" "<schema>"."__ledger_file_name" NOT NULL,       -- the file's name
 *     "digest" "<schema>"."__sha256" NOT NULL,               -- SHA-256 of the applied text
 *     CONSTRAINT "<ledger files key>" PRIMARY KEY ("folder", "ordinal"),
 *     CONSTRAINT "<ledger files check of ordinal>" CHECK (("ordinal" >= 1) IS TRUE)
 *   )
 *   ALTER TABLE "<schema>"."<ledger files>" ADD CONSTRAINT "<ledger files folder>"
 *     FOREIGN KEY ("folder") REFERENCES "<schema>"."<ledger>" ("folder")
 *
 * A file's ordinal is one a migration's layout names (deploy/render/folder.ts fileOrdinal), 1 to int4Max. Each row's
 * folder is a row of the ledger's folders, whose facts, its source, target and file count, no file's row repeats. Its
 * PUBLIC privileges are revoked at once; no login holds a privilege on it, since no Db reads it, and the fence takes the
 * folders' lock alone.
 */
const filesTable = (schema: string): CreateTable => ({
	kind: "createTable",
	persistence: "logged",
	table: filesName(schema),
	columns: columnDefs(schema, ledgerFileColumns),
	primaryKey: {
		kind: "primaryKey",
		name: identifierOf(identity.ledgerFilesKey()),
		columns: [
			{ column: "folder", withoutOverlaps: false },
			{ column: "ordinal", withoutOverlaps: false }
		]
	},
	secondary: [
		{
			kind: "check",
			name: identifierOf(identity.ledgerFilesCheck("ordinal")),
			predicate: ge(tableCol("ordinal"), lit.int(1n, types.integer))
		}
	]
})

/** The foreign key `name` of the table `of` of `schema`: its `folder` is a folder of the ledger (ledgerTable). */
const folderReference = (schema: string, of: ObjectName, name: string): ManifestAlterTable => ({
	kind: "alterTable",
	table: of,
	actions: [
		{
			kind: "addConstraint",
			constraint: {
				kind: "foreignKey",
				name,
				columns: [{ column: "folder", period: false }],
				references: ledgerName(schema),
				referencedColumns: [{ column: "folder", period: false }],
				deferrable: "NOT DEFERRABLE"
			},
			notValid: false
		}
	]
})

/** One of grizzle's bookkeeping tables, `create` with its foreign keys `references`, as an object of a snapshot manifest
 * (its identity the table it creates), in Setup, PUBLIC holding nothing on it, the enforcement of `of`. */
const bookkeepingObject = (
	create: CreateTable,
	references: ReadonlyArray<ManifestAlterTable>,
	of: string
): PhysicalObject<ManifestStatement> => ({
	kind: "ledger",
	ident: objectIdent("table", create.table),
	ddl: [
		create,
		...references,
		revokedFromPublic(["ALL"], { kind: "TABLE", names: [create.table] })
	],
	reasons: [{ kind: "enforcement", of }],
	state: "needed",
	phase: "setup"
})

/**
 * The ledger's file name domain as an object of a snapshot manifest (fileNameDomainDdl): a domain like every domain of
 * the installation, its one CREATE DOMAIN in Setup, among the bookkeeping objects right after the digest domain and
 * before the tables whose names it types (deploy/snapshot/build.ts targetState), and PUBLIC's privileges on it revoked
 * with the installation's (fileNameDomainRevoke).
 */
export const fileNameDomainObject = (schema: string): PhysicalObject<ManifestStatement> => {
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

/** PUBLIC holds nothing on the ledger's file name domain of `schema`: one of the manifest's PUBLIC revokes, which
 * revoke PUBLIC's privileges on every domain of the installation (physical/ddl/roles.ts publicRevokes). */
export const fileNameDomainRevoke = (schema: string): Revoke =>
	revokedFromPublic(["ALL"], { kind: "DOMAIN", names: [fileNameDomainName(schema)] })

/**
 * The drift check's proofs `<schema>.<proofs>` (identity.proofs), beside the ledger: one row for each object of the
 * installation PostgreSQL describes, as the last drift check of a migrate that found no drift left it (adapter/admission
 * drift.ts), every column NOT NULL with a primary key, like every table:
 *
 *   CREATE TABLE "<schema>"."<proofs>" (
 *     "object" text COLLATE pg_catalog.pg_c_utf8 NOT NULL,       -- the object's graph identity
 *     "ddl" "<schema>"."__sha256" NOT NULL,                     -- its proof digest (deploy/admission/proof.ts)
 *     "description" "<schema>"."__sha256" NOT NULL,             -- the digest of PostgreSQL's description of it
 *     CONSTRAINT "<proofs key>" PRIMARY KEY ("object")
 *   )
 *
 * Each digest is its 32 bytes under the installation's digest domain (ColumnKind `digest`), written from the hex the
 * drift check holds it in and read back as that hex.
 *
 * A row is a fact about the server, never about the installation's state: the description PostgreSQL gives the object
 * its proof digest names, which digests the object's recorded statements, what it depends on and everything else a
 * description is a function of. So a row is read apart from any snapshot, and one whose digest an installation no
 * longer has proves nothing of it. The drift check replays only the objects no row proves (one whose digest or live
 * description is not its row's) with what they depend on, and a migrate whose drift check found no drift replaces the
 * rows, in a transaction of its own under the apply lock, when they differ from the ones it read. No Db reads it, so
 * no login holds a privilege on it and no fence takes it, and the live source publishes nothing of it. Its PUBLIC
 * privileges are revoked at once.
 */
const proofsTable = (schema: string): CreateTable => ({
	kind: "createTable",
	persistence: "logged",
	table: proofsName(schema),
	columns: columnDefs(schema, proofColumns),
	primaryKey: {
		kind: "primaryKey",
		name: identifierOf(identity.proofsKey()),
		columns: [{ column: "object", withoutOverlaps: false }]
	},
	secondary: []
})

/** The manifest identity of the drift check's proofs of `schema` (bookkeepingObject). */
export const proofsIdent = (schema: string): string => objectIdent("table", proofsName(schema))

/** Each column of the ledger's head (physical/ddl/ledger.ts ledgerHeadColumns) as its CREATE TABLE makes it, of the
 * type the head's every reader reads it by (physical/ddl/ledger.ts ledgerHeadType). */
const headColumn = (schema: string, c: LedgerHeadColumn): ColumnDef =>
	bookkeepingColumn(c, ledgerHeadType(schema, c).own, "default")

/**
 * The ledger's head `<schema>.<ledger head>` (identity.ledgerHead), beside the ledger: the derived fact the snapshot
 * guard reads (physical/ddl/ledger.ts snapshotGuardDdl), the latest folder the ledger records, its target and whether
 * the ledger records every file of it, one row, every column NOT NULL with a primary key, like every table:
 *
 *   CREATE TABLE "<schema>"."<ledger head>" (
 *     "head" boolean NOT NULL,                               -- true, the one row
 *     "folder" "<schema>"."__ledger_file_name" NOT NULL,     -- the latest folder the ledger records
 *     "target" "<schema>"."__sha256" NOT NULL,               -- its target snapshot fingerprint
 *     "complete" boolean NOT NULL,                           -- whether every file of it is recorded
 *     CONSTRAINT "<head key>" PRIMARY KEY ("head"),
 *     CONSTRAINT "<head check>" CHECK (("head") IS TRUE)
 *   )
 *   ALTER TABLE "<schema>"."<ledger head>" ADD CONSTRAINT "<ledger head folder>"
 *     FOREIGN KEY ("folder") REFERENCES "<schema>"."<ledger>" ("folder")
 *
 * The apply runner writes it in every transaction that records a row of the ledger, a folder's or a file's
 * (recordHead): the folder that transaction records, its target, and whether the ledger then records every file of it,
 * so the head is the rule of the rows the transaction commits (ledgerState): only the latest folder can be partial,
 * since the runner records folders in name order and each whole before the next. So a Db's entry reads one row of one
 * page, whatever the ledger holds. Every Db transaction's entry reads it as the login (physical/ddl/ledger.ts
 * snapshotAdmission), so every login holds SELECT on it beside the ledger's (ledgerPrivilegesObject), and no fence
 * takes it; the live source publishes nothing of it, the ledger's own rows saying what a migration did. Its PUBLIC
 * privileges are revoked at once.
 */
export const headTable = (schema: string): CreateTable => ({
	kind: "createTable",
	persistence: "logged",
	table: headName(schema),
	columns: mapNonEmpty(ledgerHeadColumns, (c) => headColumn(schema, c)),
	primaryKey: {
		kind: "primaryKey",
		name: identifierOf(identity.ledgerHeadKey()),
		columns: [{ column: "head", withoutOverlaps: false }]
	},
	secondary: [
		{
			kind: "check",
			name: identifierOf(identity.ledgerHeadCheck()),
			predicate: tableCol("head")
		}
	]
})

/**
 * One of grizzle's bookkeeping tables: its table's name, in whatever schema the installation is, and its object of a
 * snapshot manifest in a schema (its CREATE TABLE with its key, its foreign keys and its PUBLIC revoke).
 */
export interface BookkeepingTable {
	readonly identity: Identity<IdentityKind>
	readonly name: string
	readonly object: (schema: string) => PhysicalObject<ManifestStatement>
}

/** The bookkeeping table named for `named`, `created` in a schema with its foreign keys `references` there, its object
 * theirs (bookkeepingObject), the enforcement of `of`. */
const bookkeepingTable = (
	named: Identity<IdentityKind>,
	created: (schema: string) => CreateTable,
	references: (schema: string) => ReadonlyArray<ManifestAlterTable>,
	of: string
): BookkeepingTable => ({
	identity: named,
	name: identifierOf(named),
	object: (schema) => bookkeepingObject(created(schema), references(schema), of)
})

/**
 * grizzle's bookkeeping tables, the deployment's own beside an installation's tables, which no schema declares and only
 * a migration makes: the migrations ledger's folders, its files and its head, each of the latter two's folder one of
 * the folders, and the drift check's proofs, each created in Setup right after the digest domain. The one roster of
 * them: the snapshot creates each (snapshot/build.ts targetState), and whatever reads an installation's catalog sets
 * each aside by it, so a bookkeeping table is one entry here. What the ledger alone is (every login reads its folders,
 * the live source publishes its folders and files) is the ledger's.
 */
export const bookkeepingTables: NonEmptyReadonlyArray<BookkeepingTable> = [
	bookkeepingTable(identity.ledger(), ledgerTable, () => [], "the migrations ledger"),
	bookkeepingTable(
		identity.ledgerFiles(),
		filesTable,
		(schema) => [
			folderReference(schema, filesName(schema), identifierOf(identity.ledgerFilesFolder()))
		],
		"the migrations ledger's files"
	),
	bookkeepingTable(
		identity.ledgerHead(),
		headTable,
		(schema) => [
			folderReference(schema, headName(schema), identifierOf(identity.ledgerHeadFolder()))
		],
		"the migrations ledger's head"
	),
	bookkeepingTable(identity.proofs(), proofsTable, () => [], "the drift check's proofs")
]

/** SELECT on the ledger and its head for every login's role, in Publish, the grantees in the order given (login name
 * order); none when no login is installed: the ledger's for the fence's lock, the head's for the read every Db
 * transaction's entry admits it by (physical/ddl/ledger.ts snapshotAdmission). */
export const ledgerPrivilegesObject = (
	schema: string,
	roles: ReadonlyArray<string>
): PhysicalObject<ManifestStatement> | undefined => {
	if (!isNonEmpty(roles)) {
		return undefined
	}
	const grant: Grant = {
		kind: "grant",
		privileges: ["SELECT"],
		on: { kind: "TABLE", names: [ledgerName(schema), headName(schema)] },
		to: mapNonEmpty(roles, (name) => ({ kind: "role", name }))
	}
	return {
		kind: "privileges",
		ident: ledgerPrivilegesIdent(schema),
		ddl: [grant],
		reasons: [
			{
				kind: "enforcement",
				of: "the fence's lock and the head's read every login's Db transactions take"
			}
		],
		state: "needed",
		phase: "publish"
	}
}

/**
 * The installation's live source's publication, read (deploy/snapshot/objects.ts installed): its one CREATE
 * PUBLICATION (physical/ddl/live.ts), with the ledger's folders and files (physical/ddl/ledger.ts
 * ledgerPublishedTables) among the tables it publishes, whole, after its footprint tables. Each file of a migration
 * inserts its row in its own transaction, and a folder of no file its folder's row in one, so the leader decodes every
 * migration applied and ends every watch as stale. Each table's primary key is its replica identity: migrate deletes
 * no row of either, and updates a folder's row only as a file of it starts or is recorded (enterFile), in the transaction of
 * a file whose row it inserts too, a change of the ledger the leader reads as a migration like any other.
 */
export const ledgerPublished = (
	schema: string,
	{ object, create }: Extract<Installed, { readonly kind: "publication" }>
): PhysicalObject<ManifestStatement> => ({
	...object,
	ddl: [
		{
			...create,
			tables: [
				...create.tables,
				...ledgerPublishedTables.map((name): PublishedTable => ({
					table: objectName(schema, name),
					columns: { kind: "whole" }
				}))
			]
		}
	]
})

const emitted = (statement: SqlStatement): EmittedSql => {
	return unwrap(emit(statement, emptyNameMap, costChosen))
}

/**
 * The statement that sets a migration transaction's lock_timeout to `millis` (at least 1: 0 would disable it), for the
 * transaction alone (set_config's is_local): every lock a statement after it waits for is refused 55P03 past it,
 * holding nothing the transaction did not hold already, so no transaction of the apply runner waits unbounded on any
 * lock while it holds the ledger's ACCESS EXCLUSIVE, which refuses every Db's fence meanwhile: a queued attempt's ledger
 * lock under the time its holders' logins bound (LedgerStatements `exclusiveQueued`), then, after the ledger's lock, every
 * statement of the transaction under the rest of the run's lock wait (adapter/migrate/apply.ts ledgerLockTexts).
 */
export const lockTimeoutStatement = (millis: number): EmittedSql =>
	emitted(
		provedSelect(
			"oneRow",
			[
				targetAs(
					call("set_config", [
						lit.text("lock_timeout", types.text),
						lit.text(`${Math.max(1, millis)}ms`, types.text),
						lit.bool(true)
					]),
					"c1"
				)
			],
			[],
			[]
		)
	)

/**
 * The probe of the table `held` an autovacuum worker holds, one transaction of the apply runner's own for the one
 * table, so it holds no other lock while it waits: the transaction's lock_timeout set to `timeoutMillis`, then the
 * table's SHARE UPDATE EXCLUSIVE, which waits. The mode is the worker's own and conflicts with itself, so the probe waits on the worker directly, and the
 * deadlock check PostgreSQL runs once the probe has waited deadlock_timeout cancels a worker that is not preventing
 * wraparound (storage/lmgr/proc.c ProcSleep, deadlock.c FindLockCycleRecurseMember); it conflicts with no read or write
 * (ACCESS SHARE, ROW EXCLUSIVE), so no Db transaction's fence is refused while it waits. Its end, granted or refused
 * past its timeout, holds nothing (adapter/migrate/apply.ts underLockWait).
 */
export const autovacuumProbe = (
	held: ObjectName,
	timeoutMillis: number
): ReadonlyArray<EmittedSql> => [
	emitted(
		provedSelect(
			"oneRow",
			[
				targetAs(
					call("set_config", [
						lit.text("lock_timeout", types.text),
						lit.text(`${timeoutMillis}ms`, types.text),
						lit.bool(true)
					]),
					"c1"
				)
			],
			[],
			[]
		)
	),
	emitted({ kind: "lockTable", tables: [held], mode: "SHARE UPDATE EXCLUSIVE", wait: "wait" })
]

/** The INSERT of one row of `columns` into `into`, its parameters `p` (parameterRow), `onConflict` its handling of a
 * key it repeats. */
const insertRow = <C extends string>(
	into: ObjectName,
	columns: BookkeepingColumns<C>,
	p: StatementParameters<C>,
	onConflict: Insert["onConflict"]
): Insert => ({
	kind: "insert",
	with: { kind: "none" },
	table: into,
	alias: { kind: "table" },
	columns: [...columns.order],
	source: { kind: "values", rows: [parameterRow(columns, p)] },
	onConflict,
	returning: []
})

/**
 * The statements the apply runner sends in a file's transaction besides the file's own (adapter/migrate/apply.ts
 * runFile), one record, `S` each: what the runner emits (LedgerStatements) and what the transaction's locks count
 * (runnerStatements) are read off its one construction (runnerAst), so neither names a statement the other does not.
 */
export interface RunnerStatements<S> {
	/** The lock a migration's transaction takes after its advice, before any statement of its file: the ledger's ACCESS
	 * EXCLUSIVE. */
	readonly exclusive: S
	/** INSERT the folder's row if absent, its parameters its columns (folderParameters): folder, source, target, files,
	 * and meta, the digest of its meta.json. */
	readonly recordFolder: S
	/** INSERT a file's row, its parameters its columns (fileParameters): folder, ordinal, file, and digest, the digest of
	 * the file. */
	readonly recordFile: S
	/**
	 * UPDATE the folder's row as the draft that runs a file of it leaves it, in every transaction that records a file or
	 * enters a no-transaction one (ledgerTable): its target, its meta, the digest of that draft's meta.json, and
	 * `started`, the files before the file and the file (enterParameters). Under the draft that started the folder the
	 * target and meta are the row's own; under a redraft (deploy/ledger/decide.ts) the first such transaction takes the
	 * redraft's.
	 */
	readonly enterFile: S
	/**
	 * The ledger's head as the transaction that records a row of the folder leaves it (headTable), its one row inserted
	 * or replaced: the folder, its target, complete where `recorded`, how many of the folder's files the ledger records
	 * once the transaction commits, is `files`, the folder's file count: none, of the folder's row alone, or the files
	 * before the one it records and that one, since the runner records a folder's files in their order
	 * (headParameters). Every transaction that records a row of the ledger runs it last.
	 */
	readonly recordHead: S
	/**
	 * The ledger's run as a compatible folder's transaction leaves it (physical/ddl/ledger.ts runDdl), before the head: the head's target
	 * added where the head is complete, which it is in the folder's first transaction alone, naming the folder before
	 * it, so the folder's source; every later one finds the head naming the folder, unfinished.
	 */
	readonly extendRun: S
	/** The ledger's run as a breaking folder's transaction leaves it (physical/ddl/ledger.ts runDdl), before the head: empty. */
	readonly resetRun: S
}

/** The parameters of a folder's row's write (LedgerStatements `recordFolder`), its columns in table order. */
const folderParameters = parameters(ledgerFolderColumns.order)

/** The parameters of a file's row's write (LedgerStatements `recordFile`), its columns in table order. */
const fileParameters = parameters(ledgerFileColumns.order)

/** The parameters of a file's entry in its folder's row (LedgerStatements `enterFile`), each a column of the folder's
 * row: the folder, the target and the digest of the meta.json of the draft that runs the file, and how many of the
 * folder's files have started with it. */
const enterFileParameters = parameters(["folder", "target", "meta", "started"])

/** The parameters of the ledger's head's write (LedgerStatements `recordHead`): the folder, its target, how many of its
 * files the ledger records once the transaction commits, and how many it holds. */
const headParameters = parameters(["folder", "target", "recorded", "files"])

/** The parameter of a file's transaction's advice (LedgerStatements `advise`). */
const adviceParameters = parameters(["advice"])

/** The statements the apply runner, admission and every Db transaction run against a schema's ledger: the runner's
 * (RunnerStatements), each a write with its parameters' binder (BoundSql), and the rest. */
export interface LedgerStatements extends RunnerStatements<EmittedSql> {
	readonly recordFolder: BoundSql<ParameterName<typeof folderParameters>>
	readonly recordFile: BoundSql<ParameterName<typeof fileParameters>>
	readonly enterFile: BoundSql<ParameterName<typeof enterFileParameters>>
	readonly recordHead: BoundSql<ParameterName<typeof headParameters>>
	/** Every folder's row as its columns in ledgerFolderColumns order, each as its text, by folder. */
	readonly folders: EmittedSql
	/** Every file's row as its columns in ledgerFileColumns order, each as its text, by folder and ordinal. */
	readonly files: EmittedSql
	/** The fence a Db transaction and admission take first (see `snapshotGuardDdl`): the ledger's ACCESS SHARE lock, NOWAIT. */
	readonly fence: EmittedSql
	/**
	 * A migration file's transaction's first statement: the plan advice its folder's meta.json records of the file
	 * (deploy/render/folder.ts RecordedStanding), its data steps' plans joined, local to the transaction, so each
	 * statement of the file is planned under it, as a Db transaction's prologue sets its own (`enter`).
	 */
	readonly advise: BoundSql<ParameterName<typeof adviceParameters>>
	/**
	 * A login session's seal, once, before its first transaction (physical/ddl/session.ts): one row, the session's secret,
	 * which every Db transaction on it enters its claims with.
	 */
	readonly seal: EmittedSql
	/**
	 * After a seal refused 42883, whether the installation is behind this layout (sealPlacedQuery): one row of one
	 * boolean.
	 */
	readonly sealPlaced: EmittedSql
	/**
	 * The ledger's ACCESS EXCLUSIVE taken in its queue, not NOWAIT: the one queued attempt of a migration whose ledger
	 * every holder holds for a served transaction (adapter/migrate/apply.ts underLockWait), under a lock_timeout set
	 * around it (lockTimeoutStatement). While it waits, every Db transaction's fence (ACCESS SHARE NOWAIT) behind it is
	 * refused, as Migrating.
	 */
	readonly exclusiveQueued: EmittedSql
	/** The ledger where these statements find it, which a lock holder's table is compared with (underLockWait). */
	readonly ledger: ObjectName
	/**
	 * The notification every transaction of the apply runner that may move the ledger's head sends (adapter/migrate/apply.ts
	 * fenceOf), on the installation's channel (headChannel), which PostgreSQL delivers at its COMMIT and never for one
	 * rolled back: what a head watch waits on (adapter/public/head.ts waitForHead), so no watcher polls.
	 */
	readonly notify: ReturnType<typeof printedCatalog>
	/** What a head watch sends (HeadStatements), over the ledger where these statements find it. */
	readonly head: HeadStatements
}

/**
 * A head watch's texts (served/forms.ts ServedHead; the shell's adapter/pool/head.ts): `listen`, the LISTEN on the
 * installation's channel (headChannel), sent once, before the watch's first check, so no head committed after a check
 * goes unheard; then each check, one read-only transaction: `bound`, its lock wait bounded by `$1` milliseconds, the
 * remaining time of the latest deadline it serves, and its transaction by nothing else (transaction_timeout off, local
 * to it: the login's role bounds every transaction by its SLA, which a lock wait of a caller's longer deadline would
 * pass, and PostgreSQL 19 disarms the timer a transaction armed when the setting turns 0 inside it, postgres.c
 * assign_transaction_timeout); `lock`, the ledger's ACCESS SHARE lock taken in its queue, not NOWAIT, so a check meets
 * the head only once every migration transaction holding or awaiting the ledger has ended; and `admission`, a Db's
 * admission at the fingerprint `$1` read alone (physical/ddl/ledger.ts snapshotAdmission), the one rule every Db
 * transaction's entry reads, so the watch's verdict is exactly the fence's: admitted, or the guard's refusal.
 */
export interface HeadStatements {
	readonly listen: ReturnType<typeof printedCatalog>
	readonly bound: EmittedSql
	readonly lock: EmittedSql
	readonly admission: EmittedSql
}

/** A head check's bound (HeadStatements `bound`): transaction_timeout off and lock_timeout `$1`, each local. */
const boundQuery = (): Select =>
	provedSelect(
		"oneRow",
		[
			targetAs(
				call("set_config", [
					lit.text("transaction_timeout", types.text),
					lit.text("0", types.text),
					lit.bool(true)
				]),
				"c1"
			),
			targetAs(localSetting("lock_timeout", 1), "c2")
		],
		[],
		[]
	)

/**
 * The installation's channel of its ledger's head: the name of its internals schema, an identifier no longer than
 * NAMEDATALEN allows, one in the database per installation, which a LISTEN and pg_notify take as it is. No catalog
 * object stands under it, so a former layout's runner, the crossing's, notifies on the channel its target's watchers
 * listen on.
 */
export const headChannel = (internals: string): string => internals

/** A Db's admission at the fingerprint `$1`, read alone (HeadStatements `admission`). */
const admissionQuery = (schema: string): Select =>
	provedSelect("oneRow", [targetAs(snapshotAdmission(schema, param(1, types.text)), "c1")], [], [])

const ledgerLock = (
	schema: string,
	mode: LockTable["mode"],
	wait: LockTable["wait"]
): LockTable => ({
	kind: "lockTable",
	tables: [ledgerName(schema)],
	mode,
	wait
})

/** The folder's row as a file of it enters (LedgerStatements.enterFile), each parameter its column's of the folder's
 * row (KindOfColumn `param`), numbered by enterFileParameters. */
const enterUpdate = (schema: string): Update => {
	const ledger = ledgerTableName
	const value = (c: ParameterName<typeof enterFileParameters>): Expr =>
		columnKinds[ledgerFolderColumns.kinds[c]].param(enterFileParameters.number(c))
	return {
		kind: "update",
		with: { kind: "none" },
		table: ledgerName(schema),
		alias: ledger,
		/** The ledger's folders generate no column (ledgerTable). */
		set: assignments(ungenerated, ledger, [
			{ column: "target", value: value("target") },
			{ column: "meta", value: value("meta") },
			{ column: "started", value: value("started") }
		]),
		from: [],
		where: [eq(col(ledger, "folder"), value("folder"))],
		returning: [],
		region: { kind: "rows", of: "the ledger's row of the folder $1" }
	}
}

/** The parameter `name` of the ledger's head's write (headParameters). */
const headParam = headParameters.number

/** Each column of the ledger's head as the transaction recording a row of the folder writes it (recordHead). */
const headValues: { readonly [C in LedgerHeadColumn]: Expr } = {
	head: lit.bool(true),
	folder: param(headParam("folder"), types.text),
	target: digestParam(headParam("target")),
	complete: eq(
		param(headParam("recorded"), types.integer),
		param(headParam("files"), types.integer)
	)
}

/** The ledger's head's one row inserted or replaced (LedgerStatements.recordHead), every column past its key
 * (physical/ddl/ledger.ts ledgerHeadValueColumns) replaced. */
const recordHead = (schema: string): Insert => {
	const head = ledgerHeadTableName
	const excluded = (column: string): Expr => ({ kind: "excluded", column })
	return {
		kind: "insert",
		with: { kind: "none" },
		table: headName(schema),
		alias: { kind: "as", name: head },
		columns: [...ledgerHeadColumns],
		source: { kind: "values", rows: [mapNonEmpty(ledgerHeadColumns, (c) => headValues[c])] },
		onConflict: {
			kind: "columns",
			columns: ["head"],
			action: {
				kind: "doUpdate",
				set: assignments(
					ungenerated,
					head,
					mapNonEmpty(ledgerHeadValueColumns, (column) => ({ column, value: excluded(column) }))
				),
				where: [],
				region: { kind: "rows", of: "the ledger's head" }
			}
		},
		returning: []
	}
}

/** The ledger's run extended by the head's target where the head is complete (LedgerStatements.extendRun), a target it
 * holds already kept:
 *
 *   INSERT INTO "<schema>"."<ledger run>" ("__target")
 *     SELECT h."target" FROM "<schema>"."<ledger head>" AS h WHERE h."complete"
 *     ON CONFLICT ("__target") DO NOTHING
 */
const extendRun = (schema: string): Insert => {
	const head = ledgerHeadTableName
	return {
		kind: "insert",
		with: { kind: "none" },
		table: runName(schema),
		alias: { kind: "table" },
		columns: [ledgerRunColumn],
		source: {
			kind: "query",
			query: provedSelect(
				"keyed",
				[targetAs(col(head, "target"), ledgerRunColumn)],
				[table(schema, ledgerHeadTableName, head)],
				[col(head, "complete")]
			)
		},
		onConflict: {
			kind: "columns",
			columns: [ledgerRunColumn],
			action: { kind: "doNothing" }
		},
		returning: []
	}
}

/** Every row of the ledger's run deleted (LedgerStatements.resetRun). */
const resetRun = (schema: string): Delete => ({
	kind: "delete",
	with: { kind: "none" },
	table: runName(schema),
	alias: ledgerRunTableName,
	using: [],
	where: [],
	returning: []
})

/** The runner's statements of `schema` (RunnerStatements): the ledger's ACCESS EXCLUSIVE, NOWAIT, so a transaction of
 * the runner never waits in the ledger's queue, where every Db transaction's fence behind it is refused (the apply runner
 * tries it again within its lock wait, adapter/migrate/apply.ts underLockWait); then the folder's and the file's rows,
 * the folder's row as the file enters (enterFile), and the ledger's head. */
const runnerAst = (schema: string): RunnerStatements<SqlStatement> => ({
	exclusive: ledgerLock(schema, "ACCESS EXCLUSIVE", "nowait"),
	recordFolder: insertRow(ledgerName(schema), ledgerFolderColumns, folderParameters, {
		kind: "columns",
		columns: ["folder"],
		action: { kind: "doNothing" }
	}),
	recordFile: insertRow(filesName(schema), ledgerFileColumns, fileParameters, { kind: "none" }),
	enterFile: enterUpdate(schema),
	recordHead: recordHead(schema),
	extendRun: extendRun(schema),
	resetRun: resetRun(schema)
})

/**
 * A row the apply runner records in a file's transaction (adapter/migrate/apply.ts runFile): the folder's, in the
 * transaction of the first file of a folder the ledger holds no row of, or in one of its own before a no-transaction
 * file's statements run alone; the folder's as the file enters it (enterFile), in every one that records the file or
 * enters it; the file's; the ledger's run, extended or emptied by the folder's step (deploy/ledger/compat.ts), and the
 * ledger's head, in every one that records a row, the run before the head, which it reads as it stood.
 */
export type RunnerRow = "folder" | "entry" | "file" | "run" | "head"

/** Every row the apply runner may record in a file's transaction (RunnerRow), in the order its locks are counted. */
export const runnerRows: ReadonlyArray<RunnerRow> = ["folder", "entry", "file", "run", "head"]

/** The runner's statements as the transaction's locks count them (deploy/locks/demand.ts): the ledger's ACCESS
 * EXCLUSIVE first, then each row it records, by its row (RunnerRow, runnerAst). */
export const runnerStatements = (
	schema: string
): {
	readonly exclusive: SqlStatement
	readonly rows: { readonly [R in RunnerRow]: SqlStatement }
} => {
	const runner = runnerAst(schema)
	return {
		exclusive: runner.exclusive,
		rows: {
			folder: runner.recordFolder,
			entry: runner.enterFile,
			file: runner.recordFile,
			/** The run's extension, whose locks hold its emptying's: both write the run's table and its key, the planner
			 * locking a target's indexes as its executor does, and the extension reads the head's besides. */
			run: runner.extendRun,
			head: runner.recordHead
		}
	}
}

/** `statement` emitted, with the binder of its parameters `p` (BoundSql). */
const bound = <P extends string>(
	statement: SqlStatement,
	p: StatementParameters<P>
): BoundSql<P> => ({
	...emitted(statement),
	bind: p.bind
})

/** The runner's statements emitted (RunnerStatements), each like every other text, each write with its parameters'
 * binder. */
const runnerEmitted = (
	r: RunnerStatements<SqlStatement>
): Pick<LedgerStatements, keyof RunnerStatements<SqlStatement>> => ({
	exclusive: emitted(r.exclusive),
	recordFolder: bound(r.recordFolder, folderParameters),
	recordFile: bound(r.recordFile, fileParameters),
	enterFile: bound(r.enterFile, enterFileParameters),
	recordHead: bound(r.recordHead, headParameters),
	extendRun: emitted(r.extendRun),
	resetRun: emitted(r.resetRun)
})

/** Every row of `columns` of the table `name`, each column as its text, c1 to cn in table order, by `by`. */
const rowsRead = <C extends string>(
	name: ObjectName,
	columns: BookkeepingColumns<C>,
	by: NonEmptyReadonlyArray<C>
): Select => {
	const alias = name.name
	return {
		...provedSelect(
			"keyed",
			readColumns(columns, alias),
			[table(name.schema, name.name, alias)],
			[]
		),
		orderBy: by.map((c) => asc(col(alias, c)))
	}
}

/** Every row of the proofs deleted. */
const clearProofs = (schema: string): Delete => ({
	kind: "delete",
	with: { kind: "none" },
	table: proofsName(schema),
	alias: proofsTableName,
	using: [],
	where: [],
	returning: []
})

/** The proofs' rows inserted from three text arrays, $1 to $3 in proofColumns order (proofParameters), read in
 * lockstep, each element read as its column's value (KindOfColumn `fromText`). */
const recordProofs = (schema: string): Insert => {
	const a1 = "a1"
	const source = arrays(
		{
			kind: "columns",
			columns: mapNonEmpty(proofColumns.order, (name) => ({
				definition: { name, type: types.text, collation: cUtf8Collation },
				array: { placeholder: "value", number: proofParameters.number(name) },
				check: { kind: "base" }
			})),
			ordinal: undefined
		},
		a1
	)
	return {
		kind: "insert",
		with: { kind: "none" },
		table: proofsName(schema),
		alias: { kind: "table" },
		columns: [...proofColumns.order],
		source: {
			kind: "query",
			query: provedSelect(
				"input",
				proofColumns.order.map((c) =>
					targetAs(columnKinds[proofColumns.kinds[c]].fromText(col(a1, c)), c)
				),
				[source],
				[]
			)
		},
		onConflict: { kind: "none" },
		returning: []
	}
}

/** A setting local to the transaction, `set_config('<name>', $n, true)`. */
const localSetting = (name: string, index: number): Expr =>
	call("set_config", [lit.text(name, types.text), param(index, types.text), lit.bool(true)])

/** The call of `schema`'s session function `name` with `args`, as the login runs it. */
const sessionCall = (schema: string, name: string, args: ReadonlyArray<Expr>): Expr =>
	qualifiedCall({ kind: "qualified", schema, name, volatility: "VOLATILE" }, args)

/** A login session's seal of `schema` (LedgerStatements `seal`, physical/ddl/session.ts): its one call, as the login. */
export const sealQuery = (schema: string): Select =>
	provedSelect("oneRow", [targetAs(sessionCall(schema, sessionSealName, []), "c1")], [], [])

/**
 * What a seal refused 42883 (no seal under this layout's name in a schema that stands) reads of `schema`, the internals
 * schema, by the login (LedgerStatements `sealPlaced`): one row, true where a seal stands there under a former layout's
 * name (formerInternalName), an installation not yet migrated to this layout, or under this layout's own, placed by a
 * crossing committed since the refusal; false where neither does, an installation migrated past the layout this
 * statement was compiled for. Each is a lookup of a regprocedure by its quoted signature, which reads the catalog alone
 * and refuses nothing (to_regprocedure).
 */
const sealPlacedQuery = (schema: string): Select => {
	const sealOf = (name: string): Expr =>
		call("to_regprocedure", [lit.text(`${quoteIdent(schema)}.${quoteIdent(name)}()`, types.text)])
	return provedSelect(
		"oneRow",
		[
			targetAs(
				gt(
					call("num_nonnulls", [
						sealOf(formerInternalName(sessionSealName)),
						sealOf(sessionSealName)
					]),
					lit.int(0, types.integer)
				),
				"c1"
			)
		],
		[],
		[]
	)
}

/** The fence over the ledger of `schema` (LedgerStatements `fence`): the ledger's ACCESS SHARE lock, NOWAIT, the first
 * statement of every Db transaction, as the login. */
export const fenceQuery = (schema: string): LockTable =>
	ledgerLock(schema, "ACCESS SHARE", "nowait")

/**
 * The plan advice a Db transaction's prologue sets, under each PlanAdvice of its installation: under `pinned`, the
 * transaction's, local to it, its parameter numbered by enterParameters; under `absent`, none, the database having no
 * pg_plan_advice whose setting it would be.
 */
const enteredAdvice: { readonly [M in PlanAdvice]: ReadonlyArray<Target> } = {
	pinned: [
		targetAs(localSetting(adviceSettingName, enterParameters.pinned.number("advice")), "c4")
	],
	absent: []
}

/**
 * The claims a Db transaction enters for its own statements, its parameters `claimSettings` and `claimArrays`, each
 * numbered by `numberOf`, read in lockstep (enterParameters): each field's setting (core/parameters.ts claimSetting) set local to the
 * transaction to its claims' array's text, as the login, every field of every context the Db's role declares, `{}`
 * where it holds no fact of the field's context, so every statement it sends reads its contexts as the claims it
 * entered (ir/physical.ts ClaimsReading `entered`). count reads every row, so each setting is set once.
 */
const enteredClaims = (numberOf: (name: "claimSettings" | "claimArrays") => number): Expr => {
	const alias = "a1"
	const settings = "c1"
	const values = "c2"
	return subquery(writtenSublink, () =>
		provedSelect(
			"oneRow",
			[
				targetAs(
					call("count", [
						call("set_config", [col(alias, settings), col(alias, values), lit.bool(true)])
					]),
					"c1"
				)
			],
			[
				arrays(
					{
						kind: "columns",
						columns: [
							{
								definition: { name: settings, type: types.text, collation: cUtf8Collation },
								array: { placeholder: "value", number: numberOf("claimSettings") },
								check: { kind: "base" }
							},
							{
								definition: { name: values, type: types.text, collation: cUtf8Collation },
								array: { placeholder: "value", number: numberOf("claimArrays") },
								check: { kind: "base" }
							}
						],
						ordinal: undefined
					},
					alias
				)
			],
			[]
		)
	)
}

/**
 * A Db transaction's prologue statement over the ledger of `schema` (enterStatement): the guard's call, the
 * claims' entry under the session's secret (physical/ddl/session.ts), both as the login, then the role, under an
 * installation whose advice is `pinned` (enteredAdvice), the plan advice (sql/print.ts adviceSettingName), and the
 * instant a moved Db's call states (core/clock.ts movedClockSetting), each local to the transaction, and the claims the
 * Db's own statements read (enteredClaims), its parameters numbered by enterParameters of its PlanAdvice.
 * PostgreSQL evaluates a target list in its order, so the entry runs before the role is taken on, as the login, which
 * alone holds EXECUTE on it. The advice is the transaction's, every statement and unit it may send joined
 * (sql/advice.ts transactionAdvice), set by every transaction before its first statement, so each plan and replan of
 * each of them, a prepared statement's cached for the session included, is made under it in whichever transaction
 * PostgreSQL makes it.
 */
const enterOf = (
	schema: string,
	planAdvice: PlanAdvice,
	admission: (fingerprint: Expr) => Expr
): Select => {
	const entered = enterParameters[planAdvice]
	return provedSelect(
		"oneRow",
		[
			targetAs(admission(param(entered.number("snapshot"), types.text)), "c1"),
			targetAs(
				sessionCall(schema, claimsEntryName, [
					param(entered.number("secret"), types.uuid),
					param(entered.number("claims"), types.text)
				]),
				"c2"
			),
			targetAs(localSetting("role", entered.number("role")), "c3"),
			...enteredAdvice[planAdvice],
			targetAs(localSetting(movedClockSetting, entered.number("clock")), "c5"),
			targetAs(enteredClaims(entered.number), "c6")
		],
		[],
		[]
	)
}

/** A Db transaction's prologue statement over the ledger of `schema` under `planAdvice` (enterOf), admitting the
 * transaction by the head's read, or refusing it by the guard (physical/ddl/ledger.ts snapshotAdmission). */
export const enterQuery = (schema: string, planAdvice: PlanAdvice): Select =>
	enterOf(schema, planAdvice, (fingerprint) => snapshotAdmission(schema, fingerprint))

/**
 * The prologue's entry as the planned bound walks it (program/planned.ts PlannedSession `prologue`), the statement an
 * admitted transaction runs apart from the refusal only a refused one runs: `admitted`, the entry whose admission is
 * the head's read alone (enterOf, headAdmits), which reaches exactly the routines and relations an admitted
 * transaction's entry runs, the guard none of them; and `refusal`, the guard's call (snapshotRefusal), whose queries
 * a refused call runs before the guard's RAISE ends it.
 */
export const plannedEntry = (
	schema: string,
	planAdvice: PlanAdvice
): { readonly admitted: Select; readonly refusal: Select } => ({
	admitted: enterOf(schema, planAdvice, (fingerprint) => headAdmits(schema, fingerprint)),
	refusal: provedSelect(
		"oneRow",
		[
			targetAs(
				snapshotRefusal(schema, param(enterParameters[planAdvice].number("snapshot"), types.text)),
				"c1"
			)
		],
		[],
		[]
	)
})

/**
 * The prologue statement of a Db transaction over the ledger of `schema` (enterQuery), emitted, under the PlanAdvice
 * of its installation: what generate serves its logins (served/forms.ts ServedPrologue `enter`).
 */
export const enterStatement = (
	schema: string,
	planAdvice: PlanAdvice
): Result.Result<EmittedSql, CompileError> =>
	catchRefusal(() => emitted(enterQuery(schema, planAdvice)))

/**
 * The statements over the ledger of the internals schema `schema` (LedgerStatements), each statement read by `at` before
 * it is emitted: as it stands, this grizzle's (ledgerStatements), or where a former layout holds the ledger
 * (formerLedgerStatements).
 */
const ledgerStatementsAt = (
	schema: string,
	at: <S extends SqlStatement>(statement: S) => S
): LedgerStatements => {
	const runner = runnerAst(schema)
	const queued = at(ledgerLock(schema, "ACCESS EXCLUSIVE", "wait"))
	return {
		...runnerEmitted({
			exclusive: at(runner.exclusive),
			recordFolder: at(runner.recordFolder),
			recordFile: at(runner.recordFile),
			enterFile: at(runner.enterFile),
			recordHead: at(runner.recordHead),
			extendRun: at(runner.extendRun),
			resetRun: at(runner.resetRun)
		}),
		folders: emitted(at(rowsRead(ledgerName(schema), ledgerFolderColumns, ["folder"]))),
		files: emitted(at(rowsRead(filesName(schema), ledgerFileColumns, ["folder", "ordinal"]))),
		fence: emitted(at(fenceQuery(schema))),
		advise: bound(
			provedSelect(
				"oneRow",
				[targetAs(localSetting(adviceSettingName, adviceParameters.number("advice")), "c1")],
				[],
				[]
			),
			adviceParameters
		),
		seal: emitted(at(sealQuery(schema))),
		sealPlaced: emitted(at(sealPlacedQuery(schema))),
		exclusiveQueued: emitted(queued),
		ledger: queued.tables[0],
		notify: printedCatalog({ kind: "notify", channel: headChannel(schema) }),
		head: {
			listen: printedCatalog({ kind: "listen", channel: headChannel(schema) }),
			bound: emitted(boundQuery()),
			lock: emitted(at(ledgerLock(schema, "ACCESS SHARE", "wait"))),
			admission: emitted(at(admissionQuery(schema)))
		}
	}
}

/** The statements the apply runner, admission and every Db transaction run against a schema's ledger (LedgerStatements),
 * emitted like every other text. */
export const ledgerStatements = (schema: string): Result.Result<LedgerStatements, CompileError> =>
	catchRefusal(() => ledgerStatementsAt(schema, (statement) => statement))

/**
 * Where a former layout holds the ledger of an installation, which only the crossing that carries it into this grizzle's
 * reads (deploy/diff/relocate.ts, adapter/migrate/apply.ts LedgerAt): `rooted`, in its root's schema itself, where a
 * grizzle before the internals schema laid it; `prefixed`, in the internals schema under the lead every name grizzle
 * derived took before the internals schema's own spelling dropped it (core/identity.ts formerInternalName).
 */
export type FormerLedger = "rooted" | "prefixed"

/**
 * The name an object of the internals schema named `name` by this grizzle holds where the installation's ledger stands
 * at `place` (LedgerPlace): `name` in the internals schema; where a former layout laid it, that layout's, under the lead
 * every name grizzle derived then took (formerInternalName). So a folder drafted at a former layout and applied or
 * checked there, a fresh installation's replay of it included, reads the names its own statements spell.
 */
export const internalNameAt = (place: LedgerPlace, name: string): string =>
	place === "internals" ? name : formerInternalName(name)

/** The name of a data step's re-check (identity.dataStepRecheck) where the ledger stands at `place` (internalNameAt). */
export const recheckNameAt = (place: LedgerPlace): string =>
	internalNameAt(place, dataStepRecheckName)

/**
 * The statements over the ledger of the installation rooted at `root` where the former layout `former` holds it
 * (FormerLedger): this grizzle's statements over its internals schema, every object of that schema named as the former
 * layout named it, in its root's schema or the internals schema, under the lead. The one reader of a former layout's
 * names: what the crossing's survey reads and fences, and what a folder before the crossing records into.
 */
export const formerLedgerStatements = (
	key: InstallationKey,
	root: string,
	former: FormerLedger
): Result.Result<LedgerStatements, CompileError> =>
	catchRefusal(() => {
		const internals = internalsSchema(key)
		const schema = formerLedgerSchema(root, former)
		const formerOf = (q: ObjectName): ObjectName =>
			q.schema === internals ? { schema, name: formerInternalName(q.name) } : q
		const t = new Transform({
			...identityHooks,
			objectName: (q) => formerOf(q),
			typeRef: (r) =>
				r.kind === "named" && r.schema === internals
					? { ...r, schema: installedTypes(schema), name: formerInternalName(r.name) }
					: r,
			functionRef: (f) =>
				f.schema === internals ? { ...f, schema, name: formerInternalName(f.name) } : f
		})
		return ledgerStatementsAt(internals, (statement) => t.statement(statement))
	})

/**
 * The schema a former layout `former` laid the ledger of the installation rooted at `root` in, the root's schema as that
 * layout installed it: the schema itself (`rooted`), or the internals schema that layout named after it (`prefixed`).
 */
const formerLedgerSchema = (root: string, former: FormerLedger): string =>
	former === "rooted" ? root : `${internalsPrefix}${root}`

/** The name a former layout `former` gives the ledger of the installation rooted at `root` (formerLedgerStatements): the
 * one name the crossing's survey reads whether it stands (adapter/migrate/ledger.ts formerLedgerRead). */
export const formerLedgerName = (root: string, former: FormerLedger): ObjectName => ({
	schema: formerLedgerSchema(root, former),
	name: formerInternalName(ledgerTableName)
})

/** The name a former layout `former` gives the ledger's run of the installation rooted at `root`. */
export const formerRunName = (root: string, former: FormerLedger): ObjectName => ({
	schema: formerLedgerSchema(root, former),
	name: formerInternalName(ledgerRunTableName)
})

/** The statements the drift check reads and migrate writes the drift check's proofs by (proofsTable), emitted like every
 * other text; no Db and no admission runs one. */
export interface ProofStatements {
	/** Every row as its three columns in proofColumns order, by object. */
	readonly rows: EmittedSql
	/** DELETE every row, which `record` then writes afresh. */
	readonly clear: EmittedSql
	/**
	 * INSERT the rows: their objects, their proof digests and their descriptions' digests, three text arrays read in
	 * lockstep, one row per element, each the values of its column of the rows (proofParameters).
	 */
	readonly record: RowsBoundSql<ParameterName<typeof proofParameters>>
}

/** The statements of `schema`'s proofs. */
export const proofStatements = (schema: string): Result.Result<ProofStatements, CompileError> =>
	catchRefusal(() => ({
		rows: emitted(rowsRead(proofsName(schema), proofColumns, ["object"])),
		clear: emitted(clearProofs(schema)),
		record: { ...emitted(recordProofs(schema)), bind: proofParameters.bindRows }
	}))

/** A folder's row of the ledger, as the shell converts the rows statement's `folders` row: the ledger is grizzle's own
 * table, written only by the apply runner's records, so every text is nonempty and every integer at least zero as
 * written, and read back without a check. */
export interface LedgerFolderRow {
	readonly folder: string
	readonly source: SchemaFingerprint
	readonly target: SchemaFingerprint
	readonly files: number
	readonly meta: string
	readonly started: number
}

/** A file's row of the ledger, as the shell converts the rows statement's `files` row, read back without a check as a
 * folder's row is (LedgerFolderRow): the SQL file of its ordinal that completed, and the digest of the text that ran. */
export interface LedgerFileRow {
	readonly folder: string
	readonly ordinal: number
	readonly file: string
	readonly digest: string
}

/** A recorded file: the SQL file of its ordinal that completed, and the digest of the text that ran. */
interface RecordedFile {
	readonly ordinal: number
	readonly file: string
	readonly digest: string
}

/** What the ledger records of a folder, complete or partial: its name and the ordinal it starts with, its fingerprints,
 * the digest of its meta.json, and its files that completed by ordinal, what an apply compares the folder's texts with,
 * so an applied file edited afterwards is refused. */
interface FolderFacts {
	readonly folder: string
	readonly ordinal: FolderOrdinal
	readonly source: SchemaFingerprint
	readonly target: SchemaFingerprint
	readonly meta: string
	readonly completed: ReadonlyArray<RecordedFile>
}

/** A folder every file of which completed (FolderFacts). */
export interface CompleteFolder extends FolderFacts {
	readonly kind: "complete"
}

/** The folder a failed apply left with fewer of its files completed than it holds, `files` (FolderFacts): the one a
 * rerun resumes, and where it stopped (`stopped`): between two files, every file that started recorded; or within the
 * file after the last recorded, a no-transaction file whose statements ran alone and some of them may have committed
 * (ledgerTable `started`), under the draft the ledger's meta names. */
export interface PartialFolder extends FolderFacts {
	readonly kind: "partial"
	readonly files: number
	readonly stopped: "betweenFiles" | "withinFile"
}

/** The ledger as an apply reads it: the folders every file of which completed, in ordinal order, and the latest one's
 * target, or the schema's empty snapshot when none did; and, `partial`, the one folder a failed apply left with some
 * files completed and some not, which sorts after every complete one. */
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

/** A folder's row with the ordinal its name starts with (ordinal.ts splitFolderName), refused where its name holds no
 * ordinal: the runner records only names a chain's read parsed, so another is damage no apply leaves behind. */
const parsedRow = (
	row: LedgerFolderRow
): { readonly row: LedgerFolderRow; readonly ordinal: FolderOrdinal } => {
	const parsed = splitFolderName(row.folder)
	if (parsed === undefined) {
		throw new Refusal(malformedArtifact("ledger", [row.folder], "a migration folder's name"))
	}
	return { row, ordinal: parsed.ordinal }
}

/** The ledger's state from its folders' and its files' rows: which folders completed, the database's latest target,
 * and the partial folder if any, the folders in their ordinals' order (ordinal.ts compareOrdinals). The tables'
 * keys hold one row of each folder and of each file of it, its files' foreign key a row of each file's folder. A row
 * whose name is no folder's, a folder whose source is not the target of the complete folder before it (the
 * empty snapshot's for the first), one that records more files than it holds, or a partial folder that another folder
 * follows, is damage no apply leaves behind, refused as MalformedArtifact. */
export const ledgerState = (
	folders: ReadonlyArray<LedgerFolderRow>,
	files: ReadonlyArray<LedgerFileRow>,
	empty: SchemaFingerprint
): Result.Result<LedgerState, CompileError> =>
	catchRefusal(() => {
		const filesOf = Map.groupBy(files, (f) => f.folder)
		const complete: Array<CompleteFolder> = []
		const sorted = folders
			.map(parsedRow)
			.toSorted(mapInput(compareOrdinals, (r: { readonly ordinal: FolderOrdinal }) => r.ordinal))
		for (const [at, { row, ordinal }] of sorted.entries()) {
			const latest = complete.at(-1)?.target ?? empty
			if (row.source !== latest) {
				throw new Refusal(
					malformedArtifact(
						"ledger",
						[row.folder],
						"the latest complete folder's target as the folder's source, the empty snapshot's before any"
					)
				)
			}
			const completed = (filesOf.get(row.folder) ?? [])
				.toSorted(mapInput(compareNumbers, (r: LedgerFileRow) => r.ordinal))
				.map((r): RecordedFile => ({ ordinal: r.ordinal, file: r.file, digest: r.digest }))
			const facts: FolderFacts = {
				folder: row.folder,
				ordinal,
				source: row.source,
				target: row.target,
				meta: row.meta,
				completed
			}
			if (completed.length > row.files) {
				throw new Refusal(
					malformedArtifact(
						"ledger",
						[row.folder],
						"at most as many recorded files as the folder holds"
					)
				)
			}
			/** How many files started past the recorded ones: none, or the one no-transaction file the runner entered
			 * before its statements ran alone, which no complete folder holds. */
			const entered = row.started - completed.length
			if (entered !== 0 && (entered !== 1 || completed.length === row.files)) {
				throw new Refusal(
					malformedArtifact(
						"ledger",
						[row.folder],
						"as many started files as recorded ones, or one more of a partial folder"
					)
				)
			}
			if (completed.length < row.files) {
				if (at + 1 < sorted.length) {
					throw new Refusal(
						malformedArtifact(
							"ledger",
							[row.folder],
							"the partially applied folder as the last one"
						)
					)
				}
				return {
					kind: "partial",
					latest,
					complete,
					partial: {
						...facts,
						kind: "partial",
						files: row.files,
						stopped: entered === 0 ? "betweenFiles" : "withinFile"
					}
				}
			}
			complete.push({ ...facts, kind: "complete" })
		}
		return { kind: "complete", latest: complete.at(-1)?.target ?? empty, complete }
	})

/**
 * Whether a file's statements `statements`, as its text splits them, carry the ledger of the installation rooted at
 * `root` from a former layout (FormerLedger) into its internals schema under this grizzle's name: the one statement
 * every such crossing holds, rooted or prefixed alike, the RENAME of the ledger from its former name, `__ledger`, to
 * its name in the internals schema, after a rooted ledger's SET SCHEMA (deploy/diff/relocate.ts). The first file of the folder that carries an
 * installation of a former layout across, the one folder the apply runs against a ledger a former layout holds
 * (adapter/migrate/apply.ts LedgerAt). A statement is compared by the tokens PostgreSQL's scanner reads in it
 * (sql/lexer.ts lex), a closing semicolon aside, so its whitespace and comments never decide.
 */
export const carriesFormerLedger = (root: string, statements: ReadonlyArray<string>): boolean => {
	const renamed = normalized(
		emitted({
			kind: "rename",
			object: "TABLE",
			name: formerLedgerName(root, "prefixed"),
			to: ledgerTableName
		}).text
	)
	return statements.some((s) => normalized(s) === renamed)
}

/**
 * Whether one of `statements` moves the ledger of the installation rooted at `root` out of its root's schema into its
 * internals schema under its former name (ALTER TABLE ... SET SCHEMA), as a crossing drafted while the internals
 * schema's names kept their lead did, from the rooted layout to the prefixed one; read off PostgreSQL's tokens, as
 * carriesFormerLedger reads its rename.
 */
const movesRootedLedger = (
	key: InstallationKey,
	root: string,
	statements: ReadonlyArray<string>
): boolean => {
	const moved = normalized(
		emitted({
			kind: "setSchema",
			object: "TABLE",
			name: formerLedgerName(root, "rooted"),
			to: internalsSchema(key)
		}).text
	)
	return statements.some((s) => normalized(s) === moved)
}

/** Where an installation's ledger stands: in the internals schema under this grizzle's names, or where a former layout
 * laid it (FormerLedger). */
export type LedgerPlace = "internals" | FormerLedger

/** Where one file of a history reads and writes the ledger: the place its fence locks, and the place its rows go, after
 * its own statements moved the ledger. */
export interface FilePlaces {
	readonly fence: LedgerPlace
	readonly records: LedgerPlace
}

/** Where one folder of a history stands: the ledger's place as it starts, each of its files' (FilePlaces), and as it
 * ends, the layout its own statements were drafted at where it moved the ledger, its place before where not. */
export interface FolderPlaces {
	readonly before: LedgerPlace
	readonly files: ReadonlyArray<FilePlaces>
	readonly after: LedgerPlace
}

/**
 * The place the ledger of the installation rooted at `root` stands at after `statements`, a file's, run where it stood
 * at `place`: the rooted ledger moved into the internals schema under its former name (movesRootedLedger) stands
 * prefixed, and the prefixed ledger renamed to this grizzle's name (carriesFormerLedger) stands in the internals schema,
 * so one file that does both, a crossing from the rooted layout, carries it the whole way.
 */
const placeAfter = (
	key: InstallationKey,
	root: string,
	place: LedgerPlace,
	statements: ReadonlyArray<string>
): LedgerPlace => {
	const moved = place === "rooted" && movesRootedLedger(key, root, statements) ? "prefixed" : place
	return moved === "prefixed" && carriesFormerLedger(root, statements) ? "internals" : moved
}

/** Every former layout (FormerLedger), the rooted first. */
export const formerLayouts: ReadonlyArray<FormerLedger> = ["rooted", "prefixed"]

/**
 * Where each folder of a history of the installation rooted at `root` stands (FolderPlaces), the ledger starting at
 * `start`: the one reading of a history's layouts, which migrate applies each folder's ledger rows by
 * (adapter/migrate/apply.ts) and check holds each folder's literal packs by (literalPackFault): a folder's files are
 * the record of the layout it was drafted at, which no later grizzle rewrites.
 */
export const folderPlaces = (
	key: InstallationKey,
	root: string,
	start: LedgerPlace,
	folders: ReadonlyArray<ReadonlyArray<{ readonly statements: ReadonlyArray<string> }>>
): ReadonlyArray<FolderPlaces> => {
	let place = start
	return folders.map((files) => {
		const before = place
		const placed = files.map((f): FilePlaces => {
			const fence = place
			place = placeAfter(key, root, place, f.statements)
			return { fence, records: place }
		})
		return { before, files: placed, after: place }
	})
}

/**
 * A statement's tokens as PostgreSQL's scanner reads them (sql/lexer.ts lex), each by its kind and its text, a word by
 * the case PostgreSQL folds it to, and a closing semicolon dropped; a text the scanner refuses is never the move.
 */
const normalized = (text: string): string => {
	const { tokens, error } = lex(text)
	const last = tokens.at(-1)
	const body = last?.kind === "punct" && last.text === ";" ? tokens.slice(0, -1) : tokens
	return error === undefined ? JSON.stringify(body.map(tokenKey)) : `refused ${text}`
}

/** A token by what PostgreSQL reads it as: its kind and its text, a word's case folded, its place in the text aside. */
const tokenKey = (t: Token): string => {
	switch (t.kind) {
		case "word":
			return `word ${t.upper}`
		case "dollar":
			return `dollar ${t.tag} ${t.body}`
		case "param":
			return `param ${t.index}`
		case "string":
			return `string ${t.prefix ?? ""} ${t.text}`
		case "quotedIdent":
		case "number":
		case "operator":
		case "punct":
			return `${t.kind} ${t.text}`
	}
}
