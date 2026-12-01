/** What take-prefix.test.ts reads: its schema, its reads and one case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Array as Arr, Effect, Formatter, Option } from "effect"
import { planNodes } from "#bench/harness/explain.ts"
import { outline } from "#bench/query/support/plans.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import {
	caseTransaction,
	fullWorldRole,
	type PgClassState,
	pgClassStates,
	servedRead,
	servedRun,
	standIn,
	type StateLoad
} from "#test/support/advice.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { fullWorldTemplate } from "#test/support/installed.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import type { PgConnection } from "#test/support/pg.ts"
import { spread } from "#test/support/plans.ts"
import type { CaseConnection } from "#test/support/substrate/substrate.ts"

const i = int4

/** Items keyed by id, each with a lead and a tie of few values and a weight. */
const Item = relation("Item", { id: i, lead: i, tie: i, weight: i }, ["id"])
const Prefixes = schema("TakePrefix", [Item], [])

/** A take's k: one, or a few. */
export type TakeK = 1 | 3

const takeKs = [1, 3] as const satisfies ReadonlyArray<TakeK>

/**
 * The first k of the self cross product of Item, each first item beside a weight of a second, ordered first by the
 * first item's lead ascending and tie descending, then by the weight: its head holds no key of the second item, so its
 * rows are a DISTINCT's, and the order's leading keys are the first read's columns alone.
 */
const topOf = (k: TakeK) =>
	query(Prefixes)
		.rule((r) => {
			const { id, lead, tie } = v(Item, "first")
			const { weight } = v(Item, "second")
			return r
				.match(Item, { id, lead, tie })
				.match(Item, { weight })
				.find({ id, lead, tie, weight })
		})
		.orderBy(["lead", "asc"], ["tie", "desc"], ["weight", "asc"], ["id", "asc"])
		.take(k)

const reads = { top1: topOf(1), top3: topOf(3) } as const

/** The schema installed through its first migration, with a reader whose workload's indexes the reads earn. */
export const takePrefixTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "take prefix",
	fixture: Prefixes,
	programs: reads,
	contexts: [],
	label: "take_prefix",
	ambient: ordinarySession
})

/**
 * A table size: two, a factor of four apart, so a read whose work grows with the square of the table's rows is told
 * from one whose work grows with them.
 *
 * @limitKind derived
 * @owner the take prefix budget (take-prefix.test.ts)
 * @unit rows of Item
 * @scope one case's load
 * @derivation the bound (t + 1) × (n + 1) against the product's n²: at 400 rows t is about one, so the bound is some
 *   800 rows where the product is 160,000, and at 1,600 some 3,200 where it is 2,560,000; the larger is past a heap
 *   page's few hundred rows, so the second read's scan reads pages, not one
 */
const sizes = [400, 1600] as const

/** A case: the take's k, the table's rows, and the pg_class state it stands in (test/support/advice.ts PgClassState). */
export interface PrefixCase {
	readonly k: TakeK
	readonly rows: (typeof sizes)[number]
	readonly state: PgClassState
}

export const prefixGen: Gen<PrefixCase> = (s) => ({
	k: s.draw(element<TakeK>(takeKs)),
	rows: s.draw(element(sizes)),
	state: s.draw(element<PgClassState>(pgClassStates))
})

export type PrefixFeature =
	| "k = 1"
	| "k = 3"
	| "400 rows"
	| "1600 rows"
	| `with every table ${PgClassState}`

/**
 * The case's load (test/support/advice.ts StateLoad), an item its unit: ids `from` to `to`, each lead spread over 20
 * values and each tie over 7, so a (lead, tie) tie group holds a row or a few, and each weight over 100, so the first
 * tie group meets more than k weights.
 */
const stored = (connection: PgConnection, installed: Installed, rows: number): StateLoad => {
	const table = namesOf(installed).table(Item)
	return {
		tables: [table],
		units: rows,
		load: (from, to) =>
			Effect.asVoid(
				connection.query(
					`INSERT INTO ${table} (id, lead, tie, weight) SELECT g, ${spread(1, 20)}, ${spread(2, 7)}, ${spread(3, 100)} ` +
						`FROM generate_series(${from}, ${to}) AS g`,
					[]
				)
			)
	}
}

/**
 * One case in its one transaction, which the case's end rolls back: the items stored, the table stood in the case's
 * pg_class state (test/support/advice.ts standIn), the read run under its carried advice once the plan laws hold over it
 * (test/support/advice.ts servedRun), and the rows its scans of Item read, each scan's rows times its loops, counted
 * against (t + 1) × (n + 1), n the table's rows and t its leading tie group's, the items of the least lead at its
 * greatest tie: read in the order's leading keys, the first read reaches the leading group's t items and one more, which
 * ends it, and the second read is read whole once for each, and the Incremental Sort above sorts each group alone and
 * stops once k rows are out. The whole product, sorted, reads n + n² rows.
 */
export const runTakePrefix = (
	installed: Installed,
	connection: CaseConnection,
	c: PrefixCase,
	k: Case<PrefixFeature>
) =>
	Effect.gen(function* () {
		yield* standIn(
			{ values: connection.queryValues },
			stored(connection, installed, c.rows),
			c.state
		)
		const read = yield* servedRead(
			installed,
			fullWorldRole(installed, Prefixes, []),
			c.k === 1 ? reads.top1 : reads.top3,
			"the read of the first k pairs"
		)
		const plan = yield* servedRun(caseTransaction(connection), read, {})
		const quoted = namesOf(installed).table(Item)
		const leading = yield* connection.queryValues(
			`SELECT count(*)::int4 FROM ${quoted} WHERE (lead, tie) = (SELECT lead, tie FROM ${quoted} ORDER BY lead, tie DESC LIMIT 1)`,
			[]
		)
		const tie = Number(leading[0]?.[0])
		const item = regex('\\."([^"]+)"$').exec(quoted)?.[1]
		const scans = Iterator.from(planNodes(plan))
			.filter((n) => Option.getOrUndefined(n.relation) === item)
			.toArray()
		const rowsRead = Arr.reduce(scans, 0, (sum, n) => sum + n.actualRows * n.actualLoops)
		const bound = (tie + 1) * (c.rows + 1)
		assert.ok(
			scans.length > 0 && tie > 0 && rowsRead <= bound,
			`${Formatter.format(c)}: the read's scans of Item read ${String(rowsRead)} rows, past (t + 1) × (n + 1) = (${String(tie)} + 1) × (${String(c.rows)} + 1) = ${String(bound)}\n${read.statement.sql}\n${outline(plan, 0)}`
		)
		k.note(c.k === 1 ? "k = 1" : "k = 3")
		k.note(c.rows === 400 ? "400 rows" : "1600 rows")
		k.note(`with every table ${c.state}`)
	})
