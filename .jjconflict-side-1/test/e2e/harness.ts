/**
 * The e2e harness's shared vocabulary (test/e2e/run.ts runs it): a run and its consumers, the phase a table of phases
 * is made of, and what every consumer's phases do: a command in the repository or in a consumer with the
 * consumer's environment alone, a consumer installed from the packs, a fresh database, generate, migrate, the
 * typecheck, the generated pair, the installed tables. Each consumer's phases are a module of their own beside it.
 */

import { DevtoolFailure } from "@bjornpagen/devtools/devtool"
import {
	isArray,
	isObject,
	type Json,
	jsonArray,
	jsonObject,
	readJson,
	writeJson
} from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Effect, FileSystem, Order, Path, Stream, String as Str } from "effect"
import { ChildProcess, type ChildProcessSpawner } from "effect/process"

/**
 * One phase: its name, unique in the run; whether it prepares the path (a setup phase, whose failure is counted apart,
 * so a run that prepared nothing never reads as a verdict on grizzle); the earlier phases it needs; and its body, which
 * answers what it observed or fails with its exact error.
 */
export interface Phase {
	readonly name: string
	readonly setup: boolean
	readonly needs: ReadonlyArray<string>
	readonly body: Effect.Effect<string, DevtoolFailure, Services>
}

/** One consumer application of a run: its directory, outside the repository, and the database it installs into. */
export interface Consumer {
	readonly dir: string
	readonly database: string
}

/** Where a run works: the repository it checks, its run directory, its packs and logs, and its database server. */
export interface Run {
	readonly repo: string
	readonly dir: string
	readonly key: string
	readonly packs: string
	readonly logs: string
	readonly socket: string
	readonly superuser: string
	readonly path: string
	readonly home: string
}

/** The consumer `name` of a run: consumer-<name> in the run directory, database grizzle_e2e_<name>_<key>. */
export const consumerOf = (run: Run, name: string): Consumer => ({
	dir: `${run.dir}/consumer-${name}`,
	database: `grizzle_e2e_${name}_${run.key}`
})

/** The directory of test/e2e/consumer/<name>, a consumer's files. */
export const templateOf = (run: Run, name: string): string =>
	`${run.repo}/test/e2e/consumer/${name}`

/** What a phase's body needs from the platform. */
export type Services = FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner

/** What a command printed and how it ended. */
interface Ran {
	readonly exit: number
	readonly stdout: string
	readonly stderr: string
}

export const fail = (detail: string): Effect.Effect<never, DevtoolFailure> =>
	Effect.fail(DevtoolFailure.make({ detail }))

/** One line of a command's output for a status line: its non-empty lines joined, its full text in the log. */
export const oneLine = (text: string): string =>
	Arr.join(
		Arr.filter(Arr.map(Str.split("\n")(text), Str.trim), (l) => l !== ""),
		" | "
	)

/** The version scripts/pack.ts stamps on every @bjornpagen/* package the run packs: a prerelease no registry holds. */
const packVersion = "0.0.0-e2e"

/** The child's environment: the run's PATH and HOME and the database `database`, and nothing of the repository's. */
const envOf = (run: Run, database: string): Readonly<Record<string, string>> => ({
	PATH: run.path,
	HOME: run.home,
	PGHOST: run.socket,
	PGPORT: "5432",
	PGDATABASE: database,
	PGUSER: run.superuser
})

/**
 * Where a command runs: in the repository, with this process's environment (the engine's build and the packer are
 * the repository's own tools), or in a directory of the consumer's side, with the consumer's environment alone.
 */
type Where =
	| { readonly side: "repository" }
	| { readonly side: "consumer"; readonly dir: string; readonly database: string }

export const repository: Where = { side: "repository" }
/** A directory of the run's own (its packs, the run directory), against the server's maintenance database. */
const inDir = (dir: string): Where => ({ side: "consumer", dir, database: "postgres" })
/** A consumer's directory, against its database. */
export const at = (consumer: Consumer): Where => ({ side: "consumer", ...consumer })

/** Runs `command` where `where` says, appending its output to the phase's log. */
export const exec = (
	run: Run,
	phase: string,
	where: Where,
	command: string,
	args: ReadonlyArray<string>
): Effect.Effect<Ran, DevtoolFailure, Services> =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const log = `${run.logs}/${phase}.log`
			const cwd = where.side === "repository" ? run.repo : where.dir
			const handle = yield* ChildProcess.make(command, args, {
				cwd,
				env: envOf(run, where.side === "repository" ? "postgres" : where.database),
				extendEnv: where.side === "repository",
				stdin: "ignore"
			}).pipe(
				Effect.mapError((e) =>
					DevtoolFailure.make({ detail: `${command} did not start: ${e.message}` })
				)
			)
			const [stdout, stderr, exit] = yield* Effect.all(
				[
					handle.stdout.pipe(Stream.decodeText, Stream.mkString),
					handle.stderr.pipe(Stream.decodeText, Stream.mkString),
					handle.exitCode
				],
				{ concurrency: "unbounded" }
			).pipe(
				Effect.mapError((e) => DevtoolFailure.make({ detail: `${command} failed: ${e.message}` }))
			)
			const text = `$ (${cwd}) ${Arr.join([command, ...args], " ")}\n${stdout}${stderr}exit ${exit}\n\n`
			yield* fs
				.writeFileString(log, text, { flag: "a" })
				.pipe(
					Effect.mapError((e) =>
						DevtoolFailure.make({ detail: `${log} could not be written: ${e.message}` })
					)
				)
			return { exit, stdout, stderr }
		})
	)

/** Runs `command` and requires exit 0, failing with its own output otherwise. */
export const succeed = (
	run: Run,
	phase: string,
	where: Where,
	command: string,
	args: ReadonlyArray<string>
): Effect.Effect<Ran, DevtoolFailure, Services> =>
	Effect.filterOrElse(
		exec(run, phase, where, command, args),
		(ran) => ran.exit === 0,
		(ran) =>
			fail(
				`${Arr.join([command, ...args], " ")} ended with status ${ran.exit}: ${oneLine(`${ran.stderr}\n${ran.stdout}`)}`
			)
	)

/** A query's text answered by a consumer's database as its superuser, one value a line. */
export const sql = (
	run: Run,
	phase: string,
	consumer: Consumer,
	query: string
): Effect.Effect<string, DevtoolFailure, Services> =>
	Effect.map(
		succeed(run, phase, { side: "consumer", dir: run.dir, database: consumer.database }, "psql", [
			"-AtqX",
			"-v",
			"ON_ERROR_STOP=1",
			"-c",
			query
		]),
		(ran) => Str.trimEnd(ran.stdout)
	)

/** A write's outcome as the consumer prints it: committed, or refused by a constraint. */
type WriteOutcome =
	| { readonly refused: false }
	| { readonly refused: true; readonly constraint: string }

/** A JSON text read by grizzle-text's strict reader, or `what` it should have been. */
const jsonOf = (text: string, what: string): Effect.Effect<Json, DevtoolFailure> => {
	const read = readJson(Str.trim(text))
	return read.tag === "Read"
		? Effect.succeed(read.value)
		: fail(`${what} is no JSON text (${read.fault.fault} at ${read.fault.at}): ${oneLine(text)}`)
}

/** The string member `key` of an object, or none. */
export const stringMember = (value: Json, key: string): string | undefined => {
	const member = isObject(value) ? value.members.get(key) : undefined
	return typeof member === "string" ? member : undefined
}

/** The member `key` of an object, or none. */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
const member = (value: Json, key: string): Json | undefined =>
=======
export const member = (value: Json, key: string): Json | undefined =>
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
export const member = (value: Json, key: string): Json | undefined =>
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
export const member = (value: Json, key: string): Json | undefined =>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
export const member = (value: Json, key: string): Json | undefined =>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	isObject(value) ? value.members.get(key) : undefined

/** A consumer command's answer: one JSON line `{"command": command, "value": …}`, its value. */
export const answerOf = (ran: Ran, commandName: string): Effect.Effect<Json, DevtoolFailure> =>
	Effect.gen(function* () {
		const line = yield* jsonOf(ran.stdout, `the consumer's ${commandName} answer`)
		const value = member(line, "value")
		return stringMember(line, "command") === commandName && value !== undefined
			? value
			: yield* fail(
					`the consumer's ${commandName} answer is no {"command", "value"}: ${oneLine(ran.stdout)}`
				)
	})

/** Every element of a JSON array read by `item`, or the first element it refuses. */
export const arrayOf = <A>(
	value: Json,
	what: string,
	item: (element: Json) => A | undefined
): Effect.Effect<ReadonlyArray<A>, DevtoolFailure> =>
	Effect.gen(function* () {
		if (!isArray(value)) {
			return yield* fail(`${what} is no array`)
		}
		const items = Arr.map(value.items, item)
		const read = Arr.filter(items, (i): i is A => i !== undefined)
		return read.length === items.length
			? read
			: yield* fail(`${what} holds an element of another shape`)
	})

const outcomeOf = (value: Json): Effect.Effect<WriteOutcome, DevtoolFailure> => {
	const refused = member(value, "refused")
	const constraint = stringMember(value, "constraint")
	return refused === false
		? Effect.succeed({ refused: false })
		: refused === true && constraint !== undefined
			? Effect.succeed({ refused: true, constraint })
			: fail("a write's outcome is neither committed nor refused by a constraint")
}

/**
 * The consumer's tsconfig.json: strict, Node's own module resolution, nothing emitted, and the packages' declarations
 * checked too (skipLibCheck off), as an application that takes the generated module's types at their word checks them.
 */
const consumerTsconfig = writeJson(
	jsonObject([
		[
			"compilerOptions",
			jsonObject([
				["target", "esnext"],
				["module", "nodenext"],
				["moduleResolution", "nodenext"],
				["strict", true],
				["noEmit", true],
				["allowImportingTsExtensions", true],
				["erasableSyntaxOnly", true],
				["verbatimModuleSyntax", true],
				["skipLibCheck", false],
				["types", jsonArray(["node"])]
			])
		],
		["include", jsonArray(["*.ts"])]
	])
)

/** Copies every file of `from` into `to`, replacing what is there. */
export const copyInto = (from: string, to: string): Effect.Effect<void, DevtoolFailure, Services> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const entries = yield* fs
			.readDirectory(from)
			.pipe(
				Effect.mapError((e) =>
					DevtoolFailure.make({ detail: `${from} does not read: ${e.message}` })
				)
			)
		yield* Effect.forEach(entries, (entry) =>
			fs
				.copyFile(`${from}/${entry}`, `${to}/${entry}`)
				.pipe(
					Effect.mapError((e) =>
						DevtoolFailure.make({ detail: `${entry} could not be copied: ${e.message}` })
					)
				)
		)
	})

/** The files of `dir` and its subdirectories, by their path inside it, with their bytes' text. */
const filesOf = (
	dir: string
): Effect.Effect<ReadonlyArray<readonly [string, string]>, DevtoolFailure, Services> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const present = yield* fs.exists(dir).pipe(Effect.orElseSucceed(() => false))
		if (!present) {
			return []
		}
		const entries = yield* fs
			.readDirectory(dir, { recursive: true })
			.pipe(
				Effect.mapError((e) =>
					DevtoolFailure.make({ detail: `${dir} does not read: ${e.message}` })
				)
			)
		const files = yield* Effect.forEach(entries, (entry) =>
			Effect.gen(function* () {
				const info = yield* fs
					.stat(`${dir}/${entry}`)
					.pipe(Effect.mapError((e) => DevtoolFailure.make({ detail: `${entry}: ${e.message}` })))
				if (info.type !== "File") {
					return []
				}
				const text = yield* fs
					.readFileString(`${dir}/${entry}`)
					.pipe(
						Effect.mapError((e) =>
							DevtoolFailure.make({ detail: `${entry} does not read: ${e.message}` })
						)
					)
				return [[entry, text] as const]
			})
		)
		return Arr.sortWith(Arr.flatten(files), ([file]) => file, Order.String)
	})

/**
 * Whether a file under migrations/ lies in a migration folder, migrations/<key>/<n>_<name>/<file>: a folder is written
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * once and never rewritten, while an installation's snapshot.json and interface.json, beside its folders, move with
 * each draft.
 */
const inFolder = (path: string): boolean => Str.split("/")(path).length >= 3

/** The migration files generate wrote beside the ones before it: at least one new, each a non-empty SQL text. */
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * once, with the snapshot and any interface for that generation.
 */
const inFolder = (path: string): boolean => Str.split("/")(path).length >= 3

/** The migration files migrate new wrote beside the ones before it: at least one new, each a non-empty SQL text. */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
const newMigrations = (
	before: ReadonlyArray<readonly [string, string]>,
	after: ReadonlyArray<readonly [string, string]>
): Effect.Effect<string, DevtoolFailure> => {
	const changed = Arr.filter(
		before,
		([p, t]) => inFolder(p) && !Arr.some(after, ([q, u]) => p === q && t === u)
	)
	if (Arr.isArrayNonEmpty(changed)) {
		return fail(
			`grizzle migrate new changed or deleted a written migration folder's files: ${Arr.join(
				Arr.map(changed, ([p]) => p),
				", "
			)}`
		)
	}
	const added = Arr.filter(after, ([p]) => !Arr.some(before, ([q]) => p === q))
	const sqlFiles = Arr.filter(added, ([p]) => inFolder(p) && Str.endsWith(".sql")(p))
	if (!Arr.isArrayNonEmpty(sqlFiles)) {
		return fail(
			`grizzle migrate new wrote no migration folder of SQL to review under migrations/ (new files: ${
				Arr.isArrayNonEmpty(added)
					? Arr.join(
							Arr.map(added, ([p]) => p),
							", "
						)
					: "none"
			})`
		)
	}
	const empty = Arr.filter(sqlFiles, ([, t]) => Str.trim(t) === "")
	if (Arr.isArrayNonEmpty(empty)) {
		return fail(
			`an empty migration: ${Arr.join(
				Arr.map(empty, ([p]) => p),
				", "
			)}`
		)
	}
	return Effect.succeed(
		Arr.join(
			Arr.map(sqlFiles, ([p, t]) => `migrations/${p} (${Str.split("\n")(t).length} lines)`),
			", "
		)
	)
}

/**
 * The generated pair of the consumer's schema module: both files present and non-empty, and the module, loaded as the
 * consumer loads it, exports every program, role and login of this schema (another schema's pair, a fixture's, exports
 * others). The declarations' agreement with the module is the typecheck's and the calls' to hold.
 */
export const generatedPair = (
	run: Run,
	phase: string,
	consumer: Consumer,
	module: string,
	names: ReadonlyArray<string>
): Effect.Effect<string, DevtoolFailure, Services> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const size = (file: string): Effect.Effect<string, DevtoolFailure> =>
			fs.readFileString(`${consumer.dir}/${file}`).pipe(
				Effect.mapError(() => DevtoolFailure.make({ detail: `generate wrote no ${file}` })),
				Effect.filterOrElse(
					(text) => Str.trim(text) !== "",
					() => fail(`generate wrote an empty ${file}`)
				),
				Effect.map((text) => `${file} (${text.length} B)`)
			)
		const js = yield* size(`${module}.schema.g.js`)
		const dts = yield* size(`${module}.schema.g.d.ts`)
		const ran = yield* succeed(run, phase, at(consumer), "node", [
			"--input-type=module",
			"-e",
			`const m = await import("./${module}.schema.g.js"); process.stdout.write(JSON.stringify(Object.keys(m)))`
		])
		const exported = yield* jsonOf(ran.stdout, "the generated module's export names")
		const keys = yield* arrayOf(exported, "the generated module's export names", (k) =>
			typeof k === "string" ? k : undefined
		)
		const missing = Arr.filter(names, (n) => !Arr.contains(keys, n))
		return Arr.isArrayNonEmpty(missing)
			? yield* fail(
					`the generated module is not this schema's: it exports no ${Arr.join(missing, ", ")}; it exports ${Arr.join(keys, ", ")}`
				)
			: `${js} and ${dts}; the module loads and exports ${Arr.join(names, ", ")}`
	})

/** The relation `name` as installed: its one table, qualified, or the tables the database holds. */
export const tableOf = (
	run: Run,
	phase: string,
	consumer: Consumer,
	name: string
): Effect.Effect<string, DevtoolFailure, Services> =>
	Effect.gen(function* () {
		const found = yield* sql(
			run,
			phase,
			consumer,
			`select quote_ident(n.nspname) || '.' || quote_ident(c.relname) from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.relname = '${name}' and c.relkind in ('r', 'p')`
		)
		const lines = Arr.filter(Str.split("\n")(found), (l) => l !== "")
		const [table, ...rest] = lines
		if (table === undefined || Arr.isArrayNonEmpty(rest)) {
			const all = yield* sql(
				run,
				phase,
				consumer,
				"select coalesce(string_agg(n.nspname || '.' || c.relname, ', ' order by 1), 'none') from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.relkind in ('r', 'p') and n.nspname not in ('pg_catalog', 'information_schema') and n.nspname not like 'pg_toast%'"
			)
			return yield* fail(
				`the installation holds ${lines.length} tables named ${name}, not one; its tables: ${all}`
			)
		}
		return table
	})

/** Every row of a table as the database holds it, one JSON text a line in byte order: what a migration must keep. */
export const rowsOf = (
	run: Run,
	phase: string,
	consumer: Consumer,
	table: string
): Effect.Effect<string, DevtoolFailure, Services> =>
	sql(
		run,
		phase,
		consumer,
		`select coalesce(string_agg(row_to_json(t)::text, E'\\n' order by row_to_json(t)::text collate "C"), '') from ${table} t`
	)

/**
 * Installs a consumer as a customer would: the run's packs and the registry packages it imports, by their versions in
 * the repository, into a fresh directory whose pnpm-workspace.yaml maps every packed name to its tarball, with the
 * consumer's files copied in from `templates`, each a directory of files.
 */
export const installConsumer = (
	run: Run,
	phase: string,
	consumer: Consumer,
	templates: ReadonlyArray<string>
): Effect.Effect<string, DevtoolFailure, Services> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const packed = yield* fs
			.readDirectory(run.packs)
			.pipe(Effect.mapError((e) => DevtoolFailure.make({ detail: e.message })))
		const tarballs = Arr.filter(packed, (f) => Str.endsWith(".tgz")(f))
		const named = yield* Effect.forEach(tarballs, (t) =>
			Effect.gen(function* () {
				const ran = yield* succeed(run, phase, inDir(run.packs), "tar", [
					"-xzOf",
					`${run.packs}/${t}`,
					"package/package.json"
				])
				const pkg = yield* jsonOf(ran.stdout, `${t}'s package.json`)
				const name = stringMember(pkg, "name")
				return name === undefined
					? yield* fail(`${t}'s package.json names no package`)
					: ([name, `file:${run.packs}/${t}`] as const)
			})
		)
		const version = (pkg: string) =>
			Effect.gen(function* () {
				const text = yield* fs
					.readFileString(`${run.repo}/node_modules/${pkg}/package.json`)
					.pipe(Effect.mapError((e) => DevtoolFailure.make({ detail: e.message })))
				const manifest = yield* jsonOf(text, `${pkg}'s package.json`)
				const installed = stringMember(manifest, "version")
				return installed === undefined
					? yield* fail(`${pkg} has no version in the repository`)
					: ([pkg, installed] as const)
			})
		const external = yield* Effect.forEach(
			["arkregex", "effect", "pg", "@types/node", "@types/pg", "typescript"],
			version
		)
		const wanted = ["@bjornpagen/grizzle", "@bjornpagen/grizzle-schema"]
		const missing = Arr.filter(wanted, (w) => !Arr.some(named, ([n]) => n === w))
		if (Arr.isArrayNonEmpty(missing)) {
			return yield* fail(`the packs hold no ${Arr.join(missing, ", ")}`)
		}
		const dependencies: ReadonlyArray<readonly [string, Json]> = [
			...Arr.filter(named, ([n]) => Arr.some(wanted, (w) => w === n)),
			...external
		]
		yield* fs
			.makeDirectory(consumer.dir, { recursive: true })
			.pipe(Effect.mapError((e) => DevtoolFailure.make({ detail: e.message })))
		const write = (file: string, text: string) =>
			fs
				.writeFileString(`${consumer.dir}/${file}`, text)
				.pipe(Effect.mapError((e) => DevtoolFailure.make({ detail: e.message })))
		const manifest = writeJson(
			jsonObject([
				["name", "e2e-consumer"],
				["private", true],
				["type", "module"],
				["dependencies", jsonObject(dependencies)]
			])
		)
		yield* write("package.json", `${manifest}\n`)
		yield* write("tsconfig.json", `${consumerTsconfig}\n`)
		yield* write(
			"pnpm-workspace.yaml",
			`overrides:\n${Arr.join(
				Arr.map(named, ([n, f]) => `  "${n}": "${f}"\n`),
				""
			)}`
		)
		yield* Effect.forEach(templates, (t) => copyInto(t, consumer.dir))
		yield* succeed(run, phase, at(consumer), "pnpm", ["install", "--prefer-offline"])
		return `${named.length} packed packages and ${external.length} registry packages into ${consumer.dir}`
	})

/** A fresh database for a consumer on the shared PostgreSQL 19: dropped if there, then made again. */
export const freshDatabase = (
	run: Run,
	phase: string,
	consumer: Consumer
): Effect.Effect<string, DevtoolFailure, Services> =>
	Effect.gen(function* () {
		yield* succeed(run, phase, inDir(run.dir), "dropdb", [
			"--if-exists",
			"--force",
			consumer.database
		])
		yield* succeed(run, phase, inDir(run.dir), "createdb", [consumer.database])
		const version = yield* sql(run, phase, consumer, "show server_version_num")
		return Str.startsWith("19")(version)
			? `fresh database ${consumer.database} on PostgreSQL ${version}`
			: yield* fail(`the server is PostgreSQL ${version}, not 19`)
	})

/** The consumer's `grizzle` program, from its installed packs. */
const grizzleOf = (consumer: Consumer): string => `${consumer.dir}/node_modules/.bin/grizzle`

/** `grizzle <args>` in the consumer, run as its own phase's command. */
export const grizzle = (
	run: Run,
	phase: string,
	consumer: Consumer,
	args: ReadonlyArray<string>
): Effect.Effect<Ran, DevtoolFailure, Services> =>
	exec(run, phase, at(consumer), grizzleOf(consumer), args)

/** `grizzle generate grizzle.config.ts` in the consumer, required to succeed. */
export const generate = (
	run: Run,
	phase: string,
	consumer: Consumer
): Effect.Effect<string, DevtoolFailure, Services> =>
	Effect.map(
		succeed(run, phase, at(consumer), grizzleOf(consumer), ["generate", "grizzle.config.ts"]),
		(ran) =>
			`grizzle generate grizzle.config.ts: ${oneLine(`${ran.stderr}\n${ran.stdout}`) || "done"}`
	)

/**
 * How long `grizzle migrate` may wait on the migration history table's lock, a required input of the command.
 *
 * @limitKind derived
 * @owner the e2e harness (test/e2e)
 * @unit seconds
 * @scope one grizzle migrate of one e2e consumer
 * @derivation a run's consumer is its database's only migrator, so the lock is never held by another; any wait past
 *   one deadlock_timeout retry is unused, and this bounds only a harness fault holding it
 */
const lockWaitSeconds = 30

/** `grizzle migrate grizzle.config.ts --lock-wait <seconds>` in the consumer, required to succeed. */
export const migrate = (
	run: Run,
	phase: string,
	consumer: Consumer
): Effect.Effect<string, DevtoolFailure, Services> =>
	Effect.map(
		succeed(run, phase, at(consumer), grizzleOf(consumer), [
			"migrate",
			"grizzle.config.ts",
			"--lock-wait",
			`${lockWaitSeconds}`
		]),
		(ran) => `grizzle migrate grizzle.config.ts: ${oneLine(ran.stdout) || "done"}`
	)

/**
 * `grizzle migrate new grizzle.config.ts <name>` in the consumer, required to succeed, and the migration it wrote for a
 * person to review before it is applied: a new folder holding at least one non-empty SQL file, every earlier folder's
 * files unchanged. Answers what it observed and every migration file after it, the next migration's `before`.
 */
export const migrationWritten = (
	run: Run,
	phase: string,
	consumer: Consumer,
	name: string,
	before: ReadonlyArray<readonly [string, string]>
): Effect.Effect<
	{ readonly detail: string; readonly files: ReadonlyArray<readonly [string, string]> },
	DevtoolFailure,
	Services
> =>
	Effect.gen(function* () {
		yield* succeed(run, phase, at(consumer), grizzleOf(consumer), [
			"migrate",
			"new",
			"grizzle.config.ts",
			name
		])
		const files = yield* filesOf(`${consumer.dir}/migrations`)
		const detail = yield* newMigrations(before, files)
		return { detail: `grizzle migrate new wrote ${detail}`, files }
	})

/** The consumer's own typecheck, as an external application runs it. */
export const typecheck = (
	run: Run,
	phase: string,
	consumer: Consumer
): Effect.Effect<string, DevtoolFailure, Services> =>
	Effect.as(
		succeed(run, phase, at(consumer), `${consumer.dir}/node_modules/.bin/tsc`, [
			"-p",
			"tsconfig.json"
		]),
		"main.ts and the generated pair type-check as an external consumer (skipLibCheck off)"
	)

/** One command of the consumer's program, `node main.ts <args>`, required to succeed. */
export const consumerCommand = (
	run: Run,
	phase: string,
	consumer: Consumer,
	args: ReadonlyArray<string>
): Effect.Effect<Ran, DevtoolFailure, Services> =>
	succeed(run, phase, at(consumer), "node", ["main.ts", ...args])

/** A consumer's write that `constraint` must refuse, as a typed Effect failure its program prints. */
export const refusedWrite = (
	run: Run,
	phase: string,
	consumer: Consumer,
	commandName: string,
	args: ReadonlyArray<string>,
	constraint: string
): Effect.Effect<string, DevtoolFailure, Services> =>
	Effect.gen(function* () {
		const ran = yield* consumerCommand(run, phase, consumer, [commandName, ...args])
		const answer = yield* answerOf(ran, commandName)
		const outcome = yield* outcomeOf(answer)
		if (!outcome.refused) {
			return yield* fail(`the write committed; ${constraint} should have refused it`)
		}
		if (outcome.constraint !== constraint) {
			return yield* fail(`refused by ${outcome.constraint}, not ${constraint}`)
		}
		return `Refused by ${constraint}, as a typed Effect failure`
	})

/** The phases every consumer stands on: the engine built and packed, and the published packages packed. */
export const basePhases = (run: Run, target: string): ReadonlyArray<Phase> => [
	{
		name: "engine-build",
		setup: true,
		needs: [],
		body: Effect.as(
			succeed(run, "engine-build", repository, "pnpm", ["idris"]),
			"pnpm idris (compiler/test/build.sh) built grizzle-compile"
		)
	},
	{
		name: "engine-pack",
		setup: true,
		needs: ["engine-build"],
		body: Effect.map(
			succeed(run, "engine-pack", repository, "pnpm", [
				"engine:pack",
				target,
				"compiler/compile/build/exec",
				"grizzle-compile"
			]),
			(ran) => oneLine(ran.stdout)
		)
	},
	{
		name: "pack",
		setup: true,
		needs: ["engine-pack"],
		body: Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const path = yield* Path.Path
			const packer = `${run.repo}/scripts/pack.ts`
			if (!(yield* fs.exists(packer).pipe(Effect.orElseSucceed(() => false)))) {
				return yield* fail(
					"scripts/pack.ts is not in this checkout: no packer builds the published packages (dist JS and d.ts, a version, workspace:* rewritten)"
				)
			}
			const ran = yield* succeed(run, "pack", repository, "node", [packer, run.packs, packVersion])
			const tarballs = Arr.filter(Arr.map(Str.split("\n")(ran.stdout), Str.trim), (l) =>
				Str.endsWith(".tgz")(l)
			)
			if (!Arr.isArrayNonEmpty(tarballs)) {
				return yield* fail(`scripts/pack.ts printed no tarball: ${oneLine(ran.stdout)}`)
			}
			return `${tarballs.length} tarballs: ${Arr.join(
				Arr.map(tarballs, (t) => path.basename(t)),
				", "
			)}`
		})
	}
]
