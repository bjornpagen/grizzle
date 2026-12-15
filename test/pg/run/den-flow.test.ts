/**
 * A den flow on stock PostgreSQL 19 through the public command line and the module it generates
 * (test/fixtures/den-load-release, metis's `loadRelease`): generated, drafted and applied to a fresh database, then run
 * as an app runs it, through den's own runtime over the flow the module exports (Den.Emit's `R.den.flow`, each kind
 * bound by `R.den.kind`). The admin asks for a release's load (`loadRelease`, which requests the flow's `Release` root in
 * the same transaction); one drain as the loader admits the root, claims its `Load` task, runs its handler and commits
 * the release's rows through the task's commit (`rowsOf`), then starts and ends the root's finish. Asked again with the
 * same rows, the call is an identical replay: answered, writing nothing (still one root, its two rows).
 *
 * It runs the engine the Idris gate built in the checkout (compiler/compile/build/exec/grizzle-compile), a build output no
 * checkout copy a mutant runs in holds, so it states no kill.
 *
 * Oracle: the specification, den's contract for one root of one task: the task ends done once, its commit's rows stand,
 * the root is admitted and finished done, and an identical second request is a replay that writes nothing.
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

const root = "Standards"

/** The project (test/fixtures/den-load-release) in `dir`: its configuration and schema, the checkout's packages. */
const projectAt = Effect.fn("projectAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	const fixture = `${checkoutRoot}/test/fixtures/den-load-release`
	yield* copied(`${fixture}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
	yield* copied(`${fixture}/load-release.schema.ts`, `${dir}/load-release.schema.ts`)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

/**
 * The app: `loadRelease` as the admin, one drain of the flow as the loader (each `Load` committing two standards of its
 * release), `loadRelease` again, the roots' standing as the loader, and the stored rows as the superuser. One JSON
 * line.
 */
const appProgram = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import pg from "pg"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./load-release.schema.g.js"`,
		`const layer = G.NodeDb.layer({ login: T.loaders, deploymentId: "den-flow", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
		`const run = (op) => Effect.runPromise(Effect.result(op.pipe(G.Deadline.within("60 seconds"), Effect.provide(layer))))`,
		`const admin = G.principal(T.loaders.roles.releaseAdmin, {})`,
		`const loader = G.principal(T.loaders.roles.standardsLoader, {})`,
		`const ask = G.write(T.loadRelease, { rows: [{ key: "v1.17.0", release: "v1.17.0" }] }, admin)`,
		`const asked = await run(ask)`,
		`const settled = { leaseMillis: 30000, headroomMillis: 1000, refused: () => G.den.bare }`,
		`const handlers = { Load: { ...settled, run: (input) => Effect.succeed({ tag: "Done", output: { rows: [{ release: input.release, standard: "s1" }, { release: input.release, standard: "s2" }] } }) }, ReleaseFinish: { ...settled, run: () => Effect.succeed({ tag: "Done", output: {} }) } }`,
		`const drained = await run(G.den.drain(T.LoadStandards, G.den.workers(T.LoadStandards, handlers), loader, 10000))`,
		`const again = await run(ask)`,
		`const roots = await run(G.read(T.LoadStandardsRootsRelease, {}, loader))`,
		`const db = new pg.Client()`,
		`await db.connect()`,
		`const rows = (await db.query('SELECT release, standard FROM "${root}"."ReleaseRows" ORDER BY release, standard')).rows`,
		`await db.end()`,
		`const tagOf = (r) => r._tag === "Success" ? "Success" : r.failure._tag`,
		`const worked = drained._tag === "Success" ? drained.success.worked.map((w) => w.tag === "Ended" ? "Ended " + (w.end.tag === "ended" ? w.end.how : w.end.tag) : w.tag) : [tagOf(drained)]`,
		`const standing = roots._tag === "Success" ? roots.success.map((r) => r.admission + " " + r.finish) : [tagOf(roots)]`,
		`console.log(JSON.stringify({ asked: tagOf(asked), worked, standing, again: tagOf(again), rows }))`
	],
	"\n"
)

/** What the app prints: the request taken, the task and the finish ended done, the replay answered, one root admitted and done. */
const expected: Printed = {
	asked: "Success",
	worked: ["Ended done", "Ended done"],
	standing: ["admitted done"],
	again: "Success",
	rows: [
		{ release: "v1.17.0", standard: "s1" },
		{ release: "v1.17.0", standard: "s2" }
	]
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
				"the load is asked, its task and finish end done once, its rows stand, and an identical ask again writes nothing"
			)
		})
	)

/** metis's load flow generated, applied and run through den's runtime over its generated flow on PostgreSQL 19. */
export const aGeneratedFlowRunsItsLoadThroughDensRuntime = property.exhaust(
	finite((source) => source.draw(element(["one release asked, drained, asked again"]))),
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
			name: "den's contract for one root of one task: ended done once, its commit's rows, finished done, a replay writes nothing"
		},
		box: "loadRelease's flow (one Release root, one Load task) generated, applied, requested and drained on PostgreSQL 19",
		kept: [],
		kills: []
	}
)
