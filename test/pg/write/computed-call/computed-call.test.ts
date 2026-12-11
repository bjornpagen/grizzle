/**
 * A served call of an insertAllComputed and a putAllComputed member states its rows as the members' builders take
 * them, leaving out the field the call computes (types/changeset/changeset.ts RowOfOp), and the call stores each row
 * whole, that field at the call's value (qti-pie T-LEDGER's ask): each case inserts a child's rows through
 * `inserting.once`, its child computed from the parameter, then puts rows of the same child or another through
 * `putting.once`, restating some slots at new ticks and naming new ones, and reads Latest back.
 *
 * Oracle: specification, the rows the two calls state, each completed with its call's child, the put's displacing the
 * insert's at one key, read back in key order; the put accepted, or unchanged where every row it states is stored.
 *
 * Features: a put of the inserted child and of another.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Layer } from "effect"
import { Db } from "#adapter/public/db.ts"
import {
	Calls,
	type CallsFeature,
	callsGen,
	callsInstall,
	callsTemplate,
	expectedRows,
	putChanges
} from "#test/pg/write/computed-call/computed-call.fixtures.ts"
import { listedRows, writeAnswerOf } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { openedIn } from "#test/support/pg/reads/support.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A served computed call's rows leave out what the call computes, and the call stores them whole. */
export const aServedComputedCallStatesItsRowsAsItsBuilderTakesThemAndStoresThemWithTheCallsValue =
	property.explore(callsGen, {
		needs: { fixture: Substrate.fresh(callsTemplate) },
		situations: ["a put of the inserted child", "a put of another child"] satisfies ReadonlyArray<
			Reached<CallsFeature>
		>,
		budget: { floor: 8, steered: 0 },
		check:
			({ fixture }, c: Case<CallsFeature>) =>
			(d) =>
				Effect.flatMap(fixture, (taken) =>
					Effect.gen(function* () {
						c.note(
							d.putChild === d.child ? "a put of the inserted child" : "a put of another child"
						)
						const o = yield* openedIn(Calls, {}, callsInstall, taken)
						yield* Effect.gen(function* () {
							const db = yield* Db.open(o.served.login.roles.app, {})
							const inserted = yield* writeAnswerOf(
								db.workload.inserting.once({
									params: { child: d.child },
									facts: { insert: { Latest: d.inserted } }
								})
							)
							assert.equal(inserted._tag, "accepted", "the inserting call is accepted")
							const put = yield* writeAnswerOf(
								db.workload.putting.once({
									params: { child: d.putChild },
									facts: { put: { Latest: d.put } }
								})
							)
							assert.equal(
								put._tag,
								putChanges(d) ? "accepted" : "unchanged",
								"the putting call is accepted, or unchanged where every row it states is stored as it states it"
							)
							const rows = yield* listedRows(db.workload.latest.once())
							assert.deepEqual(
								Arr.map(rows, (r): readonly [string, string, string] => [
									String(r.child),
									String(r.slot),
									String(r.tick)
								]),
								[...expectedRows(d)],
								"Latest holds each call's rows with its call's child, the put's at a key it shares, in key order"
							)
						}).pipe(
							(body) =>
								o.served.layer.pipe(
									Layer.build,
									Effect.flatMap((context) => Effect.provideContext(body, context))
								),
							Effect.scoped
						)
					})
				).pipe(bounded),
		oracle: {
			kind: "specification",
			name: "each call's rows completed with its child, the put's displacing the insert's at one key"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original:
					'\t\treturn computed?.op === "put" ? { kind: "call", computed: computed.record } : noCall',
				replacement: "\t\treturn noCall",
				why: "A put's computed rows are read without their record, so the put's statements find no child for the call's rows and no call stores them whole."
			}
		]
	})
