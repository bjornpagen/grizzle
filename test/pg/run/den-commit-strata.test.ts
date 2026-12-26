/**
 * A den task's commit through a program of two strata on stock PostgreSQL 19, through the public command line and the
 * module it generates (test/fixtures/den-commit-strata): generated, drafted and applied to a fresh database, then run
 * as an app runs it, through den's own runtime over the flow the module exports. The asker asks for two documents'
 * checks; one drain as the settler admits both roots, claims each `Check` and ends it through `settle`: stratum 1
 * inserts the document's failed checks as verdicts, stratum 2 puts its head (a mutable relation) by one change of two
 * branches, returned where a verdict of it stands and cleared where none does, reading what stratum 1 wrote. Then the
 * holder of an ended attempt calls the same commit again for a document nobody asked about: neither stratum writes a
 * row of it. Last the settler calls `settle` itself with the same arguments, which no lease guards, and both strata
 * write: the rows the ended attempt's commit left out are rows the test would have seen.
 *
 * It runs the engine the Idris gate built in the checkout (compiler/build/exec/grizzle-compile), a build output no
 * checkout copy a mutant runs in holds, so it states no kill.
 *
 * Oracle: the specification, den's contract for a commit through an app's program: the program's rows are written in
 * the end's own call, every stratum's, exactly while the caller holds the attempt's live lease.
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
 * @owner the den commit test (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "den-commit-strata",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "Laws"

/** The project (test/fixtures/den-commit-strata) in `dir`: its configuration and schema, the checkout's packages. */
const projectAt = Effect.fn("projectAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	const fixture = `${checkoutRoot}/test/fixtures/den-commit-strata`
	yield* copied(`${fixture}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
	yield* copied(`${fixture}/settle.schema.ts`, `${dir}/settle.schema.ts`)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

/**
 * The app: `ask` of two documents as the asker, one drain of the flow as the settler (document 1's check fails
 * nothing, document 2's fails checks 3 and 7), the stored heads and verdicts as the superuser, then the commit of
 * document 1's ended attempt called again by its holder for document 3 with a failed check 9 and the stored rows
 * again, then `settle` itself called with those arguments and the stored rows a third time. One JSON line.
 */
const appProgram = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import pg from "pg"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./settle.schema.g.js"`,
		`const layer = G.NodeDb.layer({ login: T.settlers, deploymentId: "den-commit-strata", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
		`const run = (op) => Effect.runPromise(Effect.result(op.pipe(G.Deadline.within("60 seconds"), Effect.provide(layer))))`,
		`const asker = G.principal(T.settlers.roles.asker, {})`,
		`const settler = G.principal(T.settlers.roles.settler, {})`,
		`const asked = await run(G.write(T.ask, { rows: [{ key: "d1", doc: 1n }, { key: "d2", doc: 2n }] }, asker))`,
		`const settled = { leaseMillis: 30000, headroomMillis: 1000, refused: () => G.den.bare }`,
		`const failedOf = (doc) => doc === 2n ? [{ check: 3 }, { check: 7 }] : []`,
		`const handlers = { Check: { ...settled, run: (input) => Effect.succeed({ tag: "Done", output: { doc: input.doc, failed: failedOf(input.doc) } }) }, SettleFinish: { ...settled, run: () => Effect.succeed({ tag: "Done", output: {} }) } }`,
		`const drained = await run(G.den.drain(T.Settling, G.den.workers(T.Settling, handlers), settler, 10000))`,
		`const db = new pg.Client()`,
		`await db.connect()`,
		`const stored = async () => ({ heads: (await db.query('SELECT doc::text AS doc, phase FROM "${root}"."Head" ORDER BY 1')).rows, verdicts: (await db.query('SELECT doc::text AS doc, "check" FROM "${root}"."Verdict" ORDER BY 1, 2')).rows })`,
		`const committed = await stored()`,
		`const ended = (await db.query('SELECT c.root, c.task, c.attempt, c.holder FROM "${root}"."SettlingClaim" c JOIN "${root}"."SettlingCheckInput" i ON i.root = c.root AND i.task = c.task WHERE i.doc = 1')).rows[0]`,
		`const other = { doc: 3n, failed: [{ check: 9 }] }`,
		`const stale = await run(G.write(T.SettlingCommitCheck, { root: ended.root, task: ended.task, attempt: ended.attempt, holder: ended.holder, ...other }, settler))`,
		`const after = await stored()`,
		`const unguarded = await run(G.write(T.settle, other, settler))`,
		`const written = await stored()`,
		`await db.end()`,
		`const tagOf = (r) => r._tag === "Success" ? "Success" : r.failure._tag`,
		`const worked = drained._tag === "Success" ? drained.success.worked.map((w) => w.tag === "Ended" ? "Ended " + (w.end.tag === "ended" ? w.end.how : w.end.tag) : w.tag) : [tagOf(drained)]`,
		`console.log(JSON.stringify({ asked: tagOf(asked), worked, committed, stale: tagOf(stale), after, unguarded: tagOf(unguarded), written }))`
	],
	"\n"
)

/** The rows both strata of each document's commit wrote: document 1 cleared, document 2 returned on its two verdicts. */
const rows = {
	heads: [
		{ doc: "1", phase: 1 },
		{ doc: "2", phase: 2 }
	],
	verdicts: [
		{ doc: "2", check: 3 },
		{ doc: "2", check: 7 }
	]
} as const

/**
 * What the app prints: the request taken, both checks and both finishes ended done, each document's rows of both
 * strata, the ended attempt's second commit answered and the same rows after it, then `settle` itself answered and
 * document 3's verdict and returned head beside them.
 */
const expected: Printed = {
	asked: "Success",
	worked: ["Ended done", "Ended done", "Ended done", "Ended done"],
	committed: rows,
	stale: "Success",
	after: rows,
	unguarded: "Success",
	written: {
		heads: [...rows.heads, { doc: "3", phase: 2 }],
		verdicts: [...rows.verdicts, { doc: "3", check: 9 }]
	}
}

const sequence = (checkoutRoot: string, member: Parameters<typeof node>[3], database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-den-commit-strata-" })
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
				"each check ends once through both strata of its commit, stratum 2 reading stratum 1's rows, and an ended attempt's commit writes no row of either, rows `settle` itself writes"
			)
		})
	)

/** A flow whose task commits through a program of two strata, generated, applied and run on PostgreSQL 19. */
export const aCommitThroughAProgramOfStrataWritesEveryStratumUnderTheLease = property.exhaust(
	finite((source) =>
		source.draw(
			element([
				"two documents asked, drained, an ended attempt's commit called again, then `settle` itself"
			])
		)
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
			name: "den's contract for a commit through an app's program: every stratum's rows written in the end's call, exactly under the attempt's live lease"
		},
		box: "a Check task committing through `settle` (an insert, then a put of two branches) generated, applied, requested and drained on PostgreSQL 19",
		kept: [],
		kills: []
	}
)
