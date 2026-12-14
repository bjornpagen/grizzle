/**
 * The runtime's reach on PostgreSQL 19, each way a deployment states it:
 * - a session over the network signs in under the one TLS policy (TLS 1.3, X25519MLKEM768 alone, verify-full) and its
 *   read answers;
 * - a server whose certificate chains to no CA of the reach is refused at connect;
 * - a branch routing names the role `<role>.<branch>` in the startup packet, which a server with no router reads as
 *   another role and refuses at sign-in;
 * - a deployment of more instances than the login's connections is refused before any session.
 *
 * @unit the runtime's reach and pool bounds (packages/run/src/reach.ts, layers.ts)
 * @scope one database of the test cluster per case, the web login's sessions
 */
import {
	Deadline,
	NodeDb,
	PoolRefused,
	PoolShare,
	principal,
	read,
	type Routing,
	SecretUnavailable,
	startupUser,
	Unavailable
} from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import { Duration, Effect, FileSystem, Layer, Redacted, Result } from "effect"
import * as Pg from "pg"
import { author, titles, web } from "#run-fixtures/web.schema.g.js"
import { memberCa, reachOf } from "#test/pg/run/reach.fixtures.ts"

const templateBudgetMillis = 30_000

const installFile = new URL("../../../packages/run/test/fixtures/web.install.sql", import.meta.url)
	.pathname

const installed = Template.database({
	declaredIn: import.meta,
	name: "web-reach",
	content: "packages/run/test/fixtures/web.install.sql",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const sql = yield* Effect.orDie(fs.readFileString(installFile))
			const client = new Pg.Client({
				host: target.member.socket,
				port: target.member.port,
				user: bootstrapSuperuser(),
				database: target.name
			})
			yield* Effect.acquireUseRelease(
				Effect.promise(() => client.connect()),
				() => Effect.promise(() => client.query(sql)),
				() => Effect.promise(() => client.end())
			)
		})
})

type Way = "policy" | "wrongCa" | "branch" | "noSecret" | "tooManyInstances"

const branch: Routing = { tag: "Branch", branch: { tag: "BranchId", id: "b1" } }

/** Each way a deployment reaches its server, read once: answered by its policy, or refused where it says. */
export const theRuntimeReachesItsServerOnlyAsItsReachStates = property.exhaust(
	finite((source) =>
		source.draw(element<Way>(["policy", "wrongCa", "branch", "noSecret", "tooManyInstances"]))
	),
	{
		needs: { db: Database.fresh(installed) },
		situations: [],
		check:
			({ db }) =>
			(way) =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const member = clone.member
						assert.equal(member.tls.kind, "tls", "the test cluster serves TLS")
						if (way === "tooManyInstances") {
							const declared = { connections: 4, loadConnections: 4 }
							const split = PoolShare.of(declared, 2)
							assert.ok(
								Result.isSuccess(split) && split.success.queries === 2 && split.success.loads === 2,
								"two instances of four connections open two each"
							)
							const loadless = PoolShare.of({ connections: 4, loadConnections: 0 }, 2)
							assert.ok(
								Result.isSuccess(loadless) && loadless.success.loads === 0,
								"a login that declares no load has no load connection in any instance"
							)
							const share = PoolShare.of(declared, 5)
							assert.ok(
								Result.isFailure(share) &&
									share.failure instanceof PoolRefused &&
									share.failure.reason === "moreInstancesThanConnections",
								"more instances than the login's connections have no share"
							)
							return
						}
						const layer = NodeDb.layer({
							login: web,
							reach:
								way === "wrongCa"
									? reachOf(member, clone.name, { tag: "Direct" }, (tls) => tls.wrongCa)
									: way === "branch"
										? reachOf(member, clone.name, branch, memberCa)
										: reachOf(member, clone.name, { tag: "Direct" }, memberCa),
							credential: {
								tag: "Password",
								secret: (role) =>
									way === "noSecret"
										? Effect.fail(
												new SecretUnavailable({ role, detail: "the password command ended 1" })
											)
										: Effect.succeed(Redacted.make("web"))
							},
							pool: Result.getOrThrow(PoolShare.of(web, 1)),
							deploymentId: "d_reach"
						})
						const services = yield* Layer.build(layer)
						const answered = yield* Effect.result(
							read(titles, { standard: "S.1" }, principal(author, { sub: "user_1" })).pipe(
								Deadline.within(Duration.seconds(20)),
								Effect.provideContext(services)
							)
						)
						switch (way) {
							case "policy":
								assert.ok(
									Result.isSuccess(answered),
									`the policy's session reads: ${String(answered)}`
								)
								return
							case "wrongCa":
								assert.ok(
									Result.isFailure(answered) &&
										answered.failure instanceof Unavailable &&
										answered.failure.phase === "connect",
									`a certificate no CA of the reach signs is refused at connect: ${String(answered)}`
								)
								return
							case "noSecret":
								assert.ok(
									Result.isFailure(answered) &&
										answered.failure instanceof Unavailable &&
										answered.failure.phase === "credentials",
									`a role whose password could not be had is refused before sign-in: ${String(answered)}`
								)
								return
							case "branch":
								assert.equal(startupUser(branch, web.name), `${web.name}.b1`)
								assert.ok(
									Result.isFailure(answered) &&
										answered.failure instanceof Unavailable &&
										answered.failure.phase === "credentials",
									`the startup packet names ${web.name}.b1, which a server with no router refuses: ${String(answered)}`
								)
								return
						}
					})
				),
		oracle: {
			kind: "specification",
			name: "the test cluster's TLS settings (TLS 1.3, X25519MLKEM768 alone) and PostgreSQL's refusal of an unknown role"
		},
		box: "reach.ts and layers.ts's pools over the generated web fixture's titles read, on PostgreSQL 19",
		kept: [],
		kills: [
			{
				file: "packages/run/src/layers.ts",
				original: '\t\t\tphase: "credentials",\n\t\t\tdetail: `the password of',
				replacement: '\t\t\tphase: "connect",\n\t\t\tdetail: `the password of',
				why: "A password source's failure would read as an unreachable server, not the login's credentials."
			},
			{
				file: "packages/run/src/reach.ts",
				original: 'Arr.join([role, routing.branch.id], ".")',
				replacement: "role",
				why: "A branch's sessions would name the bare role, so the router would send them to its default branch."
			},
			{
				file: "packages/run/src/reach.ts",
				original: "rejectUnauthorized: true",
				replacement: "rejectUnauthorized: false",
				why: "A server whose certificate no CA of the reach signs would be trusted."
			},
			{
				file: "packages/run/src/reach.ts",
				original: ": declared > 0 && instances > declared",
				replacement: ": declared > 0 && instances > declared + 1",
				why: "A deployment's instances together could open more connections than the login allows."
			}
		]
	}
)
