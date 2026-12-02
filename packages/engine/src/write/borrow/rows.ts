/**
 * A call's rows statement (docs/schema.md "Units"): the borrow of one derived unit (core/certificate.ts BorrowLock
 * `rows`), a relation no declared unit holds, as PostgreSQL's own tuple locks on its rows at the keys the call holds:
 *
 *   SELECT "r1"."f", … FROM "<schema>"."R" AS "r1"
 *   WHERE EXISTS (SELECT true FROM <a site's source> WHERE <its conditions> AND "r1"."f" = <its value> AND …) OR …
 *   ORDER BY "r1"."f", …
 *   FOR NO KEY UPDATE OF "r1"
 *
 * FOR SHARE where the borrow is shared. Its keys are its relation's primary key's fields, each site's arm one
 * EXISTS over the site's source (write/borrow/plan.ts SiteValues), so the statement reads the relation through its
 * primary key's index at each key the call holds. A locking clause locks each row its query returns, in the order it
 * returns them, after its ORDER BY (PostgreSQL 19 documentation, "SELECT", "The Locking Clause": the LockRows node sits
 * above the sort), so the rows are locked in key order. Every call takes its rows statements after its advisory borrow
 * statements, one statement per relation in the lock order's order of them (LockOrder ranks every `rows` kind after
 * every other), so its tuple locks rise in one total order across calls too, and no two calls wait on each other in a
 * cycle. A tuple lock holds a row that exists: a row absent at the statement's snapshot is locked by no one, and a row
 * another call deletes while the statement waits on it is skipped (READ COMMITTED's recheck of the updated row,
 * EvalPlanQual), which the borrow rules read as the call before that row's inserter. A tuple lock lives in the row's
 * header and takes no lock-table slot, so a call locks any number of rows. Its rows carry nothing to decode.
 */
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	concatNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { always } from "#compiler/ir/needs.ts"
import type { EmittedSql, Expr, FromItem, Select } from "#compiler/sql/ast.ts"
import {
	and,
	asc,
	col,
	core,
	eq,
	exists,
	lit,
	operandSelect,
	or,
	provedCore,
	select,
	table,
	target
} from "#compiler/sql/build.ts"
import { internal, type NameSupply } from "#compiler/sql/naming.ts"
import {
	type BorrowResult,
	buildStatement,
	ownBuild,
	type StatementWriting,
	type WriteStatement
} from "#compiler/write/insert/statement.ts"

/** The keys of one site of a borrow as its arm reads them (write/borrow/plan.ts siteValues): its source's rows,
 * filtered by `where`, each the key `values` read over it, in the key's order. */
export interface SiteValues {
	readonly from: ReadonlyArray<FromItem>
	readonly where: Expr | undefined
	readonly values: NonEmptyReadonlyArray<Expr>
}

/** A derived unit's borrow as its statement takes it: its relation, its key fields in order, its mode, and its sites'
 * keys. */
export interface RowsLock {
	readonly relation: string
	/** Its relation's primary key's fields, in its key's order: what the statement binds at each key, returns of each
	 * row it locks, a key of its rows, and orders them by. */
	readonly fields: NonEmptyReadonlyArray<string>
	readonly exclusive: boolean
	readonly keys: NonEmptyReadonlyArray<SiteValues>
}

/** The query that locks `lock`'s rows (see the module's header), the relation under an alias of `names`'. */
export const rowsQuery = (
	w: StatementWriting<EmittedSql>,
	lock: RowsLock,
	names: Pick<NameSupply, "relation">
): Select => {
	const alias = names.relation(internal("locked rows"))
	const at = w.cx.names.relation(lock.relation)
	const column = (field: string): Expr => col(alias, w.cx.names.column(lock.relation, field))
	const arm = (keys: SiteValues): Expr =>
		exists(
			operandSelect(
				core(
					[target(lit.bool(true))],
					keys.from,
					and(
						concatNonEmpty(
							keys.where === undefined ? [] : [keys.where],
							mapNonEmpty(lock.fields, (f, i) =>
								eq(column(f), defined(keys.values[i], `the value of ${lock.relation}.${f}`))
							)
						)
					)
				)
			)
		)
	return {
		...select(
			provedCore(
				"keyed",
				lock.fields.map((f) => target(column(f))),
				[table(at.schema, at.name, alias)],
				or(mapNonEmpty(lock.keys, arm))
			)
		),
		orderBy: mapNonEmpty(lock.fields, (f) => asc(column(f))),
		locking: { strength: lock.exclusive ? "NO KEY UPDATE" : "SHARE", of: [alias] }
	}
}

/** A call's rows statement over the lock `lock` gives (see the module's header), lowered inside the statement, whose
 * names and placeholders its keys take. */
export const buildRowsLock = (
	w: StatementWriting<EmittedSql>,
	lock: () => RowsLock
): WriteStatement<BorrowResult> =>
	buildStatement(w, ownBuild, (supply: NameSupply) => ({
		ast: rowsQuery(w, lock(), supply),
		role: "call",
		result: { kind: "borrow" },
		needs: always
	}))
