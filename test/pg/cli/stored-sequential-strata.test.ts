/**
 * Stored derived relation maintenance across sequential strata (`g.sequential`) on stock PostgreSQL 19:
 *
 * A write program's later stratum reads the state the strata before it left (`Logical.Write`), including any
 * stored derived relation whose base tables an earlier stratum wrote. When stratum `k` modifies a base table
 * of a stored derived relation `D` and stratum `j > k` reads `D` (directly, through a computed derived
 * relation, or through a stored dependent), `D`'s maintenance must run between stratum `k` and stratum `j`
 * — not only once after the final stratum.
 *
 * Oracle: direct logical evaluation of the stored derived relation `SittingTest` at every stratum boundary.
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
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the sequential-strata stored-maintenance test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "stored-sequential-strata",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "StrataMaint"

const configText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["strata-maint.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

const schemaText = `import * as g from "@bjornpagen/grizzle/schema"

const AssignNum = g.natural
const StageId = g.int8

const LearnerGroup = g.lockGroup("Learner", { child: g.int4 }, g.anyFirstInsert, g.keyed, g.kept)

export const AssignmentForm = g.mutable(
	LearnerGroup,
	"AssignmentForm",
	{ child: g.int4, number: AssignNum, test: g.int4 },
	(a) => [a.child, a.number]
)

export const SittingTest = g.derivedRelation("SittingTest", (r) => {
	const { child, number, test } = r.vars({ a: AssignmentForm }).a
	return r
		.atom(AssignmentForm, { child, number, test })
		.project({ child, number, stage: g.cast(StageId, number), test })
})

export const AuditLog = g.mutable(
	LearnerGroup,
	"AuditLog",
	{ child: g.int4, stage: StageId, tag: g.int4 },
	(l) => [l.child, l.stage, l.tag]
)

export const StrataMaint = g.schema(
	"StrataMaint",
	[AssignmentForm, SittingTest, AuditLog],
	[LearnerGroup]
)

export const readSittingTests = g
	.query("readSittingTests", StrataMaint)
	.scans(SittingTest)
	.rule((r) => {
		const { t } = r.vars({ t: SittingTest })
		return r
			.atom(SittingTest, { child: t.child, number: t.number, stage: t.stage, test: t.test })
			.project({ child: t.child, number: t.number, stage: t.stage, test: t.test })
	})
	.orderBy((h) => [g.asc(h.child), g.asc(h.stage)])

export const readSittingTestByStage = g
	.query("readSittingTestByStage", StrataMaint)
	.params({ stage: StageId })
	.rule((r, p) => {
		const { t } = r.vars({ t: SittingTest })
		return r
			.atom(SittingTest, { child: t.child, number: t.number, stage: p.stage, test: t.test })
			.project({ child: t.child, number: t.number, stage: p.stage, test: t.test })
	})

export const readAuditLogs = g
	.query("readAuditLogs", StrataMaint)
	.scans(AuditLog)
	.rule((r) => {
		const { l } = r.vars({ l: AuditLog })
		return r
			.atom(AuditLog, { child: l.child, stage: l.stage, tag: l.tag })
			.project({ child: l.child, stage: l.stage, tag: l.tag })
	})
	.orderBy((h) => [g.asc(h.child), g.asc(h.stage), g.asc(h.tag)])

/**
 * Three-stratum sequential write:
 * - Stratum 0 inserts (child, number1, test1) into AssignmentForm (stored SittingTest must refresh before Stratum 1).
 * - Stratum 1 reads stored SittingTest at stage1 to insert tag=1 into AuditLog, AND inserts (child, number2, test2)
 *   into AssignmentForm (stored SittingTest must refresh again before Stratum 2).
 * - Stratum 2 reads stored SittingTest at stage2 to insert tag=2 into AuditLog.
 */
export const addTwoAndLog = g.updateProgram(
	"addTwoAndLog",
	StrataMaint,
	g.call,
	g.sequential(
		g
			.transition(StrataMaint)
			.params({ child: g.int4, number1: AssignNum, test1: g.int4 })
			.changes((u, p) => [
				u.insert(AssignmentForm, (r) =>
					r.project({ child: p.child, number: p.number1, test: p.test1 })
				)
			]),
		g
			.transition(StrataMaint)
			.params({ child: g.int4, number1: AssignNum, number2: AssignNum, test2: g.int4 })
			.changes((u, p) => [
				u.insert(AuditLog, (r) => {
					const { test } = r.vars({ st: SittingTest }).st
					return r
						.atom(SittingTest, { child: p.child, stage: g.cast(StageId, p.number1), test })
						.project({ child: p.child, stage: g.cast(StageId, p.number1), tag: g.int4.of(1) })
				}),
				u.insert(AssignmentForm, (r) =>
					r.project({ child: p.child, number: p.number2, test: p.test2 })
				)
			]),
		g
			.transition(StrataMaint)
			.params({ child: g.int4, number2: AssignNum })
			.changes((u, p) => [
				u.insert(AuditLog, (r) => {
					const { test } = r.vars({ st: SittingTest }).st
					return r
						.atom(SittingTest, { child: p.child, stage: g.cast(StageId, p.number2), test })
						.project({ child: p.child, stage: g.cast(StageId, p.number2), tag: g.int4.of(2) })
				})
			])
	),
	[],
	[],
	() => []
)

/**
 * Two-stratum delete-then-antijoin write:
 * - Stratum 0 deletes (child, number) from AssignmentForm (stored SittingTest must refresh before Stratum 1).
 * - Stratum 1 verifies SittingTest no longer holds (child, stage) via antijoin and records tag=9 in AuditLog.
 */
export const dropAndLogAbsence = g.updateProgram(
	"dropAndLogAbsence",
	StrataMaint,
	g.call,
	g.sequential(
		g
			.transition(StrataMaint)
			.params({ child: g.int4, number: AssignNum })
			.changes((u, p) => [
				u.delete(AssignmentForm, (r) => r.project({ child: p.child, number: p.number }))
			]),
		g
			.transition(StrataMaint)
			.params({ child: g.int4, number: AssignNum })
			.changes((u, p) => [
				u.insert(AuditLog, (r) =>
					r
						.select(r.antijoin(SittingTest, { child: p.child, stage: g.cast(StageId, p.number) }))
						.project({ child: p.child, stage: g.cast(StageId, p.number), tag: g.int4.of(9) })
				)
			])
	),
	[],
	[],
	() => []
)

const allRels = [AssignmentForm, SittingTest, AuditLog] as const

export const strata_reader = g.principal(
	"strata_reader",
	StrataMaint,
	[],
	[...allRels, readSittingTests, readSittingTestByStage, readAuditLogs],
	[addTwoAndLog, dropAndLogAbsence],
	[],
	[],
	allRels.map((rel) => g.policy(rel, g.allTuples)),
	[],
	[]
)

export const strata_app = g.loginRole("strata_app", StrataMaint, [strata_reader], 4, 10_000)
`

const expected: Printed = {
	s1Forms: ["1:10:10:100", "1:20:20:200"],
	s1Logs: ["1:10:1", "1:20:2"],
	s2Forms: ["1:20:20:200"],
	s2Logs: ["1:10:1", "1:10:9", "1:20:2"]
}

const clientProgram = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./strata-maint.schema.g.js"`,
		`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(G.NodeDb.layer({ login: T.strata_app, deploymentId: "strata", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })))).then((r) => r, (e) => ({ _tag: "Defect", e: String(e) }))`,
		`const p = G.principal(T.strata_app.roles.strata_reader, {})`,
		`const must = (label, r) => { if (r._tag !== "Success") throw new Error(label + ": " + JSON.stringify(r)); return r.success }`,
		`const forms = async () => must("readSittingTests", await call(G.read(T.readSittingTests, {}, p))).map((x) => [x.child, x.number, x.stage, x.test].join(":")).sort()`,
		`const logs = async () => must("readAuditLogs", await call(G.read(T.readAuditLogs, {}, p))).map((x) => [x.child, x.stage, x.tag].join(":")).sort()`,
		`must("addTwoAndLog", await call(G.write(T.addTwoAndLog, { child: 1, number1: 10n, test1: 100, number2: 20n, test2: 200 }, p)))`,
		`const s1Forms = await forms()`,
		`const s1Logs = await logs()`,
		`must("dropAndLogAbsence", await call(G.write(T.dropAndLogAbsence, { child: 1, number: 10n }, p)))`,
		`const s2Forms = await forms()`,
		`const s2Logs = await logs()`,
		`console.log(JSON.stringify({ s1Forms, s1Logs, s2Forms, s2Logs }))`
	],
	"\n"
)

const sequence = (checkoutRoot: string, member: Parameters<typeof node>[3], database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-strata-maint-" })
			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)
			yield* fs.writeFileString(`${dir}/strata-maint.schema.ts`, schemaText)
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.deepEqual(
				[drafted.status, ...drafted.lines],
				[0, `migrations/${root}/1_init`],
				"migrate new drafts sequential-strata stored-relation schema"
			)
			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.deepEqual(
				[applied.status, ...applied.lines],
				[0, `migrations/${root}/1_init applied`],
				"migrate applies it"
			)
			const storedTables = yield* rows(
				member,
				database,
				`SELECT tablename FROM pg_tables WHERE schemaname = 'StrataMaint' AND tablename = 'SittingTest'`
			)
			assert.deepEqual(
				storedTables,
				["SittingTest"],
				"SittingTest is materialized as a stored table"
			)
			const answered = yield* node(dir, clientProgram, [], member, database, asSuperuser)
			assert.equal(answered.status, 0, `the client: ${Arr.join(answered.lines, "; ")}`)
			assert.deepEqual(
				printedJson(answered),
				jsonOf(expected),
				"later strata of g.sequential see freshly maintained stored derived rows after both inserts and deletes"
			)
		})
	)

/** Later strata in g.sequential read stored derived relations refreshed from earlier strata's writes on stock PG 19. */
export const sequentialStrataSeeFreshStoredDerivedRelations = property.exhaust(
	finite((source) =>
		source.draw(element(["3-stratum insert-read-insert-read + 2-stratum delete-antijoin"]))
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
						yield* sequence(checkoutRoot, clone.member, clone.name).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, root))
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "Logical.Write stratum semantics: a stratum's inputs and guards read the state left by earlier strata, including stored derived relations"
		},
		box: "3-stratum insert->read(stored)->insert->read(stored) and 2-stratum delete->antijoin(stored)",
		kept: [],
		kills: []
	}
)
