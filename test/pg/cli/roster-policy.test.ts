/**
 * End-to-end verification of roster-backed row security (`RosterBound` via `PolicyReaderRole`
 * `SECURITY DEFINER STABLE` InitPlan + compile-time non-escalation check) on stock PostgreSQL 19:
 *
 * - runtime enforcement & zero-SELECT-grant isolation: an active member reads and writes governed rows
 *   (including combined roster + claim/constant policies and a stored derived relation over a roster-gated
 *   base table); deactivating (`active = false`) or removing the member in `Member` via `operator` denies
 *   the very next statement (0 rows read, `42501` on `INSERT`/`PUT` `WITH CHECK`, 0 rows on `UPDATE`/`DELETE`),
 *   and re-activating restores access immediately; `r__` and `w__` hold ZERO `SELECT` privilege on `Member`
 *   (table-level and column-level `has_*_privilege` = false, direct `SELECT` fails `42501`), while
 *   `<root>__policy_reader` holds only column `SELECT` on the bound columns of `Member`;
 * - scale & plan budget on live PG 19 (50,000 `Doc` x 50,000 `Member`): `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)`
 *   as `r__` proves the `PolicyReaderRole` helper runs as an uncorrelated `InitPlan` with `Actual Loops = 1`
 *   (never per row), `pg_stat_user_tables` on `Member` records `seq_scan` delta = 0 and `idx_scan` delta = 1,
 *   and the `InitPlan` hits at most `rosterProbeBufferBudget` shared buffers (O(log |R|) primary-key seek);
 * - online migration lifecycle (`migrate new` + `migrate`): transitions `allTuples` -> `RosterBound` ->
 *   altered `RosterBound` (adding a constant filter column) -> `allTuples` (`--contract`), applying every
 *   migration live to PostgreSQL 19 and verifying clean `PolicyReaderRole` creation, `ALTER POLICY`, and cleanup;
 * - gate-only `RosterBound` raising-term and order adversarial proof on live PG 19: a gate-only `RosterBound`
 *   table (`Notice`) with raising filters (`g.add`, `g.div`, narrowing `g.cast`, checked refinement `g.cast`),
 *   raising projections, `ORDER BY ... LIMIT 1` over an unorderable `g.sum` column, and an inner join against an
 *   `EveryRow` table (`PublicTag`) compiles cleanly; with poison rows inserted (`2147483647 + 1` -> `22003`,
 *   `10 / 0` -> `22012`, `3000000000::int4` -> `22003`, `-5::PosInt` -> `23514`, `'not-an-int'::int4` -> `22P02`),
 *   deactivated and absent members observe 0 rows and ZERO PostgreSQL errors (proving PG 19 evaluates RLS
 *   `USING ((SELECT pr__()))` at `security_level = 0` strictly before any `security_level >= 1` non-leakproof
 *   expression, join, `ORDER BY` or `LIMIT`), while an active member observes all rows identically to `EveryRow`;
 * - compile-time refusals: partial-PK, non-PK, correlated, antijoin, disjunction, float, and derived-relation
 *   semijoins (`GZ0090`), missing `hiddenReads` (`GZ0718`), compile-time non-escalation when a roster-bound
 *   principal writes its own roster relation (`GZ0720`), `psqlLogin` serving a roster-bound policy (`GZ0715`),
 *   un-gated table referencing a roster-gated parent (`GZ0707`), and combined `RosterBound` + row-level
 *   `ClaimBound` / `ConstBound` policies with raising selection quals or undecided `g.sum` orders (`GZ0090`);
 * - gated parent inclusion: a read of a roster-gated parent semijoined to a child included in it keeps the
 *   parent (the inclusion never rewrites the read onto the child alone), so it answers the child's rows with the
 *   gate open and no row to an inactive or absent member;
 * - claim-bound grouped read ordering: a grouped read over a claim-bound relation ordered by its grouping key
 *   (default result order, explicit `.orderBy(groupKey).take(n)`, and PK-keyed aggregation rewritten post-Opt
 *   by `keyedAggregation`) is admitted and returns exact per-owner grouped rows on live PG 19, while ordering
 *   only by an aggregate or a partial grouping key stays refused `GZ0090` (`UndecidedOrderOverHiddenRow`).
 *
 * Oracle: Access.Views (`RosterBound`, `RosterGate`, `rosterGovernedBy`), Access.ReadWrite (`noRosterEscalation`),
 * Access.ErrorChannel (`gatesCovered`), Ddl.Access (`buildRosterGate`, `PolicyReaderRole`), Ddl.Reader (`GZ0715`),
 * Migrate.Draft (`policyAltered`), Opt.Inclusion (`admittedByViews`), and stock PostgreSQL 19 execution.
 */

import {
	isArray,
	isNumber,
	isObject,
	itemsOf,
	member as memberAt,
	parseJson,
	type Json
} from "@bjornpagen/grizzle-oracle/json"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, String as Str } from "effect"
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
 * @evidence the empty template of test/pg/cli/const-row-policy.test.ts, built under the same budget.
 * @scope one template build of an empty database on one member
 */
const templateBudgetMillis = 30_000

/**
 * Number of rows inserted into both `Doc` and `Member` for the scale and plan-budget test.
 *
 * @limitKind derived
 * @owner test/pg/cli/roster-policy.test.ts (scale & InitPlan budget)
 * @unit rows
 * @scope one synthetic benchmark table pair (`Doc`, `Member`) in the scale scenario
 * @derivation 50,000 rows forces a 3-level B-tree on `Member__pkey` (~340 heap pages) so an accidental Seq Scan
 *   or per-row evaluation multiplies buffer hits by >10,000x while inserting via generate_series in <1s.
 */
const scaleRowCount = 50_000

/**
 * Upper bound on shared buffer hits for the `InitPlan` primary-key probe of `Member` at `scaleRowCount` rows.
 *
 * @limitKind derived
 * @owner test/pg/cli/roster-policy.test.ts (O(log |R|) InitPlan buffer bound)
 * @unit 8 KiB shared buffers
 * @scope one warmed `InitPlan` execution of `pr__*()` over a 50,000-row B-tree primary key
 * @derivation B-tree height ceil(log_200(50000)) + 1 root/meta = 3 index pages + 1 heap page = 4 hits;
 *   8 gives 2x headroom for page splits while staying >40x below a full scan (~340 pages) and >25,000x below per-row.
 */
const rosterProbeBufferBudget = 8

const empty = Template.database({
	declaredIn: import.meta,
	name: "roster-policy",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "RosterPol"

const configText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["roster-pol.schema.ts"],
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

/** Runs `sql` as `role` with optional claims inside a rolled-back transaction. */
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
		const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-rosterpol-" })
		yield* fs.writeFileString(`${dir}/roster-pol.schema.ts`, schemaText)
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

/** Asserts that `grizzle generate` fails on `schemaText` with refusal `code` and optional substring `detail`. */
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
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-rosterpol-refuse-" })
			yield* fs.writeFileString(`${dir}/roster-pol.schema.ts`, schemaText)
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
			const joined = Arr.join(ran.lines, "\n")
			assert.notEqual(ran.status, 0, `${label}: expected refusal ${code}, got exit 0`)
			assert.ok(
				Str.includes(code)(joined) && (detail === "" || Str.includes(detail)(joined)),
				`${label}: expected ${code}${detail === "" ? "" : ` mentioning ${detail}`}, got:\n${joined}`
			)
		})
	)

/** Reads a JSON string value, or none. */
const asString = (v: Json): Option.Option<string> =>
	typeof v === "string" ? Option.some(v) : Option.none()

/** Reads a JSON number value, or none. */
const asNum = (v: Json): Option.Option<number> =>
	isNumber(v) ? Option.some(Number(v.text)) : Option.none()

/** Finds all `InitPlan` nodes anywhere inside an `EXPLAIN (FORMAT JSON)` plan tree. */
const initPlansOf = (
	planNode: Json
): ReadonlyArray<{
	readonly subplanName: Option.Option<string>
	readonly actualLoops: Option.Option<number>
	readonly sharedHitBlocks: Option.Option<number>
}> => {
	if (!isObject(planNode)) {
		return []
	}
	const rel = memberAt(planNode, "Parent Relationship").pipe(Option.flatMap(asString))
	const own =
		Option.isSome(rel) && rel.value === "InitPlan"
			? [
					{
						subplanName: memberAt(planNode, "Subplan Name").pipe(Option.flatMap(asString)),
						actualLoops: memberAt(planNode, "Actual Loops").pipe(Option.flatMap(asNum)),
						sharedHitBlocks: memberAt(planNode, "Shared Hit Blocks").pipe(Option.flatMap(asNum))
					}
				]
			: []
	const kids = Option.match(memberAt(planNode, "Plans"), {
		onNone: () => new Array<Json>(),
		onSome: itemsOf
	})
	return Arr.appendAll(own, Arr.flatMap(kids, initPlansOf))
}

/** Parses `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` text and extracts its root `Plan` node. */
const explainRootPlan = (explainText: string): Json => {
	const parsed = parseJson(explainText)
	assert.ok(Option.isSome(parsed), `valid EXPLAIN JSON: ${Str.slice(0, 200)(explainText)}`)
	const items = Option.match(parsed, {
		onNone: () => new Array<Json>(),
		onSome: (v) => (isArray(v) ? v.items : [])
	})
	assert.ok(items.length > 0, "EXPLAIN JSON has top array entry")
	const rootPlan = Arr.head(items).pipe(Option.flatMap((first) => memberAt(first, "Plan")))
	assert.ok(Option.isSome(rootPlan), "EXPLAIN JSON entry has Plan object")
	return Option.getOrElse(rootPlan, () => false)
}

const mainSchema = `import * as g from "@bjornpagen/grizzle/schema"

const Email = g.refinement("Email", g.str.bytes(254))
const DocId = g.refinement("DocId", g.str.matching(g.regex("^d_[0-9a-z_]{1,32}$")))
const Members = g.lockGroup("Members", { email: Email }, g.anyFirstInsert, g.keyed, g.kept)
const Docs = g.lockGroup("Docs", { id: DocId }, g.anyFirstInsert, g.keyed, g.kept)

const Member = g.mutable(Members, "Member", { email: Email, active: g.bool }, (r) => [r.email])
const Doc = g.mutable(Docs, "Doc", { id: DocId, title: g.str.bytes(200) }, (r) => [r.id])
const OwnerNote = g.relation(
	"OwnerNote",
	{ owner: Email, published: g.bool, id: DocId, body: g.str.bytes(200) },
	(r) => [r.owner, r.published, r.id]
)
const DocTitle = g.derivedRelationKeyed(
	"DocTitle",
	(r) => {
		const { d } = r.vars({ d: Doc })
		return r.atom(Doc, { id: d.id, title: d.title }).project({ id: d.id, title: d.title })
	},
	(r) => [r.id]
)

const Session = g.claims("Session", { email: Email }, g.fromToken)

export const RosterPol = g.schema("RosterPol", [Member, Doc, OwnerNote, DocTitle], [Session, Members, Docs])

export const listDocs = g
	.query("listDocs", RosterPol)
	.scans(Doc)
	.params({})
	.rule((r) => {
		const { d } = r.vars({ d: Doc })
		return r.atom(Doc, { id: d.id, title: d.title }).project({ id: d.id, title: d.title })
	})

export const getDoc = g
	.query("getDoc", RosterPol)
	.params({ id: DocId })
	.rule((r, p) => {
		const { d } = r.vars({ d: Doc })
		return r.atom(Doc, { id: p.id, title: d.title }).project({ id: p.id, title: d.title })
	})

export const listDocTitles = g
	.query("listDocTitles", RosterPol)
	.scans(Doc)
	.params({})
	.rule((r) => {
		const { dt } = r.vars({ dt: DocTitle })
		return r.atom(DocTitle, { id: dt.id, title: dt.title }).project({ id: dt.id, title: dt.title })
	})

export const myPublishedNotes = g
	.query("myPublishedNotes", RosterPol)
	.params({})
	.rule((r) => {
		const { n } = r.vars({ n: OwnerNote })
		return r
			.atom(OwnerNote, { owner: Session.claim.email, published: g.bool.of(true), id: n.id, body: n.body })
			.project({ id: n.id, body: n.body })
	})

export const addDoc = g.updateProgram(
	"addDoc",
	RosterPol,
	g.call,
	g
		.transition(RosterPol)
		.params({ id: DocId, title: g.str.bytes(200) })
		.changes((u, p) => [u.insert(Doc, (r) => r.project({ id: p.id, title: p.title }))]),
	[],
	[],
	() => []
)

export const docEdit = g
	.query("docEdit", RosterPol)
	.params({ id: DocId, title: g.str.bytes(200) })
	.rule((r, p) => r.atom(Doc, { id: p.id }).project({ id: p.id, title: p.title }))

export const updateDoc = g.updateProgram(
	"updateDoc",
	RosterPol,
	g.call,
	g
		.transition(RosterPol)
		.params({ docs: g.tuplesOf(Doc) })
		.changes((u, p) => [u.update(Doc, p.docs)])
		.bind({ docs: docEdit }),
	[],
	[],
	() => []
)

export const deleteDoc = g.updateProgram(
	"deleteDoc",
	RosterPol,
	g.call,
	g
		.transition(RosterPol)
		.params({ id: DocId })
		.changes((u, p) => [u.delete(Doc, (r) => r.project({ id: p.id }))]),
	[],
	[],
	() => []
)

export const addMyPublishedNote = g.updateProgram(
	"addMyPublishedNote",
	RosterPol,
	g.call,
	g
		.transition(RosterPol)
		.params({ id: DocId, body: g.str.bytes(200) })
		.changes((u, p) => [
			u.insert(OwnerNote, (r) =>
				r.project({
					owner: Session.claim.email,
					published: g.bool.of(true),
					id: p.id,
					body: p.body
				})
			)
		]),
	[],
	[],
	() => []
)

export const putMember = g.updateProgram(
	"putMember",
	RosterPol,
	g.call,
	g
		.transition(RosterPol)
		.params({ email: Email, active: g.bool })
		.changes((u, p) => [u.put(Member, (r) => r.project({ email: p.email, active: p.active }))]),
	[],
	[],
	() => []
)

export const member = g.principal(
	"member",
	RosterPol,
	[Session],
	[listDocs, getDoc, listDocTitles, myPublishedNotes],
	[addDoc, updateDoc, deleteDoc, addMyPublishedNote],
	[],
	[Member],
	[
		g.policy(
			Doc,
			g.tuplesWhere((_t, j) => j.semijoin(Member, { email: Session.claim.email, active: true }))
		),
		g.policy(
			OwnerNote,
			g.tuplesWhere((t, j) =>
				g.and(
					g.and(g.eq(t.owner, Session.claim.email), t.published),
					j.semijoin(Member, { email: Session.claim.email, active: true })
				)
			)
		)
	],
	[],
	[]
)

export const operator = g.principal(
	"operator",
	RosterPol,
	[],
	[],
	[putMember],
	[],
	[],
	[g.policy(Member, g.allTuples)],
	[],
	[]
)

export const app = g.loginRole("app", RosterPol, [member, operator], 6, 10_000)
`

const refusalBase = `import * as g from "@bjornpagen/grizzle/schema"
const Email = g.refinement("Email", g.str.bytes(254))
const OrgId = g.refinement("OrgId", g.str.bytes(64))
const DocId = g.refinement("DocId", g.str.matching(g.regex("^d_[0-9a-z_]{1,32}$")))
const NoticeTag = g.unorderedEnumeration("NoticeTag", ["created", "noted"])
const NoticeEvent = g.sum(
	"NoticeEvent",
	NoticeTag,
	{ created: {}, noted: { note: g.str.bytes(100) } },
	{ created: g.noCheck, noted: g.noCheck }
)
const Members = g.lockGroup("Members", { email: Email }, g.anyFirstInsert, g.keyed, g.kept)
const Member = g.mutable(Members, "Member", { email: Email, active: g.bool }, (r) => [r.email])
const OrgMember = g.relation("OrgMember", { org: OrgId, email: Email, active: g.bool }, (r) => [r.org, r.email])
const FloatRoster = g.relation("FloatRoster", { email: Email, score: g.float8 }, (r) => [r.email])
const ActiveMember = g.derivedRelationKeyed(
	"ActiveMember",
	(r) => {
		const { m } = r.vars({ m: Member })
		return r.atom(Member, { email: m.email, active: g.bool.of(true) }).project({ email: m.email })
	},
	(r) => [r.email]
)
const Doc = g.relation("Doc", { id: DocId, title: g.str.bytes(200), score: g.int8 }, (r) => [r.id])
const ScopedNotice = g.relation(
	"ScopedNotice",
	{ id: DocId, owner: Email, published: g.bool, score: g.int8, event: NoticeEvent },
	(r) => [r.id]
)
const Note = g.relation("Note", { id: DocId, docId: DocId }, (r) => [r.id])
const Session = g.claims("Session", { email: Email, score: g.float8 }, g.fromToken)
`

const gatedParentSchema = `import * as g from "@bjornpagen/grizzle/schema"

const Email = g.refinement("Email", g.str.bytes(254))
const Member = g.relation("Member", { email: Email, active: g.bool }, (r) => [r.email])
const Entry = g.relation("Entry", { identifier: g.int8, kind: g.int8 }, (e) => [e.identifier])
const EntryOwner = g.relation(
	"EntryOwner",
	{ identifier: g.int8, kind: g.int8, owner: g.int8 },
	(o) => [o.identifier]
)
const entryOfItsKind = g.key("entryOfItsKind", g.hidden, g.on(Entry, (e) => [e.identifier, e.kind]))
const ownedEntryOfItsKind = g.inclusion(
	"ownedEntryOfItsKind",
	g.hidden,
	g.on(EntryOwner, (o) => [o.identifier, o.kind]),
	g.on(Entry, (e) => [e.identifier, e.kind])
)
const Session = g.claims("Session", { email: Email }, g.fromToken)

export const RosterPol = g.schema(
	"RosterPol",
	[Member, Entry, EntryOwner],
	[entryOfItsKind, ownedEntryOfItsKind, Session]
)

export const visible = g
	.query("visible", RosterPol)
	.params({ kind: g.int8, owner: g.int8 })
	.rule((r, p) => {
		const { e } = r.vars({ e: Entry })
		return r
			.atom(Entry, { identifier: e.identifier, kind: p.kind })
			.select(r.semijoin(EntryOwner, { identifier: e.identifier, owner: p.owner }))
			.project({ identifier: e.identifier })
	})

export const member = g.principal(
	"member",
	RosterPol,
	[Session],
	[visible],
	[],
	[],
	[Member],
	[
		g.policy(
			Entry,
			g.tuplesWhere((_t, j) => j.semijoin(Member, { email: Session.claim.email, active: true }))
		),
		g.policy(EntryOwner, g.allTuples)
	],
	[],
	[]
)

export const app = g.loginRole("app", RosterPol, [member], 4, 10_000)
`

const adversarialSchema = `import * as g from "@bjornpagen/grizzle/schema"

const Email = g.refinement("Email", g.str.bytes(254))
const DocId = g.refinement("DocId", g.str.matching(g.regex("^d_[0-9a-z_]{1,32}$")))
export const PosInt = g.checkedRefinement("PosInt", g.int4, (v) => g.gt(v, 0n))
export const NoticeTag = g.unorderedEnumeration("NoticeTag", ["created", "noted"])
export const NoticeEvent = g.sum(
	"NoticeEvent",
	NoticeTag,
	{
		created: {},
		noted: { note: g.str.bytes(100) }
	},
	{
		created: g.noCheck,
		noted: g.noCheck
	}
)
const Members = g.lockGroup("Members", { email: Email }, g.anyFirstInsert, g.keyed, g.kept)
const Member = g.mutable(Members, "Member", { email: Email, active: g.bool }, (r) => [r.email])
const Notice = g.relation(
	"Notice",
	{
		id: DocId,
		a: g.int4,
		b: g.int4,
		big: g.int8,
		rawText: g.str.bytes(64),
		event: NoticeEvent
	},
	(r) => [r.id]
)
const PublicTag = g.relation(
	"PublicTag",
	{ id: DocId, label: g.str.bytes(64) },
	(r) => [r.id]
)

const Session = g.claims("Session", { email: Email }, g.fromToken)

export const RosterPol = g.schema("RosterPol", [Member, Notice, PublicTag], [Session, Members])

export const filterAdd = g
	.query("filterAdd", RosterPol)
	.scans(Notice)
	.params({})
	.rule((r) => {
		const { n } = r.vars({ n: Notice })
		return r
			.atom(Notice, { id: n.id, a: n.a, b: n.b })
			.select(g.gt(g.add(n.a, n.b), g.int4.of(0n)))
			.project({ id: n.id })
	})

export const filterDiv = g
	.query("filterDiv", RosterPol)
	.scans(Notice)
	.params({})
	.rule((r) => {
		const { n } = r.vars({ n: Notice })
		return r
			.atom(Notice, { id: n.id, b: n.b })
			.select(g.gt(g.div(g.int4.of(10n), n.b), g.int4.of(0n)))
			.project({ id: n.id })
	})

export const filterCastRange = g
	.query("filterCastRange", RosterPol)
	.scans(Notice)
	.params({})
	.rule((r) => {
		const { n } = r.vars({ n: Notice })
		return r
			.atom(Notice, { id: n.id, big: n.big })
			.select(g.gt(g.cast(g.int4, n.big), g.int4.of(0n)))
			.project({ id: n.id })
	})

export const filterCastRefinement = g
	.query("filterCastRefinement", RosterPol)
	.scans(Notice)
	.params({})
	.rule((r) => {
		const { n } = r.vars({ n: Notice })
		return r
			.atom(Notice, { id: n.id, a: n.a })
			.select(g.gt(g.cast(g.int4, g.cast(PosInt, n.a)), g.int4.of(0n)))
			.project({ id: n.id })
	})

export const projAdd = g
	.query("projAdd", RosterPol)
	.scans(Notice)
	.params({})
	.rule((r) => {
		const { n } = r.vars({ n: Notice })
		return r
			.atom(Notice, { id: n.id, a: n.a, b: n.b })
			.project({ id: n.id, total: g.add(n.a, n.b) })
	})

export const topNoticeWithSum = g
	.query("topNoticeWithSum", RosterPol)
	.params({})
	.rule((r) => {
		const { n } = r.vars({ n: Notice })
		return r
			.atom(Notice, { id: n.id, a: n.a, rawText: n.rawText, event: n.event })
			.project({ id: n.id, a: n.a, rawText: n.rawText, event: n.event })
	})
	.orderBy((row) => [g.asc(row.a)])
	.take(1)

export const joinPublicRaising = g
	.query("joinPublicRaising", RosterPol)
	.scans(Notice, PublicTag)
	.params({})
	.rule((r) => {
		const { n, p } = r.vars({ n: Notice, p: PublicTag })
		return r
			.atom(PublicTag, { id: p.id, label: p.label })
			.atom(Notice, { id: p.id, a: n.a, b: n.b, event: n.event })
			.select(g.gt(g.add(n.a, n.b), g.int4.of(0n)))
			.project({ id: p.id, label: p.label, total: g.add(n.a, n.b), event: n.event })
	})
	.orderBy((row) => [g.asc(row.id)])
	.take(1)

export const addNotice = g.updateProgram(
	"addNotice",
	RosterPol,
	g.call,
	g
		.transition(RosterPol)
		.params({ rows: g.tuplesOf(Notice) })
		.changes((u, p) => [u.insert(Notice, p.rows)]),
	[],
	[],
	() => []
)

export const addPublicTag = g.updateProgram(
	"addPublicTag",
	RosterPol,
	g.call,
	g
		.transition(RosterPol)
		.params({ rows: g.tuplesOf(PublicTag) })
		.changes((u, p) => [u.insert(PublicTag, p.rows)]),
	[],
	[],
	() => []
)

export const putMember = g.updateProgram(
	"putMember",
	RosterPol,
	g.call,
	g
		.transition(RosterPol)
		.params({ email: Email, active: g.bool })
		.changes((u, p) => [u.put(Member, (r) => r.project({ email: p.email, active: p.active }))]),
	[],
	[],
	() => []
)

export const member = g.principal(
	"member",
	RosterPol,
	[Session],
	[
		filterAdd,
		filterDiv,
		filterCastRange,
		filterCastRefinement,
		projAdd,
		topNoticeWithSum,
		joinPublicRaising
	],
	[],
	[],
	[Member],
	[
		g.policy(
			Notice,
			g.tuplesWhere((_t, j) => j.semijoin(Member, { email: Session.claim.email, active: true }))
		),
		g.policy(PublicTag, g.allTuples)
	],
	[],
	[]
)

export const operator = g.principal(
	"operator",
	RosterPol,
	[],
	[],
	[putMember, addNotice, addPublicTag],
	[],
	[],
	[
		g.policy(Member, g.allTuples),
		g.policy(Notice, g.allTuples),
		g.policy(PublicTag, g.allTuples)
	],
	[],
	[]
)

export const app = g.loginRole("app", RosterPol, [member, operator], 6, 10_000)
`

const claimGroupedOrderSchema = `import * as g from "@bjornpagen/grizzle/schema"

const Email = g.refinement("Email", g.str.bytes(254))
const DocId = g.refinement("DocId", g.str.matching(g.regex("^d_[0-9a-z_]{1,32}$")))
const OwnerMetric = g.relation(
	"OwnerMetric",
	{ owner: Email, id: DocId, kind: g.int4, score: g.int4 },
	(r) => [r.owner, r.id]
)
const Session = g.claims("Session", { email: Email }, g.fromToken)

export const RosterPol = g.schema("RosterPol", [OwnerMetric], [Session])

export const countsByKindDefault = g
	.query("countsByKindDefault", RosterPol)
	.params({})
	.rule((r) => {
		const { m } = r.vars({ m: OwnerMetric })
		return r
			.atom(OwnerMetric, { owner: Session.claim.email, kind: m.kind })
			.project({ kind: m.kind, n: r.count() })
	})

export const countsByKindTake = g
	.query("countsByKindTake", RosterPol)
	.params({})
	.rule((r) => {
		const { m } = r.vars({ m: OwnerMetric })
		return r
			.atom(OwnerMetric, { owner: Session.claim.email, kind: m.kind })
			.project({ kind: m.kind, n: r.count() })
	})
	.orderBy((row) => [g.asc(row.kind)])
	.take(2)

export const sumByIdKeyedAgg = g
	.query("sumByIdKeyedAgg", RosterPol)
	.params({})
	.rule((r) => {
		const { m } = r.vars({ m: OwnerMetric })
		return r
			.atom(OwnerMetric, { owner: Session.claim.email, id: m.id, score: m.score })
			.project({ id: m.id, total: r.sum(m.score) })
	})
	.orderBy((row) => [g.asc(row.id)])
	.take(2)

export const addMetrics = g.updateProgram(
	"addMetrics",
	RosterPol,
	g.call,
	g
		.transition(RosterPol)
		.params({ rows: g.tuplesOf(OwnerMetric) })
		.changes((u, p) => [u.insert(OwnerMetric, p.rows)]),
	[],
	[],
	() => []
)

export const member = g.principal(
	"member",
	RosterPol,
	[Session],
	[countsByKindDefault, countsByKindTake, sumByIdKeyedAgg],
	[],
	[],
	[],
	[g.policy(OwnerMetric, g.tuplesWhere((t) => g.eq(t.owner, Session.claim.email)))],
	[],
	[]
)

export const operator = g.principal(
	"operator",
	RosterPol,
	[],
	[],
	[addMetrics],
	[],
	[],
	[g.policy(OwnerMetric, g.allTuples)],
	[],
	[]
)

export const app = g.loginRole("app", RosterPol, [member, operator], 4, 10_000)
`

const scenarios = [
	"active-revoked-absent-and-zero-select",
	"scale-and-plan-budget",
	"online-migration-lifecycle",
	"gate-only-raising-and-order-adversarial",
	"claim-grouped-order-decided",
	"compile-refusals",
	"gated-parent-inclusion"
] as const
type Scenario = (typeof scenarios)[number]

/** Runs one scenario of the roster-backed row security suite. */
const runScenario = (
	scenario: Scenario,
	checkoutRoot: string,
	member: PgMember,
	database: string
) =>
	Effect.scoped(
		Effect.gen(function* () {
			if (scenario === "gated-parent-inclusion") {
				const dir = yield* installSchema(checkoutRoot, member, database, gatedParentSchema)
				const admin = yield* client(member, database)
				yield* query(
					admin,
					`INSERT INTO "${root}"."Member" ("email", "active") VALUES ('alice@club.test', true), ('carol@club.test', false)`
				)
				yield* query(
					admin,
					`INSERT INTO "${root}"."Entry" ("identifier", "kind") VALUES (10, 2), (20, 2), (30, 3)`
				)
				yield* query(
					admin,
					`INSERT INTO "${root}"."EntryOwner" ("identifier", "kind", "owner") VALUES (10, 2, 7), (20, 2, 8), (30, 3, 7)`
				)
				const gatedProg = Arr.join(
					[
						`import { Effect } from "effect"`,
						`import * as G from "@bjornpagen/grizzle/run"`,
						`import * as T from "./roster-pol.schema.g.js"`,
						`const run = (op) => Effect.runPromise(op.pipe(G.Deadline.within("20 seconds"), Effect.provide(G.NodeDb.layer({ login: T.app, deploymentId: "rosterpol-gated", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } }))))`,
						`const ids = (rows) => rows.map((row) => String(row.identifier))`,
						`const as = (email) => G.principal(T.app.roles.member, { Session__email: email })`,
						`const open = await run(G.read(T.visible, { kind: 2n, owner: 7n }, as("alice@club.test")))`,
						`const inactive = await run(G.read(T.visible, { kind: 2n, owner: 7n }, as("carol@club.test")))`,
						`const absent = await run(G.read(T.visible, { kind: 2n, owner: 7n }, as("stranger@club.test")))`,
						`console.log(JSON.stringify({ open: ids(open), inactive: ids(inactive), absent: ids(absent) }))`
					],
					"\n"
				)
				const ran = yield* node(dir, gatedProg, [], member, database, asSuperuser)
				assert.equal(ran.status, 0, `gated parent inclusion: ${Arr.join(ran.lines, "; ")}`)
				assert.deepEqual(
					printedJson(ran),
					jsonOf({ open: ["10"], inactive: [], absent: [] }),
					"a read of a roster-gated parent semijoined to its included child answers the child's rows only with the gate open"
				)
				return
			}

			if (scenario === "compile-refusals") {
				yield* expectCompileRefusal(
					checkoutRoot,
					member,
					database,
					"partial-PK semijoin refused GZ0090",
					`${refusalBase}
export const RosterPol = g.schema("RosterPol", [OrgMember, Doc], [Session])
export const q = g.query("q", RosterPol).scans(Doc).rule((r) => {
	const { d } = r.vars({ d: Doc })
	return r.atom(Doc, { id: d.id }).project({ id: d.id })
})
export const p = g.principal("p", RosterPol, [Session], [q], [], [], [OrgMember], [
	g.policy(Doc, g.tuplesWhere((_t, j) => j.semijoin(OrgMember, { email: Session.claim.email, active: true })))
], [], [])
export const app = g.loginRole("app", RosterPol, [p], 2, 2_000)
`,
					"GZ0090",
					""
				)

				yield* expectCompileRefusal(
					checkoutRoot,
					member,
					database,
					"non-PK semijoin refused GZ0090",
					`${refusalBase}
export const RosterPol = g.schema("RosterPol", [Member, Doc], [Session, Members])
export const q = g.query("q", RosterPol).scans(Doc).rule((r) => {
	const { d } = r.vars({ d: Doc })
	return r.atom(Doc, { id: d.id }).project({ id: d.id })
})
export const p = g.principal("p", RosterPol, [Session], [q], [], [], [Member], [
	g.policy(Doc, g.tuplesWhere((_t, j) => j.semijoin(Member, { active: true })))
], [], [])
export const app = g.loginRole("app", RosterPol, [p], 2, 2_000)
`,
					"GZ0090",
					""
				)

				yield* expectCompileRefusal(
					checkoutRoot,
					member,
					database,
					"correlated semijoin refused GZ0090",
					`${refusalBase}
const Link = g.relation("Link", { docId: DocId, email: Email }, (r) => [r.docId, r.email])
export const RosterPol = g.schema("RosterPol", [Link, Doc], [Session])
export const q = g.query("q", RosterPol).scans(Doc).rule((r) => {
	const { d } = r.vars({ d: Doc })
	return r.atom(Doc, { id: d.id }).project({ id: d.id })
})
export const p = g.principal("p", RosterPol, [Session], [q], [], [], [Link], [
	g.policy(Doc, g.tuplesWhere((d, j) => j.semijoin(Link, { docId: d.id, email: Session.claim.email })))
], [], [])
export const app = g.loginRole("app", RosterPol, [p], 2, 2_000)
`,
					"GZ0090",
					""
				)

				yield* expectCompileRefusal(
					checkoutRoot,
					member,
					database,
					"antijoin refused GZ0090",
					`${refusalBase}
export const RosterPol = g.schema("RosterPol", [Member, Doc], [Session, Members])
export const q = g.query("q", RosterPol).scans(Doc).rule((r) => {
	const { d } = r.vars({ d: Doc })
	return r.atom(Doc, { id: d.id }).project({ id: d.id })
})
export const p = g.principal("p", RosterPol, [Session], [q], [], [], [Member], [
	g.policy(Doc, g.tuplesWhere((_t, j) => j.antijoin(Member, { email: Session.claim.email, active: true })))
], [], [])
export const app = g.loginRole("app", RosterPol, [p], 2, 2_000)
`,
					"GZ0090",
					""
				)

				yield* expectCompileRefusal(
					checkoutRoot,
					member,
					database,
					"disjunction with semijoin refused GZ0090",
					`${refusalBase}
export const RosterPol = g.schema("RosterPol", [Member, Doc], [Session, Members])
export const q = g.query("q", RosterPol).scans(Doc).rule((r) => {
	const { d } = r.vars({ d: Doc })
	return r.atom(Doc, { id: d.id }).project({ id: d.id })
})
export const p = g.principal("p", RosterPol, [Session], [q], [], [], [Member], [
	g.policy(Doc, g.tuplesWhere((d, j) => g.or(j.semijoin(Member, { email: Session.claim.email }), g.eq(d.score, g.int8.of(1n)))))
], [], [])
export const app = g.loginRole("app", RosterPol, [p], 2, 2_000)
`,
					"GZ0090",
					""
				)

				yield* expectCompileRefusal(
					checkoutRoot,
					member,
					database,
					"float binding on roster semijoin refused GZ0090",
					`${refusalBase}
export const RosterPol = g.schema("RosterPol", [FloatRoster, Doc], [Session])
export const q = g.query("q", RosterPol).scans(Doc).rule((r) => {
	const { d } = r.vars({ d: Doc })
	return r.atom(Doc, { id: d.id }).project({ id: d.id })
})
export const p = g.principal("p", RosterPol, [Session], [q], [], [], [FloatRoster], [
	g.policy(Doc, g.tuplesWhere((_t, j) => j.semijoin(FloatRoster, { email: Session.claim.email, score: Session.claim.score })))
], [], [])
export const app = g.loginRole("app", RosterPol, [p], 2, 2_000)
`,
					"GZ0090",
					""
				)

				yield* expectCompileRefusal(
					checkoutRoot,
					member,
					database,
					"derived relation as roster target refused GZ0090",
					`${refusalBase}
export const RosterPol = g.schema("RosterPol", [Member, ActiveMember, Doc], [Session, Members])
export const q = g.query("q", RosterPol).scans(Doc).rule((r) => {
	const { d } = r.vars({ d: Doc })
	return r.atom(Doc, { id: d.id }).project({ id: d.id })
})
export const p = g.principal("p", RosterPol, [Session], [q], [], [], [ActiveMember], [
	g.policy(Doc, g.tuplesWhere((_t, j) => j.semijoin(ActiveMember, { email: Session.claim.email })))
], [], [])
export const app = g.loginRole("app", RosterPol, [p], 2, 2_000)
`,
					"GZ0090",
					""
				)

				yield* expectCompileRefusal(
					checkoutRoot,
					member,
					database,
					"roster not listed in hiddenReads refused GZ0718",
					`${refusalBase}
export const RosterPol = g.schema("RosterPol", [Member, Doc], [Session, Members])
export const q = g.query("q", RosterPol).scans(Doc).rule((r) => {
	const { d } = r.vars({ d: Doc })
	return r.atom(Doc, { id: d.id }).project({ id: d.id })
})
export const p = g.principal("p", RosterPol, [Session], [q], [], [], [], [
	g.policy(Doc, g.tuplesWhere((_t, j) => j.semijoin(Member, { email: Session.claim.email, active: true })))
], [], [])
export const app = g.loginRole("app", RosterPol, [p], 2, 2_000)
`,
					"GZ0718",
					"hiddenReads"
				)

				yield* expectCompileRefusal(
					checkoutRoot,
					member,
					database,
					"roster-bound principal writing roster relation refused GZ0720 (non-escalation)",
					`${refusalBase}
export const RosterPol = g.schema("RosterPol", [Member, Doc], [Session, Members])
export const q = g.query("q", RosterPol).scans(Doc).rule((r) => {
	const { d } = r.vars({ d: Doc })
	return r.atom(Doc, { id: d.id }).project({ id: d.id })
})
export const selfPromote = g.updateProgram("selfPromote", RosterPol, g.call,
	g.transition(RosterPol).params({ email: Email }).changes((u, p) => [
		u.put(Member, (r) => r.project({ email: p.email, active: g.bool.of(true) }))
	]), [], [], () => [])
export const p = g.principal("p", RosterPol, [Session], [q], [selfPromote], [], [Member], [
	g.policy(Doc, g.tuplesWhere((_t, j) => j.semijoin(Member, { email: Session.claim.email, active: true }))),
	g.policy(Member, g.allTuples)
], [], [])
export const app = g.loginRole("app", RosterPol, [p], 2, 2_000)
`,
					"GZ0720",
					"Member"
				)

				yield* expectCompileRefusal(
					checkoutRoot,
					member,
					database,
					"roster-bound principal appending to a sequence its roster owns refused GZ0720 (non-escalation)",
					`${refusalBase}
const Tally = g.relation("Tally", { email: Email, visits: g.accumulated(g.natural, g.Monoid.count) }, (r) => [r.email])
const Visit = g.relation("Visit", { email: Email, at: g.int8 }, (r) => [r.email, r.at])
const visitCount = g.counted("visitCount", g.hidden, g.on(Visit, (v) => [v.email]), g.slots(Tally, (t) => t.visits))
export const RosterPol = g.schema("RosterPol", [Tally, Visit, Doc], [visitCount, Session])
export const q = g.query("q", RosterPol).scans(Doc).rule((r) => {
	const { d } = r.vars({ d: Doc })
	return r.atom(Doc, { id: d.id }).project({ id: d.id })
})
export const visit = g.updateProgram("visit", RosterPol, g.call,
	g.transition(RosterPol).params({ email: Email, at: g.int8 }).changes((u, p) => [
		u.insert(Visit, (r) => r.project({ email: p.email, at: p.at }))
	]), [], [], () => [])
export const p = g.principal("p", RosterPol, [Session], [q], [visit], [], [Tally], [
	g.policy(Doc, g.tuplesWhere((_t, j) => j.semijoin(Tally, { email: Session.claim.email, visits: g.natural.of(3n) }))),
	g.policy(Tally, g.allTuples),
	g.policy(Visit, g.allTuples)
], [], [])
export const app = g.loginRole("app", RosterPol, [p], 2, 2_000)
`,
					"GZ0720",
					"Tally"
				)

				yield* expectCompileRefusal(
					checkoutRoot,
					member,
					database,
					"psqlLogin serving roster-bound principal refused GZ0715",
					`${refusalBase}
export const RosterPol = g.schema("RosterPol", [Member, Doc], [Session, Members])
export const q = g.query("q", RosterPol).scans(Doc).rule((r) => {
	const { d } = r.vars({ d: Doc })
	return r.atom(Doc, { id: d.id }).project({ id: d.id })
})
export const p = g.principal("p", RosterPol, [Session], [q], [], [], [Member], [
	g.policy(Doc, g.tuplesWhere((_t, j) => j.semijoin(Member, { email: Session.claim.email, active: true })))
], [], [])
export const app = g.loginRole("app", RosterPol, [p], 2, 2_000)
export const sql = g.psqlLogin("bad_sql", RosterPol, [p], 2, 2_000)
`,
					"GZ0715",
					"Session"
				)

				yield* expectCompileRefusal(
					checkoutRoot,
					member,
					database,
					"ungated table FK into roster-gated parent refused GZ0707 (existence channel)",
					`${refusalBase}
const noteDoc = g.inclusion("noteDoc", g.hidden, g.on(Note, (n) => [n.docId]), g.on(Doc, (d) => [d.id]))
export const RosterPol = g.schema("RosterPol", [Member, Doc, Note], [noteDoc, Session, Members])
export const addNote = g.updateProgram("addNote", RosterPol, g.call,
	g.transition(RosterPol).params({ id: DocId, docId: DocId }).changes((u, p) => [
		u.insert(Note, (r) => r.project({ id: p.id, docId: p.docId }))
	]), [], [], () => [])
export const p = g.principal("p", RosterPol, [Session], [], [addNote], [], [Member], [
	g.policy(Doc, g.tuplesWhere((_t, j) => j.semijoin(Member, { email: Session.claim.email, active: true }))),
	g.policy(Note, g.allTuples)
], [], [])
export const app = g.loginRole("app", RosterPol, [p], 2, 2_000)
`,
					"GZ0707",
					"Doc"
				)

				yield* expectCompileRefusal(
					checkoutRoot,
					member,
					database,
					"combined RosterBound+ClaimBound with raising selection qual refused GZ0090",
					`${refusalBase}
export const RosterPol = g.schema("RosterPol", [Member, ScopedNotice], [Session, Members])
export const leaky = g.query("leaky", RosterPol).scans(ScopedNotice).rule((r) => {
	const { n } = r.vars({ n: ScopedNotice })
	return r
		.atom(ScopedNotice, { id: n.id, owner: Session.claim.email, score: n.score })
		.select(g.eq(g.div(g.int8.of(10n), n.score), g.int8.of(1n)))
		.project({ id: n.id })
})
export const p = g.principal("p", RosterPol, [Session], [leaky], [], [], [Member], [
	g.policy(
		ScopedNotice,
		g.tuplesWhere((t, j) =>
			g.and(
				g.eq(t.owner, Session.claim.email),
				j.semijoin(Member, { email: Session.claim.email, active: true })
			)
		)
	)
], [], [])
export const app = g.loginRole("app", RosterPol, [p], 2, 2_000)
`,
					"GZ0090",
					"a term that can raise an error"
				)

				yield* expectCompileRefusal(
					checkoutRoot,
					member,
					database,
					"combined RosterBound+ConstBound with raising selection qual refused GZ0090",
					`${refusalBase}
export const RosterPol = g.schema("RosterPol", [Member, ScopedNotice], [Session, Members])
export const leaky = g.query("leaky", RosterPol).scans(ScopedNotice).rule((r) => {
	const { n } = r.vars({ n: ScopedNotice })
	return r
		.atom(ScopedNotice, { id: n.id, published: g.bool.of(true), score: n.score })
		.select(g.gt(g.add(n.score, g.int8.of(1n)), g.int8.of(0n)))
		.project({ id: n.id })
})
export const p = g.principal("p", RosterPol, [Session], [leaky], [], [], [Member], [
	g.policy(
		ScopedNotice,
		g.tuplesWhere((t, j) =>
			g.and(
				t.published,
				j.semijoin(Member, { email: Session.claim.email, active: true })
			)
		)
	)
], [], [])
export const app = g.loginRole("app", RosterPol, [p], 2, 2_000)
`,
					"GZ0090",
					"a term that can raise an error"
				)

				yield* expectCompileRefusal(
					checkoutRoot,
					member,
					database,
					"combined RosterBound+ClaimBound with undecided g.sum order refused GZ0090",
					`${refusalBase}
export const RosterPol = g.schema("RosterPol", [Member, ScopedNotice], [Session, Members])
export const ordered = g
	.query("ordered", RosterPol)
	.scans(ScopedNotice)
	.rule((r) => {
		const { n } = r.vars({ n: ScopedNotice })
		return r
			.atom(ScopedNotice, { id: n.id, owner: Session.claim.email, score: n.score, event: n.event })
			.project({ id: n.id, score: n.score, event: n.event })
	})
	.orderBy((row) => [g.asc(row.score)])
	.take(1)
export const p = g.principal("p", RosterPol, [Session], [ordered], [], [], [Member], [
	g.policy(
		ScopedNotice,
		g.tuplesWhere((t, j) =>
			g.and(
				g.eq(t.owner, Session.claim.email),
				j.semijoin(Member, { email: Session.claim.email, active: true })
			)
		)
	)
], [], [])
export const app = g.loginRole("app", RosterPol, [p], 2, 2_000)
`,
					"GZ0090",
					"an order that does not decide every row"
				)

				yield* expectCompileRefusal(
					checkoutRoot,
					member,
					database,
					"combined RosterBound+ConstBound with undecided g.sum order refused GZ0090",
					`${refusalBase}
export const RosterPol = g.schema("RosterPol", [Member, ScopedNotice], [Session, Members])
export const ordered = g
	.query("ordered", RosterPol)
	.scans(ScopedNotice)
	.rule((r) => {
		const { n } = r.vars({ n: ScopedNotice })
		return r
			.atom(ScopedNotice, { id: n.id, published: g.bool.of(true), score: n.score, event: n.event })
			.project({ id: n.id, score: n.score, event: n.event })
	})
	.orderBy((row) => [g.asc(row.score)])
	.take(1)
export const p = g.principal("p", RosterPol, [Session], [ordered], [], [], [Member], [
	g.policy(
		ScopedNotice,
		g.tuplesWhere((t, j) =>
			g.and(
				t.published,
				j.semijoin(Member, { email: Session.claim.email, active: true })
			)
		)
	)
], [], [])
export const app = g.loginRole("app", RosterPol, [p], 2, 2_000)
`,
					"GZ0090",
					"an order that does not decide every row"
				)

				yield* expectCompileRefusal(
					checkoutRoot,
					member,
					database,
					"claim-bound grouped read ordered by aggregate alone refused GZ0090",
					`${refusalBase}
const OwnerBucket = g.relation("OwnerBucket", { owner: Email, id: DocId, kind: g.int4, bucket: g.int4 }, (r) => [r.owner, r.id])
export const RosterPol = g.schema("RosterPol", [OwnerBucket], [Session])
export const ordered = g
	.query("ordered", RosterPol)
	.rule((r) => {
		const { b } = r.vars({ b: OwnerBucket })
		return r
			.atom(OwnerBucket, { owner: Session.claim.email, kind: b.kind })
			.project({ kind: b.kind, n: r.count() })
	})
	.orderBy((row) => [g.asc(row.n)])
	.take(1)
export const p = g.principal("p", RosterPol, [Session], [ordered], [], [], [], [
	g.policy(OwnerBucket, g.tuplesWhere((t) => g.eq(t.owner, Session.claim.email)))
], [], [])
export const app = g.loginRole("app", RosterPol, [p], 2, 2_000)
`,
					"GZ0090",
					"an order that does not decide every row"
				)

				yield* expectCompileRefusal(
					checkoutRoot,
					member,
					database,
					"claim-bound grouped read ordered by partial grouping key refused GZ0090",
					`${refusalBase}
const OwnerBucket = g.relation("OwnerBucket", { owner: Email, id: DocId, kind: g.int4, bucket: g.int4 }, (r) => [r.owner, r.id])
export const RosterPol = g.schema("RosterPol", [OwnerBucket], [Session])
export const ordered = g
	.query("ordered", RosterPol)
	.rule((r) => {
		const { b } = r.vars({ b: OwnerBucket })
		return r
			.atom(OwnerBucket, { owner: Session.claim.email, kind: b.kind, bucket: b.bucket })
			.project({ kind: b.kind, bucket: b.bucket, n: r.count() })
	})
	.orderBy((row) => [g.asc(row.kind)])
	.take(1)
export const p = g.principal("p", RosterPol, [Session], [ordered], [], [], [], [
	g.policy(OwnerBucket, g.tuplesWhere((t) => g.eq(t.owner, Session.claim.email)))
], [], [])
export const app = g.loginRole("app", RosterPol, [p], 2, 2_000)
`,
					"GZ0090",
					"an order that does not decide every row"
				)
				return
			}

			if (scenario === "claim-grouped-order-decided") {
				const dir = yield* installSchema(checkoutRoot, member, database, claimGroupedOrderSchema)
				const groupedProg = Arr.join(
					[
						`import { Effect, Logger } from "effect"`,
						`import * as G from "@bjornpagen/grizzle/run"`,
						`import * as T from "./roster-pol.schema.g.js"`,
						`const layer = G.NodeDb.layer({ login: T.app, deploymentId: "claim-grouped", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
						`const run = (op) => Effect.runPromise(op.pipe(G.Deadline.within("20 seconds"), Effect.provide(layer), Effect.provide(Logger.layer([]))))`,
						`const op = G.principal(T.app.roles.operator, {})`,
						`const alice = G.principal(T.app.roles.member, { Session__email: "alice@club.test" })`,
						`const bob = G.principal(T.app.roles.member, { Session__email: "bob@club.test" })`,
						`await run(G.write(T.addMetrics, { rows: [`,
						`  { owner: "alice@club.test", id: "d_1", kind: 10, score: 3 },`,
						`  { owner: "alice@club.test", id: "d_2", kind: 10, score: 7 },`,
						`  { owner: "alice@club.test", id: "d_3", kind: 20, score: 5 },`,
						`  { owner: "alice@club.test", id: "d_4", kind: 30, score: 9 },`,
						`  { owner: "bob@club.test", id: "d_1", kind: 10, score: 100 },`,
						`  { owner: "bob@club.test", id: "d_9", kind: 40, score: 200 }`,
						`] }, op))`,
						`const fmtCount = (rows) => rows.map((r) => ({ kind: r.kind, n: String(r.n) }))`,
						`const fmtSum = (rows) => rows.map((r) => ({ id: r.id, total: String(r.total) }))`,
						`const aliceDefault = fmtCount(await run(G.read(T.countsByKindDefault, {}, alice)))`,
						`const aliceTake = fmtCount(await run(G.read(T.countsByKindTake, {}, alice)))`,
						`const aliceKeyed = fmtSum(await run(G.read(T.sumByIdKeyedAgg, {}, alice)))`,
						`const bobDefault = fmtCount(await run(G.read(T.countsByKindDefault, {}, bob)))`,
						`const bobTake = fmtCount(await run(G.read(T.countsByKindTake, {}, bob)))`,
						`const bobKeyed = fmtSum(await run(G.read(T.sumByIdKeyedAgg, {}, bob)))`,
						`console.log(JSON.stringify({ aliceDefault, aliceTake, aliceKeyed, bobDefault, bobTake, bobKeyed }))`
					],
					"\n"
				)
				const ran = yield* node(dir, groupedProg, [], member, database, asSuperuser)
				assert.equal(ran.status, 0, `claim-grouped-order-decided: ${Arr.join(ran.lines, "; ")}`)
				assert.deepEqual(
					printedJson(ran),
					jsonOf({
						aliceDefault: [
							{ kind: 10, n: "2" },
							{ kind: 20, n: "1" },
							{ kind: 30, n: "1" }
						],
						aliceTake: [
							{ kind: 10, n: "2" },
							{ kind: 20, n: "1" }
						],
						aliceKeyed: [
							{ id: "d_1", total: "3" },
							{ id: "d_2", total: "7" }
						],
						bobDefault: [
							{ kind: 10, n: "1" },
							{ kind: 40, n: "1" }
						],
						bobTake: [
							{ kind: 10, n: "1" },
							{ kind: 40, n: "1" }
						],
						bobKeyed: [
							{ id: "d_1", total: "100" },
							{ id: "d_9", total: "200" }
						]
					}),
					"claim-bound grouped reads ordered by grouping key (default order, explicit take, and keyedAggregation PK sum) return exact per-owner grouped rows on live PG 19"
				)
				return
			}

			if (scenario === "gate-only-raising-and-order-adversarial") {
				const dir = yield* installSchema(checkoutRoot, member, database, adversarialSchema)
				const admin = yield* client(member, database)
				const readerRole = `r__${root}__member`

				const safeAndPoisonProg = Arr.join(
					[
						`import { Effect, Logger } from "effect"`,
						`import * as G from "@bjornpagen/grizzle/run"`,
						`import * as T from "./roster-pol.schema.g.js"`,
						`const layer = G.NodeDb.layer({ login: T.app, deploymentId: "roster-adv", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
						`const run = (op) => Effect.runPromise(op.pipe(G.Deadline.within("20 seconds"), Effect.provide(layer), Effect.provide(Logger.layer([]))))`,
						`const runResult = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer), Effect.provide(Logger.layer([]))))`,
						`const op = G.principal(T.app.roles.operator, {})`,
						`const alice = G.principal(T.app.roles.member, { Session__email: "alice@club.test" })`,
						`const carol = G.principal(T.app.roles.member, { Session__email: "carol@club.test" })`,
						`const stranger = G.principal(T.app.roles.member, { Session__email: "stranger@club.test" })`,
						`await run(G.write(T.putMember, { email: "alice@club.test", active: true }, op))`,
						`await run(G.write(T.putMember, { email: "carol@club.test", active: false }, op))`,
						`await run(G.write(T.addNotice, { rows: [{ id: "d_1", a: 10, b: 2, big: 50n, rawText: "42", event: { tag: "created" } }, { id: "d_2", a: 20, b: 5, big: 60n, rawText: "99", event: { tag: "noted", note: "hello" } }] }, op))`,
						`await run(G.write(T.addPublicTag, { rows: [{ id: "d_1", label: "first" }, { id: "d_2", label: "second" }] }, op))`,
						`const safeAliceAdd = await run(G.read(T.filterAdd, {}, alice))`,
						`const safeAliceDiv = await run(G.read(T.filterDiv, {}, alice))`,
						`const safeAliceCastRange = await run(G.read(T.filterCastRange, {}, alice))`,
						`const safeAliceCastRef = await run(G.read(T.filterCastRefinement, {}, alice))`,
						`const safeAliceProj = await run(G.read(T.projAdd, {}, alice))`,
						`const safeAliceTop = await run(G.read(T.topNoticeWithSum, {}, alice))`,
						`const safeAliceJoin = await run(G.read(T.joinPublicRaising, {}, alice))`,
						`await run(G.write(T.addNotice, { rows: [{ id: "d_0_overflow", a: 2147483647, b: 1, big: 50n, rawText: "not-an-int", event: { tag: "created" } }, { id: "d_divzero", a: 10, b: 0, big: 50n, rawText: "10", event: { tag: "created" } }, { id: "d_bigcast", a: 10, b: 2, big: 3000000000n, rawText: "10", event: { tag: "created" } }, { id: "d_negref", a: -5, b: 2, big: 50n, rawText: "10", event: { tag: "noted", note: "poison" } }] }, op))`,
						`await run(G.write(T.addPublicTag, { rows: [{ id: "d_0_overflow", label: "boom" }, { id: "d_divzero", label: "zero" }, { id: "d_bigcast", label: "wide" }, { id: "d_negref", label: "neg" }] }, op))`,
						`const probeAll = async (who) => ({`,
						`  filterAdd: await runResult(G.read(T.filterAdd, {}, who)),`,
						`  filterDiv: await runResult(G.read(T.filterDiv, {}, who)),`,
						`  filterCastRange: await runResult(G.read(T.filterCastRange, {}, who)),`,
						`  filterCastRefinement: await runResult(G.read(T.filterCastRefinement, {}, who)),`,
						`  projAdd: await runResult(G.read(T.projAdd, {}, who)),`,
						`  topNoticeWithSum: await runResult(G.read(T.topNoticeWithSum, {}, who)),`,
						`  joinPublicRaising: await runResult(G.read(T.joinPublicRaising, {}, who))`,
						`})`,
						`const summarize = (res) => Object.fromEntries(Object.entries(res).map(([k, v]) => [k, v._tag === "Success" ? { tag: "Success", count: v.success.length, ids: v.success.map((row) => row.id) } : { tag: "Failure" }]))`,
						`const poisonCarol = summarize(await probeAll(carol))`,
						`const poisonStranger = summarize(await probeAll(stranger))`,
						`const poisonAlice = summarize(await probeAll(alice))`,
						`console.log(JSON.stringify({`,
						`  safeAliceAdd: safeAliceAdd.map((r) => r.id).sort(),`,
						`  safeAliceDiv: safeAliceDiv.map((r) => r.id).sort(),`,
						`  safeAliceCastRange: safeAliceCastRange.map((r) => r.id).sort(),`,
						`  safeAliceCastRef: safeAliceCastRef.map((r) => r.id).sort(),`,
						`  safeAliceProj: safeAliceProj.map((r) => r.id + ":" + String(r.total)).sort(),`,
						`  safeAliceTop,`,
						`  safeAliceJoin,`,
						`  poisonCarol,`,
						`  poisonStranger,`,
						`  poisonAlice`,
						`}))`
					],
					"\n"
				)
				const ran = yield* node(dir, safeAndPoisonProg, [], member, database, asSuperuser)
				assert.equal(ran.status, 0, `gate-only adversarial run: ${Arr.join(ran.lines, "; ")}`)

				const emptySuccess = { tag: "Success", count: 0, ids: [] }
				assert.deepEqual(
					printedJson(ran),
					jsonOf({
						safeAliceAdd: ["d_1", "d_2"],
						safeAliceDiv: ["d_1", "d_2"],
						safeAliceCastRange: ["d_1", "d_2"],
						safeAliceCastRef: ["d_1", "d_2"],
						safeAliceProj: ["d_1:12", "d_2:25"],
						safeAliceTop: [{ id: "d_1", a: 10, rawText: "42", event: { tag: "created" } }],
						safeAliceJoin: [{ id: "d_1", label: "first", total: 12, event: { tag: "created" } }],
						poisonCarol: {
							filterAdd: emptySuccess,
							filterDiv: emptySuccess,
							filterCastRange: emptySuccess,
							filterCastRefinement: emptySuccess,
							projAdd: emptySuccess,
							topNoticeWithSum: emptySuccess,
							joinPublicRaising: emptySuccess
						},
						poisonStranger: {
							filterAdd: emptySuccess,
							filterDiv: emptySuccess,
							filterCastRange: emptySuccess,
							filterCastRefinement: emptySuccess,
							projAdd: emptySuccess,
							topNoticeWithSum: emptySuccess,
							joinPublicRaising: emptySuccess
						},
						poisonAlice: {
							filterAdd: { tag: "Failure" },
							filterDiv: { tag: "Failure" },
							filterCastRange: { tag: "Failure" },
							filterCastRefinement: { tag: "Failure" },
							projAdd: { tag: "Failure" },
							topNoticeWithSum: { tag: "Success", count: 1, ids: ["d_negref"] },
							joinPublicRaising: { tag: "Failure" }
						}
					}),
					"gate-only RosterBound admits raising terms and g.sum ORDER BY LIMIT; deactivated/absent members get 0 rows and 0 errors on poison rows while active member sees all rows identically to EveryRow"
				)

				const carolClaims = {
					side: "r" as const,
					json: '{"Session__email":"carol@club.test"}'
				}
				const strangerClaims = {
					side: "r" as const,
					json: '{"Session__email":"stranger@club.test"}'
				}
				const aliceClaims = {
					side: "r" as const,
					json: '{"Session__email":"alice@club.test"}'
				}

				const directSqlChecks: ReadonlyArray<{
					readonly label: string
					readonly sql: string
					readonly aliceCode: string
				}> = [
					{
						label: "int4 overflow WHERE filter",
						sql: `SELECT "id" FROM "${root}"."Notice" WHERE ("a" + "b") > 0`,
						aliceCode: "22003"
					},
					{
						label: "int4 division by zero WHERE filter",
						sql: `SELECT "id" FROM "${root}"."Notice" WHERE (10 / "b") > 0`,
						aliceCode: "22012"
					},
					{
						label: "text to int4 cast WHERE filter",
						sql: `SELECT "id" FROM "${root}"."Notice" WHERE ("rawText")::int4 > 0`,
						aliceCode: "22P02"
					},
					{
						label: "int4 overflow projection",
						sql: `SELECT "id", ("a" + "b") FROM "${root}"."Notice"`,
						aliceCode: "22003"
					},
					{
						label:
							"EveryRow PublicTag joined with gate-only Notice on raising predicate and LIMIT 1",
						sql: `SELECT p."id", n."event" FROM "${root}"."PublicTag" AS p JOIN "${root}"."Notice" AS n ON p."id" = n."id" WHERE (n."a" + n."b") > 0 ORDER BY p."id" ASC LIMIT 1`,
						aliceCode: "22003"
					}
				]

				for (const probe of directSqlChecks) {
					const carolRes = yield* asRole(admin, readerRole, carolClaims, probe.sql)
					assert.deepEqual(
						carolRes,
						{ state: "ok", rows: [], rowCount: 0 },
						`deactivated member gets 0 rows and 0 errors for ${probe.label}`
					)
					const strangerRes = yield* asRole(admin, readerRole, strangerClaims, probe.sql)
					assert.deepEqual(
						strangerRes,
						{ state: "ok", rows: [], rowCount: 0 },
						`absent member gets 0 rows and 0 errors for ${probe.label}`
					)
					const aliceRes = yield* asRole(admin, readerRole, aliceClaims, probe.sql)
					assert.equal(
						aliceRes.state,
						probe.aliceCode,
						`active member observes exact PG error ${probe.aliceCode} on poison row for ${probe.label}`
					)
				}
				return
			}

			if (scenario === "online-migration-lifecycle") {
				const fs = yield* FileSystem.FileSystem
				const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-roster-mig-" })
				yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)
				yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)

				const migSchema = (
					memberCols: string,
					docPolicy: string,
					hidden: string
				) => `import * as g from "@bjornpagen/grizzle/schema"
const Email = g.refinement("Email", g.str.bytes(254))
const DocId = g.refinement("DocId", g.str.matching(g.regex("^d_[0-9a-z_]{1,32}$")))
const Member = g.relation("Member", { ${memberCols} }, (r) => [r.email])
const Doc = g.relation("Doc", { id: DocId, title: g.str.bytes(200) }, (r) => [r.id])
const Session = g.claims("Session", { email: Email }, g.fromToken)
export const RosterPol = g.schema("RosterPol", [Member, Doc], [Session])
export const listDocs = g.query("listDocs", RosterPol).scans(Doc).params({}).rule((r) => {
	const { d } = r.vars({ d: Doc })
	return r.atom(Doc, { id: d.id, title: d.title }).project({ id: d.id, title: d.title })
})
export const member = g.principal("member", RosterPol, [Session], [listDocs], [], [], [${hidden}], [
	g.policy(Doc, ${docPolicy})
], [], [])
export const app = g.loginRole("app", RosterPol, [member], 4, 10_000)
`

				const admin = yield* client(member, database)
				const prRole = `${root}__policy_reader`
				const readerRole = `r__${root}__member`

				yield* fs.writeFileString(
					`${dir}/roster-pol.schema.ts`,
					migSchema("email: Email, active: g.bool, tier: g.int4", "g.allTuples", "")
				)
				yield* runCli(
					checkoutRoot,
					dir,
					["migrate", "new", "grizzle.config.ts", "v1_all"],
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

				yield* query(
					admin,
					`INSERT INTO "${root}"."Member" ("email", "active", "tier") VALUES
					 ('alice@club.test', true, 1), ('bob@club.test', true, 2), ('carol@club.test', false, 1)`
				)
				yield* query(admin, `INSERT INTO "${root}"."Doc" ("id", "title") VALUES ('d_1', 'Charter')`)

				const prV1 = yield* query(
					admin,
					`SELECT rolname FROM pg_catalog.pg_roles WHERE rolname = '${prRole}'`
				)
				assert.deepEqual(prV1, [], "v1 allTuples installs no PolicyReaderRole")

				yield* fs.writeFileString(
					`${dir}/roster-pol.schema.ts`,
					migSchema(
						"email: Email, active: g.bool, tier: g.int4",
						"g.tuplesWhere((_t, j) => j.semijoin(Member, { email: Session.claim.email, active: true }))",
						"Member"
					)
				)
				yield* runCli(
					checkoutRoot,
					dir,
					["migrate", "new", "grizzle.config.ts", "v2_add_roster"],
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

				const prV2 = yield* query(
					admin,
					`SELECT rolname FROM pg_catalog.pg_roles WHERE rolname = '${prRole}'`
				)
				assert.deepEqual(prV2, [prRole], "v2 adding RosterBound creates PolicyReaderRole")

				const aliceV2 = yield* asRole(
					admin,
					readerRole,
					{ side: "r", json: '{"Session__email":"alice@club.test"}' },
					`SELECT "id" FROM "${root}"."Doc"`
				)
				assert.deepEqual(aliceV2.rows, ["d_1"], "v2 active alice reads Doc")
				const bobV2 = yield* asRole(
					admin,
					readerRole,
					{ side: "r", json: '{"Session__email":"bob@club.test"}' },
					`SELECT "id" FROM "${root}"."Doc"`
				)
				assert.deepEqual(bobV2.rows, ["d_1"], "v2 active tier-2 bob reads Doc")
				const carolV2 = yield* asRole(
					admin,
					readerRole,
					{ side: "r", json: '{"Session__email":"carol@club.test"}' },
					`SELECT "id" FROM "${root}"."Doc"`
				)
				assert.deepEqual(carolV2.rows, [], "v2 inactive carol sees 0 rows")

				yield* fs.writeFileString(
					`${dir}/roster-pol.schema.ts`,
					migSchema(
						"email: Email, active: g.bool, tier: g.int4",
						"g.tuplesWhere((_t, j) => j.semijoin(Member, { email: Session.claim.email, active: true, tier: g.int4.of(1) }))",
						"Member"
					)
				)
				yield* runCli(
					checkoutRoot,
					dir,
					["migrate", "new", "grizzle.config.ts", "v3_alter_roster"],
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

				const aliceV3 = yield* asRole(
					admin,
					readerRole,
					{ side: "r", json: '{"Session__email":"alice@club.test"}' },
					`SELECT "id" FROM "${root}"."Doc"`
				)
				assert.deepEqual(aliceV3.rows, ["d_1"], "v3 active tier-1 alice still reads Doc")
				const bobV3 = yield* asRole(
					admin,
					readerRole,
					{ side: "r", json: '{"Session__email":"bob@club.test"}' },
					`SELECT "id" FROM "${root}"."Doc"`
				)
				assert.deepEqual(
					bobV3.rows,
					[],
					"v3 tier-2 bob denied after ALTER POLICY switches to tier=1 helper"
				)

				yield* fs.writeFileString(
					`${dir}/roster-pol.schema.ts`,
					migSchema("email: Email, active: g.bool, tier: g.int4", "g.allTuples", "")
				)
				yield* runCli(
					checkoutRoot,
					dir,
					["migrate", "new", "grizzle.config.ts", "v4_remove_roster"],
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

				const carolV4 = yield* asRole(
					admin,
					readerRole,
					{ side: "r", json: '{"Session__email":"carol@club.test"}' },
					`SELECT "id" FROM "${root}"."Doc"`
				)
				assert.deepEqual(carolV4.rows, ["d_1"], "v4 returning to allTuples admits carol")

				yield* runCli(
					checkoutRoot,
					dir,
					["migrate", "new", "grizzle.config.ts", "v5_contract", "--contract"],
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

				const prV5 = yield* query(
					admin,
					`SELECT rolname FROM pg_catalog.pg_roles WHERE rolname = '${prRole}'`
				)
				assert.deepEqual(
					prV5,
					[],
					"v5 --contract drops PolicyReaderRole once no roster policy remains"
				)
				return
			}

			const dir = yield* installSchema(checkoutRoot, member, database, mainSchema)
			const admin = yield* client(member, database)
			const readerRole = `r__${root}__member`
			const writerRole = `w__${root}__member`
			const prRole = `${root}__policy_reader`

			switch (scenario) {
				case "active-revoked-absent-and-zero-select": {
					const privCheck = yield* query(
						admin,
						`SELECT
						   pg_catalog.has_table_privilege('${readerRole}', '"${root}"."Member"', 'SELECT'),
						   pg_catalog.has_table_privilege('${writerRole}', '"${root}"."Member"', 'SELECT'),
						   pg_catalog.has_column_privilege('${readerRole}', '"${root}"."Member"', 'email', 'SELECT'),
						   pg_catalog.has_column_privilege('${readerRole}', '"${root}"."Member"', 'active', 'SELECT'),
						   pg_catalog.has_column_privilege('${writerRole}', '"${root}"."Member"', 'email', 'SELECT'),
						   pg_catalog.has_column_privilege('${writerRole}', '"${root}"."Member"', 'active', 'SELECT'),
						   pg_catalog.has_column_privilege('${prRole}', '"${root}"."Member"', 'email', 'SELECT'),
						   pg_catalog.has_column_privilege('${prRole}', '"${root}"."Member"', 'active', 'SELECT'),
						   pg_catalog.has_table_privilege('${prRole}', '"${root}"."Member"', 'INSERT'),
						   pg_catalog.has_table_privilege('${prRole}', '"${root}"."Member"', 'UPDATE'),
						   pg_catalog.has_table_privilege('${prRole}', '"${root}"."Member"', 'DELETE')`
					)
					assert.deepEqual(
						privCheck,
						["f|f|f|f|f|f|t|t|f|f|f"],
						"r__ and w__ hold ZERO SELECT on Member; PolicyReaderRole holds ONLY column SELECT on bound columns"
					)

					const directReaderMember = yield* asRole(
						admin,
						readerRole,
						{ side: "r", json: '{"Session__email":"alice@club.test"}' },
						`SELECT "email" FROM "${root}"."Member"`
					)
					assert.equal(
						directReaderMember.state,
						"42501",
						"direct SELECT on Member as r__ fails 42501"
					)

					const directWriterMember = yield* asRole(
						admin,
						writerRole,
						{ side: "w", json: '{"Session__email":"alice@club.test"}' },
						`SELECT "email" FROM "${root}"."Member"`
					)
					assert.equal(
						directWriterMember.state,
						"42501",
						"direct SELECT on Member as w__ fails 42501"
					)

					yield* query(
						admin,
						`INSERT INTO "${root}"."Doc" ("id", "title") VALUES ('d_seed', 'Seed')`
					)
					const noClaimsRead = yield* asRole(
						admin,
						readerRole,
						{ side: "none" },
						`SELECT "id" FROM "${root}"."Doc"`
					)
					assert.notEqual(
						noClaimsRead.state,
						"ok",
						"missing claims fails closed on PolicyReaderRole helper"
					)
					yield* query(admin, `DELETE FROM "${root}"."Doc" WHERE "id" = 'd_seed'`)

					const lifecycleProg = Arr.join(
						[
							`import { Effect } from "effect"`,
							`import * as G from "@bjornpagen/grizzle/run"`,
							`import * as T from "./roster-pol.schema.g.js"`,
							`const run = (op) => Effect.runPromise(op.pipe(G.Deadline.within("20 seconds"), Effect.provide(G.NodeDb.layer({ login: T.app, deploymentId: "rosterpol", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } }))))`,
							`const runResult = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(G.NodeDb.layer({ login: T.app, deploymentId: "rosterpol", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } }))))`,
							`const op = G.principal(T.app.roles.operator, {})`,
							`const alice = G.principal(T.app.roles.member, { Session__email: "alice@club.test" })`,
							`const stranger = G.principal(T.app.roles.member, { Session__email: "stranger@club.test" })`,
							`await run(G.write(T.putMember, { email: "alice@club.test", active: true }, op))`,
							`await run(G.write(T.addDoc, { id: "d_1", title: "Alpha" }, alice))`,
							`await run(G.write(T.addMyPublishedNote, { id: "d_n1", body: "Alice Note" }, alice))`,
							`const activeDocs = await run(G.read(T.listDocs, {}, alice))`,
							`const activeTitles = await run(G.read(T.listDocTitles, {}, alice))`,
							`const activeNotes = await run(G.read(T.myPublishedNotes, {}, alice))`,
							`await run(G.write(T.updateDoc, { id: "d_1", title: "Alpha v2" }, alice))`,
							`const updatedDoc = await run(G.read(T.getDoc, { id: "d_1" }, alice))`,
							`const strangerDocs = await run(G.read(T.listDocs, {}, stranger))`,
							`const strangerInsert = await runResult(G.write(T.addDoc, { id: "d_bad", title: "Nope" }, stranger))`,
							`await run(G.write(T.putMember, { email: "alice@club.test", active: false }, op))`,
							`const revokedDocs = await run(G.read(T.listDocs, {}, alice))`,
							`const revokedTitles = await run(G.read(T.listDocTitles, {}, alice))`,
							`const revokedNotes = await run(G.read(T.myPublishedNotes, {}, alice))`,
							`const revokedInsert = await runResult(G.write(T.addDoc, { id: "d_2", title: "Blocked" }, alice))`,
							`const revokedUpdate = await runResult(G.write(T.updateDoc, { id: "d_1", title: "Tampered" }, alice))`,
							`const revokedDelete = await runResult(G.write(T.deleteDoc, { id: "d_1" }, alice))`,
							`await run(G.write(T.putMember, { email: "alice@club.test", active: true }, op))`,
							`const restoredDocs = await run(G.read(T.listDocs, {}, alice))`,
							`await run(G.write(T.deleteDoc, { id: "d_1" }, alice))`,
							`const afterDeleteDocs = await run(G.read(T.listDocs, {}, alice))`,
							`console.log(JSON.stringify({`,
							`  activeDocs, activeTitles, activeNotes, updatedDoc, strangerDocs,`,
							`  strangerInsert: strangerInsert._tag,`,
							`  revokedDocs, revokedTitles, revokedNotes,`,
							`  revokedInsert: revokedInsert._tag,`,
							`  revokedUpdate: revokedUpdate._tag,`,
							`  revokedDelete: revokedDelete._tag,`,
							`  restoredDocs, afterDeleteDocs`,
							`}))`
						],
						"\n"
					)
					const ran = yield* node(dir, lifecycleProg, [], member, database, asSuperuser)
					assert.equal(ran.status, 0, `roster lifecycle: ${Arr.join(ran.lines, "; ")}`)
					assert.deepEqual(
						printedJson(ran),
						jsonOf({
							activeDocs: [{ id: "d_1", title: "Alpha" }],
							activeTitles: [{ id: "d_1", title: "Alpha" }],
							activeNotes: [{ id: "d_n1", body: "Alice Note" }],
							updatedDoc: [{ id: "d_1", title: "Alpha v2" }],
							strangerDocs: [],
							strangerInsert: "Failure",
							revokedDocs: [],
							revokedTitles: [],
							revokedNotes: [],
							revokedInsert: "Failure",
							revokedUpdate: "Success",
							revokedDelete: "Failure",
							restoredDocs: [{ id: "d_1", title: "Alpha v2" }],
							afterDeleteDocs: []
						}),
						"active member reads/writes, revoked/absent member immediately denied on next statement (0 rows updated/read, insert/delete refused), restored member sees untampered Alpha v2"
					)

					const revokedDirectUpdate = yield* asRole(
						admin,
						writerRole,
						{ side: "w", json: '{"Session__email":"stranger@club.test"}' },
						`UPDATE "${root}"."Doc" SET "title" = 'Forged'`
					)
					assert.deepEqual(
						revokedDirectUpdate,
						{ state: "ok", rows: [], rowCount: 0 },
						"direct UPDATE as writerRole for non-member matches 0 rows under RLS USING"
					)

					const revokedDirectInsert = yield* asRole(
						admin,
						writerRole,
						{ side: "w", json: '{"Session__email":"stranger@club.test"}' },
						`INSERT INTO "${root}"."Doc" ("id", "title") VALUES ('d_forged', 'Forged')`
					)
					assert.equal(
						revokedDirectInsert.state,
						"42501",
						"direct INSERT as writerRole for non-member fails RLS WITH CHECK 42501"
					)

					const badOwnerDirectInsert = yield* asRole(
						admin,
						writerRole,
						{ side: "w", json: '{"Session__email":"alice@club.test"}' },
						`INSERT INTO "${root}"."OwnerNote" ("owner", "published", "id", "body") VALUES ('bob@club.test', true, 'd_x', 'Spoofed')`
					)
					assert.equal(
						badOwnerDirectInsert.state,
						"42501",
						"combined roster+claim+const policy still enforces owner claim on active member (42501)"
					)
					return
				}

				case "scale-and-plan-budget": {
					yield* query(
						admin,
						`INSERT INTO "${root}"."Member" ("email", "active")
						 SELECT 'user' || g || '@club.test', (g % 2 = 0)
						 FROM pg_catalog.generate_series(1, ${String(scaleRowCount)}) AS g`
					)
					yield* query(
						admin,
						`INSERT INTO "${root}"."Doc" ("id", "title")
						 SELECT 'd_' || g, 'Title ' || g
						 FROM pg_catalog.generate_series(1, ${String(scaleRowCount)}) AS g`
					)
					yield* query(admin, `VACUUM ANALYZE "${root}"."Member"`)
					yield* query(admin, `VACUUM ANALYZE "${root}"."Doc"`)

					const activeClaims = { side: "r" as const, json: '{"Session__email":"user2@club.test"}' }
					const inactiveClaims = {
						side: "r" as const,
						json: '{"Session__email":"user1@club.test"}'
					}

					const warmup = yield* asRole(
						admin,
						readerRole,
						activeClaims,
						`SELECT pg_catalog.count(*) FROM "${root}"."Doc"`
					)
					assert.deepEqual(
						warmup.rows,
						[String(scaleRowCount)],
						"active member sees all 50,000 Docs"
					)

					yield* query(admin, "SELECT pg_catalog.pg_stat_force_next_flush()")
					const statsBefore = yield* query(
						admin,
						`SELECT seq_scan, idx_scan FROM pg_catalog.pg_stat_user_tables WHERE schemaname = '${root}' AND relname = 'Member'`
					)
					const beforeParts = Str.split("|")(statsBefore[0] ?? "0|0")
					const seqBefore = Number(beforeParts[0])
					const idxBefore = Number(beforeParts[1] ?? "0")

					const explainScan = yield* asRole(
						admin,
						readerRole,
						activeClaims,
						`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT g_0."id", g_0."title" FROM "${root}"."Doc" AS g_0`
					)
					assert.equal(explainScan.state, "ok", "EXPLAIN scan as readerRole succeeds")

					yield* query(admin, "SELECT pg_catalog.pg_stat_force_next_flush()")
					const statsAfter = yield* query(
						admin,
						`SELECT seq_scan, idx_scan FROM pg_catalog.pg_stat_user_tables WHERE schemaname = '${root}' AND relname = 'Member'`
					)
					const afterParts = Str.split("|")(statsAfter[0] ?? "0|0")
					const seqDelta = Number(afterParts[0]) - seqBefore
					const idxDelta = Number(afterParts[1] ?? "0") - idxBefore

					assert.equal(seqDelta, 0, `Member seq_scan delta must be 0, got ${String(seqDelta)}`)
					assert.equal(
						idxDelta,
						1,
						`Member idx_scan delta must be 1 (one PK probe), got ${String(idxDelta)}`
					)

					const scanRoot = explainRootPlan(Arr.join(explainScan.rows, "\n"))
					const scanInitPlans = initPlansOf(scanRoot)
					assert.equal(
						scanInitPlans.length,
						1,
						`expected exactly 1 InitPlan, got ${String(scanInitPlans.length)}`
					)
					const ip0 = Arr.head(scanInitPlans)
					assert.ok(Option.isSome(ip0), "InitPlan entry present")
					if (Option.isSome(ip0)) {
						assert.ok(
							Option.isSome(ip0.value.actualLoops) && ip0.value.actualLoops.value === 1,
							`InitPlan Actual Loops must be 1`
						)
						assert.ok(
							Option.isSome(ip0.value.sharedHitBlocks) &&
								ip0.value.sharedHitBlocks.value <= rosterProbeBufferBudget,
							`InitPlan Shared Hit Blocks must be <= ${String(rosterProbeBufferBudget)} (O(log |R|))`
						)
					}

					const explainPoint = yield* asRole(
						admin,
						readerRole,
						activeClaims,
						`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT g_0."id", g_0."title" FROM "${root}"."Doc" AS g_0 WHERE g_0."id" = 'd_42'`
					)
					assert.equal(explainPoint.state, "ok", "EXPLAIN point lookup succeeds")
					const pointRoot = explainRootPlan(Arr.join(explainPoint.rows, "\n"))
					const pointInitPlans = initPlansOf(pointRoot)
					assert.equal(pointInitPlans.length, 1, "point lookup has exactly 1 InitPlan")
					const pip0 = Arr.head(pointInitPlans)
					assert.ok(Option.isSome(pip0), "point lookup InitPlan entry present")
					if (Option.isSome(pip0)) {
						assert.ok(
							Option.isSome(pip0.value.actualLoops) && pip0.value.actualLoops.value === 1,
							"point lookup InitPlan Actual Loops = 1"
						)
						assert.ok(
							Option.isSome(pip0.value.sharedHitBlocks) &&
								pip0.value.sharedHitBlocks.value <= rosterProbeBufferBudget,
							`point lookup InitPlan hits <= ${String(rosterProbeBufferBudget)}`
						)
					}

					const inactiveRead = yield* asRole(
						admin,
						readerRole,
						inactiveClaims,
						`SELECT pg_catalog.count(*) FROM "${root}"."Doc"`
					)
					assert.deepEqual(inactiveRead.rows, ["0"], "inactive member sees 0 of 50,000 Docs")
					return
				}
			}
		})
	)

export const rosterBackedRowSecurityHoldsOnPg19 = property.exhaust(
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
			name: "roster-backed row security enforces PolicyReaderRole InitPlan, zero-SELECT isolation, O(log |R|) plan budget, online migrations, and compile-time non-escalation"
		},
		box: "active/revoked/absent enforcement & zero-SELECT isolation, 50k x 50k InitPlan O(log |R|) budget, online migration lifecycle, gate-only RosterBound raising/order adversarial PG 19 proof, claim-bound grouped read ordering, compile-time refusals, and a roster-gated parent read through an inclusion",
		kept: [],
		kills: []
	}
)
