/**
 * A put of a range key at an existing key updates the row in place, never deletes and inserts it, on PostgreSQL 19
 * (write/put/choose.ts uniqueSplit, rangeKey): over Stay, keyed by its room and its stretch, an exclusion constraint no
 * ON CONFLICT DO UPDATE arbitrates, a put of every stored stay, some changing their ref at their own stretch. Its
 * displacing deletion removes only an occupant at another stretch overlapping its fact's, so each changed stay is
 * updated in place by its UPDATE ... FROM: changing no column its key's GiST index reads, a heap-only tuple on its page,
 * with no new index entry and no dead tuple of its key; where the displacing deletion of every differing occupant and
 * the insert half deleted every changed stay and inserted it again.
 *
 * The budget: the put's statements hold one UPDATE; Stay's page holds a heap-only tuple for each changed stay, read as
 * stored (pageinspect), never a clock; and Stay holds exactly the facts put.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type RangeFeature,
	rangeGen,
	runRange
} from "#test/pg/write/range-in-place/range-in-place.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A put of a range key at an existing key updates its row in place: a heap-only tuple, no new index entry. */
export const aPutOfARangeKeyAtAnExistingKeyUpdatesItsRowInPlaceAHeapOnlyTupleNeverADeleteAndAnInsert =
	property.exhaust(finite(rangeGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"a put of 8 stays updates in place",
			"a put of 32 stays updates in place"
		] satisfies ReadonlyArray<Reached<RangeFeature>>,
		check:
			({ substrate }, c: Case<RangeFeature>) =>
			(drawn) =>
				Effect.provideServiceEffect(
					runRange(drawn, (f) => c.note(f)),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "universal",
			name: "a structural budget: one UPDATE among the put's statements, a heap-only tuple for each changed stay, and Stay holding exactly the facts put"
		},
		box: "eight or 32 stored stays, one or eight of them changing their ref at their own stretch",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/put/choose.ts",
				original:
					'\t\t\t\t\t\treturn isNonEmpty(set) && !deltaRead.has(action.relation)\n\t\t\t\t\t\t\t? chosen({\n\t\t\t\t\t\t\t\t\t...place,\n\t\t\t\t\t\t\t\t\ttarget: "uniqueSplit",\n\t\t\t\t\t\t\t\t\treason: "rangeKey",',
				replacement:
					'\t\t\t\t\t\treturn false\n\t\t\t\t\t\t\t? chosen({\n\t\t\t\t\t\t\t\t\t...place,\n\t\t\t\t\t\t\t\t\ttarget: "uniqueSplit",\n\t\t\t\t\t\t\t\t\treason: "rangeKey",',
				why: "The old lowering of every range key's put: the displacing DELETE of each occupant that differs, at its own stretch too, and the insert half, which inserts it again, a tuple no HOT chain holds and a new GiST entry each."
			}
		]
	})
