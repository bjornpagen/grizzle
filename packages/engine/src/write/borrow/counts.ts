/**
 * The installed count-holding function of a schema (core/identity.ts identity.borrowCounts), which a loader's call runs
 * first, under no plan advice (planAdvice `absent`), so no statement of the call, and no read after it commits, is
 * planned while PostgreSQL counts a table the call writes as empty.
 *
 * PostgreSQL 19, planning with no advice, sizes a table counted 0 that holds pages at 0 rows whatever it holds
 * (tableam.c table_block_relation_estimate_size: its density is 0), so every index path of a keyed read costs one row
 * (selfuncs.c genericcostestimate clamps numIndexTuples to 1 and numIndexPages to 1), and every index holding a column
 * the read binds ties the one the read was planned on: add_path keeps the path met first, the index made last, which
 * may read every row its prefix holds where the key probes one. A table counted 0 that holds no page is read by a
 * sequential scan of no cost, a plan a session keeps while the table grows. A VACUUM or an ANALYZE writes that count
 * when it meets a table whose only rows are an open write's (vacuumlazy.c and heapam_handler.c count a row whose insert
 * is in progress as none), and every VACUUM after it spreads the density of 0 over the pages it skips
 * (vacuum.c vac_estimate_reltuples), until an ANALYZE counts again. Of unknown size (reltuples -1), the planner sizes the
 * table by its pages and its rows' width, as one never counted, and the read's own index wins.
 *
 * `<schema>.__borrow_counts(tables bigint[]) RETURNS void`, SECURITY DEFINER, so it runs as the installation's owner,
 * who reads every table and holds MAINTAIN on it (pg_restore_relation_stats requires it), walks the tables of `tables`
 * (each a table's oid) in the order of their oids, reading for each, as it reaches it, whether it holds no committed
 * row (a NOT EXISTS of its table, its body's one branch of every table of the installation, so the function is created
 * again whenever they change) and then whether pg_class counts it 0, the later read seeing every count committed before
 * it. A table neither empty nor counted 0 is passed over: a VACUUM or an ANALYZE counts its committed rows, but for one
 * that extrapolates a density near 0 over pages it skips or samples (vacuum.c vac_estimate_reltuples, analyze.c's
 * block sample) or meets a plain write's open insert, whose 0 the next loader's call states unknown again. For any
 * other table:
 *
 * - where `pg_try_advisory_xact_lock(1259, <oid>)` takes the table's count hold, it states the table and each partial
 *   index of it counted 0 of unknown size, `pg_restore_relation_stats(..., 'reltuples', -1)`, which takes the table's
 *   SHARE UPDATE EXCLUSIVE lock and holds it to the end of the transaction, writing pg_class transactionally only where
 *   the count differs (relation_stats.c relation_statistics_update_internal); so no VACUUM or ANALYZE, which take that
 *   lock (autovacuum skips a table it cannot lock, an anti-wraparound one and an operator's wait), counts the table
 *   while the call's rows are in progress, one that held the lock when the call came finishes first, and its count of 0
 *   is stated unknown again under the lock;
 * - where another call holds the hold, it waits for that call's end, taking the hold shared and releasing it at once
 *   (`pg_advisory_lock_shared`, `pg_advisory_unlock_shared`), so it holds nothing of the table's after, and then calls
 *   itself over the table alone, which reads the table again: the holder committed rows into it, which a count counts,
 *   and its statement of unknown size, so the table is passed over; or it did not, and the call takes the hold or waits
 *   again.
 *
 * So a table holds a count of 0, or no committed row, under the lock of one call at a time, every call that meets it so
 * waits for that one call's end, once for each holder that left it so, and a table holding committed rows and counted
 * other than 0 costs a call two reads and no lock. The hold is the advisory lock of the two-key form, keyed by
 * pg_class's own oid and the table's (lock.c LOCKTAG_ADVISORY with field4 2), which no lock of the one-key form a borrow
 * takes (field4 1) shares. A call waits only for a table later in oid order than every table it holds, and VACUUM and
 * autovacuum hold one table at a time, so no two of them wait on each other; an ANALYZE of several tables in one
 * transaction, in another order, may, which PostgreSQL's deadlock check ends by refusing one of them (40P01).
 */
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { PlanAdvice } from "#compiler/core/advice.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import type {
	CreateFunction,
	Expr,
	FunctionName,
	FunctionParam,
	ObjectName,
	PlStatement,
	Revoke,
	Select
} from "#compiler/sql/ast.ts"
import {
	arrayInside,
	arrayOf,
	asc,
	call,
	cast,
	col,
	core,
	distinctCore,
	eq,
	exists,
	lit,
	notExists,
	operandSelect,
	or,
	provedCore,
	qualifiedCall,
	select,
	setOperation,
	subquery,
	table,
	target,
	types
} from "#compiler/sql/build.ts"
import { writtenCorrelated } from "#compiler/sql/written.ts"

const countsFunctionName: string = identifierOf(identity.borrowCounts())

/** Whether a loader's call of a write runs the count-holding function first (`countsUnder`). */
export type CountsHeld = "advised" | "held"

/**
 * Whether an installation holds its loaders' counts, by its PlanAdvice: `pinned` plans every statement under the
 * advice its compiler proved, whatever PostgreSQL counts (`advised`), so it installs no count-holding function and a
 * loader's call runs none; `absent` installs it and every loader's call runs it first (`held`).
 */
export const countsUnder: { readonly [A in PlanAdvice]: CountsHeld } = {
	pinned: "advised",
	absent: "held"
}

/** An array of a builtin type with one. */
const arrayType = (element: TypeRef): TypeRef =>
	defined(arrayOf(element), "an array of a builtin type")

/** The tables the call writes, each its oid (a regclass's, cast to bigint by the call: `countsCall`). */
const tablesParam: FunctionParam = { name: "tables", type: arrayType(types.bigint) }

/** The class a table's count hold is keyed by: pg_class's own oid (pg_class.h RelationRelationId). */
const holdClass = 1259

/** The variables of the walk: the table's schema, its name, its oid, its oid as an integer key, whether it is counted 0
 * and whether it holds no committed row; and a partial index's name. */
const variables = {
	schema: "held_schema",
	name: "held_name",
	oid: "held_oid",
	key: "held_key",
	zero: "held_zero",
	empty: "held_empty",
	index: "held_index"
} as const

export const countsFunction = (schema: string): FunctionName => ({
	schema,
	name: countsFunctionName,
	args: [tablesParam.type]
})

const v = (name: string): Expr => ({ kind: "plVar", name })

/** The hold's key: the class and the table's oid, an integer. */
const holdKey = (): ReadonlyArray<Expr> => [lit.int(holdClass, types.integer), v(variables.key)]

/**
 * The tables of `tables`, each once, in the order of their oids, with their schema, name, oid and oid as an integer,
 * each catalog read in a level of its own:
 *
 *   SELECT (SELECT n.nspname::text FROM pg_catalog.pg_namespace AS n WHERE n.oid = c.relnamespace), c.relname::text,
 *     c.oid::bigint, c.oid::integer
 *   FROM pg_catalog.pg_class AS c WHERE c.oid = ANY (tables) ORDER BY c.oid
 */
const walkedTables = (): Select => {
	const c = "c"
	const n = "n"
	return {
		...select(
			provedCore(
				"keyed",
				[
					target(
						subquery(writtenCorrelated, () =>
							operandSelect(
								core(
									[target(cast(col(n, "nspname"), types.text))],
									[table("pg_catalog", "pg_namespace", n)],
									[eq(col(n, "oid"), col(c, "relnamespace"))]
								)
							)
						)
					),
					target(cast(col(c, "relname"), types.text)),
					target(cast(col(c, "oid"), types.bigint)),
					target(cast(col(c, "oid"), types.integer))
				],
				[table("pg_catalog", "pg_class", c)],
				[{ kind: "equalsAny", expr: col(c, "oid"), array: v(tablesParam.name), schema: undefined }]
			)
		),
		orderBy: [asc(col(c, "oid"))]
	}
}

/** held_zero := (SELECT c.reltuples = 0 FROM pg_catalog.pg_class AS c WHERE c.oid = held_oid): read when it is read. */
const zeroRead: PlStatement = {
	kind: "assign",
	target: variables.zero,
	value: subquery(writtenCorrelated, () =>
		operandSelect(
			core(
				[target(eq(col("c", "reltuples"), lit.int(0, types.real)))],
				[table("pg_catalog", "pg_class", "c")],
				[eq(col("c", "oid"), v(variables.oid))]
			)
		)
	)
}

/**
 * held_empty := CASE WHEN held_oid = '<t>'::regclass::bigint THEN NOT EXISTS (SELECT FROM <t>) ... ELSE false END,
 * over every table `tables` of the installation: whether the walk's table holds no committed row, read when it is read,
 * as the function's owner, who reads every table, each table's read its own branch's, which only that branch runs.
 */
const emptyRead = (tables: ReadonlyArray<ObjectName>): PlStatement => ({
	kind: "assign",
	target: variables.empty,
	value: isNonEmpty(tables)
		? {
				kind: "case",
				whens: mapNonEmpty(tables, (t) => ({
					when: eq(v(variables.oid), cast({ kind: "regclass", relation: t }, types.bigint)),
					result: notExists(writtenCorrelated, () =>
						operandSelect(core([], [table(t.schema, t.name, "t")], []))
					)
				})),
				else: lit.bool(false)
			}
		: lit.bool(false)
})

/**
 * The partial indexes of the walk's table counted 0, each its name, in the order of their oids, each catalog read in a
 * level of its own:
 *
 *   SELECT i.relname::text FROM pg_catalog.pg_class AS i WHERE i.reltuples = 0 AND EXISTS (SELECT FROM
 *     pg_catalog.pg_index AS x WHERE x.indexrelid = i.oid AND x.indrelid = held_oid AND x.indpred IS NOT NULL)
 *   ORDER BY i.oid
 */
const zeroPartials = (): Select => {
	const x = "x"
	const i = "i"
	return {
		...select(
			provedCore(
				"keyed",
				[target(cast(col(i, "relname"), types.text))],
				[table("pg_catalog", "pg_class", i)],
				[
					eq(col(i, "reltuples"), lit.int(0, types.real)),
					exists(writtenCorrelated, () =>
						operandSelect(
							core(
								[],
								[table("pg_catalog", "pg_index", x)],
								[
									eq(col(x, "indexrelid"), col(i, "oid")),
									eq(col(x, "indrelid"), v(variables.oid)),
									{ kind: "isNotNull", expr: col(x, "indpred") }
								]
							)
						)
					)
				]
			)
		),
		orderBy: [asc(col(i, "oid"))]
	}
}

/** PERFORM pg_restore_relation_stats('schemaname', held_schema, 'relname', <name>, 'reltuples', '-1'::real). */
const statedUnknown = (name: Expr): PlStatement => ({
	kind: "perform",
	query: core(
		[
			target(
				call("pg_restore_relation_stats", [
					lit.text("schemaname", types.text),
					v(variables.schema),
					lit.text("relname", types.text),
					name,
					lit.text("reltuples", types.text),
					lit.text("-1", types.real)
				])
			)
		],
		[],
		[]
	)
})

/** PERFORM <call>: one statement, so each of a branch's calls runs in its order. */
const performed = (called: Expr): PlStatement => ({
	kind: "perform",
	query: core([target(called)], [], [])
})

/** The function of `schema` called over the walk's table alone: `ARRAY(SELECT held_oid)`. */
const calledAgain = (schema: string): Expr =>
	qualifiedCall({ kind: "qualified", schema, name: countsFunctionName, volatility: "VOLATILE" }, [
		arrayInside(writtenCorrelated, () =>
			select(provedCore("oneRow", [target(v(variables.oid))], [], []))
		)
	])

/** The body of the walk at one table (see the module's header). */
const heldTable = (
	schema: string,
	tables: ReadonlyArray<ObjectName>
): ReadonlyArray<PlStatement> => [
	emptyRead(tables),
	zeroRead,
	{
		kind: "if",
		branches: [
			{
				condition: or([v(variables.zero), v(variables.empty)]),
				body: [
					{
						kind: "if",
						branches: [
							{
								condition: call("pg_try_advisory_xact_lock", holdKey()),
								body: [
									statedUnknown(v(variables.name)),
									{
										kind: "forQuery",
										variables: [variables.index],
										query: zeroPartials(),
										body: [statedUnknown(v(variables.index))]
									}
								]
							}
						],
						else: [
							performed(call("pg_advisory_lock_shared", holdKey())),
							performed(call("pg_advisory_unlock_shared", holdKey())),
							performed(calledAgain(schema))
						]
					}
				]
			}
		],
		else: []
	}
]

/**
 * The count-holding function's DDL over the installation's tables `tables`: its CREATE FUNCTION, then the REVOKE EXECUTE
 * ... FROM PUBLIC that follows it at once.
 */
export const countsFunctionDdl = (
	schema: string,
	tables: ReadonlyArray<ObjectName>
): readonly [CreateFunction, Revoke] => [
	{
		kind: "createFunction",
		advice: noAdvice,
		language: "plpgsql",
		runsUnder: "closedPath",
		name: { schema, name: countsFunctionName },
		params: [tablesParam],
		returns: "void",
		volatility: "VOLATILE",
		parallel: "UNSAFE",
		security: "DEFINER",
		body: {
			declare: [
				{ name: variables.schema, type: types.text },
				{ name: variables.name, type: types.text },
				{ name: variables.oid, type: types.bigint },
				{ name: variables.key, type: types.integer },
				{ name: variables.zero, type: types.boolean },
				{ name: variables.empty, type: types.boolean },
				{ name: variables.index, type: types.text }
			],
			body: [
				{
					kind: "forQuery",
					variables: [variables.schema, variables.name, variables.oid, variables.key],
					query: walkedTables(),
					body: heldTable(schema, tables)
				}
			]
		}
	},
	{
		kind: "revoke",
		privileges: ["EXECUTE"],
		on: { kind: "FUNCTION", names: [countsFunction(schema)] },
		from: [{ kind: "PUBLIC" }]
	}
]

/**
 * The statement a loader's call runs first: `SELECT <schema>.__borrow_counts(ARRAY(SELECT '<table>'::regclass::bigint
 * UNION SELECT ...))` over every table its write writes, each by its name, which a rewrite of schema object names moves
 * (sql/ast.ts RegclassRef); the function reads the array as a set.
 */
export const countsCall = (schema: string, tables: NonEmptyReadonlyArray<ObjectName>): Select => {
	const [first, second, ...rest] = mapNonEmpty(tables, (t) =>
		distinctCore([target(cast({ kind: "regclass", relation: t }, types.bigint))], [], [])
	)
	const array = arrayInside(writtenCorrelated, () =>
		select(second === undefined ? first : setOperation("UNION", [first, second, ...rest]))
	)
	return select(
		provedCore(
			"oneRow",
			[
				target(
					cast(
						qualifiedCall(
							{ kind: "qualified", schema, name: countsFunctionName, volatility: "VOLATILE" },
							[array]
						),
						types.text
					)
				)
			],
			[],
			[]
		)
	)
}
