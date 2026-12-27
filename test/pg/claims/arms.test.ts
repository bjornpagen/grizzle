/**
 * A claims sum on PostgreSQL 19: the DDL the gate's build of grizzle-ddl-claims prints for
 * compiler/test/ir/claims/claims-arms.desc (EmailHolder keyed by its folded email; Session a sum, Verified { email, sub }
 * or Unverified { sub }; the member's read policy `folded = lowerAscii(Session.email)`, a claim the Verified arm alone
 * carries) installed by the bootstrap superuser and seeded in each case's own database; then the case's check under a
 * role with its claims set as the prologue sets them. A verified caller reads its own row by its folded email; an
 * unverified one is admitted and reads none, its email accessor holding no value (never an error, never compared with
 * a missing value); a claim every arm carries still raises when the claims lack it.
 *
 * Oracle: PostgreSQL's row security against the printed policy and accessors, and the seeded rows.
 *
 * Features: each check.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Need, property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, Record as Rec, Stream, String as Str } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import * as Pg from "pg"
import { dropRoles } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU a worker may spend opening the test's template, an empty database.
 *
 * @limitKind provisional
 * @owner the principal contract's test (test/pg/claims)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs or grows holds a worker without bound
 */
const templateBudgetMillis = 30_000

/**
 * The driver the Idris gate builds (compiler/test/tests.list) and the description whose DDL it prints.
 */
const driver = new URL("../../../compiler/test/build/tools/grizzle-ddl-claims", import.meta.url)
	.pathname
const description = new URL("../../../compiler/test/ir/claims/claims-arms.desc", import.meta.url)
	.pathname

/**
 * The root every role of the fixture is named for. The fixture's roles are the cluster's, the ones any installation of
 * a root of this name creates.
 */
const root = "Web"

/**
 * The fixture's roles. Another database of the member may still hold objects they own (a case that ended before its
 * cleanup), so an installation keeps a role that already stands and creates the others: each printed `CREATE ROLE` of
 * a standing role is left out.
 */
const fixtureRoles = ["Web__internals", "r__Web__member", "w__Web__member"] as const

const withoutStanding = (sql: string, standing: ReadonlyArray<string>): string =>
	Arr.join(
		Arr.filter(
			Str.split(sql, "\n"),
			(line) => !Arr.some(standing, (role) => Str.startsWith(`CREATE ROLE "${role}" `)(line))
		),
		"\n"
	)

/** The rows each check reads: ann's and bob's holders, each keyed by its folded email. */
const seeded = `INSERT INTO "Web"."EmailHolder" (folded, person) VALUES ('ann@x.org', 'u1'), ('bob@x.org', 'u2')`

/** What the driver prints for the description, and the status it ends with. */
const printedDdl: Effect.Effect<string, never, ChildProcessSpawner.ChildProcessSpawner> =
	Effect.scoped(
		Effect.gen(function* () {
			const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
			const handle = yield* Effect.orDie(
				spawner.spawn(ChildProcess.make(driver, [description], { env: {} }))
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

/**
 * The CPU a worker may spend running the claims-arms DDL driver once per worker.
 *
 * @limitKind measured
 * @owner the claims-arms test (test/pg/claims/arms.test.ts)
 * @unit milliseconds of CPU
 * @scope one `grizzle-ddl-claims` invocation per worker
 * @evidence cold Chez Scheme driver run takes ~230 ms CPU on metis-box; 10_000 ms leaves >40x headroom
 * @observed 2026-12-26
 * @environment metis-box, arm64 Linux, stock Idris 2 on Chez Scheme
 * @decision 10_000 ms bounds a hung driver while never tripping under load
 * @revalidate if the driver startup cost changes materially
 */
const ddlNeedBudgetMillis = 10_000

/** Worker-scoped cached output of `grizzle-ddl-claims` for `claims-arms.desc` so the driver runs once per worker. */
const armsDdl: Need<string> = {
	key: "grizzle.test.claims.arms-ddl",
	budget: ddlNeedBudgetMillis,
	runNeeds: [],
	open: Effect.map(printedDdl, (sql) => Effect.succeed(sql))
}

/**
 * An empty database. No kept template holds the fixture: its roles are the cluster's, and a template holding them
 * would refuse every later installation of a root named Web on its member, so each case installs the fixture in its
 * own database and drops the roles when it ends.
 */
const empty = Template.database({
	declaredIn: import.meta,
	name: "claims-arms",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

/** The fixture installed and seeded in `database` by the member's bootstrap superuser. */
const installed = (member: PgMember, database: string, sql: string) =>
	Effect.acquireUseRelease(
		Effect.promise(() => connected(superuser(member, database))),
		(client) =>
			Effect.promise(() =>
				client
					.query<{ readonly rolname: string }>(
						"SELECT rolname FROM pg_roles WHERE rolname = ANY($1::text[])",
						[fixtureRoles]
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

/** The member's bootstrap superuser over its socket, in `database`. */
const superuser = (member: PgMember, database: string): Pg.ClientConfig => ({
	host: member.socket,
	port: member.port,
	user: bootstrapSuperuser(),
	database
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

/** Who a check runs as: a grizzle role with its claims setting (or none set), or the bootstrap superuser. */
type As =
	| {
			readonly kind: "role"
			readonly role: string
			readonly setting: string
			readonly claims: string
	  }
	| { readonly kind: "role unset"; readonly role: string }
	| { readonly kind: "superuser" }

/** The statements that put a session under `as` before its check, as the prologue does. */
const prologue = (
	as: As
): ReadonlyArray<{ readonly text: string; readonly values: ReadonlyArray<string> }> => {
	switch (as.kind) {
		case "role":
			return [
				{ text: `SET ROLE "${as.role}"`, values: [] },
				{ text: "SELECT set_config($1, $2, false)", values: [as.setting, as.claims] }
			]
		case "role unset":
			return [{ text: `SET ROLE "${as.role}"`, values: [] }]
		case "superuser":
			return []
	}
}

/** What a check's statement answered: its rows, each row's cells joined by `|` and rows by a space, or `fails <SQLSTATE>`. */
const answered = (config: Pg.ClientConfig, as: As, text: string): Effect.Effect<string> =>
	Effect.acquireUseRelease(
		Effect.promise(() => connected(config)),
		(client) =>
			Effect.promise(() =>
				Arr.reduce(prologue(as), Promise.resolve(), (before, statement) =>
					before.then(() =>
						client.query(statement.text, [...statement.values]).then(() => undefined)
					)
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

/** One check: who runs it, its statement and what it must answer. */
interface Check {
	readonly as: As
	readonly sql: string
	readonly answer: string
}

/** The member's read role with the claims of a subject of organization acme. */
const memberReads = (claims: string): As => ({
	kind: "role",
	role: "r__Web__member",
	setting: "grizzle_r.claims",
	claims
})

const holders = 'SELECT folded, person FROM "Web"."EmailHolder" ORDER BY folded'

const checks: Readonly<Record<string, Check>> = {
	"a verified caller reads its own row by its folded email": {
		as: memberReads('{"Session__email":"Ann@X.org","Session__sub":"u1"}'),
		sql: holders,
		answer: "ann@x.org|u1"
	},
	"another verified caller reads its own row, not the first's": {
		as: memberReads('{"Session__email":"bob@x.org","Session__sub":"u2"}'),
		sql: holders,
		answer: "bob@x.org|u2"
	},
	"an unverified caller is admitted and reads none, never an error": {
		as: memberReads('{"Session__sub":"u3"}'),
		sql: holders,
		answer: ""
	},
	"an unverified caller's claim every arm carries reads as itself": {
		as: memberReads('{"Session__sub":"u3"}'),
		sql: 'SELECT "__grizzle__Web"."cr__Session__sub"()',
		answer: "u3"
	},
	"outside its arm a claim holds no value, so no comparison with it matches": {
		as: memberReads('{"Session__sub":"u3"}'),
		sql: 'SELECT "__grizzle__Web"."cr__Session__email"() IS NULL',
		answer: "true"
	},
	"claims lacking a claim every arm carries still raise in its accessor": {
		as: memberReads('{"Session__email":"ann@x.org"}'),
		sql: 'SELECT "__grizzle__Web"."cr__Session__sub"()',
		answer: "fails 23502"
	},
	"the writer side reads its own row by the writer's claims": {
		as: {
			kind: "role",
			role: "w__Web__member",
			setting: "grizzle_w.claims",
			claims: '{"Session__email":"BOB@x.org","Session__sub":"u2"}'
		},
		sql: holders,
		answer: "bob@x.org|u2"
	}
}

/** Every check's name: the space the property exhausts. */
const checkNames = Rec.keys(checks)
assert.ok(Arr.isReadonlyArrayNonEmpty(checkNames), "the contract's test states its checks")

/**
 * Each check under its role and claims on a fresh database its case installs the fixture in: a verified caller reads
 * its own row by its folded email, an unverified one is admitted and reads none (its arm-only claim holds no value),
 * and a claim every arm carries raises when missing.
 */
export const aClaimsSumReadsItsOwnArmsRowsAndNoneOutside = property.exhaust(
	finite((source) => source.draw(element(checkNames))),
	{
		needs: { db: Database.fresh(empty), ddl: armsDdl },
		situations: [],
		check:
			({ db, ddl }) =>
			(name) =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const sql = yield* ddl
						const check = checks[name]
						assert.ok(check !== undefined, `a check named ${name}`)
						yield* Effect.gen(function* () {
							yield* installed(clone.member, clone.name, sql)
							const got = yield* answered(superuser(clone.member, clone.name), check.as, check.sql)
							assert.equal(got, check.answer, name)
						}).pipe(Effect.ensuring(dropRoles(clone.member, clone.name, root)))
					})
				),
		oracle: {
			kind: "specification",
			name: "PostgreSQL's row security against the printed policy and accessors, and the seeded rows"
		},
		box: "the member's read and writer roles under a verified caller's claims, two callers, an unverified caller's, and claims lacking a claim every arm carries",
		kept: [],
		kills: []
	}
)
