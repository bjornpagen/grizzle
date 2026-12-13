/**
 * The installed borrow function of a schema (core/identity.ts identity.borrow): the one function every lock a call
 * borrows is taken by, its flight's and its judge's, called with every lock id a borrow names once, with
 * whether it is borrowed exclusive, ordered by its kind's rank, then its id (write/borrow/statement.ts), so its walk
 * takes them in that order, the one total order (rank, id) every transaction takes its locks in.
 *
 * `<schema>.__borrow(ids bigint[], exclusive boolean[], reserve bigint) RETURNS void` takes, kind by kind in the order
 * it is handed them (each kind's ids stand together, one rank each, and a kind's own lock, write/borrow/lock.ts
 * kindOfId, is the least id of its class):
 *
 * - a kind its transaction holds exclusive already: its own lock exclusive, which covers every id of it, so no key of it
 *   is taken;
 * - a kind its transaction holds shared already: its own lock shared, then each key in its mode, never escalated, so no lock is taken shared and then exclusive, which two transactions holding it shared would
 *   deadlock on;
 * - any other kind: its own lock shared, then each key in its mode, unless the water-fill escalates it; then its own
 *   lock exclusive alone, which covers every key of it in either mode, so no key of it is taken.
 *
 * A kind's own lock is the two-key form (write/borrow/lock.ts kindLockKey), so no other installation of the database
 * takes it. So every key a call takes stands under its kind's own lock, shared, and a call that escalates a kind waits
 * for every call holding a key of it.
 * The room is max_locks_per_transaction, less the reserve it is handed (`reserveParam`), the entries of the server's
 * table its transaction may hold beside its borrows, less the locks the transaction's borrows took so far
 * (runtime/write/steps.ts borrowedSettings `held`), less every key and own lock of a kind that may not escalate. The
 * other kinds need their keys and their own locks, Σ (keys + 1); while that passes the room, the water-fill escalates
 * the one of the most keys, the first in the order on a tie, so its need falls to its own lock: the fewest kinds
 * escalate, the largest first, and a kind whose keys fit beside the rest takes them all (`fillWalk`). So no transaction
 * holds more than max_locks_per_transaction entries where its room holds each kind's own lock, and the lock table,
 * which holds max_locks_per_transaction × (MaxBackends + max_prepared_transactions) (PostgreSQL 19 lock.c NLOCKENTS),
 * however many calls run at once, the table never runs out (53200). PostgreSQL's advisory locks have no intent mode, so
 * a kind's shared lock is what an exclusive one waits for, and a key's lock is what another key's writer waits for.
 *
 * It records, local to the transaction, the count its borrows took so far and the kinds' own locks they hold shared and
 * exclusive (`borrowedSettings` `held`, `sharedKinds`, `exclusiveKinds`), which size the next borrow's budget, keep it
 * from escalating a kind held shared, and spare it every key of a kind held exclusive: a judge at COMMIT that borrows
 * keys of a kind its flight escalated takes none of them again. A kind they name is taken again in its mode, a lock
 * held already adding no entry, so nothing the function reads decides a lock it skips: a setting a caller sets by hand
 * only moves its own transaction's budget. Every id it is handed stands covered once it returns,
 * by its own lock at its mode or by its kind's lock exclusive, so the ids the borrow statement records are what a guard
 * holds the call to (statement.ts buildGuard).
 *
 * Its body is simple expressions alone, two walks of its ids by PL/pgSQL's integer FOR, one of its kinds and the fill's
 * rounds over them, so a call runs no statement through the executor (REL_19_0 src/pl/plpgsql/src/pl_exec.c
 * exec_eval_simple_expr): O(ids + k²) work for the k kinds a call borrows, and no sort, the arrays arriving in order. Every role executes it (physical/ddl/roles.ts); it reads and writes no
 * table, and a lock it takes is the transaction's until it ends.
 */
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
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
	Revoke
} from "#compiler/sql/ast.ts"
import {
	and,
	arrayOf,
	binary,
	call,
	cast,
	eq,
	firstNonNull,
	lit,
	ne,
	not,
	or,
	types
} from "#compiler/sql/build.ts"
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

/** The function's variables, each a name of its body's own, and their types. */
const vars = {
	/** What a lock's assignment evaluates to, void's text, which nothing reads. */
	taken: { name: "taken", type: types.text },
	/** The kind of the id the walk is at. */
	kind: { name: "kind", type: types.bigint },
	/** The kinds handed, in order, each once, and each one's keys. */
	kinds: { name: "kinds", type: arrayType(types.bigint) },
	counts: { name: "counts", type: arrayType(types.integer) },
	/** The first walk's kind and its keys so far. */
	current: { name: "current_kind", type: types.bigint },
	keys: { name: "current_keys", type: types.integer },
	/** The kinds the transaction held shared and exclusive before this call, and those this call takes. */
	shared: { name: "shared_kinds", type: arrayType(types.bigint) },
	owned: { name: "owned_kinds", type: arrayType(types.bigint) },
	sharedNow: { name: "shared_now", type: arrayType(types.bigint) },
	ownedNow: { name: "owned_now", type: arrayType(types.bigint) },
	/** The budget left the kinds that may escalate, and the entries they take as the fill stands. */
	room: { name: "room", type: types.integer },
	need: { name: "need", type: types.integer },
	/** The kinds the fill escalates, in the order it picks them. */
	escalated: { name: "escalated", type: arrayType(types.bigint) },
	/** The fill's pick: the open kind of the most keys, and its keys. */
	best: { name: "best", type: types.integer },
	bestKeys: { name: "best_keys", type: types.integer },
	/** The locks the transaction's borrows held before this call, and those it takes. */
	held: { name: "held", type: types.integer },
	took: { name: "took", type: types.integer },
	/** The second walk's kind's place in `kinds`, and whether it takes that kind's keys. */
	at: { name: "kind_at", type: types.integer },
	takesKeys: { name: "takes_keys", type: types.boolean }
} as const

/** The walks' own variables, each its integer FOR's. */
const walk = { id: "i", kind: "j", round: "r" } as const

const v = (name: string): Expr => ({ kind: "plVar", name })

const assign = (variable: { readonly name: string }, value: Expr): PlStatement => ({
	kind: "assign",
	target: variable.name,
	value
})

const when = (
	condition: Expr,
	body: ReadonlyArray<PlStatement>,
	otherwise: ReadonlyArray<PlStatement>
): PlStatement => ({
	kind: "if",
	branches: [{ condition, body }],
	else: otherwise
})

/** `array[index]`. */
const at = (array: Expr, index: Expr): Expr => ({ kind: "subscript", array, index })

/** `variable || value`, an array with one more element, which PL/pgSQL appends in place. */
const appended = (variable: { readonly name: string }, value: Expr): PlStatement =>
	assign(variable, binary("||", v(variable.name), value))

const int = (n: number): Expr => lit.int(n, types.integer)

/** `value = ANY(array)`. */
const among = (value: Expr, array: Expr): Expr => ({
	kind: "equalsAny",
	expr: value,
	array,
	schema: undefined
})

/** The setting `setting` local to the transaction, of type `type`, `absent` where no borrow set it. */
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

/** set_config(setting, value::text, true), the setting local to the transaction, as the void assignment's value. */
const record = (name: string, value: Expr): PlStatement =>
	assign(
		vars.taken,
		call("set_config", [lit.text(name, types.text), cast(value, types.text), lit.bool(true)])
	)

/**
 * The lock of `key` in the mode `exclusive`, one simple expression whatever the mode, counted among those taken: a key's
 * id, the one-key form, or a kind's own lock, the two-key form keyed by the oid of the root's ledger head and the kind's
 * class (write/borrow/lock.ts kindLockKey), which no other installation of the database takes, however it numbers its
 * classes, so a call of one installation never waits on, or holds up, another's.
 */
const lock = (key: ReadonlyArray<Expr>, exclusive: Expr): ReadonlyArray<PlStatement> => [
	assign(
		vars.taken,
		cast(
			{
				kind: "case",
				whens: [{ when: exclusive, result: call("pg_advisory_xact_lock", key) }],
				else: call("pg_advisory_xact_lock_shared", key)
			},
			types.text
		)
	),
	assign(vars.took, binary("+", v(vars.took.name), int(1)))
]

const ids = v(idsParam.name)
const idAt = at(ids, v(walk.id))
const exclusiveAt = at(v(exclusiveParam.name), v(walk.id))
const idCount = call("cardinality", [ids])
const kindAt = at(v(vars.kinds.name), v(vars.at.name))

/** A walk of the ids, in order: PL/pgSQL's integer FOR over their subscripts, 1 to their cardinality, none where the
 * borrow finds no key (its arrays empty, cardinality 0), never array_upper's NULL, a bound PL/pgSQL refuses. */
const eachId = (body: NonEmptyReadonlyArray<PlStatement>): PlStatement => ({
	kind: "forRange",
	variable: walk.id,
	from: lit.int(1, types.integer),
	to: call("cardinality", [v(idsParam.name)]),
	body
})

/** The first walk's kind and its keys, appended to the kinds. */
const flushed: ReadonlyArray<PlStatement> = [
	appended(vars.kinds, v(vars.current.name)),
	appended(vars.counts, v(vars.keys.name))
]

/** The first walk: each kind handed, in order, its keys counted. */
const kindsWalk: PlStatement = eachId([
	assign(vars.kind, kindOfId(idAt)),
	when(
		or([eq(v(walk.id), int(1)), ne(v(vars.kind.name), v(vars.current.name))]),
		[
			when(binary(">", v(walk.id), int(1)), flushed, []),
			assign(vars.current, v(vars.kind.name)),
			assign(vars.keys, int(0))
		],
		[]
	),
	assign(vars.keys, binary("+", v(vars.keys.name), int(1)))
])

const kindJ = at(v(vars.kinds.name), v(walk.kind))
const countJ = at(v(vars.counts.name), v(walk.kind))

/** Whether the kind at `j` is open to the fill: held neither exclusive nor shared, nor escalated yet. */
const openJ = and([
	not(among(kindJ, v(vars.owned.name))),
	not(among(kindJ, v(vars.shared.name))),
	not(among(kindJ, v(vars.escalated.name)))
])

/**
 * The budget's walk of the kinds: a kind held exclusive takes its own lock alone and a kind held shared its own lock and
 * its keys, out of the room; every other kind is open, and the entries it takes with its keys, its keys and its own
 * lock, are the fill's need. A lock the transaction holds already is counted as taken, though it adds no entry, so the
 * budget errs toward escalating, never past the table.
 */
const budgetWalk: PlStatement = {
	kind: "forRange",
	variable: walk.kind,
	from: int(1),
	to: call("cardinality", [v(vars.kinds.name)]),
	body: [
		{
			kind: "if",
			branches: [
				{
					condition: among(kindJ, v(vars.owned.name)),
					body: [assign(vars.room, binary("-", v(vars.room.name), int(1)))]
				},
				{
					condition: among(kindJ, v(vars.shared.name)),
					body: [assign(vars.room, binary("-", binary("-", v(vars.room.name), countJ), int(1)))]
				}
			],
			else: [assign(vars.need, binary("+", binary("+", v(vars.need.name), countJ), int(1)))]
		}
	]
}

/**
 * The water-fill: while the open kinds' entries pass the room, the open kind of the most keys not yet escalated, the
 * first of them in the order where two tie, is escalated, its own lock exclusive in place of its keys, so its need falls
 * by its keys. Each round escalates one kind at most, so k rounds settle it: the fewest kinds escalate, the largest
 * first, and every kind whose keys fit takes them. Where escalating every open kind still passes the room, each is
 * escalated, one lock each. Its rounds and its scan are integer FORs of simple expressions, O(k²) for the k kinds a call
 * borrows.
 */
const fillWalk: PlStatement = {
	kind: "forRange",
	variable: walk.round,
	from: int(1),
	to: call("cardinality", [v(vars.kinds.name)]),
	body: [
		when(
			binary(">", v(vars.need.name), v(vars.room.name)),
			[
				assign(vars.best, int(0)),
				assign(vars.bestKeys, int(-1)),
				{
					kind: "forRange",
					variable: walk.kind,
					from: int(1),
					to: call("cardinality", [v(vars.kinds.name)]),
					body: [
						when(
							and([openJ, binary(">", countJ, v(vars.bestKeys.name))]),
							[assign(vars.best, v(walk.kind)), assign(vars.bestKeys, countJ)],
							[]
						)
					]
				},
				when(
					binary(">", v(vars.best.name), int(0)),
					[
						appended(vars.escalated, at(v(vars.kinds.name), v(vars.best.name))),
						assign(vars.need, binary("-", v(vars.need.name), v(vars.bestKeys.name)))
					],
					[]
				)
			],
			[]
		)
	]
}

/**
 * The kind the second walk enters: its own lock as its place in the order says, and whether its keys follow. A kind the
 * transaction's settings say it holds is taken again in that mode, which adds no entry where it is held and takes it
 * where a setting was set by hand, so nothing the function reads decides a lock it skips.
 */
const entered = (schema: string): ReadonlyArray<PlStatement> => [
	assign(vars.at, binary("+", v(vars.at.name), int(1))),
	{
		kind: "if",
		branches: [
			{
				condition: among(kindAt, v(vars.owned.name)),
				body: [
					...lock(kindLockKey(kindAt, schema), lit.bool(true)),
					appended(vars.ownedNow, kindAt),
					assign(vars.takesKeys, lit.bool(false))
				]
			},
			{
				condition: not(among(kindAt, v(vars.escalated.name))),
				body: [
					...lock(kindLockKey(kindAt, schema), lit.bool(false)),
					appended(vars.sharedNow, kindAt),
					assign(vars.takesKeys, lit.bool(true))
				]
			}
		],
		else: [
			...lock(kindLockKey(kindAt, schema), lit.bool(true)),
			appended(vars.ownedNow, kindAt),
			assign(vars.takesKeys, lit.bool(false))
		]
	}
]

/** The second walk: each kind's own lock as it enters it, then each of its keys it takes, in order. */
const locksWalk = (schema: string): PlStatement =>
	eachId([
		assign(vars.kind, kindOfId(idAt)),
		when(or([eq(v(vars.at.name), int(0)), ne(v(vars.kind.name), kindAt)]), entered(schema), []),
		when(v(vars.takesKeys.name), lock([idAt], exclusiveAt), [])
	])

const emptyIds = lit.text("{}", arrayType(types.bigint))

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
			declare: Object.values(vars).map(({ name, type }) => ({ name, type })),
			body: [
				assign(vars.kinds, emptyIds),
				assign(vars.counts, lit.text("{}", arrayType(types.integer))),
				assign(vars.current, lit.int(0, types.bigint)),
				assign(vars.keys, int(0)),
				kindsWalk,
				when(binary(">", idCount, int(0)), flushed, []),
				assign(vars.held, setting(borrowedSettings.held, types.integer, "0")),
				assign(vars.shared, setting(borrowedSettings.sharedKinds, arrayType(types.bigint), "{}")),
				assign(vars.owned, setting(borrowedSettings.exclusiveKinds, arrayType(types.bigint), "{}")),
				assign(
					vars.room,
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
						v(vars.held.name)
					)
				),
				assign(vars.need, int(0)),
				assign(vars.escalated, emptyIds),
				budgetWalk,
				fillWalk,
				assign(vars.sharedNow, emptyIds),
				assign(vars.ownedNow, emptyIds),
				assign(vars.took, int(0)),
				assign(vars.at, int(0)),
				assign(vars.takesKeys, lit.bool(false)),
				locksWalk(schema),
				record(borrowedSettings.held, binary("+", v(vars.held.name), v(vars.took.name))),
				record(
					borrowedSettings.sharedKinds,
					binary("||", v(vars.shared.name), v(vars.sharedNow.name))
				),
				record(
					borrowedSettings.exclusiveKinds,
					binary("||", v(vars.owned.name), v(vars.ownedNow.name))
				)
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
