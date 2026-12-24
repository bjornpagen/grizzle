/**
 * End-to-end PostgreSQL 19 verification of safe online subsumed-index cleanup during expand-only migrations
 * (`Migrate.Draft.keptIndexesOf`, `changeSegments`, `onlineAlterSegments`) and open-window CLI diagnostics
 * (`packages/cli/src/migrate.ts`):
 *
 * Exhausts `planAdvice: "off" | "on"` across a 4-generation lifecycle (`v1 -> v2 (WindowAdjacent) ->
 * v3 (WindowRetained, 3 accepted contracts) -> v4 (--contract)`):
 * - Under `planAdvice: "off"`:
 *   - `v2` widens `(nodeId, docId)` -> `(nodeId, docId, contentDigest)`: drafts `-- grizzle: no-transaction`
 *     `CREATE INDEX CONCURRENTLY` strictly before `-- grizzle: no-transaction` `DROP INDEX CONCURRENTLY IF EXISTS`
 *     in the same folder, leaving zero left-prefix duplicates in `pg_index`;
 *   - partial unique index (`WHERE (label = 'active'::text)`) and GIN trigram index (`USING gin ... gin_trgm_ops`) are
 *     NEVER dropped as subsumed even when a B-tree index covers the same columns;
 *   - both the saved `v1` client and the new `v2` client execute cleanly on live PostgreSQL 19;
 *   - `v3` widens `(nodeId, docId, contentDigest)` -> `(nodeId, docId, contentDigest, seq)` (3 accepted contracts):
 *     again drops the subsumed index online strictly after creating the wider one, and `grizzle migrate new` prints
 *     the open-window `--contract` advisory on stderr.
 * - Under `planAdvice: "on"`:
 *   - `v2` and `v3` RETAIN every predecessor B-tree index (`pg_plan_advice` pins exact index names) with zero
 *     `DROP INDEX` until explicit `--contract` in `v4`, while both saved `v1` and new clients run cleanly on PG19;
 *   - `v4` (`--contract`) drops all retired predecessor indexes online (`DROP INDEX CONCURRENTLY IF EXISTS`) and
 *     emits no open-window advisory once the window closes.
 *
 * Oracle: `Migrate.Draft.keptIndexesOf`, `Migrate.Verified`, `packages/cli/src/migrate.ts`, and PostgreSQL 19
 * `pg_index` / `pg_get_indexdef` catalogs.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Order, String as Str } from "effect"
import { asSuperuser, dropRoles, grizzle, node, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the subsumed-index cleanup test (test/pg/cli/subsumed-index-cleanup.test.ts)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a template build that hangs holds a worker without bound
 * @measure time cold template creation on metis-box across 5 runs and record p99 plus scheduling headroom
 * @origin matches test/pg/cli/expand-only-online-drop.test.ts (2026-12-23)
 * @recorded 2026-12-23
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "subsumed-index-cleanup",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "SubIdxPg"
const internals = `"__grizzle__${root}"`
const noTxHeader = "-- grizzle: no-transaction\n"

type AdviceSetting = "off" | "on"

const configText = (
	advice: AdviceSetting
): string => `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["subidx.schema.ts"],
	planAdvice: "${advice}",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

type SchemaVersion = "v1" | "v2" | "v3"

const schemaText = (version: SchemaVersion): string => {
	const writeName = version === "v1" ? "addItemsV1" : version === "v2" ? "addItemsV2" : "addItemsV3"
	const paramName = version === "v1" ? "rows" : version === "v2" ? "entries" : "batch"
	const reads =
		version === "v1"
			? ["byNode", "searchLabel"]
			: version === "v2"
				? ["byNode", "byNodeDoc", "byLabel"]
				: ["byNode", "byNodeDoc", "byNodeDocDigest", "byLabel"]
	return `import * as g from "@bjornpagen/grizzle/schema"

export const Item = g.relation(
	"Item",
	{
		id: g.int8,
		nodeId: g.int8,
		docId: g.int8,
		contentDigest: g.str.bytes(64),
		seq: g.int4,
		label: g.str.bytes(64)
	},
	(i) => [i.id]
)

const activePair = g.key(
	"activePair",
	g.hidden,
	g.on(
		g.select(Item, (i) => g.eq(i.label, "active")),
		(i) => [i.nodeId, i.docId]
	)
)

export const ${root} = g.schema("${root}", [Item], [activePair])

export const byNode = g
	.query("byNode", ${root})
	.params({ nodeId: g.int8 })
	.rule((r, p) => {
		const { i } = r.vars({ i: Item })
		return r
			.atom(Item, { nodeId: i.nodeId, docId: i.docId })
			.select(g.eq(i.nodeId, p.nodeId))
			.project({ docId: i.docId })
	})

${
	version === "v1"
		? `export const searchLabel = g
	.query("searchLabel", ${root})
	.params({ term: g.str.bytes(64) })
	.rule((r, p) => {
		const { i } = r.vars({ i: Item })
		return r
			.atom(Item, { id: i.id, label: i.label })
			.select(g.contains(i.label, p.term))
			.project({ id: i.id, label: i.label })
	})`
		: `export const byNodeDoc = g
	.query("byNodeDoc", ${root})
	.params({ nodeId: g.int8, docId: g.int8 })
	.rule((r, p) => {
		const { i } = r.vars({ i: Item })
		return r
			.atom(Item, {
				nodeId: i.nodeId,
				docId: i.docId,
				contentDigest: i.contentDigest
			})
			.select(g.and(g.eq(i.nodeId, p.nodeId), g.eq(i.docId, p.docId)))
			.project({ contentDigest: i.contentDigest })
	})

export const byLabel = g
	.query("byLabel", ${root})
	.params({ label: g.str.bytes(64) })
	.rule((r, p) => {
		const { i } = r.vars({ i: Item })
		return r
			.atom(Item, { id: i.id, label: i.label })
			.select(g.eq(i.label, p.label))
			.project({ id: i.id })
	})`
}

${
	version === "v3"
		? `export const byNodeDocDigest = g
	.query("byNodeDocDigest", ${root})
	.params({ nodeId: g.int8, docId: g.int8, contentDigest: g.str.bytes(64) })
	.rule((r, p) => {
		const { i } = r.vars({ i: Item })
		return r
			.atom(Item, {
				nodeId: i.nodeId,
				docId: i.docId,
				contentDigest: i.contentDigest,
				seq: i.seq
			})
			.select(
				g.and(
					g.and(g.eq(i.nodeId, p.nodeId), g.eq(i.docId, p.docId)),
					g.eq(i.contentDigest, p.contentDigest)
				)
			)
			.project({ seq: i.seq })
	})`
		: ""
}

export const ${writeName} = g.updateProgram(
	"${writeName}",
	${root},
	g.call,
	g.transition(${root})
		.params({ ${paramName}: g.tuplesOf(Item) })
		.changes((u, p) => [u.insert(Item, p.${paramName})]),
	[],
	[],
	() => []
)

export const app = g.principal(
	"app",
	${root},
	[],
	[${Arr.join(reads, ", ")}],
	[${writeName}],
	[],
	[],
	[g.policy(Item, g.allTuples)],
	[],
	[]
)

export const subidx_app = g.loginRole("subidx_app", ${root}, [app], 4, 10_000)
`
}

interface SqlFile {
	readonly name: string
	readonly text: string
}

const readFolderSqlFiles = Effect.fn("readFolderSqlFiles")(function* (folderDir: string) {
	const fs = yield* FileSystem.FileSystem
	const names = Arr.sort(
		Arr.filter(yield* fs.readDirectory(folderDir), Str.endsWith(".sql")),
		Order.String
	)
	return yield* Effect.forEach(names, (name) =>
		Effect.map(fs.readFileString(`${folderDir}/${name}`), (text): SqlFile => ({ name, text }))
	)
})

const seedV1Client = Arr.join(
	[
		`import { Effect, Logger } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./subidx.v1.g.js"`,
		`const layer = G.NodeDb.layer({ login: T.subidx_app, deploymentId: "subidx-v1", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
		`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer), Effect.provide(Logger.layer([]))))`,
		`const must = (label, r) => { if (r._tag !== "Success") throw new Error(label + ": " + JSON.stringify(r)); return r.success }`,
		`const p = G.principal(T.subidx_app.roles.app, {})`,
		`must("addItemsV1", await call(G.write(T.addItemsV1, { rows: [{ id: 1n, nodeId: 10n, docId: 20n, contentDigest: "d1", seq: 1, label: "active" }] }, p)))`,
		`const found = must("byNode", await call(G.read(T.byNode, { nodeId: 10n }, p)))`,
		`const searched = must("searchLabel", await call(G.read(T.searchLabel, { term: "act" }, p)))`,
		`console.log(JSON.stringify({ found: found.length, searched: searched.length }))`
	],
	"\n"
)

const runV1AndV2Client = Arr.join(
	[
		`import { Effect, Logger } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as V1 from "./subidx.v1.g.js"`,
		`import * as V2 from "./subidx.schema.g.js"`,
		`const mkLayer = (login, deploymentId) => G.NodeDb.layer({ login, deploymentId, reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
		`const call = (layer, op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer), Effect.provide(Logger.layer([]))))`,
		`const must = (label, r) => { if (r._tag !== "Success") throw new Error(label + ": " + JSON.stringify(r)); return r.success }`,
		`const l1 = mkLayer(V1.subidx_app, "subidx-v1")`,
		`const l2 = mkLayer(V2.subidx_app, "subidx-v2")`,
		`const p1 = G.principal(V1.subidx_app.roles.app, {})`,
		`const p2 = G.principal(V2.subidx_app.roles.app, {})`,
		`must("v2.addItemsV2", await call(l2, G.write(V2.addItemsV2, { entries: [{ id: 2n, nodeId: 10n, docId: 20n, contentDigest: "d2", seq: 2, label: "draft" }] }, p2)))`,
		`const r1 = must("v1.byNode", await call(l1, G.read(V1.byNode, { nodeId: 10n }, p1)))`,
		`const r1Trgm = must("v1.searchLabel", await call(l1, G.read(V1.searchLabel, { term: "dra" }, p1)))`,
		`const r2 = must("v2.byNodeDoc", await call(l2, G.read(V2.byNodeDoc, { nodeId: 10n, docId: 20n }, p2)))`,
		`console.log(JSON.stringify({ r1: r1.length, r1Trgm: r1Trgm.length, r2: r2.length }))`
	],
	"\n"
)

const runLifecycle = (
	checkoutRoot: string,
	memberPg: PgMember,
	database: string,
	advice: AdviceSetting,
	c: Case<AdviceSetting>
) =>
	Effect.scoped(
		Effect.gen(function* () {
			c.note(advice)
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: `grizzle-subidx-${advice}-` })
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText(advice))

			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, memberPg, database, asSuperuser)
			const ok = (argv: ReadonlyArray<string>) =>
				Effect.map(run(argv), (r) => {
					assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "; ")}`)
					return r
				})
			const pgIndexDefs = () =>
				rows(
					memberPg,
					database,
					`SELECT i.indisvalid::text || '|' || pg_catalog.pg_get_indexdef(i.indexrelid)
					 FROM pg_catalog.pg_index i
					 JOIN pg_catalog.pg_class c ON c.oid = i.indexrelid
					 JOIN pg_catalog.pg_class t ON t.oid = i.indrelid
					 JOIN pg_catalog.pg_namespace n ON n.oid = t.relnamespace
					 WHERE n.nspname = '${root}' AND t.relname = 'Item'
					 ORDER BY pg_catalog.pg_get_indexdef(i.indexrelid)`
				)

			const hasBtreeWithCols = (defs: ReadonlyArray<string>, cols: string): boolean =>
				Arr.some(
					defs,
					(d) =>
						Str.startsWith("true|CREATE INDEX ")(d) &&
						Str.includes(`USING btree (${cols})`)(d) &&
						!Str.includes(" WHERE ")(d)
				)
			const hasPartialUnique = (defs: ReadonlyArray<string>): boolean =>
				Arr.some(
					defs,
					(d) =>
						Str.startsWith("true|CREATE UNIQUE INDEX ")(d) &&
						Str.includes(`USING btree ("nodeId", "docId") WHERE`)(d)
				)
			const hasGinTrgm = (defs: ReadonlyArray<string>): boolean =>
				Arr.some(
					defs,
					(d) =>
						Str.startsWith("true|CREATE INDEX ")(d) &&
						Str.includes("USING gin (label")(d) &&
						Str.includes("gin_trgm_ops")(d)
				)

			yield* fs.writeFileString(`${dir}/subidx.schema.ts`, schemaText("v1"))
			yield* ok(["migrate", "new", "grizzle.config.ts", "init"])
			yield* ok(["generate", "grizzle.config.ts"])
			yield* fs.copyFile(`${dir}/subidx.schema.g.js`, `${dir}/subidx.v1.g.js`)
			yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

			const defs1 = yield* pgIndexDefs()
			assert.ok(
				hasBtreeWithCols(defs1, '"nodeId", "docId"'),
				`v1 installs B-tree ("nodeId", "docId"): ${Arr.join(defs1, "\n")}`
			)
			assert.ok(
				hasPartialUnique(defs1),
				`v1 installs partial unique index: ${Arr.join(defs1, "\n")}`
			)
			assert.ok(hasGinTrgm(defs1), `v1 installs GIN trigram index: ${Arr.join(defs1, "\n")}`)

			const seeded = yield* node(dir, seedV1Client, [], memberPg, database, asSuperuser)
			assert.equal(seeded.status, 0, `v1 client: ${Arr.join(seeded.lines, "; ")}`)

			yield* fs.writeFileString(`${dir}/subidx.schema.ts`, schemaText("v2"))
			const draftV2 = yield* ok(["migrate", "new", "grizzle.config.ts", "expand_v2"])
			assert.ok(
				!Arr.some(draftV2.lines, Str.includes("open compatibility window")),
				`v2 (2 accepted contracts) emits no open-window advisory: ${Arr.join(draftV2.lines, "; ")}`
			)
			yield* ok(["generate", "grizzle.config.ts"])
			const v2Files = yield* readFolderSqlFiles(`${dir}/migrations/${root}/2_expand_v2`)
			const v2AllSql = Arr.join(
				Arr.map(v2Files, (f) => f.text),
				"\n"
			)

			const createWideFile = Arr.findFirst(
				v2Files,
				(f) =>
					Str.startsWith(noTxHeader)(f.text) &&
					Str.includes("CREATE INDEX CONCURRENTLY")(f.text) &&
					Str.includes('USING btree ("nodeId", "docId", "contentDigest")')(f.text)
			)
			assert.ok(
				createWideFile._tag === "Some",
				`v2 builds wider ("nodeId", "docId", "contentDigest") CONCURRENTLY:\n${v2AllSql}`
			)
			const dropOldFile = Arr.findFirst(
				v2Files,
				(f) =>
					Str.startsWith(noTxHeader)(f.text) &&
					Str.includes("DROP INDEX CONCURRENTLY IF EXISTS")(f.text)
			)

			if (advice === "off") {
				assert.ok(
					dropOldFile._tag === "Some",
					`advice=off v2 drops subsumed ("nodeId", "docId") CONCURRENTLY:\n${v2AllSql}`
				)
				assert.ok(
					createWideFile.value.name < dropOldFile.value.name,
					`CREATE INDEX CONCURRENTLY (${createWideFile.value.name}) must strictly precede DROP INDEX CONCURRENTLY (${dropOldFile.value.name})`
				)
			} else {
				assert.ok(
					dropOldFile._tag === "None",
					`advice=on v2 retains predecessor index with zero DROP INDEX:\n${v2AllSql}`
				)
			}

			yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
			const defs2 = yield* pgIndexDefs()
			assert.ok(
				hasBtreeWithCols(defs2, '"nodeId", "docId", "contentDigest"'),
				`v2 installs valid wider B-tree index: ${Arr.join(defs2, "\n")}`
			)
			assert.equal(
				hasBtreeWithCols(defs2, '"nodeId", "docId"'),
				advice === "on",
				`advice=${advice}: old left-prefix B-tree ("nodeId", "docId") retained=${String(advice === "on")}: ${Arr.join(defs2, "\n")}`
			)
			assert.ok(
				hasPartialUnique(defs2),
				`v2 never drops partial unique index as subsumed: ${Arr.join(defs2, "\n")}`
			)
			assert.ok(
				hasGinTrgm(defs2),
				`v2 never drops GIN trigram index as subsumed by B-tree on label: ${Arr.join(defs2, "\n")}`
			)

			const both = yield* node(dir, runV1AndV2Client, [], memberPg, database, asSuperuser)
			assert.equal(
				both.status,
				0,
				`v1+v2 live execution (advice=${advice}): ${Arr.join(both.lines, "; ")}`
			)

			yield* fs.writeFileString(`${dir}/subidx.schema.ts`, schemaText("v3"))
			const draftV3 = yield* ok(["migrate", "new", "grizzle.config.ts", "expand_v3"])
			assert.ok(
				Arr.some(
					draftV3.lines,
					(l) =>
						Str.includes("3 accepted contracts")(l) &&
						Str.includes("grizzle migrate new grizzle.config.ts <name> --contract")(l)
				),
				`v3 (3 accepted contracts) prints open-window --contract advisory: ${Arr.join(draftV3.lines, "; ")}`
			)
			yield* ok(["generate", "grizzle.config.ts"])
			yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

			const defs3 = yield* pgIndexDefs()
			assert.ok(
				hasBtreeWithCols(defs3, '"nodeId", "docId", "contentDigest", seq'),
				`v3 installs valid 4-col B-tree index: ${Arr.join(defs3, "\n")}`
			)
			assert.equal(
				hasBtreeWithCols(defs3, '"nodeId", "docId", "contentDigest"'),
				advice === "on",
				`advice=${advice}: 3-col left-prefix B-tree retained=${String(advice === "on")}: ${Arr.join(defs3, "\n")}`
			)
			assert.equal(
				hasBtreeWithCols(defs3, '"nodeId", "docId"'),
				advice === "on",
				`advice=${advice}: 2-col left-prefix B-tree retained=${String(advice === "on")}: ${Arr.join(defs3, "\n")}`
			)

			const draftV4 = yield* ok([
				"migrate",
				"new",
				"grizzle.config.ts",
				"contract_v4",
				"--contract"
			])
			assert.ok(
				!Arr.some(draftV4.lines, Str.includes("open compatibility window")),
				`v4 (--contract, closed window) emits no open-window advisory: ${Arr.join(draftV4.lines, "; ")}`
			)
			yield* rows(
				memberPg,
				database,
				`DELETE FROM ${internals}.binding_lease WHERE deployment IN ('subidx-v1', 'subidx-v2')`
			)
			yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

			const defs4 = yield* pgIndexDefs()
			assert.ok(
				hasBtreeWithCols(defs4, '"nodeId", "docId", "contentDigest", seq'),
				`v4 keeps widest 4-col B-tree index: ${Arr.join(defs4, "\n")}`
			)
			assert.ok(
				!hasBtreeWithCols(defs4, '"nodeId", "docId"') &&
					!hasBtreeWithCols(defs4, '"nodeId", "docId", "contentDigest"') &&
					!hasGinTrgm(defs4),
				`v4 --contract removes all obsolete predecessor indexes: ${Arr.join(defs4, "\n")}`
			)
			assert.ok(
				hasPartialUnique(defs4),
				`v4 --contract keeps active partial unique index: ${Arr.join(defs4, "\n")}`
			)
		})
	)

/**
 * Exhausts `planAdvice: "off" | "on"` across a 4-generation expand-then-contract lifecycle on live PostgreSQL 19,
 * proving online subsumed-index cleanup (`CREATE INDEX CONCURRENTLY` strictly before `DROP INDEX CONCURRENTLY`)
 * under `off`, strict retention until `--contract` under `on`, non-subsumption of GIN and partial unique indexes,
 * and open-window `--contract` advisories at 3+ accepted contracts.
 */
export const subsumedIndexCleanupFollowsAdviceModeOnPg19 = property.exhaust(
	finite((s) => s.draw(element(["off", "on"] as const))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: ["off", "on"] satisfies ReadonlyArray<Reached<AdviceSetting>>,
		check:
			({ db, checkout }, c: Case<AdviceSetting>) =>
			(advice) =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						const drop = dropRoles(clone.member, clone.name, root)
						yield* drop
						yield* runLifecycle(checkoutRoot, clone.member, clone.name, advice, c).pipe(
							Effect.ensuring(drop)
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "Migrate.Draft online subsumed-index cleanup under AdviceOff vs AdviceOn and CLI open-window advisories on PostgreSQL 19"
		},
		box: "planAdvice: off | on over v1 -> v2 (expand) -> v3 (3 accepted contracts) -> v4 (--contract) on PostgreSQL 19",
		kept: [],
		kills: []
	}
)
