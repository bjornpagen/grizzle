/**
 * A write's outcome is its net change, on PostgreSQL 19: a ChangeSet whose first stratum puts a slot's new value over
 * the stored (1, 1) and whose second deletes that new fact leaves the table without (1, 1), so it is accepted, and its
 * counts say a fact of Slot was deleted. The stratum's put displaces (1, 1), and the displaced occupant is the only
 * fact that stands in the net change (runtime/write/net.ts relationChange), its key left empty, so it counts deleted
 * (net.ts countOf).
 *
 * Oracle: specification, the state before and after: a write is unchanged exactly when every relation it writes holds
 * the same facts after it as before it.
 */
import { assert, unorderedEqual } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { Db } from "#adapter/public/db.ts"
import {
	netCases,
	Slot,
	Slots,
	slotsInstall,
	slotsTemplate,
	stored
} from "#test/pg/write/displaced-net/displaced-net.fixtures.ts"
import { writeAnswerOf } from "#test/support/calls.ts"
import { openedIn } from "#test/support/pg/reads/support.ts"
import { tableState } from "#test/support/substrate/state.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

/** A write is unchanged exactly when its relations hold the facts they held before it. */
export const aWritesOutcomeIsItsNetChangeSoAPutsDisplacedOccupantThatALaterStratumLeavesDeletedIsAccepted =
	property.exhaust(finite(netCases), {
		needs: { fixture: Substrate.fresh(slotsTemplate) },
		situations: ["putThenDelete"],
		check:
			({ fixture }, cx: Case<"putThenDelete">) =>
			(which) =>
				fixture.pipe(
					Effect.flatMap((taken) =>
						Effect.provideService(
							Effect.gen(function* () {
								const o = yield* openedIn(Slots, {}, slotsInstall, taken)
								return yield* Effect.gen(function* () {
									const db = yield* Db.open(o.served.login.roles.app, {})
									const loaded = yield* writeAnswerOf(
										db.workload.load.once({ params: {}, facts: { insert: { Slot: [stored] } } })
									)
									assert.equal(loaded._tag, "accepted", "the stored fact loads")
									const outcome = yield* writeAnswerOf(
										db.workload[which].once({
											params: {},
											facts: {
												put: { Slot: [{ k: 1, v: 2 }] },
												delete: { Slot: [{ k: 1, v: 2 }] }
											}
										})
									)
									cx.note(which)
									const after = yield* tableState(o.installed, Slot)
									unorderedEqual(after, [], "the delete leaves no fact of Slot")
									if (outcome._tag !== "accepted") {
										return assert.fail(
											`a write that removed the stored (1, 1) is accepted, not ${outcome._tag}`
										)
									}
									assert.deepEqual(
										outcome.counts,
										[{ relation: "Slot", added: 0n, deleted: 1n, put: 0n }],
										"the stored fact is counted deleted"
									)
								}).pipe(Effect.scoped, withLayer(o.served.layer))
							}),
							Substrate,
							taken.substrate
						)
					),
					Effect.scoped,
					Effect.orDie
				),
		oracle: {
			kind: "specification",
			name: "the state before and after: a write is unchanged exactly when its relations hold the facts they held"
		},
		box: "the stored (1, 1), and a put to (1, 2) followed by its delete",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/runtime/write/net.ts",
				original:
					"\t\t\t\tif (held.get(value.key) === undefined) {\n\t\t\t\t\tdeleted += 1n\n\t\t\t\t}\n",
				replacement: "",
				why: "A displaced occupant is never counted (runtime/write/net.ts countOf), so a put followed by a later stratum's delete of its fact answers unchanged though the stored row is gone."
			}
		]
	})
