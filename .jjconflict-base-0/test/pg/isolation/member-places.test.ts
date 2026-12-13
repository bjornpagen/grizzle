/**
 * A counted family's members whose group holds a place reference to their owner's place (ir/instant.ts PlaceReference)
 * are stamped with their owner's stamp: the owner's insert and its members' are one family statement, the family
 * scanned (write/frontend/compile.ts strataScanned), whose one stamp CTE of the owner's place every row joins, so a call
 * that states a version and its frameworks and weights numbers the version one past its blueprint's greatest and files
 * every member under it, through query entries that fix `by` to the session's subject (metis's stateVersion).
 *
 * Blueprint(blueprint), the unit; Version(blueprint, version: place, policy, reason, by, frameworks, weights, points),
 * counting VersionFramework(blueprint, version: place, framework, by) and Weight(blueprint, version: place, standard,
 * points, reason, by), its points the sum of its weights', 100; each member's (blueprint, version, by) contained in
 * Version's, which makes its version a reference to Version's place. The role `editor` inserts through MyVersion,
 * MyVersionFramework and MyWeight.
 *
 * Box: the rival call, bob's or ann's again at ann's blueprint, or bob's at another. Exhausted, every run in every
 * order.
 *
 * Oracle: specification, serializability (schedules/serial.ts runSerialRace): the two calls, each run alone in an order
 * that respects real time, show each call's answer, its read-back version among it, and leave every version and member
 * the run did.
 *
 * Features: two versions of one blueprint numbered 0 and 1, each with its own members; versions of two blueprints each
 * 0. A served call runs as one move of the driver, so the calls meet in no statement here: the stamp's lock is held to
 * the calls' commit order by test/pg/isolation/stamps.test.ts and entry-places.test.ts.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type MemberFeature,
	memberPlacesRig,
	memberRaces,
	runMemberRace
} from "#test/pg/isolation/member-places.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A version and its members stated in one call are numbered at one stamp, in commit order, as a serial order numbers them. */
export const aVersionAndItsMembersStatedInOneCallAreNumberedAtOneStampInCommitOrderAsASerialOrderNumbersThem =
	property.exhaust(finite(memberRaces), {
		box: "the rival stateVersion: bob's or ann's again at ann's blueprint, or bob's at another",
		needs: { rigged: Substrate.fresh(memberPlacesRig) },
		situations: [
			"two versions of one blueprint numbered one after the other, each with its own members",
			"versions of two blueprints each numbered 0"
		] satisfies ReadonlyArray<Reached<MemberFeature>>,
		check:
			({ rigged }, c: Case<MemberFeature>) =>
			(race) =>
				Effect.flatMap(rigged, (taken) =>
					Effect.provideService(
						runMemberRace(taken, race, (f) => c.note(f)),
						Substrate,
						taken.substrate
					)
				),
		oracle: {
			kind: "specification",
			name: "serializability: the two calls run alone in a real-time order show and leave what the run did"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original: "\t\t\tf.group.some(\n",
				replacement: "\t\t\tfalse && f.group.some(\n",
				why: "A version's insert is a statement of its own beside its members' family statement, each stamping Version's place apart, so stateVersion is refused as stamped apart and the rig never installs."
			},
			{
				file: "packages/engine/src/analysis/theory/instants.ts",
				original: "\t\t\tif (placeCarriers.has(instantKey(r.name, field.name))) {\n",
				replacement: "\t\t\tif (false) {\n",
				why: "A member's version is its own relation's place, which stands before another field of its key, so the schema is refused as notLast and the rig never installs."
			},
			{
				file: "packages/engine/src/write/frontend/instants.ts",
				original: "\tfor (const field of references) {\n",
				replacement: "\tfor (const field of references.slice(1)) {\n",
				why: "No insert stamps a member's version, so its rows reach the table with none and every stateVersion fails."
			}
		]
	})
