/**
 * End-to-end live PostgreSQL 19 verification of generalized `g.expected` / `g.expectedRefusal` across every schema
 * constraint kind:
 * - unique key (`23505`, both HTTP 200 outcome arm and HTTP 409 expected refusal),
 * - tuple CHECK constraint (`23514`, HTTP 422),
 * - foreign key inclusion (`23503`, HTTP 404),
 * - exclusion / temporal overlap key (`23P01`, HTTP 409),
 * - cross-row denial constraints (`23514`, HTTP 412 precondition failed and HTTP 403 forbidden),
 * verifying both direct `R.write` typed arms and HTTP responses via `packages/edge` (`serveOracle`), zero committed
 * rows on rolled-back refusals, and generated OpenAPI 3.2 refusal schemas.
 *
 * Oracle: PostgreSQL 19 constraint enforcement, committed rows, generated runtime modules, and OpenAPI documents.
 */

import {
	isArray,
	isObject,
	type Json,
	jsonNumber,
	readJson,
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
 * @owner the expected-constraints end-to-end test (test/pg/edge)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "expected-constraints",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "ExpectedConstraintsPg"

const schemaSource = `import * as g from "@bjornpagen/grizzle/schema"

const Doc = g.relation(
	"Doc",
	{ id: g.str.bytes(64), rev: g.int4, locked: g.bool },
	(d) => [d.id]
)
const Draft = g.relation(
	"Draft",
	{
		id: g.str.bytes(64),
		doc: g.str.bytes(64),
		slug: g.str.bytes(64),
		code: g.str.bytes(64),
		expectedRev: g.int4,
		score: g.int4
	},
	(d) => [d.id]
)
const Booking = g.relation(
	"Booking",
	{ id: g.str.bytes(64), room: g.str.bytes(64), stay: g.range(g.date) },
	(b) => [b.id]
)

const slugOnce = g.key("slugOnce", g.disclosed, g.on(Draft, (d) => [d.slug]))
const codeOnce = g.key("codeOnce", g.disclosed, g.on(Draft, (d) => [d.code]))
const scorePositive = g.tupleConstraint("scorePositive", g.disclosed, Draft, (d) => g.gt(d.score, 0n))
const draftHasDoc = g.inclusion(
	"draftHasDoc",
	g.disclosed,
	g.on(Draft, (d) => [d.doc]),
	g.on(Doc, (d) => [d.id])
)
const bookingWindow = g.key("bookingWindow", g.disclosed, g.on(Booking, (b) => [b.room, g.overlap(b.stay)]))
const staleRevision = g.denialConstraint("staleRevision", g.disclosed, (r) => {
	const { d, doc } = r.vars({ d: Draft, doc: Doc })
	return r
		.atom(Draft, { id: d.id, doc: d.doc, expectedRev: d.expectedRev })
		.atom(Doc, { id: d.doc, rev: doc.rev })
		.select(g.ne(d.expectedRev, doc.rev))
		.project({ id: d.id })
})
const lockedDoc = g.denialConstraint("lockedDoc", g.disclosed, (r) => {
	const { d, doc } = r.vars({ d: Draft, doc: Doc })
	return r
		.atom(Draft, { id: d.id, doc: d.doc })
		.atom(Doc, { id: d.doc, locked: doc.locked })
		.select(g.eq(doc.locked, g.bool.of(true)))
		.project({ id: d.id })
})

export const ${root} = g.schema(
	"${root}",
	[Doc, Draft, Booking],
	[slugOnce, codeOnce, scorePositive, draftHasDoc, bookingWindow, staleRevision, lockedDoc]
)

export const createDoc = g.updateProgram(
	"createDoc",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ id: g.str.bytes(64), rev: g.int4, locked: g.bool })
		.changes((u, p) => [
			u.insert(Doc, (r) => r.project({ id: p.id, rev: p.rev, locked: p.locked }))
		]),
	[],
	[],
	() => []
)

export const saveDraft = g.updateProgram(
	"saveDraft",
	${root},
	g.call,
	g
		.transition(${root})
		.params({
			id: g.str.bytes(64),
			doc: g.str.bytes(64),
			slug: g.str.bytes(64),
			code: g.str.bytes(64),
			expectedRev: g.int4,
			score: g.int4
		})
		.changes((u, p) => [
			u.insert(Draft, (r) =>
				r.project({
					id: p.id,
					doc: p.doc,
					slug: p.slug,
					code: p.code,
					expectedRev: p.expectedRev,
					score: p.score
				})
			),
			u.readBack("saved", (q) =>
				q.rule((r) => {
					const { d } = r.vars({ d: Draft })
					return r
						.atom(Draft, { id: d.id, doc: d.doc, score: d.score })
						.select(g.eq(d.id, p.id))
						.project({ id: d.id, doc: d.doc, score: d.score })
				})
			)
		]),
	[
		g.expected(slugOnce, "alreadyExists"),
		g.expectedRefusal(codeOnce, "duplicateCode", 409),
		g.expectedRefusal(scorePositive, "invalidScore", 422),
		g.expectedRefusal(draftHasDoc, "docNotFound", 404),
		g.expectedRefusal(staleRevision, "staleRevision", 412),
		g.expectedRefusal(lockedDoc, "docLocked", 403)
	],
	[],
	() => []
)

export const bookRoom = g.updateProgram(
	"bookRoom",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ id: g.str.bytes(64), room: g.str.bytes(64), stay: g.range(g.date) })
		.changes((u, p) => [
			u.insert(Booking, (r) => r.project({ id: p.id, room: p.room, stay: p.stay }))
		]),
	[g.expectedRefusal(bookingWindow, "windowConflict", 409)],
	[],
	() => []
)

export const writer = g.principal(
	"writer",
	${root},
	[],
	[],
	[createDoc, saveDraft, bookRoom],
	[],
	[],
	[
		g.policy(Doc, g.allTuples),
		g.policy(Draft, g.allTuples),
		g.policy(Booking, g.allTuples)
	],
	[],
	[]
)

export const app = g.loginRole("app", ${root}, [writer], 4, 5_000)

export const api = g.http("api", ${root}, app, writer, [
	g.route(g.POST, createDoc, () => ["docs"]),
	g.route(g.POST, saveDraft, () => ["drafts"]),
	g.route(g.POST, bookRoom, () => ["bookings"])
])
`

const projectAt = Effect.fn("projectAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	yield* fs.writeFileString(`${dir}/expected.schema.ts`, schemaSource)
	yield* fs.writeFileString(
		`${dir}/grizzle.config.ts`,
		Arr.join(
			[
				`import type * as gConfig from "@bjornpagen/grizzle"`,
				`export default { modules: ["expected.schema.ts"], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] } satisfies gConfig.Config`
			],
			"\n"
		)
	)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

const agentProgram = (checkoutRoot: string) =>
	Arr.join(
		[
			`import { readFileSync } from "node:fs"`,
			`import { Duration, Effect } from "effect"`,
			`import * as M from "./expected.schema.g.js"`,
			`import { kept, serveOracle } from "${checkoutRoot}/packages/edge/src/oracle.ts"`,
			`import * as R from "${checkoutRoot}/packages/run/src/index.ts"`,
			`const reach = { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }`,
			`const endpoints = M.appEndpoints`,
			`const pools = kept(R.NodeDb.layer({ login: endpoints.login, reach, credential: { tag: "Peer" }, host: { tag: "LongLived" }, deploymentId: "expected-pg" }))`,
			`const program = Effect.gen(function* () {`,
			`  const served = yield* serveOracle([endpoints], pools, [], {}, 0)`,
			`  const post = (path, body) => Effect.promise(async () => {`,
			`    const res = await fetch(served.http + path, {`,
			`      method: "POST",`,
			`      headers: { "content-type": "application/json", "x-oracle-claims": "{}" },`,
			`      body: JSON.stringify(body)`,
			`    })`,
			`    return { status: res.status, body: await res.json() }`,
			`  })`,
			`  const docOpen = yield* post("/docs", { id: "doc1", rev: 5, locked: false })`,
			`  const docLocked = yield* post("/docs", { id: "doc2", rev: 1, locked: true })`,
			`  const committedDraft = yield* post("/drafts", { id: "dr1", doc: "doc1", slug: "slug-1", code: "code-1", expectedRev: 5, score: 10 })`,
			`  const dupSlug200 = yield* post("/drafts", { id: "dr2", doc: "doc1", slug: "slug-1", code: "code-2", expectedRev: 5, score: 10 })`,
			`  const dupCode409 = yield* post("/drafts", { id: "dr3", doc: "doc1", slug: "slug-3", code: "code-1", expectedRev: 5, score: 10 })`,
			`  const badScore422 = yield* post("/drafts", { id: "dr4", doc: "doc1", slug: "slug-4", code: "code-4", expectedRev: 5, score: 0 })`,
			`  const missingDoc404 = yield* post("/drafts", { id: "dr5", doc: "missing", slug: "slug-5", code: "code-5", expectedRev: 5, score: 10 })`,
			`  const staleRev412 = yield* post("/drafts", { id: "dr6", doc: "doc1", slug: "slug-6", code: "code-6", expectedRev: 4, score: 10 })`,
			`  const lockedDoc403 = yield* post("/drafts", { id: "dr7", doc: "doc2", slug: "slug-7", code: "code-7", expectedRev: 1, score: 10 })`,
			`  const book1 = yield* post("/bookings", { id: "b1", room: "r1", stay: { start: "2026-01-01", end: "2026-01-10" } })`,
			`  const overlap409 = yield* post("/bookings", { id: "b2", room: "r1", stay: { start: "2026-01-05", end: "2026-01-15" } })`,
			`  const who = R.principal(endpoints.login.roles.writer, {})`,
			`  const directCheck = yield* pools.provide(R.write(M.saveDraft, { id: "dr8", doc: "doc1", slug: "slug-8", code: "code-8", expectedRev: 5, score: -1 }, who).pipe(R.Deadline.within(Duration.millis(5000))))`,
			`  const directDenial = yield* pools.provide(R.write(M.saveDraft, { id: "dr9", doc: "doc1", slug: "slug-9", code: "code-9", expectedRev: 99, score: 10 }, who).pipe(R.Deadline.within(Duration.millis(5000))))`,
			`  const directFk = yield* pools.provide(R.write(M.saveDraft, { id: "dr10", doc: "nope", slug: "slug-10", code: "code-10", expectedRev: 5, score: 10 }, who).pipe(R.Deadline.within(Duration.millis(5000))))`,
			`  const openapi = JSON.parse(readFileSync("openapi/${root}/app.json", "utf8"))`,
			`  console.log(JSON.stringify({ docOpen, docLocked, committedDraft, dupSlug200, dupCode409, badScore422, missingDoc404, staleRev412, lockedDoc403, book1, overlap409, directCheck, directDenial, directFk, openapi }))`,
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

const at = (value: Json, ...path: ReadonlyArray<string | number>): Json =>
	Arr.reduce(path, value, (v, key) =>
		typeof key === "number"
			? isArray(v)
				? (v.items[key] ?? false)
				: false
			: isObject(v)
				? (v.members.get(key) ?? false)
				: false
	)

const textOf = (value: Json): string => (typeof value === "string" ? value : "")

const sequence = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-expected-constraints-" })
			yield* projectAt(checkoutRoot, dir)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)
			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.equal(applied.status, 0, `migrate: ${Arr.join(applied.lines, "; ")}`)

			const answered = yield* node(
				dir,
				agentProgram(checkoutRoot),
				[],
				member,
				database,
				asSuperuser
			)
			assert.equal(answered.status, 0, `agent: ${Arr.join(answered.lines, "; ")}`)
			const answer = jsonOf(
				Arr.last(answered.lines).pipe(Option.getOrElse(() => "")),
				"agent answer"
			)

			assert.deepEqual(
				at(answer, "committedDraft", "status"),
				jsonNumber("200"),
				"committed draft status 200"
			)
			assert.equal(
				at(answer, "committedDraft", "body", "tag"),
				"committed",
				"committed draft tag committed"
			)
			assert.equal(
				at(answer, "committedDraft", "body", "row", "saved", 0, "id"),
				"dr1",
				"committed draft includes read-back"
			)

			assert.deepEqual(
				at(answer, "dupSlug200", "status"),
				jsonNumber("200"),
				"200 expected unique arm answers 200"
			)
			assert.equal(
				at(answer, "dupSlug200", "body", "tag"),
				"alreadyExists",
				"200 expected unique arm returns { tag }"
			)

			const checkRefusal = (key: string, expectedStatus: number, expectedCode: string): void => {
				assert.deepEqual(
					at(answer, key, "status"),
					jsonNumber(String(expectedStatus)),
					`${key}: exact HTTP status ${String(expectedStatus)}: ${writeJson(at(answer, key))}`
				)
				assert.equal(
					at(answer, key, "body", "_tag"),
					"ExpectedRefusal",
					`${key}: _tag ExpectedRefusal`
				)
				assert.equal(at(answer, key, "body", "code"), expectedCode, `${key}: code ${expectedCode}`)
				assert.ok(
					textOf(at(answer, key, "body", "constraint")).length > 0,
					`${key}: non-empty constraint name`
				)
			}

			checkRefusal("dupCode409", 409, "duplicateCode")
			checkRefusal("badScore422", 422, "invalidScore")
			checkRefusal("missingDoc404", 404, "docNotFound")
			checkRefusal("staleRev412", 412, "staleRevision")
			checkRefusal("lockedDoc403", 403, "docLocked")
			assert.deepEqual(at(answer, "book1", "status"), jsonNumber("200"), "first booking commits")
			checkRefusal("overlap409", 409, "windowConflict")

			assert.equal(at(answer, "directCheck", "tag"), "invalidScore", "R.write CHECK arm")
			assert.equal(at(answer, "directDenial", "tag"), "staleRevision", "R.write denial arm")
			assert.equal(at(answer, "directFk", "tag"), "docNotFound", "R.write FK arm")

			const draftResponses = at(answer, "openapi", "paths", "/drafts", "post", "responses")
			assert.ok(isObject(draftResponses), "openapi documents /drafts responses")
			if (isObject(draftResponses)) {
				for (const status of ["200", "403", "404", "409", "412", "422"]) {
					assert.ok(
						draftResponses.members.has(status),
						`openapi /drafts documents status ${status}`
					)
				}
			}

			const draftCount = yield* rows(member, database, `SELECT count(*) FROM "${root}"."Draft"`)
			assert.deepEqual(
				draftCount,
				["1"],
				"only the one committed draft exists; every expected refusal rolled back cleanly"
			)
			const bookingCount = yield* rows(member, database, `SELECT count(*) FROM "${root}"."Booking"`)
			assert.deepEqual(
				bookingCount,
				["1"],
				"only the first booking exists; the overlap exclusion refusal rolled back cleanly"
			)
		})
	)

export const generalizedExpectedConstraintsWorkEndToEndOnPg19 = property.exhaust(
	finite((source) => source.draw(element(["ExpectedConstraintsPg end-to-end on PG19"]))),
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
			name: "PG19 constraint enforcement for unique (23505), CHECK (23514), FK (23503), exclusion (23P01) and denial (23514) expected arms through R.write and packages/edge"
		},
		box: "live PG19 HTTP write endpoints exercising every generalized expected constraint kind and 4xx refusal status",
		kept: [],
		kills: []
	}
)
