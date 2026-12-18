/** H14 numeric precision survives both direct attributes and nested domains. */
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, String as Str } from "effect"
import { installerPassword, makeInstaller, transact } from "#test/pg/adopt/adopt.fixtures.ts"
import { copied, dropRoles, grizzle, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the cross-precision test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "cross-precision",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "Amounts"
const installer = {
	kind: "installer",
	role: "AmountsInstaller",
	password: installerPassword
} as const

const snapshot = `{
 "format":"14:863d47e543f2048983e64ab0cca07d2a8c2cf4e02e1837d188605b9e3dffa98b",
 "levels":[{"name":"Amounts","schema":"prior"}],
 "derived":{"tables":{"prior":{"value":{"relation":"Value"}}}},
 "rosters":{}
}`

const crossing = (checkoutRoot: string, member: Parameters<typeof grizzle>[3], database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			yield* makeInstaller(member, database, installer.role)
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-decimal-" })
			const fixture = `${checkoutRoot}/test/fixtures/cross-precision`
			for (const name of ["amounts.schema.ts", "grizzle.config.ts"]) {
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
			for (const stmt of [
				'CREATE ROLE "AmountsV1" NOLOGIN',
				'CREATE SCHEMA prior AUTHORIZATION "AmountsV1"',
				"CREATE DOMAIN prior.amount AS numeric(18,6)",
				"CREATE DOMAIN prior.posted AS prior.amount",
				'ALTER DOMAIN prior.amount OWNER TO "AmountsV1"',
				'ALTER DOMAIN prior.posted OWNER TO "AmountsV1"',
				"CREATE TABLE prior.value (id bigint PRIMARY KEY, held numeric(18,5) NOT NULL, posted prior.posted NOT NULL)"
			]) {
				yield* sql(stmt)
			}
			yield* sql('ALTER TABLE prior.value OWNER TO "AmountsV1"')
			yield* sql(`GRANT USAGE ON SCHEMA prior TO "${installer.role}"`)
			yield* sql(`GRANT SELECT ON ALL TABLES IN SCHEMA prior TO "${installer.role}"`)
			const refused = yield* draft()
			assert.ok(
				refused.status !== 0 &&
					Arr.some(
						refused.lines,
						(line) => Str.includes("GZ1205")(line) && Str.includes("numeric(18, 5)")(line)
					),
				Arr.join(refused.lines, "; ")
			)
			yield* sql("ALTER TABLE prior.value ALTER COLUMN held TYPE numeric(18,6)")
			yield* sql("INSERT INTO prior.value VALUES (1,999999999999.123456,-0.000001)")
			const drafted = yield* draft()
			assert.equal(drafted.status, 0, Arr.join(drafted.lines, "; "))
			const moved = yield* apply()
			assert.equal(moved.status, 0, Arr.join(moved.lines, "; "))
			assert.deepEqual(
				yield* sql('SELECT held,posted FROM "Amounts"."Value"'),
				["999999999999.123456|-0.000001"],
				"the final fractional unit is exact in both columns"
			)
			const verify = yield* fs.readFileString(`${dir}/migrations/${root}/2_crossing/02-verify.sql`)
			const mismatch = yield* transact(
				member,
				database,
				"superuser",
				`UPDATE prior.value SET held = 222222222222.666666 WHERE id = 1;
${verify}`
			)
			const message = Option.getOrElse(mismatch, () =>
				assert.fail("a differing decimal must fail verification")
			)
			assert.ok(
				Str.includes("only in Next: 1, only in v1: 1")(message),
				"both directions report one differing row"
			)
			for (const value of ["999999999999.123456", "222222222222.666666", "-0.000001"]) {
				assert.ok(!Str.includes(value)(message), "row values stay out of the database error")
			}
			assert.deepEqual(
				yield* sql("SELECT held FROM prior.value"),
				["999999999999.123456"],
				"failed verification rolled back the change"
			)
		})
	)

export const numericPrecisionInCrossings = property.exhaust(
	finite((source) => source.draw(element(["a decimal column and a domain over a domain"]))),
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
			name: "the complete numeric type agrees at both ends of a crossing"
		},
		box: "mismatched scale refused, exact large and negative amounts preserved",
		kept: [],
		kills: []
	}
)
