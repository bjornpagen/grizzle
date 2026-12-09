/** What take-probe.test.ts reads: its schema, its reads and one case's run. */

import { assert, defined } from "@bjornpagen/testing/assert"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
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

/**
 * Each parent's children, keyed by their parent and their id, each with a score, so an attachment's take of them is
 * read at each parent key (lower/optimize/cte-policy attachmentRead `perKey`); a read names its parents' ids.
 */
const Child = relation("Child", { parent: i, id: i, score: i }, ["parent", "id"])
/**
 * Each parent's children again, keyed by their id alone, each with a score: no declared-key prefix binds a take of them
 * at their parent, so an attachment reads it beside its parent keys (attachmentRead `take`).
 */
const Entry = relation("Entry", { parent: i, id: i, score: i }, ["id"])
const Probes = schema("TakeProbe", [Child, Entry], [])

/** A take's k: one, or a few. */
type TakeK = 1 | 3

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

/**
 * A relation parameter's parents, each with its k best children of Child attached: each parent carried by one row of
 * the parameter or several, by its copy, so the attachment's parent rows repeat the one parent column its child reads.
 */
const attachedAtKey = (k: TakeK) =>
	query(Probes)
		.rule((r) => {
			const wanted = r.relation("parents", { id: i, copy: i })
			const { id, copy } = v(wanted, "wanted")
			return r.match(wanted, { id, copy }).find({ id, copy })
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

/** attachedAtKey's read, its children those of Entry. */
const attachedBeside = (k: TakeK) =>
	query(Probes)
		.rule((r) => {
			const wanted = r.relation("parents", { id: i, copy: i })
			const { id, copy } = v(wanted, "wanted")
			return r.match(wanted, { id, copy }).find({ id, copy })
		})
		.attach(
			"best",
			(head) =>
				query(Probes)
					.rule((r) => {
						const { id, score } = v(Entry, "entry")
						return r.match(Entry, { parent: head.id, id, score }).find({ id, score })
					})
					.orderBy(["score", "desc"], ["id", "asc"])
					.take(k),
			"array"
		)

/**
 * Each parent stored, its children of Child counted, with its k scores most of its entries in Entry hold, ties broken
 * by score: a take of a fold attached to a fold's heads, its parent keys each a group of Child, unique by the fold's
 * key, so the keys are read as they are. The take's rows carry its parent column, which its LATERAL query fixes at the
 * parent key, so the attachment's equality of the two restates that fix and is stated nowhere (sql/bind.ts
 * restatesFix), as the README's topModels' is: no condition of its level reads both the keys and the take.
 */
const foldedHeads = (k: TakeK) =>
	query(Probes)
		.rule((r) => {
			const { parent, id } = v(Child, "child")
			return r.match(Child, { parent, id }).find({ parent, children: r.count() })
		})
		.attach(
			"scores",
			(head) =>
				query(Probes)
					.rule((r) => {
						const { id, score } = v(Entry, "entry")
						return r
							.match(Entry, { parent: head.parent, id, score })
							.find({ score, entries: r.count() })
					})
					.orderBy(["entries", "desc"], ["score", "asc"])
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

/**
 * How a read reaches its take: as an attachment's child, at each parent key (of Child) or beside its parent keys (of
 * Entry), or bound to a relation parameter's facts (of Child).
 */
type Form =
	| "an attachment's child at each parent key"
	| "an attachment's child beside its parent keys"
	| "bound to a relation parameter's facts"

const forms = [
	"an attachment's child at each parent key",
	"an attachment's child beside its parent keys",
	"bound to a relation parameter's facts"
] as const satisfies ReadonlyArray<Form>

const reads = {
	keyed1: attachedAtKey(1),
	keyed3: attachedAtKey(3),
	beside1: attachedBeside(1),
	beside3: attachedBeside(3),
	heads1: foldedHeads(1),
	heads3: foldedHeads(3),
	bound1: bound(1),
	bound3: bound(3)
} as const

/** Each form's reads at each k, and the relation its take reads. */
const formReads = {
	"an attachment's child at each parent key": { 1: reads.keyed1, 3: reads.keyed3, of: Child },
	"an attachment's child beside its parent keys": { 1: reads.beside1, 3: reads.beside3, of: Entry },
	"bound to a relation parameter's facts": { 1: reads.bound1, 3: reads.bound3, of: Child }
} as const satisfies Record<Form, unknown>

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
 * What every case stores and reads: the take's k; `parents` parents read, each with `children` children in each
 * relation, more than k, so a probe that read a parent's every child would read more than its k; and the pg_class state
 * both tables stand in (test/support/advice.ts PgClassState).
 */
interface StoredCase {
	readonly k: TakeK
	readonly parents: number
	readonly children: number
	readonly state: PgClassState
}

/**
 * A probe's case: what it stores and reads, beside `others` parents no read reaches; the rows of the relation parameter
 * carrying each parent read (`copies`), one to four, so a take read per row rather than once a parent would read each
 * parent's children as many times; and the read's form. The parents number more than a heap page holds children (a
 * page of 8 kB holds about 185), so each child of a parent stands on a page of its own, and a row read is a page read.
 */
interface ProbeCase extends StoredCase {
	readonly copies: number
	readonly others: number
	readonly form: Form
}

export const storedGen: Gen<StoredCase> = (s) => {
	const k = s.draw(element<TakeK>(takeKs))
	return {
		k,
		parents: s.draw(int(1, 40)),
		children: s.draw(int(k + 2, 24)),
		state: s.draw(element<PgClassState>(pgClassStates))
	}
}

export const probeGen: Gen<ProbeCase> = (s) => ({
	...s.draw(storedGen),
	copies: s.draw(int(1, 4)),
	others: s.draw(int(300, 600)),
	form: s.draw(element<Form>(forms))
})

/** What a case reaches, whatever its read. */
export type StoredFeature =
	| "k = 1"
	| "k = 3"
	| "one parent"
	| "several parents"
	| `with every table ${PgClassState}`

export type ProbeFeature = Form | StoredFeature | "each parent carried by several rows"

/**
 * The load of `units` parents (test/support/advice.ts StateLoad), a parent its unit: the children of parents `from` to
 * `to` in each relation, the read ones first, every parent's first child, then every parent's second, so no two
 * children of a parent share a heap page; an Entry child's id its parent's and its place among them, p × 1000 + q, so
 * each is its relation's one.
 */
const stored = (
	connection: PgConnection,
	installed: Installed,
	c: StoredCase,
	units: number
): StateLoad => {
	const tables = [
		{ table: namesOf(installed).table(Child), id: "q" },
		{ table: namesOf(installed).table(Entry), id: "p * 1000 + q" }
	] as const
	return {
		tables: Arr.map(tables, (t) => t.table),
		units,
		load: (from, to) =>
			Effect.forEach(
				tables,
				({ table, id }) =>
					connection.query(
						`INSERT INTO ${table} (parent, id, score) SELECT p, ${id}, (pg_catalog.hashint4(p * 1000 + q) & 1023) ` +
							`FROM generate_series(1, ${String(c.children)}) AS h(q), generate_series(${from}, ${to}) AS g(p) ORDER BY q, p`,
						[]
					),
				{ discard: true }
			)
	}
}

/**
 * A read of a case in its one transaction, which the case's end rolls back: `units` parents' children stored, their
 * tables stood in the case's pg_class state (test/support/advice.ts standIn), the read run at `params` under its
 * carried advice once the plan laws hold over it (test/support/advice.ts servedRun). Its scans of `of` each run n
 * times, once a take's evaluation, a take evaluated once each of the case's n distinct parents however many rows carry
 * it; the read, its plan and those scans.
 */
const runRead = (
	installed: Installed,
	connection: CaseConnection,
	c: StoredCase,
	units: number,
	reading: {
		readonly program: unknown
		readonly params: Readonly<Record<string, unknown>>
		readonly of: typeof Child | typeof Entry
	},
	k: Case<StoredFeature>
) =>
	Effect.gen(function* () {
		yield* standIn(
			{ values: connection.queryValues },
			stored(connection, installed, c, units),
			c.state
		)
		const read = yield* servedRead(
			installed,
			fullWorldRole(installed, Probes, []),
			reading.program,
			"the read of the parents' children"
		)
		const plan = yield* servedRun(caseTransaction(connection), read, reading.params)
		const quoted = namesOf(installed).table(reading.of)
		const table = regex('\\."([^"]+)"$').exec(quoted)?.[1]
		const scans = Iterator.from(planNodes(plan))
			.filter((n) => Option.getOrUndefined(n.relation) === table)
			.toArray()
		const loops = Arr.map(scans, (n) => n.actualLoops)
		assert.ok(
			scans.length > 0 && Arr.every(loops, (l) => l === c.parents),
			`${Formatter.format(c)}: the read's scans of the children ran ${Arr.join(Arr.map(loops, String), ", ")} times each, where its takes are evaluated once each of n = ${String(c.parents)} distinct parents\n${read.statement.sql}\n${outline(plan, 0)}`
		)
		k.note(c.k === 1 ? "k = 1" : "k = 3")
		k.note(c.parents === 1 ? "one parent" : "several parents")
		k.note(`with every table ${c.state}`)
		return { read, plan, scans }
	})

/**
 * The rows of `bound` at the relation parameter's rows `parents`, each beside each of its parent's k best children of
 * Child, by score then id, as PostgreSQL's own take LATERAL to each row reads them: a second implementation, whose
 * rows are text, in the order copy, id, parent, score.
 */
const boundModel = (
	connection: CaseConnection,
	installed: Installed,
	parents: ReadonlyArray<{ readonly id: number; readonly copy: number }>,
	k: TakeK
) =>
	connection.queryValues(
		"SELECT w.copy::text, c.id::text, w.id::text, c.score::text FROM ROWS FROM (pg_catalog.unnest($1::int4[]), pg_catalog.unnest($2::int4[])) AS w(id, copy) " +
			`CROSS JOIN LATERAL (SELECT x.id, x.score FROM ${namesOf(installed).table(Child)} AS x WHERE x.parent = w.id ORDER BY x.score DESC, x.id LIMIT ${String(k)}) AS c`,
		[
			`{${Arr.join(
				Arr.map(parents, (p) => String(p.id)),
				","
			)}}`,
			`{${Arr.join(
				Arr.map(parents, (p) => String(p.copy)),
				","
			)}}`
		]
	)

/**
 * A probe's case read (`runRead`) at the parents read: every other id of the first twice as many as `parents`, each
 * carried by `copies` rows, the parents in turn, so no row's parent is the one of the row before it but in a case of
 * one. The pages its scans of the children read are counted against n × (h + k + 1), n the distinct parents read, h the
 * height of the index the probes descend (test/support/advice.ts heightsOf, read as it stands on the case's clone by
 * the cluster's bootstrap superuser, the one role pageinspect admits, its pages physical, so the case's uncommitted
 * rows' splits count), k the take: each parent's probe descends the index once, its h pages ending at the leaf of its
 * first entry; its k entries, contiguous in the index and fewer than a leaf holds, reach at most one leaf more; and its
 * k rows stand on k heap pages, whatever the relation's size. Each take is read under no Memoize but a rule's of k = 3:
 * an attachment's at each row of its parent keys' set, which holds each once (lower/optimize/cte-policy
 * attachmentRead), and a rule's of at most one row (k = 1), a step of its region's chain by its empty key (cte-policy
 * keyedRegionChain), at the key set of the parents its rows carry (lower/shapes/region keySetOf); a rule's of k = 3,
 * which no key of its own binds there, is read where its region places it, LATERAL once a value of its parent
 * (sql/ast.ts Lateral `perValue`), a Memoize between the rows and their takes. A take bound to the parameter's rows
 * delivers each row beside its parent's k best children (`boundModel`): each parent's take, read once, joined back to
 * every row carrying it.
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
		const reading = formReads[c.form]
		const parents = Array.from({ length: c.parents * c.copies }, (_, n) => ({
			id: 2 * (n % c.parents) + 1,
			copy: Math.floor(n / c.parents)
		}))
		const { read, plan, scans } = yield* runRead(
			installed,
			clone.connection,
			c,
			c.parents + c.others,
			{ program: reading[c.k], params: { parents }, of: reading.of },
			k
		)
		const cached = Iterator.from(planNodes(plan))
			.filter((n) => n.nodeType === "Memoize")
			.toArray()
		assert.ok(
			cached.length === 0 || (c.form === "bound to a relation parameter's facts" && c.k === 3),
			`${Formatter.format(c)}: the read reads its takes through ${String(cached.length)} Memoize nodes, where each is read once a parent\n${read.statement.sql}\n${outline(plan, 0)}`
		)
		if (c.form === "bound to a relation parameter's facts") {
			const delivered = yield* clone.connection.queryValues(
				read.statement.sql,
				read.params({ parents })
			)
			const model = yield* boundModel(clone.connection, installed, parents, c.k)
			const at = Arr.map(["copy", "id", "parent", "score"], (name) =>
				defined(
					Option.getOrUndefined(Arr.findFirstIndex(read.statement.heading, (h) => h.name === name)),
					`the read's column ${name}`
				)
			)
			assertThat(
				Arr.map(delivered, (row) =>
					Arr.join(
						Arr.map(at, (j) => String(row[j])),
						" "
					)
				),
				multisetOf(Arr.map(model, (row) => Arr.join(Arr.map(row, String), " "))),
				`${Formatter.format(c)}: the bound read's rows, each row of the parameter beside its parent's k best children\n${read.statement.sql}`
			)
		}
		const schemaName = parsedSchemaName(installed.declared)
		const indexes = [...new Set(Arr.flatMap(scans, (n) => Option.toArray(n.index)))]
		const heights = yield* superuserClient(
			clone.cluster,
			clone.database,
			"take probe heights"
		).pipe(
			Effect.flatMap((superuser) =>
				heightsOf(
					(sql) => Effect.orDie(superuser.query(sql, [])),
					Arr.map(indexes, (index) => `${quoteIdent(schemaName)}.${quoteIdent(index)}`)
				)
			),
			Effect.scoped
		)
		const height = Arr.reduce([...heights.values()], 0, (most, h) => Math.max(most, h))
		const pages = Arr.reduce(scans, 0, (sum, n) => sum + ownPages(n, plan))
		const bound = c.parents * (height + c.k + 1)
		assert.ok(
			indexes.length > 0 && pages <= bound,
			`${Formatter.format(c)}: the read's scans of the children read ${String(pages)} pages, past n × (h + k + 1) = ${String(c.parents)} × (${String(height)} + ${String(c.k)} + 1) = ${String(bound)}\n${read.statement.sql}\n${outline(plan, 0)}`
		)
		if (c.copies > 1) {
			k.note("each parent carried by several rows")
		}
		k.note(c.form)
	})

/**
 * A fold's case read (`runRead`), foldedHeads' at the case's k over its parents, every one a head and so read, under no
 * Memoize: its child is read once a parent key by construction (lower/shapes/attach pipelinedAttachment `take`), so no
 * cache of PostgreSQL's stands between its keys and their takes.
 */
export const runFoldedTake = (
	installed: Installed,
	connection: CaseConnection,
	c: StoredCase,
	k: Case<StoredFeature>
) =>
	Effect.gen(function* () {
		const { read, plan } = yield* runRead(
			installed,
			connection,
			c,
			c.parents,
			{ program: c.k === 1 ? reads.heads1 : reads.heads3, params: {}, of: Entry },
			k
		)
		const cached = Iterator.from(planNodes(plan))
			.filter((n) => n.nodeType === "Memoize")
			.toArray()
		assert.ok(
			cached.length === 0,
			`${Formatter.format(c)}: the read reads its attachment's child through ${String(cached.length)} Memoize nodes, where its parent keys are each a fold's head, read once\n${read.statement.sql}\n${outline(plan, 0)}`
		)
	})
