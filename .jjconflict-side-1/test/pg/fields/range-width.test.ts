/**
 * A fixed-width range's width CHECK is total over every range PostgreSQL admits, on PostgreSQL 19
 * (physical/range/storage.ts rangeWidthPredicate): a range of no finite width, empty, unbounded or bounded by
 * ±infinity, is of no fixed width, so the CHECK is false for it, and never an error of evaluating it. Before, a daterange
 * column's width CHECK subtracted its endpoints unguarded, so a direct writer's week ending at infinity raised 22008,
 * "cannot subtract infinite dates", wherever PostgreSQL evaluated the width CHECK before the shape CHECK, which it does
 * by their names, so a relation's name decided what a writer was told.
 *
 * The box, exhausted: a direct writer's row of each relation, one whose shape CHECK PostgreSQL evaluates first and one
 * whose width CHECK it evaluates first, holding in its week (a daterange of width 7) or its pair (an int4range of width
 * 2) a value of the width, one of another width, and each range of no finite width. Oracle: specification, a range of
 * width w is one whose endpoints are finite and w apart; PostgreSQL's CHECK violation (23514) for every other.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	allWrites,
	featureOf,
	type WidthFeature,
	type WidthWrite,
	widthWriteCase,
	widthWriteGen
} from "#test/pg/fields/range-width.fixtures.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

/** A range's width CHECK admits exactly the ranges of its width, and refuses every other by a CHECK violation. */
export const aRangesWidthCheckIsTotalOverEveryRangePostgresqlAdmits = property.exhaust(
	finite(widthWriteGen),
	{
		box: "a direct writer's row of each relation, shape CHECK first and width CHECK first, holding in its week or its pair a range of its width, one of another width and each range of no finite width",
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: Arr.dedupe(Arr.map(allWrites, featureOf)) satisfies ReadonlyArray<
			Reached<WidthFeature>
		>,
		check:
			({ substrate }, c: Case<WidthFeature>) =>
			(w: WidthWrite) =>
				Effect.gen(function* () {
					const admitted = yield* widthWriteCase(w)
					assert.equal(
						admitted,
						w.write.admitted,
						`${w.held}.${w.write.field} of ${w.write.value}: ${w.write.admitted ? "admitted" : "refused"}`
					)
					c.note(featureOf(w))
				}).pipe(
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					),
					Effect.scoped
				),
		oracle: {
			kind: "specification",
			name: "a range of width w has finite endpoints w apart; PostgreSQL's CHECK violation, 23514, for every other"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/range/storage.ts",
				original:
					'\t\tfinite: (value) =>\n\t\t\tand([call("isfinite", [call("lower", [value])]), call("isfinite", [call("upper", [value])])]),',
				replacement: '\t\tfinite: (value) => not(call("isempty", [value])),',
				why: "The daterange width CHECK subtracts endpoints it has not proved finite: a direct writer's week bounded by infinity, on the relation whose width CHECK PostgreSQL evaluates first, raises 22008 (cannot subtract infinite dates), not a CHECK violation."
			}
		]
	}
)
