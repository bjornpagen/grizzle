/**
 * A den flow on stock PostgreSQL 19 through the public command line and the module it generates
 * (test/fixtures/den-load-release, metis's `loadRelease`): generated, drafted and applied to a fresh database, then run
 * as an app runs it, through den's own runtime over the flow the module exports (Den.Emit's `R.den.flow`, each kind
 * bound by `R.den.kind`, each end the emitted dispatch on its output's tags). The admin asks for two releases' loads
 * (`loadRelease`, which requests the flow's `Release` roots in the same transaction); one drain as the loader admits
 * both roots, claims each `Load` task and runs its handler, which loads one release (arm Loaded, its two rows committed
 * through `rowsOf`) and refuses the other (arm Refused, no rows), each ended through its arm's own commit program, then
 * starts and ends each root's finish. Asked again with the same rows, the call is an identical replay: answered,
 * writing nothing.
 *
 * It runs the engine the Idris gate built in the checkout (compiler/compile/build/exec/grizzle-compile), a build output no
 * checkout copy a mutant runs in holds, so it states no kill.
 *
 * Oracle: the specification, den's contract for a root of one task: the task ends done once through the program of the
 * arm its output names, that arm and its commit's rows stand, the root is admitted and finished done, and an identical
 * second request is a replay that writes nothing.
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
	type Printed,
	printedJson
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the den flow test (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "den-flow",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "DenFlowStandards"

/** The project (test/fixtures/den-load-release) in `dir`: its configuration and schema, the checkout's packages. */
const projectAt = Effect.fn("projectAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	const fixture = `${checkoutRoot}/test/fixtures/den-load-release`
	yield* copied(`${fixture}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
	yield* copied(`${fixture}/load-release.schema.ts`, `${dir}/load-release.schema.ts`)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

/**
 * The app: `loadRelease` of two releases as the admin, one drain of the flow as the loader (a `Load` loads `v1.17.0`,
 * two standards, and refuses `v0.0.0`), `loadRelease` again, the roots' standing as the loader, and the stored rows
 * and the arms each load ended by as the superuser. One JSON line.
 */
const appProgram = Arr.join(
	[
		`import { Effect, Layer } from "effect"`,
		`import pg from "pg"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./load-release.schema.g.js"`,
		`const layer = Layer.merge(G.NodeDb.layer({ login: T.loaders, deploymentId: "den-flow", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } }), Layer.succeed(G.DenQueue, { ring: () => Effect.void }))`,
		`const run = (op) => Effect.runPromise(Effect.result(op.pipe(G.Deadline.within("60 seconds"), Effect.provide(layer))))`,
		`const admin = G.principal(T.loaders.roles.releaseAdmin, {})`,
		`const loader = G.principal(T.loaders.roles.standardsLoader, {})`,
		`const ask = G.write(T.loadRelease, { rows: [{ key: "v1.17.0", release: "v1.17.0" }, { key: "v0.0.0", release: "v0.0.0" }] }, admin)`,
		`const asked = await run(ask)`,
		`const settled = { leaseMillis: 30000, headroomMillis: 1000, refused: () => G.den.bare }`,
		`const loadOf = (release) => release === "v0.0.0" ? { loaded: { tag: "Refused", refusal: "no such release" }, rows: [] } : { loaded: { tag: "Loaded", standards: 2 }, rows: [{ release, standard: "s1" }, { release, standard: "s2" }] }`,
		`const handlers = { Load: { ...settled, run: (input) => Effect.succeed({ tag: "Done", output: loadOf(input.release) }) }, ReleaseFinish: { ...settled, run: () => Effect.succeed({ tag: "Done", output: {} }) } }`,
		`const drained = await run(G.den.drain(T.LoadStandards, G.den.workers(T.LoadStandards, handlers), loader, 10000))`,
		`const again = await run(ask)`,
		`const roots = await run(G.read(T.LoadStandardsRootsRelease, {}, loader))`,
		`const db = new pg.Client()`,
		`await db.connect()`,
		`const rows = (await db.query('SELECT release, standard FROM "${root}"."ReleaseRows" ORDER BY release, standard')).rows`,
		`const arms = (await db.query('SELECT loaded::text AS arm FROM "${root}"."LoadStandardsLoadOutput" ORDER BY 1')).rows.map((r) => r.arm)`,
		`await db.end()`,
		`const tagOf = (r) => r._tag === "Success" ? "Success" : r.failure._tag`,
		`const worked = drained._tag === "Success" ? drained.success.worked.map((w) => w.tag === "Ended" ? "Ended " + (w.end.tag === "ended" ? w.end.how : w.end.tag) : w.tag) : [tagOf(drained)]`,
		`const standing = roots._tag === "Success" ? roots.success.map((r) => r.admission + " " + r.finish) : [tagOf(roots)]`,
		`console.log(JSON.stringify({ asked: tagOf(asked), worked, standing, again: tagOf(again), rows, arms }))`
	],
	"\n"
)

/**
 * What the app prints: the requests taken, both loads and both finishes ended done, the replay answered, both roots
 * admitted and done, the loaded release's rows, and one load ended by each arm (den stores an arm by its code, in
 * declaration order: Loaded 0, Refused 1).
 */
const expected: Printed = {
	asked: "Success",
	worked: ["Ended done", "Ended done", "Ended done", "Ended done"],
	standing: ["admitted done", "admitted done"],
	again: "Success",
	rows: [
		{ release: "v1.17.0", standard: "s1" },
		{ release: "v1.17.0", standard: "s2" }
	],
	arms: ["0", "1"]
}

const sequence = (checkoutRoot: string, member: Parameters<typeof node>[3], database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-den-flow-" })
			yield* projectAt(checkoutRoot, dir)
			const cli = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const generated = yield* cli(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const drafted = yield* cli(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)
			const applied = yield* cli(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.equal(applied.status, 0, `migrate: ${Arr.join(applied.lines, "; ")}`)
			const answered = yield* node(dir, appProgram, [], member, database, asSuperuser)
			assert.equal(answered.status, 0, `the app: ${Arr.join(answered.lines, "; ")}`)
			assert.deepEqual(
				printedJson(answered),
				jsonOf(expected),
				"each load ends once through its arm's program, its rows stand, both roots finish, and an identical ask again writes nothing"
			)
		})
	)

/** metis's load flow generated, applied and run through den's runtime over its generated flow on PostgreSQL 19. */
export const aGeneratedFlowRunsEachLoadThroughItsArmsProgram = property.exhaust(
	finite((source) =>
		source.draw(element(["two releases asked, one loaded and one refused, drained, asked again"]))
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
			name: "den's contract for a root of one task: ended done once through its arm's program, its rows, finished done, a replay writes nothing"
		},
		box: "loadRelease's flow (Release roots, a Load task ending by its `loaded` arm) generated, applied, requested and drained on PostgreSQL 19",
		kept: [],
		kills: []
	}
)
