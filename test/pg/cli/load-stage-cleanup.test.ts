/**
 * End-to-end PostgreSQL 19 verification of `Lower.LoadApply.clearedStages` (Grizzle Bug #6):
 * after every `g.load` apply function (`a__*`) finishes, every staging table (`st__*` for each relation input AND the
 * parameter stage table when `guardsOverParams` is true) MUST hold 0 rows (`O(0)` persistent staging footprint), across:
 * - all-clean commit batch
 * - partial-refusal batch (domain prepass + FK / unique refusal alongside surviving docs)
 * - all-refused batch (prepass refusal and loop-law refusal)
 * - empty batch (`parents: [], children: []` / `entries: []`)
 * - stale-holder guarded batch
 * - repeated sequential loads on the same database
 * under BOTH `planAdvice: "off"` and `planAdvice: "on"` (with `pg_plan_advice` loaded).
 *
 * Oracle: `O(0)` post-commit staging footprint specification and exact base-table / refusal outcomes.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem } from "effect"
import {
	asSuperuser,
	dropRoles,
	grizzle,
	jsonOf,
	node,
	type Printed,
	printedJson,
	rows
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU a worker may spend building an empty template database for the load stage cleanup tests.
 *
 * @limitKind provisional
 * @owner the load stage cleanup PostgreSQL test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const emptyDb = Template.database({
	declaredIn: import.meta,
	name: "load-stage-cleanup-empty",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "LoadClean"

const configFor = (advice: "off" | "on"): string =>
	Arr.join(
		[
			`import type * as gConfig from "@bjornpagen/grizzle"`,
			`export default {`,
			`  modules: ["loadclean.schema.ts"],`,
			`  planAdvice: "${advice}",`,
			`  installer: "bootstrapSuperuser",`,
			`  retirements: []`,
			`} satisfies gConfig.Config`
		],
		"\n"
	)

const schemaSource = Arr.join(
	[
		`import * as g from "@bjornpagen/grizzle/schema"`,
		`const Name = g.str.bytes(64)`,
		`const Label = g.refinement("Label", g.str.matchingWithin(g.regex("^[a-z]+$"), 8))`,
		`const Parent = g.relation("Parent", { id: Name, code: Name, label: Label }, (p) => [p.id])`,
		`const Child = g.relation("Child", { id: Name, parent: Name, tag: Name }, (c) => [c.id])`,
		`const Claim = g.relation("Claim", { task: Name, holder: Name }, (c) => [c.task])`,
		`const Ended = g.relation("Ended", { task: Name, holder: Name }, (e) => [e.task])`,
		`const Entry = g.relation("Entry", { release: Name, item: Name, label: Label }, (e) => [e.release, e.item])`,
		`const parentCode = g.key("parentCode", g.hidden, g.on(Parent, (p) => [p.code]))`,
		`const childParent = g.inclusion("childParent", g.hidden, g.on(Child, (c) => [c.parent]), g.on(Parent, (p) => [p.id]))`,
		`export const ${root} = g.schema("${root}", [Parent, Child, Claim, Ended, Entry], [parentCode, childParent])`,
		`export const seed = g.updateProgram(`,
		`  "seed",`,
		`  ${root},`,
		`  g.call,`,
		`  g.transition(${root}).params({ claims: g.tuplesOf(Claim), parents: g.tuplesOf(Parent) }).changes((u, p) => [`,
		`    u.insert(Claim, p.claims),`,
		`    u.insert(Parent, p.parents)`,
		`  ]),`,
		`  [],`,
		`  [],`,
		`  () => []`,
		`)`,
		`export const loadGraph = g.updateProgram(`,
		`  "loadGraph",`,
		`  ${root},`,
		`  g.load,`,
		`  g.transition(${root}).params({ parents: g.tuplesOf(Parent), children: g.tuplesOf(Child) }).changes((u, p) => [`,
		`    u.insert(Parent, p.parents),`,
		`    u.insert(Child, p.children)`,
		`  ]),`,
		`  [],`,
		`  [],`,
		`  () => []`,
		`)`,
		`export const commitGuarded = g.updateProgram(`,
		`  "commitGuarded",`,
		`  ${root},`,
		`  g.load,`,
		`  g.transition(${root}).params({ task: Name, holder: Name, entries: g.tuplesOf(Entry) }).changes((u, p) => [`,
		`    u.insert(Ended, (r) =>`,
		`      r.atom(Claim, { task: p.task, holder: p.holder })`,
		`        .select(r.antijoin(Ended, { task: p.task }))`,
		`        .project({ task: p.task, holder: p.holder })`,
		`    ),`,
		`    u.insert(Entry, (r) => {`,
		`      const { q } = r.vars({ q: p.entries })`,
		`      return r`,
		`        .atom(p.entries, { release: q.release, item: q.item, label: q.label })`,
		`        .atom(Claim, { task: p.task, holder: p.holder })`,
		`        .select(r.antijoin(Ended, { task: p.task }))`,
		`        .project({ release: q.release, item: q.item, label: q.label })`,
		`    })`,
		`  ]),`,
		`  [],`,
		`  [],`,
		`  () => []`,
		`)`,
		`export const Loader = g.principal(`,
		`  "loader",`,
		`  ${root},`,
		`  [],`,
		`  [],`,
		`  [seed, loadGraph, commitGuarded],`,
		`  [],`,
		`  [],`,
		`  [`,
		`    g.policy(Parent, g.allTuples),`,
		`    g.policy(Child, g.allTuples),`,
		`    g.policy(Claim, g.allTuples),`,
		`    g.policy(Ended, g.allTuples),`,
		`    g.policy(Entry, g.allTuples)`,
		`  ],`,
		`  [],`,
		`  []`,
		`)`,
		`export const loaders = g.loginRole("loaders", ${root}, [Loader], 8, 10_000)`
	],
	"\n"
)

const appSource = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import pg from "pg"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./loadclean.schema.g.js"`,
		`const layer = G.NodeDb.layer({ login: T.loaders, deploymentId: "load-stage-cleanup", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
		`const run = (op) => Effect.runPromise(Effect.result(op.pipe(G.Deadline.within("60 seconds"), Effect.provide(layer))))`,
		`const who = G.principal(T.loaders.roles.loader, {})`,
		`const docTags = (r) => r._tag === "Success" && r.success.tag === "committed" ? r.success.documents.map((d) => d.tag === "Refused" ? "Refused:" + d.refusal._tag : d.tag) : [r._tag === "Success" ? "other" : r.failure._tag]`,
		`const db = new pg.Client()`,
		`await db.connect()`,
		`const stageTables = (await db.query(\`SELECT c.relname, EXISTS (SELECT 1 FROM pg_catalog.pg_attribute a WHERE a.attrelid = c.oid AND a.attname = '__document' AND NOT a.attisdropped) AS is_input FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '__grizzle__${root}' AND c.relkind = 'r' AND c.relname LIKE 'st\\_\\_%' ORDER BY c.relname\`)).rows`,
		`const nonZeroChecks = []`,
		`const checkEmpty = async (step) => {`,
		`  for (const st of stageTables) {`,
		`    const count = Number((await db.query(\`SELECT count(*)::int AS n FROM "__grizzle__${root}"."\${st.relname}"\`)).rows[0].n)`,
		`    if (count !== 0) nonZeroChecks.push({ step, table: st.relname, count })`,
		`  }`,
		`}`,
		`const seeded = await run(G.write(T.seed, { claims: [{ task: "t-clean", holder: "h1" }, { task: "t-partial", holder: "h1" }, { task: "t-allref", holder: "h1" }, { task: "t-empty", holder: "h1" }, { task: "t-stale", holder: "h1" }, { task: "t-seq-1", holder: "h1" }, { task: "t-seq-2", holder: "h1" }], parents: [{ id: "p0", code: "c0", label: "seed" }] }, who))`,
		`await checkEmpty("after-seed")`,
		`const graphClean = await run(G.load(T.loadGraph, {}, [{ parents: [{ id: "p1", code: "c1", label: "alpha" }], children: [{ id: "ch1", parent: "p1", tag: "t1" }] }, { parents: [{ id: "p2", code: "c2", label: "beta" }], children: [{ id: "ch2", parent: "p1", tag: "t2" }] }], who))`,
		`await checkEmpty("graph-clean")`,
		`const graphPartial = await run(G.load(T.loadGraph, {}, [{ parents: [{ id: "pbad", code: "cbad", label: "BAD" }], children: [] }, { parents: [{ id: "p3", code: "c3", label: "gamma" }], children: [{ id: "ch3", parent: "p3", tag: "t3" }] }, { parents: [], children: [{ id: "chmiss", parent: "missing", tag: "tmiss" }] }], who))`,
		`await checkEmpty("graph-partial")`,
		`const graphAllRef = await run(G.load(T.loadGraph, {}, [{ parents: [{ id: "pbad2", code: "cbad2", label: "NOPE" }], children: [] }, { parents: [{ id: "pdup", code: "c0", label: "dup" }], children: [] }], who))`,
		`await checkEmpty("graph-all-refused")`,
		`const graphEmpty = await run(G.load(T.loadGraph, {}, [{ parents: [], children: [] }], who))`,
		`await checkEmpty("graph-empty")`,
		`const graphSeq1 = await run(G.load(T.loadGraph, {}, [{ parents: [{ id: "p4", code: "c4", label: "delta" }], children: [{ id: "ch4", parent: "p4", tag: "t4" }] }], who))`,
		`await checkEmpty("graph-seq-1")`,
		`const graphSeq2 = await run(G.load(T.loadGraph, {}, [{ parents: [{ id: "p5", code: "c5", label: "eps" }], children: [{ id: "ch5", parent: "p5", tag: "t5" }] }], who))`,
		`await checkEmpty("graph-seq-2")`,
		`const guardedClean = await run(G.load(T.commitGuarded, { task: "t-clean", holder: "h1" }, [{ entries: [{ release: "r1", item: "i1", label: "ok" }, { release: "r1", item: "i2", label: "fine" }] }], who))`,
		`await checkEmpty("guarded-clean")`,
		`const guardedPartial = await run(G.load(T.commitGuarded, { task: "t-partial", holder: "h1" }, [{ entries: [{ release: "r2", item: "bad", label: "BAD" }] }, { entries: [{ release: "r2", item: "good", label: "good" }] }], who))`,
		`await checkEmpty("guarded-partial")`,
		`const guardedAllRef = await run(G.load(T.commitGuarded, { task: "t-allref", holder: "h1" }, [{ entries: [{ release: "r3", item: "bad", label: "BAD" }] }], who))`,
		`await checkEmpty("guarded-all-refused")`,
		`const guardedEmpty = await run(G.load(T.commitGuarded, { task: "t-empty", holder: "h1" }, [{ entries: [] }], who))`,
		`await checkEmpty("guarded-empty")`,
		`const guardedStale = await run(G.load(T.commitGuarded, { task: "t-stale", holder: "wrong" }, [{ entries: [{ release: "r4", item: "stale", label: "ok" }] }], who))`,
		`await checkEmpty("guarded-stale")`,
		`const guardedSeq1 = await run(G.load(T.commitGuarded, { task: "t-seq-1", holder: "h1" }, [{ entries: [{ release: "r5", item: "s1", label: "one" }] }], who))`,
		`await checkEmpty("guarded-seq-1")`,
		`const guardedSeq2 = await run(G.load(T.commitGuarded, { task: "t-seq-2", holder: "h1" }, [{ entries: [{ release: "r6", item: "s2", label: "two" }] }], who))`,
		`await checkEmpty("guarded-seq-2")`,
		`const parentsStage = (await db.query(\`SELECT c.relname FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid WHERE n.nspname = '__grizzle__${root}' AND c.relkind = 'r' AND c.relname LIKE 'st\\_\\_%' AND a.attname = 'code' AND NOT a.attisdropped\`)).rows[0].relname`,
		`const paramStage = stageTables.find((s) => !s.is_input).relname`,
		`const otherTx = new pg.Client()`,
		`await otherTx.connect()`,
		`await otherTx.query("BEGIN")`,
		`await otherTx.query(\`INSERT INTO "__grizzle__${root}"."\${parentsStage}" (__o, __document, __settled, "code", "id", "label") SELECT g, 1, false, 'other-c' || g, 'other-p' || g, 'ok' FROM pg_catalog.generate_series(1, 5) AS g\`)`,
		`const graphConcurrent = await run(G.load(T.loadGraph, {}, [{ parents: [{ id: "p6", code: "c6", label: "zeta" }], children: [{ id: "ch6", parent: "p6", tag: "t6" }] }], who))`,
		`const otherTxRemaining = Number((await otherTx.query(\`SELECT count(*)::int AS n FROM "__grizzle__${root}"."\${parentsStage}" WHERE __xact = pg_catalog.pg_current_xact_id()\`)).rows[0].n)`,
		`await checkEmpty("graph-concurrent-visible")`,
		`await otherTx.query("ROLLBACK")`,
		`await otherTx.end()`,
		`await checkEmpty("graph-concurrent-after-rollback")`,
		`await db.query("BEGIN")`,
		`await db.query(\`INSERT INTO "__grizzle__${root}"."\${parentsStage}" (__xact, __o, __document, __settled, "code", "id", "label") SELECT '3'::xid8, g, 1, false, 'bg-c' || g, 'bg-p' || g, 'ok' FROM pg_catalog.generate_series(1, 2000) AS g\`)`,
		`await db.query(\`ANALYZE "__grizzle__${root}"."\${parentsStage}"\`)`,
		`const inputDeletePlan = (await db.query(\`EXPLAIN (COSTS OFF) DELETE FROM "__grizzle__${root}"."\${parentsStage}" AS l__0 WHERE l__0.__xact = pg_catalog.pg_current_xact_id()\`)).rows.map((r) => r["QUERY PLAN"]).join("\\n")`,
		`await db.query(\`INSERT INTO "__grizzle__${root}"."\${paramStage}" (__xact, c__0, c__1) SELECT g::text::xid8, 'h', 't' FROM pg_catalog.generate_series(3, 2002) AS g\`)`,
		`await db.query(\`ANALYZE "__grizzle__${root}"."\${paramStage}"\`)`,
		`const paramDeletePlan = (await db.query(\`EXPLAIN (COSTS OFF) DELETE FROM "__grizzle__${root}"."\${paramStage}" AS l__0 WHERE l__0.__xact = pg_catalog.pg_current_xact_id()\`)).rows.map((r) => r["QUERY PLAN"]).join("\\n")`,
		`await db.query("ROLLBACK")`,
		`await checkEmpty("after-explain-rollback")`,
		`const parents = (await db.query('SELECT id, code, label FROM "${root}"."Parent" ORDER BY id')).rows`,
		`const children = (await db.query('SELECT id, parent, tag FROM "${root}"."Child" ORDER BY id')).rows`,
		`const ended = (await db.query('SELECT task, holder FROM "${root}"."Ended" ORDER BY task')).rows`,
		`const entries = (await db.query('SELECT release, item, label FROM "${root}"."Entry" ORDER BY release, item')).rows`,
		`await db.end()`,
		`console.log(JSON.stringify({`,
		`  stageTableCount: stageTables.length,`,
		`  inputStageCount: stageTables.filter((s) => s.is_input).length,`,
		`  paramStageCount: stageTables.filter((s) => !s.is_input).length,`,
		`  nonZeroChecks,`,
		`  seeded: seeded._tag,`,
		`  graphClean: docTags(graphClean),`,
		`  graphPartial: docTags(graphPartial),`,
		`  graphAllRef: docTags(graphAllRef),`,
		`  graphEmpty: docTags(graphEmpty),`,
		`  graphSeq1: docTags(graphSeq1),`,
		`  graphSeq2: docTags(graphSeq2),`,
		`  graphConcurrent: docTags(graphConcurrent),`,
		`  otherTxRemaining,`,
		`  inputDeleteUsesPkIndex: inputDeletePlan.includes("Index Scan using st__") && inputDeletePlan.includes("Index Cond: (__xact = pg_current_xact_id())") ? "yes" : inputDeletePlan,`,
		`  paramDeleteUsesPkIndex: paramDeletePlan.includes("Index Scan using st__") && paramDeletePlan.includes("Index Cond: (__xact = pg_current_xact_id())") ? "yes" : paramDeletePlan,`,
		`  guardedClean: docTags(guardedClean),`,
		`  guardedPartial: docTags(guardedPartial),`,
		`  guardedAllRef: docTags(guardedAllRef),`,
		`  guardedEmpty: docTags(guardedEmpty),`,
		`  guardedStale: docTags(guardedStale),`,
		`  guardedSeq1: docTags(guardedSeq1),`,
		`  guardedSeq2: docTags(guardedSeq2),`,
		`  parents,`,
		`  children,`,
		`  ended,`,
		`  entries`,
		`}))`
	],
	"\n"
)

const expected: Printed = {
	stageTableCount: 4,
	inputStageCount: 3,
	paramStageCount: 1,
	nonZeroChecks: [],
	seeded: "Success",
	graphClean: ["Applied", "Applied"],
	graphPartial: ["Refused:DomainRefused", "Applied", "Refused:Refused"],
	graphAllRef: ["Refused:DomainRefused", "Refused:Refused"],
	graphEmpty: ["Applied"],
	graphSeq1: ["Applied"],
	graphSeq2: ["Applied"],
	graphConcurrent: ["Applied"],
	otherTxRemaining: 5,
	inputDeleteUsesPkIndex: "yes",
	paramDeleteUsesPkIndex: "yes",
	guardedClean: ["Applied"],
	guardedPartial: ["Refused:DomainRefused", "Applied"],
	guardedAllRef: ["Refused:DomainRefused"],
	guardedEmpty: ["Applied"],
	guardedStale: ["Applied"],
	guardedSeq1: ["Applied"],
	guardedSeq2: ["Applied"],
	parents: [
		{ id: "p0", code: "c0", label: "seed" },
		{ id: "p1", code: "c1", label: "alpha" },
		{ id: "p2", code: "c2", label: "beta" },
		{ id: "p3", code: "c3", label: "gamma" },
		{ id: "p4", code: "c4", label: "delta" },
		{ id: "p5", code: "c5", label: "eps" },
		{ id: "p6", code: "c6", label: "zeta" }
	],
	children: [
		{ id: "ch1", parent: "p1", tag: "t1" },
		{ id: "ch2", parent: "p1", tag: "t2" },
		{ id: "ch3", parent: "p3", tag: "t3" },
		{ id: "ch4", parent: "p4", tag: "t4" },
		{ id: "ch5", parent: "p5", tag: "t5" },
		{ id: "ch6", parent: "p6", tag: "t6" }
	],
	ended: [
		{ task: "t-clean", holder: "h1" },
		{ task: "t-empty", holder: "h1" },
		{ task: "t-partial", holder: "h1" },
		{ task: "t-seq-1", holder: "h1" },
		{ task: "t-seq-2", holder: "h1" }
	],
	entries: [
		{ release: "r1", item: "i1", label: "ok" },
		{ release: "r1", item: "i2", label: "fine" },
		{ release: "r2", item: "good", label: "good" },
		{ release: "r5", item: "s1", label: "one" },
		{ release: "r6", item: "s2", label: "two" }
	]
}

/**
 * Every `st__*` input staging table and parameter staging table holds 0 rows after every `g.load` (all-clean,
 * partial-refusal, all-refused, empty, stale-holder, and repeated sequential batches) under both `planAdvice: "off"`
 * and `planAdvice: "on"`, while base-table commits and returned refusal records remain exact.
 */
export const loadsLeaveZeroRowsInAllStagingTables = property.exhaust(
	finite((source) => source.draw(element(["off", "on"] as const))),
	{
		needs: { db: Database.fresh(emptyDb), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			(advice) =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						yield* dropRoles(clone.member, clone.name, root)
						yield* Effect.scoped(
							Effect.gen(function* () {
								if (advice === "on") {
									yield* rows(
										clone.member,
										clone.name,
										`ALTER DATABASE "${clone.name}" SET session_preload_libraries = 'pg_plan_advice'`
									)
								}
								const fs = yield* FileSystem.FileSystem
								const dir = yield* fs.makeTempDirectoryScoped({
									prefix: "grizzle-load-stage-cleanup-"
								})
								yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configFor(advice))
								yield* fs.writeFileString(`${dir}/loadclean.schema.ts`, schemaSource)
								yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
								const cli = (argv: ReadonlyArray<string>) =>
									grizzle(checkoutRoot, dir, argv, clone.member, clone.name, asSuperuser)
								const generated = yield* cli(["generate", "grizzle.config.ts"])
								assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
								const drafted = yield* cli(["migrate", "new", "grizzle.config.ts", "init"])
								assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)
								const applied = yield* cli(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
								assert.equal(applied.status, 0, `migrate: ${Arr.join(applied.lines, "; ")}`)
								const answered = yield* node(
									dir,
									appSource,
									[],
									clone.member,
									clone.name,
									asSuperuser
								)
								assert.equal(answered.status, 0, `the app: ${Arr.join(answered.lines, "; ")}`)
								assert.deepEqual(
									printedJson(answered),
									jsonOf(expected),
									`planAdvice=${advice}: zero rows left in every input & parameter stage table after all load batches`
								)
							})
						).pipe(Effect.ensuring(dropRoles(clone.member, clone.name, root)))
					})
				),
		oracle: {
			kind: "specification",
			name: "Lower.LoadApply.clearedStages: 0 rows remain in every st__* input stage and parameter stage after a__ completes"
		},
		box: "multi-input loadGraph and guarded parameter-stage commitGuarded across all-clean, partial-refusal, all-refused, empty, stale-holder, and sequential batches under planAdvice off and on on PostgreSQL 19",
		show: (advice) => `planAdvice=${advice}`,
		kept: [],
		kills: []
	}
)
