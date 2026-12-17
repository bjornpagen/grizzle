/**
 * The read-only psql surface (Grizzle.Ddl.Reader), against PostgreSQL 19, under both installers: the DDL
 * the gate's build of grizzle-ddl-reader prints (its tables, then the surface: the reader schema, the
 * reader owner and the psql login, its sessions read-only, the owner's column grants and FOR SELECT policies, the
 * large-object guard and an entry function per principal's read) for compiler/test/ddl/reader/web-reader.desc
 * installed by the bootstrap superuser (which also revokes PUBLIC's large-object writers), and for its copy rooted
 * `Mall` (derived at run time) installed by a managed administrator as PlanetScale gives one: NOSUPERUSER, CREATEROLE,
 * CREATEDB, CREATE on the database, owning no pg_catalog function, so it revokes none. Rows seeded, row security enabled
 * on every table; then each check's steps, each its own session of its role.
 *
 * The login reads every entry of its principal, each a read of every row; no entry reads another principal's
 * claim-bound rows (none is made, and the table is refused), and a psql login serving a claim-bound read is refused at
 * generate (GZ0715): a psql caller holds no verified claim, so none is ever an argument. Every INSERT, UPDATE,
 * DELETE, row lock and path around the surface is refused by its privileges even in a session that set its read-only
 * default back. Large objects: under the superuser no psql session creates or writes one (EXECUTE revoked); under the
 * managed administrator every writer refuses a session left read-only (25006), and one that sets the default back can
 * write one, which PostgreSQL gives a non-superuser no way to stop on a primary (be-fsstubs.c, inv_api.c); from then on
 * every entry refuses its call (GZ003) until the object is removed, and reads again after.
 *
 * Oracle: PostgreSQL's privilege and read-only checks against the surface's grants and settings, and the seeded rows.
 *
 * Features: each check.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import {
	Database,
	type PgMember,
	Template,
	type TemplateDatabase
} from "@bjornpagen/testing/resources"
import {
	Array as Arr,
	Effect,
	FileSystem,
	Record as Rec,
	type Scope,
	Stream,
	String as Str
} from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import * as Pg from "pg"

/**
 * The CPU a worker may spend opening one of the surface's templates: one print of the driver, a few dozen statements
 * and the seeded rows.
 *
 * @limitKind provisional
 * @owner the read-only psql surface's test (test/pg/reader)
 * @unit milliseconds of CPU
 * @scope one template build of the printed DDL and its rows on one member
 * @guards a build that hangs or grows holds a worker without bound
 */
const templateBudgetMillis = 30_000

/**
 * The driver the Idris gate builds (compiler/test/tests.list: built) and keeps among its tools, and the descriptions
 * it prints the DDL of: web-reader-auditor.desc, declaring the psql login `ops` over `auditor`, who reads Item and Tag
 * whole (`visitor`, the site login's principal, reads Note bound to its Session claim), the same rooted `Mall` (its roles
 * and schemas apart from Web's on a shared cluster), and one declaring no psql login, otherwise the same; and
 * web-reader.desc, whose psql login `ops` serves `visitor` itself, refused at generate (GZ0715).
 */
const driver = new URL("../../../compiler/test/build/tools/ddl/grizzle-ddl-reader", import.meta.url)
	.pathname
const fixtures = {
	psql: new URL("../../../compiler/test/ddl/reader/web-reader-auditor.desc", import.meta.url)
		.pathname,
	claimBound: new URL("../../../compiler/test/ddl/reader/web-reader.desc", import.meta.url)
		.pathname,
	nopsql: new URL("../../../compiler/test/ddl/reader/web-reader-nopsql.desc", import.meta.url)
		.pathname
} as const

/** A description the driver prints: the auditor's, rooted `Web` or `Mall`; the one with no login; the claim-bound one. */
type Fixture = "psql" | "mall" | "nopsql" | "claimBound"

/**
 * The file of a description: its fixture's, or, rooted `Mall`, web-reader-auditor.desc with its root and schema renamed,
 * written in a directory of the scope's own, so no copy of the fixture can drift from it.
 */
const fixturePath = (
	fixture: Fixture
): Effect.Effect<string, never, FileSystem.FileSystem | Scope.Scope> =>
	fixture === "mall"
		? Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem
				const dir = yield* Effect.orDie(fs.makeTempDirectoryScoped({ prefix: "psql-reader-" }))
				const text = yield* Effect.orDie(fs.readFileString(fixtures.psql))
				const path = `${dir}/mall-reader.desc`
				yield* Effect.orDie(
					fs.writeFileString(
						path,
						Str.replace(
							'"name":"Web"',
							'"name":"Mall"'
						)(Str.replace('"root":"Web"', '"root":"Mall"')(text))
					)
				)
				return path
			})
		: Effect.succeed(fixtures[fixture])

type Installer = "superuser" | "managed"

/** Each installer's installation: its root and the description it installs. */
const installations = {
	superuser: { root: "Web", fixture: "psql" },
	managed: { root: "Mall", fixture: "mall" }
} as const

/** The managed administrator, as PlanetScale's default role: no superuser, CREATEROLE and CREATEDB, CREATE on the database. */
const managedInstaller = "Mall__installer"

/**
 * A surface's two roles are cluster-wide, and a former build's template database may still hold objects they own,
 * so a build keeps a role that already stands (its attributes are themselves a check) and creates the others: each
 * printed `CREATE ROLE` of a standing role is left out.
 */
const surfaceRoles = (root: string): ReadonlyArray<string> => [
	`p__${root}__ops`,
	`${root}__reader_owner`
]

const withoutStanding = (sql: string, standing: ReadonlyArray<string>): string =>
	Arr.join(
		Arr.filter(
			Str.split(sql, "\n"),
			(line) => !Arr.some(standing, (role) => Str.startsWith(`CREATE ROLE "${role}" `)(line))
		),
		"\n"
	)

/** The rows each check reads, and row security on every table (as an installation's authority enables it). */
const seeded = (
	root: string,
	database: string
): string => `INSERT INTO "${root}"."Item" (id, title) VALUES ('i1', 'First'), ('i2', 'Second');
INSERT INTO "${root}"."Tag" (item, tag) VALUES ('i1', 'red'), ('i2', 'blue');
INSERT INTO "${root}"."Note" (owner, body) VALUES ('alice', 'a-note-1'), ('alice', 'a-note-2'), ('bob', 'b-note-1');
ALTER TABLE "${root}"."Item" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "${root}"."Tag" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "${root}"."Note" ENABLE ROW LEVEL SECURITY;
ALTER ROLE "p__${root}__ops" PASSWORD 'psql';
DO $$ BEGIN CREATE ROLE "probe__principal" LOGIN NOINHERIT NOBYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER ROLE "probe__principal" PASSWORD 'probe';
GRANT CONNECT ON DATABASE "${database}" TO "probe__principal";
GRANT USAGE ON SCHEMA "${root}" TO "probe__principal";
GRANT SELECT ON TABLE "${root}"."Item", "${root}"."Note" TO "probe__principal";
CREATE POLICY "probe__principal__policy" ON "${root}"."Item" AS PERMISSIVE FOR SELECT TO "probe__principal" USING (id = 'i1');
CREATE POLICY "probe__principal__policy" ON "${root}"."Note" AS PERMISSIVE FOR SELECT TO "probe__principal" USING (owner = 'alice')`

/**
 * The managed administrator, made by the bootstrap superuser as the service makes its default role: CREATEROLE and
 * CREATEDB, CREATE and CONNECT WITH GRANT OPTION on the database, owning no pg_catalog function, so its REVOKE on one
 * revokes nothing. One grant of the superuser's stands in for what grizzle's managed-installer policy will need and
 * does not install yet (Compile.Pipeline refuses a managed installer's migration as not yet implemented), touching no
 * large object: SET on grizzle's two custom settings, which a function's SET clauses name and PostgreSQL 19 lets only
 * a superuser or a holder of SET on the parameter name (guc.c validate_option_array_item).
 */
const managedAdministrator = (
	database: string
): string => `DO $$ BEGIN CREATE ROLE "${managedInstaller}" LOGIN NOSUPERUSER CREATEROLE CREATEDB NOBYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER ROLE "${managedInstaller}" PASSWORD 'installer';
GRANT SET ON PARAMETER grizzle_w.claims, pg_plan_advice.advice TO "${managedInstaller}";
GRANT CREATE, CONNECT ON DATABASE "${database}" TO "${managedInstaller}" WITH GRANT OPTION`

/**
 * The printed DDL as the managed administrator runs it, with the two steps of that policy it can take itself: its
 * session grants itself SET on the roles it creates (`createrole_self_grant`, a setting every role may set), and before
 * the first function it grants the reader owner CREATE on the reader schema it owns, both of which a non-superuser's
 * ALTER FUNCTION ... OWNER TO the reader owner needs.
 */
const asManaged = (root: string, sql: string): ReadonlyArray<string> => {
	const lines = Str.split(sql, "\n")
	const firstFunction = Arr.findFirstIndex(lines, Str.startsWith("CREATE FUNCTION "))
	assert.ok(firstFunction._tag === "Some", `the surface creates functions: ${sql}`)
	const [roles, functions] = Arr.splitAt(lines, firstFunction.value)
	return [
		"SET createrole_self_grant = 'set'",
		Arr.join(roles, "\n"),
		`GRANT CREATE ON SCHEMA "__grizzle__${root}__read" TO "${root}__reader_owner"`,
		Arr.join(functions, "\n")
	]
}

/** What the driver prints under an installer for a description, and the status it ends with. */
const printed = (
	installer: Installer,
	fixture: Fixture
): Effect.Effect<
	{ readonly stdout: string; readonly status: number },
	never,
	ChildProcessSpawner.ChildProcessSpawner | FileSystem.FileSystem
> =>
	Effect.scoped(
		Effect.gen(function* () {
			const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
			const path = yield* fixturePath(fixture)
			const handle = yield* Effect.orDie(
				spawner.spawn(ChildProcess.make(driver, [installer, path], { env: {} }))
			)
			const [stdout, status] = yield* Effect.orDie(
				Effect.all([handle.stdout.pipe(Stream.decodeText, Stream.mkString), handle.exitCode], {
					concurrency: "unbounded"
				})
			)
			return { stdout, status: Number(status) }
		})
	)

/** The DDL the driver prints for an installer's installation, the psql login declared. */
const printedDdl = (
	installer: Installer
): Effect.Effect<string, never, ChildProcessSpawner.ChildProcessSpawner | FileSystem.FileSystem> =>
	Effect.map(printed(installer, installations[installer].fixture), ({ stdout, status }) => {
		assert.equal(status, 0, `${driver} ${installer} ended with status ${String(status)}: ${stdout}`)
		return stdout
	})

/** Runs `statements` as `config` in one session. */
const ranAs = (config: Pg.ClientConfig, statements: ReadonlyArray<string>): Effect.Effect<void> =>
	Effect.acquireUseRelease(
		Effect.promise(() => connected(config)),
		(client) =>
			Effect.promise(() =>
				Arr.reduce(statements, Promise.resolve(), (done, text) =>
					done.then(() => client.query(text)).then(() => undefined)
				)
			),
		(client) => Effect.promise(() => client.end())
	)

/** The roles of `roles` a cluster already holds. */
const standingRoles = (
	config: Pg.ClientConfig,
	roles: ReadonlyArray<string>
): Effect.Effect<ReadonlyArray<string>> =>
	Effect.acquireUseRelease(
		Effect.promise(() => connected(config)),
		(client) =>
			Effect.promise(() =>
				client
					.query<{ readonly rolname: string }>(
						"SELECT rolname FROM pg_roles WHERE rolname = ANY($1::text[])",
						[roles]
					)
					.then((standing) => Arr.map(standing.rows, (row) => row.rolname))
			),
		(client) => Effect.promise(() => client.end())
	)

/** One installer's surface installed and seeded, built once per member: its DDL run as that installer. */
const installedBy = (installer: Installer) =>
	Template.database({
		declaredIn: import.meta,
		name: `psql-reader-${installer}`,
		content: `compiler/test/ddl/reader/web-reader.desc rooted ${installations[installer].root}, printed by grizzle-ddl-reader ${installer}`,
		from: Template.cluster,
		budget: templateBudgetMillis,
		build: (target: TemplateDatabase) =>
			Effect.gen(function* () {
				const root = installations[installer].root
				const sql = yield* printedDdl(installer)
				const owner = superuser(target.member, target.name)
				const standing = yield* standingRoles(owner, surfaceRoles(root))
				yield* ranAs(owner, [`REVOKE ALL ON DATABASE "${target.name}" FROM PUBLIC`])
				if (installer === "managed") {
					yield* ranAs(owner, [managedAdministrator(target.name)])
				}
				const ddl = withoutStanding(sql, standing)
				yield* installer === "managed"
					? ranAs(
							login(managedInstaller, "installer", target.member, target.name),
							asManaged(root, ddl)
						)
					: ranAs(owner, [ddl])
				yield* ranAs(owner, [seeded(root, target.name)])
			})
	})

const installed = { superuser: installedBy("superuser"), managed: installedBy("managed") } as const

/** The member's bootstrap superuser over its socket, in `database`. */
const superuser = (member: PgMember, database: string): Pg.ClientConfig => ({
	host: member.socket,
	port: member.port,
	user: bootstrapSuperuser(),
	database
})

/** A login by its password, as a person, an agent or a principal's client connects it. */
const login = (
	user: string,
	password: string,
	member: PgMember,
	database: string
): Pg.ClientConfig => ({
	user,
	password,
	database,
	port: member.port,
	...(member.tls.kind === "tls"
		? { host: "localhost", ssl: { ca: member.tls.ca, servername: "localhost" } }
		: { host: member.socket })
})

const connected = (config: Pg.ClientConfig): Promise<Pg.Client> => {
	const client = new Pg.Client(config)
	return client.connect().then(() => client)
}

/** A server error's SQLSTATE, or what else the statement failed with. */
const codeOf = (error: unknown): string =>
	typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
		? error.code
		: `not a server error: ${String(error)}`

/**
 * Who runs a step: the psql login as it connects (its sessions read-only by default), the psql login in a session
 * that set that default back (`writing`, what any session of it may do), a principal's own role, or the superuser.
 */
type Role = "psql" | "writing" | "principal" | "superuser"

/** What a step answered: its rows, each row's cells joined by `|` and rows by a space, or `fails <SQLSTATE>`. */
const answered = (
	config: Pg.ClientConfig,
	setup: ReadonlyArray<string>,
	text: string
): Effect.Effect<string> =>
	Effect.acquireUseRelease(
		Effect.promise(() => connected(config)),
		(client) =>
			Effect.promise(() =>
				Arr.reduce(setup, Promise.resolve(), (done, s) =>
					done.then(() => client.query(s)).then(() => undefined)
				)
					.then(() => client.query({ text, rowMode: "array" }))
					.then(
						(result) =>
							Arr.join(
								Arr.map(result.rows, (row: ReadonlyArray<unknown>) =>
									Arr.join(
										Arr.map(row, (cell) => String(cell)),
										"|"
									)
								),
								" "
							),
						(error: unknown) => `fails ${codeOf(error)}`
					)
			),
		(client) => Effect.promise(() => client.end())
	)

/** One step of a check: who runs it, its statement and what it must answer. */
interface Step {
	readonly as: Role
	readonly sql: string
	readonly answer: string
}

/** One check: its steps, in order, each its own session. */
type Check = Arr.NonEmptyReadonlyArray<Step>

const tables = [
	{ table: "Item", column: "title" },
	{ table: "Tag", column: "tag" },
	{ table: "Note", column: "body" }
] as const

/** A claim-free entry's read, as the psql login reads it. */
const itemsRead = (root: string, answer: string): Step => ({
	as: "psql",
	sql: `SELECT id, title FROM "__grizzle__${root}__read"."auditor__Item"() ORDER BY id`,
	answer
})

const everyItem = "i1|First i2|Second"

/** The checks every installer's surface answers alike. */
const commonChecks = (installer: Installer, root: string): Readonly<Record<string, Check>> => ({
	"a claim-free entry reads every row": [itemsRead(root, everyItem)],
	"a second claim-free entry reads every row": [
		{
			as: "psql",
			sql: `SELECT item, tag FROM "__grizzle__${root}__read"."auditor__Tag"() ORDER BY item`,
			answer: "i1|red i2|blue"
		}
	],
	"the reader schema has no entry over a claim-bound read": [
		{
			as: "superuser",
			sql: `SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = '__grizzle__${root}__read' AND p.proname LIKE '%Note%'`,
			answer: "0"
		}
	],
	"a psql caller cannot supply a visitor's claim": [
		{
			as: "psql",
			sql: `SELECT owner, body FROM "__grizzle__${root}__read"."visitor__Note"('bob')`,
			answer: "fails 42883"
		}
	],
	"a psql caller cannot read the claim-bound table": [
		{ as: "psql", sql: `SELECT owner, body FROM "${root}"."Note"`, answer: "fails 42501" }
	],
	"an entry reads in a session that set its read-only default back": [
		{ ...itemsRead(root, everyItem), as: "writing" }
	],
	"PUBLIC has no CONNECT on the database": [
		{
			as: "superuser",
			sql: "SELECT has_database_privilege('public', current_database(), 'CONNECT')::text",
			answer: "false"
		}
	],
	"the psql login holds CONNECT on the database by name": [
		{
			as: "superuser",
			sql: `SELECT has_database_privilege('p__${root}__ops', current_database(), 'CONNECT')::text`,
			answer: "true"
		}
	],
	"the psql login's sessions are read-only by default": [
		{ as: "psql", sql: "SHOW default_transaction_read_only", answer: "on" }
	],
	...Rec.fromEntries(
		Arr.flatMap(tables, ({ table, column }): ReadonlyArray<readonly [string, Check]> => [
			[
				`an INSERT into ${root}.${table} is refused`,
				[
					{
						as: "writing",
						sql: `INSERT INTO "${root}"."${table}" SELECT * FROM "${root}"."${table}" LIMIT 0`,
						answer: "fails 42501"
					}
				]
			],
			[
				`an UPDATE of ${root}.${table} is refused`,
				[
					{
						as: "writing",
						sql: `UPDATE "${root}"."${table}" SET "${column}" = 'x'`,
						answer: "fails 42501"
					}
				]
			],
			[
				`a DELETE from ${root}.${table} is refused`,
				[{ as: "writing", sql: `DELETE FROM "${root}"."${table}"`, answer: "fails 42501" }]
			],
			[
				`a read of ${root}.${table} around the surface is refused`,
				[
					{
						as: "writing",
						sql: `SELECT 1 FROM "${root}"."${table}" LIMIT 1`,
						answer: "fails 42501"
					}
				]
			],
			[
				`a LOCK of ${root}.${table} is refused`,
				[
					{
						as: "writing",
						sql: `BEGIN; LOCK TABLE "${root}"."${table}" IN ACCESS SHARE MODE; COMMIT`,
						answer: "fails 42501"
					}
				]
			]
		])
	),
	"an INSERT through an entry is refused": [
		{
			as: "writing",
			sql: `INSERT INTO "__grizzle__${root}__read"."auditor__Item" VALUES ('i3', 'x')`,
			answer: "fails 42P01"
		}
	],
	"a CREATE in the reader schema is refused": [
		{
			as: "writing",
			sql: `CREATE TABLE "__grizzle__${root}__read".t (x int)`,
			answer: "fails 42501"
		}
	],
	"entering the reader owner is refused": [
		{ as: "writing", sql: `SET ROLE "${root}__reader_owner"`, answer: "fails 42501" }
	],
	"the psql login can call the read-only guard itself, which returns true while no large object exists":
		[
			{
				as: "psql",
				sql: `SELECT "__grizzle__${root}__read".no_large_object()`,
				answer: "true"
			}
		],
	"a bare barrier view reads every row without calling the SRF directly": [
		{
			as: "psql",
			sql: `SELECT id, title FROM "Item" ORDER BY id`,
			answer: everyItem
		}
	],
	"server-side lo_import is refused (PostgreSQL revokes it from PUBLIC itself)": [
		{ as: "writing", sql: "SELECT lo_import('/etc/hostname')", answer: "fails 42501" }
	],
	"writing another role's large object is refused, and while it is stored every entry refuses, until it is removed":
		[
			{ as: "superuser", sql: "SELECT lo_create(4242)", answer: "4242" },
			{
				as: "psql",
				sql: "SELECT lowrite(lo_open(4242, 131072), 'x')",
				answer: installer === "superuser" ? "fails 42501" : "fails 25006"
			},
			{ as: "writing", sql: "SELECT lo_put(4242, 0, 'x')", answer: "fails 42501" },
			itemsRead(root, "fails GZ003"),
			{ as: "psql", sql: `SELECT id, title FROM "Item" ORDER BY id`, answer: "fails GZ003" },
			{ as: "superuser", sql: "SELECT lo_unlink(4242)", answer: "1" },
			itemsRead(root, everyItem),
			{ as: "psql", sql: `SELECT id, title FROM "Item" ORDER BY id`, answer: everyItem }
		],
	"a principal's role reads only its own policy's rows of a claim-free table after the reader install":
		[{ as: "principal", sql: `SELECT id FROM "${root}"."Item" ORDER BY id`, answer: "i1" }],
	"a principal's role reads only its own claim's rows of a claim-bound table after the reader install":
		[
			{
				as: "principal",
				sql: `SELECT body FROM "${root}"."Note" ORDER BY body`,
				answer: "a-note-1 a-note-2"
			}
		],
	"the psql login is a member of no role": [
		{
			as: "superuser",
			sql: `SELECT count(*) FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.member WHERE r.rolname = 'p__${root}__ops'`,
			answer: "0"
		}
	],
	"neither reader role holds a table-wide privilege on any base table (and the psql login holds none anywhere)":
		[
			{
				as: "superuser",
				sql: `SELECT count(*) FROM information_schema.table_privileges WHERE grantee = 'p__${root}__ops' OR (grantee = '${root}__reader_owner' AND table_schema <> '__grizzle__${root}__read')`,
				answer: "0"
			}
		],
	"the reader owner holds SELECT alone, on base table columns": [
		{
			as: "superuser",
			sql: `SELECT count(*) FROM information_schema.column_privileges WHERE grantee = '${root}__reader_owner' AND table_schema <> '__grizzle__${root}__read' AND privilege_type <> 'SELECT'`,
			answer: "0"
		}
	],
	"the psql login logs in, the owner does not, and neither bypasses row security": [
		{
			as: "superuser",
			sql: `SELECT string_agg(rolname || ':' || rolcanlogin || rolbypassrls || rolinherit, ' ' ORDER BY rolname) FROM pg_roles WHERE rolname IN ('${root}__reader_owner', 'p__${root}__ops')`,
			answer: `${root}__reader_owner:falsefalsefalse p__${root}__ops:truefalsefalse`
		}
	]
})

/** Each large-object writer as SQL calls it (psql's client-side \lo_import calls lo_creat, lo_open and lowrite). */
const writers = [
	{ name: "lo_create", sql: "SELECT lo_create(0)" },
	{ name: "lo_creat", sql: "SELECT lo_creat(-1)" },
	{ name: "lo_from_bytea", sql: "SELECT lo_from_bytea(0, 'x'::bytea)" },
	{ name: "lowrite", sql: "SELECT lowrite(lo_open(lo_creat(-1), 131072), 'x'::bytea)" }
] as const

/**
 * Under the bootstrap superuser PUBLIC's EXECUTE on every writer is revoked, so no session of the login writes one,
 * read-only or not (42501). Under the managed administrator nothing revokes it: a session left read-only is refused by
 * each writer (25006), and one that sets the default back writes one, after which every entry refuses (GZ003).
 */
const largeObjectChecks = (installer: Installer, root: string): Readonly<Record<string, Check>> =>
	installer === "superuser"
		? Rec.fromEntries(
				Arr.flatMap(writers, ({ name, sql }): ReadonlyArray<readonly [string, Check]> => [
					[`${name} is refused by the revoke`, [{ as: "psql", sql, answer: "fails 42501" }]],
					[
						`${name} is refused by the revoke in a session that set its read-only default back`,
						[{ as: "writing", sql, answer: "fails 42501" }]
					]
				])
			)
		: {
				...Rec.fromEntries(
					Arr.map(writers, ({ name, sql }): readonly [string, Check] => [
						`${name} is refused by the read-only default`,
						[{ as: "psql", sql, answer: "fails 25006" }]
					])
				),
				"a large object the login writes by setting its default back bans every entry until it is removed":
					[
						{ as: "writing", sql: "SELECT lo_from_bytea(4343, 'x'::bytea)", answer: "4343" },
						itemsRead(root, "fails GZ003"),
						{ ...itemsRead(root, "fails GZ003"), as: "writing" },
						{ as: "superuser", sql: "SELECT lo_unlink(4343)", answer: "1" },
						itemsRead(root, everyItem)
					]
			}

const checksOf = (installer: Installer): Readonly<Record<string, Check>> => {
	const root = installations[installer].root
	return { ...commonChecks(installer, root), ...largeObjectChecks(installer, root) }
}

const checks = { superuser: checksOf("superuser"), managed: checksOf("managed") } as const

/** Every (installer, check) pair: the space the property exhausts. */
const cases = Arr.flatMap(["superuser", "managed"] as const, (installer) =>
	Arr.map(Rec.keys(checks[installer]), (name) => ({ installer, name }))
)
assert.ok(Arr.isReadonlyArrayNonEmpty(cases), "the surface's test states its checks")

/** One step on a clone of an installer's surface, as its role. */
const stepOn = (
	installer: Installer,
	clone: { readonly member: PgMember; readonly name: string },
	step: Step
): Effect.Effect<string> => {
	const root = installations[installer].root
	const psql = login(`p__${root}__ops`, "psql", clone.member, clone.name)
	const config = {
		psql,
		writing: psql,
		principal: login("probe__principal", "probe", clone.member, clone.name),
		superuser: superuser(clone.member, clone.name)
	}[step.as]
	return answered(
		config,
		step.as === "writing" ? ["SET default_transaction_read_only = off"] : [],
		step.sql
	)
}

/**
 * Each check, step by step, on a fresh clone of its installer's surface: the psql login reads every claim-free entry
 * and no claim-bound row of another principal; every write, row lock and path around the surface is refused
 * by privileges; no large object is written but by a session of the managed installation's login that set its default
 * back, after which every entry refuses until the object is removed; a principal's own role reads no row more than
 * its own policy grants after the install.
 */
export const thePsqlLoginReadsAndWritesNothing = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {
			superuser: Database.fresh(installed.superuser),
			managed: Database.fresh(installed.managed)
		},
		situations: [],
		check:
			(dbs) =>
			({ installer, name }) =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* dbs[installer]
						const check = checks[installer][name]
						assert.ok(check !== undefined, `a check named ${name}`)
						yield* Effect.forEach(
							check,
							(step, i) =>
								Effect.map(stepOn(installer, clone, step), (got) =>
									assert.equal(
										got,
										step.answer,
										`${installer}: ${name}, step ${String(i + 1)}: ${step.sql}`
									)
								),
							{ discard: true }
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "PostgreSQL's privilege and read-only checks against the surface's grants and settings, and the seeded rows"
		},
		box: "every entry read, no claim-bound read, every write, row lock, large-object writer and path around the surface on each table of web-reader.desc, under the bootstrap superuser and a managed administrator",
		kept: [],
		kills: []
	}
)

/**
 * Under a managed administrator (PlanetScale's default role: its REVOKE on a pg_catalog function revokes nothing) the
 * surface is printed whole: the logins' read-only sessions and the guard, and no catalog revoke.
 */
export const aManagedInstallerGetsTheSurfaceWithoutTheCatalogRevoke = property.exhaust(
	finite((source) =>
		source.draw(element(["the fixture under a managed administrator and the bootstrap superuser"]))
	),
	{
		needs: {},
		situations: [],
		check: () => () =>
			Effect.map(
				Effect.all([printed("managed", "psql"), printed("superuser", "psql")]),
				([managed, superuser]) => {
					assert.equal(managed.status, 0, `${driver} managed psql: ${managed.stdout}`)
					assert.equal(superuser.status, 0, `${driver} superuser psql: ${superuser.stdout}`)
					for (const out of [managed.stdout, superuser.stdout]) {
						assert.ok(
							Str.includes('ALTER ROLE "p__Web__ops" SET default_transaction_read_only = on')(out),
							`the login's sessions are read-only: ${out}`
						)
						assert.ok(
							Str.includes("GRANT CONNECT ON DATABASE")(out) &&
								Str.includes("E''p__Web__ops''")(out),
							`the login is granted CONNECT on the database by name: ${out}`
						)
						assert.ok(
							Str.includes('"__grizzle__Web__read".no_large_object()')(out),
							`entries call the guard: ${out}`
						)
					}
					assert.ok(
						!Str.includes("pg_catalog.lo_")(managed.stdout),
						"no catalog revoke under a managed administrator"
					)
					assert.ok(
						Str.includes("pg_catalog.lo_create")(superuser.stdout),
						"the superuser revokes the writers"
					)
				}
			),
		oracle: {
			kind: "specification",
			name: "Ddl.Reader's surface under each installer"
		},
		box: "the fixture under both installers, the psql login declared",
		kept: [],
		kills: []
	}
)

/**
 * A psql login whose principal reads a relation bound to a claim is refused at generate, under either installer: the
 * driver prints the refusal GZ0715 naming the principal, Note and its claim Session.sub, and no DDL, so no entry ever
 * takes a claim a psql caller would choose (the hole: an entry that took the claim as its argument read any principal's
 * rows by naming them).
 */
export const aPsqlLoginServingAClaimBoundReadIsRefusedAtGenerate = property.exhaust(
	finite((source) =>
		source.draw(element(["web-reader.desc, ops serving visitor's claim-bound Note"]))
	),
	{
		needs: {},
		situations: [],
		check: () => () =>
			Effect.map(
				Effect.all([printed("managed", "claimBound"), printed("superuser", "claimBound")]),
				(outs) => {
					for (const { stdout, status } of outs) {
						assert.notEqual(status, 0, `the claim-bound psql read is refused: ${stdout}`)
						assert.ok(
							Str.includes("GZ0715")(stdout) &&
								Str.includes("Note")(stdout) &&
								Str.includes("Session.sub")(stdout),
							`GZ0715 naming Note and Session.sub: ${stdout}`
						)
						assert.ok(!Str.includes("CREATE FUNCTION")(stdout), `no DDL is printed: ${stdout}`)
					}
				}
			),
		oracle: {
			kind: "specification",
			name: "Ddl.Reader's refusal of a claim-bound psql read (GZ0715)"
		},
		box: "web-reader.desc under both installers: its psql login serving a claim-bound read",
		kept: [],
		kills: []
	}
)

/**
 * Without a psql login, the installer changes nothing: an installation that declares none generates every other object
 * as it would anyway (its schemas, domains, tables and foreign keys), byte for byte the same under a managed
 * administrator as under the bootstrap superuser, with no reader schema, role, grant, policy, revoke, guard or entry. A
 * managed installation's generated clients are never blocked by the surface it does not declare.
 */
export const withoutAPsqlLoginTheInstallerChangesNothing = property.exhaust(
	finite((source) =>
		source.draw(element(["the fixture without a psql login, under each installer"]))
	),
	{
		needs: {},
		situations: [],
		check: () => () =>
			Effect.map(
				Effect.all([
					printed("managed", "nopsql"),
					printed("superuser", "nopsql"),
					printed("superuser", "psql")
				]),
				([managed, superuser, withLogin]) => {
					assert.equal(managed.status, 0, `${driver} managed nopsql: ${managed.stdout}`)
					assert.equal(superuser.status, 0, `${driver} superuser nopsql: ${superuser.stdout}`)
					assert.equal(
						managed.stdout,
						superuser.stdout,
						"the installer changes nothing without a psql login"
					)
					assert.ok(
						Str.includes('CREATE TABLE "Web"."Note"')(managed.stdout),
						"every table generates"
					)
					assert.ok(!Str.includes("Web__")(managed.stdout), "no reader object is generated")
					assert.ok(
						!Str.includes("pg_catalog.lo_")(managed.stdout),
						"no catalog revoke is generated"
					)
					assert.ok(
						Str.startsWith(managed.stdout)(withLogin.stdout),
						"declaring the login only adds the surface after every other object"
					)
				}
			),
		oracle: {
			kind: "specification",
			name: "Ddl.Reader's surface exists only where the installation declares the psql login"
		},
		box: "the fixture without a psql login, under the managed administrator and the bootstrap superuser, against the same fixture with it",
		kept: [],
		kills: []
	}
)
