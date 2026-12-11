/**
 * An update (ChangeSet.update) is a put of rows whose every key its relation holds before the update's stratum writes,
 * on PostgreSQL 19 (write/frontend/compile.ts HeldCheck, write/put/statement.ts buildHeldCheck): over Latest, keyed by
 * its child, mutable in the child's unit, an update of the stored children from an array or from a query of a relation
 * parameter, changing some, is one UPDATE ... FROM of Latest and no ON CONFLICT that refuses a missing key itself
 * (write/put/choose.ts `heldKeys`), as many statements as the put of its facts, and leaves Latest holding exactly its
 * facts; one naming a child no row holds, alone or among
 * held ones, is refused as invariant-rejected with BrokenLaws `missing` and that child's key as its witness, nothing
 * written; and one naming a child an earlier stratum of the same ChangeSet inserts (ChangeSet.sequence) is accepted,
 * its held check reading the state its stratum starts from.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { runUpdate, type UpdateFeature, updateGen } from "#test/pg/write/update/update.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** An update of held keys is one UPDATE; one of a key held nowhere is refused, missing, before it writes. */
export const anUpdateOfHeldKeysIsOneUpdateAndAnUpdateOfAKeyHeldNowhereIsRefusedMissingWritingNothing =
	property.exhaust(finite(updateGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"an update enumerated of held keys is one UPDATE",
			"an update described of held keys is one UPDATE",
			"an update enumerated of a key held by an earlier stratum is accepted",
			"an update described of a key held by an earlier stratum is accepted",
			"an update enumerated of a key held nowhere is refused, missing",
			"an update described of a key held nowhere is refused, missing"
		] satisfies ReadonlyArray<Reached<UpdateFeature>>,
		check:
			({ substrate }, c: Case<UpdateFeature>) =>
			(drawn) =>
				Effect.provideServiceEffect(
					runUpdate(drawn, (f) => c.note(f)),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "universal",
			name: "an update's stored facts, its statements and their count against the put's where its keys are held, and its refusal, missing at the key held nowhere, with nothing written, where one is not"
		},
		box: "four or eight stored children, one or four of them changing their tick, updated from an array or from a query of a relation parameter, naming no other child, one held nowhere alone or among them, or one an earlier stratum inserts",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original: "\t\t\t\tupdated.has(action.relation)\n",
				replacement: "\t\t\t\tupdated.has(action.relation) && false\n",
				why: "An update's put with no held check: a key held nowhere is inserted as a put inserts it, an update that adds a key, accepted where it is refused as missing."
			},
			{
				file: "packages/engine/src/write/put/choose.ts",
				original: "\t\t\t\t\tif (heldIn(stratum.held, action.relation)) {\n",
				replacement: "\t\t\t\t\tif (false) {\n",
				why: "An update's put chosen as a put of keys no check proves held: an INSERT ... ON CONFLICT DO UPDATE that tries an insert of every row, where the UPDATE ... FROM alone writes it and refuses a missing key itself."
			},
			{
				file: "packages/engine/src/write/put/choose.ts",
				original: '\t\t\t\t\t\ta.choice.reason === "heldKeys"\n',
				replacement: "\t\t\t\t\t\tfalse\n",
				why: "An update's held check kept as a statement of its own beside the UPDATE that refuses a missing key itself: the update sends a held check and a carrier its two statements read past the put's statements."
			}
		]
	})
