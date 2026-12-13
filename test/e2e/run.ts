/**
 * The customer's path, end to end, as named phases (the e2e harness):
 *
 *   node test/e2e/run.ts <run directory> <status directory>
 *
 * It builds and packs the engine, packs the published packages as a customer resolves them, installs them into a
 * fresh consumer directory outside the repository (no workspace, no path aliases: only the tarballs), writes the
 * consumer's schema, configuration and program (test/e2e/consumer/v1), generates, holds the intentional compile
 * refusal, applies the migration to a fresh PostgreSQL 19 database, type-checks the consumer's import of the generated
 * module, and runs a read, a write, the read again and a write its key refuses. Then, over that populated installation,
 * it moves the schema to version 2 (test/e2e/consumer/v2), generates and migrates again, and holds that every row
 * survived and both versions' programs answer. A second consumer, Blueprint Builder's (test/e2e/consumer/blueprint over
 * test/fixtures/consumers/blueprint/standards.schema.ts, the schema its consumer owner restated), installs into a
 * database of its own, loads and cuts over a release, and reads currentRelease as a builder of attested claims.
 *
 * Every phase is distinct. A phase runs when every phase it needs passed. Otherwise it is "not reached", naming the
 * failed phase it needed. A phase that runs either passes or fails with its exact error (its command's own output),
 * never a skip. Each phase's full output is in the run directory's logs/<phase>.log. The verdicts go to
 * <status directory>/status.txt, and to status-<commit>.txt beside it. The run exits 0 when every phase passed, else 1,
 * and writes its verdict last, to <run directory>/verdict: "pass" when every phase passed, "fail" otherwise, then the
 * count; scripts/e2e.sh answers by that file alone.
 */

import { DevtoolFailure } from "@bjornpagen/devtools/devtool"
import { runDevtool } from "@bjornpagen/devtools/run"
import {
	isArray,
	isObject,
	type Json,
	jsonArray,
	jsonObject,
	readJson,
	writeJson
} from "@bjornpagen/grizzle-text/json"
import {
	Array as Arr,
	Cause,
	Config,
	Console,
	Effect,
	FileSystem,
	Order,
	Path,
	Stream,
	String as Str
} from "effect"
import { ChildProcess, type ChildProcessSpawner } from "effect/process"

/** Every phase, in the order it runs. */
const phaseNames = [
	"engine-build",
	"engine-pack",
	"pack",
	"install",
	"cli",
	"compile-refusal",
	"generate",
	"generated-pair",
	"check",
	"migration-written",
	"database",
	"migrate",
	"installed",
	"typecheck",
	"read",
	"write",
	"read-changed",
	"write-refused",
	"populate",
	"v2-generate",
	"v2-migration-written",
	"v2-migrate",
	"data-kept",
	"v2-typecheck",
	"v2-read",
	"v2-write",
	"v2-read-changed",
	"v2-write-refused",
	"blueprint-install",
	"blueprint-generate",
	"blueprint-generated-pair",
	"blueprint-migration-written",
	"blueprint-database",
	"blueprint-migrate",
	"blueprint-typecheck",
	"blueprint-populate",
	"blueprint-read"
] as const

type PhaseName = (typeof phaseNames)[number]

/**
 * The phases that prepare the path rather than hold a claim of it: a failure of one is a setup failure, counted apart,
 * so a run that prepared nothing reports that and never reads as a verdict on grizzle's behaviour.
 */
const setupPhases: ReadonlyArray<PhaseName> = [
	"engine-build",
	"engine-pack",
	"pack",
	"install",
	"database",
	"blueprint-install",
	"blueprint-database"
]

/** A phase's verdict: passed with what it observed, failed with its exact error, or never run for a failed need. */
type Outcome =
	| { readonly tag: "Passed"; readonly detail: string }
	| { readonly tag: "Failed"; readonly detail: string }
	| { readonly tag: "NotReached"; readonly need: PhaseName }

/** One consumer application of a run: its directory, outside the repository, and the database it installs into. */
interface Consumer {
	readonly dir: string
	readonly database: string
}

/** Where a run works: the repository it checks, its run directory and its two consumers. */
interface Run {
	readonly repo: string
	readonly dir: string
	readonly packs: string
	readonly shop: Consumer
	readonly blueprint: Consumer
	readonly logs: string
	readonly socket: string
	readonly superuser: string
	readonly path: string
	readonly home: string
}

/** What a phase's body needs from the platform. */
type Services = FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner

/** What a command printed and how it ended. */
interface Ran {
	readonly exit: number
	readonly stdout: string
	readonly stderr: string
}

const fail = (detail: string): Effect.Effect<never, DevtoolFailure> =>
	Effect.fail(DevtoolFailure.make({ detail }))

/** One line of a command's output for a status line: its non-empty lines joined, its full text in the log. */
const oneLine = (text: string): string =>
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

const repository: Where = { side: "repository" }
/** A directory of the run's own (its packs, the run directory), against the server's maintenance database. */
const inDir = (dir: string): Where => ({ side: "consumer", dir, database: "postgres" })
/** A consumer's directory, against its database. */
const at = (consumer: Consumer): Where => ({ side: "consumer", ...consumer })

/** Runs `command` where `where` says, appending its output to the phase's log. */
const exec = (
	run: Run,
	phase: PhaseName,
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
const succeed = (
	run: Run,
	phase: PhaseName,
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
const sql = (
	run: Run,
	phase: PhaseName,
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

/** A product as the consumer's read answers it. */
interface Product {
	readonly sku: string
	readonly name: string
}

/** A review as the consumer's reviewsOf answers it. */
interface Review {
	readonly author: string
	readonly body: string
}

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
const stringMember = (value: Json, key: string): string | undefined => {
	const member = isObject(value) ? value.members.get(key) : undefined
	return typeof member === "string" ? member : undefined
}

/** The member `key` of an object, or none. */
const member = (value: Json, key: string): Json | undefined =>
	isObject(value) ? value.members.get(key) : undefined

/** A consumer command's answer: one JSON line `{"command": command, "value": …}`, its value. */
const answerOf = (ran: Ran, commandName: string): Effect.Effect<Json, DevtoolFailure> =>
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
const arrayOf = <A>(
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

const productOf = (value: Json): Product | undefined => {
	const sku = stringMember(value, "sku")
	const name = stringMember(value, "name")
	return sku === undefined || name === undefined ? undefined : { sku, name }
}

const reviewOf = (value: Json): Review | undefined => {
	const author = stringMember(value, "author")
	const body = stringMember(value, "body")
	return author === undefined || body === undefined ? undefined : { author, body }
}

const outcomeOf = (value: Json): Effect.Effect<WriteOutcome, DevtoolFailure> => {
	const refused = member(value, "refused")
	const constraint = stringMember(value, "constraint")
	return refused === false
		? Effect.succeed({ refused: false })
		: refused === true && constraint !== undefined
			? Effect.succeed({ refused: true, constraint })
			: fail("a write's outcome is neither committed nor refused by a constraint")
}

/** Runs one command of the consumer's program, requiring exit 0. */
const consumerCommand = (
	run: Run,
	phase: PhaseName,
	args: ReadonlyArray<string>
): Effect.Effect<Ran, DevtoolFailure, Services> =>
	succeed(run, phase, at(run.shop), "node", ["main.ts", ...args])

/** Rows by their text, so two reads compare as sets and their order as a claim of its own. */
const rowText = (row: { readonly sku: string; readonly name: string }): string =>
	`${row.sku}\u0000${row.name}`

/** Whether `rows` are strictly ascending by their key's bytes (C.UTF-8): the canonical result order. */
const ascending = (keys: ReadonlyArray<string>): boolean =>
	Arr.every(
		Arr.zip(keys, Arr.drop(keys, 1)),
		([a, b]) => Buffer.compare(Buffer.from(a), Buffer.from(b)) < 0
	)

/** Reads every product through the consumer, holding the canonical order. */
const readProducts = (
	run: Run,
	phase: PhaseName
): Effect.Effect<ReadonlyArray<Product>, DevtoolFailure, Services> =>
	Effect.gen(function* () {
		const ran = yield* consumerCommand(run, phase, ["read"])
		const answer = yield* answerOf(ran, "read")
		const products = yield* arrayOf(answer, "products' rows", productOf)
		if (!ascending(Arr.map(products, (p) => p.sku))) {
			return yield* fail(
				`products answered out of its result key's order (sku ascending): ${Arr.join(
					Arr.map(products, (p) => p.sku),
					", "
				)}`
			)
		}
		return products
	})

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

/** The products each version writes: the first before the read that must change, the rest to populate. */
const first: Product = { sku: "sku-001", name: "Lamp" }
const more = [
	{ sku: "sku-002", name: "Desk" },
	{ sku: "sku-003", name: "Chair" }
] as const
/** The Learning Commons release the Blueprint consumer loads and cuts over to. */
const release = "v1.17.0"
const firstReview = { sku: "sku-002", author: "ada", body: "sturdy" } as const

/** Copies every file of `from` into `to`, replacing what is there. */
const copyInto = (from: string, to: string): Effect.Effect<void, DevtoolFailure, Services> =>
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

/** The migration files generate wrote beside the ones before it: at least one new, each a non-empty SQL text. */
const newMigrations = (
	before: ReadonlyArray<readonly [string, string]>,
	after: ReadonlyArray<readonly [string, string]>
): Effect.Effect<string, DevtoolFailure> => {
	const changed = Arr.filter(before, ([p, t]) => !Arr.some(after, ([q, u]) => p === q && t === u))
	if (Arr.isArrayNonEmpty(changed)) {
		return fail(
			`generate changed or deleted applied migration files: ${Arr.join(
				Arr.map(changed, ([p]) => p),
				", "
			)}`
		)
	}
	const added = Arr.filter(after, ([p]) => !Arr.some(before, ([q]) => p === q))
	const sqlFiles = Arr.filter(added, ([p]) => Str.endsWith(".sql")(p))
	if (!Arr.isArrayNonEmpty(sqlFiles)) {
		return fail(
			`generate wrote no migration to review under migrations/ (new files: ${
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
const generatedPair = (
	run: Run,
	phase: PhaseName,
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
const tableOf = (
	run: Run,
	phase: PhaseName,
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
const rowsOf = (
	run: Run,
	phase: PhaseName,
	table: string
): Effect.Effect<string, DevtoolFailure, Services> =>
	sql(
		run,
		phase,
		run.shop,
		`select coalesce(string_agg(row_to_json(t)::text, E'\\n' order by row_to_json(t)::text collate "C"), '') from ${table} t`
	)

/**
 * Installs a consumer as a customer would: the run's packs and the registry packages it imports, by their versions in
 * the repository, into a fresh directory whose pnpm-workspace.yaml maps every packed name to its tarball, with the
 * consumer's files copied in from `templates`, each a directory of files.
 */
const installConsumer = (
	run: Run,
	phase: PhaseName,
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
		yield* succeed(run, phase, at(consumer), "pnpm", [phase, "--prefer-offline"])
		return `${named.length} packed packages and ${external.length} registry packages into ${consumer.dir}`
	})

/** A fresh database for a consumer on the shared PostgreSQL 19: dropped if there, then made again. */
const freshDatabase = (
	run: Run,
	phase: PhaseName,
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

/** Each phase's needs and its body, which answers what it observed. */
interface Phase {
	readonly needs: ReadonlyArray<PhaseName>
	readonly body: Effect.Effect<string, DevtoolFailure, Services>
}

/** The phases of one run, with the state they hand each other. */
const phasesOf = (run: Run, target: string): Readonly<Record<PhaseName, Phase>> => {
	const state: {
		migrationsV1: ReadonlyArray<readonly [string, string]>
		populated: string
		productsBefore: ReadonlyArray<Product>
	} = { migrationsV1: [], populated: "", productsBefore: [] }
	const consumerTemplates = `${run.repo}/test/e2e/consumer`
	const migrations = `${run.shop.dir}/migrations`
	const grizzleOf = (consumer: Consumer): string => `${consumer.dir}/node_modules/.bin/grizzle`
	const generate = (phase: PhaseName, consumer: Consumer) =>
		Effect.map(
			succeed(run, phase, at(consumer), grizzleOf(consumer), ["generate", "grizzle.config.ts"]),
			(ran) =>
				`grizzle generate grizzle.config.ts: ${oneLine(`${ran.stderr}\n${ran.stdout}`) || "done"}`
		)
	const grizzle = grizzleOf(run.shop)
	const migrate = (phase: PhaseName, consumer: Consumer) =>
		Effect.map(
			succeed(run, phase, at(consumer), grizzleOf(consumer), ["migrate", "grizzle.config.ts"]),
			(ran) => `grizzle migrate grizzle.config.ts: ${oneLine(ran.stdout) || "done"}`
		)
	const typecheck = (phase: PhaseName, consumer: Consumer) =>
		Effect.as(
			succeed(run, phase, at(consumer), `${consumer.dir}/node_modules/.bin/tsc`, [
				"-p",
				"tsconfig.json"
			]),
			"main.ts and the generated pair type-check as an external consumer (skipLibCheck off)"
		)
	const refused = (
		phase: PhaseName,
		commandName: string,
		args: ReadonlyArray<string>,
		constraint: string
	) =>
		Effect.gen(function* () {
			const ran = yield* consumerCommand(run, phase, [commandName, ...args])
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
	return {
		"engine-build": {
			needs: [],
			body: Effect.as(
				succeed(run, "engine-build", repository, "pnpm", ["idris"]),
				"pnpm idris (compiler/test/build.sh) built grizzle-compile"
			)
		},
		"engine-pack": {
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
		pack: {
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
				const ran = yield* succeed(run, "pack", repository, "node", [
					packer,
					run.packs,
					packVersion
				])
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
		},
		install: {
			needs: ["pack"],
			body: installConsumer(run, "install", run.shop, [`${consumerTemplates}/v1`])
		},
		cli: {
			needs: ["install"],
			body: Effect.gen(function* () {
				const ran = yield* succeed(run, "cli", at(run.shop), grizzle, ["--help"])
				return Str.includes("grizzle generate")(ran.stdout)
					? "grizzle --help answers its usage"
					: yield* fail(`grizzle --help printed no usage: ${oneLine(ran.stdout)}`)
			})
		},
		"compile-refusal": {
			needs: ["cli"],
			body: Effect.gen(function* () {
				const ran = yield* exec(run, "compile-refusal", at(run.shop), grizzle, [
					"generate",
					"refused.config.ts"
				])
				if (ran.exit !== 1) {
					return yield* fail(
						`grizzle generate refused.config.ts ended with status ${ran.exit}, not 1 (refused): ${oneLine(ran.stderr)}`
					)
				}
				return Str.includes("wide.schema.ts:7")(ran.stderr)
					? `refused at wide.schema.ts:7: ${oneLine(ran.stderr)}`
					: yield* fail(
							`refused, but not at Note's line (wide.schema.ts:7): ${oneLine(ran.stderr)}`
						)
			})
		},
		generate: {
			needs: ["cli"],
			body: Effect.gen(function* () {
				state.migrationsV1 = []
				return yield* generate("generate", run.shop)
			})
		},
		"generated-pair": {
			needs: ["generate"],
			body: generatedPair(run, "generated-pair", run.shop, "shop", [
				"products",
				"addProducts",
				"clerk",
				"till"
			])
		},
		check: {
			needs: ["generated-pair"],
			body: Effect.as(
				succeed(run, "check", at(run.shop), grizzle, ["check", "grizzle.config.ts"]),
				"grizzle check finds every generated file current"
			)
		},
		"migration-written": {
			needs: ["generate"],
			body: Effect.gen(function* () {
				const after = yield* filesOf(migrations)
				const detail = yield* newMigrations([], after)
				state.migrationsV1 = after
				return detail
			})
		},
		database: { needs: [], body: freshDatabase(run, "database", run.shop) },
		migrate: { needs: ["migration-written", "database"], body: migrate("migrate", run.shop) },
		installed: {
			needs: ["migrate"],
			body: Effect.map(
				tableOf(run, "installed", run.shop, "Product"),
				(t) => `Product installed as ${t}`
			)
		},
		typecheck: { needs: ["generated-pair"], body: typecheck("typecheck", run.shop) },
		read: {
			needs: ["typecheck", "installed"],
			body: Effect.gen(function* () {
				const rows = yield* readProducts(run, "read")
				state.productsBefore = rows
				return Arr.isReadonlyArrayNonEmpty(rows)
					? yield* fail(`a fresh installation answered ${rows.length} products, not none`)
					: "products answers no rows on the fresh installation"
			})
		},
		write: {
			needs: ["read"],
			body: Effect.map(
				consumerCommand(run, "write", ["write", first.sku, first.name]),
				(ran) => `addProducts ${first.sku}: ${oneLine(ran.stdout)}`
			)
		},
		"read-changed": {
			needs: ["write"],
			body: Effect.gen(function* () {
				const rows = yield* readProducts(run, "read-changed")
				const got = Arr.map(rows, rowText)
				return got.length === 1 && got[0] === rowText(first)
					? `products answers the written row: ${first.sku} ${first.name}`
					: yield* fail(
							`products answered ${Arr.join(got, "; ")}, not exactly ${first.sku} ${first.name}`
						)
			})
		},
		"write-refused": {
			needs: ["read-changed"],
			body: refused("write-refused", "refuse", [first.sku], "Product.key")
		},
		populate: {
			needs: ["write-refused"],
			body: Effect.gen(function* () {
				yield* Effect.forEach(more, (p) =>
					consumerCommand(run, "populate", ["write", p.sku, p.name])
				)
				const table = yield* tableOf(run, "populate", run.shop, "Product")
				state.populated = yield* rowsOf(run, "populate", table)
				state.productsBefore = yield* readProducts(run, "populate")
				const lines = Arr.filter(Str.split("\n")(state.populated), (l) => l !== "")
				return lines.length === 1 + more.length
					? `${lines.length} products stored before version 2`
					: yield* fail(
							`${lines.length} rows stored, not ${1 + more.length}: ${oneLine(state.populated)}`
						)
			})
		},
		"v2-generate": {
			needs: ["populate"],
			body: Effect.gen(function* () {
				yield* copyInto(`${consumerTemplates}/v2`, run.shop.dir)
				yield* generate("v2-generate", run.shop)
				return yield* generatedPair(run, "v2-generate", run.shop, "shop", [
					"products",
					"addProducts",
					"reviewsOf",
					"addReviews",
					"clerk",
					"till"
				])
			})
		},
		"v2-migration-written": {
			needs: ["v2-generate"],
			body: Effect.flatMap(filesOf(migrations), (after) => newMigrations(state.migrationsV1, after))
		},
		"v2-migrate": { needs: ["v2-migration-written"], body: migrate("v2-migrate", run.shop) },
		"data-kept": {
			needs: ["v2-migrate"],
			body: Effect.gen(function* () {
				const table = yield* tableOf(run, "data-kept", run.shop, "Product")
				const after = yield* rowsOf(run, "data-kept", table)
				yield* tableOf(run, "data-kept", run.shop, "Review")
				return after === state.populated
					? "every Product row is byte-identical after the version 2 migration; Review installed"
					: yield* fail(
							`Product's rows changed: before ${oneLine(state.populated)}; after ${oneLine(after)}`
						)
			})
		},
		"v2-typecheck": { needs: ["v2-generate"], body: typecheck("v2-typecheck", run.shop) },
		"v2-read": {
			needs: ["v2-typecheck", "data-kept"],
			body: Effect.gen(function* () {
				const read = yield* readProducts(run, "v2-read")
				const rows = Arr.map(read, rowText)
				const before = Arr.map(state.productsBefore, rowText)
				return Arr.join(rows, "\n") === Arr.join(before, "\n")
					? `products answers the same ${rows.length} rows through version 2's module`
					: yield* fail(
							`products answered ${Arr.join(rows, "; ")}; before the migration ${Arr.join(before, "; ")}`
						)
			})
		},
		"v2-write": {
			needs: ["v2-read"],
			body: Effect.map(
				consumerCommand(run, "v2-write", [
					"review",
					firstReview.sku,
					firstReview.author,
					firstReview.body
				]),
				(ran) => `addReviews ${firstReview.sku}/${firstReview.author}: ${oneLine(ran.stdout)}`
			)
		},
		"v2-read-changed": {
			needs: ["v2-write"],
			body: Effect.gen(function* () {
				const ran = yield* consumerCommand(run, "v2-read-changed", ["reviews", firstReview.sku])
				const answer = yield* answerOf(ran, "reviews")
				const reviews = yield* arrayOf(answer, "reviewsOf's rows", reviewOf)
				const got = Arr.map(reviews, (r) => `${r.author}: ${r.body}`)
				const want = `${firstReview.author}: ${firstReview.body}`
				return got.length === 1 && got[0] === want
					? `reviewsOf ${firstReview.sku} answers the written review`
					: yield* fail(
							`reviewsOf ${firstReview.sku} answered ${Arr.join(got, "; ")}, not exactly ${want}`
						)
			})
		},
		"v2-write-refused": {
			needs: ["v2-read-changed"],
			body: refused("v2-write-refused", "orphan", ["sku-999"], "reviewedProduct")
		},
		"blueprint-install": {
			needs: ["pack"],
			body: installConsumer(run, "blueprint-install", run.blueprint, [
				`${consumerTemplates}/blueprint`,
				`${run.repo}/test/fixtures/consumers/blueprint`
			])
		},
		"blueprint-generate": {
			needs: ["blueprint-install"],
			body: generate("blueprint-generate", run.blueprint)
		},
		"blueprint-generated-pair": {
			needs: ["blueprint-generate"],
			body: generatedPair(run, "blueprint-generated-pair", run.blueprint, "standards", [
				"currentRelease",
				"loadRelease",
				"cutOver",
				"builder",
				"releaseAdmin",
				"blueprint_app",
				"standards_admin"
			])
		},
		"blueprint-migration-written": {
			needs: ["blueprint-generate"],
			body: Effect.flatMap(filesOf(`${run.blueprint.dir}/migrations`), (after) =>
				newMigrations([], after)
			)
		},
		"blueprint-database": {
			needs: [],
			body: freshDatabase(run, "blueprint-database", run.blueprint)
		},
		"blueprint-migrate": {
			needs: ["blueprint-migration-written", "blueprint-database"],
			body: migrate("blueprint-migrate", run.blueprint)
		},
		"blueprint-typecheck": {
			needs: ["blueprint-generated-pair"],
			body: typecheck("blueprint-typecheck", run.blueprint)
		},
		"blueprint-populate": {
			needs: ["blueprint-typecheck", "blueprint-migrate"],
			body: Effect.gen(function* () {
				const blueprint = (args: ReadonlyArray<string>) =>
					succeed(run, "blueprint-populate", at(run.blueprint), "node", ["main.ts", ...args])
				yield* blueprint(["load", release])
				const loaded = yield* tableOf(run, "blueprint-populate", run.blueprint, "ReleaseLoaded")
				yield* sql(
					run,
					"blueprint-populate",
					run.blueprint,
					`insert into ${loaded} (graph, at, release) values ('learningCommons', now(), '${release}')`
				)
				yield* blueprint(["cutOver", release])
				const activation = yield* tableOf(
					run,
					"blueprint-populate",
					run.blueprint,
					"ReleaseActivation"
				)
				const rows = yield* sql(
					run,
					"blueprint-populate",
					run.blueprint,
					`select count(*) from ${activation} a join ${loaded} l on a.loaded = l.at and a.release = l.release`
				)
				return rows === "1"
					? `loadRelease ${release} as releaseAdmin, ReleaseLoaded by the bootstrap superuser (the schema declares no program writing it), cutOver ${release}: one activation of the load's at`
					: yield* fail(`${rows} activations name the load's at, not one`)
			})
		},
		"blueprint-read": {
			needs: ["blueprint-populate"],
			body: Effect.gen(function* () {
				const ran = yield* succeed(run, "blueprint-read", at(run.blueprint), "node", [
					"main.ts",
					"current"
				])
				const answer = yield* answerOf(ran, "current")
				const rows = yield* arrayOf(answer, "currentRelease's rows", (row) => {
					const at = stringMember(row, "at")
					const named = stringMember(row, "release")
					return at === undefined || named === undefined ? undefined : { at, release: named }
				})
				const [only, ...rest] = rows
				return only !== undefined && !Arr.isArrayNonEmpty(rest) && only.release === release
					? `currentRelease as builder (sub user_x, attested role editor) answers exactly ${release} at ${only.at}`
					: yield* fail(
							`currentRelease answered ${rows.length} rows (${Arr.join(
								Arr.map(rows, (r) => `${r.release} at ${r.at}`),
								"; "
							)}), not exactly ${release}`
						)
			})
		}
	}
}

/** A verdict's status line. */
const statusLine = (name: PhaseName, outcome: Outcome): string => {
	switch (outcome.tag) {
		case "Passed":
			return `PASS        ${name}  ${outcome.detail}`
		case "Failed":
			return `${Arr.contains(setupPhases, name) ? "SETUP-FAIL " : "FAIL       "} ${name}  ${outcome.detail}`
		case "NotReached":
			return `NOT-REACHED ${name}  needs ${outcome.need}, which did not pass`
	}
}

const main = Effect.gen(function* () {
	const fs = yield* FileSystem.FileSystem
	const path = yield* Path.Path
	const [dirArg, statusArg, ...rest] = yield* Effect.sync((): ReadonlyArray<string> =>
		process.argv.slice(2)
	)
	if (dirArg === undefined || statusArg === undefined || Arr.isArrayNonEmpty(rest)) {
		return yield* fail(
			"Name the run directory and the status directory: node test/e2e/run.ts <run directory> <status directory>"
		)
	}
	const repo = path.resolve(import.meta.dirname, "..", "..")
	const dir = path.resolve(dirArg)
	const statusDir = path.resolve(statusArg)
	const runtime = yield* Config.String("XDG_RUNTIME_DIR")
	const run: Run = {
		repo,
		dir,
		packs: `${dir}/packs`,
		shop: { dir: `${dir}/consumer`, database: `grizzle_e2e_${path.basename(dir)}` },
		blueprint: {
			dir: `${dir}/consumer-blueprint`,
			database: `grizzle_e2e_blueprint_${path.basename(dir)}`
		},
		logs: `${dir}/logs`,
		socket: `${runtime}/postgresql`,
		superuser: yield* Config.String("USER"),
		path: yield* Config.String("PATH"),
		home: yield* Config.String("HOME")
	}
	const io = (detail: string) => (e: { readonly message: string }) =>
		DevtoolFailure.make({ detail: `${detail}: ${e.message}` })
	yield* fs
		.remove(dir, { recursive: true, force: true })
		.pipe(Effect.mapError(io(`${dir} could not be emptied`)))
	yield* Effect.forEach([run.packs, run.logs, statusDir], (d) =>
		fs.makeDirectory(d, { recursive: true }).pipe(Effect.mapError(io(`${d} could not be made`)))
	)
	const head = yield* exec(run, "engine-build", repository, "git", ["log", "-1", "--format=%H %s"])
	const commit = Str.slice(0, 12)(head.stdout)
	const target = `${process.platform}-${process.arch}`
	const phases = phasesOf(run, target)
	const outcomes = new Map<PhaseName, Outcome>()
	const lines: Array<string> = []
	for (const name of phaseNames) {
		const phase = phases[name]
		const blocked = Arr.findFirst(phase.needs, (n) => outcomes.get(n)?.tag !== "Passed")
		const outcome: Outcome =
			blocked._tag === "Some"
				? { tag: "NotReached", need: blocked.value }
				: yield* phase.body.pipe(
						Effect.map((detail): Outcome => ({ tag: "Passed", detail })),
						Effect.catchTag("DevtoolFailure", (e) =>
							Effect.succeed<Outcome>({
								tag: "Failed",
								detail: e.detail
							})
						),
						Effect.catchCause((cause) =>
							Effect.succeed<Outcome>({
								tag: "Failed",
								detail: `a defect, not a phase's failure: ${cause.pipe(Cause.pretty, oneLine)}`
							})
						)
					)
		outcomes.set(name, outcome)
		const line = statusLine(name, outcome)
		lines.push(line)
		yield* Console.log(line)
	}
	const count = (tag: Outcome["tag"]) =>
		Arr.filter(phaseNames, (n) => outcomes.get(n)?.tag === tag).length
	const passed = count("Passed")
	const setupFailed = Arr.filter(setupPhases, (n) => outcomes.get(n)?.tag === "Failed").length
	const text = `grizzle e2e of next ${Str.trim(head.stdout)}\nrun directory ${dir}, logs ${run.logs}\n${Arr.join(lines, "\n")}\n${passed} passed, ${count("Failed")} failed (${setupFailed} of them setup), ${count("NotReached")} not reached, of ${phaseNames.length} phases\n`
	yield* fs
		.writeFileString(`${statusDir}/status-${commit}.txt`, text)
		.pipe(Effect.mapError(io("status")))
	yield* fs.writeFileString(`${statusDir}/status.txt`, text).pipe(Effect.mapError(io("status")))
	const allPassed = passed === phaseNames.length
	yield* fs
		.writeFileString(
			`${dir}/verdict`,
			`${allPassed ? "pass" : "fail"} ${passed} of ${phaseNames.length} phases passed\n`
		)
		.pipe(Effect.mapError(io("verdict")))
	return allPassed ? 0 : 1
})

runDevtool(main)
