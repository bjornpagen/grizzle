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
	principal,
	type QueryDb,
	read,
	write
} from "@bjornpagen/grizzle/run"
import { Duration, Effect, type Layer } from "effect"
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

<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
const connection = {
	host: env("PGHOST"),
	port: Number(env("PGPORT")),
	database: env("PGDATABASE"),
	user: env("PGUSER")
}
=======
const reached = {
	reach: { tag: "Socket", directory: env("PGHOST"), port: Number(env("PGPORT")), database: env("PGDATABASE") },
	credential: { tag: "Peer" },
	host: { tag: "LongLived" }
} as const
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
const reached = {
	reach: {
		tag: "Socket",
		directory: env("PGHOST"),
		port: Number(env("PGPORT")),
		database: env("PGDATABASE")
	},
	credential: { tag: "Peer" },
	host: { tag: "LongLived" }
} as const
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395

const run = <A, E>(
	db: Layer.Layer<QueryDb | CopyDb>,
	effect: Effect.Effect<A, E, QueryDb | CopyDb | Deadline>
): Promise<A> =>
	Effect.runPromise(effect.pipe(Deadline.within(Duration.seconds(30)), Effect.provide(db)))

<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
const admin = NodeDb.layer({ login: standards_admin, connection, deploymentId: "e2e" })
const loader = NodeDb.layer({ login: standards, connection, deploymentId: "e2e" })
const app = NodeDb.layer({ login: blueprint_app, connection, deploymentId: "e2e" })
=======
const admin = NodeDb.layer({ login: standards_admin, ...reached, deploymentId: "e2e" })
const loader = NodeDb.layer({ login: standards, ...reached, deploymentId: "e2e" })
const app = NodeDb.layer({ login: blueprint_app, ...reached, deploymentId: "e2e" })
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
const admin = NodeDb.layer({ login: standards_admin, ...reached, deploymentId: "e2e" })
const loader = NodeDb.layer({ login: standards, ...reached, deploymentId: "e2e" })
const app = NodeDb.layer({ login: blueprint_app, ...reached, deploymentId: "e2e" })
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
const admin = NodeDb.layer({ login: standards_admin, ...reached, deploymentId: "e2e" })
const loader = NodeDb.layer({ login: standards, ...reached, deploymentId: "e2e" })
const app = NodeDb.layer({ login: blueprint_app, ...reached, deploymentId: "e2e" })
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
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
