/**
 * What the command line's PostgreSQL tests (test/pg/cli) share: a statement run as the cluster's superuser, the roles
 * an installation of a root creates dropped where they stand, a file copied into a case's own project, and one run of
 * the command line from the checkout with the engine the Idris gate built, and a case's own project of descriptions
 * drafted, generated and migrated, with the superuser's session over it.
 */

import {
	itemsOf,
	type Json,
	jsonArray,
	jsonNumber,
	jsonObject,
	member as memberAt,
	parseJson
} from "@bjornpagen/grizzle-oracle/json"
import { assert, defined } from "@bjornpagen/testing/assert"
import { awaitFact } from "@bjornpagen/testing/fact"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import type { PgMember } from "@bjornpagen/testing/resources"
import {
	Array as Arr,
	Effect,
	Fiber,
	FileSystem,
	Option,
	Record as Rec,
	Stream,
	String as Str
} from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import * as Pg from "pg"

const config = (member: PgMember, database: string): Pg.ClientConfig => ({
	host: member.socket,
	port: member.port,
	user: bootstrapSuperuser(),
	database,
	types: { getTypeParser: () => (text: string) => text }
})

/** Runs `runMigrate` while a separate session holds `lockSql` until `ready` observes contention, then releases it. */
export const migrateAcrossObservedContention = <A, E, R>(
	member: PgMember,
	database: string,
	lockSql: string,
	ready: (holder: Pg.Client) => Effect.Effect<Option.Option<true>>,
	runMigrate: Effect.Effect<A, E, R>,
	runner: Runner
): Effect.Effect<A, E, R> =>
	Effect.gen(function* () {
		const client = yield* Effect.promise(() => {
			const c = new Pg.Client({
				...config(member, database),
				...(runner.kind === "installer" ? { user: runner.role, password: runner.password } : {})
			})
			return c
				.connect()
				.then(() => c.query(runner.kind === "installer" ? "BEGIN" : "BEGIN READ ONLY"))
				.then(() => c.query(lockSql))
				.then(() => c)
		})
		const release = Effect.promise(() => client.query("ROLLBACK").then(() => client.end()))
		let done = false
		const fiber = yield* Effect.forkChild(
			runMigrate.pipe(
				Effect.ensuring(
					Effect.sync(() => {
						done = true
					})
				)
			)
		)
		const readyOrDone = Effect.gen(function* () {
			if (done) {
				return Option.some(true as const)
			}
			return yield* ready(client)
		})
		yield* awaitFact(readyOrDone).pipe(Effect.ensuring(release))
		return yield* Fiber.join(fiber)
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
 * granted in the case's database dropped first, skipping any role that still holds objects in another database on the
 * same cluster member (such as another suite's cached Template.database, e.g. psql-reader's Web__reader_owner).
 * A managed installer can grant database privileges to a login. Release every grantor's dependencies
 * before dropping any grantee, independently of the catalogue's row order.
 */
export const dropRoles = (member: PgMember, database: string, root: string) =>
	Effect.gen(function* () {
		const roles = yield* rows(
			member,
			database,
			`SELECT r.rolname FROM pg_catalog.pg_roles AS r
WHERE pg_catalog.strpos(r.rolname, '${Str.replaceAll("'", "''")(root)}') > 0
  AND NOT EXISTS (
    SELECT FROM pg_catalog.pg_shdepend AS sd
    WHERE sd.refclassid = 'pg_catalog.pg_authid'::pg_catalog.regclass
      AND sd.refobjid = r.oid
      AND (sd.dbid <> 0 AND sd.dbid <> (SELECT oid FROM pg_catalog.pg_database WHERE datname = pg_catalog.current_database())
        OR sd.dbid = 0 AND sd.classid = 'pg_catalog.pg_database'::pg_catalog.regclass
           AND sd.objid <> (SELECT oid FROM pg_catalog.pg_database WHERE datname = pg_catalog.current_database()))
  )`
		)
		const names = Arr.map(roles, (role) => `"${Str.replaceAll('"', '""')(role)}"`)
		for (const name of names) {
			yield* rows(member, database, `DROP OWNED BY ${name} CASCADE`)
		}
		if (Arr.isReadonlyArrayNonEmpty(names)) {
			yield* rows(member, database, `DROP ROLE ${Arr.join(names, ", ")}`)
		}
	})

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
			`const executable = "${checkoutRoot}/compiler/build/exec/grizzle-compile"`,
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
			`const executable = "${checkoutRoot}/compiler/build/exec/grizzle-compile"`,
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

/** The last line a run printed, read as JSON (numbers kept as their text); a run that printed no JSON fails the case. */
export const printedJson = (ran: Ran): Json =>
	Arr.last(ran.lines).pipe(
		Option.flatMap(parseJson),
		Option.getOrElse(() => assert.fail(`the run printed no JSON: ${Arr.join(ran.lines, "; ")}`))
	)

/** A value a case states as the JSON a client prints. */
export type Printed = string | number | ReadonlyArray<Printed> | { readonly [key: string]: Printed }

/** Whether a printed value is a list. */
const isList = (value: Printed): value is ReadonlyArray<Printed> => Arr.isArray(value)

/** `value` as the JSON a client printing it prints, read back: a number as its text, an object's members in order. */
export const jsonOf = (value: Printed): Json => {
	if (typeof value === "string") {
		return value
	}
	if (typeof value === "number") {
		return jsonNumber(`${value}`)
	}
	if (isList(value)) {
		return jsonArray(Arr.map(value, jsonOf))
	}
	return jsonObject(Arr.map(Rec.toEntries(value), ([key, v]) => [key, jsonOf(v)] as const))
}

/** A read's prepared statement as a generated module states it: its text and its plan advice. */
export interface Statement {
	readonly text: string
	readonly advice: string
}

/** A read of a generated module: its prepared statement, and each nested child's, in its nesting's order. */
export interface Read {
	readonly statement: Statement
	readonly children: ReadonlyArray<Read>
}

/** The text a value's member `key` holds; a member that is absent or no text fails the case. */
const textAt = (value: Json, key: string): string =>
	memberAt(value, key).pipe(
		Option.filter((v): v is string => typeof v === "string"),
		Option.getOrElse(() => assert.fail(`no text member ${key}`))
	)

/** A read as the module printer prints it (readsPrinter). */
const readOf = (value: Json): Read => ({
	statement: { text: textAt(value, "text"), advice: textAt(value, "advice") },
	children: Arr.map(
		Option.match(memberAt(value, "children"), { onNone: () => [], onSome: itemsOf }),
		readOf
	)
})

/** The module `./<file>` imported, each read `process.argv.slice(1)` names printed as one JSON line (readOf's form). */
const readsPrinter = (file: string): string =>
	Arr.join(
		[
			`import * as m from "./${file}"`,
			`const readOf = (r) => ({ text: r.prepared.statement.text, advice: r.prepared.statement.advice, children: r.children.map(readOf) })`,
			`console.log(JSON.stringify(Object.fromEntries(process.argv.slice(1).map((n) => [n, readOf(m[n])]))))`
		],
		"\n"
	)

/**
 * The reads `names` of the module `file` that `grizzle generate` wrote in `dir`, as a child of this process's own Node
 * imports it (`node`): each by its name; a name the module exports no read of fails the case.
 */
export const generatedReads = (
	dir: string,
	file: string,
	names: ReadonlyArray<string>,
	member: PgMember,
	database: string
) =>
	Effect.map(node(dir, readsPrinter(file), names, member, database, asSuperuser), (ran) => {
		assert.equal(ran.status, 0, `importing ${file}: ${Arr.join(ran.lines, "; ")}`)
		const printed = printedJson(ran)
		return (name: string): Read =>
			memberAt(printed, name).pipe(
				Option.getOrElse(() => assert.fail(`the read ${name}`)),
				readOf
			)
	})

/** A client of the database as the cluster's superuser, every cell its text, ended with the scope. */
export const client = (member: PgMember, database: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const c = new Pg.Client({
				host: member.socket,
				port: member.port,
				user: bootstrapSuperuser(),
				database,
				types: { getTypeParser: () => (text: string) => text }
			})
			return c.connect().then(() => c)
		}),
		(c) => Effect.promise(() => c.end())
	)

/** A statement's rows, each its cells joined by `|`. */
export const query = (c: Pg.Client, sql: string) =>
	Effect.map(
		Effect.promise(() => c.query({ text: sql, rowMode: "array" })),
		(r) => Arr.map(r.rows, (row: ReadonlyArray<unknown>) => Arr.join(Arr.map(row, String), "|"))
	)

/** A statement's SQLSTATE: the code it fails with, or "ok". */
export const stateOf = (c: Pg.Client, sql: string) =>
	Effect.promise(() =>
		c.query(sql).then(
			() => "ok",
			(e: unknown) =>
				typeof e === "object" && e !== null && "code" in e ? String(e.code) : "unknown"
		)
	)

/** The one write program of the installation `root`: its function's schema-qualified name. */
export const writeFunction = (c: Pg.Client, root: string) =>
	Effect.map(
		query(
			c,
			`SELECT format('%I.%I', n.nspname, p.proname) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = '__grizzle__${root}' AND p.proname LIKE 'w\\_\\_%'`
		),
		(names) => defined(Arr.head(names).pipe(Option.getOrUndefined), `${root}'s write program`)
	)

/** A ROW-ABI write function's first parameter: its array type, its composite row element type, and its attribute names in attnum order. */
export interface RowParamSpec {
	readonly arrayType: string
	readonly elemType: string
	readonly attributes: ReadonlyArray<string>
}

/** Reads the ROW-ABI composite array parameter of write function `fn` from pg_proc / pg_type / pg_attribute. */
export const rowParamSpec = (c: Pg.Client, fn: string) =>
	Effect.map(
		query(
			c,
			`SELECT pg_catalog.format_type(t.oid, NULL), pg_catalog.format_type(e.oid, NULL), coalesce((SELECT string_agg(a.attname, ',' ORDER BY a.attnum) FROM pg_catalog.pg_attribute a WHERE a.attrelid = e.typrelid AND a.attnum > 0 AND NOT a.attisdropped), '') FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_type t ON t.oid = (SELECT u.arg_oid FROM pg_catalog.unnest(p.proargtypes::oid[]) WITH ORDINALITY AS u(arg_oid, ord) WHERE u.ord = 1) JOIN pg_catalog.pg_type e ON e.oid = t.typelem WHERE p.oid = '${fn}'::regproc`
		),
		(found): RowParamSpec => {
			const [arrayType, elemType = "", attrs = ""] = Str.split(
				defined(Arr.head(found).pipe(Option.getOrUndefined), `${fn}'s ROW-ABI parameter`),
				"|"
			)
			return {
				arrayType,
				elemType,
				attributes: attrs === "" ? [] : Str.split(attrs, ",")
			}
		}
	)

/** Formats rows (each a map of attribute name -> SQL literal) as one ROW-ABI composite array argument for `spec`. */
export const rowArraySql = (
	spec: RowParamSpec,
	items: ReadonlyArray<Readonly<Record<string, string>>>
): string =>
	items.length === 0
		? `'{}'::${spec.arrayType}`
		: `ARRAY[${Arr.join(
				Arr.map(
					items,
					(item) =>
						`ROW(${Arr.join(
							Arr.map(spec.attributes, (a) => defined(item[a], `${spec.elemType}.${a}`)),
							", "
						)})::${spec.elemType}`
				),
				", "
			)}]::${spec.arrayType}`

/** The read role of the installation `root`'s one principal. */
export const readRole = (c: Pg.Client, root: string) =>
	Effect.map(
		query(c, `SELECT rolname FROM pg_catalog.pg_roles WHERE rolname LIKE 'r\\_\\_${root}\\_\\_%'`),
		(names) => defined(Arr.head(names).pipe(Option.getOrUndefined), `${root}'s read role`)
	)

/** A transaction begun as the read role, the claims set, as the runtime begins a call. */
export const begin = (c: Pg.Client, role: string) =>
	Effect.andThen(
		query(c, "BEGIN"),
		Effect.andThen(
			query(c, `SET LOCAL ROLE "${role}"`),
			query(c, "SELECT set_config('grizzle_r.claims', '{}', true)")
		)
	)

/** The installation in `descs` drafted, generated and migrated in `dir` by the command line, each run asserted. */
export const installed = (
	checkoutRoot: string,
	dir: string,
	descs: ReadonlyArray<string>,
	member: PgMember,
	database: string
) =>
	Effect.forEach(
		[
			["migrate", "new", "grizzle.config.ts", "init"],
			["generate", "grizzle.config.ts"],
			["migrate", "grizzle.config.ts", "--lock-wait", "2"]
		],
		(argv) =>
			Effect.map(grizzleDescribed(checkoutRoot, dir, descs, argv, member, database), (ran) =>
				assert.equal(ran.status, 0, `grizzle ${Arr.join(argv, " ")}: ${Arr.join(ran.lines, "; ")}`)
			)
	)

/** A project in a fresh directory of the scope holding `inputs` by root: their files, its configuration, the checkout's packages. */
export const projectOf = (checkoutRoot: string, inputs: ReadonlyArray<readonly [string, string]>) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-cli-" })
		yield* Effect.forEach(inputs, ([root, text]) => fs.writeFileString(`${dir}/${root}.desc`, text))
		yield* fs.writeFileString(
			`${dir}/grizzle.config.ts`,
			`export default { modules: [${Arr.join(
				Arr.map(inputs, ([root]) => `"${root}.schema.ts"`),
				", "
			)}], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] }\n`
		)
		yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
		return { dir, descs: Arr.map(inputs, ([root]) => `${dir}/${root}.desc`) }
	})
