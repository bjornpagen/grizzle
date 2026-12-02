/**
 * A call's borrow statement (docs/schema.md "Units"): one statement of its last flight, before every statement that reads or
 * writes a borrowed unit's rows takes its snapshot, that takes locks the call borrows in flight (core/certificate.ts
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
 * calls never wait on each other in a cycle. Every key is evaluated at the statement's snapshot, before any of its
 * locks: a key the call learns by reading is read again by the statements after it, at a snapshot that follows every
 * lock, so the borrow rules admit only a source that reads alike at both, sealed, or held by a lock an earlier borrow
 * statement of the flight took, every one of whose kinds ranks below every kind this one takes (core/certificate.ts
 * KeySite). The flight that sends it carries COMMIT in the same pipeline, so no lock is held across a round trip of the
 * host. Its one row, or none, carries nothing to decode.
 */
import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { BorrowLock } from "#compiler/core/certificate.ts"
import { always } from "#compiler/ir/needs.ts"
import type { WriteParams } from "#compiler/lower/conservative/context.ts"
import type { EmittedSql, Expr, FromItem, Select, SetOperand } from "#compiler/sql/ast.ts"
import {
	call,
	cast,
	col,
	core,
	derived,
	grouped,
	lit,
	operandSelect,
	operandUnionAll,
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

/**
 * One borrow as its arm of the borrow statement takes it: whether exclusive, and what it locks, a lock kind
 * (core/certificate.ts BorrowLock) whose rank its statement reads (`rankOf`): a unit, declared or derived, at its keys,
 * the rows of a source, one key per row, each key field's value over it in the unit's key order; a series' lock, which takes no key; or the
 * locks whose ids a source holds already, each computed where its row was (`LoggedIds`).
 */
export type BorrowArm = { readonly exclusive: boolean } & (
	| {
			readonly kind: "keyed"
			readonly lock: Extract<BorrowLock, { readonly kind: "unit" | "rows" }>
			readonly keys: BorrowKeys
	  }
	| { readonly kind: "series"; readonly relation: string }
	| { readonly kind: "logged"; readonly ids: LoggedIds }
)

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
	const [id, exclusive] = [names.column(internal("lock id")), names.column(internal("exclusive"))]
	const arm = (a: BorrowArm): SetOperand => {
		const mode = targetAs(lit.bool(a.exclusive), exclusive)
		switch (a.kind) {
			case "keyed":
				return core(
					[
						targetAs(
							lockId(
								rankOf(a.lock),
								a.lock.kind === "unit" ? a.lock.unit : a.lock.relation,
								a.keys.fields
							),
							id
						),
						mode
					],
					a.keys.from,
					a.keys.where
				)
			case "series":
				return core([targetAs(lockId(rankOf(a), a.relation, []), id), mode], [], undefined)
			case "logged":
				return core([targetAs(a.ids.id, id), mode], a.ids.from, a.ids.where)
		}
	}
	const each = names.relation(internal("borrowed locks"))
	const locks = names.relation(internal("locks"))
	const carried = names.column(internal("the locks' one group"))
	const byId = grouped(
		core(
			[
				target(col(each, id)),
				target(call("bool_or", [col(each, exclusive)])),
				target(lit.bool(true))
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
	return select(
		grouped(
			core(
				[
					targetAs(
						cast(
							qualifiedCall(
								{ kind: "qualified", schema, name: borrowFunctionName, volatility: "VOLATILE" },
								[ordered(id), ordered(exclusive)]
							),
							types.text
						),
						names.column(internal("borrowed"))
					),
					target(col(locks, carried))
				],
				[derived(namedQuery(operandSelect(byId), [id, exclusive, carried]), locks, false)],
				undefined
			),
			[col(locks, carried)]
		)
	)
}

/**
 * A call's borrow statement over the arms `arms` gives (see the module's header), each lock kind's rank its
 * placeholder (lower/conservative/context.ts WriteParams rank): `arms` lowers them inside the statement, whose names and
 * placeholders they take.
 */
export const buildBorrow = (
	w: StatementWriting<EmittedSql>,
	arms: () => NonEmptyReadonlyArray<BorrowArm>
): WriteStatement<BorrowResult> =>
	buildStatement(w, ownBuild, (supply: NameSupply, params: WriteParams) => ({
		ast: borrowQuery(w.names.schema, arms(), (lock) => params.rank(lock), supply),
		role: "call",
		result: { kind: "borrow" },
		needs: always
	}))
