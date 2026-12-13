/**
 * A call's transaction holds at its COMMIT no relation, and no more relations, than the compile states it locks
 * (adapter/public/compile.ts lockedRelationsOf, engine program/planned.ts lockedRelations): on a brand-new backend,
 * which plans each statement it runs, its cold count and cold indexes, and on the same session after, which runs each
 * statement's cached plan, its warm ones. Each table and view it holds is one the count names; each index of a table it
 * holds is one the count keeps of that table, every index where it keeps all, the ones its advice pins where it names
 * some; each TOAST relation it holds is of a table whose write the count charges its TOAST relations; and it holds at
 * most as many relations as the count, tables, views, indexes and TOAST relations alike.
 *
 * Box: planned-queries.fixtures.ts's, one to three members, each mutable or not and every one past the first a child or
 * not, with no join or a join checked or not; each lawful call, a read of each member and the join, a page, an insert
 * of every member, a put and a delete of each mutable member.
 *
 * Oracle: PostgreSQL 19's pg_locks of the call's backend at its COMMIT (locked-relations.fixtures.ts), a read's after
 * its statement in its own transaction and a write's at its last deferred trigger.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { type IndexDemand, type LockedRelation, demandCount } from "#compiler/plan/migration.ts"
import {
	type HeldRelation,
	type Held,
	lockedCalls
} from "#test/pg/plan-bounds/locked-relations.fixtures.ts"
import { type PlannedFeature, planGen } from "#test/pg/plan-bounds/planned-queries.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** Whether `demand` keeps `index` of a relation it is a demand of (IndexDemand). */
const keeps = (demand: IndexDemand, index: string): boolean => {
	switch (demand.kind) {
		case "none":
			return false
		case "some":
			return demand.indexes.includes(index)
		case "all":
			return true
	}
}

/** The text of what a call held, for a failure's message. */
const heldText = (held: ReadonlyArray<HeldRelation>): string =>
	Arr.join(
		Arr.map(held, (h) => {
			switch (h.kind) {
				case "relation":
					return h.relation
				case "index":
					return `${h.index} of ${h.table}`
				case "toast":
					return `TOAST of ${h.table}`
			}
		}),
		", "
	)

/** The situations a case reaches: its calls', and what their transactions held (see the header). */
type LockedFeature =
	| PlannedFeature
	| "an index held warm"
	| "fewer indexes held warm than cold"
	| "an ON CONFLICT target counted with no index warm"
	| "a referenced table counted with its key's index alone"

/** A call's transaction holds at COMMIT only relations its stated count names, and no more of them, cold and warm. */
export const aCallHoldsAtCommitNoRelationItsCountLeavesOut = property.exhaust(finite(planGen), {
	box: "one to three members, each mutable or not and every one past the first a child or not, with no join or a join checked or not",
	needs: { substrate: Substrate.fresh(baseSubstrate) },
	situations: [
		"a rule over a query judged",
		"a mutable fact put",
		"a stored join kept",
		"a read",
		"a paged read",
		"an index held warm",
		"fewer indexes held warm than cold",
		"an ON CONFLICT target counted with no index warm",
		"a referenced table counted with its key's index alone"
	] satisfies ReadonlyArray<Reached<LockedFeature>>,
	check:
		({ substrate }, c: Case<LockedFeature>) =>
		(s) =>
			Effect.gen(function* () {
				const calls = yield* lockedCalls(s, c.note)
				for (const call of calls) {
					const indexes = (held: Held): number =>
						held.kind === "held" ? Arr.filter(held.relations, (h) => h.kind === "index").length : 0
					if (indexes(call.warm) > 0) {
						c.note("an index held warm")
					}
					if (indexes(call.warm) < indexes(call.cold)) {
						c.note("fewer indexes held warm than cold")
					}
					const stated = call.stated
					assert.ok(
						stated.kind === "counted",
						`${call.program} is counted: ${Formatter.format(stated)}`
					)
					const byName = new Map(Arr.map(stated.relations, (r) => [r.relation, r] as const))
					if (call.warm.kind === "held") {
						for (const r of stated.relations) {
							if (r.indexes > 0 && r.cold.kind === "all" && r.warm.kind === "none") {
								c.note("an ON CONFLICT target counted with no index warm")
							}
							if (r.cold.kind === "some") {
								c.note("a referenced table counted with its key's index alone")
							}
						}
					}
					const statedOf = (relation: string, what: string): LockedRelation => {
						const r = byName.get(relation)
						assert.ok(
							r !== undefined,
							`${call.program} ${what} ${relation}, a relation its count leaves out`
						)
						return r
					}
					for (const [held, which, count] of [
						[call.cold, "cold", stated.cold],
						[call.warm, "warm", stated.warm]
					] as const satisfies ReadonlyArray<readonly [Held, string, number]>) {
						if (held.kind === "refused") {
							continue
						}
						const at = `${call.program}, ${which}, holding ${heldText(held.relations)}`
						for (const h of held.relations) {
							switch (h.kind) {
								case "relation":
									statedOf(h.relation, `${which} holds`)
									break
								case "index": {
									const table = statedOf(h.table, `${which} holds an index of`)
									const demand = which === "cold" ? table.cold : table.warm
									assert.ok(
										keeps(demand, h.index),
										`${at}: holds ${h.index} of ${h.table}, which its ${which} count keeps none of (${Formatter.format(demand)})`
									)
									break
								}
								case "toast":
									assert.ok(
										statedOf(h.table, `${which} holds the TOAST relations of`).toast > 0,
										`${at}: holds a TOAST relation of ${h.table}, whose write its count charges none`
									)
									break
							}
						}
						assert.ok(
							held.relations.length <= count,
							`${at}: holds ${String(held.relations.length)} relations, past its ${which} count ${String(count)}: ${Arr.join(
								Arr.map(
									stated.relations,
									(r) =>
										`${r.relation} (${String(demandCount(which === "cold" ? r.cold : r.warm, r.indexes))} of ${String(r.indexes)} indexes, ${String(r.toast)} TOAST)`
								),
								", "
							)}`
						)
					}
				}
			}).pipe(
				Effect.scoped,
				Effect.provideServiceEffect(
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				)
			),
	oracle: {
		kind: "postgresql",
		name: "pg_locks of the call's backend at its COMMIT, on a brand-new backend and again on the same session"
	},
	show: Formatter.format,
	kept: [],
	kills: [
		{
			file: "packages/engine/src/program/planned.ts",
			original:
				"\t\t\t\t: { lock: joinLock(before.lock, lock), written: before.written || written }\n",
			replacement:
				"\t\t\t\t: { lock: written ? lock : joinLock(before.lock, lock), written: before.written || written }\n",
			why: "A write's own lock of its target, none of its indexes, replaces how a statement before it met the table: an insert of a member its statement probes for the facts it meets keeps the probed key's index, cold and warm, which its count now leaves out."
		},
		{
			file: "packages/engine/src/physical/planned/graph.ts",
			original: '\t\t\treturn { kind: "some", indexes: [printObjectName(scan.index.name)] }\n',
			replacement: "\t\t\treturn noIndexes\n",
			why: "A scan its advice pins to an index keeps none of it warm: a read of a member by its key's first field holds that key's index at COMMIT on a warm session, which its warm count now leaves out."
		}
	]
})
