/** What walk-gate.test.ts reads: the schema, its template, the space, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option, String as Str } from "effect"
import { type PlanNode, planNodes, scannedRows } from "#bench/harness/explain.ts"
import type { BenchSession } from "#bench/harness/session.ts"
import { outline } from "#bench/query/support/plans.ts"
import { Logic } from "#compiler/public/compute.ts"
import { closedId, int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { closed, relation, schema } from "#compiler/public/schema.ts"
import { answered, paged } from "#compiler/public/workload.ts"
import { runWindow } from "#test/pg/lower-shapes/page-keys.fixtures.ts"
import {
	caseTransaction,
	fullWorldRole,
	type PgClassState,
	pgClassStates,
	servedPageRead,
	servedRead,
	standIn,
	type StateLoad,
	unadvisedExplain,
	unadvisedRun
} from "#test/support/advice.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { fullWorldTemplate } from "#test/support/installed.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import type { RolledBack } from "#test/support/substrate/substrate.ts"
import { paramInputText } from "#test/support/wire.ts"

/** The kinds of key: a closed code, which identifies no key's rows. */
const Kind = closed.ordered("Kind", ["item", "test"])

/** Each key of a kind and the instant it was created at (Timeback's LiveEntry, the page's order its own). */
const Entry = relation("Entry", { id: int4, kind: closedId(Kind), created: int4, updated: int4 }, [
	"id",
	"kind"
])

/**
 * Each key's value at a path, one a path (Timeback's MetadataString): an equality of a path's value is one range of an
 * index led by the kind, the path and the value, which the read may be driven by.
 */
const Fact = relation("Fact", { id: int4, kind: closedId(Kind), path: int4, value: int4 }, [
	"id",
	"kind",
	"path"
])

const Stored = schema("WalkGate", [Kind, Entry, Fact], [])

const kind = param("kind", closedId(Kind))
const path = param("path", int4)
const value = param("value", int4)
const otherPath = param("otherPath", int4)
const otherValue = param("otherValue", int4)

/**
 * The keys of the kind whose value at `path` is `value` and at `otherPath` is `otherValue`, with their instants:
 * MasteryTrack's D-S3 (`metadata.subject='Language' AND grade='5'`) as qti-pie's filterMetadata* reads it, driven by
 * its first equality's range, its second tested at each key.
 */
const matching = query(Stored).rule((r) => {
	const f = v(Fact, "driver")
	const e = v(Entry, "entry")
	return r
		.match(Fact, { id: f.id, kind, path, value })
		.match(Entry, { created: e.created, id: f.id, kind })
		.where(r.exists(Fact, { id: f.id, kind, path: otherPath, value: otherValue }))
		.find({ created: e.created, id: f.id })
})

/** The keys newest first, ties by id: a page in the walk's order, Entry's (kind, created, id). */
const walkGatePage = matching.orderBy(["created", "desc"], ["id", "asc"])

/** How many keys the filter keeps (filterMetadataCountOf): the driven set's size, no order read. */
const walkGateCount = query(Stored).rule((r) => {
	const listed = matching.bind({ kind, otherPath, otherValue, path, value })
	const { created, id } = v(listed, "counted")
	return r.match(listed, { created, id }).find({ found: r.count() })
})

const from = param("from", int4)
const before = param("before", int4)

/**
 * The keys of the kind updated within [from, before), with their instants: qti-pie's filterUpdatedIn* (c9), one range of
 * an index led by the kind and the instant, beside a walk of the keys in identifier order.
 */
const updatedIn = query(Stored).rule((r) => {
	const e = v(Entry, "updated")
	return r
		.match(Entry, { id: e.id, kind, updated: e.updated })
		.where(Logic.and([Logic.ge(e.updated, from), Logic.lt(e.updated, before)]))
		.find({ id: e.id, updated: e.updated })
})

/** The keys in identifier order: a page in the walk's order, Entry's (kind, id). */
const walkGateRangePage = updatedIn.orderBy(["id", "asc"])

/** How many keys the range holds (filterUpdatedInCountOf): the range's size, no order read. */
const walkGateRangeCount = query(Stored).rule((r) => {
	const listed = updatedIn.bind({ before, from, kind })
	const { id, updated } = v(listed, "counted")
	return r.match(listed, { id, updated }).find({ found: r.count() })
})

/** The schema installed through its first migration as `grizzle generate` drafts and serves it. */
export const walkGateTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "walk gate",
	fixture: Stored,
	programs: {
		walkGatePage: answered(paged(walkGatePage)),
		walkGateCount: answered(walkGateCount),
		walkGateRangePage: answered(paged(walkGateRangePage)),
		walkGateRangeCount: answered(walkGateRangeCount)
	},
	contexts: [],
	label: "walk_gate",
	ambient: ordinarySession
})

/**
 * How many of the keys the filter keeps: `dense`, every second key (MasteryTrack's subject=Math, 12% of the items),
 * which the walk's first rows fill a window from; `sparse`, one key in two hundred (D-S3's Language and grade 5, 0.08%),
 * far under one in B, which the walk does not.
 */
type Share = "dense" | "sparse"

/**
 * What drives the page beside its walk: two equalities of facts at the walk's key, newest first (D-S3); or a range of the
 * walk's own instant, in identifier order (c9's filterUpdatedIn*).
 */
type Filter = "equalities" | "range"

/** A case: the filter, its share, the pg_class state, and the window's position in the filter's keys. */
interface Gated {
	readonly filter: Filter
	readonly share: Share
	readonly state: PgClassState
	readonly position: number
}

/** The positions a window is read at: the first, and one past most of the sparse filter's keys (MasteryTrack's deep pages). */
const positions = [0, 6] as const

export const gatedGen: Gen<Gated> = (s) => ({
	filter: s.draw(element<Filter>(["equalities", "range"])),
	share: s.draw(element<Share>(["dense", "sparse"])),
	state: s.draw(element<PgClassState>(pgClassStates)),
	position: s.draw(element(positions))
})

export type WalkGateFeature =
	| `${Filter}, ${Share}, with every table ${PgClassState}`
	| "the walk filled the window"
	| "the walk fell short"

/** The keys the store holds: past several leaves of each index, as owner-page.fixtures.ts sizes its keys. */
const keys = 2000

/** The rows a window takes. */
const size = 3

/** The first and the second path, and the values the filter compares them to. */
const subject = 1
const grade = 2
const language = 7
const fifth = 5

/** Key i's value at `subject`: the filter's where i is a multiple of `every`, another else. */
const subjects: Readonly<Record<Share, number>> = { dense: 2, sparse: 40 }

/** Key i's value at `grade`: the filter's where i is a multiple of `every`, another else. */
const grades: Readonly<Record<Share, number>> = { dense: 1, sparse: 5 }

/** Whether key i is one the filter keeps. */
const kept = (c: Gated, i: number): boolean =>
	i % subjects[c.share] === 0 && i % grades[c.share] === 0

/** The range's bounds, and the instant a key the filter keeps is updated at, inside them; every other key's, below. */
const inside = 50
const outside = 10

/**
 * Every key 1 to `keys` of the kind item (code 0), created at its own id, updated inside the range where the filter keeps
 * it; its two facts, as the share sets them.
 */
const loaded = (installed: Installed, session: BenchSession, c: Gated): StateLoad => {
	const names = namesOf(installed)
	const entries = names.table(Entry)
	const facts = names.table(Fact)
	return {
		tables: [entries, facts],
		units: keys,
		load: (from, to) =>
			session
				.values(
					`INSERT INTO ${entries} (id, kind, created, updated) SELECT i, 0, i, CASE WHEN i % ${String(subjects[c.share])} = 0 AND i % ${String(grades[c.share])} = 0 THEN ${String(inside)} ELSE ${String(outside)} END FROM generate_series(${String(from)}, ${String(to)}) AS g(i)`,
					[]
				)
				.pipe(
					Effect.andThen(
						session.values(
							`INSERT INTO ${facts} (id, kind, path, value) SELECT i, 0, ${String(subject)}, CASE WHEN i % ${String(subjects[c.share])} = 0 THEN ${String(language)} ELSE 3 END FROM generate_series(${String(from)}, ${String(to)}) AS g(i) ` +
								`UNION ALL SELECT i, 0, ${String(grade)}, CASE WHEN i % ${String(grades[c.share])} = 0 THEN ${String(fifth)} ELSE 3 END FROM generate_series(${String(from)}, ${String(to)}) AS g(i)`,
							[]
						)
					),
					Effect.asVoid
				)
	}
}

/**
 * Each filter's page and count, its parameters, the walk's order of the keys (newest first, or by id), a window key's
 * text, and the keys its count's driven read holds at most: the first equality's, or the range's.
 */
const reads = {
	equalities: {
		page: walkGatePage,
		count: walkGateCount,
		params: { kind: "item", path: subject, value: language, otherPath: grade, otherValue: fifth },
		walked: (i: number) => keys - i,
		key: (i: number) => `${String(i)}@${String(i)}`,
		driven: (c: Gated, i: number) => i % subjects[c.share] === 0
	},
	range: {
		page: walkGateRangePage,
		count: walkGateRangeCount,
		params: { kind: "item", from: inside, before: inside + 1 },
		walked: (i: number) => i + 1,
		key: (i: number) => String(i),
		driven: kept
	}
} as const

/**
 * The states whose plan is a cost, not a proof: where the planner counts the tables few or knows nothing of them, a key
 * probe of Entry prices any index of its kind as low as its key's (owner-page.fixtures.ts `priced`; the key-led probe's
 * pin is lane PROBE-PIN's), so the count's reads of Entry are bounded where the statistics state the table as it stands.
 */
const priced = (c: Gated): boolean => c.state !== "analyzed" && c.state !== "large"

/** The nodes of `plan`, each with the InitPlans and SubPlans beneath it left out: what the node itself runs. */
const ownNodes = (plan: PlanNode): ReadonlyArray<PlanNode> => [
	plan,
	...Arr.flatMap(plan.children, (p) =>
		Option.exists(p.parentRelationship, (r) => r === "InitPlan" || r === "SubPlan")
			? []
			: ownNodes(p)
	)
]

/** The scans of `table` among `nodes`, a Bitmap Index Scan's rows counted at its heap scan. */
const scansOf = (nodes: ReadonlyArray<PlanNode>, table: string): ReadonlyArray<PlanNode> =>
	Arr.filter(nodes, (n) => Option.contains(n.relation, table) && n.nodeType !== "Bitmap Index Scan")

/** The gate's two arms: the Append under the window's order, its first child the walk's rows, its second D's. */
const armsOf = (plan: PlanNode): readonly [PlanNode, PlanNode] | undefined => {
	const append = Arr.findFirst([...planNodes(plan)], (n) => n.nodeType === "Append")
	if (Option.isNone(append)) {
		return undefined
	}
	const [walked, driven, ...more] = append.value.children
	return walked === undefined || driven === undefined || more.length > 0
		? undefined
		: [walked, driven]
}

/** Whether an arm read a row: some scan it runs itself ran a loop. */
const ran = (arm: PlanNode): boolean =>
	Arr.some(ownNodes(arm), (n) => Str.endsWith("Scan")(n.nodeType) && n.actualLoops > 0)

/**
 * One case in its one transaction, which the case's end rolls back: the keys stored, every table stood in the case's
 * pg_class state, then the page's window at the case's position read as the reader serves it, and the count. The window
 * holds the filter's keys at its position, newest first, and the count their number, in every state. Its plan with no
 * advice in force (an installation whose planAdvice is "absent") is the gate: an Append of the walk's rows and D's; the
 * walk reads at most B of Entry's rows, B = ⌈√(r · N)⌉ (r the window's reach, N Entry's reltuples, none where PostgreSQL
 * never counted it); where the walk holds r rows, D's arm reads no row (its One-Time Filter false, its scans never
 * run), and where it holds fewer, the walk's arm none. Where the statistics state the tables (`priced`), the count reads
 * no more of Entry than the keys its driven read holds, and none of it whole.
 */
export const runWalkGate = (
	installed: Installed,
	clone: RolledBack<unknown>,
	c: Gated,
	k: Case<WalkGateFeature>
) =>
	Effect.gen(function* () {
		const { connection } = clone
		const session = caseTransaction(connection)
		yield* standIn(session, loaded(installed, session, c), c.state)
		const role = fullWorldRole(installed, Stored, [])
		const read = reads[c.filter]
		const page = yield* servedPageRead(installed, role, read.page, "the filter's keys")
		const names = namesOf(installed)
		const codes = names.installation.names.codes
		const params = read.params
		const window = yield* runWindow(
			page.runtime,
			connection,
			params,
			codes,
			{ kind: "at", position: c.position },
			size
		)
		const all = Arr.filter(
			Array.from({ length: keys }, (_, i) => read.walked(i)),
			(i) => kept(c, i)
		)
		const expected = Arr.map(Arr.take(Arr.drop(all, c.position), size), read.key)
		assert.deepEqual(
			Arr.map(window.keys, (key) => Arr.join(Arr.map(key, String), "@")),
			expected,
			`${Formatter.format(c)}: the window holds the filter's keys at its position, in the walk's order`
		)
		const plan = yield* unadvisedExplain(
			session,
			window.sql,
			Arr.map(window.params, paramInputText)
		)
		const shown = `${Formatter.format(c)}\n${window.sql}\n${outline(plan, 0)}`
		const arms = armsOf(plan)
		assert.ok(
			arms !== undefined,
			`the window is gated: an Append of the walk's rows and D's\n${shown}`
		)
		const [walkArm, drivenArm] = arms
		const [counted] = yield* session.values(
			`SELECT GREATEST(reltuples, 0)::float8::text FROM pg_catalog.pg_class WHERE oid = '${names.table(Entry)}'::pg_catalog.regclass`,
			[]
		)
		const reach = c.position + size
		const budget = Math.ceil(Math.sqrt(reach * Number(counted?.[0])))
		const entry = names.tableIdent(Entry)
		/**
		 * The walk: the scan of Entry outside the arms that runs once, the order's walk; D's key probes run once a walked
		 * row, each of a row its conditions may then drop.
		 */
		const walked = Arr.reduce(
			Arr.filter(
				scansOf(
					Arr.filter(
						[...planNodes(plan)],
						(n) => !ownNodes(walkArm).includes(n) && !ownNodes(drivenArm).includes(n)
					),
					entry
				),
				(n) => n.actualLoops <= 1
			),
			0,
			(most, n) => Math.max(most, scannedRows(n))
		)
		assert.ok(
			walked <= budget,
			`the walk reads at most B = ${String(budget)} of Entry's rows, not ${String(walked)}\n${shown}`
		)
		/** Whether the walk's first B keys, in its order, hold the window's reach of the filter's. */
		const filled =
			Arr.filter(
				Array.from({ length: Math.min(budget, keys) }, (_, i) => read.walked(i)),
				(i) => kept(c, i)
			).length >= reach
		assert.ok(
			ran(walkArm) === filled && ran(drivenArm) === !filled,
			`exactly one arm reads rows: the walk's where its first ${String(budget)} rows hold ${String(reach)} of the filter's, D's else\n${shown}`
		)
		k.note(filled ? "the walk filled the window" : "the walk fell short")
		const count = yield* servedRead(installed, role, read.count, "the filter's count")
		const counting = yield* unadvisedRun(session, count, params)
		const entries = scansOf([...planNodes(counting)], entry)
		const ranged = Arr.filter(
			Array.from({ length: keys }, (_, i) => i + 1),
			(i) => read.driven(c, i)
		).length
		assert.ok(
			priced(c) ||
				(Arr.every(entries, (n) => n.nodeType !== "Seq Scan") &&
					Arr.reduce(entries, 0, (sum, n) => sum + scannedRows(n)) <= ranged),
			`${Formatter.format(c)}: the count reads Entry at its driven read's ${String(ranged)} keys alone, never its walk\n${count.statement.sql}\n${outline(counting, 0)}`
		)
		k.note(`${c.filter}, ${c.share}, with every table ${c.state}`)
	})
