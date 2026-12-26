/**
 * Program-level and stratum-level transition guards (`t.guard`, `u.guard`) on live PostgreSQL 19:
 *
 * - A multi-table, multi-stratum update program (`publishDoc`) using `t.guard` across `g.sequential` + `u.guard`
 *   for disjoint multi-branch changes + lifted relation-parameter `u.put` / `u.delete` + unguarded `u.readBack`
 *   compiles to the exact same PL/pgSQL function body as manually repeating the guard on every change (`publishDocManual`).
 * - When the guard holds (`Standing` active and `Frozen` absent), every change across all strata commits atomically.
 * - When the guard fails (`Standing` absent, `Standing` inactive, or `Frozen` present), zero rows are written or
 *   deleted in any table across all strata.
 * - Both hold because no stratum of `publishDoc` writes `Standing` or `Frozen`: a guard is conjoined onto each change,
 *   and each stratum reads the state the one before it left, so a transition that writes what its own guard reads is
 *   guarded stratum by stratum, not as a whole.
 * - A guard stops a change by leaving its rule no tuple, so it stops every aggregation but one: under a guard that
 *   fails, a grouped count (by a variable, by a parameter) and a count beside a min and a max write nothing, and a count
 *   and a sum of no grouping term read through a relation parameter bound to a query (`t.bind`) write nothing; the hand-written conjunct of a guard onto a rule
 *   projecting only a count and a sum (`tallyTags`' first change, the shape `u.guard` and `t.guard` refuse GZ0101,
 *   test/unit/schema/program-guard.test.ts) writes its tuple of zeros all the same.
 * - Under `planAdvice: "on"`, `EXPLAIN (COSTS OFF, PLAN_ADVICE, FORMAT JSON)` over every guarded statement of
 *   `publishDoc` executes with zero `Seq Scan` nodes, O(log n) index probes on `Standing` and `Frozen`, InitPlan /
 *   shared existence evaluation, and 100% matched plan advice.
 *
 * Oracle: direct logical transition semantics, PL/pgSQL identity against `publishDocManual`, and PG19 EXPLAIN JSON.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, Template } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, Option, String as Str } from "effect"
import {
	asSuperuser,
	dropRoles,
	grizzle,
	jsonOf,
	node,
	type Printed,
	printedJson,
	rows,
	rowsAdvised
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the program-guard PG19 CLI test (test/pg/cli/program-guard.test.ts)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "program-guard",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "ProgGuard"

const configText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["program-guard.schema.ts"],
	planAdvice: "on",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

const schemaText = `import * as g from "@bjornpagen/grizzle/schema"

const ActorId = g.int8
const DocId = g.int8
const TitleText = g.str.bytes(64)
const TagText = g.str.bytes(32)

const ActorGroup = g.lockGroup("Actor", { actor: ActorId }, g.anyFirstInsert, g.keyed, g.kept)
const DocGroup = g.lockGroup("Doc", { doc: DocId }, g.anyFirstInsert, g.keyed, g.kept)

export const Standing = g.mutable(
	ActorGroup,
	"Standing",
	{ actor: ActorId, active: g.bool },
	(s) => [s.actor]
)

export const Frozen = g.mutable(DocGroup, "Frozen", { doc: DocId }, (f) => [f.doc])

export const Doc = g.mutable(
	DocGroup,
	"Doc",
	{ doc: DocId, rev: g.natural, title: TitleText },
	(d) => [d.doc]
)

export const DocVersion = g.relationUnder(
	DocGroup,
	"DocVersion",
	{ doc: DocId, rev: g.natural, actor: ActorId },
	(v) => [v.doc, v.rev]
)

export const DocTag = g.mutable(
	DocGroup,
	"DocTag",
	{ doc: DocId, tag: TagText, priority: g.int4 },
	(t) => [t.doc, t.tag]
)

export const DocLog = g.relationUnder(
	DocGroup,
	"DocLog",
	{ doc: DocId, tag: g.int4 },
	(l) => [l.doc, l.tag]
)

export const Tally = g.relation("Tally", { n: g.natural, s: g.int8 }, (t) => [t.n])

export const TallyGated = g.relation("TallyGated", { n: g.natural, s: g.int8 }, (t) => [t.n])

export const TallyEnds = g.relation(
	"TallyEnds",
	{ n: g.natural, lo: g.int4, hi: g.int4 },
	(t) => [t.n]
)

export const TagCount = g.relation("TagCount", { tag: TagText, n: g.natural }, (t) => [t.tag])

export const ActorCount = g.relation("ActorCount", { actor: ActorId, n: g.natural }, (t) => [t.actor])

export const ProgGuard = g.schema(
	"ProgGuard",
	[Standing, Frozen, Doc, DocVersion, DocTag, DocLog, Tally, TallyGated, TallyEnds, TagCount, ActorCount],
	[ActorGroup, DocGroup]
)

export const seedStanding = g.updateProgram(
	"seedStanding",
	ProgGuard,
	g.call,
	g
		.transition(ProgGuard)
		.params({ rows: g.tuplesOf(Standing) })
		.changes((u, p) => [u.put(Standing, p.rows)]),
	[],
	[],
	() => []
)

export const seedFrozen = g.updateProgram(
	"seedFrozen",
	ProgGuard,
	g.call,
	g
		.transition(ProgGuard)
		.params({ rows: g.tuplesOf(Frozen) })
		.changes((u, p) => [u.insert(Frozen, p.rows)]),
	[],
	[],
	() => []
)

export const seedTags = g.updateProgram(
	"seedTags",
	ProgGuard,
	g.call,
	g
		.transition(ProgGuard)
		.params({ rows: g.tuplesOf(DocTag) })
		.changes((u, p) => [u.put(DocTag, p.rows)]),
	[],
	[],
	() => []
)

const urgentTag = TagText.of("urgent")

export const publishDoc = g.updateProgram(
	"publishDoc",
	ProgGuard,
	g.call,
	g
		.sequential(
			g
				.transition(ProgGuard)
				.params({
					actor: ActorId,
					doc: DocId,
					rev: g.natural,
					title: TitleText,
					dropTags: g.keysOf(DocTag)
				})
				.changes((u, p) => [
					u.put(Doc, (r) => r.project({ doc: p.doc, rev: p.rev, title: p.title })),
					u.insert(DocVersion, (r) => r.project({ doc: p.doc, rev: p.rev, actor: p.actor })),
					u.delete(DocTag, p.dropTags)
				]),
			g
				.transition(ProgGuard)
				.params({ actor: ActorId, doc: DocId, tags: g.tuplesOf(DocTag) })
				.changes((u, p) => [u.put(DocTag, p.tags)]),
			g
				.transition(ProgGuard)
				.params({ actor: ActorId, doc: DocId })
				.changes((u, p) => {
					const urgent = u.guard((r) => r.select(r.semijoin(DocTag, { doc: p.doc, tag: urgentTag })))
					const normal = u.guard((r) => r.select(r.antijoin(DocTag, { doc: p.doc, tag: urgentTag })))
					return [
						urgent.insert(DocLog, (r) => r.project({ doc: p.doc, tag: g.int4.of(10n) })),
						normal.insert(DocLog, (r) => r.project({ doc: p.doc, tag: g.int4.of(20n) })),
						u.readBack("doc", (q) =>
							q.rule((r) => {
								const { d } = r.vars({ d: Doc })
								return r
									.atom(Doc, { doc: p.doc, rev: d.rev, title: d.title })
									.project({ doc: p.doc, rev: d.rev, title: d.title })
							})
						)
					]
				})
		)
		.guard((r, p) =>
			r
				.atom(Standing, { actor: p.actor, active: g.bool.of(true) })
				.select(r.antijoin(Frozen, { doc: p.doc }))
		),
	[],
	[],
	() => []
)

export const publishDocManual = g.updateProgram(
	"publishDocManual",
	ProgGuard,
	g.call,
	g.sequential(
		g
			.transition(ProgGuard)
			.params({
				actor: ActorId,
				doc: DocId,
				rev: g.natural,
				title: TitleText,
				dropTags: g.keysOf(DocTag)
			})
			.changes((u, p) => [
				u.put(Doc, (r) =>
					r
						.atom(Standing, { actor: p.actor, active: g.bool.of(true) })
						.select(r.antijoin(Frozen, { doc: p.doc }))
						.project({ doc: p.doc, rev: p.rev, title: p.title })
				),
				u.insert(DocVersion, (r) =>
					r
						.atom(Standing, { actor: p.actor, active: g.bool.of(true) })
						.select(r.antijoin(Frozen, { doc: p.doc }))
						.project({ doc: p.doc, rev: p.rev, actor: p.actor })
				),
				u.delete(DocTag, (r) => {
					const { k } = r.vars({ k: p.dropTags })
					return r
						.atom(Standing, { actor: p.actor, active: g.bool.of(true) })
						.select(r.antijoin(Frozen, { doc: p.doc }))
						.atom(p.dropTags, { doc: k.doc, tag: k.tag })
						.project({ doc: k.doc, tag: k.tag })
				})
			]),
		g
			.transition(ProgGuard)
			.params({ actor: ActorId, doc: DocId, tags: g.tuplesOf(DocTag) })
			.changes((u, p) => [
				u.put(DocTag, (r) => {
					const { t } = r.vars({ t: p.tags })
					return r
						.atom(Standing, { actor: p.actor, active: g.bool.of(true) })
						.select(r.antijoin(Frozen, { doc: p.doc }))
						.atom(p.tags, { doc: t.doc, tag: t.tag, priority: t.priority })
						.project({ doc: t.doc, tag: t.tag, priority: t.priority })
				})
			]),
		g
			.transition(ProgGuard)
			.params({ actor: ActorId, doc: DocId })
			.changes((u, p) => [
				u.insert(DocLog, (r) =>
					r
						.atom(Standing, { actor: p.actor, active: g.bool.of(true) })
						.select(r.antijoin(Frozen, { doc: p.doc }))
						.select(r.semijoin(DocTag, { doc: p.doc, tag: urgentTag }))
						.project({ doc: p.doc, tag: g.int4.of(10n) })
				),
				u.insert(DocLog, (r) =>
					r
						.atom(Standing, { actor: p.actor, active: g.bool.of(true) })
						.select(r.antijoin(Frozen, { doc: p.doc }))
						.select(r.antijoin(DocTag, { doc: p.doc, tag: urgentTag }))
						.project({ doc: p.doc, tag: g.int4.of(20n) })
				),
				u.readBack("doc", (q) =>
					q.rule((r) => {
						const { d } = r.vars({ d: Doc })
						return r
							.atom(Doc, { doc: p.doc, rev: d.rev, title: d.title })
							.project({ doc: p.doc, rev: d.rev, title: d.title })
					})
				)
			])
	),
	[],
	[],
	() => []
)

export const tallyOf = g
	.query("tallyOf", ProgGuard)
	.params({ doc: DocId })
	.rule((r, p) => {
		const { t } = r.vars({ t: DocTag })
		return r
			.atom(DocTag, { doc: p.doc, tag: t.tag, priority: t.priority })
			.project({ n: r.count(), s: r.sum(t.priority) })
	})

export const tallyBound = g.updateProgram(
	"tallyBound",
	ProgGuard,
	g.call,
	g
		.transition(ProgGuard)
		.params({ actor: ActorId, tally: g.tuplesOf(TallyGated) })
		.changes((u, p) => [u.insert(TallyGated, p.tally)])
		.bind({ tally: tallyOf })
		.guard((r, p) => r.atom(Standing, { actor: p.actor, active: g.bool.of(true) })),
	[],
	[],
	() => []
)

export const tallyTags = g.updateProgram(
	"tallyTags",
	ProgGuard,
	g.call,
	g
		.transition(ProgGuard)
		.params({ actor: ActorId, doc: DocId })
		.changes((u, p) => {
			const active = u.guard((r) => r.atom(Standing, { actor: p.actor, active: g.bool.of(true) }))
			return [
				u.insert(Tally, (r) => {
					const { t } = r.vars({ t: DocTag })
					return r
						.atom(Standing, { actor: p.actor, active: g.bool.of(true) })
						.atom(DocTag, { doc: p.doc, tag: t.tag, priority: t.priority })
						.project({ n: r.count(), s: r.sum(t.priority) })
				}),
				active.insert(TallyEnds, (r) => {
					const { t } = r.vars({ t: DocTag })
					return r
						.atom(DocTag, { doc: p.doc, tag: t.tag, priority: t.priority })
						.project({ n: r.count(), lo: r.min(t.priority), hi: r.max(t.priority) })
				})
			]
		}),
	[],
	[],
	() => []
)

export const countTags = g.updateProgram(
	"countTags",
	ProgGuard,
	g.call,
	g
		.transition(ProgGuard)
		.params({ actor: ActorId, doc: DocId })
		.changes((u, p) => [
			u.insert(TagCount, (r) => {
				const { t } = r.vars({ t: DocTag })
				return r
					.atom(DocTag, { doc: p.doc, tag: t.tag, priority: t.priority })
					.project({ tag: t.tag, n: r.count() })
			}),
			u.insert(ActorCount, (r) => {
				const { t } = r.vars({ t: DocTag })
				return r
					.atom(DocTag, { doc: p.doc, tag: t.tag, priority: t.priority })
					.project({ actor: p.actor, n: r.count() })
			})
		])
		.guard((r, p) => r.atom(Standing, { actor: p.actor, active: g.bool.of(true) })),
	[],
	[],
	() => []
)

export const readDocs = g
	.query("readDocs", ProgGuard)
	.scans(Doc)
	.rule((r) => {
		const { d } = r.vars({ d: Doc })
		return r.atom(Doc, { doc: d.doc, rev: d.rev, title: d.title }).project({ doc: d.doc, rev: d.rev, title: d.title })
	})
	.orderBy((h) => [g.asc(h.doc)])

export const readVersions = g
	.query("readVersions", ProgGuard)
	.scans(DocVersion)
	.rule((r) => {
		const { v } = r.vars({ v: DocVersion })
		return r
			.atom(DocVersion, { doc: v.doc, rev: v.rev, actor: v.actor })
			.project({ doc: v.doc, rev: v.rev, actor: v.actor })
	})
	.orderBy((h) => [g.asc(h.doc), g.asc(h.rev)])

export const readTags = g
	.query("readTags", ProgGuard)
	.scans(DocTag)
	.rule((r) => {
		const { t } = r.vars({ t: DocTag })
		return r.atom(DocTag, { doc: t.doc, tag: t.tag }).project({ doc: t.doc, tag: t.tag })
	})
	.orderBy((h) => [g.asc(h.doc), g.asc(h.tag)])

export const readLogs = g
	.query("readLogs", ProgGuard)
	.scans(DocLog)
	.rule((r) => {
		const { l } = r.vars({ l: DocLog })
		return r.atom(DocLog, { doc: l.doc, tag: l.tag }).project({ doc: l.doc, tag: l.tag })
	})
	.orderBy((h) => [g.asc(h.doc), g.asc(h.tag)])

const allRels = [
	Standing,
	Frozen,
	Doc,
	DocVersion,
	DocTag,
	DocLog,
	Tally,
	TallyGated,
	TallyEnds,
	TagCount,
	ActorCount
] as const

export const writer = g.principal(
	"writer",
	ProgGuard,
	[],
	[...allRels, readDocs, readVersions, readTags, readLogs],
	[seedStanding, seedFrozen, seedTags, publishDoc, publishDocManual, tallyTags, tallyBound, countTags],
	[],
	[],
	allRels.map((rel) => g.policy(rel, g.allTuples)),
	[],
	[]
)

export const app = g.loginRole("app", ProgGuard, [writer], 4, 10_000)
`

const expected: Printed = {
	rbHoldUrgent: ["100:1:Alpha"],
	rbHoldNormal: ["102:1:Beta"],
	rbFrozen: [],
	rbInactive: [],
	rbAbsent: [],
	docs: ["100:1:Alpha", "102:1:Beta"],
	versions: ["100:1:1", "102:1:1"],
	tags: ["100:urgent", "101:old", "102:plain", "103:old"],
	logs: ["100:10", "102:20"]
}

const clientProgram = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./program-guard.schema.g.js"`,
		`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(G.NodeDb.layer({ login: T.app, deploymentId: "guard", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })))).then((r) => r, (e) => ({ _tag: "Defect", e: String(e) }))`,
		`const p = G.principal(T.app.roles.writer, {})`,
		`const must = (label, r) => { if (r._tag !== "Success") throw new Error(label + ": " + JSON.stringify(r)); return r.success }`,
		`const standings = Array.from({ length: 200 }, (_, i) => ({ actor: BigInt(i + 1), active: i < 150 }))`,
		`must("seedStanding", await call(G.write(T.seedStanding, { rows: standings }, p)))`,
		`const frozens = [{ doc: 101n }, ...Array.from({ length: 199 }, (_, i) => ({ doc: BigInt(1000 + i) }))]`,
		`must("seedFrozen", await call(G.write(T.seedFrozen, { rows: frozens }, p)))`,
		`must("seedTags", await call(G.write(T.seedTags, { rows: [{ doc: 100n, tag: "old", priority: 1 }, { doc: 101n, tag: "old", priority: 1 }, { doc: 102n, tag: "old", priority: 1 }, { doc: 103n, tag: "old", priority: 1 }] }, p)))`,
		`const r1 = must("holdUrgent", await call(G.write(T.publishDoc, { actor: 1n, doc: 100n, rev: 1n, title: "Alpha", tags: [{ doc: 100n, tag: "urgent", priority: 9 }], dropTags: [{ doc: 100n, tag: "old" }] }, p)))`,
		`const r2 = must("holdNormal", await call(G.write(T.publishDoc, { actor: 1n, doc: 102n, rev: 1n, title: "Beta", tags: [{ doc: 102n, tag: "plain", priority: 2 }], dropTags: [{ doc: 102n, tag: "old" }] }, p)))`,
		`const r3 = must("failFrozen", await call(G.write(T.publishDoc, { actor: 1n, doc: 101n, rev: 1n, title: "BlockedFrozen", tags: [{ doc: 101n, tag: "urgent", priority: 9 }], dropTags: [{ doc: 101n, tag: "old" }] }, p)))`,
		`const r4 = must("failInactive", await call(G.write(T.publishDoc, { actor: 160n, doc: 103n, rev: 1n, title: "BlockedInactive", tags: [{ doc: 103n, tag: "urgent", priority: 9 }], dropTags: [{ doc: 103n, tag: "old" }] }, p)))`,
		`const r5 = must("failAbsent", await call(G.write(T.publishDoc, { actor: 999n, doc: 104n, rev: 1n, title: "BlockedAbsent", tags: [{ doc: 104n, tag: "urgent", priority: 9 }], dropTags: [] }, p)))`,
		`must("tallyAbsent", await call(G.write(T.tallyTags, { actor: 999n, doc: 100n }, p)))`,
		`must("countAbsent", await call(G.write(T.countTags, { actor: 999n, doc: 100n }, p)))`,
		`must("boundAbsent", await call(G.write(T.tallyBound, { actor: 999n, doc: 100n }, p)))`,
		`must("tallyInactive", await call(G.write(T.tallyTags, { actor: 160n, doc: 100n }, p)))`,
		`must("countInactive", await call(G.write(T.countTags, { actor: 160n, doc: 100n }, p)))`,
		`must("boundInactive", await call(G.write(T.tallyBound, { actor: 160n, doc: 100n }, p)))`,
		`const fmtDoc = (xs) => xs.map((x) => [x.doc, x.rev, x.title].join(":"))`,
		`const docs = fmtDoc(must("readDocs", await call(G.read(T.readDocs, {}, p))))`,
		`const versions = must("readVersions", await call(G.read(T.readVersions, {}, p))).map((x) => [x.doc, x.rev, x.actor].join(":"))`,
		`const tags = must("readTags", await call(G.read(T.readTags, {}, p))).map((x) => [x.doc, x.tag].join(":"))`,
		`const logs = must("readLogs", await call(G.read(T.readLogs, {}, p))).map((x) => [x.doc, x.tag].join(":"))`,
		`const fnOf = (w) => { const m = /"__grizzle__ProgGuard"\\.(w__[a-z0-9]+)/.exec(w.calls.writer.statement.text); if (!m) throw new Error("no fn: " + w.calls.writer.statement.text); return m[1] }`,
		`console.log(fnOf(T.publishDoc) + "|" + fnOf(T.publishDocManual))`,
		`console.log(JSON.stringify({ rbHoldUrgent: fmtDoc(r1.doc), rbHoldNormal: fmtDoc(r2.doc), rbFrozen: fmtDoc(r3.doc), rbInactive: fmtDoc(r4.doc), rbAbsent: fmtDoc(r5.doc), docs, versions, tags, logs }))`
	],
	"\n"
)

const adviceRe = regex("SET LOCAL pg_plan_advice\\.advice = E?'((?:[^'\\\\]|\\\\.)*)';", "g")
const intoVarRe = regex("\\s+INTO\\s+(?:STRICT\\s+)?[A-Za-z0-9_,\\s]+(?=\\s+FROM\\b)", "g")

/** Extracts every `(advice, selectSql)` pair for guarded split-reads inside a compiled write function. */
const advisedSelectsOf = (
	fnDef: string
): ReadonlyArray<{ readonly advice: string; readonly sql: string }> => {
	const lines = Str.split(fnDef, "\n")
	const out: Array<{ readonly advice: string; readonly sql: string }> = []
	for (let i = 0; i < lines.length; i += 1) {
		const line = lines[i] ?? ""
		const match = Arr.head(Arr.fromIterable(Str.matchAll(adviceRe)(line)))
		if (Option.isNone(match)) {
			continue
		}
		const advice = Str.replaceAll("''", "'")(Str.replaceAll("\\n", "\n")(match.value[1] ?? ""))
		if (advice === "") {
			continue
		}
		const nextLine = Str.trim(lines[i + 1] ?? "")
		if (!Str.startsWith("SELECT ")(nextLine) && !Str.startsWith("WITH ")(nextLine)) {
			continue
		}
		if (!Str.includes('"Standing"')(nextLine) && !Str.includes('"Frozen"')(nextLine)) {
			continue
		}
		const cleaned = Str.replace(intoVarRe, "")(Str.replaceAll(";", "")(nextLine))
		out.push({ advice, sql: cleaned })
	}
	return out
}

const bindParams = (sql: string, argNames: ReadonlyArray<readonly [string, string]>): string =>
	Arr.reduce(
		Arr.reverse(Arr.map(argNames, ([name, typ], idx) => [idx + 1, name, typ] as const)),
		sql,
		(acc, [i, _name, typ]) => {
			const value = Str.endsWith("[]")(typ)
				? `'{}'::${typ}`
				: typ === "bigint"
					? `${i === 1 ? 1 : 100}::int8`
					: "'Alpha'::text"
			return Str.replaceAll(`$${i}`, value)(acc)
		}
	)

const runScenario = (checkoutRoot: string, member: Parameters<typeof node>[3], database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-program-guard-" })
			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)
			yield* fs.writeFileString(`${dir}/program-guard.schema.ts`, schemaText)
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.deepEqual(
				[drafted.status, ...drafted.lines],
				[0, `migrations/${root}/1_init`],
				"migrate new drafts guarded write program schema"
			)
			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.deepEqual(
				[applied.status, ...applied.lines],
				[0, `migrations/${root}/1_init applied`],
				"migrate applies guarded write program schema"
			)

			const answered = yield* node(dir, clientProgram, [], member, database, asSuperuser)
			assert.equal(answered.status, 0, `the client: ${Arr.join(answered.lines, "; ")}`)
			const [fnGuarded, fnManual = ""] = Str.split(answered.lines[0] ?? "", "|")
			assert.ok(
				Str.startsWith("w__")(fnGuarded) && Str.startsWith("w__")(fnManual),
				`generated function names printed: ${answered.lines[0] ?? ""}`
			)
			assert.deepEqual(
				printedJson(answered),
				jsonOf(expected),
				"guarded multi-stratum write commits atomically when guard holds and mutates 0 rows across all strata when guard fails"
			)

			const written = (relation: string) =>
				rows(member, database, `SELECT t::text FROM "${root}"."${relation}" AS t ORDER BY 1`)
			assert.deepEqual(
				{
					tally: yield* written("Tally"),
					tallyGated: yield* written("TallyGated"),
					tallyEnds: yield* written("TallyEnds"),
					tagCount: yield* written("TagCount"),
					actorCount: yield* written("ActorCount")
				},
				{ tally: ["(0,0)"], tallyGated: [], tallyEnds: [], tagCount: [], actorCount: [] },
				"under a guard that fails, a grouped aggregation, one holding a min and a max and one read through a bound query write nothing; the hand-written conjunct onto a count and a sum writes its tuple of zeros"
			)
			const held = yield* node(
				dir,
				Arr.join(
					[
						...Arr.take(Str.split(clientProgram, "\n"), 6),
						`must("tallyHeld", await call(G.write(T.tallyTags, { actor: 1n, doc: 102n }, p)))`,
						`must("countHeld", await call(G.write(T.countTags, { actor: 1n, doc: 102n }, p)))`,
						`must("boundHeld", await call(G.write(T.tallyBound, { actor: 1n, doc: 102n }, p)))`
					],
					"\n"
				),
				[],
				member,
				database,
				asSuperuser
			)
			assert.equal(held.status, 0, `the client, the guard holding: ${Arr.join(held.lines, "; ")}`)
			assert.deepEqual(
				{
					tally: yield* written("Tally"),
					tallyGated: yield* written("TallyGated"),
					tallyEnds: yield* written("TallyEnds"),
					tagCount: yield* written("TagCount"),
					actorCount: yield* written("ActorCount")
				},
				{
					tally: ["(0,0)", "(1,2)"],
					tallyGated: ["(1,2)"],
					tallyEnds: ["(2,2,1)"],
					tagCount: ["(1,plain)"],
					actorCount: ["(1,1)"]
				},
				"under a guard that holds, each aggregation writes its tuple"
			)

			const guardedDefs = yield* rows(
				member,
				database,
				`SELECT pg_catalog.pg_get_functiondef(p.oid)
				 FROM pg_catalog.pg_proc p
				 JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
				 WHERE n.nspname = '__grizzle__${root}' AND p.proname = '${fnGuarded}'`
			)
			const manualDefs = yield* rows(
				member,
				database,
				`SELECT pg_catalog.pg_get_functiondef(p.oid)
				 FROM pg_catalog.pg_proc p
				 JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
				 WHERE n.nspname = '__grizzle__${root}' AND p.proname = '${fnManual}'`
			)
			assert.equal(guardedDefs.length, 1, "publishDoc function installed")
			assert.equal(manualDefs.length, 1, "publishDocManual function installed")
			const guardedDef = guardedDefs[0] ?? ""
			const manualDef = manualDefs[0] ?? ""
			assert.equal(
				Str.replaceAll(fnManual, fnGuarded)(manualDef),
				guardedDef,
				"publishDoc compiles to the exact same PL/pgSQL function body as publishDocManual (zero overhead)"
			)

			yield* rows(
				member,
				database,
				`ANALYZE "${root}"."Standing", "${root}"."Frozen", "${root}"."Doc", "${root}"."DocTag"`
			)

			const argRows = yield* rows(
				member,
				database,
				`SELECT COALESCE(p.proargnames[u.ord], '$' || u.ord::text) || '|' || pg_catalog.format_type(u.argtype, NULL)
				 FROM pg_catalog.pg_proc p
				 JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace,
				 LATERAL pg_catalog.unnest(p.proargtypes::oid[]) WITH ORDINALITY AS u(argtype, ord)
				 WHERE n.nspname = '__grizzle__${root}' AND p.proname = '${fnGuarded}'
				 ORDER BY u.ord`
			)
			const argPairs = Arr.map(argRows, (r) => {
				const parts = Str.split(r, "|")
				return [parts[0], parts[1] ?? ""] as const
			})

			const selects = advisedSelectsOf(guardedDef)
			assert.ok(
				selects.length > 0,
				`expected advised split-read SELECTs in w__publishDoc, got ${selects.length}`
			)
			let sawStandingIndexProbe = false
			let sawFrozenIndexProbe = false
			let sawInitPlanOrShared = false
			for (const entry of selects) {
				const boundSql = bindParams(entry.sql, argPairs)
				const explained = yield* rowsAdvised(
					member,
					database,
					entry.advice,
					`EXPLAIN (COSTS OFF, PLAN_ADVICE, FORMAT JSON) ${boundSql}`
				)
				const planText = Arr.join(explained, "\n")
				assert.ok(
					!Str.includes('"Node Type":"Seq Scan"')(planText) &&
						!Str.includes('"Node Type": "Seq Scan"')(planText),
					`expected zero Seq Scans in guarded split-read:\nsql=${boundSql}\nplan=${planText}`
				)
				assert.ok(
					!Str.includes("not matched")(planText) &&
						!Str.includes("failed")(planText) &&
						!Str.includes("conflicting")(planText),
					`expected 100% matched pg_plan_advice:\nadvice=${entry.advice}\nsql=${boundSql}\nplan=${planText}`
				)
				if (
					(Str.includes('"Node Type": "Index Scan"')(planText) ||
						Str.includes('"Node Type": "Index Only Scan"')(planText) ||
						Str.includes('"Node Type":"Index Scan"')(planText) ||
						Str.includes('"Node Type":"Index Only Scan"')(planText)) &&
					Str.includes('"Standing"')(planText)
				) {
					sawStandingIndexProbe = true
				}
				if (Str.includes('"Frozen"')(planText) && Str.includes("Index")(planText)) {
					sawFrozenIndexProbe = true
				}
				if (
					Str.includes("InitPlan")(planText) ||
					Str.includes("One-Time Filter")(planText) ||
					Str.includes("CTE Scan")(planText)
				) {
					sawInitPlanOrShared = true
				}
			}
			assert.ok(sawStandingIndexProbe, "Standing guard runs via O(log n) index probe")
			assert.ok(sawFrozenIndexProbe, "Frozen antijoin guard runs via O(log n) index probe")
			assert.ok(sawInitPlanOrShared, "shared guard evaluates via InitPlan / One-Time Filter / CTE")
		})
	)

/** Guarded multi-table, multi-stratum writes execute atomically with zero overhead and indexed PG19 plans. */
export const programGuardEnforcesAtomicallyWithIndexedPlansOnPg19 = property.exhaust(
	finite((source) =>
		source.draw(element(["3-stratum guarded publishDoc vs manual SQL, runtime, and EXPLAIN"]))
	),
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
						yield* runScenario(checkoutRoot, clone.member, clone.name).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, root))
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "t.guard and u.guard compile identically to manual per-change guards, write 0 rows across all strata on guard failure (a grouped aggregation and one holding a min or a max among them, the hand-written conjunct onto a count and a sum of no grouping term the one that writes), and execute with indexed plans and 100% matched plan advice on PG19"
		},
		box: "3-stratum multi-table write with t.guard (Standing + antijoin Frozen), u.guard multi-branch DocLog, lifted relation-parameter put/delete, unguarded readBack, and EXPLAIN verification",
		kept: [],
		kills: []
	}
)
