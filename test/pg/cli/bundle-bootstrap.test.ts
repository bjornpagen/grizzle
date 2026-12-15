/**
 * A publisher and its importer bootstrap from empty inputs in one `grizzle generate`, on stock PostgreSQL 19: Qbx
 * publishes Item's id and title as `items` to Abx's analyst and auditor, which read it through the query `zones`. Abx's
 * root layers over AbxContent, whose import binds `items` either `g.sameBundle`, the definition this very build
 * resolves, or `g.pinnedDigest`, a definition released earlier. Real roots, real recipients, no pin written before the
 * first build:
 *
 * - the first generate, the import `g.sameBundle`, succeeds from empty and writes the resolved definition to
 *   publications/Qbx.json; `grizzle migrate new` and `grizzle migrate` install both, the publisher first, and the
 *   analyst reads its rows;
 * - the import pinned to that written digest generates, binding the same definition;
 * - Qbx narrowing the publication is refused at the now stale explicit pin (GZ1110 at abx.schema.ts, naming both
 *   digests): the recorded pin is not rewritten, and the installed objects keep serving the analyst;
 * - the import back to `g.sameBundle` follows the publisher, and publications/Qbx.json states the new definition;
 * - a publisher revoking a recipient whose principal still reads the import is refused.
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
import { asSuperuser, dropRoles, grizzle } from "#test/pg/cli/cli.fixtures.ts"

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

/** Qbx: Item, published to Abx's analyst and, while `auditor`, its auditor. */
const qbx = (
	projection: string,
	auditor: boolean
) => `import * as g from "@bjornpagen/grizzle/schema"
import { Abx, analyst${auditor ? ", auditor" : ""} } from "./abx.schema.ts"

export const Item = g.relation("Item", { id: g.int4, title: g.int4 }, (i) => [i.id])
export const items = g
	.publish("items", Item, (i) => [${projection}])
	.to(() => [g.recipient(Abx, analyst)${auditor ? ", g.recipient(Abx, auditor)" : ""}])
export const Qbx = g.schema("Qbx", [Item], [items])
export const editor = g.principal("editor", Qbx, [], [], [], [], [], [], [], [])
export const editor_app = g.loginRole("editor_app", Qbx, [editor], 4, 10_000)
`

const config = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["abx.schema.ts", "qbx.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

/** Abx: its content layer imports `items` (bound by `definition`, from `installation`); its root reads it. */
const abx = (
	installation: string,
	definition: string
) => `import * as g from "@bjornpagen/grizzle/schema"
import { items, Qbx } from "./qbx.schema.ts"

export const Zone = g.import(
	"Zone",
	{ installation: ${installation}, publication: items, definition: ${definition} },
	(p) => [p.id],
	(z) => [z.id]
)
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
			const write = (q: string, a: string) =>
				Effect.all([
					fs.writeFileString(`${dir}/qbx.schema.ts`, q),
					fs.writeFileString(`${dir}/abx.schema.ts`, a)
				])
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const generate = run(["generate", "grizzle.config.ts"])
			const migrate = run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			const lines = (r: { readonly lines: ReadonlyArray<string> }) => Arr.join(r.lines, "; ")
			const pinFile = fs.readFileString(`${dir}/publications/Qbx.json`)
			const sameBundle = "g.sameBundle"

			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, config)
			const wide = qbx("i.id, i.title", true)
			const narrow = qbx("i.id", true)
			yield* write(wide, abx("Qbx", sameBundle))
			const first = yield* generate
			assert.equal(first.status, 0, `the first build from empty inputs generates: ${lines(first)}`)
			const d0 = definitionIn(yield* pinFile)
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(drafted.status, 0, `migrate new: ${lines(drafted)}`)
			const installed = yield* migrate
			assert.deepEqual(
				[installed.status, ...installed.lines],
				[0, "migrations/Qbx/1_init applied", "migrations/Abx/1_init applied"],
				"both install in one migration, the publisher first"
			)
			const client = yield* session(member, database)
			yield* Effect.promise(() => client.query(`INSERT INTO "Qbx"."Item" VALUES (1, 10), (2, 20)`))
			const zone = `"__grizzle__Abx__imports"."analyst__Zone"`
			assert.deepEqual(
				yield* readAs(client, "r__Abx__analyst", zone),
				["1", "2"],
				"Abx's analyst reads"
			)

			yield* write(wide, abx("Qbx", `g.pinnedDigest("${d0}")`))
			const pinnedNow = yield* generate
			assert.equal(
				pinnedNow.status,
				0,
				`an import pinned to the written definition generates: ${lines(pinnedNow)}`
			)
			assert.equal(
				definitionIn(yield* pinFile),
				d0,
				"a pinned import binds the definition the build resolves"
			)

			yield* write(narrow, abx("Qbx", `g.pinnedDigest("${d0}")`))
			const stale = yield* generate
			const named = Arr.filter(stale.lines, Str.includes("GZ1110"))
			assert.ok(
				stale.status === 1 &&
					named.length === 1 &&
					Arr.every(named, (l) => Str.startsWith("abx.schema.ts:")(l) && Str.includes(d0)(l)),
				`a stale explicit pin is refused GZ1110, naming it: ${lines(stale)}`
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
				yield* readAs(client, "r__Abx__analyst", zone),
				["1", "2"],
				"the installed consumer keeps reading on its pin until it moves"
			)

			yield* write(narrow, abx("Qbx", sameBundle))
			const followed = yield* generate
			assert.equal(
				followed.status,
				0,
				`a same-build import follows the publisher: ${lines(followed)}`
			)
			assert.equal(
				definitionIn(yield* pinFile),
				d1,
				"publications/Qbx.json states the new definition"
			)

			yield* write(qbx("i.id", false), abx("Qbx", sameBundle))
			const revoked = yield* generate
			assert.ok(
				revoked.status === 1 && Arr.some(revoked.lines, Str.includes("auditor")),
				`a revoked recipient still reading is refused: ${lines(revoked)}`
			)
		})
	)

/** A publisher and its importer bootstrap from empty in one build and move together, on stock PostgreSQL 19. */
export const aBundleBootstrapsFromEmpty = property.exhaust(
	finite((source) => source.draw(element(["Qbx publishing to Abx"]))),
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
		box: "a publisher and its importer written by the TypeScript API, generated from empty, migrated, pinned, then the publication changed",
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
