/**
 * An existence test whose every row reads one row of a table, at a key its level's row holds, reads that row once beside
 * the test: the row read first, each arm of the test reading it as that row (sql/same-row.ts heldTest, then the fold).
 * qti-pie's Timeback facet walks (filterFacet<Sort><Dir> over LiveFacet) tested each walked facet row by anyHolds and
 * allFails, each of whose rules read the row's LiveEntry again: 4 reads of LiveEntry a walked row (upbar facetq 1, 'Add'
 * page 0 at 1,066 ms over 20,748 walked rows).
 *
 * On PostgreSQL 19, 2,000 keys of one facet, every seventh holding no Doc row (the absent row, which no containment
 * rules out), every table in each pg_class state (test/support/advice.ts PgClassState), the page's first window read as
 * the reader serves it under a generated rule mix: a required `below` bound or none, a required `ceiling` or none, and
 * none, one or two alternative titles. Its plan with no advice in force.
 *
 * Oracle: specification, the rules over the stored rows (held-row.fixtures.ts `expected`): the window holds the first
 * ten keys no required clause fails and some alternative holds of, or every such key where none is sent, a key of no
 * Doc row failing nothing and holding nothing; Doc read at most twice a walked facet row, once a test; and no set
 * operation run a walked row, each arm of a test an expression of the held row (qti-pie TIMEBACK-PERF at afa4dc6a: a
 * Sort, a Unique and an Append over a Result an arm, at each of 3,437,991 driven keys).
 *
 * Features: each pg_class state; a required clause, an alternative, no clause sent.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type HeldRowFeature,
	heldRowTemplate,
	mixGen,
	runHeldRow
} from "#test/pg/lower-shapes/held-row.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

const situations = [
	"with every table never vacuumed",
	"with every table counted empty",
	"with every table analyzed",
	"with every table skewed",
	"with every table large",
	"a required clause sent",
	"an alternative sent",
	"no clause sent"
] as const satisfies ReadonlyArray<Reached<HeldRowFeature>>

/** A facet walk's tests read each walked row's Doc row once a test, whatever rules the call sends. */
export const aWalksTestsReadTheirOneRowOnceATestAndAgreeWithTheRules = property.explore(mixGen, {
	needs: { stored: Substrate.rolledBack(heldRowTemplate) },
	situations,
	check:
		({ stored }, c) =>
		(drawn) =>
			Effect.gen(function* () {
				const clone = yield* stored
				yield* runHeldRow(clone.value.installed, clone, drawn, c)
			}),
	oracle: {
		kind: "specification",
		name: "the rules over the stored rows, a key of no Doc row failing and holding nothing; Doc read at most once a test a walked row and no set operation run a walked row, with no advice in force, in any pg_class state"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/sql/same-row.ts",
			original: "\tconst bound = heldOnce(given, keyed, mint, kept)\n",
			replacement: "\tconst bound = { ...given, made: [] }\n",
			why: "No test held onto its row: each arm of each test reads the walked row's Doc row again, four reads a walked row."
		},
		{
			file: "packages/engine/src/sql/same-row.ts",
			original: "\t\t\t\tconst query = ctes.get(source.name)\n",
			replacement: "\t\t\t\tconst query = undefined\n",
			why: "A CTE's column taken for no identity: the walk's key, read through the page's CTE of facet rows, equates no arm to the held read, and each arm reads Doc again."
		},
		{
			file: "packages/engine/src/sql/same-row.ts",
			original:
				'\t\t\tif (body.op !== "UNION" && body.op !== "UNION ALL") {\n\t\t\t\treturn undefined\n',
			replacement: "\t\t\tif (body.arms.length > 0) {\n\t\t\t\treturn undefined\n",
			why: "A required clause's UNION of arms, each folded to a sub-select of no FROM item, kept whole: each walked row runs an Append, a Sort and a Unique over a Result an arm."
		}
	]
})
