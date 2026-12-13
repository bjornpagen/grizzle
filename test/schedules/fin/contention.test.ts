/**
 * Two READ COMMITTED grizzle writers appending to one stored owner's family, every interleaving, beside a blocker: each
 * writer (`app` opened twice) applies a ChangeSet that inserts a member of owner 0, run again after each
 * TransientFailure until it answers, as an application runs it, and its flight borrows Owner's unit at owner 0
 * exclusively, as a served write of the owner's count and its member does. The blocker, a session of the owner, takes
 * Member IN SHARE MODE and commits, writing nothing, so an append issued while it holds waits inside its flight on its
 * member insert with its borrow held, and an append issued then waits on that borrow. A direct SQL writer of the family
 * takes no borrow and is unordered against them (docs/errors-and-concurrency.md "READ COMMITTED writes", Direct SQL), so every append is
 * served. Either append is lawful before or after the other.
 *
 * - **The interleaving model:** a run is allowed exactly when both appends answer accepted on their first try and the
 *   blocker commits, since each append's borrow of owner 0 waits for the other's to end, so neither reads the family
 *   the other is writing; and the state read back holds the families theorem (theorem.ts), owner 0's family holding
 *   its first member and then both appends in commit order. Some interleaving shows an append waiting on the other's
 *   borrow.
 * - **Every interleaving** of the blocker's moves and each append's one (the library's interleave, `every`, every move
 *   on the family's relations, so no two moves commute and every order runs).
 */
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { contendedRig, contentionCase } from "#test/schedules/fin/contention.fixtures.ts"
import { everyInterleaving } from "#test/support/schedules/interleave.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * In every interleaving both grizzle appends are accepted on their first try and stored at distinct slots in commit
 * order, on its own clone of the rig, installed once per member, where the search installed it.
 *
 * Its pre-conversion budget: every interleaving (test/schedules/fin/contention.test.ts at 948630c1c).
 */
export const inEveryInterleavingBothGrizzleAppendsAreAcceptedAndStoredAtDistinctSlotsInCommitOrder =
	property.exhaust(everyInterleaving, {
		needs: { rigged: Substrate.fresh(contendedRig) },
		situations: [],
		check:
			({ rigged }) =>
			() =>
				rigged.pipe(
					Effect.flatMap((taken) =>
						Effect.provideService(contentionCase(taken), Substrate, taken.substrate)
					),
					Effect.scoped
				),
		oracle: {
			kind: "specification",
			name: "the interleaving model: both grizzle appends accepted on their first try, the blocker committing, and the families theorem over the state read back"
		},
		box: "every interleaving of the blocker's moves, its LOCK of Member IN SHARE MODE and its COMMIT, and each grizzle append's one",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/borrow/function.ts",
				original:
					'\t\t\t\twhens: [{ when: exclusive, result: call("pg_advisory_xact_lock", [id]) }],',
				replacement:
					'\t\t\t\twhens: [{ when: exclusive, result: call("pg_advisory_xact_lock_shared", [id]) }],',
				why: "The borrow function takes an exclusive borrow's lock shared: both appends hold Owner's unit at owner 0 at once, wait together on the blocker's lock of Member, and after it commits read one count, so one append meets the other's slot and is refused, answering only on a second try."
			}
		]
	})
