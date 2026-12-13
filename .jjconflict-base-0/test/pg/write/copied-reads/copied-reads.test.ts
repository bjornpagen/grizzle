/**
 * A member a stratum reads after the statement of its own that changes the member's owner is read as the stratum found
 * it, on PostgreSQL 19, where that statement rewrites the member's copy of the owner's column itself (ir/copies.ts,
 * write/family/copies.ts): a statement that would read the member inline after it, one the copy hop changed, reads it
 * from a carrier its stratum's first statement fills instead (write/schedule/plan.ts changedBefore, inlineSteps).
 *
 * Schema: Team(id, color, size), size the count of its players; Player(id, team, color), its color its team's, carried
 * by the containment riding the count's axis; and two sheets, Roster(id, color) and Uniform(id, color); all mutable,
 * each under the unit of its id. Stored: team 1 of color 5 with players 10 and 11, team 2 of color 6 with player 20.
 *
 * The box, exhausted: one stratum putting team 1 recolored 7 and team 3 afresh of color 8, given as an array or as a
 * query of a relation parameter's facts, beside the insertion of every player, each picked by a relation parameter,
 * with its color into a sheet: Uniform, whose statement runs after the put's, or Roster, whose runs before it, a
 * stratum ordering the actions no key orders by relation (write/frontend/schedule.ts canonicalActionOrder). The put of
 * an owner updates team 1 in place, its statement rewriting players 10 and 11's color, then inserts team 3
 * (write/schedule/plan.ts putOps). Each case installs the schema, stores the teams and players and applies its
 * ChangeSet once.
 *
 * Property, per case: the call is accepted; the sheet holds each player with the color it had before the call, 10 and
 * 11 of 5 and 20 of 6; Team holds teams 1 of 7, 2 of 6 and 3 of 8, of 2, 1 and 0 players; and Player holds 10 and 11
 * of color 7 and 20 of 6. Oracle: specification, every action of a stratum reads the state before it
 * (docs/reads-and-writes.md "Writes"). Kill: the members a copy hop reaches left out of what the statements before an
 * inline reader change, so Uniform beside a put given as an array, read inline after the put's update, holds players
 * 10 and 11 of color 7.
 *
 * Features: each way the teams are given and each place of the sheet.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	copiedGen,
	copiedSituations,
	runCopied
} from "#test/pg/write/copied-reads/copied-reads.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A member read after its owner's statement rewrote its copies is read as its stratum found it. */
export const aMemberReadAfterItsOwnersStatementRewroteItsCopiesIsReadAsItsStratumFoundIt =
	property.exhaust(finite(copiedGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: copiedSituations satisfies ReadonlyArray<
			Reached<(typeof copiedSituations)[number]>
		>,
		check:
			({ substrate }, k: Case<(typeof copiedSituations)[number]>) =>
			(c) =>
				Effect.provideServiceEffect(
					Effect.sync(() => {
						k.note(c.teams)
						k.note(c.sheet)
					}).pipe(Effect.andThen(runCopied(c))),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "specification",
			name: "every action of a stratum reads the state before it: the sheet each player's color before the call, the teams and players as the put leaves them"
		},
		box: "team 1 recolored and team 3 put afresh, as an array or a query of a relation parameter's, beside a sheet of every player's color whose statement runs after the put's or before it",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/schedule/plan.ts",
				original: "\tconst written = copiedInto(frontend.laws.copies, [\n",
				replacement: "\tconst written = new Set([\n",
				why: "The members a copy hop reaches left out of what the statements before an inline reader change: Uniform beside a put given as an array is read inline after the put's update rewrote team 1's players, 10 and 11 of color 7."
			}
		]
	})
