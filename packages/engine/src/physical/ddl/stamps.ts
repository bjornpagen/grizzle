/**
 * Each head of the schema (ir/instant.ts Head), a scope's or a place's, as the installation stores it: a table of its
 * keys' heads, one row a key, a clock's the last instant stamped at it and a place's its key alone, the row a stamp
 * locks, and the function that stamps, which locks each key's head and returns its stamp. A write that stamps the head
 * calls the function in the statement that stamps (write/insert/stamp.ts), and nothing else writes or reads the table. A unit's scope stamps every clock of the unit
 * from one head keyed by the unit's heading, in the root's schema, as a sealed unit's founding stands there
 * (physical/ddl/seal.ts); a clock no unit holds stamps from its own child's, and a place from its group's, in its
 * relation's level's schema (physical/ddl/names.ts headIdentities).
 *
 *   CREATE TABLE "<schema>"."<head>" ("<k1>" <type 1> NOT NULL, …[, "<at>" <type> NOT NULL, "__stamper" xid8 NOT NULL],
 *     CONSTRAINT "<head key>" PRIMARY KEY ("<k1>", …))
 *   REVOKE ALL ON TABLE "<schema>"."<head>" FROM PUBLIC
 *   CREATE OR REPLACE FUNCTION "<schema>"."<stamp>"("__children_1" <type 1>[], …)
 *     RETURNS TABLE("<k1>" <type 1>, …, "<at>" <type>) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
 *     AS $$ BEGIN <a clock's one statement, or a place's two> END $$
 *   REVOKE EXECUTE ON FUNCTION "<schema>"."<stamp>"(…) FROM PUBLIC
 *
 * A clock's stamp is one statement, whose one probe of the head's primary key a key, its arbiter's, locks the key's head
 * FOR NO KEY UPDATE, waiting for a transaction that holds it to end, and returns it as it stands, a missing one inserted
 * unstamped (`unstamped`) (PostgreSQL 19, src/backend/executor/nodeModifyTable.c ExecOnConflictSelect). Under READ
 * COMMITTED, every write's level, the row it returns is the head's latest version once its lock is held, so it holds
 * whatever a transaction that held the head before it committed. It writes nothing another transaction reads: its stamp
 * is the transaction's own instant where its clock's guard set the head, the installation's clock `<now>`,
 * `"<schema>"."__now"()` (physical/ddl/clock.ts), where no stamp set it, else `greatest(<now>, h + 1)`; the clock's
 * guard alone sets the head, from the rows the inserting role's policy admitted (physical/ddl/clocked.ts).
 *
 *       RETURN QUERY WITH "r5"("c1", …, "c<n>", "c<n+1>") AS (INSERT INTO "<schema>"."<head>" AS "r2"
 *           ("<k1>", …, "<at>", "__stamper")
 *         SELECT DISTINCT "r3"."c1", "__children_2"["r3"."c2"], …, "<schema>"."__now"(), '0'::xid8
 *         FROM unnest("__children_1") WITH ORDINALITY AS "r3"("c1", "c2") ORDER BY "r3"."c1", "__children_2"["r3"."c2"], …
 *         ON CONFLICT ON CONSTRAINT "<head key>" DO SELECT FOR NO KEY UPDATE
 *         RETURNING "r2"."<k1>", …, "r2"."<at>", "r2"."__stamper")
 *       SELECT "r5"."c1", …, CASE WHEN "r5"."c<n+1>" = pg_current_xact_id() THEN "r5"."c<n>"
 *         WHEN "r5"."c<n+1>" = '0'::xid8 THEN <now> ELSE greatest(<now>, "r5"."c<n>" + 1) END FROM "r5";
 *
 * A place's stamp first locks each key's head, a missing one inserted: a conflict's WHERE FALSE updates nothing and
 * locks the row it meets, waiting for its stamper's transaction to end (PostgreSQL 19,
 * src/backend/executor/nodeModifyTable.c ExecOnConflictUpdate locks before it checks the WHERE); then reads each group's
 * rows under a snapshot taken after the lock, and writes nothing:
 *
 *       INSERT INTO "<schema>"."<head>" AS "r2" ("<k1>", …) SELECT DISTINCT "r3"."c1", … FROM unnest(…) …
 *         ON CONFLICT ON CONSTRAINT "<head key>" DO UPDATE SET <its last key column> = "r2".<it> WHERE FALSE;
 *       RETURN QUERY WITH "r1" AS (SELECT DISTINCT "r3"."c1", …, coalesce((SELECT "r4"."<place>" FROM <relation> AS "r4"
 *         WHERE "r4"."<g1>" = "r3"."c1" AND … ORDER BY "r4"."<place>" DESC LIMIT 1) + 1, 0) FROM unnest(…) …)
 *       SELECT "r1"."c1", …, "r1"."c<n>" FROM "r1";
 *
 * The table's key columns are its key's fields' (ir/instant.ts headKey), by their names and types, every clock's of the
 * scope alike; then a clock head's `__instant` (identity.headInstant), every clock's type, and `__stamper`
 * (identity.headStamper), the 64-bit id of the transaction that stamped the key last, the top-level transaction's inside
 * a savepoint too, which no other transaction's id is and no wraparound repeats. A place's head holds its key alone.
 * A migration that creates a clock head's table beside relations that may hold rows, a scope added to stored rows, a
 * key or a type changed, a clock joining a scope over stored rows, fills it from each of them
 * (`headFill`): each key's head the greatest value they hold at it, so it stands above every stored row; a fresh
 * installation's relations hold none. From then on a clock's guard is the head's only writer: a clock is only ever
 * stamped (`clockStated`), and a put of a relation with a clock is refused, so every value a relation holds at a key is
 * at most its head. A clock's deleted row leaves the head where it was, and a later stamp is above it too. A place's
 * head is filled by no migration: its stamp's lock inserts each row it meets missing.
 *
 * A place is its group's own: one past the greatest place the group holds, or 0 for a group that holds none, read by the
 * function's second statement, after its first has locked the group's head (a missing head inserted, an in-progress
 * one waited for), so under READ COMMITTED, every write's level, that statement's snapshot holds every place a call
 * that held the head before it stored, and the transaction's own. A call stamps each group once, in one statement
 * (write/frontend/instants.ts `stampedApart`), so the head holds no value: its row is the lock alone, and a call
 * writes it once, its lock, or its insert where it was missing. So a stamp no row of the group took stores nothing a
 * later stamp reads: no caller, whatever keys it states, puts a gap in a group's places, and a group a delete emptied
 * stamps 0 again with no write of its head. A place's relation admits no put and a delete of whole groups alone
 * (write/frontend/instants.ts), and a delete stands in its unit (docs/schema.md "Units"), whose borrow at the unit's
 * key, which the group holds, orders it against every stamp of the group.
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
 * carries it past. An aborted call's rows are rolled back with it, so a place stays gapless. Every call that stamps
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
	extendNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import type { Identifier } from "#compiler/core/ids.ts"
import {
	type Clock,
	type ClockHead,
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
	ConflictAction,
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
	TablePersistence,
	Target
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
	desc,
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
	subquery,
	table,
	target,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { assignments, ungenerated } from "#compiler/sql/generation.ts"
import { namedQuery } from "#compiler/sql/naming.ts"
import { writtenSublink } from "#compiler/sql/written.ts"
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
 * column's of its stamp's rows. */
const childColumn = (at: number): string => `c${at + 1}`

/** Every head table's column of the transaction that stamped each key last (identity.headStamper). */
export const headStamper: Identifier<"headStamper"> = identifierOf(identity.headStamper())

/**
 * The type of every head table's stamper (`headStamper`), a transaction's 64-bit id, pg_current_xact_id()'s: what its
 * CREATE TABLE declares it by (`headTable`) and an unstamped head holds (`unstamped`).
 */
const headStamperType: BuiltinTypeRef = types.xid8

/**
 * The stamper of a head a stamp's lock inserted and no stamp set, the null transaction id, which PostgreSQL never assigns
 * a transaction (FullTransactionId 0, InvalidTransactionId): such a head holds no value a stamp or a guard reads, as no
 * head at its key would.
 */
export const unstamped: Expr = lit.text("0", headStamperType)

/**
 * A head's table as a read of it is bound and planned (physical/ddl/context.ts KeyedTable), and its head's kind: a
 * clock's holds its value and its stamper beside its key; a place's, its key alone, the row its stamp locks, since a
 * place is read from its group's rows.
 */
export interface HeadTable extends KeyedTable {
	readonly kind: Head["kind"]
}

/**
 * A head's table (HeadTable) under the installed names `names`: the one account of its columns, its key's, each its key
 * field's, and a clock's value's (`headValue`), which its CREATE TABLE creates (`headTable`) and index planning plans
 * one on (physical/indexes/engine.ts), its primary key the arbiter of every stamp and guard.
 */
const headTableOf = (names: Pick<InstallNames, "head">, head: Head): HeadTable => {
	const keyed = mapNonEmpty(headKey(head), (f) => [f.column, f] as const)
	const value = headValue(head)
	return {
		kind: head.kind,
		relation: headText(head),
		table: names.head(headNameOf(head)),
		fields: head.kind === "clock" ? [...keyed, [value.column, value] as const] : keyed,
		key: mapNonEmpty(headKey(head), (f) => f.column)
	}
}

/**
 * Every head's table of `instants` under the installed names `names` (`headTableOf`), each a table `addStamps` creates,
 * its stamps and its clocks' guards touching it only through its primary key's arbiter.
 */
export const headTables = (
	instants: Instants,
	names: Pick<InstallNames, "head">
): ReadonlyArray<HeadTable> => headsOf(instants).map((head) => headTableOf(names, head))

/**
 * Whether a head's table is written to the WAL (sql/ast.ts TablePersistence): a clock's holds the last instant stamped
 * at each key, a fact every later stamp stands above, so it is logged; a place's holds no state, its rows only the
 * locks its stamps take, so it is unlogged, and a crash, a failover or a TRUNCATE that empties it loses nothing: each
 * stamp inserts the head row it meets missing, and reads its place from its group's rows.
 */
const headPersistence: { readonly [K in Head["kind"]]: TablePersistence } = {
	clock: "logged",
	place: "unlogged"
}

/** A head's table (HeadTable): its key's columns, a clock's value's and stamper's, keyed by its key. */
const headTable = (b: InstallBuilder, head: HeadTable, key: string): CreateTable => {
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
		persistence: headPersistence[head.kind],
		table: head.table,
		columns: extendNonEmpty(
			mapNonEmpty(head.fields, ([c, f]) => column(c, f.type)),
			head.kind === "clock" ? [builtinColumn(headStamper, headStamperType)] : []
		),
		primaryKey: {
			kind: "primaryKey",
			name: key,
			columns: mapNonEmpty(head.key, (c) => ({ column: c, withoutOverlaps: false }))
		},
		secondary: []
	}
}

/** The head's columns in the table's order, its key's, then a clock's value's and its stamper's. */
const headColumns = (head: Head): NonEmptyReadonlyArray<string> =>
	extendNonEmpty(
		mapNonEmpty(headKey(head), (f) => f.column),
		head.kind === "clock" ? [headValue(head).column, headStamper] : []
	)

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
 * The fill of a clock head's table from the relations `sources` (HeadSource), which a migration runs as it creates the
 * table beside relations that may hold rows (deploy/diff/diff.ts): each key's greatest stored value among them, so its
 * head stands above every row they hold, stamped by the migration's transaction, which writes no row of a relation the
 * head counts on after it. A fresh installation's relations hold none, so its head's table starts empty. A place's head
 * is never filled: it holds no value, and its stamp inserts the row it locks.
 *
 *   INSERT INTO "<schema>"."<head>" ("<k1>", …, "<at>", "__stamper")
 *   SELECT "r1"."c1", …, max("r1"."c<n>"), pg_current_xact_id() FROM (SELECT "r2"."<k1>", …, "r2"."<at>"
 *     FROM <relation> AS "r2" UNION ALL …) AS "r1"("c1", …, "c<n>") GROUP BY "r1"."c1", …
 */
export const headFill = (
	names: InstallNames,
	head: ClockHead,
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
 * The stamp function's statements (see the module's header): the lock of its keys' heads, then the stamp read after it, a
 * clock's `greatest(clock, h + 1)` and a place's one past the greatest place its group holds.
 */
const stampFunction = (
	names: InstallNames,
	installed: InstalledClock,
	head: Head,
	name: ObjectName,
	tableName: ObjectName,
	keyName: string,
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
	/** The key arrays read in lockstep: the first's elements with their places, by which each other's is read. */
	const keyArrays: FromItem = {
		kind: "function",
		call: call("unnest", [argument(first)]),
		alias: unnested,
		columns: { kind: "named", names: [element, position], ordinality: true },
		lateral: false,
		rows: "operand"
	}
	/** The head's last column (headColumns), which a lock's conflict sets to itself: a clock's stamper, a place's last key
	 * field. */
	const kept = defined(columns[columns.length - 1], "a head's last column")
	/**
	 * Each key's head locked, a missing one inserted from the key's distinct values, in key order, and `rest`, the
	 * columns after the key a clock's head holds: a conflict's WHERE FALSE updates nothing and locks the row it meets,
	 * waiting for its stamper's transaction to end (PostgreSQL 19, src/backend/executor/nodeModifyTable.c
	 * ExecOnConflictUpdate locks before it checks the WHERE).
	 */
	const lock = (
		rest: ReadonlyArray<Expr>,
		action: ConflictAction,
		returning: ReadonlyArray<Target>
	): Insert => ({
		kind: "insert",
		with: { kind: "none" },
		table: tableName,
		alias: { kind: "as", name: held },
		onConflict: { kind: "constraint", constraint: keyName, action },
		returning,
		columns,
		source: {
			kind: "query",
			query: {
				...select(
					distinctCore(
						extendNonEmpty(mapNonEmpty(children, target), rest.map(target)),
						[keyArrays],
						[]
					)
				),
				orderBy: children.map(asc)
			}
		}
	})
	/** What the function returns (write/insert/stamp.ts stampOutput), each of its columns the one of the stamp's rows at
	 * its place, its keys then its stamp. */
	const output = stampOutput(
		head,
		(f) => fieldColumnType(names, f.type).type,
		fieldColumnType(names, headValue(head).type).type
	)
	/** RETURN QUERY of the stamp's rows `last`, each column of the function's result the one of its row at its place. */
	const stampQuery = (last: OperandSelect): PlStatement => ({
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
				ctes: [{ name: stamped, materialized: "planner", use: "read", query: last }]
			}
		}
	})
	/** The stamp's statements: a clock's, one that locks each key's head and reads it by its one probe; a place's, the
	 * lock, then the stamp, read after it and writing nothing. */
	const statements = ((): NonEmptyReadonlyArray<PlStatement> => {
		switch (head.kind) {
			case "clock": {
				if (installed.kind === "none") {
					return defect(`the clock of ${headText(head)}, which an installation of no clock holds`)
				}
				const clock = clockNow(installed)
				const read = alias(5)
				const heads = mapNonEmpty(columns, (_, i) => childColumn(i))
				const readAt = (c: string): Expr =>
					col(read, defined(heads[columns.indexOf(c)], "a head column"))
				/** Each key's head, its arbiter's one probe locking it FOR NO KEY UPDATE, waiting for a transaction that
				 * holds it to end, and returning it as it stands, a missing one inserted unstamped (PostgreSQL 19,
				 * src/backend/executor/nodeModifyTable.c ExecOnConflictSelect): no statement here writes a head another
				 * transaction reads. */
				const locked = lock(
					[clock, unstamped],
					{ kind: "doSelectForNoKeyUpdate", where: [] },
					mapNonEmpty(columns, (c, i) => targetAs(col(held, c), childColumn(i)))
				)
				/** Each key's instant: the call's own transaction's where its guard set it, the clock where no stamp
				 * set the head, else the greater of the clock and one past the head (physical/ddl/clocked.ts sets the
				 * head from the rows it admits). */
				const instant = cast(
					{
						kind: "case",
						whens: [
							{ when: binary("=", readAt(headStamper), thisTransaction), result: readAt(at) },
							{ when: binary("=", readAt(headStamper), unstamped), result: clock }
						],
						else: { kind: "greatest", args: [clock, binary("+", readAt(at), one)] }
					},
					fieldColumnType(names, headValue(head).type).type
				)
				return [
					{
						kind: "returnQuery",
						query: {
							...provedSelect(
								"keyed",
								[
									...mapNonEmpty(key, (f, i) => targetAs(readAt(f.column), childColumn(i))),
									targetAs(instant, childColumn(key.length))
								],
								[cteRef(read)],
								[]
							),
							with: {
								kind: "ctes",
								recursive: false,
								ctes: [{ name: read, materialized: "planner", use: "read", query: locked }]
							}
						}
					}
				]
			}
			case "place": {
				const relation = names.relation(head.relation)
				/** The greatest place the key's group holds, none for a group of no row, read by the statement after
				 * the lock, so every place a transaction that held the lock before it stored is among it: the group's
				 * last row in its places' order, `ORDER BY <place> DESC LIMIT 1`, one descent of the relation's
				 * primary key to the group's last entry, the group a prefix of the key. A max() of the group reads it
				 * so only ungrouped (src/backend/optimizer/plan/planagg.c preprocess_minmax_aggregates returns on a
				 * GROUP BY), and an ungrouped aggregate yields NULL over an empty group, so a GROUP BY read the group
				 * whole, every place of it a stamp. */
				const place = col(stored, head.field.column)
				const greatest = subquery(writtenSublink, (): OperandSelect => ({
					...operandSelect(
						core(
							[target(place)],
							[table(relation.schema, relation.name, stored)],
							[
								and(
									mapNonEmpty(head.child, (f, i) =>
										eq(col(stored, f.column), defined(children[i], "a group field's key value"))
									)
								)
							]
						)
					),
					orderBy: [desc(place)],
					limit: { kind: "count", count: one }
				}))
				/** The lock: a conflict's WHERE FALSE updates nothing and locks the row it meets, waiting for its
				 * stamper's transaction to end (PostgreSQL 19, src/backend/executor/nodeModifyTable.c
				 * ExecOnConflictUpdate locks before it checks the WHERE). */
				const locked = lock(
					[],
					{
						kind: "doUpdate",
						set: assignments(ungenerated, held, [{ column: kept, value: col(held, kept) }]),
						where: [lit.bool(false)],
						region: { kind: "rows", of: "the stamped head at its key" }
					},
					[]
				)
				/** The lock, the body's first statement, so the stamp's snapshot is taken after it. */
				const lockStatement: PlStatement = { kind: "modify", statement: locked }
				/** Each key, and one past its group's greatest place, or 0: the head holds no value, so nothing a stamp no
				 * row took is read again. */
				const stampStatement = stampQuery(
					operandSelect(
						distinctCore(
							[
								...mapNonEmpty(children, (c, i) => targetAs(c, childColumn(i))),
								targetAs(
									cast(
										firstNonNull([binary("+", greatest, one), lit.int(0, types.bigint)]),
										fieldColumnType(names, headValue(head).type).type
									),
									childColumn(key.length)
								)
							],
							[keyArrays],
							[]
						)
					)
				)
				return [lockStatement, stampStatement]
			}
		}
	})()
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
		body: { declare: [], body: statements }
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
		const fn = stampFunction(b.names, clock, head, fnName, tableName, key, params)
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
