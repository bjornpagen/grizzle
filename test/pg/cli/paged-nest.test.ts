/**
 * Nested children of a keyset page and of a write's read-back on stock PostgreSQL 19, through the public command line
 * and the module it generates (test/fixtures/paged-nest, the shape of QTI-service's `keysOfKind` and of its writes'
 * nested replies), drafted, generated and applied to a fresh database. `keysOfKind` pages a kind's keys two at a time
 * in identifier order, each key with its latest change: every page answers exactly its own keys, each with its own
 * latest change (a key of no change none), and no child row of a key of another page, of another kind, or of the row
 * past the page its statement reads to learn whether more follow. `record` writes a key's change and reads the key back
 * with its changes in seq order and its latest change, both children answered by the write function over its
 * read-back's rows; a key the store does not hold reads back no row.
 *
 * It runs the engine the Idris gate built in the checkout (compiler/build/exec/grizzle-compile), a build output no
 * checkout copy a mutant runs in holds, so it states no kill: its red is the engine before paged and read-back children
 * (GZ0090 "planning a paged read with nested children", "planning a nested read-back").
 *
 * Oracle: a second implementation, the written rows read in JavaScript: each page's keys and each key's changes and
 * latest change computed from them.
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
	printedJson,
	rows
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the paged-nest test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "paged-nest",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "Keys"

/** A written change: its key (kind, identifier), its seq, the seq of the change before it (0 for none) and its version. */
interface Change {
	readonly kind: number
	readonly identifier: string
	readonly seq: number
	readonly prior: number
	readonly version: number
}

/** The keys: kind 1's five (out of identifier order), kind 2's two, whose identifiers interleave kind 1's. */
const keys: ReadonlyArray<readonly [number, string]> = [
	[1, "e"],
	[1, "b"],
	[1, "d"],
	[1, "a"],
	[1, "c"],
	[2, "b"],
	[2, "cc"]
]

/** A chain of `n` changes of a key, seq 1..n, each naming the one before as its prior. */
const chain = (kind: number, identifier: string, n: number, base: number): ReadonlyArray<Change> =>
	Array.from({ length: n }, (_, prior) => ({
		kind,
		identifier,
		seq: prior + 1,
		prior,
		version: base + prior + 1
	}))

/** Every key's changes but kind 1's `d`, which has none: each kind 2 key's latest change outranks its namesake's. */
const changes: ReadonlyArray<Change> = [
	...chain(1, "a", 2, 100),
	...chain(1, "b", 1, 200),
	...chain(1, "c", 3, 300),
	...chain(1, "d", 0, 400),
	...chain(1, "e", 2, 500),
	...chain(2, "b", 4, 900),
	...chain(2, "cc", 1, 950)
]

/** The change `record` writes: kind 1's `c`'s fourth, after its third. */
const recorded: Change = { kind: 1, identifier: "c", seq: 4, prior: 3, version: 399 }

/** The page size: kind 1's five keys are three pages, the last of one key. */
const size = 2

/** A key's latest change in `written`: the one no change of its key names as its prior. */
const latestOf = (written: ReadonlyArray<Change>, kind: number, identifier: string) => {
	const own = Arr.filter(written, (c) => c.kind === kind && c.identifier === identifier)
	return Arr.map(
		Arr.filter(own, (c) => !Arr.some(own, (d) => d.prior === c.seq)),
		(c) => ({ seq: String(c.seq), version: String(c.version) })
	)
}

/** The model's pages of kind 1, as the client prints them: each page's rows, each key with its latest change. */
const pagesOf = (written: ReadonlyArray<Change>) => {
	const ids = Arr.sort(
		Arr.map(
			Arr.filter(keys, ([k]) => k === 1),
			([, id]) => id
		),
		(a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
	)
	return Arr.map(Arr.chunksOf(ids, size), (page) =>
		Arr.map(page, (identifier) => ({
			identifier,
			kind: 1,
			latest: latestOf(written, 1, identifier)
		}))
	)
}

/** The model's read-back of a key after `record`: the key with its changes in seq order and its latest change. */
const readBackOf = (written: ReadonlyArray<Change>, kind: number, identifier: string) =>
	Arr.some(keys, ([k, id]) => k === kind && id === identifier)
		? [
				{
					identifier,
					kind,
					changes: Arr.map(
						Arr.sort(
							Arr.filter(written, (c) => c.kind === kind && c.identifier === identifier),
							(a: Change, b: Change) => (a.seq < b.seq ? -1 : a.seq > b.seq ? 1 : 0)
						),
						(c) => ({ seq: String(c.seq), version: String(c.version) })
					),
					latest: latestOf(written, kind, identifier)
				}
			]
		: []

/** The answers the client prints: kind 1's pages, `record`'s read-back of `c` and of a key not stored, then the pages again. */
const expected: Printed = {
	limited: [
		[],
		[{ identifier: "a" }, { identifier: "b" }],
		Arr.map(["a", "b", "c", "d", "e"], (identifier) => ({ identifier }))
	],
	before: pagesOf(changes),
	recorded: readBackOf([...changes, recorded], 1, "c"),
	absent: readBackOf([...changes, recorded, { ...recorded, identifier: "zz" }], 1, "zz"),
	after: pagesOf([...changes, recorded])
}

/** The project (test/fixtures/paged-nest) in `dir`: its configuration and schema, the checkout's packages. */
const projectAt = Effect.fn("projectAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	const fixture = `${checkoutRoot}/test/fixtures/paged-nest`
	yield* copied(`${fixture}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
	yield* copied(`${fixture}/paged-nest.schema.ts`, `${dir}/paged-nest.schema.ts`)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

/**
 * Kind 1's pages through the module generated in `dir`, each read after the last one's cursor until its edge is the
 * end, run by a child of this process's own Node as an application runs it; then `record` of `c`'s fourth change and of
 * a change of the unstored `zz`, each its read-back; then the pages again. One JSON line, each answer (bigints as text)
 * or the failure's tag.
 */
const clientProgram = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./paged-nest.schema.g.js"`,
		`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(G.NodeDb.layer({ login: T.clerks, deploymentId: "paged-nest", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } }))))`,
		`const p = G.principal(T.clerks.roles.clerk, {})`,
		`const pages = async () => { const out = []; let from = { tag: "First" }; for (let n = 0; n < 10; n++) { const r = await call(G.page(T.keysOfKind, { input: { kind: 1 }, size: ${size}, from }, p)); if (r._tag !== "Success") return r._tag; out.push(r.success.rows); if (r.success.after.tag === "End") return out; from = { tag: "After", cursor: r.success.after.cursor } } return "unending" }`,
		`const recordOf = async (identifier, change) => { const r = await call(G.write(T.record, { kind: 1, identifier, changes: [change] }, p)); return r._tag === "Success" ? r.success.key : r._tag }`,
		`const out = { limited: [] }`,
		`for (const count of [0n, 2n, 4294967296n]) { const r = await call(G.snapshot(T.firstKeys, { kind: 1, count }, p)); out.limited.push(r._tag === "Success" ? r.success.first : r._tag) }`,
		`out.before = await pages()`,
		`out.recorded = await recordOf("c", { kind: 1, identifier: "c", seq: ${recorded.seq}n, prior: ${recorded.prior}n, version: ${recorded.version}n })`,
		`out.absent = await recordOf("zz", { kind: 1, identifier: "zz", seq: ${recorded.seq}n, prior: ${recorded.prior}n, version: ${recorded.version}n })`,
		`out.after = await pages()`,
		`console.log(JSON.stringify(out, (_, v) => (typeof v === "bigint" ? String(v) : v)))`
	],
	"\n"
)

const sequence = (checkoutRoot: string, member: Parameters<typeof node>[3], database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-paged-nest-" })
			yield* projectAt(checkoutRoot, dir)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)
			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.equal(applied.status, 0, `migrate: ${Arr.join(applied.lines, "; ")}`)
			yield* rows(
				member,
				database,
				`INSERT INTO "${root}"."Key" (kind, identifier) VALUES ${Arr.join(
					Arr.map(keys, ([k, id]) => `(${k}, '${id}')`),
					", "
				)}`
			)
			yield* rows(
				member,
				database,
				`INSERT INTO "${root}"."Change" (kind, identifier, seq, prior, version) VALUES ${Arr.join(
					Arr.map(
						changes,
						(c) => `(${c.kind}, '${c.identifier}', ${c.seq}, ${c.prior}, ${c.version})`
					),
					", "
				)}`
			)
			const answered = yield* node(dir, clientProgram, [], member, database, asSuperuser)
			assert.equal(answered.status, 0, `the client: ${Arr.join(answered.lines, "; ")}`)
			assert.deepEqual(
				printedJson(answered),
				jsonOf(expected),
				"each page answers its own keys, each with its own latest change; each read-back its key with its changes"
			)
		})
	)

/** keysOfKind paged and record's read-back, drafted, generated, applied and called on stock PostgreSQL 19. */
export const aPageAndAReadBackAnswerTheirOwnRowsChildrenThroughTheGeneratedModule =
	property.exhaust(
		finite((source) =>
			source.draw(element(["kind 1's keys in three pages, a key's change recorded"]))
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
				kind: "second-implementation",
				name: "each page's keys and each key's changes and latest change computed in JavaScript from the written rows"
			},
			box: "a keyset page of keys with a nested latest change, and a write's read-back with nested changes: generated, applied, called on PostgreSQL 19",
			kept: [],
			kills: []
		}
	)
