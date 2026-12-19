/**
 * End-to-end verification of constant-predicate row policies (`g.tuplesWhere` with column-equals-literal conjuncts,
 * boolean shorthand `r.active` / `g.not(r.archived)`, and combined claim + constant equalities) on stock PostgreSQL 19:
 *
 * - enum & boolean constant policies: compiled reads (including derived relations over a constant-bound base table),
 *   direct SQL as the read role, and `psqlLogin` (`ReaderBarrierView` with `security_barrier = true` + SRF) return
 *   only rows matching the constant predicate; a non-leakproof caller predicate on the barrier view never evaluates on
 *   hidden rows; and keyed lookups use B-tree index seeks;
 * - constant-keyed writes (`insert`, `update`, `delete`) succeed within the constant predicate while direct SQL as
 *   the writer role is refused by PostgreSQL RLS (`42501` on `WITH CHECK`, 0 rows on hidden `USING`);
 * - combined claim + constant policies (`owner = Session.sub AND stage = open`) enforce both conjuncts on compiled
 *   reads/writes and direct SQL;
 * - compile-time refusals catch every policy breach before SQL runs: missing/wrong constant filter on reads (`GZ0701`),
 *   raising selection qual over hidden rows (`GZ0090`), unpinned/wrong constant on writes (`GZ0704`), non-key constant
 *   column write (`GZ0707` existence channel), bare boolean literals `true`/`false` and contradictory constants
 *   (`GZ0090 PolicyOutsideClaimEqualities`), and `psqlLogin` serving a combined claim+constant policy (`GZ0715`).
 *
 * Oracle: Access.Views (`ConstBound` / `ClaimBound`), Access.Terms (`constFactsOf`, `statesConstBinding`,
 * `finishReading`), Access.ReadWrite (`newRowPinsWith` / `keyPinsWith`), Access.ErrorChannel (`inView`),
 * Ddl.Access (`rowsCondition`), Ddl.Reader (`constFilterSqls`), and stock PostgreSQL 19 execution.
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
 * @evidence the empty template of test/pg/cli/access.test.ts, built under the same budget.
 * @scope one template build of an empty database on one member
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "const-row-policy",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "ConstPol"

const configText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["const-pol.schema.ts"],
	planAdvice: "on",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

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

/** Runs `sql` and returns its SQLSTATE ("ok" on success), rows, and rowCount. */
const attempt = (c: Pg.Client, sql: string) =>
	Effect.promise(() =>
		c.query({ text: sql, rowMode: "array" }).then(
			(r) => ({
				state: "ok",
				rows: Arr.map(r.rows, (row: ReadonlyArray<unknown>) => Arr.join(Arr.map(row, String), "|")),
				rowCount: r.rowCount ?? 0
			}),
			(e: unknown) => ({
				state: typeof e === "object" && e !== null && "code" in e ? String(e.code) : "unknown",
				rows: new Array<string>(),
				rowCount: 0
			})
		)
	)

/** Runs `sql` as `role` with optional `claims` inside a rolled-back transaction. */
const asRole = (
	c: Pg.Client,
	role: string,
	claims: { readonly side: "r" | "w"; readonly json: string } | { readonly side: "none" },
	sql: string
) =>
	Effect.gen(function* () {
		yield* query(c, "BEGIN")
		yield* query(c, `SET LOCAL ROLE "${role}"`)
		if (claims.side === "r") {
			yield* query(c, `SELECT set_config('grizzle_r.claims', '${claims.json}', true)`)
		} else if (claims.side === "w") {
			yield* query(c, `SELECT set_config('grizzle_w.claims', '${claims.json}', true)`)
		}
		const answered = yield* attempt(c, sql)
		yield* Effect.promise(() => c.query("ROLLBACK"))
		return answered
	})

const runCli = (
	checkoutRoot: string,
	dir: string,
	argv: ReadonlyArray<string>,
	member: PgMember,
	database: string
) =>
	Effect.gen(function* () {
		const ran = yield* grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
		assert.equal(ran.status, 0, `grizzle ${Arr.join(argv, " ")}: ${Arr.join(ran.lines, "; ")}`)
		return ran
	})

/** Installs `schemaText` into a fresh temp directory and runs migrate new, generate, and migrate. */
const installSchema = (
	checkoutRoot: string,
	member: PgMember,
	database: string,
	schemaText: string
) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-constpol-" })
		yield* fs.writeFileString(`${dir}/const-pol.schema.ts`, schemaText)
		yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)
		yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
		yield* runCli(
			checkoutRoot,
			dir,
			["migrate", "new", "grizzle.config.ts", "init"],
			member,
			database
		)
		yield* runCli(checkoutRoot, dir, ["generate", "grizzle.config.ts"], member, database)
		yield* runCli(
			checkoutRoot,
			dir,
			["migrate", "grizzle.config.ts", "--lock-wait", "5"],
			member,
			database
		)
		return dir
	})

/** Checks that `schemaText` is refused at `generate` with `code` (and optional `detail`). */
const expectCompileRefusal = (
	checkoutRoot: string,
	member: PgMember,
	database: string,
	label: string,
	schemaText: string,
	code: string,
	detail: string
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-constpol-ref-" })
			yield* fs.writeFileString(`${dir}/const-pol.schema.ts`, schemaText)
			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			const ran = yield* grizzle(
				checkoutRoot,
				dir,
				["generate", "grizzle.config.ts"],
				member,
				database,
				asSuperuser
			)
			const output = Arr.join(ran.lines, "\n")
			assert.notEqual(ran.status, 0, `${label}: expected compile refusal ${code}, got exit 0`)
			assert.ok(
				Str.includes(code)(output) && (detail === "" || Str.includes(detail)(output)),
				`${label}: expected ${code}${detail === "" ? "" : ` (${detail})`}, got:\n${output}`
			)
		})
	)

const mainSchema = `import * as g from "@bjornpagen/grizzle/schema"

export const Status = g.enumeration("Status", ["draft", "published", "archived"])
export const Channel = g.enumeration("Channel", ["internal", "public"])
export const Stage = g.enumeration("Stage", ["open", "locked"])
export const OwnerId = g.refinement("OwnerId", g.str.bytes(32))

export const Session = g.claims("Session", { sub: OwnerId }, g.fromToken)

export const Article = g.relation(
	"Article",
	{ id: g.int8, status: Status.one, title: g.str.bytes(120), score: g.int8 },
	(a) => [a.id]
)

export const PublishedArticle = g.derivedRelationKeyed(
	"PublishedArticle",
	(r) => {
		const { a } = r.vars({ a: Article })
		return r
			.atom(Article, { id: a.id, status: Status.value.published, title: a.title })
			.project({ id: a.id, title: a.title })
	},
	(p) => [p.id]
)

export const ChannelGroup = g.lockGroup(
	"ChannelGroup",
	{ channel: Channel.one, id: g.int8 },
	g.anyFirstInsert,
	g.keyed,
	g.kept
)

export const ChannelNote = g.mutable(
	ChannelGroup,
	"ChannelNote",
	{ channel: Channel.one, id: g.int8, body: g.str.bytes(200) },
	(n) => [n.channel, n.id]
)

export const FlagItem = g.relation(
	"FlagItem",
	{ active: g.bool, id: g.int8, label: g.str.bytes(80) },
	(f) => [f.active, f.id]
)

export const ScopedDraft = g.relation(
	"ScopedDraft",
	{ owner: OwnerId, stage: Stage.one, id: g.int8, text: g.str.bytes(200) },
	(d) => [d.owner, d.stage, d.id]
)

export const ConstPol = g.schema(
	"ConstPol",
	[Article, PublishedArticle, ChannelNote, FlagItem, ScopedDraft],
	[Session, ChannelGroup]
)

export const listPublished = g
	.query("listPublished", ConstPol)
	.rule((r) => {
		const { a } = r.vars({ a: Article })
		return r
			.atom(Article, { id: a.id, status: Status.value.published, title: a.title, score: a.score })
			.project({ id: a.id, title: a.title, score: a.score })
	})

export const getPublished = g
	.query("getPublished", ConstPol)
	.params({ id: g.int8 })
	.rule((r, p) => {
		const { a } = r.vars({ a: Article })
		return r
			.atom(Article, { id: p.id, status: Status.value.published, title: a.title })
			.project({ id: p.id, title: a.title })
	})

export const publishedTitles = g
	.query("publishedTitles", ConstPol)
	.rule((r) => {
		const { p } = r.vars({ p: PublishedArticle })
		return r.atom(PublishedArticle, { id: p.id, title: p.title }).project({ id: p.id, title: p.title })
	})

export const readPublicNotes = g
	.query("readPublicNotes", ConstPol)
	.rule((r) => {
		const { n } = r.vars({ n: ChannelNote })
		return r
			.atom(ChannelNote, { channel: Channel.value.public, id: n.id, body: n.body })
			.project({ id: n.id, body: n.body })
	})

export const insertPublicNote = g.updateProgram(
	"insertPublicNote",
	ConstPol,
	g.call,
	g
		.transition(ConstPol)
		.params({ id: g.int8, body: g.str.bytes(200) })
		.changes((u, p) => [
			u.insert(ChannelNote, (r) => r.project({ channel: Channel.value.public, id: p.id, body: p.body }))
		]),
	[],
	[],
	() => []
)

export const publicNoteEdit = g
	.query("publicNoteEdit", ConstPol)
	.params({ id: g.int8, body: g.str.bytes(200) })
	.rule((r, p) =>
		r
			.atom(ChannelNote, { channel: Channel.value.public, id: p.id })
			.project({ channel: Channel.value.public, id: p.id, body: p.body })
	)

export const updatePublicNote = g.updateProgram(
	"updatePublicNote",
	ConstPol,
	g.call,
	g
		.transition(ConstPol)
		.params({ notes: g.tuplesOf(ChannelNote) })
		.changes((u, p) => [u.update(ChannelNote, p.notes)])
		.bind({ notes: publicNoteEdit }),
	[],
	[],
	() => []
)

export const deletePublicNote = g.updateProgram(
	"deletePublicNote",
	ConstPol,
	g.call,
	g
		.transition(ConstPol)
		.params({ id: g.int8 })
		.changes((u, p) => [
			u.delete(ChannelNote, (r) => r.project({ channel: Channel.value.public, id: p.id }))
		]),
	[],
	[],
	() => []
)

export const readActiveItems = g
	.query("readActiveItems", ConstPol)
	.scans(FlagItem)
	.rule((r) => {
		const { f } = r.vars({ f: FlagItem })
		return r
			.atom(FlagItem, { active: f.active, id: f.id, label: f.label })
			.select(f.active)
			.project({ id: f.id, label: f.label })
	})

export const insertActiveItem = g.updateProgram(
	"insertActiveItem",
	ConstPol,
	g.call,
	g
		.transition(ConstPol)
		.params({ id: g.int8, label: g.str.bytes(80) })
		.changes((u, p) => [
			u.insert(FlagItem, (r) => r.project({ active: g.bool.of(true), id: p.id, label: p.label }))
		]),
	[],
	[],
	() => []
)

export const myOpenDrafts = g
	.query("myOpenDrafts", ConstPol)
	.rule((r) => {
		const { d } = r.vars({ d: ScopedDraft })
		return r
			.atom(ScopedDraft, { owner: Session.claim.sub, stage: Stage.value.open, id: d.id, text: d.text })
			.project({ id: d.id, text: d.text })
	})

export const saveMyOpenDraft = g.updateProgram(
	"saveMyOpenDraft",
	ConstPol,
	g.call,
	g
		.transition(ConstPol)
		.params({ id: g.int8, text: g.str.bytes(200) })
		.changes((u, p) => [
			u.insert(ScopedDraft, (r) =>
				r.project({ owner: Session.claim.sub, stage: Stage.value.open, id: p.id, text: p.text })
			)
		]),
	[],
	[],
	() => []
)

export const publicReader = g.principal(
	"publicReader",
	ConstPol,
	[],
	[listPublished, getPublished, publishedTitles],
	[],
	[],
	[],
	[g.policy(Article, g.tuplesWhere((a) => g.eq(a.status, Status.value.published)))],
	[],
	[]
)

export const publicWriter = g.principal(
	"publicWriter",
	ConstPol,
	[],
	[readPublicNotes, readActiveItems],
	[insertPublicNote, updatePublicNote, deletePublicNote, insertActiveItem],
	[],
	[],
	[
		g.policy(ChannelNote, g.tuplesWhere((n) => g.eq(n.channel, Channel.value.public))),
		g.policy(FlagItem, g.tuplesWhere((f) => f.active))
	],
	[],
	[]
)

export const student = g.principal(
	"student",
	ConstPol,
	[Session],
	[myOpenDrafts],
	[saveMyOpenDraft],
	[],
	[],
	[
		g.policy(
			ScopedDraft,
			g.tuplesWhere((d) => g.and(g.eq(d.owner, Session.claim.sub), g.eq(d.stage, Stage.value.open)))
		)
	],
	[],
	[]
)

export const app = g.loginRole("app", ConstPol, [publicReader, publicWriter, student], 6, 5_000)
export const publicSql = g.psqlLogin("public_sql", ConstPol, [publicReader], 2, 5_000)
`

const refusalBase = `import * as g from "@bjornpagen/grizzle/schema"
export const Status = g.enumeration("Status", ["draft", "published"])
export const OwnerId = g.refinement("OwnerId", g.str.bytes(32))
export const Session = g.claims("Session", { sub: OwnerId }, g.fromToken)
export const Article = g.relation("Article", { id: g.int8, status: Status.one, score: g.int8 }, (a) => [a.id])
export const KeyedArticle = g.relation("KeyedArticle", { status: Status.one, id: g.int8, score: g.int8 }, (a) => [a.status, a.id])
export const ScopedArticle = g.relation("ScopedArticle", { owner: OwnerId, status: Status.one, id: g.int8 }, (a) => [a.owner, a.status, a.id])
export const ConstPol = g.schema("ConstPol", [Article, KeyedArticle, ScopedArticle], [Session])
`

const scenarios = [
	"enum-const-read-rls-and-psql",
	"const-keyed-writes-and-rls",
	"claim-and-const-combined",
	"compile-refusals"
] as const
type Scenario = (typeof scenarios)[number]

const runScenario = (
	scenario: Scenario,
	checkoutRoot: string,
	member: PgMember,
	database: string
) =>
	Effect.scoped(
		Effect.gen(function* () {
			if (scenario === "compile-refusals") {
				yield* expectCompileRefusal(
					checkoutRoot,
					member,
					database,
					"unfiltered read of ConstBound relation",
					`${refusalBase}
export const allArticles = g.query("allArticles", ConstPol).scans(Article).rule((r) => {
	const { a } = r.vars({ a: Article })
	return r.atom(Article, { id: a.id }).project({ id: a.id })
})
export const reader = g.principal("reader", ConstPol, [], [allArticles], [], [], [], [g.policy(Article, g.tuplesWhere((a) => g.eq(a.status, Status.value.published)))], [], [])
export const app = g.loginRole("app", ConstPol, [reader], 2, 2_000)
`,
					"GZ0701",
					"status = 'published'"
				)

				yield* expectCompileRefusal(
					checkoutRoot,
					member,
					database,
					"wrong constant on read",
					`${refusalBase}
export const draftArticles = g.query("draftArticles", ConstPol).scans(Article).rule((r) => {
	const { a } = r.vars({ a: Article })
	return r.atom(Article, { id: a.id, status: Status.value.draft }).project({ id: a.id })
})
export const reader = g.principal("reader", ConstPol, [], [draftArticles], [], [], [], [g.policy(Article, g.tuplesWhere((a) => g.eq(a.status, Status.value.published)))], [], [])
export const app = g.loginRole("app", ConstPol, [reader], 2, 2_000)
`,
					"GZ0701",
					"status = 'published'"
				)

				yield* expectCompileRefusal(
					checkoutRoot,
					member,
					database,
					"raising qual on ConstBound relation",
					`${refusalBase}
export const risky = g.query("risky", ConstPol).scans(Article).rule((r) => {
	const { a } = r.vars({ a: Article })
	return r
		.atom(Article, { id: a.id, status: Status.value.published, score: a.score })
		.select(g.gt(g.div(g.int8.of(10n), a.score), g.int8.of(0n)))
		.project({ id: a.id })
})
export const reader = g.principal("reader", ConstPol, [], [risky], [], [], [], [g.policy(Article, g.tuplesWhere((a) => g.eq(a.status, Status.value.published)))], [], [])
export const app = g.loginRole("app", ConstPol, [reader], 2, 2_000)
`,
					"GZ0090",
					"raise"
				)

				yield* expectCompileRefusal(
					checkoutRoot,
					member,
					database,
					"insert with wrong constant",
					`${refusalBase}
export const insertDraft = g.updateProgram("insertDraft", ConstPol, g.call,
	g.transition(ConstPol).params({ id: g.int8 }).changes((u, p) => [
		u.insert(KeyedArticle, (r) => r.project({ status: Status.value.draft, id: p.id, score: g.int8.of(1n) }))
	]), [], [], () => [])
export const writer = g.principal("writer", ConstPol, [], [], [insertDraft], [], [], [g.policy(KeyedArticle, g.tuplesWhere((a) => g.eq(a.status, Status.value.published)))], [], [])
export const app = g.loginRole("app", ConstPol, [writer], 2, 2_000)
`,
					"GZ0704",
					"status = 'published'"
				)

				yield* expectCompileRefusal(
					checkoutRoot,
					member,
					database,
					"insert when PK omits constant column (existence channel)",
					`${refusalBase}
export const insertPub = g.updateProgram("insertPub", ConstPol, g.call,
	g.transition(ConstPol).params({ id: g.int8 }).changes((u, p) => [
		u.insert(Article, (r) => r.project({ id: p.id, status: Status.value.published, score: g.int8.of(1n) }))
	]), [], [], () => [])
export const writer = g.principal("writer", ConstPol, [], [], [insertPub], [], [], [g.policy(Article, g.tuplesWhere((a) => g.eq(a.status, Status.value.published)))], [], [])
export const app = g.loginRole("app", ConstPol, [writer], 2, 2_000)
`,
					"GZ0707",
					"Article"
				)

				yield* expectCompileRefusal(
					checkoutRoot,
					member,
					database,
					"bare boolean literal true in tuplesWhere",
					`${refusalBase}
export const q = g.query("q", ConstPol).scans(Article).rule((r) => {
	const { a } = r.vars({ a: Article })
	return r.atom(Article, { id: a.id }).project({ id: a.id })
})
export const reader = g.principal("reader", ConstPol, [], [q], [], [], [], [g.policy(Article, g.tuplesWhere(() => g.bool.of(true)))], [], [])
export const app = g.loginRole("app", ConstPol, [reader], 2, 2_000)
`,
					"GZ0090",
					""
				)

				yield* expectCompileRefusal(
					checkoutRoot,
					member,
					database,
					"bare boolean literal false in tuplesWhere",
					`${refusalBase}
export const q = g.query("q", ConstPol).scans(Article).rule((r) => {
	const { a } = r.vars({ a: Article })
	return r.atom(Article, { id: a.id }).project({ id: a.id })
})
export const reader = g.principal("reader", ConstPol, [], [q], [], [], [], [g.policy(Article, g.tuplesWhere(() => g.bool.of(false)))], [], [])
export const app = g.loginRole("app", ConstPol, [reader], 2, 2_000)
`,
					"GZ0090",
					""
				)

				yield* expectCompileRefusal(
					checkoutRoot,
					member,
					database,
					"contradictory constant conjuncts in tuplesWhere",
					`${refusalBase}
export const q = g.query("q", ConstPol).scans(Article).rule((r) => {
	const { a } = r.vars({ a: Article })
	return r.atom(Article, { id: a.id }).project({ id: a.id })
})
export const reader = g.principal("reader", ConstPol, [], [q], [], [], [], [g.policy(Article, g.tuplesWhere((a) => g.and(g.eq(a.status, Status.value.published), g.eq(a.status, Status.value.draft))))], [], [])
export const app = g.loginRole("app", ConstPol, [reader], 2, 2_000)
`,
					"GZ0090",
					""
				)

				yield* expectCompileRefusal(
					checkoutRoot,
					member,
					database,
					"psqlLogin serving combined claim+constant policy",
					`${refusalBase}
export const q = g.query("q", ConstPol).rule((r) => {
	const { a } = r.vars({ a: ScopedArticle })
	return r.atom(ScopedArticle, { owner: Session.claim.sub, status: Status.value.published, id: a.id }).project({ id: a.id })
})
export const reader = g.principal("reader", ConstPol, [Session], [q], [], [], [], [g.policy(ScopedArticle, g.tuplesWhere((a) => g.and(g.eq(a.owner, Session.claim.sub), g.eq(a.status, Status.value.published))))], [], [])
export const app = g.loginRole("app", ConstPol, [reader], 2, 2_000)
export const sql = g.psqlLogin("bad_sql", ConstPol, [reader], 2, 2_000)
`,
					"GZ0715",
					"Session"
				)
				return
			}

			const dir = yield* installSchema(checkoutRoot, member, database, mainSchema)
			const admin = yield* client(member, database)

			switch (scenario) {
				case "enum-const-read-rls-and-psql": {
					yield* query(
						admin,
						`INSERT INTO "ConstPol"."Article" ("id", "status", "title", "score") VALUES
						 (1, 0::"ConstPol"."Status", 'Secret Draft', 0),
						 (2, 1::"ConstPol"."Status", 'Public One', 10),
						 (3, 1::"ConstPol"."Status", 'Public Two', 20),
						 (4, 2::"ConstPol"."Status", 'Old Archive', 0)`
					)

					const readProg = Arr.join(
						[
							`import { Effect } from "effect"`,
							`import * as G from "@bjornpagen/grizzle/run"`,
							`import * as T from "./const-pol.schema.g.js"`,
							`const run = (op) => Effect.runPromise(op.pipe(G.Deadline.within("20 seconds"), Effect.provide(G.NodeDb.layer({ login: T.app, deploymentId: "constpol", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } }))))`,
							`const p = G.principal(T.app.roles.publicReader, {})`,
							`const listed = await run(G.read(T.listPublished, {}, p))`,
							`const hit = await run(G.read(T.getPublished, { id: 2n }, p))`,
							`const hidden = await run(G.read(T.getPublished, { id: 1n }, p))`,
							`const derived = await run(G.read(T.publishedTitles, {}, p))`,
							`console.log(JSON.stringify({ listed, hit, hidden, derived }, (_, v) => typeof v === "bigint" ? String(v) : v))`
						],
						"\n"
					)
					const ran = yield* node(dir, readProg, [], member, database, asSuperuser)
					assert.equal(ran.status, 0, `compiled reads: ${Arr.join(ran.lines, "; ")}`)
					assert.deepEqual(
						printedJson(ran),
						jsonOf({
							listed: [
								{ id: "2", score: "10", title: "Public One" },
								{ id: "3", score: "20", title: "Public Two" }
							],
							hit: [{ id: "2", title: "Public One" }],
							hidden: [],
							derived: [
								{ id: "2", title: "Public One" },
								{ id: "3", title: "Public Two" }
							]
						}),
						"compiled reads and derived views over ConstBound see only published rows"
					)

					const directReader = yield* asRole(
						admin,
						`r__${root}__publicReader`,
						{ side: "none" },
						`SELECT "id", "title" FROM "ConstPol"."Article" ORDER BY "id"`
					)
					assert.deepEqual(
						directReader,
						{ state: "ok", rows: ["2|Public One", "3|Public Two"], rowCount: 2 },
						"direct SQL as read role sees only published rows under PG RLS"
					)

					const psqlView = yield* asRole(
						admin,
						`p__${root}__public_sql`,
						{ side: "none" },
						`SELECT "id", "title" FROM "__grizzle__ConstPol__read"."Article" WHERE 100 / "score" > 0 ORDER BY "id"`
					)
					assert.deepEqual(
						psqlView,
						{ state: "ok", rows: ["2|Public One", "3|Public Two"], rowCount: 2 },
						"psqlLogin security_barrier view filters hidden score=0 drafts before caller qual"
					)

					const psqlSrf = yield* asRole(
						admin,
						`p__${root}__public_sql`,
						{ side: "none" },
						`SELECT "id", "title" FROM "__grizzle__ConstPol__read"."publicReader__Article"() ORDER BY "id"`
					)
					assert.deepEqual(
						psqlSrf,
						{ state: "ok", rows: ["2|Public One", "3|Public Two"], rowCount: 2 },
						"psqlLogin SRF sees only published rows"
					)

					const plan = yield* asRole(
						admin,
						`r__${root}__publicReader`,
						{ side: "none" },
						`EXPLAIN (FORMAT TEXT) SELECT "id", "title" FROM "ConstPol"."Article" WHERE "id" = 2::int8 AND "status" = 1::"ConstPol"."Status"`
					)
					assert.equal(plan.state, "ok", "EXPLAIN as read role succeeds")
					assert.ok(
						Arr.some(plan.rows, (line) => Str.includes("Index Scan")(line)),
						`keyed read under constant RLS uses Index Scan: ${Arr.join(plan.rows, "; ")}`
					)
					return
				}

				case "const-keyed-writes-and-rls": {
					yield* query(
						admin,
						`INSERT INTO "ConstPol"."ChannelNote" ("channel", "id", "body") VALUES
						 (0::"ConstPol"."Channel", 1, 'Internal Secret'),
						 (1::"ConstPol"."Channel", 1, 'Initial Public')`
					)
					yield* query(
						admin,
						`INSERT INTO "ConstPol"."FlagItem" ("active", "id", "label") VALUES
						 (false, 1, 'Hidden Inactive'),
						 (true, 1, 'Visible Active')`
					)

					const writeProg = Arr.join(
						[
							`import { Effect } from "effect"`,
							`import * as G from "@bjornpagen/grizzle/run"`,
							`import * as T from "./const-pol.schema.g.js"`,
							`const run = (op) => Effect.runPromise(op.pipe(G.Deadline.within("20 seconds"), Effect.provide(G.NodeDb.layer({ login: T.app, deploymentId: "constpol", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } }))))`,
							`const p = G.principal(T.app.roles.publicWriter, {})`,
							`await run(G.write(T.insertPublicNote, { id: 2n, body: "Added Public" }, p))`,
							`await run(G.write(T.updatePublicNote, { id: 1n, body: "Updated Public" }, p))`,
							`await run(G.write(T.deletePublicNote, { id: 2n }, p))`,
							`await run(G.write(T.insertActiveItem, { id: 2n, label: "New Active" }, p))`,
							`const notes = await run(G.read(T.readPublicNotes, {}, p))`,
							`const items = await run(G.read(T.readActiveItems, {}, p))`,
							`console.log(JSON.stringify({ notes, items }, (_, v) => typeof v === "bigint" ? String(v) : v))`
						],
						"\n"
					)
					const ran = yield* node(dir, writeProg, [], member, database, asSuperuser)
					assert.equal(ran.status, 0, `compiled writes: ${Arr.join(ran.lines, "; ")}`)
					assert.deepEqual(
						printedJson(ran),
						jsonOf({
							notes: [{ body: "Updated Public", id: "1" }],
							items: [
								{ id: "1", label: "Visible Active" },
								{ id: "2", label: "New Active" }
							]
						}),
						"compiled insert/update/delete under ConstBound and boolean shorthand succeed within policy"
					)

					const hiddenUntouched = yield* query(
						admin,
						`SELECT "channel"::int2, "id", "body" FROM "ConstPol"."ChannelNote" ORDER BY 1, 2`
					)
					assert.deepEqual(
						hiddenUntouched,
						["0|1|Internal Secret", "1|1|Updated Public"],
						"hidden internal row stays untouched"
					)

					const writerRole = `w__${root}__publicWriter`
					const badInsertChannel = yield* asRole(
						admin,
						writerRole,
						{ side: "none" },
						`INSERT INTO "ConstPol"."ChannelNote" ("channel", "id", "body") VALUES (0::"ConstPol"."Channel", 9, 'Forge')`
					)
					assert.equal(
						badInsertChannel.state,
						"42501",
						"direct INSERT into hidden channel refused by RLS WITH CHECK"
					)

					const badUpdateHidden = yield* asRole(
						admin,
						writerRole,
						{ side: "none" },
						`UPDATE "ConstPol"."ChannelNote" SET "body" = 'Tampered' WHERE "channel" = 0::"ConstPol"."Channel" AND "id" = 1`
					)
					assert.deepEqual(
						badUpdateHidden,
						{ state: "ok", rows: [], rowCount: 0 },
						"direct UPDATE on hidden channel matches 0 rows under RLS USING"
					)

					const badDeleteHidden = yield* asRole(
						admin,
						writerRole,
						{ side: "none" },
						`DELETE FROM "ConstPol"."ChannelNote" WHERE "channel" = 0::"ConstPol"."Channel" AND "id" = 1`
					)
					assert.deepEqual(
						badDeleteHidden,
						{ state: "ok", rows: [], rowCount: 0 },
						"direct DELETE on hidden channel matches 0 rows under RLS USING"
					)

					const badInsertBool = yield* asRole(
						admin,
						writerRole,
						{ side: "none" },
						`INSERT INTO "ConstPol"."FlagItem" ("active", "id", "label") VALUES (false, 9, 'Forge Inactive')`
					)
					assert.equal(
						badInsertBool.state,
						"42501",
						"direct INSERT with active=false refused by boolean-shorthand RLS WITH CHECK"
					)
					return
				}

				case "claim-and-const-combined": {
					yield* query(
						admin,
						`INSERT INTO "ConstPol"."ScopedDraft" ("owner", "stage", "id", "text") VALUES
						 ('alice'::"ConstPol"."OwnerId", 0::"ConstPol"."Stage", 1, 'Alice Open'),
						 ('alice'::"ConstPol"."OwnerId", 1::"ConstPol"."Stage", 2, 'Alice Locked'),
						 ('bob'::"ConstPol"."OwnerId", 0::"ConstPol"."Stage", 1, 'Bob Open')`
					)

					const combinedProg = Arr.join(
						[
							`import { Effect } from "effect"`,
							`import * as G from "@bjornpagen/grizzle/run"`,
							`import * as T from "./const-pol.schema.g.js"`,
							`const run = (op) => Effect.runPromise(op.pipe(G.Deadline.within("20 seconds"), Effect.provide(G.NodeDb.layer({ login: T.app, deploymentId: "constpol", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } }))))`,
							`const alice = G.principal(T.app.roles.student, { Session__sub: "alice" })`,
							`await run(G.write(T.saveMyOpenDraft, { id: 3n, text: "Alice Added" }, alice))`,
							`const drafts = await run(G.read(T.myOpenDrafts, {}, alice))`,
							`console.log(JSON.stringify({ drafts }, (_, v) => typeof v === "bigint" ? String(v) : v))`
						],
						"\n"
					)
					const ran = yield* node(dir, combinedProg, [], member, database, asSuperuser)
					assert.equal(ran.status, 0, `combined claim+const: ${Arr.join(ran.lines, "; ")}`)
					assert.deepEqual(
						printedJson(ran),
						jsonOf({
							drafts: [
								{ id: "1", text: "Alice Open" },
								{ id: "3", text: "Alice Added" }
							]
						}),
						"combined claim+const policy sees and writes only alice's open rows"
					)

					const aliceClaims = { side: "w" as const, json: '{"Session__sub":"alice"}' }
					const badStage = yield* asRole(
						admin,
						`w__${root}__student`,
						aliceClaims,
						`INSERT INTO "ConstPol"."ScopedDraft" ("owner", "stage", "id", "text") VALUES ('alice'::"ConstPol"."OwnerId", 1::"ConstPol"."Stage", 9, 'Forge Locked')`
					)
					assert.equal(
						badStage.state,
						"42501",
						"direct INSERT with wrong stage under claim+const policy refused 42501"
					)

					const badOwner = yield* asRole(
						admin,
						`w__${root}__student`,
						aliceClaims,
						`INSERT INTO "ConstPol"."ScopedDraft" ("owner", "stage", "id", "text") VALUES ('bob'::"ConstPol"."OwnerId", 0::"ConstPol"."Stage", 9, 'Forge Bob')`
					)
					assert.equal(
						badOwner.state,
						"42501",
						"direct INSERT with wrong owner under claim+const policy refused 42501"
					)
					return
				}
			}
		})
	)

export const constantPredicateRowPoliciesHoldOnPg19 = property.exhaust(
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
			name: "constant-predicate row policies enforce reads, keyed writes, error channels, psql barrier views, and PG19 RLS"
		},
		box: "enum constant reads+RLS+psql barrier view, keyed writes+boolean shorthand, claim+const combined, and compile-time refusals",
		kept: [],
		kills: []
	}
)
