/**
 * Each head of the schema (ir/instant.ts Head), a scope's or a place's, as the installation stores it: a table of its
 * keys' heads, one row a key, the last value stamped at it, and the function that stamps, which advances each key's
 * head and returns it. A write that stamps the head calls the function in the statement that stamps
 * (write/insert/stamp.ts), and nothing else writes or reads the table. A unit's scope stamps every clock of the unit
 * from one head keyed by the unit's heading, in the root's schema, as a sealed unit's founding stands there
 * (physical/ddl/seal.ts); a clock no unit holds stamps from its own child's, and a place from its group's, in its
 * relation's level's schema (physical/ddl/names.ts headIdentities).
 *
 *   CREATE TABLE "<schema>"."<head>" ("<k1>" <type 1> NOT NULL, …, "<at>" <type> NOT NULL, "__stamper" xid8 NOT NULL,
 *     CONSTRAINT "<head key>" PRIMARY KEY ("<k1>", …))
 *   REVOKE ALL ON TABLE "<schema>"."<head>" FROM PUBLIC
 *   CREATE OR REPLACE FUNCTION "<schema>"."<stamp>"("__children_1" <type 1>[], …)
 *     RETURNS TABLE("__stamped_1" <type 1>, …, "__stamp" <type>) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
 *     AS $$ BEGIN
 *       INSERT INTO "<schema>"."<head>" AS "r2" ("<k1>", …, "<at>", "__stamper")
 *       SELECT DISTINCT "r3"."c1", "__children_2"["r3"."c2"], …, <"<schema>"."__now"() | 0>, '0'::xid8
 *       FROM unnest("__children_1") WITH ORDINALITY AS "r3"("c1", "c2") ORDER BY "r3"."c1", "__children_2"["r3"."c2"], …
 *       ON CONFLICT ("<k1>", …) DO UPDATE SET "__stamper" = "r2"."__stamper" WHERE FALSE;
 *       RETURN QUERY WITH "r1" AS (<the stamp: a clock's read, a place's advance>) SELECT "r1"."c1", …, "r1"."c<n>"
 *         FROM "r1";
 *     END $$
 *   REVOKE EXECUTE ON FUNCTION "<schema>"."<stamp>"(…) FROM PUBLIC
 *
 * Its first statement locks each key's head, a missing one inserted unstamped (`unstamped`): a conflict's WHERE FALSE
 * updates nothing and locks the row it meets, waiting for its stamper's transaction to end (PostgreSQL 19,
 * src/backend/executor/nodeModifyTable.c ExecOnConflictUpdate locks before it checks the WHERE). Its second reads, under
 * READ COMMITTED, every write's level, a snapshot that holds whatever a transaction that held the head before it
 * committed. A clock's stamp writes nothing: it is the transaction's own instant where its clock's guard set the head,
 * the installation's clock `<now>`, `"<schema>"."__now"()` (physical/ddl/clock.ts), where no stamp set it, else
 * `greatest(<now>, h + 1)`; the clock's guard alone sets the head, from the rows
 * the inserting role's policy admitted (physical/ddl/clocked.ts).
 *
 *       SELECT "r2"."<k1>", …, CASE WHEN "r2"."__stamper" = pg_current_xact_id() THEN "r2"."<at>"
 *         WHEN "r2"."__stamper" = '0'::xid8 THEN <now> ELSE greatest(<now>, "r2"."<at>" + 1) END, "r2"."__stamper"
 *       FROM (SELECT DISTINCT … FROM unnest(…) …) AS "r5"("c1", …) JOIN "<schema>"."<head>" AS "r2"
 *         ON "r2"."<k1>" = "r5"."c1" AND …
 *
 * A place's stamp advances its groups' heads, each from its group's rows:
 *
 *       INSERT INTO "<schema>"."<head>" AS "r2" (…)
 *       SELECT DISTINCT …, coalesce((SELECT max("r4"."<place>") FROM <relation> AS "r4"
 *         WHERE "r4"."<g1>" = "r3"."c1" AND … GROUP BY "r4"."<g1>", …) + 1, 0), pg_current_xact_id() FROM unnest(…) …
 *       ON CONFLICT ("<k1>", …) DO UPDATE SET "<at>" = CASE WHEN "r2"."__stamper" = pg_current_xact_id()
 *         AND EXCLUDED."<at>" = "r2"."<at>" + 1 THEN "r2"."<at>" ELSE EXCLUDED."<at>" END, "__stamper" = …
 *       RETURNING …
 *
 * The table's key columns are its key's fields' (ir/instant.ts headKey), by their names and types, every clock's of the
 * scope alike; then a clock head's `__instant` (identity.headInstant), every clock's type, or a place's own; and
 * `__stamper` (identity.headStamper), the 64-bit id of the transaction that stamped the key last, the top-level
 * transaction's inside a savepoint too, which no other transaction's id is and no wraparound repeats.
 * A migration that creates the table beside relations that may hold rows, a scope or a place added to stored rows, a
 * key or a type changed, a clock joining a scope over stored rows, fills it from each of them
 * (`headFill`): each key's head the greatest value they hold at it, so it stands above every stored row; a fresh
 * installation's relations hold none. From then on a place's stamp function and a clock's guard are the head's only
 * writers: a clock is only ever stamped (`clockStated`), a put of a relation with a clock is refused, and a
 * place's relation admits no put and a delete of whole groups alone (write/frontend/instants.ts), so every value a
 * relation holds at a key is at most its head. A clock's deleted row leaves the head where it was, and a later stamp is
 * above it too.
 *
 * A place is its group's own: one past the greatest place the group holds, or 0 for a group that holds none, read by the
 * function's second statement, after its first has locked the group's head (a missing head inserted, an in-progress
 * one waited for), so under READ COMMITTED, every write's level, that statement's snapshot holds every place a call
 * that held the head before it stored. The head keeps the place its transaction stamped last, so a call's every
 * stamp of the group takes one place while that place is the group's greatest or is still to be stored, the greatest
 * then the one before it; any other call stamps one past the group's greatest. So a stamp no row of the group took
 * stores nothing a later stamp reads: no caller, whatever keys it states, puts a gap in a group's places, and a group a
 * delete emptied stamps 0 again with no write of its head.
 *
 * A call stamps each key once: every statement part that stamps the head at a key in one call, a clock's own rows, its
 * references' and every other clock's of the scope alike, each calling the function, takes the one instant
 * (write/insert/stamp.ts), the head the same and the call's clock the same until the first of them lands, and the
 * transaction's own once its guard set it; and the instant a transaction's first row at a key states is the one its
 * clocks' guard sets the head to and admits every later row there at (physical/ddl/clocked.ts). The stamper is the transaction's
 * 64-bit id, where a row's xmin, 32 bits, is a savepoint's own inside one and repeats past a wraparound that froze the
 * row (physical/ddl/seal.ts, which records its founder alike).
 *
 * Why a key's stamps follow its calls' commits, at every level (docs/reads-and-writes.md "Instants"): the function's
 * lock either inserts the key's row or locks the row it meets, waiting for a writer of it still in progress (PostgreSQL
 * 19, src/backend/executor/nodeModifyTable.c ExecOnConflictUpdate, heap_lock_tuple, the conflicting row read with
 * SnapshotAny), and its stamp reads the head after it; and it keeps that lock until its transaction ends, so two calls
 * that stamp one key take turns: the later one's stamp is the earlier one's plus the least step at least, and it
 * commits after the earlier one ended. So a scope's instants at a key rise in commit order across every clock of it (ir/instant.ts scopeOrder),
 * whatever each call's clock read: a call that began before another committed reads an earlier clock, and `h + 1`
 * carries it past. An aborted call's advance is rolled back with it, so a place stays gapless. Every call that stamps
 * is a write, which runs READ COMMITTED, so no transaction snapshot keeps it from the head's latest version. A unit's
 * every write holds the unit's borrow exclusively at its key before its first statement (docs/schema.md "Units"), so its head's lock is one no other call of the key could have
 * met: it adds no wait. Calls that stamp different keys lock different rows and wait on nothing of each other's. Its
 * rows are taken in key order, so two calls that stamp several keys of one head never wait on each other in a cycle.
 *
 * The function is SECURITY DEFINER, so its caller holds no privilege on the table, and PUBLIC holds no EXECUTE on it: a
 * role that may insert into a relation of the head's (a clock's of its scope, or its place's) holds EXECUTE on it
 * (physical/ddl/roles.ts), and no role holds any privilege on a head's table. Called at keys of its caller's choosing
 * and a clock of its own, it sets nothing another transaction reads: a clock's stamp writes no head, a place's is its
 * group's rows', and the head it inserts unstamped reads as none; it holds its keys' locks until its transaction ends,
 * as a borrow does. It returns each key and its stamp alone (write/insert/stamp.ts stampOutput), never the head's
 * stamper, so a call learns nothing of who stamped a key. A place's stamp is one past its group's greatest place, which
 * a caller at another tenant's group learns: only a caller that holds no EXECUTE on any stamp closes that
 * (STAMP-REACH, docs/open-work.md). No relation, law, judge, capture or
 * publication names the table, and certification reads the call as one that reads no relation's table
 * (program/isolation/certification.ts): a place's read of its group is of rows only a call that held the group's head
 * stored.
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	appendNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import type { Identifier } from "#compiler/core/ids.ts"
import {
	type Clock,
	clocksUnder,
	type Head,
	headKey,
	headNameOf,
	headsOf,
	headText,
	type Instants,
	scopeKeyAt
} from "#compiler/ir/instant.ts"
import type { LawField } from "#compiler/ir/law.ts"
import { fieldColumnType, scalarCompression } from "#compiler/ir/physical.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import { clockNow, type InstalledClock } from "#compiler/physical/ddl/clock.ts"
import type { KeyedTable, InstallBuilder } from "#compiler/physical/ddl/context.ts"
import { revokedFromPublic, thisTransaction } from "#compiler/physical/ddl/definer.ts"
import { headIdentities, type InstallNames } from "#compiler/physical/ddl/names.ts"
import { enforcement, type Node } from "#compiler/physical/obligations/graph.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import type {
	BuiltinTypeRef,
	ColumnDef,
	CreateTable,
	Expr,
	FromItem,
	FunctionName,
	FunctionParam,
	Insert,
	ObjectName,
	OperandSelect,
	PlFunction,
	PlStatement,
	Revoke,
	Select
} from "#compiler/sql/ast.ts"
import {
	and,
	asc,
	binary,
	builtinColumn,
	call,
	cast,
	col,
	core,
	cteRef,
	derived,
	distinctCore,
	eq,
	firstNonNull,
	functionNameOf,
	grouped,
	lit,
	operandSelect,
	operandUnionAll,
	provedSelect,
	select,
	table,
	target,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { assignments, ungenerated } from "#compiler/sql/generation.ts"
import { namedQuery } from "#compiler/sql/naming.ts"
import { headValue, stampOutput, stampParams } from "#compiler/write/insert/stamp.ts"

/** A head's stamp function as a grant names it and orders after it: its object, and its name with its parameters'
 * types. */
export interface StampFunction {
	readonly node: Node<"structure">
	readonly name: FunctionName
}

/** A function's argument as its body reads it, by name. */
const argument = (p: FunctionParam): Expr => ({ kind: "plVar", name: p.name })

/** The alias of the n-th relation a statement of the function names, as every function grizzle installs spells them. */
const alias = (n: number): string => `r${n}`

/** The n-th column a statement of the function names of a relation it makes: a child field's of its unnest, and each
 * column's of its advance's RETURNING. */
const childColumn = (at: number): string => `c${at + 1}`

/** Every head table's column of the transaction that stamped each key last (identity.headStamper). */
export const headStamper: Identifier<"headStamper"> = identifierOf(identity.headStamper())

/**
 * The type of every head table's stamper (`headStamper`), a transaction's 64-bit id, pg_current_xact_id()'s: what its
 * CREATE TABLE declares it by (`headTable`) and a catalog over the installation binds a read of it by
 * (physical/access/catalog.ts headTable).
 */
export const headStamperType: BuiltinTypeRef = types.xid8

/**
 * The stamper of a head a stamp's lock inserted and no stamp set, the null transaction id, which PostgreSQL never assigns
 * a transaction (FullTransactionId 0, InvalidTransactionId): such a head holds no value a stamp or a guard reads, as no
 * head at its key would.
 */
export const unstamped: Expr = lit.text("0", headStamperType)

/**
 * A head's table as a read of it is bound and planned (physical/ddl/context.ts KeyedTable), under the installed names
 * `names`: the one account of its columns, its key's, each its key field's, and its value's (`headValue`), which its
 * CREATE TABLE creates (`headTable`), every catalog over the installation binds a read of (`headTables`) and index
 * planning plans one on (physical/indexes/engine.ts), its primary key serving each.
 */
const headTableOf = (names: Pick<InstallNames, "head">, head: Head): KeyedTable => {
	const value = headValue(head)
	return {
		relation: headText(head),
		table: names.head(headNameOf(head)),
		fields: [
			...mapNonEmpty(headKey(head), (f) => [f.column, f] as const),
			[value.column, value] as const
		],
		key: mapNonEmpty(headKey(head), (f) => f.column)
	}
}

/**
 * Every head's table of `instants` under the installed names `names` (`headTableOf`), each a table `addStamps` creates:
 * what every catalog over the installation binds a read of a head against (physical/access/catalog.ts lawCatalogOf),
 * the installation's own, whose clocks' guards probe their heads at the head's primary key.
 */
export const headTables = (
	instants: Instants,
	names: Pick<InstallNames, "head">
): ReadonlyArray<KeyedTable> => headsOf(instants).map((head) => headTableOf(names, head))

/** A head's table (KeyedTable): its key's columns, its value's, and its stamper's, keyed by its key. */
const headTable = (b: InstallBuilder, head: KeyedTable, key: string): CreateTable => {
	const column = (columnName: string, type: ScalarType): ColumnDef => {
		const typed = fieldColumnType(b.names, type)
		return {
			name: columnName,
			type: typed.type,
			collation: typed.collation,
			compression: scalarCompression(type),
			generated: { kind: "plain" }
		}
	}
	return {
		kind: "createTable",
		table: head.table,
		columns: [
			...mapNonEmpty(head.fields, ([c, f]) => column(c, f.type)),
			builtinColumn(headStamper, headStamperType)
		],
		primaryKey: {
			kind: "primaryKey",
			name: key,
			columns: mapNonEmpty(head.key, (c) => ({ column: c, withoutOverlaps: false }))
		},
		secondary: []
	}
}

/** The head's columns in the table's order, its key's, its value's, then its stamper's. */
const headColumns = (head: Head): NonEmptyReadonlyArray<string> => [
	...mapNonEmpty(headKey(head), (f) => f.column),
	headValue(head).column,
	headStamper
]

/**
 * What a head's fill reads of one relation: the relation, its fields that hold the head's key, position for position
 * (ir/instant.ts headKey), and the field whose values the head counts on from: a clock of the head's scope, at its
 * child's fields that hold the scope's key (ir/instant.ts scopeKeyAt), or the head's place, at its group.
 */
export interface HeadSource {
	readonly relation: string
	readonly key: NonEmptyReadonlyArray<LawField>
	readonly value: LawField
}

/** A clock as its scope's head's fill reads it (HeadSource). */
const clockSource = (clock: Clock): HeadSource => ({
	relation: clock.relation,
	key: scopeKeyAt(clock, clock.child),
	value: clock.field
})

/** What a head's fill reads (HeadSource): a scope's, every clock of it; a place's, its own relation. */
export const headSources = (instants: Instants, head: Head): ReadonlyArray<HeadSource> =>
	head.kind === "clock"
		? clocksUnder(instants, head).map(clockSource)
		: [{ relation: head.relation, key: head.child, value: head.field }]

/**
 * The fill of a head's table from the relations `sources` (HeadSource), which a migration runs as it creates the table
 * beside relations that may hold rows (deploy/diff/diff.ts): each key's greatest stored value among them, so its head
 * stands above every row they hold, stamped by the migration's transaction, which writes no row of a relation the head
 * counts on after it. A fresh installation's relations hold none, so its head's table starts empty.
 *
 *   INSERT INTO "<schema>"."<head>" ("<k1>", …, "<at>", "__stamper")
 *   SELECT "r1"."c1", …, max("r1"."c<n>"), pg_current_xact_id() FROM (SELECT "r2"."<k1>", …, "r2"."<at>"
 *     FROM <relation> AS "r2" UNION ALL …) AS "r1"("c1", …, "c<n>") GROUP BY "r1"."c1", …
 */
export const headFill = (
	names: InstallNames,
	head: Head,
	sources: NonEmptyReadonlyArray<HeadSource>
): Insert => {
	const [read, stored] = [alias(1), alias(2)]
	const named = mapNonEmpty([...headKey(head), headValue(head)], (_, i) => childColumn(i))
	const keys = named.slice(0, -1).map((c) => col(read, c))
	const last = defined(named[named.length - 1], "a head's value column")
	const arm = (source: HeadSource) => {
		const relation = names.relation(source.relation)
		return core(
			[...source.key, source.value].map((f) => target(col(stored, f.column))),
			[table(relation.schema, relation.name, stored)],
			[]
		)
	}
	return {
		kind: "insert",
		with: { kind: "none" },
		table: names.head(headNameOf(head)),
		alias: { kind: "table" },
		onConflict: { kind: "none" },
		returning: [],
		columns: headColumns(head),
		source: {
			kind: "query",
			query: select(
				grouped(
					core(
						[
							...keys.map(target),
							targetAs(call("max", [col(read, last)]), headValue(head).column),
							targetAs(thisTransaction, headStamper)
						],
						[
							derived(
								namedQuery(operandSelect(operandUnionAll(mapNonEmpty(sources, arm))), named),
								read,
								false
							)
						],
						[]
					),
					keys
				)
			)
		}
	}
}

/**
 * The stamp function's statements (see the module's header): a clock's one advance, `greatest(clock, h + 1)`; a place's
 * lock of its groups' heads, then its advance to one past the greatest place its group holds, read after the lock.
 */
const stampFunction = (
	names: InstallNames,
	installed: InstalledClock,
	head: Head,
	name: ObjectName,
	tableName: ObjectName,
	params: NonEmptyReadonlyArray<FunctionParam>
): PlFunction => {
	const [stamped, held, unnested, stored] = [alias(1), alias(2), alias(3), alias(4)]
	const columns = headColumns(head)
	const at = headValue(head).column
	const key = headKey(head)
	const [first] = params
	/** The first key array's element, and its place there, by which each other key array's is read. */
	const [element, position] = [childColumn(0), childColumn(1)]
	const children = mapNonEmpty(key, (_, i): Expr => {
		const array = defined(params[i], "a key field's array parameter")
		return i === 0
			? col(unnested, element)
			: { kind: "subscript", array: argument(array), index: col(unnested, position) }
	})
	const one = lit.int(1, types.bigint)
	const next = binary("+", col(held, at), one)
	const proposed: Expr = { kind: "excluded", column: at }
	/** Whether the call's own transaction stamped the key last. */
	const ownStamp = binary("=", col(held, headStamper), thisTransaction)
	/** The key arrays read in lockstep: the first's elements with their places, by which each other's is read. */
	const keyArrays: FromItem = {
		kind: "function",
		call: call("unnest", [argument(first)]),
		alias: unnested,
		columns: { kind: "named", names: [element, position], ordinality: true },
		lateral: false,
		rows: "operand"
	}
	/** Each key's distinct values, in key order, with the value `value` proposes and the stamper `stamper`. */
	const keyed = (value: Expr, stamper: Expr): Select => ({
		...select(
			distinctCore(
				[...mapNonEmpty(children, target), target(value), target(stamper)],
				[keyArrays],
				[]
			)
		),
		orderBy: children.map(asc)
	})
	/** The head's key's rows upserted from `value` and `stamper`, each a conflict's `set` assigns where `where` holds. */
	const upsert = (
		value: Expr,
		stamper: Expr,
		set: NonEmptyReadonlyArray<{ readonly column: string; readonly value: Expr }>,
		where: ReadonlyArray<Expr>,
		returning: Insert["returning"]
	): Insert => ({
		kind: "insert",
		with: { kind: "none" },
		table: tableName,
		alias: { kind: "as", name: held },
		onConflict: {
			kind: "columns",
			columns: mapNonEmpty(key, (f) => f.column),
			action: {
				kind: "doUpdate",
				set: assignments(ungenerated, held, set),
				where,
				region: { kind: "rows", of: "the stamped head at its key" }
			}
		},
		returning,
		columns,
		source: { kind: "query", query: keyed(value, stamper) }
	})
	/** The advance: each key's head stamped by the call's transaction, the value it proposes or the head as its own
	 * transaction stamped it, and returned. */
	const advance = (value: Expr, advanced: Expr): Insert =>
		upsert(
			value,
			thisTransaction,
			[
				{ column: at, value: advanced },
				{ column: headStamper, value: thisTransaction }
			],
			[],
			columns.map((c, i) => targetAs(col(held, c), childColumn(i)))
		)
	/** Each key's head locked, a missing one inserted at `value` by `stamper`: a conflict's WHERE FALSE updates nothing
	 * and locks the row it meets, waiting for its stamper's transaction to end (PostgreSQL 19,
	 * src/backend/executor/nodeModifyTable.c ExecOnConflictUpdate locks before it checks the WHERE). */
	const lock = (value: Expr, stamper: Expr): Insert =>
		upsert(
			value,
			stamper,
			[{ column: headStamper, value: col(held, headStamper) }],
			[lit.bool(false)],
			[]
		)
	/** The statements before the stamp, and the stamp. */
	const { before, last } = ((): {
		readonly before: ReadonlyArray<Insert>
		readonly last: Insert | OperandSelect
	} => {
		switch (head.kind) {
			case "clock": {
				if (installed.kind === "none") {
					return defect(`the clock of ${headText(head)}, which an installation of no clock holds`)
				}
				const clock = clockNow(installed)
				const [distinct] = [alias(5)]
				const named = mapNonEmpty(key, (_, i) => childColumn(i))
				return {
					before: [lock(clock, unstamped)],
					/** Each key's instant, read after the lock and written by no statement here: the call's own
					 * transaction's where its guard set it, the clock where no stamp set the head, else the greater of the
					 * clock and one past the head (physical/ddl/clocked.ts sets the head from the rows it admits). */
					last: operandSelect(
						core(
							[
								...mapNonEmpty(key, (f, i) => targetAs(col(held, f.column), childColumn(i))),
								targetAs(
									cast(
										{
											kind: "case",
											whens: [
												{ when: ownStamp, result: col(held, at) },
												{ when: binary("=", col(held, headStamper), unstamped), result: clock }
											],
											else: { kind: "greatest", args: [clock, next] }
										},
										fieldColumnType(names, headValue(head).type).type
									),
									childColumn(key.length)
								),
								targetAs(col(held, headStamper), childColumn(key.length + 1))
							],
							[
								{
									kind: "joins",
									first: derived(
										namedQuery(
											operandSelect(distinctCore(mapNonEmpty(children, target), [keyArrays], [])),
											named
										),
										distinct,
										false
									),
									steps: [
										{
											kind: "on",
											source: table(tableName.schema, tableName.name, held),
											on: and(
												mapNonEmpty(key, (f, i) =>
													eq(col(held, f.column), col(distinct, defined(named[i], "a key column")))
												)
											)
										}
									]
								}
							],
							[]
						)
					)
				}
			}
			case "place": {
				const relation = names.relation(head.relation)
				/** The greatest place the key's group holds, none for a group of no row, read by the statement after
				 * the lock, so every place a transaction that held the lock before it stored is among it; grouped by the
				 * group's fields, which the read holds to the key. */
				const greatest: Expr = {
					kind: "subquery",
					query: operandSelect(
						grouped(
							core(
								[target(call("max", [col(stored, head.field.column)]))],
								[table(relation.schema, relation.name, stored)],
								[
									and(
										mapNonEmpty(head.child, (f, i) =>
											eq(col(stored, f.column), defined(children[i], "a group field's key value"))
										)
									)
								]
							),
							head.child.map((f) => col(stored, f.column))
						)
					)
				}
				return {
					/** Each key's head locked, a missing one inserted: a conflict's WHERE FALSE updates nothing and locks
					 * the row it meets, waiting for its stamper's transaction to end (PostgreSQL 19,
					 * src/backend/executor/nodeModifyTable.c ExecOnConflictUpdate locks before it checks the WHERE). */
					before: [lock(lit.int(0, types.bigint), unstamped)],
					/** One past the group's greatest place, or 0, its own transaction's stamp kept while its row stands
					 * at it or is yet to be stored, where the group's greatest is the one before it. */
					last: advance(firstNonNull([binary("+", greatest, one), lit.int(0, types.bigint)]), {
						kind: "case",
						whens: [{ when: and([ownStamp, eq(proposed, next)]), result: col(held, at) }],
						else: proposed
					})
				}
			}
		}
	})()
	/** What the function returns (write/insert/stamp.ts stampOutput), each of its columns the one of the stamp's rows at
	 * its place, its keys then its stamp. */
	const output = stampOutput(
		head,
		(f) => fieldColumnType(names, f.type).type,
		fieldColumnType(names, headValue(head).type).type
	)
	return {
		kind: "createFunction",
		advice: noAdvice,
		language: "plpgsql",
		runsUnder: "closedPath",
		name,
		params,
		returns: output,
		volatility: "VOLATILE",
		parallel: "UNSAFE",
		security: "DEFINER",
		body: {
			declare: [],
			body: appendNonEmpty(
				before.map((statement): PlStatement => ({ kind: "modify", statement })),
				{
					kind: "returnQuery",
					query: {
						...provedSelect(
							"keyed",
							mapNonEmpty(output.table, (_, i) => target(col(stamped, childColumn(i)))),
							[cteRef(stamped)],
							[]
						),
						with: {
							kind: "ctes",
							recursive: false,
							ctes: [{ name: stamped, materialized: "planner", query: last }]
						}
					}
				}
			)
		}
	}
}

/**
 * Every head's table and stamp function, each an object of its own, as every catalog object is (physical/obligations/created.ts):
 * the table after the tables of the relations it is filled from (headSources), in Structure, and the function after the
 * table, whose rows it returns, so PostgreSQL drops the function before the table; a migration creates, replaces and
 * drops them together, the table filled from its relations as it is created (deploy/diff/diff.ts). Each stamp function
 * by every relation its head stamps, a clock's of its scope or its place's, for the grants of the roles that insert into
 * it.
 */
export const addStamps = (
	b: InstallBuilder,
	clock: InstalledClock
): ReadonlyMap<string, ReadonlyArray<StampFunction>> => {
	const out = new Map<string, Array<StampFunction>>()
	const instants = b.model.theory.instants
	const heads = headsOf(instants)
	if (heads.some((h) => h.kind === "clock")) {
		b.name(identity.headInstant())
	}
	if (heads.length > 0) {
		b.name(identity.headStamper())
	}
	for (const head of heads) {
		const named = headIdentities(headNameOf(head))
		b.name(named.table)
		b.name(named.stamp)
		const key = b.name(named.key)
		const stored = headTableOf(b.names, head)
		const tableName = stored.table
		const fnName = b.names.stamp(headNameOf(head))
		const params = stampParams(head, (f) => fieldColumnType(b.names, f.type).type)
		const fn = stampFunction(b.names, clock, head, fnName, tableName, params)
		const relations = headSources(instants, head).map((s) => s.relation)
		const { level: at } = named
		const ident = (kind: "table" | "function", of: typeof named.table | typeof named.stamp) =>
			at.kind === "root" ? b.qualified(kind, of) : b.qualifiedOf(kind, at.relation, of)
		const level = at.kind === "root" ? b.schemaNode : b.levelNode(at.relation)
		const revokeTable: Revoke = revokedFromPublic(["ALL"], { kind: "TABLE", names: [tableName] })
		const revokeFunction: Revoke = revokedFromPublic(["EXECUTE"], {
			kind: "FUNCTION",
			names: [functionNameOf(fn)]
		})
		const headNode = b.add(
			{
				kind: "head",
				ident: ident("table", named.table),
				ddl: [headTable(b, stored, key), revokeTable],
				reasons: [enforcement(`the head of ${headText(head)}`)],
				phase: "structure"
			},
			[level, ...relations.map((r) => b.table(r))]
		)
		b.addKeyed({ ...stored, object: headNode, keyName: key })
		const node = b.add(
			{
				kind: "headStamp",
				ident: ident("function", named.stamp),
				ddl: [fn, revokeFunction],
				reasons: [enforcement(`the stamp of ${headText(head)}`)],
				phase: "structure"
			},
			[level, headNode, ...(clock.kind === "clock" ? [clock.node] : [])]
		)
		for (const relation of relations) {
			out.getOrInsertComputed(relation, () => []).push({ node, name: functionNameOf(fn) })
		}
	}
	return out
}
