/**
 * The installed borrow functions of a schema (core/identity.ts identity.borrow, identity.borrowEscalating): the two
 * functions every lock a call borrows is taken by, its flight's and its judge's, each called with every lock id a borrow
 * names once, with whether it is borrowed exclusive, ordered by its kind's rank, then its id (write/borrow/statement.ts),
 * which a caller hands its ids in so a function that walks them in that order takes them in it, an order PL/pgSQL's FOR
 * over a query with ORDER BY states (PostgreSQL 19 documentation, "Looping Through Query Results"), and its integer FOR
 * over their subscripts ("FOR (Integer Variant)"), the plain one's walk, whatever the planner does with the statement
 * that calls it.
 *
 * `<schema>.__borrow(ids bigint[], exclusive boolean[]) RETURNS void`, the plain one, takes each id's lock in its mode:
 * what a call borrowing no unit declared "bulk" runs (write/borrow/statement.ts BorrowCall). Its body is simple
 * expressions alone (`borrowFunctionDdl`), so a call runs no statement through the executor.
 *
 * `<schema>.__borrow_escalating(ids bigint[], exclusive boolean[], reserve bigint, bulk bigint[]) RETURNS void`, what a
 * call borrowing a unit declared "bulk" runs, `bulk` the own locks of its kinds that escalate,
 * (statement.ts borrowCall), takes, in that order:
 *
 * - every key of a kind that never escalates, none of `bulk`, each in its mode;
 * - of a kind that escalates, its own lock (write/borrow/lock.ts kindOfId, kindLockKey) shared, then each key in its
 *   mode, where the kind's ids are at most K; else its own lock exclusive alone, which covers every key of it in either
 *   mode, so no key of it is taken and none is hashed again. A kind's own lock is the two-key form keyed by the oid of
 *   the root's ledger head and the kind's class, which no other installation of the database takes, however it numbers
 *   its classes, so a bulk call of one installation never waits on, or holds up, another's.
 *
 * K is the transaction's budget split over the escalating kinds the call borrows: max_locks_per_transaction, less the
 * reserve it is handed (`reserveParam`), the entries of the server's table its transaction may hold beside its
 * borrows, less the locks the transaction's borrows took so far (runtime/write/steps.ts borrowedSettings `held`), less
 * every key of a kind that never escalates; divided by the escalating kinds, less one for each kind's own lock:
 * `(budget - keys) / kinds - 1`. So a call takes at most `budget - keys` locks for its escalating kinds and its keys
 * beside them, and no transaction holds more than max_locks_per_transaction entries of the lock table, which holds
 * max_locks_per_transaction × (MaxBackends + max_prepared_transactions) (PostgreSQL 19 lock.c NLOCKENTS): however many
 * calls run at once, the table never runs out (53200). Where the budget does not hold each escalating kind's own lock
 * and every key of the others, which the installation's least max_locks_per_transaction rules out for every served
 * write, K is negative and every escalating kind is taken exclusive, one lock each. A kind's own lock is the least id of
 * its class, so the walk, by the caller's order with each kind's lock at its first key's place, takes it before its keys,
 * in the one total order of (rank, id) every call takes its locks in; PostgreSQL's advisory locks have no intent mode,
 * so a kind's shared lock is what an exclusive one waits for, and a key's lock is what another key's writer waits for.
 *
 * A kind whose own lock the transaction's borrows took shared already (runtime/write/steps.ts borrowedSettings
 * `sharedKinds`), its flight's where this is its judge's, never escalates: the call takes its keys, so no lock is taken
 * shared and then exclusive, which two transactions holding it shared would deadlock on. A served write's judge borrows
 * keys its flight took (analysis/isolation/borrows.ts escalableKinds), so those keys add no entry.
 *
 * Nothing it reads decides a lock it skips: each id it is handed is taken or covered by its kind's lock taken now,
 * whatever the transaction holds, a lock it already holds taken again at no new entry. It records, local to the
 * transaction, the count its borrows took so far and the kinds' own locks they took shared (`borrowedSettings` `held`,
 * `sharedKinds`), which size the next borrow's budget and keep it from escalating a kind held shared. Every id it is
 * handed stands covered once it returns, by its own lock at its mode or by its kind's lock exclusive, so the ids the
 * borrow statement records are what a guard holds the call to (statement.ts buildGuard).
 *
 * Every role executes both (physical/ddl/roles.ts); they read and write no table, and a lock they take is the
 * transaction's until it ends.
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
	PlStatement,
	Revoke,
	Select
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
	distinctCore,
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
	target,
	types,
	windowOf,
	withOf
} from "#compiler/sql/build.ts"
import { namedQuery } from "#compiler/sql/naming.ts"
import { writtenSublink } from "#compiler/sql/written.ts"
import { kindLockKey, kindOfId } from "#compiler/write/borrow/lock.ts"

export const borrowFunctionName: string = identifierOf(identity.borrow())

export const escalatingBorrowFunctionName: string = identifierOf(identity.borrowEscalating())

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

/**
 * The own locks (write/borrow/lock.ts kindOfId) of the kinds of the call that may escalate, the units declared "bulk" it
 * borrows (ir/desc.ts UnitBorrows), as its caller's text states them: a served write's its kinds' class fields, the
 * judge's literals. The function's body names no kind, so it is the same text in every installation and every path a
 * migration took to it.
 */
const bulkParam: FunctionParam = { name: "bulk", type: arrayType(types.bigint) }

/** The variables of the walk: the lock it takes, its mode and its place, and what it took so far, the ids and the modes. */
const variables = {
	id: "taken_id",
	exclusive: "taken_exclusive",
	ids: "taken_ids",
	modes: "taken_modes",
	place: "taken_place"
} as const

export const borrowFunction = (schema: string): FunctionName => ({
	schema,
	name: borrowFunctionName,
	args: [idsParam.type, exclusiveParam.type]
})

export const escalatingBorrowFunction = (schema: string): FunctionName => ({
	schema,
	name: escalatingBorrowFunctionName,
	args: [idsParam.type, exclusiveParam.type, reserveParam.type, bulkParam.type]
})

const v = (name: string): Expr => ({ kind: "plVar", name })

/** The locks the transaction's borrows took so far (borrowedSettings `held`), 0 where none did. */
const heldSoFar: Expr = cast(
	firstNonNull([
		{
			kind: "nullif",
			expr: call("current_setting", [lit.text(borrowedSettings.held, types.text), lit.bool(true)]),
			absent: lit.text("", types.text)
		},
		lit.text("0", types.text)
	]),
	types.integer
)

/** The kinds' own locks the transaction's borrows took shared so far (borrowedSettings `sharedKinds`), none where none did. */
const sharedSoFar: Expr = cast(
	firstNonNull([
		{
			kind: "nullif",
			expr: call("current_setting", [
				lit.text(borrowedSettings.sharedKinds, types.text),
				lit.bool(true)
			]),
			absent: lit.text("", types.text)
		},
		lit.text("{}", types.text)
	]),
	arrayType(types.bigint)
)

/**
 * The locks a call takes of `ids` (see the module's header), in order, with each one's place, under the names the
 * query's own text holds:
 *
 *   WITH r1 (c1, c2, c3, c4) AS (SELECT ids[u.c3], exclusive[u.c3], u.c3, ids[u.c3] & -281474976710656
 *                                FROM generate_subscripts(ids, 1) AS u (c3)),
 *   r2 (c4, c5, c6, c7) AS (SELECT r1.c4, count(*), min(r1.c3),
 *                                COALESCE(('{...}'::boolean[])[((r1.c4 >> 48) & 65535)::integer + 1], false)
 *                           FROM r1 GROUP BY r1.c4),
 *   r3 (c4, c6, c7, c8) AS (SELECT r2.c4, r2.c6, r2.c7,
 *                                (r2.c5 + 1) * sum(CASE WHEN r2.c7 THEN 1 ELSE 0 END) OVER ()
 *                                  <= <budget> - sum(CASE WHEN r2.c7 THEN 0 ELSE r2.c5 END) OVER ()
 *                           FROM r2)
 *   SELECT DISTINCT r4.c1, r4.c2, r4.c3 FROM (
 *     SELECT r1.c1, r1.c2, r1.c3 FROM r1 JOIN r3 ON r3.c4 = r1.c4 WHERE NOT r3.c7 OR r3.c8
 *     UNION ALL SELECT r3.c4, NOT r3.c8, r3.c6 FROM r3 WHERE r3.c7) AS r4 (c1, c2, c3)
 *   ORDER BY r4.c3, r4.c1
 *
 * `<budget>` max_locks_per_transaction less the reserve and the locks taken so far. A kind's keys `n` fit (`c8`) where
 * `n` is at most K, `(budget - keys) / kinds - 1`, which over integers is `(n + 1) × kinds <= budget - keys`: each
 * kind's sums over every kind (a window of all of r2's rows, its own among them), so nothing divides and no sum is of
 * no row. Each escalating kind's own lock sits at its first key's place, and its id is the least of its class, so it
 * comes before its keys. Its rows are distinct already, each an id once; DISTINCT states it to the SQL audit, over at
 * most the locks it takes.
 */
const takenQuery = (): Select => {
	const [requested, kinds, sized, walked, rows] = ["r1", "r2", "r3", "r4", "u"]
	const [id, mode, place, kind, count, first, escalates, fits] = [
		"c1",
		"c2",
		"c3",
		"c4",
		"c5",
		"c6",
		"c7",
		"c8"
	]
	/** The parameter `array` at the subscript the walk's row is at. */
	const at = (array: FunctionParam): Expr => ({
		kind: "subscript",
		array: v(array.name),
		index: col(rows, place)
	})
	const requestedCte = cte(
		requested,
		namedQuery(
			operandSelect(
				core(
					[
						target(at(idsParam)),
						target(at(exclusiveParam)),
						target(col(rows, place)),
						target(kindOfId(at(idsParam)))
					],
					[
						{
							kind: "function",
							call: call("generate_subscripts", [v(idsParam.name), lit.int(1, types.integer)]),
							alias: rows,
							columns: { kind: "named", names: [place], ordinality: false },
							lateral: false,
							rows: "operand"
						}
					],
					[]
				)
			),
			[id, mode, place, kind]
		)
	)
	const kindsCte = cte(
		kinds,
		namedQuery(
			operandSelect(
				grouped(
					core(
						[
							target(col(requested, kind)),
							target(countStar()),
							target(call("min", [col(requested, place)])),
							target(
								and([
									{
										kind: "equalsAny",
										expr: col(requested, kind),
										array: v(bulkParam.name),
										schema: undefined
									},
									not({
										kind: "equalsAny",
										expr: col(requested, kind),
										array: sharedSoFar,
										schema: undefined
									})
								])
							)
						],
						[cteRefAs(requested, requested)],
						[]
					),
					[col(requested, kind)]
				)
			),
			[kind, count, first, escalates]
		)
	)
	const budget = binary(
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
	)
	/** The sum over every kind of `escalating` at a kind that escalates and `other` at one that does not. */
	const overKinds = (escalating: Expr, other: Expr): Expr => ({
		...call("sum", [
			{
				kind: "case",
				whens: [{ when: col(kinds, escalates), result: escalating }],
				else: other
			}
		]),
		over: windowOf([], [])
	})
	const sizedCte = cte(
		sized,
		namedQuery(
			operandSelect(
				core(
					[
						target(col(kinds, kind)),
						target(col(kinds, first)),
						target(col(kinds, escalates)),
						target(
							le(
								binary(
									"*",
									binary("+", col(kinds, count), lit.int(1, types.bigint)),
									overKinds(lit.int(1, types.bigint), lit.int(0, types.bigint))
								),
								binary("-", budget, overKinds(lit.int(0, types.bigint), col(kinds, count)))
							)
						)
					],
					[cteRefAs(kinds, kinds)],
					[]
				)
			),
			[kind, first, escalates, fits]
		)
	)
	const keys = core(
		[target(col(requested, id)), target(col(requested, mode)), target(col(requested, place))],
		[
			join(
				cteRefAs(requested, requested),
				cteRefAs(sized, sized),
				eq(col(sized, kind), col(requested, kind))
			)
		],
		[or([not(col(sized, escalates)), col(sized, fits)])]
	)
	const kindLocks = core(
		[target(col(sized, kind)), target(not(col(sized, fits))), target(col(sized, first))],
		[cteRefAs(sized, sized)],
		[col(sized, escalates)]
	)
	return {
		...select(
			distinctCore(
				[target(col(walked, id)), target(col(walked, mode)), target(col(walked, place))],
				[
					derived(
						namedQuery(operandSelect(operandUnionAll([keys, kindLocks])), [id, mode, place]),
						walked,
						false
					)
				],
				[]
			)
		),
		with: withOf([requestedCte, kindsCte, sizedCte]),
		orderBy: [asc(col(walked, place)), asc(col(walked, id))]
	}
}

/**
 * The kinds' own locks the walk took shared, in its order: `SELECT taken_ids[u] FROM generate_subscripts(taken_ids, 1)
 * AS u WHERE NOT taken_modes[u] AND taken_ids[u] = taken_ids[u] & -281474976710656 ORDER BY u`, a kind's own lock the
 * id whose bits below its class field are 0 (write/borrow/lock.ts kindOfId).
 */
const sharedTaken: Select = (() => {
	const [walk, place] = ["u", "c1"]
	const at = (name: string): Expr => ({
		kind: "subscript",
		array: v(name),
		index: col(walk, place)
	})
	return {
		...select(
			provedCore(
				"input",
				[target(at(variables.ids))],
				[
					{
						kind: "function",
						call: call("generate_subscripts", [v(variables.ids), lit.int(1, types.integer)]),
						alias: walk,
						columns: { kind: "named", names: [place], ordinality: false },
						lateral: false,
						rows: "operand"
					}
				],
				[not(at(variables.modes)), eq(at(variables.ids), kindOfId(at(variables.ids)))]
			)
		),
		orderBy: [asc(col(walk, place))]
	}
})()

/** The lock of `key` in the walk's mode: pg_advisory_xact_lock where it is exclusive, else its shared form. */
const inMode = (key: ReadonlyArray<Expr>): Expr => ({
	kind: "case",
	whens: [{ when: v(variables.exclusive), result: call("pg_advisory_xact_lock", key) }],
	else: call("pg_advisory_xact_lock_shared", key)
})

/**
 * PERFORM CASE WHEN taken_id = taken_id & -281474976710656 THEN <the kind's lock> ELSE <the key's lock> END: a kind's own
 * id (write/borrow/lock.ts kindOfId) takes its kind's lock, the two-key form keyed by the root's ledger head and the
 * kind's class (write/borrow/lock.ts kindLockKey), so no other installation of the database takes it, and a key's id
 * its own lock, the one-key form; each in its mode, one query whatever the lock and the mode, so every call of the
 * function runs each query of its body, the one statement a call's planned bound counts of it (program/planned.ts).
 */
const lockTaken = (root: string): PlStatement => ({
	kind: "perform",
	query: core(
		[
			target({
				kind: "case",
				whens: [
					{
						when: eq(v(variables.id), kindOfId(v(variables.id))),
						result: inMode(kindLockKey(v(variables.id), root))
					}
				],
				else: inMode([v(variables.id)])
			})
		],
		[],
		[]
	)
})

/** `name := name || value`: an array variable with one more element, which PL/pgSQL appends in place. */
const appended = (name: string, value: Expr): PlStatement => ({
	kind: "assign",
	target: name,
	value: binary("||", v(name), value)
})

/** set_config(setting, value::text, true): the setting, local to the transaction. */
const recorded = (setting: string, value: Expr): Expr =>
	call("set_config", [lit.text(setting, types.text), cast(value, types.text), lit.bool(true)])

/**
 * The escalating borrow function's DDL: its CREATE FUNCTION, then the REVOKE EXECUTE ... FROM PUBLIC that follows it at
 * once. Its text is the schema's name and nothing of the installation's kinds (`bulkParam`).
 */
export const escalatingBorrowFunctionDdl = (schema: string): readonly [CreateFunction, Revoke] => [
	{
		kind: "createFunction",
		advice: noAdvice,
		language: "plpgsql",
		runsUnder: "closedPath",
		name: { schema, name: escalatingBorrowFunctionName },
		params: [idsParam, exclusiveParam, reserveParam, bulkParam],
		returns: "void",
		volatility: "VOLATILE",
		parallel: "UNSAFE",
		security: "DEFINER",
		body: {
			declare: [
				{ name: variables.id, type: types.bigint },
				{ name: variables.exclusive, type: types.boolean },
				{ name: variables.ids, type: arrayType(types.bigint) },
				{ name: variables.modes, type: arrayType(types.boolean) },
				{ name: variables.place, type: types.bigint }
			],
			body: [
				{ kind: "assign", target: variables.ids, value: lit.text("{}", arrayType(types.bigint)) },
				{
					kind: "assign",
					target: variables.modes,
					value: lit.text("{}", arrayType(types.boolean))
				},
				{
					kind: "forQuery",
					variables: [variables.id, variables.exclusive, variables.place],
					query: takenQuery(),
					body: [
						lockTaken(schema),
						appended(variables.ids, v(variables.id)),
						appended(variables.modes, v(variables.exclusive))
					]
				},
				{
					kind: "perform",
					query: core(
						[
							target(
								recorded(
									borrowedSettings.held,
									binary("+", heldSoFar, call("cardinality", [v(variables.ids)]))
								)
							),
							target(
								recorded(
									borrowedSettings.sharedKinds,
									binary(
										"||",
										sharedSoFar,
										arrayInside(writtenSublink, () => sharedTaken)
									)
								)
							)
						],
						[],
						[]
					)
				}
			]
		}
	},
	{
		kind: "revoke",
		privileges: ["EXECUTE"],
		on: { kind: "FUNCTION", names: [escalatingBorrowFunction(schema)] },
		from: [{ kind: "PUBLIC" }]
	}
]

/** The subscript the plain function's walk is at, its integer FOR's own variable. */
const at = "at"

/** What each lock of the plain function evaluates to, void, as text: the target of the assignment that takes it (`lockAt`). */
const taken = "taken"

/** One of the arrays at the walk's subscript. */
const atWalk = (array: FunctionParam): Expr => ({
	kind: "subscript",
	array: v(array.name),
	index: v(at)
})

/**
 * taken := (CASE WHEN exclusive[at] THEN pg_advisory_xact_lock(ids[at]) ELSE pg_advisory_xact_lock_shared(ids[at])
 * END)::text: the id's lock in its mode, one simple expression whatever the mode, which PL/pgSQL evaluates outside the
 * executor (REL_19_0 src/pl/plpgsql/src/pl_exec.c exec_eval_simple_expr), so it runs no statement, where a PERFORM ran
 * the executor per id, and an IF on the mode would test a second expression. Its value is void's text, which nothing
 * reads: PL/pgSQL declares no variable of a pseudo-type.
 */
const lockAt = (): PlStatement => ({
	kind: "assign",
	target: taken,
	value: cast(
		{
			kind: "case",
			whens: [
				{
					when: atWalk(exclusiveParam),
					result: call("pg_advisory_xact_lock", [atWalk(idsParam)])
				}
			],
			else: call("pg_advisory_xact_lock_shared", [atWalk(idsParam)])
		},
		types.text
	)
})

/**
 * The plain borrow function's DDL: its CREATE FUNCTION, then the REVOKE EXECUTE ... FROM PUBLIC that follows it at
 * once. It walks its arrays by PL/pgSQL's integer FOR from 1 to the ids' cardinality, which runs its body at each
 * integer of its range in ascending order and at none of an empty one (PostgreSQL 19 documentation, "FOR (Integer
 * Variant)"), the order of the arrays array_agg builds from subscript 1; with the lock's assignment (`lockAt`), its
 * body is simple expressions alone and runs no statement through the executor, where a FOR over generate_subscripts
 * opened a cursor and sorted on every call. Its range ends at cardinality, 0 for the empty arrays a borrow that finds
 * no key hands it (write/borrow/statement.ts rowsArray), never at array_upper, NULL there, a bound PL/pgSQL refuses.
 */
export const borrowFunctionDdl = (schema: string): readonly [CreateFunction, Revoke] => [
	{
		kind: "createFunction",
		advice: noAdvice,
		language: "plpgsql",
		runsUnder: "closedPath",
		name: { schema, name: borrowFunctionName },
		params: [idsParam, exclusiveParam],
		returns: "void",
		volatility: "VOLATILE",
		parallel: "UNSAFE",
		security: "DEFINER",
		body: {
			declare: [{ name: taken, type: types.text }],
			body: [
				{
					kind: "forRange",
					variable: at,
					from: lit.int(1, types.integer),
					to: call("cardinality", [v(idsParam.name)]),
					body: [lockAt()]
				}
			]
		}
	},
	{
		kind: "revoke",
		privileges: ["EXECUTE"],
		on: { kind: "FUNCTION", names: [borrowFunction(schema)] },
		from: [{ kind: "PUBLIC" }]
	}
]
