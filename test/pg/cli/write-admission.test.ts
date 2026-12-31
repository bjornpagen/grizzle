/**
 * End-to-end verification of a principal's write admission (`g.admitsWrites`) on stock PostgreSQL 19: every write
 * function of the principal answers the roster row its admission names before its lock and any statement.
 *
 * - enforcement: an active member's insert, update, delete, load and write of the roster itself commit; an absent
 *   member's and an inactive one's each fail `NotPermitted` and leave every relation as it was, including an insert whose
 *   relation another session holds locked (the refusal waits for no lock); deactivating a member refuses its very next
 *   write, reactivating admits it again, and a member who deactivates itself is refused after that write; a principal
 *   without an admission writes on, and reads are as they were;
 * - lifecycle: an installation whose member held no admission takes one by `migrate new` and `migrate` alone, and lets it
 *   go again;
 * - refusals: an admission by part of the key, by no claim, by a semijoin and over a derived relation (`GZ0090`), by a
 *   principal that calls no update program (`GZ0718`), and a second one over the same relation (`GZ0104`).
 *
 * Oracle: Access.Views (`writeAdmissionsOf`), Ddl.Access (`writeAdmissionCalls`), Lower.Program (`admissionGate`), and
 * stock PostgreSQL 19 execution.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import * as Pg from "pg"
import {
	asSuperuser,
	dropRoles,
	grizzle,
	jsonOf,
	node,
	printedJson
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind measured
 * @evidence the empty template of test/pg/cli/roster-policy.test.ts, built under the same budget.
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "write-admission",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "Admitted"

const configText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["admitted.schema.ts"],
	planAdvice: "on",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

const activeMember =
	"g.policy(Member, g.admitsWrites((m) => g.and(g.eq(m.email, Session.claim.email), m.active)))"

/** The installation, its staff principal's further policies and update programs as given. */
const schemaText = (
	policies: ReadonlyArray<string>,
	updates: ReadonlyArray<string>
) => `import * as g from "@bjornpagen/grizzle/schema"

const Email = g.refinement("Email", g.str.bytes(254))
const OrgId = g.refinement("OrgId", g.str.bytes(64))
const DocId = g.refinement("DocId", g.str.matching(g.regex("^d_[0-9a-z_]{1,32}$")))
const Members = g.lockGroup("Members", { email: Email }, g.anyFirstInsert, g.keyed, g.kept)
const Docs = g.lockGroup("Docs", { id: DocId }, g.anyFirstInsert, g.keyed, g.kept)

const Member = g.mutable(Members, "Member", { email: Email, active: g.bool }, (r) => [r.email])
const OrgMember = g.relation("OrgMember", { org: OrgId, email: Email }, (r) => [r.org, r.email])
const Doc = g.mutable(Docs, "Doc", { id: DocId, title: g.str.bytes(200) }, (r) => [r.id])
const ActiveMember = g.derivedRelationKeyed(
	"ActiveMember",
	(r) => {
		const { m } = r.vars({ m: Member })
		return r.atom(Member, { email: m.email, active: g.bool.of(true) }).project({ email: m.email })
	},
	(r) => [r.email]
)

const Session = g.claims("Session", { email: Email }, g.fromToken)

export const Admitted = g.schema("Admitted", [Member, OrgMember, Doc, ActiveMember], [Session, Members, Docs])

export const listDocs = g
	.query("listDocs", Admitted)
	.scans(Doc)
	.params({})
	.rule((r) => {
		const { d } = r.vars({ d: Doc })
		return r.atom(Doc, { id: d.id, title: d.title }).project({ id: d.id, title: d.title })
	})

export const listMembers = g
	.query("listMembers", Admitted)
	.scans(Member)
	.params({})
	.rule((r) => {
		const { m } = r.vars({ m: Member })
		return r.atom(Member, { email: m.email, active: m.active }).project({ email: m.email, active: m.active })
	})

export const addDoc = g.updateProgram(
	"addDoc",
	Admitted,
	g.call,
	g
		.transition(Admitted)
		.params({ id: DocId, title: g.str.bytes(200) })
		.changes((u, p) => [u.insert(Doc, (r) => r.project({ id: p.id, title: p.title }))]),
	[],
	[],
	() => []
)

export const docEdit = g
	.query("docEdit", Admitted)
	.params({ id: DocId, title: g.str.bytes(200) })
	.rule((r, p) => r.atom(Doc, { id: p.id }).project({ id: p.id, title: p.title }))

export const updateDoc = g.updateProgram(
	"updateDoc",
	Admitted,
	g.call,
	g
		.transition(Admitted)
		.params({ docs: g.tuplesOf(Doc) })
		.changes((u, p) => [u.update(Doc, p.docs)])
		.bind({ docs: docEdit }),
	[],
	[],
	() => []
)

export const deleteDoc = g.updateProgram(
	"deleteDoc",
	Admitted,
	g.call,
	g
		.transition(Admitted)
		.params({ id: DocId })
		.changes((u, p) => [u.delete(Doc, (r) => r.project({ id: p.id }))]),
	[],
	[],
	() => []
)

export const loadDocs = g.updateProgram(
	"loadDocs",
	Admitted,
	g.load,
	g
		.transition(Admitted)
		.params({ docs: g.tuplesOf(Doc) })
		.changes((u, p) => [u.insert(Doc, p.docs)]),
	[],
	[],
	() => []
)

export const putMember = g.updateProgram(
	"putMember",
	Admitted,
	g.call,
	g
		.transition(Admitted)
		.params({ email: Email, active: g.bool })
		.changes((u, p) => [u.put(Member, (r) => r.project({ email: p.email, active: p.active }))]),
	[],
	[],
	() => []
)

export const staff = g.principal(
	"staff",
	Admitted,
	[Session],
	[listDocs, listMembers],
	[${Arr.join(updates, ", ")}],
	[],
	[],
	[${Arr.join(["g.policy(Doc, g.allTuples)", "g.policy(Member, g.allTuples)", ...policies], ", ")}],
	[],
	[]
)

export const operator = g.principal(
	"operator",
	Admitted,
	[],
	[listDocs, listMembers],
	[addDoc, putMember],
	[],
	[],
	[g.policy(Doc, g.allTuples), g.policy(Member, g.allTuples)],
	[],
	[]
)

export const app = g.loginRole("app", Admitted, [staff, operator], 6, 10_000)
`

const everyUpdate = ["addDoc", "updateDoc", "deleteDoc", "loadDocs", "putMember"] as const

/** A superuser client over `database`, closed with the scope. */
const client = (member: PgMember, database: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const c = new Pg.Client({
				host: member.socket,
				port: member.port,
				user: bootstrapSuperuser(),
				database,
				types: { getTypeParser: () => (text: string) => text }
			})
			return c.connect().then(() => c)
		}),
		(c) => Effect.promise(() => c.end())
	)

/** Runs `sql` and returns each row's cells joined by `|`. */
const query = (c: Pg.Client, sql: string) =>
	Effect.map(
		Effect.promise(() => c.query({ text: sql, rowMode: "array" })),
		(r) => Arr.map(r.rows, (row: ReadonlyArray<unknown>) => Arr.join(Arr.map(row, String), "|"))
	)

/** A fresh directory of the installation's configuration. */
const directory = (checkoutRoot: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-admission-" })
		yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)
		yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
		return dir
	})

/** Migrates the installation of `dir` to `text` by one named draft, and generates its module. */
const install = (
	checkoutRoot: string,
	dir: string,
	member: PgMember,
	database: string,
	draft: string,
	text: string
) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		yield* fs.writeFileString(`${dir}/admitted.schema.ts`, text)
		for (const argv of [
			["migrate", "new", "grizzle.config.ts", draft],
			["generate", "grizzle.config.ts"],
			["migrate", "grizzle.config.ts", "--lock-wait", "5"]
		]) {
			const ran = yield* grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			assert.equal(ran.status, 0, `grizzle ${Arr.join(argv, " ")}: ${Arr.join(ran.lines, "; ")}`)
		}
	})

/** A client's prologue: `alice`, `carol` and `stranger` as staff, `op` as the operator, and an outcome's tag. */
const prologue: ReadonlyArray<string> = [
	`import { Effect, Logger } from "effect"`,
	`import * as G from "@bjornpagen/grizzle/run"`,
	`import * as T from "./admitted.schema.g.js"`,
	`const layer = G.NodeDb.layer({ login: T.app, deploymentId: "admitted", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
	`const run = (op) => Effect.runPromise(op.pipe(G.Deadline.within("20 seconds"), Effect.provide(layer), Effect.provide(Logger.layer([]))))`,
	`const said = async (op) => { const r = await run(Effect.result(op)); return r._tag === "Failure" ? r.failure._tag : (r.success?.tag ?? "committed") }`,
	`const as = (email) => G.principal(T.app.roles.staff, { Session__email: email })`,
	`const op = G.principal(T.app.roles.operator, {})`,
	`const [alice, carol, stranger] = [as("alice@club.test"), as("carol@club.test"), as("stranger@club.test")]`,
	`const docs = async (who) => (await run(G.read(T.listDocs, {}, who))).map((d) => d.id + ":" + d.title).sort()`
]

const said = (dir: string, lines: ReadonlyArray<string>, member: PgMember, database: string) =>
	Effect.gen(function* () {
		const ran = yield* node(
			dir,
			Arr.join([...prologue, ...lines], "\n"),
			[],
			member,
			database,
			asSuperuser
		)
		assert.equal(ran.status, 0, `the client ran: ${Arr.join(ran.lines, "; ")}`)
		return printedJson(ran)
	})

const scenarios = ["enforcement", "lifecycle", "refusals"] as const
type Scenario = (typeof scenarios)[number]

const enforcement = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.gen(function* () {
		const dir = yield* directory(checkoutRoot)
		yield* install(
			checkoutRoot,
			dir,
			member,
			database,
			"init",
			schemaText([activeMember], everyUpdate)
		)
		const admin = yield* client(member, database)

		const gated = yield* query(
			admin,
			`SELECT pg_catalog.count(*) > 0,
				pg_catalog.bool_and(pg_catalog.strpos(p.prosrc, '.pr__') > 0),
				pg_catalog.bool_and(pg_catalog.strpos(p.prosrc, '.pr__') < pg_catalog.strpos(p.prosrc, 'pg_advisory_xact_lock'))
			 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_roles o ON o.oid = p.proowner
			 WHERE o.rolname = 'w__${root}__staff' AND pg_catalog.strpos(p.prosrc, 'pg_advisory_xact_lock') > 0`
		)
		assert.deepEqual(gated, ["t|t|t"], "every locking function of staff is gated first")
		const ungated = yield* query(
			admin,
			`SELECT pg_catalog.count(*) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_roles o ON o.oid = p.proowner
			 WHERE o.rolname = 'w__${root}__operator' AND pg_catalog.strpos(p.prosrc, '.pr__') > 0`
		)
		assert.deepEqual(
			ungated,
			["0"],
			"the operator states no admission, so none of its writes is gated"
		)

		const answered = yield* said(
			dir,
			[
				`const setup = [await said(G.write(T.putMember, { email: "alice@club.test", active: true }, op)), await said(G.write(T.putMember, { email: "carol@club.test", active: false }, op)), await said(G.write(T.addDoc, { id: "d_1", title: "one" }, op))]`,
				`const everyWrite = async (who, id) => [`,
				`  await said(G.write(T.addDoc, { id, title: "new" }, who)),`,
				`  await said(G.write(T.updateDoc, { id: "d_1", title: "by " + id }, who)),`,
				`  await said(G.load(T.loadDocs, {}, [{ docs: [{ id: id + "_l", title: "loaded" }] }], who)),`,
				`  await said(G.write(T.putMember, { email: id + "@club.test", active: true }, who)),`,
				`  await said(G.write(T.deleteDoc, { id: "d_1" }, who))`,
				`]`,
				`const absent = await everyWrite(stranger, "d_s")`,
				`const inactive = await everyWrite(carol, "d_c")`,
				`const untouched = [await docs(op), (await run(G.read(T.listMembers, {}, op))).map((m) => m.email).sort()]`,
				`const inactiveReads = await docs(carol)`,
				`const active = await everyWrite(alice, "d_a")`,
				`const written = await docs(op)`,
				`const off = [await said(G.write(T.putMember, { email: "alice@club.test", active: false }, op)), await said(G.write(T.addDoc, { id: "d_off", title: "off" }, alice))]`,
				`const on = [await said(G.write(T.putMember, { email: "alice@club.test", active: true }, op)), await said(G.write(T.addDoc, { id: "d_on", title: "on" }, alice))]`,
				`const self = [await said(G.write(T.putMember, { email: "alice@club.test", active: false }, alice)), await said(G.write(T.putMember, { email: "alice@club.test", active: true }, alice))]`,
				`console.log(JSON.stringify({ setup, absent, inactive, untouched, inactiveReads, active, written, off, on, self, end: await docs(op) }))`
			],
			member,
			database
		)
		const refusedAll = Arr.map(everyUpdate, () => "NotPermitted")
		assert.deepEqual(
			answered,
			jsonOf({
				setup: ["committed", "committed", "committed"],
				absent: refusedAll,
				inactive: refusedAll,
				untouched: [["d_1:one"], ["alice@club.test", "carol@club.test"]],
				inactiveReads: ["d_1:one"],
				active: Arr.map(everyUpdate, () => "committed"),
				written: ["d_a:new", "d_a_l:loaded"],
				off: ["committed", "NotPermitted"],
				on: ["committed", "committed"],
				self: ["committed", "NotPermitted"],
				end: ["d_a:new", "d_a_l:loaded", "d_on:on"]
			}),
			"only a standing member's writes run"
		)

		yield* query(admin, "BEGIN")
		yield* query(admin, `LOCK TABLE "${root}"."Doc" IN ACCESS EXCLUSIVE MODE`)
		const held = yield* said(
			dir,
			[
				`console.log(JSON.stringify(await said(G.write(T.addDoc, { id: "d_held", title: "held" }, stranger))))`
			],
			member,
			database
		)
		yield* query(admin, "ROLLBACK")
		assert.deepEqual(held, jsonOf("NotPermitted"), "the refusal touches no relation of the write")
	})

const lifecycle = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.gen(function* () {
		const dir = yield* directory(checkoutRoot)
		const strangerAdds = (id: string) =>
			said(
				dir,
				[
					`console.log(JSON.stringify(await said(G.write(T.addDoc, { id: "${id}", title: "t" }, stranger))))`
				],
				member,
				database
			)
		yield* install(checkoutRoot, dir, member, database, "init", schemaText([], everyUpdate))
		assert.deepEqual(yield* strangerAdds("d_1"), jsonOf("committed"), "no admission yet")
		yield* install(
			checkoutRoot,
			dir,
			member,
			database,
			"admission",
			schemaText([activeMember], everyUpdate)
		)
		assert.deepEqual(yield* strangerAdds("d_2"), jsonOf("NotPermitted"), "the admission is on")
		yield* install(checkoutRoot, dir, member, database, "open", schemaText([], everyUpdate))
		assert.deepEqual(yield* strangerAdds("d_3"), jsonOf("committed"), "the admission is gone")
	})

/** Every admission the compiler refuses: its label, its policies, the update programs of its principal, and the code. */
const refused: ReadonlyArray<
	readonly [string, ReadonlyArray<string>, ReadonlyArray<string>, string]
> = [
	[
		"part of the key",
		["g.policy(OrgMember, g.admitsWrites((m) => g.eq(m.email, Session.claim.email)))"],
		everyUpdate,
		"GZ0090"
	],
	["no claim", ["g.policy(Member, g.admitsWrites((m) => m.active))"], everyUpdate, "GZ0090"],
	[
		"a derived relation",
		["g.policy(ActiveMember, g.admitsWrites((m) => g.eq(m.email, Session.claim.email)))"],
		everyUpdate,
		"GZ0090"
	],
	["no update program", [activeMember], [], "GZ0718"],
	[
		"a second one",
		[activeMember, "g.policy(Member, g.admitsWrites((m) => g.eq(m.email, Session.claim.email)))"],
		everyUpdate,
		"GZ0104"
	]
]

const refusals = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		for (const [label, policies, updates, code] of refused) {
			const dir = yield* directory(checkoutRoot)
			yield* fs.writeFileString(`${dir}/admitted.schema.ts`, schemaText(policies, updates))
			const ran = yield* grizzle(
				checkoutRoot,
				dir,
				["generate", "grizzle.config.ts"],
				member,
				database,
				asSuperuser
			)
			const answer = Arr.join(ran.lines, "\n")
			assert.notEqual(ran.status, 0, `${label} is refused`)
			assert.ok(Str.includes(code)(answer), `${label}: expected ${code}, got:\n${answer}`)
		}
	})

const runScenario = (
	scenario: Scenario,
	checkoutRoot: string,
	member: PgMember,
	database: string
) => {
	switch (scenario) {
		case "enforcement":
			return enforcement(checkoutRoot, member, database)
		case "lifecycle":
			return lifecycle(checkoutRoot, member, database)
		case "refusals":
			return refusals(checkoutRoot, member, database)
	}
}

export const aPrincipalsWritesAreAdmittedByAStandingRow = property.exhaust(
	finite((source) => source.draw(element(scenarios))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			(scenario) =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						yield* dropRoles(clone.member, clone.name, root)
						yield* runScenario(scenario, checkoutRoot, clone.member, clone.name).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, root))
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "a write admission refuses every write of its principal, before its lock, unless the row it names stands"
		},
		box: "every write kind by an active, an inactive and an absent member, the admission's coming and going by migration, and each admission the compiler refuses",
		kept: [],
		kills: []
	}
)
