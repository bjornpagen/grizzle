/**
 * metis's G13 on a generated module, end to end on stock PostgreSQL 19 through the public command line: grant.schema.ts
 * drafted (`grizzle migrate new`), generated (`grizzle generate`) and applied (`grizzle migrate`) to a fresh database,
 * an item seeded, then its login's HTTP endpoint `GET /items` served by the edge's test host (serveOracle, each
 * caller's verified credential claims its header) over the generated module and the login's pool, and called as a
 * browser session and as an OAuth grant.
 *
 * What it holds: the principal `publisher` reads `Grant.client_id` from the token, which only an OAuth grant states
 * (oauth/grant.ts grantClaims), so a session token's claims, which lack it, are no publisher's: refused 403 `forbidden`
 * before anything runs (the generated `authorize`'s claims decoder, authorize.ts callerOf), never admitted with no
 * tuple; the same claims with a `client_id` are admitted and read the item.
 *
 * It runs the engine built in the checkout (compiler/compile/build/exec/grizzle-compile).
 *
 * Oracle: the generated claims decoder's refusal, by the edge's status and refusal kind, and the seeded row. It has no
 * edge mutant to kill: the decision is the engine's emitted decoder (Grizzle.Emit.Codecs), which the edge only answers.
 */

import {
	isArray,
	isObject,
	type Json,
	readJson,
	safeInteger,
	writeJson
} from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option } from "effect"
import { asSuperuser, dropRoles, grizzle, node, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the generated-module grant test (test/pg/edge)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "edge-grant",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "Shop"

/** The project: the grant schema and a configuration naming it, the checkout's packages beside them. */
const projectAt = Effect.fn("projectAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	yield* fs.copyFile(`${checkoutRoot}/test/pg/edge/grant.schema.ts`, `${dir}/grant.schema.ts`)
	yield* fs.writeFileString(
		`${dir}/grizzle.config.ts`,
		Arr.join(
			[
				`import type * as gConfig from "@bjornpagen/grizzle"`,
				`export default { modules: ["grant.schema.ts"], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] } satisfies gConfig.Config`
			],
			"\n"
		)
	)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

/**
 * The caller: the generated module's login `app` served by the edge's test host, then `GET /items` as a session (claims
 * of `sub` alone) and as a grant (`sub` and `client_id`), each answer printed as one JSON line.
 */
const agentProgram = (checkoutRoot: string) =>
	Arr.join(
		[
			`import { Effect } from "effect"`,
			`import * as M from "./grant.schema.g.js"`,
			`import { kept, serveOracle } from "${checkoutRoot}/packages/edge/src/oracle.ts"`,
			`import { NodeDb } from "${checkoutRoot}/packages/run/src/index.ts"`,
			`const reach = { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }`,
			`const pools = kept(NodeDb.layer({ login: M.appEndpoints.login, reach, credential: { tag: "Peer" }, host: { tag: "LongLived" }, deploymentId: "grant" }))`,
			`const program = Effect.gen(function* () {`,
			`  const served = yield* serveOracle([M.appEndpoints], pools, [], {}, 0)`,
			`  const get = (claims) => Effect.promise(() => fetch(served.http + "/items", { headers: { "x-oracle-claims": JSON.stringify(claims) } }).then(async (r) => ({ status: r.status, body: JSON.parse(await r.text()) })))`,
			`  const session = yield* get({ sub: "user_2grant" })`,
			`  const grant = yield* get({ sub: "user_2grant", client_id: "client_metis" })`,
			`  console.log(JSON.stringify({ session, grant }))`,
			`})`,
			`await Effect.runPromise(Effect.scoped(program))`,
			`await pools.dispose()`
		],
		"\n"
	)

const jsonOf = (text: string, what: string): Json => {
	const read = readJson(text)
	return read.tag === "Read" ? read.value : assert.fail(`${what} is no JSON: ${text}`)
}

const at = (value: Json, ...path: ReadonlyArray<string>): Json =>
	Arr.reduce(path, value, (v, key) => (isObject(v) ? (v.members.get(key) ?? false) : false))

const sequence = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-edge-grant-" })
			yield* projectAt(checkoutRoot, dir)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.deepEqual(
				[drafted.status, ...drafted.lines],
				[0, `migrations/${root}/1_init`],
				"migrate new drafts the first folder"
			)
			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.deepEqual(
				[applied.status, ...applied.lines],
				[0, `migrations/${root}/1_init applied`],
				"migrate applies it"
			)
			yield* rows(member, database, `INSERT INTO "Shop"."Item" (id, title) VALUES ('i1', 'one')`)
			const answered = yield* node(
				dir,
				agentProgram(checkoutRoot),
				[],
				member,
				database,
				asSuperuser
			)
			assert.equal(answered.status, 0, `the caller: ${Arr.join(answered.lines, "; ")}`)
			const answer = jsonOf(
				Arr.last(answered.lines).pipe(Option.getOrElse(() => "")),
				"the caller's answer"
			)

			const session = at(answer, "session")
			assert.deepEqual(
				[
					safeInteger(at(session, "status")),
					at(session, "body", "_tag"),
					at(session, "body", "kind")
				],
				[403, "RequestRefused", "forbidden"],
				`a session token's claims, which state no Grant client_id, are refused forbidden: ${writeJson(session)}`
			)
			const grant = at(answer, "grant")
			const items = at(grant, "body")
			assert.equal(
				safeInteger(at(grant, "status")),
				200,
				`a grant's claims are the publisher's: ${writeJson(grant)}`
			)
			assert.ok(
				isArray(items) && items.items.length === 1 && at(items.items[0] ?? false, "id") === "i1",
				`the grant reads the seeded item: ${writeJson(items)}`
			)
		})
	)

/**
 * A principal whose claims read the Grant's client_id refuses a session token's caller (403 `forbidden`) and admits a
 * grant's, on the module the engine generates.
 */
export const aGrantsPrincipalRefusesASessionTokenOnAGeneratedModule = property.exhaust(
	finite((source) => source.draw(element(["the publisher of grant.schema.ts"]))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						yield* dropRoles(clone.member, clone.name, root)
						yield* sequence(checkoutRoot, clone.member, clone.name).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, root))
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "G13: a session token's claims lack Grant.client_id, so no publisher's"
		},
		box: "the publisher of grant.schema.ts as a session and as a grant",
		kept: [],
		kills: []
	}
)
