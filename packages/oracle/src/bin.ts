#!/usr/bin/env -S node --disable-proto=delete --disable-sigusr1
import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient"
import * as NodeRuntime from "@effect/platform-node/NodeRuntime"
import * as NodeServices from "@effect/platform-node/NodeServices"
import { Config, Console, Effect } from "effect"
import { oracle } from "#oracle/main.ts"

/**
 * The `oracle` command, the one entry point: it reads its arguments and the account's environment (its home, its
 * runtime directory and its name), and exits with the command's status, 2 for a usage it refuses, 1 for a failure.
 */
const main = Effect.gen(function* () {
	const user = yield* Config.String("HOME")
	const runtime = yield* Config.String("XDG_RUNTIME_DIR")
	const account = yield* Config.String("USER")
	const args = yield* Effect.sync((): ReadonlyArray<string> => process.argv.slice(2))
	const checkout = `${import.meta.dirname}/../../..`
	const status = yield* oracle(
		{ user, root: `${user}/.cache/grizzle/oracle`, checkout, runtime, pid: process.pid },
		account,
		args
	)
	yield* Effect.sync(() => {
		process.exitCode = status
	})
}).pipe(
	Effect.catchTag("OracleError", (e) =>
		Effect.andThen(
			Console.error(e.message),
			Effect.sync(() => {
				process.exitCode = e.reason._tag === "UsageRefused" ? 2 : 1
			})
		)
	)
)

NodeRuntime.runMain(main.pipe(Effect.provide([NodeServices.layer, NodeHttpClient.layerUndici])))
