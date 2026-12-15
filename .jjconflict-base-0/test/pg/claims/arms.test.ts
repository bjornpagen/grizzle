/**
 * A claims sum on PostgreSQL 19: the DDL the gate's build of compiler/ddl/test/grizzle-ddl-claims prints for
 * compiler/ir/test/claims/claims-arms.desc (EmailHolder keyed by its folded email; Session a sum, Verified { email, sub }
 * or Unverified { sub }; the member's read policy `folded = lowerAscii(Session.email)`, a claim the Verified arm alone
 * carries) installed by the bootstrap superuser and seeded; then each check under a role with its claims set as the
 * prologue sets them. A verified caller reads its own row by its folded email; an unverified one is admitted and reads
 * none, its email accessor holding no value (never an error, never compared with a missing value); a claim every arm
 * carries still raises when the claims lack it.
 *
 * Oracle: PostgreSQL's row security against the printed policy and accessors, and the seeded rows.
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
 * The CPU a worker may spend opening the fixture's template: one print of the driver, a few dozen statements and the
 * seeded rows.
 *
 * @limitKind provisional
 * @owner the principal contract's test (test/pg/claims)
 * @unit milliseconds of CPU
 * @scope one template build of the printed DDL and its rows on one member
 * @guards a build that hangs or grows holds a worker without bound
 */
const templateBudgetMillis = 30_000

/**
 * The driver the Idris gate builds (compiler/test/tests.list: built) and keeps among its tools, out of the build its
 * test directory's next package replaces, and the description it prints the DDL of.
 */
const driver = new URL("../../../compiler/test/build/tools/grizzle-ddl-claims", import.meta.url)
	.pathname
const description = new URL("../../../compiler/ir/test/claims/claims-arms.desc", import.meta.url)
	.pathname

/**
 * The fixture's roles are cluster-wide, and a former build's template database may still hold objects they own, so a
 * build keeps a role that already stands and creates the others: each printed `CREATE ROLE` of a standing role is
 * left out.
 */
const fixtureRoles = ["r__Web__member", "w__Web__member"] as const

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

/** The fixture installed and seeded, built once per member by the bootstrap superuser. */
const installed = Template.database({
	declaredIn: import.meta,
	name: "claims-arms",
	content: "compiler/ir/test/claims/claims-arms.desc, printed by grizzle-ddl-claims",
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
		})
})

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		as: { kind: "role", role: "w__Web__member", setting: "grizzle_w.claims", claims: '{"Session__email":"BOB@x.org","Session__sub":"u2"}' },
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		as: {
			kind: "role",
			role: "w__Web__member",
			setting: "grizzle_w.claims",
			claims: '{"Session__email":"BOB@x.org","Session__sub":"u2"}'
		},
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		sql: holders,
		answer: "bob@x.org|u2"
	}
}

/** Every check's name: the space the property exhausts. */
const checkNames = Rec.keys(checks)
assert.ok(Arr.isReadonlyArrayNonEmpty(checkNames), "the contract's test states its checks")

/**
 * Each check under its role and claims on a fresh clone of the installed fixture: a verified caller reads its own row by
 * its folded email, an unverified one is admitted and reads none (its arm-only claim holds no value), and a claim every
 * arm carries raises when missing.
 */
export const aClaimsSumReadsItsOwnArmsRowsAndNoneOutside = property.exhaust(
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
						const got = yield* answered(superuser(clone.member, clone.name), check.as, check.sql)
						assert.equal(got, check.answer, name)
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
