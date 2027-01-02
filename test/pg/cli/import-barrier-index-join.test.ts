/**
 * End-to-end PostgreSQL 19 verification of barrierless pure-projection published/import views, index-driven
 * cross-installation joins over 1,000,000 published rows, compile-time refusal of non-indexable joins over
 * filtered (`security_barrier = true`) imports, leaky-operator isolation, and in-place two-generation upgrade
 * via `ALTER VIEW ... RESET (security_barrier)`:
 *
 * 1. Pure-projection vs filtered publications on a 1,000,000-row store (`BarPub` / `"Pub"."PubDoc"` + `BarCon`):
 *    - `PubDoc(pkg, path, body, active, secret)` populated with 1,000,000 rows (`1,000 x 1,000`) and published as
 *      pure column projection `pubDocs(pkg, path, body)` (no row filter, no policy), alongside filtered derived
 *      publication `activePubDocs` (`ActivePubDoc`, `WHERE active = true`, projecting `pkg, path, body, secret`);
 *    - `pg_class.reloptions` proves pure-projection `ps__*` AND `pb__*` views carry NO `security_barrier`, while
 *      the filtered derived `ps__*` view KEEPS `security_barrier=true`;
 *    - Consumer `ConsumerSlot(slotId, pkg, path)` (35 rows spread across the 1M-row keyspace) joined to
 *      `ImportedPubDoc` runs via `G.read` and `EXPLAIN (ANALYZE, BUFFERS, PLAN_ADVICE, FORMAT JSON)` proving:
 *      - 0 `Seq Scan` on `"Pub"."PubDoc"`,
 *      - `Nested Loop` + `Index Scan` / `Index Only Scan` pushing join keys into `"Pub"."PubDoc"`'s primary key
 *        index (`Actual Loops = 35`),
 *      - execution time `< 50 ms` and total shared buffers `< 5,000` pages (and strictly less than the 1M-row
 *        heap size),
 *      - 100% matched `pg_plan_advice` (0 `not matched`, 0 `failed`, 0 `conflicting`, 0 `inapplicable`, and 0
 *        feedback warnings across 7 custom + generic prepared executions) under `planAdvice: "on"`, AND identical
 *        plan shape and rows under `planAdvice: "off"`;
 *    - Role-privilege check: `r__BarCon__reader` reads through the barrierless import views while direct `SELECT`
 *      on `"Pub"."PubDoc"` and on `"__grizzle__BarPub__published".ps__*` is denied (`42501`);
 *    - Parameter point-lookup `activeDocByKey` on filtered `ImportedActivePubDoc` succeeds with an Index Scan
 *      under both `planAdvice: "on"` and `"off"`, and leaky-operator queries (`1 / (secret - 42) <> 999`) against
 *      `ImportedActivePubDoc` cannot trigger division-by-zero (`22012`) on filtered-out rows where `secret = 42`.
 * 2. Compile-time invariant refusal (`BarNegPub` + `BarNegCon`):
 *    - Joining local `ConsumerSlot` into the filtered (`security_barrier = true`) imported view
 *      `ImportedActivePubDoc` is refused at compile time (`grizzle generate` and `grizzle migrate new` exit 1 with
 *      a `GZxxxx` diagnostic, never exit 0 and never an internal error), while joining pure-projection
 *      `ImportedPubDoc` and point-probing `ImportedActivePubDoc` by scalar parameters both compile cleanly.
 * 3. Two-generation in-place upgrade (`BarUpgPub` + `BarUpgCon`):
 *    - Downgrades a fresh v1 migration folder (`1_init`) so pure-projection `ps__*` and `pb__*` views install
 *      with legacy `WITH (security_barrier = true)`, attaches an active dependent view over `ps__*`, and runs
 *      `grizzle migrate new upgrade_barrierless` + `grizzle migrate` + `grizzle ready`: verifies
 *      `ALTER VIEW ... RESET (security_barrier)` with zero `DROP VIEW`, clears `security_barrier` on pure
 *      projection views in `pg_class.reloptions`, preserves `security_barrier=true` on the filtered derived view,
 *      and keeps dependent views and row data intact.
 *
 * Oracle: PostgreSQL 19 `pg_class.reloptions`, `EXPLAIN (ANALYZE, BUFFERS, PLAN_ADVICE, FORMAT JSON)`,
 * `pg_plan_advice.feedback_warnings`, SQLSTATE `42501` / `22012`, relational algebra over seeded rows, and
 * `grizzle` compiler diagnostics.
 */

import {
	isArray,
	isNumber,
	isObject,
	type Json,
	type JsonObject,
	jsonArray,
	jsonObject,
	readJson,
	writeJson
} from "@bjornpagen/grizzle-text/json"
import { assert, defined, unorderedEqual } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, Option, Order, String as Str } from "effect"
import {
	asSuperuser,
	begin,
	client,
	dropRoles,
	grizzle,
	node,
	query,
	readRole,
	rows,
	stateOf
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the import-barrier-index-join test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

/**
 * Number of packages in the 1,000,000-row publisher store (`publishedPkgCount * publishedPathCount`).
 *
 * @limitKind provisional
 * @owner the import-barrier-index-join test (test/pg/cli)
 * @unit packages
 * @scope one 1,000,000-row publisher table seed
 * @guards a store too small to separate a full sequential scan from 35 primary-key index lookups
 */
const publishedPkgCount = 1_000

/**
 * Number of paths per package in the 1,000,000-row publisher store.
 *
 * @limitKind provisional
 * @owner the import-barrier-index-join test (test/pg/cli)
 * @unit paths per package
 * @scope one 1,000,000-row publisher table seed
 * @guards a store too small to separate a full sequential scan from 35 primary-key index lookups
 */
const publishedPathCount = 1_000

/**
 * Total rows loaded into `"Pub"."PubDoc"` (`1,000,000`).
 *
 * @limitKind provisional
 * @owner the import-barrier-index-join test (test/pg/cli)
 * @unit rows
 * @scope one 1,000,000-row publisher store
 * @guards matching the million-row store invariant required for cross-installation index joins
 */
const publishedRowCount = publishedPkgCount * publishedPathCount

/**
 * Rows in the consumer's local `ConsumerSlot` table joined against the 1,000,000-row publisher table.
 *
 * @limitKind provisional
 * @owner the import-barrier-index-join test (test/pg/cli)
 * @unit rows
 * @scope one consumer join probe set
 * @guards matching the 35-row local join driver against the million-row import
 */
const consumerSlotCount = 35

/**
 * Maximum PostgreSQL `EXPLAIN (ANALYZE)` execution time for the 35-row x 1,000,000-row index join.
 *
 * @limitKind provisional
 * @owner the import-barrier-index-join test (test/pg/cli)
 * @unit milliseconds of PostgreSQL execution time
 * @scope one EXPLAIN (ANALYZE) execution of the 35 x 1,000,000 index join
 * @guards a regression to a sequential scan of 1,000,000 rows (~900 ms) behind a barrier view
 */
const maxJoinExecutionMillis = 50

/**
 * Maximum shared buffer blocks (hits + reads) for the 35-row x 1,000,000-row index join.
 *
 * @limitKind provisional
 * @owner the import-barrier-index-join test (test/pg/cli)
 * @unit 8 KiB PostgreSQL buffer pages
 * @scope one EXPLAIN (ANALYZE, BUFFERS) execution of the 35 x 1,000,000 index join
 * @guards a sequential scan touching the full million-row heap (> 8,000 pages)
 */
const maxJoinBuffers = 5_000

/**
 * Maximum shared buffer blocks (hits + reads) for a single-key point lookup on the filtered import.
 *
 * @limitKind provisional
 * @owner the import-barrier-index-join test (test/pg/cli)
 * @unit 8 KiB PostgreSQL buffer pages
 * @scope one EXPLAIN (ANALYZE, BUFFERS) execution of a single-key lookup on a 1,000,000-row table
 * @guards a point lookup failing to push its constant/parameter key past security_barrier into the PK index
 */
const maxPointLookupBuffers = 100

/**
 * Prepared executions per statement so PostgreSQL exercises custom plans (1-5) and generic plans (6-7).
 *
 * @limitKind provisional
 * @owner the import-barrier-index-join test (test/pg/cli)
 * @unit executions
 * @scope one pg_plan_advice feedback check loop
 * @guards missing a generic-plan advice mismatch that appears only on the 6th prepared execution
 */
const preparedExecutions = 7

/**
 * Secret sentinel stored in filtered-out (`active = false`) rows so `1 / (secret - 42)` raises `22012` if leaked.
 */
const hiddenRowSecret = 42

const empty = Template.database({
	declaredIn: import.meta,
	name: "import-barrier-index-join",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const GZ_CODE = regex("GZ\\d{4}", "u")
const BARRIERLESS_PUB_OR_IMP_VIEW = regex(
	'(CREATE VIEW "__grizzle__[^"]+__(?:published|imports)"\\."?(?:ps|pb)__[a-zA-Z0-9_]+"?) AS SELECT',
	"gu"
)
const ADVICE_FEEDBACK_COMMENT = regex("/\\*[^*]*\\*/", "gu")

const configText = (
	planAdvice: "off" | "on"
): string => `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["consumer.schema.ts", "grants.schema.ts", "publisher.schema.ts"],
	planAdvice: "${planAdvice}",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

const publisherSchemaText = (
	pubLayer: string,
	pubRoot: string
): string => `import * as g from "@bjornpagen/grizzle/schema"

const Body = g.str.bytes(64)

export const PubDoc = g.relation(
	"PubDoc",
	{ pkg: g.int4, path: g.int4, body: Body, active: g.bool, secret: g.int4 },
	(d) => [d.pkg, d.path]
)

export const ActivePubDoc = g.derivedRelationKeyed(
	"ActivePubDoc",
	(r) => {
		const { d } = r.vars({ d: PubDoc })
		return r
			.atom(PubDoc, {
				pkg: d.pkg,
				path: d.path,
				body: d.body,
				active: d.active,
				secret: d.secret
			})
			.select(g.eq(d.active, true))
			.project({ pkg: d.pkg, path: d.path, body: d.body, secret: d.secret })
	},
	(row) => [row.pkg, row.path]
)

export const pubDocs = g.publish("pubDocs", PubDoc, (d) => [d.pkg, d.path, d.body])

export const activePubDocs = g.publish("activePubDocs", ActivePubDoc, (d) => [
	d.pkg,
	d.path,
	d.body,
	d.secret
])

export const ${pubLayer} = g.schema("${pubLayer}", [PubDoc, ActivePubDoc], [pubDocs, activePubDocs])

export const ${pubRoot} = g.layer("${pubRoot}", [${pubLayer}], [], [])

export const editor = g.principal("editor", ${pubRoot}, [], [], [], [], [], [], [], [])

export const pub_app = g.loginRole("pub_app", ${pubRoot}, [editor], 4, 10_000)
`

const grantsSchemaText = `import * as g from "@bjornpagen/grizzle/schema"
import { reader } from "./consumer.schema.ts"
import { activePubDocs, pubDocs } from "./publisher.schema.ts"

export const pubDocsGrant = g.grant(pubDocs, [reader])
export const activePubDocsGrant = g.grant(activePubDocs, [reader])
`

const consumerSchemaText = (
	conRoot: string,
	includeFilteredJoin: boolean
): string => `import * as g from "@bjornpagen/grizzle/schema"
import { activePubDocs, pubDocs } from "./publisher.schema.ts"

export const ImportedPubDoc = g.import(
	"PubDoc",
	{ publication: pubDocs, definition: g.sameBundle },
	(p) => [p.pkg, p.path, p.body],
	(d) => [d.pkg, d.path]
)

export const ImportedActivePubDoc = g.import(
	"ActivePubDoc",
	{ publication: activePubDocs, definition: g.sameBundle },
	(p) => [p.pkg, p.path, p.body, p.secret],
	(d) => [d.pkg, d.path]
)

export const ConsumerSlot = g.relation(
	"ConsumerSlot",
	{ slotId: g.int4, pkg: g.int4, path: g.int4 },
	(s) => [s.slotId]
)

${
	includeFilteredJoin
		? `
export const ActivePair = g.derivedRelationKeyed("ActivePair", (r) => {
	const { d, a } = r.vars({ d: ImportedPubDoc, a: ImportedActivePubDoc })
	return r
		.atom(ImportedPubDoc, { pkg: d.pkg, path: d.path, body: d.body })
		.atom(ImportedActivePubDoc, {
			pkg: d.pkg,
			path: a.path,
			body: a.body,
			secret: a.secret
		})
		.select(g.eq(d.body, a.body))
		.project({ pkg: d.pkg, docPath: d.path, activePath: a.path })
}, (x) => [x.pkg, x.docPath, x.activePath])
`
		: ""
}
export const ${conRoot} = g.schema(
	"${conRoot}",
	[${includeFilteredJoin ? "ImportedPubDoc, ImportedActivePubDoc, ConsumerSlot, ActivePair" : "ImportedPubDoc, ImportedActivePubDoc, ConsumerSlot"}],
	[]
)

export const slotDocs = g
	.query("slotDocs", ${conRoot})
	.scans(ConsumerSlot)
	.rule((r) => {
		const { s, d } = r.vars({ s: ConsumerSlot, d: ImportedPubDoc })
		return r
			.atom(ConsumerSlot, { slotId: s.slotId, pkg: s.pkg, path: s.path })
			.atom(ImportedPubDoc, { pkg: s.pkg, path: s.path, body: d.body })
			.project({ slotId: s.slotId, pkg: s.pkg, path: s.path, body: d.body })
	})

export const activeDocByKey = g
	.query("activeDocByKey", ${conRoot})
	.params({ pkg: g.int4, path: g.int4 })
	.rule((r, p) => {
		const { d } = r.vars({ d: ImportedActivePubDoc })
		return r
			.atom(ImportedActivePubDoc, {
				pkg: p.pkg,
				path: p.path,
				body: d.body,
				secret: d.secret
			})
			.project({ pkg: p.pkg, path: p.path, body: d.body, secret: d.secret })
	})
export const slotMissingActiveDocs = g
	.query("slotMissingActiveDocs", ${conRoot})
	.scans(ConsumerSlot)
	.rule((r) => {
		const { s } = r.vars({ s: ConsumerSlot })
		return r
			.atom(ConsumerSlot, { slotId: s.slotId, pkg: s.pkg, path: s.path })
			.select(r.antijoin(ImportedActivePubDoc, { pkg: s.pkg, path: s.path }))
			.project({ slotId: s.slotId, pkg: s.pkg, path: s.path })
	})
${
	includeFilteredJoin
		? `
export const slotActiveDocs = g
	.query("slotActiveDocs", ${conRoot})
	.scans(ConsumerSlot)
	.rule((r) => {
		const { s } = r.vars({ s: ConsumerSlot })
		return r
			.atom(ConsumerSlot, { slotId: s.slotId, pkg: s.pkg, path: s.path })
			.select(r.antijoin(ActivePair, { pkg: s.pkg, docPath: s.path, activePath: s.slotId }))
			.project({ slotId: s.slotId, pkg: s.pkg, path: s.path })
	})
`
		: ""
}
export const reader = g.principal(
	"reader",
	${conRoot},
	[],
	[${includeFilteredJoin ? "slotDocs, activeDocByKey, slotMissingActiveDocs, slotActiveDocs" : "slotDocs, activeDocByKey, slotMissingActiveDocs"}],
	[],
	[],
	[],
	[g.policy(ConsumerSlot, g.allTuples)],
	[],
	[]
)

export const con_app = g.loginRole("con_app", ${conRoot}, [reader], 4, 10_000)
`

const runnerScript = (checkoutRoot: string, dirOn: string, dirOff: string): string => `
import * as G from "${checkoutRoot}/packages/run/src/index.ts"
import { Effect } from "effect"
import * as ConOn from "${dirOn}/consumer.schema.g.js"
import * as ConOff from "${dirOff}/consumer.schema.g.js"

const reach = {
	tag: "Socket",
	directory: process.env.PGHOST,
	port: Number(process.env.PGPORT),
	database: process.env.PGDATABASE
}

const conLayer = G.NodeDb.layer({
	login: ConOn.con_app,
	deploymentId: "bar-con-1m",
	reach,
	credential: { tag: "Peer" },
	host: { tag: "LongLived" }
})

const reader = G.principal(ConOn.con_app.roles.reader, {})

const stmtOf = (q) => {
	const stmt = q.calls?.reader?.statement ?? q.prepared?.statement
	if (!stmt) {
		throw new Error("missing statement on query " + q.name)
	}
	return { text: stmt.text, advice: stmt.advice }
}

const program = Effect.gen(function* () {
	const joined = yield* G.read(ConOn.slotDocs, {}, reader)
	const activeHit = yield* G.read(ConOn.activeDocByKey, { pkg: 1, path: 1 }, reader)
	const activeMiss = yield* G.read(ConOn.activeDocByKey, { pkg: 1, path: 2 }, reader)
	const missingActive = yield* G.read(ConOn.slotMissingActiveDocs, {}, reader)
	return {
		joined,
		activeHit,
		activeMiss,
		missingActive,
		specsOn: {
			slotDocs: stmtOf(ConOn.slotDocs),
			activeDocByKey: stmtOf(ConOn.activeDocByKey),
			slotMissingActiveDocs: stmtOf(ConOn.slotMissingActiveDocs)
		},
		specsOff: {
			slotDocs: stmtOf(ConOff.slotDocs),
			activeDocByKey: stmtOf(ConOff.activeDocByKey),
			slotMissingActiveDocs: stmtOf(ConOff.slotMissingActiveDocs)
		}
	}
}).pipe(G.Deadline.within("20 seconds"), Effect.provide(conLayer))

const out = await Effect.runPromise(program)
console.log(JSON.stringify(out))
`

interface ViewInfo {
	readonly schema: string
	readonly name: string
	readonly reloptions: string
	readonly hasSecretCol: boolean
}

interface StatementSpec {
	readonly text: string
	readonly advice: string
}

interface PlanSummary {
	readonly hasNestedLoop: boolean
	readonly pubDocScanTypes: ReadonlyArray<string>
	readonly pubDocIndexes: ReadonlyArray<string>
	readonly pubDocLoops: ReadonlyArray<number>
	readonly pubDocSeqScans: number
	readonly executionMillis: number
	readonly totalBuffers: number
}

const parseStrictJson = (text: string, label: string): Json => {
	const parsed = readJson(text)
	if (parsed.tag !== "Read") {
		return assert.fail(`${label}: invalid JSON: ${text}`)
	}
	return parsed.value
}

const objRequired = (value: Json, label: string): JsonObject => {
	if (!isObject(value)) {
		return assert.fail(`${label}: expected JSON object`)
	}
	return value
}

const memberRequired = (obj: JsonObject, key: string): Json =>
	defined(obj.members.get(key), `missing JSON member ${key}`)

const stringRequired = (obj: JsonObject, key: string): string => {
	const v = memberRequired(obj, key)
	assert.ok(typeof v === "string", `expected string for ${key}`)
	return v
}

const numberRequired = (obj: JsonObject, key: string): number => {
	const v = memberRequired(obj, key)
	assert.ok(isNumber(v), `expected number for ${key}`)
	return Number(v.text)
}

const numberOrZero = (obj: JsonObject, key: string): number => {
	const v = obj.members.get(key)
	return v !== undefined && isNumber(v) ? Number(v.text) : 0
}

const arrayRequired = (obj: JsonObject, key: string): ReadonlyArray<Json> => {
	const v = memberRequired(obj, key)
	assert.ok(isArray(v), `expected array for ${key}`)
	return v.items
}

const readStmtSpec = (obj: JsonObject, key: string): StatementSpec => {
	const sub = objRequired(memberRequired(obj, key), key)
	return {
		text: stringRequired(sub, "text"),
		advice: stringRequired(sub, "advice")
	}
}

/** Collects every node in an EXPLAIN (FORMAT JSON) plan tree, root first. */
const planNodesOf = (planNode: Json): ReadonlyArray<JsonObject> => {
	if (!isObject(planNode)) {
		return []
	}
	const children = planNode.members.get("Plans")
	return [
		planNode,
		...(children !== undefined && isArray(children) ? Arr.flatMap(children.items, planNodesOf) : [])
	]
}

const indexDrivenNodeTypes: ReadonlySet<string> = new Set([
	"Index Scan",
	"Index Only Scan",
	"Bitmap Heap Scan"
])

/** Summarizes a PostgreSQL EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) document for `"PubDoc"`. */
const summarizeExplain = (explainJson: string, label: string): PlanSummary => {
	const root = parseStrictJson(explainJson, label)
	assert.ok(isArray(root) && root.items.length > 0, `${label}: EXPLAIN JSON is non-empty array`)
	const top = objRequired(defined(root.items[0], `${label}: top explain entry`), label)
	const plan = objRequired(memberRequired(top, "Plan"), `${label}.Plan`)
	const nodes = planNodesOf(plan)
	const onPubDoc = Arr.filter(nodes, (n) => n.members.get("Relation Name") === "PubDoc")
	const pubDocScanTypes = Arr.map(onPubDoc, (n) => stringRequired(n, "Node Type"))
	const pubDocIndexes = Arr.map(onPubDoc, (n) => {
		const ix = n.members.get("Index Name")
		return typeof ix === "string" ? ix : ""
	})
	const pubDocLoops = Arr.map(onPubDoc, (n) => numberOrZero(n, "Actual Loops"))
	const pubDocSeqScans = Arr.filter(pubDocScanTypes, (t) => t === "Seq Scan").length
	const hasNestedLoop = Arr.some(nodes, (n) => n.members.get("Node Type") === "Nested Loop")
	const executionMillis = numberRequired(top, "Execution Time")
	const totalBuffers =
		numberOrZero(plan, "Shared Hit Blocks") + numberOrZero(plan, "Shared Read Blocks")
	return {
		hasNestedLoop,
		pubDocScanTypes,
		pubDocIndexes,
		pubDocLoops,
		pubDocSeqScans,
		executionMillis,
		totalBuffers
	}
}

/** Verifies every feedback annotation emitted by `pg_plan_advice` in `explainText` is `/* matched *\/`. */
const assertAllAdviceMatched = (explainText: string, label: string, spec: StatementSpec): void => {
	const matches = Arr.fromIterable(Str.matchAll(ADVICE_FEEDBACK_COMMENT)(explainText))
	const tags = Arr.map(matches, (m) => m[0])
	assert.ok(
		tags.length > 0,
		`${label}: expected pg_plan_advice matched feedback tags in EXPLAIN:\n${explainText}\nsql: ${spec.text}\nadvice: ${spec.advice}`
	)
	assert.ok(
		Arr.every(tags, (t) => t === "/* matched */"),
		`${label}: expected 100% /* matched */ advice (0 not matched, 0 failed, 0 conflicting), got tags [${Arr.join(tags, ", ")}]:\n${explainText}\nsql: ${spec.text}\nadvice: ${spec.advice}`
	)
	assert.ok(
		!Str.includes("not matched")(explainText) &&
			!Str.includes("failed")(explainText) &&
			!Str.includes("conflicting")(explainText) &&
			!Str.includes("inapplicable")(explainText),
		`${label}: unexpected negative pg_plan_advice feedback:\n${explainText}`
	)
}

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

/** Reads view metadata (`reloptions` and whether column `secret` is projected) in `schema`. */
const inspectViewsInSchema = Effect.fn("inspectViewsInSchema")(function* (
	member: PgMember,
	database: string,
	schema: string
) {
	const found = yield* rows(
		member,
		database,
		`SELECT n.nspname, c.relname, coalesce(pg_catalog.array_to_string(c.reloptions, ','), ''),
			EXISTS (
				SELECT 1 FROM pg_catalog.pg_attribute a
				WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped AND a.attname = 'secret'
			)::text
		FROM pg_catalog.pg_class c
		JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
		WHERE n.nspname = '${schema}' AND c.relkind = 'v'
		ORDER BY c.relname`
	)
	return Arr.map(found, (line): ViewInfo => {
		const [sc, name = "", opts = "", hasSecret = "false"] = Str.split("|")(line)
		return {
			schema: sc,
			name,
			reloptions: opts,
			hasSecretCol: hasSecret === "true" || hasSecret === "t"
		}
	})
})

/** Executes a single SQL statement inside a rolled-back transaction as `role` and returns its SQLSTATE or `"ok"`. */
const sqlStateAsRole = Effect.fn("sqlStateAsRole")(function* (
	member: PgMember,
	database: string,
	role: string,
	sql: string
) {
	return yield* Effect.scoped(
		Effect.gen(function* () {
			const c = yield* client(member, database)
			yield* begin(c, role)
			const state = yield* stateOf(c, sql)
			yield* query(c, "ROLLBACK")
			return state
		})
	)
})

/** Executes a read query inside a rolled-back transaction as `role` and returns `| `-delimited rows. */
const rowsAsRole = Effect.fn("rowsAsRole")(function* (
	member: PgMember,
	database: string,
	role: string,
	sql: string,
	values: ReadonlyArray<string>
) {
	return yield* Effect.scoped(
		Effect.gen(function* () {
			const c = yield* client(member, database)
			yield* begin(c, role)
			const res = yield* Effect.promise(() =>
				c.query({ text: sql, values: [...values], rowMode: "array" })
			)
			yield* query(c, "ROLLBACK")
			return Arr.map(res.rows, (row: ReadonlyArray<unknown>) => Arr.join(Arr.map(row, String), "|"))
		})
	)
})

const cellString = (v: unknown): string => {
	assert.ok(typeof v === "string", "expected string cell from pg text parser")
	return v
}

/** Executes a `slotDocs` statement as `role` and formats each row by column name (`slotId|pkg|path|body`), independent of SELECT list order. */
const slotDocRowsAsRole = Effect.fn("slotDocRowsAsRole")(function* (
	member: PgMember,
	database: string,
	role: string,
	sql: string
) {
	return yield* Effect.scoped(
		Effect.gen(function* () {
			const c = yield* client(member, database)
			yield* begin(c, role)
			yield* query(c, "SELECT pg_catalog.set_config('pg_plan_advice.advice', '', true)")
			const res = yield* Effect.promise(() =>
				c.query<Readonly<Record<string, unknown>>>({ text: sql, values: [] })
			)
			yield* query(c, "ROLLBACK")
			return Arr.map(
				res.rows,
				(row) =>
					`${cellString(row["slotId"])}|${cellString(row["pkg"])}|${cellString(row["path"])}|${cellString(row["body"])}`
			)
		})
	)
})

/** Runs 7 prepared executions under `pg_plan_advice.feedback_warnings = on`, then `EXPLAIN (ANALYZE, BUFFERS, PLAN_ADVICE, FORMAT JSON)`. */
const explainAdvisedOn = Effect.fn("explainAdvisedOn")(function* (
	member: PgMember,
	database: string,
	role: string,
	label: string,
	spec: StatementSpec,
	values: ReadonlyArray<string>
) {
	return yield* Effect.scoped(
		Effect.gen(function* () {
			const c = yield* client(member, database)
			const warnings: Array<string> = []
			c.on("notice", (n) => {
				warnings.push(`${n.message ?? ""}: ${n.detail ?? ""}`)
			})
			const stmtName = `bar_join_${label}`
			for (let i = 0; i < preparedExecutions; i += 1) {
				yield* begin(c, role)
				yield* query(c, "SET LOCAL pg_plan_advice.feedback_warnings = on")
				yield* Effect.promise(() =>
					c.query("SELECT pg_catalog.set_config('pg_plan_advice.advice', $1, true)", [spec.advice])
				)
				yield* Effect.promise(() =>
					c.query({ name: stmtName, text: spec.text, values: [...values] })
				)
				yield* query(c, "COMMIT")
			}
			assert.equal(
				warnings.length,
				0,
				`${label}: expected 0 pg_plan_advice feedback warnings across ${String(preparedExecutions)} custom/generic executions, got:\n${Arr.join(warnings, "\n")}\nsql: ${spec.text}\nadvice: ${spec.advice}`
			)

			yield* begin(c, role)
			yield* query(c, "SET LOCAL plan_cache_mode = force_generic_plan")
			yield* query(c, "SET LOCAL pg_plan_advice.always_store_advice_details = on")
			yield* Effect.promise(() =>
				c.query("SELECT pg_catalog.set_config('pg_plan_advice.advice', $1, true)", [spec.advice])
			)
			const explainRes = yield* Effect.promise(() =>
				c.query({
					text: `EXPLAIN (ANALYZE, BUFFERS, PLAN_ADVICE, FORMAT JSON) ${spec.text}`,
					values: [...values],
					rowMode: "array"
				})
			)
			yield* query(c, "COMMIT")
			const explainText = Arr.join(
				Arr.map(explainRes.rows, (r: ReadonlyArray<unknown>) => cellString(r[0])),
				"\n"
			)
			assertAllAdviceMatched(explainText, label, spec)
			return { explainText, summary: summarizeExplain(explainText, `${label} (advice on)`) }
		})
	)
})

/** Runs `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` as `role` with `pg_plan_advice.advice` cleared (unadvised planner). */
const explainAdviceOff = Effect.fn("explainAdviceOff")(function* (
	member: PgMember,
	database: string,
	role: string,
	label: string,
	spec: StatementSpec,
	values: ReadonlyArray<string>
) {
	return yield* Effect.scoped(
		Effect.gen(function* () {
			const c = yield* client(member, database)
			yield* begin(c, role)
			yield* query(c, "SET LOCAL plan_cache_mode = force_generic_plan")
			yield* query(c, "SELECT pg_catalog.set_config('pg_plan_advice.advice', '', true)")
			const explainRes = yield* Effect.promise(() =>
				c.query({
					text: `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${spec.text}`,
					values: [...values],
					rowMode: "array"
				})
			)
			yield* query(c, "COMMIT")
			const explainText = Arr.join(
				Arr.map(explainRes.rows, (r: ReadonlyArray<unknown>) => cellString(r[0])),
				"\n"
			)
			return { explainText, summary: summarizeExplain(explainText, `${label} (advice off)`) }
		})
	)
})

/** Computes the expected `(slotId, pkg, path, body)` row for 1-based slot index `s`. */
const expectedSlotRow = (s: number): string => {
	const pkg = ((s * 28) % publishedPkgCount) + 1
	const path = ((s * 29) % publishedPathCount) + 1
	const g = (pkg - 1) * publishedPathCount + path
	return `${String(s)}|${String(pkg)}|${String(path)}|doc-${String(g)}`
}

/**
 * Injects legacy `WITH (security_barrier = true)` into any barrierless `ps__*` or `pb__*` `CREATE VIEW` statement
 * to simulate a deployed pre-change v1 snapshot and SQL folder.
 */
const injectLegacySecurityBarrier = (text: string): string =>
	Str.replace(BARRIERLESS_PUB_OR_IMP_VIEW, "$1 WITH (security_barrier = true) AS SELECT")(text)

const withUpdatedMember = (obj: Json, key: string, f: (v: Json) => Json): Json =>
	isObject(obj)
		? jsonObject(
				Arr.map(Arr.fromIterable(obj.members.entries()), ([k, v]): readonly [string, Json] => [
					k,
					k === key ? f(v) : v
				])
			)
		: obj

/** Rewrites view `statements` in `snapshot.json` to inject legacy `WITH (security_barrier = true)` on pure-projection views. */
const downgradeSnapshotToLegacyBarrier = (snap: Json): Json =>
	withUpdatedMember(snap, "objects", (objs) => {
		if (!isArray(objs)) {
			return objs
		}
		return jsonArray(
			Arr.map(objs.items, (obj) => {
				if (!isObject(obj) || obj.members.get("kind") !== "view") {
					return obj
				}
				return withUpdatedMember(obj, "statements", (stmts) => {
					if (!isArray(stmts)) {
						return stmts
					}
					return jsonArray(
						Arr.map(stmts.items, (s) =>
							typeof s === "string" ? injectLegacySecurityBarrier(s) : s
						)
					)
				})
			})
		)
	})

const readSqlFolder = Effect.fn("readSqlFolder")(function* (
	fs: FileSystem.FileSystem,
	dir: string
) {
	const entries = yield* fs.readDirectory(dir)
	const sqlFiles = Arr.sort(Arr.filter(entries, Str.endsWith(".sql")), Order.String)
	const parts = yield* Effect.forEach(sqlFiles, (f) => fs.readFileString(`${dir}/${f}`))
	return Arr.join(parts, "\n")
})

/**
 * Pure-projection published and import views omit `security_barrier`, allowing a 35-row x 1,000,000-row
 * cross-installation join to execute as Nested Loop + Index Scan under both `planAdvice: "on"` and `"off"`
 * with < 50 ms execution time, < 5,000 buffers, 100% matched plan advice, zero direct table privileges, and
 * full leaky-operator isolation on the filtered derived publication (`security_barrier = true`).
 */
export const barrierlessPureProjectionImportJoins1MRowsByIndexOnPg19 = property.exhaust(
	finite((source) =>
		source.draw(
			element(["35-row ConsumerSlot x 1M-row PubDoc join + filtered ActivePubDoc"] as const)
		)
	),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const pubLayer = "Pub"
						const pubRoot = "BarPub"
						const conRoot = "BarCon"
						const checkoutRoot = yield* checkout
						const { member, name: database } = yield* db
						const fs = yield* FileSystem.FileSystem
						const dirOn = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-bar1m-on-" })
						const dirOff = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-bar1m-off-" })

						yield* Effect.addFinalizer(() =>
							dropRoles(member, database, conRoot).pipe(
								Effect.ignore,
								Effect.andThen(Effect.ignore(dropRoles(member, database, pubRoot)))
							)
						)

						for (const [dir, adviceMode] of [
							[dirOn, "on"],
							[dirOff, "off"]
						] as const) {
							yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
							yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText(adviceMode))
							yield* fs.writeFileString(
								`${dir}/publisher.schema.ts`,
								publisherSchemaText(pubLayer, pubRoot)
							)
							yield* fs.writeFileString(`${dir}/grants.schema.ts`, grantsSchemaText)
							yield* fs.writeFileString(
								`${dir}/consumer.schema.ts`,
								consumerSchemaText(conRoot, false)
							)
						}

						const admin = yield* client(member, database)
						yield* query(
							admin,
							`ALTER DATABASE "${database}" SET session_preload_libraries = 'pg_plan_advice'`
						)

						yield* runCli(
							checkoutRoot,
							dirOn,
							["migrate", "new", "grizzle.config.ts", "init"],
							member,
							database
						)
						yield* runCli(checkoutRoot, dirOn, ["generate", "grizzle.config.ts"], member, database)
						yield* runCli(checkoutRoot, dirOff, ["generate", "grizzle.config.ts"], member, database)
						yield* runCli(
							checkoutRoot,
							dirOn,
							["migrate", "grizzle.config.ts", "--lock-wait", "5"],
							member,
							database
						)

						const pubViews = yield* inspectViewsInSchema(
							member,
							database,
							`__grizzle__${pubRoot}__published`
						)
						const conViews = yield* inspectViewsInSchema(
							member,
							database,
							`__grizzle__${conRoot}__imports`
						)
						const purePubView = defined(
							Option.getOrUndefined(Arr.findFirst(pubViews, (v) => !v.hasSecretCol)),
							`pure-projection published view in __grizzle__${pubRoot}__published`
						)
						const filteredPubView = defined(
							Option.getOrUndefined(Arr.findFirst(pubViews, (v) => v.hasSecretCol)),
							`filtered published view in __grizzle__${pubRoot}__published`
						)
						const pureImpView = defined(
							Option.getOrUndefined(Arr.findFirst(conViews, (v) => !v.hasSecretCol)),
							`pure-projection import view in __grizzle__${conRoot}__imports`
						)
						const filteredImpView = defined(
							Option.getOrUndefined(Arr.findFirst(conViews, (v) => v.hasSecretCol)),
							`filtered import view in __grizzle__${conRoot}__imports`
						)

						assert.ok(
							!Str.includes("security_barrier")(purePubView.reloptions),
							`pure-projection published view must have NO security_barrier, got reloptions=${purePubView.reloptions}`
						)
						assert.ok(
							!Str.includes("security_barrier")(pureImpView.reloptions),
							`pure-projection import view must have NO security_barrier, got reloptions=${pureImpView.reloptions}`
						)
						assert.ok(
							Str.includes("security_barrier=true")(filteredPubView.reloptions),
							`filtered derived published view must KEEP security_barrier=true, got reloptions=${filteredPubView.reloptions}`
						)

						yield* query(
							admin,
							`INSERT INTO "${pubLayer}"."PubDoc" ("pkg", "path", "body", "active", "secret")
							 SELECT
								((g - 1) / ${String(publishedPathCount)}) + 1,
								((g - 1) % ${String(publishedPathCount)}) + 1,
								'doc-' || g::text,
								(g % 2 = 1),
								CASE WHEN g % 2 = 1 THEN 100 + (g % 7) ELSE ${String(hiddenRowSecret)} END
							 FROM pg_catalog.generate_series(1, ${String(publishedRowCount)}) AS g`
						)
						yield* query(
							admin,
							`INSERT INTO "${conRoot}"."ConsumerSlot" ("slotId", "pkg", "path")
							 SELECT s, ((s * 28) % ${String(publishedPkgCount)}) + 1, ((s * 29) % ${String(publishedPathCount)}) + 1
							 FROM pg_catalog.generate_series(1, ${String(consumerSlotCount)}) AS s`
						)
						yield* query(admin, `VACUUM (ANALYZE) "${pubLayer}"."PubDoc"`)
						yield* query(admin, `VACUUM (ANALYZE) "${conRoot}"."ConsumerSlot"`)

						const [countRow] = yield* query(
							admin,
							`SELECT pg_catalog.count(*)::text, (pg_catalog.pg_relation_size('"${pubLayer}"."PubDoc"') / 8192)::text FROM "${pubLayer}"."PubDoc"`
						)
						const [loadedCount, heapPagesText = "0"] = Str.split("|")(countRow ?? "0|0")
						const pubDocHeapPages = Number(heapPagesText)
						assert.equal(
							Number(loadedCount),
							publishedRowCount,
							`expected ${String(publishedRowCount)} rows in "${pubLayer}"."PubDoc"`
						)
						assert.ok(
							pubDocHeapPages > maxJoinBuffers,
							`expected 1M-row "${pubLayer}"."PubDoc" heap (${String(pubDocHeapPages)} pages) to exceed join buffer ceiling (${String(maxJoinBuffers)} pages)`
						)

						const [pubDocPkey = ""] = yield* query(
							admin,
							`SELECT i.relname
							 FROM pg_catalog.pg_index x
							 JOIN pg_catalog.pg_class i ON i.oid = x.indexrelid
							 WHERE x.indrelid = '"${pubLayer}"."PubDoc"'::regclass AND x.indisprimary`
						)
						assert.ok(Str.isNonEmpty(pubDocPkey), `"${pubLayer}"."PubDoc" has a primary key index`)

						const readerRole = yield* readRole(admin, conRoot)

						assert.equal(
							yield* sqlStateAsRole(
								member,
								database,
								readerRole,
								`SELECT "pkg", "path", "body" FROM "${pubLayer}"."PubDoc" LIMIT 1`
							),
							"42501",
							`consumer role ${readerRole} must NOT hold direct SELECT on "${pubLayer}"."PubDoc"`
						)
						assert.equal(
							yield* sqlStateAsRole(
								member,
								database,
								readerRole,
								`SELECT "pkg", "path", "body" FROM "${purePubView.schema}"."${purePubView.name}" LIMIT 1`
							),
							"42501",
							`consumer role ${readerRole} must NOT hold direct SELECT on publisher source view`
						)
						const directBarrierlessRows = yield* rowsAsRole(
							member,
							database,
							readerRole,
							`SELECT "pkg", "path", "body" FROM "${pureImpView.schema}"."${pureImpView.name}" WHERE "pkg" = 1 AND "path" = 1`,
							[]
						)
						assert.deepEqual(
							directBarrierlessRows,
							["1|1|doc-1"],
							`consumer role queries through barrierless import view without direct table privilege`
						)

						const directLeakyControl = yield* stateOf(
							admin,
							`SELECT pg_catalog.count(*) FROM "${pubLayer}"."PubDoc" WHERE "pkg" = 1 AND 1 / ("secret" - ${String(hiddenRowSecret)}) <> 999`
						)
						assert.equal(
							directLeakyControl,
							"22012",
							"direct unfiltered query on PubDoc must hit division-by-zero (22012) on hidden secret=42 rows"
						)

						const leakyRangeRows = yield* rowsAsRole(
							member,
							database,
							readerRole,
							`SELECT pg_catalog.count(*) FROM "${filteredImpView.schema}"."${filteredImpView.name}" WHERE "pkg" = 1 AND 1 / ("secret" - ${String(hiddenRowSecret)}) <> 999`,
							[]
						)
						assert.deepEqual(
							leakyRangeRows,
							[String(publishedPathCount / 2)],
							"security_barrier on ActivePubDoc prevents leaky division-by-zero from evaluating on filtered-out rows"
						)

						const leakyHiddenPointRows = yield* rowsAsRole(
							member,
							database,
							readerRole,
							`SELECT "pkg", "path" FROM "${filteredImpView.schema}"."${filteredImpView.name}" WHERE "pkg" = 1 AND "path" = 2 AND 1 / ("secret" - ${String(hiddenRowSecret)}) <> 999`,
							[]
						)
						assert.deepEqual(
							leakyHiddenPointRows,
							[],
							"security_barrier prevents leaky division-by-zero on a point lookup targeting a filtered-out row"
						)

						const ran = yield* node(
							dirOn,
							runnerScript(checkoutRoot, dirOn, dirOff),
							[],
							member,
							database,
							asSuperuser
						)
						assert.equal(ran.status, 0, `runtime runner failed: ${Arr.join(ran.lines, "\n")}`)
						const payload = objRequired(
							parseStrictJson(
								defined(Option.getOrUndefined(Arr.last(ran.lines)), "runner JSON line"),
								"runner payload"
							),
							"runner payload"
						)

						const expectedRows = Arr.makeBy(consumerSlotCount, (idx) => expectedSlotRow(idx + 1))
						const actualJoinedOn = Arr.map(arrayRequired(payload, "joined"), (entry) => {
							const o = objRequired(entry, "joined row")
							return `${String(numberRequired(o, "slotId"))}|${String(numberRequired(o, "pkg"))}|${String(numberRequired(o, "path"))}|${stringRequired(o, "body")}`
						})
						unorderedEqual(
							actualJoinedOn,
							expectedRows,
							"slotDocs returns exact 35 rows from 1,000,000-row PubDoc"
						)

						const activeHitRows = arrayRequired(payload, "activeHit")
						assert.equal(activeHitRows.length, 1, "activeDocByKey returns the active (1, 1) row")
						const activeHitObj = objRequired(
							defined(activeHitRows[0], "activeHit[0]"),
							"activeHit[0]"
						)
						assert.equal(stringRequired(activeHitObj, "body"), "doc-1")
						assert.equal(
							arrayRequired(payload, "activeMiss").length,
							0,
							"activeDocByKey hides inactive (1, 2) row"
						)

						const specsOn = objRequired(memberRequired(payload, "specsOn"), "specsOn")
						const specsOff = objRequired(memberRequired(payload, "specsOff"), "specsOff")
						const slotSpecOn = readStmtSpec(specsOn, "slotDocs")
						const activeSpecOn = readStmtSpec(specsOn, "activeDocByKey")
						const antiSpecOn = readStmtSpec(specsOn, "slotMissingActiveDocs")
						const slotSpecOff = readStmtSpec(specsOff, "slotDocs")
						const activeSpecOff = readStmtSpec(specsOff, "activeDocByKey")
						const antiSpecOff = readStmtSpec(specsOff, "slotMissingActiveDocs")

						assert.ok(
							Str.includes("INDEX_SCAN(")(slotSpecOn.advice) &&
								Str.includes(pubDocPkey)(slotSpecOn.advice),
							`slotDocs advice must target ${pubDocPkey} via INDEX_SCAN: ${slotSpecOn.advice}`
						)

						const joinOn = yield* explainAdvisedOn(
							member,
							database,
							readerRole,
							"slotDocs",
							slotSpecOn,
							[]
						)
						assert.equal(
							joinOn.summary.pubDocSeqScans,
							0,
							`slotDocs (advice on) must perform 0 Seq Scans on PubDoc:\n${joinOn.explainText}`
						)
						assert.ok(
							joinOn.summary.hasNestedLoop,
							`slotDocs (advice on) must use Nested Loop:\n${joinOn.explainText}`
						)
						assert.ok(
							joinOn.summary.pubDocScanTypes.length === 1 &&
								Arr.every(joinOn.summary.pubDocScanTypes, (t) => indexDrivenNodeTypes.has(t)),
							`slotDocs (advice on) must scan PubDoc via Index Scan / Index Only Scan:\n${joinOn.explainText}`
						)
						assert.deepEqual(
							joinOn.summary.pubDocIndexes,
							[pubDocPkey],
							`slotDocs (advice on) must push join keys into ${pubDocPkey}:\n${joinOn.explainText}`
						)
						assert.deepEqual(
							joinOn.summary.pubDocLoops,
							[consumerSlotCount],
							`slotDocs (advice on) must execute ${String(consumerSlotCount)} PK index probes:\n${joinOn.explainText}`
						)
						assert.ok(
							joinOn.summary.executionMillis < maxJoinExecutionMillis,
							`slotDocs (advice on) took ${String(joinOn.summary.executionMillis)} ms, expected < ${String(maxJoinExecutionMillis)} ms:\n${joinOn.explainText}`
						)
						assert.ok(
							joinOn.summary.totalBuffers < maxJoinBuffers &&
								joinOn.summary.totalBuffers < pubDocHeapPages,
							`slotDocs (advice on) touched ${String(joinOn.summary.totalBuffers)} buffers, expected < ${String(maxJoinBuffers)} (heap=${String(pubDocHeapPages)}):\n${joinOn.explainText}`
						)

						const joinRowsOff = yield* slotDocRowsAsRole(
							member,
							database,
							readerRole,
							slotSpecOff.text
						)
						unorderedEqual(
							joinRowsOff,
							expectedRows,
							"slotDocs under planAdvice=off returns identical 35 rows"
						)
						const joinOff = yield* explainAdviceOff(
							member,
							database,
							readerRole,
							"slotDocs",
							slotSpecOff,
							[]
						)
						assert.equal(
							joinOff.summary.pubDocSeqScans,
							0,
							`slotDocs (advice off) must perform 0 Seq Scans on PubDoc:\n${joinOff.explainText}`
						)
						assert.deepEqual(
							{
								hasNestedLoop: joinOff.summary.hasNestedLoop,
								pubDocScanTypes: joinOff.summary.pubDocScanTypes,
								pubDocIndexes: joinOff.summary.pubDocIndexes,
								pubDocLoops: joinOff.summary.pubDocLoops
							},
							{
								hasNestedLoop: joinOn.summary.hasNestedLoop,
								pubDocScanTypes: joinOn.summary.pubDocScanTypes,
								pubDocIndexes: joinOn.summary.pubDocIndexes,
								pubDocLoops: joinOn.summary.pubDocLoops
							},
							`slotDocs plan shape under advice=off must match advice=on:\nOFF:\n${joinOff.explainText}\nON:\n${joinOn.explainText}`
						)
						assert.ok(
							joinOff.summary.executionMillis < maxJoinExecutionMillis,
							`slotDocs (advice off) took ${String(joinOff.summary.executionMillis)} ms, expected < ${String(maxJoinExecutionMillis)} ms`
						)
						assert.ok(
							joinOff.summary.totalBuffers < maxJoinBuffers,
							`slotDocs (advice off) touched ${String(joinOff.summary.totalBuffers)} buffers, expected < ${String(maxJoinBuffers)}`
						)

						const pointOn = yield* explainAdvisedOn(
							member,
							database,
							readerRole,
							"activeDocByKey",
							activeSpecOn,
							["1", "1"]
						)
						assert.equal(
							pointOn.summary.pubDocSeqScans,
							0,
							`activeDocByKey (advice on) pushes parameter lookup past security_barrier into PK index:\n${pointOn.explainText}`
						)
						assert.deepEqual(
							pointOn.summary.pubDocIndexes,
							[pubDocPkey],
							`activeDocByKey (advice on) uses ${pubDocPkey}:\n${pointOn.explainText}`
						)
						assert.ok(
							pointOn.summary.totalBuffers < maxPointLookupBuffers,
							`activeDocByKey (advice on) touched ${String(pointOn.summary.totalBuffers)} buffers, expected < ${String(maxPointLookupBuffers)}`
						)

						const pointOff = yield* explainAdviceOff(
							member,
							database,
							readerRole,
							"activeDocByKey",
							activeSpecOff,
							["1", "1"]
						)
						assert.equal(
							pointOff.summary.pubDocSeqScans,
							0,
							`activeDocByKey (advice off) pushes parameter lookup past security_barrier into PK index:\n${pointOff.explainText}`
						)
						assert.deepEqual(
							pointOff.summary.pubDocIndexes,
							[pubDocPkey],
							`activeDocByKey (advice off) uses ${pubDocPkey}:\n${pointOff.explainText}`
						)
						assert.ok(
							pointOff.summary.totalBuffers < maxPointLookupBuffers,
							`activeDocByKey (advice off) touched ${String(pointOff.summary.totalBuffers)} buffers, expected < ${String(maxPointLookupBuffers)}`
						)

						const missingActiveRows = arrayRequired(payload, "missingActive")
						const expectedMissing = Arr.filter(
							Arr.makeBy(consumerSlotCount, (idx) => (((idx + 1) * 29) % publishedPathCount) + 1),
							(p) => p % 2 === 0
						).length
						assert.equal(
							missingActiveRows.length,
							expectedMissing,
							"slotMissingActiveDocs returns exactly the slots pointing at inactive (even path) rows"
						)
						const antiOn = yield* explainAdvisedOn(
							member,
							database,
							readerRole,
							"slotMissingActiveDocs",
							antiSpecOn,
							[]
						)
						assert.equal(
							antiOn.summary.pubDocSeqScans,
							0,
							`slotMissingActiveDocs (advice on) must perform 0 Seq Scans on 1M-row filtered PubDoc:\n${antiOn.explainText}`
						)
						assert.deepEqual(
							antiOn.summary.pubDocIndexes,
							[pubDocPkey],
							`slotMissingActiveDocs (advice on) must probe ${pubDocPkey} via TestedOffsetZero:\n${antiOn.explainText}`
						)
						assert.deepEqual(
							antiOn.summary.pubDocLoops,
							[consumerSlotCount],
							`slotMissingActiveDocs (advice on) must execute ${String(consumerSlotCount)} PK index probes:\n${antiOn.explainText}`
						)
						assert.ok(
							antiOn.summary.totalBuffers < maxJoinBuffers,
							`slotMissingActiveDocs (advice on) touched ${String(antiOn.summary.totalBuffers)} buffers, expected < ${String(maxJoinBuffers)}`
						)
						const antiOff = yield* explainAdviceOff(
							member,
							database,
							readerRole,
							"slotMissingActiveDocs",
							antiSpecOff,
							[]
						)
						assert.equal(
							antiOff.summary.pubDocSeqScans,
							0,
							`slotMissingActiveDocs (advice off) must perform 0 Seq Scans on 1M-row filtered PubDoc:\n${antiOff.explainText}`
						)
						assert.deepEqual(
							antiOff.summary.pubDocIndexes,
							[pubDocPkey],
							`slotMissingActiveDocs (advice off) must probe ${pubDocPkey} via TestedOffsetZero:\n${antiOff.explainText}`
						)
						assert.ok(
							antiOff.summary.totalBuffers < maxJoinBuffers,
							`slotMissingActiveDocs (advice off) touched ${String(antiOff.summary.totalBuffers)} buffers, expected < ${String(maxJoinBuffers)}`
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "PG 19 reloptions, EXPLAIN (ANALYZE, BUFFERS, PLAN_ADVICE, FORMAT JSON), pg_plan_advice feedback_warnings, SQLSTATE 42501/22012, and relational algebra over 1,000,000 rows"
		},
		box: "35-row ConsumerSlot joined to 1,000,000-row pure-projection PubDoc import plus filtered ActivePubDoc point lookup and leaky-operator check across advice on and off",
		kept: [],
		kills: []
	}
)

const adviceModes = ["on", "off"] as const
type AdviceMode = (typeof adviceModes)[number]

/**
 * Compiler invariant: joining a local relation into a filtered (`security_barrier = true`) imported view is
 * refused at compile time (both `generate` and `migrate new`), whereas a pure-projection import join and a
 * parameter point-lookup on the filtered import both compile cleanly.
 */
export const joiningFilteredBarrierImportIsRefusedAtCompileTime = property.exhaust(
	finite<AdviceMode>((source) => source.draw(element(adviceModes))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			(planAdvice) =>
				Effect.scoped(
					Effect.gen(function* () {
						const pubLayer = "NegPub"
						const pubRoot = "BarNegPub"
						const conRoot = "BarNegCon"
						const checkoutRoot = yield* checkout
						const { member, name: database } = yield* db
						const fs = yield* FileSystem.FileSystem
						const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-barneg-" })

						yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
						yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText(planAdvice))
						yield* fs.writeFileString(
							`${dir}/publisher.schema.ts`,
							publisherSchemaText(pubLayer, pubRoot)
						)
						yield* fs.writeFileString(`${dir}/grants.schema.ts`, grantsSchemaText)

						yield* fs.writeFileString(
							`${dir}/consumer.schema.ts`,
							consumerSchemaText(conRoot, false)
						)
						yield* runCli(checkoutRoot, dir, ["generate", "grizzle.config.ts"], member, database)

						yield* fs.writeFileString(
							`${dir}/consumer.schema.ts`,
							consumerSchemaText(conRoot, true)
						)
						const refusedGen = yield* grizzle(
							checkoutRoot,
							dir,
							["generate", "grizzle.config.ts"],
							member,
							database,
							asSuperuser
						)
						const genOut = Arr.join(refusedGen.lines, "\n")
						assert.equal(
							refusedGen.status,
							1,
							`joining ConsumerSlot into filtered security_barrier import must be refused at generate (planAdvice=${planAdvice}): ${genOut}`
						)
						assert.ok(
							Str.includes("GZ1113")(genOut) &&
								GZ_CODE.test(genOut) &&
								!Str.includes("GZ0920")(genOut) &&
								!Str.includes("internal error")(genOut),
							`expected structured GZ1113 compiler refusal (not ICE) for unindexed import join: ${genOut}`
						)

						const refusedMig = yield* grizzle(
							checkoutRoot,
							dir,
							["migrate", "new", "grizzle.config.ts", "init"],
							member,
							database,
							asSuperuser
						)
						const migOut = Arr.join(refusedMig.lines, "\n")
						assert.equal(
							refusedMig.status,
							1,
							`joining ConsumerSlot into filtered security_barrier import must also be refused at migrate new: ${migOut}`
						)
						assert.ok(
							Str.includes("GZ1113")(migOut) &&
								GZ_CODE.test(migOut) &&
								!Str.includes("GZ0920")(migOut) &&
								!Str.includes("internal error")(migOut),
							`expected structured GZ1113 compiler refusal at migrate new: ${migOut}`
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "compiler index-lookup invariant refusing local-table joins over filtered security_barrier imports while admitting parameter point lookups and barrierless pure-projection joins"
		},
		box: "(planAdvice: on | off across valid pure-projection join + filtered point lookup vs refused local-table join over filtered ActivePubDoc)",
		kept: [],
		kills: []
	}
)

/**
 * Two-generation in-place upgrade from legacy `WITH (security_barrier = true)` pure-projection views to
 * barrierless views via `ALTER VIEW ... RESET (security_barrier)` without dropping active dependent consumer
 * views, while keeping `security_barrier = true` on filtered derived views.
 */
export const pureProjectionViewsUpgradeFromSecurityBarrierInPlace = property.exhaust(
	finite((source) =>
		source.draw(element(["legacy security_barrier=true -> barrierless RESET in-place"] as const))
	),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const pubLayer = "UpgPub"
						const pubRoot = "BarUpgPub"
						const conRoot = "BarUpgCon"
						const checkoutRoot = yield* checkout
						const { member, name: database } = yield* db
						const fs = yield* FileSystem.FileSystem
						const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-barupg-" })

						yield* Effect.addFinalizer(() =>
							dropRoles(member, database, conRoot).pipe(
								Effect.ignore,
								Effect.andThen(Effect.ignore(dropRoles(member, database, pubRoot)))
							)
						)

						yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
						yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText("on"))
						yield* fs.writeFileString(
							`${dir}/publisher.schema.ts`,
							publisherSchemaText(pubLayer, pubRoot)
						)
						yield* fs.writeFileString(`${dir}/grants.schema.ts`, grantsSchemaText)
						yield* fs.writeFileString(
							`${dir}/consumer.schema.ts`,
							consumerSchemaText(conRoot, false)
						)

						const admin = yield* client(member, database)
						yield* query(
							admin,
							`ALTER DATABASE "${database}" SET session_preload_libraries = 'pg_plan_advice'`
						)

						yield* runCli(
							checkoutRoot,
							dir,
							["migrate", "new", "grizzle.config.ts", "init"],
							member,
							database
						)
						yield* runCli(checkoutRoot, dir, ["generate", "grizzle.config.ts"], member, database)

						for (const root of [pubRoot, conRoot]) {
							const initDir = `${dir}/migrations/${root}/1_init`
							const rawSnap = yield* fs.readFileString(`${initDir}/snapshot.json`)
							const downgradedSnap = downgradeSnapshotToLegacyBarrier(
								parseStrictJson(rawSnap, `${root}/1_init/snapshot.json`)
							)
							const writtenSnap = writeJson(downgradedSnap)
							assert.ok(
								writtenSnap !== rawSnap,
								`fresh ${root}/1_init/snapshot.json must emit barrierless pure-projection views before legacy downgrade`
							)
							yield* fs.writeFileString(`${initDir}/snapshot.json`, writtenSnap)
							const entries = yield* fs.readDirectory(initDir)
							for (const file of Arr.filter(entries, Str.endsWith(".sql"))) {
								const text = yield* fs.readFileString(`${initDir}/${file}`)
								yield* fs.writeFileString(`${initDir}/${file}`, injectLegacySecurityBarrier(text))
							}
						}

						yield* runCli(
							checkoutRoot,
							dir,
							["migrate", "grizzle.config.ts", "--lock-wait", "5"],
							member,
							database
						)

						const pubViewsV1 = yield* inspectViewsInSchema(
							member,
							database,
							`__grizzle__${pubRoot}__published`
						)
						const conViewsV1 = yield* inspectViewsInSchema(
							member,
							database,
							`__grizzle__${conRoot}__imports`
						)
						const purePubV1 = defined(
							Option.getOrUndefined(Arr.findFirst(pubViewsV1, (v) => !v.hasSecretCol)),
							"v1 pure-projection published view"
						)
						const filteredPubV1 = defined(
							Option.getOrUndefined(Arr.findFirst(pubViewsV1, (v) => v.hasSecretCol)),
							"v1 filtered published view"
						)
						const pureImpV1 = defined(
							Option.getOrUndefined(Arr.findFirst(conViewsV1, (v) => !v.hasSecretCol)),
							"v1 pure-projection import view"
						)

						assert.ok(
							Str.includes("security_barrier=true")(purePubV1.reloptions),
							`v1 baseline pure published view starts with security_barrier=true: ${purePubV1.reloptions}`
						)
						assert.ok(
							Str.includes("security_barrier=true")(pureImpV1.reloptions),
							`v1 baseline pure import view starts with security_barrier=true: ${pureImpV1.reloptions}`
						)
						assert.ok(
							Str.includes("security_barrier=true")(filteredPubV1.reloptions),
							`v1 baseline filtered published view has security_barrier=true: ${filteredPubV1.reloptions}`
						)

						yield* query(
							admin,
							`INSERT INTO "${pubLayer}"."PubDoc" ("pkg", "path", "body", "active", "secret") VALUES
							 (1, 1, 'v1-doc-1', true, 100),
							 (1, 2, 'v1-doc-2', false, ${String(hiddenRowSecret)})`
						)
						const v1Oids = yield* query(
							admin,
							`SELECT c.oid::text FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
							 WHERE (n.nspname = '${purePubV1.schema}' AND c.relname = '${purePubV1.name}')
							    OR (n.nspname = '${pureImpV1.schema}' AND c.relname = '${pureImpV1.name}')
							 ORDER BY n.nspname, c.relname`
						)

						yield* runCli(
							checkoutRoot,
							dir,
							["migrate", "new", "grizzle.config.ts", "upgrade_barrierless"],
							member,
							database
						)
						yield* runCli(checkoutRoot, dir, ["generate", "grizzle.config.ts"], member, database)

						const pubUpgSql = yield* readSqlFolder(
							fs,
							`${dir}/migrations/${pubRoot}/2_upgrade_barrierless`
						)
						const conUpgSql = yield* readSqlFolder(
							fs,
							`${dir}/migrations/${conRoot}/2_upgrade_barrierless`
						)
						assert.ok(
							Str.includes("ALTER VIEW")(pubUpgSql) &&
								Str.includes("RESET (security_barrier)")(pubUpgSql) &&
								Str.includes(purePubV1.name)(pubUpgSql) &&
								!Str.includes(`DROP VIEW`)(pubUpgSql) &&
								!Str.includes(filteredPubV1.name)(pubUpgSql),
							`publisher v2 upgrade must ALTER VIEW ${purePubV1.name} RESET (security_barrier) without DROP VIEW or touching filtered ${filteredPubV1.name}:\n${pubUpgSql}`
						)
						assert.ok(
							Str.includes("ALTER VIEW")(conUpgSql) &&
								Str.includes("RESET (security_barrier)")(conUpgSql) &&
								Str.includes(pureImpV1.name)(conUpgSql) &&
								!Str.includes(`DROP VIEW`)(conUpgSql),
							`consumer v2 upgrade must ALTER VIEW ${pureImpV1.name} RESET (security_barrier) without DROP VIEW:\n${conUpgSql}`
						)

						yield* runCli(
							checkoutRoot,
							dir,
							["migrate", "grizzle.config.ts", "--lock-wait", "5"],
							member,
							database
						)
						yield* runCli(checkoutRoot, dir, ["ready", "grizzle.config.ts"], member, database)

						const pubViewsV2 = yield* inspectViewsInSchema(
							member,
							database,
							`__grizzle__${pubRoot}__published`
						)
						const conViewsV2 = yield* inspectViewsInSchema(
							member,
							database,
							`__grizzle__${conRoot}__imports`
						)
						const purePubV2 = defined(
							Option.getOrUndefined(Arr.findFirst(pubViewsV2, (v) => v.name === purePubV1.name)),
							"v2 pure-projection published view kept same name"
						)
						const filteredPubV2 = defined(
							Option.getOrUndefined(
								Arr.findFirst(pubViewsV2, (v) => v.name === filteredPubV1.name)
							),
							"v2 filtered published view kept same name"
						)
						const pureImpV2 = defined(
							Option.getOrUndefined(Arr.findFirst(conViewsV2, (v) => v.name === pureImpV1.name)),
							"v2 pure-projection import view kept same name"
						)

						assert.ok(
							!Str.includes("security_barrier")(purePubV2.reloptions),
							`v2 upgraded pure published view must have NO security_barrier, got ${purePubV2.reloptions}`
						)
						assert.ok(
							!Str.includes("security_barrier")(pureImpV2.reloptions),
							`v2 upgraded pure import view must have NO security_barrier, got ${pureImpV2.reloptions}`
						)
						assert.ok(
							Str.includes("security_barrier=true")(filteredPubV2.reloptions),
							`v2 filtered published view must KEEP security_barrier=true, got ${filteredPubV2.reloptions}`
						)

						const v2Oids = yield* query(
							admin,
							`SELECT c.oid::text FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
							 WHERE (n.nspname = '${purePubV2.schema}' AND c.relname = '${purePubV2.name}')
							    OR (n.nspname = '${pureImpV2.schema}' AND c.relname = '${pureImpV2.name}')
							 ORDER BY n.nspname, c.relname`
						)
						assert.deepEqual(
							v2Oids,
							v1Oids,
							"in-place ALTER VIEW ... RESET (security_barrier) preserves exact OIDs of both publisher and dependent consumer views"
						)

						const readerRole = yield* readRole(admin, conRoot)
						const impRowsAfter = yield* rowsAsRole(
							member,
							database,
							readerRole,
							`SELECT "pkg", "path", "body" FROM "${pureImpV2.schema}"."${pureImpV2.name}" ORDER BY "pkg", "path"`,
							[]
						)
						assert.deepEqual(
							impRowsAfter,
							["1|1|v1-doc-1", "1|2|v1-doc-2"],
							"consumer role reads exact rows through upgraded barrierless import view"
						)
						assert.equal(
							yield* sqlStateAsRole(
								member,
								database,
								readerRole,
								`SELECT "pkg" FROM "${pubLayer}"."PubDoc" LIMIT 1`
							),
							"42501",
							"consumer role remains denied direct SELECT on publisher table after upgrade"
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "in-place ALTER VIEW ... RESET (security_barrier) upgrade across two generations with active dependent views"
		},
		box: "2-generation upgrade resetting security_barrier on pure-projection ps__* and pb__* views without DROP VIEW while preserving filtered ps__* barrier and active dependent views",
		kept: [],
		kills: []
	}
)

/**
 * Rows seeded into each table of the multi-hop + leading-enum-domain pushdown test (`CatalogEntry` and `CatalogBody`).
 *
 * @limitKind provisional
 * @owner the import-barrier-index-join test (test/pg/cli)
 * @unit rows
 * @scope one multi-hop enum-keyed publisher seed
 * @guards a table too small for PG to prefer PK Index Scans over Seq Scans under force_generic_plan
 */
const chainStoreRowCount = 10_000

/**
 * Maximum shared buffers for the 3-row multi-hop join (`LocalReq -> ImportedEntry -> ImportedBody`) and single-row
 * leading-enum-domain point lookup over `chainStoreRowCount` rows.
 *
 * @limitKind provisional
 * @owner the import-barrier-index-join test (test/pg/cli)
 * @unit 8 KiB PostgreSQL buffer pages
 * @scope one EXPLAIN (ANALYZE, BUFFERS) execution on the 10,000-row multi-hop store
 * @guards a regression to Subquery Scan / Seq Scan touching all 10,000 rows
 */
const maxChainBuffers = 150

const chainPublisherSchemaText = (
	pubLayer: string,
	pubRoot: string
): string => `import * as g from "@bjornpagen/grizzle/schema"

export const DocKind = g.enumeration("DocKind", ["item", "stimulus", "test"])
const IdText = g.str.bytes(64)
const BodyText = g.str.bytes(64)

export const CatalogEntry = g.relation(
	"CatalogEntry",
	{ kind: DocKind.one, identifier: IdText, digest: g.int4 },
	(e) => [e.kind, e.identifier]
)

export const CatalogBody = g.relation(
	"CatalogBody",
	{ digest: g.int4, payload: BodyText },
	(b) => [b.digest]
)

export const catalogEntries = g.publish("catalogEntries", CatalogEntry, (e) => [
	e.kind,
	e.identifier,
	e.digest
])

export const catalogBodies = g.publish("catalogBodies", CatalogBody, (b) => [b.digest, b.payload])

export const ${pubLayer} = g.schema(
	"${pubLayer}",
	[CatalogEntry, CatalogBody],
	[catalogEntries, catalogBodies]
)

export const ${pubRoot} = g.layer("${pubRoot}", [${pubLayer}], [], [])

export const editor = g.principal("editor", ${pubRoot}, [], [], [], [], [], [], [], [])

export const pub_app = g.loginRole("pub_app", ${pubRoot}, [editor], 4, 10_000)
`

const chainGrantsSchemaText = `import * as g from "@bjornpagen/grizzle/schema"
import { reader } from "./consumer.schema.ts"
import { catalogBodies, catalogEntries } from "./publisher.schema.ts"

export const entriesGrant = g.grant(catalogEntries, [reader])
export const bodiesGrant = g.grant(catalogBodies, [reader])
`

const chainConsumerSchemaText = (
	conRoot: string
): string => `import * as g from "@bjornpagen/grizzle/schema"
import { catalogBodies, catalogEntries, DocKind } from "./publisher.schema.ts"

const IdText = g.str.bytes(64)

export const ImportedEntry = g.import(
	"CatalogEntry",
	{ publication: catalogEntries, definition: g.sameBundle },
	(p) => [p.kind, p.identifier, p.digest],
	(e) => [e.kind, e.identifier]
)

export const ImportedBody = g.import(
	"CatalogBody",
	{ publication: catalogBodies, definition: g.sameBundle },
	(p) => [p.digest, p.payload],
	(b) => [b.digest]
)

export const LocalReq = g.relation(
	"LocalReq",
	{ batchId: g.int4, reqId: g.int4, identifier: IdText },
	(r) => [r.batchId, r.reqId]
)

export const ${conRoot} = g.schema(
	"${conRoot}",
	[ImportedEntry, ImportedBody, LocalReq],
	[]
)

export const entryByKindAndId = g
	.query("entryByKindAndId", ${conRoot})
	.params({ kind: DocKind.one, identifier: IdText })
	.rule((r, p) => {
		const { e } = r.vars({ e: ImportedEntry })
		return r
			.atom(ImportedEntry, { kind: p.kind, identifier: p.identifier, digest: e.digest })
			.project({ kind: p.kind, identifier: p.identifier, digest: e.digest })
	})

export const chainedEntriesAndBodies = g
	.query("chainedEntriesAndBodies", ${conRoot})
	.params({ batchId: g.int4 })
	.rule((r, p) => {
		const { req, e, b } = r.vars({ req: LocalReq, e: ImportedEntry, b: ImportedBody })
		return r
			.atom(LocalReq, { batchId: p.batchId, reqId: req.reqId, identifier: req.identifier })
			.atom(ImportedEntry, {
				kind: DocKind.value.stimulus,
				identifier: req.identifier,
				digest: e.digest
			})
			.atom(ImportedBody, { digest: e.digest, payload: b.payload })
			.project({ reqId: req.reqId, identifier: req.identifier, payload: b.payload })
	})

export const reader = g.principal(
	"reader",
	${conRoot},
	[],
	[entryByKindAndId, chainedEntriesAndBodies],
	[],
	[],
	[],
	[g.policy(LocalReq, g.allTuples)],
	[],
	[]
)

export const con_app = g.loginRole("con_app", ${conRoot}, [reader], 4, 10_000)
`

const chainSpecRunnerScript = (dir: string): string => `
import * as Con from "${dir}/consumer.schema.g.js"
const stmtOf = (q) => q.calls?.reader?.statement ?? q.prepared?.statement
console.log(JSON.stringify({
	entryByKindAndId: { text: stmtOf(Con.entryByKindAndId).text, advice: stmtOf(Con.entryByKindAndId).advice },
	chainedEntriesAndBodies: { text: stmtOf(Con.chainedEntriesAndBodies).text, advice: stmtOf(Con.chainedEntriesAndBodies).advice }
}))
`

/**
 * Pure-projection barrierless views allow PG 19 to:
 * 1. Push cross-installation enum domain predicates (`CoerceToDomain`, which PG treats as non-leakproof and refuses
 *    to push past `security_barrier = true`) directly into a leading-enum publisher PK index under `force_generic_plan`;
 * 2. Execute a multi-hop cross-installation join (`LocalReq -> ImportedEntry -> ImportedBody`, mirroring AlphaTest's
 *    `reviewPassages` / `d2-catalog`) as plain Nested Loop + Index Scans with zero `LATERAL`, zero `Subquery Scan`,
 *    zero `Seq Scan`, and 100% matched `pg_plan_advice` (`g__0#2` and `g__0#3`).
 */
export const barrierlessMultiHopChainAndLeadingEnumDomainPushdownOnPg19 = property.exhaust(
	finite((source) => source.draw(element(["leading-enum CoerceToDomain + 2-hop chain"] as const))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const pubLayer = "ChPub"
						const pubRoot = "BarChPub"
						const conRoot = "BarChCon"
						const checkoutRoot = yield* checkout
						const { member, name: database } = yield* db
						const fs = yield* FileSystem.FileSystem
						const dirOn = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-barch-on-" })
						const dirOff = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-barch-off-" })

						yield* Effect.addFinalizer(() =>
							dropRoles(member, database, conRoot).pipe(
								Effect.ignore,
								Effect.andThen(Effect.ignore(dropRoles(member, database, pubRoot)))
							)
						)

						for (const [dir, mode] of [
							[dirOn, "on"],
							[dirOff, "off"]
						] as const) {
							yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
							yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText(mode))
							yield* fs.writeFileString(
								`${dir}/publisher.schema.ts`,
								chainPublisherSchemaText(pubLayer, pubRoot)
							)
							yield* fs.writeFileString(`${dir}/grants.schema.ts`, chainGrantsSchemaText)
							yield* fs.writeFileString(
								`${dir}/consumer.schema.ts`,
								chainConsumerSchemaText(conRoot)
							)
						}

						const admin = yield* client(member, database)
						yield* query(
							admin,
							`ALTER DATABASE "${database}" SET session_preload_libraries = 'pg_plan_advice'`
						)

						yield* runCli(
							checkoutRoot,
							dirOn,
							["migrate", "new", "grizzle.config.ts", "init"],
							member,
							database
						)
						yield* runCli(checkoutRoot, dirOn, ["generate", "grizzle.config.ts"], member, database)
						yield* runCli(checkoutRoot, dirOff, ["generate", "grizzle.config.ts"], member, database)
						yield* runCli(
							checkoutRoot,
							dirOn,
							["migrate", "grizzle.config.ts", "--lock-wait", "5"],
							member,
							database
						)

						yield* query(
							admin,
							`INSERT INTO "${pubLayer}"."CatalogEntry" ("kind", "identifier", "digest")
							 SELECT (g % 3)::int2::"${pubLayer}"."DocKind", 'doc-' || g::text, g
							 FROM generate_series(1, ${String(chainStoreRowCount)}) AS g`
						)
						yield* query(
							admin,
							`INSERT INTO "${pubLayer}"."CatalogBody" ("digest", "payload")
							 SELECT g, 'payload-' || g::text
							 FROM generate_series(1, ${String(chainStoreRowCount)}) AS g`
						)
						yield* query(
							admin,
							`INSERT INTO "${conRoot}"."LocalReq" ("batchId", "reqId", "identifier") VALUES
							 (7, 1, 'doc-1'), (7, 2, 'doc-4000'), (7, 3, 'doc-9997')`
						)
						yield* query(admin, `ANALYZE "${pubLayer}"."CatalogEntry"`)
						yield* query(admin, `ANALYZE "${pubLayer}"."CatalogBody"`)
						yield* query(admin, `ANALYZE "${conRoot}"."LocalReq"`)

						const loadSpecs = Effect.fn("loadChainSpecs")(function* (dir: string) {
							const ran = yield* node(
								dir,
								chainSpecRunnerScript(dir),
								[],
								member,
								database,
								asSuperuser
							)
							assert.equal(ran.status, 0, `load specs: ${Arr.join(ran.lines, "\n")}`)
							const parsed = objRequired(
								parseStrictJson(Arr.join(ran.lines, "\n"), "specs"),
								"specs"
							)
							return {
								point: readStmtSpec(parsed, "entryByKindAndId"),
								chain: readStmtSpec(parsed, "chainedEntriesAndBodies")
							}
						})

						const specsOn = yield* loadSpecs(dirOn)
						const specsOff = yield* loadSpecs(dirOff)
						assert.ok(
							!Str.includes("LATERAL")(specsOn.chain.text) &&
								!Str.includes("OFFSET 0")(specsOn.chain.text),
							`2-hop barrierless chain must emit plain JOINs with zero LATERAL/OFFSET 0:\n${specsOn.chain.text}`
						)
						assert.ok(
							Str.includes("g__0#2")(specsOn.chain.advice) &&
								Str.includes("g__0#3")(specsOn.chain.advice),
							`2-hop barrierless chain advice must target pulled-up g__0#2 and g__0#3:\n${specsOn.chain.advice}`
						)

						const readerRole = yield* readRole(admin, conRoot)

						const checkPlanNodes = (
							explainJson: string,
							label: string,
							relNames: ReadonlyArray<string>
						) => {
							const root = parseStrictJson(explainJson, label)
							assert.ok(isArray(root) && root.items.length > 0, `${label}: non-empty EXPLAIN JSON`)
							const top = objRequired(defined(root.items[0], `${label}: top`), label)
							const plan = objRequired(memberRequired(top, "Plan"), `${label}.Plan`)
							const nodes = planNodesOf(plan)
							const subqueries = Arr.filter(
								nodes,
								(n) => n.members.get("Node Type") === "Subquery Scan"
							)
							assert.equal(
								subqueries.length,
								0,
								`${label}: barrierless pull-up must emit 0 Subquery Scan nodes:\n${explainJson}`
							)
							for (const rel of relNames) {
								const onRel = Arr.filter(nodes, (n) => n.members.get("Relation Name") === rel)
								assert.ok(onRel.length > 0, `${label}: expected scan on ${rel}:\n${explainJson}`)
								assert.ok(
									Arr.every(onRel, (n) => indexDrivenNodeTypes.has(stringRequired(n, "Node Type"))),
									`${label}: expected Index Scan on ${rel} (no Seq Scan):\n${explainJson}`
								)
								if (rel === "CatalogEntry") {
									assert.ok(
										Arr.every(onRel, (n) => {
											const cond = n.members.get("Index Cond")
											return (
												typeof cond === "string" &&
												Str.includes("kind")(cond) &&
												Str.includes("identifier")(cond)
											)
										}),
										`${label}: leading enum domain (kind) and identifier must both be pushed into CatalogEntry Index Cond:\n${explainJson}`
									)
								}
							}
							const buffers =
								numberOrZero(plan, "Shared Hit Blocks") + numberOrZero(plan, "Shared Read Blocks")
							assert.ok(
								buffers < maxChainBuffers,
								`${label}: touched ${String(buffers)} buffers, expected < ${String(maxChainBuffers)}`
							)
						}

						const pointOn = yield* explainAdvisedOn(
							member,
							database,
							readerRole,
							"entryByKindAndId",
							specsOn.point,
							["doc-4000", "1"]
						)
						checkPlanNodes(pointOn.explainText, "entryByKindAndId (advice on)", ["CatalogEntry"])
						const pointOff = yield* explainAdviceOff(
							member,
							database,
							readerRole,
							"entryByKindAndId",
							specsOff.point,
							["doc-4000", "1"]
						)
						checkPlanNodes(pointOff.explainText, "entryByKindAndId (advice off)", ["CatalogEntry"])

						const chainOn = yield* explainAdvisedOn(
							member,
							database,
							readerRole,
							"chainedEntriesAndBodies",
							specsOn.chain,
							["7"]
						)
						checkPlanNodes(chainOn.explainText, "chainedEntriesAndBodies (advice on)", [
							"CatalogEntry",
							"CatalogBody"
						])
						const chainOff = yield* explainAdviceOff(
							member,
							database,
							readerRole,
							"chainedEntriesAndBodies",
							specsOff.chain,
							["7"]
						)
						checkPlanNodes(chainOff.explainText, "chainedEntriesAndBodies (advice off)", [
							"CatalogEntry",
							"CatalogBody"
						])

						const chainRows = yield* rowsAsRole(member, database, readerRole, specsOn.chain.text, [
							"7"
						])
						assert.deepEqual(
							chainRows,
							["doc-1|payload-1|1", "doc-4000|payload-4000|2", "doc-9997|payload-9997|3"],
							"2-hop barrierless chain returns exact matching rows"
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "PG 19 EXPLAIN (ANALYZE, BUFFERS, PLAN_ADVICE, FORMAT JSON) Index Cond pushdown of leading cross-installation enum domain (CoerceToDomain) and 2-hop barrierless chain"
		},
		box: "leading cross-installation enum domain point lookup + 2-hop LocalReq -> ImportedEntry -> ImportedBody chain across advice on and off",
		kept: [],
		kills: []
	}
)
