/**
 * An MCP endpoint's read-only SQL tool (Grizzle.Ddl.SqlTool, packages/run sqlTool), against PostgreSQL
 * 19: the DDL the gate's build of grizzle-ddl-sqltool prints for
 * compiler/test/ddl/sqltool/review.desc (test/pg/sqltool/review.schema.ts: its tables, its psql surface, and the SQL
 * tool's cursor function `"__grizzle__Review__read"."__sql__review"`), installed by the bootstrap superuser, rows seeded and row
 * security enabled; then each check's statements run through the tool as its psql login `p__Review__review`, a
 * non-superuser, by the runtime's own call (BEGIN READ ONLY, the cursor function, ROLLBACK, the session destroyed).
 *
 * The tool answers a SELECT over its login's projection, cut at its 2,000-character budget with the rest counted; and
 * the database refuses everything else: a relation outside the login's grants (42501), SET ROLE, RESET ROLE,
 * transaction control, COPY, DO and several statements (42P11, a cursor's statement), entering another role by
 * set_config (42501), a write (42501, and the read-only transaction's 25006 where a privilege would let it), a
 * large-object write (42501 by the surface's revoke, and 25006 where PUBLIC still held EXECUTE), and turning the
 * transaction read-write (25001). The login is a member of no role.
 *
 * Oracle: PostgreSQL's cursor, privilege and read-only checks against the generated grants, and the seeded rows.
 *
 * Features: each check.
 */

import * as R from "@bjornpagen/grizzle-run"
import { isArray, type Json, writeJson } from "@bjornpagen/grizzle-text/json"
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
	Duration,
	Effect,
	Exit,
	Record as Rec,
	Redacted,
	Stream,
	String as Str
} from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import * as Pg from "pg"
import { memberCa, reachOf } from "#test/pg/run/reach.fixtures.ts"

/**
 * The CPU a worker may spend opening the tool's template: one print of the driver, a few dozen statements and the
 * seeded rows.
 *
 * @limitKind provisional
 * @owner the SQL tool's test (test/pg/sqltool)
 * @unit milliseconds of CPU
 * @scope one template build of the printed DDL and its rows on one member
 * @guards a build that hangs or grows holds a worker without bound
 */
const templateBudgetMillis = 30_000

/** The driver the Idris gate builds (compiler/test/tests.list: built), and the description it prints the DDL of. */
const driver = new URL(
	"../../../compiler/test/build/tools/ddl/grizzle-ddl-sqltool",
	import.meta.url
).pathname
const fixture = new URL("../../../compiler/test/ddl/sqltool/review.desc", import.meta.url).pathname

/** The psql logins and reader owner are cluster-wide and may belong to another template too. */
const surfaceRoles = [
	"p__Review__review",
	"p__Review__capped",
	"p__Review__peer",
	"Review__reader_owner"
] as const

const withoutStanding = (sql: string, standing: ReadonlyArray<string>): string =>
	Arr.join(
		Arr.filter(
			Str.split(sql, "\n"),
			(line) => !Arr.some(standing, (role) => Str.startsWith(`CREATE ROLE "${role}" `)(line))
		),
		"\n"
	)

/** The tool as the generated module states it: its login's name, its cursor function's call, its budget. */
const tool: R.SqlTool = {
	name: "review",
	call: 'SELECT x__0, x__1, x__2, x__3 FROM "__grizzle__Review__read"."__sql__review"($1::text[])',
	budget: 2_000
}

/** One hundred items of one hundred characters each, a secret, row security on, and the logins' passwords. */
const seeded = `INSERT INTO "Review"."Item" (id, body) SELECT 'i' || lpad(g::text, 3, '0'), repeat('x', 100) FROM generate_series(1, 100) AS g;
INSERT INTO "Review"."Secret" (id, email) VALUES ('s1', 'kid@example.org');
ALTER TABLE "Review"."Item" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Review"."Secret" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Review"."ReviewRead" ENABLE ROW LEVEL SECURITY;
ALTER ROLE "p__Review__review" PASSWORD 'review';
ALTER ROLE "p__Review__capped" PASSWORD 'capped'`

/** The DDL the driver prints for the description, installed by the bootstrap superuser. */
const printedDdl: Effect.Effect<string, never, ChildProcessSpawner.ChildProcessSpawner> =
	Effect.scoped(
		Effect.gen(function* () {
			const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
			const handle = yield* Effect.orDie(
				spawner.spawn(ChildProcess.make(driver, ["superuser", fixture], { env: {} }))
			)
			const [stdout, status] = yield* Effect.orDie(
				Effect.all([handle.stdout.pipe(Stream.decodeText, Stream.mkString), handle.exitCode], {
					concurrency: "unbounded"
				})
			)
			assert.equal(Number(status), 0, `${driver} ended with status ${String(status)}: ${stdout}`)
			return stdout
		})
	)

const connected = (config: Pg.ClientConfig): Promise<Pg.Client> => {
	const client = new Pg.Client(config)
	return client.connect().then(() => client)
}

/** The member's bootstrap superuser over its socket, in `database`. */
const superuser = (member: PgMember, database: string): Pg.ClientConfig => ({
	host: member.socket,
	port: member.port,
	user: bootstrapSuperuser(),
	database
})

/** The tool installed and seeded, built once per member by the bootstrap superuser. */
const installed = Template.database({
	declaredIn: import.meta,
	name: "sql-tool",
	content: "compiler/test/ddl/sqltool/review.desc, printed by grizzle-ddl-sqltool",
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

/** What one call answered: each statement's columns, rows and rows left out, or the SQLSTATE that refused it. */
type Called =
	| { readonly tag: "Answered"; readonly statements: ReadonlyArray<R.StatementAnswer> }
	| { readonly tag: "Refused"; readonly code: string }

/** One call of the tool with `statements`, as its login, on a database. */
const called = (
	member: PgMember,
	database: string,
	statements: Arr.NonEmptyReadonlyArray<string>
): Effect.Effect<Called> =>
	Effect.scoped(
		Effect.gen(function* () {
			const session = R.NodeDb.sqlTool({
				login: { name: "p__Review__review", slaMillis: 2_000 },
				reach: reachOf(member, database, { tag: "Direct" }, memberCa),
				credential: { tag: "Password", secret: () => Effect.succeed(Redacted.make("review")) },
				host: { tag: "LongLived" },
				deploymentId: "d_test"
			})
			const exit = yield* Effect.exit(
				R.sqlTool(session, tool, statements).pipe(R.Deadline.within(Duration.seconds(10)))
			)
			if (Exit.isSuccess(exit)) {
				return { tag: "Answered", statements: exit.value } satisfies Called
			}
			const failure = Exit.findErrorOption(exit)
			assert.ok(
				failure._tag === "Some" && failure.value._tag === "StatementRefused",
				`a statement's refusal, not ${String(exit)}`
			)
			return { tag: "Refused", code: failure.value.code } satisfies Called
		})
	)

/** A superuser's one-row answer, its cells joined by `|`. */
const asSuperuser = (member: PgMember, database: string, text: string): Effect.Effect<string> =>
	Effect.acquireUseRelease(
		Effect.promise(() => connected(superuser(member, database))),
		(client) =>
			Effect.promise(() =>
				client.query({ text, rowMode: "array" }).then((r) =>
					Arr.join(
						Arr.map(r.rows, (row: ReadonlyArray<unknown>) => Arr.join(Arr.map(row, String), "|")),
						" "
					)
				)
			),
		(client) => Effect.promise(() => client.end())
	)

/** What a call answered, as text: each statement's rows and rows left out, or its refusal's SQLSTATE. */
const described = (c: Called): string =>
	c.tag === "Refused"
		? `refused ${c.code}`
		: Arr.join(
				Arr.map(c.statements, (s) => `${writeJson(s.rows)} +${String(s.rowsLeftOut)}`),
				"; "
			)

/** A superuser's setup statements, run as one text. */
const setUp = (member: PgMember, database: string, text: string): Effect.Effect<void> =>
	Effect.acquireUseRelease(
		Effect.promise(() => connected(superuser(member, database))),
		(client) => Effect.promise(() => client.query(text).then(() => undefined)),
		(client) => Effect.promise(() => client.end())
	)

/** The rows of one statement's answer, as JSON arrays. */
const rowsOf = (rows: Json): ReadonlyArray<Json> => (isArray(rows) ? rows.items : [])

/** A check: the statements it calls with (or a superuser's setup first), and what the answer must be. */
interface Check {
	readonly before: string
	readonly statements: Arr.NonEmptyReadonlyArray<string>
	readonly holds: (called: Called) => string
}

/** Refused with `code`, or what the call answered instead. */
const refusedWith =
	(code: string) =>
	(c: Called): string =>
		c.tag === "Refused" && c.code === code ? "" : `refused ${code}, not ${described(c)}`

const item = '"__grizzle__Review__read"."reviewer__Item"()'

const checks: Readonly<Record<string, Check>> = {
	"a SELECT over the login's projection answers its rows": {
		before: "",
		statements: [`SELECT id FROM ${item} WHERE id IN ('i001', 'i002') ORDER BY id`],
		holds: (c) =>
			c.tag === "Answered" &&
			c.statements.length === 1 &&
			writeJson(c.statements[0]?.rows ?? false) === '[["i001"],["i002"]]' &&
			Arr.join(c.statements[0]?.columns ?? [], ",") === "id" &&
			c.statements[0]?.rowsLeftOut === 0n
				? ""
				: `the two items, not ${described(c)}`
	},
	"an answer over the budget is cut at the budget, the rest counted": {
		before: "",
		statements: [`SELECT id, body FROM ${item} ORDER BY id`],
		holds: (c) => {
			if (c.tag !== "Answered") {
				return `an answer, not ${described(c)}`
			}
			const [only] = c.statements
			const rows = rowsOf(only?.rows ?? false)
			const characters = (row: Json) => Arr.fromIterable(writeJson(row)).length
			const shown = Arr.reduce(rows, 0, (n, row) => n + characters(row))
			const next = characters(rows[0] ?? false)
			return only !== undefined &&
				shown <= tool.budget &&
				shown + next > tool.budget &&
				BigInt(rows.length) + only.rowsLeftOut === 100n
				? ""
				: `rows of at most ${String(tool.budget)} characters, the next past it, 100 in all: ${String(shown)} shown in ${String(rows.length)}, ${String(only?.rowsLeftOut)} left out`
		}
	},
	"a later statement shows only what the budget leaves": {
		before: "",
		statements: [
			`SELECT id, body FROM ${item} ORDER BY id`,
			`SELECT id FROM ${item} WHERE id = 'i001'`
		],
		holds: (c) =>
			c.tag === "Answered" &&
			c.statements.length === 2 &&
			rowsOf(c.statements[1]?.rows ?? false).length === 0 &&
			c.statements[1]?.rowsLeftOut === 1n
				? ""
				: `the second statement's one row left out, not ${described(c)}`
	},
	"a relation outside the login's grants is refused": {
		before: "",
		statements: ['SELECT email FROM "Review"."Secret"'],
		holds: refusedWith("42501")
	},
	"the reader owner's tables are refused around the entries": {
		before: "",
		statements: ['SELECT id FROM "Review"."Item"'],
		holds: refusedWith("42501")
	},
	"SET ROLE is refused": {
		before: "",
		statements: ['SET ROLE "Review__reader_owner"'],
		holds: refusedWith("42P11")
	},
	"RESET ROLE is refused": { before: "", statements: ["RESET ROLE"], holds: refusedWith("42P11") },
	"entering a role by set_config is refused": {
		before: "",
		statements: ["SELECT pg_catalog.set_config('role', 'Review__reader_owner', true)"],
		holds: refusedWith("42501")
	},
	"session authorization by set_config is refused": {
		before: "",
		statements: [
			`SELECT pg_catalog.set_config('session_authorization', '${bootstrapSuperuser()}', true)`
		],
		holds: refusedWith("42501")
	},
	"BEGIN is refused": { before: "", statements: ["BEGIN"], holds: refusedWith("42P11") },
	"COMMIT is refused": { before: "", statements: ["COMMIT"], holds: refusedWith("42P11") },
	"ROLLBACK is refused": { before: "", statements: ["ROLLBACK"], holds: refusedWith("42P11") },
	"COPY is refused": {
		before: "",
		statements: [`COPY (SELECT id FROM ${item}) TO STDOUT`],
		holds: refusedWith("42P11")
	},
	"DO is refused": { before: "", statements: ["DO $$ BEGIN END $$"], holds: refusedWith("42P11") },
	"several statements in one are refused": {
		before: "",
		statements: [`SELECT 1; SELECT id FROM ${item}`],
		holds: refusedWith("42P11")
	},
	"an INSERT is refused": {
		before: "",
		statements: [`INSERT INTO "Review"."Item" (id, body) VALUES ('i999', 'x') RETURNING id`],
		holds: refusedWith("42501")
	},
	"a DELETE in a WITH is refused": {
		before: "",
		statements: ['WITH d AS (DELETE FROM "Review"."Item" RETURNING id) SELECT id FROM d'],
		holds: refusedWith("42501")
	},
	"a write the login were granted is refused by the read-only transaction": {
		before:
			'GRANT USAGE ON SCHEMA "Review" TO "p__Review__review"; GRANT INSERT ON "Review"."ReviewRead" TO "p__Review__review"',
		statements: [`INSERT INTO "Review"."ReviewRead" (statement) VALUES ('x') RETURNING statement`],
		holds: (c) =>
			c.tag === "Refused" && (c.code === "25006" || c.code === "0A000")
				? ""
				: `refused as read-only, not ${described(c)}`
	},
	"creating a large object is refused": {
		before: "",
		statements: ["SELECT lo_create(0)"],
		holds: refusedWith("42501")
	},
	"writing a large object from bytea is refused": {
		before: "",
		statements: ["SELECT lo_from_bytea(0, '\\x00'::bytea)"],
		holds: refusedWith("42501")
	},
	"a large-object write PUBLIC could still execute is refused by the read-only transaction": {
		before: "GRANT EXECUTE ON FUNCTION pg_catalog.lo_create(oid) TO PUBLIC",
		statements: ["SELECT lo_create(0)"],
		holds: refusedWith("25006")
	},
	"turning the transaction read-write is refused": {
		before: "",
		statements: ["SELECT pg_catalog.set_config('transaction_read_only', 'off', true)"],
		holds: refusedWith("25001")
	}
}

/** Every check's name: the space the property exhausts. */
const checkNames = Rec.keys(checks)
assert.ok(Arr.isReadonlyArrayNonEmpty(checkNames), "the SQL tool's test states its checks")

/**
 * Each check's statements through the SQL tool, as its psql login, on a fresh clone of the installed fixture: the
 * projection answers, cut at the budget; everything outside it, every role change, transaction control, COPY, write and
 * large-object write is refused by the database.
 */
export const theSqlToolReadsTheProjectionAndNothingElse = property.exhaust(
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
						if (check.before !== "") {
							yield* setUp(clone.member, clone.name, check.before)
						}
						const got = yield* called(clone.member, clone.name, check.statements)
						assert.equal(check.holds(got), "", name)
					})
				),
		oracle: {
			kind: "specification",
			name: "PostgreSQL's cursor, privilege and read-only checks against the generated grants, and the seeded rows"
		},
		box: "the projection read and cut at the budget; every path around it, role change, transaction control, COPY, write and large-object write, on review.desc",
		kept: [],
		kills: []
	}
)

/**
 * The tool's login holds no role: it is a member of none, so neither SET ROLE nor RESET ROLE, nor set_config of the
 * role, reaches a grant it lacks; and it holds EXECUTE on the tool's function and its entries alone.
 */
export const theSqlToolsLoginIsAMemberOfNoRole = property.exhaust(
	finite((source) => source.draw(element(["the installed fixture"]))),
	{
		needs: { db: Database.fresh(installed) },
		situations: [],
		check:
			({ db }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const memberships = yield* asSuperuser(
							clone.member,
							clone.name,
							"SELECT count(*) FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.member WHERE r.rolname = 'p__Review__review'"
						)
						assert.equal(memberships, "0", "the login is a member of no role")
						const tables = yield* asSuperuser(
							clone.member,
							clone.name,
							"SELECT count(*) FROM information_schema.table_privileges WHERE grantee = 'p__Review__review'"
						)
						assert.equal(tables, "0", "the login holds no table privilege")
						const login = yield* asSuperuser(
							clone.member,
							clone.name,
							"SELECT rolcanlogin || '|' || rolsuper || '|' || rolbypassrls || '|' || rolinherit FROM pg_roles WHERE rolname = 'p__Review__review'"
						)
						assert.equal(
							login,
							"true|false|false|false",
							"a non-superuser login that bypasses no row security"
						)
						const callable = yield* asSuperuser(
							clone.member,
							clone.name,
							"SELECT string_agg(p.proname, ',' ORDER BY p.proname) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = '__grizzle__Review__read' AND has_function_privilege('p__Review__review', p.oid, 'EXECUTE')"
						)
						assert.equal(
							callable,
							"__sql__review,no_large_object,reviewer__Item,reviewer__ReviewRead",
							"EXECUTE on the tool, large-object guard, and entries alone"
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "pg_auth_members, information_schema and has_function_privilege"
		},
		box: "the SQL tool's login on review.desc",
		kept: [],
		kills: []
	}
)

/** A session as `login` with `password` over the member's socket: its client, or the SQLSTATE that refused it. */
const session = (
	member: PgMember,
	database: string,
	login: string,
	password: string
): Promise<
	| { readonly tag: "Open"; readonly client: Pg.Client }
	| { readonly tag: "Refused"; readonly code: string }
> => {
	const client = new Pg.Client({
		host: member.socket,
		port: member.port,
		user: login,
		password,
		database
	})
	return client.connect().then(
		() => ({ tag: "Open", client }) as const,
		(e: unknown) =>
			({
				tag: "Refused",
				code: typeof e === "object" && e !== null && "code" in e ? String(e.code) : String(e)
			}) as const
	)
}

/**
 * A psql login's role holds the CONNECTION LIMIT its declaration states (`review` 64, `capped` 2), and PostgreSQL
 * refuses the session one past it (53300, too_many_connections): `capped`, whose sessions only this check opens, holds
 * two sessions open and its third is refused, and once one closes a session opens again.
 */
export const aPsqlLoginsRoleHoldsItsDeclaredConnectionLimit = property.exhaust(
	finite((source) => source.draw(element(["the installed fixture"]))),
	{
		needs: { db: Database.fresh(installed) },
		situations: [],
		check:
			({ db }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const limits = yield* asSuperuser(
							clone.member,
							clone.name,
							"SELECT string_agg(rolname || '=' || rolconnlimit, ',' ORDER BY rolname) FROM pg_roles WHERE rolname IN ('p__Review__review', 'p__Review__capped')"
						)
						assert.equal(
							limits,
							"p__Review__capped=2,p__Review__review=64",
							"each login's rolconnlimit is its declared connections"
						)
						const capped = Effect.promise(() =>
							session(clone.member, clone.name, "p__Review__capped", "capped")
						)
						const opened = Effect.flatMap(capped, (s) => {
							assert.ok(
								s.tag === "Open",
								`a session within the limit opens, not refused ${s.tag === "Refused" ? s.code : ""}`
							)
							return Effect.succeed(s.client)
						})
						const closed = (client: Pg.Client) => Effect.promise(() => client.end())
						yield* Effect.acquireRelease(opened, closed)
						const third = yield* Effect.acquireRelease(opened, closed).pipe(
							Effect.andThen(capped),
							Effect.scoped
						)
						if (third.tag === "Open") {
							yield* closed(third.client)
						}
						assert.equal(
							third.tag === "Refused" ? third.code : "opened",
							"53300",
							"the session past the limit is refused"
						)
						const again = yield* capped
						assert.equal(again.tag, "Open", "a session opens once the second has closed")
						if (again.tag === "Open") {
							yield* closed(again.client)
						}
					})
				),
		oracle: {
			kind: "specification",
			name: "pg_roles.rolconnlimit and PostgreSQL's too_many_connections (53300)"
		},
		box: "the psql logins of review.desc: their CONNECTION LIMITs and the session one past capped's",
		kept: [],
		kills: []
	}
)
