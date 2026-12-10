/** What take-range.test.ts reads: its schema, its read and one case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { type PlanNode, planNodes } from "#bench/harness/explain.ts"
import { outline } from "#bench/query/support/plans.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { pageLaw } from "#test/pg/physical/page-law.ts"
import {
	caseTransaction,
	fullWorldRole,
	type PgClassState,
	pgClassStates,
	servedRead,
	servedRun,
	standIn
} from "#test/support/advice.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { fullWorldTemplate } from "#test/support/installed.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { spread } from "#test/support/plans.ts"
import { superuserClient } from "#test/support/substrate/shared.ts"
import type { RolledBack } from "#test/support/substrate/substrate.ts"

const i = int4

/** Items keyed by id, each in one of 50 aisles at one of 1,000 prices. */
const Item = relation("Item", { id: i, aisle: i, price: i }, ["id"])
const Ranges = schema("TakeRange", [Item], [])

/**
 * The first item whose id lies from `low` to `high`, in aisle and price order, its ties by id: a take ordered by
 * columns ahead of the key its range bounds, so no index of Item both bounds the range and orders the take.
 */
const firstInRange = query(Ranges)
	.rule((r) => {
		const { id, aisle, price } = v(Item, "item")
		return r
			.match(Item, { id, aisle, price })
			.where(Logic.between(id, param("low", i), param("high", i)))
			.find({ id, aisle, price })
	})
	.orderBy(["aisle", "asc"], ["price", "asc"], ["id", "asc"])
	.take(1)

/** The schema installed through its first migration, with a reader whose workload's indexes the read earns. */
export const takeRangeTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "take range",
	fixture: Ranges,
	programs: { firstInRange },
	contexts: [],
	label: "take_range",
	ambient: ordinarySession
})

/** A range of ids: none of the table's, one of them, or every one. */
type RangeWidth = "empty" | "one id" | "every id"

const widths = ["empty", "one id", "every id"] as const satisfies ReadonlyArray<RangeWidth>

/** The ends of each range over a table of `rows` items, ids 1 to `rows`. */
const endsOf: {
	readonly [W in RangeWidth]: (rows: number) => { readonly low: number; readonly high: number }
} = {
	empty: (rows) => ({ low: rows + 1, high: rows + 8 }),
	"one id": (rows) => ({ low: rows / 2, high: rows / 2 }),
	"every id": (rows) => ({ low: 1, high: rows })
}

/**
 * A table size: two, a factor of four apart, each an index of Item past one leaf page, so a walk of its order's index
 * that a selective range bounds no start of reads leaves past the few a seek of the range reads.
 *
 * @limitKind derived
 * @owner the take range budget (take-range.test.ts)
 * @unit rows of Item
 * @scope one case's load
 * @derivation an index entry of three int4 columns is some 24 bytes, so an 8 kB leaf holds some 300: 2,000 rows are some
 *   7 leaves under a root, 8,000 some 27, where the page law holds a scan of no row or one to 2 × (2 + 1) pages
 */
const sizes = [2000, 8000] as const

/** A case: the range, the table's rows, and the pg_class state it stands in (test/support/advice.ts PgClassState). */
interface RangeCase {
	readonly width: RangeWidth
	readonly rows: (typeof sizes)[number]
	readonly state: PgClassState
}

export const rangeGen: Gen<RangeCase> = (s) => ({
	width: s.draw(element(widths)),
	rows: s.draw(element(sizes)),
	state: s.draw(element(pgClassStates))
})

/** Whether a plan sorts: the take's order, over the rows the seek of the range matched. */
const sorts = (plan: PlanNode): boolean =>
	Arr.some([...planNodes(plan)], (n) => n.nodeType === "Sort")

export type RangeFeature =
	| `${RangeWidth} range`
	| `${(typeof sizes)[number]} rows`
	| `with every table ${PgClassState}`

/**
 * One case in its one transaction on `clone`, which the case's end rolls back: the items stored, ids 1 to `rows`, each
 * aisle spread over 50 values and each price over 1,000, so nearly every item is a prefix of the order's own; the table
 * stood in the case's pg_class state (test/support/advice.ts standIn); the read run at the range's ends under its
 * carried advice once the plan laws hold over it (servedRun), each of its scans held to the page law
 * (test/pg/physical/page-law.ts pageLaw), 2 × (S·h + R) pages, R the rows its own conditions admit, here the rows it
 * returns, its indexes' heights read by the bootstrap superuser, and its rows sorted, the seek's form.
 */
export const runTakeRange = (
	installed: Installed,
	clone: RolledBack<unknown>,
	c: RangeCase,
	k: Case<RangeFeature>
) =>
	Effect.gen(function* () {
		const { connection } = clone
		const session = caseTransaction(connection)
		const table = namesOf(installed).table(Item)
		yield* standIn(
			session,
			{
				tables: [table],
				units: c.rows,
				load: (from, to) =>
					Effect.asVoid(
						connection.query(
							`INSERT INTO ${table} (id, aisle, price) SELECT g, ${spread(1, 50)}, ${spread(2, 1000)} ` +
								`FROM generate_series(${String(from)}, ${String(to)}) AS g`,
							[]
						)
					)
			},
			c.state
		)
		const read = yield* servedRead(
			installed,
			fullWorldRole(installed, Ranges, []),
			firstInRange,
			"the first item of a range"
		)
		const values = endsOf[c.width](c.rows)
		const plan = yield* servedRun(session, read, values)
		const problems = yield* superuserClient(
			clone.cluster,
			clone.database,
			"take range heights"
		).pipe(
			Effect.flatMap((superuser) =>
				pageLaw(
					session,
					(sql) => Effect.orDie(superuser.query(sql, [])),
					read,
					{ label: `over ${c.width}`, values },
					new Map()
				)
			),
			Effect.scoped
		)
		const shown = `${read.statement.sql}\n${outline(plan, 0)}`
		assert.deepEqual(
			problems,
			[],
			`${Formatter.format(c)}: the first item of the range reads within the page law\n${shown}`
		)
		assert.ok(
			sorts(plan),
			`${Formatter.format(c)}: the first item of the range sorts no rows\n${shown}`
		)
		k.note(`${c.width} range`)
		k.note(`${c.rows} rows`)
		k.note(`with every table ${c.state}`)
	})
