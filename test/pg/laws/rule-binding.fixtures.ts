/** What the property of rule-binding.test.ts reads: its schemas and templates, its space, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { planNodes, rowsTouched } from "#bench/harness/explain.ts"
import { identifierOf } from "#compiler/core/identity.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	contained,
	derived,
	key,
	mutable,
	on,
	relation,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { type Installed, seededTemplate } from "#test/support/install-migrate.ts"
import { judgeStatementsOf, judgeRun } from "#test/support/judge.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import type { PgConnection } from "#test/support/pg.ts"
import { storedSeed } from "#test/support/stored.ts"
import type { SubstrateTemplate } from "#test/support/substrate/substrate.ts"

/**
 * A package's documents as edullm's qti stores them: each node of a document keyed by its package, its path and its
 * start, its parent's start beside it (qti.node); a reference at a node, naming a resource of its document by its ref
 * (qti.dependency); and a resource's name at its node, distinct in its package (qti.resource_id, "DocumentId key").
 */
/** Node's key: its package, path and start, in its judgment's order (`bindingSchema`). */
type NodeKey = readonly ["pkg" | "path", "pkg" | "path", "start"]

const nodeOf = (key: NodeKey) =>
	relation("Node", { pkg: int4, path: int4, start: int4, parent: int4 }, key)

/** The node every write names: one name and one heading in either judgment. */
const NodeTable = nodeOf(["pkg", "path", "start"])

const Ref = relation("Ref", { pkg: int4, path: int4, start: int4, ref: int4 }, [
	"pkg",
	"path",
	"start"
])

const Named = relation("Named", { pkg: int4, path: int4, start: int4, name: int4 }, [
	"pkg",
	"path",
	"start"
])

/** How a rule's judge reads what a transaction wrote: by probes over its rows, or whole over the units they hold. */
const judgings = ["probed", "whole"] as const
type Judged = (typeof judgings)[number]

/**
 * The rules each judgment holds, the relations immutable where it judges whole, each document a unit of (pkg, path),
 * and mutable where it probes, Ref and Named in the unit of their package and Node, keyed by its path first, in the
 * unit of its path, so no rule binds one unit key across Node and the others:
 *
 * - Resolved: every reference names a resource of its document, qti's "Dependency target" over DependencyResolved: a
 *   containment of Ref into a derived join of Ref, its node and the resource its ref names, which a probe of Ref's rows
 *   and the whole rule's read of a document both read under a negation, at a reference's (pkg, path, start);
 * - Placed: every resource's parent is a node of its document, a containment of a derived join of Named and its node
 *   into Node, which the whole rule's read of a document joins within it, as "Document lang" joins XmlLang and the
 *   categories naming a document.
 */
const bindingSchema = (judged: Judged) => {
	const name = judged === "probed" ? "ProbedBinding" : "WholeBinding"
	const Node = nodeOf(judged === "probed" ? ["path", "pkg", "start"] : ["pkg", "path", "start"])
	const Base =
		judged === "probed"
			? schema(
					name,
					[Node, Ref, Named],
					[
						key(on(Named, "pkg", "name")),
						mutable(Node),
						mutable(Ref),
						mutable(Named),
						unit("Package", { pkg: int4 }, "keyed"),
						unit("Path", { path: int4 }, "keyed")
					]
				)
			: schema(
					name,
					[Node, Ref, Named],
					[key(on(Named, "pkg", "name")), unit.sealed("Package", { pkg: int4 }, "keyed")]
				)
	const Resolved = derived(
		"Resolved",
		query(Base).rule((r) => {
			const { pkg, path, ref, start } = v(Ref, "ref")
			const { parent: resource } = v(Node, "node")
			const { start: target } = v(Named, "target")
			return r
				.match(Ref, { pkg, path, ref, start })
				.match(Node, { pkg, parent: resource, path, start })
				.match(Named, { name: ref, pkg, path, start: target })
				.find({ pkg, path, resource, start, target })
		})
	)
	const Placed = derived(
		"Placed",
		query(Base).rule((r) => {
			const { pkg, path, start } = v(Named, "named")
			const { parent } = v(Node, "node")
			return r
				.match(Named, { pkg, path, start })
				.match(Node, { pkg, parent, path, start })
				.find({ pkg, path, start, parent })
		})
	)
	return schema.extend(
		[Base],
		`${name}_1`,
		[Resolved, Placed],
		[
			contained(on(Ref, "pkg", "path", "start"), on(Resolved, "pkg", "path", "start")),
			contained(on(Placed, "pkg", "path", "parent"), on(Node, "pkg", "path", "start"))
		]
	)
}

/** The nodes a document holds, each size twice the one before. */
const sizes = [64, 128, 256] as const
type Size = (typeof sizes)[number]

/**
 * The documents stored beside the written ones, in a package of their own, each as large as a written one: tables of
 * thousands of rows, which PostgreSQL reads at a key by an index, where it scans a table of a page or two at every
 * lookup, its scan priced below the index's.
 */
const stored = 40

/**
 * The nodes of a document a reference stands at, every `referenceEvery`th: so Ref holds 1,240 stored rows at 64 nodes
 * a document, past a page or two, as Node and Named do. At each eighth node it held 280 on two pages, which, analyzed,
 * PostgreSQL read whole for each of a document's 7 references, 2,325 rows past the bound's 1,876, the population the
 * bound excludes, on a clone of its own as on any (INDEX-P4, 2026-11-27): the runs before had passed it only on clones
 * whose earlier cases' dead rows had grown Ref past the index's price.
 *
 * @formatConstant every second node
 */
const referenceEvery = 2

/**
 * The schema judged as `judged`, installed, and `stored` documents of `nodes` nodes of package 2 committed through the
 * captures once per member, judged at their COMMIT (stored.ts storedSeed): the template a case of that judgment and
 * size writes beside.
 */
const templateOf = (judged: Judged, nodes: Size): SubstrateTemplate<Installed> =>
	seededTemplate({
		declaredIn: import.meta,
		name: `${judged} binding ${nodes}`,
		schema: bindingSchema(judged),
		options: {
			ambient: ordinarySession,
			extensions: [],
			label: `${judged}_binding`,
			compile: fixtureInstallation
		},
		seed: storedSeed((installed) => documentRows(installed, 2, stored, nodes))
	})

export const bindingTemplates: {
	readonly [J in Judged as `${J} ${Size}`]: SubstrateTemplate<Installed>
} = {
	"whole 64": templateOf("whole", 64),
	"whole 128": templateOf("whole", 128),
	"whole 256": templateOf("whole", 256),
	"probed 64": templateOf("probed", 64),
	"probed 128": templateOf("probed", 128),
	"probed 256": templateOf("probed", 256)
}

/**
 * A case: how its rules are judged, its documents and each one's nodes, and the statistics PostgreSQL holds when the
 * judge's statements are planned: none, as in tables filled in the transaction that publishes into them, or the
 * written rows analyzed.
 */
interface Binding {
	readonly judged: Judged
	readonly documents: 1 | 3
	readonly nodes: (typeof sizes)[number]
	readonly statistics: "none" | "analyzed"
}

export const bindingGen: Gen<Binding> = (s) => ({
	judged: s.draw(element(judgings)),
	documents: s.draw(element([1, 3] as const)),
	nodes: s.draw(element(sizes)),
	statistics: s.draw(element(["none", "analyzed"] as const))
})

export type BindingFeature =
	| "a probed rule's negated join"
	| "a whole rule's negated join"
	| "a whole rule's join within a unit"
	| "planned with no statistics"
	| "planned analyzed"

/**
 * The rows of documents 1 to `documents` of package `pkg`, each of `nodes` nodes: its root at 0 and every other node its
 * child; a resource named at every node but the root, its name its path's and its start's, so distinct in the package;
 * and a reference at each `referenceEvery`th node, naming the resource of the next node in its document. Every rule
 * holds of them.
 */
const documentRows = (
	installed: Installed,
	pkg: number,
	documents: number,
	nodes: number
): ReadonlyArray<string> => {
	const names = namesOf(installed)
	const docs = `generate_series(1, ${documents}) AS d(path)`
	const starts = `generate_series(1, ${nodes - 1}) AS s(start)`
	return [
		`INSERT INTO ${names.table(NodeTable)} (pkg, path, start, parent) SELECT ${pkg}, path, 0, 0 FROM ${docs}`,
		`INSERT INTO ${names.table(NodeTable)} (pkg, path, start, parent) SELECT ${pkg}, path, start, 0 FROM ${docs}, ${starts}`,
		`INSERT INTO ${names.table(Named)} (pkg, path, start, name) SELECT ${pkg}, path, start, path * 1000000 + start FROM ${docs}, ${starts}`,
		`INSERT INTO ${names.table(Ref)} (pkg, path, start, ref) SELECT ${pkg}, path, start, path * 1000000 + start % ${nodes - 1} + 1 FROM ${docs}, ${starts} WHERE start % ${referenceEvery} = 0`
	]
}

/** The rows a case writes through the captures: its documents' nodes, resources and references. */
const writtenRows = (b: Binding): number =>
	b.documents * (2 * b.nodes - 1 + Math.floor((b.nodes - 1) / referenceEvery))

/**
 * One case in its one transaction over a clone of its judgment's and size's template (bindingTemplates), which the
 * case's end rolls back: the case's documents of package 1 written through the captures beside the template's `stored`
 * committed ones of package 2, and ANALYZE where the case draws it; then every statement the judge runs of either rule, explained with
 * ANALYZE as PL/pgSQL plans it over the deltas that hold the rows (test/support/judge.ts judgeRun), and the judge
 * run, which accepts them. Each
 * reads every relation a join of it reads by the columns the rows before it bound, a lookup a row of what the
 * transaction wrote: its rows touched, every row each node of its plan handled over all of its loops, at most its plan's
 * nodes times the rows written, whatever PostgreSQL estimates. A join read under its correlation alone, Resolved's
 * negated Node and Named at (pkg, path) or Placed's Named and Node within a document, is a product PostgreSQL filters
 * after: each reference reads its document's nodes and resources again, and each resource its document's nodes, past
 * the bound once a document holds more nodes than the plan has nodes.
 */
export const runBinding = (
	installed: Installed,
	connection: PgConnection,
	b: Binding,
	c: Case<BindingFeature>
) =>
	Effect.gen(function* () {
		const names = namesOf(installed)
		const tables = Arr.map([NodeTable, Ref, Named], (t) => names.table(t))
		const statistics = b.statistics === "analyzed" ? Arr.map(tables, (t) => `ANALYZE ${t}`) : []
		for (const sql of [...documentRows(installed, 1, b.documents, b.nodes), ...statistics]) {
			yield* connection.query(sql, [])
		}
		assert.ok(
			Arr.every(
				installed.installation.laws.rules,
				(r) => (r.rule.kind === "whole") === (b.judged === "whole")
			),
			`every rule of the ${b.judged} judgment ${b.judged === "whole" ? "judged whole" : "probed"}`
		)
		const rows = writtenRows(b)
		const statements = judgeStatementsOf(installed.installation)
		const judged = yield* judgeRun(
			(sql, params) => connection.queryValues(sql, params),
			installed.installation,
			statements
		)
		for (const rule of installed.installation.laws.rules) {
			const identity = identifierOf(rule.named)
			const read = Arr.filter(statements, (s) => s.kind === "rule" && s.rule === identity)
			assert.ok(read.length > 0, `the judge tests ${identity}`)
			const ran = Arr.filter(
				judged,
				(p) =>
					(p.statement.kind === "rule" || p.statement.kind === "guard") &&
					p.statement.rule === identity
			)
			assert.ok(ran.length > 0, `the judge runs a statement of ${identity} over the rows written`)
			for (const { plan } of ran) {
				const nodes = Arr.fromIterable(planNodes(plan)).length
				const touched = rowsTouched(plan)
				assert.ok(
					touched <= nodes * rows,
					`${Formatter.format(b)}: ${identity}'s statement touches ${touched} rows, past its ${nodes} nodes times the ${rows} rows the transaction wrote`
				)
			}
		}
		yield* connection.query("SET CONSTRAINTS ALL IMMEDIATE", [])
		c.note(b.statistics === "none" ? "planned with no statistics" : "planned analyzed")
		if (b.judged === "probed") {
			c.note("a probed rule's negated join")
		} else {
			c.note("a whole rule's negated join")
			c.note("a whole rule's join within a unit")
		}
	})
