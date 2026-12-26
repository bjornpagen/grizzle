import { isObject, itemsOf, type Json, member, parseJson } from "@bjornpagen/grizzle-oracle/json"
import { sha256 } from "@bjornpagen/grizzle-text/sha256"
import { assert } from "@bjornpagen/testing/assert"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import type { PgMember } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
/**
 * The harness the crossing's tests share (test/pg/adopt): running a process, the frozen v1 engines at QTI's T1 and C4
 * pins built into the pin cache and driven through their own deployment entry points, each side's codebook, Next's
 * command line run as a Next installer of the case's own, and taking either installation down after a case.
 */
import {
	Array as Arr,
	Config,
	Effect,
	FileSystem,
	Option,
	Redacted,
	Stream,
	String as Str
} from "effect"
import { ChildProcess, type ChildProcessSpawner } from "effect/process"
import * as Pg from "pg"
import { copied, rows } from "#test/pg/cli/cli.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"

export type Services = FileSystem.FileSystem | ChildProcessSpawner.ChildProcessSpawner

/** The input naming the archived QTI checkout (a directory holding packages/timeback, as `git archive` of qti-pie wrote it). */
export const archiveInput = "GRIZZLE_QTI_V1_ARCHIVE"

/** The input naming the extracted C4 bundle (v1r-c4.tar: qti-history's and checks' generated migrations). */
export const c4Input = "GRIZZLE_QTI_C4_BUNDLE"

/** The frozen v1 engine at QTI's T1 pin. */
export const t1Pin = "2248ec0478533597a0b77370a3ed01324da669e2"

/** The frozen v1 engine at C4, the renamed layout QTI-service moves production to before Next. */
export const c4Pin = "644629db0571de7640712bfbab13be5d453b1216"

/** Where the pin cache holds `pin`'s built checkout. */
export const pinDir = (home: string, pin: string): string => `${home}/.cache/grizzle/pins/${pin}`

export interface Ran {
	readonly exit: number
	readonly stdout: string
	readonly stderr: string
}

/** Runs `command` with `args` in `cwd`, its environment the test's plus `env`. */
export const exec = (
	cwd: string,
	command: string,
	args: ReadonlyArray<string>,
	env: Readonly<Record<string, string>>
): Effect.Effect<Ran, never, ChildProcessSpawner.ChildProcessSpawner> =>
	Effect.scoped(
		Effect.gen(function* () {
			const handle = yield* ChildProcess.make(command, args, {
				cwd,
				env,
				extendEnv: true,
				stdin: "ignore"
			})
			const [stdout, stderr, exit] = yield* Effect.all(
				[
					handle.stdout.pipe(Stream.decodeText, Stream.mkString),
					handle.stderr.pipe(Stream.decodeText, Stream.mkString),
					handle.exitCode
				],
				{ concurrency: "unbounded" }
			)
			return { exit: Number(exit), stdout, stderr }
		}).pipe(Effect.orDie)
	)

export const ranText = (r: Ran): string => `exit ${String(r.exit)}\n${r.stdout}${r.stderr}`

const hex = (bytes: Uint8Array): string =>
	Arr.join(
		Arr.map(Array.from(bytes), (b) => Str.padStart(2, "0")(b.toString(16))),
		""
	)

/** The hex SHA-256 of `text`'s UTF-8 bytes. */
export const shaOfText = (text: string): string => hex(sha256(new TextEncoder().encode(text)))

/** A hex digest as a bytea literal. */
export const bytea = (digest: string): string => `'\\x${digest}'::bytea`

/** A text literal. */
export const sqlText = (t: string): string => `'${Str.replaceAll("'", "''")(t)}'`

/** Builds the checkout of `pin` at `dir` once: its files, its toolchain at its gitlink, its dependencies from the store. */
const buildScript = `set -euo pipefail
repo=$1 pin=$2 dir=$3
[ -d "$dir" ] && exit 0
mkdir -p "$(dirname "$dir")"
own=$(mktemp -d "$dir.build-XXXXXX")
trap 'rm -r "$own"' EXIT
git -C "$repo" archive "$pin" | tar -x -C "$own"
link=$(git -C "$repo" rev-parse --verify "$pin:vendor/toolchain")
mkdir -p "$own/vendor/toolchain"
git -C "$repo/vendor/toolchain" archive "$link" | tar -x -C "$own/vendor/toolchain"
(cd "$own" && pnpm install --frozen-lockfile --offline 1>&2)
if mv -T "$own" "$dir"; then trap - EXIT; else [ -d "$dir" ]; fi
`

/** `pin`'s checkout built at `dir` (once: a built one is kept). */
export const buildPin = (pin: string, dir: string) =>
	exec(repoRoot, "bash", ["-c", buildScript, "bash", repoRoot, pin, dir], {})

/** v1's deployment entry points at T1 (@bjornpagen/grizzle/deploy: migrate and drift) over a migrations directory. */
export const t1Driver = `import { Effect, Redacted } from "effect"
import * as NodeServices from "@effect/platform-node/NodeServices"
import pg from "pg"
import * as d from "@bjornpagen/grizzle/deploy"
const [command, migrations, socket, port, database, role, prefix, password] = process.argv.slice(2)
const signIn = () => Effect.succeed({ kind: "password", password: Redacted.make(password) })
const connection = Effect.succeed({
	driver: pg,
	transport: { kind: "unixSocket", directory: socket, port: Number(port) },
	database,
	roleSpace: { kind: "prefixed", prefix },
	role,
	signIn
})
const request = { connection, rolePrefixBytes: 23, planAdvice: "absent", migrations }
const run = { migrate: d.migrate, drift: d.drift }[command]
const report = await Effect.runPromise(run(request, "qti").pipe(Effect.scoped, Effect.provide(NodeServices.layer)))
console.log(JSON.stringify(report))
`

/**
 * C4's deployment entry points (grizzle 644629db, @bjornpagen/grizzle/deploy: migrate and drift) over a migrations
 * directory and the installation `key` it holds, every import resolved in the built pin: the target role space
 * (`stems`, or `prefixed` and its prefix), and the former role space a crossing's roles stand under
 * (StatedFormerSpace: `unstated`, or `prefixed` and its prefix), as QTI-service's runbook migrates production.
 */
export const c4Driver = `import { createRequire } from "node:module"
import { pathToFileURL } from "node:url"
const [pin, command, migrations, key, socket, port, database, role, password, spaceKind, spacePrefix, formerKind, formerPrefix] = process.argv.slice(2)
const from = createRequire(pin + "/package.json")
const load = (spec) => import(pathToFileURL(from.resolve(spec)).href)
const [{ Effect, Redacted }, NodeServices, pgModule, d] = await Promise.all([
	load("effect"), load("@effect/platform-node/NodeServices"), load("pg"), load("@bjornpagen/grizzle/deploy")
])
const pg = pgModule.default ?? pgModule
const signIn = () => Effect.succeed({ kind: "password", password: Redacted.make(password) })
const roleSpace = spaceKind === "prefixed" ? { kind: "prefixed", prefix: spacePrefix } : { kind: "stems" }
const connection = Effect.succeed({
	driver: pg,
	transport: { kind: "unixSocket", directory: socket, port: Number(port) },
	database,
	roleSpace,
	role,
	signIn
})
const deployment = { connection, rolePrefixBytes: 23, planAdvice: "absent", migrations }
const formerRoles = formerKind === "prefixed" ? { kind: "stated", space: { kind: "prefixed", prefix: formerPrefix } } : { kind: "unstated" }
const run = {
	migrate: () => d.migrate(deployment, key, { millis: 30000 }, formerRoles, { kind: "immediate" }),
	drift: () => d.drift(deployment, key)
}[command]
const exit = await Effect.runPromiseExit(run().pipe(Effect.scoped, Effect.provide(NodeServices.layer)))
if (exit._tag === "Success") { console.log(JSON.stringify(exit.value)) } else { console.error(String(exit.cause)); process.exit(1) }
`

/** The target role space as c4Driver reads it: unprefixed stems, or a per-database prefix. */
type C4RoleSpace =
	| { readonly kind: "stems" }
	| { readonly kind: "prefixed"; readonly prefix: string }

/** The target role space as two fixed positional driver arguments. */
const roleSpaceArgs = (space: C4RoleSpace): readonly [string, string] =>
	space.kind === "stems" ? ["stems", ""] : ["prefixed", space.prefix]

/** A former role space as c4Driver reads it: none stated, or v1's T1 roles under `prefix`. */
type Former = { readonly kind: "unstated" } | { readonly kind: "prefixed"; readonly prefix: string }

/** The former space as two fixed positional driver arguments. */
const formerArgs = (former: Former): readonly [string, string] =>
	former.kind === "unstated" ? ["unstated", ""] : ["prefixed", former.prefix]

/** One C4 deployment run: the driver written into `scratch`, the built pin, the migrations directory and its key. */
interface C4Run {
	readonly scratch: string
	readonly pin: string
	readonly migrations: string
	readonly key: string
	readonly member: PgMember
	readonly database: string
	readonly roleSpace: C4RoleSpace
	readonly former: Former
}

/** v1's C4 deployment `command` (migrate or drift) on the run's database, as the member's owner. */
export const c4 = (r: C4Run, command: "migrate" | "drift") =>
	exec(
		r.scratch,
		process.execPath,
		[
			`${r.scratch}/c4.mjs`,
			r.pin,
			command,
			r.migrations,
			r.key,
			r.member.socket,
			String(r.member.port),
			r.database,
			r.member.owner,
			Redacted.value(r.member.password),
			...roleSpaceArgs(r.roleSpace),
			...formerArgs(r.former)
		],
		{}
	)

/** What one step of a case observed: it held, or it failed with what it saw. */
export type Observed =
	| { readonly kind: "held" }
	| { readonly kind: "failed"; readonly detail: string }

export const held: Observed = { kind: "held" }
export const failed = (detail: string): Observed => ({ kind: "failed", detail })

/**
 * A case's v1 QTI installation, as the T1 and C4 engines drive it: its database, QTI's archived timeback package, the
 * T1 pin's workspace (holding v1.mjs, its imports resolved in the pin), the case's v1 role prefix, its scratch directory
 * (C4's assembled migrations directory stands in it) and the home the pin cache is under.
 */
export interface QtiV1 {
	readonly member: PgMember
	readonly database: string
	readonly timeback: string
	readonly t1Workspace: string
	readonly prefix: string
	readonly scratch: string
	readonly home: string
}

/** v1's T1 deployment `command` (migrate or drift) of QTI's installation on the case's database. */
export const t1Qti = (q: QtiV1, command: "migrate" | "drift") =>
	exec(
		q.t1Workspace,
		process.execPath,
		[
			`${q.t1Workspace}/v1.mjs`,
			command,
			`${q.timeback}/migrations`,
			q.member.socket,
			String(q.member.port),
			q.database,
			q.member.owner,
			q.prefix,
			Redacted.value(q.member.password)
		],
		{}
	)

/** C4's migrations directory of QTI's installation, assembled in the case's scratch directory. */
export const c4QtiMigrations = (q: QtiV1): string => `${q.scratch}/c4`

/** v1's C4 deployment of QTI's installation on the case's database, T1's roles stated as the former space. */
export const c4QtiRun = (q: QtiV1): C4Run => ({
	scratch: q.scratch,
	pin: pinDir(q.home, c4Pin),
	migrations: c4QtiMigrations(q),
	key: "qti",
	member: q.member,
	database: q.database,
	roleSpace: { kind: "stems" },
	former: { kind: "prefixed", prefix: q.prefix }
})

/**
 * QTI's installation at T1 moved to C4's renamed layout (3_crossing, 4_v1) by C4's own deployment entry point: the
 * bundle GRIZZLE_QTI_C4_BUNDLE names held against c4.sha256, C4's folders assembled after T1's committed 1_init and
 * 2_f, and migrated as QTI-service's runbook migrates production.
 */
export const c4QtiLayout = (q: QtiV1): Effect.Effect<Observed, never, Services> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const bundle = yield* Config.option(Config.String(c4Input)).pipe(Effect.orDie)
		if (Option.isNone(bundle)) {
			return failed(`${c4Input} is unset: it names the extracted C4 bundle (v1r-c4.tar)`)
		}
		const list = yield* fs.readFileString(`${repoRoot}test/pg/adopt/c4.sha256`).pipe(Effect.orDie)
		const wrong = yield* unsummed(bundle.value, list)
		if (wrong.length > 0) {
			return failed(`the C4 bundle differs from the released bytes:\n${Arr.join(wrong, "\n")}`)
		}
		const built = yield* buildPin(c4Pin, pinDir(q.home, c4Pin))
		if (built.exit !== 0) {
			return failed(`building grizzle ${c4Pin}: ${built.stderr}`)
		}
		const qti = `${c4QtiMigrations(q)}/qti`
		yield* fs.copy(`${bundle.value}/packages/qti-history/migrations/qti`, qti).pipe(Effect.orDie)
		for (const folder of ["1_init", "2_f"]) {
			yield* fs
				.copy(`${q.timeback}/migrations/qti/${folder}`, `${qti}/${folder}`)
				.pipe(Effect.orDie)
		}
		yield* fs.writeFileString(`${q.scratch}/c4.mjs`, c4Driver).pipe(Effect.orDie)
		yield* rows(q.member, q.database, `GRANT pg_signal_backend TO "${q.member.owner}"`)
		const migrated = yield* c4(c4QtiRun(q), "migrate")
		return migrated.exit === 0 ? held : failed(`C4 migrate: ${ranText(migrated)}`)
	})

/** QTI's archived timeback package (packages/timeback of the checkout GRIZZLE_QTI_V1_ARCHIVE names); unset or missing fails the case. */
export const timebackDir = Effect.gen(function* () {
	const fs = yield* FileSystem.FileSystem
	const archiveRoot = yield* Config.option(Config.String(archiveInput)).pipe(Effect.orDie)
	assert.ok(
		Option.isSome(archiveRoot),
		`${archiveInput} is unset: it names the archived QTI checkout (holding packages/timeback)`
	)
	const timeback = `${archiveRoot.value}/packages/timeback`
	const present = yield* fs.exists(timeback).pipe(Effect.orDie)
	assert.ok(present, `${archiveInput}: ${timeback} is missing`)
	return timeback
})

/** The T1 pin built under `home`'s pin cache and a scratch workspace of the case's inside it, holding v1.mjs. */
export const t1WorkspaceOf = (home: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const t1Dir = pinDir(home, t1Pin)
		const built = yield* buildPin(t1Pin, t1Dir)
		assert.equal(built.exit, 0, `building grizzle ${t1Pin}: ${built.stderr}`)
		const t1Workspace = yield* fs
			.makeTempDirectoryScoped({ directory: `${t1Dir}/test`, prefix: ".cross-" })
			.pipe(Effect.orDie)
		yield* fs.writeFileString(`${t1Workspace}/v1.mjs`, t1Driver).pipe(Effect.orDie)
		return t1Workspace
	})

/** The files `list` (sha256sum's lines) names under `dir` that do not hold their sums. */
export const unsummed = (dir: string, list: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const wrong: Array<string> = []
		for (const line of Arr.filter(Str.split(list, "\n"), Str.isNonEmpty)) {
			const [want, path] = Str.split(line, "  ")
			const bytes = yield* Effect.option(fs.readFile(`${dir}/${path ?? ""}`))
			const got = bytes.pipe(
				Option.map((b) => hex(sha256(b))),
				Option.getOrElse(() => "missing")
			)
			if (got !== want) {
				wrong.push(`${path ?? line}: ${got}`)
			}
		}
		return wrong
	}).pipe(Effect.orDie)

/** Runs `sql` in one transaction as `user` (the member's owner, or the cluster's superuser): its error's text, or none. */
export const transact = (
	member: PgMember,
	database: string,
	user: "owner" | "superuser",
	sql: string
): Effect.Effect<Option.Option<string>> =>
	Effect.scoped(
		Effect.acquireRelease(
			Effect.promise(() => {
				const client = new Pg.Client({
					host: member.socket,
					port: member.port,
					user: user === "owner" ? member.owner : bootstrapSuperuser(),
					password: Redacted.value(member.password),
					database
				})
				return client.connect().then(() => client)
			}),
			(client) => Effect.promise(() => client.end())
		).pipe(
			Effect.flatMap((client) =>
				Effect.promise(() =>
					client
						.query("BEGIN")
						.then(() => client.query(sql))
						.then(() => client.query("COMMIT"))
						.then(
							() => Option.none<string>(),
							(error: unknown) => client.query("ROLLBACK").then(() => Option.some(String(error)))
						)
				)
			)
		)
	)

/** A JSON file's value, read as grizzle's endpoints read JSON; a file that is no JSON fails the case. */
export const jsonFile = (path: string): Effect.Effect<Json, never, FileSystem.FileSystem> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const t = yield* Effect.orDie(fs.readFileString(path))
		return Option.getOrElse(parseJson(t), () => assert.fail(`${path} holds no JSON`))
	})

/**
 * Codes by handle: each enumeration's handles in code order, as one side's own codebook states them, a retired code
 * naming none.
 */
export type Codes = ReadonlyMap<string, ReadonlyArray<Option.Option<string>>>

/** The code of `handle` in `enumeration` by one side's codebook; a handle its codebook does not hold fails the case. */
export const codeOf = (codes: Codes, enumeration: string, handle: string): string =>
	Option.match(Arr.findFirstIndex(codes.get(enumeration) ?? [], Option.contains(handle)), {
		onNone: () => assert.fail(`the codebook holds no code of ${enumeration} ${handle}`),
		onSome: (code) => `${code}`
	})

/** The handle a codebook's slot names: none for a retired code, whose slot names no handle. */
const handleOf = (slot: Json): Option.Option<string> =>
	Option.filter(member(slot, "handle"), (h): h is string => typeof h === "string")

/** The items of a value's member `key`, where it holds an array; none where it holds no such member. */
const itemsAt = (value: Json, key: string): ReadonlyArray<Json> =>
	Option.match(member(value, key), { onNone: () => [], onSome: itemsOf })

/** v1's rosters (snapshot.json `rosters`): each enumeration's handles in code order. */
export const v1Codes = (snapshot: Json): Codes => {
	const codes = new Map<string, ReadonlyArray<Option.Option<string>>>()
	for (const rosters of Option.toArray(member(snapshot, "rosters"))) {
		for (const name of isObject(rosters) ? rosters.members.keys() : []) {
			codes.set(name, Arr.map(itemsAt(rosters, name), handleOf))
		}
	}
	return codes
}

/** Next's codebook (snapshot.json `codebook`): each enumeration's handles in code order, a retired code none. */
export const nextCodes = (snapshot: Json): Codes => {
	const codes = new Map<string, ReadonlyArray<Option.Option<string>>>()
	for (const e of itemsAt(snapshot, "codebook")) {
		for (const name of Option.toArray(member(e, "name"))) {
			if (typeof name === "string") {
				codes.set(name, Arr.map(itemsAt(e, "codes"), handleOf))
			}
		}
	}
	return codes
}

const prefixLetters = "abcdefghijklmnopqrstuvwxyz0123456789"

/** The case's v1 role prefix: v1's roles are the cluster's, so each database's are its own (led by a letter). */
export const prefixOf = (database: string): string =>
	`a${Str.slice(-12)(
		Arr.join(
			Arr.filter(Str.split(database, ""), (c) => Str.includes(c)(prefixLetters)),
			""
		)
	)}`

/**
 * The Next installer of a case: a login of its own that owns only Next's installation (the owner fence, GZ0924, refuses
 * a superuser beside v1's, since a superuser is a member of every role), as production installs Next.
 */
export const installerOf = (database: string): string => `${prefixOf(database)}_next`
export const installerPassword = "next"

/** The command line's run of `argv`: the checkout's main.ts with the engine the Idris gate built. */
const nextDriver = (checkoutRoot: string): string =>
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

/** What one run of Next's command line answered: its exit status and every line it printed, out then err. */
export interface Answered {
	readonly status: number
	readonly lines: ReadonlyArray<string>
}

/** Next's command line on `project`, against `database`, as `installer`. */
export const nextCli = (
	checkoutRoot: string,
	project: string,
	member: PgMember,
	database: string,
	installer: string,
	argv: ReadonlyArray<string>
): Effect.Effect<Answered, never, ChildProcessSpawner.ChildProcessSpawner> =>
	Effect.map(
		exec(
			project,
			process.execPath,
			["--input-type=module", "-e", nextDriver(checkoutRoot), "--", ...argv],
			{
				PGHOST: member.socket,
				PGPORT: String(member.port),
				PGUSER: installer,
				PGPASSWORD: installerPassword,
				PGDATABASE: database
			}
		),
		(ran) => ({
			status: ran.exit,
			lines: Arr.filter(Str.split(`${ran.stdout}${ran.stderr}`, "\n"), Str.isNonEmpty)
		})
	)

export const linesText = (ran: Answered): string =>
	`exit ${String(ran.status)}: ${Arr.join(ran.lines, "; ")}`

/**
 * The Next project of `fixture` (a directory of test/fixtures holding grizzle.config.ts and its modules) at `dir`, each
 * file a copy of the case's own, the checkout's node_modules linked, installed by a managed administrator.
 */
export const managedProjectAt = (checkoutRoot: string, fixture: string, dir: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const from = `${checkoutRoot}/test/fixtures/${fixture}`
		for (const entry of yield* fs.readDirectory(from, { recursive: true })) {
			const info = yield* fs.stat(`${from}/${entry}`)
			if (info.type === "Directory") {
				yield* fs.makeDirectory(`${dir}/${entry}`, { recursive: true })
			} else {
				yield* copied(`${from}/${entry}`, `${dir}/${entry}`)
			}
		}
		yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
		const config = yield* fs.readFileString(`${dir}/grizzle.config.ts`)
		yield* fs.writeFileString(
			`${dir}/grizzle.config.ts`,
			Str.replace(`installer: "bootstrapSuperuser"`, `installer: "managedAdministrator"`)(config)
		)
	}).pipe(Effect.orDie)

/**
 * `installer` made able to install Next in `database`: CREATE and CONNECT WITH GRANT OPTION. Granted again on both
 * sides after dropNext, whose DROP OWNED takes the installer's grants on every database with it.
 */
export const installerIn = (member: PgMember, database: string, installer: string) =>
	rows(
		member,
		database,
		`GRANT CREATE, CONNECT ON DATABASE "${database}" TO "${installer}" WITH GRANT OPTION`
	)

/** The Next installer made in `database` (LOGIN CREATEROLE), able to install there and to read every v1 schema's tables. */
export const makeInstaller = (member: PgMember, database: string, installer: string) =>
	Effect.gen(function* () {
		yield* rows(
			member,
			database,
			`CREATE ROLE "${installer}" LOGIN CREATEROLE PASSWORD '${installerPassword}'`
		)
		yield* installerIn(member, database, installer)
		yield* rows(
			member,
			database,
			`DO $$ DECLARE s text; BEGIN FOR s IN SELECT nspname FROM pg_catalog.pg_namespace WHERE nspname !~ '^pg_' AND nspname NOT IN ('information_schema', 'public') LOOP EXECUTE format('GRANT USAGE ON SCHEMA %I TO %I', s, '${installer}'); EXECUTE format('GRANT SELECT ON ALL TABLES IN SCHEMA %I TO %I', s, '${installer}'); END LOOP; END $$`
		)
	})

/** The catalogue of `schemas`: relations and columns, constraints, indexes and functions, one line each. */
const catalogueSql = (schemas: ReadonlyArray<string>): string => {
	const names = Arr.join(Arr.map(schemas, sqlText), ", ")
	return `
SELECT n.nspname || '.' || c.relname || ' ' || c.relkind::text || ' ' ||
       coalesce((SELECT string_agg(a.attname || ':' || format_type(a.atttypid, a.atttypmod) || ':' || a.attnotnull::text || ':' || a.attgenerated::text, ',' ORDER BY a.attnum)
                   FROM pg_catalog.pg_attribute a WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped), '')
  FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
 WHERE n.nspname IN (${names})
UNION ALL
SELECT n.nspname || '.' || x.conname || ' ' || pg_catalog.pg_get_constraintdef(x.oid)
  FROM pg_catalog.pg_constraint x JOIN pg_catalog.pg_namespace n ON n.oid = x.connamespace
 WHERE n.nspname IN (${names})
UNION ALL
SELECT indexdef FROM pg_catalog.pg_indexes WHERE schemaname IN (${names})
UNION ALL
SELECT n.nspname || '.' || p.proname || '(' || pg_catalog.pg_get_function_identity_arguments(p.oid) || ')'
  FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
 WHERE n.nspname IN (${names})`
}

/**
 * The image a crossing's fuzz compares: the catalogue of `schemas` and each of `relations`' rows (in `schema`), sorted,
 * as one text.
 */
export const imageOf = (
	member: PgMember,
	database: string,
	schemas: ReadonlyArray<string>,
	schema: string,
	relations: ReadonlyArray<string>
) =>
	Effect.gen(function* () {
		const catalogue = yield* rows(member, database, catalogueSql(schemas))
		const tables = yield* Effect.forEach(relations, (r) =>
			Effect.map(
				rows(member, database, `SELECT t::text FROM "${schema}"."${r}" t`),
				(rs) => `${r}: ${Arr.join(Arr.sort(rs, Str.Order), " ")}`
			)
		)
		return `${Arr.join(Arr.sort(catalogue, Str.Order), "\n")}\n${Arr.join(tables, "\n")}`
	})

/**
 * Next's installation of `root` in `database` taken down whole, so the next one on the cluster can create its roles
 * again: what its roles and its installer own there dropped in one statement, then its roles in one (memberships among
 * them hold each other, so one at a time is refused).
 */
export const dropNext = (member: PgMember, database: string, root: string, installer: string) =>
	Effect.gen(function* () {
		const roles = yield* rows(
			member,
			database,
			`SELECT rolname FROM pg_catalog.pg_roles WHERE rolname LIKE '%${root}%'`
		)
		const quoted = Arr.map(roles, (r) => `"${r}"`)
		yield* rows(
			member,
			database,
			`DROP OWNED BY ${Arr.join([...quoted, `"${installer}"`], ", ")} CASCADE`
		)
		if (Arr.isReadonlyArrayNonEmpty(quoted)) {
			yield* rows(member, database, `DROP ROLE ${Arr.join(quoted, ", ")}`)
		}
	})

/** Which cluster-wide roles a crossing case owns and may clean up at teardown without touching sibling workers. */
interface OwnedRoles {
	readonly prefixes: ReadonlyArray<string>
	readonly roots: ReadonlyArray<string>
}

const matchesOwned = (scope: OwnedRoles, role: string): boolean =>
	Arr.some(scope.prefixes, (p) => Str.startsWith(p)(role)) ||
	Arr.some(scope.roots, (r) => Str.includes(r)(role))

/**
 * Holds cluster-wide session advisory locks on `member`'s `postgres` database for `scopes` in ascending order for the
 * lifetime of the caller's scope. Acquired before a case registers its `dropOwnedRoles` finalizer so LIFO cleanup drops
 * every cluster-wide role before releasing the lock, serializing concurrent workers sharing a cluster member without
 * racing on `pg_authid_rolname_index` (`23505`) or duplicate role creation (`42710`).
 */
export const holdClusterRoles = (member: PgMember, scopes: ReadonlyArray<string>) =>
	Effect.gen(function* () {
		const client = yield* Effect.acquireRelease(
			Effect.promise(() => {
				const c = new Pg.Client({
					host: member.socket,
					port: member.port,
					user: bootstrapSuperuser(),
					database: "postgres"
				})
				return c.connect().then(() => c)
			}),
			(c) => Effect.promise(() => c.end())
		)
		for (const scope of Arr.dedupe(Arr.sort(scopes, Str.Order))) {
			yield* Effect.promise(() =>
				client.query("SELECT pg_catalog.pg_advisory_lock(pg_catalog.hashtextextended($1, 0))", [
					`grizzle:adopt:roles:${scope}`
				])
			)
		}
	})

/**
 * Drops the cluster-wide roles owned by this case's `scope` that hold no dependencies outside `databases`.
 *
 * Cluster members are shared across concurrent test workers, and PostgreSQL's `DROP OWNED BY` strips shared
 * `pg_database` ACLs (`dbid = 0`) cluster-wide (`pg_shdepend.c:shdepDropOwned`). Filtering by both `scope` and
 * `pg_shdepend` keeps teardown from revoking or dropping another worker's roles, and running each statement through
 * `transact` (rather than `Effect.ignore(rows(...))`, which does not catch defects) absorbs any concurrent race.
 */
export const dropOwnedRoles = (
	member: PgMember,
	databases: Arr.NonEmptyReadonlyArray<string>,
	scope: OwnedRoles
): Effect.Effect<void> =>
	Effect.gen(function* () {
		const first = Arr.headNonEmpty(databases)
		const dbs = Arr.join(Arr.map(databases, sqlText), ", ")
		const unshared = yield* rows(
			member,
			first,
			`SELECT r.rolname
  FROM pg_catalog.pg_roles r
 WHERE NOT EXISTS (
   SELECT FROM pg_catalog.pg_shdepend s
    WHERE s.refclassid = 'pg_catalog.pg_authid'::pg_catalog.regclass
      AND s.refobjid = r.oid
      AND (
        (s.dbid <> 0 AND s.dbid NOT IN (SELECT oid FROM pg_catalog.pg_database WHERE datname IN (${dbs})))
        OR (s.dbid = 0 AND s.classid = 'pg_catalog.pg_database'::pg_catalog.regclass AND s.objid NOT IN (SELECT oid FROM pg_catalog.pg_database WHERE datname IN (${dbs})))
      )
 )
 ORDER BY r.rolname`
		)
		const owned = Arr.filter(unshared, (role) => matchesOwned(scope, role))
		const quoted = (role: string): string => `"${Str.replaceAll('"', '""')(role)}"`
		for (const role of owned) {
			for (const database of databases) {
				yield* transact(member, database, "superuser", `DROP OWNED BY ${quoted(role)} CASCADE`)
			}
		}
		if (Arr.isReadonlyArrayNonEmpty(owned)) {
			const batch = yield* transact(
				member,
				first,
				"superuser",
				`DROP ROLE ${Arr.join(Arr.map(owned, quoted), ", ")}`
			)
			if (Option.isSome(batch)) {
				for (const role of owned) {
					yield* transact(member, first, "superuser", `DROP ROLE ${quoted(role)}`)
				}
			}
		}
	})

/** A lower letter or digit before an upper letter, each captured: where v1's snake case puts an underscore. */
const CASE_BOUNDARY = regex("([a-z0-9])([A-Z])", "gu")

/** v1's spelling of a declared name (core/identity.ts nameSegments at T1 and C4) for the names the crossing's facts use. */
export const snake = (name: string): string =>
	Str.toLowerCase(Str.replace(CASE_BOUNDARY, "$1_$2")(name))

/**
 * `sql` run on v1's `table` inside v1's own data-step bracket (its physical/ddl/immutable.ts guardBracket): every
 * trigger of the table that is no constraint's dropped, `sql` run, and each trigger created again by its own definition,
 * all in one DO block, so no committed state and no other transaction sees the table unguarded, and `sql` fires no guard
 * and logs no capture (so v1's commit-time judge, which reads the captures, judges none of it).
 */
export const inBracket = (table: string, sql: string): string =>
	`DO $$ DECLARE defs text[]; t name; d text; BEGIN
	SELECT pg_catalog.array_agg(pg_catalog.pg_get_triggerdef(oid)) INTO defs FROM pg_catalog.pg_trigger WHERE tgrelid = '${table}'::regclass AND NOT tgisinternal;
	FOR t IN SELECT tgname FROM pg_catalog.pg_trigger WHERE tgrelid = '${table}'::regclass AND NOT tgisinternal LOOP
		EXECUTE pg_catalog.format('DROP TRIGGER %I ON %s', t, '${table}'::regclass);
	END LOOP;
	${sql};
	FOREACH d IN ARRAY COALESCE(defs, '{}') LOOP EXECUTE d; END LOOP;
END $$`

/** Runs `sql` in one transaction as `user`, failing the case with its error. */
export const inTransaction = (
	member: PgMember,
	database: string,
	user: "owner" | "superuser",
	sql: string
): Effect.Effect<void> =>
	Effect.map(transact(member, database, user, sql), (error) =>
		assert.ok(Option.isNone(error), `${user}: ${Option.getOrElse(error, () => "")}`)
	)

/** What a case's Next side runs: the checkout, the project, the database and its installer. */
export interface NextRun {
	readonly checkout: string
	readonly project: string
	readonly member: PgMember
	readonly database: string
	readonly installer: string
}

export const nextOf = (n: NextRun, argv: ReadonlyArray<string>) =>
	nextCli(n.checkout, n.project, n.member, n.database, n.installer, argv)

/** Next's command line run on the case's project; the case fails unless it exits 0. */
export const nextHeld = (n: NextRun, argv: ReadonlyArray<string>) =>
	Effect.map(nextOf(n, argv), (ran) => {
		assert.equal(ran.status, 0, `grizzle ${Arr.join(argv, " ")}: ${linesText(ran)}`)
	})

export const migrate = ["migrate", "grizzle.config.ts", "--lock-wait", "30"] as const

/** The project of `fixture` (a directory of test/fixtures) installed fresh in the run's database: its first folder drafted, generated and applied. */
export const installNext = (n: NextRun, fixture: string) =>
	Effect.gen(function* () {
		yield* managedProjectAt(n.checkout, fixture, n.project)
		yield* nextHeld(n, ["migrate", "new", "grizzle.config.ts", "init"])
		yield* nextHeld(n, ["generate", "grizzle.config.ts"])
		yield* nextHeld(n, migrate)
	})

/** The drafted crossing folder of `root` in the run's project: its two files, 01-cross.sql and 02-verify.sql. */
export const crossingFiles = (run: NextRun, root: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const at = `${run.project}/migrations/${root}`
		const folder = Option.getOrElse(
			Arr.findFirst(yield* Effect.orDie(fs.readDirectory(at)), Str.endsWith("_crossing")),
			() => assert.fail(`${at} holds no crossing`)
		)
		const cross = yield* Effect.orDie(fs.readFileString(`${at}/${folder}/01-cross.sql`))
		const verify = yield* Effect.orDie(fs.readFileString(`${at}/${folder}/02-verify.sql`))
		return { cross, verify }
	})
