/** What attachment-dedup.test.ts reads: its schema, its reads and one case's run of each. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { type PlanNode, planNodes } from "#bench/harness/explain.ts"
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
	standIn
} from "#test/support/advice.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { fullWorldTemplate } from "#test/support/installed.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import type { CaseConnection } from "#test/support/substrate/substrate.ts"

/** A parent, by its number, with a count it states. */
const Parent = relation("Parent", { k: int4, n: int4 }, ["k"])

/** A parent's child, by its parent's number and its place: a key its parent's key leads. */
const Child = relation("Child", { k: int4, place: int4, v: int4 }, ["k", "place"])

const Family = schema("AttachmentDedup", [Parent, Child], [])

/**
 * Every parent with its children (`children`), each child's place and value: the child's key less the column its
 * correlation fixes, so its rows are unique at each parent (ShapeFacts childUniquePerParent `discharged`), and its
 * correlation binds Child's key prefix, so the policy reads the child at each parent key (cte-policy attachmentRead
 * `perKey`, lower/shapes/attach keyedRows).
 */
const placedRead = query(Family)
	.rule((r) => {
		const { k, n } = v(Parent, "parent")
		return r.match(Parent, { k, n }).find({ k, n })
	})
	.attach(
		"children",
		(parent) =>
			query(Family).rule((r) => {
				const { place, v: value } = v(Child, "child")
				return r.match(Child, { k: parent.k, place, v: value }).find({ place, v: value })
			}),
		"array"
	)

/**
 * Every parent with its children's values (`values`): the child's key's place dropped, so two children of one parent
 * may hold one value and nothing proves the child unique at each parent (`unproved`); read at each parent key as the
 * placed read is.
 */
const valuedRead = query(Family)
	.rule((r) => {
		const { k, n } = v(Parent, "parent")
		return r.match(Parent, { k, n }).find({ k, n })
	})
	.attach(
		"values",
		(parent) =>
			query(Family).rule((r) => {
				const { place, v: value } = v(Child, "child")
				return r.match(Child, { k: parent.k, place, v: value }).find({ v: value })
			}),
		"array"
	)

/** The schema installed through its first migration, with a reader whose workload's indexes the reads earn. */
export const dedupTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "attachment dedup",
	fixture: Family,
	programs: { placedRead, valuedRead },
	contexts: [],
	label: "attachment_dedup",
	ambient: ordinarySession
})

/**
 * A case: `parents` parents, parent g with `children` children when g is odd and none when even, child p's value p
 * modulo 2, so a parent of two children or more repeats a value; and the pg_class state its tables stand in as the
 * load ends (test/support/advice.ts PgClassState).
 */
interface DedupCase {
	readonly parents: number
	readonly children: number
	readonly state: PgClassState
}

export const dedupGen: Gen<DedupCase> = (s) => ({
	parents: s.draw(int(2, 300)),
	children: s.draw(int(0, 4)),
	state: s.draw(element(pgClassStates))
})

export type DedupFeature = `its tables ${PgClassState}`

/** The plan nodes that deduplicate rows: an aggregate (hashed, sorted or plain), a Unique or a set operation. */
const deduplicating: ReadonlySet<string> = new Set(["Aggregate", "Unique", "SetOp"])

/** Each node of `plan` that deduplicates rows (`deduplicating`), with the loops it ran. */
const deduplications = (plan: PlanNode): ReadonlyArray<PlanNode> =>
	Arr.filter([...planNodes(plan)], (n) => deduplicating.has(n.nodeType))

/** Each node of `nodes` by its type and the loops it ran, as a failure names them. */
const shown = (nodes: ReadonlyArray<PlanNode>): string =>
	Arr.join(
		Arr.map(nodes, (n) => `${n.nodeType} (${String(n.actualLoops)} loops)`),
		", "
	)

/**
 * The plan of `read`, named `label`, in one case's one transaction, which the case's end rolls back: the case's parents
 * and children stored and stood in its pg_class state, and the read run under its carried advice once the plan laws
 * hold over it (test/support/advice.ts servedRun), with its statement's text.
 */
const familyPlan = (
	installed: Installed,
	connection: CaseConnection,
	c: DedupCase,
	read: unknown,
	label: string
) =>
	Effect.gen(function* () {
		const session = caseTransaction(connection)
		const parent = namesOf(installed).table(Parent)
		const child = namesOf(installed).table(Child)
		yield* standIn(
			session,
			{
				tables: [parent, child],
				units: c.parents,
				load: (from, to) =>
					Effect.andThen(
						connection.query(
							`INSERT INTO ${parent} SELECT g, g % 3 FROM generate_series(${String(from)}, ${String(to)}) AS g`,
							[]
						),
						Effect.asVoid(
							connection.query(
								`INSERT INTO ${child} SELECT g, p, p % 2 FROM generate_series(${String(from)}, ${String(to)}) AS g, generate_series(1, ${String(c.children)}) AS p WHERE g % 2 = 1`,
								[]
							)
						)
					)
			},
			c.state
		)
		const served = yield* servedRead(installed, fullWorldRole(installed, Family, []), read, label)
		const plan = yield* servedRun(session, served, {})
		return { plan, sql: served.statement.sql }
	})

/**
 * One case of the read of each parent's placed children (familyPlan): no node of its plan deduplicates, the child's
 * rows unique at each parent by its key and each parent key read once.
 */
export const runPlaced = (
	installed: Installed,
	connection: CaseConnection,
	c: DedupCase,
	k: Case<DedupFeature>
) =>
	Effect.gen(function* () {
		const { plan, sql } = yield* familyPlan(
			installed,
			connection,
			c,
			placedRead,
			"the read of each parent's placed children"
		)
		const found = deduplications(plan)
		assert.ok(
			found.length === 0,
			`${Formatter.format(c)}: the read of each parent's placed children deduplicates by ${shown(found)}\n${sql}`
		)
		k.note(`its tables ${c.state}`)
	})

/**
 * One case of the read of each parent's children's values (familyPlan): every node of its plan that deduplicates runs
 * at most once, over every parent's rows, never again for each parent key.
 */
export const runValued = (
	installed: Installed,
	connection: CaseConnection,
	c: DedupCase,
	k: Case<DedupFeature>
) =>
	Effect.gen(function* () {
		const { plan, sql } = yield* familyPlan(
			installed,
			connection,
			c,
			valuedRead,
			"the read of each parent's children's values"
		)
		const again = Arr.filter(deduplications(plan), (n) => n.actualLoops > 1)
		assert.ok(
			again.length === 0,
			`${Formatter.format(c)}: the read of each parent's children's values deduplicates again for each parent key, by ${shown(again)}\n${sql}`
		)
		k.note(`its tables ${c.state}`)
	})
