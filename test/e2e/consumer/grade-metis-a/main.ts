/**
 * GRADE's metis program, as metis's publisher calls grizzle: one command per run, its outcome one JSON line.
 *
 *   node main.ts publish <package hex> <path> <identifier> <digest hex>   one document (refused if its key is taken)
 *   node main.ts rubric <family> <version> <body>                         one rubric version
 *   node main.ts documents <package hex>                                  the package's documents
 *   node main.ts versions <family>                                        the family's versions
 */

import { Deadline, NodeDb, principal, type QueryDb, read, write } from "@bjornpagen/grizzle/run"
import { Duration, Effect } from "effect"
import { documentsOf, metisApp, publish, publisher, versionsOf } from "./qti.schema.g.js"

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

const db = NodeDb.layer({
	login: metisApp,
	connection: {
		host: env("PGHOST"),
		port: Number(env("PGPORT")),
		database: env("PGDATABASE"),
		user: env("PGUSER")
	},
	deploymentId: "grade-metis"
})
const who = principal(publisher, {})
const run = <A, E>(effect: Effect.Effect<A, E, QueryDb | Deadline>): Promise<A> =>
	Effect.runPromise(effect.pipe(Deadline.within(Duration.seconds(30)), Effect.provide(db)))

const [command, a = "", b = "", c = "", d = ""] = process.argv.slice(2)
switch (command) {
	case "publish":
		print({
			command,
			value: await run(
				settled(
					write(
						publish,
						{ documents: [{ package: a, path: b, identifier: c, digest: d }], rubrics: [] },
						who
					)
				)
			)
		})
		break
	case "rubric":
		print({
			command,
			value: await run(
				settled(
					write(
						publish,
						{ documents: [], rubrics: [{ family: a, version: BigInt(b), body: c }] },
						who
					)
				)
			)
		})
		break
	case "documents":
		print({ command, value: await run(read(documentsOf, { package: a }, who)) })
		break
	case "versions":
		print({ command, value: await run(read(versionsOf, { family: a }, who)) })
		break
	default:
		throw new Error(`no command ${String(command)}`)
}
