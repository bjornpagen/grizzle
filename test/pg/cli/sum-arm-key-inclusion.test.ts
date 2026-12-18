/**
 * End-to-end verification of sum-arm `g.key` (partial expression unique indexes via `Sum.field` in `g.on`)
 * and sum-arm `g.inclusion` (commit-time set-wise probes across insert-only parents, mutable parents with
 * `DeleteOp`/`PutOp`, and migration `LawCheck` validation) on stock PostgreSQL 19.
 *
 * Oracle: Check.Schema.Predecessor (`SumFieldSide`, `AsSumField`), Check.Schema.Keys, Check.Schema.SetWise,
 * Check.Catalogue (`KeyTerm`, `PartialKeyOf`), Ddl.Objects (`partialKeyIndex` with `KeyExpr`),
 * Plan.Catalogue (`readPaired`, `readGuards`, `uniqueChecks`, `lockedArrivals`, `lockedLeavers`),
 * Lower.LawCheck (`pairOf`), and live PostgreSQL 19 execution.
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
 * @owner the sum-arm key and inclusion test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "sum-arm-key-inclusion",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "KeyIncLab"

const configText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["lab.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

interface SchemaOpts {
	readonly activeOnlySlotKey: boolean
	readonly includeCatalogInclusion: boolean
}

const labSchema = (opts: SchemaOpts): string => {
	const compileSlotTarget = opts.activeOnlySlotKey
		? `g.select(CompileItem, (c) => g.eq(c.active, true))`
		: `CompileItem`
	const catalogInc = opts.includeCatalogInclusion
		? `,\n\t\tg.inclusion(\n\t\t\t"CatalogRefExists",\n\t\t\tg.hidden,\n\t\t\tg.on(CatalogItem, (i) => [CodeSpec.field(i.codeSpec, "external", "code")]),\n\t\t\tg.on(ExternalRef, (r) => [r.code])\n\t\t)`
		: ""

	return `import * as g from "@bjornpagen/grizzle/schema"

const BlueprintLock = g.lockGroup("BlueprintLock", { blueprintId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)

const FormSlotKind = g.enumeration("FormSlotKind", ["bounded", "wald"])
const FormSlot = g.sum(
	"FormSlot",
	FormSlotKind,
	{
		bounded: { formNo: g.int4, ordinal: g.int4 },
		wald: {}
	},
	{ bounded: g.noCheck, wald: g.noCheck }
)

const CodeSpecKind = g.enumeration("CodeSpecKind", ["external", "mirror", "internal"])
const CodeSpec = g.sum(
	"CodeSpec",
	CodeSpecKind,
	{
		external: { code: g.str.bytes(32) },
		mirror: { code: g.str.bytes(32) },
		internal: {}
	},
	{ external: g.noCheck, mirror: g.noCheck, internal: g.noCheck }
)

const ScoringKind = g.enumeration("ScoringKind", ["exactMatch", "rubric"])
const ScoringSpec = g.sum(
	"ScoringSpec",
	ScoringKind,
	{
		exactMatch: { marks: g.int4 },
		rubric: { rubric: g.str.bytes(32), marks: g.int4 }
	},
	{ exactMatch: g.noCheck, rubric: g.noCheck }
)

export const CompileItem = g.relation(
	"CompileItem",
	{
		blueprintId: g.int8,
		itemId: g.int8,
		active: g.bool,
		formSlot: FormSlot
	},
	(c) => [c.blueprintId, c.itemId]
)

export const ExternalRef = g.relation(
	"ExternalRef",
	{
		code: g.str.bytes(32)
	},
	(r) => [r.code]
)

export const CatalogItem = g.relation(
	"CatalogItem",
	{
		itemId: g.int8,
		codeSpec: CodeSpec
	},
	(i) => [i.itemId]
)

export const BlueprintRubric = g.mutable(
	BlueprintLock,
	"BlueprintRubric",
	{
		blueprintId: g.int8,
		rubric: g.str.bytes(32),
		maxMarks: g.int4
	},
	(r) => [r.blueprintId, r.rubric]
)

export const BlueprintType = g.mutable(
	BlueprintLock,
	"BlueprintType",
	{
		blueprintId: g.int8,
		typeId: g.int8,
		scoring: ScoringSpec
	},
	(t) => [t.blueprintId, t.typeId]
)

export const KeyIncLab = g.schema(
	"KeyIncLab",
	[CompileItem, ExternalRef, CatalogItem, BlueprintRubric, BlueprintType],
	[
		BlueprintLock,
		g.key(
			"UniqueCompileSlot",
			g.hidden,
			g.on(${compileSlotTarget}, (c) => [
				c.blueprintId,
				FormSlot.field(c.formSlot, "bounded", "formNo"),
				FormSlot.field(c.formSlot, "bounded", "ordinal")
			])
		),
		g.key(
			"UniqueExternalCode",
			g.hidden,
			g.on(CatalogItem, (i) => [CodeSpec.field(i.codeSpec, "external", "code")])
		),
		g.inclusion(
			"MirrorRefExists",
			g.hidden,
			g.on(CatalogItem, (i) => [CodeSpec.field(i.codeSpec, "mirror", "code")]),
			g.on(ExternalRef, (r) => [r.code])
		),
		g.inclusion(
			"RubricScoringExists",
			g.hidden,
			g.on(BlueprintType, (t) => [
				t.blueprintId,
				ScoringSpec.field(t.scoring, "rubric", "rubric"),
				ScoringSpec.field(t.scoring, "rubric", "marks")
			]),
			g.on(BlueprintRubric, (r) => [r.blueprintId, r.rubric, r.maxMarks])
		)${catalogInc}
	]
)

export const addCompileItems = g.updateProgram(
	"addCompileItems",
	KeyIncLab,
	g.call,
	g
		.transition(KeyIncLab)
		.params({ items: g.tuplesOf(CompileItem) })
		.changes((u, p) => [u.insert(CompileItem, p.items)]),
	[],
	[],
	() => []
)

export const addExternalRefs = g.updateProgram(
	"addExternalRefs",
	KeyIncLab,
	g.call,
	g
		.transition(KeyIncLab)
		.params({ refs: g.tuplesOf(ExternalRef) })
		.changes((u, p) => [u.insert(ExternalRef, p.refs)]),
	[],
	[],
	() => []
)

export const addCatalogItems = g.updateProgram(
	"addCatalogItems",
	KeyIncLab,
	g.call,
	g
		.transition(KeyIncLab)
		.params({ items: g.tuplesOf(CatalogItem) })
		.changes((u, p) => [u.insert(CatalogItem, p.items)]),
	[],
	[],
	() => []
)

export const putRubrics = g.updateProgram(
	"putRubrics",
	KeyIncLab,
	g.call,
	g
		.transition(KeyIncLab)
		.params({ rubrics: g.tuplesOf(BlueprintRubric) })
		.changes((u, p) => [u.put(BlueprintRubric, p.rubrics)]),
	[],
	[],
	() => []
)

export const deleteRubrics = g.updateProgram(
	"deleteRubrics",
	KeyIncLab,
	g.call,
	g
		.transition(KeyIncLab)
		.params({ rubrics: g.keysOf(BlueprintRubric) })
		.changes((u, p) => [u.delete(BlueprintRubric, p.rubrics)]),
	[],
	[],
	() => []
)

export const putTypes = g.updateProgram(
	"putTypes",
	KeyIncLab,
	g.call,
	g
		.transition(KeyIncLab)
		.params({ types: g.tuplesOf(BlueprintType) })
		.changes((u, p) => [u.put(BlueprintType, p.types)]),
	[],
	[],
	() => []
)

export const writer = g.principal(
	"writer",
	KeyIncLab,
	[],
	[],
	[addCompileItems, addExternalRefs, addCatalogItems, putRubrics, deleteRubrics, putTypes],
	[],
	[],
	[
		g.policy(CompileItem, g.allTuples),
		g.policy(ExternalRef, g.allTuples),
		g.policy(CatalogItem, g.allTuples),
		g.policy(BlueprintRubric, g.allTuples),
		g.policy(BlueprintType, g.allTuples)
	],
	[],
	[]
)

export const lab_app = g.loginRole("lab_app", KeyIncLab, [writer], 4, 10_000)
`
}

const runnerScript = (checkoutRoot: string, dir: string): string => `
import * as G from "${checkoutRoot}/packages/run/src/index.ts"
import { Effect } from "effect"
import * as T from "${dir}/lab.schema.g.js"

const rawInput = process.argv[process.argv.length - 1]
const req = JSON.parse(rawInput)
const who = G.principal(T.lab_app.roles.writer, {})
const layer = G.NodeDb.layer({
	login: T.lab_app,
	deploymentId: "sum-arm-key-inc",
	reach: {
		tag: "Socket",
		directory: process.env.PGHOST,
		port: Number(process.env.PGPORT),
		database: process.env.PGDATABASE
	},
	credential: { tag: "Peer" },
	host: { tag: "LongLived" }
})

const runOp = () => {
	if (req.op === "addCompileItems") {
		return G.write(T.addCompileItems, {
			items: req.items.map((x) => ({
				blueprintId: BigInt(x.blueprintId),
				itemId: BigInt(x.itemId),
				active: x.active,
				formSlot: x.formSlot
			}))
		}, who)
	}
	if (req.op === "addExternalRefs") {
		return G.write(T.addExternalRefs, { refs: req.refs }, who)
	}
	if (req.op === "addCatalogItems") {
		return G.write(T.addCatalogItems, {
			items: req.items.map((x) => ({ itemId: BigInt(x.itemId), codeSpec: x.codeSpec }))
		}, who)
	}
	if (req.op === "putRubrics") {
		return G.write(T.putRubrics, {
			rubrics: req.rubrics.map((x) => ({ blueprintId: BigInt(x.blueprintId), rubric: x.rubric, maxMarks: x.maxMarks }))
		}, who)
	}
	if (req.op === "deleteRubrics") {
		return G.write(T.deleteRubrics, {
			rubrics: req.rubrics.map((x) => ({ blueprintId: BigInt(x.blueprintId), rubric: x.rubric }))
		}, who)
	}
	if (req.op === "putTypes") {
		return G.write(T.putTypes, {
			types: req.types.map((x) => ({ blueprintId: BigInt(x.blueprintId), typeId: BigInt(x.typeId), scoring: x.scoring }))
		}, who)
	}
	throw new Error("unknown op " + req.op)
}

const normalizeKey = (k) =>
	Object.fromEntries(Object.entries(k).map(([name, val]) => [name, typeof val === "bigint" ? Number(val) : val]))

const r = await Effect.runPromise(
	Effect.result(runOp()).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer))
)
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
	"mixed-sum-arm-key-blueprint-compile-slot",
	"pure-sum-arm-key-zero-plain-columns",
	"selected-sum-arm-key-with-extra-filter",
	"sum-arm-inclusion-insert-only-parent",
	"sum-arm-inclusion-mutable-parent-blueprint-l4",
	"sum-arm-inclusion-migration-law-check"
] as const

type KeyIncScenario = (typeof scenarioNames)[number]

const scenarioBox = finite<KeyIncScenario>((source) => source.draw(element(scenarioNames)))

export const sumArmKeysAndInclusionsOnPg19 = property.exhaust(scenarioBox, {
	needs: { db: Database.fresh(empty), checkout: Checkout.dir },
	situations: [...scenarioNames] satisfies ReadonlyArray<Reached<KeyIncScenario>>,
	check:
		({ db, checkout }, c: Case<KeyIncScenario>) =>
		(scenario) =>
			Effect.scoped(
				Effect.gen(function* () {
					c.note(scenario)
					const checkoutRoot = yield* checkout
					const { member, name: database } = yield* db
					const fs = yield* FileSystem.FileSystem
					const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-sum-key-inc-" })
					yield* Effect.addFinalizer(() => Effect.ignore(dropRoles(member, database, root)))
					yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
					yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)

					const activeOnly = scenario === "selected-sum-arm-key-with-extra-filter"
					const initialCatalogInc = scenario !== "sum-arm-inclusion-migration-law-check"
					yield* fs.writeFileString(
						`${dir}/lab.schema.ts`,
						labSchema({
							activeOnlySlotKey: activeOnly,
							includeCatalogInclusion: initialCatalogInc
						})
					)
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
								return Arr.join(ran.lines, "\n")
							}
						)

					switch (scenario) {
						case "mixed-sum-arm-key-blueprint-compile-slot": {
							const idxDefs = yield* rows(
								member,
								database,
								`SELECT indexdef FROM pg_indexes WHERE schemaname = 'KeyIncLab' AND tablename = 'CompileItem' AND indexdef LIKE 'CREATE UNIQUE INDEX%WHERE%'`
							)
							assert.equal(
								idxDefs.length,
								1,
								`expected partial unique index: ${Arr.join(idxDefs, "\n")}`
							)

							const seed = yield* call({
								op: "addCompileItems",
								items: [
									{
										blueprintId: 1,
										itemId: 1,
										active: true,
										formSlot: { tag: "bounded", formNo: 1, ordinal: 0 }
									},
									{
										blueprintId: 1,
										itemId: 2,
										active: true,
										formSlot: { tag: "bounded", formNo: 1, ordinal: 1 }
									},
									{ blueprintId: 1, itemId: 3, active: true, formSlot: { tag: "wald" } },
									{ blueprintId: 1, itemId: 4, active: true, formSlot: { tag: "wald" } }
								]
							})
							assert.ok(Str.includes('"ok":true')(seed), `seed commits: ${seed}`)

							const replay = yield* call({
								op: "addCompileItems",
								items: [
									{
										blueprintId: 1,
										itemId: 1,
										active: true,
										formSlot: { tag: "bounded", formNo: 1, ordinal: 0 }
									}
								]
							})
							assert.ok(Str.includes('"ok":true')(replay), `idempotent replay commits: ${replay}`)

							const crossDup = yield* call({
								op: "addCompileItems",
								items: [
									{
										blueprintId: 1,
										itemId: 9,
										active: true,
										formSlot: { tag: "bounded", formNo: 1, ordinal: 0 }
									}
								]
							})
							assert.ok(
								Str.includes("KeyIncLab.UniqueCompileSlot")(crossDup) &&
									Str.includes('"itemId":9')(crossDup),
								`cross-tx duplicate refused: ${crossDup}`
							)

							const batchDup = yield* call({
								op: "addCompileItems",
								items: [
									{
										blueprintId: 1,
										itemId: 10,
										active: true,
										formSlot: { tag: "bounded", formNo: 2, ordinal: 0 }
									},
									{
										blueprintId: 1,
										itemId: 11,
										active: true,
										formSlot: { tag: "bounded", formNo: 2, ordinal: 0 }
									}
								]
							})
							assert.ok(
								Str.includes("KeyIncLab.UniqueCompileSlot")(batchDup),
								`intra-batch duplicate refused: ${batchDup}`
							)
							return
						}
						case "pure-sum-arm-key-zero-plain-columns": {
							const refs = yield* call({
								op: "addExternalRefs",
								refs: [{ code: "EXT-1" }, { code: "EXT-2" }]
							})
							assert.ok(Str.includes('"ok":true')(refs))

							const seed = yield* call({
								op: "addCatalogItems",
								items: [
									{ itemId: 1, codeSpec: { tag: "external", code: "EXT-1" } },
									{ itemId: 2, codeSpec: { tag: "internal" } },
									{ itemId: 3, codeSpec: { tag: "internal" } }
								]
							})
							assert.ok(Str.includes('"ok":true')(seed), `seed commits: ${seed}`)

							const replay = yield* call({
								op: "addCatalogItems",
								items: [{ itemId: 1, codeSpec: { tag: "external", code: "EXT-1" } }]
							})
							assert.ok(Str.includes('"ok":true')(replay), `replay commits: ${replay}`)

							const dupCross = yield* call({
								op: "addCatalogItems",
								items: [{ itemId: 4, codeSpec: { tag: "external", code: "EXT-1" } }]
							})
							assert.ok(
								Str.includes("KeyIncLab.UniqueExternalCode")(dupCross) &&
									Str.includes('"itemId":4')(dupCross),
								`0-plain-col cross-tx dup refused: ${dupCross}`
							)

							const dupBatch = yield* call({
								op: "addCatalogItems",
								items: [
									{ itemId: 5, codeSpec: { tag: "external", code: "EXT-2" } },
									{ itemId: 6, codeSpec: { tag: "external", code: "EXT-2" } }
								]
							})
							assert.ok(
								Str.includes("KeyIncLab.UniqueExternalCode")(dupBatch),
								`0-plain-col batch dup refused: ${dupBatch}`
							)
							return
						}
						case "selected-sum-arm-key-with-extra-filter": {
							const okInactive = yield* call({
								op: "addCompileItems",
								items: [
									{
										blueprintId: 1,
										itemId: 1,
										active: false,
										formSlot: { tag: "bounded", formNo: 1, ordinal: 0 }
									},
									{
										blueprintId: 1,
										itemId: 2,
										active: false,
										formSlot: { tag: "bounded", formNo: 1, ordinal: 0 }
									},
									{
										blueprintId: 1,
										itemId: 3,
										active: true,
										formSlot: { tag: "bounded", formNo: 1, ordinal: 0 }
									}
								]
							})
							assert.ok(
								Str.includes('"ok":true')(okInactive),
								`inactive duplicates allowed alongside one active: ${okInactive}`
							)

							const dupActive = yield* call({
								op: "addCompileItems",
								items: [
									{
										blueprintId: 1,
										itemId: 4,
										active: true,
										formSlot: { tag: "bounded", formNo: 1, ordinal: 0 }
									}
								]
							})
							assert.ok(
								Str.includes("KeyIncLab.UniqueCompileSlot")(dupActive) &&
									Str.includes('"itemId":4')(dupActive),
								`second active bounded row at same slot refused: ${dupActive}`
							)
							return
						}
						case "sum-arm-inclusion-insert-only-parent": {
							const refs = yield* call({
								op: "addExternalRefs",
								refs: [{ code: "KNOWN" }]
							})
							assert.ok(Str.includes('"ok":true')(refs))

							const ok = yield* call({
								op: "addCatalogItems",
								items: [
									{ itemId: 1, codeSpec: { tag: "internal" } },
									{ itemId: 2, codeSpec: { tag: "external", code: "KNOWN" } }
								]
							})
							assert.ok(Str.includes('"ok":true')(ok), `valid external + internal commit: ${ok}`)

							const bad = yield* call({
								op: "addCatalogItems",
								items: [{ itemId: 3, codeSpec: { tag: "external", code: "MISSING" } }]
							})
							assert.ok(
								Str.includes("constraint KeyIncLab.CatalogRefExists")(bad) &&
									Str.includes('"itemId":3')(bad),
								`missing external ref refused at COMMIT: ${bad}`
							)
							return
						}
						case "sum-arm-inclusion-mutable-parent-blueprint-l4": {
							const seedRubrics = yield* call({
								op: "putRubrics",
								rubrics: [
									{ blueprintId: 1, rubric: "AEE", maxMarks: 3 },
									{ blueprintId: 1, rubric: "UNUSED", maxMarks: 2 }
								]
							})
							assert.ok(Str.includes('"ok":true')(seedRubrics))

							const okTypes = yield* call({
								op: "putTypes",
								types: [
									{ blueprintId: 1, typeId: 1, scoring: { tag: "exactMatch", marks: 1 } },
									{
										blueprintId: 1,
										typeId: 2,
										scoring: { tag: "rubric", rubric: "AEE", marks: 3 }
									}
								]
							})
							assert.ok(
								Str.includes('"ok":true')(okTypes),
								`matching rubric type commits: ${okTypes}`
							)

							const badMarks = yield* call({
								op: "putTypes",
								types: [
									{
										blueprintId: 1,
										typeId: 3,
										scoring: { tag: "rubric", rubric: "AEE", marks: 4 }
									}
								]
							})
							assert.ok(
								Str.includes("constraint KeyIncLab.RubricScoringExists")(badMarks) &&
									Str.includes('"typeId":3')(badMarks),
								`wrong rubric marks refused at COMMIT: ${badMarks}`
							)

							const badPutRubric = yield* call({
								op: "putRubrics",
								rubrics: [{ blueprintId: 1, rubric: "AEE", maxMarks: 2 }]
							})
							assert.ok(
								Str.includes("constraint KeyIncLab.RubricScoringExists")(badPutRubric) &&
									Str.includes('"typeId":2')(badPutRubric),
								`changing referenced rubric maxMarks via put refused: ${badPutRubric}`
							)

							const badDeleteRubric = yield* call({
								op: "deleteRubrics",
								rubrics: [{ blueprintId: 1, rubric: "AEE" }]
							})
							assert.ok(
								Str.includes("constraint KeyIncLab.RubricScoringExists")(badDeleteRubric) &&
									Str.includes('"typeId":2')(badDeleteRubric),
								`deleting referenced rubric refused: ${badDeleteRubric}`
							)

							const okDeleteUnused = yield* call({
								op: "deleteRubrics",
								rubrics: [{ blueprintId: 1, rubric: "UNUSED" }]
							})
							assert.ok(
								Str.includes('"ok":true')(okDeleteUnused),
								`deleting unreferenced rubric commits: ${okDeleteUnused}`
							)
							return
						}
						case "sum-arm-inclusion-migration-law-check": {
							const badSeed = yield* call({
								op: "addCatalogItems",
								items: [
									{ itemId: 1, codeSpec: { tag: "internal" } },
									{ itemId: 7, codeSpec: { tag: "external", code: "GHOST" } }
								]
							})
							assert.ok(Str.includes('"ok":true')(badSeed))

							yield* fs.writeFileString(
								`${dir}/lab.schema.ts`,
								labSchema({
									activeOnlySlotKey: false,
									includeCatalogInclusion: true
								})
							)
							yield* runCli(
								checkoutRoot,
								dir,
								["migrate", "new", "grizzle.config.ts", "add_catalog_law"],
								member,
								database
							)
							const refusedMig = yield* grizzle(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								member,
								database,
								asSuperuser
							)
							assert.ok(
								refusedMig.status !== 0 &&
									Arr.some(refusedMig.lines, Str.includes("23514")) &&
									Arr.some(refusedMig.lines, Str.includes("CatalogRefExists")),
								`migration LawCheck must refuse existing violating external code row with 23514: ${Arr.join(refusedMig.lines, "\n")}`
							)

							const fixRef = yield* call({
								op: "addExternalRefs",
								refs: [{ code: "GHOST" }]
							})
							assert.ok(Str.includes('"ok":true')(fixRef))

							yield* runCli(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								member,
								database
							)
							return
						}
					}
				})
			),
	oracle: {
		kind: "specification",
		name: "Sum-arm g.key partial expression unique indexes and sum-arm g.inclusion commit-time probes and migration LawChecks enforced on PostgreSQL 19"
	},
	box: "(scenario: 6 PG19 sum-arm key & inclusion scenarios)",
	kept: [],
	kills: []
})
