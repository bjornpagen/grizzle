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
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Exit, Formatter, Option, Stream, String as Str } from "effect"
import type { ServedDbContext } from "#adapter/db/context.ts"
import { type ChangeFits, memberCalls, memberFits } from "#adapter/db/handles.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { query, v } from "#compiler/public/query.ts"
import { plainRows } from "#test/pg/served/facts.fixtures.ts"
import {
	type PackFeature,
	Entry,
	type ItemFact,
	type ItemUnit,
	Items,
	itemsInstall,
	itemsOf,
	itemsTemplate,
	packCases
} from "#test/pg/served/pack.fixtures.ts"
import { readOnce } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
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
				).pipe(bounded),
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
				original: "\t\t\tpacker.several([at(start), at(second)]),",
				replacement: "\t\t\tpacker.several(units),",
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
				original:
					"\treturn { statements, facts: a.facts + b.facts, rest: Math.max(a.rest, b.rest) }",
				replacement: "\treturn { statements, facts: a.facts + b.facts, rest: 0 }",
				why: "A run's frame and read-backs are left out of its size, so a run past its bound is fitted whole and cut in halves, not the longest run."
			},
			{
				file: "packages/grizzle/src/adapter/apply/pack.ts",
				original: '\t\t? { kind: "array", measure: addedMeasures(a.measure, b.measure) }',
				replacement: '\t\t? { kind: "array", measure: a.measure }',
				why: "A run's arrays are sized with their first unit's elements alone, so a run past its bound is fitted whole and cut in halves, not the longest run."
			}
		]
	})

/**
 * A case of the read budget: `count` disjoint units of two items each, packed into one call or into several, the
 * several each of half the units, the last a run of one where `count` is odd or two.
 */
interface ReadCase {
	readonly count: number
	readonly calls: "one call" | "several calls"
}

/** Every case of the read budget: two, three, five and twelve units, into one call and into several. */
const readCases: Gen<ReadCase> = (source) => ({
	count: source.draw(element([2, 3, 5, 12] as const)),
	calls: source.draw(element(["one call", "several calls"] as const))
})

/** `count` disjoint units of two items each, ids counted up from 1. */
const pairedUnits = (count: number): ReadonlyArray<ItemUnit> =>
	Array.from({ length: count }, (_, u) => ({
		insert: {
			Entry: [
				{ id: 2 * u + 1, score: u },
				{ id: 2 * u + 2, score: -u }
			]
		}
	}))

/**
 * `units` with every item a proxy counting every read of it into `reads`, by the item's id, the trap and the key it
 * reads (a field's value or descriptor, its keys, its shape): what binding reads of each fact, read by read.
 */
const counted = (
	units: ReadonlyArray<ItemUnit>,
	reads: Map<string, number>
): ReadonlyArray<ItemUnit> => {
	const trap = <A>(item: ItemFact, read: string, of: () => A): A => {
		const at = `${item.id} ${read}`
		reads.set(at, (reads.get(at) ?? 0) + 1)
		return of()
	}
	return Arr.map(units, (unit) => ({
		insert: {
			Entry: Arr.map(
				unit.insert.Entry,
				(item) =>
					new Proxy(item, {
						get: (t, k, r): unknown =>
							trap(item, `get ${String(k)}`, (): unknown => Reflect.get(t, k, r)),
						getOwnPropertyDescriptor: (t, k) =>
							trap(item, `descriptor ${String(k)}`, () => Reflect.getOwnPropertyDescriptor(t, k)),
						ownKeys: (t) => trap(item, "keys", () => Reflect.ownKeys(t)),
						has: (t, k) => trap(item, `has ${String(k)}`, () => Reflect.has(t, k)),
						getPrototypeOf: (t) => trap(item, "prototype", () => Reflect.getPrototypeOf(t))
					})
			)
		}
	}))
}

/**
 * A disjoint pack binds each unit once: every fact of every unit, whatever call holds it, is read exactly as one fit of
 * its unit alone reads it, read by read (each field's value and descriptor, its keys, its shape), packed and its calls
 * run, so a call of several units reads none of its facts again to bind them together (apply/pack.ts: each unit
 * admitted once, a run settled from its units' admissions), and running a call reads none.
 */
export const aDisjointPackReadsEachUnitsFactsAsOftenAsOneFitOfItsUnitAlone = property.exhaust(
	finite(readCases),
	{
		box: "two, five and twelve disjoint units of two items each, into one call or several",
		needs: { items: Substrate.fresh(itemsTemplate) },
		situations: [],
		check:
			({ items }) =>
			(c) =>
				Effect.scoped(
					Effect.gen(function* () {
						const taken = yield* items
						const opened = yield* openedIn(Items, { Entry: [] }, itemsInstall, taken)
						const add = ChangeSet.empty(opened.schema).insert(Entry, [])
						yield* withServedDb(opened.installed, opened.server.roles.app, {}, ({ ctx, load }) =>
							Effect.gen(function* () {
								const loaded = yield* load({ add })
								const unbounded = memberFits(ctx, member(loaded, "add"))
								const units = pairedUnits(c.count)
								const once = new Map<string, number>()
								for (const unit of counted(units, once)) {
									yield* unbounded.fit(inputOf([unit]))
								}
								const bound =
									c.calls === "one call"
										? ctx.wire.limits.flightMaxBytes
										: yield* flightOf(unbounded, Arr.take(units, Math.ceil(c.count / 2)))
								const fits = memberFits(boundedBy(ctx, bound), member(loaded, "add"))
								const reads = new Map<string, number>()
								const calls = yield* Stream.runCollect(
									fits.pack({ params: {}, units: counted(units, reads) })
								)
								for (const call of calls) {
									yield* fits.run(call.call)
								}
								const read = [...once.keys()]
								assert.ok(
									Arr.every(units, (unit) =>
										Arr.every(unit.insert.Entry, (item) =>
											Arr.some(read, Str.startsWith(`${item.id} `))
										)
									),
									"one fit of each unit alone reads every fact"
								)
								assert.ok(
									c.calls === "one call" ? calls.length === 1 : calls.length > 1,
									`${c.count} units into ${c.calls}: ${calls.length} calls`
								)
								assert.deepEqual<ReadonlyMap<string, number>>(
									reads,
									once,
									"each fact is read as often as one fit of its unit alone reads it"
								)
							})
						)
					})
				).pipe(bounded),
		oracle: {
			kind: "specification",
			name: "the reads one fit of each unit alone makes of its facts"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/db/handles.ts",
				original: "\t\t\t\tArr.map(units, (unit) => unit.admitted)\n",
				replacement:
					"\t\t\t\tArr.map(units, (unit) =>\n\t\t\t\t\tResult.getOrThrow(admittedFacts(change.entry, unit.members, ctx.wire.transport))\n\t\t\t\t)\n",
				why: "A run of several units admits its units' facts again from their callers' arrays, so each fact of a call of several units is read twice."
			}
		]
	}
)
