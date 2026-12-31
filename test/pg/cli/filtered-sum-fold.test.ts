/**
 * End-to-end verification of filtered `g.fold` (`g.select(family, pred)`) and sum-arm `g.fold`
 * (`Sum.field(row.cell, tag, field)`) across `count`, `sum`, and `max` monoids, computed-column folds,
 * commit-time `g.tupleConstraint` over filtered/sum-arm accumulators, mutable member `DeleteOp` subtraction,
 * and `UpdateOp` safety checks on stock PostgreSQL 19.
 *
 * Oracle: Check.Schema.Fold (`StepSumField`, `filter`), Check.Catalogue (`CheckedFold`),
 * Plan.Catalogue (`foldDirectNames`, `foldTouchPositions`, `removeOf`, `planAppend`),
 * Plan.Dml (`AdvanceCountWhere`, filtered `AdvanceSum`/`AdvanceMax`), and PostgreSQL 19 execution.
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
 * @owner the filtered & sum-arm fold test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "filtered-sum-fold",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "FoldLab"

const configText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["fold.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

interface FoldSchemaOpts {
	readonly includeMaxFold: boolean
	readonly includeDeleteProgram: boolean
	readonly includeFoldUpdate: boolean
	readonly includeTierOnlyUpdate: boolean
}

const foldSchema = (opts: FoldSchemaOpts): string => {
	const ownerExtraFields = opts.includeMaxFold
		? `,\n\t\tmaxFixedPerForm: g.accumulated(g.int4, g.Monoid.max)`
		: ""
	const maxConstraint = opts.includeMaxFold
		? `,\n\t\tg.fold(
			"maxFixedPerFormFold",
			g.hidden,
			ownerEntries,
			g.Monoid.max,
			(e) => g.valueStep(Allocation.field(e.allocation, "fixed", "perForm"), g.notRunning),
			(o) => o.maxFixedPerForm
		)`
		: ""
	const deleteProg = opts.includeDeleteProgram
		? `export const removeEntries = g.updateProgram(
	"removeEntries",
	FoldLab,
	g.call,
	g
		.transition(FoldLab)
		.params({ entries: g.keysOf(Entry) })
		.changes((u, p) => [u.delete(Entry, p.entries)]),
	[],
	[],
	() => []
)
`
		: ""
	const foldUpdateProg = opts.includeFoldUpdate
		? `export const editEntryTier = g.updateProgram(
	"editEntryTier",
	FoldLab,
	g.call,
	g
		.transition(FoldLab)
		.params({ entries: g.tuplesOf(Entry) })
		.changes((u, p) => [u.update(Entry, p.entries)]),
	[],
	[],
	() => []
)
`
		: ""
	const tierOnlyProg = opts.includeTierOnlyUpdate
		? `export const editEntryTierOnly = g.updateProgram(
	"editEntryTierOnly",
	FoldLab,
	g.call,
	g
		.transition(FoldLab)
		.params({
			updates: g.relationParam({ ownerId: g.int8, entryId: g.int8, tier: g.int4 })
		})
		.changes((u, p) => [u.update(Entry, p.updates)]),
	[],
	[],
	() => []
)
`
		: ""
	const updateProg = `export const editEntryNote = g.updateProgram(
	"editEntryNote",
	FoldLab,
	g.call,
	g
		.transition(FoldLab)
		.params({
			updates: g.relationParam({ ownerId: g.int8, entryId: g.int8, note: g.str.bytes(40) })
		})
		.changes((u, p) => [u.update(Entry, p.updates)]),
	[],
	[],
	() => []
)
${foldUpdateProg}${tierOnlyProg}`

	const servedPrograms = Arr.filter(
		[
			"saveOwnersAndEntries",
			"addEntries",
			opts.includeDeleteProgram ? "removeEntries" : "",
			"editEntryNote",
			opts.includeFoldUpdate ? "editEntryTier" : "",
			opts.includeTierOnlyUpdate ? "editEntryTierOnly" : ""
		],
		Str.isNonEmpty
	)
	const updaterOnlyPrincipal = opts.includeFoldUpdate
		? `\nexport const readOwner = g
	.query("readOwner", FoldLab)
	.params({ ownerId: g.int8 })
	.rule((r, p) => {
		const { o } = r.vars({ o: Owner })
		return r.atom(Owner, { ownerId: p.ownerId, totalCount: o.totalCount }).project({
			ownerId: p.ownerId,
			totalCount: o.totalCount
		})
	})

export const updaterOnly = g.principal(
	"updaterOnly",
	FoldLab,
	[],
	[readOwner],
	[editEntryTier],
	[],
	[],
	[g.policy(Owner, g.allTuples), g.policy(Entry, g.allTuples)],
	[],
	[]
)\n`
		: ""
	const loginPrincipals = opts.includeFoldUpdate ? "[writer, updaterOnly]" : "[writer]"

	return `import * as g from "@bjornpagen/grizzle/schema"

const OwnerKey = g.lockGroup("OwnerKey", { ownerId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)

const AllocationKind = g.enumeration("AllocationKind", ["fixed", "rotating", "adaptive"])
const Allocation = g.sum(
	"Allocation",
	AllocationKind,
	{
		fixed: { perForm: g.int4 },
		rotating: { weight: g.int4 },
		adaptive: {}
	},
	{ fixed: g.armCheck((a) => g.ge(a.perForm, g.int4.of(0n))), rotating: g.noCheck, adaptive: g.noCheck }
)

export const Owner = g.mutable(
	OwnerKey,
	"Owner",
	{
		ownerId: g.int8,
		budget: g.int4,
		totalCount: g.accumulated(g.natural, g.Monoid.count),
		fixedCount: g.accumulated(g.natural, g.Monoid.count),
		fixedPerFormTotal: g.accumulated(g.int4, g.Monoid.sum),
		highTierRotatingWeight: g.accumulated(g.int4, g.Monoid.sum),
		computedScoreTotal: g.accumulated(g.int4, g.Monoid.sum)${ownerExtraFields}
	},
	(o) => [o.ownerId]
)

export const Entry = g.mutable(
	OwnerKey,
	"Entry",
	g.withComputed(
		{
			ownerId: g.int8,
			entryId: g.int8,
			tier: g.int4,
			note: g.str.bytes(40),
			allocation: Allocation
		},
		(e) => ({
			effectiveScore: g.computed(
				g.int4,
				Allocation.cases(e.allocation, {
					fixed: (a) => a.perForm,
					rotating: (a) => a.weight,
					adaptive: () => g.int4.of(5n)
				})
			)
		})
	),
	(e) => [e.ownerId, e.entryId]
)

const ownerEntries = g.counted(
	"ownerEntries",
	g.hidden,
	g.on(Entry, (e) => [e.ownerId]),
	g.slots(Owner, (o) => o.totalCount)
)

export const FoldLab = g.schema(
	"FoldLab",
	[Owner, Entry],
	[
		OwnerKey,
		ownerEntries,
		g.fold(
			"fixedCountFold",
			g.hidden,
			g.select(ownerEntries, (e) => g.eq(g.sumTag(e.allocation), Allocation.tag.fixed)),
			g.Monoid.count,
			() => g.countStep(g.notRunning),
			(o) => o.fixedCount
		),
		g.fold(
			"fixedPerFormFold",
			g.hidden,
			ownerEntries,
			g.Monoid.sum,
			(e) => g.valueStep(Allocation.field(e.allocation, "fixed", "perForm"), g.notRunning),
			(o) => o.fixedPerFormTotal
		),
		g.fold(
			"highTierRotatingWeightFold",
			g.hidden,
			g.select(ownerEntries, (e) => g.ge(e.tier, g.int4.of(2n))),
			g.Monoid.sum,
			(e) => g.valueStep(Allocation.field(e.allocation, "rotating", "weight"), g.notRunning),
			(o) => o.highTierRotatingWeight
		),
		g.fold(
			"computedScoreFold",
			g.hidden,
			ownerEntries,
			g.Monoid.sum,
			(e) => g.valueStep(e.effectiveScore, g.notRunning),
			(o) => o.computedScoreTotal
		)${maxConstraint},
		g.tupleConstraint("FixedWithinBudget", g.hidden, Owner, (o) =>
			g.and(g.ge(o.fixedCount, 1n), g.le(o.fixedPerFormTotal, o.budget))
		)
	]
)

export const saveOwnersAndEntries = g.updateProgram(
	"saveOwnersAndEntries",
	FoldLab,
	g.call,
	g
		.transition(FoldLab)
		.params({ owners: g.tuplesOf(Owner), entries: g.tuplesOf(Entry) })
		.changes((u, p) => [u.insert(Owner, p.owners), u.insert(Entry, p.entries)]),
	[],
	[],
	() => []
)

export const addEntries = g.updateProgram(
	"addEntries",
	FoldLab,
	g.call,
	g
		.transition(FoldLab)
		.params({ entries: g.tuplesOf(Entry) })
		.changes((u, p) => [u.insert(Entry, p.entries)]),
	[],
	[],
	() => []
)

${deleteProg}
${updateProg}

export const writer = g.principal(
	"writer",
	FoldLab,
	[],
	[],
	[${Arr.join(servedPrograms, ", ")}],
	[],
	[],
	[g.policy(Owner, g.allTuples), g.policy(Entry, g.allTuples)],
	[],
	[]
)
${updaterOnlyPrincipal}
export const fold_app = g.loginRole("fold_app", FoldLab, ${loginPrincipals}, 4, 10_000)
`
}

const runnerScript = (checkoutRoot: string, dir: string): string => `
import * as G from "${checkoutRoot}/packages/run/src/index.ts"
import { Effect } from "effect"
import * as T from "${dir}/fold.schema.g.js"

const rawInput = process.argv[process.argv.length - 1]
const req = JSON.parse(rawInput)
const who = G.principal(
	req.as === "updaterOnly" ? T.fold_app.roles.updaterOnly : T.fold_app.roles.writer,
	{}
)
const layer = G.NodeDb.layer({
	login: T.fold_app,
	deploymentId: "filtered-sum-fold",
	reach: {
		tag: "Socket",
		directory: process.env.PGHOST,
		port: Number(process.env.PGPORT),
		database: process.env.PGDATABASE
	},
	credential: { tag: "Peer" },
	host: { tag: "LongLived" }
})

const mapEntry = (e) => ({
	ownerId: BigInt(e.ownerId),
	entryId: BigInt(e.entryId),
	tier: e.tier,
	note: e.note,
	allocation: e.allocation
})

const runOp = () => {
	if (req.op === "saveOwnersAndEntries") {
		return G.write(T.saveOwnersAndEntries, {
			owners: req.owners.map((o) => ({ ownerId: BigInt(o.ownerId), budget: o.budget })),
			entries: req.entries.map(mapEntry)
		}, who)
	}
	if (req.op === "addEntries") {
		return G.write(T.addEntries, { entries: req.entries.map(mapEntry) }, who)
	}
	if (req.op === "removeEntries") {
		return G.write(T.removeEntries, {
			entries: req.entries.map((e) => ({ ownerId: BigInt(e.ownerId), entryId: BigInt(e.entryId) }))
		}, who)
	}
	if (req.op === "editEntryNote") {
		return G.write(T.editEntryNote, {
			updates: req.updates.map((u) => ({ ownerId: BigInt(u.ownerId), entryId: BigInt(u.entryId), note: u.note }))
		}, who)
	}
	if (req.op === "editEntryTier") {
		return G.write(T.editEntryTier, { entries: req.entries.map(mapEntry) }, who)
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
	if (e._tag === "DomainRefused") {
		console.log(JSON.stringify({tag:e._tag, schema:e.schema, domain:e.domain}))
	} else {
	const keys = e.violating?.tag === "Confirmed" ? e.violating.rows.map((row) => normalizeKey(row.key)) : []
	console.log(JSON.stringify({ ok: false, tag: e._tag, constraint: e.constraint ?? null, keys }))
	}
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
	"filtered-and-sum-arm-insert-append-replay",
	"filtered-and-sum-arm-delete-subtracts-cleanly",
	"sum-arm-max-fold-tracks-arm-maximum",
	"commit-time-tuple-law-over-filtered-fold",
	"unrelated-member-update-allowed-and-max-fold-col-update-refused",
	"valued-and-filtered-member-update-maintains-folds"
] as const

type FoldScenario = (typeof scenarioNames)[number]

const scenarioBox = finite<FoldScenario>((source) => source.draw(element(scenarioNames)))

export const filteredAndSumArmFoldsOnPg19 = property.exhaust(scenarioBox, {
	needs: { db: Database.fresh(empty), checkout: Checkout.dir },
	situations: [...scenarioNames] satisfies ReadonlyArray<Reached<FoldScenario>>,
	check:
		({ db, checkout }, c: Case<FoldScenario>) =>
		(scenario) =>
			Effect.scoped(
				Effect.gen(function* () {
					c.note(scenario)
					const checkoutRoot = yield* checkout
					const { member, name: database } = yield* db
					const fs = yield* FileSystem.FileSystem
					const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-filtered-fold-" })
					yield* Effect.addFinalizer(() => Effect.ignore(dropRoles(member, database, root)))
					yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
					yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)

					const isMax = scenario === "sum-arm-max-fold-tracks-arm-maximum"
					const includeFoldUpdate = scenario === "valued-and-filtered-member-update-maintains-folds"
					if (includeFoldUpdate) {
						yield* rows(
							member,
							database,
							`ALTER DATABASE "${database}" SET session_preload_libraries = 'pg_plan_advice'`
						)
						yield* fs.writeFileString(
							`${dir}/grizzle.config.ts`,
							Str.replace('planAdvice: "off"', 'planAdvice: "on"')(configText)
						)
					}
					yield* fs.writeFileString(
						`${dir}/fold.schema.ts`,
						foldSchema({
							includeMaxFold: isMax,
							includeDeleteProgram: !isMax,
							includeFoldUpdate,
							includeTierOnlyUpdate: false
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
						case "filtered-and-sum-arm-insert-append-replay": {
							const seed = yield* call({
								op: "saveOwnersAndEntries",
								owners: [{ ownerId: 1, budget: 20 }],
								entries: [
									{
										ownerId: 1,
										entryId: 1,
										tier: 1,
										note: "a",
										allocation: { tag: "fixed", perForm: 4 }
									},
									{
										ownerId: 1,
										entryId: 2,
										tier: 1,
										note: "b",
										allocation: { tag: "rotating", weight: 30 }
									},
									{
										ownerId: 1,
										entryId: 3,
										tier: 2,
										note: "c",
										allocation: { tag: "rotating", weight: 70 }
									},
									{ ownerId: 1, entryId: 4, tier: 3, note: "d", allocation: { tag: "adaptive" } }
								]
							})
							assert.ok(Str.includes('"ok":true')(seed), `seed commits: ${seed}`)

							const afterSeed = yield* rows(
								member,
								database,
								`SELECT "totalCount", "fixedCount", "fixedPerFormTotal", "highTierRotatingWeight", "computedScoreTotal" FROM "FoldLab"."Owner" WHERE "ownerId" = 1`
							)
							assert.deepEqual(afterSeed, ["4|1|4|70|109"])

							const replay = yield* call({
								op: "addEntries",
								entries: [
									{
										ownerId: 1,
										entryId: 1,
										tier: 1,
										note: "a",
										allocation: { tag: "fixed", perForm: 4 }
									},
									{
										ownerId: 1,
										entryId: 5,
										tier: 2,
										note: "e",
										allocation: { tag: "fixed", perForm: 6 }
									}
								]
							})
							assert.ok(Str.includes('"ok":true')(replay), `replay+append commits: ${replay}`)

							const refused = yield* call({
								op: "addEntries",
								entries: [
									{
										ownerId: 1,
										entryId: 6,
										tier: 1,
										note: "invalid allocation",
										allocation: { tag: "fixed", perForm: -1 }
									}
								]
							})
							assert.ok(
								Str.includes('{"tag":"DomainRefused","schema":"FoldLab","domain":"Allocation"}')(
									refused
								),
								refused
							)

							const afterReplay = yield* rows(
								member,
								database,
								`SELECT "totalCount", "fixedCount", "fixedPerFormTotal", "highTierRotatingWeight", "computedScoreTotal" FROM "FoldLab"."Owner" WHERE "ownerId" = 1`
							)
							assert.deepEqual(afterReplay, ["5|2|10|70|115"])
							return
						}
						case "filtered-and-sum-arm-delete-subtracts-cleanly": {
							const seed = yield* call({
								op: "saveOwnersAndEntries",
								owners: [{ ownerId: 2, budget: 20 }],
								entries: [
									{
										ownerId: 2,
										entryId: 1,
										tier: 1,
										note: "a",
										allocation: { tag: "fixed", perForm: 4 }
									},
									{
										ownerId: 2,
										entryId: 2,
										tier: 2,
										note: "b",
										allocation: { tag: "fixed", perForm: 7 }
									},
									{
										ownerId: 2,
										entryId: 3,
										tier: 2,
										note: "c",
										allocation: { tag: "rotating", weight: 40 }
									},
									{
										ownerId: 2,
										entryId: 4,
										tier: 1,
										note: "d",
										allocation: { tag: "rotating", weight: 25 }
									}
								]
							})
							assert.ok(Str.includes('"ok":true')(seed))

							const delRotAndFixed = yield* call({
								op: "removeEntries",
								entries: [
									{ ownerId: 2, entryId: 2 },
									{ ownerId: 2, entryId: 3 }
								]
							})
							assert.ok(
								Str.includes('"ok":true')(delRotAndFixed),
								`delete commits: ${delRotAndFixed}`
							)

							const afterDel = yield* rows(
								member,
								database,
								`SELECT "totalCount", "fixedCount", "fixedPerFormTotal", "highTierRotatingWeight", "computedScoreTotal" FROM "FoldLab"."Owner" WHERE "ownerId" = 2`
							)
							assert.deepEqual(afterDel, ["2|1|4|0|29"])

							const badLastFixed = yield* call({
								op: "removeEntries",
								entries: [{ ownerId: 2, entryId: 1 }]
							})
							assert.ok(
								Str.includes("constraint FoldLab.FixedWithinBudget")(badLastFixed) &&
									Str.includes('"ownerId":2')(badLastFixed),
								`deleting last fixed entry refused at COMMIT: ${badLastFixed}`
							)
							return
						}
						case "sum-arm-max-fold-tracks-arm-maximum": {
							const seed = yield* call({
								op: "saveOwnersAndEntries",
								owners: [{ ownerId: 3, budget: 50 }],
								entries: [
									{
										ownerId: 3,
										entryId: 1,
										tier: 1,
										note: "a",
										allocation: { tag: "fixed", perForm: 3 }
									},
									{
										ownerId: 3,
										entryId: 2,
										tier: 2,
										note: "b",
										allocation: { tag: "rotating", weight: 99 }
									}
								]
							})
							assert.ok(Str.includes('"ok":true')(seed))
							assert.deepEqual(
								yield* rows(
									member,
									database,
									`SELECT "fixedCount", "fixedPerFormTotal", "maxFixedPerForm" FROM "FoldLab"."Owner" WHERE "ownerId" = 3`
								),
								["1|3|3"]
							)

							const appendBigger = yield* call({
								op: "addEntries",
								entries: [
									{
										ownerId: 3,
										entryId: 3,
										tier: 1,
										note: "c",
										allocation: { tag: "fixed", perForm: 9 }
									},
									{
										ownerId: 3,
										entryId: 4,
										tier: 1,
										note: "d",
										allocation: { tag: "fixed", perForm: 5 }
									}
								]
							})
							assert.ok(Str.includes('"ok":true')(appendBigger))
							assert.deepEqual(
								yield* rows(
									member,
									database,
									`SELECT "fixedCount", "fixedPerFormTotal", "maxFixedPerForm" FROM "FoldLab"."Owner" WHERE "ownerId" = 3`
								),
								["3|17|9"]
							)
							return
						}
						case "commit-time-tuple-law-over-filtered-fold": {
							const noFixed = yield* call({
								op: "saveOwnersAndEntries",
								owners: [{ ownerId: 4, budget: 10 }],
								entries: [
									{
										ownerId: 4,
										entryId: 1,
										tier: 2,
										note: "r",
										allocation: { tag: "rotating", weight: 50 }
									}
								]
							})
							assert.ok(
								Str.includes("constraint FoldLab.FixedWithinBudget")(noFixed) &&
									Str.includes('"ownerId":4')(noFixed),
								`zero fixed entries refused by FixedWithinBudget: ${noFixed}`
							)

							const overBudget = yield* call({
								op: "saveOwnersAndEntries",
								owners: [{ ownerId: 4, budget: 10 }],
								entries: [
									{
										ownerId: 4,
										entryId: 1,
										tier: 1,
										note: "a",
										allocation: { tag: "fixed", perForm: 6 }
									},
									{
										ownerId: 4,
										entryId: 2,
										tier: 1,
										note: "b",
										allocation: { tag: "fixed", perForm: 5 }
									}
								]
							})
							assert.ok(
								Str.includes("constraint FoldLab.FixedWithinBudget")(overBudget) &&
									Str.includes('"ownerId":4')(overBudget),
								`fixed sum exceeding budget refused at COMMIT: ${overBudget}`
							)
							assert.deepEqual(
								yield* rows(member, database, `SELECT "ownerId" FROM "FoldLab"."Owner"`),
								[]
							)
							return
						}
						case "unrelated-member-update-allowed-and-max-fold-col-update-refused": {
							const seed = yield* call({
								op: "saveOwnersAndEntries",
								owners: [{ ownerId: 5, budget: 10 }],
								entries: [
									{
										ownerId: 5,
										entryId: 1,
										tier: 2,
										note: "v1",
										allocation: { tag: "fixed", perForm: 4 }
									}
								]
							})
							assert.ok(Str.includes('"ok":true')(seed))

							const okNote = yield* call({
								op: "editEntryNote",
								updates: [{ ownerId: 5, entryId: 1, note: "v2" }]
							})
							assert.ok(
								Str.includes('"ok":true')(okNote),
								`unrelated note update commits: ${okNote}`
							)
							assert.deepEqual(
								yield* rows(
									member,
									database,
									`SELECT note FROM "FoldLab"."Entry" WHERE "ownerId" = 5 AND "entryId" = 1`
								),
								["v2"]
							)

							const dirMixed = yield* fs.makeTempDirectoryScoped({
								prefix: "grizzle-filtered-fold-mixed-"
							})
							yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dirMixed}/node_modules`)
							yield* fs.writeFileString(`${dirMixed}/grizzle.config.ts`, configText)
							yield* fs.writeFileString(
								`${dirMixed}/fold.schema.ts`,
								foldSchema({
									includeMaxFold: true,
									includeDeleteProgram: false,
									includeFoldUpdate: false,
									includeTierOnlyUpdate: true
								})
							)
							const okMixed = yield* grizzle(
								checkoutRoot,
								dirMixed,
								["generate", "grizzle.config.ts"],
								member,
								database,
								asSuperuser
							)
							assert.equal(
								okMixed.status,
								0,
								`updating tier-only beside Monoid.max fold on allocation must compile: ${Arr.join(okMixed.lines, "\n")}`
							)

							const dirBad = yield* fs.makeTempDirectoryScoped({
								prefix: "grizzle-filtered-fold-bad-"
							})
							yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dirBad}/node_modules`)
							yield* fs.writeFileString(`${dirBad}/grizzle.config.ts`, configText)
							yield* fs.writeFileString(
								`${dirBad}/fold.schema.ts`,
								foldSchema({
									includeMaxFold: true,
									includeDeleteProgram: false,
									includeFoldUpdate: true,
									includeTierOnlyUpdate: false
								})
							)
							const refused = yield* grizzle(
								checkoutRoot,
								dirBad,
								["check", "grizzle.config.ts"],
								member,
								database,
								asSuperuser
							)
							assert.ok(
								refused.status !== 0,
								"updating Monoid.max fold-read column must be refused at compile time"
							)
							assert.ok(
								Str.includes("GZ0090")(Arr.join(refused.lines, "\n")),
								`expected GZ0090 ChangingValuedFoldMember: ${Arr.join(refused.lines, "\n")}`
							)
							return
						}
						case "valued-and-filtered-member-update-maintains-folds": {
							const seed = yield* call({
								op: "saveOwnersAndEntries",
								owners: [{ ownerId: 6, budget: 20 }],
								entries: [
									{
										ownerId: 6,
										entryId: 1,
										tier: 1,
										note: "a",
										allocation: { tag: "fixed", perForm: 4 }
									},
									{
										ownerId: 6,
										entryId: 2,
										tier: 1,
										note: "b",
										allocation: { tag: "rotating", weight: 10 }
									},
									{
										ownerId: 6,
										entryId: 3,
										tier: 2,
										note: "c",
										allocation: { tag: "adaptive" }
									}
								]
							})
							assert.ok(Str.includes('"ok":true')(seed), `seed commits: ${seed}`)
							assert.deepEqual(
								yield* rows(
									member,
									database,
									`SELECT "totalCount", "fixedCount", "fixedPerFormTotal", "highTierRotatingWeight", "computedScoreTotal" FROM "FoldLab"."Owner" WHERE "ownerId" = 6`
								),
								["3|1|4|0|19"]
							)

							const batchUp = yield* call({
								as: "updaterOnly",
								op: "editEntryTier",
								entries: [
									{
										ownerId: 6,
										entryId: 1,
										tier: 1,
										note: "a2",
										allocation: { tag: "fixed", perForm: 9 }
									},
									{
										ownerId: 6,
										entryId: 2,
										tier: 2,
										note: "b2",
										allocation: { tag: "rotating", weight: 10 }
									},
									{
										ownerId: 6,
										entryId: 3,
										tier: 2,
										note: "c2",
										allocation: { tag: "fixed", perForm: 6 }
									}
								]
							})
							assert.ok(Str.includes('"ok":true')(batchUp), `batch fold update commits: ${batchUp}`)
							assert.deepEqual(
								yield* rows(
									member,
									database,
									`SELECT "totalCount", "fixedCount", "fixedPerFormTotal", "highTierRotatingWeight", "computedScoreTotal" FROM "FoldLab"."Owner" WHERE "ownerId" = 6`
								),
								["3|2|15|10|25"]
							)

							const batchDown = yield* call({
								as: "updaterOnly",
								op: "editEntryTier",
								entries: [
									{
										ownerId: 6,
										entryId: 1,
										tier: 1,
										note: "a3",
										allocation: { tag: "adaptive" }
									},
									{
										ownerId: 6,
										entryId: 2,
										tier: 1,
										note: "b3",
										allocation: { tag: "rotating", weight: 12 }
									}
								]
							})
							assert.ok(
								Str.includes('"ok":true')(batchDown),
								`negative-delta fold update commits: ${batchDown}`
							)
							assert.deepEqual(
								yield* rows(
									member,
									database,
									`SELECT "totalCount", "fixedCount", "fixedPerFormTotal", "highTierRotatingWeight", "computedScoreTotal" FROM "FoldLab"."Owner" WHERE "ownerId" = 6`
								),
								["3|1|6|0|23"]
							)

							const overBudget = yield* call({
								as: "updaterOnly",
								op: "editEntryTier",
								entries: [
									{
										ownerId: 6,
										entryId: 3,
										tier: 2,
										note: "over",
										allocation: { tag: "fixed", perForm: 25 }
									}
								]
							})
							assert.ok(
								Str.includes("constraint FoldLab.FixedWithinBudget")(overBudget) &&
									Str.includes('"ownerId":6')(overBudget),
								`over-budget fold update refused at COMMIT: ${overBudget}`
							)
							const zeroFixed = yield* call({
								as: "updaterOnly",
								op: "editEntryTier",
								entries: [
									{
										ownerId: 6,
										entryId: 3,
										tier: 2,
										note: "none",
										allocation: { tag: "adaptive" }
									}
								]
							})
							assert.ok(
								Str.includes("constraint FoldLab.FixedWithinBudget")(zeroFixed) &&
									Str.includes('"ownerId":6')(zeroFixed),
								`zero-fixed fold update refused at COMMIT: ${zeroFixed}`
							)
							const unheld = yield* call({
								as: "updaterOnly",
								op: "editEntryTier",
								entries: [
									{
										ownerId: 6,
										entryId: 3,
										tier: 2,
										note: "ok",
										allocation: { tag: "fixed", perForm: 10 }
									},
									{
										ownerId: 6,
										entryId: 999,
										tier: 2,
										note: "missing",
										allocation: { tag: "fixed", perForm: 1 }
									}
								]
							})
							assert.ok(Str.includes('"ok":false')(unheld), `unheld key refused: ${unheld}`)
							assert.deepEqual(
								yield* rows(
									member,
									database,
									`SELECT "totalCount", "fixedCount", "fixedPerFormTotal", "highTierRotatingWeight", "computedScoreTotal" FROM "FoldLab"."Owner" WHERE "ownerId" = 6`
								),
								["3|1|6|0|23"]
							)

							const seedWide = yield* call({
								op: "saveOwnersAndEntries",
								owners: [{ ownerId: 7, budget: 20 }],
								entries: [
									{
										ownerId: 7,
										entryId: 1,
										tier: 1,
										note: "f",
										allocation: { tag: "fixed", perForm: 1 }
									},
									{
										ownerId: 7,
										entryId: 2,
										tier: 2,
										note: "neg",
										allocation: { tag: "rotating", weight: -500_000_000 }
									},
									{
										ownerId: 7,
										entryId: 3,
										tier: 2,
										note: "p1",
										allocation: { tag: "rotating", weight: 1_500_000_000 }
									},
									{
										ownerId: 7,
										entryId: 4,
										tier: 2,
										note: "p2",
										allocation: { tag: "rotating", weight: 1_000_000_000 }
									}
								]
							})
							assert.ok(Str.includes('"ok":true')(seedWide), `wide seed commits: ${seedWide}`)
							assert.deepEqual(
								yield* rows(
									member,
									database,
									`SELECT "totalCount", "fixedCount", "fixedPerFormTotal", "highTierRotatingWeight", "computedScoreTotal" FROM "FoldLab"."Owner" WHERE "ownerId" = 7`
								),
								["4|1|1|2000000000|2000000001"]
							)
							const wideUpd = yield* call({
								as: "updaterOnly",
								op: "editEntryTier",
								entries: [
									{
										ownerId: 7,
										entryId: 2,
										tier: 2,
										note: "neg2",
										allocation: { tag: "rotating", weight: -400_000_000 }
									}
								]
							})
							assert.ok(
								Str.includes('"ok":true')(wideUpd),
								`wide net-delta update avoids intermediate int4 overflow: ${wideUpd}`
							)
							assert.deepEqual(
								yield* rows(
									member,
									database,
									`SELECT "totalCount", "fixedCount", "fixedPerFormTotal", "highTierRotatingWeight", "computedScoreTotal" FROM "FoldLab"."Owner" WHERE "ownerId" = 7`
								),
								["4|1|1|2100000000|2100000001"]
							)

							const multiOwner = yield* call({
								as: "updaterOnly",
								op: "editEntryTier",
								entries: [
									{
										ownerId: 7,
										entryId: 1,
										tier: 1,
										note: "f2",
										allocation: { tag: "fixed", perForm: 4 }
									},
									{
										ownerId: 6,
										entryId: 3,
										tier: 2,
										note: "c3",
										allocation: { tag: "fixed", perForm: 8 }
									}
								]
							})
							assert.ok(
								Str.includes('"ok":true')(multiOwner),
								`multi-owner batch fold update commits: ${multiOwner}`
							)
							assert.deepEqual(
								yield* rows(
									member,
									database,
									`SELECT "ownerId", "totalCount", "fixedCount", "fixedPerFormTotal", "highTierRotatingWeight", "computedScoreTotal" FROM "FoldLab"."Owner" WHERE "ownerId" IN (6, 7) ORDER BY "ownerId"`
								),
								["6|3|1|8|0|25", "7|4|1|4|2100000000|2100000004"]
							)
							return
						}
					}
				})
			),
	oracle: {
		kind: "specification",
		name: "Filtered g.fold (g.select(family, pred)) and sum-arm g.fold (Sum.field) enforced across insert, append, replay, delete, update delta maintenance, max, computed columns, commit-time tuple laws, and least-privilege member update safety on PostgreSQL 19"
	},
	box: "(scenario: 6 PG19 filtered & sum-arm fold scenarios)",
	kept: [],
	kills: []
})
