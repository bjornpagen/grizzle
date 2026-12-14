/**
 * `grizzle migrate` and `grizzle drift` bind every target before they connect (adapter/migrate/apply.ts
 * withCheckedSession): a target set the binding refuses is refused as the input it is, at stage input, with no
 * connection opened, however the connection would fare.
 *
 * - **Property:** each entrypoint, applyMigrations and checkDriftOf, handed two targets of one schema (InputRefused
 *   `repeatedSchema`) and a connection to a Unix socket no server listens on, fails with the input's refusal, never
 *   ConnectRefused.
 * - **Box, exhausted:** both entrypoints.
 * - **Oracle:** specification: the refusal the parse alone gives the targets (checkTargets).
 * - **Kills:** drift connecting before it parses, as it did.
 * - **Features:** each entrypoint.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import pgDriver from "pg"
import { applyMigrations, checkDriftOf } from "#adapter/migrate/apply.ts"
import { type CommittedTarget, committedTarget } from "#adapter/migrate/input.ts"
import { succeeded } from "#test/support/assert.ts"
import { noLockWait } from "#test/support/migrate/lock-wait.ts"
import { parsedConnection } from "#test/support/pg.ts"
import { firstShop } from "#test/unit/adapter/migrate.fixtures.ts"

type Entry = "migrate" | "drift"

/** A connection over a Unix socket in a directory that does not exist, which no server listens on. */
const nowhere = parsedConnection(
	{
		driver: pgDriver,
		transport: {
			kind: "unixSocket",
			directory: "/nonexistent/grizzle-parse-before-connect",
			port: 5432
		},
		database: "nowhere",
		roleSpace: { kind: "stems" }
	},
	"migrator"
)

/** One schema's target twice: the binding refuses the second (InputRefused repeatedSchema). */
const repeated = (): ReadonlyArray<CommittedTarget> => {
	const target = succeeded(committedTarget({ snapshot: firstShop, folders: [] }))
	return [target, target]
}

const run = (entry: Entry) => {
	const input = {
		connection: nowhere,
		targets: repeated(),
		formerRoles: { kind: "unstated" } as const
	}
	return entry === "migrate"
		? Effect.asVoid(applyMigrations(input, noLockWait))
		: checkDriftOf(input)
}

/** Each entrypoint refuses a target set its parse refuses as that input, before it connects. */
export const migrateAndDriftRefuseATargetTheParseRefusesBeforeTheyConnect = property.exhaust(
	finite((source) => source.draw(element(["migrate", "drift"] as const))),
	{
		needs: {},
		box: "both entrypoints",
		situations: ["migrate", "drift"] satisfies ReadonlyArray<Reached<Entry>>,
		check: (_, c: Case<Entry>) => (entry) =>
			Effect.gen(function* () {
				c.note(entry)
				const refused = yield* Effect.flip(run(entry))
				assert.deepEqual(
					{
						stage: refused.stage,
						reason: refused.reason._tag,
						faults:
							refused.reason._tag === "InputRefused"
								? Arr.join(
										Arr.map(refused.reason.faults, (f) => f.kind),
										", "
									)
								: ""
					},
					{ stage: "input", reason: "InputRefused", faults: "repeatedSchema" },
					`${entry}: ${refused.message}`
				)
			}),
		oracle: { kind: "specification", name: "the refusal the parse alone gives the targets" },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/migrate/apply.ts",
				original:
					"\t\tconst checked = yield* Effect.fromResult(\n\t\t\tcheckTargets(input.targets, connectionInstallation(input.connection))\n\t\t)\n\t\tconst session = yield* openMigrationSession(input.connection)\n",
				replacement:
					"\t\tconst session = yield* openMigrationSession(input.connection)\n\t\tconst checked = yield* Effect.fromResult(\n\t\t\tcheckTargets(input.targets, connectionInstallation(input.connection))\n\t\t)\n",
				why: "migrate and drift connect before they parse, so a target set the parse refuses is refused as a connection that failed, ConnectRefused."
			}
		]
	}
)
