/** A line appended after opening its bag must still meet the constraint on its owner's derived join.
 * The limit holds at equality. A batch exceeding one limit rolls back every bag's lines and folds.
 */
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem } from "effect"
import {
	asSuperuser,
	copied,
	dropRoles,
	grizzle,
	jsonOf,
	node,
	printedJson
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the owner-probes test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "owner-probes",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "Packing"

/** The project (test/fixtures/owner-probes) in `dir`: its configuration and schema, the checkout's packages. */
const projectAt = Effect.fn("projectAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	const fixture = `${checkoutRoot}/test/fixtures/owner-probes`
	yield* copied(`${fixture}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
	yield* copied(`${fixture}/owner-probes.schema.ts`, `${dir}/owner-probes.schema.ts`)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

const clientProgram = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./owner-probes.schema.g.js"`,
		`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(G.NodeDb.layer({ login: T.packing, deploymentId: "owner-probes", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } }))))`,
		`const p = G.principal(T.packing.roles.packer, {})`,
		`const write = async (op, input) => { const r = await call(G.write(op, input, p)); return r._tag === "Success" ? "ok" : r.failure._tag }`,
		`const open = await write(T.openBags, { bags: [{bag:1n},{bag:2n}], capacities: [{bag:1n, maximum:5}, {bag:2n, maximum:8}] })`,
		`const append = (lines) => write(T.appendLines,{lines})`,
		`const first = await append([{bag:1n,at:0n,w:3},{bag:1n,at:1n,w:2}])`,
		`const refused = await append([{bag:2n,at:0n,w:7},{bag:1n,at:2n,w:1}])`,
		`const read = async (bag) => { const r = await call(G.read(T.bagOf, {bag}, p)); return r._tag === "Success" ? r.success : r.failure._tag }`,
		`const before = await read(2n)`,
		`const retry = await append([{bag:2n,at:0n,w:8}])`,
		`const out = {open,first,refused,before,retry,one:await read(1n),two:await read(2n)}`,
		`console.log(JSON.stringify(out, (_, v) => (typeof v === "bigint" ? String(v) : v)))`
	],
	"\n"
)

const sequence = (checkoutRoot: string, member: Parameters<typeof node>[3], database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-owner-probes-" })
			yield* projectAt(checkoutRoot, dir)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)
			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.equal(applied.status, 0, `migrate: ${Arr.join(applied.lines, "; ")}`)
			const answered = yield* node(dir, clientProgram, [], member, database, asSuperuser)
			assert.equal(answered.status, 0, `the client: ${Arr.join(answered.lines, "; ")}`)
			assert.deepEqual(
				printedJson(answered),
				jsonOf({
					open: "ok",
					first: "ok",
					refused: "Refused",
					before: [{ n: "0", total: 0, heaviest: -2147483648 }],
					retry: "ok",
					one: [{ n: "2", total: 5, heaviest: 3 }],
					two: [{ n: "1", total: 8, heaviest: 8 }]
				}),
				"a refused batch advances neither its bag nor any other"
			)
		})
	)

export const anAppendMeetsItsOwnersDerivedConstraint = property.exhaust(
	finite((source) => source.draw(element(["two bags at capacity and one rejected batch"]))),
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
			name: "the total of each bag cannot exceed its capacity"
		},
		box: "a multi-owner append to a constrained fold, including the limit and one above",
		kept: [],
		kills: []
	}
)
