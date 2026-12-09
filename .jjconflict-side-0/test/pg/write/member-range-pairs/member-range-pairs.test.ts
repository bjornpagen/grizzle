/**
 * A family member's range primary key is held by its law within one write and against its stored rows, never read as
 * another call's commit, on PostgreSQL 19: over Stay, keyed by its room and a range of nights and a member of its Room's
 * counted family, rooms 1 and 2 stored and a stay of room 1 over [0, 4), then one write asking for one stay or two, as
 * an insert, an insert of each by a member of its own, a put, or a replace (a deletion of the stored stay and an insert
 * in one stratum). A member's write states its facts from arrays (a member's write by a query is refused at compile,
 * write/frontend/compile.ts), so the host refuses a pair of them at the key before any SQL, across the stratum's members
 * of the relation (write/normalize/normalize.ts hostPaired, insert/unique.ts arbiterPairs). A stored stay one of them
 * overlaps the family's INSERT gate refuses (write/family/statements.ts candidateGate): it probes the arbiter under the
 * statement's snapshot, its pairs the statement's too, since a family's candidates hold values the statement draws (a
 * tree's starts, a sequence's indexes), which no host check reads; without it the INSERT meets the stored row at the
 * exclusion constraint, a 23P01 that write/insert/unique.ts unseenAt names an unseen occupant's, a TransientFailure
 * which every rerun meets again.
 *
 * The model: two asked stays overlapping at the key are refused, whatever the form, Stay unchanged; an insert asking for
 * a stay overlapping the stored one and not it is refused; otherwise an insert adds what it asks for, a put keeps the
 * stored stay where nothing it asks for overlaps it, and a replace leaves exactly what it asks for; a write that leaves
 * the stored stay alone is no change. Each refusal names the key's law alone, Stay after each write is the model's, and
 * each room counts its own stays.
 *
 * Each case runs once on a fresh installation (one attempt, never retried), so a TransientFailure is the case's
 * failure. Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type MemberPairsFeature,
	memberPairsGen,
	runMemberPairs
} from "#test/pg/write/member-range-pairs/member-range-pairs.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A member's range key is held by its law within one write and against its stored rows, by an insert, a put and a replace. */
export const aMembersRangeKeyIsHeldByItsLawWithinOneWriteAndAgainstItsStoredRows = property.exhaust(
	finite(memberPairsGen),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"insert: refused for a pair within it",
			"insert: refused at the stored stay",
			"insert: accepted",
			"insert: no change",
			"inserts: refused for a pair within it",
			"inserts: refused at the stored stay",
			"inserts: accepted",
			"inserts: no change",
			"put: refused for a pair within it",
			"put: accepted",
			"put: no change",
			"replace: refused for a pair within it",
			"replace: accepted",
			"replace: no change"
		] satisfies ReadonlyArray<Reached<MemberPairsFeature>>,
		check:
			({ substrate }, c: Case<MemberPairsFeature>) =>
			(drawn) =>
				Effect.provideServiceEffect(
					runMemberPairs(drawn, (f) => c.note(f)),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "specification",
			name: "a range key's law over a family member: no two stays of a room overlap, a write that would break it refused by it, Stay and each room's count as each form leaves them"
		},
		box: "rooms 1 and 2 and a stored stay of room 1 over [0, 4), Stay a counted family of Room; an insert, an insert of each, a put or a replace asking, from arrays, for that stay again, one overlapping it (but by a put), two of room 1 adjacent, two of room 1 overlapping, or the same two ranges in two rooms",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/family/statements.ts",
				original:
					'\t\tchecks: [{ object: uniques.arbiter, pairs: "statement", witness: "every" }, ...uniques.checks]\n',
				replacement: "\t\tchecks: uniques.checks\n",
				why: "A member's stay overlapping the stored one, its range key's arbiter unprobed: the family's INSERT meets the stored row at the exclusion constraint, a 23P01 unseenAt reads as an unseen occupant's commit, transient, which every rerun meets again, where the key's law refuses it."
			}
		]
	}
)
