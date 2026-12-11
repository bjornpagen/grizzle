/**
 * The module a CLI child process loads through the grizzle.config.ts that support.ts writes: that configuration awaits
 * configModule at its top level. The child is the one process that reads a member: the spec on disk names its member by
 * port (support.ts PersistedSpec), where an in-process command line is given the member its test holds.
 */
import { caVariable } from "@bjornpagen/testing/pg"
import * as NodeServices from "@effect/platform-node/NodeServices"
import { Config, ConfigProvider, Effect, FileSystem, Option } from "effect"
import type { GrizzleConfig } from "#adapter/types/config.ts"
import { trustedJson } from "#compiler/core/trusted.ts"
import { memberAt as clusterMemberAt } from "#test/support/cluster.ts"
import {
	commandConnections,
	type ConfigSpec,
	configOf,
	harnessCaVariable,
	type PersistedSpec,
	specFileName
} from "#test/support/pg/cli/support.ts"
import { budgeted, connectionBudget } from "#test/support/substrate/budget.ts"

/**
 * The member of grizzle's local cluster at `port`, read once: the member a spec's connection names by its port, so the
 * child connects with that member's CA and migration identity's password, its reads taking the CA from
 * harnessCaVariable where it names one; that member alone is read (cluster.ts memberAt). A port no member is at fails,
 * naming the members' ports.
 */
const memberAt = (port: number) =>
	Config.String(harnessCaVariable).pipe(
		Config.option,
		Effect.orDie,
		Effect.flatMap((named) => {
			const read = clusterMemberAt(port)
			return Option.match(named, {
				onNone: () => read,
				onSome: () =>
					Effect.provideService(
						read,
						ConfigProvider.ConfigProvider,
						ConfigProvider.mapInput(ConfigProvider.fromEnv(), (path) =>
							path.length === 1 && path[0] === caVariable ? [harnessCaVariable] : path
						)
					)
			})
		})
	)

/**
 * The spec in `dir` as the child holds it: grizzle.spec.json's, a member connection's member read at its port
 * (memberAt), with a budget of commandConnections as a member of a spec holds one; the configuration gives the command
 * line a budget of its own of that width (support.ts configOf).
 */
const specIn = (dir: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const text = yield* fs.readFileString(`${dir}/${specFileName}`)
		const persisted = trustedJson<PersistedSpec>(text)
		const connection = persisted.connection
		switch (connection.kind) {
			case "offline": {
				const spec: ConfigSpec = { schemas: persisted.schemas, connection }
				return spec
			}
			case "member": {
				const reached = yield* memberAt(connection.port)
				const spec: ConfigSpec = {
					schemas: persisted.schemas,
					connection: {
						kind: "member",
						member: budgeted(reached, connectionBudget(commandConnections)),
						database: connection.database,
						as: connection.as
					}
				}
				return spec
			}
		}
	})

/** The configuration of the spec in `dir`, as a grizzle.config.ts awaits it at its top level (support.ts configOf). */
export const configModule = (dir: string): Promise<GrizzleConfig> =>
	Effect.runPromise(specIn(dir).pipe(Effect.map(configOf), Effect.provide(NodeServices.layer)))
