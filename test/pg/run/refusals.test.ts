/**
 * The runtime's typed refusals against PostgreSQL 19 (packages/run over node-postgres, NodeDb), on a fresh clone of
 * the web fixture's installation: a binding the installation refuses at its lease (lease_binding's GZ801, its HINT
 * the kind, its DETAIL the contract id or `{owner,relation}`) fails the session's first call as BindingRefused with
 * that refusal, before any statement of the call runs, and every later call the same; a read whose role lost its
 * grant on what it reads fails as Unreadable, never as an empty result or Unavailable; and with neither, the read
 * answers its rows.
 *
 * Oracle: a model, the refusal the test stated and whether it revoked the grant.
 *
 * Features: a value, each binding refusal kind, a read refused for privilege, both at once (the lease decides first).
 */

import {
	type BindingRefusal,
	Deadline,
	NodeDb,
	principal,
	read,
	wire
} from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { boolean, element, type Gen } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, property } from "@bjornpagen/testing/property"
import {
	Database,
	type PgMember,
	Template,
	type TemplateDatabase
} from "@bjornpagen/testing/resources"
import { Duration, Effect, FileSystem, Layer, Option } from "effect"
import * as Pg from "pg"
import { author, titles, web } from "#run-fixtures/web.schema.g.js"

/**
 * The CPU a worker may spend opening the installation's template: one install of a few dozen statements.
 *
 * @limitKind provisional
 * @owner the runtime's PostgreSQL tests (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build of web.install.sql on one member
 * @guards a build that hangs or grows holds a worker without bound
 */
const templateBudgetMillis = 30_000

const installFile = new URL("../../../packages/run/test/fixtures/web.install.sql", import.meta.url)
	.pathname

const superuserClient = (member: PgMember, database: string): Promise<Pg.Client> => {
	const client = new Pg.Client({
		host: member.socket,
		port: member.port,
		user: bootstrapSuperuser(),
		database
	})
	return client.connect().then(() => client)
}

const installed = Template.database({
	declaredIn: import.meta,
	name: "web refusals",
	content: "packages/run/test/fixtures/web.install.sql",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const sql = yield* Effect.orDie(fs.readFileString(installFile))
			yield* Effect.acquireUseRelease(
				Effect.promise(() => superuserClient(target.member, target.name)),
				(client) => Effect.promise(() => client.query(sql)),
				(client) => Effect.promise(() => client.end())
			)
		})
})

type Situation =
	| "a value"
	| "unrecorded"
	| "not-live"
	| "definition-differs"
	| "wrong-owner"
	| "not-released"
	| "unverified"
	| "a read refused for privilege"
	| "both, the lease first"

interface Setup {
	readonly refusal: Option.Option<BindingRefusal>
	readonly revoked: boolean
}

const relations = [
	{ owner: "qti", relation: "Item" },
	{ owner: "o_b", relation: 'a,b "c"' }
] as const

const refusalGen: Gen<Option.Option<BindingRefusal>> = (source) => {
	const kind = source.draw(
		element([
			"none",
			"unrecorded",
			"not-live",
			"definition-differs",
			"wrong-owner",
			"not-released",
			"unverified"
		] as const)
	)
	if (kind === "none") {
		return Option.none()
	}
	if (kind === "unrecorded") {
		return Option.some({ kind, contract: "c_missing" })
	}
	if (kind === "unverified") {
		return Option.some({ kind, fingerprint: "f_1" })
	}
	const at = source.draw(element(relations))
	return Option.some({ kind, owner: at.owner, relation: at.relation })
}

const setupGen: Gen<Setup> = (source) => ({
	refusal: source.draw(refusalGen),
	revoked: source.draw(boolean)
})

/** The lease's DETAIL for a refusal: the contract id, or the `{owner,relation}` array literal. */
const detailOf = (refusal: BindingRefusal): string =>
	refusal.kind === "unrecorded"
		? refusal.contract
		: refusal.kind === "unverified"
			? refusal.fingerprint
			: wire.arrayLiteral([refusal.owner, refusal.relation])

type Outcome =
	| { readonly tag: "Value" }
	| { readonly tag: "BindingRefused"; readonly refusal: BindingRefusal }
	| { readonly tag: "Unreadable" }
	| { readonly tag: "Other"; readonly what: string }

/** A binding refused at its lease, or a read refused for privilege, fails typed; neither, the read answers. */
export const aRefusedBindingOrAReadRefusedForPrivilegeFailsTypedAndNeitherAnswersTheRead =
	property.explore(setupGen, {
		needs: { db: Database.fresh(installed) },
		situations: [
			"a value",
			"unrecorded",
			"not-live",
			"definition-differs",
			"wrong-owner",
			"not-released",
			"unverified",
			"a read refused for privilege",
			"both, the lease first"
		] satisfies ReadonlyArray<Reached<Situation>>,
		check:
			({ db }, c: Case<Situation>) =>
			(setup) =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const member = clone.member
						const statements = [
							...Option.match(setup.refusal, {
								onNone: () => [],
								onSome: (r) => [
									{
										text: `INSERT INTO "__grizzle_qti".binding_refusal VALUES ($1, $2)`,
										values: [r.kind, detailOf(r)]
									}
								]
							}),
							...(setup.revoked
								? [{ text: `REVOKE SELECT ON qti."Item" FROM r_qti_author`, values: [] }]
								: [])
						]
						yield* Effect.acquireUseRelease(
							Effect.promise(() => superuserClient(member, clone.name)),
							(client) =>
								Effect.forEach(statements, (s) =>
									Effect.promise(() => client.query(s.text, s.values))
								),
							(client) => Effect.promise(() => client.end())
						)
						const connection: Pg.ClientConfig = {
							user: "l_qti_web",
							password: "web",
							database: clone.name,
							port: member.port,
							...(member.tls.kind === "tls"
								? { host: "localhost", ssl: { ca: member.tls.ca, servername: "localhost" } }
								: { host: member.socket })
						}
						const services = yield* Layer.build(
							NodeDb.layer({ login: web, connection, deploymentId: "d_test" })
						)
						const who = principal(author, { sub: "user_1" })
						const call = read(titles, { standard: "S.1" }, who).pipe(
							Deadline.within(Duration.seconds(10)),
							Effect.provideContext(services),
							Effect.match({
								onSuccess: (): Outcome => ({ tag: "Value" }),
								onFailure: (e): Outcome =>
									e._tag === "BindingRefused"
										? { tag: "BindingRefused", refusal: e.refusal }
										: e._tag === "Unreadable"
											? { tag: "Unreadable" }
											: { tag: "Other", what: e._tag }
							})
						)
						const expected: Outcome = Option.match(setup.refusal, {
							onSome: (refusal): Outcome => ({ tag: "BindingRefused", refusal }),
							onNone: (): Outcome => (setup.revoked ? { tag: "Unreadable" } : { tag: "Value" })
						})
						const first = yield* call
						const later = yield* call
						assert.deepEqual(first, expected, "the first call")
						assert.deepEqual(later, expected, "a later call")
						c.note(
							Option.match(setup.refusal, {
								onSome: (r): Situation => (setup.revoked ? "both, the lease first" : r.kind),
								onNone: (): Situation =>
									setup.revoked ? "a read refused for privilege" : "a value"
							})
						)
					})
				),
		oracle: { kind: "specification", name: "the refusal the test stated and the grant it revoked" },
		kept: [],
		kills: []
	})
