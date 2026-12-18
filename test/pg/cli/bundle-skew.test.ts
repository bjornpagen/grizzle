/**
 * A pinned reader keeps reading across its publisher's change, on stock PostgreSQL 19: the skew window. Qsk publishes
 * Item's id, title and note as `items`; Ask imports id `g.sameBundle`; Osk, released against the first build, imports
 * id and title `g.pinnedDigest`; grants.schema.ts offers it to Ask's analyst and auditor and Osk's reader. Every
 * publication view is named by its content (Check.Published: the source view by publisher, publication and definition;
 * each barrier view by its read edge without the publication's definition digest, v4), so:
 *
 * - (1) a legal change that leaves every reader's read edge intact: Qsk narrows `items` to (id, title), Osk re-pins
 *   the new definition, and `grizzle migrate` applies through the changed publication; Qsk's new source view stands
 *   beside the old (kept while committed readers depend on it), each consumer barrier view is replaced in place
 *   (`CREATE OR REPLACE VIEW`, keeping its name and OID) onto the new source view, and both Osk's barrier view and
 *   Ask's pre-change client still answer the rows;
 * - (2) an incompatible change: after Qsk moves `items` to Item2 projecting id alone and Osk narrows its read edge to
 *   id (installing a new barrier view beside its kept old barrier view over Item), dropping Item while that kept reader
 *   generation's view still reads it is refused, and the old reader still reads Item;
 * - (3) after the readers advance once more (their oldest generation retired, its views released), the drop drafts and
 *   applies, and the new reader reads Item2;
 * - the analyst's and the auditor's views of one coinciding projection are two views with separate grants, so revoking
 *   the auditor's grant leaves the analyst reading; a client generated before the change still reads after it.
 *
 * Each step prints the publication views the database holds, by schema, before and after (the generated names).
 *
 * Oracle: the specification, Check.Published's readViewName and sourceViewName, and Migrate.Draft's retention.
 */

import { readCanonical } from "@bjornpagen/grizzle-engine/protocol"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import {
	Array as Arr,
	Console,
	Effect,
	FileSystem,
	Option,
	pipe,
	Predicate,
	Result,
	String as Str
} from "effect"
import * as Pg from "pg"
import { asSuperuser, dropRoles, grizzle, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the bundle skew test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "bundle-skew",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

/** The configuration listing `modules`, retiring the generations `retire` names (root and ordinal). */
const configOf = (
	modules: ReadonlyArray<string>,
	retire: string
) => `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: [${Arr.join(
		Arr.map(modules, (m) => `"${m}"`),
		", "
	)}],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: [${retire}]
} satisfies gConfig.Config
`

/** Qsk: Item (with or without its title) and `items`, projecting `projection`. */
const qbx = (
	heading: string,
	projection: string
) => `import * as g from "@bjornpagen/grizzle/schema"

export const Item = g.relation("Item", { ${heading} }, (i) => [i.id])
export const items = g.publish("items", Item, (i) => [${projection}])
export const Qsk = g.schema("Qsk", [Item], [items])
export const editor = g.principal("editor", Qsk, [], [], [], [], [], [], [], [])
export const editor_app = g.loginRole("editor_app", Qsk, [editor], 4, 10_000)
`

/** Ask: imports `items` g.sameBundle; its analyst and auditor each read it through `zones`. */
const abx = `import * as g from "@bjornpagen/grizzle/schema"
import { items } from "./qbx.schema.ts"

export const Zone = g.import("Zone", { publication: items, definition: g.sameBundle }, (p) => [p.id], (z) => [z.id])
export const Ask = g.schema("Ask", [Zone], [])
export const zones = g
	.query("zones", Ask)
	.scans(Zone)
	.rule((r) => {
		const { z } = r.vars({ z: Zone })
		return r.atom(Zone, { id: z.id }).project({ id: z.id })
	})
export const analyst = g.principal("analyst", Ask, [], [zones], [], [], [], [], [], [])
export const auditor = g.principal("auditor", Ask, [], [], [], [], [], [], [], [])
export const analyst_app = g.loginRole("analyst_app", Ask, [analyst, auditor], 4, 10_000)
`

/** Osk: imports `items` pinned to `digest`, projecting `projection`. */
const obx = (digest: string, projection: string) => `import * as g from "@bjornpagen/grizzle/schema"
import { items } from "./qbx.schema.ts"

export const Copy = g.import("Copy", { publication: items, definition: g.pinnedDigest("${digest}") }, (p) => [${projection}], (c) => [c.id])
export const Osk = g.schema("Osk", [Copy], [])
export const copies = g
	.query("copies", Osk)
	.scans(Copy)
	.rule((r) => {
		const { c } = r.vars({ c: Copy })
		return r.atom(Copy, { id: c.id }).project({ id: c.id })
	})
export const reader = g.principal("reader", Osk, [], [copies], [], [], [], [], [], [])
export const reader_app = g.loginRole("reader_app", Osk, [reader], 4, 10_000)
`

const grants = (
	released: boolean,
	auditor: boolean
) => `import * as g from "@bjornpagen/grizzle/schema"
import { analyst${auditor ? ", auditor" : ""} } from "./abx.schema.ts"
${released ? 'import { reader } from "./obx.schema.ts"\n' : ""}import { items } from "./qbx.schema.ts"

export const itemsGrant = g.grant(items, [analyst${auditor ? ", auditor" : ""}${released ? ", reader" : ""}])
`

/** The one definition digest publications/Qsk.json states for Qsk.items. */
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
					p.publication === "Qsk.items" &&
					typeof p.definition === "string"
						? Result.succeed(p.definition)
						: Result.failVoid
				)
			: []
	return found.length === 1 && found[0] !== undefined
		? found[0]
		: assert.fail(`no Qsk.items pin: ${text}`)
}

/** The statement a generated client module (`*.g.js`) sends that reads Ask's imports schema, as its text. */
const clientStatement = (js: string): string => {
	const before = Option.map(Str.indexOf("__grizzle__Ask__imports")(js), (at) =>
		Str.slice(0, at)(js)
	)
	const start = Option.flatMap(before, (head) => Str.lastIndexOf('"SELECT')(head))
	if (Option.isNone(start)) {
		return assert.fail("no generated statement reads Ask's imports")
	}
	const chars: Array<string> = []
	for (let i = start.value + 1; i < js.length && js[i] !== '"'; i += 1) {
		const c = js[i] === "\\" ? js[(i += 1)] : js[i]
		chars.push(c ?? "")
	}
	return Arr.join(chars, "")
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

/** The ids `role` reads from `view`, or the statement's SQLSTATE. */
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
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-skew-" })
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			const all = ["abx.schema.ts", "grants.schema.ts", "obx.schema.ts", "qbx.schema.ts"]
			const config = (modules: ReadonlyArray<string>, retire: string) =>
				fs.writeFileString(`${dir}/grizzle.config.ts`, configOf(modules, retire))
			const write = (q: string, o: string) =>
				Effect.all([
					fs.writeFileString(`${dir}/qbx.schema.ts`, q),
					fs.writeFileString(`${dir}/abx.schema.ts`, abx),
					fs.writeFileString(`${dir}/obx.schema.ts`, o),
					fs.writeFileString(`${dir}/grants.schema.ts`, grants(true, true))
				])
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const generate = run(["generate", "grizzle.config.ts"])
			const migrate = run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			const draft = (name: string) => run(["migrate", "new", "grizzle.config.ts", name])
			const draftContract = (name: string) =>
				run(["migrate", "new", "grizzle.config.ts", name, "--contract"])
			const lines = (r: { readonly lines: ReadonlyArray<string> }) => Arr.join(r.lines, "; ")
			const pinFile = fs.readFileString(`${dir}/publications/Qsk.json`)
			const views = rows(
				member,
				database,
				`SELECT n.nspname || '.' || c.relname FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE c.relkind = 'v' AND n.nspname IN ('__grizzle__Qsk__published', '__grizzle__Ask__imports', '__grizzle__Osk__imports') ORDER BY 1`
			)
			const obxBarrier = (vs: ReadonlyArray<string>) =>
				Arr.filter(vs, Str.startsWith("__grizzle__Osk__imports."))
			const quoted = (v: string) =>
				Arr.join(
					Arr.map(Str.split(".")(v), (p) => `"${p}"`),
					"."
				)
			const wide = qbx("id: g.int4, title: g.int4, note: g.int4", "i.id, i.title, i.note")
			const narrow = qbx("id: g.int4, title: g.int4, note: g.int4", "i.id, i.title")

			yield* config(["abx.schema.ts", "grants.schema.ts", "qbx.schema.ts"], "")
			yield* Effect.all([
				fs.writeFileString(`${dir}/qbx.schema.ts`, wide),
				fs.writeFileString(`${dir}/abx.schema.ts`, abx),
				fs.writeFileString(`${dir}/grants.schema.ts`, grants(false, true))
			])
			const first = yield* generate
			assert.equal(first.status, 0, `the first build generates: ${lines(first)}`)
			const d0 = definitionIn(yield* pinFile)
			yield* config(all, "")
			yield* write(wide, obx(d0, "p.id, p.title"))
			const released = yield* generate
			assert.equal(
				released.status,
				0,
				`Osk pinned to the written definition generates: ${lines(released)}`
			)
			const drafted_init = yield* draft("init")
			assert.equal(drafted_init.status, 0, `migrate new init: ${lines(drafted_init)}`)
			const installed = yield* migrate
			assert.equal(installed.status, 0, `the three install: ${lines(installed)}`)
			const client = yield* session(member, database)
			yield* Effect.promise(() =>
				client.query(`INSERT INTO "Qsk"."Item" VALUES (1, 10, 100), (2, 20, 200)`)
			)
			const before = yield* views
			yield* Console.log(`views before the change: ${Arr.join(before, ", ")}`)
			const abxViews = Arr.filter(before, Str.startsWith("__grizzle__Ask__imports."))
			assert.equal(
				abxViews.length,
				2,
				`Ask's analyst and auditor read one projection through two views, one each: ${Arr.join(abxViews, ", ")}`
			)
			const oldClient = clientStatement(yield* fs.readFileString(`${dir}/abx.schema.g.js`))
			yield* Console.log(`the client generated before the change reads: ${oldClient}`)
			const [oldBarrier] = obxBarrier(before)
			assert.ok(oldBarrier !== undefined, `Osk holds its barrier view: ${Arr.join(before, ", ")}`)
			const [oldSource] = Arr.filter(before, Str.startsWith("__grizzle__Qsk__published."))
			assert.ok(oldSource !== undefined, `Qsk holds its source view: ${Arr.join(before, ", ")}`)
			const [oldBarrierOid] = yield* rows(
				member,
				database,
				`SELECT c.oid::text FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE n.nspname || '.' || c.relname = '${oldBarrier}'`
			)
			assert.deepEqual(
				yield* readAs(client, "r__Osk__reader", quoted(oldBarrier)),
				["1", "2"],
				"Osk's reader reads before the change"
			)

			yield* write(narrow, obx(d0, "p.id, p.title"))
			const stale = yield* generate
			const d1 =
				Arr.filter(
					Str.split("`")(Arr.join(Arr.filter(stale.lines, Str.includes("GZ1110")), "")),
					(d) => d.length === d0.length && d !== d0
				)[0] ?? ""
			assert.ok(
				stale.status === 1 && d1.length === d0.length,
				`the stale pin names the new definition: ${lines(stale)}`
			)
			yield* write(narrow, obx(d1, "p.id, p.title"))
			const legal = yield* generate
			assert.equal(legal.status, 0, `Osk re-pinned generates: ${lines(legal)}`)
			const drafted = yield* draft("narrow")
			assert.equal(drafted.status, 0, `migrate new narrow: ${lines(drafted)}`)
			const applied = yield* migrate
			assert.equal(
				applied.status,
				0,
				`(1) migrate applies through the changed publication: ${lines(applied)}`
			)
			const after = yield* views
			yield* Console.log(`views after the legal change: ${Arr.join(after, ", ")}`)
			assert.ok(
				Arr.every(before, (v) => Arr.contains(after, v)) && after.length > before.length,
				`(1) the new source view stands beside the old while barrier views keep their names: ${Arr.join(after, ", ")}`
			)
			const [newSource] = Arr.filter(
				Arr.filter(after, Str.startsWith("__grizzle__Qsk__published.")),
				(v) => v !== oldSource
			)
			assert.ok(
				newSource !== undefined,
				`(1) Qsk holds its new source view beside the old: ${Arr.join(after, ", ")}`
			)
			assert.deepEqual(
				obxBarrier(after),
				[oldBarrier],
				"(1) Osk's barrier view keeps its v4 read-edge name when its read projection is unchanged"
			)
			const [afterBarrierOid] = yield* rows(
				member,
				database,
				`SELECT c.oid::text FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE n.nspname || '.' || c.relname = '${oldBarrier}'`
			)
			assert.equal(
				afterBarrierOid,
				oldBarrierOid,
				"(1) Osk's barrier view was replaced in place (OID preserved)"
			)
			const [afterBarrierDef = ""] = yield* rows(
				member,
				database,
				`SELECT pg_catalog.pg_get_viewdef('${quoted(oldBarrier)}'::regclass)`
			)
			const [, newSourceRel = ""] = Str.split(".")(newSource)
			assert.ok(
				Str.includes(newSourceRel)(afterBarrierDef),
				`(1) Osk's in-place replaced barrier view now reads ${newSourceRel}: ${afterBarrierDef}`
			)
			assert.deepEqual(
				yield* readAs(client, "r__Osk__reader", quoted(oldBarrier)),
				["1", "2"],
				"(1) the pinned reader keeps reading its in-place replaced barrier view"
			)
			assert.deepEqual(
				yield* readAs(client, "r__Ask__analyst", `(${oldClient}) AS old`),
				["1", "2"],
				"(1) the client generated before the change still reads through the views it was built against"
			)

			const movedText = (withItem: boolean) =>
				pipe(
					qbx("id: g.int4, title: g.int4", "i.id"),
					Str.replace('g.relation("Item",', 'g.relation("Item2",'),
					Str.replace(
						"export const Item = g.relation",
						`${withItem ? 'export const Item = g.relation("Item", { id: g.int4, title: g.int4, note: g.int4 }, (i) => [i.id])\n' : ""}export const Item2 = g.relation`
					),
					Str.replace('g.publish("items", Item,', 'g.publish("items", Item2,'),
					Str.replace(
						'g.schema("Qsk", [Item], [items])',
						`g.schema("Qsk", [${withItem ? "Item, " : ""}Item2], [items])`
					)
				)
			yield* write(movedText(true), obx(d1, "p.id"))
			const restated = yield* generate
			const d3 =
				Arr.filter(
					Str.split("`")(Arr.join(Arr.filter(restated.lines, Str.includes("GZ1110")), "")),
					(d) => d.length === d0.length && d !== d1
				)[0] ?? ""
			assert.ok(
				d3.length === d0.length,
				`publishing items from Item2 restates its definition: ${lines(restated)}`
			)
			yield* write(movedText(true), obx(d3, "p.id"))
			const movedGenerated = yield* generate
			assert.equal(
				movedGenerated.status,
				0,
				`items moved to Item2 generates: ${lines(movedGenerated)}`
			)
			const beforeMoved = yield* views
			const drafted_moved = yield* draft("moved")
			assert.equal(
				drafted_moved.status,
				0,
				`migrate new moved: ${lines(drafted_moved)}; views ${Arr.join(beforeMoved, ", ")}; first ${Arr.join(before, ", ")}`
			)
			const moved = yield* migrate
			assert.equal(moved.status, 0, `items moves to Item2: ${lines(moved)}`)
			yield* Effect.promise(() => client.query(`INSERT INTO "Qsk"."Item2" VALUES (1, 10), (2, 20)`))
			const afterMoved = yield* views
			const [newBarrier] = Arr.filter(obxBarrier(afterMoved), (v) => v !== oldBarrier)
			assert.ok(
				newBarrier !== undefined && Arr.contains(afterMoved, oldBarrier),
				`(2) narrowing Osk's read edge installs its new barrier view beside the kept old one: ${Arr.join(afterMoved, ", ")}`
			)

			yield* write(movedText(false), obx(d3, "p.id"))
			const dropGenerated = yield* generate
			assert.equal(dropGenerated.status, 0, `dropping Item generates: ${lines(dropGenerated)}`)
			const incompatible = yield* run([
				"migrate",
				"new",
				"grizzle.config.ts",
				"dropped",
				"--drop",
				"Qsk.Item"
			])
			yield* Console.log(`(2) refused: ${lines(incompatible)}`)
			assert.ok(
				incompatible.status !== 0 && Arr.some(incompatible.lines, Str.includes("GZ0090")),
				`(2) dropping Item while a kept generation's view still reads it is refused (GZ0090): ${lines(incompatible)}`
			)
			assert.deepEqual(
				yield* readAs(client, "r__Osk__reader", quoted(oldBarrier)),
				["1", "2"],
				"(2) the old reader still reads Item"
			)

			const drainedText = (t: string) => Str.replace("4, 10_000)", "4, 11_000)")(t)
			yield* write(movedText(true), drainedText(obx(d3, "p.id")))
			yield* fs.writeFileString(`${dir}/abx.schema.ts`, drainedText(abx))
			const drainGenerated = yield* generate
			assert.equal(
				drainGenerated.status,
				0,
				`the readers advancing generates: ${lines(drainGenerated)}`
			)
			const drafted_drain = yield* draftContract("drain")
			assert.equal(drafted_drain.status, 0, `migrate new drain: ${lines(drafted_drain)}`)
			const drained = yield* migrate
			assert.equal(
				drained.status,
				0,
				`the readers advance, their oldest generation retired: ${lines(drained)}`
			)
			yield* Console.log(`views after the drain: ${Arr.join(yield* views, ", ")}`)

			yield* write(movedText(false), drainedText(obx(d3, "p.id")))
			yield* fs.writeFileString(`${dir}/abx.schema.ts`, drainedText(abx))
			const regenerated = yield* generate
			assert.equal(regenerated.status, 0, `the drop regenerates: ${lines(regenerated)}`)
			const reapplied = yield* run([
				"migrate",
				"new",
				"grizzle.config.ts",
				"dropped",
				"--drop",
				"Qsk.Item"
			])
			assert.equal(reapplied.status, 0, `(3) after the drain the drop drafts: ${lines(reapplied)}`)
			const final = yield* migrate
			assert.equal(final.status, 0, `(3) and applies: ${lines(final)}`)
			const last = yield* views
			yield* Console.log(`views after the drop: ${Arr.join(last, ", ")}`)
			const finalReads = yield* Effect.forEach(obxBarrier(last), (v) =>
				readAs(client, "r__Osk__reader", quoted(v))
			)
			assert.ok(
				Arr.some(finalReads, (r) => Arr.join(r, ",") === "1,2"),
				`(3) the new reader reads: ${JSON.stringify(Arr.zip(obxBarrier(last), finalReads))}`
			)

			const shared = Arr.filter(yield* views, Str.startsWith("__grizzle__Ask__imports."))
			const atDeadline = (millis: number) => Str.replace("4, 10_000)", `4, ${String(millis)})`)(abx)
			yield* fs.writeFileString(`${dir}/grants.schema.ts`, grants(true, false))
			yield* fs.writeFileString(`${dir}/abx.schema.ts`, atDeadline(12_000))
			const revokedGenerated = yield* generate
			assert.equal(
				revokedGenerated.status,
				0,
				`revoking the auditor generates: ${lines(revokedGenerated)}`
			)
			const drafted_revoke = yield* draft("revoke")
			assert.equal(drafted_revoke.status, 0, `migrate new revoke: ${lines(drafted_revoke)}`)
			const revoked = yield* migrate
			assert.equal(revoked.status, 0, `revoking the auditor migrates: ${lines(revoked)}`)
			yield* fs.writeFileString(`${dir}/abx.schema.ts`, atDeadline(13_000))
			const retiredGenerated = yield* generate
			assert.equal(
				retiredGenerated.status,
				0,
				`retiring the auditor's kept generation generates: ${lines(retiredGenerated)}`
			)
			const drafted_retire = yield* draftContract("retire_auditor")
			assert.equal(drafted_retire.status, 0, `migrate new retire_auditor: ${lines(drafted_retire)}`)
			const retired = yield* migrate
			assert.equal(
				retired.status,
				0,
				`retiring the auditor's kept generation migrates: ${lines(retired)}`
			)
			const reads = yield* Effect.forEach(shared, (v) =>
				Effect.all([
					readAs(client, "r__Ask__analyst", quoted(v)),
					readAs(client, "r__Ask__auditor", quoted(v))
				])
			)
			yield* Console.log(
				`after revoking the auditor, (analyst, auditor) per Ask view: ${JSON.stringify(Arr.zip(shared, reads))}`
			)
			assert.ok(
				Arr.some(reads, ([analyst]) => Arr.join(analyst, ",") === "1,2") &&
					Arr.every(reads, ([, auditor]) => {
						const code = Arr.join(auditor, ",")
						return code === "42501" || code === "42P01"
					}),
				"revoking one reader of a coinciding projection leaves the other reading, and the revoked one reads nothing"
			)
		})
	)

/** A pinned reader keeps reading across its publisher's change, and the change applies once it retires. */
export const aPinnedReaderReadsAcrossItsPublishersChange = property.exhaust(
	finite((source) => source.draw(element(["Qsk narrowing items under Ask and Osk"]))),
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
							dropRoles(clone.member, clone.name, "Ask"),
							dropRoles(clone.member, clone.name, "Osk"),
							dropRoles(clone.member, clone.name, "Qsk")
						])
						yield* drop
						yield* sequence(checkoutRoot, clone.member, clone.name).pipe(Effect.ensuring(drop))
					})
				),
		oracle: {
			kind: "specification",
			name: "Check.Published's readViewName and sourceViewName, and Migrate.Draft's retention"
		},
		box: "a publisher, a same-build importer and a pinned importer migrated across a narrowed publication, an incompatible column drop, and the drop after the first generations retire",
		kept: [],
		kills: []
	}
)
