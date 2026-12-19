/**
 * End-to-end verification on stock PostgreSQL 19 of constant (`OneRow` and `JoinRegion` scalar-parameter)
 * `EXISTS`/`NOT EXISTS` probes (`Plan.Node.ByImport`) and select-list existence marks (`Plan.Node.MarkByImport`)
 * over imported relations (`g.import`), across both `planAdvice: "on"` and `planAdvice: "off"`.
 *
 * Covers:
 * - Exact Blueprint `Publishing.saveBlueprint` shape: single-row scalar-parameter `u.insert(Blueprint, (r) => r.project(...))`
 *   triggering cross-installation plain FK refusal probes (single-column key and composite multi-column key -> 23503),
 *   filtered set-wise `g.inclusion` probes (-> 23514), and `g.denialConstraint` probes (-> 23514) via `InternalsRole`
 *   law judges reading the dedicated consumer law barrier view;
 * - Standalone `g.query` programs probing imported relations purely from scalar parameters: single-column base import
 *   (`EXISTS` / `NOT EXISTS`), composite-key prefix probe, derived import (`KeyedDerivedImport`), multiple constant
 *   probes against the same barrier view in one statement, `JoinRegion` combining a local scan + constant import probe,
 *   and `JoinRegion` combining an `ImportView` FROM scan + constant import probe on the same barrier view;
 * - Select-list existence marks (`DJoin DMark` -> `MarkByImport`): both correlated and scalar-parameter marks over
 *   imported relations, including a mark sharing the same barrier view as a FROM `ImportView`;
 * - Under `planAdvice: "on"`: verifies every law judge advises `INDEX_SCAN` with zero `SEQ_SCAN`, every prepared query
 *   executes 7 times (custom plans 1-5 + generic plans 6-7) under `pg_plan_advice.feedback_warnings = on` with zero
 *   unmatched/failed advice warnings, and `EXPLAIN (PLAN_ADVICE, FORMAT JSON)` uses zero `Seq Scan`s.
 *
 * Oracle: relational algebra over seeded rows, PostgreSQL 19 SQLSTATE/DETAIL enforcement, and PostgreSQL 19
 * `pg_plan_advice` feedback (`feedback_warnings = on` and `EXPLAIN (PLAN_ADVICE, FORMAT JSON)`).
 */

import {
	isArray,
	isNumber,
	itemsOf,
	type Json,
	member as memberAt,
	parseJson
} from "@bjornpagen/grizzle-oracle/json"
import { assert, defined } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Data, Effect, FileSystem, Option, String as Str } from "effect"
import {
	asSuperuser,
	begin,
	client,
	dropRoles,
	grizzle,
	node,
	query,
	readRole,
	rows
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind measured
 * @evidence matches the empty database template budget of test/pg/cli/laws-over-imports.test.ts.
 * @scope one template build of an empty database on one member
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "const-import-probe",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const pubRoot = "ConstImpPub"
const conRoot = "ConstImpCon"

const configText = (
	planAdvice: "off" | "on"
) => `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["consumer.schema.ts", "grants.schema.ts", "publisher.schema.ts"],
	planAdvice: "${planAdvice}",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

const publisherSchema = `import * as g from "@bjornpagen/grizzle/schema"

const Label = g.str.bytes(64)

export const Edition = g.relation(
	"Edition",
	{ editionId: g.int8, label: Label, active: g.bool },
	(e) => [e.editionId]
)

export const Framework = g.relation(
	"Framework",
	{ orgId: g.int8, frameworkId: g.int8, maxWeight: g.int4, active: g.bool },
	(f) => [f.orgId, f.frameworkId]
)

export const ActiveFramework = g.derivedRelationKeyed(
	"ActiveFramework",
	(r) => {
		const { f } = r.vars({ f: Framework })
		return r
			.atom(Framework, {
				orgId: f.orgId,
				frameworkId: f.frameworkId,
				maxWeight: f.maxWeight,
				active: f.active
			})
			.select(g.eq(f.active, true))
			.project({ orgId: f.orgId, frameworkId: f.frameworkId, maxWeight: f.maxWeight })
	},
	(row) => [row.orgId, row.frameworkId]
)

export const editions = g.publish("editions", Edition, (e) => [e.editionId, e.label, e.active])
export const frameworks = g.publish("frameworks", Framework, (f) => [
	f.orgId,
	f.frameworkId,
	f.maxWeight,
	f.active
])
export const activeFrameworks = g.publish("activeFrameworks", ActiveFramework, (f) => [
	f.orgId,
	f.frameworkId,
	f.maxWeight
])

export const ConstImpPub = g.schema(
	"ConstImpPub",
	[Edition, Framework, ActiveFramework],
	[editions, frameworks, activeFrameworks]
)

export const savePubData = g.updateProgram(
	"savePubData",
	ConstImpPub,
	g.call,
	g
		.transition(ConstImpPub)
		.params({ editions: g.tuplesOf(Edition), frameworks: g.tuplesOf(Framework) })
		.changes((u, p) => [u.insert(Edition, p.editions), u.insert(Framework, p.frameworks)]),
	[],
	[],
	() => []
)

export const editor = g.principal(
	"editor",
	ConstImpPub,
	[],
	[],
	[savePubData],
	[],
	[],
	[g.policy(Edition, g.allTuples), g.policy(Framework, g.allTuples)],
	[],
	[]
)

export const pub_app = g.loginRole("pub_app", ConstImpPub, [editor], 4, 10_000)
`

const grantsSchema = `import * as g from "@bjornpagen/grizzle/schema"
import { builder } from "./consumer.schema.ts"
import { activeFrameworks, editions, frameworks } from "./publisher.schema.ts"

export const editionsGrant = g.grant(editions, [builder])
export const frameworksGrant = g.grant(frameworks, [builder])
export const activeFrameworksGrant = g.grant(activeFrameworks, [builder])
`

const consumerSchema = `import * as g from "@bjornpagen/grizzle/schema"
import { activeFrameworks, editions, frameworks } from "./publisher.schema.ts"

export const ImportedEdition = g.import(
	"Edition",
	{ publication: editions, definition: g.sameBundle },
	(p) => [p.editionId, p.label, p.active],
	(e) => [e.editionId]
)

export const ImportedFramework = g.import(
	"Framework",
	{ publication: frameworks, definition: g.sameBundle },
	(p) => [p.orgId, p.frameworkId, p.maxWeight, p.active],
	(f) => [f.orgId, f.frameworkId]
)

export const ImportedActiveFramework = g.import(
	"ActiveFramework",
	{ publication: activeFrameworks, definition: g.sameBundle },
	(p) => [p.orgId, p.frameworkId, p.maxWeight],
	(f) => [f.orgId, f.frameworkId]
)

export const Blueprint = g.relation(
	"Blueprint",
	{
		blueprintId: g.int8,
		editionId: g.int8,
		orgId: g.int8,
		frameworkId: g.int8,
		weight: g.int4
	},
	(b) => [b.blueprintId]
)

export const ConstImpCon = g.schema(
	"ConstImpCon",
	[ImportedEdition, ImportedFramework, ImportedActiveFramework, Blueprint],
	[
		g.inclusion(
			"BlueprintEdition",
			g.hidden,
			g.on(Blueprint, (b) => [b.editionId]),
			g.on(ImportedEdition, (e) => [e.editionId])
		),
		g.inclusion(
			"BlueprintFramework",
			g.hidden,
			g.on(Blueprint, (b) => [b.orgId, b.frameworkId]),
			g.on(ImportedFramework, (f) => [f.orgId, f.frameworkId])
		),
		g.inclusion(
			"BlueprintActiveEdition",
			g.hidden,
			g.on(Blueprint, (b) => [b.editionId]),
			g.on(g.select(ImportedEdition, (e) => g.eq(e.active, true)), (e) => [e.editionId])
		),
		g.denialConstraint("BlueprintWeightCap", g.hidden, (r) => {
			const { b, f } = r.vars({ b: Blueprint, f: ImportedFramework })
			return r
				.atom(Blueprint, {
					blueprintId: b.blueprintId,
					orgId: b.orgId,
					frameworkId: b.frameworkId,
					weight: b.weight
				})
				.atom(ImportedFramework, {
					orgId: b.orgId,
					frameworkId: b.frameworkId,
					maxWeight: f.maxWeight
				})
				.select(g.gt(b.weight, f.maxWeight))
				.project({ blueprintId: b.blueprintId })
		})
	]
)

export const saveBlueprint = g.updateProgram(
	"saveBlueprint",
	ConstImpCon,
	g.call,
	g
		.transition(ConstImpCon)
		.params({
			blueprintId: g.int8,
			editionId: g.int8,
			orgId: g.int8,
			frameworkId: g.int8,
			weight: g.int4
		})
		.changes((u, p) => [
			u.insert(Blueprint, (r) =>
				r.project({
					blueprintId: p.blueprintId,
					editionId: p.editionId,
					orgId: p.orgId,
					frameworkId: p.frameworkId,
					weight: p.weight
				})
			)
		]),
	[],
	[],
	() => []
)

export const checkEditionExists = g
	.query("checkEditionExists", ConstImpCon)
	.params({ editionId: g.int8 })
	.rule((r, p) =>
		r.select(r.semijoin(ImportedEdition, { editionId: p.editionId })).project({
			editionId: p.editionId
		})
	)

export const checkEditionAbsent = g
	.query("checkEditionAbsent", ConstImpCon)
	.params({ editionId: g.int8 })
	.rule((r, p) =>
		r.select(r.antijoin(ImportedEdition, { editionId: p.editionId })).project({
			editionId: p.editionId
		})
	)

export const checkBothEditions = g
	.query("checkBothEditions", ConstImpCon)
	.params({ firstId: g.int8, secondId: g.int8 })
	.rule((r, p) =>
		r
			.select(
				g.and(
					r.semijoin(ImportedEdition, { editionId: p.firstId }),
					r.semijoin(ImportedEdition, { editionId: p.secondId })
				)
			)
			.project({ ok: g.bool.of(true) })
	)

export const checkFrameworkPrefix = g
	.query("checkFrameworkPrefix", ConstImpCon)
	.params({ orgId: g.int8 })
	.rule((r, p) =>
		r.select(r.semijoin(ImportedFramework, { orgId: p.orgId })).project({ orgId: p.orgId })
	)

export const checkDerivedExists = g
	.query("checkDerivedExists", ConstImpCon)
	.params({ orgId: g.int8, frameworkId: g.int8 })
	.rule((r, p) =>
		r
			.select(
				r.semijoin(ImportedActiveFramework, { orgId: p.orgId, frameworkId: p.frameworkId })
			)
			.project({ orgId: p.orgId, frameworkId: p.frameworkId })
	)

export const blueprintsIfEdition = g
	.query("blueprintsIfEdition", ConstImpCon)
	.params({ blueprintId: g.int8, editionId: g.int8 })
	.rule((r, p) => {
		const { b } = r.vars({ b: Blueprint })
		return r
			.atom(Blueprint, { blueprintId: p.blueprintId, weight: b.weight })
			.select(r.semijoin(ImportedEdition, { editionId: p.editionId }))
			.project({ blueprintId: p.blueprintId, weight: b.weight })
	})

export const editionWithSecondProbe = g
	.query("editionWithSecondProbe", ConstImpCon)
	.params({ editionId: g.int8, otherId: g.int8 })
	.rule((r, p) => {
		const { e } = r.vars({ e: ImportedEdition })
		return r
			.atom(ImportedEdition, { editionId: p.editionId, label: e.label })
			.select(r.semijoin(ImportedEdition, { editionId: p.otherId }))
			.project({ editionId: p.editionId, label: e.label })
	})

export const blueprintsMarked = g
	.query("blueprintsMarked", ConstImpCon)
	.params({ blueprintId: g.int8, orgId: g.int8, frameworkId: g.int8 })
	.rule((r, p) => {
		const { b } = r.vars({ b: Blueprint })
		return r
			.atom(Blueprint, { blueprintId: p.blueprintId, editionId: b.editionId })
			.project({
				blueprintId: p.blueprintId,
				hasEdition: g.cond(r.semijoin(ImportedEdition, { editionId: b.editionId }), true, false),
				hasParamFramework: g.cond(
					r.semijoin(ImportedFramework, {
						orgId: p.orgId,
						frameworkId: p.frameworkId
					}),
					true,
					false
				)
			})
	})

export const editionWithMark = g
	.query("editionWithMark", ConstImpCon)
	.params({ editionId: g.int8, otherId: g.int8 })
	.rule((r, p) => {
		const { e } = r.vars({ e: ImportedEdition })
		return r
			.atom(ImportedEdition, { editionId: p.editionId, label: e.label })
			.project({
				editionId: p.editionId,
				otherExists: g.cond(r.semijoin(ImportedEdition, { editionId: p.otherId }), true, false)
			})
	})

export const checkAnyEditionExists = g
	.query("checkAnyEditionExists", ConstImpCon)
	.scans(ImportedEdition)
	.rule((r) => r.select(r.semijoin(ImportedEdition, {})).project({ hasAny: g.bool.of(true) }))

export const builder = g.principal(
	"builder",
	ConstImpCon,
	[],
	[
		checkEditionExists,
		checkEditionAbsent,
		checkBothEditions,
		checkFrameworkPrefix,
		checkDerivedExists,
		blueprintsIfEdition,
		editionWithSecondProbe,
		blueprintsMarked,
		editionWithMark,
		checkAnyEditionExists
	],
	[saveBlueprint],
	[],
	[],
	[g.policy(Blueprint, g.allTuples)],
	[],
	[]
)

export const con_app = g.loginRole("con_app", ConstImpCon, [builder], 4, 10_000)
`

const runnerScript = (checkoutRoot: string, dir: string): string => `
import * as G from "${checkoutRoot}/packages/run/src/index.ts"
import { Effect } from "effect"
import * as Con from "${dir}/consumer.schema.g.js"
import * as Pub from "${dir}/publisher.schema.g.js"

const rawInput = process.argv[process.argv.length - 1]
const req = JSON.parse(rawInput)

const reach = {
	tag: "Socket",
	directory: process.env.PGHOST,
	port: Number(process.env.PGPORT),
	database: process.env.PGDATABASE
}

const pubLayer = G.NodeDb.layer({
	login: Pub.pub_app,
	deploymentId: "const-imp-pub",
	reach,
	credential: { tag: "Peer" },
	host: { tag: "LongLived" }
})

const conLayer = G.NodeDb.layer({
	login: Con.con_app,
	deploymentId: "const-imp-con",
	reach,
	credential: { tag: "Peer" },
	host: { tag: "LongLived" }
})

const editor = G.principal(Pub.pub_app.roles.editor, {})
const builder = G.principal(Con.con_app.roles.builder, {})

const runOp = () => {
	if (req.op === "savePubData") {
		return G.write(
			Pub.savePubData,
			{
				editions: req.editions.map((e) => ({
					editionId: BigInt(e.editionId),
					label: e.label,
					active: e.active
				})),
				frameworks: req.frameworks.map((f) => ({
					orgId: BigInt(f.orgId),
					frameworkId: BigInt(f.frameworkId),
					maxWeight: f.maxWeight,
					active: f.active
				}))
			},
			editor
		).pipe(G.Deadline.within("20 seconds"), Effect.provide(pubLayer))
	}
	if (req.op === "saveBlueprint") {
		return G.write(
			Con.saveBlueprint,
			{
				blueprintId: BigInt(req.blueprintId),
				editionId: BigInt(req.editionId),
				orgId: BigInt(req.orgId),
				frameworkId: BigInt(req.frameworkId),
				weight: req.weight
			},
			builder
		).pipe(G.Deadline.within("20 seconds"), Effect.provide(conLayer))
	}
	if (req.op === "runReads") {
		return Effect.gen(function* () {
			const exHit = yield* G.read(Con.checkEditionExists, { editionId: 1n }, builder)
			const exMiss = yield* G.read(Con.checkEditionExists, { editionId: 999n }, builder)
			const abHit = yield* G.read(Con.checkEditionAbsent, { editionId: 999n }, builder)
			const abMiss = yield* G.read(Con.checkEditionAbsent, { editionId: 1n }, builder)
			const bothHit = yield* G.read(Con.checkBothEditions, { firstId: 1n, secondId: 2n }, builder)
			const bothMiss = yield* G.read(Con.checkBothEditions, { firstId: 1n, secondId: 999n }, builder)
			const prefHit = yield* G.read(Con.checkFrameworkPrefix, { orgId: 10n }, builder)
			const prefMiss = yield* G.read(Con.checkFrameworkPrefix, { orgId: 99n }, builder)
			const drvHit = yield* G.read(Con.checkDerivedExists, { orgId: 10n, frameworkId: 100n }, builder)
			const drvInactive = yield* G.read(Con.checkDerivedExists, { orgId: 10n, frameworkId: 101n }, builder)
			const bpHit = yield* G.read(Con.blueprintsIfEdition, { blueprintId: 1n, editionId: 1n }, builder)
			const bpMiss = yield* G.read(Con.blueprintsIfEdition, { blueprintId: 1n, editionId: 999n }, builder)
			const edBothHit = yield* G.read(Con.editionWithSecondProbe, { editionId: 1n, otherId: 2n }, builder)
			const edBothMiss = yield* G.read(Con.editionWithSecondProbe, { editionId: 1n, otherId: 999n }, builder)
			const markHit = yield* G.read(Con.blueprintsMarked, { blueprintId: 1n, orgId: 10n, frameworkId: 100n }, builder)
			const markMiss = yield* G.read(Con.blueprintsMarked, { blueprintId: 1n, orgId: 10n, frameworkId: 999n }, builder)
			const edMarkHit = yield* G.read(Con.editionWithMark, { editionId: 1n, otherId: 2n }, builder)
			const edMarkMiss = yield* G.read(Con.editionWithMark, { editionId: 1n, otherId: 999n }, builder)
			const anyEd = yield* G.read(Con.checkAnyEditionExists, {}, builder)

			const stmtOf = (q) => {
				if (!q.calls || !q.calls.builder) {
					throw new Error("expected per-role import read calls.builder on " + q.name)
				}
				return q.calls.builder.statement
			}
			const specs = [
				{ label: "checkEditionExists", text: stmtOf(Con.checkEditionExists).text, advice: stmtOf(Con.checkEditionExists).advice, values: ["1"], wholeScan: false },
				{ label: "checkEditionAbsent", text: stmtOf(Con.checkEditionAbsent).text, advice: stmtOf(Con.checkEditionAbsent).advice, values: ["999"], wholeScan: false },
				{ label: "checkBothEditions", text: stmtOf(Con.checkBothEditions).text, advice: stmtOf(Con.checkBothEditions).advice, values: ["1", "2"], wholeScan: false },
				{ label: "checkFrameworkPrefix", text: stmtOf(Con.checkFrameworkPrefix).text, advice: stmtOf(Con.checkFrameworkPrefix).advice, values: ["10"], wholeScan: false },
				{ label: "checkDerivedExists", text: stmtOf(Con.checkDerivedExists).text, advice: stmtOf(Con.checkDerivedExists).advice, values: ["10", "100"], wholeScan: false },
				{ label: "blueprintsIfEdition", text: stmtOf(Con.blueprintsIfEdition).text, advice: stmtOf(Con.blueprintsIfEdition).advice, values: ["1", "1"], wholeScan: false },
				{ label: "editionWithSecondProbe", text: stmtOf(Con.editionWithSecondProbe).text, advice: stmtOf(Con.editionWithSecondProbe).advice, values: ["1", "2"], wholeScan: false },
				{ label: "blueprintsMarked", text: stmtOf(Con.blueprintsMarked).text, advice: stmtOf(Con.blueprintsMarked).advice, values: ["1", "10", "100"], wholeScan: false },
				{ label: "editionWithMark", text: stmtOf(Con.editionWithMark).text, advice: stmtOf(Con.editionWithMark).advice, values: ["1", "2"], wholeScan: false },
				{ label: "checkAnyEditionExists", text: stmtOf(Con.checkAnyEditionExists).text, advice: stmtOf(Con.checkAnyEditionExists).advice, values: [], wholeScan: true }
			]
			const writeCall = Con.saveBlueprint.calls.builder.statement.text
			const encodeBp = (row) => {
				const r = Con.saveBlueprint.calls.builder.encode({
					blueprintId: BigInt(row.blueprintId),
					editionId: BigInt(row.editionId),
					orgId: BigInt(row.orgId),
					frameworkId: BigInt(row.frameworkId),
					weight: row.weight
				})
				if (r.tag !== "Encoded") throw new Error("encode failed")
				return r.value
			}
			const writeCases = [
				{ label: "valid-commit", values: encodeBp({ blueprintId: 101, editionId: 1, orgId: 10, frameworkId: 100, weight: 25 }), expectError: false },
				{ label: "missing-edition-fk", values: encodeBp({ blueprintId: 102, editionId: 999, orgId: 10, frameworkId: 100, weight: 10 }), expectError: true },
				{ label: "missing-framework-fk", values: encodeBp({ blueprintId: 103, editionId: 1, orgId: 10, frameworkId: 999, weight: 10 }), expectError: true },
				{ label: "inactive-edition-setwise", values: encodeBp({ blueprintId: 104, editionId: 2, orgId: 10, frameworkId: 100, weight: 10 }), expectError: true },
				{ label: "heavy-weight-denial", values: encodeBp({ blueprintId: 105, editionId: 1, orgId: 10, frameworkId: 100, weight: 90 }), expectError: true }
			]
			return {
				exHit, exMiss, abHit, abMiss, bothHit, bothMiss, prefHit, prefMiss,
				drvHit, drvInactive, bpHit, bpMiss, edBothHit, edBothMiss,
				markHit, markMiss, edMarkHit, edMarkMiss, anyEd, specs, writeCall, writeCases
			}
		}).pipe(G.Deadline.within("20 seconds"), Effect.provide(conLayer))
	}
	throw new Error("unknown op " + req.op)
}

const normalizeKey = (k) =>
	Object.fromEntries(Object.entries(k).map(([name, val]) => [name, typeof val === "bigint" ? Number(val) : val]))

const r = await Effect.runPromise(Effect.result(runOp()))
if (r._tag === "Success") {
	console.log(JSON.stringify({ ok: true, value: r.success }, (_, v) => (typeof v === "bigint" ? Number(v) : v)))
} else {
	const e = r.failure
	const keys = e.violating?.tag === "Confirmed" ? e.violating.rows.map((row) => normalizeKey(row.key)) : []
	console.log(JSON.stringify({ ok: false, tag: e._tag, constraint: e.constraint ?? null, keys }))
}
`

const runCli = Effect.fn("runCli")(function* (
	checkoutRoot: string,
	dir: string,
	argv: ReadonlyArray<string>,
	member: PgMember,
	database: string
) {
	const ran = yield* grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
	assert.equal(ran.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(ran.lines, "\n")}`)
	return ran
})

interface QuerySpec {
	readonly label: string
	readonly text: string
	readonly advice: string
	readonly values: ReadonlyArray<string>
	readonly wholeScan: boolean
}

const memberRequired = (value: Json, key: string): Json =>
	defined(Option.getOrUndefined(memberAt(value, key)), `expected JSON member ${key}`)

const stringRequired = (value: Json, key: string): string => {
	const found = memberRequired(value, key)
	assert.ok(typeof found === "string", `expected string member ${key}`)
	return found
}

const numberRequired = (value: Json, key: string): number => {
	const found = memberRequired(value, key)
	assert.ok(isNumber(found), `expected number member ${key}`)
	return Number(found.text)
}

const boolRequired = (value: Json, key: string): boolean => {
	const found = memberRequired(value, key)
	assert.ok(typeof found === "boolean", `expected boolean member ${key}`)
	return found
}

const arrayRequired = (value: Json, key: string): ReadonlyArray<Json> =>
	itemsOf(memberRequired(value, key))

const readSpecs = (value: Json): ReadonlyArray<QuerySpec> =>
	Arr.map(arrayRequired(value, "specs"), (item) => {
		const rawValues = memberRequired(item, "values")
		assert.ok(isArray(rawValues), "spec.values is an array")
		return {
			label: stringRequired(item, "label"),
			text: stringRequired(item, "text"),
			advice: stringRequired(item, "advice"),
			values: Arr.map(rawValues.items, (x) => {
				assert.ok(typeof x === "string", "spec.values entry is a string")
				return x
			}),
			wholeScan: boolRequired(item, "wholeScan")
		}
	})

const checkAdvisedQuery = Effect.fn("checkAdvisedQuery")(function* (
	member: PgMember,
	database: string,
	role: string,
	spec: QuerySpec
) {
	if (spec.wholeScan) {
		assert.ok(
			Str.includes("SEQ_SCAN(")(spec.advice),
			`${spec.label}: declared whole-scan probe must advise SEQ_SCAN, got: ${spec.advice}`
		)
	} else {
		assert.ok(
			Str.includes("INDEX_SCAN(")(spec.advice) && !Str.includes("SEQ_SCAN(")(spec.advice),
			`${spec.label}: advice must use INDEX_SCAN with zero SEQ_SCAN, got: ${spec.advice}`
		)
	}
	const session = yield* client(member, database)
	const warnings: Array<string> = []
	session.on("notice", (n) => {
		warnings.push(`${n.message ?? ""}: ${n.detail ?? ""}`)
	})
	const stmtName = `const_imp_${spec.label}`
	for (let i = 0; i < 7; i++) {
		yield* begin(session, role)
		yield* query(session, "SET LOCAL pg_plan_advice.feedback_warnings = on")
		yield* Effect.promise(() =>
			session.query("SELECT pg_catalog.set_config('pg_plan_advice.advice', $1, true)", [
				spec.advice
			])
		)
		yield* Effect.promise(() =>
			session.query({ name: stmtName, text: spec.text, values: [...spec.values] })
		)
		yield* query(session, "COMMIT")
	}
	assert.equal(
		warnings.length,
		0,
		`${spec.label}: expected zero pg_plan_advice feedback warnings across custom & generic plans, got:\n${Arr.join(warnings, "\n")}\nsql: ${spec.text}\nadvice: ${spec.advice}`
	)

	yield* begin(session, role)
	yield* query(session, "SET LOCAL plan_cache_mode = force_generic_plan")
	yield* query(session, "SET LOCAL pg_plan_advice.always_store_advice_details = on")
	yield* Effect.promise(() =>
		session.query("SELECT pg_catalog.set_config('pg_plan_advice.advice', $1, true)", [spec.advice])
	)
	const explainRes = yield* Effect.promise(() =>
		session.query(`EXPLAIN (COSTS OFF, PLAN_ADVICE, FORMAT JSON) ${spec.text}`, [...spec.values])
	)
	yield* query(session, "COMMIT")
	const explainText = JSON.stringify(explainRes.rows)
	assert.ok(
		!Str.includes("/* not matched */")(explainText) &&
			!Str.includes("/* matched, failed */")(explainText) &&
			!Str.includes("/* inapplicable */")(explainText),
		`${spec.label}: expected 100% matched advice in EXPLAIN, got:\n${explainText}\nsql: ${spec.text}\nadvice: ${spec.advice}`
	)
	if (!spec.wholeScan) {
		assert.ok(
			!Str.includes('"Node Type":"Seq Scan"')(explainText) &&
				!Str.includes('"Node Type": "Seq Scan"')(explainText),
			`${spec.label}: expected zero Seq Scan nodes, got:\n${explainText}`
		)
	}
})

interface WriteJudgeCase {
	readonly label: string
	readonly values: ReadonlyArray<string>
	readonly expectError: boolean
}

const readWriteCases = (value: Json): ReadonlyArray<WriteJudgeCase> =>
	Arr.map(arrayRequired(value, "writeCases"), (item) => {
		const rawValues = memberRequired(item, "values")
		assert.ok(isArray(rawValues), "writeCase.values is an array")
		return {
			label: stringRequired(item, "label"),
			values: Arr.map(rawValues.items, (x) => {
				assert.ok(typeof x === "string", "writeCase.values entry is a string")
				return x
			}),
			expectError: boolRequired(item, "expectError")
		}
	})

class WriteJudgeFailed extends Data.TaggedError("WriteJudgeFailed")<{
	readonly cause: unknown
}> {}

const checkWriteJudgeAdvice = Effect.fn("checkWriteJudgeAdvice")(function* (
	member: PgMember,
	database: string,
	role: string,
	writeCall: string,
	cases: ReadonlyArray<WriteJudgeCase>
) {
	const session = yield* client(member, database)
	const warnings: Array<string> = []
	session.on("notice", (n) => {
		warnings.push(`${n.message ?? ""}: ${n.detail ?? ""}`)
	})
	for (const c of cases) {
		yield* begin(session, role)
		yield* query(session, "SET LOCAL pg_plan_advice.feedback_warnings = on")
		yield* query(session, "SELECT pg_catalog.set_config('grizzle_r.claims', '{}', true)")
		const outcome = yield* Effect.result(
			Effect.tryPromise({
				try: () => session.query(writeCall, [...c.values]),
				catch: (cause) => new WriteJudgeFailed({ cause })
			})
		)
		if (c.expectError) {
			assert.equal(outcome._tag, "Failure", `${c.label} expected law refusal`)
			yield* query(session, "ROLLBACK")
		} else {
			assert.equal(outcome._tag, "Success", `${c.label} expected clean commit`)
			yield* query(session, "ROLLBACK")
		}
	}
	assert.equal(
		warnings.length,
		0,
		`saveBlueprint and its InternalsRole law judges emitted pg_plan_advice feedback warnings:\n${Arr.join(warnings, "\n")}`
	)
})

const modes = ["plan-advice-on", "plan-advice-off"] as const
type Mode = (typeof modes)[number]

const modeBox = finite<Mode>((source) => source.draw(element(modes)))

export const constImportProbesAndMarksOnPg19 = property.exhaust(modeBox, {
	needs: { db: Database.fresh(empty), checkout: Checkout.dir },
	situations: [...modes] satisfies ReadonlyArray<Reached<Mode>>,
	check:
		({ db, checkout }, c: Case<Mode>) =>
		(mode) =>
			Effect.scoped(
				Effect.gen(function* () {
					c.note(mode)
					const checkoutRoot = yield* checkout
					const { member, name: database } = yield* db
					const fs = yield* FileSystem.FileSystem
					const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-constimp-pg-" })
					yield* Effect.addFinalizer(() =>
						dropRoles(member, database, conRoot).pipe(
							Effect.ignore,
							Effect.andThen(Effect.ignore(dropRoles(member, database, pubRoot)))
						)
					)
					yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
					const planAdvice = mode === "plan-advice-on" ? "on" : "off"
					if (planAdvice === "on") {
						const admin = yield* client(member, database)
						yield* query(
							admin,
							`ALTER DATABASE "${database}" SET session_preload_libraries = 'pg_plan_advice'`
						)
					}
					yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText(planAdvice))
					yield* fs.writeFileString(`${dir}/publisher.schema.ts`, publisherSchema)
					yield* fs.writeFileString(`${dir}/grants.schema.ts`, grantsSchema)
					yield* fs.writeFileString(`${dir}/consumer.schema.ts`, consumerSchema)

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

					const script = runnerScript(checkoutRoot, dir)
					const call = (payload: unknown) =>
						Effect.map(
							node(dir, script, [JSON.stringify(payload)], member, database, asSuperuser),
							(ran) => {
								assert.equal(
									ran.status,
									0,
									`runner exited ${ran.status}: ${Arr.join(ran.lines, "\n")}`
								)
								return Arr.last(ran.lines).pipe(Option.getOrElse(() => ""))
							}
						)

					const seeded = yield* call({
						op: "savePubData",
						editions: [
							{ editionId: 1, label: "ed-1", active: true },
							{ editionId: 2, label: "ed-2", active: false }
						],
						frameworks: [
							{ orgId: 10, frameworkId: 100, maxWeight: 50, active: true },
							{ orgId: 10, frameworkId: 101, maxWeight: 30, active: false }
						]
					})
					assert.ok(Str.includes('"ok":true')(seeded), `publisher seed commits: ${seeded}`)

					const okBp = yield* call({
						op: "saveBlueprint",
						blueprintId: 1,
						editionId: 1,
						orgId: 10,
						frameworkId: 100,
						weight: 40
					})
					assert.ok(
						Str.includes('"ok":true')(okBp),
						`valid scalar-param saveBlueprint commits: ${okBp}`
					)

					const missingEdition = yield* call({
						op: "saveBlueprint",
						blueprintId: 2,
						editionId: 999,
						orgId: 10,
						frameworkId: 100,
						weight: 10
					})
					assert.ok(
						Str.includes('"ok":false')(missingEdition) &&
							Str.includes("BlueprintEdition")(missingEdition) &&
							Str.includes('"blueprintId":2')(missingEdition),
						`missing imported Edition refused with 23503 BlueprintEdition and exact key: ${missingEdition}`
					)

					const missingFramework = yield* call({
						op: "saveBlueprint",
						blueprintId: 3,
						editionId: 1,
						orgId: 10,
						frameworkId: 999,
						weight: 10
					})
					assert.ok(
						Str.includes('"ok":false')(missingFramework) &&
							Str.includes("BlueprintFramework")(missingFramework) &&
							Str.includes('"blueprintId":3')(missingFramework),
						`missing composite-key imported Framework refused with 23503 BlueprintFramework: ${missingFramework}`
					)

					const inactiveEdition = yield* call({
						op: "saveBlueprint",
						blueprintId: 4,
						editionId: 2,
						orgId: 10,
						frameworkId: 100,
						weight: 10
					})
					assert.ok(
						Str.includes('"ok":false')(inactiveEdition) &&
							Str.includes("BlueprintActiveEdition")(inactiveEdition) &&
							Str.includes('"blueprintId":4')(inactiveEdition),
						`inactive imported Edition refused with 23514 BlueprintActiveEdition: ${inactiveEdition}`
					)

					const heavyWeight = yield* call({
						op: "saveBlueprint",
						blueprintId: 5,
						editionId: 1,
						orgId: 10,
						frameworkId: 100,
						weight: 75
					})
					assert.ok(
						Str.includes('"ok":false')(heavyWeight) &&
							Str.includes("BlueprintWeightCap")(heavyWeight) &&
							Str.includes('"blueprintId":5')(heavyWeight),
						`weight exceeding Framework.maxWeight refused with 23514 BlueprintWeightCap: ${heavyWeight}`
					)

					const readsLine = yield* call({ op: "runReads" })
					assert.ok(Str.includes('"ok":true')(readsLine), `standalone reads succeed: ${readsLine}`)
					const rootJson = defined(Option.getOrUndefined(parseJson(readsLine)), "valid JSON output")
					const v = memberRequired(rootJson, "value")

					assert.deepEqual(
						Arr.map(arrayRequired(v, "exHit"), (r) => numberRequired(r, "editionId")),
						[1]
					)
					assert.equal(arrayRequired(v, "exMiss").length, 0)
					assert.deepEqual(
						Arr.map(arrayRequired(v, "abHit"), (r) => numberRequired(r, "editionId")),
						[999]
					)
					assert.equal(arrayRequired(v, "abMiss").length, 0)
					assert.deepEqual(
						Arr.map(arrayRequired(v, "bothHit"), (r) => boolRequired(r, "ok")),
						[true]
					)
					assert.equal(arrayRequired(v, "bothMiss").length, 0)
					assert.deepEqual(
						Arr.map(arrayRequired(v, "prefHit"), (r) => numberRequired(r, "orgId")),
						[10]
					)
					assert.equal(arrayRequired(v, "prefMiss").length, 0)
					assert.deepEqual(
						Arr.map(arrayRequired(v, "drvHit"), (r) => [
							numberRequired(r, "orgId"),
							numberRequired(r, "frameworkId")
						]),
						[[10, 100]]
					)
					assert.equal(arrayRequired(v, "drvInactive").length, 0)
					assert.deepEqual(
						Arr.map(arrayRequired(v, "bpHit"), (r) => [
							numberRequired(r, "blueprintId"),
							numberRequired(r, "weight")
						]),
						[[1, 40]]
					)
					assert.equal(arrayRequired(v, "bpMiss").length, 0)
					assert.deepEqual(
						Arr.map(arrayRequired(v, "edBothHit"), (r) => [
							numberRequired(r, "editionId"),
							stringRequired(r, "label")
						]),
						[[1, "ed-1"]]
					)
					assert.equal(arrayRequired(v, "edBothMiss").length, 0)
					assert.deepEqual(
						Arr.map(arrayRequired(v, "markHit"), (r) => [
							numberRequired(r, "blueprintId"),
							boolRequired(r, "hasEdition"),
							boolRequired(r, "hasParamFramework")
						]),
						[[1, true, true]]
					)
					assert.deepEqual(
						Arr.map(arrayRequired(v, "markMiss"), (r) => [
							numberRequired(r, "blueprintId"),
							boolRequired(r, "hasEdition"),
							boolRequired(r, "hasParamFramework")
						]),
						[[1, true, false]]
					)
					assert.deepEqual(
						Arr.map(arrayRequired(v, "edMarkHit"), (r) => [
							numberRequired(r, "editionId"),
							boolRequired(r, "otherExists")
						]),
						[[1, true]]
					)
					assert.deepEqual(
						Arr.map(arrayRequired(v, "edMarkMiss"), (r) => [
							numberRequired(r, "editionId"),
							boolRequired(r, "otherExists")
						]),
						[[1, false]]
					)
					assert.deepEqual(
						Arr.map(arrayRequired(v, "anyEd"), (r) => boolRequired(r, "hasAny")),
						[true]
					)
					const specs = readSpecs(v)
					const writeCall = stringRequired(v, "writeCall")
					const writeCases = readWriteCases(v)

					const judges = yield* rows(
						member,
						database,
						`SELECT p.prosrc FROM pg_catalog.pg_proc AS p JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace WHERE n.nspname = '__grizzle__ConstImpCon' AND p.proname LIKE 'j\\_\\_%'`
					)
					assert.ok(
						judges.length >= 4,
						`expected at least 4 InternalsRole law judges (2 FK + 1 set-wise + 1 denial), got ${judges.length}`
					)
					const allJudgeSrc = Arr.join(judges, "\n")
					assert.ok(
						Str.includes("__grizzle__ConstImpCon__imports")(allJudgeSrc) &&
							!Str.includes('"ConstImpPub"."Edition"')(allJudgeSrc) &&
							!Str.includes('"ConstImpPub"."Framework"')(allJudgeSrc),
						`all law judges read through consumer law barrier views, never directly from publisher tables`
					)

					if (planAdvice === "on") {
						assert.ok(
							Arr.every(
								judges,
								(src) => Str.includes("INDEX_SCAN(")(src) && !Str.includes("SEQ_SCAN(")(src)
							),
							`every law judge under planAdvice=on uses INDEX_SCAN with zero SEQ_SCAN:\n${allJudgeSrc}`
						)
						const admin = yield* client(member, database)
						const role = yield* readRole(admin, conRoot)
						yield* checkWriteJudgeAdvice(member, database, role, writeCall, writeCases)
						for (const spec of specs) {
							yield* checkAdvisedQuery(member, database, role, spec)
						}
					}
				})
			),
	oracle: {
		kind: "specification",
		name: "scalar-parameter EXISTS/NOT EXISTS probes (FK, set-wise inclusion, denial, base & derived queries) and select-list marks over imported relations on PG19 with planAdvice on/off"
	},
	box: "(mode: plan-advice-on | plan-advice-off across scalar-param import probes, cross-installation FK/set-wise/denial judges, and import marks)",
	kept: [],
	kills: []
})
