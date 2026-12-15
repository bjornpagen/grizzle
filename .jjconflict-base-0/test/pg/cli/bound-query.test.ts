/**
 * A QTI filter driver on stock PostgreSQL 19, through the public command line and the module it generates: QTI's
 * ownerMeets (qti-pie qti-history/src/filters.ts:701), a query of a text clause relation parameter, bound to its
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
 * reader's own clauses (`ownerMeets.bind({ clauses: p.clauses })`) and read as an atom (test/fixtures/bound-query),
=======
 * reader's own clauses (`.over([ownerMeets], {})`) and read as an atom (test/fixtures/bound-query),
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 * reader's own clauses (`.over([ownerMeets], {})`) and read as an atom (test/fixtures/bound-query),
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
 * reader's own clauses (`.over([ownerMeets], {})`) and read as an atom (test/fixtures/bound-query),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * drafted, generated and applied to a fresh database; the writer stores each key's owners and its live entries, and
 * each clause's read answers exactly the keys whose owner at their owner change meets it, as ownerMeets read alone and
 * joined by hand to LiveEntry answers them.
 *
 * It runs the engine the Idris gate built in the checkout (compiler/compile/build/exec/grizzle-compile), a build output no
 * checkout copy a mutant runs in holds, so it states no kill: that copy has no engine to draft with.
 *
 * Oracle: the specification, a reader's rule unfolded through the bound query's rule (π(R ⋈ π(S)) = π(R ⋈ S)): the
 * expected keys are stated by hand over the written rows.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option } from "effect"
import { asSuperuser, copied, dropRoles, grizzle, node } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the bound-query test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "bound-query",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "FilterReads"

/** The project (test/fixtures/bound-query) in `dir`: its configuration and schemas, the checkout's packages. */
const projectAt = Effect.fn("projectAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	const fixture = `${checkoutRoot}/test/fixtures/bound-query`
	yield* fs.makeDirectory(`${dir}/qti`)
	for (const file of yield* fs.readDirectory(`${fixture}/qti`)) {
		yield* copied(`${fixture}/qti/${file}`, `${dir}/qti/${file}`)
	}
	yield* copied(`${fixture}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

/** Each clause and the keys its read answers (an owner `bob`, owners from `c`, `a`'s old owner, a title clause), and each owner and the keys ownedBy answers through ownerIs's parameter `a0_1` (B23). */
const expected =
	'{"write":"Success","reads":[["owner eq bob",["b"]],["owner ge c",["a","c"]],["owner eq alice",[]],["title eq x",[]]],"owners":[["zed",["a"]],["alice",[]],["bob",["b"]]]}'

/**
 * The write, then each clause's read through the module generated in `dir`, run by a child of this process's own Node
 * as an application runs it: one JSON line, each clause and its answer, or the failure's tag.
 */
const clientProgram = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./qti/FilterReads.schema.g.js"`,
		`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(G.NodeDb.layer({ login: T.filters_app, deploymentId: "bound-query", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } }))))`,
		`const p = G.principal(T.filters_app.roles.filters_app_reader, {})`,
		`const w = await call(G.write(T.filterRowsWrite, { DocumentOwner: [{ identifier: "a", owner: "alice", seq: 1n }, { identifier: "a", owner: "zed", seq: 2n }, { identifier: "b", owner: "bob", seq: 1n }, { identifier: "c", owner: "carol", seq: 3n }], LiveEntry: [{ identifier: "a", hasOwner: true, ownerSeq: 2n }, { identifier: "b", hasOwner: true, ownerSeq: 1n }, { identifier: "c", hasOwner: true, ownerSeq: 3n }, { identifier: "d", hasOwner: false, ownerSeq: 0n }] }, p))`,
		`const clauses = { "owner eq bob": ["owner", "eq", "bob"], "owner ge c": ["owner", "ge", "c"], "owner eq alice": ["owner", "eq", "alice"], "title eq x": ["title", "eq", "x"] }`,
		`const out = { write: w._tag, reads: [] }`,
		`for (const [label, [field, op, value]] of Object.entries(clauses)) { const r = await call(G.read(T.ownedMeeting, { clauses: [{ field, op, value }] }, p)); out.reads.push([label, r._tag === "Success" ? r.success.map((row) => row.identifier).sort() : r._tag]) }`,
		`out.owners = []`,
		`for (const who of ["zed", "alice", "bob"]) { const r = await call(G.read(T.ownedBy, { who }, p)); out.owners.push([who, r._tag === "Success" ? r.success.map((row) => row.identifier).sort() : r._tag]) }`,
		`console.log(JSON.stringify(out))`
	],
	"\n"
)

const sequence = (checkoutRoot: string, member: Parameters<typeof node>[3], database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-bound-query-" })
			yield* projectAt(checkoutRoot, dir)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.deepEqual(
				[drafted.status, ...drafted.lines],
				[0, `migrations/${root}/1_init`],
				"migrate new drafts the bound query's reader"
			)
			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.deepEqual(
				[applied.status, ...applied.lines],
				[0, `migrations/${root}/1_init applied`],
				"migrate applies it"
			)
			const answered = yield* node(dir, clientProgram, [], member, database, asSuperuser)
			assert.equal(answered.status, 0, `the client: ${Arr.join(answered.lines, "; ")}`)
			assert.equal(
				Arr.last(answered.lines).pipe(Option.getOrElse(() => "")),
				expected,
				"each clause answers the keys whose owner at their owner change meets it"
			)
		})
	)

/** ownerMeets bound to its reader's clauses, drafted, generated, applied and read on stock PostgreSQL 19. */
export const aQueryBoundToItsReadersRelationParameterIsReadAsAnAtomOnPostgres = property.exhaust(
	finite((source) => source.draw(element(["QTI's ownerMeets read as an atom by its reader"]))),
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
			name: "a reader's rule unfolded through the bound query's rule; the keys stated by hand over the written rows"
		},
		box: "QTI's ownerMeets bound to its reader's clauses: drafted, generated, applied, written, read under four clauses",
		kept: [],
		kills: []
	}
)
