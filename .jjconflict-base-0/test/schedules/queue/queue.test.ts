/**
 * The work queue's races: two workers' claims and settlements racing at READ COMMITTED while a third session holds a
 * row they contend for.
 *
 * The queue is relations and laws only. A worker claims as a holder does: pick, a read, returns the item it claims next
 * and its seat, and the claim is one ChangeSet of that row, parameters { key, epoch, seat, resource, now, expires },
 * whose every member reads the item's Work, Wanted and Leased facts only at its key, so the claim borrows the one unit
 * it names; a settlement is one ChangeSet whose members are all described from the lease (key, epoch) it settles. Each
 * lease occupies one Seat fact, under a candidate key on (resource, seat), and each standing's arm, mirrored with the
 * work of that standing, gives each item one standing. Under contention the borrows and the laws keep the queue sound:
 * a claim of an item a concurrent write moved past the epoch pick read changes nothing, and one of a seat another lease
 * took is refused by the seat's key; either way the claim lost a race and its holder picks again. Two claimers of one
 * item or of one seat cannot both take it, and a late settlement of an expired lease and a reclaim of its item cannot
 * both land.
 *
 * Property: every run of a race, in every order of its moves, is explained by its serial reference
 * (test/support/schedules/serial.ts): the two workers' writes (a claim picking again after each race it lost, its claim
 * run again exactly once after a TransientFailure, as below), each run alone from the queue's golden state in an order
 * that respects real time, answer what they answered in the run, and leave its Work, Wanted, Leased and Done facts. A
 * race draws the blocker, the enqueuer holding one item's Work row FOR UPDATE or a worker holding gpu's free seat 3
 * with an uncommitted lease, each ended by its ROLLBACK, so both writes are in flight together, blocked, and released
 * at once; each worker's write, a claim from a drawn digest and seat or the settlement of kB's expired lease; and the
 * claims' time and lease length.
 *
 * The queue is the shared fixture with its facts (gpu seats 1-3, seat 1 held by kB's lease that expired at 50, seat 2
 * by kF's live lease, seat 3 free; kA and kG wanted and due). The kept races are the windows the races were first
 * planted for: two claimers of kG, two claimers of seat 3, and a late settlement of kB racing its reclaim.
 *
 * Features: a write waited, a claim lost its item, a claim lost its seat.
 *
 * A claim whose lease meets one the other committed at the seat, unseen by its statement's snapshot, is refused
 * transiently, an UnseenOccupant (adapter/outcomes unseenOccupantRefusal), and its holder runs the claim again exactly
 * once: run again, it reads the other's lease and the seat key refuses it, so the claim lost its seat and its holder
 * picks again. The refusal proves the other's commit, its one commit, and the blocker commits nothing, so the rerun runs
 * alone, and a rerun refused again is a defect.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { steeredAtList } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type QueueFeature,
	raceGen,
	runRace,
	runs,
	raceAims
} from "#test/schedules/queue/queue.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/**
 * The work queue's races every race of two workers' claims and settlements is serializable.
 *
 * Its pre-conversion budget: runs runs, coverage cases runs (test/schedules/queue/queue.test.ts at d8eed1786).
 */
export const theWorkQueuesRacesEveryRaceOfTwoWorkersClaimsAndSettlementsIsSerializable =
	property.explore(steeredAtList(raceGen, raceAims), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"a write waited",
			"a claim lost its item",
			"a claim lost its seat"
		] satisfies ReadonlyArray<Reached<QueueFeature>>,
		check:
			({ substrate }, c: Case<QueueFeature>) =>
			(race) =>
				runRace(race, c).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "serializability: the race's writes run alone in a real-time order answer and leave what the run did"
		},
		budget: { floor: Math.ceil(runs / 4), steered: runs },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/tables.ts",
				original:
					'\t\tdeclareInline(inline, relation, constraint)\n\t\tplans.push({ kind: "inlineKey"',
				replacement: '\t\tplans.push({ kind: "inlineKey"',
				why: "Candidate and range keys are planned but never declared: Leased's seat key on (resource, seat) stands nowhere, so the two claimers of seat 3 both commit a lease there, which no serial order of the claims does."
			}
		]
	})
