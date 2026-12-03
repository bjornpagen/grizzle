/**
 * A call's borrow statement (docs/schema.md "Units"): one statement of its last flight, before every statement that reads or
 * writes a borrowed unit's rows takes its snapshot, that takes every lock the call borrows in flight (core/certificate.ts
 * Borrow `flight`), each once at the strongest mode its borrows name, in the order of their ids (write/borrow/lock.ts
 * lockId), by the installation's borrow function (write/borrow/function.ts):
 *
 *   SELECT "<schema>"."__borrow"(pg_catalog.array_agg("r1"."c1" ORDER BY "r1"."c1"),
 *            pg_catalog.array_agg("r1"."c2" ORDER BY "r1"."c1"))::text AS "c4", "r1"."c3"
 *   FROM (SELECT "r2"."c1", pg_catalog.bool_or("r2"."c2"), true FROM (<arm> UNION ALL …) AS "r2"("c1", "c2")
 *         GROUP BY "r2"."c1") AS "r1"("c1", "c2", "c3")
 *   GROUP BY "r1"."c3"
 *
 * each arm one borrow's ids, `SELECT <lockId> AS c1, <exclusive> AS c2 FROM <its keys' source> [WHERE …]`, a series'
 * of no source. The locks are one group, by a carried constant, so a statement whose arms find no key returns no row
 * and calls the function not at all, never with the NULL arrays an ungrouped aggregate gives over no input.
 * array_agg's ORDER BY fixes each array's order (PostgreSQL 19 documentation, "Aggregate Expressions"),
 * and the function walks them in it, so the locks are taken in id order whatever plan the statement runs by, and two
 * calls never wait on each other in a cycle. The flight that sends it carries COMMIT in the same pipeline, so no lock is
 * held across a round trip of the host. Its one row, or none, carries nothing to decode.
 *
 * Every key is evaluated at the statement's snapshot, before any of its locks: a key the call learns by reading is read
 * again by the statements after it, at a snapshot that follows every lock, so the borrow rules admit only a source that
 * reads alike at both, sealed, or held by a lock the call takes (core/certificate.ts KeySite `held`), which a row another
 * call changes before this one holds it can move. A flight that reads such a source then records the locks its borrow
 * statement took, the two arrays it hands the borrow function, each as its text in a setting local to the transaction
 * (`borrowedSettings`), which the transaction's end discards:
 *
 *   SELECT "<schema>"."__borrow"(COALESCE(pg_catalog.array_agg("r1"."c1" ORDER BY "r1"."c1"), '{}'::bigint[]),
 *            COALESCE(pg_catalog.array_agg("r1"."c2" ORDER BY "r1"."c1"), '{}'::boolean[]))::text AS "c3",
 *          pg_catalog.set_config('grizzle.__borrowed',
 *            COALESCE(pg_catalog.array_agg("r1"."c1" ORDER BY "r1"."c1"), '{}'::bigint[])::text, true) AS "c4", …
 *   FROM (SELECT "r2"."c1", pg_catalog.bool_or("r2"."c2") FROM (<arm> UNION ALL …) AS "r2"("c1", "c2")
 *         GROUP BY "r2"."c1") AS "r1"("c1", "c2")
 *
 * ungrouped, so it returns its one row and sets both settings whatever its arms find, each array the empty one where
 * they find no key, over which its aggregate is NULL, and which the function walks taking no lock. Its guard, the
 * flight's next statement, sent in the same pipeline, reads each such site's keys again at a snapshot of its own, taken
 * after every lock, and refuses the call as a concurrent change (core/errors.ts TransientReason `LookupMoved`) where one
 * names a lock the borrow statement did not take, or took shared where the site's borrow is exclusive (`buildGuard`,
 * write/refusal.ts sourcedRefusalGuard):
 *
 *   WITH "r3"("c5", "c6", "c7", "c8") AS (
 *     SELECT 4, '40Z01', '<relation>', 'a["LookupMoved","<relation>",[],[]]'
 *     FROM (SELECT <lockId> AS "c1" FROM <its keys' source> [WHERE …]) AS "r1"
 *     WHERE NOT ("r1"."c1" = ANY (pg_catalog.current_setting('grizzle.__borrowed')::bigint[]))
 *     UNION ALL … ORDER BY "c5", "c8" LIMIT 1)
 *   SELECT 'true' AS "c9" WHERE NOT EXISTS (SELECT 1 FROM "r3" WHERE "<schema>"."__refuse"("r3"."c6", "r3"."c7", "r3"."c8"))
 *
 * an exclusive borrow's site's arm refusing where the id's mode is not exclusive, `NOT COALESCE((current_setting(
 * 'grizzle.__borrowed_exclusive')::boolean[])[array_position(current_setting('grizzle.__borrowed')::bigint[], "r1"."c1")],
 * false)`, NULL where the id is none of the borrowed. Its one row carries nothing to decode.
 */
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { BorrowLock } from "#compiler/core/certificate.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { always } from "#compiler/ir/needs.ts"
import type { WriteParams } from "#compiler/lower/conservative/context.ts"
import type { EmittedSql, Expr, FromItem, Select, SetCore, SetOperand } from "#compiler/sql/ast.ts"
import {
	arrayOf,
	call,
	cast,
	col,
	core,
	derived,
	firstNonNull,
	grouped,
	lit,
	not,
	operandSelect,
	operandUnionAll,
	provedSelect,
	qualifiedCall,
	select,
	target,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { internal, namedQuery, type NameSupply } from "#compiler/sql/naming.ts"
import { borrowFunctionName } from "#compiler/write/borrow/function.ts"
import { type LockKey, lockId } from "#compiler/write/borrow/lock.ts"
import {
	type BorrowResult,
	buildStatement,
	ownBuild,
	type StatementWriting,
	type WriteStatement
} from "#compiler/write/insert/statement.ts"
import { refusalRank, type SourcedArm, sourcedRefusalGuard } from "#compiler/write/refusal.ts"

/**
 * One borrow as its arm of the borrow statement takes it: whether exclusive, and what it locks, a lock kind
 * (core/certificate.ts BorrowLock) whose rank its statement reads (`rankOf`): a unit, declared or derived, at its keys,
 * the rows of a source, one key per row, each key field's value over it in the unit's key order; a series' lock, which takes no key; or the
 * locks whose ids a source holds already, each computed where its row was (`LoggedIds`).
 */
export type BorrowArm = { readonly exclusive: boolean } & (
	| KeyedArm
	| { readonly kind: "series"; readonly relation: string }
	| { readonly kind: "logged"; readonly ids: LoggedIds }
)

/** A borrow arm of a unit, declared or derived, at its keys (BorrowArm). */
interface KeyedArm {
	readonly kind: "keyed"
	readonly lock: Extract<BorrowLock, { readonly kind: "unit" | "rows" }>
	readonly keys: BorrowKeys
}

/**
 * Lock ids a source holds, each one `lockId` computed where its row was made, under its kind's rank: the rule judge's
 * borrow of the units its transaction's captures logged (physical/ddl/rules.ts addRules), its source's rows, filtered by
 * `where`, each the id `id` reads over it.
 */
export interface LoggedIds {
	readonly from: ReadonlyArray<FromItem>
	readonly where: Expr | undefined
	readonly id: Expr
}

/** The keys of a borrow arm: its source's rows, filtered by `where`, each the key `fields` read over it. */
export interface BorrowKeys {
	readonly from: ReadonlyArray<FromItem>
	readonly where: Expr | undefined
	readonly fields: NonEmptyReadonlyArray<LockKey>
}

/** What names a borrow query's relations and columns: a statement's name supply, or a function body's own names. */
export type BorrowNames = Pick<NameSupply, "relation" | "column">

/**
 * The settings a guarded flight's borrow statement records the locks it took in, for its guard (see the module's
 * header): `ids`, the ids in the order it took them, and `exclusive`, whether it took the id at each subscript
 * exclusive, the arrays it hands the borrow function, each as its text. grizzle's own custom settings, beside
 * grizzle.claims (sql/print.ts) and the carriers' (sql/carriers.ts carrierSetting), none of whose names they are.
 */
export const borrowedSettings = {
	ids: "grizzle.__borrowed",
	exclusive: "grizzle.__borrowed_exclusive"
} as const

/** An array of a builtin type with one. */
const arrayType = (element: TypeRef): TypeRef =>
	defined(arrayOf(element), "an array of a builtin type")

/**
 * The names the locks of a borrow statement take (`takenLocks`): the columns of a lock's id and mode, the derived table
 * of every arm's locks and that of each id once.
 */
const lockNames = (names: BorrowNames) => {
	const [id, exclusive] = [names.column(internal("lock id")), names.column(internal("exclusive"))]
	const each = names.relation(internal("borrowed locks"))
	const locks = names.relation(internal("locks"))
	return { id, exclusive, each, locks }
}

/**
 * The locks of `arms`, each id once with whether any arm takes it exclusive, as the derived table `locks` holds them,
 * the id and the mode under `id` and `exclusive` and, where `carried`, a constant column the locks are one group by;
 * and each column's array over them in id order, the arrays the borrow function walks.
 */
const takenLocks = (
	arms: NonEmptyReadonlyArray<BorrowArm>,
	rankOf: (lock: BorrowLock) => Expr,
	{ id, exclusive, each, locks }: ReturnType<typeof lockNames>,
	carried: string | undefined
) => {
	const arm = (a: BorrowArm): SetOperand => {
		const mode = targetAs(lit.bool(a.exclusive), exclusive)
		switch (a.kind) {
			case "keyed":
				return core([targetAs(keyedId(a, rankOf), id), mode], a.keys.from, a.keys.where)
			case "series":
				return core([targetAs(lockId(rankOf(a), a.relation, []), id), mode], [], undefined)
			case "logged":
				return core([targetAs(a.ids.id, id), mode], a.ids.from, a.ids.where)
		}
	}
	const byId: SetCore = grouped(
		core(
			[
				target(col(each, id)),
				target(call("bool_or", [col(each, exclusive)])),
				...(carried === undefined ? [] : [target(lit.bool(true))])
			],
			[
				derived(
					namedQuery(operandSelect(operandUnionAll(mapNonEmpty(arms, arm))), [id, exclusive]),
					each,
					false
				)
			],
			undefined
		),
		[col(each, id)]
	)
	const ordered = (column: string): Expr => ({
		...call("array_agg", [col(locks, column)]),
		orderBy: [{ expr: col(locks, id), direction: "ASC" }]
	})
	return {
		locks,
		from: derived(
			namedQuery(
				operandSelect(byId),
				carried === undefined ? [id, exclusive] : [id, exclusive, carried]
			),
			locks,
			false
		),
		ids: ordered(id),
		exclusive: ordered(exclusive)
	}
}

/** The lock id of a keyed arm's key, under its kind's rank. */
const keyedId = (a: KeyedArm, rankOf: (lock: BorrowLock) => Expr): Expr =>
	lockId(rankOf(a.lock), a.lock.kind === "unit" ? a.lock.unit : a.lock.relation, a.keys.fields)

/** The borrow function of `schema` called over the ids `ids` and the modes `exclusive`, its value as text. */
const borrowCall = (schema: string, ids: Expr, exclusive: Expr): Expr =>
	cast(
		qualifiedCall({ kind: "qualified", schema, name: borrowFunctionName, volatility: "VOLATILE" }, [
			ids,
			exclusive
		]),
		types.text
	)

/**
 * The query that takes every lock of `arms` in the order of their ids, each once at the strongest mode its arms name, by
 * the borrow function of `schema` (see the module's header), each lock kind's rank `rankOf` gives: a write's rank
 * placeholder in a call's flight, the rank itself at the judge (physical/ddl/rules.ts).
 */
export const borrowQuery = (
	schema: string,
	arms: NonEmptyReadonlyArray<BorrowArm>,
	rankOf: (lock: BorrowLock) => Expr,
	names: BorrowNames
): Select => {
	const named = lockNames(names)
	const carried = names.column(internal("the locks' one group"))
	const taken = takenLocks(arms, rankOf, named, carried)
	return select(
		grouped(
			core(
				[
					targetAs(
						borrowCall(schema, taken.ids, taken.exclusive),
						names.column(internal("borrowed"))
					),
					target(col(taken.locks, carried))
				],
				[taken.from],
				undefined
			),
			[col(taken.locks, carried)]
		)
	)
}

/**
 * The query that takes every lock of `arms` as `borrowQuery` does and records them for its guard (see the module's
 * header): one row, ungrouped, each array the empty array of its type where `arms` find no key, over which an
 * aggregate is NULL, which the borrow function walks taking no lock, and which sets each of `borrowedSettings` to its
 * array's text.
 */
const recordedBorrowQuery = (
	schema: string,
	arms: NonEmptyReadonlyArray<BorrowArm>,
	rankOf: (lock: BorrowLock) => Expr,
	names: BorrowNames
): Select => {
	const taken = takenLocks(arms, rankOf, lockNames(names), undefined)
	const [ids, exclusive] = [
		firstNonNull([taken.ids, lit.text("{}", arrayType(types.bigint))]),
		firstNonNull([taken.exclusive, lit.text("{}", arrayType(types.boolean))])
	]
	const recorded = (setting: string, array: Expr, label: string) =>
		targetAs(
			call("set_config", [lit.text(setting, types.text), cast(array, types.text), lit.bool(true)]),
			names.column(internal(label))
		)
	return provedSelect(
		"oneRow",
		[
			targetAs(borrowCall(schema, ids, exclusive), names.column(internal("borrowed"))),
			recorded(borrowedSettings.ids, ids, "the borrowed ids"),
			recorded(borrowedSettings.exclusive, exclusive, "the borrowed modes")
		],
		[taken.from],
		undefined
	)
}

/**
 * A call's borrow statement over the arms `arms` gives (see the module's header), each lock kind's rank its
 * placeholder (lower/conservative/context.ts WriteParams rank): `arms` lowers them inside the statement, whose names and
 * placeholders they take. Where `recorded`, a guard follows it (`buildGuard`), and it records the locks it took for it.
 */
export const buildBorrow = (
	w: StatementWriting<EmittedSql>,
	arms: () => NonEmptyReadonlyArray<BorrowArm>,
	recorded: boolean
): WriteStatement<BorrowResult> =>
	buildStatement(w, ownBuild, (supply: NameSupply, params: WriteParams) => ({
		ast: (recorded ? recordedBorrowQuery : borrowQuery)(
			w.names.schema,
			arms(),
			(lock) => params.rank(lock),
			supply
		),
		role: "call",
		result: { kind: "borrow" },
		needs: always
	}))

/**
 * One site a guard reads again (see the module's header): its borrow's lock and mode and its keys as the guard reads
 * them, and the relation of a row it reads held under a lock, which the guard's refusal names.
 */
export type GuardArm = { readonly exclusive: boolean; readonly relation: string } & KeyedArm

/** The setting `setting` of `borrowedSettings`, as an array of `element`. */
const borrowedArray = (setting: string, element: TypeRef): Expr =>
	cast(call("current_setting", [lit.text(setting, types.text)]), arrayType(element))

/**
 * A guarded flight's guard over the arms `arms` gives (see the module's header), right after its borrow statement
 * (`buildBorrow` `recorded`): `arms` lowers them inside the statement, whose names and placeholders they take, each
 * lock kind's rank its placeholder, as the borrow statement's.
 */
export const buildGuard = (
	w: StatementWriting<EmittedSql>,
	arms: () => NonEmptyReadonlyArray<GuardArm>
): WriteStatement<BorrowResult> =>
	buildStatement(w, ownBuild, (supply: NameSupply, params: WriteParams) => {
		const id = supply.column(internal("lock id"))
		const ids = borrowedArray(borrowedSettings.ids, types.bigint)
		const arm = (a: GuardArm): SourcedArm => {
			const at = supply.relation(internal("guarded keys"))
			const read = col(at, id)
			return {
				rank: refusalRank.change,
				from: derived(
					operandSelect(
						core(
							[
								targetAs(
									keyedId(a, (lock) => params.rank(lock)),
									id
								)
							],
							a.keys.from,
							a.keys.where
						)
					),
					at,
					false
				),
				when: a.exclusive
					? not(
							firstNonNull([
								{
									kind: "subscript",
									array: borrowedArray(borrowedSettings.exclusive, types.boolean),
									index: call("array_position", [ids, read])
								},
								lit.bool(false)
							])
						)
					: not({ kind: "equalsAny", expr: read, array: ids, schema: undefined }),
				refusal: { kind: "lookupMoved", relation: a.relation }
			}
		}
		const guarded = sourcedRefusalGuard(supply, w.names.schema, mapNonEmpty(arms(), arm))
		return {
			ast: {
				...provedSelect(
					"oneRow",
					[targetAs(lit.text("true", types.text), supply.column(internal("checked")))],
					[],
					guarded.guard()
				),
				with: { ctes: [guarded.cte], recursive: false }
			},
			role: "call",
			result: { kind: "borrow" },
			needs: always
		}
	})
