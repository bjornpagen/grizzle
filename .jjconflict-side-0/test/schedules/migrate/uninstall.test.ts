/**
 * `grizzle uninstall` beside a running `grizzle migrate` of the same installation, on PostgreSQL 19: every interleaving
 * of their steps leaves the installation whole or gone, never part of it (adapter/migrate/uninstall.ts
 * uninstallOnSession, apply-lock.ts lockedStep).
 *
 * Both take the installation's apply lock first, migrate for its whole apply and uninstall before it reads anything,
 * so whichever finds the other holding it is refused as busy (ApplyBusy) before it changes anything. A case drafts a
 * first install of an installation of its own, Note with the login `desk` and its roles `scribe` and `reader`, and
 * runs the migrate of it and the uninstall of it, each on a session of its own as the migration identity, each step
 * of each (a flight, migrate/session.ts) waiting for its turn, so the case's schedule decides which runs next wherever
 * both wait, a step running alone.
 *
 * Oracle: the specification, read off PostgreSQL's catalog (uninstall.fixtures.ts uninstallRace): each command applies
 * or is refused as busy, never both refused; each that ran unrefused took its steps; and the installation is left
 * gone where the migrate was refused, whole where the uninstall was, else as the one that ended last left it: whole,
 * its drift check admitting the catalog, or gone, no role of it in the cluster and none of its schemas in the
 * database.
 *
 * Box, exhausted: every interleaving of the migrate's steps and the uninstall's (uninstall.fixtures.ts schedules).
 * Features: each command refused as busy, and each order of two that both ran.
 *
 * Beside it: an uninstall on a session whose first step, which tries the apply locks and reads under them
 * (apply-lock.ts lockedStep), loses its connection is refused as that step's own reason, LocksUnread, and the
 * installation stands whole (uninstall.fixtures.ts uninstallFirstStepLost).
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type LostFeature,
	lostWays,
	type RaceFeature,
	schedules,
	uninstallFirstStepLost,
	uninstallRace
} from "#test/schedules/migrate/uninstall.fixtures.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

/** An uninstall beside a running migrate of its installation leaves it whole or gone, in every interleaving of their steps. */
export const anUninstallBesideARunningMigrateLeavesTheInstallationWholeOrGoneInEveryInterleaving =
	property.exhaust(finite(schedules), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"the uninstall refused as busy",
			"the migrate refused as busy",
			"the uninstall before the migrate",
			"the migrate before the uninstall"
		] satisfies ReadonlyArray<Reached<RaceFeature>>,
		check:
			({ substrate }, c: Case<RaceFeature>) =>
			(decisions) =>
				uninstallRace(decisions).pipe(
					Effect.map((reached) => c.note(reached)),
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "each command applies or is refused as busy, and the installation is whole (its drift check) or gone (its roles and schemas), as their outcomes say"
		},
		box: "every interleaving of the steps of a first install's migrate and of its uninstall",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/migrate/apply-lock.ts",
				original:
					"\t\t\theld ? Result.void : new ApplyBusy({ schema: tried.schema }).pipe(stopped, Result.fail)\n",
				replacement: "\t\t\tResult.void\n",
				why: "Uninstall runs on beside a migrate that holds the apply lock: it drops the installation between the migrate's files, or misses what the migrate makes after it read the roles."
			}
		]
	})

/** An uninstall whose first step loses its connection is refused by that step's own reason and drops nothing. */
export const anUninstallWhoseFirstStepLosesItsConnectionIsRefusedAsLocksUnreadAndDropsNothing =
	property.exhaust(finite(lostWays), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: ["the transport failed", "the server ended the session"] satisfies ReadonlyArray<
			Reached<LostFeature>
		>,
		check:
			({ substrate }, c: Case<LostFeature>) =>
			(way) =>
				uninstallFirstStepLost(way).pipe(
					Effect.map((reached) => c.note(reached)),
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "the locked step's failure is its own reason (LocksUnread), and the installation stands whole (its drift check)"
		},
		box: "one installation, uninstalled on a session whose first step loses its connection, each way a connection is lost",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/migrate/apply-lock.ts",
				original: "\t\t(failure) => stopped(new LocksUnread({ schemas, failure }))\n",
				replacement:
					'\t\t(failure) => stopped(new LockUnread({ schema: Arr.join(schemas, ", "), failure }))\n',
				why: "The locked step's failure is reported as another reason than its own (as uninstall's copy of the lock protocol reported it as the installation's roles unread): a lost connection while taking the locks is misnamed."
			}
		]
	})
