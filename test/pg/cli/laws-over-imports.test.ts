/**
 * End-to-end verification of consumer laws (`g.inclusion` — plain native FK and filtered/mutable set-wise —
 * `g.denialConstraint`, derived tuple constraints, and migration `LawCheck`) reading relations imported from
 * another installation (`g.import`) on stock PostgreSQL 19.
 *
 * Also verifies:
 * - Publisher closedness enforcement (`Check.Published`): mutable or erasable published relations read by a
 *   consumer law are refused at compile time (`GZ1108`, `ReferencedOpen`).
 * - Indexed barrier-view execution: commit-time judges run as `ImpLawCon__internals` over a dedicated
 *   `__grizzle__ImpLawCon__imports.pb__*` law barrier view seeking `ImpLawPub.Standard`'s primary key index
 *   (`O(K log M)`), never scanning the published table sequentially.
 *
 * Oracle: Check.Published (`closedPublished`, `contractLawView`), Check.Schema.SetWise (`DefinitionImported`),
 * Ddl.Published (`lawBinding`), Plan.Catalogue (`lawImportTargets`), Lower.Program (`mintJudgeStmt`,
 * `JudgeNativeRefusal`), Lower.LawCheck (`lawChecks`), and PostgreSQL 19 execution.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import { asSuperuser, dropRoles, grizzle, node, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the laws-over-imports test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "laws-over-imports",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const pubRoot = "ImpLawPub"
const conRoot = "ImpLawCon"

const configText = (
	retirements: string,
	planAdvice: "off" | "on"
) => `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["consumer.schema.ts", "grants.schema.ts", "publisher.schema.ts"],
	planAdvice: "${planAdvice}",
	installer: "bootstrapSuperuser",
	retirements: ${retirements}
} satisfies gConfig.Config
`

type PubKind = "closed" | "mutable" | "erasable"

const publisherSchema = (kind: PubKind): string => {
	if (kind === "mutable") {
		return `import * as g from "@bjornpagen/grizzle/schema"

const StandardKey = g.lockGroup("StandardKey", { standardId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)

export const Standard = g.mutable(
	StandardKey,
	"Standard",
	{ standardId: g.int8, maxScore: g.int4, active: g.bool },
	(s) => [s.standardId]
)

export const standards = g.publish("standards", Standard, (s) => [s.standardId, s.maxScore, s.active])

export const ImpLawPub = g.schema("ImpLawPub", [Standard], [StandardKey, standards])

export const editor = g.principal("editor", ImpLawPub, [], [], [], [], [], [], [], [])
export const pub_app = g.loginRole("pub_app", ImpLawPub, [editor], 4, 10_000)
`
	}

	if (kind === "erasable") {
		return `import * as g from "@bjornpagen/grizzle/schema"

export const StdId = g.refinement("StdId", g.int8)
const StandardKey = g.lockGroup("StandardKey", { standardId: StdId }, g.anyFirstInsert, g.keyed, g.erasable("StdId", "eraser"))

export const Standard = g.relationUnder(
	StandardKey,
	"Standard",
	{ standardId: StdId, maxScore: g.int4, active: g.bool },
	(s) => [s.standardId]
)

export const standards = g.publish("standards", Standard, (s) => [s.standardId, s.maxScore, s.active])

export const ImpLawPub = g.schema("ImpLawPub", [Standard], [StandardKey, standards])

export const eraser = g.principal("eraser", ImpLawPub, [], [], [], [], [], [], [], [])
export const pub_app = g.loginRole("pub_app", ImpLawPub, [eraser], 4, 10_000)
`
	}

	return `import * as g from "@bjornpagen/grizzle/schema"

export const Standard = g.relation(
	"Standard",
	{ standardId: g.int8, maxScore: g.int4, active: g.bool },
	(s) => [s.standardId]
)

export const standards = g.publish("standards", Standard, (s) => [s.standardId, s.maxScore, s.active])

export const ImpLawPub = g.schema("ImpLawPub", [Standard], [standards])

export const saveStandards = g.updateProgram(
	"saveStandards",
	ImpLawPub,
	g.call,
	g
		.transition(ImpLawPub)
		.params({ standards: g.tuplesOf(Standard) })
		.changes((u, p) => [u.insert(Standard, p.standards)]),
	[],
	[],
	() => []
)

export const editor = g.principal(
	"editor",
	ImpLawPub,
	[],
	[],
	[saveStandards],
	[],
	[],
	[g.policy(Standard, g.allTuples)],
	[],
	[]
)
export const pub_app = g.loginRole("pub_app", ImpLawPub, [editor], 4, 10_000)
`
}

const grantsSchema = `import * as g from "@bjornpagen/grizzle/schema"
import { writer } from "./consumer.schema.ts"
import { standards } from "./publisher.schema.ts"

export const standardsGrant = g.grant(standards, [writer])
`

interface ConsumerOpts {
	readonly includePlainInclusion: boolean
	readonly includeSetWiseInclusion: boolean
	readonly includeDenial: boolean
	readonly includeDerivedTuple: boolean
	readonly useRefinedId: boolean
}

const consumerSchema = (opts: ConsumerOpts): string => {
	const idType = opts.useRefinedId ? "StdId" : "g.int8"
	const pubImport = opts.useRefinedId
		? `import { StdId, standards } from "./publisher.schema.ts"`
		: `import { standards } from "./publisher.schema.ts"`
	const constraints = Arr.filter(
		[
			"AssignKey",
			opts.includePlainInclusion
				? `g.inclusion(
			"RecordItemStandard",
			g.hidden,
			g.on(RecordItem, (r) => [r.standardId]),
			g.on(ImportedStandard, (s) => [s.standardId])
		)`
				: "",
			opts.includeSetWiseInclusion
				? `g.inclusion(
			"AssignmentActiveStandard",
			g.hidden,
			g.on(Assignment, (a) => [a.standardId]),
			g.on(g.select(ImportedStandard, (s) => g.eq(s.active, true)), (s) => [s.standardId])
		)`
				: "",
			opts.includeDenial
				? `g.denialConstraint("ScoreExceedsStandard", g.hidden, (r) => {
			const { a, s } = r.vars({ a: Assignment, s: ImportedStandard })
			return r
				.atom(Assignment, { assignId: a.assignId, standardId: a.standardId, score: a.score })
				.atom(ImportedStandard, { standardId: a.standardId, maxScore: s.maxScore })
				.select(g.gt(a.score, s.maxScore))
				.project({ assignId: a.assignId })
		})`
				: "",
			opts.includeDerivedTuple
				? `g.tupleConstraint("ScoredWithinWindow", g.hidden, ScoredAssignment, (row) => g.le(row.deficit, g.int4.of(50)))`
				: ""
		],
		Str.isNonEmpty
	)

	const derivedDecls = opts.includeDerivedTuple
		? `
export const ScoredAssignment = g.derivedRelationKeyed(
	"ScoredAssignment",
	(r) => {
		const { a, s } = r.vars({ a: Assignment, s: ImportedStandard })
		return r
			.atom(Assignment, { assignId: a.assignId, standardId: a.standardId, score: a.score })
			.atom(ImportedStandard, { standardId: a.standardId, maxScore: s.maxScore })
			.project({ assignId: a.assignId, deficit: g.sub(s.maxScore, a.score) })
	},
	(row) => [row.assignId]
)
`
		: ""

	const rels = Arr.filter(
		[
			"ImportedStandard",
			"RecordItem",
			"Assignment",
			opts.includeDerivedTuple ? "ScoredAssignment" : ""
		],
		Str.isNonEmpty
	)

	return `import * as g from "@bjornpagen/grizzle/schema"
${pubImport}

const AssignKey = g.lockGroup("AssignKey", { assignId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)

export const ImportedStandard = g.import(
	"Standard",
	{ publication: standards, definition: g.sameBundle },
	(p) => [p.standardId, p.maxScore, p.active],
	(s) => [s.standardId]
)

export const RecordItem = g.relation(
	"RecordItem",
	{ itemId: g.int8, standardId: ${idType} },
	(r) => [r.itemId]
)

export const Assignment = g.mutable(
	AssignKey,
	"Assignment",
	{ assignId: g.int8, standardId: ${idType}, score: g.int4 },
	(a) => [a.assignId]
)
${derivedDecls}
export const ImpLawCon = g.schema(
	"ImpLawCon",
	[${Arr.join(rels, ", ")}],
	[
		${Arr.join(constraints, ",\n\t\t")}
	]
)

export const saveRecordItems = g.updateProgram(
	"saveRecordItems",
	ImpLawCon,
	g.call,
	g
		.transition(ImpLawCon)
		.params({ items: g.tuplesOf(RecordItem) })
		.changes((u, p) => [u.insert(RecordItem, p.items)]),
	[],
	[],
	() => []
)

export const saveAssignments = g.updateProgram(
	"saveAssignments",
	ImpLawCon,
	g.call,
	g
		.transition(ImpLawCon)
		.params({ assignments: g.tuplesOf(Assignment) })
		.changes((u, p) => [u.insert(Assignment, p.assignments)]),
	[],
	[],
	() => []
)

export const updateAssignments = g.updateProgram(
	"updateAssignments",
	ImpLawCon,
	g.call,
	g
		.transition(ImpLawCon)
		.params({ assignments: g.tuplesOf(Assignment) })
		.changes((u, p) => [u.update(Assignment, p.assignments)]),
	[],
	[],
	() => []
)

export const writer = g.principal(
	"writer",
	ImpLawCon,
	[],
	[],
	[saveRecordItems, saveAssignments, updateAssignments],
	[],
	[],
	[g.policy(RecordItem, g.allTuples), g.policy(Assignment, g.allTuples)],
	[],
	[]
)

export const con_app = g.loginRole("con_app", ImpLawCon, [writer], 4, 10_000)
`
}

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
	deploymentId: "laws-over-imports-pub",
	reach,
	credential: { tag: "Peer" },
	host: { tag: "LongLived" }
})

const conLayer = G.NodeDb.layer({
	login: Con.con_app,
	deploymentId: "laws-over-imports-con",
	reach,
	credential: { tag: "Peer" },
	host: { tag: "LongLived" }
})

const editor = G.principal(Pub.pub_app.roles.editor, {})
const writer = G.principal(Con.con_app.roles.writer, {})

const runOp = () => {
	if (req.op === "saveStandards") {
		return G.write(Pub.saveStandards, {
			standards: req.standards.map((s) => ({
				standardId: BigInt(s.standardId),
				maxScore: s.maxScore,
				active: s.active
			}))
		}, editor).pipe(G.Deadline.within("20 seconds"), Effect.provide(pubLayer))
	}
	if (req.op === "saveRecordItems") {
		return G.write(Con.saveRecordItems, {
			items: req.items.map((i) => ({ itemId: BigInt(i.itemId), standardId: BigInt(i.standardId) }))
		}, writer).pipe(G.Deadline.within("20 seconds"), Effect.provide(conLayer))
	}
	if (req.op === "saveAssignments") {
		return G.write(Con.saveAssignments, {
			assignments: req.assignments.map((a) => ({
				assignId: BigInt(a.assignId),
				standardId: BigInt(a.standardId),
				score: a.score
			}))
		}, writer).pipe(G.Deadline.within("20 seconds"), Effect.provide(conLayer))
	}
	if (req.op === "updateAssignments") {
		return G.write(Con.updateAssignments, {
			assignments: req.assignments.map((a) => ({
				assignId: BigInt(a.assignId),
				standardId: BigInt(a.standardId),
				score: a.score
			}))
		}, writer).pipe(G.Deadline.within("20 seconds"), Effect.provide(conLayer))
	}
	throw new Error("unknown op " + req.op)
}

const normalizeKey = (k) =>
	Object.fromEntries(Object.entries(k).map(([name, val]) => [name, typeof val === "bigint" ? Number(val) : val]))

const r = await Effect.runPromise(Effect.result(runOp()))
if (r._tag === "Success") {
	console.log(JSON.stringify({ ok: true }))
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

const scenarioNames = [
	"inclusion-plain-and-setwise-over-import",
	"denial-and-derived-tuple-over-import",
	"plan-advice-on-indexed-barrier-seek",
	"migration-lawcheck-over-import",
	"mutable-published-relation-refused",
	"erasable-published-relation-refused"
] as const

type Scenario = (typeof scenarioNames)[number]

const scenarioBox = finite<Scenario>((source) => source.draw(element(scenarioNames)))

export const lawsOverImportsEnforcedOnPg19 = property.exhaust(scenarioBox, {
	needs: { db: Database.fresh(empty), checkout: Checkout.dir },
	situations: [...scenarioNames] satisfies ReadonlyArray<Reached<Scenario>>,
	check:
		({ db, checkout }, c: Case<Scenario>) =>
		(scenario) =>
			Effect.scoped(
				Effect.gen(function* () {
					c.note(scenario)
					const checkoutRoot = yield* checkout
					const { member, name: database } = yield* db
					const fs = yield* FileSystem.FileSystem
					const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-lawimp-pg-" })
					yield* Effect.addFinalizer(() =>
						dropRoles(member, database, conRoot).pipe(
							Effect.ignore,
							Effect.andThen(Effect.ignore(dropRoles(member, database, pubRoot)))
						)
					)
					yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
					yield* fs.writeFileString(
						`${dir}/grizzle.config.ts`,
						configText("[]", scenario === "plan-advice-on-indexed-barrier-seek" ? "on" : "off")
					)
					yield* fs.writeFileString(`${dir}/grants.schema.ts`, grantsSchema)

					if (scenario === "mutable-published-relation-refused") {
						yield* fs.writeFileString(`${dir}/publisher.schema.ts`, publisherSchema("mutable"))
						yield* fs.writeFileString(
							`${dir}/consumer.schema.ts`,
							consumerSchema({
								includePlainInclusion: false,
								includeSetWiseInclusion: true,
								includeDenial: true,
								includeDerivedTuple: false,
								useRefinedId: false
							})
						)
						const refused = yield* grizzle(
							checkoutRoot,
							dir,
							["generate", "grizzle.config.ts"],
							member,
							database,
							asSuperuser
						)
						const out = Arr.join(refused.lines, "\n")
						assert.equal(refused.status, 1, `mutable publisher must be refused: ${out}`)
						assert.ok(
							Str.includes("GZ1108")(out) && Str.includes("ImpLawCon.Standard")(out),
							`refusal is GZ1108 naming ImpLawCon.Standard: ${out}`
						)
						return
					}

					if (scenario === "erasable-published-relation-refused") {
						yield* fs.writeFileString(`${dir}/publisher.schema.ts`, publisherSchema("erasable"))
						yield* fs.writeFileString(
							`${dir}/consumer.schema.ts`,
							consumerSchema({
								includePlainInclusion: false,
								includeSetWiseInclusion: true,
								includeDenial: true,
								includeDerivedTuple: false,
								useRefinedId: true
							})
						)
						const refused = yield* grizzle(
							checkoutRoot,
							dir,
							["generate", "grizzle.config.ts"],
							member,
							database,
							asSuperuser
						)
						const out = Arr.join(refused.lines, "\n")
						assert.equal(refused.status, 1, `erasable publisher must be refused: ${out}`)
						assert.ok(
							Str.includes("GZ1108")(out) && Str.includes("ImpLawCon.Standard")(out),
							`refusal is GZ1108 naming ImpLawCon.Standard: ${out}`
						)
						return
					}

					yield* fs.writeFileString(`${dir}/publisher.schema.ts`, publisherSchema("closed"))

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
								return Arr.join(ran.lines, "\n")
							}
						)

					if (scenario === "migration-lawcheck-over-import") {
						yield* fs.writeFileString(
							`${dir}/consumer.schema.ts`,
							consumerSchema({
								includePlainInclusion: false,
								includeSetWiseInclusion: false,
								includeDenial: false,
								includeDerivedTuple: false,
								useRefinedId: false
							})
						)
						yield* runCli(
							checkoutRoot,
							dir,
							["migrate", "new", "grizzle.config.ts", "v1"],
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

						const seedPub = yield* call({
							op: "saveStandards",
							standards: [
								{ standardId: 1, maxScore: 50, active: true },
								{ standardId: 2, maxScore: 50, active: false }
							]
						})
						assert.ok(Str.includes('"ok":true')(seedPub), `v1 publisher seed commits: ${seedPub}`)

						const seedCon = yield* call({
							op: "saveAssignments",
							assignments: [
								{ assignId: 10, standardId: 1, score: 80 },
								{ assignId: 11, standardId: 2, score: 20 }
							]
						})
						assert.ok(Str.includes('"ok":true')(seedCon), `v1 consumer seed commits: ${seedCon}`)

						yield* fs.writeFileString(
							`${dir}/grizzle.config.ts`,
							configText(`[{ root: "ImpLawCon", ordinal: 0 }]`, "off")
						)
						yield* fs.writeFileString(
							`${dir}/consumer.schema.ts`,
							consumerSchema({
								includePlainInclusion: false,
								includeSetWiseInclusion: true,
								includeDenial: true,
								includeDerivedTuple: false,
								useRefinedId: false
							})
						)
						yield* runCli(
							checkoutRoot,
							dir,
							["migrate", "new", "grizzle.config.ts", "v2"],
							member,
							database
						)
						yield* rows(
							member,
							database,
							`DELETE FROM "__grizzle__ImpLawCon".binding_lease WHERE deployment = 'laws-over-imports-con'`
						)

						const dirtyApply = yield* grizzle(
							checkoutRoot,
							dir,
							["migrate", "grizzle.config.ts", "--lock-wait", "5"],
							member,
							database,
							asSuperuser
						)
						const dirtyOut = Arr.join(dirtyApply.lines, "\n")
						assert.ok(
							dirtyApply.status !== 0,
							`migrating new laws onto dirty DB must fail: ${dirtyOut}`
						)
						assert.ok(
							Str.includes("AssignmentActiveStandard")(dirtyOut) ||
								Str.includes("ScoreExceedsStandard")(dirtyOut),
							`migration refusal names violated law: ${dirtyOut}`
						)

						const fixOne = yield* call({
							op: "updateAssignments",
							assignments: [{ assignId: 11, standardId: 1, score: 20 }]
						})
						assert.ok(Str.includes('"ok":true')(fixOne), `first repair commits: ${fixOne}`)
						yield* rows(
							member,
							database,
							`DELETE FROM "__grizzle__ImpLawCon".binding_lease WHERE deployment = 'laws-over-imports-con'`
						)

						const stillDirty = yield* grizzle(
							checkoutRoot,
							dir,
							["migrate", "grizzle.config.ts", "--lock-wait", "5"],
							member,
							database,
							asSuperuser
						)
						const stillDirtyOut = Arr.join(stillDirty.lines, "\n")
						assert.ok(
							stillDirty.status !== 0 && Str.includes("ScoreExceedsStandard")(stillDirtyOut),
							`migration still refuses ScoreExceedsStandard: ${stillDirtyOut}`
						)

						const fixTwo = yield* call({
							op: "updateAssignments",
							assignments: [{ assignId: 10, standardId: 1, score: 40 }]
						})
						assert.ok(Str.includes('"ok":true')(fixTwo), `second repair commits: ${fixTwo}`)
						yield* rows(
							member,
							database,
							`DELETE FROM "__grizzle__ImpLawCon".binding_lease WHERE deployment = 'laws-over-imports-con'`
						)

						yield* runCli(
							checkoutRoot,
							dir,
							["migrate", "grizzle.config.ts", "--lock-wait", "5"],
							member,
							database
						)
						yield* runCli(checkoutRoot, dir, ["generate", "grizzle.config.ts"], member, database)

						const postBad = yield* call({
							op: "saveAssignments",
							assignments: [{ assignId: 12, standardId: 1, score: 60 }]
						})
						assert.ok(
							Str.includes("constraint ImpLawCon.ScoreExceedsStandard")(postBad) &&
								Str.includes('"assignId":12')(postBad),
							`post-migration write enforces ScoreExceedsStandard: ${postBad}`
						)
						return
					}

					const fullOpts: ConsumerOpts = {
						includePlainInclusion: true,
						includeSetWiseInclusion: true,
						includeDenial: true,
						includeDerivedTuple:
							scenario === "denial-and-derived-tuple-over-import" ||
							scenario === "plan-advice-on-indexed-barrier-seek",
						useRefinedId: false
					}
					yield* fs.writeFileString(`${dir}/consumer.schema.ts`, consumerSchema(fullOpts))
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

					const seeded = yield* call({
						op: "saveStandards",
						standards: [
							{ standardId: 1, maxScore: 100, active: true },
							{ standardId: 2, maxScore: 50, active: false }
						]
					})
					assert.ok(Str.includes('"ok":true')(seeded), `standards seed commits: ${seeded}`)

					const importViews = yield* rows(
						member,
						database,
						`SELECT c.relname, pg_catalog.pg_get_userbyid(c.relowner) FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE n.nspname = '__grizzle__ImpLawCon__imports' AND c.relkind = 'v' ORDER BY 1`
					)
					assert.equal(
						importViews.length,
						2,
						`__grizzle__ImpLawCon__imports holds 1 principal barrier view + 1 dedicated law barrier view: ${Arr.join(importViews, ", ")}`
					)
					const judges = yield* rows(
						member,
						database,
						`SELECT p.proname, pg_catalog.pg_get_userbyid(p.proowner) FROM pg_catalog.pg_proc AS p JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace WHERE n.nspname = '__grizzle__ImpLawCon' AND p.proname LIKE 'j\\_\\_%' ORDER BY 1`
					)
					assert.ok(
						judges.length >= 2 &&
							Arr.every(judges, (j) => Str.endsWith("|ImpLawCon__internals")(j)),
						`all law judges owned by ImpLawCon__internals: ${Arr.join(judges, ", ")}`
					)

					if (scenario === "inclusion-plain-and-setwise-over-import") {
						const okItem = yield* call({
							op: "saveRecordItems",
							items: [
								{ itemId: 1, standardId: 1 },
								{ itemId: 2, standardId: 2 }
							]
						})
						assert.ok(Str.includes('"ok":true')(okItem), `valid RecordItems commit: ${okItem}`)

						const badItem = yield* call({
							op: "saveRecordItems",
							items: [{ itemId: 3, standardId: 999 }]
						})
						assert.ok(
							Str.includes("constraint ImpLawCon.RecordItemStandard")(badItem) &&
								Str.includes('"itemId":3')(badItem),
							`RecordItem referencing missing Standard refused with exact key: ${badItem}`
						)

						const okAssign = yield* call({
							op: "saveAssignments",
							assignments: [{ assignId: 1, standardId: 1, score: 80 }]
						})
						assert.ok(
							Str.includes('"ok":true')(okAssign),
							`Assignment referencing active Standard commits: ${okAssign}`
						)

						const missingAssign = yield* call({
							op: "saveAssignments",
							assignments: [{ assignId: 2, standardId: 999, score: 10 }]
						})
						assert.ok(
							Str.includes("constraint ImpLawCon.AssignmentActiveStandard")(missingAssign) &&
								Str.includes('"assignId":2')(missingAssign),
							`Assignment referencing missing Standard refused: ${missingAssign}`
						)

						const inactiveAssign = yield* call({
							op: "saveAssignments",
							assignments: [{ assignId: 3, standardId: 2, score: 10 }]
						})
						assert.ok(
							Str.includes("constraint ImpLawCon.AssignmentActiveStandard")(inactiveAssign) &&
								Str.includes('"assignId":3')(inactiveAssign),
							`Assignment referencing inactive Standard refused: ${inactiveAssign}`
						)

						const badUpdate = yield* call({
							op: "updateAssignments",
							assignments: [{ assignId: 1, standardId: 2, score: 10 }]
						})
						assert.ok(
							Str.includes("constraint ImpLawCon.AssignmentActiveStandard")(badUpdate) &&
								Str.includes('"assignId":1')(badUpdate),
							`updating Assignment to inactive Standard refused: ${badUpdate}`
						)
						return
					}

					const okAssign = yield* call({
						op: "saveAssignments",
						assignments: [{ assignId: 10, standardId: 1, score: 100 }]
					})
					assert.ok(
						Str.includes('"ok":true')(okAssign),
						`score at exact maxScore commits: ${okAssign}`
					)

					const badInsert = yield* call({
						op: "saveAssignments",
						assignments: [{ assignId: 11, standardId: 1, score: 101 }]
					})
					assert.ok(
						Str.includes("constraint ImpLawCon.ScoreExceedsStandard")(badInsert) &&
							Str.includes('"assignId":11')(badInsert),
						`score exceeding Standard.maxScore on insert refused with ScoreExceedsStandard: ${badInsert}`
					)

					const badDerived = yield* call({
						op: "saveAssignments",
						assignments: [{ assignId: 12, standardId: 1, score: 40 }]
					})
					assert.ok(
						Str.includes("constraint ImpLawCon.ScoredWithinWindow")(badDerived) &&
							Str.includes('"assignId":12')(badDerived),
						`deficit exceeding derived tuple bound refused with ScoredWithinWindow: ${badDerived}`
					)

					const badUpdate = yield* call({
						op: "updateAssignments",
						assignments: [{ assignId: 10, standardId: 1, score: 120 }]
					})
					assert.ok(
						Str.includes("constraint ImpLawCon.ScoreExceedsStandard")(badUpdate) &&
							Str.includes('"assignId":10')(badUpdate),
						`score exceeding Standard.maxScore on update refused with ScoreExceedsStandard: ${badUpdate}`
					)

					const judgeBodies = yield* rows(
						member,
						database,
						`SELECT p.prosrc FROM pg_catalog.pg_proc AS p JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace WHERE n.nspname = '__grizzle__ImpLawCon' AND p.proname LIKE 'j\\_\\_%'`
					)
					const allSrc = Arr.join(judgeBodies, "\n")
					assert.ok(
						Str.includes("__grizzle__ImpLawCon__imports")(allSrc) &&
							!Str.includes('"ImpLawPub"."Standard"')(allSrc),
						`law judges read through __grizzle__ImpLawCon__imports barrier view, never directly from ImpLawPub.Standard`
					)
					if (scenario === "plan-advice-on-indexed-barrier-seek") {
						const stdPkRows = yield* rows(
							member,
							database,
							`SELECT i.relname FROM pg_catalog.pg_index x JOIN pg_catalog.pg_class i ON i.oid = x.indexrelid WHERE x.indrelid = '"ImpLawPub"."Standard"'::regclass AND x.indisprimary`
						)
						const stdPk = stdPkRows[0] ?? ""
						assert.ok(Str.isNonEmpty(stdPk), `ImpLawPub.Standard has a primary key index`)
						assert.ok(
							Arr.every(
								judgeBodies,
								(src) =>
									Str.includes(`INDEX_SCAN`)(src) &&
									Str.includes(stdPk)(src) &&
									!Str.includes(`SEQ_SCAN`)(src)
							),
							`every law judge under planAdvice=on advises INDEX_SCAN on ${stdPk} with zero SEQ_SCAN: ${allSrc}`
						)
					}
				})
			),
	oracle: {
		kind: "specification",
		name: "g.inclusion, g.denialConstraint, derived tuple constraints, and migration LawChecks over closed imported relations on PG19, plus compile-time refusal of mutable/erasable published relations"
	},
	box: "(scenario: 6 PG19 laws-over-imports end-to-end, indexed-plan & closedness scenarios)",
	kept: [],
	kills: []
})
