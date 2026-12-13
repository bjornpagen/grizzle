/**
 * A write's rule judge costs what the write wrote, whatever the history of the unit it writes: a check over a derived
 * relation every relation of which is closed and sits in one declared unit no transaction seals, a unit that accrues,
 * is judged by its probes from the rows the transaction wrote, each a lookup of a key, never by its violation read over
 * every row of each unit the transaction wrote (analysis/theory/laws.ts `#queryRule`, `#accrues`). Read whole, the judge of one change re-read the key's
 * whole history: qti-pie's Change step checks over a Timeback key read every change of the key at each PUT, six
 * reads of it beside one change's insert, so a key LearnWith re-PUTs at each run cost more at each run, without bound.
 *
 * The bound, from first principles: the write looks its key up once, to refuse a change already held there by name; one
 * row of Change added at (key, seq) breaks Never_falls only beside the change before it, (key, seq - 1), and the change
 * after it, (key, seq + 1), each one lookup of Change's key; and gapless only at the change before it, the
 * containment's lookup of its key. So the call, its COMMIT's judge among it, begins at most four searches of Change's
 * indexes and reads at most two of its entries, whatever the depth of the key's history.
 *
 * Box: key 1 holding 2, 49, 236 and 1,000 changes, the first T0's least, then the deepest of an item's and of a test's
 * history in T0's Timeback store (QTI-service, 2026-12-12), then deeper; the call adds its next change, measured
 * (adapter/served/measure.ts), its whole call counted, COMMIT's deferred work among it, and rolled back.
 *
 * Oracle: PostgreSQL's cumulative statistics, which count each index's searches and the entries they return as the
 * executor and the referential checks run them, against the bound above.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option, Result } from "effect"
import { memberExplains } from "#adapter/db/handles.ts"
import type { CallMeasure } from "#adapter/types/db.ts"
import { identity, parseDeclaredName } from "#compiler/core/identity.ts"
import {
	appendOf,
	depths,
	factsOf,
	judgeDepthTemplate,
	programsOf,
	worldOf
} from "#test/pg/laws/judge-depth.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import { loadMigrated } from "#test/support/install-migrate.ts"
import { member, withServedDb } from "#test/support/served-db.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** The table the installation stores `relation` in, by the name the naming door mints it (core/identity.ts). */
const installedName = (relation: string): string => {
	const parsed = parseDeclaredName(relation)
	return parsed.ok
		? identity.table(parsed.value).identifier
		: assert.fail(`${relation} is a declared name`)
}

/** The searches the measure counted of every index of Change, and the entries they returned. */
const changeReads = (
	measure: CallMeasure
): { readonly searches: number; readonly entries: number } => {
	const indexes = Option.match(
		Arr.findFirst(measure.tables, (t) => t.table === installedName("Change")),
		{ onNone: () => [], onSome: (t) => t.indexes }
	)
	return {
		searches: Arr.reduce(indexes, 0, (sum, index) => sum + index.searches),
		entries: Arr.reduce(indexes, 0, (sum, index) => sum + index.entries)
	}
}

/**
 * The searches of Change one change's write may begin: its write's lookup of its key, which refuses a change already
 * held there by name before the insert; Never_falls's lookups of the changes before and after it; gapless's of the one
 * before it.
 */
const searchesBound = 4

/** The entries of Change they may return: the change before it, to each of the two lookups that read it. */
const entriesBound = 2

/** The write of one change, its judge at COMMIT among it, reads Change at its bound, whatever the key's history. */
export const aWritesJudgeReadsWhatItWroteWhateverTheHistoryOfItsUnit = property.exhaust(
	finite((source) => source.draw(depths)),
	{
		needs: Substrate.oneOf({ depth: judgeDepthTemplate }, Substrate.fresh),
		situations: [],
		check: (templates) => (depth) =>
			Effect.scoped(
				Effect.gen(function* () {
					const taken = yield* templates.depth
					yield* Effect.provideService(
						Effect.gen(function* () {
							const installed = taken.value.installed
							yield* loadMigrated(installed, factsOf(depth))
							const world = worldOf(installed.declared)
							yield* withServedDb(
								installed,
								world.server.roles.app,
								{},
								({ ctx: db, loadWithTables }) =>
									Effect.gen(function* () {
										const loaded = yield* loadWithTables(programsOf(installed.declared))
										const append = memberExplains(
											db,
											loaded.tables,
											member(loaded.members, "append")
										)
										const measured = yield* Effect.result(append.measure(appendOf(depth)))
										if (Result.isFailure(measured)) {
											return assert.fail(
												`the measure of a change after ${depth}: ${Formatter.format(measured.failure)}`
											)
										}
										const read = changeReads(measured.success)
										assert.ok(
											read.searches <= searchesBound && read.entries <= entriesBound,
											`a change after ${depth} changes of its key searches Change's indexes ${read.searches} times (bound ${searchesBound}) and reads ${read.entries} of their entries (bound ${entriesBound}), whatever the key's history: ${Formatter.format(measured.success.tables)}`
										)
										assert.deepEqual(
											Arr.flatMap(measured.success.tables, (t) => (t.scans > 0 ? [t.table] : [])),
											[],
											`a change after ${depth} changes scans no table sequentially`
										)
									})
							)
						}),
						Substrate,
						taken.substrate
					)
				})
			).pipe(bounded),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL's cumulative statistics, against one lookup of Change's key per row a change's laws read beside it"
		},
		box: "key 1 holding 2, 49, 236 and 1,000 changes, its next change measured",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/laws.ts",
				original: "\t\t\tif (!this.#accrues(whole)) {\n",
				replacement: '\t\t\tif (whole.declared.kind === "unit") {\n',
				why: "A rule unit-local at a unit that accrues is judged whole: its violation is read over every change of each key the transaction wrote, so the judge of one change searches and reads the key's whole history, more at each depth; the property fails at 49 changes and above."
			}
		]
	}
)
