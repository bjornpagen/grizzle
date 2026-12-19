/**
 * Cross-bundle `g.publish` / `g.import` for relations carrying `g.sum` columns on stock PostgreSQL 19 (Grizzle Bug #11):
 *
 * - Publisher `PubSumPub` declares a multi-arm `g.sum` (`Policy`: fieldless arm `open`, single-field checked arm
 *   `capped`, multi-field arm `graded` carrying a checked refinement `ScorePct`, an enumeration `Tier`, and bounded
 *   text `label`) and publishes `PolicyRow(id, policy)` as `policyRows` to `PubSumCon`'s `reader`.
 * - Consumer `PubSumCon` imports `policyRows` as `ImportedPolicy` and declares a local table `LocalPolicy(id, policy,
 *   copiedBy)` carrying its own `"PubSumCon"."Policy"` composite-domain OID, and runs on live PG19:
 *   (a) `g.query` (`allPolicies` & keyed `policyById`) decoding every arm cleanly on the wire, with `EXPLAIN` verifying
 *       `Index Scan` pushdown on the non-sum key `id` (`O(K log M)`) through `ConsumerBarrierView -> SourceBarrierView`;
 *   (b) `g.query` filtering by `g.eq(g.sumTag(r.policy), p.tag)` (`policiesByTag`) and reading arm fields via
 *       `Policy.arm` + `Policy.cases` (`gradedDetails`);
 *   (c) `g.call` (`copyPolicy`, a write program) reading `ImportedPolicy.policy` directly in SQL and inserting it into
 *       local `LocalPolicy`, followed by a `g.query` joining `ImportedPolicy` and `LocalPolicy` on
 *       `g.eq(imp.policy, loc.policy)` — proving zero PostgreSQL composite-type OID mismatch;
 *   (d) derived relation publication carrying a multi-arm + nested `g.sum` under `planAdvice: "on"`, queried and
 *       copied via `g.call` with every `pg_plan_advice` item matched;
 *   (e) compile-time refusal (`GZ1103`) when the consumer's `Policy` sum mismatches the publisher's in arm tags, field
 *       type, refinement check, tag enumeration ordering, or nested sum tag enumeration ordering.
 *
 * Oracle: Check.Schema.Publication (`domainPin`), Check.Published (`checkBundle`), Ddl.Published (`convertSum`,
 * `convertEnum`), Plan.Catalogue (`planWrite`), and PostgreSQL 19 execution.
 */

import {
	isArray,
	isObject,
	type Json,
	jsonNull,
	readJson,
	safeInteger,
	writeJson
} from "@bjornpagen/grizzle-text/json"
import { assert, unorderedEqual } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import {
	asSuperuser,
	dropRoles,
	grizzle,
	grizzleDescribed,
	node,
	rows
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the cross-bundle publish sum types test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "publish-sum-types",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const pubRoot = "PubSumPub"
const conRoot = "PubSumCon"

const decodeReply = (
	text: string
): { readonly ok: true; readonly value: Json } | { readonly ok: false; readonly error: string } => {
	const parsed = readJson(text)
	if (parsed.tag !== "Read" || !isObject(parsed.value)) {
		return assert.fail(`unreadable runner JSON: ${text}`)
	}
	const ok = parsed.value.members.get("ok")
	if (ok === true) {
		return { ok: true, value: parsed.value.members.get("value") ?? jsonNull }
	}
	const err = parsed.value.members.get("error")
	return {
		ok: false,
		error: typeof err === "string" ? err : text
	}
}

type WindowValue = { readonly tag: "anytime" } | { readonly tag: "bounded"; readonly days: number }

type PolicyValue =
	| { readonly tag: "open" }
	| { readonly tag: "capped"; readonly maxAttempts: number }
	| {
			readonly tag: "graded"
			readonly passScore: number
			readonly tier: "standard" | "honors"
			readonly label: string
			readonly window: WindowValue
	  }

interface PolicyRowValue {
	readonly id: string
	readonly policy: PolicyValue
}

interface LocalPolicyRowValue extends PolicyRowValue {
	readonly copiedBy: string
}

interface GradedDetailRowValue {
	readonly id: string
	readonly passScore: number
	readonly tier: "standard" | "honors"
	readonly label: string
	readonly window: WindowValue
	readonly summaryScore: number
}

const expectString = (v: Json | undefined, name: string): string =>
	typeof v === "string" ? v : assert.fail(`expected string for ${name}`)

const expectInt = (v: Json | undefined, name: string): number =>
	(v === undefined ? undefined : safeInteger(v)) ?? assert.fail(`expected safe int for ${name}`)

const expectTier = (v: Json | undefined): "standard" | "honors" =>
	v === "standard" || v === "honors"
		? v
		: assert.fail(`expected Tier handle, got ${v === undefined ? "undefined" : writeJson(v)}`)

const decodeWindow = (v: Json | undefined): WindowValue => {
	if (v === undefined || !isObject(v)) {
		return assert.fail("expected Window object")
	}
	const tag = v.members.get("tag")
	if (tag === "anytime") {
		return { tag: "anytime" }
	}
	if (tag === "bounded") {
		return { tag: "bounded", days: expectInt(v.members.get("days"), "days") }
	}
	return assert.fail(`unexpected Window tag: ${tag === undefined ? "undefined" : writeJson(tag)}`)
}

const decodePolicy = (v: Json | undefined): PolicyValue => {
	if (v === undefined || !isObject(v)) {
		return assert.fail("expected Policy object")
	}
	const tag = v.members.get("tag")
	if (tag === "open") {
		return { tag: "open" }
	}
	if (tag === "capped") {
		return { tag: "capped", maxAttempts: expectInt(v.members.get("maxAttempts"), "maxAttempts") }
	}
	if (tag === "graded") {
		return {
			tag: "graded",
			passScore: expectInt(v.members.get("passScore"), "passScore"),
			tier: expectTier(v.members.get("tier")),
			label: expectString(v.members.get("label"), "label"),
			window: decodeWindow(v.members.get("window"))
		}
	}
	return assert.fail(`unexpected Policy tag: ${tag === undefined ? "undefined" : writeJson(tag)}`)
}

const decodeRows = (value: Json): ReadonlyArray<Json> =>
	isArray(value) ? value.items : assert.fail(`expected JSON array, got: ${writeJson(value)}`)

const decodePolicyRows = (value: Json): ReadonlyArray<PolicyRowValue> =>
	Arr.map(decodeRows(value), (item) => {
		if (!isObject(item)) {
			return assert.fail(`expected row object, got ${writeJson(item)}`)
		}
		return {
			id: expectString(item.members.get("id"), "id"),
			policy: decodePolicy(item.members.get("policy"))
		}
	})

const decodeLocalPolicyRows = (value: Json): ReadonlyArray<LocalPolicyRowValue> =>
	Arr.map(decodeRows(value), (item) => {
		if (!isObject(item)) {
			return assert.fail(`expected local row object, got ${writeJson(item)}`)
		}
		return {
			id: expectString(item.members.get("id"), "id"),
			policy: decodePolicy(item.members.get("policy")),
			copiedBy: expectString(item.members.get("copiedBy"), "copiedBy")
		}
	})

const decodeGradedDetailRows = (value: Json): ReadonlyArray<GradedDetailRowValue> =>
	Arr.map(decodeRows(value), (item) => {
		if (!isObject(item)) {
			return assert.fail(`expected graded row object, got ${writeJson(item)}`)
		}
		return {
			id: expectString(item.members.get("id"), "id"),
			passScore: expectInt(item.members.get("passScore"), "passScore"),
			tier: expectTier(item.members.get("tier")),
			label: expectString(item.members.get("label"), "label"),
			window: decodeWindow(item.members.get("window")),
			summaryScore: expectInt(item.members.get("summaryScore"), "summaryScore")
		}
	})

const decodeDescMap = (text: string): Readonly<Record<string, string>> => {
	const parsed = readJson(text)
	if (parsed.tag !== "Read" || !isObject(parsed.value)) {
		return assert.fail(`unreadable desc map JSON: ${text}`)
	}
	const out: Record<string, string> = {}
	for (const [k, v] of parsed.value.members) {
		if (typeof v === "string") {
			out[k] = v
		}
	}
	return out
}

const configText = (
	modules: ReadonlyArray<string>,
	planAdvice: "on" | "off"
): string => `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: [${Arr.join(
		Arr.map(modules, (m) => JSON.stringify(m)),
		", "
	)}],
	planAdvice: ${JSON.stringify(planAdvice)},
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

const publisherSchema = `import * as g from "@bjornpagen/grizzle/schema"

export const ScorePct = g.checkedRefinement("ScorePct", g.int4, (s) => g.between(s, 0n, 100n))
export const Tier = g.enumeration("Tier", ["standard", "honors"])
export const WindowTag = g.enumeration("WindowTag", ["anytime", "bounded"])
export const Window = g.sum(
	"Window",
	WindowTag,
	{
		anytime: {},
		bounded: { days: g.int4 }
	},
	{
		anytime: g.noCheck,
		bounded: g.armCheck((a) => g.gt(a.days, 0n))
	}
)
export const PolicyTag = g.enumeration("PolicyTag", ["open", "capped", "graded"])
export const Policy = g.sum(
	"Policy",
	PolicyTag,
	{
		open: {},
		capped: { maxAttempts: g.int4 },
		graded: { passScore: ScorePct, tier: Tier.one, label: g.str.bytes(64), window: Window }
	},
	{
		open: g.noCheck,
		capped: g.armCheck((a) => g.gt(a.maxAttempts, 0n)),
		graded: g.noCheck
	}
)

export const PolicyRow = g.relation(
	"PolicyRow",
	{ id: g.str.bytes(64), policy: Policy },
	(p) => [p.id]
)

export const ActivePolicy = g.derivedRelationKeyed(
	"ActivePolicy",
	(r) => {
		const { p } = r.vars({ p: PolicyRow })
		return r.atom(PolicyRow, { id: p.id, policy: p.policy }).project({ id: p.id, policy: p.policy })
	},
	(a) => [a.id]
)

export const policyRows = g.publish("policyRows", PolicyRow, (p) => [p.id, p.policy])
export const activePolicies = g.publish("activePolicies", ActivePolicy, (a) => [a.id, a.policy])

export const ${pubRoot} = g.schema("${pubRoot}", [PolicyRow, ActivePolicy], [policyRows, activePolicies])

export const savePolicies = g.updateProgram(
	"savePolicies",
	${pubRoot},
	g.call,
	g
		.transition(${pubRoot})
		.params({ rows: g.tuplesOf(PolicyRow) })
		.changes((u, p) => [u.insert(PolicyRow, p.rows)]),
	[],
	[],
	() => []
)

export const publisher = g.principal(
	"publisher",
	${pubRoot},
	[],
	[],
	[savePolicies],
	[],
	[],
	[g.policy(PolicyRow, g.allTuples)],
	[],
	[]
)

export const pub_app = g.loginRole("pub_app", ${pubRoot}, [publisher], 4, 10_000)
`

const consumerSchema = (
	publicationName: "policyRows" | "activePolicies"
): string => `import * as g from "@bjornpagen/grizzle/schema"
import { Policy, PolicyTag, ${publicationName} } from "./publisher.schema.ts"

export const ImportedPolicy = g.import(
	"ImportedPolicy",
	{ publication: ${publicationName}, definition: g.sameBundle },
	(p) => [p.id, p.policy],
	(r) => [r.id]
)

export const LocalPolicy = g.relation(
	"LocalPolicy",
	{ id: g.str.bytes(64), policy: Policy, copiedBy: g.str.bytes(32) },
	(l) => [l.id]
)

export const ${conRoot} = g.schema("${conRoot}", [ImportedPolicy, LocalPolicy], [])

export const allPolicies = g
	.query("allPolicies", ${conRoot})
	.scans(ImportedPolicy)
	.rule((r) => {
		const { p } = r.vars({ p: ImportedPolicy })
		return r.atom(ImportedPolicy, { id: p.id, policy: p.policy }).project({ id: p.id, policy: p.policy })
	})

export const policyById = g
	.query("policyById", ${conRoot})
	.params({ id: g.str.bytes(64) })
	.rule((r, q) => {
		const { p } = r.vars({ p: ImportedPolicy })
		return r.atom(ImportedPolicy, { id: q.id, policy: p.policy }).project({ id: q.id, policy: p.policy })
	})

export const policiesByTag = g
	.query("policiesByTag", ${conRoot})
	.scans(ImportedPolicy)
	.params({ tag: PolicyTag.one })
	.rule((r, q) => {
		const { p } = r.vars({ p: ImportedPolicy })
		return r
			.atom(ImportedPolicy, { id: p.id, policy: p.policy })
			.select(g.eq(g.sumTag(p.policy), q.tag))
			.project({ id: p.id, policy: p.policy })
	})

export const gradedDetails = g
	.query("gradedDetails", ${conRoot})
	.scans(ImportedPolicy)
	.rule((r) => {
		const { p } = r.vars({ p: ImportedPolicy })
		const arm = Policy.arm(p.policy, "graded")
		const { a } = r.vars({ a: arm })
		return r
			.atom(ImportedPolicy, { id: p.id, policy: p.policy })
			.atom(arm, { passScore: a.passScore, tier: a.tier, label: a.label, window: a.window })
			.project({
				id: p.id,
				passScore: a.passScore,
				tier: a.tier,
				label: a.label,
				window: a.window,
				summaryScore: Policy.cases(p.policy, {
					open: () => g.int4.of(0n),
					capped: (c) => c.maxAttempts,
					graded: () => g.int4.of(100n)
				})
			})
	})

export const matchingLocalPolicies = g
	.query("matchingLocalPolicies", ${conRoot})
	.scans(ImportedPolicy, LocalPolicy)
	.rule((r) => {
		const { imp, loc } = r.vars({ imp: ImportedPolicy, loc: LocalPolicy })
		return r
			.atom(ImportedPolicy, { id: imp.id, policy: imp.policy })
			.atom(LocalPolicy, { id: loc.id, policy: imp.policy, copiedBy: loc.copiedBy })
			.project({ id: loc.id, policy: imp.policy, copiedBy: loc.copiedBy })
	})

export const localPolicies = g
	.query("localPolicies", ${conRoot})
	.scans(LocalPolicy)
	.rule((r) => {
		const { l } = r.vars({ l: LocalPolicy })
		return r
			.atom(LocalPolicy, { id: l.id, policy: l.policy, copiedBy: l.copiedBy })
			.project({ id: l.id, policy: l.policy, copiedBy: l.copiedBy })
	})

export const copyPolicy = g.updateProgram(
	"copyPolicy",
	${conRoot},
	g.call,
	g
		.transition(${conRoot})
		.params({ id: g.str.bytes(64), copiedBy: g.str.bytes(32) })
		.changes((u, q) => [
			u.insert(LocalPolicy, (r) => {
				const { imp } = r.vars({ imp: ImportedPolicy })
				return r
					.atom(ImportedPolicy, { id: q.id, policy: imp.policy })
					.project({ id: q.id, policy: imp.policy, copiedBy: q.copiedBy })
			})
		]),
	[],
	[],
	() => []
)

export const reader = g.principal(
	"reader",
	${conRoot},
	[],
	[allPolicies, policyById, policiesByTag, gradedDetails, matchingLocalPolicies, localPolicies],
	[copyPolicy],
	[],
	[],
	[g.policy(LocalPolicy, g.allTuples)],
	[],
	[]
)

export const con_app = g.loginRole("con_app", ${conRoot}, [reader], 4, 10_000)
`

const grantsSchema = `import * as g from "@bjornpagen/grizzle/schema"
import { reader } from "./consumer.schema.ts"
import { activePolicies, policyRows } from "./publisher.schema.ts"

export const policyRowsGrant = g.grant(policyRows, [reader])
export const activePoliciesGrant = g.grant(activePolicies, [reader])
`

const runnerScript = (checkoutRoot: string, dir: string): string => `
import * as G from "${checkoutRoot}/packages/run/src/index.ts"
import { Effect } from "effect"
import * as P from "${dir}/publisher.schema.g.js"
import * as C from "${dir}/consumer.schema.g.js"

const rawInput = process.argv[process.argv.length - 1]
const req = JSON.parse(rawInput)

const reach = {
	tag: "Socket",
	directory: process.env.PGHOST,
	port: Number(process.env.PGPORT),
	database: process.env.PGDATABASE
}

const pubLayer = G.NodeDb.layer({
	login: P.pub_app,
	deploymentId: "publish-sum-types-pub",
	reach,
	credential: { tag: "Peer" },
	host: { tag: "LongLived" }
})

const conLayer = G.NodeDb.layer({
	login: C.con_app,
	deploymentId: "publish-sum-types-con",
	reach,
	credential: { tag: "Peer" },
	host: { tag: "LongLived" }
})

const pubWho = G.principal(P.pub_app.roles.publisher, {})
const conWho = G.principal(C.con_app.roles.reader, {})

const runOp = () => {
	if (req.op === "savePolicies") {
		return G.write(P.savePolicies, { rows: req.rows }, pubWho).pipe(Effect.provide(pubLayer))
	}
	if (req.op === "allPolicies") {
		return G.read(C.allPolicies, {}, conWho).pipe(Effect.provide(conLayer))
	}
	if (req.op === "policyById") {
		return G.read(C.policyById, { id: req.id }, conWho).pipe(Effect.provide(conLayer))
	}
	if (req.op === "policiesByTag") {
		return G.read(C.policiesByTag, { tag: req.tag }, conWho).pipe(Effect.provide(conLayer))
	}
	if (req.op === "gradedDetails") {
		return G.read(C.gradedDetails, {}, conWho).pipe(Effect.provide(conLayer))
	}
	if (req.op === "copyPolicy") {
		return G.write(C.copyPolicy, { id: req.id, copiedBy: req.copiedBy }, conWho).pipe(Effect.provide(conLayer))
	}
	if (req.op === "matchingLocalPolicies") {
		return G.read(C.matchingLocalPolicies, {}, conWho).pipe(Effect.provide(conLayer))
	}
	if (req.op === "localPolicies") {
		return G.read(C.localPolicies, {}, conWho).pipe(Effect.provide(conLayer))
	}
	throw new Error("unknown op " + req.op)
}

const r = await Effect.runPromise(Effect.result(runOp()).pipe(G.Deadline.within("20 seconds")))
if (r._tag === "Success") {
	console.log(JSON.stringify({ ok: true, value: r.success }))
} else {
	console.log(JSON.stringify({ ok: false, error: String(r.failure) }))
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

const runNode = Effect.fn("runNode")(function* (
	dir: string,
	script: string,
	payload: unknown,
	member: PgMember,
	database: string
) {
	const ran = yield* node(dir, script, [JSON.stringify(payload)], member, database, asSuperuser)
	assert.equal(ran.status, 0, `runner exited ${ran.status}: ${Arr.join(ran.lines, "\n")}`)
	const jsonLine = Arr.findLast(ran.lines, Str.startsWith("{"))
	const out = jsonLine._tag === "Some" ? jsonLine.value : Arr.join(ran.lines, "\n")
	const parsed = decodeReply(out)
	if (!parsed.ok) {
		assert.fail(`runner op ${JSON.stringify(payload)} failed: ${parsed.error}`)
	}
	return parsed.value
})

const scenarioNames = [
	"end-to-end-query-filter-arm-and-call-insert",
	"derived-publication-and-nested-sum-with-plan-advice",
	"compile-time-refusal-on-mismatched-sum"
] as const

type PubSumScenario = (typeof scenarioNames)[number]

const scenarioBox = finite<PubSumScenario>((source) => source.draw(element(scenarioNames)))

const sampleRows = [
	{ id: "p-open", policy: { tag: "open" } },
	{ id: "p-capped", policy: { tag: "capped", maxAttempts: 3 } },
	{
		id: "p-graded-std",
		policy: {
			tag: "graded",
			passScore: 80,
			tier: "standard",
			label: "quiz-1",
			window: { tag: "anytime" }
		}
	},
	{
		id: "p-graded-hon",
		policy: {
			tag: "graded",
			passScore: 95,
			tier: "honors",
			label: "final-exam",
			window: { tag: "bounded", days: 14 }
		}
	}
] as const satisfies ReadonlyArray<PolicyRowValue>

export const crossBundlePublishSumTypesOnPg19 = property.exhaust(scenarioBox, {
	needs: { db: Database.fresh(empty), checkout: Checkout.dir },
	situations: [...scenarioNames] satisfies ReadonlyArray<Reached<PubSumScenario>>,
	check:
		({ db, checkout }, c: Case<PubSumScenario>) =>
		(scenario) =>
			Effect.scoped(
				Effect.gen(function* () {
					c.note(scenario)
					const checkoutRoot = yield* checkout
					const { member, name: database } = yield* db
					const fs = yield* FileSystem.FileSystem
					const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-pubsum-" })
					const drop = Effect.all([
						dropRoles(member, database, conRoot),
						dropRoles(member, database, pubRoot)
					])
					yield* Effect.ignore(drop)
					yield* Effect.addFinalizer(() => Effect.ignore(drop))
					yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)

					switch (scenario) {
						case "end-to-end-query-filter-arm-and-call-insert": {
							yield* fs.writeFileString(
								`${dir}/grizzle.config.ts`,
								configText(["consumer.schema.ts", "grants.schema.ts", "publisher.schema.ts"], "on")
							)
							yield* fs.writeFileString(`${dir}/publisher.schema.ts`, publisherSchema)
							yield* fs.writeFileString(`${dir}/consumer.schema.ts`, consumerSchema("policyRows"))
							yield* fs.writeFileString(`${dir}/grants.schema.ts`, grantsSchema)

							yield* runCli(checkoutRoot, dir, ["generate", "grizzle.config.ts"], member, database)
							yield* runCli(
								checkoutRoot,
								dir,
								["migrate", "new", "grizzle.config.ts", "init"],
								member,
								database
							)
							yield* runCli(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								member,
								database
							)

							const script = runnerScript(checkoutRoot, dir)
							yield* runNode(
								dir,
								script,
								{ op: "savePolicies", rows: sampleRows },
								member,
								database
							)

							const all = decodePolicyRows(
								yield* runNode(dir, script, { op: "allPolicies" }, member, database)
							)
							unorderedEqual(
								all,
								sampleRows,
								"allPolicies decodes every sum arm (unit, single-field, multi-field refined+enum+nested sum)"
							)

							const byId = decodePolicyRows(
								yield* runNode(
									dir,
									script,
									{ op: "policyById", id: "p-graded-hon" },
									member,
									database
								)
							)
							assert.deepEqual(byId, [sampleRows[3]], "policyById decodes keyed imported sum row")

							yield* rows(
								member,
								database,
								`INSERT INTO "${pubRoot}"."PolicyRow" (id, policy) SELECT 'bulk-' || lpad(g::text, 4, '0'), ROW(0::"${pubRoot}"."PolicyTag", '{}', '{}')::"${pubRoot}"."Policy" FROM generate_series(1, 500) AS g`
							)
							yield* rows(member, database, `ANALYZE "${pubRoot}"."PolicyRow"`)
							const barriers = yield* rows(
								member,
								database,
								`SELECT quote_ident(n.nspname) || '.' || quote_ident(c.relname) FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE c.relkind = 'v' AND n.nspname = '__grizzle__${conRoot}__imports' ORDER BY 1`
							)
							assert.equal(barriers.length, 1, "one consumer barrier view")
							const planLines = yield* rows(
								member,
								database,
								`EXPLAIN (COSTS OFF) SELECT id, policy FROM ${barriers[0] ?? ""} WHERE id = 'p-graded-hon'`
							)
							const planText = Arr.join(planLines, "\n")
							assert.ok(
								Str.includes("Index Scan")(planText) && !Str.includes("Seq Scan")(planText),
								`keyed lookup pushes down to Index Scan through ConsumerBarrierView:\n${planText}`
							)

							const cappedOnly = decodePolicyRows(
								yield* runNode(
									dir,
									script,
									{ op: "policiesByTag", tag: "capped" },
									member,
									database
								)
							)
							assert.deepEqual(
								cappedOnly,
								[sampleRows[1]],
								"policiesByTag filters imported sum by tag"
							)
							const gradedOnly = decodeGradedDetailRows(
								yield* runNode(dir, script, { op: "gradedDetails" }, member, database)
							)
							unorderedEqual(
								gradedOnly,
								[
									{
										id: "p-graded-std",
										passScore: 80,
										tier: "standard",
										label: "quiz-1",
										window: { tag: "anytime" },
										summaryScore: 100
									},
									{
										id: "p-graded-hon",
										passScore: 95,
										tier: "honors",
										label: "final-exam",
										window: { tag: "bounded", days: 14 },
										summaryScore: 100
									}
								],
								"gradedDetails reads arm fields including nested sum via Policy.arm and Policy.cases"
							)

							for (const row of sampleRows) {
								yield* runNode(
									dir,
									script,
									{ op: "copyPolicy", id: row.id, copiedBy: "sync-job" },
									member,
									database
								)
							}
							const copied = decodeLocalPolicyRows(
								yield* runNode(dir, script, { op: "localPolicies" }, member, database)
							)
							unorderedEqual(
								copied,
								Arr.map(sampleRows, (r) => ({ id: r.id, policy: r.policy, copiedBy: "sync-job" })),
								"copyPolicy writes every imported sum arm into local consumer table without OID mismatch"
							)

							const joined = decodeLocalPolicyRows(
								yield* runNode(dir, script, { op: "matchingLocalPolicies" }, member, database)
							)
							unorderedEqual(
								joined,
								Arr.map(sampleRows, (r) => ({ id: r.id, policy: r.policy, copiedBy: "sync-job" })),
								"equality join on imported g.sum = local g.sum matches every copied arm"
							)
							break
						}

						case "derived-publication-and-nested-sum-with-plan-advice": {
							yield* fs.writeFileString(
								`${dir}/grizzle.config.ts`,
								configText(["consumer.schema.ts", "grants.schema.ts", "publisher.schema.ts"], "on")
							)
							yield* fs.writeFileString(`${dir}/publisher.schema.ts`, publisherSchema)
							yield* fs.writeFileString(
								`${dir}/consumer.schema.ts`,
								consumerSchema("activePolicies")
							)
							yield* fs.writeFileString(`${dir}/grants.schema.ts`, grantsSchema)

							yield* runCli(checkoutRoot, dir, ["generate", "grizzle.config.ts"], member, database)
							yield* runCli(
								checkoutRoot,
								dir,
								["migrate", "new", "grizzle.config.ts", "init_derived"],
								member,
								database
							)
							yield* runCli(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								member,
								database
							)

							const script = runnerScript(checkoutRoot, dir)
							yield* runNode(
								dir,
								script,
								{ op: "savePolicies", rows: sampleRows },
								member,
								database
							)

							const all = decodePolicyRows(
								yield* runNode(dir, script, { op: "allPolicies" }, member, database)
							)
							unorderedEqual(
								all,
								sampleRows,
								"derived publication carrying g.sum decodes every arm cleanly under planAdvice=on"
							)

							for (const row of sampleRows) {
								yield* runNode(
									dir,
									script,
									{ op: "copyPolicy", id: row.id, copiedBy: "derived-job" },
									member,
									database
								)
							}
							const copied = decodeLocalPolicyRows(
								yield* runNode(dir, script, { op: "localPolicies" }, member, database)
							)
							unorderedEqual(
								copied,
								Arr.map(sampleRows, (r) => ({
									id: r.id,
									policy: r.policy,
									copiedBy: "derived-job"
								})),
								"copyPolicy over derived g.sum publication writes into local table with zero OID mismatch"
							)
							break
						}

						case "compile-time-refusal-on-mismatched-sum": {
							yield* fs.writeFileString(
								`${dir}/grizzle.config.ts`,
								configText(["consumer.schema.ts", "grants.schema.ts", "publisher.schema.ts"], "off")
							)
							yield* fs.writeFileString(`${dir}/publisher.schema.ts`, publisherSchema)
							yield* fs.writeFileString(`${dir}/consumer.schema.ts`, consumerSchema("policyRows"))
							yield* fs.writeFileString(`${dir}/grants.schema.ts`, grantsSchema)

							const descScript = `
import { descOf } from "${checkoutRoot}/packages/schema/src/desc-of.ts"
import { encodeInput } from "${checkoutRoot}/packages/schema/src/wire.ts"
import * as pub from "${dir}/publisher.schema.ts"
import * as con from "${dir}/consumer.schema.ts"
import * as gr from "${dir}/grants.schema.ts"

const entries = [
	...Object.entries(pub).map(([k, v]) => ({ module: "publisher.schema.ts", export: k, value: v })),
	...Object.entries(con).map(([k, v]) => ({ module: "consumer.schema.ts", export: k, value: v })),
	...Object.entries(gr).map(([k, v]) => ({ module: "grants.schema.ts", export: k, value: v }))
]
const d = descOf("${dir}", entries)
if (d.kind !== "described") throw new Error("describe failed: " + JSON.stringify(d.refusals))
const out = {}
for (const inp of d.inputs) {
	const enc = encodeInput(inp)
	if (enc.kind !== "text") throw new Error(enc.refusal.message)
	out[inp.description.root] = enc.text
}
console.log(JSON.stringify(out))
`
							const described = yield* node(dir, descScript, [], member, database, asSuperuser)
							assert.equal(
								described.status,
								0,
								`describe bundle: ${Arr.join(described.lines, "\n")}`
							)
							const descs = decodeDescMap(Arr.join(described.lines, "\n"))
							const pubText = descs[pubRoot] ?? ""
							const conText = descs[conRoot] ?? ""
							assert.ok(Str.isNonEmpty(pubText) && Str.isNonEmpty(conText), "both descs emitted")
							yield* fs.writeFileString(`${dir}/pub.desc`, pubText)

							const expectRefused = Effect.fn("expectRefused")(function* (
								label: string,
								mutatedConsumer: string
							) {
								const path = `${dir}/con-${label}.desc`
								yield* fs.writeFileString(path, mutatedConsumer)
								const res = yield* grizzleDescribed(
									checkoutRoot,
									dir,
									[`${dir}/pub.desc`, path],
									["generate", "grizzle.config.ts"],
									member,
									database
								)
								const text = Arr.join(res.lines, "\n")
								assert.notEqual(
									res.status,
									0,
									`${label}: expected compile-time refusal, got status 0`
								)
								assert.ok(
									Str.includes("GZ1103")(text),
									`${label}: expected GZ1103 PublishedDomainChanged, got:\n${text}`
								)
							})

							const badFieldType = Str.replace(
								'"name":"maxAttempts","type":{"kind":"int4"}',
								'"name":"maxAttempts","type":{"kind":"int8"}'
							)(conText)
							assert.notEqual(badFieldType, conText, "badFieldType mutation applied")
							yield* expectRefused("field-type", badFieldType)

							const badArmName = Str.replaceAll('"open"', '"zero"')(conText)
							assert.notEqual(badArmName, conText, "badArmName mutation applied")
							yield* expectRefused("arm-name", badArmName)

							const badTagOrder = Str.replace(
								'"name":"PolicyTag","values":{"kind":"ordered","values":["open","capped","graded"]}',
								'"name":"PolicyTag","values":{"kind":"ordered","values":["graded","capped","open"]}'
							)(conText)
							assert.notEqual(badTagOrder, conText, "badTagOrder mutation applied")
							yield* expectRefused("tag-order", badTagOrder)

							const badNestedTagOrder = Str.replace(
								'"name":"WindowTag","values":{"kind":"ordered","values":["anytime","bounded"]}',
								'"name":"WindowTag","values":{"kind":"ordered","values":["bounded","anytime"]}'
							)(conText)
							assert.notEqual(badNestedTagOrder, conText, "badNestedTagOrder mutation applied")
							yield* expectRefused("nested-tag-order", badNestedTagOrder)

							const badRefinement = Str.replace(
								'"high":{"kind":"literal","value":{"integer":"100"',
								'"high":{"kind":"literal","value":{"integer":"99"'
							)(conText)
							assert.notEqual(badRefinement, conText, "badRefinement mutation applied")
							yield* expectRefused("arm-refinement", badRefinement)
							break
						}
					}
				})
			),
	oracle: {
		kind: "specification",
		name: "Check.Schema.Publication domainPin, Ddl.Published structured sum conversion, and Plan.Catalogue write import views"
	},
	box: "cross-bundle g.publish/g.import with multi-arm nested g.sum: g.query decoding, B-tree key pushdown, planAdvice=on, sumTag/arm/cases, g.call SQL insert into local table, derived publication, and compile-time mismatch refusal",
	kept: [],
	kills: []
})
