/**
 * A callee's stated rows read the rows its reader binds, on stock PostgreSQL 19 (test/fixtures/rows-binding/Web.desc,
 * the e2e fixture's Web with three queries): `matching(p)` tests each tag against `has`, its relation parameter `want`
 * bound to rows matching states over its own `p` (every tag of `p` but `zzz`); the reader `tagged(p, q)` reads
 * matching with matching's `p` bound to its own `q`, while declaring its own `p` of the same heading. The value's let is
 * the value at that read's binding (Check.Program liftedStated, letLifted), so tagged answers the items whose tags `q`
 * holds (but zzz) and whose tags its own `p` does not hold (tagged's antijoin over its own `p`): matching never reads
 * the reader's `p` (the silent wrong-rows class: a value built in the reader's scope read the reader's `p`, which here
 * answers the items `p` names, and the antijoin then removes them). Drafted, generated and applied through the public command line over the described input, then called
 * through the generated module under the site login as visitor.
 *
 * It runs the engine the Idris gate built in the checkout (compiler/compile/build/exec/grizzle-compile), a build output no
 * checkout copy a mutant runs in holds, so it states no kill: its red is the engine before liftedStated (kept case).
 *
 * Oracle: the specification, the items whose tag the bound rows hold, stated by hand over the written rows.
 */

import { writeJson } from "@bjornpagen/grizzle-text/json"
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
	grizzleDescribed,
	jsonOf,
	node,
	printedJson,
	rows
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the rows-binding test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "rows-binding",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "Web"

/** Each case: the reader's own `p`, the `q` it binds matching's `p` to, and the items the call answers. */
const cases = {
	"q red, the reader's own p blue": { p: ["blue"], q: ["red"], ids: ["1"] },
	"q blue and zzz, the reader's own p red": { p: ["red"], q: ["blue", "zzz"], ids: ["2"] },
	"q red and blue, the reader's own p blue": { p: ["blue"], q: ["red", "blue"], ids: ["1"] }
} as const
const caseNames = [
	"q red, the reader's own p blue",
	"q blue and zzz, the reader's own p red",
	"q red and blue, the reader's own p blue"
] as const satisfies ReadonlyArray<keyof typeof cases>

/** The client: one call of tagged with the case's rows, its answer's ids as one JSON line. */
const clientProgram = (p: ReadonlyArray<string>, q: ReadonlyArray<string>) =>
	Arr.join(
		[
			`import { Effect } from "effect"`,
			`import * as G from "@bjornpagen/grizzle/run"`,
			`import * as T from "./test/fixtures/e2e-v1/web.schema.g.js"`,
			`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(G.NodeDb.layer({ login: T.site, deploymentId: "rows-binding", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } }))))`,
			`const v = G.principal(T.site.roles.visitor, {})`,
			`const r = await call(G.read(T.tagged, { p: ${writeJson(jsonOf(Arr.map(p, (tag) => ({ tag }))))}, q: ${writeJson(jsonOf(Arr.map(q, (tag) => ({ tag }))))} }, v))`,
			`console.log(JSON.stringify(r._tag === "Success" ? r.success.map((row) => row.id) : [r.failure._tag, JSON.stringify(r.failure, (k, v) => (typeof v === "bigint" ? String(v) : v)).slice(0, 600)]))`
		],
		"\n"
	)

const sequence = (
	checkoutRoot: string,
	member: Parameters<typeof node>[3],
	database: string,
	which: (typeof caseNames)[number]
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-rows-binding-" })
			yield* copied(`${checkoutRoot}/test/fixtures/rows-binding/Web.desc`, `${dir}/Web.desc`)
			yield* fs.writeFileString(
				`${dir}/grizzle.config.ts`,
				`export default { modules: ["Web.schema.ts"], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] }\n`
			)
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			yield* Effect.forEach(
				[
					["migrate", "new", "grizzle.config.ts", "init"],
					["generate", "grizzle.config.ts"],
					["migrate", "grizzle.config.ts", "--lock-wait", "2"]
				],
				(argv) =>
					Effect.map(
						grizzleDescribed(checkoutRoot, dir, [`${dir}/Web.desc`], argv, member, database),
						(ran) =>
							assert.equal(
								ran.status,
								0,
								`grizzle ${Arr.join(argv, " ")}: ${Arr.join(ran.lines, "; ")}`
							)
					)
			)
			yield* rows(
				member,
				database,
				`INSERT INTO "${root}"."Item" (id, title) VALUES ('1', 'one'), ('2', 'two'), ('3', 'three')`
			)
			yield* rows(
				member,
				database,
				`INSERT INTO "${root}"."Tag" (item, tag) VALUES ('1', 'red'), ('2', 'blue'), ('3', 'zzz')`
			)
			const c = cases[which]
			const answered = yield* node(dir, clientProgram(c.p, c.q), [], member, database, asSuperuser)
			assert.equal(answered.status, 0, `the client: ${Arr.join(answered.lines, "; ")}`)
			assert.deepEqual(
				printedJson(answered),
				jsonOf(c.ids),
				"tagged answers the items whose tags q holds (but zzz) and its own p does not, matching reading q, never the reader's p"
			)
		})
	)

/** tagged drafted, generated, applied and read through packages/run on stock PostgreSQL 19. */
export const aCalleesStatedRowsReadTheRowsItsReaderBinds = property.exhaust(
	finite((source) => source.draw(element(caseNames))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			(which) =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						yield* dropRoles(clone.member, clone.name, root)
						yield* sequence(checkoutRoot, clone.member, clone.name, which).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, root))
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "the items whose tag q holds (but zzz) and the reader's own p does not, stated by hand"
		},
		box: "a reader binding a callee's p to its own q beside its own p of the same heading, three choices of p and q",
		kept: [],
		kills: []
	}
)
