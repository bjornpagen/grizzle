/**
 * What the command line's PostgreSQL tests (test/pg/cli) share: a statement run as the cluster's superuser, the roles
 * an installation of a root creates dropped where they stand, a file copied into a case's own project, and one run of
 * the command line from the checkout with the engine the Idris gate built.
 */

import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import type { PgMember } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Stream, String as Str } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import * as Pg from "pg"

const config = (member: PgMember, database: string): Pg.ClientConfig => ({
	host: member.socket,
	port: member.port,
	user: bootstrapSuperuser(),
	database,
	types: { getTypeParser: () => (text: string) => text }
})

/** Each row's cells joined by `|`, of a statement run as the superuser on the database, after the session's `setup`. */
const rowsAfter = (
	member: PgMember,
	database: string,
	setup: ReadonlyArray<Pg.QueryConfig>,
	sql: string
) =>
	Effect.scoped(
		Effect.acquireRelease(
			Effect.promise(() => {
				const client = new Pg.Client(config(member, database))
				return client.connect().then(() => client)
			}),
			(client) => Effect.promise(() => client.end())
		).pipe(
			Effect.flatMap((client) =>
				Effect.promise(() =>
					Arr.reduce(setup, Promise.resolve(), (before, step) =>
						before.then(() => client.query(step)).then(() => undefined)
					).then(() => client.query({ text: sql, rowMode: "array" }))
				)
			),
			Effect.map((result) =>
				Arr.map(result.rows, (row: ReadonlyArray<unknown>) =>
					Arr.join(
						Arr.map(row, (c) => String(c)),
						"|"
					)
				)
			)
		)
	)

/** Each row's cells joined by `|`, of a statement run as the superuser on the database. */
export const rows = (member: PgMember, database: string, sql: string) =>
	rowsAfter(member, database, [], sql)

/**
 * Each row's cells joined by `|`, of a statement run as the superuser under its plan advice, as the runtime's prologue
 * runs it: pg_plan_advice loaded and `advice` its whole advice.
 */
export const rowsAdvised = (member: PgMember, database: string, advice: string, sql: string) =>
	rowsAfter(
		member,
		database,
		[
			{ text: "LOAD 'pg_plan_advice'" },
			{ text: "SELECT pg_catalog.set_config('pg_plan_advice.advice', $1, false)", values: [advice] }
		],
		sql
	)

/**
 * The roles an installation of `root` creates, dropped where they stand (a role is the cluster's): what each owns or is
 * granted in the case's database dropped first, the one database they hold anything in.
 */
export const dropRoles = (member: PgMember, database: string, root: string) =>
	Effect.flatMap(
		rows(
			member,
			database,
			`SELECT rolname FROM pg_catalog.pg_roles WHERE rolname LIKE '%${root}%'`
		),
		(roles) =>
			Effect.forEach(
				roles,
				(role) =>
					Effect.andThen(
						rows(member, database, `DROP OWNED BY "${role}" CASCADE`),
						rows(member, database, `DROP ROLE "${role}"`)
					),
				{ discard: true }
			)
	)

/** A file's text written at `to`, a file of the case's own: the checkout's are read-only. */
export const copied = Effect.fn("copied")(function* (from: string, to: string) {
	const fs = yield* FileSystem.FileSystem
	const text = yield* fs.readFileString(from)
	yield* fs.writeFileString(to, text)
})

/** Gate one's project (test/fixtures/next-gate) in `dir`: its configuration and schemas, the checkout's packages. */
export const gateProjectAt = Effect.fn("gateProjectAt")(function* (
	checkoutRoot: string,
	dir: string
) {
	const fs = yield* FileSystem.FileSystem
	const gate = `${checkoutRoot}/test/fixtures/next-gate`
	yield* fs.makeDirectory(`${dir}/qti`)
	for (const file of yield* fs.readDirectory(`${gate}/qti`)) {
		yield* copied(`${gate}/qti/${file}`, `${dir}/qti/${file}`)
	}
	yield* copied(`${gate}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

/** What one run of the command line answered: its exit status and every line it printed, out then err. */
interface Ran {
	readonly status: number
	readonly lines: ReadonlyArray<string>
}

/** The command line's run of `process.argv.slice(1)`: the checkout's main.ts with the engine the Idris gate built. */
const driver = (checkoutRoot: string): string =>
	Arr.join(
		[
			`import * as NodeServices from "@effect/platform-node/NodeServices"`,
			`import { Effect } from "effect"`,
			`import { runCli } from "${checkoutRoot}/packages/cli/src/main.ts"`,
			`const executable = "${checkoutRoot}/compiler/compile/build/exec/grizzle-compile"`,
			`process.exitCode = await Effect.runPromise(runCli(process.argv.slice(1), process.cwd(), Effect.succeed({ executable, args: [] })).pipe(Effect.provide(NodeServices.layer)))`
		],
		"\n"
	)

/**
 * Who runs the command line: the cluster's bootstrap superuser, or an installer role logging in by its password (a
 * managed service's administrator).
 */
export type Runner =
	| { readonly kind: "superuser" }
	| { readonly kind: "installer"; readonly role: string; readonly password: string }

export const asSuperuser: Runner = { kind: "superuser" }

/** The PostgreSQL variables naming who connects. */
const credentialOf = (runner: Runner): Readonly<Record<string, string>> =>
	runner.kind === "superuser"
		? { PGUSER: bootstrapSuperuser() }
		: { PGUSER: runner.role, PGPASSWORD: runner.password }

/**
 * `program`, an ES module's text, run with `argv` by a child of this process's own Node in `dir` (whose node_modules
 * resolve its imports), its environment exactly the member's PostgreSQL variables and nothing of the run's, so the case
 * runs alike from a shell, a systemd service or a worker: its exit status and every line it printed, out then err.
 */
export const node = (
	dir: string,
	program: string,
	argv: ReadonlyArray<string>,
	member: PgMember,
	database: string,
	runner: Runner
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
			const handle = yield* spawner.spawn(
				ChildProcess.make(process.execPath, ["--input-type=module", "-e", program, "--", ...argv], {
					cwd: dir,
					extendEnv: false,
					env: {
						PGHOST: member.socket,
						PGPORT: String(member.port),
						...credentialOf(runner),
						PGDATABASE: database
					},
					stdin: "ignore"
				})
			)
			const [out, err, status] = yield* Effect.all(
				[
					handle.stdout.pipe(Stream.decodeText, Stream.mkString),
					handle.stderr.pipe(Stream.decodeText, Stream.mkString),
					handle.exitCode
				],
				{ concurrency: "unbounded" }
			)
			const ran: Ran = {
				status: Number(status),
				lines: Arr.filter(Str.split(`${out}${err}`, "\n"), Str.isNonEmpty)
			}
			return ran
		})
	)

/**
 * The command line over a project whose installations are the compile inputs in `descs` (files beside the
 * configuration), already described: main.ts runCliWith with project.ts describedProject, its schema modules never run.
 */
const describedDriver = (checkoutRoot: string, descs: ReadonlyArray<string>): string =>
	Arr.join(
		[
			`import { readFileSync } from "node:fs"`,
			`import * as NodeServices from "@effect/platform-node/NodeServices"`,
			`import { Effect } from "effect"`,
			`import { decodeInput } from "${checkoutRoot}/packages/schema/src/wire.ts"`,
			`import { runCliWith } from "${checkoutRoot}/packages/cli/src/main.ts"`,
			`import { describedProject } from "${checkoutRoot}/packages/cli/src/project.ts"`,
			`const executable = "${checkoutRoot}/compiler/compile/build/exec/grizzle-compile"`,
			`const described = ${Arr.join(
				[
					"[",
					Arr.join(
						Arr.map(descs, (d) => `"${d}"`),
						", "
					),
					"]"
				],
				""
			)}.map((file) => { const text = readFileSync(file, "utf8"); const decoded = decodeInput(text); if (decoded.kind !== "decoded") throw new Error(file + ": " + decoded.refusal.message); return { input: decoded.input, text } })`,
			`process.exitCode = await Effect.runPromise(runCliWith(process.argv.slice(1), process.cwd(), Effect.succeed({ executable, args: [] }), (file) => describedProject(file, described)).pipe(Effect.provide(NodeServices.layer)))`
		],
		"\n"
	)

/** `grizzle <argv>` in `dir` over the described inputs `descs` (describedDriver), run by `node`. */
export const grizzleDescribed = (
	checkoutRoot: string,
	dir: string,
	descs: ReadonlyArray<string>,
	argv: ReadonlyArray<string>,
	member: PgMember,
	database: string
) => node(dir, describedDriver(checkoutRoot, descs), argv, member, database, asSuperuser)

/** `grizzle <argv>` in `dir`: the checkout's command line (main.ts runCli) with the built engine, run by `node`. */
export const grizzle = (
	checkoutRoot: string,
	dir: string,
	argv: ReadonlyArray<string>,
	member: PgMember,
	database: string,
	runner: Runner
) => node(dir, driver(checkoutRoot), argv, member, database, runner)
