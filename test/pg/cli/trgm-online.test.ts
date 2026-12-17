/**
 * End-to-end PostgreSQL 19 verification of `pg_trgm` (`gin_trgm_ops`, `WITH (fastupdate = off)`), escaped `LIKE`
 * lowering for `Contains`, `BITMAP_HEAP_SCAN` plan advice, and online `CREATE INDEX CONCURRENTLY` migrations
 * emitted with `-- grizzle: no-transaction` headers and executed by `packages/cli/src/apply.ts`.
 *
 * Oracle: JavaScript `String.prototype.includes` for substring semantics, PostgreSQL 19 `pg_class`/`pg_index`
 * catalog metadata for index validity and storage options, and `EXPLAIN (PLAN_ADVICE, FORMAT JSON)` for plan advice.
 */

import { type Json, member } from "@bjornpagen/grizzle-oracle/json"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, Option, Order, String as Str } from "effect"
import {
	asSuperuser,
	client,
	copied,
	dropRoles,
	grizzle,
	jsonOf,
	node,
	printedJson,
	query,
	rows,
	stateOf
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the trgm-online test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "trgm-online",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "TrgmOnline"
const NO_TX_HEADER = "-- grizzle: no-transaction"
const BITMAP_ADVICE = regex("BITMAP_HEAP_SCAN\\(")

const seedDocs = [
	{ id: "1", kind: "item", identifierFolded: "id-alpha-1", titleFolded: "hello world alpha" },
	{ id: "2", kind: "item", identifierFolded: "id_50%_two", titleFolded: "50% off_sale today" },
	{ id: "3", kind: "item", identifierFolded: "c:\\dir\\three", titleFolded: "path c:\\dir\\file" },
	{ id: "4", kind: "item", identifierFolded: "id-unicode-4", titleFolded: "café résumé 日本語 😀" },
	{ id: "5", kind: "item", identifierFolded: "id-empty-5", titleFolded: "" },
	{ id: "6", kind: "item", identifierFolded: "tail\\slash", titleFolded: "backslash\\" },
	{ id: "7", kind: "test", identifierFolded: "test-alpha-7", titleFolded: "hello world test" },
	{ id: "8", kind: "test", identifierFolded: "id_underscore", titleFolded: "plain title eight" }
] as const

const probeTerms = [
	"",
	"a",
	"al",
	"alpha",
	"%",
	"50%",
	"_",
	"off_sale",
	"\\",
	"c:\\dir",
	"backslash\\",
	"café",
	"日本語",
	"😀",
	"underscore",
	"nonexistent-term"
] as const

const writeClient = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./app/TrgmOnline.schema.g.js"`,
		`const layer = G.NodeDb.layer({ login: T.trgm_app, deploymentId: "trgm-v1", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
		`const p = G.principal(T.trgm_app.roles.trgm_app_reader, {})`,
		`const docs = ${JSON.stringify(seedDocs)}.map((d) => ({ ...d, id: BigInt(d.id) }))`,
		`const res = await Effect.runPromise(Effect.result(G.write(T.docsWrite, { docs }, p)).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer)))`,
		`if (res._tag !== "Success") { console.error(JSON.stringify(res.failure)); process.exit(1) }`,
		`console.log(JSON.stringify({ ok: true }))`
	],
	"\n"
)

const readAndVerifyClient = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./app/TrgmOnline.schema.g.js"`,
		`const layer = G.NodeDb.layer({ login: T.trgm_app, deploymentId: "trgm-v2", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
		`const p = G.principal(T.trgm_app.roles.trgm_app_reader, {})`,
		`const terms = ${JSON.stringify(probeTerms)}`,
		`const byTitle = []`,
		`const byBoth = []`,
		`for (const term of terms) {`,
		`  const r1 = await Effect.runPromise(Effect.result(G.read(T.searchByTitle, { term }, p)).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer)))`,
		`  if (r1._tag !== "Success") { console.error("searchByTitle failed", term, r1.failure); process.exit(1) }`,
		`  byTitle.push([term, r1.success.map((row) => String(row.id)).sort()])`,
		`  const r2 = await Effect.runPromise(Effect.result(G.read(T.searchBoth, { kind: "item", term }, p)).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer)))`,
		`  if (r2._tag !== "Success") { console.error("searchBoth failed", term, r2.failure); process.exit(1) }`,
		`  byBoth.push([term, r2.success.map((row) => String(row.id)).sort()])`,
		`}`,
		`const stmts = { titleSql: T.searchByTitle.prepared.statement.text, titleAdvice: T.searchByTitle.prepared.statement.advice, bothSql: T.searchBoth.prepared.statement.text, bothAdvice: T.searchBoth.prepared.statement.advice }`,
		`console.log(JSON.stringify({ byTitle, byBoth, stmts }))`
	],
	"\n"
)

const copyFixtureVersion = Effect.fn("copyFixtureVersion")(function* (
	checkoutRoot: string,
	dir: string,
	version: "v1" | "v2"
) {
	const fs = yield* FileSystem.FileSystem
	const fixture = `${checkoutRoot}/test/fixtures/trgm-online`
	yield* fs.makeDirectory(`${dir}/app`, { recursive: true })
	yield* copied(`${fixture}/${version}/TrgmOnline.schema.ts`, `${dir}/app/TrgmOnline.schema.ts`)
	yield* copied(`${fixture}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
	const nm = `${dir}/node_modules`
	if (!(yield* fs.exists(nm))) {
		yield* fs.symlink(`${checkoutRoot}/node_modules`, nm)
	}
})

const requiredString = (obj: Json, key: string): string => {
	const found = member(obj, key)
	if (Option.isSome(found) && typeof found.value === "string") {
		return found.value
	}
	return assert.fail(`expected string member "${key}"`)
}

const requiredMember = (obj: Json, key: string): Json =>
	Option.getOrElse(member(obj, key), () => assert.fail(`expected member "${key}"`))

const explainAdviceMatched = Effect.fn("explainAdviceMatched")(function* (
	memberPg: PgMember,
	database: string,
	advice: string,
	prepareSql: string,
	executeSql: string
) {
	const out = yield* Effect.scoped(
		Effect.gen(function* () {
			const c = yield* client(memberPg, database)
			yield* query(c, "LOAD 'pg_plan_advice'")
			yield* query(c, "SET search_path = pg_catalog, pg_temp")
			yield* query(c, "SET plan_cache_mode = force_generic_plan")
			yield* query(c, "SET pg_plan_advice.always_store_advice_details = on")
			yield* query(
				c,
				`SELECT pg_catalog.set_config('pg_plan_advice.advice', '${Str.replaceAll("'", "''")(advice)}', false)`
			)
			yield* query(c, `PREPARE trgm_probe_stmt AS ${prepareSql}`)
			return yield* query(c, `EXPLAIN (PLAN_ADVICE, FORMAT JSON) ${executeSql}`)
		})
	)
	const jsonText = Arr.join(out, "\n")
	assert.ok(
		Str.includes('"Node Type": "Bitmap Heap Scan"')(jsonText),
		`expected Bitmap Heap Scan plan node, got:\n${jsonText}`
	)
	assert.ok(
		Str.includes("BITMAP_HEAP_SCAN(g__0) /* matched */")(jsonText),
		`expected 100% matched BITMAP_HEAP_SCAN advice, got:\n${jsonText}`
	)
	assert.ok(
		!Str.includes("/* not matched */")(jsonText) &&
			!Str.includes("/* matched, failed */")(jsonText) &&
			!Str.includes("/* inapplicable */")(jsonText),
		`expected zero failed or unmatched plan advice items, got:\n${jsonText}`
	)
})

const assertCatalogIndexesValid = Effect.fn("assertCatalogIndexesValid")(function* (
	memberPg: PgMember,
	database: string
) {
	const catalogIndexes = yield* rows(
		memberPg,
		database,
		`SELECT c.relname, i.indisvalid::text, coalesce(array_to_string(c.reloptions, ','), ''), am.amname
		 FROM pg_catalog.pg_index i
		 JOIN pg_catalog.pg_class c ON c.oid = i.indexrelid
		 JOIN pg_catalog.pg_class t ON t.oid = i.indrelid
		 JOIN pg_catalog.pg_namespace n ON n.oid = t.relnamespace
		 JOIN pg_catalog.pg_am am ON am.oid = c.relam
		 WHERE n.nspname = '${root}' AND t.relname = 'TrgmDoc' AND am.amname = 'gin'
		 ORDER BY c.relname`
	)
	assert.equal(
		catalogIndexes.length,
		2,
		`expected 2 valid GIN indexes on TrgmDoc, got: ${Arr.join(catalogIndexes, "; ")}`
	)
	for (const row of catalogIndexes) {
		const parts = Str.split("|")(row)
		assert.equal(parts[1], "true", `expected indisvalid = true: ${row}`)
		assert.equal(parts[2], "fastupdate=off", `expected fastupdate=off in reloptions: ${row}`)
		assert.equal(parts[3], "gin", `expected gin access method: ${row}`)
	}
})

const assertReadsAndAdvice = Effect.fn("assertReadsAndAdvice")(function* (
	dir: string,
	memberPg: PgMember,
	database: string
) {
	const ranReads = yield* node(dir, readAndVerifyClient, [], memberPg, database, asSuperuser)
	assert.equal(ranReads.status, 0, `v2 reads: ${Arr.join(ranReads.lines, "; ")}`)
	const parsed = printedJson(ranReads)
	const stmts = requiredMember(parsed, "stmts")
	const titleSql = requiredString(stmts, "titleSql")
	const titleAdvice = requiredString(stmts, "titleAdvice")
	const bothSql = requiredString(stmts, "bothSql")
	const bothAdvice = requiredString(stmts, "bothAdvice")

	assert.ok(
		Str.includes("LIKE")(titleSql) && Str.includes("ESCAPE")(titleSql),
		`expected escaped LIKE in searchByTitle SQL, got: ${titleSql}`
	)
	assert.ok(
		BITMAP_ADVICE.test(titleAdvice),
		`expected BITMAP_HEAP_SCAN advice for searchByTitle, got: ${titleAdvice}`
	)
	assert.ok(
		BITMAP_ADVICE.test(bothAdvice),
		`expected BITMAP_HEAP_SCAN advice for searchBoth, got: ${bothAdvice}`
	)

	const expectedTitle = jsonOf(
		Arr.map(probeTerms, (term) => [
			term,
			Arr.map(
				Arr.filter(seedDocs, (d) => Str.includes(term)(d.titleFolded)),
				(d) => d.id
			).sort()
		])
	)
	const expectedBoth = jsonOf(
		Arr.map(probeTerms, (term) => [
			term,
			Arr.map(
				Arr.filter(
					seedDocs,
					(d) =>
						d.kind === "item" &&
						(Str.includes(term)(d.titleFolded) || Str.includes(term)(d.identifierFolded))
				),
				(d) => d.id
			).sort()
		])
	)
	assert.deepEqual(
		requiredMember(parsed, "byTitle"),
		expectedTitle,
		"searchByTitle agrees with JS includes"
	)
	assert.deepEqual(
		requiredMember(parsed, "byBoth"),
		expectedBoth,
		"searchBoth agrees with JS includes"
	)

	yield* explainAdviceMatched(
		memberPg,
		database,
		titleAdvice,
		titleSql,
		"EXECUTE trgm_probe_stmt('alpha')"
	)
	yield* explainAdviceMatched(
		memberPg,
		database,
		bothAdvice,
		bothSql,
		"EXECUTE trgm_probe_stmt('item', 'alpha')"
	)
})

const runUpgradeSequence = (checkoutRoot: string, memberPg: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-trgm-online-" })
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, memberPg, database, asSuperuser)

			yield* copyFixtureVersion(checkoutRoot, dir, "v1")
			const draft1 = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(draft1.status, 0, `v1 migrate new: ${Arr.join(draft1.lines, "; ")}`)
			const gen1 = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(gen1.status, 0, `v1 generate: ${Arr.join(gen1.lines, "; ")}`)
			const apply1 = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
			assert.deepEqual(
				[apply1.status, ...apply1.lines],
				[0, `migrations/${root}/1_init applied`],
				"v1 fresh install applies"
			)

			const wrote = yield* node(dir, writeClient, [], memberPg, database, asSuperuser)
			assert.equal(wrote.status, 0, `v1 seed write: ${Arr.join(wrote.lines, "; ")}`)

			yield* copyFixtureVersion(checkoutRoot, dir, "v2")
			const draft2 = yield* run(["migrate", "new", "grizzle.config.ts", "add_trgm"])
			assert.equal(draft2.status, 0, `v2 migrate new: ${Arr.join(draft2.lines, "; ")}`)
			const gen2 = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(gen2.status, 0, `v2 generate: ${Arr.join(gen2.lines, "; ")}`)

			const folder2 = `${dir}/migrations/${root}/2_add_trgm`
			const sqlNames = Arr.sort(
				Arr.filter(yield* fs.readDirectory(folder2), Str.endsWith(".sql")),
				Order.String
			)
			const fileTexts = yield* Effect.forEach(sqlNames, (name) =>
				Effect.map(fs.readFileString(`${folder2}/${name}`), (text) => ({ name, text }))
			)
			const noTxFiles = Arr.filter(fileTexts, (f) => Str.startsWith(`${NO_TX_HEADER}\n`)(f.text))
			assert.equal(
				noTxFiles.length,
				2,
				`expected 2 -- grizzle: no-transaction files for the 2 trigram indexes, got ${noTxFiles.length}: ${Arr.join(
					Arr.map(fileTexts, (f) => `${f.name}:\n${f.text}`),
					"\n---\n"
				)}`
			)
			for (const f of noTxFiles) {
				assert.ok(
					Str.includes("CREATE INDEX CONCURRENTLY")(f.text) &&
						Str.includes("USING gin")(f.text) &&
						Str.includes("gin_trgm_ops")(f.text) &&
						Str.includes("WITH (fastupdate = off)")(f.text),
					`expected online gin_trgm_ops fastupdate=off DDL in ${f.name}, got:\n${f.text}`
				)
			}

			const apply2 = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
			assert.equal(apply2.status, 0, `v2 migrate apply: ${Arr.join(apply2.lines, "; ")}`)
			assert.ok(
				Arr.some(apply2.lines, (l) => l === `migrations/${root}/2_add_trgm applied`),
				`expected 2_add_trgm applied, got: ${Arr.join(apply2.lines, "; ")}`
			)

			const repeat2 = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
			assert.equal(repeat2.status, 0, `v2 idempotent repeat: ${Arr.join(repeat2.lines, "; ")}`)
			assert.ok(
				Arr.some(repeat2.lines, (l) => l === `migrations/${root}/2_add_trgm already applied`),
				`expected 2_add_trgm already applied on re-run, got: ${Arr.join(repeat2.lines, "; ")}`
			)

			yield* assertCatalogIndexesValid(memberPg, database)
			yield* assertReadsAndAdvice(dir, memberPg, database)
		})
	)

const runFreshSequence = (checkoutRoot: string, memberPg: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-trgm-fresh-" })
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, memberPg, database, asSuperuser)

			yield* copyFixtureVersion(checkoutRoot, dir, "v2")
			const draft1 = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(draft1.status, 0, `v2 fresh migrate new: ${Arr.join(draft1.lines, "; ")}`)
			const gen1 = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(gen1.status, 0, `v2 fresh generate: ${Arr.join(gen1.lines, "; ")}`)

			const folder1 = `${dir}/migrations/${root}/1_init`
			const sqlNames = Arr.filter(yield* fs.readDirectory(folder1), Str.endsWith(".sql"))
			const fileTexts = yield* Effect.forEach(sqlNames, (name) =>
				Effect.map(fs.readFileString(`${folder1}/${name}`), (text) => ({ name, text }))
			)
			const noTxFiles = Arr.filter(fileTexts, (f) => Str.startsWith(`${NO_TX_HEADER}\n`)(f.text))
			assert.equal(
				noTxFiles.length,
				0,
				"fresh install on brand-new table keeps CREATE INDEX inside the transaction"
			)
			const ginFiles = Arr.filter(fileTexts, (f) => Str.includes("gin_trgm_ops")(f.text))
			assert.equal(ginFiles.length, 2, "fresh install emits both gin_trgm_ops indexes")
			for (const f of ginFiles) {
				assert.ok(
					!Str.includes("CONCURRENTLY")(f.text) && Str.includes("WITH (fastupdate = off)")(f.text),
					`fresh install index is non-concurrent with fastupdate=off: ${f.text}`
				)
			}

			const apply1 = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
			assert.deepEqual(
				[apply1.status, ...apply1.lines],
				[0, `migrations/${root}/1_init applied`],
				"v2 fresh install applies"
			)
			const wrote = yield* node(dir, writeClient, [], memberPg, database, asSuperuser)
			assert.equal(wrote.status, 0, `v2 seed write: ${Arr.join(wrote.lines, "; ")}`)

			yield* assertCatalogIndexesValid(memberPg, database)
			yield* assertReadsAndAdvice(dir, memberPg, database)
		})
	)

/**
 * Upgrading an existing populated table to add `Contains` queries drafts online `CREATE INDEX CONCURRENTLY`
 * trigram indexes with `WITH (fastupdate = off)` and `-- grizzle: no-transaction`, applies idempotently on
 * PostgreSQL 19, lowers `Contains` to escaped `LIKE`, matches JS `includes`, and satisfies `pg_plan_advice`.
 */
export const trigramIndexesBuildConcurrentlyAndExecuteWithMatchedPlanAdvice = property.exhaust(
	finite(() => "trgm-online-upgrade"),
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
						yield* runUpgradeSequence(checkoutRoot, clone.member, clone.name).pipe(
							Effect.ensuring(drop)
						)
					})
				),
		oracle: {
			kind: "second-implementation",
			name: "JS String.prototype.includes, PostgreSQL 19 pg_class/pg_index catalog, and EXPLAIN (PLAN_ADVICE)"
		},
		box: "v1 populated table upgraded online to v2 single and disjunctive Contains queries on PostgreSQL 19",
		kept: [],
		kills: []
	}
)

const runRecoverySequence = (checkoutRoot: string, memberPg: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-trgm-recover-" })
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, memberPg, database, asSuperuser)

			yield* copyFixtureVersion(checkoutRoot, dir, "v1")
			const draft1 = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(draft1.status, 0, `v1 migrate new: ${Arr.join(draft1.lines, "; ")}`)
			const gen1 = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(gen1.status, 0, `v1 generate: ${Arr.join(gen1.lines, "; ")}`)
			const apply1 = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
			assert.equal(apply1.status, 0, `v1 apply: ${Arr.join(apply1.lines, "; ")}`)

			const wrote = yield* node(dir, writeClient, [], memberPg, database, asSuperuser)
			assert.equal(wrote.status, 0, `v1 seed write: ${Arr.join(wrote.lines, "; ")}`)

			yield* copyFixtureVersion(checkoutRoot, dir, "v2")
			const draft2 = yield* run(["migrate", "new", "grizzle.config.ts", "add_trgm"])
			assert.equal(draft2.status, 0, `v2 migrate new: ${Arr.join(draft2.lines, "; ")}`)
			const gen2 = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(gen2.status, 0, `v2 generate: ${Arr.join(gen2.lines, "; ")}`)

			const folder2 = `${dir}/migrations/${root}/2_add_trgm`
			const sqlNames = Arr.sort(
				Arr.filter(yield* fs.readDirectory(folder2), Str.endsWith(".sql")),
				Order.String
			)
			const fileTexts = yield* Effect.forEach(sqlNames, (name) =>
				Effect.map(fs.readFileString(`${folder2}/${name}`), (text) => ({ name, text }))
			)
			const extFile = fileTexts[0]
			const noTxFiles = Arr.filter(fileTexts, (f) => Str.startsWith(`${NO_TX_HEADER}\n`)(f.text))
			assert.ok(
				extFile !== undefined && noTxFiles.length === 2,
				"expected extension + 2 no-tx files"
			)
			const firstNoTx = noTxFiles[0]
			const secondNoTx = noTxFiles[1]
			assert.ok(firstNoTx !== undefined && secondNoTx !== undefined, "expected both no-tx files")
			const secondIndexName = Str.includes("TrgmDoc__titleFolded__0trgm__idx")(secondNoTx.text)
				? "TrgmDoc__titleFolded__0trgm__idx"
				: "TrgmDoc__identifierFolded__0trgm__idx"

			const c = yield* client(memberPg, database)
			const extState = yield* stateOf(c, extFile.text)
			assert.equal(extState, "ok", `expected pre-extension setup to succeed, got ${extState}`)
			const firstState = yield* stateOf(c, firstNoTx.text)
			assert.equal(firstState, "ok", `expected first valid index to succeed, got ${firstState}`)
			const dupState = yield* stateOf(
				c,
				`CREATE UNIQUE INDEX CONCURRENTLY "${secondIndexName}" ON "${root}"."TrgmDoc" ("kind")`
			)
			assert.equal(
				dupState,
				"23505",
				`expected unique_violation leaving ${secondIndexName} invalid, got ${dupState}`
			)
			const preState = yield* rows(
				memberPg,
				database,
				`SELECT c.relname, i.indisvalid::text
				 FROM pg_catalog.pg_index i
				 JOIN pg_catalog.pg_class c ON c.oid = i.indexrelid
				 JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
				 WHERE n.nspname = '${root}' AND c.relname = '${secondIndexName}'`
			)
			assert.deepEqual(
				preState,
				[`${secondIndexName}|false`],
				`expected ${secondIndexName} to exist with indisvalid = false before recovery`
			)

			const recovered = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
			assert.equal(recovered.status, 0, `v2 recovery apply: ${Arr.join(recovered.lines, "; ")}`)
			assert.ok(
				Arr.some(recovered.lines, (l) => l === `migrations/${root}/2_add_trgm applied`),
				`expected 2_add_trgm applied after recovery, got: ${Arr.join(recovered.lines, "; ")}`
			)

			const repeat = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
			assert.equal(repeat.status, 0, `v2 post-recovery repeat: ${Arr.join(repeat.lines, "; ")}`)
			assert.ok(
				Arr.some(repeat.lines, (l) => l === `migrations/${root}/2_add_trgm already applied`),
				`expected 2_add_trgm already applied after recovery, got: ${Arr.join(repeat.lines, "; ")}`
			)

			yield* assertCatalogIndexesValid(memberPg, database)
			yield* assertReadsAndAdvice(dir, memberPg, database)
		})
	)

/**
 * Fresh installation of a brand-new table with `Contains` queries builds non-concurrent `gin_trgm_ops`
 * `WITH (fastupdate = off)` indexes inside the initial transaction and satisfies `pg_plan_advice`.
 */
export const freshInstallBuildsTrigramIndexesInTransactionAndMatchesPlanAdvice = property.exhaust(
	finite(() => "trgm-fresh-install"),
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
						yield* runFreshSequence(checkoutRoot, clone.member, clone.name).pipe(
							Effect.ensuring(drop)
						)
					})
				),
		oracle: {
			kind: "second-implementation",
			name: "JS String.prototype.includes, PostgreSQL 19 pg_class/pg_index catalog, and EXPLAIN (PLAN_ADVICE)"
		},
		box: "v2 fresh install with brand-new table and single/disjunctive Contains queries on PostgreSQL 19",
		kept: [],
		kills: []
	}
)

/**
 * Re-running `grizzle migrate` after an interrupted online migration skips already-valid indexes, drops
 * leftover `indisvalid = false` indexes via `DROP INDEX CONCURRENTLY`, rebuilds them validly, and commits.
 */
export const onlineMigrationRecoversFromInvalidLeftoverAndValidPreexistingIndexes =
	property.exhaust(
		finite(() => "trgm-online-recovery"),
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
							yield* runRecoverySequence(checkoutRoot, clone.member, clone.name).pipe(
								Effect.ensuring(drop)
							)
						})
					),
			oracle: {
				kind: "second-implementation",
				name: "PostgreSQL 19 pg_index.indisvalid recovery via DROP INDEX CONCURRENTLY and EXPLAIN (PLAN_ADVICE)"
			},
			box: "interrupted online migration with one valid index and one invalid leftover index on PostgreSQL 19",
			kept: [],
			kills: []
		}
	)
