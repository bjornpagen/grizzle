/** What prefix-range.test.ts reads: its schema, its read and one case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Array as Arr, Effect, Formatter, Option, String as Str } from "effect"
import { type PlanNode, planNodes, relationDescents } from "#bench/harness/explain.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import {
	caseTransaction,
	fullWorldRole,
	type PgClassState,
	pgClassStates,
	servedRead,
	servedRun,
	unadvisedRun,
	standIn,
	type StateLoad
} from "#test/support/advice.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { type Installed } from "#test/support/install-migrate.ts"
import { fullWorldTemplate } from "#test/support/installed.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import type { CaseConnection } from "#test/support/substrate/substrate.ts"

const i = int4

/**
 * A sitting's served documents and their content, as metis's sitting reads qti-pie's: each document a sitting serves,
 * by the sitting and the document's package and path; each node of a document, keyed by the document and the node's
 * place `start`; and each attribute of a node, keyed by the node and the attribute's predecessor in the node's list.
 */
const Served = relation("Served", { sitting: i, package: i, path: i }, [
	"sitting",
	"package",
	"path"
])
const Node = relation("Node", { package: i, path: i, start: i, kind: i }, [
	"package",
	"path",
	"start"
])
const Attribute = relation(
	"Attribute",
	{ package: i, path: i, start: i, predecessor: i, value: i },
	["package", "path", "start", "predecessor"]
)
const Content = schema("PrefixRange", [Served, Node, Attribute], [])

/**
 * The sitting's content: each node of each document it serves, with each of the node's attributes, at the parameter:
 * in one region, the attributes a step of its chain after the node; or attached to each node, as metis's sitting reads
 * its served items' nodes, the node relation at its key set over the served documents, and each node's attributes per
 * node key.
 */
type Form = "in one region" | "attached to each node"

const forms = ["in one region", "attached to each node"] as const satisfies ReadonlyArray<Form>

const contentRead = query(Content).rule((r) => {
	const { package: pkg, path } = v(Served, "served")
	const { start, kind } = v(Node, "node")
	const { predecessor, value } = v(Attribute, "attribute")
	return r
		.match(Served, { sitting: param("sitting", i), package: pkg, path })
		.match(Node, { package: pkg, path, start, kind })
		.match(Attribute, { package: pkg, path, start, predecessor, value })
		.find({ package: pkg, path, start, kind, predecessor, value })
})

const attachedRead = query(Content)
	.rule((r) => {
		const { package: pkg, path } = v(Served, "served")
		const { start, kind } = v(Node, "node")
		return r
			.match(Served, { sitting: param("sitting", i), package: pkg, path })
			.match(Node, { package: pkg, path, start, kind })
			.find({ package: pkg, path, start, kind })
	})
	.attach(
		"attributes",
		(head) =>
			query(Content).rule((r) => {
				const { predecessor, value } = v(Attribute, "attribute")
				return r
					.match(Attribute, {
						package: head.package,
						path: head.path,
						start: head.start,
						predecessor,
						value
					})
					.find({ predecessor, value })
			}),
		"array"
	)

/** The read of a form. */
const readOf = (form: Form) => (form === "in one region" ? contentRead : attachedRead)

/** The schema installed through its first migration, with a reader whose workload's indexes the read earns. */
export const prefixRangeTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "prefix range",
	fixture: Content,
	programs: { contentRead, attachedRead },
	contexts: [],
	label: "prefix_range",
	ambient: ordinarySession
})

/**
 * A case: the sitting's `documents` served documents, each of `nodes` nodes of `attributes` attributes each, beside
 * `others` documents no sitting of the case serves; then `more` nodes stored in each document before the read is
 * run again; and the pg_class state its tables stand in as each load ends (test/support/advice.ts PgClassState).
 */
interface PrefixCase {
	readonly form: Form
	readonly documents: number
	readonly nodes: number
	readonly attributes: number
	readonly others: number
	readonly more: number
	readonly state: PgClassState
}

export const prefixGen: Gen<PrefixCase> = (s) => ({
	form: s.draw(element<Form>(forms)),
	documents: s.draw(int(1, 6)),
	nodes: s.draw(int(2, 8)),
	attributes: s.draw(int(1, 3)),
	others: s.draw(int(0, 20)),
	more: s.draw(int(40, 120)),
	state: s.draw(element(pgClassStates))
})

export type PrefixFeature =
	| Form
	| "one document"
	| "several documents"
	| `its tables ${PgClassState}`

/** The sitting and the package every document is of. */
const sitting = 1
const pkg = 1

/** A relation's table as a plan names it, its bare relation name. */
const planned = (installed: Installed, table: typeof Node | typeof Attribute): string =>
	namesOf(installed).tableIdent(table)

/**
 * An equality a scan's seek or filter states of the document's package or path, the column under the scan's alias as
 * the plan names it, bare where the alias needs no quotes (`(r13.package = r1.package)`) and quoted where it does
 * (`("ATTRIBUTE".package = "SERVED".package)`), and the value it states it at.
 */
const statedEquality = regex('\\((?:(?:"[^"]+"|\\w+)\\.)?(package|path) = ([^()\\s]+)\\)', "g")

/**
 * The values each scan of `relation` in `plan` states the document's package or path equal to, in its index
 * condition, its recheck or its filter: one entry for each scan.
 */
const statedOf = (
	plan: PlanNode,
	relation: string
): ReadonlyArray<ReadonlyArray<readonly [column: string, value: string]>> =>
	Arr.map(
		Arr.filter([...planNodes(plan)], (n) => Option.contains(n.relation, relation)),
		(n) =>
			Arr.flatMap([n.indexCond, n.recheckCond, n.filter], (condition) =>
				Option.match(condition, {
					onNone: () => [],
					onSome: (text) =>
						Arr.map(
							Arr.fromIterable(Str.matchAll(statedEquality)(text)),
							(m) => [m[1] ?? "", m[2] ?? ""] as const
						)
				})
			)
	)

/** An equality as a scan states it. */
const equality = ([column, value]: readonly [column: string, value: string]): string =>
	`${column} = ${value}`

/**
 * What a scan of the attributes in `plan` seeks at past the nodes' seeks: each equality of the package or the path it
 * states at a value no scan of the nodes states it at, and each of the two it states at no value. In one region the
 * restriction holds the served document's package and path, and a key set's column of a read at the key set over
 * them holds the same value, which varies more: the nodes and the attributes alike are sought at the restriction's.
 */
const unsought = (plan: PlanNode, attribute: string, node: string): ReadonlyArray<string> => {
	const sought = new Set(Arr.map(Arr.flatten(statedOf(plan, node)), equality))
	return Arr.flatMap(statedOf(plan, attribute), (scan) =>
		Arr.flatMap(["package", "path"] as const, (column) => {
			const at = Arr.map(
				Arr.filter(scan, ([stated]) => stated === column),
				equality
			)
			return at.length === 0 ? [`no ${column}`] : Arr.filter(at, (e) => !sought.has(e))
		})
	)
}

/**
 * The nodes of `plan` that deduplicate: an Aggregate or a Unique, a key set's DISTINCT or its site's. In one region the
 * served document fixes every column of the attributes' prefix, so a key set of it holds one key and its site reads
 * none of it: the attributes are read once for each served document at its package and path, with none of these.
 */
const keySetNodes = (plan: PlanNode): ReadonlyArray<string> =>
	Arr.filter(
		Arr.map([...planNodes(plan)], (n) => n.nodeType),
		(t) => t === "Aggregate" || t === "Unique"
	)

/** The case's tables, quoted. */
const tablesOf = (installed: Installed): Arr.NonEmptyReadonlyArray<string> => {
	const names = namesOf(installed)
	return [names.table(Served), names.table(Node), names.table(Attribute)]
}

/**
 * The statements storing nodes `from` to `to` of every document, the sitting's and the others', each node with its
 * attributes; the sitting's served documents where `first`. The sitting's documents are paths 1 to `documents`, the
 * others' past them.
 */
const stored = (
	installed: Installed,
	c: PrefixCase,
	from: number,
	to: number,
	first: boolean
): ReadonlyArray<string> => {
	const names = namesOf(installed)
	const documents = `generate_series(1, ${String(c.documents + c.others)}) AS d(p)`
	const nodes = `generate_series(${String(from)}, ${String(to)}) AS n(s)`
	const attributes = `generate_series(0, ${String(c.attributes - 1)}) AS a(q)`
	return [
		...(first
			? [
					`INSERT INTO ${names.table(Served)} (sitting, package, path) SELECT ${String(sitting)}, ${String(pkg)}, p FROM generate_series(1, ${String(c.documents)}) AS d(p)`
				]
			: []),
		`INSERT INTO ${names.table(Node)} (package, path, start, kind) SELECT ${String(pkg)}, p, s, s % 5 FROM ${documents}, ${nodes}`,
		`INSERT INTO ${names.table(Attribute)} (package, path, start, predecessor, value) SELECT ${String(pkg)}, p, s, q, s * 10 + q FROM ${documents}, ${nodes}, ${attributes}`
	]
}

/**
 * One case in its one transaction, which the case's end rolls back: the documents stored with their nodes and the
 * nodes' attributes, its tables stood in the case's pg_class state, the read of the sitting's content run under its
 * carried advice once the plan laws hold over it (test/support/advice.ts servedRun), and again under no advice
 * (unadvisedRun), as a database without pg_plan_advice runs it; then `more` nodes stored in every document, stood again,
 * and the read run again. Each time the read descends the attributes' indexes at most once for each served document,
 * however many nodes each holds: the nodes the read holds of a document are every node of it, so the document's
 * attributes are one range of the attributes' key, read once, the nodes joined in, where read at each node's key it
 * descends once for each node. In one region it seeks the attributes at the package and path it seeks the nodes at,
 * the served document's, which its restriction holds (`unsought`), and not at its key set's columns, which hold the
 * same values one key at a time (lower/shapes/region siteEqualities), and holds no key set of them (`keySetNodes`).
 */
export const runPrefixRange = (
	installed: Installed,
	connection: CaseConnection,
	c: PrefixCase,
	k: Case<PrefixFeature>
) =>
	Effect.gen(function* () {
		const session = caseTransaction(connection)
		const storing = (first: number, units: number): StateLoad => ({
			tables: tablesOf(installed),
			units,
			load: (from, to) =>
				Effect.forEach(
					stored(installed, c, first + from - 1, first + to - 1, first === 1 && from === 1),
					(sql) => connection.query(sql, []),
					{ discard: true }
				)
		})
		yield* standIn(session, storing(1, c.nodes), c.state)
		const read = yield* servedRead(
			installed,
			fullWorldRole(installed, Content, []),
			readOf(c.form),
			"the read of the sitting's content"
		)
		const attribute = planned(installed, Attribute)
		const node = planned(installed, Node)
		/** The read's plan under its advice, and under none (`unadvisedRun`): its shape alone holds each bound. */
		const plans = Effect.zipWith(
			servedRun(session, read, { sitting }),
			unadvisedRun(session, read, { sitting }),
			(advised, unadvised) => [
				["under its advice", advised] as const,
				["under no advice", unadvised] as const
			]
		)
		const bounded = (nodes: number) =>
			Effect.map(plans, (runs) =>
				Arr.forEach(runs, ([under, plan]) => {
					const made = relationDescents(plan, attribute)
					assert.ok(
						made <= c.documents,
						`${Formatter.format(c)}: the read of the sitting's content beside ${String(nodes)} nodes a document, ${under}, descends the attributes' indexes ${String(made)} times, past its bound ${String(c.documents)} (once a served document)\n${read.statement.sql}`
					)
					const sets = c.form === "in one region" ? keySetNodes(plan) : []
					assert.ok(
						sets.length === 0,
						`${Formatter.format(c)}: in one region beside ${String(nodes)} nodes a document, ${under}, the read holds ${Arr.join(sets, ", ")}, a key set of a prefix the served document fixes\n${read.statement.sql}`
					)
					const strays = c.form === "in one region" ? unsought(plan, attribute, node) : []
					assert.ok(
						strays.length === 0,
						`${Formatter.format(c)}: in one region beside ${String(nodes)} nodes a document, ${under}, the read seeks the attributes at ${Arr.join(strays, " and ")}, past the served document's package and path its restriction holds and seeks the nodes at\n${read.statement.sql}`
					)
				})
			)
		yield* bounded(c.nodes)
		yield* standIn(session, storing(c.nodes + 1, c.more), c.state)
		yield* bounded(c.nodes + c.more)
		k.note(c.form)
		k.note(c.documents === 1 ? "one document" : "several documents")
		k.note(`its tables ${c.state}`)
	})
