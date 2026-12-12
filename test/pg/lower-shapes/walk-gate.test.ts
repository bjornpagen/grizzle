/**
 * A page of the keys a filter of two equalities keeps, in an order a stored relation's index walks, reads the window as
 * the least of two reads by construction (lower/shapes/page/rows.ts gatedRows): the walk of the order's index, at most
 * B = ⌈√(r · N)⌉ of its rows, each tested at its key, where those rows fill the window; else the keys the first
 * equality's range holds, sorted. MasteryTrack's D-S3 (`metadata.subject='Language' AND grade='5'`, 3,758 of 4.69M
 * items, 0.08%) ran over 110 s at grizzle 22ffa2b2 through the general walk, which visited most items, a probe each;
 * its driven member sorted the dense Math filter's 564,663 keys. A range of the walk's own instant beside a walk in
 * identifier order gates alike (qti-pie's filterUpdatedIn*, c9: a 48 h range of 1.5% of the items reads 192k keys of
 * the walk before its first page fills, past B ≈ 68.5k, so its range answers; a 288 h one of 9.8% fills from 26k). The
 * gate's plan is exact with no advice: one call reads the walk's budget once, then exactly one arm.
 *
 * On PostgreSQL 19, 2,000 keys, two filters (two equalities of facts, newest first; a range of the instant, by id), each
 * dense (every second key) and sparse (one in two hundred, ≪ 1/B), every
 * table in each pg_class state (test/support/advice.ts PgClassState): never vacuumed and counted empty give B = 0, so
 * the walk reads nothing and the driven arm answers; analyzed gives the derived B; large (a million counted) gives B
 * past every key, the whole walk. Its plan is read with no advice in force. The walk's own plan is the page walk's,
 * which its fence holds only where the statistics state the table as it stands (docs/open-work.md, item 166's
 * PAGE-WALK-PRICED-STATES): the law here reads rows and loops, which hold in every state.
 *
 * Oracle: the window's keys at its position and the count's are the filter's; the walk reads at most B of Entry's rows;
 * exactly one arm reads rows, the walk's where its first B rows hold the window's reach, D's else; the count reads
 * Entry at the first equality's keys alone, never by a Seq Scan.
 *
 * Features: the share and the pg_class state; which arm answered.
 */
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	gatedGen,
	runGatedExplain,
	runWalkGate,
	type WalkGateFeature,
	walkGateTemplate
} from "#test/pg/lower-shapes/walk-gate.fixtures.ts"
import { pgClassStates } from "#test/support/advice.ts"
import { bounded } from "#test/support/deadline.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A gated page answers the filter's window and count exactly and reads the walk's budget, then one arm.
 *
 * Its budget is the runner's: an exhaustive property over its forty cases.
 */
export const aGatedPageReadsTheLeastOfTheWalkAndItsEquality = property.exhaust(finite(gatedGen), {
	needs: { stored: Substrate.rolledBack(walkGateTemplate) },
	situations: [
		...Arr.flatMap(
			pgClassStates,
			(s) =>
				[
					`equalities, dense, with every table ${s}`,
					`equalities, sparse, with every table ${s}`,
					`range, dense, with every table ${s}`,
					`range, sparse, with every table ${s}`
				] as const
		),
		"the walk filled the window",
		"the walk fell short"
	] satisfies ReadonlyArray<WalkGateFeature>,
	check:
		({ stored }, c) =>
		(drawn) =>
			Effect.flatMap(stored, (clone) => runWalkGate(clone.value.installed, clone, drawn, c)),
	oracle: {
		kind: "universal",
		name: "the filter's window and count; the walk at most B rows; exactly one arm reads rows; the count never walks"
	},
	box: "2,000 keys, a dense and a sparse filter of two equalities and of a range, windows at positions 0 and 6, in each pg_class state: MasteryTrack's D-S3 over Timeback items (qti-pie filterMetadata*, >110 s through the general walk at grizzle 22ffa2b2) and qti-pie's filterUpdatedIn* (c9)",
	kept: [],
	kills: [
		{
			file: "packages/engine/src/lower/shapes/page/driver.ts",
			original:
				"\tconst gated = walks.find(({ o, walk }) => drives(spine, o, classOf, walk, filterFixed))\n",
			replacement: "\tconst gated = walks.find(() => false)\n",
			why: "No page is gated: the window reads D as it stands, its driven equality sorted whole however dense the filter, and no walk stops at its first rows."
		},
		{
			file: "packages/engine/src/lower/shapes/page/driver.ts",
			original: "\t\tranged ||\n",
			replacement: "",
			why: "A range of the walk's own relation drives nothing: the range's page reads its range whole and sorts it however wide, and no walk stops at its first rows."
		},
		{
			file: "packages/engine/src/lower/shapes/page/compile.ts",
			original: "\t\t\t\tbudget: (reach) => walkBudget(lowering, driver.base, reach)\n",
			replacement: '\t\t\t\tbudget: (reach) => binary("*", reach, lit.int(1000, types.bigint))\n',
			why: "A budget not derived from the table's rows: the walk reads a thousand rows a window row, past B, before the sparse filter's equality answers."
		}
	]
})

/**
 * A gated page's explainAnalyze decodes its whole plan, the walk's budget read of pg_class among its nodes: the served
 * file names the catalog table its statement reads, so the explain refuses no node of it (qti-pie's T1 measurements and
 * PS-1280's plan capture read every gated member through explainAnalyze).
 *
 * Its budget is the runner's: one case.
 */
export const aGatedPagesExplainNamesItsCatalogRead = property.exhaust(
	finite(() => undefined),
	{
		needs: Substrate.oneOf({ gate: walkGateTemplate }, Substrate.fresh),
		situations: [],
		check: (templates) => () =>
			Effect.scoped(
				Effect.gen(function* () {
					const taken = yield* templates.gate
					yield* Effect.provideService(
						runGatedExplain(taken.value.installed),
						Substrate,
						taken.substrate
					)
				})
			).pipe(bounded),
		oracle: {
			kind: "universal",
			name: "the gated page's explainAnalyze decodes, and names its read of pg_class"
		},
		box: "the walk gate's page at its first window over an empty store",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/served/project.ts",
				original: "\t\t\t\t...catalogTablesOf(compiled.roles)\n",
				replacement: "",
				why: "The served file names no catalog table: the gated page's explain refuses its node of pg_class, which the file does not name."
			}
		]
	}
)
