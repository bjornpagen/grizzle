/**
 * The installed borrow function of a schema (core/identity.ts identity.borrow): the one function every lock a call
 * borrows is taken by, its flight's and its judge's, called with every lock id a borrow names once, with whether it is
 * borrowed exclusive, ordered by its kind's rank, then its id (write/borrow/statement.ts), so the locks it takes in that
 * order are the one total order (rank, id) every transaction takes its locks in.
 *
 * `<schema>.__borrow(ids bigint[], exclusive boolean[], reserve bigint) RETURNS void` decides, for each kind it is
 * handed (a kind's own lock, write/borrow/lock.ts kindOfId, is the least id of its class):
 *
 * - a kind its transaction holds exclusive already: its own lock exclusive, which covers every id of it, so no key of it
 *   is taken;
 * - a kind its transaction holds shared already: its own lock shared, then each key in its mode, never escalated, so no
 *   lock is taken shared and then exclusive, which two transactions holding it shared would deadlock on;
 * - any other kind, an open one: its own lock shared, then each key in its mode, unless the water-fill escalates it, its
 *   own lock exclusive alone, which covers every key of it in either mode.
 *
 * The room is max_locks_per_transaction, less the reserve it is handed (`reserveParam`), the entries of the server's
 * table its transaction may hold beside its borrows, less the locks its transaction's borrows took so far
 * (runtime/write/steps.ts borrowedSettings `held`), less every own lock and key of a kind held already. The open kinds
 * need their keys and their own locks, Σ (keys + 1); the water-fill keeps the open kinds of the fewest keys, in order of
 * their keys and then latest first, while the keys kept and one lock for each open kind fit the room, and escalates the
 * rest: the fewest kinds escalate, the largest first and the first in the order where two tie, and a kind whose keys fit
 * beside the rest takes them all. So no transaction holds more than max_locks_per_transaction entries where its room
 * holds each kind's own lock, and the lock table, which holds max_locks_per_transaction × (MaxBackends +
 * max_prepared_transactions) (PostgreSQL 19 lock.c NLOCKENTS), never runs out (53200), however many calls run at once.
 * A kind's own lock is the two-key form (write/borrow/lock.ts kindLockKey), so no other installation of the database
 * takes it; every key a call takes stands under its kind's own lock, and a call that escalates a kind waits for every
 * call holding a key of it. PostgreSQL's advisory locks have no intent mode, so a kind's shared lock is what an
 * exclusive one waits for.
 *
 * It records, local to the transaction, the count its borrows took so far and the kinds' own locks they hold shared and
 * exclusive (`borrowedSettings` `held`, `sharedKinds`, `exclusiveKinds`), which size the next borrow's room, keep it
 * from escalating a kind held shared, and spare it every key of a kind held exclusive: a judge at COMMIT that borrows
 * keys of a kind its flight escalated takes none of them again. A kind they name is taken again in its mode, a lock held
 * already adding no entry, so nothing the function reads decides a lock it skips. Every id it is handed stands covered
 * once it returns, by its own lock at its mode or by its kind's lock exclusive, so the ids the borrow statement records
 * are what a guard holds the call to (statement.ts buildGuard).
 *
 * Its body is one statement (`borrowQuery`), one plan a session: the decision is a set computation over its k kinds,
 * grouped and windowed, and the locks are taken in order over its decided rows, a fenced sort of them by place, each
 * kind's own lock at its first key's place and before its keys (its id the least of its class), so the order is the
 * statement's by construction. Every role executes it (physical/ddl/roles.ts); it reads and writes no table, and a lock
 * it takes is the transaction's until it ends.
 */
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { borrowedSettings } from "#compiler/runtime/write/steps.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import type {
	CreateFunction,
	Expr,
	FunctionName,
	FunctionParam,
	OperandSelect,
	Revoke,
	SelectCore
} from "#compiler/sql/ast.ts"
import {
	and,
	arrayInside,
	arrayOf,
	asc,
	binary,
	call,
	cast,
	col,
	core,
	countStar,
	cte,
	cteRefAs,
	derived,
	desc,
	eq,
	firstNonNull,
	grouped,
	join,
	le,
	lit,
	not,
	operandSelect,
	operandUnionAll,
	or,
	provedCore,
	select,
	subquery,
	target,
	types,
	windowOf,
	withOf
} from "#compiler/sql/build.ts"
import { namedQuery } from "#compiler/sql/naming.ts"
import { writtenSublink } from "#compiler/sql/written.ts"
import { kindLockKey, kindOfId } from "#compiler/write/borrow/lock.ts"

export const borrowFunctionName: string = identifierOf(identity.borrow())

/**
 * The entries of the lock table a transaction holds for itself beside its relations' and its borrows' (see the module's
 * header): its own virtual transaction id and transaction id; one each of what it holds only while it waits or works on
 * it; and the catalogs a cache miss holds at once.
 *
 * @limitKind derived
 * @owner PostgreSQL 19.0
 * @unit lock table entries
 * @scope one served transaction's entries beside its relations and its advisory locks
 * @constraint 2 own ids (VIRTUALTRANSACTION, TRANSACTION) + 7 held while waiting or working (a waited TRANSACTION and
 *   VIRTUALTRANSACTION, a TUPLE, a PAGE, a RELATION_EXTEND, a waited and an own SPECULATIVE_TOKEN; locktag.h) + 8
 *   catalog relations at once (a catalog, its index, its TOAST table and that table's index, twice over for a
 *   descriptor built inside another's build)
 * @source https://github.com/postgres/postgres/blob/REL_19_0/src/include/storage/locktag.h
 */
export const transactionLocks = 2 + 7 + 8

/** An array of a builtin type with one. */
const arrayType = (element: TypeRef): TypeRef =>
	defined(arrayOf(element), "an array of a builtin type")

/** The lock ids, in the order they are taken. */
const idsParam: FunctionParam = { name: "ids", type: arrayType(types.bigint) }

/** Whether each id at its subscript is taken exclusive. */
const exclusiveParam: FunctionParam = { name: "exclusive", type: arrayType(types.boolean) }

/**
 * The entries of the lock table the calling transaction holds beside its borrows: a served write's its own, counted
 * from what its transaction reaches (program/planned.ts writeReserve), the judge's the server's own locks of a
 * transaction alone (`transactionLocks`), its served transaction's flight having taken every key it borrows again.
 */
const reserveParam: FunctionParam = { name: "reserve", type: types.bigint }

export const borrowFunction = (schema: string): FunctionName => ({
	schema,
	name: borrowFunctionName,
	args: [idsParam.type, exclusiveParam.type, reserveParam.type]
})

const v = (name: string): Expr => ({ kind: "plVar", name })

const int = (n: number): Expr => lit.int(n, types.integer)

/** The setting `name` local to the transaction, of type `type`, `absent` where no borrow set it. */
const setting = (name: string, type: TypeRef, absent: string): Expr =>
	cast(
		firstNonNull([
			{
				kind: "nullif",
				expr: call("current_setting", [lit.text(name, types.text), lit.bool(true)]),
				absent: lit.text("", types.text)
			},
			lit.text(absent, types.text)
		]),
		type
	)

const heldSoFar = setting(borrowedSettings.held, types.integer, "0")
const sharedSoFar = setting(borrowedSettings.sharedKinds, arrayType(types.bigint), "{}")
const ownedSoFar = setting(borrowedSettings.exclusiveKinds, arrayType(types.bigint), "{}")

/** `value = ANY(array)`. */
const among = (value: Expr, array: Expr): Expr => ({
	kind: "equalsAny",
	expr: value,
	array,
	schema: undefined
})

/** set_config(setting, value::text, true): the setting, local to the transaction. */
const recorded = (name: string, value: Expr): Expr =>
	call("set_config", [lit.text(name, types.text), cast(value, types.text), lit.bool(true)])

/** The lock of `key` in the mode `exclusive`: pg_advisory_xact_lock where it is exclusive, else its shared form. */
const inMode = (key: ReadonlyArray<Expr>, exclusive: Expr): Expr => ({
	kind: "case",
	whens: [{ when: exclusive, result: call("pg_advisory_xact_lock", key) }],
	else: call("pg_advisory_xact_lock_shared", key)
})

/** The names the statement's own text holds: its CTEs and the columns of each. */
const q = {
	requested: "r1",
	kinds: "r2",
	decided: "r3",
	planned: "r4",
	taken: "r5",
	walk: "u",
	ordered: "r6",
	borrow: "r7"
} as const
const c = {
	id: "c1",
	mode: "c2",
	place: "c3",
	kind: "c4",
	keys: "c5",
	first: "c6",
	held: "c7",
	owned: "c8",
	escalated: "c9",
	lock: "c10",
	count: "c11",
	shared: "c12",
	exclusive: "c13"
} as const

/**
 * The borrow, one query (see the module's header), under the names its own text holds:
 *
 *   WITH r1 (c1, c2, c3, c4) AS (SELECT ids[u.c3], exclusive[u.c3], u.c3, ids[u.c3] & <the class mask>
 *                                FROM generate_subscripts(ids, 1) AS u (c3)),
 *   r2 (c4, c5, c6, c7, c8) AS (SELECT r1.c4, count(*), min(r1.c3), r1.c4 = ANY(<shared so far>) OR r1.c4 = ANY(<owned
 *                               so far>), r1.c4 = ANY(<owned so far>) FROM r1 GROUP BY r1.c4),
 *   r3 (c4, c6, c8, c9) AS (SELECT r2.c4, r2.c6, r2.c8, NOT r2.c7 AND <the open kinds' keys up to it, fewest first, and
 *                           one lock each open kind> > <the room> FROM r2),
 *   r4 (c1, c2, c3) AS (SELECT r1.c1, r1.c2, r1.c3 FROM r1 JOIN r3 ON r3.c4 = r1.c4 WHERE NOT r3.c8 AND NOT r3.c9
 *                       UNION ALL SELECT r3.c4, r3.c8 OR r3.c9, r3.c6 FROM r3),
 *   r5 (c10) AS MATERIALIZED (SELECT <the lock of r6.c1 in its mode> FROM (SELECT r4.c1, r4.c2, r4.c3 FROM r4
 *                              ORDER BY r4.c3, r4.c1 OFFSET 0) AS r6)
 *   SELECT (SELECT count(*) FROM r5), ARRAY(<the kinds taken shared>), ARRAY(<the kinds taken exclusive>)
 *
 * A kind's own lock row carries the kind's own id and its first key's place, and the id is the least of its class, so
 * the sort takes it before its keys; a key's row its id and place. The room is max_locks_per_transaction less the
 * reserve, the locks taken so far and every own lock and key of a kind held already, each kind's share a window over
 * every kind (`overKinds`), so nothing divides and no sum is of no row.
 */
const borrowQuery = (schema: string): OperandSelect => {
	const at = (array: FunctionParam): Expr => ({
		kind: "subscript",
		array: v(array.name),
		index: col(q.walk, c.place)
	})
	const requested = cte(
		q.requested,
		namedQuery(
			operandSelect(
				core(
					[
						target(at(idsParam)),
						target(at(exclusiveParam)),
						target(col(q.walk, c.place)),
						target(kindOfId(at(idsParam)))
					],
					[
						{
							kind: "function",
							call: call("generate_subscripts", [v(idsParam.name), int(1)]),
							alias: q.walk,
							columns: { kind: "named", names: [c.place], ordinality: false },
							lateral: false,
							rows: "operand"
						}
					],
					[]
				)
			),
			[c.id, c.mode, c.place, c.kind]
		)
	)
	const kindRef = col(q.requested, c.kind)
	const kinds = cte(
		q.kinds,
		namedQuery(
			operandSelect(
				grouped(
					core(
						[
							target(kindRef),
							target(countStar()),
							target(call("min", [col(q.requested, c.place)])),
							target(or([among(kindRef, sharedSoFar), among(kindRef, ownedSoFar)])),
							target(among(kindRef, ownedSoFar))
						],
						[cteRefAs(q.requested, q.requested)],
						[]
					),
					[kindRef]
				)
			),
			[c.kind, c.keys, c.first, c.held, c.owned]
		)
	)
	/** The sum over every kind of `value`. */
	const overKinds = (value: Expr): Expr => ({ ...call("sum", [value]), over: windowOf([], []) })
	const open = not(col(q.kinds, c.held))
	const room = binary(
		"-",
		binary(
			"-",
			binary(
				"-",
				cast(
					call("current_setting", [lit.text("max_locks_per_transaction", types.text)]),
					types.integer
				),
				v(reserveParam.name)
			),
			heldSoFar
		),
		overKinds({
			kind: "case",
			whens: [
				{ when: col(q.kinds, c.owned), result: lit.int(1, types.bigint) },
				{
					when: col(q.kinds, c.held),
					result: binary("+", col(q.kinds, c.keys), lit.int(1, types.bigint))
				}
			],
			else: lit.int(0, types.bigint)
		})
	)
	/** The keys of the open kinds up to this one, fewest first and latest first on a tie (its own among them). */
	const keptUpTo: Expr = {
		...call("sum", [
			{
				kind: "case",
				whens: [{ when: open, result: col(q.kinds, c.keys) }],
				else: lit.int(0, types.bigint)
			}
		]),
		over: windowOf([open], [asc(col(q.kinds, c.keys)), desc(col(q.kinds, c.first))])
	}
	const openKinds = overKinds({
		kind: "case",
		whens: [{ when: open, result: lit.int(1, types.bigint) }],
		else: lit.int(0, types.bigint)
	})
	const decided = cte(
		q.decided,
		namedQuery(
			operandSelect(
				core(
					[
						target(col(q.kinds, c.kind)),
						target(col(q.kinds, c.first)),
						target(col(q.kinds, c.owned)),
						target(and([open, not(le(binary("+", keptUpTo, openKinds), room))]))
					],
					[cteRefAs(q.kinds, q.kinds)],
					[]
				)
			),
			[c.kind, c.first, c.owned, c.escalated]
		)
	)
	const keyRows = core(
		[
			target(col(q.requested, c.id)),
			target(col(q.requested, c.mode)),
			target(col(q.requested, c.place))
		],
		[
			join(
				cteRefAs(q.requested, q.requested),
				cteRefAs(q.decided, q.decided),
				eq(col(q.decided, c.kind), col(q.requested, c.kind))
			)
		],
		[not(col(q.decided, c.owned)), not(col(q.decided, c.escalated))]
	)
	const kindRows = core(
		[
			target(col(q.decided, c.kind)),
			target(or([col(q.decided, c.owned), col(q.decided, c.escalated)])),
			target(col(q.decided, c.first))
		],
		[cteRefAs(q.decided, q.decided)],
		[]
	)
	const planned = cte(
		q.planned,
		namedQuery(operandSelect(operandUnionAll([keyRows, kindRows])), [c.id, c.mode, c.place])
	)
	const id = col(q.ordered, c.id)
	const ordered: OperandSelect = {
		...operandSelect(
			core(
				[
					target(col(q.planned, c.id)),
					target(col(q.planned, c.mode)),
					target(col(q.planned, c.place))
				],
				[cteRefAs(q.planned, q.planned)],
				[]
			)
		),
		orderBy: [asc(col(q.planned, c.place)), asc(col(q.planned, c.id))],
		fence: "barrier"
	}
	const taken = {
		...cte(
			q.taken,
			namedQuery(
				operandSelect(
					core(
						[
							target(
								cast(
									{
										kind: "case",
										whens: [
											{
												when: eq(id, kindOfId(id)),
												result: inMode(kindLockKey(id, schema), col(q.ordered, c.mode))
											}
										],
										else: inMode([id], col(q.ordered, c.mode))
									},
									types.text
								)
							)
						],
						[derived(namedQuery(ordered, [c.id, c.mode, c.place]), q.ordered, false)],
						[]
					)
				),
				[c.lock]
			)
		),
		materialized: "MATERIALIZED" as const
	}
	/** ARRAY(SELECT r3.c4 FROM r3 WHERE <kept or escalated> ORDER BY r3.c6): the kinds taken in a mode. */
	const kindsTaken = (exclusive: boolean): Expr =>
		arrayInside(writtenSublink, () => ({
			...select(
				provedCore(
					"keyed",
					[target(col(q.decided, c.kind))],
					[cteRefAs(q.decided, q.decided)],
					[
						exclusive
							? or([col(q.decided, c.owned), col(q.decided, c.escalated)])
							: and([not(col(q.decided, c.owned)), not(col(q.decided, c.escalated))])
					]
				)
			),
			orderBy: [asc(col(q.decided, c.first))]
		}))
	return {
		...operandSelect(
			core(
				[
					target(
						subquery(writtenSublink, () =>
							operandSelect(core([target(countStar())], [cteRefAs(q.taken, q.taken)], []))
						)
					),
					target(kindsTaken(false)),
					target(kindsTaken(true))
				],
				[],
				[]
			)
		),
		with: withOf([requested, kinds, decided, planned, taken])
	}
}

/**
 * PERFORM set_config(held, held so far + its locks), set_config(sharedKinds, …), set_config(exclusiveKinds, …) FROM
 * (<borrowQuery>) AS r7 (c11, c12, c13): the borrow and its record, one statement.
 */
const borrowRecorded = (schema: string): SelectCore =>
	core(
		[
			target(recorded(borrowedSettings.held, binary("+", heldSoFar, col(q.borrow, c.count)))),
			target(
				recorded(borrowedSettings.sharedKinds, binary("||", sharedSoFar, col(q.borrow, c.shared)))
			),
			target(
				recorded(
					borrowedSettings.exclusiveKinds,
					binary("||", ownedSoFar, col(q.borrow, c.exclusive))
				)
			)
		],
		[derived(namedQuery(borrowQuery(schema), [c.count, c.shared, c.exclusive]), q.borrow, false)],
		[]
	)

/**
 * The borrow function's DDL: its CREATE FUNCTION, then the REVOKE EXECUTE ... FROM PUBLIC that follows it at once. Its
 * text is the schema's name and nothing of the installation's kinds.
 */
export const borrowFunctionDdl = (schema: string): readonly [CreateFunction, Revoke] => [
	{
		kind: "createFunction",
		advice: noAdvice,
		language: "plpgsql",
		runsUnder: "closedPath",
		name: { schema, name: borrowFunctionName },
		params: [idsParam, exclusiveParam, reserveParam],
		returns: "void",
		volatility: "VOLATILE",
		parallel: "UNSAFE",
		security: "DEFINER",
		body: {
			declare: [],
			body: [{ kind: "perform", query: borrowRecorded(schema) }]
		}
	},
	{
		kind: "revoke",
		privileges: ["EXECUTE"],
		on: { kind: "FUNCTION", names: [borrowFunction(schema)] },
		from: [{ kind: "PUBLIC" }]
	}
]
