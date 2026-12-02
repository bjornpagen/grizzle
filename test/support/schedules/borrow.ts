/**
 * A schedule's direct writer's borrow (docs/schema.md "Units"): the one statement a direct READ COMMITTED writer runs
 * first, before any statement that reads or writes a unit's rows, that takes the locks a served write of the same rows
 * takes, so it orders itself with every served call's borrows as two served calls order themselves. Each row it writes,
 * deletes or updates holds every unit a write of its relation holds (analysis/isolation/borrows.ts writtenPlaces), its
 * own unit's, each family owner's and each group's, exclusively, at the row's fields, each lock kind under its rank in
 * the installation's lock order (Installation `borrows`), taken by the engine's own borrow statement
 * (write/borrow/statement.ts borrowQuery) through the installation's `__borrow`: every lock once, in the order of their
 * ids, so a direct writer and a served call never wait on each other in a cycle by their borrows. A write of rows no
 * unit holds borrows nothing, and states no statement.
 */
import { isNonEmpty, mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Option } from "effect"
import { lockName, writtenPlaces } from "#compiler/analysis/isolation/borrows.ts"
import type { BorrowLock } from "#compiler/core/certificate.ts"
import { baseTypeRef } from "#compiler/ir/physical.ts"
import { installedBorrows } from "#compiler/program/isolation/borrows.ts"
import type { Expr } from "#compiler/sql/ast.ts"
import { cast, lit, types } from "#compiler/sql/build.ts"
import { costChosen, emitText } from "#compiler/sql/emit.ts"
import { NameSupply } from "#compiler/sql/naming.ts"
import { type BorrowArm, borrowQuery } from "#compiler/write/borrow/statement.ts"
import { ownStatement } from "#compiler/write/insert/statement.ts"
import type { Installed } from "#test/support/install-migrate.ts"

/**
 * One row a direct writer writes: its relation, and each of its fields' values as its column's text (a closed id's
 * its code's), which the borrow reads the row's unit keys from.
 */
export interface DirectRow {
	readonly relation: string
	readonly text: (field: string) => string
}

/**
 * The borrow statement a direct writer of `rows` on `installed` runs first (see the module's header), or none where no
 * unit holds any of them.
 */
export const directBorrow = (
	installed: Installed,
	rows: ReadonlyArray<DirectRow>
): string | undefined => {
	const installation = installed.installation
	const at = installedBorrows(installation, installation.borrows.writes)
	/** A written relation's field's type, which its unit key's value is cast to the base of (ir/physical.ts baseTypeRef). */
	const typed = (relation: string, field: string) =>
		Option.getOrThrowWith(
			Arr.findFirst(
				defined(installation.laws.relations.get(relation), `the laws of ${relation}`).relation
					.heading,
				(f) => f.name === field
			),
			() => new Error(`the field ${relation}.${field}`)
		).type
	const arms = Arr.flatMap(rows, (row) =>
		Arr.map(writtenPlaces(at, row.relation), (place): BorrowArm => ({
			kind: "keyed",
			lock: { kind: "unit", unit: place.unit },
			exclusive: true,
			keys: {
				from: [],
				where: undefined,
				fields: mapNonEmpty(place.fields, (f) => {
					const type = typed(row.relation, f.field)
					return {
						expr: cast(lit.text(row.text(f.field), types.text), baseTypeRef(installed.names, type)),
						type
					}
				})
			}
		}))
	)
	if (!isNonEmpty(arms)) {
		return undefined
	}
	const order = installation.borrows.order
	const rankOf = (lock: BorrowLock): Expr =>
		lit.int(
			Option.getOrThrowWith(
				Arr.findFirstIndex(order, (l) => lockName(l) === lockName(lock)),
				() => new Error(`the installation's lock order holds no ${lockName(lock)}`)
			),
			types.integer
		)
	const supply = new NameSupply(ownStatement)
	return emitText(borrowQuery(installed.schema, arms, rankOf, supply), supply.map(), costChosen)
		.text
}
