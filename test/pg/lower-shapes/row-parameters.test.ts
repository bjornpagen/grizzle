/**
 * A page that tests each walked row by a NOT of a query whose rules read only parameters bound to the row's own fields
 * tests the row in place: no key set is derived for the test, and the relation the walked rows were derived from is
 * never read. qti-pie's Row E route (FACET-TITLE, facetDrivenOf): a LiveFacet walk tests each row by r.not of
 * droppedOf, its rules (allFailsAtRow, textMatchesAtRow) reading rowIdentifier and rowTitleFolded, the walked row's
 * own columns, and no LiveEntry; on a 48-item fixture LiveFacet read by one descent and LiveEntry not at all. This
 * holds that lowering by law (an existence test's right side read once a left row, lower/shapes/share/keys.ts
 * perLeftRow), where it was incidental.
 *
 * On PostgreSQL 19, 2,000 keys of one kind, each tagged once (one in five the page's tag), Tagged a stored derived
 * relation of Entry and Tag carrying the key's title, every table in each pg_class state (test/support/advice.ts
 * PgClassState), the page's first window read as the reader serves it under no `title~` clause, one or two. Its plan
 * with no advice in force.
 *
 * Oracle: specification, the rules over the stored rows (row-parameters.fixtures.ts `expected`); and the plan scans
 * no CTE, reads Entry not at all, and reads Tagged by one walk.
 *
 * Features: each pg_class state; a title clause sent, none sent.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	clausesGen,
	type RowParametersFeature,
	rowParametersTemplate,
	runRowParameters
} from "#test/pg/lower-shapes/row-parameters.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

const situations = [
	"with every table never vacuumed",
	"with every table counted empty",
	"with every table analyzed",
	"with every table skewed",
	"with every table large",
	"a title clause sent",
	"no clause sent"
] as const satisfies ReadonlyArray<Reached<RowParametersFeature>>

/** A walk's test of rules over its own row's parameters reads the row in place, never a key set or the row's source. */
export const aWalksTestOverItsRowsParametersReadsTheRowInPlace = property.explore(clausesGen, {
	needs: { stored: Substrate.rolledBack(rowParametersTemplate) },
	situations,
	check:
		({ stored }, c) =>
		(drawn) =>
			Effect.gen(function* () {
				const clone = yield* stored
				yield* runRowParameters(clone.value.installed, clone, drawn, c)
			}),
	oracle: {
		kind: "specification",
		name: "the rules over the stored rows; no CTE Scan, no read of Entry, Tagged read by one walk, with no advice in force, in any pg_class state"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/lower/shapes/share/keys.ts",
			original: "\t\tconst tested = perLeftRow(node)\n",
			replacement: '\t\tconst tested = node.kind === "Union" ? perLeftRow(node) : undefined\n',
			why: "An existence test's right side read once a left row is no row read: a key set of the walked rows derived once for the statement and scanned at each row."
		}
	]
})
