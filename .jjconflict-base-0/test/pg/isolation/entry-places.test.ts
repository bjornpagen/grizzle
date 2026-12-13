/**
 * An insert through a query entry stamps its place in its own insert statement, as an insert of its relation whole
 * does (write/frontend/instants.ts stampsOf), its precheck probing no key the stamp makes fresh (write/insert/unique.ts
 * probesBesideStamps): two calls at one group, of two subjects or of one, are numbered one after the other, and a direct
 * writer's place at the group meets the call at the primary key, never as a gap or a repeated place.
 *
 * Flag(board, flag, reason, by), keyed (board, flag), its flag a place of group board, sits in the unit Board; Note
 * (sheet, note, reason, by) the same in no unit. The role `author` inserts its session subject's flags and notes
 * through the query entries MyFlag and MyNote, stating the group and the reason; the direct writer, a whole role,
 * inserts at a place it states and commits or rolls back.
 *
 * Box: the relation; the group's stored fact, none or an outside fact at place 0; the rival, a served call of another
 * subject or of ann's at ann's group or another, or a direct writer at place 0 or 1 of ann's group or at another group,
 * committing or rolling back. Exhausted, every run in every order.
 *
 * Oracle: specification, serializability (schedules/serial.ts runSerialRace): the calls, each run again after a
 * transient refusal, and the writer's transaction, each run alone from the stored state in an order that respects real
 * time, show each call's answer, its read-back place among it, and the writer's outcomes, and leave the rows the run
 * did, so a place is one past its group's greatest in commit order.
 *
 * Features: two calls at one group numbered in turn, of two subjects and of one; a call that waited at its group's
 * head; a call past an outside fact at its group; one that met a direct writer's place; one beside a writer that rolled
 * back; and each of the call's answers.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	entryPlacesRig,
	type PlaceRaceFeature,
	placeRaces,
	runPlaceRace
} from "#test/pg/isolation/entry-places.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** Calls through a query entry that stamp one group's place are numbered in commit order, as a serial order numbers them. */
export const callsThroughAQueryEntryThatStampOneGroupsPlaceAreNumberedInCommitOrderAsASerialOrderNumbersThem =
	property.exhaust(finite(placeRaces), {
		box: "the relation, under a unit or none; the group's stored outside fact at place 0 or none; and the rival: a served call of another subject or of the same at the group or another, or a direct writer at place 0 or 1 of the group or another, committing or rolling back",
		needs: { rigged: Substrate.fresh(entryPlacesRig) },
		situations: [
			"two calls at one group numbered one after the other",
			"two calls of one subject at one group numbered one after the other",
			"a call that waited at its group's head",
			"a call past an outside fact at its group",
			"a call that met a direct writer's place at its group",
			"a call beside a direct writer that rolled back",
			"the call answered accepted"
		] satisfies ReadonlyArray<Reached<PlaceRaceFeature>>,
		check:
			({ rigged }, c: Case<PlaceRaceFeature>) =>
			(race) =>
				Effect.flatMap(rigged, (taken) =>
					Effect.provideService(
						runPlaceRace(taken, race, (f) => c.note(f)),
						Substrate,
						taken.substrate
					)
				),
		oracle: {
			kind: "specification",
			name: "serializability: the calls and the direct writer's transaction run alone in a real-time order show and leave what the run did"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/schedule/plan.ts",
				original:
					"\t\t\t\t\tprobes: probesBesideStamps(facts.relation.uniques.probes, headStamped(facts.stamps))\n",
				replacement: "\t\t\t\t\tprobes: facts.relation.uniques.probes\n",
				why: "The precheck probes the primary key at the place its insert stamps, a value the call never states and the precheck cannot read, so the author's entries do not compile and the rig never installs."
			},
			{
				file: "packages/engine/src/write/insert/statement.ts",
				original: '\trelation.heading.some((f) => f.writing.kind === "place")\n',
				replacement: "\tfalse\n",
				why: "Note, in no unit, inserts by ON CONFLICT DO SELECT, which meets a direct writer's row committed at the stamped place under row security's 42501 that no diagnosis explains, where the serial order stamps one past it."
			}
		]
	})
