/**
 * GRADE's analytics program, as analytics-copy calls grizzle: one command per run, its outcome one JSON line.
 *
 *   node main.ts record <generation> <learner> <sitting> <question> <occurrence> <answeredAt> <revision>   one answer
 *   node main.ts answers <learner>                                                             the learner's answers
 */

import { Deadline, NodeDb, principal, type QueryDb, read, write } from "@bjornpagen/grizzle/run"
import { Duration, Effect } from "effect"
import { analyticsApp, answersOf, copier, record } from "./warehouse.schema.g.js"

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
	login: analyticsApp,
	connection: {
		host: env("PGHOST"),
		port: Number(env("PGPORT")),
		database: env("PGDATABASE"),
		user: env("PGUSER")
	},
	deploymentId: "grade-analytics"
})
const who = principal(copier, {})
const run = <A, E>(effect: Effect.Effect<A, E, QueryDb | Deadline>): Promise<A> =>
	Effect.runPromise(effect.pipe(Deadline.within(Duration.seconds(30)), Effect.provide(db)))

const [
	command,
	generation = "",
	learner = "",
	sitting = "",
	question = "",
	occurrence = "",
	answeredAt = "",
	revision = ""
] = process.argv.slice(2)
switch (command) {
	case "record":
		print({
			command,
			value: await run(
				settled(
					write(
						record,
						{
							answers: [
								{
									generation: BigInt(generation),
									learner,
									sitting,
									question,
									occurrence: BigInt(occurrence),
									revision: BigInt(revision),
									answeredAt
								}
							]
						},
						who
					)
				)
			)
		})
		break
	case "answers":
		print({ command, value: await run(read(answersOf, { learner: generation }, who)) })
		break
	default:
		throw new Error(`no command ${String(command)}`)
}
