import { isObject, itemsOf, type Json, member, parseJson } from "@bjornpagen/grizzle-oracle/json"
import { sha256 } from "@bjornpagen/grizzle-text/sha256"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { type Reached } from "@bjornpagen/testing/features"
import { array, boolean, characterOf, type Gen, int, string } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
/**
 * The crossing's fuzz property (AGENTS.md, "Format crossings carry the data": "an installation at the old format holding
 * data, crossed, has the catalog and rows a fresh install at the new format holding the same data has"). Each case
 * draws a set of QTI media facts and holds two databases equal:
 * - crossed: QTI's v1 installation at T1 (grizzle 2248ec04, the committed timeback package GRIZZLE_QTI_V1_ARCHIVE
 *   names) holding the facts as v1 stores them, then Next's QTI media project (test/fixtures/next-gate) installed fresh
 *   beside it and `grizzle migrate cross` + `grizzle migrate` applied;
 * - fresh: Next's project installed on an empty database and the same facts inserted as Next stores them.
 * Equal means the same catalogue of Next's schemas (every relation, column, type, constraint, index and function) and the
 * same rows in each media relation. Each side's codes are its own codebook's (v1's rosters, Next's snapshot codebook),
 * read by this test, never the crossing's mapping.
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
import { dropRoles, gateProjectAt, rows } from "#test/pg/cli/cli.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"

const root = "TimebackLists"
const archiveInput = "GRIZZLE_QTI_V1_ARCHIVE"
const t1Pin = "2248ec0478533597a0b77370a3ed01324da669e2"

/** QTI media facts: files by their content, addresses each answered by a file (named or not) or absent, module paths. */
interface Media {
	readonly files: ReadonlyArray<{ readonly content: string; readonly extension: string }>
	readonly addresses: ReadonlyArray<Address>
	readonly modules: ReadonlyArray<{
		readonly file: number
		readonly module: string
		readonly path: string
	}>
}

type Address =
	| { readonly kind: "file"; readonly url: string; readonly file: number; readonly name: Naming }
	| { readonly kind: "absent"; readonly url: string; readonly status: string }

type Naming = { readonly kind: "named"; readonly hex: string } | { readonly kind: "unnamed" }

const statuses = [
	"dnsNotFound",
	"http400",
	"http404",
	"http410",
	"refusedOutside",
	"s3NoSuchKey",
	"unaddressable",
	"unreachable"
] as const
const extensions = ["png", "json", "svg", "mp3"] as const
const letters = ["a", "b", "c", "x", "y", "z", "0", "9", "-", "_"] as const
const hexDigits = [
	"0",
	"1",
	"2",
	"3",
	"4",
	"5",
	"6",
	"7",
	"8",
	"9",
	"a",
	"b",
	"c",
	"d",
	"e",
	"f"
] as const

const pick =
	<A>(values: Arr.NonEmptyReadonlyArray<A>): Gen<A> =>
	(s) =>
		values[s.draw(int(0, values.length - 1))] ?? values[0]

const mediaGen: Gen<Media> = (s) => {
	const files = Arr.map(
		s.draw(array(string(characterOf(letters), { min: 0, max: 6 }), { min: 0, max: 3 })),
		(tail, i) => ({
			content: `file ${String(i)} ${tail}`,
			extension: s.draw(pick(extensions))
		})
	)
	const addresses = Arr.map(s.draw(array(boolean, { min: 0, max: 5 })), (byFile, i): Address => {
		const url = `https://media.example/${String(i)}/${s.draw(string(characterOf(letters), { min: 0, max: 5 }))}`
		return byFile && files.length > 0
			? {
					kind: "file",
					url,
					file: s.draw(int(0, files.length - 1)),
					name: s.draw(boolean)
						? { kind: "named", hex: s.draw(string(characterOf(hexDigits), { min: 40, max: 40 })) }
						: { kind: "unnamed" }
				}
			: { kind: "absent", url, status: s.draw(pick(statuses)) }
	})
	const modules =
		files.length === 0
			? []
			: Arr.map(s.draw(array(int(0, files.length - 1), { min: 0, max: 3 })), (file, j) => ({
					file,
					module: `m${String(j)}`,
					path: `modules/m${String(j)}.js`
				}))
	return { files, addresses, modules }
}

const hex = (bytes: Uint8Array): string =>
	Arr.join(
		Arr.map(Array.from(bytes), (b) => Str.padStart(2, "0")(b.toString(16))),
		""
	)
const shaOf = (text: string): string => hex(sha256(new TextEncoder().encode(text)))
const bytea = (digest: string): string => `'\\x${digest}'::bytea`
const text = (t: string): string => `'${Str.replaceAll("'", "''")(t)}'`

/**
 * Codes by handle: each enumeration's handles in code order, as one side's own codebook states them, a retired code
 * naming none.
 */
type Codes = ReadonlyMap<string, ReadonlyArray<Option.Option<string>>>

/** The code of `handle` in `enumeration` by one side's codebook; a handle its codebook does not hold fails the case. */
const codeOf = (codes: Codes, enumeration: string, handle: string): string =>
	Option.match(Arr.findFirstIndex(codes.get(enumeration) ?? [], Option.contains(handle)), {
		onNone: () => assert.fail(`the codebook holds no code of ${enumeration} ${handle}`),
		onSome: (code) => `${code}`
	})

/** The media facts as rows of one side: its table names and its codes. */
interface Spelling {
	readonly table: (relation: string) => string
	readonly column: (attribute: string) => string
	readonly codes: Codes
	/** Whether the side states a digest its column generates (Next) or stores it (v1). */
	readonly storesUrlDigest: boolean
}

const insertsOf = (m: Media, sp: Spelling): string => {
	const c = sp.column
	const fileDigest = (i: number): string => shaOf(m.files[i]?.content ?? "")
	const statements: Array<string> = []
	for (const [i, f] of m.files.entries()) {
		statements.push(
			`INSERT INTO ${sp.table("MediaFile")} (${c("extension")}, ${c("mediaDigest")}) VALUES (${text(f.extension)}, ${bytea(fileDigest(i))});`
		)
	}
	for (const a of m.addresses) {
		const verdict = codeOf(sp.codes, "MediaVerdict", a.kind === "file" ? "file" : "absent")
		const digest = bytea(shaOf(a.url))
		statements.push(
			sp.storesUrlDigest
				? `INSERT INTO ${sp.table("MediaAddress")} (${c("url")}, ${c("verdict")}, ${c("urlDigest")}) VALUES (convert_to(${text(a.url)}, 'UTF8'), ${verdict}, ${digest});`
				: `INSERT INTO ${sp.table("MediaAddress")} (${c("url")}, ${c("verdict")}) VALUES (convert_to(${text(a.url)}, 'UTF8'), ${verdict});`
		)
		if (a.kind === "file") {
			const f = m.files[a.file]
			statements.push(
				`INSERT INTO ${sp.table("MediaUrl")} (${c("extension")}, ${c("mediaDigest")}, ${c("urlDigest")}) VALUES (${text(f?.extension ?? "")}, ${bytea(fileDigest(a.file))}, ${digest});`
			)
			if (a.name.kind === "named") {
				statements.push(
					`INSERT INTO ${sp.table("MediaContentName")} (${c("contentName")}, ${c("urlDigest")}) VALUES (${text(`pkg/${a.name.hex}.${f?.extension ?? ""}`)}, ${digest});`
				)
			}
		} else {
			statements.push(
				`INSERT INTO ${sp.table("MediaAbsent")} (${c("status")}, ${c("urlDigest")}) VALUES (${codeOf(sp.codes, "MediaAbsentStatus", a.status)}, ${digest});`
			)
		}
	}
	for (const mp of m.modules) {
		statements.push(
			`INSERT INTO ${sp.table("ModulePath")} (${c("configDigest")}, ${c("module")}, ${c("path")}) VALUES (${bytea(fileDigest(mp.file))}, ${text(mp.module)}, ${text(mp.path)});`
		)
	}
	return Arr.join(statements, "\n")
}

/** A lower letter or digit before an upper letter, each captured: where v1's snake case puts an underscore. */
const CASE_BOUNDARY = regex("([a-z0-9])([A-Z])", "gu")

/** v1's spelling of a declared name (grizzle 2248ec04 core/identity.ts nameSegments) for the names these facts use. */
const snake = (name: string): string => Str.toLowerCase(Str.replace(CASE_BOUNDARY, "$1_$2")(name))

const nextSchemas: ReadonlyArray<string> = ["TimebackStored", "TimebackLists", `__grizzle__${root}`]

/** The catalogue of Next's schemas: relations and columns, constraints, indexes and functions, sorted. */
const catalogueSql = `
SELECT n.nspname || '.' || c.relname || ' ' || c.relkind::text || ' ' ||
       coalesce((SELECT string_agg(a.attname || ':' || format_type(a.atttypid, a.atttypmod) || ':' || a.attnotnull::text || ':' || a.attgenerated::text, ',' ORDER BY a.attnum)
                   FROM pg_catalog.pg_attribute a WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped), '')
  FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
 WHERE n.nspname IN (${Arr.join(Arr.map(nextSchemas, text), ", ")})
UNION ALL
SELECT n.nspname || '.' || x.conname || ' ' || pg_catalog.pg_get_constraintdef(x.oid)
  FROM pg_catalog.pg_constraint x JOIN pg_catalog.pg_namespace n ON n.oid = x.connamespace
 WHERE n.nspname IN (${Arr.join(Arr.map(nextSchemas, text), ", ")})
UNION ALL
SELECT indexdef FROM pg_catalog.pg_indexes WHERE schemaname IN (${Arr.join(Arr.map(nextSchemas, text), ", ")})
UNION ALL
SELECT n.nspname || '.' || p.proname || '(' || pg_catalog.pg_get_function_identity_arguments(p.oid) || ')'
  FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
 WHERE n.nspname IN (${Arr.join(Arr.map(nextSchemas, text), ", ")})`

const mediaRelations = [
	"MediaAddress",
	"MediaFile",
	"MediaUrl",
	"MediaAbsent",
	"MediaContentName",
	"ModulePath"
] as const

/** Next's catalogue and each media relation's rows, sorted, as one text. */
const imageOf = (member: PgMember, database: string) =>
	Effect.gen(function* () {
		const catalogue = yield* rows(member, database, catalogueSql)
		const tables = yield* Effect.forEach(mediaRelations, (r) =>
			Effect.map(
				rows(member, database, `SELECT t::text FROM "TimebackStored"."${r}" t`),
				(rs) => `${r}: ${Arr.join(Arr.sort(rs, Str.Order), " ")}`
			)
		)
		return `${Arr.join(Arr.sort(catalogue, Str.Order), "\n")}\n${Arr.join(tables, "\n")}`
	})

interface Ran {
	readonly exit: number
	readonly stdout: string
	readonly stderr: string
}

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

/** Runs `sql` in one transaction as `user` (the member's owner, or the cluster's superuser), failing the case with its error. */
const inTransaction = (
	member: PgMember,
	database: string,
	user: "owner" | "superuser",
	sql: string
): Effect.Effect<void> =>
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
			Effect.flatMap((client) => Effect.promise(() => client.query(`BEGIN;\n${sql}\nCOMMIT;`)))
		)
	).pipe(Effect.asVoid)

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

const t1Driver = `import { Effect, Redacted } from "effect"
import * as NodeServices from "@effect/platform-node/NodeServices"
import pg from "pg"
import * as d from "@bjornpagen/grizzle/deploy"
const [migrations, socket, port, database, role, prefix, password] = process.argv.slice(2)
const signIn = () => Effect.succeed({ kind: "password", password: Redacted.make(password) })
const connection = Effect.succeed({
	driver: pg,
	transport: { kind: "unixSocket", directory: socket, port: Number(port) },
	database,
	roleSpace: { kind: "prefixed", prefix },
	role,
	signIn
})
const report = await Effect.runPromise(d.migrate({ connection, rolePrefixBytes: 23, planAdvice: "absent", migrations }, "qti").pipe(Effect.scoped, Effect.provide(NodeServices.layer)))
console.log(JSON.stringify(report))
`

/** A JSON file's value, read as grizzle's endpoints read JSON; a file that is no JSON fails the case. */
const jsonFile = (path: string): Effect.Effect<Json, never, FileSystem.FileSystem> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const t = yield* Effect.orDie(fs.readFileString(path))
		return Option.getOrElse(parseJson(t), () => assert.fail(`${path} holds no JSON`))
	})

/** The handle a codebook's slot names: none for a retired code, whose slot names no handle. */
const handleOf = (slot: Json): Option.Option<string> =>
	Option.filter(member(slot, "handle"), (h): h is string => typeof h === "string")

/** The items of a value's member `key`, where it holds an array; none where it holds no such member. */
const itemsAt = (value: Json, key: string): ReadonlyArray<Json> =>
	Option.match(member(value, key), { onNone: () => [], onSome: itemsOf })

/** v1's rosters (snapshot.json `rosters`): each enumeration's handles in code order. */
const v1Codes = (snapshot: Json): Codes => {
	const codes = new Map<string, ReadonlyArray<Option.Option<string>>>()
	for (const rosters of Option.toArray(member(snapshot, "rosters"))) {
		for (const name of isObject(rosters) ? rosters.members.keys() : []) {
			codes.set(name, Arr.map(itemsAt(rosters, name), handleOf))
		}
	}
	return codes
}

/** Next's codebook (snapshot.json `codebook`): each enumeration's handles in code order, a retired code none. */
const nextCodes = (snapshot: Json): Codes => {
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
const prefixOf = (database: string): string =>
	`a${Str.slice(-12)(
		Arr.join(
			Arr.filter(Str.split(database, ""), (c) => Str.includes(c)(prefixLetters)),
			""
		)
	)}`

/**
 * The CPU a worker may spend opening the empty template a case's databases clone.
 *
 * @limitKind provisional
 * @owner the crossing's fuzz property (test/pg/adopt)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "crossing-fuzz",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

type Situation =
	| "an address answered by a named file"
	| "an absent address"
	| "a module path"
	| "no fact at all"

const situations: ReadonlyArray<Reached<Situation>> = [
	"an address answered by a named file",
	"an absent address",
	"a module path",
	"no fact at all"
]

/**
 * Next's installation in `database` taken down whole, so the next one on the cluster can create its roles again: what
 * its roles and its installer own there dropped in one statement, then its roles in one (memberships among them hold
 * each other, so one at a time is refused).
 */
const dropNext = (member: PgMember, database: string, installer: string) =>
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

/** The Next installer's password: a role of the case's own, owning only Next's installation (the owner fence refuses a superuser beside v1). */
const installerPassword = "next"

/** The command line's run of `argv`: the checkout's main.ts with the engine the Idris gate built. */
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

/** Next's command line on `project`, against `database`, as `installer`; the case fails unless it exits 0. */
const next = (
	checkout: string,
	project: string,
	member: PgMember,
	database: string,
	installer: string,
	argv: ReadonlyArray<string>
) =>
	Effect.map(
		exec(
			project,
			process.execPath,
			["--input-type=module", "-e", nextDriver(checkout), "--", ...argv],
			{
				PGHOST: member.socket,
				PGPORT: String(member.port),
				PGUSER: installer,
				PGPASSWORD: installerPassword,
				PGDATABASE: database
			}
		),
		(ran) => {
			assert.equal(ran.exit, 0, `grizzle ${Arr.join(argv, " ")}: ${ran.stdout}${ran.stderr}`)
			return ran.stdout
		}
	)

/** The project at `dir` (test/fixtures/next-gate), installed by a managed administrator. */
const managedProjectAt = (checkoutRoot: string, dir: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		yield* gateProjectAt(checkoutRoot, dir)
		const config = yield* fs.readFileString(`${dir}/grizzle.config.ts`)
		yield* fs.writeFileString(
			`${dir}/grizzle.config.ts`,
			Str.replace(`installer: "bootstrapSuperuser"`, `installer: "managedAdministrator"`)(config)
		)
	}).pipe(Effect.orDie)

/**
 * `installer` made able to install Next in `database`: LOGIN CREATEROLE, CREATE and CONNECT WITH GRANT OPTION. Granted
 * again on both sides after dropNext, whose DROP OWNED takes the installer's grants on every database with it.
 */
const installerIn = (member: PgMember, database: string, installer: string) =>
	rows(
		member,
		database,
		`GRANT CREATE, CONNECT ON DATABASE "${database}" TO "${installer}" WITH GRANT OPTION`
	)

/** A v1 installation holding the facts, crossed, holds Next's catalogue and rows of a fresh install holding them. */
export const crossedEqualsFresh = property.explore(mediaGen, {
	needs: { crossed: Database.fresh(empty), fresh: Database.fresh(empty), checkout: Checkout.dir },
	situations,
	check:
		({ crossed, fresh, checkout }, c) =>
		(media) =>
			Effect.scoped(
				Effect.gen(function* () {
					if (Arr.some(media.addresses, (a) => a.kind === "file" && a.name.kind === "named")) {
						c.note("an address answered by a named file")
					}
					if (Arr.some(media.addresses, (a) => a.kind === "absent")) {
						c.note("an absent address")
					}
					if (media.modules.length > 0) {
						c.note("a module path")
					}
					if (media.files.length === 0 && media.addresses.length === 0) {
						c.note("no fact at all")
					}
					const checkoutRoot = yield* checkout
					const a = yield* crossed
					const b = yield* fresh
					const fs = yield* FileSystem.FileSystem
					const archive = yield* Config.String(archiveInput).pipe(Effect.orDie)
					const timeback = `${archive}/packages/timeback`
					const home = yield* Config.String("HOME").pipe(Effect.orDie)
					const pinDir = `${home}/.cache/grizzle/pins/${t1Pin}`
					const built = yield* exec(
						repoRoot,
						"bash",
						["-c", buildScript, "bash", repoRoot, t1Pin, pinDir],
						{}
					)
					assert.equal(built.exit, 0, `building grizzle ${t1Pin}: ${built.stderr}`)
					const workspace = yield* Effect.orDie(
						fs.makeTempDirectoryScoped({ directory: `${pinDir}/test`, prefix: ".fuzz-" })
					)
					yield* Effect.orDie(fs.writeFileString(`${workspace}/v1.mjs`, t1Driver))
					const roles = yield* rows(a.member, a.name, "SELECT rolname FROM pg_roles")
					const before = new Set(roles)
					yield* Effect.addFinalizer(() =>
						Effect.gen(function* () {
							const now = yield* rows(a.member, a.name, "SELECT rolname FROM pg_roles")
							for (const role of Arr.filter(now, (r) => !before.has(r) && !Str.includes(root)(r))) {
								yield* Effect.ignore(rows(a.member, a.name, `DROP OWNED BY "${role}" CASCADE`))
								yield* Effect.ignore(rows(b.member, b.name, `DROP OWNED BY "${role}" CASCADE`))
								yield* Effect.ignore(rows(a.member, a.name, `DROP ROLE "${role}"`))
							}
						})
					)
					const installed = yield* exec(
						workspace,
						process.execPath,
						[
							`${workspace}/v1.mjs`,
							`${timeback}/migrations`,
							a.member.socket,
							String(a.member.port),
							a.name,
							a.member.owner,
							prefixOf(a.name),
							Redacted.value(a.member.password)
						],
						{}
					)
					assert.equal(installed.exit, 0, `v1 migrate: ${installed.stdout}${installed.stderr}`)
					const v1Snapshot = yield* jsonFile(`${timeback}/migrations/qti/snapshot.json`)
					yield* inTransaction(
						a.member,
						a.name,
						"owner",
						insertsOf(media, {
							table: (r) => `timeback_stored.${snake(r)}`,
							column: snake,
							codes: v1Codes(v1Snapshot),
							storesUrlDigest: true
						})
					)
					const crossedProject = yield* Effect.orDie(
						fs.makeTempDirectoryScoped({ prefix: "grizzle-fuzz-crossed-" })
					)
					yield* managedProjectAt(checkoutRoot, crossedProject)
					yield* dropRoles(a.member, a.name, root)
					const installer = `${prefixOf(a.name)}_next`
					yield* rows(
						a.member,
						a.name,
						`CREATE ROLE "${installer}" LOGIN CREATEROLE PASSWORD '${installerPassword}'`
					)
					yield* installerIn(a.member, a.name, installer)
					yield* rows(
						a.member,
						a.name,
						`DO $$ DECLARE s text; BEGIN FOR s IN SELECT nspname FROM pg_catalog.pg_namespace WHERE nspname !~ '^pg_' AND nspname NOT IN ('information_schema', 'public') LOOP EXECUTE format('GRANT USAGE ON SCHEMA %I TO %I', s, '${installer}'); EXECUTE format('GRANT SELECT ON ALL TABLES IN SCHEMA %I TO %I', s, '${installer}'); END LOOP; END $$`
					)
					const run = (project: string, db: string, argv: ReadonlyArray<string>) =>
						next(checkoutRoot, project, a.member, db, installer, argv)
					yield* run(crossedProject, a.name, ["migrate", "new", "grizzle.config.ts", "init"])
					yield* run(crossedProject, a.name, ["generate", "grizzle.config.ts"])
					yield* run(crossedProject, a.name, ["migrate", "grizzle.config.ts", "--lock-wait", "30"])
					yield* run(crossedProject, a.name, [
						"migrate",
						"cross",
						"grizzle.config.ts",
						root,
						"--from",
						`${timeback}/migrations/qti`
					])
					yield* run(crossedProject, a.name, ["migrate", "grizzle.config.ts", "--lock-wait", "30"])
					const crossedImage = yield* imageOf(a.member, a.name)
					yield* dropNext(a.member, a.name, installer)
					yield* installerIn(a.member, a.name, installer)
					yield* installerIn(b.member, b.name, installer)
					const freshProject = yield* Effect.orDie(
						fs.makeTempDirectoryScoped({ prefix: "grizzle-fuzz-fresh-" })
					)
					yield* managedProjectAt(checkoutRoot, freshProject)
					yield* run(freshProject, b.name, ["migrate", "new", "grizzle.config.ts", "init"])
					yield* run(freshProject, b.name, ["generate", "grizzle.config.ts"])
					yield* run(freshProject, b.name, ["migrate", "grizzle.config.ts", "--lock-wait", "30"])
					const nextSnapshot = yield* jsonFile(
						`${freshProject}/migrations/${root}/1_init/snapshot.json`
					)
					yield* inTransaction(
						b.member,
						b.name,
						"superuser",
						insertsOf(media, {
							table: (r) => `"TimebackStored"."${r}"`,
							column: (n) => `"${n}"`,
							codes: nextCodes(nextSnapshot),
							storesUrlDigest: false
						})
					)
					const freshImage = yield* imageOf(b.member, b.name)
					yield* dropNext(b.member, b.name, installer)
					assert.equal(
						crossedImage,
						freshImage,
						"the crossed installation's catalogue and rows are a fresh install's"
					)
				})
			),
	oracle: {
		kind: "second-implementation",
		name: "a fresh Next install of the same facts, inserted in Next's own form by this test"
	},
	kept: [],
	kills: []
})
