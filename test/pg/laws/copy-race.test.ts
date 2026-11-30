/**
 * A family's owner copies hold under concurrent writes: an Item joining an Owner, its copy of the Owner's `v` drawn from
 * the Owner it reads, raced against a put of that Owner's `v`, whose statement writes its stored Items' copies
 * (write/family/copies.ts), in every interleaving of their statements and COMMITs, each call a direct transaction of a
 * session of its own begun at the level generate certifies its role at (race.ts writeBegin), never leaves an Item whose
 * copy is not its Owner's `v`. The owner axis is the containment of each Item's (owner, pv) in its Owner's (owner, v), held
 * by its row probes (laws/model/plan.ts `#ownerCopies`), a judged law, so generate certifies both roles SERIALIZABLE
 * (analysis/isolation/certify.ts lawReasons): the join's probe reads the Owner the put writes and the put's probe reads
 * the Items the join writes, each a read of its transaction's one snapshot under a predicate lock, so of two calls that
 * each read what the other writes, one is refused with 40001 where no serial order explains both, or with 23503 where
 * they run serially.
 *
 * Oracle: specification, serializability (schedules/serial.ts runSerialRace): the calls a run placed, each run alone
 * on the same installation from the stored state in an order that respects real time, show each statement's answer
 * and leave every relation's rows as the run did; a call refused with 40001 overlapped the other.
 *
 * The kill certifies the judged law's writers READ COMMITTED by mistake, where each probe reads at its own statement's
 * snapshot under no lock: a join and a put of its Owner at once both commit, an Item holding its Owner's old `v`.
 *
 * Features: a join beside a put of its Owner's copied value, a call refused by a serialization failure, a call refused
 * by the containment.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type CopyFeature,
	copyRaceFeatures,
	copyRaces,
	copyTemplate,
	runCopyRace
} from "#test/pg/laws/copy-race.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** An Item joining an Owner and a put of the Owner's copied value, raced in every interleaving, run as a serial order of the two: every Item holds its Owner's value. */
export const aJoinOfAnItemAndAPutOfItsOwnersCopiedValueRacedInEveryInterleavingRunAsASerialOrderOfTheTwoSoEveryItemHoldsItsOwnersValue =
	property.exhaust(finite(copyRaces), {
		box: "each call's member, a join or a put, and the second call's Owner, 1 or 2, from Owners 1 and 2 stored at v = 0 with no Item",
		needs: { copy: Substrate.fresh(copyTemplate) },
		situations: [
			"a join beside a put of its Owner's copied value",
			"a call refused by a serialization failure",
			"a call refused by the containment"
		] satisfies ReadonlyArray<Reached<CopyFeature>>,
		check:
			({ copy }, c: Case<CopyFeature>) =>
			(race) =>
				Effect.gen(function* () {
					for (const f of copyRaceFeatures(race)) {
						c.note(f)
					}
					const seat = yield* copy
					yield* Effect.provideService(
						runCopyRace(seat.value, race, (f) => c.note(f)),
						Substrate,
						seat.substrate
					)
				}),
		oracle: {
			kind: "specification",
			name: "serializability: the race's calls run alone in a real-time order answer and leave what the run did"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/certify.ts",
				original:
					"\t(at.relations.get(relation)?.triggerLaws ?? []).flatMap((law) => {\n\t\tconst ws = law.witnesses.filter((w) => breaksAt(made, w, relation))",
				replacement:
					"\t([] as ReadonlyArray<TriggerLaw>).flatMap((law) => {\n\t\tconst ws = law.witnesses.filter((w) => breaksAt(made, w, relation))",
				why: "Certification reads no judged law's probes: the joiner's probe of the Owner whose value it copies, and the setter's of the Items of the Owner it changes, are no reads of rows another call writes, so both are certified READ COMMITTED and each probe reads at its own statement's snapshot under no predicate lock: a join and a put of its Owner at once both commit, an Item holding its Owner's old value, which no serial order of the two leaves."
			}
		]
	})
