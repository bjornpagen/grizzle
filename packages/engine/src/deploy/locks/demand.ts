import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { utf8Length } from "@bjornpagen/grizzle-text/utf8"
import { nominal } from "#compiler/core/brand.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { ownsIndex } from "#compiler/deploy/diff/aside.ts"
import { alterationStatements, type Draft, draftedStatements } from "#compiler/deploy/diff/plan.ts"
import { type RunnerRow, runnerStatements } from "#compiler/deploy/ledger/ledger.ts"
import type { DraftFile } from "#compiler/deploy/phases/files.ts"
import type { RecordedStatement } from "#compiler/deploy/snapshot/recorded.ts"
import { type InstallationState, levelSchemaOf } from "#compiler/deploy/snapshot/types.ts"
import { roleDefaultStatements } from "#compiler/ir/products.ts"
import { type RowColumn, rowBytes, toastTupleThresholdBytes } from "#compiler/laws/model/rows.ts"
import { varlenaHeaderBytes } from "#compiler/scalar/values/fault.ts"
import {
	maxAlign,
	numericMaximumSize,
	setDatumBound,
	typlens
} from "#compiler/schema/representability.ts"
import {
	type AlterDomainAction,
	type AlterTableAction,
	type ColumnDef,
	type CreateFunction,
	type DomainConstraint,
	type DropIndex,
	type Expr,
	type CreateTransitionTrigger,
	type GuardBracket,
	type GuardScope,
	type SwapCaptures,
	type Insert,
	type Merge,
	nameKey,
	type ObjectName,
	type OperandSelect,
	type SqlStatement,
	type TableConstraint,
	tableConstraints,
	policyFilters
} from "#compiler/sql/ast.ts"
import { domainPredicate } from "#compiler/sql/build.ts"
import type { Assignments } from "#compiler/sql/generation.ts"
import {
	blockNames,
	dmlNames,
	exprNames,
	type FunctionReach,
	type Names,
	noReach,
	queryNames,
	reachOf
} from "#compiler/sql/named-objects.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import { identityHooks, Transform } from "#compiler/sql/transform.ts"

/**
 * The locks a migration's transaction holds: what one transaction of `grizzle migrate` takes in PostgreSQL 19's shared
 * lock table and keeps until it ends, counted from its statements before any of them runs.
 *
 * PostgreSQL 19's lock table holds max_locks_per_transaction × (MaxBackends + max_prepared_transactions) locked objects
 * for every transaction of the server at once, and no more (lock.c NLOCKENTS, which sizes the LOCK hash with no margin
 * past it): a transaction that locks one object past what is left is refused with SQLSTATE 53200, "out of shared
 * memory", and rolls back. A transaction holds one entry per object it locks, whatever its modes on it (lock.c LOCK,
 * keyed by its LOCKTAG alone; the modes are one PROCLOCK's holdMask), and keeps every lock a statement took until it
 * ends, but a system catalog's, which the code that reads or writes a catalog takes and releases at once
 * (table_close(rel, RowExclusiveLock)). So a transaction's demand is the number of distinct objects its statements lock
 * and keep: what pg_locks lists of its backend, each object once, between any two of its statements.
 *
 * What a statement locks, by REL_19_0's code:
 *
 * - A relation it creates, ACCESS EXCLUSIVE (tablecmds.c DefineRelation, index.c index_create), with the TOAST table and
 *   TOAST index a table of a column that may be stored out of line is given (toasting.c create_toast_table); and the
 *   relation's row type, which its array type is recorded as depending on (heap.c AddNewRelationType, then
 *   pg_depend.c recordMultipleDependencies).
 * - Every object a catalog row it writes depends on, ACCESS SHARE, held to the end: PostgreSQL 19 locks the object of
 *   each dependency it records that is not pinned (pg_depend.c recordMultipleDependencies, dependencyLockAndCheckObject;
 *   pg_shdepend.c shdepAddDependency for the role that owns it). So a column's domain, a CHECK's function, a trigger's
 *   function, a key's index's constraint, a foreign key's target, its key's index and the equality of each of its key's
 *   columns' types (pg_constraint.c CreateConstraintEntry, conpfeqop, conppeqop and conffeqop), the schema an object
 *   lives in, the role that owns it: each is locked by the statement that makes the row naming it. Builtins are pinned
 *   (catalog.c IsPinnedObject: every object of an OID below FirstUnpinnedObjectId) and take no lock.
 * - A relation its query reads, or a relation it updates, deletes from or merges into, with every index of it, which the
 *   planner opens to choose a path (plancat.c get_relation_info); a view it reads, with what the view reads
 *   (rewriteHandler.c AcquireRewriteLocks); and what each trigger of a table it writes runs, a statement trigger firing
 *   even for no row (trigger.c ExecBSInsertTriggers). A table it inserts into it locks without its indexes, which the
 *   executor opens to maintain and closes with their locks released at the statement's end (execIndexing.c
 *   ExecOpenIndices, ExecCloseIndices), but where its ON CONFLICT names an arbiter, whose inference opens every index of
 *   the table and keeps each (plancat.c infer_arbiter_indexes).
 * - A table it alters, and every index of it where the alteration rebuilds them; a table it rewrites, with the
 *   transient table PostgreSQL copies its rows into, that table's TOAST relations and row types, which outlive their
 *   drop as locks (cluster.c make_new_heap, finish_heap_swap's performDeletion of the transient table).
 * - An object it drops, ACCESS EXCLUSIVE, with every object its drop takes with it (dependency.c AcquireDeletionLock
 *   over findDependentObjects' targets): a table's indexes, TOAST relations, row types, constraints, triggers, policies
 *   and column defaults, and a foreign key's four triggers, two on the table it references, which is opened
 *   to delete them (trigger.c RemoveTriggerById).
 * - A function it replaces (pg_proc.c ProcedureCreate locks the old one ACCESS EXCLUSIVE), and an object a COMMENT
 *   names (objectaddress.c get_object_address).
 * - A system catalog's TOAST relation where it stores a datum long enough to move out of line, a function's body, a
 *   rule's view definition, a CHECK's or a default's expression, which the insert keeps locked (heaptoast.c
 *   heap_toast_insert_or_update leaves its TOAST relation open), and pg_class's index on relfilenodes, which a new
 *   relation's storage is checked against (catalog.c GetNewRelFileNumber); the database setting a database's or a
 *   role's default writes (pg_db_role_setting).
 * - The same TOAST relations where it deletes such a row: a drop of a function, a view, a CHECK, a default or a policy
 *   deletes the catalog row that holds its body, rule or expression, and a datum of it stored out of line goes with it,
 *   its TOAST table locked RowExclusive and closed NoLock, its index too (toast_internals.c toast_delete_datum, called
 *   through heaptoast.c heap_toast_delete from heapam.c heap_delete), so the drop keeps both, as the create that stored
 *   the datum did (deletedDatum).
 * - A table's TOAST table and its index where it writes the table and a row of it may pass TOAST_TUPLE_THRESHOLD: a
 *   row it stores with a value out of line, or a row it deletes or replaces that held one, keeps both as a catalog's
 *   datum does (toast_internals.c toast_save_datum, toast_delete_datum); a row of its columns at their widest in line
 *   within the threshold is stored whole, and holds no value out of line to delete (Locks write).
 *
 * The count is an upper bound of what a statement's every path locks: a CREATE OR REPLACE counts its function whether
 * it replaces one or creates it, a table counts its TOAST relations where a column, live or dropped, may be stored out
 * of line whatever its width (Toast), and where a statement writes it whatever rows it writes of those that may pass
 * the threshold, a query counts every
 * index of every table it names. A lock a statement takes and releases within itself, a catalog's, is no part of it: a
 * backend holds a few at once, which the fast-path entries a transaction's weak relation locks occupy instead of the
 * shared table outnumber (lock.c FastPathLockGroupsPerBackend, one group of 16 per 16 of max_locks_per_transaction).
 * Not counted, since grizzle reads no name of them: a declared function's body, which PostgreSQL's SQL validator
 * parses (pg_proc.c fmgr_sql_validator), and the objects CREATE EXTENSION creates.
 */

declare const lockTargetBrand: unique symbol

/**
 * One object a transaction locks, by what PostgreSQL's LOCKTAG names: its kind and its names (LockNames), as one text,
 * and the generation of its name where the transaction dropped what the name stood for and made it again (Locks #live).
 * Two statements that lock one object lock one target. Minted only here.
 */
export type LockTarget = string & { readonly [lockTargetBrand]: true }

/**
 * The kinds of object a migration's transaction locks, each with the names that tell one apart, of exactly its arity:
 * a relation (a table, view, materialized view, index or composite type's relation), by its key; a table's TOAST table
 * and its index, by the table's; a type and the array type PostgreSQL makes beside it; a function; a table's
 * constraint, by its table and its name, or a column's NOT NULL, by its table and its column; a domain's constraint; a
 * schema; a role by its name, and the session's own, the migration identity that owns what the transaction creates; a
 * publication; a trigger by its table and its name, or a foreign key's, by its table, its constraint and its event; a
 * policy; a column's default; an operator class by its name, or the default one of an extension type for an index
 * method, by the type and the method; an operator; a view's rule; the PL/pgSQL language; an extension; a relation a
 * rewrite copies a table into and drops (with its TOAST relations and row types), by the rewrite's count, the table's
 * key and the part; a system catalog's relation the transaction keeps; its own transaction id; and the database's
 * advisory lock.
 */
interface LockNames {
	readonly relation: readonly [relation: string]
	readonly toast: readonly [relation: string]
	readonly toastIndex: readonly [relation: string]
	readonly type: readonly [type: string]
	readonly arrayType: readonly [type: string]
	readonly function: readonly [fn: string]
	readonly constraint:
		| readonly [table: string, name: string]
		| readonly [table: string, column: string, notNull: "not null"]
	readonly domainConstraint: readonly [domain: string, name: string]
	readonly namespace: readonly [schema: string]
	readonly role: readonly [role: string]
	readonly sessionRole: readonly []
	readonly publication: readonly [publication: string]
	readonly trigger:
		| readonly [table: string, name: string]
		| readonly [table: string, constraint: string, event: string]
	readonly policy: readonly [table: string, name: string]
	readonly columnDefault: readonly [table: string, column: string]
	readonly operatorClass: readonly [opclass: string] | readonly [type: string, method: string]
	readonly operator: readonly [operator: string]
	readonly rule: readonly [relation: string]
	readonly language: readonly [language: string]
	readonly extension: readonly [extension: string]
	readonly transient: readonly [rewrite: string, relation: string, part: string]
	readonly catalog: readonly [catalog: string]
	readonly transaction: readonly []
	readonly advisory: readonly [object: "database"]
}

type LockKind = keyof LockNames

const mint = nominal<string, LockTarget>()

/** The separator of a target's kind and names. */
const partSeparator = "\u0000"

/** The separator of a target's names and the generation of its name (Locks #live), which no name holds. */
const generationSeparator = "\u0001"

const target = <K extends LockKind>(kind: K, ...names: LockNames[K]): LockTarget =>
	mint([kind, ...names].join(partSeparator))

/** `t` where its name was dropped `generation` times in the transaction and made again: another object. */
const generationOf = (t: LockTarget, generation: number): LockTarget =>
	mint(`${t}${generationSeparator}${generation}`)

const named = (name: ObjectName): string => nameKey(name)

/** The relation `name` names: a table, view, materialized view, index or a composite type's relation. */
const relation = (name: ObjectName): LockTarget => target("relation", named(name))

/** An index, a relation of its table's schema. */
const indexOf = (table: ObjectName, index: string): LockTarget =>
	relation({ schema: table.schema, name: index })

const typeOf = (name: ObjectName): LockTarget => target("type", named(name))

const functionOf = (name: ObjectName): LockTarget => target("function", named(name))

/** An operator, by its schema and its symbol, an extension type's: grizzle compares the values of one extension type,
 * pgvector's vector (ir/compare.ts operatorSchemaOf), so a symbol of its schema names one operator. */
const operatorOf = (name: ObjectName): LockTarget => target("operator", named(name))

const namespace = (schema: string): LockTarget => target("namespace", schema)

/** The role that owns what the transaction creates: the migration identity, the session's role. */
const owner = target("sessionRole")

/** A system catalog relation the transaction keeps locked, by its PostgreSQL name. */
const catalog = (name: string): LockTarget => target("catalog", name)

/**
 * The triggers PostgreSQL makes for foreign key `constraint` of `table`, which grizzle declares enforced (tablecmds.c
 * addFkConstraint, createForeignKeyCheckTriggers and createForeignKeyActionTriggers): its insert and update checks on
 * the table, and its delete and update actions on the table it references. Each depends on the constraint, so its drop
 * locks and deletes the four with it (dependency.c findDependentObjects, AcquireDeletionLock). PostgreSQL names them by
 * their OIDs (RI_ConstraintTrigger_c_<oid>, _a_<oid>), which nothing of grizzle reads, so each is named by its
 * constraint and its event.
 */
const foreignKeyTriggers = (table: ObjectName, constraint: string): ReadonlyArray<LockTarget> =>
	["check insert", "check update", "action delete", "action update"].map((event) =>
		target("trigger", named(table), constraint, event)
	)

/**
 * Column `column` of `table`'s NOT NULL constraint (LockCatalog notNull), which PostgreSQL names `<table>_<column>_not_null`
 * and grizzle never reads, so named by its column.
 */
const notNullOf = (table: ObjectName, column: string): LockTarget =>
	target("constraint", named(table), column, "not null")

/**
 * pg_class's index on (reltablespace, relfilenode), which a new relation's storage number is checked unique against
 * (catalog.c GetNewRelFileNumber, through GetNewOidWithIndex), kept locked to the end.
 */
const relfilenodeIndex = catalog("pg_class_tblspc_relfilenode_index")

/**
 * The indexes of each system catalog a statement's query reads, every one PostgreSQL 19 has: the planner opens each
 * index of each relation a query reads (plancat.c get_relation_info), and the statement's transaction keeps each locked,
 * the catalog too, to its end, so a query over a catalog locks it and all of these (`catalogRead`). pg_roles is a view
 * over pg_authid, whose reads its own are.
 */
const catalogIndexes = {
	pg_attribute: ["pg_attribute_relid_attnam_index", "pg_attribute_relid_attnum_index"],
	pg_authid: ["pg_authid_oid_index", "pg_authid_rolname_index"],
	pg_class: [
		"pg_class_oid_index",
		"pg_class_relname_nsp_index",
		"pg_class_tblspc_relfilenode_index"
	],
	pg_database: ["pg_database_oid_index", "pg_database_datname_index"],
	pg_db_role_setting: ["pg_db_role_setting_databaseid_rol_index"],
	pg_namespace: ["pg_namespace_nspname_index", "pg_namespace_oid_index"],
	pg_proc: ["pg_proc_oid_index", "pg_proc_proname_args_nsp_index"],
	pg_roles: [],
	pg_shdepend: ["pg_shdepend_depender_index", "pg_shdepend_reference_index"],
	pg_trigger: [
		"pg_trigger_oid_index",
		"pg_trigger_tgconstraint_index",
		"pg_trigger_tgrelid_tgname_index"
	]
} as const satisfies Readonly<Record<string, ReadonlyArray<string>>>

/** What a query that reads system catalog `name` keeps locked: it and every index of it (catalogIndexes). */
const catalogRead = (name: keyof typeof catalogIndexes): ReadonlyArray<LockTarget> => [
	catalog(name),
	...catalogIndexes[name].map(catalog)
]

/**
 * What the end of a dropped role's sessions keeps locked (sql/ast.ts EndHolders): the catalogs its query reads, with
 * every index the planner opens of each, pg_roles with the two it reads (PostgreSQL 19.0, 2026-11-23: pg_locks of the
 * statement's transaction listed exactly these twelve); pg_identify_object's reads of the catalog of each object it
 * places release their locks at once.
 */
const endHoldersLocks: ReadonlyArray<LockTarget> = [
	...catalogRead("pg_database"),
	...catalogRead("pg_shdepend"),
	...catalogRead("pg_roles"),
	...catalogRead("pg_authid"),
	...catalogRead("pg_db_role_setting")
]

/** The schemas of a guard bracket's scope of schemas; none of one of tables. */
const guardedSchemas = (scope: GuardScope): ReadonlySet<string> =>
	new Set(scope.kind === "schemas" ? scope.schemas : [])

/**
 * What each side of a guard bracket keeps locked of the catalog it reads (sql/catalog.ts guardBracketBlock): each catalog
 * its query reads, with every index of it the planner opens. `unguard` reads pg_trigger, pg_class and pg_namespace;
 * `reguard` reads pg_class, pg_namespace and pg_proc. DROP TRIGGER and CREATE TRIGGER, which each EXECUTEs, release
 * their catalogs' locks as they close them.
 */
const bracketReads: { readonly [S in GuardBracket["side"]]: ReadonlyArray<LockTarget> } = {
	unguard: [
		...catalogRead("pg_trigger"),
		...catalogRead("pg_class"),
		...catalogRead("pg_namespace")
	],
	reguard: [...catalogRead("pg_class"), ...catalogRead("pg_namespace"), ...catalogRead("pg_proc")]
}

/**
 * What a capture swap keeps locked of the catalog it reads (sql/catalog.ts captureSwapBlock): pg_trigger, pg_class,
 * pg_namespace and pg_proc, each with every index of it the planner opens. DROP TRIGGER and CREATE TRIGGER, which it
 * EXECUTEs, release their catalogs' locks as they close them.
 */
const swapReads: ReadonlyArray<LockTarget> = [
	...catalogRead("pg_trigger"),
	...catalogRead("pg_class"),
	...catalogRead("pg_namespace"),
	...catalogRead("pg_proc")
]

/**
 * The rule captures of `swap`'s scope the installation holds that name a twin (LockCatalog twins), each one of the
 * swap's captures by its name: its table, its trigger's name, the function it runs and the twin the swap gives it.
 */
const swappedCaptures = (
	catalogOf: LockCatalog,
	swap: SwapCaptures
): ReadonlyArray<{
	readonly table: ObjectName
	readonly name: string
	readonly function: string
	readonly twin: string
}> => {
	const names = new Set(swap.captures.map((x) => x.name))
	const schemas = guardedSchemas(swap.scope)
	const tables =
		swap.scope.kind === "tables"
			? swap.scope.tables
			: [...catalogOf.twins.keys()].flatMap((key) => {
					const table = catalogOf.names.get(key)
					return table !== undefined && schemas.has(table.schema) ? [table] : []
				})
	return tables.flatMap((table) =>
		[...(catalogOf.twins.get(named(table)) ?? [])].flatMap(([name, twinned]) =>
			names.has(name) ? [{ table, name, ...twinned }] : []
		)
	)
}

/** A relation's TOAST table and its index. */
const toastRelations = (key: string): ReadonlyArray<LockTarget> => [
	target("toast", key),
	target("toastIndex", key)
]

/**
 * A system catalog whose datum a statement may store out of line: the catalog's TOAST relations (toastRelations), which
 * the insert keeps locked as a table's write does (heaptoast.c heap_toast_insert_or_update): pg_proc's for a function's
 * body, pg_rewrite's for a view's rule, pg_constraint's for a CHECK, pg_attrdef's for a default or a generation,
 * pg_policy's for a policy's expression, pg_index's for an index's expressions and predicate, pg_statistic_ext's,
 * pg_trigger's, and a comment's pg_description's or pg_shdescription's (commentCatalog).
 */
const toastedCatalog = (
	catalogName:
		| "pg_proc"
		| "pg_rewrite"
		| "pg_constraint"
		| "pg_attrdef"
		| "pg_policy"
		| "pg_index"
		| "pg_description"
		| "pg_shdescription"
): ReadonlyArray<LockTarget> => toastRelations(named({ schema: "pg_catalog", name: catalogName }))

/**
 * A catalog row a drop deletes whose datum its create may have stored out of line (toastedCatalog): the drop keeps the
 * catalog's TOAST table and index as the create did (toast_internals.c toast_delete_datum closes both NoLock), one reading
 * of a stored datum for its create and its drop alike.
 */
const deletedDatum = toastedCatalog

/** The transaction's own id, which every transaction that writes locks in the shared table (xact.c AssignTransactionId). */
const transactionLock: LockTarget = target("transaction")

/**
 * Whether a relation holds a TOAST table, as far as the statements counted know: surely not, perhaps, or surely; and
 * what a column of a type asks of its table by the same rule. PostgreSQL gives a table one where a live column of it is
 * a varlena stored out of line of no bound or the widest row of its columns passes TOAST_TUPLE_THRESHOLD (toasting.c
 * create_toast_table, heapam_handler.c heapam_relation_needs_toast_table), and keeps it past the drop of the column that
 * asked it. So a drop or a rewrite takes the TOAST relations a table may hold (`maybe` or `held`), and an ALTER the ones
 * it may make where the table surely held none before (toasting).
 */
type Toast = "none" | "maybe" | "held"

/** How much of TOAST each state holds, by which a table's is the most any of its columns asks. */
const toastRank: { readonly [S in Toast]: number } = { none: 0, maybe: 1, held: 2 }

/** A builtin type, as a column's TypeRef names it. */
type BuiltinRef = Extract<TypeRef, { readonly kind: "builtin" }>

/**
 * How a column of each builtin type lies in its row (pg_type typlen, typalign): `fixed`, a type of one width (typlen
 * above 0) at its alignment, stored in the row whatever it holds and never out of line; `modified`, a varlena its type
 * modifier may bound (format_type.c type_maximum_size: numeric(p, s) and bit(n)), at its longest datum by it
 * (modifiedBytes); `varlena`, every other varlena, of no bound.
 */
type Storage =
	| { readonly kind: "fixed"; readonly bytes: number; readonly align: number }
	| { readonly kind: "modified" }
	| { readonly kind: "varlena" }

/** A type of one width, `bytes` at alignment `align` (Storage `fixed`). */
const fixedWidth = (bytes: number, align: number): Storage => ({ kind: "fixed", bytes, align })

const modified: Storage = { kind: "modified" }

const varlena: Storage = { kind: "varlena" }

/** How a column of each builtin type lies in its row (Storage), by pg_type's typlen and typalign of each. */
const builtinStorage: { readonly [T in BuiltinRef["name"]]: Storage } = {
	smallint: fixedWidth(typlens.int2, 2),
	integer: fixedWidth(typlens.int4, 4),
	bigint: fixedWidth(typlens.int8, 8),
	real: fixedWidth(typlens.float4, 4),
	"double precision": fixedWidth(typlens.float8, 8),
	boolean: fixedWidth(typlens.bool, 1),
	uuid: fixedWidth(typlens.uuid, 1),
	date: fixedWidth(typlens.date, 4),
	money: fixedWidth(typlens.money, 8),
	name: fixedWidth(typlens.name, 1),
	regconfig: fixedWidth(typlens.regconfig, 4),
	char: fixedWidth(typlens.char, 1),
	interval: fixedWidth(typlens.interval, 8),
	xid8: fixedWidth(typlens.xid8, 8),
	tid: fixedWidth(typlens.tid, 2),
	numeric: modified,
	bit: modified,
	text: varlena,
	inet: varlena,
	cidr: varlena,
	bytea: varlena,
	jsonb: varlena,
	int4range: varlena,
	int8range: varlena,
	daterange: varlena,
	int4multirange: varlena,
	int8multirange: varlena,
	datemultirange: varlena,
	record: varlena,
	"bit varying": varlena,
	tsvector: varlena,
	pg_dependencies: varlena
}

/**
 * What a column of each storage asks of its table's TOAST (Toast): none of a type of one width; maybe of a varlena its
 * type modifier may bound, which asks only where its table's widest row passes the threshold; held of every other
 * varlena, of no bound. A numeric of no precision is of no bound, counted maybe all the same, which bounds what a drop
 * holds from above and what a table held before an ALTER from below.
 */
const storageToast: { readonly [S in Storage["kind"]]: Toast } = {
	fixed: "none",
	modified: "maybe",
	varlena: "held"
}

/**
 * The longest datum of a builtin its type modifier may bound (Storage `modified`), as format_type.c type_maximum_size
 * reads the typmod: bit(n)'s, VARBITTOTALLEN(n) (schema/representability.ts setDatumBound); numeric(p, s)'s,
 * numeric_maximum_size of p (numericMaximumSize); and a numeric's of no precision, none.
 */
const modifiedBytes = (type: BuiltinRef): number => {
	if (type.name === "bit") {
		return setDatumBound(type.length).bytes
	}
	return "precision" in type ? numericMaximumSize(type.precision) : Number.POSITIVE_INFINITY
}

/**
 * A column as the lock count reads its type: what it asks of its table's TOAST (Toast), and the most bytes it takes in
 * a row before TOAST moves any value out (laws/model/rows.ts RowColumn), at its longest datum in line under a 4-byte
 * header, NULL-able. A varlena lies at the greatest alignment, at least the padding its own (typalign i or d) takes, and
 * a short one's 1-byte header takes none; a varlena of no bound takes Infinity bytes, as a text of no bound has
 * (schema/representability.ts textByteBound).
 */
interface ColumnStorage {
	readonly toast: Toast
	readonly column: RowColumn
}

/** A varlena of at most `bytes` bytes in line, asking `toast` (ColumnStorage). */
const varlenaColumn = (toast: Toast, bytes: number): ColumnStorage => ({
	toast,
	column: { bytes, align: maxAlign, nullable: true }
})

/** A column of a builtin type (ColumnStorage), as its storage lies in its row (builtinStorage). */
const builtinColumn = (type: BuiltinRef): ColumnStorage => {
	const storage = builtinStorage[type.name]
	switch (storage.kind) {
		case "fixed":
			return {
				toast: storageToast.fixed,
				column: { bytes: storage.bytes, align: storage.align, nullable: true }
			}
		case "modified":
			return varlenaColumn(storageToast.modified, modifiedBytes(type))
		case "varlena":
			return varlenaColumn(storageToast.varlena, Number.POSITIVE_INFINITY)
	}
}

/**
 * A column of `type` (ColumnStorage), by the domains the catalog holds now: an array's, a varlena of no bound; a
 * builtin's, its storage's (builtinColumn); a domain's, its base's, its longest datum within the most octets a value of
 * it holds (LockCatalog domains); another named type's, the vector extension's or a composite type's, a varlena of no
 * bound.
 */
const typeStorage = (catalogOf: LockCatalog, type: TypeRef): ColumnStorage => {
	if (type.array) {
		return varlenaColumn("held", Number.POSITIVE_INFINITY)
	}
	switch (type.kind) {
		case "builtin":
			return builtinColumn(type)
		case "named": {
			const domain = catalogOf.domains.get(named({ schema: type.schema, name: type.name }))
			if (domain === undefined) {
				return varlenaColumn("held", Number.POSITIVE_INFINITY)
			}
			const base = typeStorage(catalogOf, domain.base)
			return {
				toast: base.toast,
				column: {
					...base.column,
					bytes: Math.min(base.column.bytes, varlenaHeaderBytes + domain.octets)
				}
			}
		}
	}
}

/**
 * A column a relation was made with or given, as its rows may hold it: of a type a statement names (`typed`), read
 * where it is asked (typeStorage), by the domains as they stand then; or of no type the catalog reads (`opaque`), asking
 * `toast`, of no bound: a stored table's, of what its query delivers, a live secret's, a judge log's, and a column the
 * previous installation dropped (droppedToast).
 */
type ColumnMade =
	| { readonly kind: "typed"; readonly type: TypeRef }
	| { readonly kind: "opaque"; readonly toast: Toast }

/** A column made (ColumnMade) as the lock count reads it (ColumnStorage). */
const madeStorage = (catalogOf: LockCatalog, c: ColumnMade): ColumnStorage => {
	switch (c.kind) {
		case "typed":
			return typeStorage(catalogOf, c.type)
		case "opaque":
			return varlenaColumn(c.toast, Number.POSITIVE_INFINITY)
	}
}

/**
 * What a relation holds of TOAST (LockCatalog toast): `held`, the most every column it was made with or given since
 * asks, a dropped one's too, which PostgreSQL's TOAST outlives, until a rewrite makes it again of the live ones alone
 * (rewrittenToast); and `made`, each of those columns in the order its attribute was numbered, a row's widest of which
 * tells whether a row may pass TOAST_TUPLE_THRESHOLD (rowsMayPass), a row stored before a drop holding the dropped
 * column's value.
 */
interface RelationToast {
	readonly held: Toast
	readonly made: ReadonlyArray<ColumnMade>
}

/** A relation of no column the catalog knows of, which holds no TOAST. */
const noToast: RelationToast = { held: "none", made: [] }

/**
 * Whether a row of these columns, each at the most bytes it takes in line, may pass TOAST_TUPLE_THRESHOLD
 * (laws/model/rows.ts toastTupleThresholdBytes): an insert or an update of one has its values moved out of line, which
 * locks its table's TOAST relations to the transaction's end, and a row within it never touches them. The one reading of
 * whether a row's write touches TOAST, a table's (Locks write) and a comment's catalog's (commentCatalog).
 */
const rowsMayPass = (columns: ReadonlyArray<RowColumn>): boolean =>
	rowBytes(columns) > toastTupleThresholdBytes

/**
 * What a table holds of TOAST after its rewrite, by what it held before (Toast): the transient table its rows are copied
 * into is given TOAST relations by its live columns alone (cluster.c make_new_heap, NewHeapCreateToastTable;
 * heapam_relation_needs_toast_table skips a dropped column), which the table takes as its own (swap_relation_files).
 * What the table held may have been asked by a column dropped since, whose type the catalog keeps (columnTypes), so a
 * table that held TOAST may hold none after, and one that held none still holds none.
 */
const rewrittenToast: { readonly [S in Toast]: Toast } = {
	none: "none",
	maybe: "maybe",
	held: "maybe"
}

/** What relation `key` holds of TOAST (LockCatalog toast): none, of a relation the catalog holds no entry of. */
const relationToast = (catalogOf: LockCatalog, key: string): RelationToast =>
	catalogOf.toast.get(key) ?? noToast

/**
 * The TOAST relations a write of relation `key` may store a value in or delete one from, and keeps locked RowExclusive
 * to the transaction's end (toast_internals.c toast_save_datum and toast_delete_datum close both NoLock): the ones it
 * may hold (LockCatalog toast), where a row of every column it was made with, each at its widest in line (madeStorage),
 * may pass TOAST_TUPLE_THRESHOLD (rowsMayPass); a row within it is stored whole, and none it holds was moved out of
 * line. Whatever rows the write writes, which no draft and no compile knows: a migration's write (Locks #toastWritten)
 * and a served call's (installedLocks) alike.
 */
const toastWritten = (catalogOf: LockCatalog, key: string): ReadonlyArray<LockTarget> => {
	const toast = relationToast(catalogOf, key)
	return toast.held !== "none" &&
		rowsMayPass(toast.made.map((c) => madeStorage(catalogOf, c).column))
		? toastRelations(key)
		: []
}

/**
 * A domain as a column of it lies in its row (typeStorage): its base, and the most octets a present value of it holds,
 * the least its CHECKs bound it to as data (sql/ast.ts DomainConstraint `octets`, octetsBound), Infinity where none
 * does. Widened where a statement drops a CHECK of it or makes it again of a wider one, never narrowed: a row stored
 * before a CHECK holds what it held.
 */
interface LockDomain {
	readonly base: TypeRef
	readonly octets: number
}

/** The most octets a present value of a domain's CHECK `c` holds: an `octets` CHECK's bytes; any other's, Infinity. */
const octetsBound = (c: DomainConstraint): number => {
	switch (c.kind) {
		case "check":
			return Number.POSITIVE_INFINITY
		case "octets":
			return c.bytes
	}
}

/** Domain `key` over `base`, learned: at the most octets it held or `octets`, whichever is more (LockDomain). */
const widenedDomain = (
	catalogOf: LockCatalog,
	key: string,
	base: TypeRef,
	octets: number
): void => {
	catalogOf.domains.set(key, {
		base,
		octets: Math.max(catalogOf.domains.get(key)?.octets ?? octets, octets)
	})
}

/**
 * An ALTER DOMAIN's facts, learned: a CHECK it adds, among its domain's, narrowing none of the octets the domain held,
 * since a row stored before it holds what it held and NOT VALID checks none; a CHECK it drops, whichever it was, widens
 * the domain to no octets bound (LockDomain).
 */
const learnDomainAction = (
	catalogOf: LockCatalog,
	key: string,
	action: AlterDomainAction
): void => {
	switch (action.kind) {
		case "addConstraint":
			member(catalogOf.domainConstraints, key).add(action.constraint.name)
			return
		case "validateConstraint":
			return
		case "dropConstraint": {
			const domain = catalogOf.domains.get(key)
			if (domain !== undefined) {
				widenedDomain(catalogOf, key, domain.base, Number.POSITIVE_INFINITY)
			}
			return
		}
	}
}

/** One end of a foreign key (LockForeignKey): its table, by its key, and the columns the key joins there, each under
 * every name a rename gave it. */
interface ForeignKeyEnd {
	readonly table: string
	readonly columns: Set<string>
}

/** A foreign key: the table that holds it and the one it references, each an end (ForeignKeyEnd). */
interface LockForeignKey {
	readonly holder: ForeignKeyEnd
	readonly target: ForeignKeyEnd
}

/** The ends of `fk` at the table `key`: one, or both for a table's foreign key into itself. */
const endsAt = (fk: LockForeignKey, key: string): ReadonlyArray<ForeignKeyEnd> =>
	[fk.holder, fk.target].filter((end) => end.table === key)

/**
 * The columns a write sets (RowEffect `sets`): those it names, or every one where no statement names them (a merge's, a
 * body's, a data step's fill).
 */
type SetColumns =
	| { readonly kind: "named"; readonly columns: ReadonlySet<string> }
	| { readonly kind: "every" }

/**
 * One thing a write does to its table's rows, which its foreign keys' triggers tell apart (ri_triggers.c): it adds rows,
 * each checked against the table each foreign key of it references (RI_FKey_check_ins); removes rows, whose referencers
 * each foreign key into the table queries (RI_FKey_noaction_del and the other actions); or sets columns, which a foreign
 * key checks where they hold one of its columns at either end (RI_FKey_fk_upd_check_required,
 * RI_FKey_pk_upd_check_required: an update whose key values stay equal fires neither).
 */
type RowEffect =
	| { readonly kind: "adds" }
	| { readonly kind: "removes" }
	| { readonly kind: "sets"; readonly columns: SetColumns }

const adds: RowEffect = { kind: "adds" }
const removes: RowEffect = { kind: "removes" }

/** Every column of a row set: a data step's fill, whose set-aside columns its step names apart from no other. */
const everyColumnSet: RowEffect = { kind: "sets", columns: { kind: "every" } }

/** What a write whose effects nothing states does (a body's, FunctionReach): every effect, on every column. */
const anyWrite: ReadonlyArray<RowEffect> = [adds, removes, everyColumnSet]

/** The columns an UPDATE or an ON CONFLICT DO UPDATE assigns, as the effect it has (RowEffect `sets`). */
const setsOf = (set: Assignments): RowEffect => ({
	kind: "sets",
	columns: { kind: "named", columns: new Set(set.map((a) => a.column)) }
})

/** What an INSERT's ON CONFLICT does to rows past adding them: a DO UPDATE sets its columns; nothing else does. */
const conflictUpdates = (c: Insert["onConflict"]): ReadonlyArray<RowEffect> =>
	c.kind !== "none" && c.action.kind === "doUpdate" ? [setsOf(c.action.set)] : []

/** What a MERGE's WHEN clause's action does to its target's rows. */
const mergeEffects = (action: Merge["whens"][number]["action"]): ReadonlyArray<RowEffect> => {
	switch (action.kind) {
		case "update":
			return [setsOf(action.set)]
		case "insert":
		case "insertDefault":
			return [adds]
		case "delete":
			return [removes]
		case "doNothing":
			return []
	}
}

/**
 * Whether `effect`, on a row of the table at `end` of a foreign key, the end `at` (the key's holder or its target),
 * fires the key's trigger, which queries the table at its other end: an added row a holder's, a removed row a
 * target's, and columns set at either end that hold one of the key's there, `defaults` among them, the columns of the
 * table PostgreSQL may compute anew as it writes a row (a stored generation).
 */
const fires = (
	effect: RowEffect,
	at: keyof LockForeignKey,
	end: ForeignKeyEnd,
	defaults: ReadonlySet<string>
): boolean => {
	switch (effect.kind) {
		case "adds":
			return at === "holder"
		case "removes":
			return at === "target"
		case "sets": {
			const set = effect.columns
			switch (set.kind) {
				case "every":
					return true
				case "named":
					return [...end.columns].some((c) => set.columns.has(c) || defaults.has(c))
			}
		}
	}
}

/** What a migration's statements know of the installation, before and after: each table's indexes, what each relation
 * holds of TOAST, each view's, stored table's and function's names, each table's triggers' functions and its foreign
 * keys, each domain's base and the tables whose columns it types, each composite type's
 * attributes, each table's constraints, policies and defaults, each publication's tables. Built once from every
 * statement the previous and the target installation hold (lockCatalog), and grown by the statements of the
 * transaction as they are counted (learn), what each removes taken once it is (settle). */
export interface LockCatalog {
	/**
	 * Each table's indexes standing, by name, each with the columns it reads: its key columns, its key expressions' and
	 * its predicate's columns and its INCLUDE columns, on each of which PostgreSQL records it dependent (index.c
	 * index_create), so a drop of any of them drops it (dependency.c findDependentObjects) and a drop of another leaves
	 * it untouched. An index renamed stands under its new name alone, and one dropped under none.
	 */
	readonly indexes: Map<string, Map<string, ReadonlySet<string>>>
	/**
	 * What each relation holds of TOAST and what its rows may hold (RelationToast), by every column it was made with or
	 * given since, a dropped one's too; and of a table of the previous installation, a column it dropped before
	 * (droppedToast). A relation of no entry holds none.
	 */
	readonly toast: Map<string, RelationToast>
	/** Each view's query: what a query that reads the view runs, the rewriter putting it in the view's place
	 * (rewriteHandler.c ApplyRetrieveRule), and the rule its drop deletes. */
	readonly views: Map<string, Names>
	/**
	 * Each crossed stored table's definition (deploy/snapshot/recorded.ts CrossedStoredTable), a table an earlier format
	 * created by CREATE TABLE AS, its columns of the types its query delivers, as a view's are: a table of rows of its
	 * own, which a query reads as it reads any table, its definition never run in its place, and which holds no rule. A
	 * stored table of this format is a table of typed columns (sql/ast.ts CreateStoredTable), learned as any table's.
	 */
	readonly stored: Map<string, Names>
	/**
	 * What running each function grizzle installs reaches, by its name (FunctionReach): its body's, as the statement
	 * that creates it holds it or, for a function of the installation before the migration, as its record keeps it
	 * (deploy/snapshot/recorded.ts RecordedFunction, RecordedConstant), so a statement that runs it before a file
	 * replaces it counts the body that runs; a declared function's and a literal pack's nothing, a body grizzle reads
	 * none of.
	 */
	readonly bodies: Map<string, FunctionReach>
	/** The schemas the extensions' objects live in, whose functions run as PostgreSQL's own: nothing a body counts. */
	readonly extensionSchemas: Set<string>
	readonly triggers: Map<string, Set<string>>
	readonly triggerNames: Map<string, Set<string>>
	/**
	 * Each table's constraint triggers by name: CREATE CONSTRAINT TRIGGER records a pg_constraint row of the trigger's
	 * name beside its pg_trigger row (trigger.c CreateTriggerFiringOn, CreateConstraintEntry), which the trigger's drop
	 * deletes and locks with it (dependency.c, the trigger's internal dependency on its constraint).
	 */
	readonly constraintTriggers: Map<string, Set<string>>
	/** Each table's immutability guards, each trigger's name and its function's. */
	readonly guards: Map<string, Map<string, string>>
	/** Each table's rule captures that name a twin (sql/ast.ts TriggerTwin), each trigger's name, the function it runs
	 * and its twin, which a capture swap trades (SwapCaptures). */
	readonly twins: Map<string, Map<string, Twinned>>
	/**
	 * Each table's foreign keys, each held under the table at either end of it (LockForeignKey): those it holds and those
	 * that reference it, which a write of it reaches by what it does to its rows (RowEffect).
	 */
	readonly foreignKeys: Map<string, Set<LockForeignKey>>
	/** Each domain's base and the most octets a value of it holds (LockDomain). */
	readonly domains: Map<string, LockDomain>
	/**
	 * Each domain's domains over it, a domain's whose base it is: what PostgreSQL's validation of a domain's CHECK
	 * recurses into (typecmds.c get_rels_with_domain), each such domain's columns' tables locked as its own are.
	 */
	readonly subdomains: Map<string, Set<string>>
	readonly domainColumns: Map<string, Set<string>>
	readonly columnTypes: Map<string, Map<string, TypeRef>>
	/**
	 * Each composite type's attributes' types by name (sql/ast.ts CreateRowType), with each attribute an ALTER TYPE ADD
	 * ATTRIBUTE appends (AlterRowType): what a column of the type reaches, as a table's columns' types (columnTypes) are
	 * what a column of its row type reaches.
	 */
	readonly rowTypes: Map<string, Map<string, TypeRef>>
	readonly constraints: Map<string, Map<string, TableConstraint["kind"]>>
	/**
	 * Each table's NOT NULL columns, every column but a partial projection's (sql/print.ts printColumnDef) and each
	 * a SET NOT NULL makes so: PostgreSQL 18 on keeps each column's NOT NULL a constraint of its own in pg_constraint
	 * (pg_constraint.c AddRelationNotNullConstraints), which a drop of its column or its table deletes and locks.
	 */
	readonly notNull: Map<string, Set<string>>
	readonly domainConstraints: Map<string, Set<string>>
	readonly policies: Map<string, Set<string>>
	readonly defaults: Map<string, Set<string>>
	readonly publications: Map<string, Set<string>>
	readonly names: Map<string, ObjectName>
}

const emptyCatalog = (): LockCatalog => ({
	indexes: new Map(),
	toast: new Map(),
	views: new Map(),
	stored: new Map(),
	bodies: new Map(),
	extensionSchemas: new Set(),
	triggers: new Map(),
	triggerNames: new Map(),
	constraintTriggers: new Map(),
	guards: new Map(),
	twins: new Map(),
	foreignKeys: new Map(),
	domains: new Map(),
	subdomains: new Map(),
	domainColumns: new Map(),
	columnTypes: new Map(),
	rowTypes: new Map(),
	constraints: new Map(),
	notNull: new Map(),
	domainConstraints: new Map(),
	policies: new Map(),
	defaults: new Map(),
	publications: new Map(),
	names: new Map()
})

const member = <K, V>(map: Map<K, Set<V>>, key: K): Set<V> => {
	const known = map.get(key)
	if (known !== undefined) {
		return known
	}
	const made = new Set<V>()
	map.set(key, made)
	return made
}

/** The indexes of table `key` the catalog holds, by name (LockCatalog indexes), made empty where it holds none. */
const indexesOf = (catalogOf: LockCatalog, key: string): Map<string, ReadonlySet<string>> => {
	const known = catalogOf.indexes.get(key)
	if (known !== undefined) {
		return known
	}
	const made = new Map<string, ReadonlySet<string>>()
	catalogOf.indexes.set(key, made)
	return made
}

/** The columns of a table an expression reads, each by its bare name, as an index's key expression or predicate names
 * them. */
const exprColumns = (exprs: ReadonlyArray<Expr>): ReadonlyArray<string> => {
	const into: Array<string> = []
	const walk = new Transform({
		...identityHooks,
		expr: (e) => {
			if (e.kind === "column") {
				into.push(e.column)
			}
			return e
		}
	})
	for (const e of exprs) {
		walk.expr(e)
	}
	return into
}

/** A table's or a materialized view's key, its name remembered. */
const relationKey = (catalogOf: LockCatalog, name: ObjectName): string => {
	const key = named(name)
	catalogOf.names.set(key, name)
	return key
}

/**
 * What relation `key` holds of TOAST once a statement makes `columns` of it (ColumnMade), learned: the most of what it
 * held and what each asks (madeStorage), and each column after the ones it was made with. Returns the relation where
 * the statement may make its TOAST relations, which it locks: where the relation surely held none and may need them now
 * (toasting.c create_toast_table; tablecmds.c AlterTableCreateToastTable leaves a table's own alone).
 */
const toasting = (
	catalogOf: LockCatalog,
	key: string,
	columns: ReadonlyArray<ColumnMade>
): ReadonlyArray<string> => {
	const was = relationToast(catalogOf, key)
	const held = columns
		.map((c) => madeStorage(catalogOf, c).toast)
		.reduce((most, ask) => (toastRank[ask] > toastRank[most] ? ask : most), was.held)
	catalogOf.toast.set(key, { held, made: [...was.made, ...columns] })
	return was.held === "held" || held === "none" ? [] : [key]
}

/** The key of a relation a statement makes, its name remembered, which holds none of the TOAST an older relation of
 * its name held: the catalog learns no table's drop (settle). */
const madeAnew = (catalogOf: LockCatalog, name: ObjectName): string => {
	const key = relationKey(catalogOf, name)
	catalogOf.toast.delete(key)
	return key
}

/** Columns made in `table`, learned: each one's type, and the domain it is of. Returns the relation where they may make
 * its TOAST relations (toasting). */
const addColumns = (
	catalogOf: LockCatalog,
	table: ObjectName,
	columns: ReadonlyArray<Pick<ColumnDef, "name" | "type">>
): ReadonlyArray<string> => {
	const key = relationKey(catalogOf, table)
	let types = catalogOf.columnTypes.get(key)
	if (types === undefined) {
		types = new Map()
		catalogOf.columnTypes.set(key, types)
	}
	for (const c of columns) {
		types.set(c.name, c.type)
		if (c.type.kind === "named") {
			member(catalogOf.domainColumns, named({ schema: c.type.schema, name: c.type.name })).add(key)
		}
	}
	return toasting(
		catalogOf,
		key,
		columns.map((c): ColumnMade => ({ kind: "typed", type: c.type }))
	)
}

/** The NOT NULL columns among `columns` of `table` (LockCatalog notNull): each but a partial projection's. */
const addNotNull = (
	catalogOf: LockCatalog,
	table: ObjectName,
	columns: ReadonlyArray<ColumnDef>
): void => {
	for (const c of columns) {
		if (c.generated.kind !== "partial") {
			member(catalogOf.notNull, relationKey(catalogOf, table)).add(c.name)
		}
	}
}

/** The index a key constraint is built under: the constraint's own name (index.c index_create via ATExecAddIndex). */
const addConstraint = (catalogOf: LockCatalog, table: ObjectName, c: TableConstraint): void => {
	const key = relationKey(catalogOf, table)
	let owned = catalogOf.constraints.get(key)
	if (owned === undefined) {
		owned = new Map()
		catalogOf.constraints.set(key, owned)
	}
	owned.set(c.name, c.kind)
	switch (c.kind) {
		case "primaryKey":
		case "unique":
			indexesOf(catalogOf, key).set(c.name, new Set(c.columns.map((k) => k.column)))
			return
		case "exclude":
			indexesOf(catalogOf, key).set(c.name, new Set(c.elements.map((e) => e.column)))
			return
		case "foreignKey": {
			const fk: LockForeignKey = {
				holder: { table: key, columns: new Set(c.columns.map((k) => k.column)) },
				target: {
					table: relationKey(catalogOf, c.references),
					columns: new Set(c.referencedColumns.map((k) => k.column))
				}
			}
			member(catalogOf.foreignKeys, fk.holder.table).add(fk)
			member(catalogOf.foreignKeys, fk.target.table).add(fk)
			return
		}
		case "check":
			return
	}
}

/** An ALTER TABLE's actions' facts, learned, each in its order. Returns the relation where a column they make may make
 * its TOAST relations (addColumns). */
const addAlteration = (
	catalogOf: LockCatalog,
	table: ObjectName,
	actions: ReadonlyArray<AlterTableAction>
): ReadonlyArray<string> => actions.flatMap((a) => addAlterationAction(catalogOf, table, a))

/** One ALTER TABLE action's facts, learned (addAlteration). */
const addAlterationAction = (
	catalogOf: LockCatalog,
	table: ObjectName,
	a: AlterTableAction
): ReadonlyArray<string> => {
	switch (a.kind) {
		case "addColumn":
			addNotNull(catalogOf, table, [a.column])
			return addColumns(catalogOf, table, [a.column])
		case "addColumnPlaceholder":
		case "addColumnDefault":
			member(catalogOf.defaults, relationKey(catalogOf, table)).add(a.column.name)
			member(catalogOf.notNull, relationKey(catalogOf, table)).add(a.column.name)
			return addColumns(catalogOf, table, [a.column])
		case "addColumnUnchecked":
			return addColumns(catalogOf, table, [a.column])
		case "setNotNull":
			member(catalogOf.notNull, relationKey(catalogOf, table)).add(a.column)
			return []
		case "alterColumnType":
			return addColumns(catalogOf, table, [{ name: a.column, type: a.type }])
		case "addConstraint":
			addConstraint(catalogOf, table, a.constraint)
			return []
		case "addConstraintUsingIndex": {
			const indexes = indexesOf(catalogOf, relationKey(catalogOf, table))
			indexes.set(a.name, indexes.get(a.index) ?? new Set())
			return []
		}
		case "dropColumn":
		case "dropDefault":
		case "validateConstraint":
		case "alterConstraintDeferral":
		case "dropConstraint":
		case "enableRowSecurity":
		case "disableRowSecurity":
		case "replicaIdentity":
		case "storage":
		case "setExpression":
		case "setCompression":
			return []
	}
}

/** A trigger's facts, added to `catalogOf`: its function and its name, each its table's. */
/** A rule capture a swap trades (LockCatalog twins): the function its trigger runs, and its twin. */
interface Twinned {
	readonly function: string
	readonly twin: string
}

/** A transition trigger's twin learned, where it names one (sql/ast.ts TriggerTwin). */
const learnTwin = (catalogOf: LockCatalog, s: CreateTransitionTrigger): void => {
	switch (s.twin.kind) {
		case "alone":
			return
		case "twin": {
			const key = relationKey(catalogOf, s.table)
			const twins = catalogOf.twins.get(key) ?? new Map<string, Twinned>()
			catalogOf.twins.set(
				key,
				twins.set(s.name, { function: named(s.function), twin: named(s.twin.function) })
			)
		}
	}
}

const learnTrigger = (
	catalogOf: LockCatalog,
	s: { readonly table: ObjectName; readonly name: string; readonly function: ObjectName }
): void => {
	const key = relationKey(catalogOf, s.table)
	member(catalogOf.triggers, key).add(named(s.function))
	member(catalogOf.triggerNames, key).add(s.name)
}

/**
 * One statement's facts, added to `catalogOf`: what a later statement's locks read of the installation. Returns each
 * relation the statement may make TOAST relations of (toasting): a relation it creates with a column asking them, a
 * stored table's of columns of what its query delivers, a live secret's of its bytea and a judge log's of its arrays,
 * and a table an ALTER gives such a column.
 */
const learn = (
	catalogOf: LockCatalog,
	s: SqlStatement | RecordedStatement
): ReadonlyArray<string> => {
	switch (s.kind) {
		case "createTable":
			madeAnew(catalogOf, s.table)
			addNotNull(catalogOf, s.table, s.columns)
			for (const c of tableConstraints(s)) {
				addConstraint(catalogOf, s.table, c)
			}
			for (const c of s.columns) {
				if (c.generated.kind !== "plain") {
					member(catalogOf.defaults, relationKey(catalogOf, s.table)).add(c.name)
				}
			}
			return addColumns(catalogOf, s.table, s.columns)
		case "alterTable":
			return addAlteration(catalogOf, s.table, s.actions)
		case "createIndex":
			indexesOf(catalogOf, relationKey(catalogOf, s.table)).set(
				s.name,
				new Set([
					...s.keys.flatMap((k) =>
						k.key.kind === "column" ? [k.key.column] : exprColumns([k.key.expr])
					),
					...s.include,
					...exprColumns(s.where)
				])
			)
			return []
		case "createStoredTable":
		case "storedTableShape":
			madeAnew(catalogOf, s.name)
			return addColumns(catalogOf, s.name, s.columns)
		case "crossedStoredTable": {
			const key = madeAnew(catalogOf, s.name)
			catalogOf.stored.set(key, queryNames(s.query))
			return toasting(catalogOf, key, [{ kind: "opaque", toast: "maybe" }])
		}
		case "createView":
			catalogOf.views.set(madeAnew(catalogOf, s.name), queryNames(s.query))
			return []
		case "createSecret":
		case "createJudgeMarker":
			return toasting(catalogOf, madeAnew(catalogOf, s.table), [{ kind: "opaque", toast: "held" }])
		case "createDomain":
			widenedDomain(
				catalogOf,
				named(s.name),
				s.base,
				s.constraints.reduce(
					(least, c) => Math.min(least, octetsBound(c)),
					Number.POSITIVE_INFINITY
				)
			)
			for (const c of s.constraints) {
				member(catalogOf.domainConstraints, named(s.name)).add(c.name)
			}
			if (s.base.kind === "named" && !s.base.array) {
				member(catalogOf.subdomains, named({ schema: s.base.schema, name: s.base.name })).add(
					named(s.name)
				)
			}
			return []
		case "alterDomain":
			learnDomainAction(catalogOf, named(s.name), s.action)
			return []
		case "createRowType":
			catalogOf.rowTypes.set(named(s.name), new Map(s.attributes.map((a) => [a.name, a.type])))
			return []
		case "alterRowType": {
			const attributes = catalogOf.rowTypes.get(named(s.name)) ?? new Map<string, TypeRef>()
			catalogOf.rowTypes.set(named(s.name), attributes.set(s.add.name, s.add.type))
			return []
		}
		case "createFunction":
			catalogOf.bodies.set(
				named(s.name),
				reachOf(s.language === "plpgsql" ? blockNames(s.body) : exprNames([s.body]))
			)
			return []
		case "createConstant":
			catalogOf.bodies.set(named(s.name), reachOf(exprNames([s.body])))
			return []
		case "replaceConstant":
			catalogOf.bodies.set(named(s.constant.name), reachOf(exprNames([s.constant.body])))
			return []
		case "recordedFunction":
			catalogOf.bodies.set(named(s.header.name), s.reach)
			return []
		case "recordedConstant":
		case "crossedConstant":
			catalogOf.bodies.set(named(s.header.name), s.reach)
			return []
		case "createDeclaredFunction":
		case "stubConstant":
			catalogOf.bodies.set(named(s.name), noReach)
			return []
		case "recordedDeclaredFunction":
			catalogOf.bodies.set(named(s.header.name), noReach)
			return []
		case "packConstant":
		case "recordedPack":
			catalogOf.bodies.set(named(s.function), noReach)
			return []
		case "createExtension":
			catalogOf.extensionSchemas.add(s.schema)
			return []
		case "createImmutableGuardTrigger": {
			learnTrigger(catalogOf, s)
			const key = relationKey(catalogOf, s.table)
			const guards = catalogOf.guards.get(key) ?? new Map<string, string>()
			catalogOf.guards.set(key, guards.set(s.name, named(s.function)))
			return []
		}
		case "createTransitionTrigger":
			learnTrigger(catalogOf, s)
			learnTwin(catalogOf, s)
			return []
		case "createConstraintTrigger":
			learnTrigger(catalogOf, s)
			member(catalogOf.constraintTriggers, relationKey(catalogOf, s.table)).add(s.name)
			return []
		case "createPolicy":
			member(catalogOf.policies, relationKey(catalogOf, s.table)).add(s.name)
			return []
		case "createPublication":
			catalogOf.publications.set(
				s.name,
				new Set(s.tables.map((t) => relationKey(catalogOf, t.table)))
			)
			return []
		case "alterPublication": {
			const tables = member(catalogOf.publications, s.name)
			if (s.action.kind === "dropTable") {
				tables.delete(relationKey(catalogOf, s.action.table))
			} else {
				tables.add(relationKey(catalogOf, s.action.table.table))
			}
			return []
		}
		case "rename":
			if (s.object === "TABLE" || s.object === "VIEW") {
				renamedRelation(catalogOf, s.name, { schema: s.name.schema, name: s.to })
			} else if (s.object === "FUNCTION") {
				const body = catalogOf.bodies.get(named(s.name))
				if (body !== undefined) {
					catalogOf.bodies.delete(named(s.name))
					catalogOf.bodies.set(named({ schema: s.name.schema, name: s.to }), body)
				}
			} else if (s.object === "INDEX") {
				for (const held of catalogOf.indexes.values()) {
					const columns = held.get(s.name.name)
					if (columns !== undefined) {
						held.set(s.to, columns)
					}
				}
			} else if (s.object === "DOMAIN" || s.object === "TYPE") {
				renamedDomain(catalogOf, s.name, { schema: s.name.schema, name: s.to })
			} else if (s.object === "PUBLICATION") {
				const tables = catalogOf.publications.get(s.name)
				if (tables !== undefined) {
					catalogOf.publications.delete(s.name)
					catalogOf.publications.set(s.to, tables)
				}
			}
			return []
		case "setSchema": {
			const to = { schema: s.to, name: s.name.name }
			switch (s.object) {
				case "TABLE":
				case "VIEW":
					renamedRelation(catalogOf, s.name, to)
					return []
				case "FUNCTION": {
					const body = catalogOf.bodies.get(named(s.name))
					if (body !== undefined) {
						catalogOf.bodies.delete(named(s.name))
						catalogOf.bodies.set(named(to), body)
					}
					return []
				}
				case "TYPE":
				case "DOMAIN":
					renamedDomain(catalogOf, s.name, to)
					return []
			}
		}
		case "renameConstraint": {
			const owned = catalogOf.constraints.get(named(s.table))
			const kind = owned?.get(s.from)
			if (owned !== undefined && kind !== undefined) {
				owned.set(s.to, kind)
				const indexes = indexesOf(catalogOf, named(s.table))
				const columns = indexes.get(s.from)
				if (ownsIndex[kind] && columns !== undefined) {
					indexes.set(s.to, columns)
				}
			}
			return []
		}
		case "renameOnTable": {
			const key = relationKey(catalogOf, s.table)
			const held =
				s.object === "TRIGGER"
					? [catalogOf.triggerNames, catalogOf.constraintTriggers]
					: [catalogOf.policies]
			for (const names of held) {
				const of = names.get(key)
				if (of?.delete(s.from) === true) {
					of.add(s.to)
				}
			}
			return []
		}
		case "renameColumn": {
			const types = catalogOf.columnTypes.get(named(s.table))
			const type = types?.get(s.from)
			if (types !== undefined && type !== undefined) {
				types.set(s.to, type)
			}
			const notNull = catalogOf.notNull.get(named(s.table))
			if (notNull?.has(s.from) === true) {
				notNull.add(s.to)
			}
			const indexes = catalogOf.indexes.get(named(s.table))
			for (const [index, columns] of indexes ?? []) {
				if (columns.has(s.from)) {
					indexes?.set(index, new Set([...columns, s.to]))
				}
			}
			const defaults = catalogOf.defaults.get(named(s.table))
			if (defaults?.has(s.from) === true) {
				defaults.add(s.to)
			}
			for (const fk of catalogOf.foreignKeys.get(named(s.table)) ?? []) {
				for (const end of endsAt(fk, named(s.table))) {
					if (end.columns.has(s.from)) {
						end.columns.add(s.to)
					}
				}
			}
			return []
		}
		case "revokeLoginGrants":
		case "adoptRole":
		case "endHolders":
		case "guardBracket":
		case "swapCaptures":
		case "alterDefaultPrivileges":
		case "alterRole":
		case "comment":
		case "createRole":
		case "createSchema":
		case "drop":
		case "dropFunction":
		case "dropIndex":
		case "dropPolicy":
		case "dropPublication":
		case "dropTrigger":
		case "grant":
		case "grantColumns":
		case "grantRole":
		case "handOverFunction":
		case "lockTable":
		case "fillStored":
		case "revoke":
		case "revokeRole":
		case "select":
		case "insert":
		case "update":
		case "delete":
		case "merge":
		case "begin":
		case "commit":
		case "rollback":
		case "setConstraintsImmediate":
			return []
	}
}

/**
 * What one statement removes, taken from `catalogOf` once its own locks are counted (transactionLocks), as `learn` adds
 * what it makes before: a table's indexes stand under its new name alone once it is renamed (renamedRelation learned
 * them there), and under none once it is dropped; an index or a key constraint renamed stands under its new name alone, an index a key takes
 * (ADD CONSTRAINT ... USING INDEX, which renames it to the key's name) under the key's, a column renamed is read
 * by its indexes under its new name alone, and an index dropped, by its own statement, its constraint's or its column's
 * drop, stands under none. An ALTER TABLE's actions are taken in their order, each one that makes a fact made again
 * after the removals before it, so a key dropped and added again under its name in one statement stands. So a later
 * statement, of this transaction or of a later file, counts each index that stands once, by the name it stands under.
 */
const settle = (catalogOf: LockCatalog, s: SqlStatement | RecordedStatement): void => {
	if (s.kind === "swapCaptures") {
		for (const c of swappedCaptures(catalogOf, s)) {
			const key = named(c.table)
			catalogOf.twins.get(key)?.set(c.name, { function: c.twin, twin: c.function })
			const fired = catalogOf.triggers.get(key)
			fired?.delete(c.function)
			fired?.add(c.twin)
		}
	} else if (s.kind === "dropTrigger") {
		catalogOf.twins.get(named(s.table))?.delete(s.name)
	} else if ((s.kind === "rename" || s.kind === "drop") && s.object === "TABLE") {
		catalogOf.indexes.delete(named(s.name))
	} else if (s.kind === "rename" && s.object === "INDEX") {
		for (const held of catalogOf.indexes.values()) {
			if (held.has(s.to)) {
				held.delete(s.name.name)
			}
		}
	} else if (s.kind === "renameConstraint") {
		const owned = catalogOf.constraints.get(named(s.table))
		if (owned?.has(s.to) === true) {
			owned.delete(s.from)
			catalogOf.indexes.get(named(s.table))?.delete(s.from)
		}
	} else if (s.kind === "renameColumn") {
		const indexes = catalogOf.indexes.get(named(s.table))
		for (const [index, columns] of indexes ?? []) {
			if (columns.has(s.from)) {
				indexes?.set(index, new Set([...columns].filter((c) => c !== s.from)))
			}
		}
	} else if (s.kind === "dropIndex") {
		for (const [key, held] of catalogOf.indexes) {
			if (catalogOf.names.get(key)?.schema === s.name.schema) {
				held.delete(s.name.name)
			}
		}
	} else if (s.kind === "alterTable") {
		const key = named(s.table)
		const indexes = catalogOf.indexes.get(key)
		const owned = catalogOf.constraints.get(key)
		for (const a of s.actions) {
			if (a.kind === "dropConstraint") {
				indexes?.delete(a.name)
				owned?.delete(a.name)
			} else if (a.kind === "dropColumn") {
				for (const [index, columns] of indexes ?? []) {
					if (columns.has(a.column)) {
						indexes?.delete(index)
						owned?.delete(index)
					}
				}
			} else {
				addAlteration(catalogOf, s.table, [a])
				if (a.kind === "addConstraintUsingIndex" && a.index !== a.name) {
					indexes?.delete(a.index)
				}
			}
		}
	}
}

/**
 * The facts of a relation renamed `to` learned under its new name as well, which PostgreSQL keeps under the relation's
 * OID whatever it is called: a later statement that names it so reads them. Its old name keeps them, so a statement
 * counted under either reads it whole, but its indexes, which stand under its new name alone once the rename is counted
 * (settle), as StandingIndexes reads them.
 */
const renamedRelation = (catalogOf: LockCatalog, from: ObjectName, to: ObjectName): void => {
	const was = named(from)
	const now = relationKey(catalogOf, to)
	const copy = <V>(map: Map<string, V>, fresh: (v: V) => V): void => {
		const known = map.get(was)
		if (known !== undefined) {
			map.set(now, fresh(known))
		}
	}
	copy(catalogOf.indexes, (v) => new Map(v))
	copy(catalogOf.views, (v) => v)
	copy(catalogOf.stored, (v) => v)
	copy(catalogOf.triggers, (v) => new Set(v))
	copy(catalogOf.triggerNames, (v) => new Set(v))
	copy(catalogOf.constraintTriggers, (v) => new Set(v))
	copy(catalogOf.guards, (v) => new Map(v))
	copy(catalogOf.twins, (v) => new Map(v))
	copy(catalogOf.columnTypes, (v) => new Map(v))
	copy(catalogOf.constraints, (v) => new Map(v))
	copy(catalogOf.notNull, (v) => new Set(v))
	copy(catalogOf.policies, (v) => new Set(v))
	copy(catalogOf.defaults, (v) => new Set(v))
	copy(catalogOf.toast, (v) => v)
	for (const tables of catalogOf.domainColumns.values()) {
		if (tables.has(was)) {
			tables.add(now)
		}
	}
	const moved = (end: ForeignKeyEnd): ForeignKeyEnd =>
		end.table === was ? { ...end, table: now } : end
	for (const fk of catalogOf.foreignKeys.get(was) ?? []) {
		const renamed: LockForeignKey = { holder: moved(fk.holder), target: moved(fk.target) }
		member(catalogOf.foreignKeys, renamed.holder.table).add(renamed)
		member(catalogOf.foreignKeys, renamed.target.table).add(renamed)
	}
}

/**
 * A domain renamed: what the catalog holds of it under its new name too, its base, its CHECKs and the tables a column of
 * it types, so a later drop of the domain under its new name counts its CHECKs (a migration renames a domain aside, then
 * drops it), its old name's kept for the rename's own count, which reads them after this.
 */
const renamedDomain = (catalogOf: LockCatalog, from: ObjectName, to: ObjectName): void => {
	const was = named(from)
	const now = named(to)
	const domain = catalogOf.domains.get(was)
	if (domain !== undefined) {
		catalogOf.domains.set(now, domain)
	}
	for (const map of [catalogOf.domainConstraints, catalogOf.domainColumns, catalogOf.subdomains]) {
		const known = map.get(was)
		if (known !== undefined) {
			map.set(now, new Set(known))
		}
	}
	for (const over of catalogOf.subdomains.values()) {
		if (over.has(was)) {
			over.add(now)
		}
	}
}

/**
 * The catalog a migration's transactions start from (LockCatalog): every fact the installation `installed` holds, the
 * previous snapshot's, before any of its files runs, each function's body by what its record keeps of its reach. What a
 * file creates, a function's new body among it, is learned as its statements are counted (transactionLocks), so count
 * the files of a migration in their order over one catalog.
 */
const lockCatalog = (installed: Iterable<SqlStatement | RecordedStatement>): LockCatalog => {
	const catalogOf = emptyCatalog()
	for (const s of installed) {
		learn(catalogOf, s)
	}
	return catalogOf
}

/**
 * What a statement over a relation of an installation locks beside the relation itself (physical/planned/graph.ts
 * PlannedRelation): `indexes`, how many indexes it stands with (LockCatalog `indexes`): a key's, a UNIQUE's or an
 * EXCLUDE's under its constraint, and each CREATE INDEX's, every one of which the
 * planner opens of a relation a statement scans or modifies (plancat.c get_relation_info); and `toast`, how many TOAST
 * relations a write of it may store a value in or delete one from (toastWritten): its TOAST table and its index, or
 * none. Each kept locked to the transaction's end (program/planned.ts lockedRelations).
 */
export interface RelationLocks {
	readonly indexes: number
	readonly toast: number
}

/**
 * What each relation of an installation locks beside itself (RelationLocks), by the relation's printed name (sql/print.ts
 * printObjectName), as its statements `installed` make it: every relation they name.
 */
export const installedLocks = (
	installed: Iterable<SqlStatement | RecordedStatement>
): ReadonlyMap<string, RelationLocks> => {
	const catalogOf = lockCatalog(installed)
	return new Map(
		[...catalogOf.names].map(
			([key, name]) =>
				[
					printObjectName(name),
					{
						indexes: catalogOf.indexes.get(key)?.size ?? 0,
						toast: toastWritten(catalogOf, key).length
					}
				] as const
		)
	)
}

/** A table constraint's kind as the catalog knows it (Locks `constraintKind`), or "uncatalogued" where it knows none. */
type CataloguedKind = TableConstraint["kind"] | "uncatalogued"

/**
 * The locks of one transaction, counted as its statements run: each statement's targets added (lockStatement), its
 * facts learned so the next statement reads them, and the functions already counted for their bodies remembered, so a
 * body run twice is read once.
 */
class Locks {
	readonly held = new Set<LockTarget>()
	readonly #catalog: LockCatalog
	readonly #ran = new Set<string>()
	readonly #read = new Set<string>()
	#transients = 0

	constructor(catalogOf: LockCatalog) {
		this.#catalog = catalogOf
	}

	/** The objects each name has stood for before the one it stands for now: a drop ends one, its locks kept. */
	readonly #ended = new Map<LockTarget, number>()

	/** The object each name a rename gave stands for: the one its old name stood for, of the same OID. */
	readonly #renamed = new Map<LockTarget, LockTarget>()

	/**
	 * The names whose object this transaction dropped and has made none of since: what the catalog still knows of a
	 * table, it learning no drop, is gone, so a later drop of the table drops none of it again.
	 */
	readonly #gone = new Set<LockTarget>()

	/** The target a name locks now: a name dropped and made again is another object, of another OID; a name a rename
	 * gave, the object renamed. */
	#live(t: LockTarget): LockTarget {
		const renamed = this.#renamed.get(t)
		if (renamed !== undefined) {
			return renamed
		}
		const ended = this.#ended.get(t) ?? 0
		return ended === 0 ? t : generationOf(t, ended)
	}

	/** An object renamed from `from` to `to`: `to` stands for it from now on, and `from` for nothing until something of
	 * its name is made. */
	rename(from: LockTarget, to: LockTarget): void {
		const object = this.#live(from)
		this.#renamed.delete(from)
		this.#ended.set(from, (this.#ended.get(from) ?? 0) + 1)
		this.#renamed.set(to, object)
		this.#gone.delete(to)
	}

	/** A relation renamed, with what is named after it: its row type, array type, TOAST relations and rule, and each
	 * constraint, trigger, policy and column default of it, keyed by its name. */
	renameRelation(from: ObjectName, to: ObjectName): void {
		const was = named(from)
		const now = named(to)
		this.rename(relation(from), relation(to))
		for (const kind of ["type", "arrayType", "toast", "toastIndex", "rule"] as const) {
			this.rename(target(kind, was), target(kind, now))
		}
		for (const c of this.#catalog.constraints.get(was)?.keys() ?? []) {
			this.rename(target("constraint", was, c), target("constraint", now, c))
		}
		for (const t of this.#catalog.triggerNames.get(was) ?? []) {
			this.rename(target("trigger", was, t), target("trigger", now, t))
		}
		for (const t of this.#catalog.constraintTriggers.get(was) ?? []) {
			this.rename(target("constraint", was, t), target("constraint", now, t))
		}
		for (const p of this.#catalog.policies.get(was) ?? []) {
			this.rename(target("policy", was, p), target("policy", now, p))
		}
		for (const d of this.#catalog.defaults.get(was) ?? []) {
			this.rename(target("columnDefault", was, d), target("columnDefault", now, d))
		}
	}

	/** Objects locked: each of its name now, one a statement makes, or one the transaction made after it dropped one. */
	add(targets: ReadonlyArray<LockTarget>): void {
		for (const t of targets) {
			this.#gone.delete(t)
			this.held.add(this.#live(t))
		}
	}

	/**
	 * Objects a statement drops: each locked, ACCESS EXCLUSIVE, and its lock kept to the end, the object gone, so a later
	 * statement that makes one of its name makes another (dependency.c AcquireDeletionLock); one this transaction dropped
	 * already, of no object since, is none to drop: a constraint, an index or a trigger dropped by its own statement and
	 * then with its table.
	 */
	dropped(targets: ReadonlyArray<LockTarget>): void {
		for (const t of targets) {
			if (this.#gone.has(t)) {
				continue
			}
			this.add([t])
			this.#renamed.delete(t)
			this.#ended.set(t, (this.#ended.get(t) ?? 0) + 1)
			this.#gone.add(t)
		}
	}

	/**
	 * A DROP INDEX: the index's table, which PostgreSQL locks before the index, ACCESS EXCLUSIVE or SHARE UPDATE
	 * EXCLUSIVE when concurrent, and keeps to the end (tablecmds.c RangeVarCallbackForDropRelation, IndexGetRelation),
	 * the table the catalog holds the index under; and the index, dropped. An IF EXISTS of no index standing finds no
	 * relation and locks none; a plain one of an index the catalog holds under no table is a defect of the catalog,
	 * which would count its table short.
	 */
	droppedIndex(s: DropIndex): void {
		const tables = [...this.#catalog.indexes].flatMap(([key, held]) => {
			const table = this.#catalog.names.get(key)
			return table?.schema === s.name.schema && held.has(s.name.name) ? [table] : []
		})
		if (tables.length === 0 && !s.ifExists) {
			defect(
				`DROP INDEX of ${s.name.schema}.${s.name.name}, which the lock catalog holds under no table`
			)
		}
		this.add(tables.map(relation))
		this.dropped([relation(s.name)])
	}

	/**
	 * Every index of a table, each dropped and built again under its name, of a new OID (tablecmds.c
	 * ATPostAlterTypeParse), and the NOT NULL constraint of `column`, the column retyped or re-expressed, where it holds
	 * one, dropped and made again unlocked (tablecmds.c RememberConstraintForRebuilding).
	 */
	rebuilt(table: ObjectName, column: string): void {
		const key = named(table)
		this.dropped(this.notNullOf(table, column))
		for (const index of this.#catalog.indexes.get(key)?.keys() ?? []) {
			this.dropped([indexOf(table, index)])
			this.add([indexOf(table, index)])
		}
		for (const [c, kind] of this.#catalog.constraints.get(key) ?? []) {
			if (ownsIndex[kind]) {
				this.dropped([target("constraint", key, c)])
				this.add([target("constraint", key, c)])
			}
		}
	}

	/** A dependency recorded on a named type: the type, and its array type where the array is named. */
	type(type: TypeRef): void {
		if (type.kind === "named") {
			const name = { schema: type.schema, name: type.name }
			this.add([type.array ? target("arrayType", named(name)) : typeOf(name)])
		}
	}

	/**
	 * A column of `type` a statement makes, a table's, a view's, a composite type's attribute, a column added or retyped,
	 * or a rewrite's transient table's: the dependency it records on its type (type), and the relation of each composite
	 * type its type reaches, which PostgreSQL opens as it checks the column (composites).
	 */
	column(type: TypeRef): void {
		this.type(type)
		if (type.kind === "named") {
			this.composites({ schema: type.schema, name: type.name }, new Set())
		}
	}

	/**
	 * The composite types a column of type `name` or of its array reaches, each of whose relations PostgreSQL opens as
	 * it checks the column (heap.c CheckAttributeType) and holds to the end of the transaction: a domain reaches what its
	 * base reaches, and a composite type, a CREATE TYPE AS type (LockCatalog rowTypes) or a table's row type
	 * (columnTypes), reaches itself and what each of its attributes' types reaches. The check locks no domain: a column
	 * of one records its dependency on the domain alone (type).
	 */
	composites(name: ObjectName, seen: Set<string>): void {
		const key = named(name)
		if (seen.has(key)) {
			return
		}
		seen.add(key)
		const domain = this.#catalog.domains.get(key)
		if (domain !== undefined) {
			if (domain.base.kind === "named") {
				this.composites({ schema: domain.base.schema, name: domain.base.name }, seen)
			}
			return
		}
		const attributes = this.#catalog.rowTypes.get(key) ?? this.#catalog.columnTypes.get(key)
		if (attributes === undefined) {
			return
		}
		this.add([relation(name)])
		for (const t of attributes.values()) {
			if (t.kind === "named") {
				this.composites({ schema: t.schema, name: t.name }, seen)
			}
		}
	}

	/** A function a statement creates with its header, `name` of `params` returning `returns`: it, its schema, the
	 * session role that owns it, pg_proc's TOAST relations, and each type its parameters and its results name. */
	function(
		name: ObjectName,
		params: ReadonlyArray<{ readonly type: TypeRef }>,
		returns: ReadonlyArray<TypeRef>
	): void {
		this.add([functionOf(name), namespace(name.schema), owner, ...toastedCatalog("pg_proc")])
		for (const t of [...params.map((p) => p.type), ...returns]) {
			this.type(t)
		}
	}

	/** A relation the transaction creates: it, its row type, its schema, the role that owns it, and pg_class's index on
	 * relfilenodes; its TOAST relations are the ones its facts made (learn). */
	created(name: ObjectName): void {
		this.add([relation(name), typeOf(name), namespace(name.schema), owner, relfilenodeIndex])
	}

	/**
	 * A crossed stored table (deploy/snapshot/recorded.ts CrossedStoredTable), which an earlier format's CREATE TABLE AS … WITH NO DATA defined from its query's target list, neither rewriting,
	 * planning nor running the query, nor storing it (createas.c ExecCreateTableAs, create_ctas_nodata): the table
	 * created, each relation the query names, which its parse opens, and its columns, each of a type its query delivers,
	 * as a view's are (queriedColumns).
	 */
	storedTable(name: ObjectName, read: Names): void {
		this.created(name)
		this.names(read, "parsed")
		for (const t of read.types) {
			this.add([typeOf(t)])
		}
		for (const t of read.arrays) {
			this.add([target("arrayType", named(t))])
		}
		this.queriedColumns(read)
	}

	/**
	 * The columns of a relation a query defines, a view's or a stored table's, each of a type the query delivers, one it
	 * names or a column type of what it reads: the composite types each type it names reaches, which the check of a
	 * column of the type opens (composites), its dependency on the type counted with the query's names; and every column
	 * type of what it reads, each as a column's (viewColumnTypes).
	 */
	queriedColumns(read: Names): void {
		for (const t of [...read.types, ...read.arrays]) {
			this.composites(t, new Set())
		}
		this.viewColumnTypes(read.reads, new Set())
	}

	/**
	 * The types of the columns of what a view reads, each of its own columns typed by one of them, which its row type's
	 * attributes record a dependency on (heap.c AddNewAttributeTuples) and check (column): every column type of each
	 * relation it reads, a view's and a stored table's through what its definition reads in turn.
	 */
	viewColumnTypes(reads: ReadonlyArray<ObjectName>, seen: Set<string>): void {
		for (const r of reads) {
			const key = named(r)
			if (seen.has(key)) {
				continue
			}
			seen.add(key)
			for (const t of this.#catalog.columnTypes.get(key)?.values() ?? []) {
				this.column(t)
			}
			const definition = this.#catalog.views.get(key) ?? this.#catalog.stored.get(key)
			if (definition !== undefined) {
				this.viewColumnTypes(definition.reads, seen)
			}
		}
	}

	/** Every index the catalog knows of a table, created before or by this transaction. */
	indexes(table: ObjectName): void {
		for (const index of this.#catalog.indexes.get(named(table))?.keys() ?? []) {
			this.add([indexOf(table, index)])
		}
	}

	/** A relation a query reads: it and its indexes, and a view's own reads (#opened). */
	read(name: ObjectName): void {
		this.add([relation(name)])
		this.indexes(name)
		this.#opened(name)
	}

	/** A relation a statement opens: a view's own reads, which the rewriter runs in its place, once; a stored table's
	 * definition never is (LockCatalog stored). */
	#opened(name: ObjectName): void {
		const key = named(name)
		if (this.#read.has(key)) {
			return
		}
		this.#read.add(key)
		const view = this.#catalog.views.get(key)
		if (view !== undefined) {
			this.names(view, "run")
		}
	}

	/**
	 * A table a statement updates, deletes from or merges into, or a body writes, its rows as `effects` says (a body's
	 * reach tells none apart, FunctionReach, so any write): it read, and what its write takes (#written).
	 */
	write(name: ObjectName, effects: ReadonlyArray<RowEffect>): void {
		this.read(name)
		this.#written(name, effects)
	}

	/**
	 * A table an INSERT writes: it, with every index of it where its ON CONFLICT names an arbiter, whose inference keeps
	 * each locked (plancat.c infer_arbiter_indexes), and none where it names none, the executor's locks of them released
	 * at the statement's end (execIndexing.c ExecCloseIndices); a view's own reads (#opened); and what its write takes
	 * (#written), its rows added and, under an ON CONFLICT DO UPDATE, its `updated` columns set.
	 */
	inserted(name: ObjectName, arbiter: boolean, updated: ReadonlyArray<RowEffect>): void {
		this.add([relation(name)])
		if (arbiter) {
			this.indexes(name)
		}
		this.#opened(name)
		this.#written(name, [adds, ...updated])
	}

	/**
	 * What a write of table `name` takes past the table: its TOAST relations where it may hold them (#toastHeld) and a
	 * row of it may pass TOAST_TUPLE_THRESHOLD (#toastWritten), which a row stored with a value out of line, or a row
	 * deleted or replaced that held one, keeps locked RowExclusive to the transaction's end (toast_internals.c
	 * toast_save_datum and toast_delete_datum close both NoLock); every trigger on it run; and the table at the other end
	 * of each foreign key one of its `effects` fires (fires) read, whose trigger queries it: no other, so the runner's
	 * update of its ledger's folder, which sets no folder's name, reads none of the ledger's files.
	 */
	#written(name: ObjectName, effects: ReadonlyArray<RowEffect>): void {
		const key = named(name)
		this.add(this.#toastWritten(key))
		for (const fn of this.#catalog.triggers.get(key) ?? []) {
			this.#ranBody(fn)
		}
		const defaults = this.#catalog.defaults.get(key) ?? new Set<string>()
		for (const fk of this.#catalog.foreignKeys.get(key) ?? []) {
			for (const [at, end, other] of [
				["holder", fk.holder, fk.target],
				["target", fk.target, fk.holder]
			] as const) {
				if (end.table === key && effects.some((e) => fires(e, at, end, defaults))) {
					this.#readKey(other.table)
				}
			}
		}
	}

	/** The relation of key `key` read (read), where the catalog knows its name. */
	#readKey(key: string): void {
		const name = this.#catalog.names.get(key)
		if (name !== undefined) {
			this.read(name)
		}
	}

	/** A function run: an extension's, which PostgreSQL runs as its own and which locks nothing counted; else its body
	 * (`#ranBody`). */
	run(fn: ObjectName): void {
		if (!this.#catalog.extensionSchemas.has(fn.schema)) {
			this.#ranBody(named(fn))
		}
	}

	/**
	 * A function of the installation's run, `key`: what its body reads, writes and calls, once (LockCatalog bodies). Every
	 * function a statement runs is one the installation before the migration holds, or one a statement counted before it
	 * created, so a body unknown here is a defect, never a count of nothing.
	 */
	#ranBody(key: string): void {
		if (this.#ran.has(key)) {
			return
		}
		this.#ran.add(key)
		this.reach(
			defined(this.#catalog.bodies.get(key), `the body of ${key}, a function a statement runs`)
		)
	}

	/** What a query or a body reaches as it runs: each relation it reads or writes, and every function it calls run. */
	reach(r: FunctionReach): void {
		for (const read of r.reads) {
			this.read(read)
		}
		for (const w of r.writes) {
			this.write(w, anyWrite)
		}
		for (const f of r.functions) {
			this.run(f)
		}
	}

	/**
	 * What a statement's expressions, query or body name: `run`, a query planned and run, each relation it reads or
	 * writes with its indexes and every function it calls run; `stored`, an expression stored in the catalog, each
	 * object it names locked as a dependency, its relations parsed (parse_relation.c parserOpenTable) and no index; or
	 * `parsed`, a query parsed alone, neither planned nor stored (createas.c create_ctas_nodata), each relation it names
	 * opened by its parse and nothing else it names, no index, function, operator or type: the parser locks none, and
	 * no dependency of the query is recorded.
	 */
	names(n: Names, how: "run" | "stored" | "parsed"): void {
		switch (how) {
			case "stored":
				for (const t of n.types) {
					this.add([typeOf(t)])
				}
				for (const t of n.arrays) {
					this.add([target("arrayType", named(t))])
				}
				for (const op of n.operators) {
					this.add([operatorOf(op)])
				}
				for (const r of [...n.reads, ...n.writes, ...n.regclasses]) {
					this.add([relation(r)])
				}
				for (const f of n.functions) {
					this.add([functionOf(f)])
				}
				return
			case "parsed":
				for (const r of [...n.reads, ...n.writes]) {
					this.add([relation(r)])
				}
				return
			case "run":
				this.reach(n)
				return
		}
	}

	/**
	 * A relation PostgreSQL creates and drops within the transaction, which leaves its locks behind: a rewrite's
	 * transient table (cluster.c make_new_heap), with its row type and array type, and the role that owns it, on which it
	 * records its owner (pg_shdepend.c shdepAddDependency). Each is a relation of its own, never one before it.
	 */
	transient(what: string): void {
		const n = String(++this.#transients)
		this.add([
			target("transient", n, what, "relation"),
			target("transient", n, what, "type"),
			target("transient", n, what, "array type"),
			relfilenodeIndex,
			owner
		])
	}

	/**
	 * The TOAST relations relation `key` may hold (LockCatalog toast), which its drop, its rewrite and a write of it
	 * take.
	 */
	#toastHeld(key: string): ReadonlyArray<LockTarget> {
		return relationToast(this.#catalog, key).held === "none" ? [] : toastRelations(key)
	}

	/** The TOAST relations a write of relation `key` may store a value in or delete one from (toastWritten), under the
	 * catalog as the draft leaves it so far. */
	#toastWritten(key: string): ReadonlyArray<LockTarget> {
		return toastWritten(this.#catalog, key)
	}

	/**
	 * A table whose storage options an ALTER TABLE sets or resets (sql/ast.ts AlterTableAction `storage`): its TOAST
	 * table where it may hold one, which tablecmds.c ATExecSetRelOptions opens under the statement's lock to set the same
	 * options on it ("repeat the whole exercise for the toast table"), its TOAST index untouched.
	 */
	relOptions(table: ObjectName): void {
		const key = named(table)
		this.add(relationToast(this.#catalog, key).held === "none" ? [] : [target("toast", key)])
	}

	/**
	 * A table whose Phase 3 computes a value for every row, or rewrites them (PhaseThree): its row type and its array type
	 * locked, as ATRewriteTables locks them before it reads a row (find_composite_type_dependencies).
	 */
	computed(table: ObjectName): void {
		this.add([typeOf(table), target("arrayType", named(table))])
	}

	/**
	 * A table rewritten: its rows copied into a transient table that takes its storage (transient), each column of which
	 * is made of its column's type as it is after the statement (column), its own row type and array type locked, every
	 * index rebuilt, and its TOAST relations made again: the transient's, made by its live columns, which the table takes
	 * as its own, its own dropped with the transient (cluster.c swap_relation_files swaps the two tables' links to them),
	 * as an index rebuilt is dropped and made again under its name (rebuilt).
	 */
	rewrite(table: ObjectName): void {
		const key = named(table)
		this.transient(`rewrite of ${key}`)
		this.computed(table)
		this.add([namespace(table.schema)])
		this.dropped(this.#toastHeld(key))
		const toast = relationToast(this.#catalog, key)
		this.#catalog.toast.set(key, { ...toast, held: rewrittenToast[toast.held] })
		this.add(this.#toastHeld(key))
		for (const t of this.#catalog.columnTypes.get(key)?.values() ?? []) {
			this.column(t)
		}
		this.indexes(table)
	}

	/**
	 * Every object a relation's drop takes with it (dependency.c findDependentObjects): its row type and array type, its
	 * TOAST relations where it may have them (LockCatalog toast), a view's rule, its indexes, constraints, its columns'
	 * NOT NULL constraints among them, triggers, policies and column defaults.
	 */
	dropTable(table: ObjectName): void {
		const key = named(table)
		this.dropped([
			relation(table),
			typeOf(table),
			target("arrayType", key),
			...this.#toastHeld(key),
			...(this.#catalog.views.has(key) ? [target("rule", key), ...deletedDatum("pg_rewrite")] : [])
		])
		if ((this.#catalog.defaults.get(key)?.size ?? 0) > 0) {
			this.add(deletedDatum("pg_attrdef"))
		}
		if ((this.#catalog.policies.get(key)?.size ?? 0) > 0) {
			this.add(deletedDatum("pg_policy"))
		}
		for (const index of this.#catalog.indexes.get(key)?.keys() ?? []) {
			this.dropped([indexOf(table, index)])
		}
		for (const [c, kind] of this.#catalog.constraints.get(key) ?? []) {
			this.droppedConstraint(table, c, kind)
		}
		for (const column of this.#catalog.notNull.get(key) ?? []) {
			this.dropped([notNullOf(table, column)])
		}
		for (const t of this.#catalog.triggerNames.get(key) ?? []) {
			this.droppedTrigger(table, t)
		}
		for (const p of this.#catalog.policies.get(key) ?? []) {
			this.dropped([target("policy", key, p)])
		}
		for (const d of this.#catalog.defaults.get(key) ?? []) {
			this.dropped([target("columnDefault", key, d)])
		}
	}

	/**
	 * The operator classes an index over `columns` of `table` takes by its method's default for each column's type,
	 * which its index records a dependency on (index.c index_create), an extension type's (extensionTypes).
	 */
	keyClasses(table: ObjectName, columns: ReadonlyArray<string>, method: string): void {
		for (const base of this.extensionTypes(table, columns)) {
			this.add([target("operatorClass", named(base), method)])
		}
	}

	/**
	 * The named type each of `columns` of `table` is of, through its domains, where it is no builtin: an extension's,
	 * whose operator classes and operators are unpinned as it is, where a builtin's are pinned.
	 */
	extensionTypes(table: ObjectName, columns: ReadonlyArray<string>): ReadonlyArray<ObjectName> {
		const types = this.#catalog.columnTypes.get(named(table))
		return columns.flatMap((column) => {
			const type = types?.get(column)
			return type === undefined ? [] : this.baseType(type)
		})
	}

	/** The named type a type is of, through its domains, where it is no builtin: an extension's; a builtin's none. */
	baseType(type: TypeRef): ReadonlyArray<ObjectName> {
		if (type.kind !== "named") {
			return []
		}
		const name = { schema: type.schema, name: type.name }
		const domain = this.#catalog.domains.get(named(name))
		return domain === undefined ? [name] : this.baseType(domain.base)
	}

	/**
	 * A constraint a statement makes or drops on `table`, with what PostgreSQL locks for it: of a foreign key, each
	 * equality operator its row names, the one of its referenced index's operator class for each key column
	 * (tablecmds.c ATAddForeignKeyConstraint), its conpfeqop, conppeqop and conffeqop one operator where both sides are
	 * of one type, an extension type's `=` unpinned (extensionTypes).
	 */
	constraint(table: ObjectName, c: TableConstraint, notValid: boolean): void {
		const key = named(table)
		switch (c.kind) {
			case "primaryKey":
			case "unique":
			case "exclude":
				this.add([indexOf(table, c.name), target("constraint", key, c.name), relfilenodeIndex])
				this.keyClasses(
					table,
					c.kind === "exclude" ? c.elements.map((e) => e.column) : c.columns.map((k) => k.column),
					c.kind === "exclude" ? "gist" : "btree"
				)
				return
			case "foreignKey":
				this.add([target("constraint", key, c.name), relation(c.references)])
				this.indexes(c.references)
				for (const base of this.extensionTypes(
					c.references,
					c.referencedColumns.map((k) => k.column)
				)) {
					this.add([operatorOf({ schema: base.schema, name: "=" })])
				}
				if (!notValid) {
					this.read(table)
					this.read(c.references)
				}
				return
			case "check":
				this.names(exprNames([domainPredicate(c)]), "stored")
				this.add([...toastedCatalog("pg_constraint")])
				return
		}
	}

	/** The kind of `table`'s constraint `name`, as the catalog knows it, or "uncatalogued" where it knows none. */
	constraintKind(table: ObjectName, name: string): CataloguedKind {
		return this.#catalog.constraints.get(named(table))?.get(name) ?? "uncatalogued"
	}

	/** A constraint dropped, or kept and redefined in place, with what it holds: its index, or a foreign key's target. */
	ownedBy(table: ObjectName, name: string, fate: "drops" | "keeps"): void {
		const kind = this.constraintKind(table, name)
		const index = kind !== "uncatalogued" && ownsIndex[kind] ? [indexOf(table, name)] : []
		if (fate === "drops") {
			this.droppedConstraint(table, name, kind)
			this.dropped(index)
			return
		}
		this.add([target("constraint", named(table), name), ...index])
		if (kind === "foreignKey") {
			this.joined(table)
		}
	}

	/**
	 * Trigger `name` of `table` dropped, by its own statement or its table's drop, with the pg_constraint row a constraint
	 * trigger holds of its name (LockCatalog constraintTriggers), which its drop deletes and locks.
	 */
	droppedTrigger(table: ObjectName, name: string): void {
		const key = named(table)
		this.dropped([
			target("trigger", key, name),
			...(this.#catalog.constraintTriggers.get(key)?.has(name) === true
				? [target("constraint", key, name)]
				: [])
		])
	}

	/** Column `column`'s default of `table` deleted, where the catalog holds one: its expression's row (deletedDatum). */
	droppedDefault(table: ObjectName, column: string): void {
		if (this.#catalog.defaults.get(named(table))?.has(column) === true) {
			this.add(deletedDatum("pg_attrdef"))
		}
	}

	/**
	 * Column `column` of `table` dropped (tablecmds.c ATExecDropColumn, a deletion of the column alone): what depends on
	 * it goes with it (dependency.c findDependentObjects), its default where it has one, its NOT NULL constraint, and
	 * each index that reads it (LockCatalog indexes) with the constraint it backs. No other index is rebuilt or locked.
	 */
	droppedColumn(table: ObjectName, column: string): void {
		const key = named(table)
		if (this.#catalog.defaults.get(key)?.has(column) === true) {
			this.dropped([target("columnDefault", key, column)])
		}
		this.droppedDefault(table, column)
		this.dropped(this.notNullOf(table, column))
		for (const [index, columns] of this.#catalog.indexes.get(key) ?? []) {
			if (!columns.has(column)) {
				continue
			}
			this.dropped([indexOf(table, index)])
			const kind = this.constraintKind(table, index)
			if (kind !== "uncatalogued" && ownsIndex[kind]) {
				this.droppedConstraint(table, index, kind)
			}
		}
	}

	/**
	 * Constraint `name` of `table`, of `kind`, dropped, by its own statement or its table's drop, with what its drop takes
	 * that is no relation of the table: a foreign key's four triggers (foreignKeyTriggers), and the tables a foreign key
	 * joins the table to, two of whose triggers stand on the table it references, each trigger's table opened ACCESS
	 * EXCLUSIVE to delete it (trigger.c RemoveTriggerById). A key's index its caller drops with the table's indexes. An
	 * ALTER TABLE ... DROP CONSTRAINT of a foreign key held its four triggers past the count before (test/pg/migrate
	 * lock-demand: a publish that drops R1's foreign key to R0's key to swap R0's key held 17 locks against 16).
	 */
	droppedConstraint(table: ObjectName, name: string, kind: CataloguedKind): void {
		this.dropped([
			target("constraint", named(table), name),
			...(kind === "foreignKey" ? foreignKeyTriggers(table, name) : []),
			...(kind === "check" ? deletedDatum("pg_constraint") : [])
		])
		if (kind === "foreignKey") {
			this.joined(table)
		}
	}

	/**
	 * The tables a foreign key joins `table` to, either way, each read with its indexes: a foreign key's validation
	 * queries the table it references beside its own, each with every index the planner opens (ri_triggers.c
	 * RI_Initial_Check, then plancat.c get_relation_info), which its transaction keeps.
	 */
	joinedRead(table: ObjectName): void {
		for (const other of this.#joinedTo(table)) {
			this.#readKey(other)
		}
	}

	/** The tables a foreign key joins `table` to, either way, each locked. */
	joined(table: ObjectName): void {
		for (const other of this.#joinedTo(table)) {
			const name = this.#catalog.names.get(other)
			if (name !== undefined) {
				this.add([relation(name)])
			}
		}
	}

	/** The keys of the tables a foreign key joins `table` to, either way, each once. */
	#joinedTo(table: ObjectName): ReadonlySet<string> {
		const key = named(table)
		return new Set(
			[...(this.#catalog.foreignKeys.get(key) ?? [])].flatMap((fk) =>
				[fk.holder, fk.target].flatMap((end) => (end.table === key ? [] : [end.table]))
			)
		)
	}

	/**
	 * What validating a domain's constraint locks (typecmds.c validateDomainCheckConstraint over get_rels_with_domain,
	 * which recurses into every domain over it): the array type of the domain and of each domain over it, at any depth,
	 * and every relation a column of any of them types, a view's or a stored table's among them, with the row type and
	 * array type of each, which a value of the domain may be stored inside (find_composite_type_dependencies). It locks
	 * no type of the domain's own: a CHECK's validation records no dependency (typecmds.c AlterDomainValidateConstraint),
	 * where its addition and its drop lock the domain's type.
	 */
	domainTables(domain: ObjectName): void {
		const domains = new Set<string>()
		const over = (key: string): void => {
			if (!domains.has(key)) {
				domains.add(key)
				for (const sub of this.#catalog.subdomains.get(key) ?? []) {
					over(sub)
				}
			}
		}
		over(named(domain))
		const tables = new Set<string>()
		for (const key of domains) {
			this.add([target("arrayType", key)])
			for (const t of this.#catalog.domainColumns.get(key) ?? []) {
				tables.add(t)
			}
		}
		const typed = (key: string): boolean => tables.has(key)
		const viewed = [...this.#catalog.views, ...this.#catalog.stored].flatMap(([key, definition]) =>
			definition.reads.some((r) => typed(named(r))) ? [key] : []
		)
		for (const t of [...tables, ...viewed]) {
			const name = this.#catalog.names.get(t)
			if (name !== undefined) {
				this.add([relation(name), typeOf(name), target("arrayType", t)])
			}
		}
	}

	/** A value coerced to a type of a type modifier, which PostgreSQL does by the type's length coercion function, of the
	 * type's own name (parse_coerce.c coerce_type_typmod): a dependency of the expression that coerces. */
	typmodCast(type: TypeRef): void {
		if (type.kind === "named" && type.typmod.length > 0) {
			this.add([functionOf({ schema: type.schema, name: type.name })])
		}
	}

	/** Column `column` of `table`'s NOT NULL constraint, where it holds one (LockCatalog notNull). */
	notNullOf(table: ObjectName, column: string): ReadonlyArray<LockTarget> {
		return this.#catalog.notNull.get(named(table))?.has(column) === true
			? [notNullOf(table, column)]
			: []
	}

	/** The rule captures of `swap`'s scope that name a twin (swappedCaptures). */
	swapped(swap: SwapCaptures): ReturnType<typeof swappedCaptures> {
		return swappedCaptures(this.#catalog, swap)
	}

	/**
	 * The guards of `bracket`'s scope the installation holds (LockCatalog guards), each its table, its trigger's name,
	 * one of the bracket's guards', and its function.
	 */
	guarded(bracket: GuardBracket): ReadonlyArray<{
		readonly table: ObjectName
		readonly name: string
		readonly function: string
	}> {
		const names = new Set(bracket.guards.map((g) => g.name))
		const schemas = guardedSchemas(bracket.scope)
		const tables =
			bracket.scope.kind === "tables"
				? bracket.scope.tables
				: [...this.#catalog.guards.keys()].flatMap((key) => {
						const table = this.#catalog.names.get(key)
						return table !== undefined && schemas.has(table.schema) ? [table] : []
					})
		return tables.flatMap((table) =>
			[...(this.#catalog.guards.get(named(table)) ?? [])].flatMap(([name, fn]) =>
				names.has(name) ? [{ table, name, function: fn }] : []
			)
		)
	}

	publication(name: string): ReadonlyArray<ObjectName> {
		return [...(this.#catalog.publications.get(name) ?? [])].flatMap((t) => {
			const n = this.#catalog.names.get(t)
			return n === undefined ? [] : [n]
		})
	}

	domainConstraints(domain: ObjectName): ReadonlyArray<string> {
		return [...(this.#catalog.domainConstraints.get(named(domain)) ?? [])]
	}

	/**
	 * Whether `type` is a domain a CHECK holds, its own or a domain's it is over (typcache.c DomainHasConstraints, which
	 * reads the domain's every constraint and its base domains'): a column added of it is checked against every stored
	 * row, so ALTER TABLE rewrites the table, its value, a default's or NULL, coerced to the domain at each (tablecmds.c
	 * ATExecAddColumn sets AT_REWRITE_DEFAULT_VAL for "coercion to a domain with constraints").
	 */
	domainChecked(type: TypeRef): boolean {
		if (type.kind !== "named" || type.array) {
			return false
		}
		const name = named({ schema: type.schema, name: type.name })
		const domain = this.#catalog.domains.get(name)
		return (
			domain !== undefined &&
			((this.#catalog.domainConstraints.get(name)?.size ?? 0) > 0 ||
				this.domainChecked(domain.base))
		)
	}

	/** What `s` makes learned (learn), and the TOAST relations it may make locked: a relation's it creates, a table's an
	 * ALTER gives a column that may be stored out of line where it held none (toasting). */
	learn(s: SqlStatement | RecordedStatement): void {
		this.add(learn(this.#catalog, s).flatMap(toastRelations))
	}

	settle(s: SqlStatement | RecordedStatement): void {
		settle(this.#catalog, s)
	}
}

/**
 * What an ALTER TABLE's Phase 3 does to its table (tablecmds.c ATRewriteTables): nothing (`keeps`); compute a new
 * column's value, a default or a generation, for every row (`computes`, the table's newvals), which locks the table's
 * row type and the types over it, its array type among them (find_composite_type_dependencies), though the rows stay
 * where they are; or rewrite every row into a new heap (`rewrites`, Locks rewrite), which locks them too.
 */
type PhaseThree = "keeps" | "computes" | "rewrites"

/**
 * An ALTER TABLE subcommand's locks beyond its table's (lockStatement's alterTable), and what its Phase 3 does
 * (PhaseThree). A column added with no value to compute locks neither the table's row type nor its array type, which
 * the added attribute changes in pg_attribute alone, and its table's TOAST relations where it makes them, which its
 * facts tell (Locks learn); one added with a default computes its value, which locks both (ATExecAddColumn's newvals).
 */
const alterationLocks = (locks: Locks, table: ObjectName, a: AlterTableAction): PhaseThree => {
	const key = named(table)
	switch (a.kind) {
		case "addColumn":
		case "addColumnUnchecked":
			locks.column(a.column.type)
			if (a.column.generated.kind === "plain") {
				return locks.domainChecked(a.column.type) ? "rewrites" : "keeps"
			}
			locks.typmodCast(a.column.type)
			locks.names(
				exprNames(
					a.column.generated.kind === "partial"
						? [a.column.generated.when, a.column.generated.expr]
						: [a.column.generated.expr]
				),
				"stored"
			)
			locks.add(toastedCatalog("pg_attrdef"))
			return "rewrites"
		case "addColumnPlaceholder":
			locks.column(a.column.type)
			locks.typmodCast(a.column.type)
			locks.add(toastedCatalog("pg_attrdef"))
			return locks.domainChecked(a.column.type) ? "rewrites" : "computes"
		case "addColumnDefault":
			locks.column(a.column.type)
			locks.typmodCast(a.column.type)
			locks.names(exprNames([a.default]), "stored")
			locks.add(toastedCatalog("pg_attrdef"))
			return locks.domainChecked(a.column.type) ? "rewrites" : "computes"
		case "setNotNull":
		case "enableRowSecurity":
		case "disableRowSecurity":
		case "replicaIdentity":
			return "keeps"
		case "storage":
			locks.relOptions(table)
			return "keeps"
		case "setCompression":
			locks.indexes(table)
			return "keeps"
		case "dropColumn":
			locks.droppedColumn(table, a.column)
			return "keeps"
		case "dropDefault":
			locks.dropped([target("columnDefault", key, a.column)])
			locks.droppedDefault(table, a.column)
			return "keeps"
		case "alterColumnType":
			locks.column(a.type)
			locks.rebuilt(table, a.column)
			if (a.using.kind === "expr") {
				locks.names(exprNames([a.using.expr]), "stored")
			}
			return "rewrites"
		case "setExpression":
			locks.rebuilt(table, a.column)
			locks.names(
				exprNames(
					a.generation.kind === "partial"
						? [a.generation.when, a.generation.expr]
						: [a.generation.expr]
				),
				"stored"
			)
			locks.add(toastedCatalog("pg_attrdef"))
			return "rewrites"
		case "addConstraint":
			locks.constraint(table, a.constraint, a.notValid)
			return "keeps"
		case "addConstraintUsingIndex":
			locks.add([indexOf(table, a.index), target("constraint", key, a.name)])
			return "keeps"
		case "validateConstraint":
			if (locks.constraintKind(table, a.name) === "foreignKey") {
				locks.read(table)
				locks.ownedBy(table, a.name, "keeps")
				locks.joinedRead(table)
			}
			return "keeps"
		case "alterConstraintDeferral":
			locks.ownedBy(table, a.name, "keeps")
			return "keeps"
		case "dropConstraint":
			locks.ownedBy(table, a.name, "drops")
			return "keeps"
	}
}

/**
 * What an INSERT names but the table it writes, which no query of it reads (Locks inserted): what it names (dmlNames),
 * the one read its table's own name adds taken out, so a source that reads the table reads it still.
 */
const insertedNames = (s: Insert): Names => {
	const names = dmlNames(s)
	const own = named(s.table)
	const at = names.reads.findIndex((r) => named(r) === own)
	return at === -1 ? names : { ...names, reads: names.reads.filter((_, i) => i !== at) }
}

/** What one statement locks and keeps, by kind (see the header), added to `locks`: a recorded function or constant as
 * the drift check replays it, its header with a stub body (deploy/snapshot/recorded.ts replayedStatement). */
const lockStatement = (locks: Locks, s: SqlStatement | RecordedStatement): void => {
	switch (s.kind) {
		case "recordedFunction":
			locks.function(s.header.name, s.header.params, returnedTypes(s.header.returns))
			locks.add([target("language", "plpgsql")])
			return
		case "recordedDeclaredFunction":
			locks.function(s.header.name, s.header.params, [
				"setOf" in s.header.returns ? s.header.returns.setOf : s.header.returns
			])
			locks.add([target("language", "plpgsql")])
			return
		case "recordedConstant":
		case "crossedConstant":
			locks.function(s.header.name, s.header.params, [s.header.returns])
			return
		case "stubConstant":
			locks.function(s.name, s.params, [s.returns])
			return
		case "createSchema":
			locks.add([owner])
			return
		case "createTable": {
			locks.created(s.table)
			for (const c of s.columns) {
				locks.column(c.type)
				if (c.generated.kind === "plain") {
					continue
				}
				locks.typmodCast(c.type)
				locks.names(
					exprNames(
						c.generated.kind === "partial"
							? [c.generated.when, c.generated.expr]
							: [c.generated.expr]
					),
					"stored"
				)
				locks.add(toastedCatalog("pg_attrdef"))
			}
			for (const c of tableConstraints(s)) {
				locks.constraint(s.table, c, true)
			}
			return
		}
		case "alterTable": {
			locks.add([relation(s.table)])
			const phases = new Set(s.actions.map((a) => alterationLocks(locks, s.table, a)))
			if (phases.has("rewrites")) {
				locks.rewrite(s.table)
			} else if (phases.has("computes")) {
				locks.computed(s.table)
			}
			return
		}
		case "rename":
			switch (s.object) {
				case "TABLE":
				case "VIEW":
					locks.add([relation(s.name)])
					locks.renameRelation(s.name, { schema: s.name.schema, name: s.to })
					return
				case "INDEX":
					locks.add([relation(s.name)])
					locks.rename(relation(s.name), relation({ schema: s.name.schema, name: s.to }))
					return
				case "DOMAIN":
				case "TYPE": {
					const to = { schema: s.name.schema, name: s.to }
					locks.add([typeOf(s.name)])
					locks.rename(typeOf(s.name), typeOf(to))
					locks.rename(target("arrayType", named(s.name)), target("arrayType", named(to)))
					for (const c of locks.domainConstraints(s.name)) {
						locks.rename(
							target("domainConstraint", named(s.name), c),
							target("domainConstraint", named(to), c)
						)
					}
					return
				}
				case "ROLE":
					locks.add([target("role", s.name)])
					locks.rename(target("role", s.name), target("role", s.to))
					return
				case "SCHEMA":
					locks.add([namespace(s.name)])
					locks.rename(namespace(s.name), namespace(s.to))
					return
				case "PUBLICATION":
					locks.add([target("publication", s.name)])
					locks.rename(target("publication", s.name), target("publication", s.to))
					return
				case "FUNCTION": {
					const to = functionOf({ schema: s.name.schema, name: s.to })
					locks.add([functionOf(s.name), namespace(s.name.schema), ...toastedCatalog("pg_proc")])
					locks.rename(functionOf(s.name), to)
					for (const t of s.args) {
						locks.type(t)
					}
					return
				}
			}
		case "setSchema": {
			const to = { schema: s.to, name: s.name.name }
			switch (s.object) {
				case "TABLE":
				case "VIEW":
					locks.add([relation(s.name), namespace(s.to)])
					locks.renameRelation(s.name, to)
					return
				case "TYPE":
				case "DOMAIN":
					locks.add([typeOf(s.name), namespace(s.to)])
					locks.rename(typeOf(s.name), typeOf(to))
					locks.rename(target("arrayType", named(s.name)), target("arrayType", named(to)))
					for (const c of locks.domainConstraints(s.name)) {
						locks.rename(
							target("domainConstraint", named(s.name), c),
							target("domainConstraint", named(to), c)
						)
					}
					return
				case "FUNCTION": {
					locks.add([
						functionOf(s.name),
						namespace(s.name.schema),
						namespace(s.to),
						...toastedCatalog("pg_proc")
					])
					locks.rename(functionOf(s.name), functionOf(to))
					for (const t of s.args) {
						locks.type(t)
					}
					return
				}
			}
		}
		case "renameColumn":
			locks.add([relation(s.table)])
			locks.rename(
				target("columnDefault", named(s.table), s.from),
				target("columnDefault", named(s.table), s.to)
			)
			locks.rename(notNullOf(s.table, s.from), notNullOf(s.table, s.to))
			return
		case "renameOnTable": {
			const key = named(s.table)
			const kind = s.object === "TRIGGER" ? "trigger" : "policy"
			locks.add([relation(s.table), target(kind, key, s.from)])
			locks.rename(target(kind, key, s.from), target(kind, key, s.to))
			return
		}
		case "renameConstraint": {
			locks.add([relation(s.table)])
			const kind = locks.constraintKind(s.table, s.from)
			const key = named(s.table)
			if (kind !== "uncatalogued" && ownsIndex[kind]) {
				locks.add([indexOf(s.table, s.from)])
				locks.rename(indexOf(s.table, s.from), indexOf(s.table, s.to))
			}
			locks.rename(target("constraint", key, s.from), target("constraint", key, s.to))
			return
		}
		case "createDomain":
			locks.add([typeOf(s.name), namespace(s.name.schema), owner])
			locks.type(s.base)
			locks.names(exprNames(s.constraints.map(domainPredicate)), "stored")
			if (s.constraints.length > 0) {
				locks.add(toastedCatalog("pg_constraint"))
			}
			return
		case "alterDomain":
			switch (s.action.kind) {
				case "addConstraint":
					locks.add([typeOf(s.name)])
					locks.names(exprNames([domainPredicate(s.action.constraint)]), "stored")
					locks.add(toastedCatalog("pg_constraint"))
					if (!s.action.notValid) {
						locks.domainTables(s.name)
					}
					return
				case "validateConstraint":
					locks.domainTables(s.name)
					return
				case "dropConstraint":
					locks.add([typeOf(s.name)])
					locks.dropped([target("domainConstraint", named(s.name), s.action.name)])
					locks.add(deletedDatum("pg_constraint"))
					return
			}
		case "createIndex":
			locks.add([relation(s.table), indexOf(s.table, s.name), relfilenodeIndex])
			locks.keyClasses(
				s.table,
				s.keys.flatMap((k) =>
					k.key.kind === "column" && k.opclass === "default" ? [k.key.column] : []
				),
				s.method
			)
			for (const k of s.keys) {
				if (k.key.kind === "expr") {
					locks.names(exprNames([k.key.expr]), "stored")
				}
				if (k.opclass !== "default") {
					locks.add([target("operatorClass", named(k.opclass))])
				}
			}
			if (s.where.length > 0 || s.keys.some((k) => k.key.kind === "expr")) {
				locks.names(exprNames(s.where), "stored")
				locks.add(toastedCatalog("pg_index"))
			}
			return
		case "dropIndex":
			locks.droppedIndex(s)
			return
		case "createStoredTable":
		case "storedTableShape":
			locks.created(s.name)
			for (const c of s.columns) {
				locks.column(c.type)
			}
			return
		case "crossedStoredTable":
			locks.storedTable(s.name, queryNames(s.query))
			return
		case "createView": {
			const read = queryNames(s.query)
			locks.created(s.name)
			locks.names(read, "stored")
			locks.queriedColumns(read)
			locks.add(toastedCatalog("pg_rewrite"))
			return
		}
		case "createPolicy":
			locks.add([relation(s.table), target("role", s.role), ...toastedCatalog("pg_policy")])
			locks.names(exprNames(policyFilters(s.admits)), "stored")
			return
		case "dropPolicy":
			locks.add([relation(s.table), ...deletedDatum("pg_policy")])
			locks.dropped([target("policy", named(s.table), s.name)])
			return
		case "drop":
			switch (s.object) {
				case "TABLE":
					locks.dropTable(s.name)
					return
				case "VIEW":
					locks.dropTable(s.name)
					return
				case "TYPE":
					locks.dropped([relation(s.name), typeOf(s.name), target("arrayType", named(s.name))])
					return
				case "DOMAIN":
					locks.dropped([typeOf(s.name), target("arrayType", named(s.name))])
					for (const c of locks.domainConstraints(s.name)) {
						locks.dropped([
							target("domainConstraint", named(s.name), c),
							...deletedDatum("pg_constraint")
						])
					}
					return
				case "ROLE":
					locks.dropped([target("role", s.name)])
					return
				case "SCHEMA":
					locks.dropped([namespace(s.name)])
					return
			}
		case "dropFunction":
			locks.dropped([functionOf(s.name)])
			locks.add(deletedDatum("pg_proc"))
			for (const t of s.name.args) {
				locks.type(t)
			}
			return
		case "dropTrigger":
			locks.add([relation(s.table)])
			locks.droppedTrigger(s.table, s.name)
			return
		case "createFunction":
			locks.function(s.name, s.params, returnedTypes(s.returns))
			switch (s.language) {
				case "plpgsql":
					locks.add([target("language", "plpgsql")])
					return
				case "sql":
					locks.names(exprNames([s.body]), "stored")
					return
			}
		case "createDeclaredFunction":
			locks.function(s.name, s.params, ["setOf" in s.returns ? s.returns.setOf : s.returns])
			if (s.language === "plpgsql") {
				locks.add([target("language", "plpgsql")])
			}
			return
		case "handOverFunction":
			locks.add([functionOf(s.name), namespace(s.name.schema), target("role", s.owner), owner])
			return
		case "createRowType":
			locks.created(s.name)
			for (const a of s.attributes) {
				locks.column(a.type)
			}
			return
		case "alterRowType":
			locks.add([relation(s.name)])
			locks.column(s.add.type)
			return
		case "adoptRole":
			locks.add([target("role", s.role), owner, catalog("pg_auth_members")])
			return
		case "revokeLoginGrants":
			locks.add([target("role", s.role), catalog("pg_database"), catalog("pg_shdepend")])
			return
		case "endHolders":
			locks.add(endHoldersLocks)
			return
		case "packConstant":
		case "recordedPack":
			locks.function(s.function, [], [])
			return
		case "createConstant":
			locks.function(s.name, s.params, [s.returns])
			locks.names(exprNames([s.body]), "stored")
			return
		case "replaceConstant":
			locks.add([
				functionOf(s.constant.name),
				namespace(s.constant.name.schema),
				...toastedCatalog("pg_proc")
			])
			for (const p of s.constant.params) {
				locks.type(p.type)
			}
			locks.type(s.constant.returns)
			locks.names(exprNames([s.constant.body]), "stored")
			return
		case "createImmutableGuardTrigger":
		case "createTransitionTrigger":
			locks.add([relation(s.table), functionOf(s.function)])
			return
		case "createConstraintTrigger":
			locks.add([
				relation(s.table),
				functionOf(s.function),
				target("constraint", named(s.table), s.name)
			])
			return
		case "createPublication":
			locks.add([target("publication", s.name), owner])
			for (const t of s.tables) {
				locks.add([relation(t.table)])
			}
			return
		case "alterPublication":
			locks.add([
				target("publication", s.name),
				relation(s.action.kind === "dropTable" ? s.action.table : s.action.table.table)
			])
			return
		case "dropPublication":
			locks.dropped([target("publication", s.name)])
			for (const t of locks.publication(s.name)) {
				locks.add([relation(t)])
			}
			return
		case "createSecret":
		case "createJudgeMarker":
			locks.created(s.table)
			return
		case "swapCaptures":
			for (const c of locks.swapped(s)) {
				locks.add([relation(c.table)])
				locks.dropped([target("trigger", named(c.table), c.name)])
				locks.add([target("function", c.twin)])
			}
			locks.add(swapReads)
			return
		case "guardBracket":
			for (const g of locks.guarded(s)) {
				locks.add([relation(g.table)])
				switch (s.side) {
					case "unguard":
						locks.dropped([target("trigger", named(g.table), g.name)])
						break
					case "reguard":
						locks.add([target("function", g.function)])
						break
				}
			}
			locks.add(bracketReads[s.side])
			return
		case "createRole":
			locks.add([target("role", s.name), owner, catalog("pg_authid"), catalog("pg_auth_members")])
			return
		case "alterRole":
			locks.add([target("role", s.name), catalog("pg_db_role_setting")])
			return
		case "grantRole":
			locks.add([target("role", s.role), target("role", s.to), owner, catalog("pg_auth_members")])
			return
		case "revokeRole":
			locks.add([target("role", s.role), target("role", s.from), owner, catalog("pg_auth_members")])
			return
		case "grant":
		case "revoke": {
			const grantees = s.kind === "grant" ? s.to : s.from
			for (const g of grantees) {
				if (g.kind === "role") {
					locks.add([target("role", g.name)])
				}
			}
			grantedLocks(locks, s.on)
			return
		}
		case "grantColumns":
			locks.add([target("role", s.to), relation(s.table)])
			return
		case "alterDefaultPrivileges":
			locks.add([target("advisory", "database")])
			for (const g of s.from) {
				if (g.kind === "role") {
					locks.add([target("role", g.name)])
				}
			}
			return
		case "createExtension":
			locks.add([target("advisory", "database"), target("extension", s.name), namespace(s.schema)])
			return
		case "lockTable":
			for (const t of s.tables) {
				locks.add([relation(t)])
			}
			return
		case "comment":
			commentLocks(locks, s.on)
			locks.add(commentCatalog(s))
			return
		case "select":
			locks.names(queryNames(s), "run")
			return
		case "insert":
			locks.names(insertedNames(s), "run")
			locks.inserted(s.table, s.onConflict.kind !== "none", conflictUpdates(s.onConflict))
			return
		case "update":
			locks.names(dmlNames(s), "run")
			locks.write(s.table, [setsOf(s.set)])
			return
		case "delete":
			locks.names(dmlNames(s), "run")
			locks.write(s.table, [removes])
			return
		case "merge":
			locks.names(dmlNames(s), "run")
			locks.write(
				s.table,
				s.whens.flatMap((w) => mergeEffects(w.action))
			)
			return
		case "fillStored":
			locks.names(queryNames(s.query), "run")
			locks.inserted(s.table, false, [])
			return
		case "begin":
		case "commit":
		case "rollback":
		case "setConstraintsImmediate":
			return
	}
}

/**
 * The objects a GRANT or REVOKE names, each locked ACCESS SHARE as it is resolved (aclchk.c objectNamesToOids, through
 * get_object_address or RangeVarGetRelid); one on the database or a schema runs after the database lock.
 */
const grantedLocks = (
	locks: Locks,
	on: Extract<SqlStatement, { readonly kind: "grant" }>["on"]
): void => {
	switch (on.kind) {
		case "TABLE":
			for (const n of on.names) {
				locks.add([relation(n)])
			}
			return
		case "SCHEMA":
			locks.add([target("advisory", "database")])
			for (const n of on.names) {
				locks.add([namespace(n)])
			}
			return
		case "DOMAIN":
		case "TYPE":
			for (const n of on.names) {
				locks.add([typeOf(n)])
			}
			return
		case "FUNCTION":
			for (const n of on.names) {
				locks.add([functionOf(n)])
			}
			return
	}
}

/**
 * The catalog a COMMENT writes its text into, which it keeps locked RowExclusive to the transaction's end (PostgreSQL
 * 19 comment.c CreateComments and CreateSharedComments open it RowExclusiveLock and close it NoLock), with its TOAST
 * table and index where its row can pass TOAST_TUPLE_THRESHOLD (laws/model/rows.ts toastTupleThresholdBytes), the
 * only rows whose text PostgreSQL stores out of line (toastedCatalog): the text is the statement's own, so its row's
 * bytes are known, and a comment of a few words, every one grizzle writes, never touches the TOAST table, where
 * counting it at every comment stated two locks no comment takes. pg_description for an object of the database,
 * pg_shdescription for a role, a shared object. The one reading of where a comment's text lies.
 *
 * A drop's deletion of its object's comment holds nothing past its statement: dependency.c deleteOneObject's
 * DeleteComments, DeleteSecurityLabel and DeleteInitPrivs each close their catalog with the mode they opened it in,
 * which releases the lock (pg_description, pg_seclabel, pg_init_privs; DROP ROLE's DeleteSharedComments and
 * DeleteSharedSecurityLabel alike, pg_shdescription and pg_shseclabel), so no lock of them stands between two
 * statements, and none is counted for a drop.
 */
const commentCatalog = (
	comment: Extract<SqlStatement, { readonly kind: "comment" }>
): ReadonlyArray<LockTarget> => {
	const shared = comment.on.kind === "ROLE"
	const name = shared ? "pg_shdescription" : "pg_description"
	/** The comment's row: its object's OID, its catalog's OID, a column's number but a role's, and the text whole. */
	const row = [
		{ bytes: typlens.oid, align: typlens.oid, nullable: false },
		{ bytes: typlens.oid, align: typlens.oid, nullable: false },
		...(shared ? [] : [{ bytes: typlens.int4, align: typlens.int4, nullable: false }]),
		{ bytes: varlenaHeaderBytes + utf8Length(comment.text), align: typlens.int4, nullable: false }
	]
	return [catalog(name), ...(rowsMayPass(row) ? toastedCatalog(name) : [])]
}

/** The object a COMMENT locks, and the relation it lives on (objectaddress.c get_object_address, which locks the
 * relation of a relation's part and then the object itself, ShareUpdateExclusiveLock). */
const commentLocks = (
	locks: Locks,
	on: Extract<SqlStatement, { readonly kind: "comment" }>["on"]
): void => {
	switch (on.kind) {
		case "SCHEMA":
			locks.add([namespace(on.name)])
			return
		case "ROLE":
			locks.add([target("role", on.name)])
			return
		case "TABLE":
		case "VIEW":
		case "INDEX":
			locks.add([relation(on.name)])
			return
		case "DOMAIN":
		case "TYPE":
			locks.add([typeOf(on.name)])
			return
		case "COLUMN":
			locks.add([relation(on.relation)])
			return
		case "CONSTRAINT":
			locks.add([relation(on.on), target("constraint", named(on.on), on.name)])
			return
		case "TRIGGER":
			locks.add([relation(on.on), target("trigger", named(on.on), on.name)])
			return
		case "POLICY":
			locks.add([relation(on.on), target("policy", named(on.on), on.name)])
			return
		case "DOMAIN CONSTRAINT":
			locks.add([typeOf(on.domain), target("domainConstraint", named(on.domain), on.name)])
			return
		case "FUNCTION":
			locks.add([functionOf(on.name)])
			return
	}
}

/**
 * One step of a migration's transaction as its locks are counted: a statement; a table's fill, an UPDATE of it at the
 * reviewer's values (deploy/diff/plan.ts Action fill); or a law's violation check, its query planned and run.
 */
type LockedStep =
	| { readonly kind: "statement"; readonly statement: SqlStatement | RecordedStatement }
	| { readonly kind: "fill"; readonly table: ObjectName }
	| { readonly kind: "check"; readonly query: OperandSelect }

/**
 * The locks a transaction of `steps` holds at its end, its most (see the header), under the installation `catalogOf`
 * knows: every target each step locks, its own transaction id among them. The catalog grows by what each statement
 * creates, so a statement after it reads it.
 */
const transactionLocks = (
	steps: Iterable<LockedStep>,
	catalogOf: LockCatalog
): ReadonlySet<LockTarget> => {
	const locks = new Locks(catalogOf)
	locks.add([transactionLock])
	for (const step of steps) {
		switch (step.kind) {
			case "statement":
				locks.learn(step.statement)
				lockStatement(locks, step.statement)
				locks.settle(step.statement)
				break
			case "fill":
				locks.write(step.table, [everyColumnSet])
				break
			case "check":
				locks.names(queryNames(step.query), "run")
				break
		}
	}
	return locks.held
}

/** The text a lock target is spelled in by a diagnostic: its kind and its names. */
export const lockTargetText = (t: LockTarget): string => {
	const [parts = "", generation] = t.split(generationSeparator)
	const [kind = "", ...names] = parts.split(partSeparator)
	const text = names.length === 0 ? kind : `${kind} ${names.map((n) => quoteIdent(n)).join(".")}`
	return generation === undefined ? text : `${text}, made again ${generation}`
}

const statementStep = (statement: SqlStatement | RecordedStatement): LockedStep => ({
	kind: "statement",
	statement
})

/** The steps a draft holds, as its file spells them (render/sql.ts spellAction): a table's alteration is its ALTER TABLE
 * and the DROP DEFAULT of each column it adds at a placeholder, a loss its statement, which runs once written in. */
const draftSteps = (d: Draft): ReadonlyArray<LockedStep> => {
	switch (d.kind) {
		case "statement":
			return [statementStep(d.statement)]
		case "alteration":
			return alterationStatements(d.table, d.actions).map(statementStep)
		case "fill":
			return [{ kind: "fill", table: d.table }]
		case "violation":
			return [{ kind: "check", query: d.query }]
		case "reviewerRecheck":
			switch (d.part.kind) {
				case "refill":
					return [statementStep(d.part.refill.statement)]
				case "checks":
					return d.part.checks.map((c): LockedStep => ({ kind: "check", query: c.query }))
			}
		case "zones":
			return []
		case "loss":
			return [statementStep(d.statement)]
		case "confirm":
			return d.keep.map(statementStep)
	}
}

/** The largest of `sets`, by size: the transaction of the most locks. */
const largest = (sets: ReadonlyArray<ReadonlySet<LockTarget>>): ReadonlySet<LockTarget> =>
	sets.reduce((most, set) => (set.size > most.size ? set : most), new Set<LockTarget>())

/**
 * The locks of the transaction of each file of a migration of `schema` that holds the most of them, in file order, its
 * drafts counted as drafted: a transactional file's one transaction, the ledger's lock first and its rows last, as the
 * apply runner sends it (adapter/migrate/apply.ts runFile); of a no-transaction file's statements each alone and its
 * rows' transaction, the largest. Its rows are `rows`: the rows one run's transaction recorded, or every row the runner
 * may record (runnerRows), as a stated count holds them. The files are
 * counted in their order over `catalogOf`, so a file reads what the files before it create.
 */
export const fileLockSets = (input: {
	readonly schema: string
	readonly catalog: LockCatalog
	readonly files: ReadonlyArray<DraftFile>
	readonly rows: ReadonlyArray<RunnerRow>
}): ReadonlyArray<{ readonly file: DraftFile; readonly locks: ReadonlySet<LockTarget> }> => {
	const runner = runnerStatements(input.schema)
	const exclusive = statementStep(runner.exclusive)
	const rows = input.rows.map((r) => statementStep(runner.rows[r]))
	return input.files.map((file) => {
		const steps = file.drafts.flatMap(draftSteps)
		const locks = file.transaction
			? transactionLocks([exclusive, ...steps, ...rows], input.catalog)
			: largest([
					transactionLocks([exclusive, ...rows], input.catalog),
					...steps.map((step) => transactionLocks([step], input.catalog))
				])
		return { file, locks }
	})
}

/**
 * The catalog a migration from `previous` counts its files over (lockCatalog): the previous snapshot's every recorded
 * statement, with the TOAST each table of the previous installation may hold of a column it dropped (droppedToast).
 */
export const migrationCatalog = (previous: InstallationState): LockCatalog =>
	droppedToast(
		lockCatalog([
			...previous.manifest.objects.flatMap((o) => o.ddl),
			...previous.manifest.publicRevokes,
			...roleDefaultStatements(previous.manifest.roleDefaults)
		]),
		previous
	)

/**
 * `catalogOf`, learned of `previous`'s statements, with what each of its tables may hold of TOAST past what its live
 * columns ask (LockCatalog toast): its statements make each table as created fresh, of its live columns alone, and a
 * table that dropped a column used an attribute number past them (SnapshotHeading attnums), of a column whose type no
 * record keeps, which may have asked the TOAST relations PostgreSQL keeps past its drop. Each such number asks maybe.
 */
const droppedToast = (catalogOf: LockCatalog, previous: InstallationState): LockCatalog => {
	for (const r of Object.values(previous.theory.relations).flatMap((x) =>
		x.kind === "relation" ? [x] : []
	)) {
		const key = named({ schema: levelSchemaOf(previous, r), name: r.ident })
		const live = defined(
			catalogOf.columnTypes.get(key),
			`the columns of ${key}, a stored relation's table`
		)
		toasting(
			catalogOf,
			key,
			Array.from({ length: r.attnums - live.size }, (): ColumnMade => ({
				kind: "opaque",
				toast: "maybe"
			}))
		)
	}
	return catalogOf
}

/**
 * The indexes standing as a migration's files run, in their order (LockCatalog `indexes`): the previous installation's,
 * then each one a statement of the migration creates, under a key's constraint or by its own CREATE INDEX, or renames,
 * learned once the statement ran. What a data step bound against the target reads through must stand where the step
 * runs (deploy/render/advise.ts), or PostgreSQL plans it by none of its advice.
 */
export class StandingIndexes {
	readonly #catalog: LockCatalog

	constructor(previous: InstallationState) {
		this.#catalog = migrationCatalog(previous)
	}

	/** Whether `index` stands now, an index of a table of its schema. */
	stands(index: ObjectName): boolean {
		for (const [key, held] of this.#catalog.indexes) {
			if (held.has(index.name) && this.#catalog.names.get(key)?.schema === index.schema) {
				return true
			}
		}
		return false
	}

	/** What `draft`'s statements make learned (diff/plan.ts draftedStatements): it ran. */
	ran(draft: Draft): void {
		for (const statement of draftedStatements(draft)) {
			learn(this.#catalog, statement)
			settle(this.#catalog, statement)
		}
	}
}

/**
 * The locks the drift check's transaction holds where it replays the objects of `snapshot` `replayed` takes into its
 * scratch schemas (adapter/admission/drift.ts replayBound), every one of them where the schema holds no proof, as the
 * check of its first migration does: each object's statements as the snapshot records them, a function by its header,
 * created over an empty catalog in install order.
 */
export const replayLocks = (
	snapshot: InstallationState,
	replayed: (ident: string) => boolean
): number =>
	transactionLocks(
		snapshot.manifest.objects.flatMap((o) => (replayed(o.ident) ? o.ddl.map(statementStep) : [])),
		lockCatalog([])
	).size

/** The types a function's result names beyond the catalog's own: a set's row type, or each column of its table. */
const returnedTypes = (returns: CreateFunction["returns"]): ReadonlyArray<TypeRef> =>
	typeof returns === "string"
		? []
		: "table" in returns
			? returns.table.map((c) => c.type)
			: [returns.setOf]
