/** H14 variants cross by tag handle, with the payload belonging to exactly that arm. */
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, String as Str } from "effect"
import { installerPassword, makeInstaller } from "#test/pg/adopt/adopt.fixtures.ts"
import {
	copied,
	dropRoles,
	grizzle,
	migrateAcrossObservedContention,
	rows
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the cross-variant test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "cross-variant",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "Variants"
const installer = {
	kind: "installer",
	role: "VariantsInstaller",
	password: installerPassword
} as const

const snapshot = `{
 "format":"14:863d47e543f2048983e64ab0cca07d2a8c2cf4e02e1837d188605b9e3dffa98b",
 "levels":[{"name":"Variants","schema":"prior"}],
 "derived":{"tables":{"prior":{"entry":{"relation":"Entry"}}}},
 "rosters":{
 "RunOutcomeKind":[{"kind":"live","handle":"blocked"},{"kind":"hole"},{"kind":"live","handle":"crashed"},{"kind":"live","handle":"done"}],
 "RunStage":[{"kind":"hole"},{"kind":"live","handle":"send"},{"kind":"live","handle":"observe"}]
 }
}`

const crossing = (checkoutRoot: string, member: Parameters<typeof grizzle>[3], database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			yield* makeInstaller(member, database, installer.role)
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-variant-" })
			const fixture = `${checkoutRoot}/test/fixtures/cross-variant`
			for (const name of ["variants.schema.ts", "grizzle.config.ts"]) {
				yield* copied(`${fixture}/${name}`, `${dir}/${name}`)
			}
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			yield* fs.makeDirectory(`${dir}/prior`)
			yield* fs.writeFileString(`${dir}/prior/snapshot.json`, snapshot)
			const sql = (text: string) => rows(member, database, text)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, installer)
			const draft = () => run(["migrate", "cross", "grizzle.config.ts", root, "--from", "prior"])
			const apply = () => run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			const created = yield* run(["migrate", "new", "grizzle.config.ts", "initial"])
			assert.equal(created.status, 0, Arr.join(created.lines, "; "))
			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, Arr.join(generated.lines, "; "))
			const installed = yield* apply()
			assert.equal(installed.status, 0, Arr.join(installed.lines, "; "))
			for (const sqlText of [
				'CREATE ROLE "VariantsV1" NOLOGIN',
				'CREATE SCHEMA prior AUTHORIZATION "VariantsV1"',
				"CREATE TYPE prior.__run_outcome_row_ltgnxdjsw4 AS (tag smallint, __a0_reason_uyxehkqlzq text, __a2_stage_x6a5uotl72 smallint)",
				"CREATE DOMAIN prior.run_outcome AS prior.__run_outcome_row_ltgnxdjsw4",
				"CREATE TABLE prior.entry(id bigint PRIMARY KEY,outcome prior.run_outcome NOT NULL)",
				'ALTER TABLE prior.entry OWNER TO "VariantsV1"',
				`GRANT USAGE ON SCHEMA prior TO "${installer.role}"`,
				`GRANT SELECT ON ALL TABLES IN SCHEMA prior TO "${installer.role}"`
			]) {
				yield* sql(sqlText)
			}
			const change = (v: string) =>
				sql(
					`UPDATE prior.entry SET outcome = ROW(${v})::prior.__run_outcome_row_ltgnxdjsw4 WHERE id=1`
				)
			yield* sql(
				"ALTER TYPE prior.__run_outcome_row_ltgnxdjsw4 RENAME ATTRIBUTE __a2_stage_x6a5uotl72 TO __a2_stage_abcdefghij"
			)
			const unknown = yield* draft()
			assert.ok(
				unknown.status !== 0 && Arr.some(unknown.lines, (l) => Str.includes("GZ1205")(l)),
				Arr.join(unknown.lines, "; ")
			)
			yield* sql(
				"ALTER TYPE prior.__run_outcome_row_ltgnxdjsw4 RENAME ATTRIBUTE __a2_stage_abcdefghij TO __a2_stage_x6a5uotl72"
			)
			const ready = yield* draft()
			assert.equal(ready.status, 0, Arr.join(ready.lines, "; "))
			yield* sql(`INSERT INTO prior.entry VALUES
        (1,ROW(3::int2,NULL::text,NULL::int2)::prior.__run_outcome_row_ltgnxdjsw4),
        (2,ROW(0::int2,'literal, text',NULL::int2)::prior.__run_outcome_row_ltgnxdjsw4),
        (3,ROW(2::int2,NULL::text,2::int2)::prior.__run_outcome_row_ltgnxdjsw4)`)
			for (const bad of [
				"1::int2,NULL::text,NULL::int2",
				"3::int2,'inactive',NULL::int2",
				"0::int2,NULL::text,NULL::int2",
				"2::int2,NULL::text,0::int2"
			]) {
				yield* change(bad)
				const rejected = yield* apply()
				assert.ok(
					rejected.status !== 0 &&
						Arr.some(rejected.lines, (l) => Str.includes("invalid H14 variant")(l)),
					Arr.join(rejected.lines, "; ")
				)
				assert.deepEqual(yield* sql('SELECT id FROM "Variants"."Entry"'), [])
			}
			yield* change("3::int2,NULL::text,NULL::int2")
			/** Distinct phase 0 transactions seen waiting for the same relation lock. */
			const waits = new Set<string>()
			const moved = yield* migrateAcrossObservedContention(
				member,
				database,
				'LOCK TABLE "Variants"."Entry" IN SHARE UPDATE EXCLUSIVE MODE',
				(holder) =>
					Effect.map(
						Effect.promise(() =>
							holder.query<{ virtualtransaction: string }>(`SELECT virtualtransaction FROM pg_locks
					WHERE relation = '"Variants"."Entry"'::regclass
					AND database = (SELECT oid FROM pg_database WHERE datname=current_database())
					AND mode='ShareUpdateExclusiveLock' AND NOT granted`)
						),
						(xs) => {
							for (const row of xs.rows) {
								waits.add(row.virtualtransaction)
							}
							return waits.size >= 2 ? Option.some(true as const) : Option.none()
						}
					),
				run(["migrate", "grizzle.config.ts", "--lock-wait", "8"]),
				installer
			)
			assert.equal(moved.status, 0, Arr.join(moved.lines, "; "))
			assert.ok(waits.size >= 2, "phase 0 retried after a lock refusal")
			assert.deepEqual(
				yield* sql(
					`SELECT id,(outcome).c__0,cardinality((outcome).c__1),cardinality((outcome).c__2) FROM "Variants"."Entry" ORDER BY id`
				),
				["1|0|0|0", "2|1|1|0", "3|2|0|1"]
			)
			assert.deepEqual(
				yield* sql(`SELECT (((outcome).c__1)[1]).c__0 FROM "Variants"."Entry" WHERE id=2`),
				["literal, text"]
			)
			assert.deepEqual(
				yield* sql(`SELECT (((outcome).c__2)[1]).c__0 FROM "Variants"."Entry" WHERE id=3`),
				["0"]
			)
			assert.deepEqual(yield* sql("SELECT id,(outcome).tag FROM prior.entry ORDER BY id"), [
				"1|3",
				"2|0",
				"3|2"
			])
		})
	)

export const variantPayloadsInCrossings = property.exhaust(
	finite((source) => source.draw(element(["a tag, text and a nested enumeration"]))),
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
						yield* crossing(checkoutRoot, clone.member, clone.name).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, root))
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "H14 tags and payloads move by handle and unrecognized inputs refuse"
		},
		box: "inactive payloads, holes, changed codes and an empty arm",
		kept: [],
		kills: []
	}
)
