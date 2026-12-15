/**
 * A publisher and two importers bootstrap from empty inputs in one `grizzle generate`, on stock PostgreSQL 19, each in
 * its own schema module: Qbx publishes Item's id and title as `items`; Abx's root layers over AbxContent, whose import
 * binds `items` `g.sameBundle` (the definition this very build resolves), and its analyst and auditor read it through
 * the query `zones`; Obx, a consumer released against an earlier build, imports `items` pinned by `g.pinnedDigest`. The
 * grant that offers `items` to the three principals stands in its own module, grants.schema.ts, which imports the
 * publisher's and both readers' modules; the publisher's module imports none, so no module graph between them is a
 * cycle, and the project describes whichever module its configuration lists first:
 *
 * - the first build, Qbx, Abx and the grant, generates from empty inputs and writes the resolved definition to
 *   publications/Qbx.json; Obx pins that digest, and every order of the four modules in the configuration then
 *   describes and generates, the definition unchanged by who reads it;
 * - `grizzle migrate new` and `grizzle migrate` install the three, the publisher first, and each recipient reads;
 * - Qbx narrowing the publication is refused at Obx's stale explicit pin alone (GZ1110 at obx.schema.ts, naming the
 *   pin and the new definition): Abx's same-build import binds the new definition, the pinned consumer's recorded pin
 *   is never rewritten, and its installed import keeps serving it until it moves;
 * - Obx moved to the new pin, the bundle generates and publications/Qbx.json states the new definition (migrating
 *   across a changed publication view is the engine's GZ0090 still, apart from this binding);
 * - a publication no longer holding the attribute its importers key by is refused at the importers;
 * - an import whose publisher the project does not declare is refused, naming the publisher's module (a wrong identity);
 * - a grant revoking a principal that still reads the import is refused.
 *
 * Oracle: the specification, publish.ts's header and Check.Published's contractWith.
 */

import { readCanonical } from "@bjornpagen/grizzle-engine/protocol"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Predicate, Result, String as Str } from "effect"
import * as Pg from "pg"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
import { asSuperuser, dropRoles, grizzle } from "#test/pg/cli/cli.fixtures.ts"
=======
import { asSuperuser, dropRoles, grizzle, rows } from "#test/pg/cli/cli.fixtures.ts"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { asSuperuser, dropRoles, grizzle, rows } from "#test/pg/cli/cli.fixtures.ts"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { asSuperuser, dropRoles, grizzle, rows } from "#test/pg/cli/cli.fixtures.ts"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the bundle bootstrap test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "bundle-bootstrap",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const modules = ["abx.schema.ts", "grants.schema.ts", "obx.schema.ts", "qbx.schema.ts"] as const

/** Every order of `xs`. */
const orders = <T>(xs: ReadonlyArray<T>): ReadonlyArray<ReadonlyArray<T>> =>
	xs.length === 0
		? [[]]
		: Arr.flatMap(xs, (x, i) =>
				Arr.map(orders([...xs.slice(0, i), ...xs.slice(i + 1)]), (rest) => [x, ...rest])
			)

/** The configuration listing the modules in `order`. */
const configOf = (
	order: ReadonlyArray<string>
) => `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: [${Arr.join(
		Arr.map(order, (m) => `"${m}"`),
		", "
	)}],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

/** Qbx: Item and its publication `items`; it imports no reader's module. */
const qbx = (projection: string) => `import * as g from "@bjornpagen/grizzle/schema"

export const Item = g.relation("Item", { id: g.int4, title: g.int4 }, (i) => [i.id])
export const items = g.publish("items", Item, (i) => [${projection}])
export const Qbx = g.schema("Qbx", [Item], [items])
export const editor = g.principal("editor", Qbx, [], [], [], [], [], [], [], [])
export const editor_app = g.loginRole("editor_app", Qbx, [editor], 4, 10_000)
`

/** Abx: its content layer imports `items` bound by `definition`; its root's analyst and auditor read it. */
const abx = (definition: string) => `import * as g from "@bjornpagen/grizzle/schema"
import { items } from "./qbx.schema.ts"

export const Zone = g.import("Zone", { publication: items, definition: ${definition} }, (p) => [p.id], (z) => [z.id])
export const AbxContent = g.schema("AbxContent", [Zone], [])
export const Abx = g.layer("Abx", [AbxContent], [], [])
export const zones = g
	.query("zones", Abx)
	.scans(Zone)
	.rule((r) => {
		const { z } = r.vars({ z: Zone })
		return r.atom(Zone, { id: z.id }).project({ id: z.id })
	})
export const analyst = g.principal("analyst", Abx, [], [zones], [], [], [], [], [], [])
export const auditor = g.principal("auditor", Abx, [], [zones], [], [], [], [], [], [])
export const analyst_app = g.loginRole("analyst_app", Abx, [analyst, auditor], 4, 10_000)
`

/** Obx: a consumer released against an earlier build, its import pinned to `digest`. */
const obx = (digest: string) => `import * as g from "@bjornpagen/grizzle/schema"
import { items } from "./qbx.schema.ts"

export const Copy = g.import("Copy", { publication: items, definition: g.pinnedDigest("${digest}") }, (p) => [p.id], (c) => [c.id])
export const Obx = g.schema("Obx", [Copy], [])
export const reader = g.principal("reader", Obx, [], [], [], [], [], [], [], [])
export const reader_app = g.loginRole("reader_app", Obx, [reader], 4, 10_000)
`

/** The grant offering `items` to Abx's principals `abxNames` and, once Obx is released, its reader. */
const grants = (
	abxNames: string,
	released: boolean
) => `import * as g from "@bjornpagen/grizzle/schema"
import { ${abxNames} } from "./abx.schema.ts"
${released ? 'import { reader } from "./obx.schema.ts"\n' : ""}import { items } from "./qbx.schema.ts"

export const itemsGrant = g.grant(items, [${abxNames}${released ? ", reader" : ""}])
`

/** The one definition digest a publications file (`publications/<root>.json`) states for Qbx.items. */
const definitionIn = (text: string): string => {
	const pins = readCanonical(Str.trimEnd(text))
	const found =
		pins.kind === "read" &&
		Predicate.isObject(pins.value) &&
		Predicate.hasProperty(pins.value, "publications") &&
		Arr.isArray(pins.value.publications)
			? Arr.filterMap(pins.value.publications, (p) =>
					Predicate.isObject(p) &&
					Predicate.hasProperty(p, "publication") &&
					Predicate.hasProperty(p, "definition") &&
					p.publication === "Qbx.items" &&
					typeof p.definition === "string"
						? Result.succeed(p.definition)
						: Result.failVoid
				)
			: []
	return found.length === 1 && found[0] !== undefined
		? found[0]
		: assert.fail(`no Qbx.items pin: ${text}`)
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

/** The ids `role` reads from its barrier view of an import, or the statement's SQLSTATE. */
const readAs = (client: Pg.Client, role: string, view: string) =>
	Effect.gen(function* () {
		yield* Effect.promise(() => client.query(`SET ROLE "${role}"`))
		const read = yield* Effect.promise(() =>
			client.query<{ id: number }>(`SELECT id FROM ${view} ORDER BY id`).then(
				(r) => Arr.map(r.rows, (row) => String(row.id)),
				(e: unknown) => [e instanceof Pg.DatabaseError ? String(e.code) : "no server error"]
			)
		)
		yield* Effect.promise(() => client.query("RESET ROLE"))
		return read
	})

const sequence = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-bootstrap-" })
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			const write = (q: string, a: string, o: string, gr: string) =>
				Effect.all([
					fs.writeFileString(`${dir}/qbx.schema.ts`, q),
					fs.writeFileString(`${dir}/abx.schema.ts`, a),
					fs.writeFileString(`${dir}/obx.schema.ts`, o),
					fs.writeFileString(`${dir}/grants.schema.ts`, gr)
				])
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const generate = run(["generate", "grizzle.config.ts"])
			const migrate = run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			const lines = (r: { readonly lines: ReadonlyArray<string> }) => Arr.join(r.lines, "; ")
			const pinFile = fs.readFileString(`${dir}/publications/Qbx.json`)
			const sameBundle = "g.sameBundle"
			const wide = qbx("i.id, i.title")
			const narrow = qbx("i.id")
			const all = grants("analyst, auditor", true)

			yield* fs.writeFileString(
				`${dir}/grizzle.config.ts`,
				configOf(["abx.schema.ts", "grants.schema.ts", "qbx.schema.ts"])
			)
			yield* Effect.all([
				fs.writeFileString(`${dir}/qbx.schema.ts`, wide),
				fs.writeFileString(`${dir}/abx.schema.ts`, abx(sameBundle)),
				fs.writeFileString(`${dir}/grants.schema.ts`, grants("analyst, auditor", false))
			])
			const first = yield* generate
			assert.equal(first.status, 0, `the first build from empty inputs generates: ${lines(first)}`)
			const d0 = definitionIn(yield* pinFile)

			yield* write(wide, abx(sameBundle), obx(d0), all)
			for (const order of orders(modules)) {
				yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configOf(order))
				const described = yield* generate
				assert.equal(
					described.status,
					0,
					`the modules listed ${Arr.join(order, ", ")} describe and generate: ${lines(described)}`
				)
				assert.equal(
					definitionIn(yield* pinFile),
					d0,
					"one definition, the publisher's own, whatever reads it"
				)
			}

			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(drafted.status, 0, `migrate new: ${lines(drafted)}`)
			const installed = yield* migrate
			assert.deepEqual(
				[installed.status, ...installed.lines],
				[
					0,
					"migrations/Qbx/1_init applied",
					"migrations/Abx/1_init applied",
					"migrations/Obx/1_init applied"
				],
				"the three install in one migration, the publisher first"
			)
			const client = yield* session(member, database)
			yield* Effect.promise(() => client.query(`INSERT INTO "Qbx"."Item" VALUES (1, 10), (2, 20)`))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			const zone = `"__grizzle__Abx__imports"."analyst__Zone"`
			const copy = `"__grizzle__Obx__imports"."reader__Copy"`
			assert.deepEqual(
				yield* readAs(client, "r__Abx__analyst", zone),
				["1", "2"],
				"Abx's analyst reads"
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			const viewsIn = (schema: string) =>
				rows(
					member,
					database,
					`SELECT quote_ident(n.nspname) || '.' || quote_ident(c.relname) FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE c.relkind = 'v' AND n.nspname = '${schema}' ORDER BY 1`
				)
			const zones = yield* viewsIn("__grizzle__Abx__imports")
			const [copy = ""] = yield* viewsIn("__grizzle__Obx__imports")
			const analystReads = yield* Effect.forEach(zones, (v) => readAs(client, "r__Abx__analyst", v))
			assert.ok(
				zones.length === 2 && Arr.some(analystReads, (r) => Arr.join(r, ",") === "1,2"),
				`Abx's analyst reads its own view of the two its principals have: ${JSON.stringify(Arr.zip(zones, analystReads))}`
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			)
			assert.deepEqual(
				yield* readAs(client, "r__Obx__reader", copy),
				["1", "2"],
				"Obx's reader reads"
			)

			yield* write(narrow, abx(sameBundle), obx(d0), all)
			const stale = yield* generate
			const named = Arr.filter(stale.lines, Str.includes("GZ1110"))
			assert.ok(
				stale.status === 1 &&
					named.length === 1 &&
					Arr.every(named, (l) => Str.startsWith("obx.schema.ts:")(l) && Str.includes(d0)(l)),
				`Obx's stale explicit pin alone is refused GZ1110, naming it; Abx binds the new definition: ${lines(stale)}`
			)
			const d1 =
				Arr.filter(Str.split("`")(named[0] ?? ""), (d) => d.length === d0.length && d !== d0)[0] ??
				""
			assert.ok(
				d1.length === d0.length && d1 !== d0,
				`GZ1110 names the new definition: ${lines(stale)}`
			)
			assert.equal(definitionIn(yield* pinFile), d0, "a refused build rewrites no pin")
			assert.deepEqual(
				yield* readAs(client, "r__Obx__reader", copy),
				["1", "2"],
				"the installed pinned consumer keeps reading on its pin and grant until it moves"
			)

			yield* write(narrow, abx(sameBundle), obx(d1), all)
			const moved = yield* generate
			assert.equal(moved.status, 0, `Obx moved to the new pin generates: ${lines(moved)}`)
			assert.equal(
				definitionIn(yield* pinFile),
				d1,
				"publications/Qbx.json states the new definition"
			)

			yield* write(qbx("i.title"), abx(sameBundle), obx(d1), all)
			const incompatible = yield* generate
			assert.ok(
				incompatible.status === 1 &&
					Arr.some(
						incompatible.lines,
						(l) => Str.includes("abx.schema.ts")(l) || Str.includes("obx.schema.ts")(l)
					),
				`a publication no longer holding the attribute its importers key by is refused at them: ${lines(incompatible)}`
			)

			yield* write(narrow, abx(sameBundle), obx(d1), all)
			yield* fs.writeFileString(
				`${dir}/grizzle.config.ts`,
				configOf(["abx.schema.ts", "grants.schema.ts", "obx.schema.ts"])
			)
			const unknown = yield* generate
			assert.ok(
				unknown.status === 1 && Arr.some(unknown.lines, Str.includes("qbx.schema.ts")),
				`an import whose publisher the project does not declare is refused, naming it: ${lines(unknown)}`
			)
			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configOf(modules))

			yield* write(narrow, abx(sameBundle), obx(d1), grants("analyst", true))
			const revoked = yield* generate
			assert.ok(
				revoked.status === 1 && Arr.some(revoked.lines, Str.includes("auditor")),
				`a grant revoking a principal that still reads the import is refused: ${lines(revoked)}`
			)
		})
	)

/**
 * A publisher and two importers, each in its own module and their grant in another, bootstrap from empty in one build
 * in every module order, and move across a definition change, each pin explicit, on stock PostgreSQL 19.
 */
export const aBundleBootstrapsFromEmpty = property.exhaust(
	finite((source) => source.draw(element(["Qbx granting items to Abx and Obx"]))),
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
						const drop = Effect.all([
							dropRoles(clone.member, clone.name, "Abx"),
							dropRoles(clone.member, clone.name, "Obx"),
							dropRoles(clone.member, clone.name, "Qbx")
						])
						yield* drop
						yield* sequence(checkoutRoot, clone.member, clone.name).pipe(Effect.ensuring(drop))
					})
				),
		oracle: {
			kind: "specification",
			name: "publish.ts's header and Check.Published's contractWith"
		},
		box: "a publisher, a same-build importer, a pinned importer and their grant written by the TypeScript API in four modules, generated from empty in every module order, migrated, then the publication changed",
		kept: [],
		kills: [
			{
				file: "compiler/ir/src/Grizzle/Check/Published.idr",
				original: "                SameBundle => publishedDefinition p\n",
				replacement: '                SameBundle => sha256Utf8 ""\n',
				why: "A same-build import binds no definition its publisher resolves, so the bootstrap is refused."
			}
		]
	}
)
