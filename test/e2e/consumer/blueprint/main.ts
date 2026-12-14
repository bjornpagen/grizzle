/**
 * The Blueprint end-to-end consumer's program, as metis would write it: the generated module's programs run through
 * grizzle's runtime on the database the environment names. One command per run, its outcome one JSON line on standard
 * output:
 *
 *   node main.ts load <release>      loadRelease as releaseAdmin, an admin: the release's load asked for
 *   node main.ts commit <release>    commitRelease as standardsLoader: the release loaded, holding no rows of its own
 *   node main.ts cutOver <release>   cutOver as releaseAdmin, an admin
 *   node main.ts current             currentRelease as builder, an editor
 */

import {
	type CopyDb,
	Deadline,
	load,
	NodeDb,
	PoolShare,
	principal,
	type QueryDb,
	read,
	write
} from "@bjornpagen/grizzle/run"
import { Duration, Effect, type Layer, Result } from "effect"
import {
	blueprint_app,
	builder,
	commitRelease,
	currentRelease,
	cutOver,
	loadRelease,
	releaseAdmin,
	standards,
	standards_admin,
	standardsLoader
} from "./standards.schema.g.js"

const env = (name: string): string => {
	const value = process.env[name]
	if (value === undefined || value === "") {
		throw new Error(`the environment names no ${name}`)
	}
	return value
}

const reached = (login: { readonly connections: number; readonly loadConnections: number }) => ({
	reach: { tag: "Socket", directory: env("PGHOST"), port: Number(env("PGPORT")), database: env("PGDATABASE") },
	credential: { tag: "Peer" },
	pool: Result.getOrThrow(PoolShare.of(login, 1))
}) as const

const run = <A, E>(
	db: Layer.Layer<QueryDb | CopyDb>,
	effect: Effect.Effect<A, E, QueryDb | CopyDb | Deadline>
): Promise<A> =>
	Effect.runPromise(effect.pipe(Deadline.within(Duration.seconds(30)), Effect.provide(db)))

const admin = NodeDb.layer({ login: standards_admin, ...reached(standards_admin), deploymentId: "e2e" })
const loader = NodeDb.layer({ login: standards, ...reached(standards), deploymentId: "e2e" })
const app = NodeDb.layer({ login: blueprint_app, ...reached(blueprint_app), deploymentId: "e2e" })
const anAdmin = principal(releaseAdmin, { sub: "user_admin", role: "admin" })
const theLoader = principal(standardsLoader, {})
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
	case "commit": {
		const loaded = [{ graph: "learningCommons" as const, release }]
		const input = {
			sources: [],
			standards: [],
			edges: [],
			frameworks: [],
			items: [],
			descriptions: [],
			codes: [],
			outlines: [],
			members: [],
			placements: [],
			frameworkStandards: [],
			loaded
		}
		print({ command, value: await run(loader, load(commitRelease, input, theLoader)) })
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
		throw new Error(`no command ${String(command)}: load, commit, cutOver or current`)
}
