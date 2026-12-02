/**
 * Two READ COMMITTED writers appending to one stored owner's family, every interleaving: a direct writer running the
 * direct-writer protocol for an append to owner 0's counted family (its borrow of Owner's unit at owner 0, exclusive, as
 * a served write of the owner's count and its member takes it (schedules/borrow.ts directBorrow), the count read, the
 * count update, the successor of the member before the new slot set to that slot, and the member insert at the slot
 * the count gives, its own slot its successor, then COMMIT), and a grizzle writer applying a ChangeSet that inserts a
 * member of owner 0, run again after each TransientFailure until it answers, as an application runs it. Either append
 * is lawful before or after the other.
 *
 * - **The interleaving model:** a run is allowed exactly when the grizzle write answers accepted on its first try and
 *   the direct writer commits, since each writer's borrow of owner 0 waits for the other's to end, so neither reads the
 *   family the other is writing; and the state read back holds the families theorem (theorem.ts), owner 0's family
 *   holding its first member and then every committed append in commit order.
 * - **Every interleaving** of the direct writer's five moves and the grizzle write's one (the library's interleave,
 *   `every`, every move on the family's relations, so no two moves commute and every order runs), some of which block
 *   one writer on the other's borrow until it commits.
 */
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { contendedRig, contentionCase } from "#test/schedules/fin/contention.fixtures.ts"
import { everyInterleaving } from "#test/support/schedules/interleave.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * In every interleaving the grizzle write is accepted on its first try, the direct writer commits, and both appends are
 * stored at distinct slots in commit order, on its own clone of the rig, installed once per member, where the search
 * installed it.
 *
 * Its pre-conversion budget: every interleaving (test/schedules/fin/contention.test.ts at 948630c1c).
 */
export const inEveryInterleavingTheGrizzleWriteIsAcceptedAndBothAppendsAreStoredAtDistinctSlotsInCommitOrder =
	property.exhaust(everyInterleaving, {
		needs: { rigged: Substrate.fresh(contendedRig) },
		situations: [],
		check:
			({ rigged }) =>
			() =>
				Effect.scoped(
					Effect.flatMap(rigged, (taken) =>
						Effect.provideService(contentionCase(taken), Substrate, taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "the interleaving model: the grizzle write accepted on its first try, the direct writer committing, and the families theorem over the state read back"
		},
		box: "every interleaving of the direct writer's five moves, its borrow first, and the grizzle write's one",
		kept: [],
		kills: [
			{
				file: "test/schedules/fin/contention.fixtures.ts",
				original: "\t\t\t\t\t\tborrow,\n",
				replacement: "",
				why: "The direct append takes no borrow of owner 0: the grizzle append, holding Owner's unit, blocks on the direct writer's owner row inside its one statement and reads the family's stale snapshot after that commit, refused where its borrow would have waited for the direct writer to end."
			}
		]
	})
