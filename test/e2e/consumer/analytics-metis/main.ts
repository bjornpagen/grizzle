/**
 * The analytics end-to-end case's metis program: the generated module's writers run through grizzle's runtime on the
 * database the environment names ("only grizzle writes"). One command per run, its outcome one JSON line:
 *
 *   node main.ts found <letter>...   each package founded by publisher_app: `publish`, or `publishUnrecorded` for Old
 *   node main.ts sittings            the sittings, credits and grades, one `loadSittings` load as `load`
 */

import {
	type CopyDb,
	Deadline,
	load as loadProgram,
	NodeDb,
	principal,
	type QueryDb,
	write
} from "@bjornpagen/grizzle/run"
import { Duration, Effect, type Layer } from "effect"
import {
	load,
	loader,
	loadSittings,
	publish,
	publisher,
	publisher_app,
	publishUnrecorded
} from "./metis.schema.g.js"
import { foundingOf, type PackageLetter, sittings } from "./world.ts"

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
	db: Layer.Layer<QueryDb | CopyDb>,
	effect: Effect.Effect<A, E, QueryDb | CopyDb | Deadline>
): Promise<A> =>
	Effect.runPromise(effect.pipe(Deadline.within(Duration.seconds(30)), Effect.provide(db)))

const publisherDb = NodeDb.layer({ login: publisher_app, connection, deploymentId: "e2e" })
const loaderDb = NodeDb.layer({ login: load, connection, deploymentId: "e2e" })
const thePublisher = principal(publisher, {})
const theLoader = principal(loader, {})

const print = (outcome: unknown): void => {
	process.stdout.write(
		`${JSON.stringify(outcome, (_, v) => (typeof v === "bigint" ? v.toString() : v))}\n`
	)
}

const [command, ...args] = process.argv.slice(2)
switch (command) {
	case "found": {
		const founded = []
		for (const letter of args as ReadonlyArray<PackageLetter>) {
			const f = foundingOf(letter)
			const value =
				f.program === "publish"
					? await run(publisherDb, write(publish, f.input, thePublisher))
					: await run(publisherDb, write(publishUnrecorded, f.input, thePublisher))
			founded.push({ letter, value })
		}
		print({ command, value: founded })
		break
	}
	case "sittings": {
		print({ command, value: await run(loaderDb, loadProgram(loadSittings, sittings(), theLoader)) })
		break
	}
	default:
		throw new Error(`no command ${String(command)}: found or sittings`)
}
