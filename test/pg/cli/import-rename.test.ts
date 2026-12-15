/**
 * A consumer renaming its import while a generation reading it is still served, run as the command line
 * runs it (the checkout's bin over the engine the Idris gate built, a fresh database of stock PostgreSQL 19, as the
 * bootstrap superuser): Pal publishes Item's id and title as `items` to Cal's visitor, and Cal imports `items` and
 * reads it by key in `titled`, its visitor's one query, whose statement names the import's barrier view. A read of an
 * import is the projection it requires, and its barrier view is named by that read's content (Check.Published
 * barrierViews), never by the consumer's name for it, so:
 *
 * 1. Cal advancing with its import unchanged (its login's deadline moved: a new contract beside the committed one)
 *    drafts and migrates: the kept generation's reads are the new one's;
 * 2. Cal renaming its import while its login stays bound (the committed contract kept beside the new one) drafts and
 *    migrates: the barrier view the kept generation reads by is the one the next generation installs, unchanged;
<<<<<<< 6a86be122f8f8ec6f6b411bd379e5d4e9a0b7714
<<<<<<< 2c6f02ae12882b53de8400a4cf6bd15d420f330c
 * 3. that view still serves Item's rows, and the statement the client generated before the rename sends, run as the
 *    visitor's read role, answers them still.
=======
 * 3. that view still serves Item's rows.
>>>>>>> 91611bd80bbb85e04c2578227cddf0026e7cb64e
=======
 * 3. that view still serves Item's rows, and the statement the client generated before the rename sends, run as the
 *    visitor's read role, answers them still.
>>>>>>> c7bc5fcbd5340b88e68c7782201fdc9b051a7bf8
 *
 * Oracle: the specification, Migrate.Coordinated's retained reads and content-named barrier views (BULLDOG
 * alias-45c3028452).
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { finite } from "@bjornpagen/testing/gen"
<<<<<<< 6a86be122f8f8ec6f6b411bd379e5d4e9a0b7714
<<<<<<< 2c6f02ae12882b53de8400a4cf6bd15d420f330c
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, String as Str } from "effect"
import * as Pg from "pg"
=======
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
>>>>>>> 91611bd80bbb85e04c2578227cddf0026e7cb64e
=======
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import * as Pg from "pg"
>>>>>>> c7bc5fcbd5340b88e68c7782201fdc9b051a7bf8
import { asSuperuser, dropRoles, grizzle, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the import rename test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "import-rename",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const config = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["consumer.schema.ts", "grants.schema.ts", "publisher.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

const publisher = `import * as g from "@bjornpagen/grizzle/schema"

export const Item = g.relation("Item", { id: g.int4, title: g.int4 }, (i) => [i.id])
export const items = g.publish("items", Item, (i) => [i.id, i.title])
export const Pal = g.schema("Pal", [Item], [items])
export const editor = g.principal("editor", Pal, [], [], [], [], [], [], [], [])
export const editor_app = g.loginRole("editor_app", Pal, [editor], 4, 10_000)
`

/** Pal's grant of items to Cal's visitor, in a module importing both sides. */
const grants = `import * as g from "@bjornpagen/grizzle/schema"
import { visitor } from "./consumer.schema.ts"
import { items } from "./publisher.schema.ts"

export const itemsGrant = g.grant(items, [visitor])
`

/** Cal importing `items` as `alias`, its visitor's login `login` with deadline `millis`. */
const consumer = (
	alias: string,
	login: string,
	millis: number
) => `import * as g from "@bjornpagen/grizzle/schema"
import { items } from "./publisher.schema.ts"

export const Imported = g.import(
	"${alias}",
	{ publication: items, definition: g.sameBundle },
	(p) => [p.id, p.title],
	(z) => [z.id]
)
export const Cal = g.schema("Cal", [Imported], [])
export const titled = g
	.query("titled", Cal)
	.params({ id: g.int4 })
	.rule((r, p) => {
		const { z } = r.vars({ z: Imported })
		return r.atom(Imported, { id: p.id, title: z.title }).project({ id: p.id, title: z.title })
	})
export const visitor = g.principal("visitor", Cal, [], [titled], [], [], [], [], [], [])
export const ${login} = g.loginRole("${login}", Cal, [visitor], 4, ${String(millis)})
`

<<<<<<< 6a86be122f8f8ec6f6b411bd379e5d4e9a0b7714
<<<<<<< 2c6f02ae12882b53de8400a4cf6bd15d420f330c
/** The statement a generated client module (`*.g.js`) sends that reads Cal's imports schema, as its text. */
const clientStatement = (js: string): string => {
	const before = Option.map(Str.indexOf("__grizzle__Cal__imports")(js), (at) =>
		Str.slice(0, at)(js)
	)
	const start = Option.flatMap(before, (head) => Str.lastIndexOf('"SELECT')(head))
	if (Option.isNone(start)) {
		return assert.fail("no generated statement reads Cal's imports")
	}
	const chars: Array<string> = []
	for (let i = start.value + 1; i < js.length && js[i] !== '"'; i += 1) {
		const c = js[i] === "\\" ? js[(i += 1)] : js[i]
		chars.push(c ?? "")
	}
	return Arr.join(chars, "")
}

=======
>>>>>>> 91611bd80bbb85e04c2578227cddf0026e7cb64e
=======
/** The statement a generated client module (`*.g.js`) sends that reads Cal's imports schema, as its text. */
const clientStatement = (js: string): string => {
	const at = js.indexOf("__grizzle__Cal__imports")
	const start = js.lastIndexOf('"SELECT', at)
	const chars: Array<string> = []
	for (let i = start + 1; i < js.length && js[i] !== '"'; i += 1) {
		const c = js[i] === "\\" ? js[(i += 1)] : js[i]
		chars.push(c ?? "")
	}
	return at < 0 || start < 0
		? assert.fail("no generated statement reads Cal's imports")
		: Arr.join(chars, "")
}

>>>>>>> c7bc5fcbd5340b88e68c7782201fdc9b051a7bf8
const sequence = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-rename-" })
			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, config)
			yield* fs.writeFileString(`${dir}/publisher.schema.ts`, publisher)
			yield* fs.writeFileString(`${dir}/grants.schema.ts`, grants)
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			const at = (alias: string, login: string, millis: number) =>
				fs.writeFileString(`${dir}/consumer.schema.ts`, consumer(alias, login, millis))
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const ok = (argv: ReadonlyArray<string>) =>
				Effect.map(run(argv), (r) =>
					assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "; ")}`)
				)
			const migrate = ["migrate", "grizzle.config.ts", "--lock-wait", "2"]
			const q = (sql: string) => rows(member, database, sql)
			const importer = "Cal__importer"
			yield* at("Zone", "visitor_app", 10_000)
			yield* ok(["generate", "grizzle.config.ts"])
			yield* ok(["migrate", "new", "grizzle.config.ts", "init"])
			yield* ok(migrate)

			yield* at("Zone", "visitor_app", 12_000)
			yield* ok(["generate", "grizzle.config.ts"])
			yield* ok(["migrate", "new", "grizzle.config.ts", "deadline"])
			yield* ok(migrate)

			const views = q(
				`SELECT quote_ident(schemaname) || '.' || quote_ident(viewname) FROM pg_catalog.pg_views WHERE viewowner = '${importer}' ORDER BY 1`
			)
			const before = yield* views
			assert.equal(before.length, 1, `Cal's one barrier view: ${Arr.join(before, ", ")}`)
<<<<<<< 6a86be122f8f8ec6f6b411bd379e5d4e9a0b7714
<<<<<<< 2c6f02ae12882b53de8400a4cf6bd15d420f330c
			const previousClient = clientStatement(
				yield* fs.readFileString(`${dir}/consumer.schema.g.js`)
			)
=======
>>>>>>> 91611bd80bbb85e04c2578227cddf0026e7cb64e
=======
			const previousClient = clientStatement(
				yield* fs.readFileString(`${dir}/consumer.schema.g.js`)
			)
>>>>>>> c7bc5fcbd5340b88e68c7782201fdc9b051a7bf8
			yield* at("Area", "visitor_app", 12_000)
			yield* ok(["generate", "grizzle.config.ts"])
			yield* ok(["migrate", "new", "grizzle.config.ts", "rename"])
			yield* ok(migrate)
			assert.deepEqual(yield* views, before, "the kept generation's barrier view is the next one's")

			yield* rows(member, database, `INSERT INTO "Pal"."Item" (id, title) VALUES (1, 7)`)
			const read = yield* rows(
				member,
				database,
				`SELECT title FROM ${before[0] ?? ""} WHERE id = 1`
			)
			assert.deepEqual(read, ["7"], "Item's rows read by the kept barrier view")
<<<<<<< 6a86be122f8f8ec6f6b411bd379e5d4e9a0b7714
<<<<<<< 2c6f02ae12882b53de8400a4cf6bd15d420f330c
=======
>>>>>>> c7bc5fcbd5340b88e68c7782201fdc9b051a7bf8
			const previous = yield* Effect.acquireUseRelease(
				Effect.promise(() => {
					const client = new Pg.Client({
						host: member.socket,
						port: member.port,
						user: bootstrapSuperuser(),
						database
					})
					return client.connect().then(() => client)
				}),
				(client) =>
					Effect.promise(() =>
						client
							.query(`SET ROLE "r__Cal__visitor"`)
							.then(() => client.query({ text: previousClient, values: [1], rowMode: "array" }))
							.then(
								(r) =>
									Arr.map(r.rows, (row: ReadonlyArray<unknown>) =>
										Arr.join(Arr.map(row, String), "|")
									),
								(e: unknown) => [e instanceof Pg.DatabaseError ? String(e.code) : "no server error"]
							)
					),
				(client) => Effect.promise(() => client.end())
			)
			assert.deepEqual(
				previous,
				["1|7"],
				`the statement the client generated before the rename, run as the visitor, still answers: ${previousClient}`
			)
<<<<<<< 6a86be122f8f8ec6f6b411bd379e5d4e9a0b7714
=======
>>>>>>> 91611bd80bbb85e04c2578227cddf0026e7cb64e
=======
>>>>>>> c7bc5fcbd5340b88e68c7782201fdc9b051a7bf8
		})
	)

export const aKeptReaderReadsThroughItsImportsRename = property.exhaust(
	finite(() => "rename"),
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
						const drop = dropRoles(clone.member, clone.name, "Pal").pipe(
							Effect.andThen(dropRoles(clone.member, clone.name, "Cal"))
						)
						yield* drop
						yield* sequence(checkoutRoot, clone.member, clone.name).pipe(Effect.ensuring(drop))
					})
				),
		oracle: {
			kind: "specification",
			name: "Migrate.Coordinated's retained reads and Check.Published's content-named barrier views"
		},
		box: "Cal advancing with its import kept, then renaming it while its login is kept, on a fresh database",
		kept: [],
		kills: []
	}
)
