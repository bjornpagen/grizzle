/**
 * A load's statements read its session tables whole, never once a row of something else: over the generic plan of every
 * guard, stratum, refill and check of a load file (test/support/load/explain.ts loadPlans, its session tables made empty
 * and never analysed as a load's session first plans them, no plan advice, as an installation of a provider without
 * pg_plan_advice runs it), no session table's scan is a probe (test/support/load/probes.ts): on a Nested Loop's inner
 * side, under a SubPlan, or taking a parameter of a row outside it, except under a Hash Join's inner Hash that takes
 * none, built once and kept across rescans. A probe is a document's row reading the apply's set, its cost the set's size
 * again for every row: the O(n²) a set-wise load exists to remove. Held over each load program of the bulk load's test
 * schemas, Shelf (shelf.fixtures.ts) and Lineage (reference.fixtures.ts), each statement's probes reported with its
 * text; and the law itself over plans of each standing, so a probe it misses fails here before any load file meets it.
 *
 * @module
 */
import { assert } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import { loadForm } from "#adapter/load/bind.ts"
import type { ServedLoad } from "#compiler/plan/load.ts"
import { lawNames } from "#test/pg/load/plans.dictionary.ts"
import { lineageAt, lineageTemplate } from "#test/pg/load/reference.fixtures.ts"
import { shelfAt, shelfTemplate } from "#test/pg/load/shelf.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { loadPlans, type PlanNode } from "#test/support/load/explain.ts"
import { refusedReadsOf } from "#test/support/load/probes.ts"
import { servedLoadsOf } from "#test/support/served-load.ts"
import { ownerSession, Substrate, type SubstrateCase } from "#test/support/substrate/substrate.ts"

/** The load files the law is held over: each test schema's loaded member. */
type Situation = "Shelf's load file" | "Lineage's load file"

const situationGen: Gen<Situation> = element(["Shelf's load file", "Lineage's load file"] as const)

/** The loaded member of `installed`'s login: Shelf's `load`, Lineage's one loaded member. */
const loadOf = (situation: Situation, installed: Installed) =>
	Effect.gen(function* () {
		const login =
			situation === "Shelf's load file"
				? shelfAt(installed.declared).login
				: lineageAt(installed.declared).login
		const loads = yield* servedLoadsOf(installed, login, login.workload)
		const served = Option.getOrThrow(Arr.head(loads))
		const load: ServedLoad = { ...served, advise: { kind: "absent" } }
		return load
	})

/** The law over one installation's load file: every statement's probes, by its text. */
const probedIn = (situation: Situation, side: SubstrateCase<Installed>) =>
	Effect.provideService(
		Effect.gen(function* () {
			const s = yield* Substrate
			const load = yield* loadOf(situation, side.value)
			const explainer = yield* s.session({ ...ownerSession(), label: "the explainer" })
			const plans = yield* loadPlans(explainer, loadForm(load, new Set()).form)
			return Arr.flatMap(plans, ({ text, plan }) => {
				const probes = refusedReadsOf(plan)
				return probes.length === 0
					? []
					: [`${Arr.join(probes, "; ")} in ${Str.slice(0, 240)(text)}`]
			})
		}),
		Substrate,
		side.substrate
	).pipe(Effect.scoped, bounded)

export const aLoadsStatementsReadItsSessionTablesWholeNeverOnceARow = property.exhaust(
	finite(situationGen),
	{
		needs: { shelf: Substrate.fresh(shelfTemplate), lineage: Substrate.fresh(lineageTemplate) },
		box: "the generic plan of every statement of each test schema's load file, no plan advice",
		situations: ["Shelf's load file", "Lineage's load file"],
		check:
			({ shelf, lineage }, c: Case<Situation>) =>
			(situation) =>
				Effect.gen(function* () {
					c.note(situation)
					const side = yield* situation === "Shelf's load file" ? shelf : lineage
					const probes = yield* probedIn(situation, side)
					assert.deepEqual(
						probes,
						[],
						"no statement probes a session table once a row of another relation"
					)
				}),
		oracle: {
			kind: "specification",
			name: "EXPLAIN (GENERIC_PLAN, FORMAT JSON) of the load file's statements over its session tables"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/load/checks.ts",
				original:
					'\t\t\t\t\t\tfirst: { kind: "table", table: w.twin, alias: twin },\n\t\t\t\t\t\tsteps: [\n\t\t\t\t\t\t\t{\n\t\t\t\t\t\t\t\tkind: "on",\n\t\t\t\t\t\t\t\tsource: { kind: "table", table: w.table, alias: row },',
				replacement:
					'\t\t\t\t\t\tfirst: { kind: "table", table: w.table, alias: row },\n\t\t\t\t\t\tsteps: [\n\t\t\t\t\t\t\t{\n\t\t\t\t\t\t\t\tkind: "on",\n\t\t\t\t\t\t\t\tsource: { kind: "table", table: w.twin, alias: twin },',
				why: "A delta CTE driven by the stored table probes the twin at each stored row's key, a session table read once a row; the binder refuses it at compile (a twin bound as an inner keyed read), so the load file is never generated."
			},
			{
				file: "packages/engine/src/load/checks.ts",
				original: "...stamped.map((c) => eq(col(at, c), col(landed, c)))",
				replacement:
					'...stamped.map((c) => exists(writtenSublink, () => simpleSelect([], [{ kind: "table", table: defined(twin, "a twin").table, alias: "load_i" }], [eq(col("load_i", c), col(at, c))])))',
				why: "A stands check that reads the twin of a key holding a stamped instant (Shelf's Stamp) in a correlated EXISTS, once for every stored row it tries, scans a session table in a parameterized subtree."
			},
			{
				file: "packages/engine/src/load/compile.ts",
				original:
					'\t\t\tusing: [],\n\t\t\twhere: [\n\t\t\t\tge(\n\t\t\t\t\tcol("s", stageOrdinals.document),\n\t\t\t\t\tsubquery(writtenSublink, () =>\n\t\t\t\t\t\toperandSelect(\n\t\t\t\t\t\t\tprovedCore("oneRow", [targetAs(col("c", "document"), "document")], [cteRefAs(cut, "c")], [])\n\t\t\t\t\t\t)\n\t\t\t\t\t)\n\t\t\t\t)\n\t\t\t],',
				replacement:
					'\t\t\tusing: [cteRefAs(cut, "c")],\n\t\t\twhere: [ge(col("s", stageOrdinals.document), col("c", "document"))],',
				why: "The cut's DELETE of each stage joined to the cut's one row puts each stage on a nested loop's inner side, read once a row of the cut."
			}
		]
	}
)

/** A plan node of the law's own cases: a node type, its relation and alias, its children, its relationship and conditions. */
const node = (
	type: string,
	at: Readonly<Record<string, string>>,
	plans: ReadonlyArray<PlanNode>
): PlanNode => ({ "Node Type": type, ...at, Plans: plans }) as PlanNode

/** A scan of a session table (`grizzle_s_stage`) or a stored one, as `alias`, in `relationship`, with its conditions. */
const scan = (
	relation: string,
	alias: string,
	relationship: string,
	conditions: Readonly<Record<string, string>>
) =>
	node(
		Str.startsWith("grizzle_")(relation) ? "Seq Scan" : "Index Scan",
		{ "Relation Name": relation, Alias: alias, "Parent Relationship": relationship, ...conditions },
		[]
	)

/** The law's cases: a plan of each standing a session table's scan may have, and the probes the law names in it. */
const lawCases = {
	"a session table hashed under a SubPlan, built once": {
		plan: node("Index Scan", { "Relation Name": "book", Alias: "b" }, [
			node(
				"Hash Join",
				{
					"Parent Relationship": "SubPlan",
					"Subplan Name": "SubPlan 1",
					"Hash Cond": "(e.n = s.n)"
				},
				[
					scan("edition", "e", "Outer", { Filter: "(e.book = b.book)" }),
					node("Hash", { "Parent Relationship": "Inner" }, [
						scan("grizzle_s_stage", "s", "Outer", {})
					])
				]
			)
		]),
		probes: []
	},
	"a session table scanned under a SubPlan": {
		plan: node("Index Scan", { "Relation Name": "book", Alias: "b" }, [
			scan("grizzle_s_stage", "s", "SubPlan", { Filter: "(s.book = b.book)" })
		]),
		probes: ["SubPlan over grizzle_s_stage"]
	},
	"a session table on a Nested Loop's inner side": {
		plan: node("Nested Loop", {}, [
			scan("book", "b", "Outer", {}),
			scan("grizzle_s_stage", "s", "Inner", { Filter: "(s.book = b.book)" })
		]),
		probes: ["Nested Loop inner over grizzle_s_stage"]
	},
	"a session table hashed with a parameter of the row outside it": {
		plan: node("Index Scan", { "Relation Name": "book", Alias: "b" }, [
			node(
				"Hash Join",
				{
					"Parent Relationship": "SubPlan",
					"Subplan Name": "SubPlan 1",
					"Hash Cond": "(e.n = s.n)"
				},
				[
					scan("edition", "e", "Outer", {}),
					node("Hash", { "Parent Relationship": "Inner" }, [
						scan("grizzle_s_stage", "s", "Outer", { Filter: "(s.book = b.book)" })
					])
				]
			)
		]),
		probes: ["SubPlan 1 over grizzle_s_stage"]
	},
	"a session table hashed into a DISTINCT on a Nested Loop's inner side, built once": {
		plan: node("Index Scan", { "Relation Name": "book", Alias: "b" }, [
			node(
				"Nested Loop",
				{
					"Parent Relationship": "SubPlan",
					"Subplan Name": "SubPlan 1",
					"Join Filter": "(e.n = s.n)"
				},
				[
					node("Limit", { "Parent Relationship": "Outer" }, [
						scan("edition", "e", "Outer", { Filter: "(e.book = b.book)" })
					]),
					node("Aggregate", { "Parent Relationship": "Inner", Strategy: "Hashed" }, [
						scan("grizzle_s_stage", "s", "Outer", {})
					])
				]
			)
		]),
		probes: []
	},
	"a session table on a Nested Loop's inner side beside a one-row plain aggregate": {
		plan: node("Nested Loop", {}, [
			node("Aggregate", { "Parent Relationship": "Outer", Strategy: "Plain" }, [
				scan("grizzle_s_carrier", "c", "Outer", {})
			]),
			node("Aggregate", { "Parent Relationship": "Inner", Strategy: "Plain" }, [
				scan("grizzle_s_stage", "s", "Outer", {})
			])
		]),
		probes: []
	},
	"a session table written on a Nested Loop's inner side, never scanned": {
		plan: node("Nested Loop", {}, [
			scan("book", "b", "Outer", {}),
			node(
				"ModifyTable",
				{
					"Parent Relationship": "Inner",
					Operation: "Insert",
					"Relation Name": "grizzle_s_stage",
					Alias: "s"
				},
				[node("Result", { "Parent Relationship": "Outer" }, [])]
			)
		]),
		probes: []
	},
	"a session table read by an uncorrelated InitPlan under a SubPlan, once": {
		plan: node("Index Scan", { "Relation Name": "book", Alias: "b" }, [
			node(
				"Result",
				{
					"Parent Relationship": "SubPlan",
					"Subplan Name": "SubPlan 1",
					"One-Time Filter": "(InitPlan 2).col1"
				},
				[
					node(
						"Aggregate",
						{ "Parent Relationship": "InitPlan", "Subplan Name": "CTE r9", Strategy: "Plain" },
						[scan("grizzle_s_stage", "s", "Outer", {})]
					)
				]
			)
		]),
		probes: []
	},
	"a stored relation read whole by a Seq Scan": {
		plan: node("Hash Join", { "Hash Cond": "(b.book = s.book)" }, [
			node("Seq Scan", { "Relation Name": "book", Alias: "b", "Parent Relationship": "Outer" }, []),
			node("Hash", { "Parent Relationship": "Inner" }, [scan("grizzle_s_stage", "s", "Outer", {})])
		]),
		probes: ["whole read of book"]
	},
	"a stored relation hashed whole for a session table's join": {
		plan: node("Hash Join", { "Hash Cond": "(s.book = b.book)" }, [
			scan("grizzle_s_stage", "s", "Outer", {}),
			node("Hash", { "Parent Relationship": "Inner" }, [
				node(
					"Seq Scan",
					{ "Relation Name": "book", Alias: "b", "Parent Relationship": "Outer" },
					[]
				)
			])
		]),
		probes: ["whole read of book"]
	},
	"a session table hashed under a SubPlan, a cast's schema-qualified type in its condition": {
		plan: node("Index Scan", { "Relation Name": "book", Alias: "b" }, [
			node(
				"Hash Join",
				{
					"Parent Relationship": "SubPlan",
					"Subplan Name": "SubPlan 1",
					"Hash Cond": "((e.n)::gzt_install.__domain_n = s.n)"
				},
				[
					scan("edition", "e", "Outer", {}),
					node("Hash", { "Parent Relationship": "Inner" }, [
						scan("grizzle_s_stage", "s", "Outer", {
							Filter: '((s.text)::"gzt_install"."__text_t" IS NOT NULL)'
						})
					])
				]
			)
		]),
		probes: []
	},
	"a CTE over a session table scanned on a Nested Loop's inner side": {
		plan: node("Nested Loop", {}, [
			node(
				"Aggregate",
				{ "Parent Relationship": "InitPlan", "Subplan Name": "CTE r9", Strategy: "Plain" },
				[scan("grizzle_s_stage", "s", "Outer", {})]
			),
			scan("book", "b", "Outer", {}),
			node("CTE Scan", { "Parent Relationship": "Inner", "CTE Name": "r9", Alias: "r9" }, [])
		]),
		probes: ["Nested Loop inner over CTE r9"]
	},
	"a session table read by a parameter-free InitPlan under a rescanned LATERAL, once": {
		plan: node("Nested Loop", {}, [
			scan("book", "b", "Outer", {}),
			node(
				"Subquery Scan",
				{ "Parent Relationship": "Inner", Alias: "l", Filter: "(l.book = b.book)" },
				[
					node(
						"Result",
						{ "Parent Relationship": "Subquery", "One-Time Filter": "(InitPlan 1).col1" },
						[
							node(
								"Aggregate",
								{
									"Parent Relationship": "InitPlan",
									"Subplan Name": "InitPlan 1",
									Strategy: "Plain"
								},
								[scan("grizzle_d_delta", "d", "Outer", {})]
							)
						]
					)
				]
			)
		]),
		probes: []
	},
	"a session table scanned once, a statement's own parameter aside": {
		plan: node("Hash Join", { "Hash Cond": "(e.book = s.book)" }, [
			scan("edition", "e", "Outer", { Filter: "(e.n > $1)" }),
			node("Hash", { "Parent Relationship": "Inner" }, [scan("grizzle_s_stage", "s", "Outer", {})])
		]),
		probes: []
	}
} as const

type LawCase = keyof typeof lawCases

export const aProbeIsASessionTablesScanThatRunsOnceARowOfAnotherRelation = property.exhaust(
	finite(word(lawNames)),
	{
		needs: {},
		box: "a plan of each standing a session table's scan may have under the probe law",
		situations: [
			"a session table hashed under a SubPlan, built once",
			"a session table scanned under a SubPlan",
			"a session table on a Nested Loop's inner side",
			"a session table hashed with a parameter of the row outside it",
			"a session table scanned once, a statement's own parameter aside",
			"a session table hashed into a DISTINCT on a Nested Loop's inner side, built once",
			"a session table on a Nested Loop's inner side beside a one-row plain aggregate",
			"a session table written on a Nested Loop's inner side, never scanned",
			"a session table read by an uncorrelated InitPlan under a SubPlan, once",
			"a stored relation read whole by a Seq Scan",
			"a stored relation hashed whole for a session table's join",
			"a session table hashed under a SubPlan, a cast's schema-qualified type in its condition",
			"a CTE over a session table scanned on a Nested Loop's inner side",
			"a session table read by a parameter-free InitPlan under a rescanned LATERAL, once"
		],
		check: (_, c: Case<LawCase>) => (name) =>
			Effect.sync(() => {
				c.note(name)
				assert.deepEqual(refusedReadsOf(lawCases[name].plan), [...lawCases[name].probes], name)
			}),
		oracle: {
			kind: "specification",
			name: "PostgreSQL's rescan of a plan's inner side, SubPlan and Hash (nodeHashjoin.c)"
		},
		kept: [],
		kills: [
			{
				file: "test/support/load/probes.ts",
				original: '\t\t? { kind: "once" }\n\t\t: child["Parent Relationship"] === "SubPlan"',
				replacement: '\t\t? standing\n\t\t: child["Parent Relationship"] === "SubPlan"',
				why: "A law that does not count a parameter-free inner Hash as built once names the probe P1's judge sub-links are allowed to keep."
			},
			{
				file: "test/support/load/probes.ts",
				original: '\t(node["Node Type"] === "Aggregate" && node.Strategy === "Hashed")',
				replacement: "\tfalse",
				why: "A law that counts a parameter-free hashed DISTINCT on a Nested Loop's inner side as scanned once a row names the probe H's positive EXISTS rewrite is built to remove."
			},
			{
				file: "test/support/load/probes.ts",
				original:
					'\t(node["Node Type"] === "Aggregate" &&\n\t\tnode.Strategy === "Plain" &&\n\t\tnode["Group Key"] === undefined) ||',
				replacement: "\tfalse ||",
				why: "A law that counts a Nested Loop's inner side beside a one-row plain aggregate (a carrier's fills, a cross join of two ungrouped counts) as read once a row names a probe that runs once."
			},
			{
				file: "test/support/load/probes.ts",
				original: 'const scans = (node: Read): boolean => Str.endsWith(" Scan")(node["Node Type"])',
				replacement: "const scans = (node: Read): boolean => node !== undefined",
				why: "A law that counts a ModifyTable's target as a scan names a probe where a statement only writes the session table (C's refill deltas, r415 and r109)."
			},
			{
				file: "test/support/load/probes.ts",
				original:
					'\t(keeps(child) || child["Parent Relationship"] === "InitPlan") && !parameterized(child)',
				replacement: "\tkeeps(child) && !parameterized(child)",
				why: "A law that counts an uncorrelated InitPlan (a CTE's, B's r9; B and C's credit map) under a SubPlan as run once a row names a probe that runs once a statement."
			},
			{
				file: "test/support/load/probes.ts",
				original: '\t\tnode["Node Type"] === "Seq Scan" &&\n\t\trelation !== undefined &&',
				replacement: '\t\tnode["Node Type"] === "Index Scan" &&\n\t\trelation !== undefined &&',
				why: "A law that reads no Seq Scan of a stored relation as whole passes a load that hashes or scans the store whole, its cost the relation's size (C's refill MERGE, hashing a stored relation from the planner's ten-page floor)."
			},
			{
				file: "test/support/load/probes.ts",
				original: '/(?<![:\\w$".])(?:',
				replacement: "/(?:",
				why: "A law that reads a cast's schema-qualified type (`::schema.type`) as a reference to a relation outside the subtree counts a parameter-free hash as parameterized (A's r124, r154, r241 and r345)."
			},
			{
				file: "test/support/load/probes.ts",
				original:
					'\t\t: node["Node Type"] === "CTE Scan" && cte !== undefined && sessionCtes.has(cte)',
				replacement:
					'\t\t: node["Node Type"] === "CTE Scan" && cte !== undefined && !sessionCtes.has(cte)',
				why: "A law that takes a CTE's once-run producing subtree for its reads passes a CTE Scan of a session table's CTE on a Nested Loop's inner side, its tuplestore reread once a row."
			}
		]
	}
)
