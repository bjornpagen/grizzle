/** What computed-call.test.ts reads: its schema, its workload, its install and the calls its cases make. */

import { element, type Gen, int } from "@bjornpagen/testing/gen"
import { Array as Arr, Order } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int8 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { mutable, relation, schema, unit } from "#compiler/public/schema.ts"
import { fixtureTemplate } from "#test/support/pg/reads/support.ts"

/** Latest(child, slot, tick), keyed by child and slot. */
const Latest = relation("Latest", { child: int8, slot: int8, tick: int8 }, ["child", "slot"])

/** Latest, mutable in the unit of its child, so a put may write it. */
export const Calls = schema(
	"Calls",
	[Latest],
	[unit("Child", { child: int8 }, "keyed"), mutable(Latest)]
)

/**
 * The workload: Latest's rows inserted and put with the rows each call gives, `child` computed from the call's
 * parameter (insertAllComputed, putAllComputed), and every row read back.
 */
const programs = Object.freeze({
	inserting: ChangeSet.empty(Calls).insertAllComputed(
		{ Latest: [] },
		{ child: param("child", int8) }
	),
	putting: ChangeSet.empty(Calls).putAllComputed({ Latest: [] }, { child: param("child", int8) }),
	latest: query(Calls).rule((r) => {
		const { child, slot, tick } = v(Latest, "l")
		return r.match(Latest, { child, slot, tick }).find({ child, slot, tick })
	})
})

/** How the module's fixture is installed: its label and the programs its login's workload holds. */
export const callsInstall = Object.freeze({ label: "computed-call", programs })

/** Calls installed as `grizzle generate` drafts it, once per member: the template every case clones. */
export const callsTemplate = fixtureTemplate(import.meta, Calls, callsInstall)

/** A row of a call: its slot and tick, its child the call's to compute. */
interface CallRow {
	readonly slot: bigint
	readonly tick: bigint
}

/**
 * A case: the child the first call computes and its rows, inserted; then a put by a second call, of the same child or
 * another, of rows that restate some of those slots at new ticks and name new ones.
 */
interface CallsCase {
	readonly child: bigint
	readonly inserted: ReadonlyArray<CallRow>
	readonly putChild: bigint
	readonly put: ReadonlyArray<CallRow>
}

/** `n` distinct slots from 0, each at a drawn tick. */
const rowsGen =
	(n: number): Gen<ReadonlyArray<CallRow>> =>
	(s) =>
		Array.from({ length: n }, (_, i) => ({ slot: BigInt(i), tick: BigInt(s.draw(int(0, 9))) }))

export const callsGen: Gen<CallsCase> = (s) => {
	const child = s.draw(element([1n, 2n] as const))
	return {
		child,
		inserted: s.draw(rowsGen(s.draw(int(1, 4)))),
		putChild: s.draw(element([child, 3n] as const)),
		put: s.draw(rowsGen(s.draw(int(1, 6))))
	}
}

export type CallsFeature = "a put of the inserted child" | "a put of another child"

/** The rows Latest holds after a case's two calls, by child then slot: the oracle. */
export const expectedRows = (c: CallsCase): ReadonlyArray<readonly [string, string, string]> => {
	const held = new Map<string, readonly [bigint, bigint, bigint]>()
	for (const r of c.inserted) {
		held.set(`${c.child}:${r.slot}`, [c.child, r.slot, r.tick])
	}
	for (const r of c.put) {
		held.set(`${c.putChild}:${r.slot}`, [c.putChild, r.slot, r.tick])
	}
	const byChildThenSlot = Order.combine(
		Order.mapInput(Order.BigInt, (r: readonly [bigint, bigint, bigint]) => r[0]),
		Order.mapInput(Order.BigInt, (r: readonly [bigint, bigint, bigint]) => r[1])
	)
	return Arr.map(
		Arr.sort([...held.values()], byChildThenSlot),
		([child, slot, tick]) => [String(child), String(slot), String(tick)] as const
	)
}

/** Whether a case's put changes Latest: it names a key the insert left empty, or one the insert holds at another tick. */
export const putChanges = (c: CallsCase): boolean =>
	Arr.some(
		c.put,
		(r) =>
			c.putChild !== c.child || !Arr.some(c.inserted, (i) => i.slot === r.slot && i.tick === r.tick)
	)
