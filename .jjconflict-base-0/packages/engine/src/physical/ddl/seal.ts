/**
 * The seal of every sealed unit (schema/api.ts sealed): every row of every member of the unit at its key k is inserted
 * by one transaction, the one that inserted the first of them at k, which founds the unit there. It holds against every
 * insert, a served program's and a role's direct SQL alike, at every isolation level.
 *
 * Which transaction founded k is recorded where it is founded, by its 64-bit id: each sealed unit has a founding table,
 * its key and `__founder` xid8, keyed by its key, which nothing but its members' seal guards writes or reads; and each
 * member a seal trigger, at the end of every statement that inserts into it:
 *
 *   CREATE TABLE "<schema>"."<founding of U>" ("<k1>" <base 1> NOT NULL, …, "__founder" xid8 NOT NULL,
 *     CONSTRAINT "<founding key>" PRIMARY KEY ("<k1>", …))
 *   REVOKE ALL ON TABLE "<schema>"."<founding of U>" FROM PUBLIC
 *   CREATE OR REPLACE FUNCTION "<schema>"."<seal guard of M>"() RETURNS trigger … SECURITY DEFINER AS $$
 *   DECLARE "__foreign" xid8;
 *   BEGIN
 *     WITH "founded" AS (INSERT INTO "<schema>"."<founding of U>" AS "r2" ("<k1>", …, "__founder")
 *         SELECT DISTINCT "r1"."<m1>", …, pg_catalog.pg_current_xact_id() FROM "news" AS "r1"
 *         ON CONFLICT ("<k1>", …) DO SELECT RETURNING "r2"."__founder" AS "c1")
 *       SELECT "r3"."c1" FROM "founded" AS "r3" WHERE "r3"."c1" <> pg_catalog.pg_current_xact_id()
 *       INTO "__foreign";
 *     IF pg_catalog.num_nonnulls("__foreign") > 0 THEN
 *       RAISE EXCEPTION '…' USING ERRCODE = 'foreign_key_violation', CONSTRAINT = '__sealed',
 *         SCHEMA = TG_TABLE_SCHEMA, TABLE = TG_TABLE_NAME, HINT = '…';
 *     END IF;
 *     RETURN NEW;
 *   END $$
 *   CREATE TRIGGER "__sealed" AFTER INSERT ON <M> REFERENCING NEW TABLE AS "news" FOR EACH STATEMENT
 *     EXECUTE FUNCTION "<schema>"."<seal guard of M>"()
 *
 * One statement founds each key the statement inserted at that no transaction has founded, under the inserting
 * transaction's id, and returns each key's founding row, the one it founded or the one already there, which ON CONFLICT
 * DO SELECT fetches at the tuple its arbiter's probe found (PostgreSQL 19, nodeModifyTable.c ExecInsert,
 * ExecOnConflictSelect); the guard refuses the statement where one of them holds another transaction as its founder.
 * The founding table is read by its key's arbiter alone, one probe a distinct key the statement inserted at, never by a
 * scan any plan chooses: each statement's work is its delta's, whatever the founding table holds.
 *
 * Why it is exact. pg_current_xact_id() is the 64-bit id of the top-level transaction, inside a subtransaction too
 * (PostgreSQL 19, src/backend/utils/adt/xid8funcs.c pg_current_xact_id, GetTopFullTransactionId), and no two
 * transactions of a cluster ever hold one, so a founding row holds its transaction's id however deep in savepoints or
 * PL/pgSQL exception blocks it was written, and stands exactly where the row that founded it stands: a savepoint rolled
 * back takes both, and the key is founded again by the next row inserted there. A key some transaction founded is
 * founded by no other: its founding row's key refuses a second, and an insert that meets one in flight waits for its
 * transaction to end (nodeModifyTable.c's speculative insertion), then finds it committed and returns it, or finds it
 * gone and founds the key itself. DO SELECT fetches the row its arbiter found under SnapshotAny (ExecOnConflictSelect,
 * table_tuple_fetch_row_version), so at READ COMMITTED it reads the founder of the row its insert waited for; under a
 * transaction snapshot, a direct writer's REPEATABLE READ, a founding row committed past the snapshot refuses its insert
 * with 40001 (ExecCheckTupleVisible). Comparing the members' xmin instead is not
 * exact: a row inserted inside a savepoint holds the subtransaction's xid, which no SQL function relates to its
 * top-level transaction, and xmin is 32 bits, which a frozen row keeps as it was inserted (heap_getsysattr reads the
 * raw xmin), so an old row's xmin can equal a later transaction's own.
 *
 * A refusal raises 23503, the inserted row's key referencing no unit its transaction founded, under `__sealed` on the
 * member's table, which the installation maps to the unit's seal law (`sealConstraintLaws`, physical/install/plan.ts
 * constraintLaws), so a refused write names the law, and lawsOf lists it (program/laws.ts). The check is no constraint
 * PostgreSQL defers: SET CONSTRAINTS changes nothing of it, and it refuses the statement that breaks the seal.
 *
 * A migration that creates a founding table fills it from every member that may hold rows (`foundingFill`,
 * deploy/diff/diff.ts structure.foundings): each key a member holds a row at, founded by the migration's own
 * transaction, which has ended before any write reads it, so no later transaction adds a row under a unit stored before
 * its seal. Its key columns are the members' key columns' base types (ir/physical.ts lawColumnType): their values are
 * the members', which their columns' domains checked.
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	headNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { CheckedSchema } from "#compiler/analysis/schema.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import type { Identifier, RelationIdent } from "#compiler/core/ids.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { compareStrings } from "#compiler/core/order.ts"
import type { LawField, RelationInfo } from "#compiler/ir/law.ts"
import { lawColumnType, scalarCompression } from "#compiler/ir/physical.ts"
import type { PhysicalReason } from "#compiler/ir/products.ts"
import type { TableConstraintLaw } from "#compiler/laws/model/model.ts"
import type { InstallBuilder, KeyedTable } from "#compiler/physical/ddl/context.ts"
import {
	definerTrigger,
	revokedFromPublic,
	revokeExecute,
	thisTransaction,
	triggerRefusal
} from "#compiler/physical/ddl/definer.ts"
import type { InstallNames } from "#compiler/physical/ddl/names.ts"
import { recordedLaw } from "#compiler/runtime/law-entry.ts"
import type { Owned, SealedUnit, UnitMember } from "#compiler/schema/own.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import {
	type ColumnDef,
	type ConflictAction,
	type CreateTable,
	type CreateTransitionTrigger,
	type Expr,
	type FromItem,
	type Insert,
	type ObjectName,
	type OperandSelect,
	type PlDeclaration,
	type PlFunction,
	type PlStatement,
	type Revoke,
	type Target,
	transitionTables
} from "#compiler/sql/ast.ts"
import {
	binary,
	builtinColumn,
	call,
	col,
	cte,
	cteRefAs,
	distinctCore,
	exists,
	and,
	eq,
	gt,
	lit,
	not,
	objectName,
	or,
	select,
	simpleSelect,
	table,
	target,
	targetAs,
	types,
	withOf
} from "#compiler/sql/build.ts"
import { assignments, ungenerated } from "#compiler/sql/generation.ts"
import { writtenSublink } from "#compiler/sql/written.ts"
import type { RecordedLaw } from "#compiler/types/changeset/changeset.ts"

/** A sealed unit's seal law: the unit, the law's identity, and what it states, with its statement's catalog entry. */
export interface SealLaw {
	readonly unit: SealedUnit
	readonly id: Identifier<"sealLaw">
	readonly described: RecordedLaw
}

/** The seal law of every sealed unit of `owned`, by unit name. */
export const sealLaws = (owned: Owned): ReadonlyArray<SealLaw> =>
	[...owned.units.values()]
		.toSorted((a, b) => compareStrings(a.name, b.name))
		.flatMap((unit): ReadonlyArray<SealLaw> =>
			unit.sealed
				? [
						{
							unit,
							id: identifierOf(identity.sealLaw(unit.name)),
							described: recordedLaw({ kind: "sealed", unit: unit.name }, unit.entry)
						}
					]
				: []
		)

/** The constraint every seal guard's refusal reports, its member's seal trigger's name on its table. */
const sealTriggerName: Identifier<"sealTrigger"> = identifierOf(identity.sealTrigger())

/** The table identifier of the stored relation `relation` of `owned`, a unit's member. */
const memberTable = (owned: Owned, relation: string): RelationIdent => {
	const r = owned.relations[relation]
	if (r?.kind !== "relation") {
		defect(`a unit's member ${relation} is a stored relation`)
	}
	return r.ident
}

/**
 * The constraint map's entry of each sealed unit's member's seal trigger (laws/model/model.ts TableConstraintLaw): the
 * name its refusal reports on the member's table, which a write of the member raises, under the unit's seal law.
 */
export const sealConstraintLaws = (owned: Owned): ReadonlyArray<TableConstraintLaw> =>
	sealLaws(owned).flatMap((law) =>
		law.unit.members.map((m): TableConstraintLaw => ({
			kind: "seal",
			name: sealTriggerName,
			owner: memberTable(owned, m.relation),
			laws: [{ law: law.id, described: law.described }]
		}))
	)

/** The founding table of the sealed unit `unit`, in the installation's internals schema. */
export const foundingTableOf = (names: InstallNames, unit: string): ObjectName =>
	objectName(names.schema, identifierOf(identity.founding(unit)))

/** The founding table's column of each key's founding transaction. */
const founderColumn: Identifier<"founder"> = identifierOf(identity.founder())

/**
 * The founding table's column of the judge run of the founding transaction that read each key (`foundingProbes`): a
 * UUID, `marks.unjudged` where no run of it has read the key, a run's own (physical/ddl/rules.ts, drawn by
 * gen_random_uuid at the run's start) once one has, `marks.settled` where a migration's fill founded it.
 */
const judgedColumn: Identifier<"foundingJudged"> = identifierOf(identity.foundingJudged())

/**
 * The judged marks no judge run draws (`judgedColumn`): the nil UUID, a key no run of its founding transaction has read,
 * and the max UUID, a key a migration's fill founded, its members' rows and its stored relations' rows already there,
 * each read as a run of an earlier transaction would have read it. A run's mark is a version 4 UUID (gen_random_uuid,
 * RFC 9562), its version bits 0100, so it is neither.
 */
const marks = {
	unjudged: lit.text("00000000-0000-0000-0000-000000000000", types.uuid),
	settled: lit.text("ffffffff-ffff-ffff-ffff-ffffffffffff", types.uuid)
} as const

/** The fields of `member` holding its unit's key, in the heading's order, as the checked schema types them. */
const keyFieldsOf = (
	checked: CheckedSchema,
	member: UnitMember
): NonEmptyReadonlyArray<LawField> => {
	const relation: RelationInfo = defined(
		checked.relations.get(member.relation),
		`the stored relation ${member.relation}`
	)
	return mapNonEmpty(member.fields, (name) =>
		defined(
			relation.fields.find((f) => f.name === name),
			`the field ${relation.name}.${name}`
		)
	)
}

/** The key columns of `member`, its unit's key's, in the heading's order. */
const keyColumnsOf = (checked: CheckedSchema, member: UnitMember): NonEmptyReadonlyArray<string> =>
	mapNonEmpty(keyFieldsOf(checked, member), (f) => f.column)

/** The founding table of `unit` over its first member's key columns, which every member's are by name and type. */
const foundingTable = (
	b: InstallBuilder,
	unit: SealedUnit,
	first: UnitMember,
	name: ObjectName
): CreateTable => {
	const keys = keyFieldsOf(b.checked, first)
	const columns: NonEmptyReadonlyArray<ColumnDef> = [
		...mapNonEmpty(keys, (f): ColumnDef => {
			const { type, collation } = lawColumnType(b.names, f.type)
			return {
				name: f.column,
				type,
				collation,
				compression: scalarCompression(f.type),
				generated: { kind: "plain" }
			}
		}),
		builtinColumn(founderColumn, types.xid8),
		builtinColumn(judgedColumn, types.uuid)
	]
	return {
		kind: "createTable",
		persistence: "logged",
		table: name,
		columns,
		primaryKey: {
			kind: "primaryKey",
			name: b.name(identity.foundingKey(unit.name)),
			columns: mapNonEmpty(keys, (f) => ({ column: f.column, withoutOverlaps: false }))
		},
		secondary: []
	}
}

/** The alias of the rows a seal's statement reads, of the founding table it writes, and of the founding rows it returns. */
const [rows, founded, returned] = ["r1", "r2", "r3"] as const

/** The founding rows a seal guard's founding returns (`founding`), one for each key its statement inserted at, and
 * their one column, each row's founder, under the name a nested column takes. */
const [foundedRows, foundedFounder] = ["founded", "c1"] as const

/** The seal guard's variable of the founder of a key its statement inserted at that another transaction founded. */
const foreignFounder = "__foreign"

/**
 * What a founding does at a key its transaction or another has founded (`founding`), by its use: a migration's fill
 * nothing; a seal guard's returns the key's founding row, the one it founds or the one its arbiter's probe found, so its
 * founder is read through that probe and no other read (ON CONFLICT DO SELECT, PostgreSQL 19 nodeModifyTable.c
 * ExecOnConflictSelect), each row's founder its one column.
 */
const foundings = {
	fill: { action: { kind: "doNothing" }, returning: [], judged: marks.settled },
	guard: {
		action: { kind: "doSelect", where: [] },
		returning: [targetAs(col(founded, founderColumn), foundedFounder)],
		judged: marks.unjudged
	}
} as const satisfies Record<
	string,
	{
		readonly action: ConflictAction
		readonly returning: ReadonlyArray<Target>
		readonly judged: Expr
	}
>

/** A founding's use (`foundings`). */
type Founded = keyof typeof foundings

/**
 * The founding of each key of `from`'s rows, read under the alias `rows` by its key columns `keys`, that no transaction
 * has founded, under this transaction's id, into the founding table `into` over `foundingKeys`, as its use `at` does
 * at a founded key (`foundings`): a seal guard's of the rows its statement inserted, and a migration's fill of the rows a
 * member holds.
 */
const founding = (
	into: ObjectName,
	foundingKeys: NonEmptyReadonlyArray<string>,
	keys: NonEmptyReadonlyArray<string>,
	from: FromItem,
	at: Founded
): Insert => ({
	kind: "insert",
	with: { kind: "none" },
	table: into,
	alias: { kind: "as", name: founded },
	onConflict: { kind: "columns", columns: foundingKeys, action: foundings[at].action },
	returning: foundings[at].returning,
	columns: [...foundingKeys, founderColumn, judgedColumn],
	source: {
		kind: "query",
		query: select(
			distinctCore(
				[
					...mapNonEmpty(keys, (k) => target(col(rows, k))),
					target(thisTransaction),
					target(foundings[at].judged)
				],
				[from],
				[]
			)
		)
	}
})

/**
 * The fill of the founding table of `unit` from its member `member`'s table, which a migration runs as it creates the
 * founding table beside a member that may hold rows (deploy/diff/diff.ts): each key the member holds a row at, founded
 * by the migration's transaction. A fresh installation's members hold none.
 */
export const foundingFill = (
	names: InstallNames,
	checked: CheckedSchema,
	unit: SealedUnit,
	member: UnitMember
): Insert => {
	const keys = keyColumnsOf(checked, member)
	const memberName = names.relation(member.relation)
	return founding(
		foundingTableOf(names, unit.name),
		keys,
		keys,
		table(memberName.schema, memberName.name, rows),
		"fill"
	)
}

/**
 * The seal guard's body over a member of `unit` whose key columns are `keys` (see the header), the founding table
 * `into` keyed by `foundingKeys`: one statement, the founding of each key the statement inserted at, returning each
 * key's founding row, the one it founds or the one its arbiter's probe found, and of them a founder other than this
 * transaction into `foreignFounder`, none where every key is this transaction's; and the refusal where one is.
 */
const guardBody = (
	unit: SealedUnit,
	into: ObjectName,
	foundingKeys: NonEmptyReadonlyArray<string>,
	keys: NonEmptyReadonlyArray<string>
): {
	readonly declare: ReadonlyArray<PlDeclaration>
	readonly body: NonEmptyReadonlyArray<PlStatement>
} => {
	const inserted: FromItem = { kind: "transition", table: transitionTables.news, alias: rows }
	const foreign: OperandSelect = {
		...simpleSelect(
			[target(col(returned, foundedFounder))],
			[cteRefAs(foundedRows, returned)],
			[binary("<>", col(returned, foundedFounder), thisTransaction)]
		),
		with: withOf([cte(foundedRows, founding(into, foundingKeys, keys, inserted, "guard"))])
	}
	/** Whether a key the statement inserted at is founded by another transaction: `foreignFounder` holds its founder. */
	const foreignFound = gt(
		call("num_nonnulls", [{ kind: "plVar", name: foreignFounder }]),
		lit.int(0, types.integer)
	)
	return {
		declare: [{ name: foreignFounder, type: types.xid8 }],
		body: [
			{ kind: "into", statement: foreign, into: [foreignFounder] },
			{
				kind: "if",
				branches: [
					{
						condition: foreignFound,
						body: [
							triggerRefusal({
								errcode: "foreign_key_violation",
								constraint: { kind: "constraint", name: sealTriggerName },
								message: `a row of sealed unit ${unit.name} is inserted at a key another transaction founded`,
								hint: `insert every row of unit ${unit.name} at a key in the transaction that inserts the first of them`
							})
						]
					}
				],
				else: []
			}
		]
	}
}

/**
 * The founding probes of a sealed unit, which the rule judge's parts call (physical/ddl/rules.ts partBody) over the
 * unit's keys a run touched, one array a key column (`keys`) and the run's mark, a UUID it drew at its start:
 *
 *   CREATE FUNCTION <fresh of U>(__k1 <t1>[], …, __run uuid) RETURNS boolean … SECURITY DEFINER AS $$
 *   DECLARE "__stale" xid8;
 *   BEGIN
 *     WITH "founded" AS (INSERT INTO <founding of U> AS "r2" (<k1>, …, "__founder", "__judged")
 *         SELECT DISTINCT "r1"."c1", __k2["r1"."c2"], …, pg_current_xact_id(), <nil>
 *           FROM unnest(__k1) WITH ORDINALITY AS "r1" ("c1", "c2")
 *         ON CONFLICT (<k1>, …) DO SELECT RETURNING "r2"."__founder" AS "c1",
 *           ("r2"."__founder" = pg_current_xact_id() AND ("r2"."__judged" = <nil> OR "r2"."__judged" = __run)) AS "c2")
 *       SELECT "r3"."c1" FROM "founded" AS "r3" WHERE NOT ("r3"."c2" IS TRUE) INTO "__stale";
 *     RETURN num_nonnulls("__stale") = 0;
 *   END $$
 *   CREATE FUNCTION <marked of U>(__k1 <t1>[], …, __run uuid) RETURNS void … SECURITY DEFINER AS $$
 *   BEGIN
 *     WITH "founded" AS (INSERT INTO <founding of U> AS "r2" (<k1>, …, "__founder", "__judged")
 *         SELECT DISTINCT "r1"."c1", __k2["r1"."c2"], …, pg_current_xact_id(), __run
 *           FROM unnest(__k1) WITH ORDINALITY AS "r1" ("c1", "c2")
 *         ON CONFLICT (<k1>, …) DO SELECT RETURNING "r2".<k1> AS "c1", …,
 *           ("r2"."__founder" = pg_current_xact_id() AND "r2"."__judged" = <nil>) AS "c0")
 *     INSERT INTO <founding of U> AS "r2" (<k1>, …, "__founder", "__judged")
 *       SELECT DISTINCT "r3"."c1", …, pg_current_xact_id(), __run FROM "founded" AS "r3" WHERE "r3"."c0"
 *       ON CONFLICT (<k1>, …) DO UPDATE SET "__judged" = __run
 *       WHERE "r2"."__founder" = pg_current_xact_id() AND "r2"."__judged" = <nil>;
 *   END $$
 *
 * `fresh`: whether every key is fresh, founded by this transaction and read by no run of it but the one calling, so
 * the stored relations of the unit hold no row there that this run's upkeeps did not insert, and every row of every
 * member there is in the run's deltas, no earlier run having cleared one (analysis/theory/unit.ts FoundedForm).
 * `marked`: each key this transaction founded and no run of it has read, marked read by this run, so a later run of the
 * transaction, its own mark, finds it read by another. Each reads and writes the founding table through its key's
 * arbiter alone, one probe of each key given, as the seal guard does (`foundingProbeFunctions`), whatever the table
 * holds; ON CONFLICT DO UPDATE locks the row it meets, one this transaction founded, which no other writes. The mark
 * changes no indexed column,
 * so its new version stands beside the old on the page the seal guard wrote it to, where it fits (heap_update's HOT
 * path), and it is bounded by the keys the transaction founded. A key of another transaction, or a migration's fill's
 * (`marks.settled`), or one an earlier run of this transaction read, is never fresh: the unit form keeps it. Its rows
 * and marks stand where the transaction's own rows stand, a savepoint rolled back taking both: the mark of a run a
 * ROLLBACK TO SAVEPOINT undid is undone with the rows it upkept, and no setting a login resets holds it.
 */
export interface FoundingProbes {
	readonly fresh: ObjectName
	readonly marked: ObjectName
	/** The types of the unit key's columns, position by position, each probe's first arguments' elements. */
	readonly keys: NonEmptyReadonlyArray<TypeRef>
}

/** The founding probes of the sealed unit `unit` (FoundingProbes). */
export const foundingProbesOf = (b: InstallBuilder, unit: string): FoundingProbes => {
	const sealed = defined(b.owned.units.get(unit), `the sealed unit ${unit}`)
	const first = defined(sealed.members[0], `a member of the sealed unit ${unit}`)
	return {
		fresh: objectName(b.schema, identifierOf(identity.foundingFresh(unit))),
		marked: objectName(b.schema, identifierOf(identity.foundingMarked(unit))),
		keys: mapNonEmpty(keyFieldsOf(b.checked, first), (f) => lawColumnType(b.names, f.type).type)
	}
}

/** `type` as the type of an array of its values. */
export const arrayTypeOf = (type: TypeRef): TypeRef =>
	type.array
		? defect(
				"a unit key column of an array type, which no founding probe takes as an array of keys"
			)
		: type.kind === "builtin" && type.name === "bit"
			? defect("a unit key column of type bit, which no founding probe takes as an array")
			: { ...type, array: true }

/** The run's mark, each probe's last argument. */
const runParam = "__run"

/** The mark's column of a founding row its transaction founded and no run of it has read (`foundingProbeFunctions`). */
const unmarked = "c0"

/**
 * The fresh probe's variable of a key its run may not keep by the founded form (`foundingProbeFunctions`): its
 * founder, none where every key is fresh.
 */
const staleKey = "__stale"

/**
 * The founding probes' functions of `unit` over its founding table `into`, keyed by `foundingKeys` (FoundingProbes).
 * Each reads and writes the founding table as the seal guard does, through its key's arbiter alone (`founding`), never
 * by a scan: the fresh probe's founding of each key returns the key's founding row, the one standing, through ON
 * CONFLICT DO SELECT, and the mark's through ON CONFLICT DO UPDATE, one probe of the key each, whatever the table holds.
 * Every key they are given stands in the table, founded by the seal guard of the statement that inserted its first row
 * or by a migration's fill: a key the run read is one a delta of a member, or of a stored relation over them, holds,
 * whose rows were inserted at a founded key, or at one whose first row's statement this transaction is running, whose
 * seal guard runs after the judge where SET CONSTRAINTS ALL IMMEDIATE holds (`keyed`): the probe founds that one, by
 * this transaction, as the guard would, and the mark meets it founded. ON CONFLICT DO UPDATE locks the row it meets
 * before it reads its WHERE, so the mark reads each key's row first through DO SELECT, which locks nothing, and updates
 * only the rows this transaction founded and no run of it has read, rows no other transaction writes: a write at keys
 * another transaction founded, which its seal guard refuses after an immediate judge, never waits on, nor deadlocks
 * over, their founding rows.
 */
const foundingProbeFunctions = (
	probes: FoundingProbes,
	into: ObjectName,
	foundingKeys: NonEmptyReadonlyArray<string>
): readonly [readonly [PlFunction, Revoke], readonly [PlFunction, Revoke]] => {
	const arrays = mapNonEmpty(probes.keys, (_, j) => `__k${j + 1}`)
	const params = [
		...mapNonEmpty(probes.keys, (type, j) => ({
			name: defined(arrays[j], "a key's array"),
			type: arrayTypeOf(type)
		})),
		{ name: runParam, type: types.uuid }
	]
	const plVar = (name: string): Expr => ({ kind: "plVar", name })
	/**
	 * The keys given, one row each, by the first array's elements numbered from 1 (WITH ORDINALITY), each other column
	 * the element of its array at that number: a multi-array unnest is a FROM clause's spelling alone, which no
	 * qualified call has.
	 */
	const keysGiven: FromItem = {
		kind: "function",
		call: call("unnest", [plVar(headNonEmpty(arrays))]),
		alias: rows,
		columns: { kind: "named", names: ["c1", "c2"], ordinality: true },
		lateral: false,
		rows: "operand"
	}
	const keyAt = (j: number): Expr =>
		j === 0
			? col(rows, "c1")
			: {
					kind: "subscript",
					array: plVar(defined(arrays[j], "a key's array")),
					index: col(rows, "c2")
				}
	/**
	 * The founding of each key given, under `action` at a key that stands; at one that does not, founded by this
	 * transaction, marked `judged`: a key whose first row's statement this transaction is running, whose seal guard
	 * has yet to run, the judge run at that statement's capture once SET CONSTRAINTS ALL IMMEDIATE holds (its marker's
	 * INSERT a statement of its own, whose immediate triggers fire at its end, before the outer statement's later
	 * triggers), so the probe founds it as the guard will, the guard then finding it this transaction's.
	 */
	const keyed = (
		action: ConflictAction,
		judged: Expr,
		returning: ReadonlyArray<Target>
	): Insert => ({
		kind: "insert",
		with: { kind: "none" },
		table: into,
		alias: { kind: "as", name: founded },
		onConflict: { kind: "columns", columns: foundingKeys, action },
		returning,
		columns: [...foundingKeys, founderColumn, judgedColumn],
		source: {
			kind: "query",
			query: select(
				distinctCore(
					[
						...mapNonEmpty(foundingKeys, (_, j) => target(keyAt(j))),
						target(thisTransaction),
						target(judged)
					],
					[keysGiven],
					[]
				)
			)
		}
	})
	/** Whether the founding row `alias` is fresh to the run: founded by its transaction, read by no other run of it. */
	const freshRow = (alias: string): Expr =>
		and([
			eq(col(alias, founderColumn), thisTransaction),
			or([
				eq(col(alias, judgedColumn), marks.unjudged),
				eq(col(alias, judgedColumn), plVar(runParam))
			])
		])
	const stale: OperandSelect = {
		...simpleSelect(
			[target(col(returned, foundedFounder))],
			[cteRefAs(foundedRows, returned)],
			[not({ kind: "isTrue", expr: col(returned, "c2") })]
		),
		with: withOf([
			cte(
				foundedRows,
				keyed({ kind: "doSelect", where: [] }, marks.unjudged, [
					targetAs(col(founded, founderColumn), foundedFounder),
					targetAs(freshRow(founded), "c2")
				])
			)
		])
	}
	const freshFn: PlFunction = {
		kind: "createFunction",
		advice: noAdvice,
		language: "plpgsql",
		runsUnder: "closedPath",
		name: probes.fresh,
		params,
		returns: "boolean",
		volatility: "VOLATILE",
		parallel: "UNSAFE",
		security: "DEFINER",
		body: {
			declare: [{ name: staleKey, type: types.xid8 }],
			body: [
				{ kind: "into", statement: stale, into: [staleKey] },
				{
					kind: "return",
					value: eq(call("num_nonnulls", [plVar(staleKey)]), lit.int(0, types.integer))
				}
			]
		}
	}
	const markedFn: PlFunction = {
		kind: "createFunction",
		advice: noAdvice,
		language: "plpgsql",
		runsUnder: "closedPath",
		name: probes.marked,
		params,
		returns: "void",
		volatility: "VOLATILE",
		parallel: "UNSAFE",
		security: "DEFINER",
		body: {
			declare: [],
			body: [
				{
					kind: "modify",
					statement: {
						kind: "insert",
						with: withOf([
							cte(
								foundedRows,
								keyed({ kind: "doSelect", where: [] }, plVar(runParam), [
									...mapNonEmpty(foundingKeys, (k, j) => targetAs(col(founded, k), `c${j + 1}`)),
									targetAs(
										and([
											eq(col(founded, founderColumn), thisTransaction),
											eq(col(founded, judgedColumn), marks.unjudged)
										]),
										unmarked
									)
								])
							)
						]),
						table: into,
						alias: { kind: "as", name: founded },
						onConflict: {
							kind: "columns",
							columns: foundingKeys,
							action: {
								kind: "doUpdate",
								set: assignments(ungenerated, founded, [
									{ column: judgedColumn, value: plVar(runParam) }
								]),
								where: [
									eq(col(founded, founderColumn), thisTransaction),
									eq(col(founded, judgedColumn), marks.unjudged)
								],
								region: { kind: "rows", of: "the founding rows of the keys a judge run read" }
							}
						},
						returning: [],
						columns: [...foundingKeys, founderColumn, judgedColumn],
						source: {
							kind: "query",
							query: select(
								distinctCore(
									[
										...mapNonEmpty(foundingKeys, (_, j) => target(col(returned, `c${j + 1}`))),
										target(thisTransaction),
										target(plVar(runParam))
									],
									[cteRefAs(foundedRows, returned)],
									[col(returned, unmarked)]
								)
							)
						}
					}
				}
			]
		}
	}
	const argTypes = params.map((p) => p.type)
	return [
		[freshFn, revokeExecute(probes.fresh, argTypes)],
		[markedFn, revokeExecute(probes.marked, argTypes)]
	]
}

/**
 * The founded probe of the sealed unit `unit` over its founding table `into`, keyed by `foundingKeys`, each parameter a
 * key field's value at the type of the key column holding it (`keys`): whether the unit is founded at that key, a row
 * of its founding table standing there.
 *
 *   CREATE FUNCTION <founded of U>(__k1 <t1>, …) RETURNS boolean LANGUAGE plpgsql STABLE … SECURITY DEFINER AS $$
 *   BEGIN
 *     RETURN EXISTS (SELECT true FROM <founding of U> AS "r1" WHERE "r1"."<k1>" = __k1 AND …);
 *   END $$
 *
 * A write's borrow statement calls it at each key of a settled sealed unit it may borrow (core/certificate.ts KeySite
 * `unfounded`), and borrows the key only where it finds none, so the statement names the founding table, through the
 * probe, and no relation of the unit. STABLE, its query reads at the snapshot of the statement that calls it, the
 * borrow statement's, taken before any lock: a row it finds there is a founding committed before that statement began
 * or one its own transaction made, and either way every row of the unit at the key, none of which changes after. It
 * runs as the owner, the founding table's privileges PUBLIC's none, and is granted to each role that could learn the
 * same fact by an insert the seal refuses (analysis/schema.ts probesFounding). Its one read is a probe of the founding
 * table's key, planned and advised as every installed routine's reads are.
 */
const foundedProbe = (
	name: ObjectName,
	into: ObjectName,
	foundingKeys: NonEmptyReadonlyArray<string>,
	keys: NonEmptyReadonlyArray<TypeRef>
): readonly [PlFunction, Revoke] => {
	const params = mapNonEmpty(keys, (type, j) => ({ name: `__k${j + 1}`, type }))
	const fn: PlFunction = {
		kind: "createFunction",
		advice: noAdvice,
		language: "plpgsql",
		runsUnder: "closedPath",
		name,
		params,
		returns: "boolean",
		volatility: "STABLE",
		parallel: "UNSAFE",
		security: "DEFINER",
		body: {
			declare: [],
			body: [
				{
					kind: "return",
					value: exists(writtenSublink, () =>
						simpleSelect(
							[target(lit.bool(true))],
							[table(into.schema, into.name, rows)],
							mapNonEmpty(foundingKeys, (k, j) =>
								eq(col(rows, k), {
									kind: "plVar",
									name: defined(params[j], "a key's parameter").name
								})
							)
						)
					)
				}
			]
		}
	}
	return [
		fn,
		revokeExecute(
			name,
			params.map((p) => p.type)
		)
	]
}

/**
 * Each sealed unit's founding table, in Structure after its members' tables, and, in Validate as a rule's captures are,
 * each member's seal guard and seal trigger (see the header), each object under the unit's seal law. A sealed unit no
 * relation sits under has nothing to seal.
 */
export const addSeals = (b: InstallBuilder): void => {
	const laws = sealLaws(b.owned)
	if (laws.length === 0) {
		return
	}
	b.name(identity.founder())
	b.name(identity.foundingJudged())
	b.name(identity.sealTrigger())
	for (const law of laws) {
		const unit = law.unit
		const [first] = unit.members
		if (first === undefined) {
			continue
		}
		const reasons: ReadonlyArray<PhysicalReason> = [{ kind: "law", law: law.id }]
		const foundingNamed = identity.founding(unit.name)
		b.name(foundingNamed)
		const into = foundingTableOf(b.names, unit.name)
		const created = foundingTable(b, unit, first, into)
		const foundingNode = b.add(
			{
				kind: "founding",
				ident: b.qualified("table", foundingNamed),
				ddl: [created, revokedFromPublic(["ALL"], { kind: "TABLE", names: [into] })],
				reasons,
				phase: "structure"
			},
			unit.members.map((m) => b.table(m.relation))
		)
		const foundingKeys = mapNonEmpty(created.primaryKey.columns, (c) => c.column)
		const foundingKeyed: KeyedTable = {
			relation: into.name,
			table: into,
			fields: mapNonEmpty(
				keyFieldsOf(b.checked, first),
				(f) => [f.column, { desc: f.desc, type: f.type }] as const
			),
			key: foundingKeys
		}
		b.addKeyed({
			...foundingKeyed,
			object: foundingNode,
			keyName: identifierOf(identity.foundingKey(unit.name))
		})
		const probes = foundingProbesOf(b, unit.name)
		const [fresh, marked] = foundingProbeFunctions(probes, into, foundingKeys)
		for (const [named, ddl] of [
			[identity.foundingFresh(unit.name), fresh],
			[identity.foundingMarked(unit.name), marked]
		] as const) {
			b.name(named)
			b.add(
				{
					kind: "lawFunction",
					ident: b.qualified("function", named),
					ddl,
					reasons,
					phase: "validate"
				},
				[foundingNode]
			)
		}
		const foundedNamed = identity.foundingFounded(unit.name)
		const foundedName = objectName(b.schema, b.name(foundedNamed))
		b.addFoundedProbe(unit.name, {
			founding: foundingKeyed,
			name: { ...foundedName, args: [...probes.keys] },
			node: b.add(
				{
					kind: "lawFunction",
					ident: b.qualified("function", foundedNamed),
					ddl: foundedProbe(foundedName, into, foundingKeys, probes.keys),
					reasons,
					phase: "validate"
				},
				[foundingNode]
			)
		})
		for (const member of unit.members) {
			const memberNode = b.table(member.relation)
			const guardNamed = identity.sealGuard(unit.name, member.relation)
			const guard = objectName(b.schema, b.name(guardNamed))
			const guarded = guardBody(unit, into, foundingKeys, keyColumnsOf(b.checked, member))
			const guardNode = b.add(
				{
					kind: "lawFunction",
					ident: b.qualified("function", guardNamed),
					ddl: definerTrigger(guard, guarded.declare, guarded.body),
					reasons,
					phase: "validate"
				},
				[foundingNode, memberNode]
			)
			const sealing: CreateTransitionTrigger = {
				kind: "createTransitionTrigger",
				name: sealTriggerName,
				table: b.names.relation(member.relation),
				event: "insert",
				function: guard,
				twin: { kind: "alone" }
			}
			b.add(
				{
					kind: "lawTrigger",
					ident: {
						kind: "trigger",
						schema: b.names.levelOf(member.relation),
						relation: b.names.relationNamed(member.relation),
						name: identity.sealTrigger()
					},
					ddl: [sealing],
					reasons,
					phase: "validate"
				},
				[guardNode, memberNode]
			)
		}
	}
}
