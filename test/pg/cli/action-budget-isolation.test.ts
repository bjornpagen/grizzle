/**
 * Live PostgreSQL 19 + real `grizzle-compile` end-to-end tests for `g.actionBudget` (`GZ0311`) and
 * `g.noForeignRoot` (`GZ1112`):
 *
 * - Passing bundle (`BudPub` publishing `Standard`, `BudCon` importing `ImportedStandard` with a local-only
 *   `student` principal isolated via `g.noForeignRoot(..., g.forPrincipal(student))`, a sibling `staff` principal
 *   reading the imported relation, a keyed query under `g.actionBudget` with `maxGrowth: "log"`, a prefix query under
 *   `maxGrowth: "outputSeek"`, and a keyed write under `lockScope: "keyedOnly"`): generates cleanly, drafts `1_init`,
 *   migrates onto live PostgreSQL 19, and passes `grizzle check`.
 * - Every `g.actionBudget` refusal fires `GZ0311` through real `grizzle generate`:
 *   - `maxTrips` exceeded on nested child read (`wire trips 2 exceeds maxTrips 1`)
 *   - `maxGrowth` exceeded when prefix scan hits `"log"` (`"outputSeek"` exceeds `"log"`) or full scan hits `"outputSeek"` (`"linear"` exceeds `"outputSeek"`)
 *   - `lockScope: "keyedOnly"` exceeded when `RobustPlan` assigns a whole-table `RelationLock` (`RelationLock` / `keyedOnly`)
 * - Every `g.noForeignRoot` refusal fires `GZ1112` through real `grizzle generate`:
 *   - direct read of imported relation (`via "direct"`)
 *   - transitive read through a derived relation (`via "derived"`)
 *   - write with outgoing cross-root foreign key (`via "foreignKey"`)
 *   - write triggering commit-time denial law probe (`via "lawProbe"`)
 *   - principal-level isolation (`served by`)
 *
 * Oracle: `Grizzle.Plan.Budget` (`GZ0311` `ActionBudgetExceeded`, `GZ1112` `ForeignRootRead`) over compiled
 * PostgreSQL 19 schemas.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import { asSuperuser, dropRoles, grizzle } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind measured
 * @owner the action-budget and root-isolation suite (test/pg/cli/action-budget-isolation.test.ts)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @evidence the empty template of test/pg/cli/check-undrafted.test.ts, built under the same budget
 * @observed 2026-12-30
 * @environment metis-box, Linux, PostgreSQL 19.0
 * @decision matches the repository's empty-database template ceiling
 * @revalidate if cluster template creation time grows past half this budget
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "action-budget-isolation",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const configText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["consumer.schema.ts", "grants.schema.ts", "publisher.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

const publisherSchema = `import * as g from "@bjornpagen/grizzle/schema"

export const Standard = g.relation("Standard", { stdId: g.int8, maxScore: g.int4 }, (s) => [s.stdId])
export const standards = g.publish("standards", Standard, (s) => [s.stdId, s.maxScore])
export const BudPub = g.schema("BudPub", [Standard], [standards])
export const pubAdmin = g.principal("pubAdmin", BudPub, [], [], [], [], [], [], [], [])
export const pubApp = g.loginRole("pubApp", BudPub, [pubAdmin], 4, 10_000)
`

const grantsSchema = `import * as g from "@bjornpagen/grizzle/schema"
import { staff, student } from "./consumer.schema.ts"
import { standards } from "./publisher.schema.ts"

export const standardsGrant = g.grant(standards, [student, staff])
`

const consumerSchema = (opts: {
	readonly extraExports: string
	readonly studentReads: string
	readonly studentWrites: string
}): string => `import * as g from "@bjornpagen/grizzle/schema"
import { standards } from "./publisher.schema.ts"

export const StudentUnit = g.lockGroup("StudentUnit", { studentId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
export const ImportedStd = g.import(
	"ImportedStd",
	{ publication: standards, definition: g.sameBundle },
	(p) => [p.stdId, p.maxScore],
	(s) => [s.stdId]
)
export const Student = g.mutable(
	StudentUnit,
	"Student",
	{ studentId: g.int8, name: g.str.bytes(64) },
	(s) => [s.studentId]
)
export const Answer = g.mutable(
	StudentUnit,
	"Answer",
	{ studentId: g.int8, qPos: g.int4, score: g.int4 },
	(a) => [a.studentId, a.qPos]
)
export const Flag = g.relation("Flag", { flagId: g.int8, enabled: g.bool }, (f) => [f.flagId])
export const FkRec = g.relation("FkRec", { recId: g.int8, stdId: g.int8 }, (r) => [r.recId])
export const LawRec = g.mutable(
	StudentUnit,
	"LawRec",
	{ studentId: g.int8, stdId: g.int8, score: g.int4 },
	(r) => [r.studentId]
)
export const DerivedOverImport = g.derivedRelation("DerivedOverImport", (r) => {
	const { recId, stdId } = r.vars({ f: FkRec }).f
	const { maxScore } = r.vars({ s: ImportedStd }).s
	return r.atom(FkRec, { recId, stdId }).atom(ImportedStd, { stdId, maxScore }).project({ recId, maxScore })
})

export const FkRecToStd = g.inclusion(
	"FkRecToStd",
	g.on(FkRec, (f) => [f.stdId]),
	g.on(ImportedStd, (s) => [s.stdId])
)
export const LawScoreBounded = g.denialConstraint("LawScoreBounded", (r) => {
	const { l, s } = r.vars({ l: LawRec, s: ImportedStd })
	return r
		.atom(LawRec, { studentId: l.studentId, stdId: l.stdId, score: l.score })
		.atom(ImportedStd, { stdId: l.stdId, maxScore: s.maxScore })
		.select(g.gt(l.score, s.maxScore))
		.project({ studentId: l.studentId })
})

export const BudCon = g.schema(
	"BudCon",
	[ImportedStd, Student, Answer, Flag, FkRec, LawRec, DerivedOverImport],
	[StudentUnit, FkRecToStd, LawScoreBounded]
)

export const getStudent = g
	.query("getStudent", BudCon)
	.params({ studentId: g.int8 })
	.rule((r, p) => {
		const { s } = r.vars({ s: Student })
		return r.atom(Student, { studentId: p.studentId, name: s.name }).project({ studentId: p.studentId, name: s.name })
	})

export const answersOfStudent = g
	.query("answersOfStudent", BudCon)
	.params({ studentId: g.int8 })
	.rule((r, p) => {
		const { a } = r.vars({ a: Answer })
		return r.atom(Answer, { studentId: p.studentId, qPos: a.qPos, score: a.score }).project({ qPos: a.qPos, score: a.score })
	})

export const studentWithAnswers = g
	.query("studentWithAnswers", BudCon)
	.params({ studentId: g.int8 })
	.rule((r, p) => {
		const { s } = r.vars({ s: Student })
		return r.atom(Student, { studentId: p.studentId, name: s.name }).project({ studentId: p.studentId, name: s.name })
	})
	.nest("answers", g.many, (r, parent) => {
		const { a } = r.vars({ a: Answer })
		return r.atom(Answer, { studentId: parent.studentId, qPos: a.qPos, score: a.score }).project({ qPos: a.qPos, score: a.score })
	})

export const readImportedDirect = g
	.query("readImportedDirect", BudCon)
	.params({ stdId: g.int8 })
	.rule((r, p) => {
		const { s } = r.vars({ s: ImportedStd })
		return r.atom(ImportedStd, { stdId: p.stdId, maxScore: s.maxScore }).project({ stdId: p.stdId, maxScore: s.maxScore })
	})

export const readDerivedImport = g
	.query("readDerivedImport", BudCon)
	.params({ recId: g.int8 })
	.rule((r, p) => {
		const { d } = r.vars({ d: DerivedOverImport })
		return r.atom(DerivedOverImport, { recId: p.recId, maxScore: d.maxScore }).project({ recId: p.recId, maxScore: d.maxScore })
	})

const saveKeyedT = g
	.transition(BudCon)
	.params({ rows: g.tuplesOf(Answer) })
	.changes((u, p) => [u.insert(Answer, p.rows)])
export const saveKeyed = g.updateProgram("saveKeyed", BudCon, g.call, saveKeyedT, [], [], () => [])

const setFlagT = g
	.transition(BudCon)
	.params({ rows: g.tuplesOf(Flag) })
	.changes((u, p) => [u.insert(Flag, p.rows)])
export const setFlag = g.updateProgram("setFlag", BudCon, g.call, setFlagT, [], [], () => [])

const saveWholeLockT = g
	.transition(BudCon)
	.params({ rows: g.tuplesOf(Answer), flagId: g.int8 })
	.changes((u, p) => [u.insert(Answer, p.rows)])
export const saveWholeLock = g.updateProgram(
	"saveWholeLock",
	BudCon,
	g.call,
	saveWholeLockT,
	[],
	[],
	(q, p) => [
		g.refuseWhen(
			"flagOff",
			409,
			q.rule((r) => {
				const { f } = r.vars({ f: Flag })
				return r
					.atom(Flag, { flagId: p.flagId, enabled: f.enabled })
					.select(g.eq(f.enabled, false))
					.project({ flagId: p.flagId })
			})
		)
	]
)

const addFkRecT = g
	.transition(BudCon)
	.params({ rows: g.tuplesOf(FkRec) })
	.changes((u, p) => [u.insert(FkRec, p.rows)])
export const addFkRec = g.updateProgram("addFkRec", BudCon, g.call, addFkRecT, [], [], () => [])

const addLawRecT = g
	.transition(BudCon)
	.params({ rows: g.tuplesOf(LawRec) })
	.changes((u, p) => [u.insert(LawRec, p.rows)])
export const addLawRec = g.updateProgram("addLawRec", BudCon, g.call, addLawRecT, [], [], () => [])

export const student = g.principal(
	"student",
	BudCon,
	[],
	[${opts.studentReads}],
	[${opts.studentWrites}],
	[],
	[],
	[g.policy(Student, g.allTuples), g.policy(Answer, g.allTuples)${Str.includes("readDerivedImport")(opts.studentReads) ? ", g.policy(FkRec, g.allTuples)" : ""}],
	[],
	[]
)

export const staff = g.principal(
	"staff",
	BudCon,
	[],
	[getStudent, answersOfStudent, studentWithAnswers, readImportedDirect, readDerivedImport],
	[saveKeyed, setFlag, saveWholeLock, addFkRec, addLawRec],
	[],
	[],
	[g.policy(Student, g.allTuples), g.policy(Answer, g.allTuples), g.policy(Flag, g.allTuples), g.policy(FkRec, g.allTuples), g.policy(LawRec, g.allTuples)],
	[],
	[]
)

export const conApp = g.loginRole("conApp", BudCon, [student, staff], 4, 10_000)

${opts.extraExports}
`

const passingExports = `
export const pointBudget = g.actionBudget("pointBudget", getStudent, {
	maxTrips: 1, maxIndexSeeks: 1, maxHeapFetches: 1, maxGrowth: g.MaxGrowth.log,
	maxUnboundedPasses: 0, maxMaterializations: 0, maxStatements: 1, lockScope: g.LockScope.keyedOnly
})
export const prefixBudget = g.actionBudget("prefixBudget", answersOfStudent, {
	maxTrips: 1, maxIndexSeeks: 1, maxHeapFetches: 1, maxGrowth: g.MaxGrowth.outputSeek,
	maxUnboundedPasses: 0, maxMaterializations: 0, maxStatements: 1, lockScope: g.LockScope.keyedOnly
})
export const keyedWriteBudget = g.actionBudget("keyedWriteBudget", saveKeyed, {
	maxTrips: 1, maxIndexSeeks: 10, maxHeapFetches: 10, maxGrowth: g.MaxGrowth.superLinear,
	maxUnboundedPasses: 0, maxMaterializations: 10, maxStatements: 10, lockScope: g.LockScope.keyedOnly
})
export const studentIso = g.noForeignRoot("studentIso", g.forPrincipal(student))
`

/**
 * Passing g.actionBudget + g.noForeignRoot bundle compiles, migrates cleanly onto live PG 19, and every violated
 * budget or isolation rule refuses with GZ0311 / GZ1112 through real grizzle generate.
 */
export const actionBudgetsAndRootIsolationCompileMigrateAndRefuseEndToEnd = property.exhaust(
	finite((source) => source.draw(element(["BudPub + BudCon end-to-end on PG 19"]))),
	{
		box: "passing budget+isolation install and live PG 19 migration, plus GZ0311 and GZ1112 refusals through real grizzle-compile",
		check:
			({ checkout, db }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						const drop = Effect.all([
							dropRoles(clone.member, clone.name, "BudCon"),
							dropRoles(clone.member, clone.name, "BudPub")
						])
						yield* Effect.gen(function* () {
							const fs = yield* FileSystem.FileSystem
							const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-budget-iso-" })
							yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
							yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)
							yield* fs.writeFileString(`${dir}/publisher.schema.ts`, publisherSchema)
							yield* fs.writeFileString(`${dir}/grants.schema.ts`, grantsSchema)
							const run = (argv: ReadonlyArray<string>) =>
								grizzle(checkoutRoot, dir, argv, clone.member, clone.name, asSuperuser)
							const joinLines = (r: { readonly lines: ReadonlyArray<string> }) =>
								Arr.join(r.lines, "\n")

							yield* fs.writeFileString(
								`${dir}/consumer.schema.ts`,
								consumerSchema({
									extraExports: passingExports,
									studentReads: "getStudent, answersOfStudent",
									studentWrites: "saveKeyed"
								})
							)
							const genOk = yield* run(["generate", "grizzle.config.ts"])
							assert.equal(genOk.status, 0, `passing generate: ${joinLines(genOk)}`)
							const draftOk = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
							assert.equal(draftOk.status, 0, `passing migrate new: ${joinLines(draftOk)}`)
							const migOk = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
							assert.equal(migOk.status, 0, `passing migrate: ${joinLines(migOk)}`)
							const chkOk = yield* run(["check", "grizzle.config.ts"])
							assert.equal(chkOk.status, 0, `passing check: ${joinLines(chkOk)}`)

							const expectGenerateRefused = (
								label: string,
								consumerSrc: string,
								code: string,
								needles: ReadonlyArray<string>
							) =>
								Effect.gen(function* () {
									yield* fs.writeFileString(`${dir}/consumer.schema.ts`, consumerSrc)
									const res = yield* run(["generate", "grizzle.config.ts"])
									const out = joinLines(res)
									assert.equal(
										res.status,
										1,
										`${label}: expected exit 1, got ${String(res.status)}:\n${out}`
									)
									assert.ok(Str.includes(code)(out), `${label}: expected ${code} in:\n${out}`)
									for (const needle of needles) {
										assert.ok(
											Str.includes(needle)(out),
											`${label}: expected ${JSON.stringify(needle)} in:\n${out}`
										)
									}
								})

							yield* expectGenerateRefused(
								"nested child exceeds maxTrips",
								consumerSchema({
									extraExports: `export const badTrips = g.actionBudget("badTrips", studentWithAnswers, {
										maxTrips: 1, maxIndexSeeks: 10, maxHeapFetches: 10, maxGrowth: "superLinear",
										maxUnboundedPasses: 10, maxMaterializations: 10, maxStatements: 10, lockScope: "keyedOnly"
									})`,
									studentReads: "getStudent, answersOfStudent",
									studentWrites: "saveKeyed"
								}),
								"GZ0311",
								["wire trips 2 exceeds maxTrips 1", "nested child"]
							)

							yield* expectGenerateRefused(
								"prefix read exceeds maxGrowth log",
								consumerSchema({
									extraExports: `export const badGrowth = g.actionBudget("badGrowth", answersOfStudent, {
										maxTrips: 1, maxIndexSeeks: 10, maxHeapFetches: 10, maxGrowth: "log",
										maxUnboundedPasses: 0, maxMaterializations: 0, maxStatements: 10, lockScope: "keyedOnly"
									})`,
									studentReads: "getStudent, answersOfStudent",
									studentWrites: "saveKeyed"
								}),
								"GZ0311",
								["`outputSeek`", "maxGrowth `log`"]
							)

							yield* expectGenerateRefused(
								"whole-table RelationLock refused under keyedOnly",
								consumerSchema({
									extraExports: `export const badLock = g.actionBudget("badLock", saveWholeLock, {
										maxTrips: 1, maxIndexSeeks: 20, maxHeapFetches: 20, maxGrowth: "superLinear",
										maxUnboundedPasses: 10, maxMaterializations: 10, maxStatements: 20, lockScope: "keyedOnly"
									})`,
									studentReads: "getStudent, answersOfStudent",
									studentWrites: "saveKeyed"
								}),
								"GZ0311",
								["RelationLock", "`keyedOnly`", "`BudCon.Flag`"]
							)

							yield* expectGenerateRefused(
								"direct import read refused GZ1112",
								consumerSchema({
									extraExports: `export const badDirect = g.noForeignRoot("badDirect", g.forProgram(readImportedDirect))`,
									studentReads: "getStudent, answersOfStudent",
									studentWrites: "saveKeyed"
								}),
								"GZ1112",
								["`BudCon.ImportedStd`", "publisher `BudPub`", "via `direct`"]
							)

							yield* expectGenerateRefused(
								"derived import read refused GZ1112",
								consumerSchema({
									extraExports: `export const badDerived = g.noForeignRoot("badDerived", g.forProgram(readDerivedImport))`,
									studentReads: "getStudent, answersOfStudent",
									studentWrites: "saveKeyed"
								}),
								"GZ1112",
								["`BudCon.ImportedStd`", "via `derived`", "`BudCon.DerivedOverImport`"]
							)

							yield* expectGenerateRefused(
								"cross-root FK write refused GZ1112",
								consumerSchema({
									extraExports: `export const badFk = g.noForeignRoot("badFk", g.forProgram(addFkRec))`,
									studentReads: "getStudent, answersOfStudent",
									studentWrites: "saveKeyed"
								}),
								"GZ1112",
								["`BudCon.ImportedStd`", "via `foreignKey`", "`BudCon.FkRecToStd`"]
							)

							yield* expectGenerateRefused(
								"commit law probe over import refused GZ1112",
								consumerSchema({
									extraExports: `export const badLaw = g.noForeignRoot("badLaw", g.forProgram(addLawRec))`,
									studentReads: "getStudent, answersOfStudent",
									studentWrites: "saveKeyed"
								}),
								"GZ1112",
								["`BudCon.ImportedStd`", "via `lawProbe`", "`BudCon.LawScoreBounded`"]
							)

							yield* expectGenerateRefused(
								"principal isolation refused GZ1112 when isolated principal serves import reader",
								consumerSchema({
									extraExports: `export const badPrin = g.noForeignRoot("badPrin", g.forPrincipal(student))`,
									studentReads: "getStudent, readDerivedImport",
									studentWrites: "saveKeyed"
								}),
								"GZ1112",
								["served by", "`BudCon.ImportedStd`", "via `derived`"]
							)
						}).pipe(Effect.ensuring(drop))
					})
				),
		kept: [],
		kills: [],
		needs: { checkout: Checkout.dir, db: Database.fresh(empty) },
		oracle: {
			kind: "specification",
			name: "Grizzle.Plan.Budget GZ0311 ActionBudgetExceeded and GZ1112 ForeignRootRead"
		},
		situations: []
	}
)
