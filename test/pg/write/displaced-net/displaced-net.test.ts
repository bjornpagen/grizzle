/**
 * A write's outcome is its net change, on PostgreSQL 19, by the optimized artifact and the conservative realization
 * alike: a ChangeSet whose first stratum puts a slot's new value over the stored (1, 1) and whose second deletes that
 * new fact leaves the table without (1, 1), so it is accepted, and its counts say a fact of Slot was deleted. The
 * stratum's put displaces (1, 1), and the displaced occupant is the only fact that stands in the net change
 * (runtime/write/net.ts relationChange), its key left empty, so it counts deleted (net.ts countOf). And an enumerated
 * put of a TOAST-sized body over the stored note's key, an ON CONFLICT DO UPDATE, counts put, never added: the key was
 * held before the write, which the upsert's rows say by the occupant they return (write/put/statement.ts UpsertResult).
 *
 * Oracle: specification, the state before and after: a write is unchanged exactly when every relation it writes holds
 * the same facts after it as before it, and a fact at a key held before it is put.
 */
import { assert, unorderedEqual } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { Db } from "#adapter/public/db.ts"
import {
	type Artifact,
	bodyAfter,
	bodyBefore,
	netCases,
	Note,
	type Program,
	Slot,
	Slots,
	slotsInstall,
	slotsTemplate,
	stored
} from "#test/pg/write/displaced-net/displaced-net.fixtures.ts"
import { writeAnswerOf } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { openedIn } from "#test/support/pg/reads/support.ts"
import { conservativeServed, servedFixtureOf } from "#test/support/served-db.ts"
import { tableState } from "#test/support/substrate/state.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

/** A write is unchanged exactly when its relations hold the facts they held before it, and a put over a held key is
 * counted put. */
export const aWritesOutcomeIsItsNetChangeSoAPutsDisplacedOccupantThatALaterStratumLeavesDeletedIsAcceptedAndAPutOverAHeldKeyIsCountedPut =
	property.exhaust(finite(netCases), {
		needs: { fixture: Substrate.fresh(slotsTemplate) },
		situations: [
			"putThenDelete optimized",
			"putThenDelete conservative",
			"putOver optimized",
			"putOver conservative"
		],
		check:
			({ fixture }, cx: Case<`${Program} ${Artifact}`>) =>
			([which, artifact]) =>
				fixture.pipe(
					Effect.flatMap((taken) =>
						Effect.provideService(
							Effect.gen(function* () {
								const o = yield* openedIn(Slots, {}, slotsInstall, taken)
								const conservative =
									artifact === "conservative"
										? yield* conservativeServed(o.installed, o.server, o.server.workload)
										: undefined
								const served =
									conservative === undefined
										? o.served
										: servedFixtureOf(o.installed, o.server, conservative)
								return yield* Effect.gen(function* () {
									const db = yield* Db.open(served.login.roles.app, {})
									const loaded = yield* writeAnswerOf(
										db.workload.load.once({
											params: {},
											facts: { insert: { Slot: [stored], Note: [{ k: 1, body: bodyBefore }] } }
										})
									)
									assert.equal(loaded._tag, "accepted", "the stored facts load")
									cx.note(`${which} ${artifact}`)
									switch (which) {
										case "putThenDelete": {
											const outcome = yield* writeAnswerOf(
												db.workload.putThenDelete.once({
													params: {},
													facts: {
														put: { Slot: [{ k: 1, v: 2 }] },
														delete: { Slot: [{ k: 1, v: 2 }] }
													}
												})
											)
											const after = yield* tableState(o.installed, Slot)
											unorderedEqual(after, [], "the delete leaves no fact of Slot")
											if (outcome._tag !== "accepted") {
												return assert.fail(
													`a write that removed the stored (1, 1) is accepted, not ${outcome._tag}`
												)
											}
											return assert.deepEqual(
												outcome.counts,
												{ Slot: { added: 0n, deleted: 1n, put: 0n } },
												"the stored fact is counted deleted"
											)
										}
										case "putOver": {
											const outcome = yield* writeAnswerOf(
												db.workload.putOver.once({
													params: {},
													facts: { put: { Note: [{ k: 1, body: bodyAfter }] } }
												})
											)
											const after = yield* tableState(o.installed, Note)
											unorderedEqual(
												after,
												[{ k: 1, body: bodyAfter }],
												"the put replaces the body"
											)
											if (outcome._tag !== "accepted") {
												return assert.fail(
													`a put that changed the stored body is accepted, not ${outcome._tag}`
												)
											}
											return assert.deepEqual(
												outcome.counts,
												{ Note: { added: 0n, deleted: 0n, put: 1n } },
												"a put over a held key is counted put"
											)
										}
									}
								}).pipe(Effect.scoped, withLayer(served.layer))
							}),
							Substrate,
							taken.substrate
						)
					),
					Effect.scoped,
					Effect.orDie,
					bounded
				),
		oracle: {
			kind: "specification",
			name: "the state before and after: a write is unchanged exactly when its relations hold the facts they held, and a fact at a key held before it is put"
		},
		box: "the stored (1, 1) and a TOAST-sized note, a put to (1, 2) followed by its delete or a put of the note's body that differs in its last code point, by either artifact",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/runtime/write/outcome.ts",
				original:
					'\t\t\t\treturn values[0] === true\n\t\t\t\t\t? [{ tag: "displaced", fact: factOf(fields, old(row.slice(lead)), 0) }, put]\n\t\t\t\t\t: [put]\n',
				replacement: "\t\t\t\treturn [put]\n",
				why: "An upsert's row is read as its new fact alone, the occupant it displaced dropped, so a put over a held key reads as a key no row held before the write (runtime/write/net.ts createdKeys) and counts added."
			},
			{
				file: "packages/engine/src/runtime/write/net.ts",
				original:
					"\t\t\t\tif (held.get(value.key) === undefined) {\n\t\t\t\t\tdeleted += 1n\n\t\t\t\t}\n",
				replacement: "",
				why: "A displaced occupant is never counted (runtime/write/net.ts countOf), so a put followed by a later stratum's delete of its fact answers unchanged though the stored row is gone."
			}
		]
	})
