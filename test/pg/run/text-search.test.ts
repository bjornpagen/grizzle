/**
 * End-to-end PostgreSQL 19 property verification of `g.search("english" | "simple")`, `g.textDocument(cfg, text)`,
 * computed `tsvector` columns (`GENERATED ALWAYS AS (pg_catalog.to_tsvector(...)) STORED`), built-in GIN `tsvector`
 * index synthesis (`USING gin ("col") WITH (fastupdate = off)` with zero extensions), `websearchMatches`,
 * `plainMatches`, `websearchRank`, `plainRank`, `websearchRankCd`, `plainRankCd`, `g.load` on tables with computed
 * `TySearch` columns, `EXPLAIN (PLAN_ADVICE, FORMAT JSON)` GIN `Bitmap Index Scan` / `Bitmap Heap Scan`, and online
 * migrations adding a computed `TySearch` column and `CREATE INDEX CONCURRENTLY` GIN index.
 *
 * Oracle: PostgreSQL 19's own `pg_catalog.to_tsvector`, `pg_catalog.websearch_to_tsquery`,
 * `pg_catalog.plainto_tsquery`, `pg_catalog.ts_rank`, `pg_catalog.ts_rank_cd`, `pg_catalog.pg_index` / `pg_indexes`
 * catalog metadata, and `EXPLAIN (PLAN_ADVICE, FORMAT JSON)`.
 */

import { type Json, member } from "@bjornpagen/grizzle-oracle/json"
import { searchConfigurations, type SearchConfiguration } from "@bjornpagen/grizzle-schema/desc"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { array, element, finite, type Gen, int } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, NeedFailed, property } from "@bjornpagen/testing/property"
import {
	Database,
	type DatabaseNeed,
	type PgMember,
	rowsEmptied,
	Template
} from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, Option, Order, String as Str } from "effect"
import * as Pg from "pg"
import {
	asSuperuser,
	client,
	dropRoles,
	grizzle,
	jsonOf,
	node,
	printedJson,
	query,
	rows
} from "#test/pg/cli/cli.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the text-search test (test/pg/run/text-search.test.ts)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	build: () => Effect.void,
	content: "an empty database",
	declaredIn: import.meta,
	from: Template.cluster,
	name: "text-search-empty",
	budget: templateBudgetMillis
})

const runRoot = "TextSearchRun"
const migRoot = "TextSearchMig"
const NO_TX_HEADER = "-- grizzle: no-transaction"
const BITMAP_ADVICE = regex("BITMAP_HEAP_SCAN\\(")

const runConfigText = Arr.join(
	[
		`import type * as gConfig from "@bjornpagen/grizzle"`,
		`export default {`,
		`  modules: ["search.schema.ts"],`,
		`  planAdvice: "on",`,
		`  installer: "bootstrapSuperuser",`,
		`  retirements: []`,
		`} satisfies gConfig.Config`
	],
	"\n"
)

const runSchemaText = Arr.join(
	[
		`import * as g from "@bjornpagen/grizzle/schema"`,
		`const Title = g.refinement("Title", g.str.bytes(200))`,
		`export const Doc = g.relation(`,
		`  "Doc",`,
		`  g.withComputed({ id: g.int8, title: Title, body: g.str.any }, (r) => ({`,
		`    searchEnglish: g.computed(`,
		`      g.search("english"),`,
		`      g.textDocument("english", g.concat(r.title, g.concat(" ", r.body)))`,
		`    ),`,
		`    searchSimple: g.computed(g.search("simple"), g.textDocument("simple", r.title))`,
		`  })),`,
		`  (d) => [d.id]`,
		`)`,
		`export const ${runRoot} = g.schema("${runRoot}", [Doc], [])`,
		`export const searchEnglish = g`,
		`  .query("searchEnglish", ${runRoot})`,
		`  .params({ q: g.str.any })`,
		`  .rule((r, p) => {`,
		`    const { d } = r.vars({ d: Doc })`,
		`    return r`,
		`      .atom(Doc, {`,
		`        id: d.id,`,
		`        title: d.title,`,
		`        body: d.body,`,
		`        searchEnglish: d.searchEnglish,`,
		`        searchSimple: d.searchSimple`,
		`      })`,
		`      .select(g.websearchMatches(d.searchEnglish, p.q))`,
		`      .project({`,
		`        id: d.id,`,
		`        title: d.title,`,
		`        rank: g.websearchRank(d.searchEnglish, p.q),`,
		`        rankCd: g.websearchRankCd(d.searchEnglish, p.q)`,
		`      })`,
		`  })`,
		`  .orderBy((h) => [g.desc(h.rank), g.asc(h.id)])`,
		`export const searchSimple = g`,
		`  .query("searchSimple", ${runRoot})`,
		`  .params({ q: g.str.any })`,
		`  .rule((r, p) => {`,
		`    const { d } = r.vars({ d: Doc })`,
		`    return r`,
		`      .atom(Doc, {`,
		`        id: d.id,`,
		`        title: d.title,`,
		`        body: d.body,`,
		`        searchEnglish: d.searchEnglish,`,
		`        searchSimple: d.searchSimple`,
		`      })`,
		`      .select(g.plainMatches(d.searchSimple, p.q))`,
		`      .project({`,
		`        id: d.id,`,
		`        title: d.title,`,
		`        rank: g.plainRank(d.searchSimple, p.q),`,
		`        rankCd: g.plainRankCd(d.searchSimple, p.q)`,
		`      })`,
		`  })`,
		`  .orderBy((h) => [g.desc(h.rank), g.asc(h.id)])`,
		`export const searchEither = g`,
		`  .query("searchEither", ${runRoot})`,
		`  .params({ q: g.str.any })`,
		`  .rule((r, p) => {`,
		`    const { d } = r.vars({ d: Doc })`,
		`    return r`,
		`      .atom(Doc, {`,
		`        id: d.id,`,
		`        title: d.title,`,
		`        body: d.body,`,
		`        searchEnglish: d.searchEnglish,`,
		`        searchSimple: d.searchSimple`,
		`      })`,
		`      .select(g.or(g.websearchMatches(d.searchEnglish, p.q), g.plainMatches(d.searchSimple, p.q)))`,
		`      .project({ id: d.id, title: d.title })`,
		`  })`,
		`  .orderBy((h) => [g.asc(h.id)])`,
		`export const writeDocs = g.updateProgram(`,
		`  "writeDocs",`,
		`  ${runRoot},`,
		`  g.call,`,
		`  g`,
		`    .transition(${runRoot})`,
		`    .params({ docs: g.tuplesOf(Doc) })`,
		`    .changes((u, p) => [u.insert(Doc, p.docs)]),`,
		`  [],`,
		`  [],`,
		`  () => []`,
		`)`,
		`export const loadDocs = g.updateProgram(`,
		`  "loadDocs",`,
		`  ${runRoot},`,
		`  g.load,`,
		`  g`,
		`    .transition(${runRoot})`,
		`    .params({ docs: g.tuplesOf(Doc) })`,
		`    .changes((u, p) => [u.insert(Doc, p.docs)]),`,
		`  [],`,
		`  [],`,
		`  () => []`,
		`)`,
		`export const reader = g.principal(`,
		`  "reader",`,
		`  ${runRoot},`,
		`  [],`,
		`  [Doc, searchEnglish, searchSimple, searchEither],`,
		`  [writeDocs, loadDocs],`,
		`  [],`,
		`  [],`,
		`  [g.policy(Doc, g.allTuples)],`,
		`  [],`,
		`  []`,
		`)`,
		`export const app = g.loginRole("app", ${runRoot}, [reader], 8, 15_000)`
	],
	"\n"
)

interface RunSession {
	readonly admin: Pg.Client
	readonly database: string
	readonly dir: string
	readonly memberPg: PgMember
}

const requiredString = (obj: Json, key: string): string => {
	const found = member(obj, key)
	if (Option.isSome(found) && typeof found.value === "string") {
		return found.value
	}
	return assert.fail(`expected string member "${key}"`)
}

const requiredMember = (obj: Json, key: string): Json =>
	Option.getOrElse(member(obj, key), () => assert.fail(`expected member "${key}"`))

const explainGinPlan = Effect.fn("explainGinPlan")(function* (
	memberPg: PgMember,
	database: string,
	advice: string,
	prepareSql: string,
	executeSql: string,
	expectedIndexes: ReadonlyArray<string>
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
			yield* query(c, `PREPARE fts_probe_stmt AS ${prepareSql}`)
			return yield* query(c, `EXPLAIN (PLAN_ADVICE, FORMAT JSON) ${executeSql}`)
		})
	)
	const jsonText = Arr.join(out, "\n")
	assert.ok(
		Str.includes('"Node Type": "Bitmap Heap Scan"')(jsonText),
		`expected Bitmap Heap Scan plan node, got:\n${jsonText}`
	)
	assert.ok(
		Str.includes('"Node Type": "Bitmap Index Scan"')(jsonText),
		`expected Bitmap Index Scan plan node, got:\n${jsonText}`
	)
	for (const idx of expectedIndexes) {
		assert.ok(
			Str.includes(`"Index Name": "${idx}"`)(jsonText),
			`expected GIN index "${idx}" in plan, got:\n${jsonText}`
		)
	}
	assert.ok(
		Str.includes("BITMAP_HEAP_SCAN(g__0) /* matched */")(jsonText),
		`expected matched BITMAP_HEAP_SCAN advice, got:\n${jsonText}`
	)
	assert.ok(
		!Str.includes("/* not matched */")(jsonText) &&
			!Str.includes("/* matched, failed */")(jsonText) &&
			!Str.includes("/* inapplicable */")(jsonText),
		`expected zero failed or unmatched plan advice items, got:\n${jsonText}`
	)
})

const resetRunSql = Arr.join(
	rowsEmptied([
		`"${runRoot}"."Doc"`,
		`"__grizzle__${runRoot}".plan_verdict`,
		`"__grizzle__${runRoot}".binding_lease`
	]),
	";\n"
)

const runSessionKey = `test/pg/run/text-search.test.ts#run-session ${empty.key}`

const runSession: DatabaseNeed<RunSession> = {
	budget: templateBudgetMillis,
	key: runSessionKey,
	open: Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const opened = yield* empty.open
		const clone = yield* opened.clone
		yield* Effect.addFinalizer(() => Effect.ignore(dropRoles(clone.member, clone.name, runRoot)))
		const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-fts-run-" })
		yield* fs.writeFileString(`${dir}/grizzle.config.ts`, runConfigText)
		yield* fs.writeFileString(`${dir}/search.schema.ts`, runSchemaText)
		yield* fs.symlink(`${repoRoot}/node_modules`, `${dir}/node_modules`)
		const run = (argv: ReadonlyArray<string>) =>
			grizzle(repoRoot, dir, argv, clone.member, clone.name, asSuperuser)
		const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
		if (drafted.status !== 0) {
			return yield* NeedFailed.make({
				message: `migrate new failed: ${Arr.join(drafted.lines, "; ")}`,
				need: runSessionKey
			})
		}
		const generated = yield* run(["generate", "grizzle.config.ts"])
		if (generated.status !== 0) {
			return yield* NeedFailed.make({
				message: `generate failed: ${Arr.join(generated.lines, "; ")}`,
				need: runSessionKey
			})
		}
		const folder = `${dir}/migrations/${runRoot}/1_init`
		const sqlNames = Arr.sort(
			Arr.filter(yield* fs.readDirectory(folder), Str.endsWith(".sql")),
			Order.String
		)
		const allDdl = Arr.join(
			yield* Effect.forEach(sqlNames, (name) => fs.readFileString(`${folder}/${name}`)),
			"\n"
		)
		assert.ok(
			Str.includes("pg_catalog.to_tsvector(E'pg_catalog.english'::regconfig")(allDdl) &&
				Str.includes("pg_catalog.to_tsvector(E'pg_catalog.simple'::regconfig")(allDdl) &&
				Str.includes("GENERATED ALWAYS AS")(allDdl) &&
				Str.includes("STORED")(allDdl),
			`expected GENERATED ALWAYS AS (pg_catalog.to_tsvector(...)) STORED in DDL:\n${allDdl}`
		)
		assert.ok(
			!Str.includes("pg_trgm")(allDdl),
			`tsvector GIN index must not install pg_trgm extension:\n${allDdl}`
		)
		const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
		if (applied.status !== 0) {
			return yield* NeedFailed.make({
				message: `migrate apply failed: ${Arr.join(applied.lines, "; ")}`,
				need: runSessionKey
			})
		}
		const ginRows = yield* rows(
			clone.member,
			clone.name,
			`SELECT c.relname, i.indisvalid::text, coalesce(array_to_string(c.reloptions, ','), ''), am.amname
			 FROM pg_catalog.pg_index i
			 JOIN pg_catalog.pg_class c ON c.oid = i.indexrelid
			 JOIN pg_catalog.pg_class t ON t.oid = i.indrelid
			 JOIN pg_catalog.pg_namespace n ON n.oid = t.relnamespace
			 JOIN pg_catalog.pg_am am ON am.oid = c.relam
			 WHERE n.nspname = '${runRoot}' AND t.relname = 'Doc' AND am.amname = 'gin'
			 ORDER BY c.relname`
		)
		assert.deepEqual(
			ginRows,
			[
				"Doc__searchEnglish__0fts__idx|true|fastupdate=off|gin",
				"Doc__searchSimple__0fts__idx|true|fastupdate=off|gin"
			],
			"both built-in GIN tsvector indexes are valid with fastupdate=off"
		)
		const pgIndexRows = yield* rows(
			clone.member,
			clone.name,
			`SELECT indexname, indexdef
			 FROM pg_catalog.pg_indexes
			 WHERE schemaname = '${runRoot}' AND tablename = 'Doc' AND indexname LIKE '%0fts%'
			 ORDER BY indexname`
		)
		assert.equal(pgIndexRows.length, 2, "pg_indexes exposes both GIN tsvector indexes")
		const genRows = yield* rows(
			clone.member,
			clone.name,
			`SELECT a.attname, format_type(a.atttypid, a.atttypmod), a.attgenerated::text
			 FROM pg_catalog.pg_attribute a
			 JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
			 JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
			 WHERE n.nspname = '${runRoot}' AND c.relname = 'Doc' AND a.attgenerated = 's'
			 ORDER BY a.attname`
		)
		assert.deepEqual(
			genRows,
			["searchEnglish|tsvector|s", "searchSimple|tsvector|s"],
			"both TySearch columns are stored generated tsvector columns"
		)
		const admin = yield* Effect.acquireRelease(
			Effect.tryPromise({
				catch: (cause) =>
					NeedFailed.make({
						message: `admin connect failed: ${String(cause)}`,
						need: runSessionKey
					}),
				try: () => {
					const c = new Pg.Client({
						database: clone.name,
						host: clone.member.socket,
						port: clone.member.port,
						user: bootstrapSuperuser()
					})
					return c.connect().then(() => c)
				}
			}),
			(c) => Effect.ignore(Effect.promise(() => c.end()))
		)
		const stmtsScript = Arr.join(
			[
				`import * as T from "./search.schema.g.js"`,
				`console.log(JSON.stringify({`,
				`  engSql: T.searchEnglish.prepared.statement.text,`,
				`  engAdvice: T.searchEnglish.prepared.statement.advice,`,
				`  simSql: T.searchSimple.prepared.statement.text,`,
				`  simAdvice: T.searchSimple.prepared.statement.advice,`,
				`  eithSql: T.searchEither.prepared.statement.text,`,
				`  eithAdvice: T.searchEither.prepared.statement.advice`,
				`}))`
			],
			"\n"
		)
		const stmtsRan = yield* node(dir, stmtsScript, [], clone.member, clone.name, asSuperuser)
		assert.equal(stmtsRan.status, 0, `stmts probe failed: ${Arr.join(stmtsRan.lines, "; ")}`)
		const stmts = printedJson(stmtsRan)
		const engSql = requiredString(stmts, "engSql")
		const engAdvice = requiredString(stmts, "engAdvice")
		const simSql = requiredString(stmts, "simSql")
		const simAdvice = requiredString(stmts, "simAdvice")
		const eithSql = requiredString(stmts, "eithSql")
		const eithAdvice = requiredString(stmts, "eithAdvice")
		assert.ok(BITMAP_ADVICE.test(engAdvice), `expected BITMAP_HEAP_SCAN advice: ${engAdvice}`)
		assert.ok(BITMAP_ADVICE.test(simAdvice), `expected BITMAP_HEAP_SCAN advice: ${simAdvice}`)
		assert.ok(BITMAP_ADVICE.test(eithAdvice), `expected BITMAP_HEAP_SCAN advice: ${eithAdvice}`)
		yield* explainGinPlan(
			clone.member,
			clone.name,
			engAdvice,
			engSql,
			"EXECUTE fts_probe_stmt('')",
			["Doc__searchEnglish__0fts__idx"]
		)
		yield* explainGinPlan(
			clone.member,
			clone.name,
			engAdvice,
			engSql,
			"EXECUTE fts_probe_stmt('database')",
			["Doc__searchEnglish__0fts__idx"]
		)
		yield* explainGinPlan(
			clone.member,
			clone.name,
			simAdvice,
			simSql,
			"EXECUTE fts_probe_stmt('database')",
			["Doc__searchSimple__0fts__idx"]
		)
		yield* explainGinPlan(
			clone.member,
			clone.name,
			eithAdvice,
			eithSql,
			"EXECUTE fts_probe_stmt('database')",
			["Doc__searchEnglish__0fts__idx", "Doc__searchSimple__0fts__idx"]
		)
		const reset = Effect.tryPromise({
			catch: (cause) =>
				NeedFailed.make({ message: `reset failed: ${String(cause)}`, need: runSessionKey }),
			try: () => admin.query(resetRunSql)
		}).pipe(Effect.asVoid)
		return {
			reset,
			session: { admin, database: clone.name, dir, memberPg: clone.member }
		}
	}).pipe(
		Effect.mapBoth({
			onFailure: (cause) =>
				cause._tag === "NeedFailed"
					? cause
					: NeedFailed.make({ message: String(cause), need: runSessionKey }),
			onSuccess: ({ reset, session }) => Effect.as(reset, session)
		})
	),
	runNeeds: [],
	template: empty
}

const vocabulary = [
	"running",
	"runner",
	"ran",
	"database",
	"databases",
	"indexing",
	"indexed",
	"postgres",
	"search",
	"searching",
	"vector",
	"compiler",
	"query",
	"queries",
	"the",
	"and",
	"quasar",
	"zephyr"
] as const

const queryStems = [
	"run",
	"database",
	"index",
	"postgres",
	"search",
	"vector",
	"compiler",
	"query",
	"quasar",
	"nonexistent"
] as const

interface GeneratedDoc {
	readonly body: string
	readonly id: number
	readonly title: string
}

interface SearchCase {
	readonly docs: ReadonlyArray<GeneratedDoc>
	readonly plainQuery: string
	readonly webQuery: string
}

const phraseGen: Gen<string> = (source) =>
	Arr.join(source.draw(array(element(vocabulary), { max: 5, min: 1 })), " ")

const webQueryGen: Gen<string> = (source) => {
	const shape = source.draw(int(0, 5))
	if (shape === 5) {
		return ""
	}
	const a = source.draw(element(queryStems))
	if (shape === 0) {
		return a
	}
	const b = source.draw(element(queryStems))
	if (shape === 1) {
		return `${a} ${b}`
	}
	if (shape === 2) {
		return `${a} OR ${b}`
	}
	if (shape === 3) {
		return `${a} -${b}`
	}
	return `"${a} ${b}"`
}

const plainQueryGen: Gen<string> = (source) =>
	Arr.join(source.draw(array(element(queryStems), { max: 2, min: 1 })), " ")

const docGen: Gen<{ readonly body: string; readonly title: string }> = (source) => ({
	body: source.draw(phraseGen),
	title: source.draw(phraseGen)
})

const searchCaseGen: Gen<SearchCase> = (source) => {
	const rawDocs = source.draw(array(docGen, { max: 8, min: 3 }))
	const webQuery = source.draw(webQueryGen)
	const plainQuery = source.draw(plainQueryGen)
	return {
		docs: Arr.map(rawDocs, (d, i) => ({ body: d.body, id: i + 1, title: d.title })),
		plainQuery,
		webQuery
	}
}

type SearchFeature =
	| "websearch hit"
	| "websearch miss"
	| "plain hit"
	| "multi-row ranked"
	| "negated websearch"

const runCaseClient = (sample: SearchCase): string => {
	const splitAt = Math.max(1, sample.docs.length - 1)
	const loadBatch = Arr.take(sample.docs, splitAt)
	const writeBatch = Arr.drop(sample.docs, splitAt)
	return Arr.join(
		[
			`import { Effect } from "effect"`,
			`import * as G from "@bjornpagen/grizzle/run"`,
			`import * as T from "./search.schema.g.js"`,
			`const layer = G.NodeDb.layer({ login: T.app, deploymentId: "fts-run", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
			`const who = G.principal(T.app.roles.reader, {})`,
			`const run = (eff) => Effect.runPromise(Effect.result(eff.pipe(G.Deadline.within("20 seconds"), Effect.provide(layer))))`,
			`const loadRows = ${JSON.stringify(loadBatch)}.map((d) => ({ id: BigInt(d.id), title: d.title, body: d.body }))`,
			`const writeRows = ${JSON.stringify(writeBatch)}.map((d) => ({ id: BigInt(d.id), title: d.title, body: d.body }))`,
			`const loaded = await run(G.load(T.loadDocs, {}, [{ docs: loadRows }], who))`,
			`if (loaded._tag !== "Success" || loaded.success.tag !== "committed" || loaded.success.documents[0]?.tag !== "Applied") { console.error("load failed", JSON.stringify(loaded)); process.exit(1) }`,
			`const wrote = await run(G.write(T.writeDocs, { docs: writeRows }, who))`,
			`if (wrote._tag !== "Success") { console.error("write failed", JSON.stringify(wrote)); process.exit(1) }`,
			`const eng = await run(G.read(T.searchEnglish, { q: ${JSON.stringify(sample.webQuery)} }, who))`,
			`if (eng._tag !== "Success") { console.error("searchEnglish failed", JSON.stringify(eng)); process.exit(1) }`,
			`const sim = await run(G.read(T.searchSimple, { q: ${JSON.stringify(sample.plainQuery)} }, who))`,
			`if (sim._tag !== "Success") { console.error("searchSimple failed", JSON.stringify(sim)); process.exit(1) }`,
			`const eith = await run(G.read(T.searchEither, { q: ${JSON.stringify(sample.webQuery)} }, who))`,
			`if (eith._tag !== "Success") { console.error("searchEither failed", JSON.stringify(eith)); process.exit(1) }`,
			`console.log(JSON.stringify({`,
			`  eng: eng.success.map((r) => ({ id: String(r.id), title: r.title, rank: r.rank, rankCd: r.rankCd })),`,
			`  sim: sim.success.map((r) => ({ id: String(r.id), title: r.title, rank: r.rank, rankCd: r.rankCd })),`,
			`  eith: eith.success.map((r) => ({ id: String(r.id), title: r.title }))`,
			`}))`
		],
		"\n"
	)
}

/**
 * Generated corpora loaded via `g.load` and `g.write` populate computed `tsvector` columns, match PostgreSQL's own
 * full-text search & rank oracle, and execute via GIN `Bitmap Index Scan` with 100% matched `pg_plan_advice`.
 */
export const computedTextSearchLoadsQueriesRanksAndExplainsWithGinIndex = property.explore(
	searchCaseGen,
	{
		check:
			({ session }, c: Case<SearchFeature>) =>
			(sample: SearchCase) =>
				Effect.gen(function* () {
					const { admin, database, dir, memberPg } = yield* session
					const ran = yield* node(dir, runCaseClient(sample), [], memberPg, database, asSuperuser)
					assert.equal(ran.status, 0, `search client failed: ${Arr.join(ran.lines, "; ")}`)
					const parsed = printedJson(ran)

					const oracleEng = yield* Effect.promise(() =>
						admin.query<{
							readonly id: string
							readonly rank: number
							readonly rank_cd: number
							readonly title: string
						}>(
							`SELECT id::text AS id, title,
							        pg_catalog.ts_rank(
							          pg_catalog.to_tsvector('pg_catalog.english'::regconfig, title || ' ' || body),
							          pg_catalog.websearch_to_tsquery('pg_catalog.english'::regconfig, $1)
							        ) AS rank,
							        pg_catalog.ts_rank_cd(
							          pg_catalog.to_tsvector('pg_catalog.english'::regconfig, title || ' ' || body),
							          pg_catalog.websearch_to_tsquery('pg_catalog.english'::regconfig, $1)
							        ) AS rank_cd
							   FROM "${runRoot}"."Doc"
							  WHERE pg_catalog.to_tsvector('pg_catalog.english'::regconfig, title || ' ' || body)
							        @@ pg_catalog.websearch_to_tsquery('pg_catalog.english'::regconfig, $1)
							  ORDER BY rank DESC, id ASC`,
							[sample.webQuery]
						)
					)
					const oracleSim = yield* Effect.promise(() =>
						admin.query<{
							readonly id: string
							readonly rank: number
							readonly rank_cd: number
							readonly title: string
						}>(
							`SELECT id::text AS id, title,
							        pg_catalog.ts_rank(
							          pg_catalog.to_tsvector('pg_catalog.simple'::regconfig, title),
							          pg_catalog.plainto_tsquery('pg_catalog.simple'::regconfig, $1)
							        ) AS rank,
							        pg_catalog.ts_rank_cd(
							          pg_catalog.to_tsvector('pg_catalog.simple'::regconfig, title),
							          pg_catalog.plainto_tsquery('pg_catalog.simple'::regconfig, $1)
							        ) AS rank_cd
							   FROM "${runRoot}"."Doc"
							  WHERE pg_catalog.to_tsvector('pg_catalog.simple'::regconfig, title)
							        @@ pg_catalog.plainto_tsquery('pg_catalog.simple'::regconfig, $1)
							  ORDER BY rank DESC, id ASC`,
							[sample.plainQuery]
						)
					)
					const oracleEith = yield* Effect.promise(() =>
						admin.query<{ readonly id: string; readonly title: string }>(
							`SELECT id::text AS id, title
							   FROM "${runRoot}"."Doc"
							  WHERE pg_catalog.to_tsvector('pg_catalog.english'::regconfig, title || ' ' || body)
							        @@ pg_catalog.websearch_to_tsquery('pg_catalog.english'::regconfig, $1)
							     OR pg_catalog.to_tsvector('pg_catalog.simple'::regconfig, title)
							        @@ pg_catalog.plainto_tsquery('pg_catalog.simple'::regconfig, $1)
							  ORDER BY id ASC`,
							[sample.webQuery]
						)
					)

					const expectedEng = Arr.map(oracleEng.rows, (r) => ({
						id: r.id,
						rank: r.rank,
						rankCd: r.rank_cd,
						title: r.title
					}))
					const expectedSim = Arr.map(oracleSim.rows, (r) => ({
						id: r.id,
						rank: r.rank,
						rankCd: r.rank_cd,
						title: r.title
					}))
					const expectedEith = Arr.map(oracleEith.rows, (r) => ({
						id: r.id,
						title: r.title
					}))

					assert.deepEqual(
						requiredMember(parsed, "eng"),
						jsonOf(expectedEng),
						`searchEnglish agrees with PG19 oracle for query ${JSON.stringify(sample.webQuery)}`
					)
					assert.deepEqual(
						requiredMember(parsed, "sim"),
						jsonOf(expectedSim),
						`searchSimple agrees with PG19 oracle for query ${JSON.stringify(sample.plainQuery)}`
					)
					assert.deepEqual(
						requiredMember(parsed, "eith"),
						jsonOf(expectedEith),
						`searchEither agrees with PG19 oracle for query ${JSON.stringify(sample.webQuery)}`
					)

					if (expectedEng.length > 0) {
						c.note("websearch hit")
					} else {
						c.note("websearch miss")
					}
					if (expectedSim.length > 0) {
						c.note("plain hit")
					}
					if (expectedEng.length >= 2) {
						c.note("multi-row ranked")
					}
					if (Str.includes(" -")(sample.webQuery)) {
						c.note("negated websearch")
					}
				}),
		kept: [],
		kills: [],
		needs: { session: runSession },
		oracle: {
			kind: "second-implementation",
			name: "PostgreSQL 19 direct to_tsvector / websearch_to_tsquery / plainto_tsquery / ts_rank / ts_rank_cd and EXPLAIN (PLAN_ADVICE)"
		},
		situations: [
			"websearch hit",
			"websearch miss",
			"plain hit",
			"multi-row ranked",
			"negated websearch"
		]
	}
)

const migConfigText = Arr.join(
	[
		`import type * as gConfig from "@bjornpagen/grizzle"`,
		`export default {`,
		`  modules: ["mig.schema.ts"],`,
		`  planAdvice: "on",`,
		`  installer: "bootstrapSuperuser",`,
		`  retirements: []`,
		`} satisfies gConfig.Config`
	],
	"\n"
)

const migSchemaV1 = Arr.join(
	[
		`import * as g from "@bjornpagen/grizzle/schema"`,
		`export const Article = g.relation("Article", { id: g.int8, title: g.str.bytes(200), body: g.str.any }, (a) => [a.id])`,
		`export const ${migRoot} = g.schema("${migRoot}", [Article], [])`,
		`export const reader = g.principal("reader", ${migRoot}, [], [Article], [], [], [], [g.policy(Article, g.allTuples)], [], [])`,
		`export const app = g.loginRole("app", ${migRoot}, [reader], 8, 15_000)`
	],
	"\n"
)

const migSchemaV2 = (cfg: SearchConfiguration): string =>
	Arr.join(
		[
			`import * as g from "@bjornpagen/grizzle/schema"`,
			`export const Article = g.relation(`,
			`  "Article",`,
			`  g.withComputed({ id: g.int8, title: g.str.bytes(200), body: g.str.any }, (r) => ({`,
			`    searchDoc: g.computed(g.search("${cfg}"), g.textDocument("${cfg}", g.concat(r.title, g.concat(" ", r.body))))`,
			`  })),`,
			`  (a) => [a.id]`,
			`)`,
			`export const ${migRoot} = g.schema("${migRoot}", [Article], [])`,
			`export const writeArticles = g.updateProgram(`,
			`  "writeArticles",`,
			`  ${migRoot},`,
			`  g.call,`,
			`  g.transition(${migRoot}).params({ rows: g.tuplesOf(Article) }).changes((u, p) => [u.insert(Article, p.rows)]),`,
			`  [],`,
			`  [],`,
			`  () => []`,
			`)`,
			`export const reader = g.principal("reader", ${migRoot}, [], [Article], [writeArticles], [], [], [g.policy(Article, g.allTuples)], [], [])`,
			`export const app = g.loginRole("app", ${migRoot}, [reader], 8, 15_000)`
		],
		"\n"
	)

const migSchemaV3 = (cfg: SearchConfiguration): string =>
	Arr.join(
		[
			`import * as g from "@bjornpagen/grizzle/schema"`,
			`export const Article = g.relation(`,
			`  "Article",`,
			`  g.withComputed({ id: g.int8, title: g.str.bytes(200), body: g.str.any }, (r) => ({`,
			`    searchDoc: g.computed(g.search("${cfg}"), g.textDocument("${cfg}", g.concat(r.title, g.concat(" ", r.body))))`,
			`  })),`,
			`  (a) => [a.id]`,
			`)`,
			`export const ${migRoot} = g.schema("${migRoot}", [Article], [])`,
			`export const searchArticles = g`,
			`  .query("searchArticles", ${migRoot})`,
			`  .params({ q: g.str.any })`,
			`  .rule((r, p) => {`,
			`    const { a } = r.vars({ a: Article })`,
			`    return r`,
			`      .atom(Article, { id: a.id, title: a.title, body: a.body, searchDoc: a.searchDoc })`,
			`      .select(g.websearchMatches(a.searchDoc, p.q))`,
			`      .project({ id: a.id, title: a.title, rank: g.websearchRank(a.searchDoc, p.q) })`,
			`  })`,
			`  .orderBy((h) => [g.desc(h.rank), g.asc(h.id)])`,
			`export const writeArticles = g.updateProgram(`,
			`  "writeArticles",`,
			`  ${migRoot},`,
			`  g.call,`,
			`  g.transition(${migRoot}).params({ rows: g.tuplesOf(Article) }).changes((u, p) => [u.insert(Article, p.rows)]),`,
			`  [],`,
			`  [],`,
			`  () => []`,
			`)`,
			`export const reader = g.principal("reader", ${migRoot}, [], [Article, searchArticles], [writeArticles], [], [], [g.policy(Article, g.allTuples)], [], [])`,
			`export const app = g.loginRole("app", ${migRoot}, [reader], 8, 15_000)`
		],
		"\n"
	)

const migWriteScript = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./mig.schema.g.js"`,
		`const layer = G.NodeDb.layer({ login: T.app, deploymentId: "fts-mig-v2", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
		`const who = G.principal(T.app.roles.reader, {})`,
		`const rows = [`,
		`  { id: 1n, title: "Postgres Indexing", body: "GIN indexes accelerate full text search queries" },`,
		`  { id: 2n, title: "Running Compilers", body: "Idris proves invariants before SQL runs" }`,
		`]`,
		`const res = await Effect.runPromise(Effect.result(G.write(T.writeArticles, { rows }, who)).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer)))`,
		`if (res._tag !== "Success") { console.error(JSON.stringify(res.failure)); process.exit(1) }`,
		`console.log(JSON.stringify({ ok: true }))`
	],
	"\n"
)

const migReadScript = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./mig.schema.g.js"`,
		`const layer = G.NodeDb.layer({ login: T.app, deploymentId: "fts-mig-v3", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
		`const who = G.principal(T.app.roles.reader, {})`,
		`const hit = await Effect.runPromise(Effect.result(G.read(T.searchArticles, { q: "postgres search" }, who)).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer)))`,
		`if (hit._tag !== "Success") { console.error(JSON.stringify(hit.failure)); process.exit(1) }`,
		`console.log(JSON.stringify({`,
		`  ids: hit.success.map((r) => String(r.id)),`,
		`  sql: T.searchArticles.prepared.statement.text,`,
		`  advice: T.searchArticles.prepared.statement.advice`,
		`}))`
	],
	"\n"
)

/**
 * For every declared `SearchConfiguration`, migrating an existing table to add a computed `TySearch` column
 * (`--reshape`) and then upgrading the populated table to add a `websearchMatches` query emits an online
 * `CREATE INDEX CONCURRENTLY ... USING gin ("searchDoc") WITH (fastupdate = off)` step under
 * `-- grizzle: no-transaction`, applies idempotently, and matches `EXPLAIN (PLAN_ADVICE)`.
 */
export const onlineMigrationAddsSearchColumnAndGinIndexConcurrently = property.exhaust(
	finite((source) => source.draw(element(searchConfigurations))),
	{
		box: "every declared SearchConfiguration from desc.ts (simple, english) across v1 -> reshape add TySearch -> populate -> v3 online CONCURRENTLY GIN index",
		check:
			({ checkout, db }) =>
			(cfg: SearchConfiguration) =>
				Effect.scoped(
					Effect.gen(function* () {
						const fs = yield* FileSystem.FileSystem
						const checkoutRoot = yield* checkout
						const clone = yield* db
						const drop = dropRoles(clone.member, clone.name, migRoot)
						yield* Effect.gen(function* () {
							const dir = yield* fs.makeTempDirectoryScoped({ prefix: `grizzle-fts-mig-${cfg}-` })
							yield* fs.writeFileString(`${dir}/grizzle.config.ts`, migConfigText)
							yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
							const run = (argv: ReadonlyArray<string>) =>
								grizzle(checkoutRoot, dir, argv, clone.member, clone.name, asSuperuser)

							yield* fs.writeFileString(`${dir}/mig.schema.ts`, migSchemaV1)
							assert.equal(
								(yield* run(["migrate", "new", "grizzle.config.ts", "init"])).status,
								0,
								"v1 migrate new"
							)
							assert.equal((yield* run(["generate", "grizzle.config.ts"])).status, 0, "v1 generate")
							assert.equal(
								(yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "5"])).status,
								0,
								"v1 apply"
							)

							yield* fs.writeFileString(`${dir}/mig.schema.ts`, migSchemaV2(cfg))
							const draft2 = yield* run([
								"migrate",
								"new",
								"grizzle.config.ts",
								"add_search_col",
								"--contract",
								"--reshape",
								`${migRoot}.Article`
							])
							assert.equal(
								draft2.status,
								0,
								`v2 reshape migrate new: ${Arr.join(draft2.lines, "; ")}`
							)
							assert.equal((yield* run(["generate", "grizzle.config.ts"])).status, 0, "v2 generate")
							assert.equal(
								(yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "5"])).status,
								0,
								"v2 apply"
							)
							const colInfo = yield* rows(
								clone.member,
								clone.name,
								`SELECT a.attname, format_type(a.atttypid, a.atttypmod), a.attgenerated::text
								 FROM pg_catalog.pg_attribute a
								 JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
								 JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
								 WHERE n.nspname = '${migRoot}' AND c.relname = 'Article' AND a.attname = 'searchDoc'`
							)
							assert.deepEqual(
								colInfo,
								["searchDoc|tsvector|s"],
								"reshape added stored tsvector column"
							)

							const wrote = yield* node(
								dir,
								migWriteScript,
								[],
								clone.member,
								clone.name,
								asSuperuser
							)
							assert.equal(wrote.status, 0, `v2 populate write: ${Arr.join(wrote.lines, "; ")}`)

							yield* fs.writeFileString(`${dir}/mig.schema.ts`, migSchemaV3(cfg))
							const draft3 = yield* run(["migrate", "new", "grizzle.config.ts", "add_gin_index"])
							assert.equal(
								draft3.status,
								0,
								`v3 online GIN migrate new: ${Arr.join(draft3.lines, "; ")}`
							)
							assert.equal((yield* run(["generate", "grizzle.config.ts"])).status, 0, "v3 generate")

							const folder3 = `${dir}/migrations/${migRoot}/3_add_gin_index`
							const sql3Names = Arr.sort(
								Arr.filter(yield* fs.readDirectory(folder3), Str.endsWith(".sql")),
								Order.String
							)
							const sql3Files = yield* Effect.forEach(sql3Names, (name) =>
								Effect.map(fs.readFileString(`${folder3}/${name}`), (text) => ({ name, text }))
							)
							const noTxFiles = Arr.filter(sql3Files, (f) =>
								Str.startsWith(`${NO_TX_HEADER}\n`)(f.text)
							)
							assert.equal(
								noTxFiles.length,
								1,
								"v3 emits one -- grizzle: no-transaction GIN index step"
							)
							const ginFile = noTxFiles[0]
							assert.ok(ginFile !== undefined, "no-tx GIN file present")
							assert.ok(
								Str.includes("CREATE INDEX CONCURRENTLY")(ginFile.text) &&
									Str.includes('USING gin ("searchDoc")')(ginFile.text) &&
									Str.includes("WITH (fastupdate = off)")(ginFile.text) &&
									!Str.includes("gin_trgm_ops")(ginFile.text),
								`expected online built-in GIN CONCURRENTLY DDL, got:\n${ginFile.text}`
							)

							const apply3 = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
							assert.equal(apply3.status, 0, `v3 apply: ${Arr.join(apply3.lines, "; ")}`)
							const repeat3 = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
							assert.equal(repeat3.status, 0, "v3 re-apply succeeds")
							assert.ok(
								Arr.some(
									repeat3.lines,
									(l) => l === `migrations/${migRoot}/3_add_gin_index already applied`
								),
								`expected idempotent already applied, got: ${Arr.join(repeat3.lines, "; ")}`
							)

							const idxRows = yield* rows(
								clone.member,
								clone.name,
								`SELECT c.relname, i.indisvalid::text, coalesce(array_to_string(c.reloptions, ','), ''), am.amname
								 FROM pg_catalog.pg_index i
								 JOIN pg_catalog.pg_class c ON c.oid = i.indexrelid
								 JOIN pg_catalog.pg_class t ON t.oid = i.indrelid
								 JOIN pg_catalog.pg_namespace n ON n.oid = t.relnamespace
								 JOIN pg_catalog.pg_am am ON am.oid = c.relam
								 WHERE n.nspname = '${migRoot}' AND t.relname = 'Article' AND am.amname = 'gin'`
							)
							assert.deepEqual(
								idxRows,
								["Article__searchDoc__0fts__idx|true|fastupdate=off|gin"],
								"online CONCURRENTLY GIN index is valid"
							)

							const readOut = yield* node(
								dir,
								migReadScript,
								[],
								clone.member,
								clone.name,
								asSuperuser
							)
							assert.equal(readOut.status, 0, `v3 read failed: ${Arr.join(readOut.lines, "; ")}`)
							const parsed = printedJson(readOut)
							assert.deepEqual(
								requiredMember(parsed, "ids"),
								jsonOf(["1"]),
								"v3 search returns matching article"
							)
							const advice = requiredString(parsed, "advice")
							const sql = requiredString(parsed, "sql")
							yield* explainGinPlan(
								clone.member,
								clone.name,
								advice,
								sql,
								"EXECUTE fts_probe_stmt('postgres')",
								["Article__searchDoc__0fts__idx"]
							)
						}).pipe(Effect.ensuring(drop))
					})
				),
		kept: [],
		kills: [],
		needs: { checkout: Checkout.dir, db: Database.fresh(empty) },
		oracle: {
			kind: "second-implementation",
			name: "PostgreSQL 19 pg_attribute / pg_index catalog, idempotent online migrate, and EXPLAIN (PLAN_ADVICE)"
		},
		situations: []
	}
)
