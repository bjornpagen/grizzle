/**
 * History-aware B-tree index planning across multi-generation expand and contract migrations on live PostgreSQL 19:
 *
 * - M1 (`1_init`):
 *   - `Fact(id PK, a, b, c)` queried by `(a, b, c)` installs a secondary B-tree index on `(a, b, c)`.
 *   - `Note(id PK, a, b, c)` queried by `(b)` and `(a, b, c)` installs a secondary B-tree index on `(b, a, c)`.
 *   - `grizzle generate` and `grizzle check` pass; `grizzle migrate` installs both indexes on PG19.
 * - M2 (`2_expand`, expand-only):
 *   - `Fact` simplifies to query `(a, b)` -> M2 emits ZERO `CREATE INDEX` and ZERO `DROP INDEX`, reusing
 *     `(a, b, c)` without building a redundant `(a, b)` index.
 *   - `Note` drops the `(b)` query leaving `(a, b, c)` -> M2 preserves `(b, a, c)` without building a
 *     permuted duplicate `(a, b, c)`.
 *   - `grizzle generate` and `grizzle check` pass; redrafting without `--contract` writes zero folders.
 *   - Both saved `v1` and new `v2` clients execute cleanly on PG19.
 * - M3 (`3_contract`, `--contract`):
 *   - `Fact` creates `(a, b)` via `CREATE INDEX CONCURRENTLY` BEFORE dropping M1's `(a, b, c)` index via
 *     `DROP INDEX CONCURRENTLY` (both `-- grizzle: no-transaction`).
 *   - `Note` keeps its M1 `(b, a, c)` index (same OID / name) with zero index churn.
 *   - `grizzle generate` and `grizzle check` pass; redrafting without `--contract` writes zero folders.
 *   - After applying M3 on PG19, `pg_index` holds ONLY `(a, b)` on `Fact` and ONLY `(b, a, c)` on `Note`,
 *     and the `v3` client reads both cleanly.
 *
 * Oracle: `Analysis.Index.planIndexesWith`, `Ddl.Snapshot.snapshotPriorIndexes`, `Compile.Pipeline.answer`,
 * `grizzle check`, and PostgreSQL 19 `pg_catalog.pg_index`.
 */

import { assert, unorderedEqual } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, Order, String as Str } from "effect"
import { asSuperuser, dropRoles, grizzle, node, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind measured
 * @evidence the empty template of test/pg/cli/migrate-retain-window-access.test.ts, built under the same budget.
 * @scope one template build of an empty database on one member
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "migrate-index-history",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "IdxHistPg"
const internals = `"__grizzle__${root}"`

const configText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["idxhist.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

type SchemaVersion = "v1" | "v2"

const schemaText = (
	version: SchemaVersion
): string => `import * as g from "@bjornpagen/grizzle/schema"

export const Fact = g.relation(
	"Fact",
	{ id: g.int4, a: g.int4, b: g.int4, c: g.int4 },
	(f) => [f.id]
)

export const Note = g.relation(
	"Note",
	{ id: g.int4, a: g.int4, b: g.int4, c: g.int4 },
	(n) => [n.id]
)

export const ${root} = g.schema("${root}", [Fact, Note], [])

export const seedData = g.updateProgram(
	"seedData",
	${root},
	g.call,
	g.transition(${root})
		.params({ facts: g.tuplesOf(Fact), notes: g.tuplesOf(Note) })
		.changes((u, p) => [u.insert(Fact, p.facts), u.insert(Note, p.notes)]),
	[],
	[],
	() => []
)

${
	version === "v1"
		? `export const readFactABC = g
	.query("readFactABC", ${root})
	.params({ a: g.int4, b: g.int4, c: g.int4 })
	.rule((r, p) => {
		const { f } = r.vars({ f: Fact })
		return r
			.atom(Fact, { id: f.id, a: p.a, b: p.b, c: p.c })
			.project({ a: p.a, b: p.b, c: p.c })
	})

export const readNoteB = g
	.query("readNoteB", ${root})
	.params({ b: g.int4 })
	.rule((r, p) => {
		const { n } = r.vars({ n: Note })
		return r.atom(Note, { id: n.id, a: n.a, b: p.b, c: n.c }).project({ b: p.b })
	})`
		: `export const readFactAB = g
	.query("readFactAB", ${root})
	.params({ a: g.int4, b: g.int4 })
	.rule((r, p) => {
		const { f } = r.vars({ f: Fact })
		return r.atom(Fact, { id: f.id, a: p.a, b: p.b, c: f.c }).project({ a: p.a, b: p.b })
	})`
}

export const readNoteABC = g
	.query("readNoteABC", ${root})
	.params({ a: g.int4, b: g.int4, c: g.int4 })
	.rule((r, p) => {
		const { n } = r.vars({ n: Note })
		return r
			.atom(Note, { id: n.id, a: p.a, b: p.b, c: p.c })
			.project({ a: p.a, b: p.b, c: p.c })
	})

export const app = g.principal(
	"app",
	${root},
	[],
	[${version === "v1" ? "readFactABC, readNoteB, readNoteABC" : "readFactAB, readNoteABC"}],
	[seedData],
	[],
	[],
	[g.policy(Fact, g.allTuples), g.policy(Note, g.allTuples)],
	[],
	[]
)

export const client = g.loginRole("client", ${root}, [app], 4, 10_000)
`

const readFolderFiles = Effect.fn("readFolderFiles")(function* (folderDir: string) {
	const fs = yield* FileSystem.FileSystem
	const names = Arr.sort(
		Arr.filter(yield* fs.readDirectory(folderDir), Str.endsWith(".sql")),
		Order.String
	)
	return yield* Effect.forEach(names, (name) =>
		Effect.map(fs.readFileString(`${folderDir}/${name}`), (text) => ({ name, text }))
	)
})

/** Non-primary secondary index key column lists on `table`, ordered by key columns. */
const secondaryIndexColsOn = (memberPg: PgMember, database: string, table: string) =>
	rows(
		memberPg,
		database,
		`SELECT string_agg(a.attname, ',' ORDER BY u.ord)
		 FROM pg_catalog.pg_index ix
		 JOIN pg_catalog.pg_class t ON t.oid = ix.indrelid
		 JOIN pg_catalog.pg_namespace n ON n.oid = t.relnamespace
		 JOIN LATERAL unnest(ix.indkey) WITH ORDINALITY AS u(attnum, ord) ON true
		 JOIN pg_catalog.pg_attribute a ON a.attrelid = t.oid AND a.attnum = u.attnum
		 WHERE n.nspname = '${root}' AND t.relname = '${table}' AND NOT ix.indisprimary
		 GROUP BY ix.indexrelid
		 ORDER BY 1`
	)

/** Non-primary secondary index names and OIDs on `table`, derived from `pg_catalog`. */
const secondaryIndexIdentitiesOn = (memberPg: PgMember, database: string, table: string) =>
	rows(
		memberPg,
		database,
		`SELECT c.relname || '|' || c.oid::text
		 FROM pg_catalog.pg_index ix
		 JOIN pg_catalog.pg_class c ON c.oid = ix.indexrelid
		 JOIN pg_catalog.pg_class t ON t.oid = ix.indrelid
		 JOIN pg_catalog.pg_namespace n ON n.oid = t.relnamespace
		 WHERE n.nspname = '${root}' AND t.relname = '${table}' AND NOT ix.indisprimary
		 ORDER BY c.relname`
	)

const runV1SeedClient = Arr.join(
	[
		`import { Effect, Logger } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./idxhist.v1.g.js"`,
		`const layer = G.NodeDb.layer({ login: T.client, deploymentId: "idxhist-v1", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
		`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer), Effect.provide(Logger.layer([]))))`,
		`const must = (label, r) => { if (r._tag !== "Success") throw new Error(label + ": " + JSON.stringify(r)); return r.success }`,
		`const p = G.principal(T.client.roles.app, {})`,
		`must("seedData", await call(G.write(T.seedData, { facts: [{ id: 1, a: 10, b: 20, c: 30 }, { id: 2, a: 10, b: 20, c: 40 }], notes: [{ id: 101, a: 7, b: 8, c: 9 }] }, p)))`,
		`const f1 = must("readFactABC", await call(G.read(T.readFactABC, { a: 10, b: 20, c: 30 }, p)))`,
		`const n1 = must("readNoteABC", await call(G.read(T.readNoteABC, { a: 7, b: 8, c: 9 }, p)))`,
		`console.log(JSON.stringify({ f1, n1 }))`
	],
	"\n"
)

const runBothV1AndV2Client = Arr.join(
	[
		`import { Effect, Logger } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as V1 from "./idxhist.v1.g.js"`,
		`import * as V2 from "./idxhist.schema.g.js"`,
		`const mkLayer = (login, deploymentId) => G.NodeDb.layer({ login, deploymentId, reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
		`const call = (layer, op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer), Effect.provide(Logger.layer([]))))`,
		`const must = (label, r) => { if (r._tag !== "Success") throw new Error(label + ": " + JSON.stringify(r)); return r.success }`,
		`const l1 = mkLayer(V1.client, "idxhist-v1")`,
		`const l2 = mkLayer(V2.client, "idxhist-v2")`,
		`const p1 = G.principal(V1.client.roles.app, {})`,
		`const p2 = G.principal(V2.client.roles.app, {})`,
		`const v1Fact = must("v1.readFactABC", await call(l1, G.read(V1.readFactABC, { a: 10, b: 20, c: 30 }, p1)))`,
		`const v2Facts = must("v2.readFactAB", await call(l2, G.read(V2.readFactAB, { a: 10, b: 20 }, p2)))`,
		`const v2Note = must("v2.readNoteABC", await call(l2, G.read(V2.readNoteABC, { a: 7, b: 8, c: 9 }, p2)))`,
		`console.log(JSON.stringify({ v1Fact, v2Facts, v2Note }))`
	],
	"\n"
)

const runPostContractClient = Arr.join(
	[
		`import { Effect, Logger } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as V3 from "./idxhist.schema.g.js"`,
		`const layer = G.NodeDb.layer({ login: V3.client, deploymentId: "idxhist-v3", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
		`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer), Effect.provide(Logger.layer([]))))`,
		`const must = (label, r) => { if (r._tag !== "Success") throw new Error(label + ": " + JSON.stringify(r)); return r.success }`,
		`const p = G.principal(V3.client.roles.app, {})`,
		`const facts = must("v3.readFactAB", await call(G.read(V3.readFactAB, { a: 10, b: 20 }, p)))`,
		`const notes = must("v3.readNoteABC", await call(G.read(V3.readNoteABC, { a: 7, b: 8, c: 9 }, p)))`,
		`console.log(JSON.stringify({ facts, notes }))`
	],
	"\n"
)

const runLifecycle = (checkoutRoot: string, memberPg: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-idxhist-" })
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)

			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, memberPg, database, asSuperuser)
			const ok = (argv: ReadonlyArray<string>) =>
				Effect.map(run(argv), (r) => {
					assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "; ")}`)
					return r
				})

			yield* fs.writeFileString(`${dir}/idxhist.schema.ts`, schemaText("v1"))
			yield* ok(["migrate", "new", "grizzle.config.ts", "init"])
			yield* ok(["generate", "grizzle.config.ts"])
			yield* ok(["check", "grizzle.config.ts"])
			yield* fs.copyFile(`${dir}/idxhist.schema.g.js`, `${dir}/idxhist.v1.g.js`)
			yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

			assert.deepEqual(
				yield* secondaryIndexColsOn(memberPg, database, "Fact"),
				["a,b,c"],
				"M1 creates secondary B-tree index (a,b,c) on Fact"
			)
			assert.deepEqual(
				yield* secondaryIndexColsOn(memberPg, database, "Note"),
				["b,a,c"],
				"M1 creates secondary B-tree index (b,a,c) on Note"
			)

			const factM1Identities = yield* secondaryIndexIdentitiesOn(memberPg, database, "Fact")
			const noteM1Identities = yield* secondaryIndexIdentitiesOn(memberPg, database, "Note")
			assert.equal(factM1Identities.length, 1, "M1 Fact has exactly one secondary index")
			assert.equal(noteM1Identities.length, 1, "M1 Note has exactly one secondary index")
			const factM1Name = Str.split("|")(factM1Identities[0] ?? "")[0]
			const noteM1Name = Str.split("|")(noteM1Identities[0] ?? "")[0]

			const v1Out = yield* node(dir, runV1SeedClient, [], memberPg, database, asSuperuser)
			assert.equal(v1Out.status, 0, `M1 v1 client: ${Arr.join(v1Out.lines, "; ")}`)

			yield* fs.writeFileString(`${dir}/idxhist.schema.ts`, schemaText("v2"))
			yield* ok(["migrate", "new", "grizzle.config.ts", "expand"])
			yield* ok(["generate", "grizzle.config.ts"])
			yield* ok(["check", "grizzle.config.ts"])

			const m2Files = yield* readFolderFiles(`${dir}/migrations/${root}/2_expand`)
			const m2Sql = Arr.join(
				Arr.map(m2Files, (f) => f.text),
				"\n"
			)
			assert.ok(
				!Str.includes("CREATE INDEX")(m2Sql),
				`2_expand must emit ZERO CREATE INDEX:\n${m2Sql}`
			)
			assert.ok(!Str.includes("DROP INDEX")(m2Sql), `2_expand must emit ZERO DROP INDEX:\n${m2Sql}`)

			const m2Noop = yield* ok(["migrate", "new", "grizzle.config.ts", "noop"])
			assert.deepEqual(
				m2Noop.lines,
				[],
				`redrafting M2 without --contract prints no folder: ${Arr.join(m2Noop.lines, "; ")}`
			)
			unorderedEqual(
				yield* fs.readDirectory(`${dir}/migrations/${root}`),
				["1_init", "2_expand"],
				"redrafting M2 writes zero folders"
			)

			yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

			assert.deepEqual(
				yield* secondaryIndexColsOn(memberPg, database, "Fact"),
				["a,b,c"],
				"M2 expand reuses (a,b,c) on Fact with zero redundant (a,b) index"
			)
			assert.deepEqual(
				yield* secondaryIndexIdentitiesOn(memberPg, database, "Fact"),
				factM1Identities,
				"M2 expand keeps exact M1 Fact index OID untouched"
			)
			assert.deepEqual(
				yield* secondaryIndexColsOn(memberPg, database, "Note"),
				["b,a,c"],
				"M2 expand preserves (b,a,c) on Note with zero permuted duplicate (a,b,c)"
			)
			assert.deepEqual(
				yield* secondaryIndexIdentitiesOn(memberPg, database, "Note"),
				noteM1Identities,
				"M2 expand keeps exact M1 Note index OID untouched"
			)

			const bothOut = yield* node(dir, runBothV1AndV2Client, [], memberPg, database, asSuperuser)
			assert.equal(bothOut.status, 0, `M2 v1+v2 clients: ${Arr.join(bothOut.lines, "; ")}`)

			yield* ok(["migrate", "new", "grizzle.config.ts", "contract", "--contract"])
			yield* ok(["generate", "grizzle.config.ts"])
			yield* ok(["check", "grizzle.config.ts"])

			const m3Files = yield* readFolderFiles(`${dir}/migrations/${root}/3_contract`)
			const m3Sql = Arr.join(
				Arr.map(m3Files, (f) => `${f.name}:\n${f.text}`),
				"\n"
			)
			const createIdx = Arr.findFirstIndex(
				m3Files,
				(f) =>
					Str.includes("-- grizzle: no-transaction")(f.text) &&
					Str.includes("CREATE INDEX CONCURRENTLY")(f.text) &&
					Str.includes(`ON "${root}"."Fact" USING btree ("a", "b")`)(f.text)
			)
			const dropIdx = Arr.findFirstIndex(
				m3Files,
				(f) =>
					Str.includes("-- grizzle: no-transaction")(f.text) &&
					Str.includes(`DROP INDEX CONCURRENTLY IF EXISTS "${root}"."${factM1Name}"`)(f.text)
			)
			assert.ok(
				Option.isSome(createIdx) && Option.isSome(dropIdx) && createIdx.value < dropIdx.value,
				`3_contract must create (a,b) online BEFORE dropping ${factM1Name} online:\n${m3Sql}`
			)
			assert.ok(
				!Str.includes(noteM1Name)(m3Sql) && !Str.includes(`"${root}"."Note"`)(m3Sql),
				`3_contract must not churn Note's preserved (b,a,c) index:\n${m3Sql}`
			)

			const m3Noop = yield* ok(["migrate", "new", "grizzle.config.ts", "noop"])
			assert.deepEqual(
				m3Noop.lines,
				[],
				`redrafting M3 without --contract prints no folder: ${Arr.join(m3Noop.lines, "; ")}`
			)
			unorderedEqual(
				yield* fs.readDirectory(`${dir}/migrations/${root}`),
				["1_init", "2_expand", "3_contract"],
				"redrafting M3 writes zero folders"
			)

			yield* rows(
				memberPg,
				database,
				`DELETE FROM ${internals}.binding_lease WHERE deployment = 'idxhist-v1'`
			)
			yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

			assert.deepEqual(
				yield* secondaryIndexColsOn(memberPg, database, "Fact"),
				["a,b"],
				"after M3 --contract, Fact holds ONLY (a,b)"
			)
			assert.deepEqual(
				yield* secondaryIndexColsOn(memberPg, database, "Note"),
				["b,a,c"],
				"after M3 --contract, Note STILL holds ONLY (b,a,c)"
			)
			assert.deepEqual(
				yield* secondaryIndexIdentitiesOn(memberPg, database, "Note"),
				noteM1Identities,
				"after M3 --contract, Note keeps exact M1 index OID untouched"
			)

			const v3Out = yield* node(dir, runPostContractClient, [], memberPg, database, asSuperuser)
			assert.equal(v3Out.status, 0, `M3 post-contract client: ${Arr.join(v3Out.lines, "; ")}`)
			assert.ok(
				Arr.some(v3Out.lines, Str.includes('"a":10,"b":20')) &&
					Arr.some(v3Out.lines, Str.includes('"a":7,"b":8,"c":9')),
				`M3 post-contract client returns expected Fact and Note rows: ${Arr.join(v3Out.lines, "; ")}`
			)
		})
	)

/**
 * Live PostgreSQL 19 verification of history-aware B-tree index planning across M1 (`init`), M2 (`expand`),
 * and M3 (`--contract`): wider-index reuse during expand followed by online create-before-drop contraction on
 * `Fact`, column-order permutation stability across expand and contract on `Note`, and `grizzle check` agreement
 * at every step.
 */
export const historyAwareIndexPlanningLifecyclePg19 = property.exhaust(
	finite(() => "m1-init-m2-expand-m3-contract-pg19"),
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
						const drop = dropRoles(clone.member, clone.name, root)
						yield* drop
						yield* runLifecycle(checkoutRoot, clone.member, clone.name).pipe(Effect.ensuring(drop))
					})
				),
		oracle: {
			kind: "specification",
			name: "history-aware B-tree index planning fixed point across migrate new, generate, check, and live PostgreSQL 19"
		},
		box: "M1 (init) -> M2 (expand: wider reuse + permutation stability) -> M3 (--contract: online create-before-drop) on PostgreSQL 19",
		kept: [],
		kills: []
	}
)
