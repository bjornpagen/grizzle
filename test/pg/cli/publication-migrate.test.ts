/**
 * Publication migration lifecycle on stock PostgreSQL 19: Pbx publishes `items` and `codes` over populated `Pbx.Item`,
 * and Rbx imports `items` (`g.sameBundle`) for `analyst`. Across widen, unkey refusal, unimported publication
 * withdrawal (`codes`), unimport, predecessor drain, and full withdrawal (`items`):
 *
 * - every valid transition exits 0 across `generate`, `migrate new`, and `migrate`, emitting content-addressed `ps__*`
 *   / `pb__*` `CREATE VIEW` and `DROP VIEW` statements;
 * - dropping the imported key column (`unkey`) is refused at `generate` (exit 1), writing no folder and touching no DB
 *   views or rows;
 * - `r__Rbx__analyst` reads `[1, 2]` through every live barrier view and is refused (`42501`) on every real `ps__*`
 *   source view and on `"Pbx"."Item"`;
 * - populated `"Pbx"."Item"` rows survive byte-identically across every transition and withdrawal.
 *
 * It runs the engine the Idris gate built in the checkout (`compiler/build/exec/grizzle-compile`), a build output no
 * checkout copy a mutant runs in holds, so it states no TS-runner kill; Idris compiler kills live in
 * `compiler/test/kills/gate.sh`.
 *
 * Oracle: the specification, Ddl.Published's content-addressed views and Migrate.Draft's retention/release rules.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import * as Pg from "pg"
import { asSuperuser, dropRoles, grizzle, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the publication migration test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "publication-migrate",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const config = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["rbx.schema.ts", "pbx.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

/** Pbx: Item, `items` publishing `projection`, and `codes` when `withCodes`. */
const pbx = (
	projection: string,
	withItems: boolean,
	withCodes: boolean
) => `import * as g from "@bjornpagen/grizzle/schema"

export const Item = g.relation("Item", { id: g.int4, title: g.int4 }, (i) => [i.id])
${withItems ? `export const items = g.publish("items", Item, (i) => [${projection}])` : ""}
${withCodes ? `export const codes = g.publish("codes", Item, (i) => [i.id])` : ""}
export const Pbx = g.schema("Pbx", [Item], [${Arr.join(Arr.filter([withItems ? "items" : "", withCodes ? "codes" : ""], Str.isNonEmpty), ", ")}])
export const editor = g.principal("editor", Pbx, [], [], [], [], [], [], [], [])
export const editor_app = g.loginRole("editor_app", Pbx, [editor], 4, 10_000)
`

/** Rbx: imports `items` (its id) when `imports`; its analyst is offered `items` (and `codes`). */
const rbx = (imports: boolean, withItems: boolean, withCodes: boolean, deadlineMillis: number) => {
	const imported = Arr.filter(
		[withItems || imports ? "items" : "", withCodes ? "codes" : ""],
		Str.isNonEmpty
	)
	const importLine =
		imported.length > 0 ? `import { ${Arr.join(imported, ", ")} } from "./pbx.schema.ts"\n` : ""
	return `import * as g from "@bjornpagen/grizzle/schema"
${importLine}
${imports ? `export const Zone = g.import("Zone", { publication: items, definition: g.sameBundle }, (p) => [p.id], (z) => [z.id])` : ""}
export const RbxContent = g.schema("RbxContent", [${imports ? "Zone" : ""}], [])
export const Rbx = g.layer("Rbx", [RbxContent], [], [])
${
	imports
		? `export const zones = g
	.query("zones", Rbx)
	.scans(Zone)
	.rule((r) => {
		const { z } = r.vars({ z: Zone })
		return r.atom(Zone, { id: z.id }).project({ id: z.id })
	})`
		: ""
}
export const analyst = g.principal("analyst", Rbx, [], [${imports ? "zones" : ""}], [], [], [], [], [], [])
export const analyst_app = g.loginRole("analyst_app", Rbx, [analyst], 4, ${String(deadlineMillis)})
${withItems ? "export const itemsGrant = g.grant(items, [analyst])" : ""}
${withCodes ? "export const codesGrant = g.grant(codes, [analyst])" : ""}
`
}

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

const quoted = (schemaDotView: string): string =>
	Arr.join(
		Arr.map(Str.split(".")(schemaDotView), (part) => `"${part}"`),
		"."
	)

const sequence = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-pubmig-" })
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, config)

			const write = (p: string, r: string) =>
				Effect.all([
					fs.writeFileString(`${dir}/pbx.schema.ts`, p),
					fs.writeFileString(`${dir}/rbx.schema.ts`, r)
				])
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const lines = (r: { readonly lines: ReadonlyArray<string> }) => Arr.join(r.lines, "; ")

			const listViews = () =>
				rows(
					member,
					database,
					"SELECT n.nspname || '.' || c.relname FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE c.relkind = 'v' AND n.nspname IN ('__grizzle__Pbx__published', '__grizzle__Rbx__imports') ORDER BY 1"
				)
			const itemRows = () =>
				rows(member, database, `SELECT id, title FROM "Pbx"."Item" ORDER BY id`)
			const folderSqlFor = (name: string) =>
				Effect.gen(function* () {
					const chunks: Array<string> = []
					for (const root of ["Pbx", "Rbx"]) {
						const folder = `${dir}/migrations/${root}`
						if (yield* fs.exists(folder)) {
							const matching = Arr.filter(yield* fs.readDirectory(folder), Str.includes(`_${name}`))
							for (const f of matching) {
								const sqls = Arr.filter(
									yield* fs.readDirectory(`${folder}/${f}`),
									Str.endsWith(".sql")
								)
								for (const s of sqls) {
									chunks.push(yield* fs.readFileString(`${folder}/${f}/${s}`))
								}
							}
						}
					}
					return Arr.join(chunks, "\n")
				})

			const applyStepWith = (name: string, p: string, r: string, extra: ReadonlyArray<string>) =>
				Effect.gen(function* () {
					yield* write(p, r)
					const gen = yield* run(["generate", "grizzle.config.ts"])
					assert.equal(gen.status, 0, `${name}: generate exits 0: ${lines(gen)}`)
					const drafted = yield* run(["migrate", "new", "grizzle.config.ts", name, ...extra])
					assert.equal(drafted.status, 0, `${name}: migrate new exits 0: ${lines(drafted)}`)
					const sqlText = yield* folderSqlFor(name)
					const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
					assert.equal(applied.status, 0, `${name}: migrate exits 0: ${lines(applied)}`)
					return sqlText
				})
			const applyStep = (name: string, p: string, r: string) => applyStepWith(name, p, r, [])

			const initSql = yield* applyStep(
				"init",
				pbx("i.id", true, true),
				rbx(true, true, true, 10_000)
			)
			assert.ok(
				Str.includes('CREATE VIEW "__grizzle__Pbx__published".ps__')(initSql) &&
					Str.includes('CREATE VIEW "__grizzle__Rbx__imports".pb__')(initSql),
				"init emits content-addressed source (ps__*) and barrier (pb__*) views"
			)

			const client = yield* session(member, database)
			yield* Effect.promise(() => client.query(`INSERT INTO "Pbx"."Item" VALUES (1, 10), (2, 20)`))
			const expectedRows = ["1|10", "2|20"]

			const initViews = yield* listViews()
			const initSources = Arr.filter(initViews, Str.startsWith("__grizzle__Pbx__published.ps__"))
			const initBarriers = Arr.filter(initViews, Str.startsWith("__grizzle__Rbx__imports.pb__"))
			assert.ok(
				initSources.length >= 1 && initBarriers.length >= 1,
				`init installs published source and barrier views: ${Arr.join(initViews, ", ")}`
			)
			for (const b of initBarriers) {
				assert.deepEqual(
					yield* readAs(client, "r__Rbx__analyst", quoted(b)),
					["1", "2"],
					`analyst reads populated rows through barrier view ${b}`
				)
			}
			for (const s of initSources) {
				assert.equal(
					yield* stateAs(client, "r__Rbx__analyst", `SELECT id FROM ${quoted(s)}`),
					"42501",
					`analyst is refused direct access to real source view ${s}`
				)
			}
			assert.equal(
				yield* stateAs(client, "r__Rbx__analyst", `SELECT id FROM "Pbx"."Item"`),
				"42501",
				"analyst is refused direct access to Pbx.Item"
			)

			const widenSql = yield* applyStep(
				"widen",
				pbx("i.id, i.title", true, true),
				rbx(true, true, true, 10_000)
			)
			assert.ok(
				Str.includes('CREATE VIEW "__grizzle__Pbx__published".ps__')(widenSql),
				"widening emits a new content-addressed source view beside the previous one"
			)
			const widenedViews = yield* listViews()
			assert.ok(
				Arr.every(initViews, (v) => Arr.contains(widenedViews, v)) &&
					widenedViews.length > initViews.length,
				`widening keeps prior views beside the new ones: ${Arr.join(widenedViews, ", ")}`
			)
			assert.deepEqual(yield* itemRows(), expectedRows, "widening preserves Pbx.Item rows")
			for (const b of Arr.filter(widenedViews, Str.startsWith("__grizzle__Rbx__imports.pb__"))) {
				assert.deepEqual(
					yield* readAs(client, "r__Rbx__analyst", quoted(b)),
					["1", "2"],
					`analyst still reads [1, 2] through barrier view ${b} after widen`
				)
			}

			const foldersBeforeRefusal = yield* fs.readDirectory(`${dir}/migrations/Pbx`)
			yield* write(pbx("i.title", true, true), rbx(true, true, true, 10_000))
			const unkey = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(
				unkey.status,
				1,
				`dropping the imported key column from items must be refused: ${lines(unkey)}`
			)
			assert.ok(unkey.lines.length > 0, "unkey refusal prints a diagnostic")
			assert.deepEqual(
				yield* fs.readDirectory(`${dir}/migrations/Pbx`),
				foldersBeforeRefusal,
				"refused unkey writes no migration folder"
			)
			assert.deepEqual(yield* listViews(), widenedViews, "refused unkey leaves DB views unchanged")
			assert.deepEqual(yield* itemRows(), expectedRows, "refused unkey leaves Pbx.Item rows intact")

			yield* applyStep("withdrawcodes", pbx("i.id", true, false), rbx(true, true, false, 10_000))
			assert.deepEqual(yield* itemRows(), expectedRows, "withdrawcodes preserves Pbx.Item rows")
			const afterWithdrawCodes = yield* listViews()
			for (const b of Arr.filter(
				afterWithdrawCodes,
				Str.startsWith("__grizzle__Rbx__imports.pb__")
			)) {
				assert.deepEqual(
					yield* readAs(client, "r__Rbx__analyst", quoted(b)),
					["1", "2"],
					`analyst reads [1, 2] through ${b} after withdrawing unimported codes`
				)
			}

			yield* applyStep("unimport", pbx("i.id", true, false), rbx(false, true, false, 10_000))
			assert.deepEqual(yield* itemRows(), expectedRows, "unimport preserves Pbx.Item rows")
			yield* applyStepWith("drain", pbx("i.id", true, false), rbx(false, true, false, 11_000), [
				"--contract"
			])
			assert.deepEqual(yield* itemRows(), expectedRows, "drain preserves Pbx.Item rows")

			const withdrawAllSql = yield* applyStep(
				"withdrawall",
				pbx("i.id", false, false),
				rbx(false, false, false, 11_000)
			)
			const finalViews = yield* listViews()
			assert.ok(
				finalViews.length < widenedViews.length || Str.includes("DROP VIEW")(withdrawAllSql),
				`withdrawing all publications releases retired publication views: remaining=${Arr.join(finalViews, ", ")}`
			)
			assert.deepEqual(
				Arr.filter(finalViews, Str.startsWith("__grizzle__Rbx__imports.")),
				[],
				`Rbx holds no barrier views after unimport, drain and full withdrawal: ${Arr.join(finalViews, ", ")}`
			)
			assert.deepEqual(
				yield* itemRows(),
				expectedRows,
				"Pbx.Item rows remain byte-identical after full publication withdrawal"
			)
		})
	)

export const aPublicationMigrates = property.exhaust(
	finite(
		() =>
			"Pbx publishing items and codes to Rbx across widen, unkey refusal, unimport and withdrawal"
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
						const drop = Effect.all([
							dropRoles(clone.member, clone.name, "Rbx"),
							dropRoles(clone.member, clone.name, "Pbx")
						])
						yield* drop
						yield* sequence(checkoutRoot, clone.member, clone.name).pipe(Effect.ensuring(drop))
					})
				),
		oracle: {
			kind: "specification",
			name: "Ddl.Published content-addressed views and Migrate.Draft publication retention/release rules"
		},
		box: "Pbx publishing items and codes over populated Pbx.Item to Rbx across widen, unkey refusal, codes withdrawal, unimport, drain and full withdrawal",
		kept: [],
		kills: []
	}
)
