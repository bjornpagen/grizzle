/** What the property of held-union.test.ts reads: its schema, its sizes and each size's plans. */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Option } from "effect"
import { planNodes, scannedRows } from "#bench/harness/explain.ts"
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
import { relation, schema, unit } from "#compiler/public/schema.ts"

const Session = relation("Session", { child: int8, item: int8, stage: int4 }, [
	"child",
	"item",
	"stage"
])
const Snap = relation("Snap", { child: int8, item: int8, stage: int4, at: int4, kind: int4 }, [
	"child",
	"item",
	"stage",
	"at"
])
const Graded = relation("Graded", { child: int8, item: int8, at: int4 }, ["child", "item"])
const Out = relation("Out", { child: int8, item: int8, at: int4 }, ["child", "item"])

/** The box's relations, each keyed by its child first, the unit Learner, as qti-pie's ledger's are. */
const build = (name: string) =>
	schema(name, [Session, Snap, Graded, Out], [unit("Learner", { child: int8 }, "keyed")])

type Schema = ReturnType<typeof build>

const sittingHeading = { child: int8, stage: int4 } as const

/**
 * The call's pending items, a union over the call's sittings: an item session at a sitting with no snapshot, and a
 * snapshot of kind 2 at a sitting not graded; each rule reads the call's rows.
 */
const pendingOf = (s: Schema) =>
	query(s)
		.rule((r) => {
			const rows = r.relation("sittings", sittingHeading)
			const { child, stage } = v(rows, "x")
			const { item } = v(Session, "session")
			return r
				.match(rows, { child, stage })
				.match(Session, { child, item, stage })
				.where(r.not(Snap, { child, item, stage }))
				.find({ child, item, stage })
		})
		.rule((r) => {
			const rows = r.relation("sittings", sittingHeading)
			const { child, stage } = v(rows, "x")
			const { item, at } = v(Snap, "snap")
			return r
				.match(rows, { child, stage })
				.match(Snap, { child, item, stage, at, kind: 2 })
				.where(r.not(Graded, { child, item }))
				.find({ child, item, stage })
		})

/**
 * The call's due items, a union reading the pending one: a session's item pending at its own place, or a graded item
 * not pending at the place its stage and item swapped name, a read of the pending union at no value of the first's.
 */
const dueOf = (s: Schema) =>
	query(s)
		.rule((r) => {
			const rows = r.relation("sittings", sittingHeading)
			const { child, stage } = v(rows, "x")
			const { item } = v(Session, "session")
			return r
				.match(rows, { child, stage })
				.match(Session, { child, item, stage })
				.match(pendingOf(s).bind({ sittings: rows }), { child, item, stage })
				.find({ child, item, stage })
		})
		.rule((r) => {
			const rows = r.relation("sittings", sittingHeading)
			const { child, stage } = v(rows, "x")
			const { item } = v(Graded, "graded")
			return r
				.match(rows, { child, stage })
				.match(Graded, { child, item, at: stage })
				.where(r.not(pendingOf(s).bind({ sittings: rows }), { child: item, item: child, stage }))
				.find({ child, item, stage })
		})

/** The call's write: an Out row for each due item of the call's sittings. */
const writeOf = (s: Schema) =>
	ChangeSet.empty(s).insert(
		Out,
		query(s).rule((r) => {
			const rows = r.relation("sittings", sittingHeading)
			const { child, stage } = v(rows, "x")
			const { item } = v(Session, "session")
			return r
				.match(rows, { child, stage })
				.match(Session, { child, item, stage })
				.match(dueOf(s).bind({ sittings: rows }), { child, item, stage })
				.find({ child, item, at: stage })
		})
	)

/** The children stored before a write: a small store and one sixteen times larger. */
export const sizes = [64, 1024] as const

type Size = (typeof sizes)[number]

const items = 16

/** The stored state of a size: each child's item sessions at stage 1, a snapshot of kind 2 of each, none graded. */
const seedOf = (s: Schema, size: Size) =>
	ChangeSet.empty(s)
		.insert(
			Session,
			Arr.flatMap(indices(size), (c) =>
				Arr.map(indices(items), (i) => ({ child: BigInt(c), item: BigInt(i), stage: 1 }))
			)
		)
		.insert(
			Snap,
			Arr.flatMap(indices(size), (c) =>
				Arr.map(indices(items), (i) => ({
					child: BigInt(c),
					item: BigInt(i),
					stage: 1,
					at: 1,
					kind: 2
				}))
			)
		)

/** The call's rows: one sitting, child 0's at stage 1. */
const params = { sittings: [{ child: 0n, stage: 1 }] } as const

/** The relations a write reads that a store holds rows of. */
const readRelations = ["Session", "Snap", "Graded"] as const

/** The rows of each relation the write reads that the call's child holds: its sessions and snapshots, none graded. */
export const childRows: Readonly<Record<(typeof readRelations)[number], number>> = {
	Session: items,
	Snap: items,
	Graded: 0
}

/** One scan of a stored relation a statement of the write ran: the rows it handled over all its loops. */
export interface Scan {
	readonly statement: number
	readonly relation: (typeof readRelations)[number]
	readonly node: string
	readonly rows: number
}

/** What a size's write read: every scan of a stored relation, and their rows. */
interface Planned {
	readonly rows: number
	readonly scans: ReadonlyArray<Scan>
}

/**
 * A size's write on a fresh installation holding that many children: its statements each run under EXPLAIN ANALYZE in
 * its place (bench/write/support/writes.ts explainedChange), the rows each scan of a stored relation read.
 */
export const plannedAt = (size: Size) =>
	Effect.scoped(
		Effect.gen(function* () {
			const declared = build("HeldUnion")
			const fx = yield* installWrites(declared, "heldunion", {
				programs: { seed: seedOf(declared, size), write: writeOf(declared) },
				writes: {},
				logins: () => []
			})
			const s = build(fx.installed.declared)
			const db = yield* openFull(fx, s)
			const seeded = yield* (yield* observedChange(db, seedOf(s, size), attemptLabel, {
				kind: "none"
			})).apply({})
			assert.equal(seeded.value._tag, "accepted", "the store is written")
			const names = new Map(Arr.map(readRelations, (r) => [fx.relationName(r), r] as const))
			const plans = yield* explainedChange(db, writeOf(s), params)
			assert.ok(plans.length > 0, "the write runs a statement")
			const scans = Arr.flatMap(plans, (p, i) =>
				Arr.flatMap([...planNodes(p.plan)], (n) =>
					Option.match(n.relation, {
						onNone: () => [],
						onSome: (table) => {
							const r = names.get(table)
							return r === undefined || Option.isSome(n.operation)
								? []
								: [{ statement: i, relation: r, node: n }]
						}
					})
				)
			)
			return {
				rows: Arr.reduce(scans, 0, (sum, sc) => sum + scannedRows(sc.node)),
				scans: Arr.map(scans, (sc): Scan => ({
					statement: sc.statement,
					relation: sc.relation,
					node: sc.node.nodeType,
					rows: scannedRows(sc.node)
				}))
			} satisfies Planned
		})
	)
