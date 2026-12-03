/**
 * A family's owner copies hold under concurrent writes: an Item joining an Owner, its copy of the Owner's `v` drawn from
 * the Owner it reads, raced against a put of that Owner's `v`, whose statement writes its stored Items' copies
 * (write/family/copies.ts), in every interleaving of their statements and COMMITs, each call a direct transaction of a
 * session of its own begun at the level generate certifies its role at (race.ts writeBegin), never leaves an Item whose
 * copy is not its Owner's `v`. Both roles run READ COMMITTED under borrows of the unit P at the Owner's key: the put's
 * copy write updates the Items at the keys its UPDATE of the Owner returns, so it is bound at the Owner's key the put
 * binds (program/isolation/extract.ts returnedColumns) and borrows P there exclusively, and the join's read of the
 * Owner whose `v` it copies borrows P there shared, so of two calls at one Owner the later waits on the other's locks,
 * its borrow of P there among them, and runs after it, and every call commits: no law refuses either.
 *
 * Oracle: specification, serializability (schedules/serial.ts runSerialRace): the calls a run placed, each run alone
 * on the same installation from the stored state in an order that respects real time, show each statement's answer
 * and leave every relation's rows as the run did; and every call commits.
 *
 * The kill writes no copy in a put of an Owner: a put after a join of an Item of that Owner leaves the Item's old copy,
 * and the containment refuses the put at its COMMIT.
 *
 * Features: a join beside a put of its Owner's copied value, a call waiting on a lock the other holds.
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
			"a call waiting on a lock the other holds"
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
				file: "packages/engine/src/write/family/copies.ts",
				original:
					"\t\t{ relation: write.relation, fired: firedOf(w, root, (key) => write.fresh.has(key), drawn) }\n",
				replacement:
					"\t\t{ relation: write.relation, fired: firedOf(w, root, () => false, drawn) }\n",
				why: "A put of an Owner writes no copy of its stored Items: after a join of an Item of that Owner, the put leaves the Item holding the Owner's old `v`, and the containment refuses it at its COMMIT, where every call is due to commit."
			}
		]
	})
