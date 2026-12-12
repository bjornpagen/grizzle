/**
 * A network connection routed to a branch (types/layer.ts Routing `branch`) names its role `<role>.<branch>` in its
 * startup packet, and nothing else: every session grizzle opens over it, a migration's and its sign-in's copying
 * session among them, reaches its server through a router of PlanetScale's kind, which strips the suffix, and every name
 * grizzle compares with the server's stays the role's own, so a migration through the router applies, signs its login
 * in and checks its drift as one reached directly does.
 *
 * Each case installs a schema whose login `desk` holds one role (as sign-in.test.ts does), then connects through a tap
 * whose router reads the startup user as `<role>.<branch>`, sends the server the startup naming the role alone, and
 * answers any other user with FATAL 28000 "invalid user format", as PlanetScale's proxy does
 * (test/support/wire-tap.ts branchTap):
 *
 * - migrate through the router: the owner, routed to the branch, migrates again, nothing pending: its survey reads
 *   current_user and compares it with each schema's owner, it signs `desk` in by a new password on a copying session of
 *   its own and checks drift, and it applies; `desk` then signs in with the password migrate set;
 * - a login's session through the router: `desk`, routed to the branch, connects, and the server signs it in as `desk`,
 *   its session_user and current_user `desk`;
 * - a role named directly through the router: refused, StartupRefused with 28000, the server never reached, as
 *   PlanetScale refuses a user that names no branch.
 *
 * In every case, each session's startup user as sent (Tap.startups) is `<role>.<branch>`, the direct one's `<role>`.
 *
 * What it cannot prove: PlanetScale's router itself, which no test here reaches. The tap stands for it by the one rule
 * its documentation states (the user's `.<branch_id>` suffix routes, and the server's role has none), so the case proves
 * grizzle sends that suffix on every session and compares only the bare role; whether PlanetScale's proxy accepts
 * grizzle's TLS policy, its SCRAM exchange and a replication connection is outside it. A role whose name holds a
 * period is routed by the suffix after its last period, which the branch's alphabet guarantees.
 *
 * Oracle: the specification, read off the startup packets the tap recorded, the server's session_user and current_user,
 * and a sign-in with the password migrate set.
 *
 * Box, exhausted: the three cases. Features: each.
 */

import { assert } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Exit, Redacted, Result } from "effect"
import pgDriver from "pg"
import { startupUserFor } from "#adapter/connection/routing.ts"
import { migrationSession } from "#adapter/migrate/session.ts"
import type { LoginSignIn } from "#adapter/types/config.ts"
import { controlTexts } from "#adapter/wire/batch.ts"
import { connectSession } from "#adapter/wire/session.ts"
import type { AnyLogin } from "#compiler/plan/common.ts"
import { servedSession } from "#compiler/program/session.ts"
import { int4 } from "#compiler/public/fields.ts"
import { login, relation, role, schema } from "#compiler/public/schema.ts"
import { routings } from "#test/pg/migrate/branch-routing.dictionary.ts"
import type { Version } from "#test/support/install-migrate.ts"
import { loginPassword, parsedConnection } from "#test/support/pg.ts"
import { rowsOn } from "#test/support/pg/adapter/support.ts"
import { installFirst } from "#test/support/pg/closed/codes.fixtures.ts"
import { apply, noFurther } from "#test/support/pg/migrate/support.ts"
import { openSession } from "#test/support/substrate/session.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"
import { branchTap, branchTappedSession, type Tapped } from "#test/support/wire-tap.ts"

/** What a case routes through the branch (branch-routing.dictionary.ts). */
type RoutingCase = (typeof routings)[number]

/** The branch every case routes to: PlanetScale's documented example of a branch id. */
const branch = "nk35mx55qq"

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

/** The startup user every session of `tapped` sent, in the order they connected. */
const startupUsers = (tapped: Pick<Tapped, "startups">): ReadonlyArray<string> =>
	Arr.map(tapped.startups(), (startup) => startup?.user ?? "no startup")

/** A routed session names its role with the branch, and every session through the router did. */
export const aBranchRoutedConnectionNamesItsRoleWithTheBranchInItsStartupAndEveryServerComparisonUsesTheRole =
	property.exhaust(finite(word(routings)), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: routings satisfies ReadonlyArray<Reached<RoutingCase>>,
		check:
			({ substrate }, c: Case<RoutingCase>) =>
			(routingCase) =>
				Effect.gen(function* () {
					c.note(routingCase)
					const { m, first } = yield* installFirst("routing", versionOf)
					const s = yield* Substrate
					const desk = m.as(first.desk)
					const owner = m.ambientOwner.credentials
					switch (routingCase) {
						case "migrate through the router": {
							const tapped = yield* Effect.orDie(
								branchTappedSession(
									{
										cluster: s.cluster,
										database: s.database,
										role: owner.role,
										password: owner.password
									},
									branch
								)
							)
							const fresh = Redacted.make(`${loginPassword(s.cluster, desk.role)}+routed`)
							const signIn: LoginSignIn = (r) =>
								Effect.succeed(
									r === desk.role ? { kind: "password", password: fresh } : { kind: "peer" }
								)
							const session = migrationSession(
								tapped.session,
								{ database: s.database, roles: { kind: "stems" } },
								{ signIn, copying: tapped.signIns.copying }
							)
							yield* apply(session, { snapshot: m.snapshot, folders: m.folders }, noFurther).pipe(
								Effect.scoped,
								Effect.orDie
							)
							const users = startupUsers(tapped)
							assert.ok(
								users.length >= 2,
								"the migration and its sign-in's copying session connected"
							)
							assert.deepEqual(
								users,
								Arr.map(users, () => `${owner.role}.${branch}`),
								"every session of the migration named the owner with the branch"
							)
							const signedIn = yield* openSession(s.cluster, {
								database: s.database,
								credentials: { role: desk.role, password: fresh },
								label: "the login signing in"
							}).pipe(Effect.scoped, Effect.exit)
							assert.ok(
								Exit.isSuccess(signedIn),
								"the login signs in with the password the routed migration set"
							)
							return
						}
						case "a login's session through the router": {
							const tapped = yield* Effect.orDie(
								branchTappedSession(
									{
										cluster: s.cluster,
										database: s.database,
										role: desk.role,
										password: desk.password
									},
									branch
								)
							)
							const rows = yield* Effect.orDie(
								rowsOn(tapped.session, "SELECT session_user::text, current_user::text", [])
							)
							assert.deepEqual(
								rows,
								[[desk.role, desk.role]],
								"the server signed the session in as the role, the branch stripped"
							)
							assert.deepEqual(
								startupUsers(tapped),
								[`${desk.role}.${branch}`],
								"the session named its role with the branch"
							)
							assert.deepEqual(
								startupUserFor({ kind: "branch", branch }, desk.role),
								Result.succeed(`${desk.role}.${branch}`),
								"startupUserFor names a session grizzle does not open as grizzle's own are named"
							)
							return
						}
						case "a role named directly through the router": {
							const tap = branchTap(s.cluster, branch)
							const connection = parsedConnection(
								{
									driver: pgDriver,
									transport: {
										...tap.transport,
										routing: { kind: "direct" },
										credential: {
											kind: "password",
											password: () => Effect.succeed(desk.password)
										}
									},
									database: s.database,
									roleSpace: { kind: "stems" }
								},
								desk.role
							)
							const refused = yield* Effect.flip(
								connectSession({ ...connection, controls: controlTexts(servedSession) })
							)
							assert.ok(
								refused._tag === "StartupRefused" && refused.error.sqlstate === "28000",
								`a role named directly is refused as the router refuses it, not ${refused.message}`
							)
							assert.deepEqual(startupUsers(tap), [desk.role], "the session named its role alone")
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
			name: "the startup packets a router of PlanetScale's kind recorded, the server's session_user and current_user, and a sign-in by the password a routed migration set"
		},
		box: "a migration, a login's session and a role named directly, each through a router to one branch",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/connection/routing.ts",
				original: '\t\tcase "branch":\n\t\t\treturn startupUser(',
				replacement: '\t\tcase "branch":\n\t\t\treturn startupUser(role) ?? startupUser(',
				why: "A branch's routing names the role alone: the router refuses every routed session (28000 invalid user format), the migration's and the login's."
			},
			{
				file: "packages/grizzle/src/adapter/wire/session.ts",
				original: "\t\t\treturn routedUser(transport.routing, role)\n",
				replacement: "\t\t\treturn startupUser(role)\n",
				why: "A network transport's routing is never read: every routed session names its role alone, which the router refuses."
			}
		]
	})
