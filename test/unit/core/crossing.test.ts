/**
 * The crossings of a committed snapshot (core/crossing.ts crossings) step every format an installation holding data was
 * drafted at to this grizzle's (core/format-version.ts formatOf `snapshot`), each by one walk: a format starts one
 * crossing at most and this grizzle's none, so a record of this grizzle's format is read as it stands and no round trip
 * through it can be stated (crossingChains, which refuses such a roster as the module loads). So a change of what
 * snapshot.json or manifest.json holds, which moves recordShapes `snapshot` (record-shape.test.ts), leaves a crossing
 * stepping to a format this grizzle no longer writes until the change adds the crossing from the format it leaves. meta.json's format is fixed
 * (core/crossing.ts metaFormat), since the ledger holds every applied folder by its text's digest: a change of its
 * shape is refused here. `pnpm check` runs this test (its `formats` task), so no landing breaks the chain.
 *
 * Oracle: core/format-version.ts formatOf, which record-shape.test.ts holds to the types each file is written from.
 */
import { mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	type Crossing,
	crossed,
	crossingChains,
	crossingFrom,
	crossings,
	metaFormat
} from "#compiler/core/crossing.ts"
import { formatOf } from "#compiler/core/format-version.ts"

/** Each crossing by the format it steps from. */
const froms = mapNonEmpty(crossings, (c) => c.from)

/**
 * Each crossing's chain starts at it and steps to this grizzle's format, which starts none, and meta.json's format is
 * the fixed one.
 */
export const eachCrossingsChainStepsToThisGrizzlesFormatWhichStartsNoneAndMetaJsonsFormatIsFixed =
	property.exhaust(
		finite((source): string => source.draw(element(froms))),
		{
			needs: {},
			situations: froms,
			check: (_, c: Case<string>) => (from) =>
				Effect.sync(() => {
					c.note(from)
					const read = crossingFrom(from)
					assert.ok(read.kind === "crossing", `a record at ${from} is crossed`)
					assert.equal(read.chain[0].from, from, "its chain starts at the crossing from its format")
					assert.equal(
						read.chain.at(-1)?.to,
						formatOf.snapshot,
						`the chain from ${from} steps to this grizzle's format: a change of snapshot.json's shape adds the crossing from the format it leaves`
					)
					assert.ok(
						Arr.every(read.chain, (step) => step.from !== step.to),
						"a crossing moves the format"
					)
					assert.equal(
						crossingFrom(formatOf.snapshot).kind,
						"none",
						"a record of this grizzle's format is read as it stands"
					)
					assert.equal(
						formatOf.meta,
						metaFormat,
						"meta.json's format is fixed: the ledger holds every applied folder by its text's digest, so a migration's new facts are derived at migrate time from the snapshot and the folder's own files, never added to meta.json"
					)
				}),
			oracle: {
				kind: "specification",
				name: "core/format-version.ts formatOf, held by record-shape.test.ts to the types each file is written from"
			},
			box: "every crossing of the roster, oldest first",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/core/crossing.ts",
					original: '{ kind: "crossing", chain }',
					replacement: '{ kind: "crossing", chain: [chain[0]] }',
					why: "A record is stepped by the crossing from its format alone, not the walk to this grizzle's: one of a format two crossings or more from it is left at a format this grizzle no longer writes."
				},
				{
					file: "packages/engine/src/core/format-version.ts",
					original: '\tmeta: "',
					replacement: '\tmeta: "0',
					why: "meta.json's shape moved: every applied folder's meta.json of an installation is refused by its format, and the ledger holds its text's digest, so no command can write it again."
				}
			]
		}
	)

/** A roster crossingChains refuses, by what it states. */
interface RefusedRoster {
	readonly what: string
	readonly roster: Arr.NonEmptyReadonlyArray<Crossing>
}

/** The format these rosters' grizzle writes, and two before it. */
const now = "14:now"
const older = "14:older"
const oldest = "14:oldest"

/** A crossing from `from` to `to` that keeps every record as it stands. */
const step = (from: string, to: string): Crossing => ({
	pin: "0",
	from,
	to,
	change: "a step of a refused roster",
	step: (record) => ({ ok: true, value: record })
})

const refusedRosters: Arr.NonEmptyReadonlyArray<RefusedRoster> = [
	{
		what: "a round trip through this grizzle's format, two steps",
		roster: [step(older, now), step(now, older)]
	},
	{ what: "this grizzle's format a crossing's start", roster: [step(now, older)] },
	{ what: "two crossings from one format", roster: [step(older, now), step(older, now)] },
	{ what: "a step to no crossing's start", roster: [step(older, oldest)] },
	{
		what: "a walk that returns to a format it left",
		roster: [step(older, oldest), step(oldest, older)]
	}
]

/**
 * crossingChains refuses a roster that is no map from each format a crossing reads to one walk to this grizzle's: a
 * round trip through this grizzle's format, two steps, which read every record of it as crossed, among them.
 */
export const aRosterWithARoundTripThroughThisGrizzlesFormatOrNoOneWalkFromAFormatIsRefused =
	property.exhaust(
		finite((source): RefusedRoster => source.draw(element(refusedRosters))),
		{
			needs: {},
			situations: Arr.map(refusedRosters, (r) => r.what),
			check: (_, c: Case<string>) => (refused) =>
				Effect.sync(() => {
					c.note(refused.what)
					assert.ok(!crossingChains(refused.roster, now).ok, `${refused.what} is refused`)
					assert.ok(
						crossingChains([step(oldest, older), step(older, now)], now).ok,
						"a roster of one walk to this grizzle's format builds"
					)
				}),
			oracle: {
				kind: "specification",
				name: "core/crossing.ts Crossing: a format starts one crossing at most and this grizzle's none"
			},
			box: "a round trip through this grizzle's format, a crossing from it, two from one format, a step to no crossing's start, and a cycle among older formats",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/core/crossing.ts",
					original: "\t\tif (c.from === current) {\n",
					replacement: "\t\tif (c.from === current && roster.length === 1) {\n",
					why: "A round trip through this grizzle's format builds: every record of this grizzle's format reads as crossed, through the step from it and the step back, so generate rewrites its files whatever holds and refuses one whose derived facts are no record."
				}
			]
		}
	)

/** A recorded node and what the crossing from 14:2a0213ca makes of it. */
interface ArrayAggregateCase {
	readonly what: string
	readonly node: Readonly<Record<string, unknown>>
	readonly crossed: Readonly<Record<string, unknown>>
}

const countCall = {
	kind: "call",
	fn: { kind: "builtin", name: "count" },
	args: [],
	star: false
} as const

const arrayAggregateCases: Arr.NonEmptyReadonlyArray<ArrayAggregateCase> = [
	{
		what: "a call of the builtin array_agg",
		node: {
			kind: "call",
			fn: { kind: "builtin", name: "array_agg" },
			args: [countCall],
			star: false
		},
		crossed: { kind: "call", fn: { kind: "arrayAgg" }, args: [countCall], star: false }
	},
	{
		what: "a call of array_agg inside another's argument",
		node: {
			kind: "call",
			fn: { kind: "builtin", name: "count" },
			args: [{ kind: "call", fn: { kind: "builtin", name: "array_agg" }, args: [], star: false }],
			star: false
		},
		crossed: {
			kind: "call",
			fn: { kind: "builtin", name: "count" },
			args: [{ kind: "call", fn: { kind: "arrayAgg" }, args: [], star: false }],
			star: false
		}
	},
	{ what: "a call of another builtin", node: countCall, crossed: countCall },
	{
		what: "a builtin of that name outside a call's reference",
		node: { kind: "cast", type: { kind: "builtin", name: "array_agg", array: false } },
		crossed: { kind: "cast", type: { kind: "builtin", name: "array_agg", array: false } }
	}
]

/** The format the crossing that names array_agg by its own reference steps from. */
const beforeArrayAggregates = "14:2a0213cabfd8359a6226f93ebe222d18ffa36e7563582f2a50b8a3cd5a85f0af"

/** The crossing from 14:2a0213ca names each recorded call of array_agg by its own reference, and changes nothing else. */
export const theCrossingToArrayAggregateReferencesRewritesEachRecordedCallOfArrayAggAndNothingElse =
	property.exhaust(
		finite((source): ArrayAggregateCase => source.draw(element(arrayAggregateCases))),
		{
			needs: {},
			situations: Arr.map(arrayAggregateCases, (c) => c.what),
			check: (_, c: Case<string>) => (arrayCase) =>
				Effect.sync(() => {
					c.note(arrayCase.what)
					const from = crossingFrom(beforeArrayAggregates)
					assert.ok(
						from.kind === "crossing",
						"a crossing from the format before array_agg's reference"
					)
					const stepped = crossed(from.chain, {
						snapshot: { node: arrayCase.node },
						manifest: {},
						derived: {}
					})
					assert.ok(stepped.ok, "the chain crosses the record")
					assert.deepEqual(stepped.value.snapshot["node"], arrayCase.crossed, arrayCase.what)
				}),
			oracle: {
				kind: "specification",
				name: "sql/ast.ts ArrayAggregateRef, a call's reference to array_agg, restated per node"
			},
			box: "a call of array_agg, one nested in another's argument, another builtin's call, and a builtin type of that name",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/core/crossing.ts",
					original: "\t\tstep: arrayAggregates\n",
					replacement: "\t\tstep: unchanged\n",
					why: "The crossing keeps a recorded call of the builtin array_agg, which no builtin name now spells: the crossed record's call names no function this grizzle prints."
				}
			]
		}
	)
