/**
 * A load session of a test's substrate as a deploying program opens one (adapter/load/run.ts openLoad): the
 * installation owner's, over the substrate's migration connection, on the machine grizzle's one reader of it states
 * (cli/machine.ts loadMachine), for the scope.
 */
import { Effect } from "effect"
import { openLoad } from "#adapter/load/run.ts"
import { loadMachine } from "#cli/machine.ts"
import { migrationConnection } from "#test/support/pg/migrate/support.ts"
import { ownerCredentials } from "#test/support/substrate/session.ts"
import type { SubstrateShape } from "#test/support/substrate/substrate.ts"

/** The owner's load session of `s`, on the machine the test runs on. */
export const ownerLoad = (s: SubstrateShape) =>
	Effect.flatMap(loadMachine, (machine) =>
		openLoad(migrationConnection(s, ownerCredentials(s.cluster)), machine)
	)
