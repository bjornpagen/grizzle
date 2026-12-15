/**
 * The reviewer door end to end on stock PostgreSQL 19, through the public command line and the module it generates:
 * test/pg/sqltool/review.schema.ts drafted (`grizzle migrate new`), generated (`grizzle generate`) and applied
 * (`grizzle migrate`) to a fresh database by the bootstrap superuser, learners, the installation's pseudonym key and
 * items seeded; then its MCP endpoint `reviewDoor` served by the edge's test host (serveOracle, each caller's claims
 * its header) over the generated module, the door login's pools and the SQL tool's psql login `review`, and called
 * over HTTP as an agent calls it (MCP 2026-07-28 tools/call of the SQL tool `review`).
 *
 * What it holds:
 * - The audit commits before the read: a call's statement reads the audit relation through the reviewer's entry and
 *   finds the call's own statement, which only a committed audit shows a later transaction.
 * - A refused audit reads nothing: a statement past the audit's 2,000-byte bound is the tool's error, no row of it is
 *   audited, and the tool's error is the audit's, never a statement's (the door reads only after its audit commits).
 * - The per-installation pseudonym: the reviewer reads each learner's pseudonym through its released relation; the
 *   key table and the learners' identities are refused (42501); and a second reviewer login, `peer`, reads exactly
 *   the same pseudonyms, one a learner, none a learner's identity.
 *
 * It runs the engine the Idris gate built in the checkout (compiler/compile/build/exec/grizzle-compile).
 *
 * Oracle: PostgreSQL's privilege checks and commit visibility against the generated grants, and the seeded rows.
 */

import { isArray, isObject, type Json, readJson, writeJson } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, Option, String as Str } from "effect"
import { asSuperuser, dropRoles, grizzle, node, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the reviewer door's test (test/pg/sqltool)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "reviewer-door",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "Door"

/** A pseudonym the door answers: a SHA-256 digest as PostgreSQL prints a bytea. */
const DIGEST = regex("^\\\\x[0-9a-f]{64}$")

/**
 * The door's project: the review schema, rooted `Door` so its cluster-wide roles stand apart from the SQL tool test's
 * `Review` on a shared cluster, and a configuration naming it, the checkout's packages beside them.
 */
const projectAt = Effect.fn("projectAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	const schema = yield* fs.readFileString(`${checkoutRoot}/test/pg/sqltool/review.schema.ts`)
	yield* fs.writeFileString(
		`${dir}/review.schema.ts`,
		Str.replaceAll(
			'\t"Review",\n',
			'\t"Door",\n'
		)(Str.replace('g.schema("Review",', 'g.schema("Door",')(schema))
	)
	yield* fs.writeFileString(
		`${dir}/grizzle.config.ts`,
		Arr.join(
			[
				`import type * as gConfig from "@bjornpagen/grizzle"`,
				`export default { modules: ["review.schema.ts"], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] } satisfies gConfig.Config`
			],
			"\n"
		)
	)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

/** Two learners, the installation's key, two items. */
const seeded: ReadonlyArray<string> = [
	`INSERT INTO "Door"."Learner" (id, name) VALUES ('learner-a', 'Ada'), ('learner-b', 'Ben')`,
	`INSERT INTO "Door"."ReviewKey" (key) VALUES (decode(repeat('7f', 32), 'hex'))`,
	`INSERT INTO "Door"."Item" (id, body) VALUES ('i1', 'one'), ('i2', 'two')`
]

/** A text that is no JSON fails the case. */
const jsonOf = (text: string, what: string): Json => {
	const read = readJson(text)
	return read.tag === "Read" ? read.value : assert.fail(`${what} is no JSON: ${text}`)
}

/** A JSON value's member `key`, or false where it is no object holding one. */
const at = (value: Json, key: string): Json =>
	isObject(value) ? (value.members.get(key) ?? false) : false

/** A JSON value's items, or none where it is no array. */
const itemsOf = (value: Json): ReadonlyArray<Json> => (isArray(value) ? value.items : [])

/** A JSON value's text, or none where it is no string. */
const textOf = (value: Json): string => (typeof value === "string" ? value : "")

/**
 * The agent: the generated module's door served by the edge's test host on a free port, its SQL tool's psql login
 * `review` a session over the member's socket by peer, then each call, printed as one
 * JSON line: every tools/call's JSON-RPC answer, and the second reviewer `peer`'s read of the pseudonyms at its own psql session.
 */
/**
 * An error oracle (metis's G10): a statement that divides by zero exactly when a row it may read matches, so its failure
 * carries data. Its audit must stand whether the read fails or not: the door commits the audit, then reads.
 */
const divisionProbe = `SELECT 1 / (SELECT count(*) - count(*) FROM "__grizzle__Door__read"."reviewer__Item"())`

const agentProgram = (checkoutRoot: string, tooLong: string) =>
	Arr.join(
		[
			`import { Effect } from "effect"`,
			`import * as M from "./review.schema.g.js"`,
			`import { kept, serveOracle } from "${checkoutRoot}/packages/edge/src/oracle.ts"`,
			`import { NodeDb } from "${checkoutRoot}/packages/run/src/index.ts"`,
			`import pg from "pg"`,
			`const reach = { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }`,
			`const endpoints = M.doorEndpoints`,
			`const pools = kept(NodeDb.layer({ login: endpoints.login, reach, credential: { tag: "Peer" }, host: { tag: "LongLived" }, deploymentId: "door" }))`,
			`const session = (name) => NodeDb.sqlTool({ login: { name, slaMillis: 2000 }, reach, credential: { tag: "Peer" }, host: { tag: "LongLived" }, deploymentId: "door" })`,
			`const pseudonyms = 'SELECT pseudonym FROM "__grizzle__Door__read"."reviewer__ReviewLearner"() ORDER BY pseudonym'`,
			`const program = Effect.gen(function* () {`,
			`  const served = yield* serveOracle([endpoints], pools, [session("p__Door__review")], {}, 0)`,
			`  const call = (statements) => Effect.promise(() => fetch(served.mcp + "/reviewDoor", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/call", "mcp-name": "review", "x-oracle-claims": "{}" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "review", arguments: { statements }, _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientCapabilities": {} } } }) }).then(async (r) => { const t = await r.text(); try { return JSON.parse(t) } catch { return { status: r.status, text: t, headers: Object.fromEntries(r.headers) } } }))`,
			`  const audited = yield* call(['SELECT statement FROM "__grizzle__Door__read"."reviewer__ReviewRead"() ORDER BY statement'])`,
			`  const refused = yield* call(['${tooLong}'])`,
			`  const probe = yield* call(['${divisionProbe}'])`,
			`  const read = yield* call([pseudonyms])`,
			`  const key = yield* call(['SELECT key FROM "Door"."ReviewKey"'])`,
			`  const identity = yield* call(['SELECT id FROM "Door"."Learner"'])`,
			`  const peerClient = new pg.Client({ host: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE, user: "p__Door__peer" })`,
			`  const peer = yield* Effect.promise(async () => { await peerClient.connect(); try { const r = await peerClient.query(pseudonyms); return r.rows.map((x) => "\\\\x" + Buffer.from(x.pseudonym).toString("hex")) } finally { await peerClient.end() } })`,
			`  console.log(JSON.stringify({ audited, refused, probe, read, key, identity, peer }))`,
			`})`,
			`await Effect.runPromise(Effect.scoped(program))`,
			`await pools.dispose()`
		],
		"\n"
	)

/** The rows of a tools/call answer's first statement, as JSON; none for a tool error. */
const answeredRows = (answer: Json): ReadonlyArray<Json> =>
	itemsOf(
		at(
			Arr.head(itemsOf(at(at(at(answer, "result"), "structuredContent"), "statements"))).pipe(
				Option.getOrElse((): Json => false)
			),
			"rows"
		)
	)

/** A tools/call answer's tool error: its SQLSTATE or its tag, or none where the call answered. */
const errorOf = (answer: Json): string => {
	const content = at(at(answer, "result"), "structuredContent")
	return at(at(answer, "result"), "isError") === true
		? `${textOf(at(content, "_tag"))} ${textOf(at(content, "code"))}`
		: ""
}

const sequence = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-reviewer-door-" })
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
			for (const sql of seeded) {
				yield* rows(member, database, sql)
			}
			const tooLong = `SELECT 1 -- ${Arr.join(Arr.replicate("x", 2_100), "")}`
			const answered = yield* node(
				dir,
				agentProgram(checkoutRoot, tooLong),
				[],
				member,
				database,
				asSuperuser
			)
			assert.equal(answered.status, 0, `the agent: ${Arr.join(answered.lines, "; ")}`)
			const answer = jsonOf(
				Arr.last(answered.lines).pipe(Option.getOrElse(() => "")),
				"the agent's answer"
			)

			const audited = Arr.map(answeredRows(at(answer, "audited")), (row) =>
				textOf(Arr.head(itemsOf(row)).pipe(Option.getOrElse((): Json => "")))
			)
			assert.ok(
				Arr.contains(
					audited,
					'SELECT statement FROM "__grizzle__Door__read"."reviewer__ReviewRead"() ORDER BY statement'
				),
				`the call's read finds its own statement audited, so the audit committed before it: ${writeJson(at(answer, "audited"))}`
			)

			const refusedBy = errorOf(at(answer, "refused"))
			assert.ok(
				refusedBy !== "" && !Str.startsWith("StatementRefused")(refusedBy),
				`a statement past the audit's bound is refused by the audit, before any read: ${refusedBy}`
			)
			assert.equal(
				errorOf(at(answer, "probe")),
				"StatementRefused 22012",
				"the division-by-zero probe fails in its read"
			)
			const probeAudited = yield* rows(
				member,
				database,
				`SELECT count(*) FROM "Door"."ReviewRead" WHERE statement = $$${divisionProbe}$$`
			)
			assert.deepEqual(
				probeAudited,
				["1"],
				"the failing probe's audit row stays committed: its error undoes no audit"
			)
			const auditedTooLong = yield* rows(
				member,
				database,
				`SELECT count(*) FROM "Door"."ReviewRead" WHERE length(statement) > 2000`
			)
			assert.deepEqual(auditedTooLong, ["0"], "no row of the refused call is audited")

			const read = Arr.map(answeredRows(at(answer, "read")), (row) =>
				textOf(Arr.head(itemsOf(row)).pipe(Option.getOrElse((): Json => "")))
			)
			assert.equal(read.length, 2, `one pseudonym a learner: ${Arr.join(read, ", ")}`)
			assert.ok(
				Arr.every(read, (p) => DIGEST.test(p)),
				`each a SHA-256 digest: ${Arr.join(read, ", ")}`
			)
			assert.ok(!Arr.some(read, Str.includes("learner")), "no pseudonym is a learner's identity")
			assert.equal(errorOf(at(answer, "key")), "StatementRefused 42501", "the key table is refused")
			assert.equal(
				errorOf(at(answer, "identity")),
				"StatementRefused 42501",
				"the learners' identities are refused"
			)

			const peerRows = Arr.map(itemsOf(at(answer, "peer")), textOf)
			assert.deepEqual(
				peerRows,
				read,
				"a second reviewer reads the same pseudonyms: one space for the installation"
			)
		})
	)

/**
 * The reviewer door: drafted, generated and applied on stock PostgreSQL 19, its SQL tool called over MCP through the
 * edge, its audit committed before its read, a refused audit reading nothing, and the installation's one pseudonym
 * space read by two reviewers, its key and the learners' identities refused.
 */
export const theReviewerDoorAuditsBeforeItReadsAndReadsPseudonymsAlone = property.exhaust(
	finite((source) => source.draw(element(["the reviewer door on review.schema.ts"]))),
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
			name: "PostgreSQL's privilege checks and commit visibility against the generated grants, and the seeded rows"
		},
		box: "the reviewer door of review.schema.ts: audit before read, a refused audit, the pseudonyms of two reviewers",
		kept: [],
		kills: []
	}
)
