/**
 * `grizzle migrate` signs in every login of the snapshot it applies as its connection's `signIn` states it
 * (adapter/migrate/sign-in.ts), and no credential, the password or the SCRAM verifier migrate computes from it, is ever
 * in a statement's text, a bound parameter, a server message, a server log line or a statement statistic.
 *
 * A case installs a schema whose login `desk` holds one role, then sets its database to log everything a session does
 * and to send every log line to the session itself (log_statement = all, log_min_duration_statement = 0,
 * client_min_messages = log), with pg_stat_statements counting its top-level statements, so every line the server
 * would write to its log of the sign-in reaches the client as a NoticeResponse; then migrates again, nothing pending,
 * through a tap that records every message of the migration session and of the copying session the sign-in runs on
 * (test/support/wire-tap.ts), with the case's sign-in:
 *
 * - by its password, a new one: the login then signs in with it over verify-full TLS (SCRAM-SHA-256), the verifier
 *   migrate computed correct; the verifier crossed the wire as COPY data alone, and neither it nor the password is in
 *   any other message either way, any NoticeResponse (every logged statement, its parameters and its duration), or any
 *   entry of pg_stat_statements;
 * - by peer: the login holds no password, and the one it had no longer signs it in;
 * - by IAM on a cluster with no rds_iam, by a password not printable ASCII, on a server whose pg_stat_statements
 *   records nested utility statements (track = all), or for a login the migration identity may not alter, made a
 *   superuser or its ADMIN OPTION on it revoked by hand (SignInUnalterable): refused at stage `credentials` before any
 *   statement of the sign-in;
 * - refused by the server, the login renamed by hand, which no folder pending creates again: the apply fails at stage `signIn`
 *   (SignInFailed), and neither the ErrorResponse nor any notice holds the verifier (the concealed block's error is raised
 *   again with its code and message alone, sql/catalog.ts DoStatement `concealing`); the login still signs in with its
 *   old password, the transaction rolled back whole, and no temporary carrier stands.
 *
 * Oracle: the specification, read off PostgreSQL (pg_authid, a sign-in, pg_stat_statements) and off the wire.
 *
 * Box, exhausted: the eight sign-ins (sign-in.dictionary.ts). Features: each.
 */

import { assert } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Exit, Option, Redacted, String as Str } from "effect"
import { migrationSession } from "#adapter/migrate/session.ts"
import type { LoginSignIn, SignIn } from "#adapter/types/config.ts"
import { MigrateStopped } from "#cli/report.ts"
import { quoteIdent, quoteString } from "#compiler/core/text.ts"
import type { AnyLogin } from "#compiler/plan/common.ts"
import { int4 } from "#compiler/public/fields.ts"
import { login, relation, role, schema } from "#compiler/public/schema.ts"
import { signIns } from "#test/pg/migrate/sign-in.dictionary.ts"
import { pgCluster } from "#test/support/env.ts"
import type { Version } from "#test/support/install-migrate.ts"
import { loginPassword } from "#test/support/pg.ts"
import { installFirst } from "#test/support/pg/closed/codes.fixtures.ts"
import { apply, noFurther, refusal } from "#test/support/pg/migrate/support.ts"
import { openSession } from "#test/support/substrate/session.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"
import { tappedSession, type WireWindow } from "#test/support/wire-tap.ts"

/** How the case's login signs in (sign-in.dictionary.ts). */
type SignInCase = (typeof signIns)[number]

const Note = relation("Note", { id: int4 }, ["id"])

/** The version under `name`: Note, a reader of it, and the login `desk` holding the reader, serving nothing. */
const versionOf = (name: string): { readonly version: Version; readonly desk: AnyLogin } => {
	const base = schema(name, [Note], [])
	const reader = role(base, "reader", { Note }, { writes: {}, contexts: [], scope: {} })
	const desk = login(base, "desk", [reader], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: []
	})
	return { version: { schema: base, logins: [desk] }, desk }
}

/** What the server logs of every statement, sent to the session itself, for the case's database alone. */
const logged = [
	"log_statement = 'all'",
	"log_min_duration_statement = 0",
	"client_min_messages = 'log'",
	"compute_query_id = 'on'"
] as const

/** The sign-in each case gives the login: a new printable password, peer, IAM, or a password with a non-ASCII letter. */
const signInOf = (c: SignInCase, fresh: Redacted.Redacted): SignIn => {
	switch (c) {
		case "by its password":
		case "under pg_stat_statements tracking nested statements":
		case "a login made a superuser by hand":
		case "the migration identity's ADMIN on a login revoked by hand":
		case "refused by the server":
			return { kind: "password", password: fresh }
		case "by peer":
			return { kind: "peer" }
		case "by IAM where no rds_iam stands":
			return { kind: "iam" }
		case "by a password not printable ASCII":
			return { kind: "password", password: Redacted.make("pässword") }
	}
}

/**
 * Every place in `sessions` a secret of `secrets` appears outside a CopyData the client sent: a message the client sent
 * (its text or a parameter), or what a NoticeResponse or an ErrorResponse said; each described.
 */
const leaks = (
	sessions: ReadonlyArray<WireWindow>,
	secrets: ReadonlyArray<string>
): ReadonlyArray<string> =>
	Arr.flatMap(sessions, (window, at) => [
		...Arr.flatMap(window.frontend, (m) =>
			m.type !== "d" &&
			Arr.some(
				secrets,
				(s) =>
					Str.includes(s)(m.text) || Arr.some(m.params, (p) => p !== null && Str.includes(s)(p))
			)
				? [`session ${at} sent ${m.type}: ${m.text}`]
				: []
		),
		...Arr.flatMap(window.backend, (m) =>
			Arr.some(secrets, (s) => Str.includes(s)(m.said))
				? [`session ${at} received ${m.type}: ${m.said}`]
				: []
		)
	])

/** The data of every CopyData the client sent in `sessions`. */
const copied = (sessions: ReadonlyArray<WireWindow>): ReadonlyArray<string> =>
	Arr.flatMap(sessions, (window) =>
		Arr.flatMap(window.frontend, (m) => (m.type === "d" ? [m.text] : []))
	)

/** The verifier the sign-in copied for `role` in `sessions`: the line of the carrier's COPY data that names it. */
const verifierOf = (sessions: ReadonlyArray<WireWindow>, role: string): string =>
	Option.match(
		Arr.findFirst(Arr.flatMap(copied(sessions), Str.split("\n")), Str.startsWith(`${role}\t`)),
		{
			onNone: () => assert.fail(`the sign-in copies the verifier of ${role}`),
			onSome: Str.slice(role.length + 1)
		}
	)

/** What every NoticeResponse in `sessions` said. */
const notices = (sessions: ReadonlyArray<WireWindow>): ReadonlyArray<string> =>
	Arr.flatMap(sessions, (window) =>
		Arr.flatMap(window.backend, (m) => (m.type === "N" ? [m.said] : []))
	)

/** Each login signs in as migrate's `signIn` states it, and no credential reaches any text, message or statistic. */
export const migrateSignsEveryLoginInAndNoCredentialReachesAnyTextMessageOrStatistic =
	property.exhaust(finite(word(signIns)), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: signIns satisfies ReadonlyArray<Reached<SignInCase>>,
		check:
			({ substrate }, c: Case<SignInCase>) =>
			(signInCase) =>
				Effect.gen(function* () {
					c.note(signInCase)
					const { m, first } = yield* installFirst("sign_in", versionOf)
					const s = yield* Substrate
					const desk = m.as(first.desk)
					const owner = m.ambientOwner.credentials
					const fresh = Redacted.make(`${loginPassword(s.cluster, desk.role)}+next`)
					const database = quoteIdent(s.database)
					const tracked =
						signInCase === "under pg_stat_statements tracking nested statements" ? "all" : "top"
					for (const setting of [...logged, `pg_stat_statements.track = '${tracked}'`]) {
						yield* s.superuser(`ALTER DATABASE ${database} SET ${setting}`)
					}
					const deskRole = quoteIdent(desk.role)
					/** Each ADMIN OPTION on desk, by its holder and its grantor, each a role's name as regrole prints it. */
					const admins = yield* s.superuserRead((rows) =>
						rows(
							`SELECT m.member::regrole::text, m.grantor::regrole::text FROM pg_catalog.pg_auth_members AS m WHERE m.roleid = ${quoteString(desk.role)}::regrole AND m.admin_option`
						)
					)
					/**
					 * A hand change to desk as the case makes it, and its undoing after the migrate: an ADMIN OPTION revoked
					 * CASCADE, the grants its holder made by it with it, and given back alone, which the case's end needs to
					 * drop desk.
					 */
					const handChange = (undo: boolean): ReadonlyArray<string> => {
						switch (signInCase) {
							case "a login made a superuser by hand":
								return [`ALTER ROLE ${deskRole} ${undo ? "NOSUPERUSER" : "SUPERUSER"}`]
							case "the migration identity's ADMIN on a login revoked by hand":
								return Arr.map(admins, ([member, grantor]) =>
									undo
										? `GRANT ${deskRole} TO ${String(member)} WITH ADMIN OPTION GRANTED BY ${String(grantor)}`
										: `REVOKE ADMIN OPTION FOR ${deskRole} FROM ${String(member)} GRANTED BY ${String(grantor)} CASCADE`
								)
							case "refused by the server":
								return undo
									? [`ALTER ROLE ${quoteIdent(`${desk.role}_gone`)} RENAME TO ${deskRole}`]
									: [`ALTER ROLE ${deskRole} RENAME TO ${quoteIdent(`${desk.role}_gone`)}`]
							case "by its password":
							case "by peer":
							case "by IAM where no rds_iam stands":
							case "by a password not printable ASCII":
							case "under pg_stat_statements tracking nested statements":
								return []
						}
					}
					for (const statement of handChange(false)) {
						yield* s.superuser(statement)
					}
					const tapped = yield* Effect.orDie(
						tappedSession({
							cluster: s.cluster,
							database: s.database,
							role: owner.role,
							password: owner.password
						})
					)
					const given = signInOf(signInCase, fresh)
					const signIn: LoginSignIn = (role) =>
						Effect.succeed(role === desk.role ? given : { kind: "peer" })
					const session = migrationSession(
						tapped.session,
						{ database: s.database, roles: { kind: "stems" } },
						{ signIn, copying: tapped.signIns.copying }
					)
					const applied = Effect.scoped(
						apply(session, { snapshot: m.snapshot, folders: m.folders }, noFurther)
					)
					const signsIn = (password: Redacted.Redacted) =>
						openSession(s.cluster, {
							database: s.database,
							credentials: { role: desk.role, password },
							label: "the login signing in"
						}).pipe(Effect.scoped, Effect.exit)
					switch (signInCase) {
						case "by its password": {
							yield* applied
							const signedIn1 = yield* signsIn(fresh)
							assert.ok(
								Exit.isSuccess(signedIn1),
								"the login signs in with the password migrate set, by SCRAM-SHA-256"
							)
							const sessions = tapped.sessions()
							const verifier = verifierOf(sessions, desk.role)
							assert.ok(Str.startsWith("SCRAM-SHA-256$")(verifier), "what it copies is a verifier")
							const secrets = [Redacted.value(fresh), verifier]
							assert.deepEqual(
								Arr.filter(copied(sessions), (data) => Str.includes(Redacted.value(fresh))(data)),
								[],
								"the password crosses the wire nowhere, COPY data included"
							)
							assert.deepEqual(leaks(sessions, secrets), [], "no credential outside the COPY data")
							assert.ok(
								Arr.some(notices(sessions), Str.includes("statement: ")) &&
									Arr.some(notices(sessions), Str.includes("duration: ")),
								"the server logged every statement and its duration to the session"
							)
							const statistics = yield* Effect.orDie(
								openSession(s.cluster, {
									database: pgCluster.owner,
									credentials: s.owner,
									label: "statement statistics"
								})
							)
							const texts = yield* Effect.orDie(
								statistics.values(
									"SELECT s.query FROM public.pg_stat_statements AS s JOIN pg_catalog.pg_database AS d ON d.oid = s.dbid WHERE d.datname = $1::text",
									[s.database]
								)
							)
							const statements = Arr.map(texts, (row) => String(row[0]))
							assert.ok(
								Arr.some(statements, Str.includes("COPY")),
								"pg_stat_statements counted the sign-in's statements"
							)
							assert.deepEqual(
								Arr.filter(statements, (text) =>
									Arr.some(secrets, (secret) => Str.includes(secret)(text))
								),
								[],
								"no statement statistic holds a credential"
							)
							return
						}
						case "by peer": {
							yield* applied
							const [stored] = yield* s.superuserRead((rows) =>
								rows(
									`SELECT (a.rolpassword IS NULL)::text FROM pg_catalog.pg_authid AS a WHERE a.rolname = ${quoteString(desk.role)}`
								)
							)
							assert.equal(stored?.[0], "true", "a peer login holds no password")
							const signedIn2 = yield* signsIn(desk.password)
							assert.ok(Exit.isFailure(signedIn2), "the password it had no longer signs it in")
							return
						}
						case "by IAM where no rds_iam stands":
						case "by a password not printable ASCII":
						case "under pg_stat_statements tracking nested statements":
						case "a login made a superuser by hand":
						case "the migration identity's ADMIN on a login revoked by hand": {
							const refused = yield* refusal(applied)
							for (const statement of handChange(true)) {
								yield* s.superuser(statement)
							}
							assert.equal(
								refused.reason._tag === "SignInUnalterable",
								signInCase === "a login made a superuser by hand" ||
									signInCase === "the migration identity's ADMIN on a login revoked by hand",
								refused.message
							)
							assert.equal(refused.stage, "credentials", refused.message)
							assert.equal(
								new MigrateStopped({ error: refused }).outcome,
								"nothingRan",
								refused.message
							)
							assert.deepEqual(
								copied(tapped.sessions()),
								[],
								"no sign-in statement ran: nothing was copied"
							)
							const signedIn3 = yield* signsIn(desk.password)
							assert.ok(Exit.isSuccess(signedIn3), "the login signs in as it did")
							return
						}
						case "refused by the server": {
							const refused = yield* refusal(applied)
							for (const statement of handChange(true)) {
								yield* s.superuser(statement)
							}
							assert.equal(refused.reason._tag, "SignInFailed", refused.message)
							assert.equal(refused.stage, "signIn", refused.message)
							const sessions = tapped.sessions()
							assert.ok(
								Arr.some(sessions, (w) => Arr.some(w.backend, (b) => b.type === "E")),
								"the server refused the sign-in"
							)
							const verifier = verifierOf(sessions, desk.role)
							assert.deepEqual(
								leaks(sessions, [Redacted.value(fresh), verifier]),
								[],
								"no error, notice or statement of the refused sign-in holds a credential"
							)
							assert.ok(
								!Str.includes(verifier)(refused.message),
								"the refusal's message holds no verifier"
							)
							const [carriers] = yield* s.superuserRead((rows) =>
								rows(
									"SELECT count(*)::text FROM pg_catalog.pg_class AS c WHERE c.relname = '__sign_in' AND c.relpersistence = 't'"
								)
							)
							assert.equal(carriers?.[0], "0", "no temporary carrier stands")
							const signedIn4 = yield* signsIn(desk.password)
							assert.ok(
								Exit.isSuccess(signedIn4),
								"the login signs in with its old password: the sign-in rolled back whole"
							)
							return
						}
					}
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "PostgreSQL's pg_authid, a sign-in, pg_stat_statements and the wire: each login signs in as stated, and no credential reaches any text"
		},
		box: "the eight sign-ins: by password, by peer, refused before anything runs five ways, refused by the server",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/catalog.ts",
				original: '\tpassword: "ALTER ROLE %I PASSWORD %L",\n',
				replacement: '\tpassword: "ALTER ROLE %I PASSWORD NULL",\n',
				why: "A password login's verifier is never set: the login cannot sign in with its password."
			},
			{
				file: "packages/engine/src/sql/catalog.ts",
				original: '\tpeer: "ALTER ROLE %I PASSWORD NULL"\n',
				replacement: '\tpeer: "ALTER ROLE %I NOINHERIT"\n',
				why: "A peer login keeps the password it had: it still signs in with it."
			},
			{
				file: "packages/engine/src/sql/print.ts",
				original: '\t\tcase "concealing":\n\t\t\tout.line("BEGIN")\n',
				replacement:
					'\t\tcase "concealing":\n\t\t\treturn doStatements(out, statement.body)\n\t\t\tout.line("BEGIN")\n',
				why: "The sign-in's statements run unconcealed: the refused ALTER ROLE's CONTEXT quotes its text, the verifier with it."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/sign-in.ts",
				original: "\tif (facts.tracksNested) {\n",
				replacement: "\tif (!facts.tracksNested && facts.tracksNested) {\n",
				why: "A server whose pg_stat_statements records nested statements signs the login in: its statistics would keep the verifier."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/sign-in.ts",
				original:
					'\tArr.every(Str.split("")(password), (unit) => unit >= printable.least && unit <= printable.most)\n',
				replacement: '\tArr.every(Str.split("")(password), (unit) => unit >= printable.least)\n',
				why: "A password with a non-ASCII letter is set, which clients whose SASLprep differs could not sign in with."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/sign-in.ts",
				original: "\t\t\t\t\treturn facts.rdsIam\n",
				replacement: "\t\t\t\t\treturn !facts.rdsIam || facts.rdsIam\n",
				why: "An IAM login is signed in on a cluster with no rds_iam, which fails after every file committed."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/sign-in.ts",
				original:
					'\t\t\t\t\tC.and([standing.col("rolsuper"), C.not(migratorSuper)]),\n\t\t\t\t\tC.not(\n',
				replacement: "\t\t\t\t\tC.bool(false),\n\t\t\t\t\tC.not(\n",
				why: "A login made a superuser by hand is signed in after every file committed, which the server refuses: only a superuser alters one."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/sign-in.ts",
				original: '\t\t\t\t\tC.not(\n\t\t\t\t\t\tC.catalogCall("pg_has_role", [\n',
				replacement:
					'\t\t\t\t\tC.bool(false) ?? C.not(\n\t\t\t\t\t\tC.catalogCall("pg_has_role", [\n',
				why: "A login the migration identity holds no ADMIN OPTION on is signed in after every file committed, which the server refuses."
			}
		]
	})
