/** What take-probe.test.ts reads: its schema, its reads and one case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Array as Arr, Effect, Formatter, Option } from "effect"
import { ownPages, planNodes } from "#bench/harness/explain.ts"
import { outline } from "#bench/query/support/plans.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import {
	caseTransaction,
	fullWorldRole,
	heightsOf,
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
import { namesOf, parsedSchemaName } from "#test/support/kernel/naming.ts"
import type { PgConnection } from "#test/support/pg.ts"
import type { BudgetedCluster } from "#test/support/substrate/budget.ts"
import { superuserClient } from "#test/support/substrate/shared.ts"
import type { CaseConnection } from "#test/support/substrate/substrate.ts"

const i = int4

/** Parents, and each parent's children, keyed by the parent and the child's id, each with a score. */
const Parent = relation("Parent", { id: i }, ["id"])
const Child = relation("Child", { parent: i, id: i, score: i }, ["parent", "id"])
const Probes = schema("TakeProbe", [Parent, Child], [])

/** A take's k: one, or a few. */
export type TakeK = 1 | 3

const takeKs = [1, 3] as const satisfies ReadonlyArray<TakeK>

/** A parent's k best children by score, ties broken by id: the take each read takes per parent. */
const best = (k: TakeK) =>
	query(Probes)
		.rule((r) => {
			const { id, score } = v(Child, "child")
			return r
				.match(Child, { parent: r.param("parent", Child.fields.parent), id, score })
				.find({ id, score })
		})
		.orderBy(["score", "desc"], ["id", "asc"])
		.take(k)

/** The parents up to a parameter, each with its k best children attached. */
const attached = (k: TakeK) =>
	query(Probes)
		.rule((r) => {
			const { id } = v(Parent, "parent")
			return r
				.match(Parent, { id })
				.where(r.le(id, r.param("upto", i)))
				.find({ id })
		})
		.attach(
			"best",
			(head) =>
				query(Probes)
					.rule((r) => {
						const { id, score } = v(Child, "child")
						return r.match(Child, { parent: head.id, id, score }).find({ id, score })
					})
					.orderBy(["score", "desc"], ["id", "asc"])
					.take(k),
			"array"
		)

/**
 * A relation parameter's parents, each with its k best children, the take correlated through `bind`: each parent
 * carried by one row of the parameter or several, by its copy, so a row's parent may repeat one before it.
 */
const bound = (k: TakeK) =>
	query(Probes).rule((r) => {
		const wanted = r.relation("parents", { id: i, copy: i })
		const { id: parent, copy } = v(wanted, "wanted")
		const top = best(k).bind({ parent })
		const { id, score } = v(top, "top")
		return r
			.match(wanted, { id: parent, copy })
			.match(top, { id, score })
			.find({ parent, copy, id, score })
	})

/** How a read reaches its take: as an attachment's child, or bound to a relation parameter's facts. */
export type Form = "an attachment's child" | "bound to a relation parameter's facts"

const forms = [
	"an attachment's child",
	"bound to a relation parameter's facts"
] as const satisfies ReadonlyArray<Form>

const reads = {
	attached1: attached(1),
	attached3: attached(3),
	bound1: bound(1),
	bound3: bound(3)
} as const

/** The read of a form at a k. */
const readOf = (form: Form, k: TakeK) =>
	form === "an attachment's child"
		? k === 1
			? reads.attached1
			: reads.attached3
		: k === 1
			? reads.bound1
			: reads.bound3

/** The schema installed through its first migration, with a reader whose workload's indexes the reads earn. */
export const takeProbeTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "take probe",
	fixture: Probes,
	programs: reads,
	contexts: [],
	label: "take_probe",
	ambient: ordinarySession
})

/**
 * A case: the read's form and k; `parents` parents read, beside `others` no read reaches, each parent with `children`
 * children, more than k, so a probe that read a parent's every child would read more than its k; the rows carrying
 * each parent read (`copies`), one for an attachment's child, one to four of the relation parameter's, so a probe read
 * per row rather than once a parent would read each parent's children as many times. The parents number more than a
 * heap page holds children (a page of 8 kB holds about 185), so each child of a parent stands on a page of its own, and
 * a row read is a page read; and the pg_class state both tables stand in (test/support/advice.ts PgClassState).
 */
export interface ProbeCase {
	readonly form: Form
	readonly k: TakeK
	readonly parents: number
	readonly copies: number
	readonly others: number
	readonly children: number
	readonly state: PgClassState
}

export const probeGen: Gen<ProbeCase> = (s) => {
	const k = s.draw(element<TakeK>(takeKs))
	const form = s.draw(element<Form>(forms))
	return {
		form,
		k,
		parents: s.draw(int(1, 40)),
		copies: form === "an attachment's child" ? 1 : s.draw(int(1, 4)),
		others: s.draw(int(300, 600)),
		children: s.draw(int(k + 2, 24)),
		state: s.draw(element<PgClassState>(pgClassStates))
	}
}

export type ProbeFeature =
	| Form
	| "k = 1"
	| "k = 3"
	| "one parent"
	| "several parents"
	| "each parent carried by several rows"
	| `with every table ${PgClassState}`

/**
 * The case's load (test/support/advice.ts StateLoad), a parent its unit: parents `from` to `to`, the read ones first,
 * and their children, every parent's first child, then every parent's second, so no two children of a parent share a
 * heap page.
 */
const stored = (connection: PgConnection, installed: Installed, c: ProbeCase): StateLoad => {
	const names = namesOf(installed)
	return {
		tables: [names.table(Parent), names.table(Child)],
		units: c.parents + c.others,
		load: (from, to) =>
			Effect.forEach(
				[
					`INSERT INTO ${names.table(Parent)} (id) SELECT p FROM generate_series(${from}, ${to}) AS g(p)`,
					`INSERT INTO ${names.table(Child)} (parent, id, score) SELECT p, q, (pg_catalog.hashint4(p * 1000 + q) & 1023) ` +
						`FROM generate_series(1, ${String(c.children)}) AS h(q), generate_series(${from}, ${to}) AS g(p) ORDER BY q, p`
				],
				(sql) => connection.query(sql, []),
				{ discard: true }
			)
	}
}

/**
 * One case in its one transaction, which the case's end rolls back: the parents and their children stored, both tables
 * stood in the case's pg_class state (test/support/advice.ts standIn), the read
 * run under its carried advice once the plan laws hold over it (test/support/advice.ts servedRun), and the pages its scans of the children read counted against n × (h + k + 1),
 * n the distinct parents read, however many rows carry each, h the height of the index the probes descend (test/support/advice.ts heightsOf, read as it stands
 * on the case's clone by the cluster's bootstrap superuser, the one role pageinspect admits, its pages physical, so the
 * case's uncommitted rows' splits count), k the take: each parent's probe descends the index
 * once, its h pages ending at the leaf of its first entry; its k entries, contiguous in the index and fewer than a leaf
 * holds, reach at most one leaf more; and its k rows stand on k heap pages, whatever the relation's size.
 */
export const runTakeProbe = (
	installed: Installed,
	clone: {
		readonly connection: CaseConnection
		readonly cluster: BudgetedCluster
		readonly database: string
	},
	c: ProbeCase,
	k: Case<ProbeFeature>
) =>
	Effect.gen(function* () {
		const connection = clone.connection
		yield* standIn({ values: connection.queryValues }, stored(connection, installed, c), c.state)
		const read = yield* servedRead(
			installed,
			fullWorldRole(installed, Probes, []),
			readOf(c.form, c.k),
			"the read of the parents' children"
		)
		/**
		 * The parents read: the first `parents` ids, or every other id of the first twice as many, each carried by
		 * `copies` rows, the parents in turn, so no row's parent is the one of the row before it but in a case of one.
		 */
		const plan = yield* servedRun(
			caseTransaction(connection),
			read,
			c.form === "an attachment's child"
				? { upto: c.parents }
				: {
						parents: Array.from({ length: c.parents * c.copies }, (_, n) => ({
							id: 2 * (n % c.parents) + 1,
							copy: Math.floor(n / c.parents)
						}))
					}
		)
		const quoted = namesOf(installed).table(Child)
		const child = regex('\\."([^"]+)"$').exec(quoted)?.[1]
		const scans = Iterator.from(planNodes(plan))
			.filter((n) => Option.getOrUndefined(n.relation) === child)
			.toArray()
		const schemaName = parsedSchemaName(installed.declared)
		const indexes = [...new Set(Arr.flatMap(scans, (n) => Option.toArray(n.index)))]
		const heights = yield* Effect.scoped(
			Effect.flatMap(
				superuserClient(clone.cluster, clone.database, "take probe heights"),
				(superuser) =>
					heightsOf(
						(sql) => Effect.orDie(superuser.query(sql, [])),
						Arr.map(indexes, (index) => `${quoteIdent(schemaName)}.${quoteIdent(index)}`)
					)
			)
		)
		const height = Arr.reduce([...heights.values()], 0, (most, h) => Math.max(most, h))
		const pages = Arr.reduce(scans, 0, (sum, n) => sum + ownPages(n, plan))
		const bound = c.parents * (height + c.k + 1)
		assert.ok(
			scans.length > 0 && indexes.length > 0 && pages <= bound,
			`${Formatter.format(c)}: the read's scans of the children read ${String(pages)} pages, past n × (h + k + 1) = ${String(c.parents)} × (${String(height)} + ${String(c.k)} + 1) = ${String(bound)}\n${read.statement.sql}\n${outline(plan, 0)}`
		)
		k.note(c.form)
		k.note(c.k === 1 ? "k = 1" : "k = 3")
		k.note(c.parents === 1 ? "one parent" : "several parents")
		if (c.copies > 1) {
			k.note("each parent carried by several rows")
		}
		k.note(`with every table ${c.state}`)
	})
