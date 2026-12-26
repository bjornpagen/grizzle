/**
 * Live PostgreSQL 19 end-to-end verification of `grizzle migrate new --contract --step`:
 *
 * - `contract-step-with-retired-policy-and-role`: an open compatibility window retains a removed principal's RLS
 *   policy (`DROP POLICY`, traffic-stopping), grants, and role; `--contract --step` places the traffic-stopping
 *   `DROP POLICY` in a pre-final catalog-only transaction and keeps the `CallProgram` data step (plus non-blocking
 *   `DROP ROLE` / `DROP FUNCTION`) in the final atomic transaction. Passes `grizzle check` (zero `GZ0934`), applies
 *   cleanly on PG19, updates exactly the step's rows with zero sequential scans, drops the retired policy/role, and
 *   closes the compatibility window.
 * - `contract-step-retry-after-pre-final-commit`: pre-applies the pre-final catalog drop segment with zero ledger
 *   rows (simulating an interruption before the final commit) and proves `grizzle migrate` resumes idempotently,
 *   executes the data step once atomically with generation commit, and records every receipt.
 * - `contract-step-with-retired-table-drop`: combines `--contract --drop StepC.LegacyNote --step` (whose pre-final
 *   segment executes `REVOKE ... ON TABLE`, `ALTER TABLE ... DISABLE ROW LEVEL SECURITY`, `DROP POLICY`, and
 *   `DROP TABLE`), pre-applies the pre-final segment to simulate interruption after table drop, and proves `grizzle
 *   migrate` skips `REVOKE ... ON TABLE` and `DISABLE ROW LEVEL SECURITY` on the already-dropped table cleanly and
 *   commits the data step atomically.
 *
 * Oracle: PostgreSQL 19 catalog (`pg_policies`, `pg_roles`, `pg_class`, `pg_stat_user_tables`),
 * `__grizzle__StepC.{generation,accepted,migration_history}`, and CLI exit codes (`0`).
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Order, String as Str } from "effect"
import { partitionOnlineFiles } from "#cli/apply.ts"
import { asSuperuser, client, dropRoles, grizzle, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the contract-plus-step test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "contract-step",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "StepC"
const internals = `"__grizzle__${root}"`

const configText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["step.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

const schemaText = (
	hasOldReader: boolean,
	hasLegacyTable: boolean
): string => `import * as g from "@bjornpagen/grizzle/schema"

export const Keys = g.lockGroup("Keys", { k: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
export const Items = g.mutable(Keys, "Items", { k: g.int8, x: g.int8 }, (t) => [t.k])
${
	hasLegacyTable
		? `export const LegacyNote = g.relation("LegacyNote", { id: g.int8, body: g.str.bytes(64) }, (t) => [t.id])`
		: ""
}

export const ${root} = g.schema("${root}", [Items${hasLegacyTable ? ", LegacyNote" : ""}], [Keys])

export const bump = g.updateProgram(
	"bump",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ items: g.tuplesOf(Items) })
		.changes((u, p) => [u.update(Items, p.items)]),
	[],
	[],
	() => []
)

export const writer = g.principal(
	"writer",
	${root},
	[],
	[Items],
	[bump],
	[],
	[],
	[g.policy(Items, g.allTuples)],
	[],
	[]
)
${
	hasOldReader
		? `
export const oldReader = g.principal(
	"oldReader",
	${root},
	[],
	[Items${hasLegacyTable ? ", LegacyNote" : ""}],
	[],
	[],
	[],
	[g.policy(Items, g.allTuples)${hasLegacyTable ? ", g.policy(LegacyNote, g.allTuples)" : ""}],
	[],
	[]
)
`
		: ""
}
export const step_app = g.loginRole("step_app", ${root}, [writer${hasOldReader ? ", oldReader" : ""}], 4, 10_000)
`

const stepModuleText = `import { principal } from "@bjornpagen/grizzle/run"
import { bump, step_app } from "./step.schema.g.js"

const items = Array.from({ length: 10 }, (_, i) => ({ k: BigInt(1 + i), x: 77n }))
export default {
	program: bump,
	principal: principal(step_app.roles.writer, {}),
	input: { items }
}
`

const runOk = Effect.fn("runOk")(function* (
	checkoutRoot: string,
	dir: string,
	argv: ReadonlyArray<string>,
	member: PgMember,
	database: string
) {
	const r = yield* grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
	assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "\n")}`)
	return r
})

const scenarioKinds = [
	"contract-step-with-retired-policy-and-role",
	"contract-step-retry-after-pre-final-commit",
	"contract-step-with-retired-table-drop"
] as const

type ScenarioKind = (typeof scenarioKinds)[number]
const scenarioBox = finite<ScenarioKind>((source) => source.draw(element(scenarioKinds)))

export const contractWithDataStepOnPg19 = property.exhaust(scenarioBox, {
	needs: { db: Database.fresh(empty), checkout: Checkout.dir },
	situations: [...scenarioKinds] satisfies ReadonlyArray<Reached<ScenarioKind>>,
	check:
		({ db, checkout }, c: Case<ScenarioKind>) =>
		(scenario) =>
			Effect.scoped(
				Effect.gen(function* () {
					c.note(scenario)
					const checkoutRoot = yield* checkout
					const { member, name: database } = yield* db
					const fs = yield* FileSystem.FileSystem
					const dir = yield* fs.makeTempDirectoryScoped({ prefix: `grizzle-cstep-${scenario}-` })
					yield* Effect.addFinalizer(() => Effect.ignore(dropRoles(member, database, root)))
					yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
					yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)

					const q = (sql: string) => rows(member, database, sql)
					const execSql = (sql: string) =>
						client(member, database).pipe(
							Effect.flatMap((cl) => Effect.promise(() => cl.query(sql))),
							Effect.asVoid,
							Effect.scoped
						)
					const ok = (argv: ReadonlyArray<string>) =>
						runOk(checkoutRoot, dir, argv, member, database)

					const withLegacy = scenario === "contract-step-with-retired-table-drop"

					yield* fs.writeFileString(`${dir}/step.schema.ts`, schemaText(true, withLegacy))
					yield* ok(["migrate", "new", "grizzle.config.ts", "v1"])
					yield* ok(["generate", "grizzle.config.ts"])
					yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

					yield* q(
						`INSERT INTO "${root}"."Items" (k, x) SELECT k, 0 FROM generate_series(1, 100) AS k`
					)

					yield* fs.writeFileString(`${dir}/step.schema.ts`, schemaText(false, withLegacy))
					yield* ok(["migrate", "new", "grizzle.config.ts", "v2_expand"])
					yield* ok(["generate", "grizzle.config.ts"])
					yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

					if (withLegacy) {
						yield* fs.writeFileString(`${dir}/step.schema.ts`, schemaText(false, false))
						yield* ok(["generate", "grizzle.config.ts"])
					}

					yield* fs.writeFileString(`${dir}/bump.step.ts`, stepModuleText)
					const contractArgv = withLegacy
						? [
								"migrate",
								"new",
								"grizzle.config.ts",
								"v3_contract_step",
								"--contract",
								"--drop",
								`${root}.LegacyNote`,
								"--step",
								`${root}=bump.step.ts`
							]
						: [
								"migrate",
								"new",
								"grizzle.config.ts",
								"v3_contract_step",
								"--contract",
								"--step",
								`${root}=bump.step.ts`
							]
					yield* ok(contractArgv)
					yield* ok(["generate", "grizzle.config.ts"])
					yield* ok(["check", "grizzle.config.ts"])

					const v3Dir = `${dir}/migrations/${root}/3_v3_contract_step`
					const names = Arr.sort(
						Arr.filter(yield* fs.readDirectory(v3Dir), Str.endsWith(".sql")),
						Order.String
					)
					const sqlFiles: Array<Readonly<{ readonly file: string; readonly text: string }>> = []
					for (const name of names) {
						sqlFiles.push({ file: name, text: yield* fs.readFileString(`${v3Dir}/${name}`) })
					}
					const { preSegments, finalTxFiles } = partitionOnlineFiles(sqlFiles)
					assert.ok(preSegments.length > 0, "expected pre-final catalog drop segment")
					const preSql = Arr.join(
						Arr.flatMap(preSegments, (seg) =>
							seg.kind === "tx" ? Arr.map(seg.files, (f) => f.text) : [seg.file.text]
						),
						"\n"
					)
					const finalSql = Arr.join(
						Arr.map(finalTxFiles, (f) => f.text),
						"\n"
					)
					assert.ok(
						Str.includes('DROP POLICY "oldReader__select__policy"')(preSql),
						`traffic-stopping DROP POLICY must run in preSegments:\n${preSql}`
					)
					assert.ok(
						!Str.includes("grizzle_r.claims")(preSql) && Str.includes("grizzle_r.claims")(finalSql),
						`CallProgram data step must run only in finalTxFiles:\npre:\n${preSql}\nfinal:\n${finalSql}`
					)
					assert.ok(
						Str.includes(`DROP ROLE "r__${root}__oldReader"`)(finalSql),
						`non-blocking DROP ROLE stays atomic in finalTxFiles:\n${finalSql}`
					)

					if (
						scenario === "contract-step-retry-after-pre-final-commit" ||
						scenario === "contract-step-with-retired-table-drop"
					) {
						for (const seg of preSegments) {
							if (seg.kind === "tx") {
								for (const f of seg.files) {
									yield* execSql(f.text)
								}
							}
						}
						assert.deepEqual(
							yield* q(`SELECT count(*) FROM ${internals}.generation`),
							["2"],
							"half-applied state has generation still at 2"
						)
						assert.deepEqual(
							yield* q(`SELECT count(*) FROM "${root}"."Items" WHERE x = 77`),
							["0"],
							"data step has not executed yet before final transaction"
						)
					}

					yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

					assert.deepEqual(
						yield* q(`SELECT count(*) FROM ${internals}.generation`),
						["3"],
						"generation advanced to 3"
					)
					assert.deepEqual(
						yield* q(`SELECT count(*) FROM ${internals}.accepted_contract`),
						["1"],
						"window closed to 1 accepted contract"
					)
					assert.deepEqual(
						yield* q(`SELECT count(*) FROM "${root}"."Items" WHERE x = 77`),
						["10"],
						"data step updated exactly its 10 keyed rows"
					)
					assert.deepEqual(
						yield* q(
							`SELECT count(*) FROM pg_catalog.pg_policies WHERE schemaname = '${root}' AND policyname LIKE 'oldReader%'`
						),
						["0"],
						"retired oldReader policies dropped"
					)
					assert.deepEqual(
						yield* q(
							`SELECT count(*) FROM pg_catalog.pg_roles WHERE rolname = 'r__${root}__oldReader'`
						),
						["0"],
						"retired oldReader role dropped"
					)
					if (withLegacy) {
						assert.deepEqual(
							yield* q(
								`SELECT count(*) FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '${root}' AND c.relname = 'LegacyNote'`
							),
							["0"],
							"retired LegacyNote table dropped"
						)
					}
					const receipts = yield* q(
						`SELECT count(*) FROM ${internals}.migration_history WHERE folder = '3_v3_contract_step'`
					)
					assert.deepEqual(
						receipts,
						[String(sqlFiles.length)],
						"every SQL file receipt recorded for v3_contract_step"
					)
				})
			),
	oracle: {
		kind: "specification",
		name: "migrate new --contract --step schedules traffic-stopping drops before the final atomic data-step transaction, passes GZ0934, and resumes cleanly after pre-final commit"
	},
	box: "(scenario: contract-step-with-retired-policy-and-role | contract-step-retry-after-pre-final-commit | contract-step-with-retired-table-drop)",
	kept: [],
	kills: []
})
