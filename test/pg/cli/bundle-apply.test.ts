/**
 * A bundle installed by the command line (packages/cli, the engine the Idris gate built) on a fresh database of stock
 * PostgreSQL 19, as the bootstrap superuser: Pbx publishes Item's id and title as `items` to Cbx's visitor, and Cbx
 * imports `items` as Zone(id), both written by the TypeScript API (the shape of test/unit/schema/publish.fixtures.ts,
 * under roots of this test's own, each serving one login). `grizzle generate`, `grizzle migrate new` and `grizzle
 * migrate` install both in one transaction, Pbx's folder before Cbx's:
 *
 * - a refusal late in that transaction (Cbx's last file failing, after every statement of Pbx's ran) commits nothing:
 *   neither installation's schemas exist after it;
 * - the bundle adds just the declared layers, both histories, two barrier schemas and one shared extension home;
 * - Pbx's source view is owned by its publisher role, Cbx's barrier view by its import role;
 * - the visitor reads Pbx's rows through its barrier view, and is refused the source view and the relation (42501);
 * - Pbx dropping the column the offered source view reads is refused (2BP01);
 * - `grizzle migrate` again is a no-op, both folders already applied, and `grizzle migrate new` again writes no folder;
 * - Cbx advances (its login deadline changes) from its real committed history [W0]; then Pbx advances (a relation of its own
 *   added) while Cbx, holding [W0, W1], stays; a history with a folder missing between its generations ([W0, W2]) is
 *   refused, never read with an ordinal assigned by position;
 * - Cbx's import is pinned to the definition `grizzle generate` writes to publications/Pbx.json;
 * - a schema the migrating role owns outside the bundle is refused before any statement (GZ0924, naming it);
 * - Pbx changing its publication's definition is refused at its importer's stale pin (GZ1110), naming the stale pin and
 *   the new definition; Cbx's import re-pinned to the definition it names generates, and publications/Pbx.json states it
 *   (Pbx's module imports Cbx's, the recipient it names, so no project holds Pbx without Cbx).
 *
 * Oracle: the specification, apply.ts's JSDoc and Ddl.Published's header.
 */

import { readCanonical } from "@bjornpagen/grizzle-engine/protocol"
import { assert, unorderedEqual } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Order, Predicate, Result, String as Str } from "effect"
import * as Pg from "pg"
import { asSuperuser, dropRoles, grizzle, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the bundle apply test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "bundle-apply",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

/** Pbx.items' definition digest, the pin Cbx's import states (the engine's GZ1110 names it for any other). */
const pinned = "5a2df3e0d7ab5f4f5b42f35ea0b6b0b5fdd6bf028c6feecb1373a263dd5c1e6e"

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
export const Pbx = g.schema("Pbx", [Item], [items])
export const editor = g.principal("editor", Pbx, [], [], [], [], [], [], [], [])
export const editor_app = g.loginRole("editor_app", Pbx, [editor], 4, 10_000)
`

const consumer = (slaMillis: number) => `import * as g from "@bjornpagen/grizzle/schema"
import { items } from "./publisher.schema.ts"

export const Zone = g.import(
	"Zone",
	{ publication: items, definition: g.pinnedDigest("${pinned}") },
	(p) => [p.id],
	(z) => [z.id]
)
export const Cbx = g.schema("Cbx", [Zone], [])
export const visitor = g.principal("visitor", Cbx, [], [], [], [], [], [], [], [])
export const visitor_app = g.loginRole("visitor_app", Cbx, [visitor], 4, ${slaMillis})
`

/** Pbx's grant of items to Cbx's visitor, in a module importing both sides. */
const grants = `import * as g from "@bjornpagen/grizzle/schema"
import { visitor } from "./consumer.schema.ts"
import { items } from "./publisher.schema.ts"

export const itemsGrant = g.grant(items, [visitor])
`

/** The definition digests a publications file (`publications/<root>.json`) states for Pbx.items. */
const definitionIn = (text: string): ReadonlyArray<string> => {
	const pins = readCanonical(Str.trimEnd(text))
	return pins.kind === "read" &&
		Predicate.isObject(pins.value) &&
		Predicate.hasProperty(pins.value, "publications") &&
		Arr.isArray(pins.value.publications)
		? Arr.filterMap(pins.value.publications, (p) =>
				Predicate.isObject(p) &&
				Predicate.hasProperty(p, "publication") &&
				Predicate.hasProperty(p, "definition") &&
				p.publication === "Pbx.items" &&
				typeof p.definition === "string"
					? Result.succeed(p.definition)
					: Result.failVoid
			)
		: assert.fail(`no publications file: ${text}`)
}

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

/** A statement's SQLSTATE, run as `role` (or as the superuser, `role` empty), or "ok". */
const stateAs = (client: Pg.Client, role: string, sql: string) =>
	Effect.gen(function* () {
		yield* Effect.promise(() => client.query(role === "" ? "RESET ROLE" : `SET ROLE "${role}"`))
		const state = yield* Effect.promise(() =>
			client.query(sql).then(
				() => "ok",
				(e: unknown) => (e instanceof Pg.DatabaseError ? String(e.code) : "no server error")
			)
		)
		yield* Effect.promise(() => client.query("RESET ROLE"))
		return state
	})

const sequence = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-bundle-" })
			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, config)
			yield* fs.writeFileString(`${dir}/publisher.schema.ts`, publisher)
			yield* fs.writeFileString(`${dir}/grants.schema.ts`, grants)
			const deadline = (millis: number) =>
				fs.writeFileString(`${dir}/consumer.schema.ts`, consumer(millis))
			yield* deadline(10_000)
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const q = (sql: string) => rows(member, database, sql)
			const schemas = q(
				`SELECT nspname FROM pg_catalog.pg_namespace WHERE NOT pg_catalog.starts_with(nspname, 'pg_')`
			)
			const initial = yield* schemas
			const migrate = run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])

			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const pinsText = yield* fs.readFileString(`${dir}/publications/Pbx.json`)
			const filed = definitionIn(pinsText)
			assert.deepEqual(
				filed,
				[pinned],
				"Cbx's import is pinned to the definition publications/Pbx.json states"
			)
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)

			const consumerFolder = `${dir}/migrations/Cbx/1_init`
			const listed = yield* fs.readDirectory(consumerFolder)
			const lastFile = Arr.last(Arr.sort(Arr.filter(listed, Str.endsWith(".sql")), Order.String))
			assert.ok(lastFile._tag === "Some", "Cbx's folder holds its files")
			const lastPath = `${consumerFolder}/${lastFile.value}`
			const lastText = yield* fs.readFileString(lastPath)
			yield* fs.writeFileString(lastPath, `${lastText}SELECT 1 / 0;\n`)
			const late = yield* migrate
			assert.deepEqual(
				[late.status, ...late.lines],
				[70, `grizzle GZ0922 migrations/Cbx/1_init/${lastFile.value}: 22012 division by zero`],
				"a refusal after Pbx's folder ran: the database's, GZ0922"
			)
			const halfInstalled = yield* schemas
			unorderedEqual(
				halfInstalled,
				initial,
				"nothing of either installation commits: no half-installed bundle"
			)
			yield* fs.writeFileString(lastPath, lastText)

			const fresh = yield* migrate
			assert.deepEqual(
				[fresh.status, ...fresh.lines],
				[0, "migrations/Pbx/1_init applied", "migrations/Cbx/1_init applied"],
				"both installed in one migration, the publisher first"
			)
			const installed = yield* schemas
			unorderedEqual(
				installed,
				[
					...initial,
					"Cbx",
					"Pbx",
					"__grizzle__Cbx",
					"__grizzle__Cbx__imports",
					"__grizzle__Pbx",
					"__grizzle__Pbx__published",
					"__grizzle__shared__extensions"
				],
				"only declared layers and the generated schemas the bundle needs"
			)
			const extensionHome = yield* q(
				`SELECT n.nspname FROM pg_catalog.pg_extension AS e JOIN pg_catalog.pg_namespace AS n ON n.oid = e.extnamespace WHERE e.extname = 'btree_gist'`
			)
			assert.deepEqual(
				extensionHome,
				["__grizzle__shared__extensions"],
				"both installations use the same btree_gist schema"
			)
			const owners = yield* q(
<<<<<<< 2c6f02ae12882b53de8400a4cf6bd15d420f330c
				`SELECT n.nspname || '.' || c.relname, pg_catalog.pg_get_userbyid(c.relowner) FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE n.nspname IN ('__grizzle__Pbx__published', '__grizzle__Cbx__imports') ORDER BY 1`
			)
			const [barrierRow = "", sourceRow = ""] = owners
			const [barrierName] = Str.split("|")(barrierRow)
			assert.ok(
				owners.length === 2 &&
					Str.startsWith("__grizzle__Cbx__imports.pb__")(barrierRow) &&
					Str.endsWith("|Cbx__importer")(barrierRow) &&
					sourceRow === "__grizzle__Pbx__published.items|Pbx__publisher",
				`each barrier view owned by its role, the consumer's named by its read edge: ${Arr.join(owners, ", ")}`
<<<<<<< 6a86be122f8f8ec6f6b411bd379e5d4e9a0b7714
=======
			)
			const barrierView = Arr.join(
				Arr.map(Str.split(".")(barrierName), (p) => `"${p}"`),
				"."
>>>>>>> c7bc5fcbd5340b88e68c7782201fdc9b051a7bf8
			)
			const barrierView = Arr.join(
				Arr.map(Str.split(".")(barrierName), (p) => `"${p}"`),
				"."
=======
				`SELECT n.nspname, c.relname, pg_catalog.pg_get_userbyid(c.relowner) FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE n.nspname IN ('__grizzle__Pbx__published', '__grizzle__Cbx__imports') ORDER BY 1`
>>>>>>> 91611bd80bbb85e04c2578227cddf0026e7cb64e
			)
			const viewIn = (schema: string, tag: string, owner: string): string => {
				const [one, ...more] = Arr.filter(owners, Str.startsWith(`${schema}|`))
				const [, name = "", role = ""] = Str.split("|")(one ?? "")
				assert.ok(
					one !== undefined && more.length === 0 && Str.startsWith(`${tag}__`)(name) && role === owner,
					`${schema} holds one view, named by its content (${tag}__…) and owned by ${owner}: ${Arr.join(owners, ", ")}`
				)
				return `"${schema}"."${name}"`
			}
			const barrierView = viewIn("__grizzle__Cbx__imports", "pb", "Cbx__importer")
			const sourceView = viewIn("__grizzle__Pbx__published", "ps", "Pbx__publisher")
			yield* q(`INSERT INTO "Pbx"."Item" VALUES (1, 10), (2, 20)`)
			const client = yield* session(member, database)
			const visitor = "r__Cbx__visitor"
<<<<<<< 6a86be122f8f8ec6f6b411bd379e5d4e9a0b7714
<<<<<<< 2c6f02ae12882b53de8400a4cf6bd15d420f330c
			const barrier = yield* stateAs(client, visitor, `SELECT id FROM ${barrierView}`)
=======
			const barrier = yield* stateAs(
				client,
				visitor,
				`SELECT id FROM ${barrierView}`
			)
>>>>>>> 91611bd80bbb85e04c2578227cddf0026e7cb64e
=======
			const barrier = yield* stateAs(client, visitor, `SELECT id FROM ${barrierView}`)
>>>>>>> c7bc5fcbd5340b88e68c7782201fdc9b051a7bf8
			assert.equal(barrier, "ok", "the visitor reads its barrier view")
			const source = yield* stateAs(
				client,
				visitor,
				`SELECT id FROM ${sourceView}`
			)
			assert.equal(source, "42501", "the visitor is refused the source view")
			const relation = yield* stateAs(client, visitor, `SELECT id FROM "Pbx"."Item"`)
			assert.equal(relation, "42501", "the visitor is refused the publisher's relation")
			const dropped = yield* stateAs(client, "", `ALTER TABLE "Pbx"."Item" DROP COLUMN title`)
			assert.equal(
				dropped,
				"2BP01",
				"the publisher dropping a column its offered source view reads is refused"
			)

			const repeat = yield* migrate
			assert.deepEqual(
				[repeat.status, ...repeat.lines],
				[0, "migrations/Pbx/1_init already applied", "migrations/Cbx/1_init already applied"],
				"a repeat, a no-op"
			)
			const redrafted = yield* run(["migrate", "new", "grizzle.config.ts", "again"])
			assert.equal(redrafted.status, 0, `migrate new again: ${Arr.join(redrafted.lines, "; ")}`)
			for (const root of ["Pbx", "Cbx"]) {
				const listed = yield* fs.readDirectory(`${dir}/migrations/${root}`)
				const folders = Arr.filter(listed, (name) => name !== "snapshot.json")
				assert.deepEqual(folders, ["1_init"], `the same bundle again writes ${root} no folder`)
			}

			const advance = (name: string) =>
				Effect.gen(function* () {
					const generated = yield* run(["generate", "grizzle.config.ts"])
					assert.equal(generated.status, 0, `generate ${name}: ${Arr.join(generated.lines, "; ")}`)
					const next = yield* run(["migrate", "new", "grizzle.config.ts", name])
					assert.equal(next.status, 0, `migrate new ${name}: ${Arr.join(next.lines, "; ")}`)
					return yield* migrate
				})
			yield* deadline(10_001)
			const second = yield* advance("second")
			assert.deepEqual(
				[second.status, ...second.lines],
				[
					0,
					"migrations/Pbx/1_init already applied",
					"migrations/Cbx/1_init already applied",
					"migrations/Cbx/2_second applied"
				],
				"Cbx's second generation, drafted from its real committed history [W0]"
			)
			yield* fs.writeFileString(
				`${dir}/publisher.schema.ts`,
				Str.replace(
					'export const Pbx = g.schema("Pbx", [Item], [items])',
					'export const Extra = g.relation("Extra", { id: g.int4 }, (e) => [e.id])\nexport const Pbx = g.schema("Pbx", [Item, Extra], [items])'
				)(publisher)
			)
			const third = yield* advance("third")
			assert.deepEqual(
				[third.status, ...third.lines],
				[
					0,
					"migrations/Pbx/1_init already applied",
					"migrations/Pbx/2_third applied",
					"migrations/Cbx/1_init already applied",
					"migrations/Cbx/2_second already applied"
				],
				"the publisher moves while Cbx, holding its real history [W0, W1], stays"
			)
<<<<<<< 6a86be122f8f8ec6f6b411bd379e5d4e9a0b7714
<<<<<<< 2c6f02ae12882b53de8400a4cf6bd15d420f330c
			const resumed = yield* stateAs(client, visitor, `SELECT id FROM ${barrierView}`)
=======
			const resumed = yield* stateAs(
				client,
				visitor,
				`SELECT id FROM ${barrierView}`
			)
>>>>>>> 91611bd80bbb85e04c2578227cddf0026e7cb64e
=======
			const resumed = yield* stateAs(client, visitor, `SELECT id FROM ${barrierView}`)
>>>>>>> c7bc5fcbd5340b88e68c7782201fdc9b051a7bf8
			assert.equal(
				resumed,
				"ok",
				"the stationary consumer can still read the publisher through its barrier"
			)
			yield* deadline(10_002)
			const fourth = yield* advance("fourth")
			assert.deepEqual(
				[fourth.status, ...fourth.lines],
				[
					0,
					"migrations/Pbx/1_init already applied",
					"migrations/Pbx/2_third already applied",
					"migrations/Cbx/1_init already applied",
					"migrations/Cbx/2_second already applied",
					"migrations/Cbx/3_fourth applied"
				],
				"Cbx's third generation exists before removing the second"
			)
			yield* fs.rename(`${dir}/migrations/Cbx/2_second`, `${dir}/2_second`)
			const gap = yield* run(["migrate", "new", "grizzle.config.ts", "fifth"])
			assert.deepEqual(
				[gap.status, ...gap.lines],
				[1, "migrations/Cbx/3_fourth GZ0917 expected migration folder number 2"],
				"a missing middle folder is refused at the exact gap"
			)
			yield* fs.rename(`${dir}/2_second`, `${dir}/migrations/Cbx/2_second`)

			yield* q(`CREATE SCHEMA "Other"`)
			const bridged = yield* migrate
			assert.deepEqual(
				[bridged.status, ...bridged.lines],
				[
					1,
					"Cbx GZ0924 the migrating role owns Other outside this installation, so one owner would bridge two installations: migrate each installation as a role that owns only it"
				],
				"a schema the migrating role owns outside the bundle, named at the first installation fenced (ascending root)"
			)

			yield* q(`DROP SCHEMA "Other"`)
			yield* fs.writeFileString(
				`${dir}/publisher.schema.ts`,
				Str.replace("(i) => [i.id, i.title]", "(i) => [i.id]")(publisher)
			)
			const repinned = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(
				repinned.status,
				1,
				`a publisher that changes its definition: ${Arr.join(repinned.lines, "; ")}`
			)
			assert.ok(
				Arr.some(repinned.lines, Str.includes("GZ1110")),
				`its importer's pin is refused GZ1110: ${Arr.join(repinned.lines, "; ")}`
			)
			const named = Arr.flatMap(
				Arr.filter(repinned.lines, Str.includes("GZ1110")),
				(line: string) =>
					Arr.filter(Str.split("`")(line), (d) => d.length === pinned.length && d !== pinned)
			)
			assert.ok(
				named.length === 1 &&
					Arr.some(
						repinned.lines,
						(line) => Str.includes("GZ1110")(line) && Str.includes(pinned)(line)
					),
				`GZ1110 names the stale pin and the one definition Pbx publishes now: ${Arr.join(repinned.lines, "; ")}`
			)
			const current = named[0] ?? ""
			assert.ok(
				Arr.some(
					repinned.lines,
					(line) =>
						Str.includes(`pinnedDigest "${current}"`)(line) &&
						Str.includes("writes it to publications/Pbx.json: grizzle generate grizzle.config.ts")(
							line
						)
				),
				`GZ1110 states the definition to set and the exact command that refreshes the pin: ${Arr.join(repinned.lines, "; ")}`
			)
			yield* fs.writeFileString(
				`${dir}/consumer.schema.ts`,
				Str.replace(pinned, current)(yield* fs.readFileString(`${dir}/consumer.schema.ts`))
			)
			const followed = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(
				followed.status,
				0,
				`the import re-pinned to the definition GZ1110 names generates: ${Arr.join(followed.lines, "; ")}`
			)
			assert.deepEqual(
				definitionIn(yield* fs.readFileString(`${dir}/publications/Pbx.json`)),
				[current],
				"publications/Pbx.json states the definition the import now pins"
			)
		})
	)

/** A publisher and its consumer install together, each object owned as its barrier needs, on stock PostgreSQL 19. */
export const aBundleInstallsInOneMigration = property.exhaust(
	finite((source) => source.draw(element(["Pbx publishing to Cbx"]))),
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
							dropRoles(clone.member, clone.name, "Cbx"),
							dropRoles(clone.member, clone.name, "Pbx")
						)
						yield* drop
						yield* sequence(checkoutRoot, clone.member, clone.name).pipe(Effect.ensuring(drop))
					})
				),
		oracle: { kind: "specification", name: "apply.ts's JSDoc and Ddl.Published's header" },
		box: "a publisher and its consumer written by the TypeScript API, generated, drafted and migrated on a fresh database, then migrated again",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/apply.ts",
				original: "\t\t\tOrder.mapInput(Order.Number, (l: L) => l.admin.position)\n",
				replacement: "\t\t\tOrder.mapInput(textOrder, (l: L) => l.root)\n",
				why: "The consumer's folder runs before its publisher's: its barrier view reads a source view not created yet."
			}
		]
	}
)
