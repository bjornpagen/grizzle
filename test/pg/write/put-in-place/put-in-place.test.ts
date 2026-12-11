/**
 * A put of an existing key updates the row in place, never deletes and inserts it, on PostgreSQL 19 (write/put/choose.ts):
 * over Latest, keyed by its child with its sign and tick the payload and no column of it indexed, metis's PresenceLatest
 * in small, which every beacon puts, a put of every stored child, some changing their tick, from an array or from a
 * query of a relation parameter, a described member. Either is the one INSERT ... ON CONFLICT DO UPDATE of the changed
 * rows, so each changed row is updated in place: changing no indexed column, it is a heap-only tuple on its own page, with
 * no new index entry, no dead tuple of its key and no deferred reference to it checked again; where the displacing DELETE
 * and an insert half deleted every changed row and inserted it again, a new entry in every index and a dead tuple each,
 * on whatever page the free space map gave it.
 *
 * An unchanged field of a changed row is given the stored datum, never an equal one afresh (ir/compare.ts
 * updatedValues): each child's note, a text PostgreSQL stores out of line, keeps the TOAST value it had, where an equal
 * value assigned afresh is a new datum to heap_update and to its toaster, its chunks written again on every put.
 *
 * The budget: the put's statements hold no DELETE and one ON CONFLICT DO UPDATE; Latest's page holds a heap-only tuple
 * for each changed row and its primary key's leaf one entry for each child, read as stored (pageinspect), never a clock;
 * each note's TOAST value id is the one stored before the put; and Latest holds exactly the facts put.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type InPlaceFeature,
	inPlaceGen,
	runInPlace
} from "#test/pg/write/put-in-place/put-in-place.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A put of an existing key updates its row in place: a heap-only tuple, no new index entry, no DELETE. */
export const aPutOfAnExistingKeyUpdatesItsRowInPlaceAHeapOnlyTupleWithNoNewIndexEntryNeverADeleteAndAnInsert =
	property.exhaust(finite(inPlaceGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"a put enumerated updates in place",
			"a put described updates in place"
		] satisfies ReadonlyArray<Reached<InPlaceFeature>>,
		check:
			({ substrate }, c: Case<InPlaceFeature>) =>
			(drawn) =>
				Effect.provideServiceEffect(
					runInPlace(drawn, (f) => c.note(f)),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "universal",
			name: "a structural budget: no DELETE, one ON CONFLICT DO UPDATE, a heap-only tuple for each changed row, one primary key entry for each child, each note's TOAST value the stored one, and Latest holding exactly the facts put"
		},
		box: "eight or 32 stored children, each with a TOAST-sized note, one or eight of them changing their tick, put from an array or from a query of a relation parameter",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/put/choose.ts",
				original:
					'\t\t\t\t\t\t\t\t\t\ttarget: "onConflictDoUpdate",\n\t\t\t\t\t\t\t\t\t\treason: "scalarKey",\n\t\t\t\t\t\t\t\t\t\tinPlace,\n\t\t\t\t\t\t\t\t\t\tarbiter,\n\t\t\t\t\t\t\t\t\t\twhole: restriction.whole\n',
				replacement:
					'\t\t\t\t\t\t\t\t\t\ttarget: "deleteThenInsert",\n\t\t\t\t\t\t\t\t\t\treason: "rangeKey",\n\t\t\t\t\t\t\t\t\t\tdiffering: set\n',
				why: "The old lowering of every put but an enumerated one: the displacing DELETE of each changed row and the insert half, which inserts it again, a tuple no HOT chain holds, a new entry in the primary key and a dead tuple each, and two statements where one does."
			},
			{
				file: "packages/engine/src/ir/compare.ts",
				original:
					"\t\t\t\t\twhens: [{ when: factFieldEq(type, left(f), right(f), names), result: left(f) }],\n",
				replacement:
					"\t\t\t\t\twhens: [{ when: factFieldEq(type, left(f), right(f), names), result: right(f) }],\n",
				why: "Every payload field assigned the fact's value afresh (SET p = EXCLUDED.p): an unchanged note is a new datum to heap_update and its toaster, its TOAST chunks written again on every put."
			}
		]
	})
