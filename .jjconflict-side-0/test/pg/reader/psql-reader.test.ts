/**
 * The read-only psql surface (compiler/ddl Grizzle.Ddl.Reader), against PostgreSQL 19: the DDL the gate's build of
 * compiler/ddl/test/grizzle-ddl-reader prints for compiler/ddl/test/reader/web-reader.desc (its tables, then the
 * surface: the reader schema, the reader owner and the psql login, the owner's column grants and FOR SELECT policies,
 * the large-object revoke, an entry function per principal's read) installed by the bootstrap superuser, rows seeded,
 * row security enabled on every table; then each check as the psql login `p__Web__ops`. The login reads every claim-free
 * entry and a claim-bound entry's rows of the claim it names, and writes nothing: every INSERT, UPDATE, DELETE, row
 * lock and large-object write is refused, and it holds no path to a table and no membership.
 *
 * Oracle: PostgreSQL's privilege checks against the surface's grants, and the seeded rows.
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
import { Array as Arr, Effect, Record as Rec, Stream, String as Str } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import * as Pg from "pg"

/**
 * The CPU a worker may spend opening the surface's template: one print of the driver, a few dozen statements and the
 * seeded rows.
 *
 * @limitKind provisional
 * @owner the read-only psql surface's test (test/pg/reader)
 * @unit milliseconds of CPU
 * @scope one template build of the printed DDL and its rows on one member
 * @guards a build that hangs or grows holds a worker without bound
 */
const templateBudgetMillis = 30_000

/**
 * The driver the Idris gate builds (compiler/test/tests.list: built) and keeps among its tools, and the two descriptions
 * it prints the DDL of: one declaring the psql login `ops` over `visitor` (`Web.psqlLogin("ops", [visitor])`), one
 * declaring none, otherwise the same.
 */
const driver = new URL("../../../compiler/test/build/tools/grizzle-ddl-reader", import.meta.url)
	.pathname
const fixtures = {
	psql: new URL("../../../compiler/ddl/test/reader/web-reader.desc", import.meta.url).pathname,
	nopsql: new URL("../../../compiler/ddl/test/reader/web-reader-nopsql.desc", import.meta.url)
		.pathname
} as const

/**
 * The surface's two roles are cluster-wide, and a former build's template database may still hold objects they own,
 * so a build keeps a role that already stands (its attributes are themselves a check) and creates the others: each
 * printed `CREATE ROLE` of a standing role is left out.
 */
const surfaceRoles = ["p__Web__ops", "Web__reader"] as const

const withoutStanding = (sql: string, standing: ReadonlyArray<string>): string =>
	Arr.join(
		Arr.filter(
			Str.split(sql, "\n"),
			(line) => !Arr.some(standing, (role) => Str.startsWith(`CREATE ROLE "${role}" `)(line))
		),
		"\n"
	)

/** The rows each check reads, and row security on every table (as an installation's authority enables it). */
const seeded = `INSERT INTO "Web"."Item" (id, title) VALUES ('i1', 'First'), ('i2', 'Second');
INSERT INTO "Web"."Tag" (item, tag) VALUES ('i1', 'red'), ('i2', 'blue');
INSERT INTO "Web"."Note" (owner, body) VALUES ('alice', 'a-note-1'), ('alice', 'a-note-2'), ('bob', 'b-note-1');
ALTER TABLE "Web"."Item" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Web"."Tag" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Web"."Note" ENABLE ROW LEVEL SECURITY;
ALTER ROLE "p__Web__ops" PASSWORD 'psql';
DO $$ BEGIN CREATE ROLE "probe__principal" LOGIN NOINHERIT NOBYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER ROLE "probe__principal" PASSWORD 'probe';
GRANT USAGE ON SCHEMA "Web" TO "probe__principal";
GRANT SELECT ON TABLE "Web"."Item", "Web"."Note" TO "probe__principal";
CREATE POLICY "probe__principal__policy" ON "Web"."Item" AS PERMISSIVE FOR SELECT TO "probe__principal" USING (id = 'i1');
CREATE POLICY "probe__principal__policy" ON "Web"."Note" AS PERMISSIVE FOR SELECT TO "probe__principal" USING (owner = 'alice')`

/**
 * What the driver prints under an installer for the description declaring the psql login `ops` (`psql`) or none
 * (`nopsql`), and the status it ends with.
 */
const printed = (
	installer: "superuser" | "managed",
	login: "psql" | "nopsql"
): Effect.Effect<
	{ readonly stdout: string; readonly status: number },
	never,
	ChildProcessSpawner.ChildProcessSpawner
> =>
	Effect.scoped(
		Effect.gen(function* () {
			const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
			const handle = yield* Effect.orDie(
				spawner.spawn(ChildProcess.make(driver, [installer, fixtures[login]], { env: {} }))
			)
			const [stdout, status] = yield* Effect.orDie(
				Effect.all([handle.stdout.pipe(Stream.decodeText, Stream.mkString), handle.exitCode], {
					concurrency: "unbounded"
				})
			)
			return { stdout, status: Number(status) }
		})
	)

/** The DDL the driver prints for the description, installed by PostgreSQL's bootstrap superuser, the psql login declared. */
const printedDdl: Effect.Effect<string, never, ChildProcessSpawner.ChildProcessSpawner> =
	Effect.map(printed("superuser", "psql"), ({ stdout, status }) => {
		assert.equal(status, 0, `${driver} ended with status ${String(status)}: ${stdout}`)
		return stdout
	})

/** The surface installed and seeded, built once per member by the bootstrap superuser. */
const installed = Template.database({
	declaredIn: import.meta,
	name: "psql-reader",
	content: "compiler/ddl/test/reader/web-reader.desc, printed by grizzle-ddl-reader",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const sql = yield* printedDdl
			yield* Effect.acquireUseRelease(
				Effect.promise(() => connected(superuser(target.member, target.name))),
				(client) =>
					Effect.promise(() =>
						client
							.query<{ readonly rolname: string }>(
								"SELECT rolname FROM pg_roles WHERE rolname = ANY($1::text[])",
								[surfaceRoles]
							)
							.then((standing) =>
								client.query(
									withoutStanding(
										sql,
										Arr.map(standing.rows, (row) => row.rolname)
									)
								)
							)
							.then(() => client.query(seeded))
					),
				(client) => Effect.promise(() => client.end())
			)
		})
})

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

/** What a statement answered: its rows, each row's cells joined by `|` and rows by a space, or `fails <SQLSTATE>`. */
const answered = (config: Pg.ClientConfig, text: string): Effect.Effect<string> =>
	Effect.acquireUseRelease(
		Effect.promise(() => connected(config)),
		(client) =>
			Effect.promise(() =>
				client.query({ text, rowMode: "array" }).then(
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

/** One check: who runs it, its statement and what it must answer. */
interface Check {
	readonly as: "psql" | "principal" | "superuser"
	readonly sql: string
	readonly answer: string
}

const tables = [
	{ table: "Item", column: "title" },
	{ table: "Tag", column: "tag" },
	{ table: "Note", column: "body" }
] as const

const checks: Readonly<Record<string, Check>> = {
	"a claim-free entry reads every row": {
		as: "psql",
		sql: 'SELECT id, title FROM "Web__read"."visitor__Item"() ORDER BY id',
		answer: "i1|First i2|Second"
	},
	"a second claim-free entry reads every row": {
		as: "psql",
		sql: 'SELECT item, tag FROM "Web__read"."visitor__Tag"() ORDER BY item',
		answer: "i1|red i2|blue"
	},
	"a claim-bound entry reads the rows of the claim it names": {
		as: "psql",
		sql: `SELECT owner, body FROM "Web__read"."visitor__Note"('alice') ORDER BY body`,
		answer: "alice|a-note-1 alice|a-note-2"
	},
	"the claim-bound entry reads another claim's rows by that claim": {
		as: "psql",
		sql: `SELECT owner, body FROM "Web__read"."visitor__Note"('bob') ORDER BY body`,
		answer: "bob|b-note-1"
	},
	...Rec.fromEntries(
		Arr.flatMap(tables, ({ table, column }): ReadonlyArray<readonly [string, Check]> => [
			[
				`an INSERT into Web.${table} is refused`,
				{
					as: "psql",
					sql: `INSERT INTO "Web"."${table}" SELECT * FROM "Web"."${table}" LIMIT 0`,
					answer: "fails 42501"
				}
			],
			[
				`an UPDATE of Web.${table} is refused`,
				{ as: "psql", sql: `UPDATE "Web"."${table}" SET "${column}" = 'x'`, answer: "fails 42501" }
			],
			[
				`a DELETE from Web.${table} is refused`,
				{ as: "psql", sql: `DELETE FROM "Web"."${table}"`, answer: "fails 42501" }
			],
			[
				`a read of Web.${table} around the surface is refused`,
				{ as: "psql", sql: `SELECT 1 FROM "Web"."${table}" LIMIT 1`, answer: "fails 42501" }
			],
			[
				`a LOCK of Web.${table} is refused`,
				{
					as: "psql",
					sql: `BEGIN; LOCK TABLE "Web"."${table}" IN ACCESS SHARE MODE; COMMIT`,
					answer: "fails 42501"
				}
			]
		])
	),
	"an INSERT through an entry is refused": {
		as: "psql",
		sql: `INSERT INTO "Web__read"."visitor__Item" VALUES ('i3', 'x')`,
		answer: "fails 42P01"
	},
	"a CREATE in the reader schema is refused": {
		as: "psql",
		sql: 'CREATE TABLE "Web__read".t (x int)',
		answer: "fails 42501"
	},
	"entering the reader owner is refused": {
		as: "psql",
		sql: 'SET ROLE "Web__reader"',
		answer: "fails 42501"
	},
	"creating a large object is refused": {
		as: "psql",
		sql: "SELECT lo_create(0)",
		answer: "fails 42501"
	},
	"writing a large object from bytea is refused": {
		as: "psql",
		sql: "SELECT lo_from_bytea(0, 'x'::bytea)",
		answer: "fails 42501"
	},
	"a principal's role reads only its own policy's rows of a claim-free table after the reader install":
		{
			as: "principal",
			sql: 'SELECT id FROM "Web"."Item" ORDER BY id',
			answer: "i1"
		},
	"a principal's role reads only its own claim's rows of a claim-bound table after the reader install":
		{
			as: "principal",
			sql: 'SELECT body FROM "Web"."Note" ORDER BY body',
			answer: "a-note-1 a-note-2"
		},
	"the psql login is a member of no role": {
		as: "superuser",
		sql: "SELECT count(*) FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.member WHERE r.rolname = 'p__Web__ops'",
		answer: "0"
	},
	"neither reader role holds a table-wide privilege": {
		as: "superuser",
		sql: "SELECT count(*) FROM information_schema.table_privileges WHERE grantee IN ('Web__reader', 'p__Web__ops')",
		answer: "0"
	},
	"the reader owner holds SELECT alone, on columns": {
		as: "superuser",
		sql: "SELECT count(*) FROM information_schema.column_privileges WHERE grantee = 'Web__reader' AND privilege_type <> 'SELECT'",
		answer: "0"
	},
	"the psql login logs in, the owner does not, and neither bypasses row security": {
		as: "superuser",
		sql: "SELECT string_agg(rolname || ':' || rolcanlogin || rolbypassrls || rolinherit, ' ' ORDER BY rolname) FROM pg_roles WHERE rolname IN ('Web__reader', 'p__Web__ops')",
		answer: "Web__reader:falsefalsefalse p__Web__ops:truefalsefalse"
	}
}

/** Every check's name: the space the property exhausts. */
const checkNames = Rec.keys(checks)
assert.ok(Arr.isReadonlyArrayNonEmpty(checkNames), "the surface's test states its checks")

/**
 * Each check as its role on a fresh clone of the installed surface: the psql login reads every claim-free entry and
 * the claim-bound entry's rows of the claim it names, and every write, row lock, large-object write and path around
 * the surface is refused; a principal's own role reads no row more than its own policy grants after the install.
 */
export const thePsqlLoginReadsAndWritesNothing = property.exhaust(
	finite((source) => source.draw(element(checkNames))),
	{
		needs: { db: Database.fresh(installed) },
		situations: [],
		check:
			({ db }) =>
			(name) =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const check = checks[name]
						assert.ok(check !== undefined, `a check named ${name}`)
						const config = {
							psql: login("p__Web__ops", "psql", clone.member, clone.name),
							principal: login("probe__principal", "probe", clone.member, clone.name),
							superuser: superuser(clone.member, clone.name)
						}[check.as]
						const got = yield* answered(config, check.sql)
						assert.equal(got, check.answer, name)
					})
				),
		oracle: {
			kind: "specification",
			name: "PostgreSQL's privilege checks against the surface's grants, and the seeded rows"
		},
		box: "every claim-free and claim-bound entry read, every write, row lock, large-object write and path around the surface on each table of web-reader.desc",
		kept: [],
		kills: []
	}
)

/**
 * An installation installed by a managed administrator (RDS's rds_superuser, PlanetScale's default role: NOSUPERUSER,
 * whose REVOKE on a pg_catalog function revokes nothing) that declares the psql login is refused its psql surface
 * before any statement: the driver prints no DDL, only the refusal, and ends with status 2, so no migration runs a
 * surface it cannot close.
 */
export const aManagedInstallerIsRefusedThePsqlSurfaceUpFront = property.exhaust(
	finite((source) =>
		source.draw(
			element(["the fixture installed by a managed administrator, the psql login declared"])
		)
	),
	{
		needs: {},
		situations: [],
		check: () => () =>
			Effect.map(printed("managed", "psql"), ({ stdout, status }) => {
				assert.equal(status, 2, `${driver} managed psql: ${stdout}`)
				assert.ok(
					Str.startsWith("GZ0229 $.schemas[0].psqlLogins[0] ")(stdout) &&
						Str.includes("managedAdministrator")(stdout),
					`the refusal is UnavailableUnderInstaller at the psql login, naming the installer: ${stdout}`
				)
				assert.ok(!Str.includes("CREATE ")(stdout), `no DDL is printed: ${stdout}`)
			}),
		oracle: {
			kind: "specification",
			name: "Ddl.Reader's refusal of a surface out of the catalog's reach"
		},
		box: "the fixture under the one installer that cannot revoke PUBLIC's large-object writes, the psql login declared",
		kept: [],
		kills: []
	}
)

/**
 * Without a psql login, the installer changes nothing: an installation that declares none generates every other object
 * as it would anyway (its schemas, domains, tables and foreign keys), byte for byte the same under a managed
 * administrator as under the bootstrap superuser, with no reader schema, role, grant, policy, revoke or entry, and no
 * refusal. A managed installation's generated clients are never blocked by the surface it does not declare.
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
