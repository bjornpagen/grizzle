/**
 * Live PostgreSQL 19 end-to-end tests for `grizzle verify <config> [--database-url <url>]`:
 * - Exercises single-table PK lookup, secondary-index lookup, 2-table join (previously empty `JObject []`),
 *   declared `.scans(...)` sequential scan, and write function (`WriteCase`) verification against real PG 19.
 * - Verifies BOTH default connection (`AdminConnectionConfig` / `PG*` env) AND `--database-url <url>`.
 * - Proves `grizzle verify` PASSES (exit 0) when all compiled indexes and functions stand, leaves zero mutations
 *   and zero rows in `binding_lease` (strictly `BEGIN READ ONLY` / `ROLLBACK`), and FAILS loudly (exit 1, `GZ0942`)
 *   when a secondary index is dropped (falling back to an undeclared `Seq Scan`) or when a write function is dropped.
 *
 * Oracle: PostgreSQL 19 `EXPLAIN (COSTS OFF, FORMAT JSON)` plans and `packages/cli/src/verify.ts`.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import { asSuperuser, dropRoles, grizzle, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU budget for building one empty database template on a local PG 19 cluster member.
 *
 * @limitKind measured
 * @owner the verify CLI PG 19 suite (test/pg/cli/verify.test.ts)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @evidence matches test/pg/cli/deploy-preflight.test.ts empty-database template ceiling
 * @observed 2026-12-30
 * @environment metis-box, arm64 Linux, PostgreSQL 19.0
 * @decision matches the repository's empty-database template ceiling
 * @revalidate if cluster template creation time grows past half this budget
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "cli-verify",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "VerPlan"

const configText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["app.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

const schemaText = `import * as g from "@bjornpagen/grizzle/schema"

export const Customer = g.relation(
	"Customer",
	{ id: g.int4, region: g.str.bytes(32) },
	(c) => [c.id]
)

export const Order = g.relation(
	"Order",
	{ id: g.int4, customerId: g.int4, status: g.str.bytes(32) },
	(o) => [o.id]
)

const orderCustomer = g.inclusion(
	"orderCustomer",
	g.hidden,
	g.on(Order, (o) => [o.customerId]),
	g.on(Customer, (c) => [c.id])
)

export const ${root} = g.schema("${root}", [Customer, Order], [orderCustomer])

export const customerById = g
	.query("customerById", ${root})
	.params({ id: g.int4 })
	.rule((r, p) => {
		const { c } = r.vars({ c: Customer })
		return r.atom(Customer, { id: p.id, region: c.region }).project({ id: p.id, region: c.region })
	})

export const ordersForCustomer = g
	.query("ordersForCustomer", ${root})
	.params({ customerId: g.int4 })
	.rule((r, p) => {
		const { o } = r.vars({ o: Order })
		return r
			.atom(Order, { id: o.id, customerId: p.customerId, status: o.status })
			.project({ id: o.id, status: o.status })
	})

export const customerOrdersJoin = g
	.query("customerOrdersJoin", ${root})
	.params({ customerId: g.int4 })
	.rule((r, p) => {
		const { c, o } = r.vars({ c: Customer, o: Order })
		return r
			.atom(Customer, { id: p.customerId, region: c.region })
			.atom(Order, { id: o.id, customerId: p.customerId, status: o.status })
			.project({ orderId: o.id, region: c.region, status: o.status })
	})

export const allCustomers = g
	.query("allCustomers", ${root})
	.scans(Customer)
	.rule((r) => {
		const { c } = r.vars({ c: Customer })
		return r.atom(Customer, { id: c.id, region: c.region }).project({ id: c.id, region: c.region })
	})

export const addOrders = g.updateProgram(
	"addOrders",
	${root},
	g.call,
	g.transition(${root})
		.params({ rows: g.tuplesOf(Order) })
		.changes((u, p) => [u.insert(Order, p.rows)]),
	[],
	[],
	() => []
)

export const operator = g.principal(
	"operator",
	${root},
	[],
	[customerById, ordersForCustomer, customerOrdersJoin, allCustomers],
	[addOrders],
	[],
	[],
	[g.policy(Customer, g.allTuples), g.policy(Order, g.allTuples)],
	[],
	[]
)

export const app = g.loginRole("app", ${root}, [operator], 4, 10_000)
`

type ConnectionKind = "env" | "database-url"
type FaultKind = "healthy" | "dropped-secondary-index" | "dropped-write-function"
type Feature =
	| "healthy passes via env"
	| "healthy passes via database-url"
	| "dropped secondary index fails GZ0942"
	| "dropped write function fails GZ0942"

interface Scenario {
	readonly connection: ConnectionKind
	readonly fault: FaultKind
}

const connections = ["env", "database-url"] as const
const faults = ["healthy", "dropped-secondary-index", "dropped-write-function"] as const

const scenarioGen: Gen<Scenario> = (source) => ({
	connection: source.draw(element(connections)),
	fault: source.draw(element(faults))
})

const socketDatabaseUrl = (socketDir: string, port: number, database: string): string =>
	`postgresql://${encodeURIComponent(bootstrapSuperuser())}@/${encodeURIComponent(database)}?host=${encodeURIComponent(socketDir)}&port=${String(port)}`

/**
 * Live PG 19 proof that `grizzle verify` passes across single-table reads, secondary-index reads, 2-table joins,
 * declared scans, and writes when healthy (over both default connection and `--database-url`), and fails loudly with
 * `GZ0942` when an index is dropped (causing an undeclared `Seq Scan`) or a write function is removed.
 */
export const grizzleVerifyPassesWhenHealthyAndFailsOnDroppedIndexOrWriteFunction = property.exhaust(
	finite(scenarioGen),
	{
		box: "2 connection modes (env, --database-url) x 3 database states (healthy, dropped secondary index, dropped write function)",
		needs: { checkout: Checkout.dir, db: Database.fresh(empty) },
		situations: [
			"healthy passes via env",
			"healthy passes via database-url",
			"dropped secondary index fails GZ0942",
			"dropped write function fails GZ0942"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check:
			({ checkout, db }, c: Case<Feature>) =>
			(s) =>
				Effect.gen(function* () {
					const checkoutRoot = yield* checkout
					const clone = yield* db
					const member = clone.member
					const database = clone.name
					const fs = yield* FileSystem.FileSystem
					const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-verify-" })
					yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
					yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)
					yield* fs.writeFileString(`${dir}/app.schema.ts`, schemaText)

					const run = (argv: ReadonlyArray<string>) =>
						grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)

					return yield* Effect.gen(function* () {
						const gen = yield* run(["generate", "grizzle.config.ts"])
						assert.equal(gen.status, 0, `generate failed:\n${Arr.join(gen.lines, "\n")}`)
						const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
						assert.equal(drafted.status, 0, `migrate new failed:\n${Arr.join(drafted.lines, "\n")}`)
						const migrated = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "10"])
						assert.equal(migrated.status, 0, `migrate failed:\n${Arr.join(migrated.lines, "\n")}`)

						yield* rows(
							member,
							database,
							`INSERT INTO "${root}"."Customer" ("id", "region") SELECT i, 'r' || (i % 10)::text FROM generate_series(1, 2000) AS i`
						)
						yield* rows(
							member,
							database,
							`INSERT INTO "${root}"."Order" ("id", "customerId", "status") SELECT i, ((i - 1) % 2000) + 1, 'open' FROM generate_series(1, 4000) AS i`
						)
						yield* rows(member, database, `ANALYZE "${root}"."Customer"`)
						yield* rows(member, database, `ANALYZE "${root}"."Order"`)

						if (s.fault === "dropped-secondary-index") {
							const secondaryIndexes = yield* rows(
								member,
								database,
								`SELECT i.relname FROM pg_index x JOIN pg_class t ON t.oid = x.indrelid JOIN pg_namespace n ON n.oid = t.relnamespace JOIN pg_class i ON i.oid = x.indexrelid WHERE n.nspname = '${root}' AND t.relname = 'Order' AND NOT x.indisprimary ORDER BY i.relname`
							)
							assert.ok(
								Arr.isReadonlyArrayNonEmpty(secondaryIndexes),
								"Order has a compiled secondary index for customerId"
							)
							for (const idx of secondaryIndexes) {
								yield* rows(member, database, `DROP INDEX "${root}"."${idx}"`)
							}
						} else if (s.fault === "dropped-write-function") {
							const writeSigs = yield* rows(
								member,
								database,
								`SELECT p.oid::regprocedure::text FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = '__grizzle__${root}' AND p.proname LIKE 'w\\_\\_%' ESCAPE '\\' ORDER BY p.proname`
							)
							assert.ok(
								Arr.isReadonlyArrayNonEmpty(writeSigs),
								"installation has a compiled write function"
							)
							for (const sig of writeSigs) {
								yield* rows(member, database, `DROP FUNCTION ${sig}`)
							}
						}

						const verifyArgs: ReadonlyArray<string> =
							s.connection === "database-url"
								? [
										"verify",
										"grizzle.config.ts",
										"--database-url",
										socketDatabaseUrl(member.socket, member.port, database)
									]
								: ["verify", "grizzle.config.ts"]
						const verified = yield* run(verifyArgs)
						const output = Arr.join(verified.lines, "\n")

						const leasesAfter = yield* rows(
							member,
							database,
							`SELECT count(*)::text FROM "__grizzle__${root}".binding_lease`
						)
						const ordersAfter = yield* rows(
							member,
							database,
							`SELECT count(*)::text FROM "${root}"."Order"`
						)
						assert.deepEqual(leasesAfter, ["0"], "grizzle verify creates zero binding leases")
						assert.deepEqual(ordersAfter, ["4000"], "grizzle verify mutates zero user rows")

						if (s.fault === "healthy") {
							assert.equal(verified.status, 0, `healthy verify must exit 0:\n${output}`)
							assert.ok(
								Str.includes("0 diverged")(output) &&
									Str.includes("PASS ")(output) &&
									Str.includes("Function Scan")(output),
								`healthy verify prints PASS summary including write Function Scan:\n${output}`
							)
							c.note(
								s.connection === "database-url"
									? "healthy passes via database-url"
									: "healthy passes via env"
							)
						} else if (s.fault === "dropped-secondary-index") {
							assert.equal(verified.status, 1, `dropped secondary index must exit 1:\n${output}`)
							assert.ok(
								Str.includes("GZ0942")(output) && Str.includes("undeclared Seq Scan")(output),
								`dropped secondary index reports GZ0942 and undeclared Seq Scan:\n${output}`
							)
							c.note("dropped secondary index fails GZ0942")
						} else {
							assert.equal(verified.status, 1, `dropped write function must exit 1:\n${output}`)
							assert.ok(
								Str.includes("GZ0942")(output),
								`dropped write function reports GZ0942:\n${output}`
							)
							c.note("dropped write function fails GZ0942")
						}
					}).pipe(Effect.ensuring(dropRoles(member, database, root)))
				}).pipe(Effect.scoped, Effect.orDie),
		oracle: {
			kind: "specification",
			name: "live PostgreSQL 19 EXPLAIN (COSTS OFF, FORMAT JSON) plan verification"
		},
		kept: [],
		kills: []
	}
)
