/** What walk-gate.test.ts reads: the schema, its template, the space, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option, Result, String as Str } from "effect"
import { memberExplains } from "#adapter/db/handles.ts"
import type { ExecutedPlan } from "#adapter/types/db.ts"
import { type PlanNode, planNodes, scannedRows } from "#bench/harness/explain.ts"
import type { BenchSession } from "#bench/harness/session.ts"
import { outline } from "#bench/query/support/plans.ts"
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
import { member, withServedDb } from "#test/support/served-db.ts"
import type { RolledBack } from "#test/support/substrate/substrate.ts"
import { paramInputText } from "#test/support/wire.ts"

/** The kinds of key: a closed code, which identifies no key's rows. */
const Kind = closed.ordered("Kind", ["item", "test"])

/** Each key of a kind and the instant it was created at (Timeback's LiveEntry, the page's order its own). */
const Entry = relation("Entry", { id: int4, kind: closedId(Kind), created: int4 }, ["id", "kind"])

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

/** The programs the template serves: the page, its count. */
const walkGatePrograms = {
	walkGatePage: answered(paged(walkGatePage)),
	walkGateCount: answered(walkGateCount)
}

/** The schema installed through its first migration as `grizzle generate` drafts and serves it. */
export const walkGateTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "walk gate",
	fixture: Stored,
	programs: walkGatePrograms,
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

/** A case: the share, the pg_class state, and the window's position in the filter's keys. */
interface Gated {
	readonly share: Share
	readonly state: PgClassState
	readonly position: number
}

/** The positions a window is read at: the first, and one past most of the sparse filter's keys (MasteryTrack's deep pages). */
const positions = [0, 6] as const

export const gatedGen: Gen<Gated> = (s) => ({
	share: s.draw(element<Share>(["dense", "sparse"])),
	state: s.draw(element<PgClassState>(pgClassStates)),
	position: s.draw(element(positions))
})

export type WalkGateFeature =
	| `${Share} with every table ${PgClassState}`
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

/** Every key 1 to `keys` of the kind item (code 0), created at its own id; its two facts, as the share sets them. */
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
					`INSERT INTO ${entries} (id, kind, created) SELECT i, 0, i FROM generate_series(${String(from)}, ${String(to)}) AS g(i)`,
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
 * run), and where it holds fewer, the walk's arm none. The count reads no more of Entry than the keys the first
 * equality's range holds, and none of it whole.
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
		const page = yield* servedPageRead(installed, role, walkGatePage, "the filter's keys")
		const names = namesOf(installed)
		const codes = names.installation.names.codes
		const params = {
			kind: "item",
			path: subject,
			value: language,
			otherPath: grade,
			otherValue: fifth
		}
		const window = yield* runWindow(
			page.runtime,
			connection,
			params,
			codes,
			{ kind: "at", position: c.position },
			size
		)
		const all = Arr.filter(
			Array.from({ length: keys }, (_, i) => keys - i),
			(i) => kept(c, i)
		)
		const expected = Arr.map(
			Arr.take(Arr.drop(all, c.position), size),
			(i) => `${String(i)}@${String(i)}`
		)
		assert.deepEqual(
			Arr.map(window.keys, (key) => Arr.join(Arr.map(key, String), "@")),
			expected,
			`${Formatter.format(c)}: the window holds the filter's keys at its position, newest first`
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
		/** The keys the drive holds, h: the first equality's (compile.ts walkBudget's share). */
		const held = Arr.filter(
			Array.from({ length: keys }, (_, i) => i + 1),
			(i) => i % subjects[c.share] === 0
		).length
		/** The lesser of B and a sixteenth of the drive's rows, counted at most 16 · B (compile.ts walkBudget). */
		const sqrtBudget = Math.ceil(Math.sqrt(reach * Number(counted?.[0])))
		const budget = Math.min(sqrtBudget, Math.floor(Math.min(held, 16 * sqrtBudget) / 16))
		const entry = names.tableIdent(Entry)
		/**
		 * The walk: the scans of Entry outside the arms, the order's walk once and D's key probes once a walked row, each
		 * of which reads at most the walk's rows.
		 */
		const walked = Arr.reduce(
			scansOf(
				Arr.filter(
					[...planNodes(plan)],
					(n) => !ownNodes(walkArm).includes(n) && !ownNodes(drivenArm).includes(n)
				),
				entry
			),
			0,
			(most, n) => Math.max(most, scannedRows(n))
		)
		assert.ok(
			walked <= budget,
			`the walk reads at most B = ${String(budget)} of Entry's rows, not ${String(walked)}\n${shown}`
		)
		/** Whether the walk's first B keys, newest first, hold the window's reach of the filter's. */
		const filled =
			Arr.filter(
				Array.from({ length: Math.min(budget, keys) }, (_, i) => keys - i),
				(i) => kept(c, i)
			).length >= reach
		assert.ok(
			ran(walkArm) === filled && ran(drivenArm) === !filled,
			`exactly one arm reads rows: the walk's where its first ${String(budget)} rows hold ${String(reach)} of the filter's, D's else\n${shown}`
		)
		k.note(filled ? "the walk filled the window" : "the walk fell short")
		const count = yield* servedRead(installed, role, walkGateCount, "the filter's count")
		const counting = yield* unadvisedRun(session, count, params)
		const entries = scansOf([...planNodes(counting)], entry)
		const ranged = held
		assert.ok(
			Arr.every(entries, (n) => n.nodeType !== "Seq Scan") &&
				Arr.reduce(entries, 0, (sum, n) => sum + scannedRows(n)) <= ranged,
			`${Formatter.format(c)}: the count reads Entry at the first equality's ${String(ranged)} keys alone, never its walk\n${count.statement.sql}\n${outline(counting, 0)}`
		)
		k.note(`${c.share} with every table ${c.state}`)
	})

/** Every node of an executed plan, itself first. */
const executedNodes = (plan: ExecutedPlan): ReadonlyArray<ExecutedPlan> => [
	plan,
	...Arr.flatMap(plan.children, executedNodes)
]

/**
 * The gated page served and explained as a member's explainAnalyze runs it (adapter/db/handles.ts memberExplains): its
 * window's statement is decoded node by node against the login's served tables, which name pg_class, the catalog row
 * the walk's budget reads (adapter/served/project.ts catalogTablesOf), so the explain names that read like every other
 * and refuses none of it.
 */
export const runGatedExplain = (installed: Installed) =>
	withServedDb(installed, fullWorldRole(installed, Stored, []), {}, ({ ctx, loadWithTables }) =>
		Effect.gen(function* () {
			const loaded = yield* loadWithTables(walkGatePrograms)
			const explains = memberExplains(ctx, loaded.tables, member(loaded.members, "walkGatePage"))
			if (explains.kind !== "read") {
				return assert.fail("the page explains as a read")
			}
			const ran = yield* Effect.result(
				explains.explainAnalyze({
					params: {
						kind: "item",
						path: subject,
						value: language,
						otherPath: grade,
						otherValue: fifth
					},
					facts: {},
					window: { anchor: { kind: "start" }, size }
				})
			)
			const plan = Result.isSuccess(ran)
				? ran.success.plan
				: assert.fail(`the gated page's explainAnalyze decodes: ${Formatter.format(ran.failure)}`)
			assert.ok(
				Arr.some(
					executedNodes(plan),
					(n) => (n.on.kind === "relation" || n.on.kind === "index") && n.on.relation === "pg_class"
				),
				"the gated page's explain names its read of pg_class"
			)
		})
	)
