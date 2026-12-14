/**
 * A call's borrow statement (docs/schema.md "Units"): one statement of its last flight, before every statement that reads or
 * writes a borrowed unit's rows takes its snapshot, that takes every lock the call borrows in flight (core/certificate.ts
 * Borrow `flight`), each once at the strongest mode its borrows name, ordered by its kind's rank (core/certificate.ts
 * LockOrder `ranked`), then its id (write/borrow/lock.ts lockId), by the installation's borrow function
 * (write/borrow/function.ts):
 *
 *   SELECT "<schema>"."__borrow"(pg_catalog.array_agg("r1"."c1" ORDER BY "r1"."c3", "r1"."c1"),
 *            pg_catalog.array_agg("r1"."c2" ORDER BY "r1"."c3", "r1"."c1"))::text AS "c5", "r1"."c4"
 *   FROM (SELECT "r2"."c1", pg_catalog.bool_or("r2"."c2"), "r2"."c3", true
 *         FROM (<arm> UNION ALL …) AS "r2"("c1", "c2", "c3")
 *         GROUP BY "r2"."c1", "r2"."c3") AS "r1"("c1", "c2", "c3", "c4")
 *   GROUP BY "r1"."c4"
 *
 * each arm one borrow's ids, `SELECT <lockId> AS c1, <exclusive> AS c2, <rank> AS c3 FROM <its keys' source> [WHERE
 * …]`, a series' of no source. The function it calls is fixed where it is compiled (BorrowCall): the plain one,
 * `borrow`, where the call borrows no unit declared "bulk", so its text names no other and its first run plans no
 * other's body; else `borrow_escalating` (write/borrow/function.ts), handed the call's reserve. A kind's class field
 * and rank are a write's placeholders in flight, so no write's text holds either, and literals at the judge. The locks are one group, by a carried constant, so a statement whose arms
 * find no key returns no row and calls the function not at all, never with the NULL arrays an ungrouped aggregate gives
 * over no input. array_agg's ORDER BY fixes each array's order (PostgreSQL 19 documentation, "Aggregate Expressions"),
 * and the function walks them in it, so the locks are taken in rank order whatever plan the statement runs by: every
 * call takes its flight's locks, then its judge's, each in rank order, and the order ranks each kind a call borrows in
 * flight before each it borrows at the judge, so every call takes its locks in one total order, (rank, id), and two
 * calls never wait on each other in a cycle. The flight that sends it carries COMMIT in the same pipeline, so no lock is
 * held across a round trip of the host. Its one row, or none, carries nothing to decode.
 *
 * Every key is evaluated at the statement's snapshot, before any of its locks: a key the call learns by reading is read
 * again by the statements after it, at a snapshot that follows every lock, so the borrow rules admit only a source that
 * reads alike at both, sealed, or held by a lock the call takes (core/certificate.ts KeySite `held`), which a row another
 * call changes before this one holds it can move. A flight that reads such a source then records the locks its borrow
 * statement took, the two arrays it hands the borrow function, each as its text in a setting local to the transaction
 * (runtime/write/steps.ts borrowedSettings), which the transaction's end discards:
 *
 *   SELECT "<schema>"."__borrow"(COALESCE(pg_catalog.array_agg("r1"."c1" ORDER BY "r1"."c3", "r1"."c1"),
 *            '{}'::bigint[]), COALESCE(pg_catalog.array_agg("r1"."c2" ORDER BY "r1"."c3", "r1"."c1"),
 *            '{}'::boolean[]))::text AS "c4",
 *          pg_catalog.set_config('grizzle.__borrowed', COALESCE(pg_catalog.array_agg("r1"."c1"
 *            ORDER BY "r1"."c3", "r1"."c1"), '{}'::bigint[])::text, true) AS "c5", …
 *   FROM (SELECT "r2"."c1", pg_catalog.bool_or("r2"."c2"), "r2"."c3" FROM (<arm> UNION ALL …) AS "r2"("c1", "c2", "c3")
 *         GROUP BY "r2"."c1", "r2"."c3") AS "r1"("c1", "c2", "c3")
 *
 * ungrouped, so it returns its one row and sets both settings whatever its arms find, each array the empty one where
 * they find no key, over which its aggregate is NULL, and which the function walks taking no lock. Its guard, the
 * flight's next statement, sent in the same pipeline, reads each such site's keys again at a snapshot of its own, taken
 * after every lock, and refuses the call as a concurrent change (core/errors.ts TransientReason `LookupMoved`) where one
 * names a lock the borrow statement did not take, or took shared where the site's borrow is exclusive (`buildGuard`,
 * write/refusal.ts sourcedRefusalGuard):
 *
 *   WITH "r1"("c1", "c2") AS (
 *     SELECT "r2"."c1", "r2"."c2" FROM (SELECT "u"."c1"::bigint, "u"."c2"::boolean FROM ROWS FROM (
 *       pg_catalog.unnest(pg_catalog.current_setting('grizzle.__borrowed')::text[]),
 *       pg_catalog.unnest(pg_catalog.current_setting('grizzle.__borrowed_exclusive')::text[])) AS "u"("c1", "c2")
 *       OFFSET 0) AS "r2"("c1", "c2")),
 *   "r3"("c5", "c6", "c7", "c8") AS (
 *     SELECT 4, '40Z01', '<relation>', 'a["LookupMoved","<relation>",[],[]]'
 *     FROM (SELECT <lockId> AS "c1" FROM <its keys' source> [WHERE …]
 *           EXCEPT SELECT "r4"."c1" FROM "r1" AS "r4" [WHERE "r4"."c2"]) AS "r5"("c1")
 *     UNION ALL … ORDER BY "c5", "c8" LIMIT 1)
 *   SELECT 'true' AS "c9" WHERE NOT EXISTS (SELECT 1 FROM "r3" WHERE "<schema>"."__refuse"("r3"."c6", "r3"."c7", "r3"."c8"))
 *
 * an exclusive borrow's site's arm subtracting only the locks taken exclusive, `WHERE "r4"."c2"`. A guard over k keys,
 * whose borrow statement recorded b locks, does O(k + b) work where PostgreSQL hashes its set differences, and
 * O((k + b) log(k + b)) where it sorts them (PostgreSQL 19 documentation, "Combining Queries"): each setting is parsed
 * once, in the recorded locks' one function scan, which the statement evaluates once however many arms read it, and
 * each arm is one set difference of its keys and those locks. No key reads the arrays, as a filter over them per key,
 * `= ANY` or array_position, would, in O(k·b). grizzle has no NULL (ir/scalar.ts), so EXCEPT's distinctness is the
 * ids' equality. Its one row carries nothing to decode.
 */
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { BorrowLock, LockFact } from "#compiler/core/certificate.ts"
import type { InstallationKey } from "#compiler/core/identity.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { always } from "#compiler/ir/needs.ts"
import type { WriteParams } from "#compiler/lower/conservative/context.ts"
import { borrowedSettings } from "#compiler/runtime/write/steps.ts"
import type {
	UnprintedSql,
	Expr,
	FromItem,
	Select,
	SetCore,
	SetOperand
} from "#compiler/sql/ast.ts"
import {
	arrayInside,
	arrayOf,
	arrays,
	asc,
	call,
	cast,
	col,
	core,
	cte,
	cteRef,
	derived,
	distinctCore,
	groupArray,
	grouped,
	lit,
	operandSelect,
	operandUnionAll,
	provedSelect,
	qualifiedCall,
	rowsArray,
	type RowsOrder,
	select,
	setOp,
	setOperation,
	simpleSelect,
	target,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { internal, namedQuery, type NameSupply } from "#compiler/sql/naming.ts"
import { writtenSublink } from "#compiler/sql/written.ts"
import {
	borrowFunctionName,
	escalatingBorrowFunctionName
} from "#compiler/write/borrow/function.ts"
import { kindOfId, type LockKey, lockId } from "#compiler/write/borrow/lock.ts"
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
 * (core/certificate.ts BorrowLock) whose class field and rank its statement reads (LockTerms): a unit, declared or derived, at its keys,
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
 * Lock ids a source holds, each one `lockId` computed where its row was made, under its kind's class field: the rule
 * judge's borrow of the units its transaction's captures logged (physical/ddl/rules.ts addRules), its source's rows,
 * filtered by `where`, each the id `id` reads over it and its kind's rank `rank`, which the judge reads off its class.
 */
export interface LoggedIds {
	readonly from: ReadonlyArray<FromItem>
	readonly where: ReadonlyArray<Expr>
	readonly id: Expr
	readonly rank: Expr
}

/**
 * Each fact a borrow statement reads of a lock kind (lower/conservative/types.ts LockFact) as a term: a write's
 * placeholders in a call's flight (lower/conservative/context.ts WriteParams `lock`), the literals at the judge
 * (physical/ddl/rules.ts).
 */
export type LockTerms = (lock: BorrowLock, fact: LockFact) => Expr

/** The keys of a borrow arm: its source's rows, filtered by `where`, each the key `fields` read over it. */
export interface BorrowKeys {
	readonly from: ReadonlyArray<FromItem>
	readonly where: ReadonlyArray<Expr>
	readonly fields: NonEmptyReadonlyArray<LockKey>
}

/** What names a borrow query's relations and columns: a statement's name supply, or a function body's own names. */
export type BorrowNames = Pick<NameSupply, "relation" | "column">

/**
 * Whether a borrow's locks carry a constant column they are one group by, the borrow query's, which groups them into
 * the one call of the borrow function; or none, the recorded borrow's, whose one row is ungrouped (`takenLocks`).
 */
type LocksGrouping =
	| { readonly kind: "carried"; readonly column: string }
	| { readonly kind: "ungrouped" }

/** An array of a builtin type with one. */
const arrayType = (element: TypeRef): TypeRef =>
	defined(arrayOf(element), "an array of a builtin type")

/**
 * The names the locks of a borrow statement take (`takenLocks`): the columns of a lock's id, mode and rank, the derived
 * table of every arm's locks and that of each id once.
 */
const lockNames = (names: BorrowNames) => {
	const [id, exclusive, rank] = [
		names.column(internal("lock id")),
		names.column(internal("exclusive")),
		names.column(internal("lock rank"))
	]
	const each = names.relation(internal("borrowed locks"))
	const locks = names.relation(internal("locks"))
	return { id, exclusive, rank, each, locks }
}

/**
 * The locks of `arms`, each id once with whether any arm takes it exclusive and its kind's rank, as the derived table
 * `locks` holds them, the id, the mode and the rank under `id`, `exclusive` and `rank` and, where `grouping` carries
 * one, a constant column the locks are one group by (`LocksGrouping`); and the id's and the mode's arrays over them ordered by rank, then id, the arrays
 * the borrow function walks: the group's where `grouping` carries its column (sql/build.ts groupArray), else the rows',
 * the empty array where no arm finds a key (sql/build.ts rowsArray). An id is of one kind, its class field (write/borrow/lock.ts classPrefix), so it has one
 * rank, and its group by id and rank is its group by id.
 */
const takenLocks = (
	key: InstallationKey,
	arms: NonEmptyReadonlyArray<BorrowArm>,
	terms: LockTerms,
	{ id, exclusive, rank, each, locks }: ReturnType<typeof lockNames>,
	grouping: LocksGrouping
) => {
	const arm = (a: BorrowArm): SetOperand => {
		const mode = targetAs(lit.bool(a.exclusive), exclusive)
		switch (a.kind) {
			case "keyed":
				return core(
					[targetAs(keyedId(a, terms, key), id), mode, targetAs(terms(a.lock, "rank"), rank)],
					a.keys.from,
					a.keys.where
				)
			case "series":
				return core(
					[
						targetAs(lockId(terms(a, "prefix"), key, a.relation, []), id),
						mode,
						targetAs(terms(a, "rank"), rank)
					],
					[],
					[]
				)
			case "logged":
				return core(
					[targetAs(a.ids.id, id), mode, targetAs(a.ids.rank, rank)],
					a.ids.from,
					a.ids.where
				)
		}
	}
	const byId: SetCore = grouped(
		core(
			[
				target(col(each, id)),
				target(call("bool_or", [col(each, exclusive)])),
				target(col(each, rank)),
				...(grouping.kind === "ungrouped" ? [] : [target(lit.bool(true))])
			],
			[
				derived(
					namedQuery(operandSelect(operandUnionAll(mapNonEmpty(arms, arm))), [id, exclusive, rank]),
					each,
					false
				)
			],
			[]
		),
		[col(each, id), col(each, rank)]
	)
	const order: RowsOrder = { kind: "ordered", by: [asc(col(locks, rank)), asc(col(locks, id))] }
	const ordered = (column: string, element: TypeRef): Expr => {
		switch (grouping.kind) {
			case "carried":
				return groupArray(col(locks, column), order)
			case "ungrouped":
				return rowsArray(col(locks, column), arrayType(element), order)
		}
	}
	return {
		locks,
		from: derived(
			namedQuery(
				operandSelect(byId),
				grouping.kind === "ungrouped"
					? [id, exclusive, rank]
					: [id, exclusive, rank, grouping.column]
			),
			locks,
			false
		),
		ids: ordered(id, types.bigint),
		exclusive: ordered(exclusive, types.boolean)
	}
}

/** The lock id of a keyed arm's key, under its kind's class field, in the installation of key `key`. */
const keyedId = (a: KeyedArm, terms: LockTerms, key: InstallationKey): Expr =>
	lockId(
		terms(a.lock, "prefix"),
		key,
		a.lock.kind === "unit" ? a.lock.unit : a.lock.relation,
		a.keys.fields
	)

/** The borrow function `name` of `schema` called over `args`, its value as text. */
const calledOver = (schema: string, name: string, args: ReadonlyArray<Expr>): Expr =>
	cast(qualifiedCall({ kind: "qualified", schema, name, volatility: "VOLATILE" }, args), types.text)

/**
 * Which borrow function a borrow statement calls, fixed where it is compiled: `plain`, `borrow`, where none of its
 * locks is a unit declared "bulk" (ir/desc.ts UnitBorrows), every id's lock in its mode; else `escalating`,
 * `borrow_escalating`, which takes a bulk unit's own lock in place of its keys past the call's budget, sized by
 * `reserve`, the entries of the lock table its transaction holds beside its borrows, and `bulk`, the int8 array of its
 * bulk units' own locks, each its class field (`bulkLocks`, write/borrow/function.ts).
 */
export type BorrowCall =
	| { readonly kind: "plain" }
	| { readonly kind: "escalating"; readonly reserve: Expr; readonly bulk: Expr }

/**
 * The int8 array of the own locks of the kinds of `prefixes`, each a bulk unit's key prefix (core/certificate.ts
 * keyPrefix), its class field alone (write/borrow/lock.ts kindOfId), as one query's rows: ARRAY(SELECT p1 UNION SELECT p2 …), whose order the escalating function never reads.
 */
export const bulkLocks = (prefixes: NonEmptyReadonlyArray<Expr>): Expr => {
	const [first, second, ...rest] = mapNonEmpty(prefixes, (p) =>
		distinctCore([target(kindOfId(p))], [], [])
	)
	return arrayInside(writtenSublink, () =>
		select(second === undefined ? first : setOperation("UNION", [first, second, ...rest]))
	)
}

/** The call of the borrow function `borrowing` names, of `schema`, over the ids and modes it takes (BorrowCall). */
const borrowCall = (schema: string, borrowing: BorrowCall, ids: Expr, exclusive: Expr): Expr => {
	switch (borrowing.kind) {
		case "plain":
			return calledOver(schema, borrowFunctionName, [ids, exclusive])
		case "escalating":
			return calledOver(schema, escalatingBorrowFunctionName, [
				ids,
				exclusive,
				borrowing.reserve,
				borrowing.bulk
			])
	}
}

/**
 * The query that takes every lock of `arms` ordered by its kind's rank, then its id, each once at the strongest mode its
 * arms name, by the borrow function of `schema` (see the module's header), each lock kind's class field and rank as
 * `terms` gives them (LockTerms), by the borrow function `borrowing` names (BorrowCall).
 */
export const borrowQuery = (
	schema: string,
	key: InstallationKey,
	arms: NonEmptyReadonlyArray<BorrowArm>,
	terms: LockTerms,
	borrowing: BorrowCall,
	names: BorrowNames
): Select => {
	const named = lockNames(names)
	const carried = names.column(internal("the locks' one group"))
	const taken = takenLocks(key, arms, terms, named, { kind: "carried", column: carried })
	return select(
		grouped(
			core(
				[
					targetAs(
						borrowCall(schema, borrowing, taken.ids, taken.exclusive),
						names.column(internal("borrowed"))
					),
					target(col(taken.locks, carried))
				],
				[taken.from],
				[]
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
	key: InstallationKey,
	arms: NonEmptyReadonlyArray<BorrowArm>,
	terms: LockTerms,
	borrowing: BorrowCall,
	names: BorrowNames
): Select => {
	const { ids, exclusive, from } = takenLocks(key, arms, terms, lockNames(names), {
		kind: "ungrouped"
	})
	const recorded = (setting: string, array: Expr, label: string) =>
		targetAs(
			call("set_config", [lit.text(setting, types.text), cast(array, types.text), lit.bool(true)]),
			names.column(internal(label))
		)
	return provedSelect(
		"oneRow",
		[
			targetAs(borrowCall(schema, borrowing, ids, exclusive), names.column(internal("borrowed"))),
			recorded(borrowedSettings.ids, ids, "the borrowed ids"),
			recorded(borrowedSettings.exclusive, exclusive, "the borrowed modes")
		],
		[from],
		[]
	)
}

/** Each fact of a lock kind as a write's placeholder of it (lower/conservative/context.ts WriteParams `lock`). */
const lockTermsOf =
	(params: WriteParams): LockTerms =>
	(lock, fact) =>
		params.lock(lock, fact)

/**
 * A call's borrow statement over the arms `arms` gives (see the module's header), each lock kind's class field and rank
 * its placeholders (lockTermsOf): `arms` lowers them inside the statement, whose names and
 * placeholders they take. Where `recorded`, a guard follows it (`buildGuard`), and it records the locks it took for it. Where `bulk` holds a lock, a unit declared "bulk" some arm borrows, it calls the escalating borrow function with their class fields (BorrowCall).
 */
export const buildBorrow = (
	w: StatementWriting<UnprintedSql>,
	arms: () => NonEmptyReadonlyArray<BorrowArm>,
	recorded: boolean,
	bulk: ReadonlyArray<BorrowLock>
): WriteStatement<BorrowResult> =>
	buildStatement(w, ownBuild, (params: WriteParams) => ({
		ast: (recorded ? recordedBorrowQuery : borrowQuery)(
			w.names.schema,
			w.names.key,
			arms(),
			lockTermsOf(params),
			isNonEmpty(bulk)
				? {
						kind: "escalating",
						reserve: params.reserve(),
						bulk: bulkLocks(mapNonEmpty(bulk, (lock) => params.lock(lock, "prefix")))
					}
				: { kind: "plain" },
			w.cx.supply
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

/**
 * The setting `setting` of `borrowedSettings` as text[], each element an id's or a mode's output text, as a carrier's
 * column is read (sql/carriers.ts carrierReading), which the reader casts into its column's type (sql/print.ts
 * printSettingRows).
 */
const borrowedText = (setting: string): Expr =>
	cast(call("current_setting", [lit.text(setting, types.text)]), arrayType(types.text))

/**
 * The locks a guarded flight's borrow statement recorded (`borrowedSettings`), as its guard reads them (see the module's
 * header): the CTE `name` of one row per lock, its id under `id` and whether it was taken exclusive under `exclusive`,
 * both settings' arrays unnested in lockstep in one function scan (sql/print.ts printSettingRows), which the statement
 * evaluates once, read under `alias`.
 */
const borrowedRows = (name: string, alias: string, id: string, exclusive: string) =>
	cte(
		name,
		simpleSelect(
			[target(col(alias, id)), target(col(alias, exclusive))],
			[
				arrays(
					{
						kind: "setting",
						columns: [
							{
								definition: { name: id, type: types.bigint, collation: "default" },
								array: borrowedText(borrowedSettings.ids)
							},
							{
								definition: { name: exclusive, type: types.boolean, collation: "default" },
								array: borrowedText(borrowedSettings.exclusive)
							}
						]
					},
					alias
				)
			],
			[]
		)
	)

/**
 * A guarded flight's guard over the arms `arms` gives (see the module's header), right after its borrow statement
 * (`buildBorrow` `recorded`): `arms` lowers them inside the statement, whose names and placeholders they take, each
 * lock kind's class field its placeholder, as the borrow statement's. Each arm's rows are its site's lock ids EXCEPT the
 * recorded ones its borrow's mode admits, the recorded locks read once (`borrowedRows`).
 */
export const buildGuard = (
	w: StatementWriting<UnprintedSql>,
	arms: () => NonEmptyReadonlyArray<GuardArm>
): WriteStatement<BorrowResult> =>
	buildStatement(w, ownBuild, (params: WriteParams) => {
		const id = w.cx.supply.column(internal("lock id"))
		const exclusive = w.cx.supply.column(internal("exclusive"))
		const borrowed = w.cx.supply.relation(internal("borrowed locks"))
		const recorded = borrowedRows(
			borrowed,
			w.cx.supply.relation(internal("recorded locks")),
			id,
			exclusive
		)
		const arm = (a: GuardArm): SourcedArm => {
			const at = w.cx.supply.relation(internal("guarded keys"))
			const site = core(
				[targetAs(keyedId(a, lockTermsOf(params), w.names.key), id)],
				a.keys.from,
				a.keys.where
			)
			const held = core(
				[target(col(borrowed, id))],
				[cteRef(borrowed)],
				a.exclusive ? [col(borrowed, exclusive)] : []
			)
			return {
				rank: refusalRank.change,
				from: derived(operandSelect(setOp("EXCEPT", [site, held])), at, false),
				when: [],
				refusal: { kind: "lookupMoved", relation: a.relation }
			}
		}
		const guarded = sourcedRefusalGuard(w.cx, w.names.schema, mapNonEmpty(arms(), arm))
		return {
			ast: {
				...provedSelect(
					"oneRow",
					[targetAs(lit.text("true", types.text), w.cx.supply.column(internal("checked")))],
					[],
					[guarded.guard()]
				),
				with: { kind: "ctes", recursive: false, ctes: [recorded, guarded.cte] }
			},
			role: "call",
			result: { kind: "borrow" },
			needs: always
		}
	})
