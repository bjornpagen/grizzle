/**
 * The Blueprint end-to-end consumer's program, as metis would write it: the generated module's programs run through
 * grizzle's runtime on the database the environment names. One command per run, its outcome one JSON line on standard
 * output:
 *
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
 *   node main.ts load <release>      loadRelease as releaseAdmin, an admin: the release's load asked for
 *   node main.ts commit <release>    commitRelease as standardsLoader: the release loaded, holding no rows of its own
=======
 *   node main.ts load <release>      loadRelease as releaseAdmin, an admin: the release's load asked for, and the load
 *                                    flow's Release root requested for it in the same transaction
 *   node main.ts work                den's runtime over the load flow as standardsLoader, until nothing is due: the
 *                                    root admitted, its Load claimed and run (the release loaded, holding no rows of
 *                                    its own) and committed through commitRelease, then the root's finish
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 *   node main.ts cutOver <release>   cutOver as releaseAdmin, an admin
 *   node main.ts current             currentRelease as builder, an editor
 */

import {
	type CopyDb,
	Deadline,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	load,
=======
	den,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commitRelease,
	currentRelease,
	cutOver,
	loadRelease,
=======
	currentRelease,
	cutOver,
	loadRelease,
	LoadStandards,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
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
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

const run = <A, E>(
	db: Layer.Layer<QueryDb | CopyDb>,
	effect: Effect.Effect<A, E, QueryDb | CopyDb | Deadline>
): Promise<A> =>
	Effect.runPromise(effect.pipe(Deadline.within(Duration.seconds(30)), Effect.provide(db)))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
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
=======
const admin = NodeDb.layer({ login: standards_admin, ...reached, deploymentId: "e2e" })
const loader = NodeDb.layer({ login: standards, ...reached, deploymentId: "e2e" })
const app = NodeDb.layer({ login: blueprint_app, ...reached, deploymentId: "e2e" })
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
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
=======
	case "work": {
		/** A release's load: its rows (none of its own here) and its ReleaseLoaded, the counts it loaded. */
		const loadOf = (named: string) =>
			({
				load: { tag: "Loaded", frameworks: 0, standards: 0, edges: 0, outlineRows: 0 },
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
				loaded: [{ graph: "learningCommons", release: named }]
			}) as const
		const settled = { leaseMillis: 60_000, headroomMillis: 5_000, refused: () => den.bare } as const
		const workers = den.workers(LoadStandards, {
			Load: { ...settled, run: (input) => Effect.succeed({ tag: "Done", output: loadOf(input.release) } as const) },
			ReleaseFinish: { ...settled, run: () => Effect.succeed({ tag: "Done", output: {} } as const) }
		})
		const drained = await run(loader, den.drain(LoadStandards, workers, theLoader, 30_000))
		const worked = drained.worked.map((w) =>
			w.tag === "Ended" ? `ended ${w.end.tag === "ended" ? w.end.how : w.end.tag}` : w.tag
		)
		print({ command, value: worked })
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
		throw new Error(`no command ${String(command)}: load, commit, cutOver or current`)
=======
		throw new Error(`no command ${String(command)}: load, work, cutOver or current`)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
}
