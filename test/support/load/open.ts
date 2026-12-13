/**
 * A load session of a test's installation as a deploying program opens one (adapter/load/run.ts openLoadSession): the login's,
 * over the DbConfig its served fixture's layer reads (served-db.ts servedFixture, worlds.ts servedConfigOf), on the
 * machine grizzle's one reader of it states (cli/machine.ts loadMachine), for the scope.
 */
import { Effect } from "effect"
import { openLoadSession } from "#adapter/load/run.ts"
import { loadMachine } from "#cli/machine.ts"
import type { AnyLogin } from "#compiler/public/schema.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { clusterConnection } from "#test/support/pg.ts"
import { servedFixture } from "#test/support/served-db.ts"
import { servedConfigOf } from "#test/support/worlds.ts"

/** `login`'s load session over `installed`, on the machine the test runs on. */
export const loginLoad = (installed: Installed, login: AnyLogin) =>
	Effect.gen(function* () {
		const served = yield* servedFixture(installed, login)
		const machine = yield* loadMachine
		return yield* openLoadSession(
			servedConfigOf(
				clusterConnection(installed.cluster, installed.database, installed.as(login).password),
				served.login
			),
			machine
		)
	})
