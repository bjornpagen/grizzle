/**
 * A publication's change set on stock PostgreSQL 19 (lane N-PUBTS, metis/analytics' incremental refresh): Pdb derives
 * BookAuthor (Book joined with Author) and declares its change set, BookAuthorChanges (`g.changesOf`: each book any
 * write reached, and `at`, the xid of the last transaction that reached it), keyed by book, with an (at, book) index
 * that is its own by definition. It publishes both to Cdb's reader, which imports them as Shelf and ShelfChanges. A
 * refresh reads `changedSince` (ShelfChanges at or above its watermark, each row with the statement's snapshot xmin,
 * `g.snapshotXmin`), then `shelf` at each key it read. `grizzle generate`, `grizzle migrate new` and `grizzle migrate` install both; Pdb's
 * writes run through the generated module (`@bjornpagen/grizzle/run`), as an application's do:
 *
 * - every write that reaches a key of BookAuthor stamps it: added books, and a removed one, whose key stays in the
 *   change set so a refresh reads it, and whose keyed read then finds no row;
 * - a slow writer that took its xid before a faster one committed, and stamps after a refresh read the faster one, is
 *   still read by the next refresh: its xid is at or above the first refresh's watermark, though below the greatest
 *   `at` that refresh read (a watermark of the greatest `at` read would lose it);
 * - a refresh reads the change set by its (at, book) index, a range of exactly the keys changed since the watermark:
 *   the same rows, with no table scanned and no row filtered away, under a change set and an export 100 times larger.
 *
 * Oracle: the specification, Plan.Catalogue's change sets and Plan.Dml's changeSetUpsert.
 */

import { readCanonical } from "@bjornpagen/grizzle-engine/protocol"
import { assert, unorderedEqual } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, Predicate, String as Str } from "effect"
import * as Pg from "pg"
import { asSuperuser, dropRoles, grizzle, node, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the change set bundle test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "bundle-changes",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const config = `import type * as g from "@bjornpagen/grizzle"

export default {
	modules: ["consumer.schema.ts", "grants.schema.ts", "publisher.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies g.Config
`

const publisher = `import * as g from "@bjornpagen/grizzle/schema"

export const Author = g.relation("Author", { id: g.int4, name: g.int4 }, (a) => [a.id])
const BookGroup = g.lockGroup("Book", { id: g.int4 }, g.anyFirstInsert, g.keyed, g.kept)
export const Book = g.mutable(BookGroup, "Book", { id: g.int4, author: g.int4 }, (b) => [b.id])
export const BookAuthor = g.derivedRelationKeyed(
	"BookAuthor",
	(r) => {
		const { b, a } = r.vars({ b: Book, a: Author })
		return r
			.atom(Book, { id: b.id, author: b.author })
			.atom(Author, { id: b.author, name: a.name })
			.project({ book: b.id, name: a.name })
	},
	(t) => [t.book]
)
export const BookAuthorChanges = g.changesOf("BookAuthorChanges", BookAuthor, { book: g.int4, at: g.int8 }, (c) => [c.book])
export const bookAuthors = g.publish("bookAuthors", BookAuthor, (t) => [t.book, t.name])
export const bookAuthorChanges = g.publish("bookAuthorChanges", BookAuthorChanges, (t) => [t.book, t.at])
export const Pdb = g.schema(
	"Pdb",
	[Author, Book, BookAuthor, BookAuthorChanges],
	[
		BookGroup,
		g.key("BookAuthorChanges_at_book", g.hidden, g.on(BookAuthorChanges, (x) => [x.at, x.book])),
		bookAuthors,
		bookAuthorChanges
	]
)
export const addBooks = g.updateProgram(
	"addBooks",
	Pdb,
	g.call,
	g.transition(Pdb).params({ books: g.tuplesOf(Book) }).changes((u, p) => [u.insert(Book, p.books)]),
	[],
	[],
	() => []
)
export const dropBooks = g.updateProgram(
	"dropBooks",
	Pdb,
	g.call,
	g.transition(Pdb).params({ books: g.keysOf(Book) }).changes((u, p) => [u.delete(Book, p.books)]),
	[],
	[],
	() => []
)
export const editor = g.principal("editor", Pdb, [], [], [addBooks, dropBooks], [], [], [g.policy(Book, g.allTuples)], [], [])
export const editor_app = g.loginRole("editor_app", Pdb, [editor], 4, 10_000)
`

const grants = `import * as g from "@bjornpagen/grizzle/schema"
import { reader } from "./consumer.schema.ts"
import { bookAuthorChanges, bookAuthors } from "./publisher.schema.ts"

export const bookAuthorsGrant = g.grant(bookAuthors, [reader])
export const bookAuthorChangesGrant = g.grant(bookAuthorChanges, [reader])
`

const consumer = `import * as g from "@bjornpagen/grizzle/schema"
import { bookAuthorChanges, bookAuthors } from "./publisher.schema.ts"

export const Shelf = g.import(
	"Shelf",
	{ publication: bookAuthors, definition: g.sameBundle },
	(p) => [p.book, p.name],
	(s) => [s.book]
)
export const ShelfChanges = g.import(
	"ShelfChanges",
	{ publication: bookAuthorChanges, definition: g.sameBundle },
	(p) => [p.book, p.at],
	(s) => [s.at, s.book]
)
export const Cdb = g.schema("Cdb", [Shelf, ShelfChanges], [])
export const changedSince = g
	.query("changedSince", Cdb)
	.params({ since: g.int8 })
	.rule((r, p) => {
		const { c } = r.vars({ c: ShelfChanges })
		return r
			.atom(ShelfChanges, { book: c.book, at: c.at })
			.select(g.ge(c.at, p.since))
			.project({ book: c.book, at: c.at, xmin: g.snapshotXmin })
	})
export const shelf = g
	.query("shelf", Cdb)
	.params({ book: g.int4 })
	.rule((r, p) => {
		const { s } = r.vars({ s: Shelf })
		return r.atom(Shelf, { book: p.book, name: s.name }).project({ book: p.book, name: s.name })
	})
export const reader = g.principal("reader", Cdb, [], [changedSince, shelf], [], [], [], [], [], [])
export const reader_app = g.loginRole("reader_app", Cdb, [reader], 4, 10_000)
`

/** The superuser's own session on the database, closed with the scope. */
const session = (member: PgMember, database: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const client = new Pg.Client({
				host: member.socket,
				port: member.port,
				user: bootstrapSuperuser(),
				database
			})
			return client.connect().then(() => client)
		}),
		(client) => Effect.promise(() => client.end())
	)

/** One string member of a generated program's text, after `key: "` past `from`: the JSON string's value. */
const stringAfter = (text: string, from: string, key: string): string => {
	const at = Str.indexOf(from)(text)
	assert.ok(at._tag === "Some", `the generated module holds ${from}`)
	const rest = Str.slice(at.value)(text)
	const start = Str.indexOf(`${key}: "`)(rest)
	assert.ok(start._tag === "Some", `${from} states ${key}`)
	const literal = /^"(?:[^"\\]|\\.)*"/u.exec(Str.slice(start.value + key.length + 2)(rest))
	assert.ok(literal !== null, `${from}'s ${key} is a string`)
	const value = readCanonical(literal[0])
	return value.kind === "read" && Predicate.isString(value.value)
		? value.value
		: assert.fail(`${key}: ${literal[0]}`)
}

/**
 * Pdb's writes through the generated module, as an application makes them: `addBooks` of `add` (each `id:author`),
 * then `dropBooks` of `drop`, each its own call as editor_app's editor. Each call's tag, one JSON line.
 */
const writerProgram = (publisherModule: string, add: ReadonlyArray<[number, number]>, drop: ReadonlyArray<number>) =>
	Arr.join(
		[
			`import { Effect } from "effect"`,
			`import * as G from "@bjornpagen/grizzle/run"`,
			`import * as T from "./${publisherModule}"`,
			`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(G.NodeDb.layer({ login: T.editor_app, deploymentId: "bundle-changes", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } }))))`,
			`const p = G.principal(Object.values(T.editor_app.roles)[0], {})`,
			`const tagOf = (r) => { if (r._tag !== "Success") console.error(String(r.failure?._tag ?? ""), JSON.stringify(r.failure, (_, v) => typeof v === "bigint" ? String(v) : v)); return r._tag }`,
			`const out = []`,
			`if (${add.length} > 0) out.push(tagOf(await call(G.write(T.addBooks, { books: [${Arr.join(Arr.map(add, ([id, author]) => `{ id: ${id}, author: ${author} }`), ", ")}] }, p))))`,
			`if (${drop.length} > 0) out.push(tagOf(await call(G.write(T.dropBooks, { books: [${Arr.join(Arr.map(drop, (id) => `{ id: ${id} }`), ", ")}] }, p))))`,
			`console.log(JSON.stringify(out))`
		],
		"\n"
	)

/** A row of a refresh: its book, its `at` and the statement's snapshot xmin. */
interface Changed {
	readonly book: number
	readonly at: bigint
	readonly xmin: bigint
}

const sequence = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-changes-" })
			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, config)
			yield* fs.writeFileString(`${dir}/publisher.schema.ts`, publisher)
			yield* fs.writeFileString(`${dir}/consumer.schema.ts`, consumer)
			yield* fs.writeFileString(`${dir}/grants.schema.ts`, grants)
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const q = (sql: string) => rows(member, database, sql)

			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)
			const migrated = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.equal(migrated.status, 0, `migrate: ${Arr.join(migrated.lines, "; ")}`)

			const manifest = yield* fs.readFileString(`${dir}/grizzle.generated.json`)
			const files = readCanonical(Str.trimEnd(manifest))
			const paths =
				files.kind === "read" &&
				Predicate.isObject(files.value) &&
				Predicate.hasProperty(files.value, "files") &&
				Arr.isArray(files.value.files)
					? Arr.filter(Arr.filter(files.value.files, Predicate.isString), Str.endsWith(".js"))
					: assert.fail(`grizzle.generated.json: ${manifest}`)
			const texts = yield* Effect.forEach(paths, (p) => Effect.map(fs.readFileString(`${dir}/${p}`), (t) => [p, t] as const))
			const publisherModule = Arr.findFirst(texts, ([, t]) => Str.includes('name: "addBooks"')(t))
			const consumerModule = Arr.findFirst(texts, ([, t]) => Str.includes('name: "changedSince"')(t))
			assert.ok(
				publisherModule._tag === "Some" && consumerModule._tag === "Some",
				`the generated modules hold the writes and the refresh: ${Arr.join(paths, ", ")}`
			)
			const changedText = stringAfter(consumerModule.value[1], 'name: "changedSince"', "text")
			const changedAdvice = stringAfter(consumerModule.value[1], 'name: "changedSince"', "advice")
			const shelfText = stringAfter(consumerModule.value[1], 'name: "shelf"', "text")
			const shelfAdvice = stringAfter(consumerModule.value[1], 'name: "shelf"', "advice")

			const writes = (add: ReadonlyArray<[number, number]>, drop: ReadonlyArray<number>) =>
				Effect.gen(function* () {
					const ran = yield* node(dir, writerProgram(publisherModule.value[0], add, drop), [], member, database, asSuperuser)
					assert.equal(ran.status, 0, `the writes: ${Arr.join(ran.lines, "; ")}`)
					assert.equal(
						Arr.last(ran.lines).pipe(Option.getOrElse(() => "")),
						`[${Arr.join(Arr.map(Arr.filter([add.length, drop.length], (n) => n > 0), () => "\"Success\""), ",")}]`,
						`each write is accepted: ${Arr.join(ran.lines, "; ")}`
					)
				})

			// the reader's session: its refresh's statements prepared under their advice, as the runtime runs them
			const reader = yield* session(member, database)
			yield* Effect.promise(() => reader.query(`LOAD 'pg_plan_advice'`))
			yield* Effect.promise(() => reader.query(`SET ROLE "r__Cdb__reader"`))
			yield* Effect.promise(() => reader.query("SET plan_cache_mode = force_generic_plan"))
			const advise = (advice: string) =>
				Effect.promise(() =>
					reader.query({ text: "SELECT pg_catalog.set_config('pg_plan_advice.advice', $1, false)", values: [advice] })
				)
			const refresh = (since: bigint) =>
				Effect.gen(function* () {
					yield* advise(changedAdvice)
					const read = yield* Effect.promise(() =>
						reader.query({ text: changedText, values: [String(since)] })
					)
					return Arr.map(
						read.rows,
						(r: Readonly<Record<string, unknown>>): Changed => ({ book: Number(r["book"]), at: BigInt(String(r["at"])), xmin: BigInt(String(r["xmin"])) })
					)
				})
			const shelfAt = (book: number) =>
				Effect.gen(function* () {
					yield* advise(shelfAdvice)
					const read = yield* Effect.promise(() =>
						reader.query({ text: shelfText, values: [book], rowMode: "array" })
					)
					return Arr.map(read.rows, (r: ReadonlyArray<unknown>) => Arr.join(Arr.map(r, String), "|"))
				})
			const watermark = (rs: ReadonlyArray<Changed>) =>
				Arr.match(rs, { onEmpty: () => assert.fail("a refresh reading rows states its watermark"), onNonEmpty: (xs) => xs[0].xmin })
			// the refresh's change-set read under its advice, executed: the plan's lines
			const refreshPlan = (since: bigint) =>
				Effect.gen(function* () {
					yield* advise(changedAdvice)
					yield* Effect.promise(() => reader.query({ text: `PREPARE refresh_probe AS ${changedText}` }))
					const explained = yield* Effect.promise(() =>
						reader.query({ text: `EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF) EXECUTE refresh_probe(${since})`, rowMode: "array" })
					)
					yield* Effect.promise(() => reader.query("DEALLOCATE refresh_probe"))
					return Arr.map(explained.rows, (r: ReadonlyArray<unknown>) => String(r[0]))
				})

			yield* q(`INSERT INTO "Pdb"."Author" (id, name) VALUES (1, 100), (2, 200)`)
			// the export's history, written before the change set's first refresh: books 1..100, each stamped long ago
			yield* q(`INSERT INTO "Pdb"."Book" (id, author) SELECT i, 1 + i % 2 FROM generate_series(1, 100) AS i`)
			yield* q(`INSERT INTO "Pdb"."BookAuthorChanges" (book, at) SELECT i, 1 FROM generate_series(1, 100) AS i`)
			const since0 = BigInt(String((yield* q(`SELECT pg_snapshot_xmin(pg_current_snapshot())::text`))[0] ?? assert.fail("the superuser reads a snapshot xmin")))

			// (1) additions and a removal, each through the generated writes: every key reached is stamped
			yield* writes([[1001, 1], [1002, 2], [1003, 1]], [7])
			const first = yield* refresh(since0)
			unorderedEqual(
				Arr.map(first, (c) => c.book),
				[7, 1001, 1002, 1003],
				`the refresh reads exactly the keys the writes reached, the removed one among them`
			)
			assert.ok(Arr.every(first, (c) => c.at >= since0), "each at or above the watermark")
			assert.deepEqual(yield* shelfAt(7), [], "the removed key's keyed read finds no row")
			assert.deepEqual(yield* shelfAt(1001), ["1001|100"], "an added key's keyed read finds its row")

			// (2) a slow writer: its xid taken before a faster write commits, its stamp made after a refresh read that write
			const slow = yield* session(member, database)
			yield* Effect.promise(() => slow.query("BEGIN"))
			const slowXid = BigInt(String((yield* Effect.promise(() => slow.query({ text: "SELECT pg_current_xact_id()::text", rowMode: "array" }))).rows[0]?.[0] ?? assert.fail("the slow writer holds an xid")))
			yield* writes([[1004, 2]], [])
			const second = yield* refresh(watermark(first))
			const fast = Arr.findFirst(second, (c) => c.book === 1004)
			assert.ok(fast._tag === "Some", "the refresh reads the faster write")
			assert.ok(slowXid < fast.value.at, "the slow writer's xid is below the greatest at the refresh read")
			const w2 = watermark(second)
			assert.ok(w2 <= slowXid, `the refresh's watermark (${w2}) is at or below the open writer's xid (${slowXid})`)
			const stamp = yield* q(
				`SELECT format('%I.%I', n.nspname, p.proname) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE p.prosrc LIKE '%"BookAuthorChanges"%' AND p.prosrc LIKE '%ON CONFLICT%'`
			)
			const stampFn = stamp[0] ?? assert.fail("the change set's function is installed")
			const stamped = yield* Effect.promise(() => slow.query(`SELECT ${stampFn}(ARRAY[1005]::int4[])`).then(() => "ok", (e: unknown) => `${stampFn}: ${String(e)}`))
			assert.equal(stamped, "ok", "the slow writer stamps its key")
			yield* Effect.promise(() => slow.query("COMMIT"))
			yield* Effect.promise(() => slow.end())
			const third = yield* refresh(w2)
			const late = Arr.findFirst(third, (c) => c.book === 1005)
			assert.ok(late._tag === "Some" && late.value.at === slowXid, "the next refresh reads the slow writer's key at its xid")

			// (3) the bound: the refresh ranges the (at, book) index over exactly the changed keys, under the export as it
			// is and under one 100 times larger
			const planAt = (since: bigint, expected: number) =>
				Effect.gen(function* () {
					const plan = yield* refreshPlan(since)
					assert.ok(
						Arr.some(plan, (l) => Str.includes("Index")(l) && Str.includes("Scan using")(l) && Str.includes("\"BookAuthorChanges")(l)) &&
							Arr.some(plan, (l) => Str.includes("Index Cond")(l) && Str.includes("at >=")(l)),
						`the refresh ranges the change set's (at, book) index: ${Arr.join(plan, "\n")}`
					)
					assert.ok(Arr.every(plan, (l) => !Str.includes("Seq Scan")(l)), `it scans no table: ${Arr.join(plan, "\n")}`)
					assert.ok(Arr.every(plan, (l) => !Str.includes("Rows Removed by Filter")(l)), `it filters no row away: ${Arr.join(plan, "\n")}`)
					assert.ok(
						Arr.some(plan, (l) => Str.includes("BookAuthorChanges")(l) && new RegExp(`actual rows=${expected}(?:\\.0+)? `, "u").test(l)),
						`it reads the ${expected} changed keys: ${Arr.join(plan, "\n")}`
					)
				})
			const before = watermark(third)
			yield* writes([[2001, 1], [2002, 2]], [])
			yield* planAt(before, 2)
			yield* q(`INSERT INTO "Pdb"."Book" (id, author) SELECT i, 1 + i % 2 FROM generate_series(10001, 20000) AS i`)
			yield* q(`INSERT INTO "Pdb"."BookAuthorChanges" (book, at) SELECT i, 1 FROM generate_series(10001, 20000) AS i`)
			yield* q(`ANALYZE "Pdb"."Book", "Pdb"."BookAuthorChanges"`)
			const grown = watermark(yield* refresh(before))
			yield* writes([[3001, 1], [3002, 2]], [])
			yield* planAt(grown, 2)
			yield* Effect.promise(() => reader.query("RESET ROLE"))
		})
	)

export const aChangeSetRefreshReadsTheKeysChangedSinceItsWatermark = property.exhaust(
	finite((source) => source.draw(element(["Pdb publishing BookAuthor and its change set to Cdb"]))),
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
						const drop = Effect.andThen(
							dropRoles(clone.member, clone.name, "Cdb"),
							dropRoles(clone.member, clone.name, "Pdb")
						)
						yield* drop
						yield* sequence(checkoutRoot, clone.member, clone.name).pipe(Effect.ensuring(drop))
					})
				),
		oracle: {
			kind: "specification",
			name: "Plan.Catalogue's change sets and Plan.Dml's changeSetUpsert"
		},
		box: "a publisher of a derived relation and its change set and their consumer written by the TypeScript API, generated, drafted and migrated on a fresh database, written through the generated module",
		kept: [],
		kills: []
	}
)
