/**
 * A change member's pack (adapter/db/handles.ts ChangeFits, adapter/apply/pack.ts packedCalls) packs a loader's units
 * into fitted calls, in order, each within its wire's bounds, and its run stores every unit's facts.
 *
 * - **Property:** a case draws units of the member `add`, which inserts Items, disjoint, or with one unit repeating an
 *   earlier one exactly, or stating an earlier unit's items at their ids with other scores; and a flight bound, the
 *   flight of the case's units' prefix it draws, fitted exactly, or a unit's alone where that is longer. Packed under that bound, the calls hold every unit once,
 *   in order, each its units' exact fit (the member's own `fit` of their facts concatenated), within the bound; of
 *   disjoint units, each call holds the longest run of the next units whose fit is within it; and run in order, the
 *   calls store exactly the units' items. Two units in conflict, packed under the unbounded wire, fail the pack naming
 *   the first two by position, with the key of those two as the witness, though a later unit conflicts with unit 0 at a
 *   smaller key. A call fitted on one Db is refused by another Db's run.
 * - **Oracle:** the member's own `fit`, the exact check its once makes before its lease, of each run of units, and the
 *   greedy longest run it gives; and the items stored, read back.
 * - **Features:** one call, several calls, a unit repeated, two units in conflict, a later conflict at a smaller key.
 */

import { assert, unorderedEqual } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Exit, Formatter, Option, Stream } from "effect"
import type { ServedDbContext } from "#adapter/db/context.ts"
import { type ChangeFits, memberCalls, memberFits } from "#adapter/db/handles.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { query, v } from "#compiler/public/query.ts"
import { plainRows } from "#test/pg/served/facts.fixtures.ts"
import {
	type PackFeature,
	Entry,
	type ItemUnit,
	Items,
	itemsInstall,
	itemsOf,
	itemsTemplate,
	packCases
} from "#test/pg/served/pack.fixtures.ts"
import { readOnce } from "#test/support/calls.ts"
import { openedIn } from "#test/support/pg/reads/support.ts"
import { member, withServedDb } from "#test/support/served-db.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

const situations = [
	"one call",
	"several calls",
	"a unit repeated",
	"two units in conflict",
	"a later conflict at a smaller key"
] as const satisfies ReadonlyArray<Reached<PackFeature>>

/** The input of a call of `units`, their facts concatenated in order. */
const inputOf = (units: ReadonlyArray<ItemUnit>) => ({
	params: {},
	facts: { insert: { Entry: Arr.flatMap(units, (unit) => unit.insert.Entry) } }
})

/** The exact flight bytes of a call of `units`, the member's own fit of them. */
const flightOf = (fits: ChangeFits, units: ReadonlyArray<ItemUnit>) =>
	Effect.map(fits.fit(inputOf(units)), (fitted) => fitted.fit.flightBytes)

/** A Db's context whose calls are fitted under a flight bound of `bound` bytes. */
const boundedBy = (ctx: ServedDbContext, bound: number): ServedDbContext => ({
	...ctx,
	wire: { ...ctx.wire, limits: { ...ctx.wire.limits, flightMaxBytes: bound } }
})

/** A change member's pack holds every unit once, in order, each call its units' exact fit within its bound, the longest run of disjoint units, and stores every unit's items. */
export const aChangeMembersPackHoldsEveryUnitOnceInOrderEachCallItsUnitsExactFitWithinItsBoundTheLongestRunOfDisjointUnitsAndStoresEveryUnitsItems =
	property.explore(packCases, {
		needs: { items: Substrate.fresh(itemsTemplate) },
		situations,
		/**
		 * Its budget:
		 *
		 * @limitKind derived
		 * @owner test/pg/served/pack.test.ts, this property's search
		 * @unit cases
		 * @scope one search of this property in one run
		 * @derivation one steered case per situation, each reached by construction (pack.fixtures.ts packCases), and a
		 *   floor of 8 of the rotating stream
		 */
		budget: { floor: 8, steered: situations.length },
		check:
			({ items }, notes: Case<PackFeature>) =>
			(c) =>
				Effect.scoped(
					Effect.gen(function* () {
						const taken = yield* items
						const opened = yield* openedIn(Items, { Entry: [] }, itemsInstall, taken)
						const s = opened.schema
						const add = ChangeSet.empty(s).insert(Entry, [])
						const stored = query(s).rule((r) => {
							const { id, score } = v(Entry, "item")
							return r.match(Entry, { id, score }).find({ id, score })
						})
						yield* withServedDb(opened.installed, opened.server.roles.app, {}, ({ ctx, load }) =>
							Effect.gen(function* () {
								const loaded = yield* load({ add, stored })
								const unbounded = memberFits(ctx, member(loaded, "add"))
								if (c.plant.kind === "conflict") {
									notes.note("two units in conflict")
									const packed = yield* unbounded
										.pack({ params: {}, units: c.units })
										.pipe(Stream.runCollect, Effect.exit)
									const failure = Exit.isFailure(packed)
										? packed.pipe(Exit.findErrorOption, Option.getOrUndefined)
										: undefined
									assert.ok(
										failure?._tag === "UnitsConflict",
										`two units in conflict fail the pack: ${Formatter.format(packed)}`
									)
									assert.deepEqual(
										[failure.first, failure.second],
										[c.plant.of, c.plant.at],
										"the pack names the first two units in conflict"
									)
									if (c.plant.later.length > 0) {
										notes.note("a later conflict at a smaller key")
									}
									const ids = new Set(
										Arr.map(c.units[c.plant.of]?.insert.Entry ?? [], (item) => item.id)
									)
									const witness =
										failure.error._tag === "refused" ? failure.error.witness : undefined
									assert.ok(
										witness?.kind === "key" && ids.has(Number(witness.values["id"])),
										`the conflict's witness is a key of the two units it names: ${Formatter.format(failure.error)}`
									)
									return
								}
								const prefix = yield* flightOf(
									unbounded,
									Arr.take(c.units, Math.min(c.bound, c.units.length))
								)
								const alone = yield* Effect.forEach(c.units, (unit) => flightOf(unbounded, [unit]))
								/** The drawn prefix's flight, or a unit's alone where one is longer: every unit fits alone. */
								const bound = Arr.reduce(alone, prefix, (most, one) => Math.max(most, one))
								const fits = memberFits(boundedBy(ctx, bound), member(loaded, "add"))
								const calls = yield* Stream.runCollect(fits.pack({ params: {}, units: c.units }))
								notes.note(calls.length === 1 ? "one call" : "several calls")
								if (c.plant.kind === "repeat") {
									notes.note("a unit repeated")
								}
								let next = 0
								for (const call of calls) {
									assert.equal(call.first, next, "the calls hold every unit once, in order")
									const run = c.units.slice(call.first, call.last + 1)
									const exact = yield* flightOf(fits, run)
									assert.equal(call.call.fit.flightBytes, exact, "a call is its units' exact fit")
									assert.ok(call.call.fit.flightBytes <= bound, "a call is within its bound")
									if (c.plant.kind === "disjoint" && call.last + 1 < c.units.length) {
										const longer = yield* Effect.exit(
											flightOf(fits, c.units.slice(call.first, call.last + 2))
										)
										assert.ok(
											Exit.isFailure(longer),
											`a call of disjoint units holds the longest run within its bound: units ${call.first} to ${call.last + 1} fit`
										)
									}
									next = call.last + 1
								}
								assert.equal(next, c.units.length, "the calls hold every unit")
								const first = calls[0]
								if (first !== undefined) {
									const elsewhere = yield* withServedDb(
										opened.installed,
										opened.server.roles.app,
										{},
										(other) =>
											Effect.exit(memberFits(other.ctx, member(loaded, "add")).run(first.call))
									)
									assert.ok(
										Exit.isFailure(elsewhere),
										"a call fitted on one Db is not run on another, whose role and claims it does not hold"
									)
								}
								for (const call of calls) {
									yield* fits.run(call.call)
								}
								const rows = yield* readOnce(memberCalls(ctx, member(loaded, "stored")))({
									params: {},
									facts: {}
								})
								unorderedEqual(
									plainRows(rows),
									itemsOf(c.units),
									"the calls store every unit's items"
								)
							})
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "the member's own fit of each run of units, the greedy longest run it gives, and the items stored"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/db/handles.ts",
				original:
					"\t\t\tconst fittedHere = write.entry === change.entry && write.frame.prologue === ctx.prologue",
				replacement: "\t\t\tconst fittedHere = write.entry === change.entry",
				why: "A call fitted on one Db runs on another's handle and pool under the first Db's prologue, its role and claims."
			},
			{
				file: "packages/grizzle/src/adapter/apply/pack.ts",
				original: "\t\t\tfit([units[start], units[second]]),",
				replacement: "\t\t\tfit(units),",
				why: "The conflict names the first two units by position but carries the whole run's rejection, whose witness is a later pair's smaller key."
			},
			{
				file: "packages/grizzle/src/adapter/apply/pack.ts",
				original: "\t\tif (withinBounds(added, limits)) {",
				replacement: "\t\tif (false) {",
				why: "Every unit is its own call: a call of disjoint units is not the longest run within its bound."
			},
			{
				file: "packages/grizzle/src/adapter/apply/pack.ts",
				original: "\treturn { statements, rest: Math.max(a.rest, b.rest) }",
				replacement: "\treturn { statements, rest: 0 }",
				why: "A run's frame and read-backs are left out of its size, so a run past its bound is fitted whole and cut in halves, not the longest run."
			},
			{
				file: "packages/grizzle/src/adapter/apply/pack.ts",
				original:
					'\t\t? { kind: "array", count: a.count + b.count, elements: a.elements + b.elements }',
				replacement: '\t\t? { kind: "array", count: a.count + b.count, elements: a.elements }',
				why: "A run's arrays are sized with their first unit's elements alone, so a run past its bound is fitted whole and cut in halves, not the longest run."
			}
		]
	})
