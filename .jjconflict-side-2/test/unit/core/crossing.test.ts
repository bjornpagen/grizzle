/**
 * The crossings of a committed snapshot (core/crossing.ts crossings) are one chain from the oldest format an
 * installation holding data was drafted at to this grizzle's: each crossing steps to the next one's format, the last to
 * this grizzle's (core/format-version.ts formatOf `snapshot`). So a change of what snapshot.json or manifest.json
 * holds, which moves recordShapes `snapshot` (record-shape.test.ts), leaves the last crossing stepping to a format this
 * grizzle no longer writes until the change adds the crossing from the format it leaves. meta.json's format is fixed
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
import { crossed, crossingFrom, crossings, metaFormat } from "#compiler/core/crossing.ts"
import { formatOf } from "#compiler/core/format-version.ts"

/** Each crossing by the format it steps from. */
const froms = mapNonEmpty(crossings, (c) => c.from)

/** Each crossing steps to the next one's format, the last to this grizzle's, and meta.json's format is the fixed one. */
export const eachCrossingStepsToTheNextOnesFormatTheLastToThisGrizzlesAndMetaJsonsFormatIsFixed =
	property.exhaust(
		finite((source): string => source.draw(element(froms))),
		{
			needs: {},
			situations: froms,
			check: (_, c: Case<string>) => (from) =>
				Effect.sync(() => {
					c.note(from)
					const at = froms.indexOf(from)
					const crossing = crossings[at]
					assert.ok(crossing !== undefined, "a crossing at its place")
					assert.equal(
						crossing.to,
						crossings[at + 1]?.from ?? formatOf.snapshot,
						`the crossing from ${crossing.from} steps to the next crossing's format, the last to this grizzle's: a change of snapshot.json's shape adds the crossing from the format it leaves`
					)
					assert.notEqual(crossing.from, crossing.to, "a crossing moves the format")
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
					file: "packages/engine/src/core/format-version.ts",
					original: '\tsnapshot: "',
					replacement: '\tsnapshot: "0',
					why: "snapshot.json's shape moved with no crossing from the format it leaves: the last crossing steps to a format this grizzle no longer writes, so an installation at it is refused, and its data purged, where a crossing carries it."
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
