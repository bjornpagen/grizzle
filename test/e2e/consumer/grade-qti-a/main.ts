/**
 * GRADE's qti program, as QTI-service's loader and reader call grizzle (Timeback's loadWrite and modulePathsOf): one
 * command per run, its outcome one JSON line.
 *
 *   node main.ts load <config digest hex> <module> <path>   one media file and its module path
 *   node main.ts paths <config digest hex>                  the module paths under that digest
 */

import { Deadline, NodeDb, principal, read, write } from "@bjornpagen/grizzle/run"
import { Duration, Effect } from "effect"
import {
	loadModulePaths,
	loader,
	modulePathsOf,
	reader,
	timebackLoaderApp,
	timebackReaderApp
} from "./timeback.schema.g.js"

const env = (name: string): string => {
	const value = process.env[name]
	if (value === undefined || value === "") {
		throw new Error(`the environment names no ${name}`)
	}
	return value
}

const print = (outcome: unknown): void => {
	process.stdout.write(
		`${JSON.stringify(outcome, (_, v) => (typeof v === "bigint" ? v.toString() : v))}\n`
	)
}

/** A write's outcome: committed, or refused by a named constraint, as one JSON value. */
const settled = <A, R>(
	effect: Effect.Effect<A, { readonly _tag: string; readonly constraint?: string }, R>
) =>
	effect.pipe(
		Effect.as({ refused: false as const }),
		Effect.catchTag("Refused", (e: { readonly constraint: string }) =>
			Effect.succeed({ refused: true as const, constraint: e.constraint })
		)
	)

const connection = () => ({
	host: env("PGHOST"),
	port: Number(env("PGPORT")),
	database: env("PGDATABASE"),
	user: env("PGUSER")
})
const [command, digest = "", module = "", path = ""] = process.argv.slice(2)
switch (command) {
	case "load":
		print({
			command,
			value: await Effect.runPromise(
				settled(
					write(
						loadModulePaths,
						{
							mediaFiles: [{ extension: "json", mediaDigest: digest }],
							modulePaths: [{ configDigest: digest, module, path }]
						},
						principal(loader, {})
					)
				).pipe(
					Deadline.within(Duration.seconds(30)),
					Effect.provide(
						NodeDb.layer({
							login: timebackLoaderApp,
							connection: connection(),
							deploymentId: "grade-qti"
						})
					)
				)
			)
		})
		break
	case "paths":
		print({
			command,
			value: await Effect.runPromise(
				read(modulePathsOf, { digests: [{ configDigest: digest }] }, principal(reader, {})).pipe(
					Deadline.within(Duration.seconds(30)),
					Effect.provide(
						NodeDb.layer({
							login: timebackReaderApp,
							connection: connection(),
							deploymentId: "grade-qti"
						})
					)
				)
			)
		})
		break
	default:
		throw new Error(`no command ${String(command)}`)
}
