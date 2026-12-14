/**
 * The analytics end-to-end case's program: analytics's generated reads, run through grizzle's runtime as
 * analytics_rollup. One command per run, its outcome one JSON line `{"command", "value"}` on standard output:
 *
 *   node main.ts read          every read (e2e-metis/fixture.ts `headings`) for every child, each read's answer its
 *                              rows unioned, each row its heading's cells as texts in the world's symbols (world.ts),
 *                              or the typed failure a call answered: {"refused": its tag, "kind": its kind or "-"}
 *   node main.ts hold <dir>    one session: every read, then <dir>/ready, then, once <dir>/go exists, every read again
 *                              on the same session (R2's running client): {"first", "second"}
 *   node main.ts roles         the database roles of Rollup and Titles, as the generated module states them
 *   node main.ts statements    each read's prepared statement text
 */

import { watch } from "node:fs"
import { access, writeFile } from "node:fs/promises"
import { Deadline, NodeDb, principal, read } from "@bjornpagen/grizzle/run"
import { children, headings, type ReadName, readNames } from "e2e-metis/fixture.ts"
import { letterOf, symbolOf } from "e2e-metis/world.ts"
import { Duration, Effect, Either, ManagedRuntime } from "effect"
import * as m from "./analytics.schema.g.js"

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

const rollup = principal(m.Rollup, {})

/** A cell in the world's symbols: package names as letters, timestamps as T<i>/G<i>, every other value as its text. */
const cell = (key: string, value: unknown): string =>
	key === "package"
		? letterOf(String(value))
		: key === "at" || key === "gradedAt"
			? symbolOf(String(value))
			: String(value)

const rowOf = (name: ReadName, row: Readonly<Record<string, unknown>>): ReadonlyArray<string> =>
	headings[name].map((k) => cell(k, row[k]))

/** One read for one child, by the generated program of that name. */
const one = (name: ReadName, child: string) => {
	switch (name) {
		case "issuedItems":
			return read(m.issuedItems, { child }, rollup)
		case "headClasses":
			return read(m.headClasses, { child }, rollup)
		case "credited":
			return read(m.credited, { child }, rollup)
		case "objectivesStated":
			return read(m.objectivesStated, { child }, rollup)
		case "standardsStated":
			return read(m.standardsStated, { child }, rollup)
		case "standardCodes":
			return read(m.standardCodes, { child }, rollup)
		case "statedNone":
			return read(m.statedNone, { child }, rollup)
		case "statedUnresolved":
			return read(m.statedUnresolved, { child }, rollup)
		case "provenanceMissing":
			return read(m.provenanceMissing, { child }, rollup)
	}
}

/** One read for every child: its rows unioned, or the first typed failure. */
const each = (name: ReadName) =>
	Effect.gen(function* () {
		const rows: Array<ReadonlyArray<string>> = []
		for (const child of children) {
			const answer = yield* Effect.either(
				one(name, child).pipe(Deadline.within(Duration.seconds(30)))
			)
			if (Either.isLeft(answer)) {
				const failure = answer.left as { readonly _tag: string; readonly kind?: unknown }
				return {
					refused: failure._tag,
					kind: typeof failure.kind === "string" ? failure.kind : "-"
				}
			}
			for (const row of answer.right as ReadonlyArray<Readonly<Record<string, unknown>>>) {
				rows.push(rowOf(name, row))
			}
		}
		return { rows }
	})

const allReads = Effect.map(
	Effect.forEach(readNames, (name) => Effect.map(each(name), (a) => [name, a] as const)),
	(entries) => Object.fromEntries(entries)
)

const print = (outcome: unknown): void => {
	process.stdout.write(
		`${JSON.stringify(outcome, (_, v) => (typeof v === "bigint" ? v.toString() : v))}\n`
	)
}

const [command, dir = ""] = process.argv.slice(2)
const session = ManagedRuntime.make(
	NodeDb.layer({ login: m.analytics_rollup, connection, deploymentId: "e2e" })
)
switch (command) {
	case "read": {
		print({ command, value: await session.runPromise(allReads) })
		break
	}
	case "hold": {
		const first = await session.runPromise(allReads)
		const go = `${dir}/go`
		const arrived = new Promise<void>((resolve) => {
			const watcher = watch(dir, () => {
				access(go).then(
					() => {
						watcher.close()
						resolve()
					},
					() => undefined
				)
			})
		})
		await writeFile(`${dir}/ready`, "")
		await arrived
		const second = await session.runPromise(allReads)
		print({ command, value: { first, second } })
		break
	}
	case "roles": {
		print({ command, value: { Rollup: m.Rollup.dbRole, Titles: m.Titles.dbRole } })
		break
	}
	case "statements": {
		print({
			command,
			value: Object.fromEntries(readNames.map((name) => [name, m[name].prepared.statement.text]))
		})
		break
	}
	default:
		throw new Error(`no command ${String(command)}: read, hold, roles or statements`)
}
await session.dispose()
