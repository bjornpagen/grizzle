/** Disjoint ranges and native PERIOD coverage across multiple rows, in both write directions. */
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import {
	asSuperuser,
	copied,
	dropRoles,
	grizzle,
	client,
	query,
	stateOf
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the temporal test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "temporal",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "Calendar"

/** The project (test/fixtures/temporal) in `dir`: its configuration and schema, the checkout's packages. */
const projectAt = Effect.fn("projectAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	const fixture = `${checkoutRoot}/test/fixtures/temporal`
	yield* copied(`${fixture}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
	yield* copied(`${fixture}/temporal.schema.ts`, `${dir}/temporal.schema.ts`)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

const sequence = (checkoutRoot: string, member: Parameters<typeof client>[0], database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-temporal-" })
			yield* projectAt(checkoutRoot, dir)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const modulePath = `${dir}/temporal.schema.ts`
			const fixture = `${checkoutRoot}/test/fixtures/temporal`
			yield* fs.writeFileString(
				modulePath,
				yield* fs.readFileString(`${fixture}/unindexed.schema.ts`)
			)
			const denied = yield* run(["generate", "grizzle.config.ts"])
			assert.ok(
				denied.status !== 0 && Arr.some(denied.lines, (line) => Str.includes("GZ0401")(line)),
				"coverage needs a matching temporal key"
			)
			yield* fs.writeFileString(
				modulePath,
				yield* fs.readFileString(`${fixture}/temporal.schema.ts`)
			)
			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)
			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.equal(applied.status, 0, `migrate: ${Arr.join(applied.lines, "; ")}`)
			const c = yield* client(member, database)
			const sql = (statement: string) => stateOf(c, statement)
			const windows = `"Calendar"."Window"`
			const bookings = `"Calendar"."Booking"`
			assert.equal(yield* sql("BEGIN"), "ok", "begin coverage check")
			assert.equal(
				yield* sql(
					`INSERT INTO ${bookings} (id, account, stay) VALUES (1, 7, '[2026-01-02,2026-01-05)')`
				),
				"ok",
				"check coverage at commit"
			)
			assert.equal(
				yield* sql(
					`INSERT INTO ${windows} (id, account, span) VALUES (1, 7, '[2026-01-01,2026-01-03)'), (2, 7, '[2026-01-03,2026-01-06)')`
				),
				"ok",
				"adjacent periods"
			)
			assert.equal(yield* sql("COMMIT"), "ok", "the union covers the whole stay")
			assert.equal(
				yield* sql(
					`INSERT INTO ${windows} (id, account, span) VALUES (3, 9, '[2026-01-03,2026-01-04)')`
				),
				"23P01",
				"disjoint even for distinct accounts"
			)
			assert.equal(
				yield* sql(
					`INSERT INTO ${bookings} (id, account, stay) VALUES (2, 7, '[2026-01-05,2026-01-07)')`
				),
				"23503",
				"overlap alone cannot cover a stay"
			)
			assert.equal(
				yield* sql(
					`INSERT INTO ${bookings} (id, account, stay) VALUES (2, 9, '[2026-01-01,2026-01-03)')`
				),
				"23503",
				"the equality columns must agree"
			)
			assert.equal(
				yield* sql(`DELETE FROM ${windows} WHERE id=1`),
				"23503",
				"a parent cannot leave a gap"
			)
			assert.equal(
				yield* sql(
					`INSERT INTO ${windows} (id, account, span) VALUES (3, 7, '[2026-01-07,2026-01-10)')`
				),
				"ok",
				"another valid window beyond a gap"
			)
			assert.equal(
				yield* sql(
					`INSERT INTO ${bookings} (id, account, stay) VALUES (2, 7, '[2026-01-05,2026-01-08)')`
				),
				"23503",
				"covered endpoints with a gap between them"
			)
			assert.deepEqual(
				yield* query(c, `SELECT count(*) FROM ${windows}`),
				["3"],
				"the three non-overlapping windows remain"
			)
			assert.deepEqual(
				yield* query(c, `SELECT count(*) FROM ${bookings}`),
				["1"],
				"only the covered booking remains"
			)
		})
	)

export const coverageByAdjacentWindows = property.exhaust(
	finite((source) =>
		source.draw(element(["two adjacent parent ranges and a child spanning both"]))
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
			name: "a PERIOD reference requires coverage by the matching parent ranges at commit"
		},
		box: "disjoint windows, coverage, a missing temporal key and a rejected deletion",
		kept: [],
		kills: []
	}
)
