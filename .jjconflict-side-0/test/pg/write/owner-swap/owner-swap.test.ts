/**
 * A put of a family's owner that moves a value of a unique object outside its primary key from one owner to another is
 * accepted, on PostgreSQL 19 (write/put/choose.ts OwnerPayload `replaced`, write/put/statement.ts buildReplace): over
 * Test, keyed by its id with its name a candidate key and owning a counted family of Items, metis's Test in small, a put
 * of every stored test, some swapping their names pairwise and every other changing its note. An UPDATE checks the
 * name's UNIQUE at each row, so one that swapped two names raised 23505 on a lawful final state, refused as the name's
 * key law; an owner cannot take the DELETE-then-insert pair, whose deletion would meet its members' owner axis, so the
 * put re-places its moved owners in one statement, each re-inserted with its stored count. Each case also states
 * whether each item copies its test's name, which the re-placement writes, and whether the ChangeSet appends an item to
 * a test it puts, whose family statement recounts it and once wrote the put's payload itself (frontend/compile.ts
 * foldedIn), in an UPDATE that met the same check.
 *
 * Oracle: specification, the put's definition: Test holds exactly the facts put, each with its count of items, and
 * every copy its test's name.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	runSwap,
	type SwapFeature,
	swapGen
} from "#test/pg/write/owner-swap/owner-swap.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A put of owners swapping a unique value is accepted, the owners keeping their counts and their members' copies following. */
export const aPutOfOwnersSwappingAUniqueValueIsAcceptedTheOwnersKeepingTheirCountsAndTheirMembersCopiesFollowing =
	property.exhaust(finite(swapGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"no name moved",
			"names swapped",
			"with copies",
			"with an append"
		] satisfies ReadonlyArray<Reached<SwapFeature>>,
		check:
			({ substrate }, c: Case<SwapFeature>) =>
			(drawn) =>
				Effect.provideServiceEffect(
					runSwap(drawn, (f) => c.note(f)),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "specification",
			name: "the put's definition: Test holds exactly the facts put with their counts, and every copy its test's name"
		},
		box: "four stored tests with one to four items each, none, two or four swapping names pairwise and every other changing its note, items copying their test's name or not, an append beside the put or not",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/put/choose.ts",
				original: "\t\t\t\t\t\t\t\t\t\t: isNonEmpty(moved)\n",
				replacement: "\t\t\t\t\t\t\t\t\t\t: false\n",
				why: "An owner's put that may move a name updates it in place, as before: the swap's UPDATE checks the name's UNIQUE at each row and raises 23505, refused as the key law on a lawful final state."
			},
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original:
					"\t\t\t\treturn isNonEmpty(payload) && !isNonEmpty(movingFields(only.info.relation, payload))\n",
				replacement: "\t\t\t\treturn isNonEmpty(payload)\n",
				why: "A put beside an append to its owner's family is folded into the family's additions whatever its payload moves, as before: the additions' UPDATE of the owners checks the name's UNIQUE at each row and raises 23505 on the swap."
			}
		]
	})
