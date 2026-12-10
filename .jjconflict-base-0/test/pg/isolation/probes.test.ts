/**
 * A query entry's precheck probes each key of the fact it adds for a fact outside the entry, and the insert after it
 * arbitrates each of those keys, so the probe is that arbitration (program/isolation/member-facts.ts roleWorld, a probe
 * read as nothing) and needs no borrow of its own: a call raced by a direct writer at any key it probes, in every
 * interleaving, answers as a serial order of the two does.
 *
 * Doc(doc, org, words, owner) is keyed by doc, the unit DocAt it sits under, and by (org, words), a key across every
 * unit that no borrow holds; Tag(tag, n, owner), keyed by tag, sits in no unit, a relation every role only inserts
 * into. The role `author` inserts the documents and the tags of its session's subject through the query entries MyDoc
 * and MyTag, whose precheck calls each key's probe, a function running as its owner that sees a fact outside the
 * entry, and refuses the call on that key's law where one stands. The direct writer, a whole role, inserts a Doc or a
 * Tag beside ann's call and commits or rolls back. A probe runs at its statement's snapshot, so a fact committed after
 * it reaches the insert: at the insert's arbiter, the primary key, its ON CONFLICT DO SELECT meets the fact, an outside
 * one by the SELECT policy's 42501, which the adapter's diagnosis answers on the key's law (adapter/apply/run.ts
 * hiddenOccupant); at Doc's key across units PostgreSQL's unique index raises 23505, a TransientFailure UnseenOccupant
 * (adapter/outcomes unseenOccupantRefusal), and the call run again is refused by the probe that now sees the fact.
 *
 * Box: the relation; the direct writer's fact, the requested one, another fact of ann's at its id, an outside fact at
 * its id, an outside fact or one of ann's at its words in another unit, or apart; the writer's COMMIT or ROLLBACK.
 * Exhausted, every run in every order.
 *
 * Properties, per run:
 * - The run is explained by a serial order of ann's call and the writer's transaction.
 * - The call meets an unseen occupant exactly where it waited for the writer's commit of a fact at its words in another
 *   unit, and then once.
 *
 * Oracle: specification, serializability (schedules/serial.ts runSerialRace): the call, run again after each transient
 * refusal, and the writer's transaction, each run alone from no stored fact in an order that respects real time, show
 * the call's answer and the writer's outcomes and leave both tables' rows as the run did.
 *
 * Features: a call that waited at a key across units and met an unseen occupant, one that waited at its id for an
 * outside fact and answered on its first try, one that waited for a fact outside every unit, one that waited for a
 * writer that rolled back, and each of the call's answers.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type ProbeFeature,
	probeRaces,
	probesRig,
	runProbeRace
} from "#test/pg/isolation/probes.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A query entry's insertion raced by a direct writer at each key its precheck probes answers as a serial order does. */
export const aQueryEntrysInsertionRacedByADirectWriterAtEachKeyItsPrecheckProbesAnswersAsASerialOrderDoes =
	property.exhaust(finite(probeRaces), {
		box: "the relation, the direct writer's fact as it stands to the requested one, and its COMMIT or ROLLBACK, from no stored fact",
		needs: { rigged: Substrate.fresh(probesRig) },
		situations: [
			"a call that waited at a key across units and met an unseen occupant",
			"a call that waited at its id for an outside fact and answered on its first try",
			"a call that waited for a fact outside every unit",
			"a call that waited for a writer that rolled back",
			"the call answered refused",
			"the call answered unchanged",
			"the call answered accepted"
		] satisfies ReadonlyArray<Reached<ProbeFeature>>,
		check:
			({ rigged }, c: Case<ProbeFeature>) =>
			(race) =>
				Effect.flatMap(rigged, (taken) =>
					Effect.provideService(
						runProbeRace(taken, race, (f) => c.note(f)),
						Substrate,
						taken.substrate
					)
				),
		oracle: {
			kind: "specification",
			name: "serializability: the call and the direct writer's transaction run alone in a real-time order show and leave what the run did"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/member-facts.ts",
				original: "\t\t\tcalls.set([fn.schema, fn.name], readsNothing)\n",
				replacement: "\t\t\tcalls.set([fn.schema, fn.name], readsAny)\n",
				why: "A precheck's probe read as a function that may read any table: the precheck reads at no key a borrow could hold, so generate refuses the author (BorrowRefused) and the rig never installs."
			}
		]
	})
