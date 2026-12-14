#!/usr/bin/env -S node --disable-proto=delete --disable-sigusr1
/**
 * The `grizzle` program: the command line (main.ts) run with Node's services, the engine packaged for the platform
 * and architecture this process runs on, its arguments after the program's own and its working directory. The one
 * module that reads the process.
 */

import * as NodeServices from "@effect/platform-node/NodeServices"
import { Effect } from "effect"
import { packagedEngine } from "#cli/engine.ts"
import { runCli } from "#cli/main.ts"

process.exitCode = await Effect.runPromise(
	runCli(process.argv.slice(2), process.cwd(), packagedEngine(process.platform, process.arch)).pipe(
		Effect.provide(NodeServices.layer)
	)
)
