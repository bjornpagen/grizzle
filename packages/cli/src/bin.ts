#!/usr/bin/env -S node --disable-proto=delete --disable-sigusr1
/**
 * The `grizzle` program: the command line (main.ts) run with Node's services, the engine packaged for the platform
 * and architecture this process runs on, its arguments after the program's own and its working directory. The one
 * module that reads the process.
 */

import { type AdminTls, AdminTlsConfig } from "@bjornpagen/grizzle-run"
import * as NodeServices from "@effect/platform-node/NodeServices"
import { Config, Console, Effect, FileSystem, Option, String as Str } from "effect"
import { packagedEngineSource } from "#cli/engine.ts"
import { runCli } from "#cli/main.ts"

const adminTlsFromEnv: Effect.Effect<AdminTls, string, FileSystem.FileSystem> = Effect.gen(
	function* () {
		const mode = yield* Config.option(Config.String("PGSSLMODE")).pipe(
			Effect.mapError((err) => `reading PGSSLMODE: ${err.message}`)
		)
		const rootCert = yield* Config.option(Config.String("PGSSLROOTCERT")).pipe(
			Effect.mapError((err) => `reading PGSSLROOTCERT: ${err.message}`)
		)
		const host = yield* Config.option(Config.String("PGHOST")).pipe(
			Effect.mapError((err) => `reading PGHOST: ${err.message}`)
		)
		if (
			Option.isNone(rootCert) ||
			rootCert.value === "" ||
			(Option.isSome(host) && Str.startsWith("/")(host.value)) ||
			Option.isNone(mode)
		) {
			return { tag: "Default" }
		}
		const sslMode = mode.value
		if (
			sslMode !== "prefer" &&
			sslMode !== "require" &&
			sslMode !== "verify-ca" &&
			sslMode !== "verify-full"
		) {
			return { tag: "Default" }
		}
		const fs = yield* FileSystem.FileSystem
		const ca = yield* fs
			.readFileString(rootCert.value)
			.pipe(Effect.mapError((err) => `reading PGSSLROOTCERT ${rootCert.value}: ${err.message}`))
		return sslMode === "verify-ca" ? { tag: "VerifyCa", ca } : { tag: "VerifyFull", ca }
	}
)

process.exitCode = await Effect.runPromise(
	runCli(
		process.argv.slice(2),
		process.cwd(),
		packagedEngineSource(process.platform, process.arch)
	).pipe(
		Effect.provideServiceEffect(AdminTlsConfig, adminTlsFromEnv),
		Effect.catch((detail) => Console.error(`grizzle: ${detail}`).pipe(Effect.as(1))),
		Effect.provide(NodeServices.layer)
	)
)
