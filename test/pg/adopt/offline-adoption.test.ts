import { sha256 } from "@bjornpagen/grizzle-text/sha256"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
/**
 * The crossing of QTI's v1 installation into Next (AGENTS.md, "Format crossings carry the data"; compiler/ddl
 * Migrate.Crossing, `grizzle migrate cross`), on a fresh PostgreSQL 19 database of its own, one case per declared
 * source: T1 (grizzle 2248ec04, QTI's folders 1_init and 2_f, where production stands) and C4 (grizzle 644629db, the
 * renamed layout 3_crossing + 4_v1, where QTI-service moves production before Next).
 *
 * The v1 side is frozen and read, never edited: the engine is the pin's own checkout, built from this repository's
 * history into the pin cache, run through its own deployment entry points; the installation is QTI's committed timeback
 * package (qti-pie 1e9f4c6a, archive/T1-1212), read from the archived copy GRIZZLE_QTI_V1_ARCHIVE names, every byte
 * held against test/pg/adopt/timeback.sha256 before anything runs; C4's generated folders come from the bundle
 * GRIZZLE_QTI_C4_BUNDLE names (v1r-c4.tar, extracted), held against test/pg/adopt/c4.sha256.
 *
 * The phases, each observed before the next runs; the first that does not hold is the case's failure:
 * 1. the archived inputs are exact; 2. v1 installs them (and, for C4, migrates them to the renamed layout); 3. v1's six
 * media tables hold synthetic rows, written as their owner, and v1's drift is clean (the before observation); 4. Next
 * installs its QTI media project (test/fixtures/next-gate) fresh in the same database through its public command line
 * (`grizzle migrate new`, `generate`, `migrate`); 5. `grizzle migrate cross` drafts the crossing as the next folder; 6.
 * `grizzle migrate` applies it; 7. every Next media relation holds exactly v1's rows, as multisets, both ways, read by
 * this test's own queries (never the crossing's); 8. a replay changes nothing; 9. a crossing of a v1 relation Next holds
 * no relation for, holding a row, is refused in its transaction and leaves no row; 10. a source of an undeclared format
 * is refused by the engine (GZ1201); 11. v1's drift is unchanged (the after observation).
 */
import {
	Array as Arr,
	Cause,
	Config,
	Effect,
	Exit,
	FileSystem,
	Option,
	Redacted,
	Stream,
	String as Str
} from "effect"
import { ChildProcess, type ChildProcessSpawner } from "effect/process"
import * as Pg from "pg"
import { dropRoles, gateProjectAt, rows } from "#test/pg/cli/cli.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"

/** A snapshot.json's format member, its value captured. */
const SNAPSHOT_FORMAT = regex('"format": "([^"]*)"', "u")

/** The installation's root, as test/fixtures/next-gate declares it. */
const root = "TimebackLists"

/**
 * Every row of v1's `table` deleted inside v1's own data-step bracket (its physical/ddl/immutable.ts guardBracket):
 * every trigger of the table that is no constraint's dropped, the rows deleted, and each trigger created again by its own
 * definition, all in one DO block, so no committed state and no other transaction sees the table unguarded, and the
 * DELETE fires no guard and logs no capture.
 */
const emptiedInBracket = (table: string): string =>
	`DO $$ DECLARE defs text[]; t name; d text; BEGIN
	SELECT pg_catalog.array_agg(pg_catalog.pg_get_triggerdef(oid)) INTO defs FROM pg_catalog.pg_trigger WHERE tgrelid = '${table}'::regclass AND NOT tgisinternal;
	FOR t IN SELECT tgname FROM pg_catalog.pg_trigger WHERE tgrelid = '${table}'::regclass AND NOT tgisinternal LOOP
		EXECUTE pg_catalog.format('DROP TRIGGER %I ON %s', t, '${table}'::regclass);
	END LOOP;
	DELETE FROM ${table};
	FOREACH d IN ARRAY COALESCE(defs, '{}') LOOP EXECUTE d; END LOOP;
END $$`

/** The input naming the archived QTI checkout (a directory holding packages/timeback, as `git archive` of qti-pie wrote it). */
const archiveInput = "GRIZZLE_QTI_V1_ARCHIVE"

/** The logins next-gate's installation declares, each replacing v1's of the same name. */
const nextLogins = ["timeback_loader_app", "timeback_reader_app", "timeback_writer_app"] as const

/** The frozen v1 engine at QTI's T1 pin. */
const t1Pin = "2248ec0478533597a0b77370a3ed01324da669e2"

/** The head v1's committed timeback migrations install at T1 (HEADS.md). */
const t1Head = "565d1915be1440f3a98010c92bc61d0912dbf84302d575e27730ce320c6120fb"

type Services = FileSystem.FileSystem | ChildProcessSpawner.ChildProcessSpawner

interface Ran {
	readonly exit: number
	readonly stdout: string
	readonly stderr: string
}

/** Runs `command` with `args` in `cwd`, its environment the test's plus `env`. */
const exec = (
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

const ranText = (r: Ran): string => `exit ${String(r.exit)}\n${r.stdout}${r.stderr}`

/** Runs `sql` as the member's owner in one transaction: its error's text, or none. */
const asOwner = (
	member: PgMember,
	database: string,
	sql: string
): Effect.Effect<Option.Option<string>> =>
	Effect.scoped(
		Effect.acquireRelease(
			Effect.promise(() => {
				const client = new Pg.Client({
					host: member.socket,
					port: member.port,
					user: member.owner,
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

const hex = (bytes: Uint8Array): string =>
	Arr.join(
		Arr.map(Array.from(bytes), (b) => Str.padStart(2, "0")(b.toString(16))),
		""
	)

const shaOfText = (text: string): string => hex(sha256(new TextEncoder().encode(text)))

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

/** v1's deployment entry points at T1 (@bjornpagen/grizzle/deploy: migrate and drift) over a migrations directory. */
const t1Driver = `import { Effect, Redacted } from "effect"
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

/** What every phase of a case reads. */
interface Run {
	readonly member: PgMember
	readonly database: string
	readonly checkout: string
	readonly timeback: string
	readonly t1Workspace: string
	readonly project: string
	readonly prefix: string
	readonly source: Source
	readonly v1Drift: { value: string }
	/** The case's own scratch directory (C4's assembled migrations directory stands in it). */
	readonly scratch: string
	readonly home: string
}

/** A declared source: its name, the schema v1 stores the media relations in, and the renames Next's layers need. */
interface Source {
	readonly name: "T1" | "C4"
	readonly media: string
	readonly renames: ReadonlyArray<string>
	/** Each Next login and the v1 login it replaces (`<v1 login>=<Next login>`). */
	readonly logins: (r: Run) => ReadonlyArray<string>
	/** The directory holding the v1 snapshot.json the crossing reads. */
	readonly snapshotDir: (r: Run) => string
	/** v1's own install of the layout, after T1's. */
	readonly layout: (r: Run) => Effect.Effect<Observed, never, Services>
	readonly drift: (r: Run) => Effect.Effect<Ran, never, Services>
}

type Observed = { readonly kind: "held" } | { readonly kind: "failed"; readonly detail: string }

const held: Observed = { kind: "held" }
const failed = (detail: string): Observed => ({ kind: "failed", detail })

/** v1's T1 deployment `command` (migrate or drift) on the case's database. */
const t1 = (r: Run, command: string) =>
	exec(
		r.t1Workspace,
		process.execPath,
		[
			`${r.t1Workspace}/v1.mjs`,
			command,
			`${r.timeback}/migrations`,
			r.member.socket,
			String(r.member.port),
			r.database,
			r.member.owner,
			r.prefix,
			Redacted.value(r.member.password)
		],
		{}
	)

const t1Source: Source = {
	name: "T1",
	media: "timeback_stored",
	renames: [],
	logins: (r) => Arr.map(nextLogins, (l) => `${r.prefix}__timeback_lists__${l}=l__${root}__${l}`),
	snapshotDir: (r) => `${r.timeback}/migrations/qti`,
	layout: () => Effect.succeed(held),
	drift: (r) => t1(r, "drift")
}

/** The frozen v1 engine at C4, the renamed layout QTI-service moves production to before Next. */
const c4Pin = "644629db0571de7640712bfbab13be5d453b1216"

/** The input naming the extracted C4 bundle (v1r-c4.tar: packages/qti-history/migrations/qti's generated files). */
const c4Input = "GRIZZLE_QTI_C4_BUNDLE"

/**
 * C4's deployment entry points (grizzle 644629db, @bjornpagen/grizzle/deploy: migrate and drift) over QTI's C4
 * migrations directory (T1's 1_init and 2_f, C4's 3_crossing and 4_v1), every import resolved in the built pin: stems
 * role space, T1's roles stated as the former space, as QTI-service's runbook migrates production.
 */
const c4Driver = `import { createRequire } from "node:module"
import { pathToFileURL } from "node:url"
const [pin, command, migrations, socket, port, database, role, former, password] = process.argv.slice(2)
const from = createRequire(pin + "/package.json")
const load = (spec) => import(pathToFileURL(from.resolve(spec)).href)
const [{ Effect, Redacted }, NodeServices, pgModule, d] = await Promise.all([
	load("effect"), load("@effect/platform-node/NodeServices"), load("pg"), load("@bjornpagen/grizzle/deploy")
])
const pg = pgModule.default ?? pgModule
const signIn = () => Effect.succeed({ kind: "password", password: Redacted.make(password) })
const connection = Effect.succeed({
	driver: pg,
	transport: { kind: "unixSocket", directory: socket, port: Number(port) },
	database,
	roleSpace: { kind: "stems" },
	role,
	signIn
})
const deployment = { connection, rolePrefixBytes: 23, planAdvice: "absent", migrations }
const formerRoles = { kind: "stated", space: { kind: "prefixed", prefix: former } }
const run = {
	migrate: () => d.migrate(deployment, "qti", { millis: 30000 }, formerRoles, { kind: "immediate" }),
	drift: () => d.drift(deployment, "qti")
}[command]
const exit = await Effect.runPromiseExit(run().pipe(Effect.scoped, Effect.provide(NodeServices.layer)))
if (exit._tag === "Success") { console.log(JSON.stringify(exit.value)) } else { console.error(String(exit.cause)); process.exit(1) }
`

const c4Pins = (r: Run): string => `${r.home}/.cache/grizzle/pins/${c4Pin}`
const c4Migrations = (r: Run): string => `${r.scratch}/c4`

/** v1's C4 deployment `command` (migrate or drift) on the case's database. */
const c4 = (r: Run, command: string) =>
	exec(
		r.scratch,
		process.execPath,
		[
			`${r.scratch}/c4.mjs`,
			c4Pins(r),
			command,
			c4Migrations(r),
			r.member.socket,
			String(r.member.port),
			r.database,
			r.member.owner,
			r.prefix,
			Redacted.value(r.member.password)
		],
		{}
	)

/** The files `list` (sha256sum's lines) names under `dir` that do not hold their sums. */
const unsummed = (dir: string, list: string) =>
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

const c4Source: Source = {
	name: "C4",
	media: "qti_history",
	renames: ["History=TimebackStored", "Lists=TimebackLists"],
	logins: () =>
		Arr.map(nextLogins, (l) => `qti__${Str.replace("timeback_", "")(l)}=l__${root}__${l}`),
	snapshotDir: (r) => `${c4Migrations(r)}/qti`,
	layout: (r) =>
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
			const built = yield* exec(
				repoRoot,
				"bash",
				["-c", buildScript, "bash", repoRoot, c4Pin, c4Pins(r)],
				{}
			)
			if (built.exit !== 0) {
				return failed(`building grizzle ${c4Pin}: ${built.stderr}`)
			}
			const qti = `${c4Migrations(r)}/qti`
			yield* fs.copy(`${bundle.value}/packages/qti-history/migrations/qti`, qti).pipe(Effect.orDie)
			for (const folder of ["1_init", "2_f"]) {
				yield* fs
					.copy(`${r.timeback}/migrations/qti/${folder}`, `${qti}/${folder}`)
					.pipe(Effect.orDie)
			}
			yield* fs.writeFileString(`${r.scratch}/c4.mjs`, c4Driver).pipe(Effect.orDie)
			yield* rows(r.member, r.database, `GRANT pg_signal_backend TO "${r.member.owner}"`)
			const migrated = yield* c4(r, "migrate")
			return migrated.exit === 0 ? held : failed(`C4 migrate: ${ranText(migrated)}`)
		}),
	drift: (r) => c4(r, "drift")
}

/** The synthetic rows: four addresses (two answered by a file, two absent), two files, two module paths. */
const urls: ReadonlyArray<string> = [
	"https://media.example/a.png",
	"https://media.example/b.json",
	"https://media.example/c",
	"https://media.example/d"
]
const fileA = shaOfText("file a")
const fileB = shaOfText("file b")
const bytea = (digest: string): string => `'\\x${digest}'::bytea`
const urlDigest = (i: number): string => bytea(shaOfText(urls[i] ?? ""))

/** The seed, in the media schema `s` (v1's codes: MediaVerdict absent 0, file 1; MediaAbsentStatus dnsNotFound 0, http400 1). */
const seedSql = (s: string): string =>
	Arr.join(
		[
			...Arr.map(
				urls,
				(u, i) =>
					`INSERT INTO ${s}.media_address (url, verdict, url_digest) VALUES (convert_to('${u}', 'UTF8'), ${i < 2 ? "1" : "0"}, ${urlDigest(i)});`
			),
			`INSERT INTO ${s}.media_file (extension, media_digest) VALUES ('png', ${bytea(fileA)}), ('json', ${bytea(fileB)});`,
			`INSERT INTO ${s}.media_url (extension, media_digest, url_digest) VALUES ('png', ${bytea(fileA)}, ${urlDigest(0)}), ('json', ${bytea(fileB)}, ${urlDigest(1)});`,
			`INSERT INTO ${s}.media_absent (status, url_digest) VALUES (0, ${urlDigest(2)}), (1, ${urlDigest(3)});`,
			`INSERT INTO ${s}.media_content_name (content_name, url_digest) VALUES ('pkg/${Str.repeat(40)("a")}.png', ${urlDigest(0)}), ('pkg/${Str.repeat(40)("b")}.json', ${urlDigest(1)});`,
			`INSERT INTO ${s}.module_path (config_digest, module, path) VALUES (${bytea(fileB)}, 'alpha', 'modules/alpha.js'), (${bytea(fileB)}, 'beta', 'modules/beta.js');`
		],
		"\n"
	)

/**
 * Each media relation's rows as this test reads them on both sides, every cell as text (bytea as hex, a code as its
 * handle), sorted: v1's by its schema and codes, Next's by its own.
 */
const v1Images = (s: string): ReadonlyArray<readonly [string, string]> => [
	[
		"MediaAddress",
		`SELECT encode(url, 'hex') || '|' || encode(url_digest, 'hex') || '|' || (ARRAY['absent','file'])[verdict + 1] FROM ${s}.media_address`
	],
	["MediaFile", `SELECT extension || '|' || encode(media_digest, 'hex') FROM ${s}.media_file`],
	[
		"MediaUrl",
		`SELECT extension || '|' || encode(media_digest, 'hex') || '|' || encode(url_digest, 'hex') FROM ${s}.media_url`
	],
	[
		"MediaAbsent",
		`SELECT (ARRAY['dnsNotFound','http400','http404','http410','refusedOutside','s3NoSuchKey','unaddressable','unreachable'])[status + 1] || '|' || encode(url_digest, 'hex') FROM ${s}.media_absent`
	],
	[
		"MediaContentName",
		`SELECT content_name || '|' || encode(url_digest, 'hex') FROM ${s}.media_content_name`
	],
	[
		"ModulePath",
		`SELECT encode(config_digest, 'hex') || '|' || module || '|' || path FROM ${s}.module_path`
	]
]

const nextImages: ReadonlyArray<readonly [string, string]> = [
	[
		"MediaAddress",
		`SELECT encode("url", 'hex') || '|' || encode("urlDigest", 'hex') || '|' || (ARRAY['absent','file'])["verdict" + 1] FROM "TimebackStored"."MediaAddress"`
	],
	[
		"MediaFile",
		`SELECT "extension" || '|' || encode("mediaDigest", 'hex') FROM "TimebackStored"."MediaFile"`
	],
	[
		"MediaUrl",
		`SELECT "extension" || '|' || encode("mediaDigest", 'hex') || '|' || encode("urlDigest", 'hex') FROM "TimebackStored"."MediaUrl"`
	],
	[
		"MediaAbsent",
		`SELECT (ARRAY['dnsNotFound','http400','http404','http410','refusedOutside','s3NoSuchKey','unaddressable','unreachable'])["status" + 1] || '|' || encode("urlDigest", 'hex') FROM "TimebackStored"."MediaAbsent"`
	],
	[
		"MediaContentName",
		`SELECT "contentName" || '|' || encode("urlDigest", 'hex') FROM "TimebackStored"."MediaContentName"`
	],
	[
		"ModulePath",
		`SELECT encode("configDigest", 'hex') || '|' || "module" || '|' || "path" FROM "TimebackStored"."ModulePath"`
	]
]

/** Each relation's image rows, sorted, as one comparable text per relation. */
const imagesOf = (r: Run, images: ReadonlyArray<readonly [string, string]>) =>
	Effect.forEach(images, ([name, sql]) =>
		Effect.map(
			rows(r.member, r.database, sql),
			(rs) => `${name}: ${Arr.join(Arr.sort(rs, Str.Order), ", ")}`
		)
	)

/**
 * The seeded v1 rows as this test reads them (v1Images), dumped once before any crossing and stored with the test: phases
 * 3, 7 and 12 hold the live rows to it, never to a re-read of v1.
 */
const frozenDump = `${repoRoot}test/pg/adopt/v1-media.frozen`

const frozen = Effect.gen(function* () {
	const fs = yield* FileSystem.FileSystem
	return yield* fs.readFileString(frozenDump).pipe(Effect.orDie)
})

const imageText = (images: ReadonlyArray<string>): string => `${Arr.join(images, "\n")}\n`

/** Next's command line on the case's project. */
/** The Next installer: a login of its own that owns only Next's installation (the owner fence, GZ0924, refuses a
 * superuser beside v1's, since a superuser is a member of every role), as production installs Next. */
const installerOf = (r: Run): string => `${r.prefix}_next`
const installerPassword = "next"

/** The command line's run of `argv`: the checkout's main.ts with the engine the Idris gate built, as the Next installer. */
const nextDriver = (checkoutRoot: string): string =>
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

/** Next's command line on the case's project, as the Next installer: its exit status and every line it printed. */
const next = (r: Run, argv: ReadonlyArray<string>) =>
	Effect.map(
		exec(
			r.project,
			process.execPath,
			["--input-type=module", "-e", nextDriver(r.checkout), "--", ...argv],
			{
				PGHOST: r.member.socket,
				PGPORT: String(r.member.port),
				PGUSER: installerOf(r),
				PGPASSWORD: installerPassword,
				PGDATABASE: r.database
			}
		),
		(ran) => ({
			status: ran.exit,
			lines: Arr.filter(Str.split(`${ran.stdout}${ran.stderr}`, "\n"), Str.isNonEmpty)
		})
	)

const linesText = (ran: {
	readonly status: number
	readonly lines: ReadonlyArray<string>
}): string => `exit ${String(ran.status)}: ${Arr.join(ran.lines, "; ")}`

interface Phase {
	readonly name: string
	readonly run: (r: Run) => Effect.Effect<Observed, never, Services>
}

const phases: ReadonlyArray<Phase> = [
	{
		name: "1. the archived QTI timeback package is exactly the committed bytes (timeback.sha256)",
		run: (r) =>
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem
				const list = yield* fs.readFileString(`${repoRoot}test/pg/adopt/timeback.sha256`)
				const wrong: Array<string> = []
				for (const line of Arr.filter(Str.split(list, "\n"), Str.isNonEmpty)) {
					const [want, path] = Str.split(line, "  ")
					const bytes = yield* Effect.option(fs.readFile(`${r.timeback}/${path ?? ""}`))
					const got = bytes.pipe(
						Option.map((b) => hex(sha256(b))),
						Option.getOrElse(() => "missing")
					)
					if (got !== want) {
						wrong.push(`${path ?? line}: ${got}`)
					}
				}
				return wrong.length === 0
					? held
					: failed(`files differ from the committed bytes:\n${Arr.join(wrong, "\n")}`)
			}).pipe(Effect.orDie)
	},
	{
		name: "2. v1 installs QTI's committed migrations at T1, then its layout",
		run: (r) =>
			Effect.gen(function* () {
				const installed = yield* t1(r, "migrate")
				if (installed.exit !== 0) {
					return failed(ranText(installed))
				}
				return yield* r.source.layout(r)
			})
	},
	{
		name: "3. v1's six media tables hold the synthetic rows, written as their owner; v1's drift is clean",
		run: (r) =>
			Effect.gen(function* () {
				const seeded = yield* asOwner(r.member, r.database, seedSql(r.source.media))
				if (Option.isSome(seeded)) {
					return failed(seeded.value)
				}
				const seededImage = imageText(yield* imagesOf(r, v1Images(r.source.media)))
				const dump = yield* frozen
				if (seededImage !== dump) {
					return failed(
						`the seeded v1 rows are not the frozen dump (${frozenDump}):\n${seededImage}`
					)
				}
				const drift = yield* r.source.drift(r)
				r.v1Drift.value = drift.stdout
				return drift.exit === 0 && (r.source.name !== "T1" || Str.includes(t1Head)(drift.stdout))
					? held
					: failed(ranText(drift))
			})
	},
	{
		name: "4. Next installs its QTI media project fresh in the same database (migrate new, generate, migrate)",
		run: (r) =>
			Effect.gen(function* () {
				const who = installerOf(r)
				yield* rows(
					r.member,
					r.database,
					`CREATE ROLE "${who}" LOGIN CREATEROLE PASSWORD '${installerPassword}'`
				)
				yield* rows(
					r.member,
					r.database,
					`GRANT CREATE, CONNECT ON DATABASE "${r.database}" TO "${who}" WITH GRANT OPTION`
				)
				yield* rows(
					r.member,
					r.database,
					`DO $$ DECLARE s text; BEGIN FOR s IN SELECT nspname FROM pg_catalog.pg_namespace WHERE nspname !~ '^pg_' AND nspname NOT IN ('information_schema', 'public') LOOP EXECUTE format('GRANT USAGE ON SCHEMA %I TO %I', s, '${who}'); EXECUTE format('GRANT SELECT ON ALL TABLES IN SCHEMA %I TO %I', s, '${who}'); END LOOP; END $$`
				)
				const drafted = yield* next(r, ["migrate", "new", "grizzle.config.ts", "init"])
				if (drafted.status !== 0) {
					return failed(`migrate new: ${linesText(drafted)}`)
				}
				const generated = yield* next(r, ["generate", "grizzle.config.ts"])
				if (generated.status !== 0) {
					return failed(`generate: ${linesText(generated)}`)
				}
				const applied = yield* next(r, ["migrate", "grizzle.config.ts", "--lock-wait", "30"])
				return applied.status === 0 ? held : failed(`migrate: ${linesText(applied)}`)
			})
	},
	{
		name: "5. grizzle migrate cross drafts the crossing as the installation's next folder",
		run: (r) =>
			Effect.map(
				next(r, [
					"migrate",
					"cross",
					"grizzle.config.ts",
					root,
					"--from",
					r.source.snapshotDir(r),
					...Arr.flatMap(r.source.renames, (n) => ["--rename", n]),
					...Arr.flatMap(r.source.logins(r), (n) => ["--replaces", n])
				]),
				(ran) =>
					ran.status === 0 && Arr.join(ran.lines, "\n") === `migrations/${root}/2_crossing`
						? held
						: failed(`migrate cross: ${linesText(ran)}`)
			)
	},
	{
		name: "5b. a populated v1 relation the crossing has no mapping for (RawXmlBytes) refuses the crossing in its transaction, naming it, and leaves no row",
		run: (r) =>
			Effect.gen(function* () {
				const bytes = `convert_to('<a/>', 'UTF8')`
				const seeded = yield* asOwner(
					r.member,
					r.database,
					`INSERT INTO ${r.source.media}.raw_xml_bytes (bytes, raw_xml_digest) VALUES (${bytes}, pg_catalog.sha256(${bytes}))`
				)
				if (Option.isSome(seeded)) {
					return failed(`seeding raw_xml_bytes: ${seeded.value}`)
				}
				const refused = yield* next(r, ["migrate", "grizzle.config.ts", "--lock-wait", "30"])
				const left = yield* rows(
					r.member,
					r.database,
					`SELECT count(*) FROM "TimebackStored"."MediaAddress"`
				)
				yield* rows(r.member, r.database, emptiedInBracket(`${r.source.media}.raw_xml_bytes`))
				const text = Arr.join(refused.lines, "\n")
				return refused.status !== 0 &&
					Str.includes("raw_xml_bytes")(text) &&
					Str.includes("holds rows")(text) &&
					Arr.join(left, "") === "0"
					? held
					: failed(`migrate: ${linesText(refused)}; MediaAddress rows: ${Arr.join(left, "")}`)
			})
	},
	{
		name: "5c. the verification refuses a carried relation that lost a row, gained one, or had a field changed after the copy, naming the relation (the folder's two files run by hand as the superuser in one rolled-back transaction, each tamper between them)",
		run: (r) =>
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem
				const folder = `${r.project}/migrations/${root}/2_crossing`
				const cross = yield* fs.readFileString(`${folder}/01-cross.sql`).pipe(Effect.orDie)
				const verify = yield* fs.readFileString(`${folder}/02-verify.sql`).pipe(Effect.orDie)
				const url = `"TimebackStored"."MediaUrl"`
				const one = `(SELECT ctid FROM ${url} ORDER BY "urlDigest" LIMIT 1)`
				/**
				 * The crossing, `sql` and the verification as one simple query: one implicit transaction, which its first error
				 * rolls back whole, and an error of its own where the verification refused nothing.
				 */
				const tampered = (sql: string): string =>
					`${cross}\n${sql};\n${verify}\nDO $$ BEGIN RAISE EXCEPTION 'the tamper was not refused'; END $$`
				const tampers: ReadonlyArray<readonly [string, string]> = [
					["a lost row", `DELETE FROM ${url} WHERE ctid = ${one}`],
					[
						"an invented row",
						`INSERT INTO ${url} ("extension", "mediaDigest", "urlDigest") SELECT "extension", "mediaDigest", pg_catalog.sha256("urlDigest") FROM ${url} WHERE ctid = ${one}`
					],
					[
						"a changed field",
						`UPDATE ${url} SET "mediaDigest" = pg_catalog.sha256("mediaDigest") WHERE ctid = ${one}`
					]
				]
				const missed: Array<string> = []
				for (const [what, sql] of tampers) {
					const ran = yield* Effect.exit(rows(r.member, r.database, tampered(sql)))
					const text = Exit.isFailure(ran) ? Cause.pretty(ran.cause) : "(no error)"
					if (!(
						Str.includes("MediaUrl")(text) && Str.includes("does not hold exactly the rows")(text)
					)) {
						missed.push(`${what}: ${text}`)
					}
				}
				const left = yield* rows(r.member, r.database, `SELECT count(*) FROM ${url}`)
				return missed.length === 0 && Arr.join(left, "") === "0"
					? held
					: failed(`${Arr.join(missed, "; ")}; MediaUrl rows after: ${Arr.join(left, "")}`)
			})
	},
	{
		name: "6. grizzle migrate refuses the crossing while v1's replaced logins reach the moved tables, naming the REVOKEs; run as v1's owner, the crossing applies",
		run: (r) =>
			Effect.gen(function* () {
				const refused = yield* next(r, ["migrate", "grizzle.config.ts", "--lock-wait", "30"])
				const revokes = Arr.filter(
					Arr.flatMap(refused.lines, (l) => Str.split(l, "\n")),
					Str.startsWith("REVOKE ")
				)
				if (refused.status === 0 || revokes.length === 0) {
					return failed(`the first migrate: ${linesText(refused)}`)
				}
				const none = yield* rows(
					r.member,
					r.database,
					`SELECT count(*) FROM "TimebackStored"."MediaAddress"`
				)
				if (Arr.join(none, "") !== "0") {
					return failed(`a refused crossing left rows: ${Arr.join(none, "")}`)
				}
				const revoked = yield* asOwner(r.member, r.database, Arr.join(revokes, "\n"))
				if (Option.isSome(revoked)) {
					return failed(`v1's owner running ${Arr.join(revokes, " ")}: ${revoked.value}`)
				}
				const ran = yield* next(r, ["migrate", "grizzle.config.ts", "--lock-wait", "30"])
				return ran.status === 0 &&
					Arr.join(ran.lines, "\n") ===
						`migrations/${root}/1_init already applied\nmigrations/${root}/2_crossing applied`
					? held
					: failed(`migrate after the revokes (${Arr.join(revokes, " ")}): ${linesText(ran)}`)
			})
	},
	{
		name: "7. every Next media relation holds exactly the frozen dump of v1's seeded rows, both ways",
		run: (r) =>
			Effect.gen(function* () {
				const dump = yield* frozen
				const now = imageText(yield* imagesOf(r, nextImages))
				return now === dump ? held : failed(`frozen v1 dump:\n${dump}Next:\n${now}`)
			})
	},
	{
		name: "8. a replay changes nothing",
		run: (r) =>
			Effect.gen(function* () {
				const before = yield* imagesOf(r, nextImages)
				const ran = yield* next(r, ["migrate", "grizzle.config.ts", "--lock-wait", "30"])
				const after = yield* imagesOf(r, nextImages)
				return ran.status === 0 &&
					Arr.join(ran.lines, "\n") ===
						`migrations/${root}/1_init already applied\nmigrations/${root}/2_crossing already applied` &&
					Arr.join(before, "\n") === Arr.join(after, "\n")
					? held
					: failed(`migrate: ${linesText(ran)}`)
			})
	},
	{
		name: "9. the two installations are isolated: no Next login reaches a v1 schema, no v1 role a Next schema, and Next's installer owns nothing of v1's",
		run: (r) =>
			Effect.gen(function* () {
				const crossings = yield* rows(
					r.member,
					r.database,
					`WITH next AS (SELECT nspname FROM pg_catalog.pg_namespace WHERE nspname IN ('TimebackStored', 'TimebackLists', '__grizzle__${root}')),
					      v1 AS (SELECT nspname FROM pg_catalog.pg_namespace WHERE pg_catalog.pg_has_role('${r.member.owner}', nspowner, 'MEMBER') AND nspname NOT IN ('information_schema', 'public') AND nspname NOT IN (SELECT nspname FROM next)),
					      nextRoles AS (SELECT rolname FROM pg_catalog.pg_roles WHERE rolname LIKE '%${root}%'),
					      v1Roles AS (SELECT rolname FROM pg_catalog.pg_roles WHERE rolname NOT LIKE '%${root}%' AND rolname <> '${installerOf(r)}' AND NOT rolsuper AND rolname !~ '^pg_' AND rolname <> '${r.member.owner}')
					 SELECT 'next role ' || n.rolname || ' reaches v1 schema ' || s.nspname FROM nextRoles n, v1 s WHERE pg_catalog.has_schema_privilege(n.rolname, s.nspname, 'USAGE')
					 UNION ALL
					 SELECT 'v1 role ' || v.rolname || ' reaches Next schema ' || s.nspname FROM v1Roles v, next s WHERE pg_catalog.has_schema_privilege(v.rolname, s.nspname, 'USAGE')
					 UNION ALL
					 SELECT 'the installer owns v1 schema ' || s.nspname FROM v1 s JOIN pg_catalog.pg_namespace n ON n.nspname = s.nspname WHERE pg_catalog.pg_has_role('${installerOf(r)}', n.nspowner, 'MEMBER')
					 ORDER BY 1`
				)
				return crossings.length === 0 ? held : failed(Arr.join(crossings, "\n"))
			})
	},
	{
		name: "10. the engine refuses a v1 source of a format no declared source reads (GZ1201), and a replaced login the contract does not hold (GZ1208)",
		run: (r) =>
			Effect.scoped(
				Effect.gen(function* () {
					const fs = yield* FileSystem.FileSystem
					const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-cross-undeclared-" })
					const text = yield* fs.readFileString(`${r.source.snapshotDir(r)}/snapshot.json`)
					const format = SNAPSHOT_FORMAT.exec(text)?.[1] ?? ""
					yield* fs.writeFileString(
						`${dir}/snapshot.json`,
						Str.replace(format, "14:undeclared")(text)
					)
					const ran = yield* next(r, ["migrate", "cross", "grizzle.config.ts", root, "--from", dir])
					if (ran.status !== 1 || !Arr.some(ran.lines, Str.includes("GZ1201"))) {
						return failed(`migrate cross of an undeclared format: ${linesText(ran)}`)
					}
					const unheld = yield* next(r, [
						"migrate",
						"cross",
						"grizzle.config.ts",
						root,
						"--from",
						r.source.snapshotDir(r),
						...Arr.flatMap(r.source.renames, (n) => ["--rename", n]),
						"--replaces",
						"v1_nobody=l__nobody"
					])
					return unheld.status === 1 && Arr.some(unheld.lines, Str.includes("GZ1208"))
						? held
						: failed(`migrate cross naming no login of the contract: ${linesText(unheld)}`)
				})
			).pipe(Effect.orDie)
	},
	{
		name: "11. the next revision (a new relation, MediaNote) drafts and applies on the crossed installation, its rows kept",
		run: (r) =>
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem
				const before = yield* imagesOf(r, nextImages)
				const module = `${r.project}/qti/TimebackStored.schema.ts`
				const text = yield* fs.readFileString(module).pipe(Effect.orDie)
				const revised = Str.replace(
					"[MediaAddress, MediaUrl, MediaAbsent, MediaContentName, MediaFile, ModulePath],",
					"[MediaAddress, MediaUrl, MediaAbsent, MediaContentName, MediaFile, ModulePath, MediaNote],"
				)(text)
				const note = `\n/** The next revision's relation: a note on an address. */\nexport const MediaNote = g.relation(\n\t"MediaNote",\n\t{ note: anyWithin(256), urlDigest: g.sha256 },\n\t(n) => [n.urlDigest]\n)\n`
				yield* fs
					.writeFileString(
						module,
						Str.replace("\nconst files = ", `${note}\nconst files = `)(revised)
					)
					.pipe(Effect.orDie)
				const drafted = yield* next(r, ["migrate", "new", "grizzle.config.ts", "note"])
				if (drafted.status !== 0 || Arr.join(drafted.lines, "\n") !== `migrations/${root}/3_note`) {
					return failed(`migrate new: ${linesText(drafted)}`)
				}
				const generated = yield* next(r, ["generate", "grizzle.config.ts"])
				if (generated.status !== 0) {
					return failed(`generate: ${linesText(generated)}`)
				}
				const applied = yield* next(r, ["migrate", "grizzle.config.ts", "--lock-wait", "30"])
				if (
					applied.status !== 0 ||
					Arr.join(applied.lines, "\n") !==
						`migrations/${root}/1_init already applied\nmigrations/${root}/2_crossing already applied\nmigrations/${root}/3_note applied`
				) {
					return failed(`migrate: ${linesText(applied)}`)
				}
				const after = yield* imagesOf(r, nextImages)
				const notes = yield* rows(
					r.member,
					r.database,
					`SELECT count(*) FROM "TimebackStored"."MediaNote"`
				)
				return Arr.join(before, "\n") === Arr.join(after, "\n") && Arr.join(notes, "") === "0"
					? held
					: failed(
							`rows before:\n${Arr.join(before, "\n")}\nafter:\n${Arr.join(after, "\n")}\nMediaNote: ${Arr.join(notes, "")}`
						)
			})
	},
	{
		name: "12. v1's rows and Next's still equal the frozen dump after the crossing and the next revision (its catalogue differs only by the REVOKEs its owner ran, which v1's drift reports)",
		run: (r) =>
			Effect.gen(function* () {
				const dump = yield* frozen
				const v1 = imageText(yield* imagesOf(r, v1Images(r.source.media)))
				const now = imageText(yield* imagesOf(r, nextImages))
				return v1 === dump && now === dump
					? held
					: failed(`frozen v1 dump:\n${dump}v1 now:\n${v1}Next now:\n${now}`)
			})
	}
]

/**
 * The CPU a worker may spend opening the empty template a case's database clones.
 *
 * @limitKind provisional
 * @owner the crossing's acceptance (test/pg/adopt)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "offline-adoption",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

/** The roles a case made (v1's: the cluster's, while the database is dropped with the clone), each dropped after what it owns. */
const dropRolesSince = (
	member: PgMember,
	database: string,
	before: ReadonlySet<string>
): Effect.Effect<void> =>
	Effect.gen(function* () {
		const now = yield* rows(member, database, "SELECT rolname FROM pg_roles ORDER BY rolname")
		const made = Arr.filter(now, (role) => !before.has(role))
		const quoted = (role: string): string => `"${Str.replaceAll('"', '""')(role)}"`
		for (const role of made) {
			yield* Effect.ignore(rows(member, database, `DROP OWNED BY ${quoted(role)} CASCADE`))
		}
		for (const role of made) {
			yield* Effect.ignore(rows(member, database, `DROP ROLE ${quoted(role)}`))
		}
	})

const prefixLetters = "abcdefghijklmnopqrstuvwxyz0123456789"

/** The case's v1 role prefix: v1's roles are the cluster's, so each database's are its own (led by a letter). */
const prefixOf = (database: string): string =>
	`a${Str.slice(-12)(
		Arr.join(
			Arr.filter(Str.split(database, ""), (c) => Str.includes(c)(prefixLetters)),
			""
		)
	)}`

/** A declared v1 source of QTI's installation, carried into Next in the database v1 holds it in. */
const crossesIntoNext = (source: Source) =>
	property.exhaust(
		finite((s) => s.draw(element([`QTI's v1 installation at ${source.name}, carried into Next`]))),
		{
			needs: { db: Database.fresh(empty), checkout: Checkout.dir },
			situations: [],
			check:
				({ db, checkout }) =>
				() =>
					Effect.scoped(
						Effect.gen(function* () {
							const checkoutRoot = yield* checkout
							const clone = yield* db
							const fs = yield* FileSystem.FileSystem
							const archiveRoot = yield* Config.option(Config.String(archiveInput))
							assert.ok(
								Option.isSome(archiveRoot),
								`${archiveInput} is unset: it names the archived QTI checkout (holding packages/timeback)`
							)
							const timeback = `${archiveRoot.value}/packages/timeback`
							const present = yield* fs.exists(timeback)
							assert.ok(present, `${archiveInput}: ${timeback} is missing`)
							const home = yield* Config.String("HOME")
							const pinDir = `${home}/.cache/grizzle/pins/${t1Pin}`
							const built = yield* exec(
								repoRoot,
								"bash",
								["-c", buildScript, "bash", repoRoot, t1Pin, pinDir],
								{}
							)
							assert.equal(built.exit, 0, `building grizzle ${t1Pin}: ${built.stderr}`)
							const t1Workspace = yield* fs.makeTempDirectoryScoped({
								directory: `${pinDir}/test`,
								prefix: ".cross-"
							})
							yield* fs.writeFileString(`${t1Workspace}/v1.mjs`, t1Driver)
							const project = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-cross-" })
							const scratch = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-cross-v1-" })
							yield* gateProjectAt(checkoutRoot, project)
							const config = yield* fs.readFileString(`${project}/grizzle.config.ts`)
							yield* fs.writeFileString(
								`${project}/grizzle.config.ts`,
								Str.replace(
									`installer: "bootstrapSuperuser"`,
									`installer: "managedAdministrator"`
								)(config)
							)
							const before = yield* rows(clone.member, clone.name, "SELECT rolname FROM pg_roles")
							const run: Run = {
								member: clone.member,
								database: clone.name,
								checkout: checkoutRoot,
								timeback,
								t1Workspace,
								project,
								prefix: prefixOf(clone.name),
								source,
								v1Drift: { value: "" },
								scratch,
								home
							}
							yield* dropRoles(clone.member, clone.name, root)
							yield* Effect.addFinalizer(() =>
								dropRolesSince(clone.member, clone.name, new Set(before))
							)
							for (const phase of phases) {
								const observed = yield* phase.run(run)
								if (observed.kind === "failed") {
									assert.fail(
										`${source.name}: first failing phase: ${phase.name}\n${observed.detail}`
									)
								}
							}
						})
					),
			oracle: {
				kind: "specification",
				name: "AGENTS.md, Format crossings carry the data: v1's rows, read by this test's own queries, equal Next's after the crossing"
			},
			box: `QTI's committed v1 timeback installation at ${source.name} on a fresh PostgreSQL 19 database, synthetic media rows`,
			kept: [],
			kills: []
		}
	)

/** T1: QTI's folders 1_init and 2_f under grizzle 2248ec04, where production stands. */
export const t1CrossesIntoNext = crossesIntoNext(t1Source)

/** C4: the renamed layout (3_crossing, 4_v1) under grizzle 644629db, where QTI-service moves production first. */
export const c4CrossesIntoNext = crossesIntoNext(c4Source)
