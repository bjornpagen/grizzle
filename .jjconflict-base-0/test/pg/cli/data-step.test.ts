/**
 * A migration's data step, `grizzle migrate new --step <key>=<module>`, run as the command line runs it (the checkout's
 * bin over the engine the Idris gate built, a fresh database of stock PostgreSQL 19), over the data-step fixture
 * (test/fixtures/data-step: one mutable relation, Items, and one write program, `bump`, updating the rows it is given by
 * key). A step is a call of `bump` as its principal, so:
 *
 * 1. a step of k rows on a store of n rows changes exactly those k rows, and the folder's call reads Items by its key's
 *    index alone: no sequential scan, the same index probes on a store of n rows as on one of 100 n (its cost does not
 *    grow with the store);
 * 2. the folder runs while a reader holds Items (ACCESS SHARE, a read in flight): a step's locks are its program's row
 *    locks and ROW EXCLUSIVE, which no read waits on;
 * 3. a step of no row is refused at draft (GZ1021), and nothing is written;
 * 4. a row the program's own encoder refuses is refused at draft (GZ0933), never at migrate;
 * 5. a step naming a program its principal does not call is refused (GZ1019), and one whose arguments are not the
 *    program's in number (GZ1020);
 * 6. a program updating an insert-only relation is no program at all: the schema's check refuses it as it refuses a served
 *    write (GZ0204), so no step can name one.
 *
 * Oracle: the specification, Migrate.Draft's data steps and the engine protocol's DataStep.
 */

import { jsonString } from "@bjornpagen/grizzle-engine/protocol"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import * as Pg from "pg"
import { asSuperuser, copied, dropRoles, grizzle, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the data-step test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "data-step",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "Steps"
const items = `"Steps"."Items"`

/** The store's rows at first: n items, each x 0. */
const seeded = (n: number): ReadonlyArray<string> => [
	`INSERT INTO ${items} (k, x) SELECT k, 0 FROM generate_series(1, ${String(n)}) AS k`
]

/** The store grown to n items. */
const grown = (from: number, n: number): ReadonlyArray<string> => [
	`INSERT INTO ${items} (k, x) SELECT k, 0 FROM generate_series(${String(from + 1)}, ${String(n)}) AS k`
]

/** A step module of `bump` setting x to `x` at keys `from` .. `from + k - 1`, as its principal. */
const stepModule = (from: number, k: number, x: number): string =>
	Arr.join(
		[
			`import { principal } from "@bjornpagen/grizzle/run"`,
			`import { bump, steps_app } from "./steps.schema.g.js"`,
			`const items = Array.from({ length: ${String(k)} }, (_, i) => ({ k: BigInt(${String(from)} + i), x: ${String(x)}n }))`,
			`export default { program: bump, principal: principal(steps_app.roles.steps_writer, {}), input: { items } }`
		],
		"\n"
	)

/** A forged step module: `program` names a write program by `name`, its call encoding `params` whatever the input. */
const forgedModule = (name: string, params: ReadonlyArray<string>): string =>
	Arr.join(
		[
			`import { principal } from "@bjornpagen/grizzle/run"`,
			`import { steps_app } from "./steps.schema.g.js"`,
			`const call = { encode: () => ({ tag: "Encoded", value: [${Arr.join(Arr.map(params, jsonString), ", ")}] }) }`,
			`export default { program: { tag: "Write", name: ${jsonString(name)}, calls: { steps_writer: call } }, principal: principal(steps_app.roles.steps_writer, {}), input: {} }`
		],
		"\n"
	)

/** Items' counters: sequential scans, index scans, index tuples fetched and tuples updated. */
const counters = (member: PgMember, database: string) =>
	Effect.map(
		rows(
			member,
			database,
			`SELECT seq_scan, idx_scan, idx_tup_fetch, n_tup_upd FROM pg_catalog.pg_stat_user_tables WHERE relid = '${items}'::regclass`
		),
		(r) => {
			const [line] = r
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			const [seq, idx, fetched, updated] = Arr.map(Str.split(line ?? "", "|"), Number)
			return { seq: seq ?? -1, idx: idx ?? -1, fetched: fetched ?? -1, updated: updated ?? -1 }
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			const cells = Arr.map(Str.split(line ?? "", "|"), Number)
			return {
				seq: Arr.getUnsafe(cells, 0),
				idx: Arr.getUnsafe(cells, 1),
				fetched: Arr.getUnsafe(cells, 2),
				updated: Arr.getUnsafe(cells, 3)
			}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		}
	)

/** A session of the superuser holding Items in ACCESS SHARE, a read in flight, until the scope closes. */
const readerHolding = (member: PgMember, database: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const client = new Pg.Client({
				host: member.socket,
				port: member.port,
				user: bootstrapSuperuser(),
				database
			})
			return client
				.connect()
				.then(() => client.query("BEGIN"))
				.then(() => client.query(`LOCK TABLE ${items} IN ACCESS SHARE MODE`))
				.then(() => client)
		}),
		(client) => Effect.promise(() => client.query("ROLLBACK").then(() => client.end()))
	)

/**
 * The case's roles dropped, Items' table first. DROP OWNED revokes a table's grants (an update of its pg_class row)
 * before it drops the table, and an autovacuum of the 100,000 rows the case wrote, waiting to update that row in place
 * under the table's SHARE UPDATE EXCLUSIVE, deadlocks with it (40P01, seen once beside the retirement test); DROP TABLE
 * takes the table's ACCESS EXCLUSIVE before it changes any row of it, which cancels the autovacuum.
 */
const cleared = (member: PgMember, database: string) =>
	rows(member, database, `DROP TABLE IF EXISTS ${items}`).pipe(
		Effect.ignore,
		Effect.andThen(dropRoles(member, database, root))
	)

const sequence = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-step-" })
			const fixture = `${checkoutRoot}/test/fixtures/data-step`
			yield* copied(`${fixture}/steps.schema.ts`, `${dir}/steps.schema.ts`)
			yield* copied(`${fixture}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			const q = (sql: string) => rows(member, database, sql)
			const cli = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const ok = (argv: ReadonlyArray<string>) =>
				Effect.map(cli(argv), (r) =>
					assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "; ")}`)
				)
			const refused = (argv: ReadonlyArray<string>, status: number, code: string, what: string) =>
				Effect.map(cli(argv), (r) =>
					assert.ok(
						r.status === status && Arr.some(r.lines, Str.includes(code)),
						`${what}: ${String(r.status)} ${Arr.join(r.lines, "; ")}`
					)
				)
			const folders = () => fs.readDirectory(`${dir}/migrations/${root}`)
			const migrate = ["migrate", "grizzle.config.ts", "--lock-wait", "2"]
			yield* ok(["generate", "grizzle.config.ts"])
			yield* ok(["migrate", "new", "grizzle.config.ts", "init"])
			yield* ok(migrate)
			const small = 1_000
			const large = 100 * small
			yield* Effect.forEach(seeded(small), q, { discard: true })

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			// 1, 2: a step of k rows, on a store of n rows and of 100 n, while a reader holds Items
=======
			/** Cases 1 and 2: a step of k rows, on a store of n rows and of 100 n, while a reader holds Items. */
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			/** Cases 1 and 2: a step of k rows, on a store of n rows and of 100 n, while a reader holds Items. */
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			/** Cases 1 and 2: a step of k rows, on a store of n rows and of 100 n, while a reader holds Items. */
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			const k = 50
			const stepAt = (store: number, name: string, from: number) =>
				Effect.gen(function* () {
					yield* fs.writeFileString(`${dir}/${name}.step.ts`, stepModule(from, k, store))
					yield* ok([
						"migrate",
						"new",
						"grizzle.config.ts",
						name,
						"--step",
						`${root}=${name}.step.ts`
					])
					const before = yield* counters(member, database)
					yield* readerHolding(member, database).pipe(Effect.andThen(ok(migrate)), Effect.scoped)
					const after = yield* counters(member, database)
					const changed = yield* q(`SELECT count(*) FROM ${items} WHERE x = ${String(store)}`)
					assert.deepEqual(
						changed,
						[String(k)],
						`the step at ${String(store)} changes its ${String(k)} rows alone`
					)
					assert.equal(after.seq - before.seq, 0, `the step at ${String(store)} scans no table`)
					assert.equal(
						after.updated - before.updated,
						k,
						`the step at ${String(store)} updates k rows`
					)
					return { idx: after.idx - before.idx, fetched: after.fetched - before.fetched }
				})
			const atSmall = yield* stepAt(small, "bump_small", 1)
			yield* Effect.forEach(grown(small, large), q, { discard: true })
			const atLarge = yield* stepAt(large, "bump_large", large - k + 1)
			assert.deepEqual(atLarge, atSmall, "a step's index probes do not grow with the store")

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			// 3: a step of no row
=======
			/** Case 3: a step of no row writes no folder. */
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			/** Case 3: a step of no row writes no folder. */
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			/** Case 3: a step of no row writes no folder. */
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			const written = yield* folders()
			yield* fs.writeFileString(`${dir}/none.step.ts`, stepModule(1, 0, 7))
			yield* refused(
				["migrate", "new", "grizzle.config.ts", "none", "--step", `${root}=none.step.ts`],
				1,
				"GZ1021",
				"a step of no row"
			)
			assert.deepEqual(yield* folders(), written, "a refused step writes no folder")

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			// 4: a row the program's encoder refuses
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			yield* fs.writeFileString(
				`${dir}/wide.step.ts`,
				Str.replace("BigInt(1 + i)", "2n ** 63n")(stepModule(1, 1, 7))
			)
			yield* refused(
				["migrate", "new", "grizzle.config.ts", "wide", "--step", `${root}=wide.step.ts`],
				1,
				"GZ0933",
				"a row the encoder refuses"
			)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			// 5: a program the principal does not call, and arguments not the program's in number
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			yield* fs.writeFileString(`${dir}/nope.step.ts`, forgedModule("nope", ["{}"]))
			yield* refused(
				["migrate", "new", "grizzle.config.ts", "nope", "--step", `${root}=nope.step.ts`],
				1,
				"GZ1019",
				"a program no principal calls"
			)
			yield* fs.writeFileString(`${dir}/three.step.ts`, forgedModule("bump", ["{1}", "{2}", "{3}"]))
			yield* refused(
				["migrate", "new", "grizzle.config.ts", "three", "--step", `${root}=three.step.ts`],
				1,
				"GZ1020",
				"arguments not the program's in number"
			)
			assert.deepEqual(yield* folders(), written, "no refused step writes a folder")

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			// 6: an update of an insert-only relation is no program
=======
			/** Case 6: an update of an insert-only relation is no program. */
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			/** Case 6: an update of an insert-only relation is no program. */
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			/** Case 6: an update of an insert-only relation is no program. */
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			const schema = yield* fs.readFileString(`${dir}/steps.schema.ts`)
			yield* fs.writeFileString(
				`${dir}/steps.schema.ts`,
				Str.replace('g.mutable(Keys, "Items"', 'g.relationUnder(Keys, "Items"')(schema)
			)
			yield* refused(
				["generate", "grizzle.config.ts"],
				1,
				"GZ0204",
				"an update of an insert-only relation"
			)
		})
	)

export const aDataStepIsAKeyedCallOfAProgram = property.exhaust(
	finite(() => "steps"),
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
						const drop = cleared(clone.member, clone.name)
						yield* drop
						yield* sequence(checkoutRoot, clone.member, clone.name).pipe(Effect.ensuring(drop))
					})
				),
		oracle: {
			kind: "specification",
			name: "Migrate.Draft's data steps and the engine protocol's DataStep"
		},
		box: "the data-step fixture's bump as a migration's step on a store of 1,000 and of 100,000 rows, on a fresh database",
		kept: [],
		kills: []
	}
)
