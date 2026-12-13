/**
 * A range primary key's pairs within one described write are refused by the key's law, never read as another call's
 * commit, on PostgreSQL 19 (write/insert/protocol.ts buildInsert `arbiterChecks`): over Stay, keyed by its room and a
 * range of nights, a stay of room 1 over [0, 4) stored, then one write asking, by a described query of two rules, for
 * one stay or two, as an insert, a put, or a replace (a deletion of the stored stay and an insert in one stratum). The
 * host refuses an enumerated pair before any SQL (normalize.ts hostPaired); a described one it never sees, so the
 * INSERT's probe refuses it, where an INSERT proposing both would meet its own second row at the exclusion constraint,
 * a 23P01 that adapter/outcomes unseenOccupantRefusal reads as an unseen occupant, a TransientFailure exact only by
 * exhaustion: within one INSERT every pair is refused before it (insert/unique.ts unseenAt), and a stratum writes one
 * relation by one statement at a time (write/schedule/plan.ts realizationOf), so a rerun meets the same pair again.
 *
 * The model: two asked stays overlapping at the key are refused, whatever the form, Stay unchanged; an insert asking for
 * a stay overlapping the stored one and not it is refused; otherwise an insert adds what it asks for, a put keeps the
 * stored stay where nothing it asks for overlaps it, and a replace leaves exactly what it asks for; a write that leaves
 * the stored stay alone is no change. Each refusal names the key's law alone, and Stay after each write is the model's.
 *
 * Each case runs once on a fresh installation (one attempt, never retried), so a TransientFailure is the case's
 * failure. Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type PairsFeature,
	pairsGen,
	runPairs
} from "#test/pg/write/range-key-pairs/range-key-pairs.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A range key's pairs within one described write are refused by the key's law, by an insert, a put and a replace. */
export const aRangeKeysPairsWithinOneDescribedWriteAreRefusedByTheKeysLawByAnInsertAPutAndAReplace =
	property.exhaust(finite(pairsGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"insert: refused for a pair within it",
			"insert: refused at the stored stay",
			"insert: accepted",
			"insert: no change",
			"put: refused for a pair within it",
			"put: accepted",
			"put: no change",
			"replace: refused for a pair within it",
			"replace: accepted",
			"replace: no change"
		] satisfies ReadonlyArray<Reached<PairsFeature>>,
		check:
			({ substrate }, c: Case<PairsFeature>) =>
			(drawn) =>
				Effect.provideServiceEffect(
					runPairs(drawn, (f) => c.note(f)),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "specification",
			name: "a range key's law: no two stays of a room overlap, a write that would break it refused by it, Stay as each form leaves it"
		},
		box: "a stored stay of room 1 over [0, 4); an insert, a put or a replace asking, by a described query of two rules, for that stay again, one overlapping it, two of room 1 adjacent, two of room 1 overlapping, or the same two ranges in two rooms",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/insert/protocol.ts",
				original: '\t\trequested: { kind: "complete", arbiter, pairs },\n',
				replacement: '\t\trequested: { kind: "complete", arbiter, pairs: { kind: "none" } },\n',
				why: "A range key's pair within a described input proposed whole: the INSERT meets its own second row at the exclusion constraint, a 23P01 read as an unseen occupant's commit, transient, which every rerun meets again, where the key's law refuses it."
			},
			{
				file: "packages/engine/src/write/schedule/plan.ts",
				original:
					"\t\tnew Set(writes.map((w) => w.draft.action.info.relation.name)).size === writes.length\n",
				replacement: "\t\ttrue\n",
				why: "A replace's deletion and insert of Stay realized as sibling writes of one statement, each reading its starting snapshot: the insert takes the stored stay the deletion removes for a repeat and proposes none, so a replace of the stored stay by itself deletes it, and it refuses a stay overlapping the stored one by a row the statement deletes."
			}
		]
	})
