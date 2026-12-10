/** What the property of negated-share-pages.test.ts reads: its schema, its sizes and each size's plans. */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Option } from "effect"
import { planNodes, type PlanNode } from "#bench/harness/explain.ts"
import {
	attemptLabel,
	explainedChange,
	installWrites,
	observedChange,
	openFull
} from "#bench/write/support/writes.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4, int8 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { derived, relation, schema, unit } from "#compiler/public/schema.ts"
import { programWrites } from "#test/support/worlds.ts"

const application = { child: int8, at: int8, op: int4 } as const

/** A record's heading: the application and the record's one value (a score, a feedback). */
const record = { ...application, value: int4 } as const

const Demand = relation("Demand", application, ["child", "at", "op"])
const Processed = relation("Processed", { child: int8, at: int8 }, ["child", "at"])
const Evaluation = relation("Evaluation", record, ["child", "at", "op"])
const Feedback = relation("Feedback", record, ["child", "at", "op"])

/**
 * The box's schema, qti-pie's ledger's applications as its evaluator's write reads them: each demand of an operator's
 * application of an attempt, the attempts processed, an evaluation's two records of an application, and the pending
 * applications (qti-pie's PendingApplication), demanded, the attempt not processed, no evaluation, in the level above,
 * named as an installation allocates a level's name (`<name>_1`, test/support/installed.ts renamed). Every relation is
 * keyed by its child first, the unit Learner, as qti-pie's ledger's are: the evaluator reads each application's
 * demands, processing and evaluations at its child, which only the child's unit holds against another call's write of
 * them under READ COMMITTED.
 */
const build = (name: string) => {
	const stored = schema(
		name,
		[Demand, Processed, Evaluation, Feedback],
		[unit("Learner", { child: int8 })]
	)
	const Pending = derived(
		"Pending",
		query(stored).rule((r) => {
			const { child, at, op } = v(Demand, "demand")
			return r
				.match(Demand, { child, at, op })
				.where(r.not(Processed, { child, at }), r.not(Evaluation, { child, at, op }))
				.find({ child, at, op })
		})
	)
	return { level: schema.extend([stored], `${name}_1`, [Pending], []), Pending }
}

/**
 * The demands stored before a write: a small table and one sixteen times larger, both of B-trees of two levels (a root
 * and its leaves: 8,192 keys of 20 bytes fill some fifty leaves of 8 kB), so a probe of one key reads the same pages at
 * each size, where a read of every demand reads sixteen times as many.
 */
const sizes = [512, 8192] as const

type Size = (typeof sizes)[number]

/** Where the call's application stands among the demands: the first, or one inside the table. */
export type Placement = "the first demand" | "a demand inside the table"

export const placementGen: Gen<Placement> = element([
	"the first demand",
	"a demand inside the table"
] as const)

/** The one application the call's rows name, a demand at each size: its child, instant and operator alike. */
const namedAt = (placement: Placement): number => (placement === "the first demand" ? 0 : 300)

/**
 * The call's write: an evaluation and a feedback of each of its rows, its relation parameters `replies` and `feedbacks`
 * (qti-pie's evaluator's call rows), each where the row's application is pending: two members reading the pending
 * applications at the call's own rows.
 */
const writeOf = (built: ReturnType<typeof build>) => {
	const { level, Pending } = built
	const pending = (name: "replies" | "feedbacks") =>
		query(level).rule((r) => {
			const { child, at, op, value } = v(r.relation(name, record), "row")
			return r
				.match(r.relation(name, record), { child, at, op, value })
				.match(Pending, { child, at, op })
				.find({ child, at, op, value })
		})
	return ChangeSet.empty(level)
		.insert(Evaluation, pending("replies"))
		.insert(Feedback, pending("feedbacks"))
}

/** The call's rows: one reply and one feedback, of the application at `at`. */
const paramsOf = (at: number) => {
	const row = { child: BigInt(at), at: BigInt(at), op: at, value: 1 }
	return { replies: [row], feedbacks: [row] }
}

/** The stored demands of a size, none processed or evaluated, written through the Db. */
const seedOf = (built: ReturnType<typeof build>, size: Size) =>
	ChangeSet.empty(built.level).insert(
		Demand,
		Arr.map(indices(size), (i) => ({ child: BigInt(i), at: BigInt(i), op: i }))
	)

/** The scans that read a stored relation through an index by their own index condition. */
const indexScans: ReadonlySet<string> = new Set(["Index Scan", "Index Only Scan"])

/** Whether a scan reads its stored rows by a key: an index scan by an index condition. */
const keyed = (n: PlanNode): boolean => indexScans.has(n.nodeType) && Option.isSome(n.indexCond)

/** What a size's write planned: the pages its statements read of the demands, and each scan of them by no key. */
interface Planned {
	readonly pages: number
	readonly unkeyed: ReadonlyArray<string>
	/** Each scan of the demands: its statement, its node and the pages it read. */
	readonly scans: ReadonlyArray<string>
}

/**
 * A size's write, naming the application at `placement`, on a fresh installation holding that many demands, none
 * processed or evaluated: its statements each
 * run under EXPLAIN (ANALYZE, BUFFERS) in its place (bench/write/support/writes.ts explainedChange), the pages each
 * scan of the demands read, its index's and its heap's, and each scan of them that reads no key.
 */
export const plannedAt = (size: Size, placement: Placement) =>
	Effect.scoped(
		Effect.gen(function* () {
			const declared = build("NegatedSharePages")
			const fx = yield* installWrites(declared.level, "negatedsharepages", {
				programs: {},
				writes: programWrites(declared.level, {
					seed: seedOf(declared, size),
					write: writeOf(declared)
				}),
				logins: () => []
			})
			const built = build(fx.installed.declared)
			const db = yield* openFull(fx, built.level)
			const seeded = yield* (yield* observedChange(db, seedOf(built, size), attemptLabel, {
				kind: "none"
			})).apply({})
			assert.equal(seeded.value._tag, "accepted", "the demands are written")
			const demand = fx.relationName("Demand")
			const plans = yield* explainedChange(db, writeOf(built), paramsOf(namedAt(placement)))
			assert.ok(plans.length > 0, "the write runs a statement")
			const scans = Arr.flatMap(plans, (p, i) =>
				Arr.flatMap([...planNodes(p.plan)], (n) =>
					Option.match(n.relation, {
						onNone: () => [],
						onSome: (table) => (table === demand ? [{ statement: i, node: n }] : [])
					})
				)
			)
			const pagesOf = (n: PlanNode): number => n.buffers.sharedHit + n.buffers.sharedRead
			return {
				scans: Arr.map(
					scans,
					(sc) =>
						`statement ${sc.statement}: ${sc.node.nodeType} of Demand, ${pagesOf(sc.node)} pages`
				),
				pages: Arr.reduce(scans, 0, (sum, sc) => sum + pagesOf(sc.node)),
				unkeyed: Arr.flatMap(scans, (s) =>
					keyed(s.node) ? [] : [`statement ${s.statement}: ${s.node.nodeType} of Demand`]
				)
			} satisfies Planned
		})
	)
