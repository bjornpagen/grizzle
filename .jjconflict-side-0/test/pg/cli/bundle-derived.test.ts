/**
 * A publication of a derived relation read through its barrier view on stock PostgreSQL 19 (lane N-PUBTS, E2): Pdb
 * publishes BookAuthor, each book with its author's name (a join of Book and Author), as `bookAuthors` to Cdb's reader,
 * and Cdb imports it as Shelf, read whole by the reader's declared scan `shelves`, both written by the TypeScript API
 * (test/unit/schema/publish.fixtures.ts's derivedBundleExports, as files). `grizzle generate`, `grizzle migrate new`
 * and `grizzle migrate` install both:
 *
 * - Pdb's source view's body is BookAuthor's planned read, and its publisher role reads Book and Author through it;
 * - the reader reads the join's rows through its barrier view, and is refused the source view and Book (42501);
 * - `shelves`'s statement under its generated advice (the publisher's planned read's, re-rooted into the barrier view's
 *   body subplan) is planned as advised: every item matched, none failed, nothing PostgreSQL scanned unadvised;
 * - a principal Pdb does not offer `bookAuthors` to, reading `shelves`, is refused at generate (GZ1102).
 *
 * Oracle: the specification, Ddl.Published's DerivedSource and Plan.Project's import advice.
 */

import { readCanonical } from "@bjornpagen/grizzle-engine/protocol"
import { assert, unorderedEqual } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, Option, Predicate, String as Str } from "effect"
import * as Pg from "pg"
import { asSuperuser, dropRoles, grizzle, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the derived bundle test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "bundle-derived",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

/** Pdb.bookAuthors' definition digest, the pin Cdb's import states (the engine's GZ1110 names it for any other). */
const pinned = "c38525076625464816240b9734bee6250fd28f8f3e3b716db1d1b094e29cf2df"
/** Pdb.bookEditions' definition digest. */
const pinnedEditions = "debc3cc1247c3065f8307d9acbd4607469709dce673b022cbd5bb4b67bf11e12"

const config = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["consumer.schema.ts", "grants.schema.ts", "publisher.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

const publisher = `import * as g from "@bjornpagen/grizzle/schema"

export const Author = g.relation("Author", { id: g.int4, name: g.int4 }, (a) => [a.id])
export const Book = g.relation("Book", { id: g.int4, author: g.int4 }, (b) => [b.id])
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
export const Edition = g.relation("Edition", { book: g.int4, year: g.int4, pages: g.int4 }, (e) => [e.book, e.year])
export const BookEdition = g.derivedRelationKeyed(
	"BookEdition",
	(r) => {
		const { b, e } = r.vars({ b: Book, e: Edition })
		return r
			.atom(Edition, { book: e.book, year: e.year, pages: e.pages })
			.atom(Book, { id: e.book, author: b.author })
			.project({ book: e.book, year: e.year, author: b.author })
	},
	(t) => [t.book, t.year]
)
export const bookAuthors = g.publish("bookAuthors", BookAuthor, (t) => [t.book, t.name])
export const bookEditions = g.publish("bookEditions", BookEdition, (t) => [t.book, t.year, t.author])
export const Pdb = g.schema("Pdb", [Author, Book, BookAuthor, Edition, BookEdition], [bookAuthors, bookEditions])
export const editor = g.principal("editor", Pdb, [], [], [], [], [], [], [], [])
export const editor_app = g.loginRole("editor_app", Pdb, [editor], 4, 10_000)
`

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * A query of Pdb's that no principal serves, refused in Pdb (GZ0090). Cdb imports Pdb's derived publications, whose
 * plans Pdb's own lowering makes: Pdb's refusal stands at Pdb's node alone (it once stood in Cdb's answer too, at a
 * path of Pdb's description, an internal error: QTI-service's paired generate, putAdvanced).
 */
const orphan = `
export const orphan = g
	.query("orphan", Pdb)
	.scans(Book)
	.rule((r) => {
		const { b } = r.vars({ b: Book })
		return r.atom(Book, { id: b.id, author: b.author }).project({ id: b.id })
	})
`

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** Pdb's grants of both publications to Cdb's reader, in a module importing both sides. */
const grants = `import * as g from "@bjornpagen/grizzle/schema"
import { reader } from "./consumer.schema.ts"
import { bookAuthors, bookEditions } from "./publisher.schema.ts"

export const bookAuthorsGrant = g.grant(bookAuthors, [reader])
export const bookEditionsGrant = g.grant(bookEditions, [reader])
`

const consumer = (stranger: boolean) => `import * as g from "@bjornpagen/grizzle/schema"
import { bookAuthors, bookEditions } from "./publisher.schema.ts"

export const Shelf = g.import(
	"Shelf",
	{ publication: bookAuthors, definition: g.pinnedDigest("${pinned}") },
	(p) => [p.book, p.name],
	(s) => [s.book]
)
export const Printing = g.import(
	"Printing",
	{ publication: bookEditions, definition: g.pinnedDigest("${pinnedEditions}") },
	(p) => [p.book, p.year, p.author],
	(s) => [s.book, s.year]
)
export const Cdb = g.schema("Cdb", [Shelf, Printing], [])
export const shelves = g
	.query("shelves", Cdb)
	.scans(Shelf)
	.rule((r) => {
		const { s } = r.vars({ s: Shelf })
		return r.atom(Shelf, { book: s.book, name: s.name }).project({ book: s.book, name: s.name })
	})
export const shelf = g
	.query("shelf", Cdb)
	.params({ book: g.int4 })
	.rule((r, p) => {
		const { s } = r.vars({ s: Shelf })
		return r.atom(Shelf, { book: p.book, name: s.name }).project({ book: p.book, name: s.name })
	})
export const printings = g
	.query("printings", Cdb)
	.params({ book: g.int4 })
	.rule((r, p) => {
		const { s } = r.vars({ s: Printing })
		return r.atom(Printing, { book: p.book, year: s.year, author: s.author }).project({ book: p.book, year: s.year, author: s.author })
	})
export const reader = g.principal("reader", Cdb, [], [shelves, shelf, printings], [], [], [], [], [], [])
export const reader_app = g.loginRole("reader_app", Cdb, [reader], 4, 10_000)
${stranger ? `export const stranger = g.principal("stranger", Cdb, [], [shelves], [], [], [], [], [], [])\nexport const stranger_app = g.loginRole("stranger_app", Cdb, [stranger], 4, 10_000)\n` : ""}`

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

/** A statement's SQLSTATE, run as `role`, or "ok". */
const stateAs = (client: Pg.Client, role: string, sql: string) =>
	Effect.gen(function* () {
		yield* Effect.promise(() => client.query(`SET ROLE "${role}"`))
		const state = yield* Effect.promise(() =>
			client.query(sql).then(
				() => "ok",
				(e: unknown) => (e instanceof Pg.DatabaseError ? String(e.code) : "no server error")
			)
		)
		yield* Effect.promise(() => client.query("RESET ROLE"))
		return state
	})

/** A JSON string literal at the start of a text, its escapes whole. */
const JSON_STRING_LITERAL = regex('^"(?:[^"\\\\]|\\\\.)*"', "u")

/**
 * The relations of a plan's generated NO_GATHER, captured: every relation PostgreSQL planned is named there, each one
 * the advice must state too.
 */
const NO_GATHER = regex("NO_GATHER\\(([^)]*)\\)", "u")

/** One string member of a generated program's text, after `key: "` past `from`: the JSON string's value. */
const stringAfter = (text: string, from: string, key: string): string => {
	const at = Str.indexOf(from)(text)
	assert.ok(at._tag === "Some", `the generated module holds ${from}`)
	const rest = Str.slice(at.value)(text)
	const start = Str.indexOf(`${key}: "`)(rest)
	assert.ok(start._tag === "Some", `${from} states ${key}`)
	const literal = JSON_STRING_LITERAL.exec(Str.slice(start.value + key.length + 2)(rest))
	assert.ok(literal !== null, `${from}'s ${key} is a string`)
	const value = readCanonical(literal[0])
	return value.kind === "read" && Predicate.isString(value.value)
		? value.value
		: assert.fail(`${key}: ${literal[0]}`)
}

/**
 * A program of the generated module planned under its generated advice (a statement of parameters as its generic
 * plan): each advice item matched, and every relation PostgreSQL planned named in it. Its plan's lines.
 */
const advised = (client: Pg.Client, module: string, program: string) =>
	Effect.gen(function* () {
		const text = stringAfter(module, `name: "${program}"`, "text")
		const advice = stringAfter(module, `name: "${program}"`, "advice")
		yield* Effect.promise(() =>
			client.query({
				text: "SELECT pg_catalog.set_config('pg_plan_advice.advice', $1, false)",
				values: [advice]
			})
		)
		const explained = yield* Effect.promise(() =>
			client.query({
				text: `EXPLAIN (COSTS OFF, GENERIC_PLAN, PLAN_ADVICE) ${text}`,
				rowMode: "array"
			})
		)
		const lines = Arr.map(explained.rows, (r: ReadonlyArray<unknown>) => String(r[0]))
		const supplied = Arr.filter(lines, Str.includes("/*"))
		assert.ok(
			supplied.length > 0,
			`${program} is planned under its advice: ${Arr.join(lines, "\n")}`
		)
		assert.ok(
			Arr.every(supplied, (l) => Str.includes("/* matched */")(l)),
			`${program}: every advice item matched, none failed: ${Arr.join(lines, "\n")}`
		)
		const generatedAt = Arr.findFirstIndex(lines, Str.includes("Generated Plan Advice"))
		assert.ok(generatedAt._tag === "Some", "PostgreSQL states the plan's advice")
		const generatedText = Arr.join(Arr.map(Arr.drop(lines, generatedAt.value + 1), Str.trim), " ")
		const planned = NO_GATHER.exec(generatedText)
		assert.ok(planned !== null, `PostgreSQL names the relations it planned: ${generatedText}`)
		const suppliedText = Arr.join(Arr.map(supplied, Str.trim), " ")
		assert.ok(
			Arr.every(
				Arr.filter(Str.split(" ")(planned[1]), (w) => w !== ""),
				(w) => Str.includes(`NO_GATHER(${w})`)(suppliedText)
			),
			`${program}: nothing PostgreSQL planned is unadvised: ${Arr.join(lines, "\n")}`
		)
		return lines
	})

const sequence = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-derived-" })
			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, config)
			yield* fs.writeFileString(`${dir}/publisher.schema.ts`, publisher)
			yield* fs.writeFileString(`${dir}/grants.schema.ts`, grants)
			yield* fs.writeFileString(`${dir}/consumer.schema.ts`, consumer(false))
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

			yield* q(
				`INSERT INTO "Pdb"."Author" (id, name) VALUES (1, 100), (2, 200) ON CONFLICT DO NOTHING`
			)
			yield* q(
				`INSERT INTO "Pdb"."Book" (id, author) VALUES (10, 1), (11, 1), (12, 2) ON CONFLICT DO NOTHING`
			)
			yield* q(
				`INSERT INTO "Pdb"."Edition" (book, year, pages) VALUES (10, 2001, 300), (10, 2010, 320), (12, 2005, 90) ON CONFLICT DO NOTHING`
			)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			const barriers = yield* q(
				`SELECT quote_ident(n.nspname) || '.' || quote_ident(c.relname) FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace JOIN pg_catalog.pg_attribute AS a ON a.attrelid = c.oid WHERE c.relkind = 'v' AND n.nspname = '__grizzle__Cdb__imports' AND a.attname = 'name' ORDER BY 1`
			)
			const [shelfView = ""] = barriers
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			const client = yield* session(member, database)
			const reader = "r__Cdb__reader"
			yield* Effect.promise(() => client.query(`SET ROLE "${reader}"`))
			const read = yield* Effect.promise(() =>
				client.query({
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
					text: `SELECT book, name FROM "__grizzle__Cdb__imports"."reader__Shelf" ORDER BY book`,
=======
					text: `SELECT book, name FROM ${shelfView} ORDER BY book`,
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
					text: `SELECT book, name FROM ${shelfView} ORDER BY book`,
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
					text: `SELECT book, name FROM ${shelfView} ORDER BY book`,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					rowMode: "array"
				})
			)
			yield* Effect.promise(() => client.query("RESET ROLE"))
			unorderedEqual(
				Arr.map(read.rows, (r: ReadonlyArray<unknown>) => Arr.join(Arr.map(r, String), "|")),
				["10|100", "11|100", "12|200"],
				`the reader reads the derived relation's rows through its barrier view: ${Arr.join(
					Arr.map(read.rows, (r: ReadonlyArray<unknown>) => Arr.join(Arr.map(r, String), "|")),
					", "
				)}`
			)
			const source = yield* stateAs(
				client,
				reader,
				`SELECT book FROM "__grizzle__Pdb__published"."bookAuthors"`
			)
			assert.equal(source, "42501", "the reader is refused the source view")
			const book = yield* stateAs(client, reader, `SELECT id FROM "Pdb"."Book"`)
			assert.equal(book, "42501", "the reader is refused Book")

			const manifest = yield* fs.readFileString(`${dir}/grizzle.generated.json`)
			const files = readCanonical(Str.trimEnd(manifest))
			const paths =
				files.kind === "read" &&
				Predicate.isObject(files.value) &&
				Predicate.hasProperty(files.value, "files") &&
				Arr.isArray(files.value.files)
					? Arr.filter(files.value.files, Predicate.isString)
					: assert.fail(`grizzle.generated.json: ${manifest}`)
			const texts = yield* Effect.forEach(Arr.filter(paths, Str.endsWith(".js")), (p) =>
				fs.readFileString(`${dir}/${p}`)
			)
			const module = Arr.findFirst(texts, Str.includes('name: "shelves"'))
			assert.ok(module._tag === "Some", "a generated module holds shelves")
			/** The primary key index of `table`, as the installation named it and a plan prints it. */
			const keyIndexOf = (table: string) =>
				Effect.map(
					q(
						`SELECT pg_catalog.quote_ident(i.relname) FROM pg_catalog.pg_index x JOIN pg_catalog.pg_class i ON i.oid = x.indexrelid WHERE x.indrelid = '${table}'::regclass AND x.indisprimary`
					),
					(names) =>
						Option.getOrElse(Arr.head(names), () => assert.fail(`${table} has a primary key`))
				)
			const bookKey = yield* keyIndexOf(`"Pdb"."Book"`)
			const editionKey = yield* keyIndexOf(`"Pdb"."Edition"`)
			yield* Effect.promise(() => client.query(`LOAD 'pg_plan_advice'`))
			const shelves = yield* advised(client, module.value, "shelves")
			const shelf = yield* advised(client, module.value, "shelf")
			assert.ok(
				Arr.some(shelf, (l) => Str.includes(`Index Scan using ${bookKey}`)(l)) &&
					Arr.some(shelf, (l) => Str.includes("Index Cond")(l)),
				`the keyed read seeks Book's key index: ${Arr.join(shelf, "\n")}`
			)
			assert.ok(
				!Arr.some(shelf, (l) => Str.includes("Seq Scan")(l)),
				`the keyed read scans no table: ${Arr.join(shelf, "\n")}`
			)
			const printings = yield* advised(client, module.value, "printings")
			assert.ok(
				Arr.some(printings, (l) => Str.includes(`Index Scan using ${editionKey}`)(l)) &&
					Arr.some(printings, (l) => Str.includes("Index Cond")(l)) &&
					!Arr.some(printings, (l) => Str.includes("Seq Scan")(l)),
				`a read binding a prefix of the key walks Edition's key index as a range: ${Arr.join(printings, "\n")}`
			)
			assert.ok(shelves.length > 0, "the whole read is planned")

			yield* fs.writeFileString(`${dir}/consumer.schema.ts`, consumer(true))
			const refused = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(
				refused.status,
				1,
				`a principal not offered the publication: ${Arr.join(refused.lines, "; ")}`
			)
			assert.ok(
				Arr.some(refused.lines, (l) => Str.includes("GZ1102")(l) && Str.includes("stranger")(l)),
				`it is refused GZ1102, naming it: ${Arr.join(refused.lines, "; ")}`
			)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

			yield* fs.writeFileString(`${dir}/consumer.schema.ts`, consumer(false))
			yield* fs.writeFileString(`${dir}/publisher.schema.ts`, publisher + orphan)
			const orphaned = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(
				orphaned.status,
				1,
				`a publisher's refused query refuses the request: ${Arr.join(orphaned.lines, "; ")}`
			)
			assert.ok(
				orphaned.lines.length > 0 &&
					Arr.every(
						orphaned.lines,
						(l) => Str.startsWith("publisher.schema.ts:")(l) && Str.includes("GZ0090")(l)
					),
				`it is refused at Pdb's query alone, never in Cdb's answer: ${Arr.join(orphaned.lines, "; ")}`
			)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		})
	)

/** An importer reads a publication of a derived relation through its barrier view, fully advised, on PostgreSQL 19. */
export const aDerivedPublicationIsReadThroughItsBarrierView = property.exhaust(
	finite((source) => source.draw(element(["Pdb publishing BookAuthor to Cdb"]))),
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
			name: "Ddl.Published's DerivedSource and Plan.Project's import advice"
		},
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		box: "a publisher of a derived relation and its consumer written by the TypeScript API, generated, drafted and migrated on a fresh database",
=======
		box: "a publisher of a derived relation and its consumer written by the TypeScript API, generated, drafted and migrated on a fresh database; then a query of the publisher no principal serves, refused at the publisher alone",
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		box: "a publisher of a derived relation and its consumer written by the TypeScript API, generated, drafted and migrated on a fresh database; then a query of the publisher no principal serves, refused at the publisher alone",
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		box: "a publisher of a derived relation and its consumer written by the TypeScript API, generated, drafted and migrated on a fresh database; then a query of the publisher no principal serves, refused at the publisher alone",
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		kept: [],
		kills: [
			{
				file: "compiler/plan/src/Grizzle/Plan/Project.idr",
				original: "DerivedImport items _ => NoGatherItem view :: map (rerootItem v.name) items",
				replacement: "DerivedImport items _ => NoGatherItem view :: items",
				why: "The publisher's advice is not re-rooted: its targets name relations of the reader's statement, not the barrier view's subplan."
			}
		]
	}
)
