/**
 * The Blueprint end-to-end consumer's program, as metis would write it: the generated module's programs run through
 * grizzle's runtime on the database the environment names. One command per run, its outcome one JSON line on standard
 * output:
 *
 *   node main.ts load <release>      loadRelease as releaseAdmin, an admin: the release's load asked for, and the load
 *                                    flow's Release root requested for it in the same transaction
 *   node main.ts work                den's runtime over the load flow as standardsLoader, until nothing is due: the
 *                                    root admitted, its Load claimed and run (the release loaded, holding no rows of
 *                                    its own) and committed through commitRelease, then the root's finish
 *   node main.ts cutOver <release>   cutOver as releaseAdmin, an admin
 *   node main.ts current             currentRelease as builder, an editor
 */

import {
	type CopyDb,
	Deadline,
	den,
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
	currentRelease,
	cutOver,
	loadRelease,
	LoadStandards,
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

const run = <A, E>(
	db: Layer.Layer<QueryDb | CopyDb>,
	effect: Effect.Effect<A, E, QueryDb | CopyDb | Deadline>
): Promise<A> =>
	Effect.runPromise(effect.pipe(Deadline.within(Duration.seconds(30)), Effect.provide(db)))

const admin = NodeDb.layer({ login: standards_admin, ...reached, deploymentId: "e2e" })
const loader = NodeDb.layer({ login: standards, ...reached, deploymentId: "e2e" })
const app = NodeDb.layer({ login: blueprint_app, ...reached, deploymentId: "e2e" })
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
		print({ command, value: await run(loader, load(commitRelease, {}, [input], theLoader)) })
<<<<<<< bec9d6c5e96b11ab2cb531b94bc41daccdc210c0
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
=======
>>>>>>> 717fec33c33374124c23eb530ecb77b30380d7b1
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
		throw new Error(`no command ${String(command)}: load, work, cutOver or current`)
}
