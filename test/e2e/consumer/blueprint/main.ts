/**
 * The Blueprint end-to-end consumer's program, as metis would write it: the generated module's programs run through
 * grizzle's runtime on the database the environment names. One command per run, its outcome one JSON line on standard
 * output:
 *
 *   node main.ts load <release>      loadRelease as releaseAdmin, an admin
 *   node main.ts cutOver <release>   cutOver as releaseAdmin, an admin
 *   node main.ts current             currentRelease as builder, an editor
 */

import { Deadline, NodeDb, principal, type QueryDb, read, write } from "@bjornpagen/grizzle/run"
import { Duration, Effect, type Layer } from "effect"
import {
	blueprint_app,
	builder,
	currentRelease,
	cutOver,
	loadRelease,
	releaseAdmin,
	standards_admin
} from "./standards.schema.g.js"

const env = (name: string): string => {
	const value = process.env[name]
	if (value === undefined || value === "") {
		throw new Error(`the environment names no ${name}`)
	}
	return value
}

const connection = {
	host: env("PGHOST"),
	port: Number(env("PGPORT")),
	database: env("PGDATABASE"),
	user: env("PGUSER")
}

const run = <A, E>(
	db: Layer.Layer<QueryDb>,
	effect: Effect.Effect<A, E, QueryDb | Deadline>
): Promise<A> =>
	Effect.runPromise(effect.pipe(Deadline.within(Duration.seconds(30)), Effect.provide(db)))

const admin = NodeDb.layer({ login: standards_admin, connection, deploymentId: "e2e" })
const app = NodeDb.layer({ login: blueprint_app, connection, deploymentId: "e2e" })
const anAdmin = principal(releaseAdmin, { sub: "user_admin", role: "admin" })
const anEditor = principal(builder, { sub: "user_x", role: "editor" })

const print = (outcome: unknown): void => {
	process.stdout.write(
		`${JSON.stringify(outcome, (_, v) => (typeof v === "bigint" ? v.toString() : v))}\n`
	)
}

const [command, release = ""] = process.argv.slice(2)
switch (command) {
	case "load": {
		print({ command, value: await run(admin, write(loadRelease, { release }, anAdmin)) })
		break
	}
	case "cutOver": {
		print({ command, value: await run(admin, write(cutOver, { release }, anAdmin)) })
		break
	}
	case "current": {
		print({ command, value: await run(app, read(currentRelease, {}, anEditor)) })
		break
	}
	default:
		throw new Error(`no command ${String(command)}: load, cutOver or current`)
}
