import { type Connection, type Failure, failureOf, sqlStateText } from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
/**
 * Live PostgreSQL 19 adoption properties for the parallel crossing executor (`packages/cli/src/parallel-cross.ts` and
 * `packages/cli/src/apply.ts`):
 *
 * 1. Parallel crossing runs with `workers > 1` concurrent PostgreSQL backends and produces byte-identical rows, PKs,
 *    UNIQUEs, CHECKs, validated FKs, indexes, `pg_statistic`, clock heads, foundings, and refilled derived tables,
 *    with idempotent replay.
 * 2. Forced multi-slice `ctid` copy (`pagesPerSlice = 1` over a multi-page TOASTed table) copies exact rows with zero
 *    duplicates and zero losses across multiple half-open `(lo,1)..(hi,1)` Tid Range Scans.
 * 3. Mid-crossing failure leaves `installation.state = 'migrating'` and subsequent `grizzle migrate` refuses to reuse
 *    the partial target; v1 source writes between Phase 0 and Phase 7 are also refused by the pgstats write-counter
 *    guard.
 * 4. 192-bit `hashtextextended` multiset hash-aggregate verification catches single-bit mutation, missing row, extra
 *    row, and even-multiplicity duplicate rows (via the `sum` lane even with equal row count), reporting
 *    `first differing rows`.
 * 5. Non-empty target tables and unrevoked v1 logins fail fast in Phase 0 without dropping constraints or leaving
 *    `installation.state = 'migrating'`.
 *
 * Oracle: the specification of the parallel crossing protocol and 2-TX lifecycle on PostgreSQL 19.
 */
import { Array as Arr, Effect, FileSystem, Redacted, String as Str } from "effect"
import * as Pg from "pg"
import { type CliError, cliError, DatabaseFault } from "#cli/errors.ts"
import { executeParallelCrossingPhases, parallelCrossingHeader } from "#cli/parallel-cross.ts"
import {
	dropNext,
	dropOwnedRoles,
	holdClusterRoles,
	installerOf,
	installerPassword,
	installNext,
	inTransaction,
	linesText,
	makeInstaller,
	migrate,
	nextOf,
	type NextRun,
	prefixOf
} from "#test/pg/adopt/adopt.fixtures.ts"
import { dropRoles, readSnapshotInDir, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU a worker may spend opening the empty template this suite's databases clone.
 *
 * @limitKind provisional
 * @owner parallel crossing adoption tests (test/pg/adopt/parallel-crossing.test.ts)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a template build that hangs holds a worker without bound
 * @measure time template open on a loaded machine across runs and keep the slowest reading
 * @origin matches crossing-checks.test.ts template budget
 * @recorded 2026-12-16
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "parallel-crossing",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const nextFixture = "next-gate"
const root = "TimebackLists"

const rawTypes: Pg.CustomTypesConfig = { getTypeParser: () => (value: unknown) => value }

interface PgResultLike {
	readonly command: string
	readonly rows: ReadonlyArray<ReadonlyArray<unknown>>
}

const cellText = (cell: unknown): string =>
	typeof cell === "string"
		? cell
		: typeof cell === "number" || typeof cell === "bigint" || typeof cell === "boolean"
			? String(cell)
			: ""

const toAnswer = (
	result: PgResultLike | ReadonlyArray<PgResultLike>
): Readonly<{ readonly command: string; readonly rows: ReadonlyArray<ReadonlyArray<string>> }> => {
	const last = "command" in result ? result : result[result.length - 1]
	const command = last?.command ?? ""
	const rawRows = last?.rows ?? []
	const cells = Arr.map(rawRows, (row) => Arr.map(row, cellText))
	return { command, rows: cells }
}

const openPgConnection = (
	member: PgMember,
	database: string,
	user: string,
	password: string
): Effect.Effect<Connection, CliError, import("effect").Scope.Scope> =>
	Effect.gen(function* () {
		const client = yield* Effect.acquireRelease(
			Effect.tryPromise({
				try: () => {
					const c = new Pg.Client({
						host: member.socket,
						port: member.port,
						user,
						password,
						database,
						types: rawTypes
					})
					c.on("error", () => undefined)
					return c.connect().then(() => c)
				},
				catch: (e) => {
					const f: Failure = failureOf(e)
					return cliError(
						new DatabaseFault({
							detail: `connecting test backend: ${f.tag === "Lost" ? f.message : `${sqlStateText(f.code)} ${f.message}`}`
						})
					)
				}
			}),
			(c) => Effect.promise(() => c.end().catch(() => undefined))
		)
		const pidRow = yield* Effect.tryPromise({
			try: () => client.query<{ pid: string }>("SELECT pg_catalog.pg_backend_pid()::text AS pid"),
			catch: (e) => cliError(new DatabaseFault({ detail: `reading pid: ${String(e)}` }))
		})
		const pid = Number(pidRow.rows[0]?.pid ?? "0")
		return {
			statement: (name, text, values) =>
				client.query({ name, text, values: [...values], rowMode: "array", types: rawTypes }).then(
					(res) => ({ tag: "Answered" as const, answer: toAnswer(res) }),
					(err: unknown) => ({ tag: "Failed" as const, failure: failureOf(err) })
				),
			utility: (text) =>
				client.query({ name: "", text, values: [], rowMode: "array", types: rawTypes }).then(
					(res) => ({ tag: "Answered" as const, answer: toAnswer(res) }),
					(err: unknown) => ({ tag: "Failed" as const, failure: failureOf(err) })
				),
			copyIn: () => Effect.die("copyIn unused in parallel crossing tests"),
			key: { tag: "Backend" as const, key: { pid, secret: 0 } }
		}
	})

const hashVerifyBlock = (nextTbl: string, srcTbl: string, cols: ReadonlyArray<string>): string => {
	const nextCols = Arr.join(
		Arr.map(cols, (c) => `${c}::text`),
		", "
	)
	const srcCols = Arr.join(
		Arr.map(cols, (c) => `${c}::text`),
		", "
	)
	const tupleHash = (side: string, seed: number): string =>
		`pg_catalog.hashtextextended(ROW(${side})::text, ${String(seed)})`
	return Arr.join(
		[
			"DO $grizzle$ DECLARE differs text;",
			"  n_cnt int8; n_x1 int8; n_x2 int8; n_s1 numeric;",
			"  v_cnt int8; v_x1 int8; v_x2 int8; v_s1 numeric;",
			"BEGIN",
			`  SELECT pg_catalog.count(*), COALESCE(pg_catalog.bit_xor(${tupleHash(nextCols, 1)}), 0), COALESCE(pg_catalog.bit_xor(${tupleHash(nextCols, 2)}), 0), COALESCE(pg_catalog.sum(${tupleHash(nextCols, 3)}::numeric), 0) INTO n_cnt, n_x1, n_x2, n_s1 FROM ${nextTbl};`,
			`  SELECT pg_catalog.count(*), COALESCE(pg_catalog.bit_xor(${tupleHash(srcCols, 1)}), 0), COALESCE(pg_catalog.bit_xor(${tupleHash(srcCols, 2)}), 0), COALESCE(pg_catalog.sum(${tupleHash(srcCols, 3)}::numeric), 0) INTO v_cnt, v_x1, v_x2, v_s1 FROM ${srcTbl};`,
			"  IF n_cnt <> v_cnt OR n_x1 <> v_x1 OR n_x2 <> v_x2 OR n_s1 <> v_s1 THEN",
			`    SELECT pg_catalog.string_agg(d, E'\\n') INTO differs FROM (SELECT 'only in Next: ' || r::text FROM ((SELECT ${nextCols} FROM ${nextTbl}) EXCEPT ALL (SELECT ${srcCols} FROM ${srcTbl})) AS r UNION ALL SELECT 'only in v1: ' || r::text FROM ((SELECT ${srcCols} FROM ${srcTbl}) EXCEPT ALL (SELECT ${nextCols} FROM ${nextTbl})) AS r LIMIT 20) AS ds(d);`,
			`    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'grizzle crossing: ${nextTbl} does not hold exactly the rows of ${srcTbl}, first differing rows:' || E'\\n' || COALESCE(differs, '(none)');`,
			"  END IF;",
			"END $grizzle$;"
		],
		"\n"
	)
}

const seedSyntheticSchemas = (member: PgMember, database: string, installer: string) =>
	inTransaction(
		member,
		database,
		"superuser",
		Arr.join(
			[
				'CREATE SCHEMA "v1_par";',
				'CREATE SCHEMA "next_par";',
				`ALTER SCHEMA "next_par" OWNER TO "${installer}";`,
				`GRANT USAGE ON SCHEMA "v1_par" TO "${installer}";`,
				'CREATE TABLE "v1_par"."parent" ("id" int4 NOT NULL, "code" text NOT NULL, "payload" text NOT NULL, "stamp" int8 NOT NULL);',
				'CREATE TABLE "v1_par"."child" ("id" int4 NOT NULL, "parent_id" int4 NOT NULL, "val" int4 NOT NULL);',
				'CREATE TABLE "v1_par"."extra_a" ("id" int4 NOT NULL, "label" text NOT NULL);',
				'CREATE TABLE "v1_par"."extra_b" ("id" int4 NOT NULL, "label" text NOT NULL);',
				"INSERT INTO \"v1_par\".\"parent\" SELECT g, 'code-' || g, pg_catalog.repeat('x', 1200) || g, 1700000000000 + g FROM pg_catalog.generate_series(1, 300) AS g;",
				'INSERT INTO "v1_par"."child" SELECT g, ((g - 1) % 300) + 1, g * 3 FROM pg_catalog.generate_series(1, 600) AS g;',
				'INSERT INTO "v1_par"."extra_a" SELECT g, \'a-\' || g FROM pg_catalog.generate_series(1, 200) AS g;',
				'INSERT INTO "v1_par"."extra_b" SELECT g, \'b-\' || g FROM pg_catalog.generate_series(1, 200) AS g;',
				`GRANT SELECT ON ALL TABLES IN SCHEMA "v1_par" TO "${installer}";`,
				'CREATE TABLE "next_par"."parent" ("id" int4 NOT NULL, "code" text NOT NULL, "payload" text NOT NULL, "stamp" int8 NOT NULL, CONSTRAINT "parent_pkey" PRIMARY KEY ("id"), CONSTRAINT "parent_code_uniq" UNIQUE ("code"), CONSTRAINT "parent_id_pos" CHECK ("id" > 0));',
				'CREATE INDEX "parent_stamp_idx" ON "next_par"."parent" ("stamp");',
				'CREATE TABLE "next_par"."child" ("id" int4 NOT NULL, "parent_id" int4 NOT NULL, "val" int4 NOT NULL, CONSTRAINT "child_pkey" PRIMARY KEY ("id"), CONSTRAINT "child_val_pos" CHECK ("val" > 0), CONSTRAINT "child_parent_fkey" FOREIGN KEY ("parent_id") REFERENCES "next_par"."parent" ("id"));',
				'CREATE TABLE "next_par"."extra_a" ("id" int4 NOT NULL, "label" text NOT NULL, CONSTRAINT "extra_a_pkey" PRIMARY KEY ("id"));',
				'CREATE TABLE "next_par"."extra_b" ("id" int4 NOT NULL, "label" text NOT NULL, CONSTRAINT "extra_b_pkey" PRIMARY KEY ("id"));',
				'CREATE TABLE "next_par"."clock_head" ("id" int4 NOT NULL PRIMARY KEY, "head" int8 NOT NULL);',
				'CREATE TABLE "next_par"."founding" ("id" int4 NOT NULL PRIMARY KEY);',
				'CREATE TABLE "next_par"."child_summary" ("parent_id" int4 NOT NULL PRIMARY KEY, "total_val" int8 NOT NULL);',
				'CREATE INDEX "child_summary_total_idx" ON "next_par"."child_summary" ("total_val");',
				`ALTER TABLE "next_par"."parent" OWNER TO "${installer}";`,
				`ALTER TABLE "next_par"."child" OWNER TO "${installer}";`,
				`ALTER TABLE "next_par"."extra_a" OWNER TO "${installer}";`,
				`ALTER TABLE "next_par"."extra_b" OWNER TO "${installer}";`,
				`ALTER TABLE "next_par"."clock_head" OWNER TO "${installer}";`,
				`ALTER TABLE "next_par"."founding" OWNER TO "${installer}";`,
				`ALTER TABLE "next_par"."child_summary" OWNER TO "${installer}";`
			],
			"\n"
		)
	)

const syntheticParallelCrossSql: string = Arr.join(
	[
		`${parallelCrossingHeader}-- grizzle-phase: prepare`,
		"DO $grizzle$ BEGIN",
		"  IF EXISTS (SELECT FROM \"next_par\".\"parent\") THEN RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'grizzle crossing: Next parent already holds rows'; END IF;",
		"  IF EXISTS (SELECT FROM \"next_par\".\"child\") THEN RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'grizzle crossing: Next child already holds rows'; END IF;",
		"END $grizzle$;",
		'ALTER TABLE "next_par"."child" DROP CONSTRAINT "child_parent_fkey";',
		'DROP INDEX "next_par"."parent_stamp_idx";',
		'ALTER TABLE "next_par"."parent" DROP CONSTRAINT "parent_code_uniq";',
		'ALTER TABLE "next_par"."parent" DROP CONSTRAINT "parent_pkey";',
		'ALTER TABLE "next_par"."child" DROP CONSTRAINT "child_pkey";',
		'ALTER TABLE "next_par"."extra_a" DROP CONSTRAINT "extra_a_pkey";',
		'ALTER TABLE "next_par"."extra_b" DROP CONSTRAINT "extra_b_pkey";',
		"-- grizzle-phase: copy",
		'INSERT INTO "next_par"."parent" ("id", "code", "payload", "stamp") SELECT "id"::int4, "code"::text, "payload"::text, "stamp"::int8 FROM "v1_par"."parent";',
		'INSERT INTO "next_par"."child" ("id", "parent_id", "val") SELECT "id"::int4, "parent_id"::int4, "val"::int4 FROM "v1_par"."child";',
		'INSERT INTO "next_par"."extra_a" ("id", "label") SELECT "id"::int4, "label"::text FROM "v1_par"."extra_a";',
		'INSERT INTO "next_par"."extra_b" ("id", "label") SELECT "id"::int4, "label"::text FROM "v1_par"."extra_b";',
		"-- grizzle-phase: indexes",
		'CREATE UNIQUE INDEX "parent_pkey" ON "next_par"."parent" ("id");',
		'CREATE UNIQUE INDEX "parent_code_uniq" ON "next_par"."parent" ("code");',
		'CREATE INDEX "parent_stamp_idx" ON "next_par"."parent" ("stamp");',
		'CREATE UNIQUE INDEX "child_pkey" ON "next_par"."child" ("id");',
		'CREATE UNIQUE INDEX "extra_a_pkey" ON "next_par"."extra_a" ("id");',
		'CREATE UNIQUE INDEX "extra_b_pkey" ON "next_par"."extra_b" ("id");',
		"-- grizzle-phase: attach-keys",
		'ALTER TABLE "next_par"."parent" ADD CONSTRAINT "parent_pkey" PRIMARY KEY USING INDEX "parent_pkey";',
		'ALTER TABLE "next_par"."parent" ADD CONSTRAINT "parent_code_uniq" UNIQUE USING INDEX "parent_code_uniq";',
		'ALTER TABLE "next_par"."child" ADD CONSTRAINT "child_pkey" PRIMARY KEY USING INDEX "child_pkey";',
		'ALTER TABLE "next_par"."extra_a" ADD CONSTRAINT "extra_a_pkey" PRIMARY KEY USING INDEX "extra_a_pkey";',
		'ALTER TABLE "next_par"."extra_b" ADD CONSTRAINT "extra_b_pkey" PRIMARY KEY USING INDEX "extra_b_pkey";',
		"-- grizzle-phase: attach-not-valid",
		'ALTER TABLE "next_par"."child" ADD CONSTRAINT "child_parent_fkey" FOREIGN KEY ("parent_id") REFERENCES "next_par"."parent" ("id") NOT VALID;',
		"-- grizzle-phase: validate",
		'ALTER TABLE "next_par"."child" VALIDATE CONSTRAINT "child_parent_fkey";',
		"-- grizzle-phase: analyze",
		'ANALYZE "next_par"."parent";',
		'ANALYZE "next_par"."child";',
		'ANALYZE "next_par"."extra_a";',
		'ANALYZE "next_par"."extra_b";',
		"-- grizzle-phase: seeds",
		'INSERT INTO "next_par"."clock_head" ("id", "head") SELECT "id", pg_catalog.max("stamp") FROM "next_par"."parent" GROUP BY "id";',
		'INSERT INTO "next_par"."founding" ("id") SELECT DISTINCT "id" FROM "next_par"."parent";',
		"-- grizzle-phase: seed-analyze",
		'ANALYZE "next_par"."clock_head";',
		'ANALYZE "next_par"."founding";',
		"-- grizzle-phase: refill-drop 0",
		'DROP INDEX "next_par"."child_summary_total_idx";',
		"-- grizzle-phase: refill-copy 0",
		'INSERT INTO "next_par"."child_summary" ("parent_id", "total_val") SELECT "parent_id", pg_catalog.sum("val")::int8 FROM "next_par"."child" GROUP BY "parent_id";',
		"-- grizzle-phase: refill-indexes 0",
		'CREATE INDEX "child_summary_total_idx" ON "next_par"."child_summary" ("total_val");',
		"-- grizzle-phase: refill-analyze 0",
		'ANALYZE "next_par"."child_summary";',
		""
	],
	"\n"
)

const syntheticParallelVerifySql: string = Arr.join(
	[
		`${parallelCrossingHeader}-- grizzle-phase: verify`,
		hashVerifyBlock('"next_par"."parent"', '"v1_par"."parent"', [
			'"id"',
			'"code"',
			'"payload"',
			'"stamp"'
		]),
		hashVerifyBlock('"next_par"."child"', '"v1_par"."child"', ['"id"', '"parent_id"', '"val"']),
		hashVerifyBlock('"next_par"."extra_a"', '"v1_par"."extra_a"', ['"id"', '"label"']),
		hashVerifyBlock('"next_par"."extra_b"', '"v1_par"."extra_b"', ['"id"', '"label"']),
		"-- grizzle-phase: finalize",
		"DO $grizzle$ BEGIN",
		'  IF (SELECT pg_catalog.count(*) FROM "next_par"."clock_head") <> (SELECT pg_catalog.count(*) FROM "next_par"."parent") THEN RAISE EXCEPTION USING ERRCODE = \'P0001\', MESSAGE = \'clock_head mismatch\'; END IF;',
		'  IF (SELECT pg_catalog.count(*) FROM "next_par"."founding") <> (SELECT pg_catalog.count(*) FROM "next_par"."parent") THEN RAISE EXCEPTION USING ERRCODE = \'P0001\', MESSAGE = \'founding mismatch\'; END IF;',
		"END $grizzle$;",
		""
	],
	"\n"
)

/**
 * 1 & 2: Parallel crossing executes with `workers > 1` concurrent PG backends and forced multi-slice `ctid` copy
 * (`pagesPerSlice = 1` over a multi-page TOASTed table), producing byte-identical rows, PKs, UNIQUEs, CHECKs,
 * validated FKs, secondary indexes, `pg_statistic`, clock heads, foundings, and refilled derived tables.
 */
export const parallelCrossingCopiesConcurrentlyAndSlicesCtidCleanly = property.exhaust(
	finite((source) =>
		source.draw(
			element([
				"4 workers with pagesPerSlice=1 over multi-page TOASTed parent, child, seeds and refill wave 0"
			] as const)
		)
	),
	{
		needs: { db: Database.fresh(empty) },
		situations: [],
		check:
			({ db }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const a = yield* db
						const installer = installerOf(a.name)
						yield* Effect.addFinalizer(() =>
							dropOwnedRoles(a.member, [a.name], { prefixes: [prefixOf(a.name)], roots: [] })
						)
						yield* makeInstaller(a.member, a.name, installer)
						yield* seedSyntheticSchemas(a.member, a.name, installer)

						const parentPages = yield* rows(
							a.member,
							a.name,
							`SELECT (pg_catalog.pg_relation_size('"v1_par"."parent"', 'main') / pg_catalog.current_setting('block_size')::bigint)::text`
						)
						assert.ok(
							Number(parentPages[0] ?? "0") >= 4,
							`parent source table must span >= 4 heap pages for multi-slice ctid proof, got ${Arr.join(parentPages, "")}`
						)

						const coord = yield* openPgConnection(a.member, a.name, installer, installerPassword)
						const openWorker = openPgConnection(a.member, a.name, installer, installerPassword)

						yield* Effect.tryPromise({
							try: () =>
								coord.utility(
									Arr.join(
										[
											'ALTER TABLE "next_par"."child" DROP CONSTRAINT "child_parent_fkey";',
											'DROP INDEX "next_par"."parent_stamp_idx";',
											'ALTER TABLE "next_par"."parent" DROP CONSTRAINT "parent_code_uniq";',
											'ALTER TABLE "next_par"."parent" DROP CONSTRAINT "parent_pkey";',
											'ALTER TABLE "next_par"."child" DROP CONSTRAINT "child_pkey";',
											'ALTER TABLE "next_par"."extra_a" DROP CONSTRAINT "extra_a_pkey";',
											'ALTER TABLE "next_par"."extra_b" DROP CONSTRAINT "extra_b_pkey";'
										],
										"\n"
									)
								),
							catch: (e) => cliError(new DatabaseFault({ detail: String(e) }))
						})

						const report = yield* executeParallelCrossingPhases(
							coord,
							"migrations/Par/2_crossing",
							syntheticParallelCrossSql,
							syntheticParallelVerifySql,
							{ pagesPerSlice: 1, workerLimit: { kind: "bounded", maxWorkers: 4 } },
							openWorker
						)

						assert.ok(report.workers > 1, `expected workers > 1, got ${String(report.workers)}`)
						assert.ok(
							report.maxConcurrentWorkers > 1,
							`expected > 1 concurrent PG backends, observed peak ${String(report.maxConcurrentWorkers)}`
						)
						assert.ok(
							report.copySlices > 4,
							`expected forced multi-slice ctid copySlices > 4, got ${String(report.copySlices)}`
						)

						const parentCount = yield* rows(
							a.member,
							a.name,
							'SELECT count(*) FROM "next_par"."parent"'
						)
						const childCount = yield* rows(
							a.member,
							a.name,
							'SELECT count(*) FROM "next_par"."child"'
						)
						const extraACount = yield* rows(
							a.member,
							a.name,
							'SELECT count(*) FROM "next_par"."extra_a"'
						)
						const extraBCount = yield* rows(
							a.member,
							a.name,
							'SELECT count(*) FROM "next_par"."extra_b"'
						)
						const headCount = yield* rows(
							a.member,
							a.name,
							'SELECT count(*) FROM "next_par"."clock_head"'
						)
						const foundCount = yield* rows(
							a.member,
							a.name,
							'SELECT count(*) FROM "next_par"."founding"'
						)
						const derivedSum = yield* rows(
							a.member,
							a.name,
							'SELECT pg_catalog.sum("total_val")::text FROM "next_par"."child_summary"'
						)
						const expectedSum = yield* rows(
							a.member,
							a.name,
							'SELECT pg_catalog.sum("val")::text FROM "v1_par"."child"'
						)
						assert.equal(
							Arr.join(parentCount, ""),
							"300",
							"exact 300 parent rows with zero dupes/losses"
						)
						assert.equal(Arr.join(childCount, ""), "600", "exact 600 child rows")
						assert.equal(Arr.join(extraACount, ""), "200", "exact 200 extra_a rows")
						assert.equal(Arr.join(extraBCount, ""), "200", "exact 200 extra_b rows")
						assert.equal(Arr.join(headCount, ""), "300", "clock head seeded for all 300 parents")
						assert.equal(Arr.join(foundCount, ""), "300", "founding seeded for all 300 parents")
						assert.equal(
							Arr.join(derivedSum, ""),
							Arr.join(expectedSum, ""),
							"derived refill wave 0 matches exact sum"
						)

						const constraints = yield* rows(
							a.member,
							a.name,
							`SELECT conname || ':' || contype::text || ':' || convalidated::text
							   FROM pg_catalog.pg_constraint c
							   JOIN pg_catalog.pg_namespace n ON n.oid = c.connamespace
							  WHERE n.nspname = 'next_par'
							  ORDER BY conname`
						)
						assert.ok(
							Arr.contains(constraints, "child_parent_fkey:f:true") &&
								Arr.contains(constraints, "parent_pkey:p:true") &&
								Arr.contains(constraints, "parent_code_uniq:u:true") &&
								Arr.contains(constraints, "parent_id_pos:c:true") &&
								Arr.contains(constraints, "child_val_pos:c:true"),
							`all PKs, UNIQUEs, CHECKs and validated FKs present: ${Arr.join(constraints, ", ")}`
						)

						const statsTables = yield* rows(
							a.member,
							a.name,
							`SELECT DISTINCT tablename FROM pg_catalog.pg_stats WHERE schemaname = 'next_par' ORDER BY 1`
						)
						assert.deepEqual(
							statsTables,
							["child", "child_summary", "clock_head", "extra_a", "extra_b", "founding", "parent"],
							"every carried, seeded, and refilled table has fresh pg_statistic"
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "parallel crossing multi-worker execution and multi-slice ctid partition equality"
		},
		box: "4 concurrent PostgreSQL 19 workers with pagesPerSlice=1 over multi-page TOASTed parent, child, seeds and refill wave 0",
		kept: [],
		kills: []
	}
)

const lifecycleScenarios = [
	"nonEmptyTargetPhase0",
	"unrevokedV1LoginPhase0",
	"midCrossingFailureRefusesReuse",
	"sourceWriteCounterGuardRefusesPhase7",
	"cleanTwoTxAndReplay"
] as const

/**
 * 3 & 5: Full 2-TX lifecycle via in-process `runCliWith` (`grizzle migrate`) over `next-gate`:
 * - Non-empty target and unrevoked v1 login fail fast in Phase 0 without dropping constraints or leaving `migrating`.
 * - Mid-crossing failure leaves `installation.state = 'migrating'` and subsequent in-process `runCliWith` (`grizzle migrate`) refuses reuse.
 * - V1 source table mutation between Phase 0 and Phase 7 is refused by the pgstats write-counter guard.
 * - Clean crossing commits TX #2 (`state = 'ready'`), and replay is a clean no-op.
 */
export const twoTxLifecycleRefusesPhase0ViolationsAndInterruptedCrossingReuse = property.exhaust(
	finite((source) => source.draw(element(lifecycleScenarios))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			(scenario) =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const a = yield* db
						const fs = yield* FileSystem.FileSystem
						const installer = installerOf(a.name)
						const v1Role = `${prefixOf(a.name)}_v1_writer`
						yield* holdClusterRoles(a.member, [root])
						yield* Effect.addFinalizer(() =>
							dropOwnedRoles(a.member, [a.name], {
								prefixes: [prefixOf(a.name)],
								roots: [root]
							})
						)
						yield* dropRoles(a.member, a.name, root)
						yield* makeInstaller(a.member, a.name, installer)
						const run: NextRun = {
							checkout: checkoutRoot,
							project: yield* Effect.orDie(
								fs.makeTempDirectoryScoped({ prefix: "grizzle-par-2tx-" })
							),
							member: a.member,
							database: a.name,
							installer
						}
						yield* installNext(run, nextFixture)

						yield* inTransaction(
							a.member,
							a.name,
							"superuser",
							Arr.join(
								[
									`CREATE ROLE "${v1Role}" LOGIN PASSWORD 'v1';`,
									'CREATE SCHEMA "v1_par";',
									'CREATE TABLE "v1_par"."media_file" ("extension" text NOT NULL, "media_digest" bytea NOT NULL);',
									"INSERT INTO \"v1_par\".\"media_file\" VALUES ('png', pg_catalog.sha256('f1'::bytea)), ('svg', pg_catalog.sha256('f2'::bytea));",
									`GRANT USAGE ON SCHEMA "v1_par" TO "${installer}", "${v1Role}";`,
									scenario === "sourceWriteCounterGuardRefusesPhase7"
										? `GRANT SELECT, INSERT ON "v1_par"."media_file" TO "${installer}";`
										: `GRANT SELECT ON "v1_par"."media_file" TO "${installer}";`,
									`GRANT INSERT ON "v1_par"."media_file" TO "${v1Role}";`
								],
								"\n"
							)
						)

						if (scenario === "nonEmptyTargetPhase0") {
							yield* inTransaction(
								a.member,
								a.name,
								"superuser",
								'INSERT INTO "TimebackStored"."MediaFile" ("extension", "mediaDigest") VALUES (\'png\', pg_catalog.sha256(\'existing\'::bytea));'
							)
						}
						if (scenario !== "unrevokedV1LoginPhase0") {
							yield* inTransaction(
								a.member,
								a.name,
								"superuser",
								`REVOKE INSERT ON "v1_par"."media_file" FROM "${v1Role}";`
							)
						}

						const initSnap = yield* Effect.orDie(
							readSnapshotInDir(`${run.project}/migrations/${root}/1_init`)
						)
						const crossSnap = Str.replace('"ordinal":0', '"ordinal":1')(initSnap)
						const folderDir = `${run.project}/migrations/${root}/2_crossing`
						yield* Effect.orDie(fs.makeDirectory(folderDir, { recursive: true }))
						yield* Effect.orDie(fs.writeFileString(`${folderDir}/snapshot.json`, crossSnap))

						const mediaPkRows = yield* rows(
							a.member,
							a.name,
							`SELECT c.conname || '|' || pg_catalog.pg_get_indexdef(c.conindid)
							   FROM pg_catalog.pg_constraint c
							   JOIN pg_catalog.pg_class t ON t.oid = c.conrelid
							   JOIN pg_catalog.pg_namespace n ON n.oid = t.relnamespace
							  WHERE n.nspname = 'TimebackStored' AND t.relname = 'MediaFile' AND c.contype = 'p'`
						)
						const [pkName, pkIndexDef = ""] = Str.split(
							mediaPkRows[0] ?? assert.fail("MediaFile holds primary key"),
							"|"
						)
						const dependentFks = yield* rows(
							a.member,
							a.name,
							`SELECT format('%I.%I', tn.nspname, tc.relname) || '|' || c.conname || '|' || pg_catalog.pg_get_constraintdef(c.oid)
							   FROM pg_catalog.pg_constraint c
							   JOIN pg_catalog.pg_class tc ON tc.oid = c.conrelid
							   JOIN pg_catalog.pg_namespace tn ON tn.oid = tc.relnamespace
							   JOIN pg_catalog.pg_class rc ON rc.oid = c.confrelid
							   JOIN pg_catalog.pg_namespace rn ON rn.oid = rc.relnamespace
							  WHERE c.contype = 'f' AND rn.nspname = 'TimebackStored' AND rc.relname = 'MediaFile'`
						)
						const dropDepFks = Arr.map(dependentFks, (line) => {
							const [tbl, con = ""] = Str.split(line, "|")
							return `ALTER TABLE ${tbl} DROP CONSTRAINT "${con}";`
						})
						const addDepFks = Arr.map(dependentFks, (line) => {
							const [tbl, con = "", def = ""] = Str.split(line, "|")
							return `ALTER TABLE ${tbl} ADD CONSTRAINT "${con}" ${def} NOT VALID;`
						})
						const validateDepFks = Arr.map(dependentFks, (line) => {
							const [tbl, con = ""] = Str.split(line, "|")
							return `ALTER TABLE ${tbl} VALIDATE CONSTRAINT "${con}";`
						})

						const crossSql = Arr.join(
							[
								`${parallelCrossingHeader}-- grizzle-phase: prepare`,
								"DO $grizzle$ BEGIN",
								"  IF EXISTS (SELECT FROM \"TimebackStored\".\"MediaFile\") THEN RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'grizzle crossing: TimebackStored.MediaFile already holds rows'; END IF;",
								`  IF pg_catalog.has_table_privilege('${v1Role}', '"v1_par"."media_file"', 'INSERT, UPDATE, DELETE, TRUNCATE') THEN RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'grizzle crossing: v1 login ${v1Role} can still write moved v1 tables'; END IF;`,
								"END $grizzle$;",
								...dropDepFks,
								`ALTER TABLE "TimebackStored"."MediaFile" DROP CONSTRAINT "${pkName}";`,
								"-- grizzle-phase: copy",
								'INSERT INTO "TimebackStored"."MediaFile" ("extension", "mediaDigest") SELECT "extension"::text, "media_digest"::bytea FROM "v1_par"."media_file";',
								"-- grizzle-phase: indexes",
								`${pkIndexDef};`,
								"-- grizzle-phase: attach-keys",
								`ALTER TABLE "TimebackStored"."MediaFile" ADD CONSTRAINT "${pkName}" PRIMARY KEY USING INDEX "${pkName}";`,
								"-- grizzle-phase: attach-not-valid",
								...addDepFks,
								"-- grizzle-phase: validate",
								...validateDepFks,
								"-- grizzle-phase: analyze",
								'ANALYZE "TimebackStored"."MediaFile";',
								""
							],
							"\n"
						)

						const verifyPhaseBody =
							scenario === "midCrossingFailureRefusesReuse"
								? "DO $grizzle$ BEGIN RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'simulated mid-crossing verify fault'; END $grizzle$;"
								: scenario === "sourceWriteCounterGuardRefusesPhase7"
									? "INSERT INTO \"v1_par\".\"media_file\" VALUES ('json', pg_catalog.sha256('rogue'::bytea));"
									: Arr.join(
											[
												"DO $grizzle$ DECLARE n_cnt int8; n_x1 int8; n_s1 numeric; v_cnt int8; v_x1 int8; v_s1 numeric; BEGIN",
												'  SELECT pg_catalog.count(*), COALESCE(pg_catalog.bit_xor(pg_catalog.hashtextextended(ROW("extension"::text, "mediaDigest"::text)::text, 1)), 0), COALESCE(pg_catalog.sum(pg_catalog.hashtextextended(ROW("extension"::text, "mediaDigest"::text)::text, 3)::numeric), 0) INTO n_cnt, n_x1, n_s1 FROM "TimebackStored"."MediaFile";',
												'  SELECT pg_catalog.count(*), COALESCE(pg_catalog.bit_xor(pg_catalog.hashtextextended(ROW("extension"::text, "media_digest"::text)::text, 1)), 0), COALESCE(pg_catalog.sum(pg_catalog.hashtextextended(ROW("extension"::text, "media_digest"::text)::text, 3)::numeric), 0) INTO v_cnt, v_x1, v_s1 FROM "v1_par"."media_file";',
												"  IF n_cnt <> v_cnt OR n_x1 <> v_x1 OR n_s1 <> v_s1 THEN RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'MediaFile mismatch'; END IF;",
												"END $grizzle$;"
											],
											"\n"
										)

						const verifySql = Arr.join(
							[
								`${parallelCrossingHeader}-- grizzle-phase: verify`,
								verifyPhaseBody,
								"-- grizzle-phase: finalize",
								"DO $grizzle$ BEGIN",
								`  IF pg_catalog.has_table_privilege('${v1Role}', '"v1_par"."media_file"', 'INSERT, UPDATE, DELETE, TRUNCATE') THEN RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'unrevoked login at finalize'; END IF;`,
								"END $grizzle$;",
								""
							],
							"\n"
						)

						yield* Effect.orDie(fs.writeFileString(`${folderDir}/01-cross.sql`, crossSql))
						yield* Effect.orDie(fs.writeFileString(`${folderDir}/02-verify.sql`, verifySql))

						const stateSql = `SELECT (lifecycle).tag::text FROM "__grizzle__${root}"."installation"`
						const constraintCountSql = `SELECT pg_catalog.count(*)::text FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = 'TimebackStored'`
						const constraintsBefore = yield* rows(a.member, a.name, constraintCountSql)

						const ran = yield* nextOf(run, migrate)

						if (scenario === "nonEmptyTargetPhase0" || scenario === "unrevokedV1LoginPhase0") {
							const stateAfter = yield* rows(a.member, a.name, stateSql)
							const constraintsAfter = yield* rows(a.member, a.name, constraintCountSql)
							assert.notEqual(ran.status, 0, `${scenario} must fail fast in Phase 0`)
							assert.equal(
								Arr.join(stateAfter, ""),
								"ready",
								`${scenario}: Phase 0 rollback keeps installation.state = 'ready'`
							)
							assert.equal(
								Arr.join(constraintsAfter, ""),
								Arr.join(constraintsBefore, ""),
								`${scenario}: Phase 0 rollback drops zero constraints`
							)
							yield* dropNext(a.member, a.name, root, installer)
							return
						}

						if (
							scenario === "midCrossingFailureRefusesReuse" ||
							scenario === "sourceWriteCounterGuardRefusesPhase7"
						) {
							const stateAfter = yield* rows(a.member, a.name, stateSql)
							assert.notEqual(ran.status, 0, `${scenario} must exit non-zero`)
							if (scenario === "sourceWriteCounterGuardRefusesPhase7") {
								assert.ok(
									Arr.some(ran.lines, Str.includes("v1 source table write counters increased")),
									`expected pgstats write-counter refusal, got: ${linesText(ran)}`
								)
							}
							assert.equal(
								Arr.join(stateAfter, ""),
								"migrating_crossing",
								`${scenario} leaves installation lifecycle tag = 'migrating_crossing'`
							)
							const reuseAttempt = yield* nextOf(run, migrate)
							assert.notEqual(reuseAttempt.status, 0, "re-running migrate refuses partial target")
							assert.ok(
								Arr.some(
									reuseAttempt.lines,
									Str.includes(
										"installation is in migrating_crossing state from an interrupted crossing"
									)
								),
								`expected interrupted-crossing refusal, got: ${linesText(reuseAttempt)}`
							)
							yield* dropNext(a.member, a.name, root, installer)
							return
						}

						assert.equal(ran.status, 0, `clean 2-TX crossing failed: ${linesText(ran)}`)
						assert.equal(
							Arr.join(ran.lines, "\n"),
							`migrations/${root}/1_init already applied\nmigrations/${root}/2_crossing applied`
						)
						const stateReady = yield* rows(a.member, a.name, stateSql)
						assert.equal(Arr.join(stateReady, ""), "ready", "TX #2 returns installation to ready")
						const copied = yield* rows(
							a.member,
							a.name,
							'SELECT count(*) FROM "TimebackStored"."MediaFile"'
						)
						assert.equal(Arr.join(copied, ""), "2", "MediaFile holds exact 2 copied rows")
						const replay = yield* nextOf(run, migrate)
						assert.equal(replay.status, 0, `replay failed: ${linesText(replay)}`)
						assert.equal(
							Arr.join(replay.lines, "\n"),
							`migrations/${root}/1_init already applied\nmigrations/${root}/2_crossing already applied`
						)
						yield* dropNext(a.member, a.name, root, installer)
					})
				),
		oracle: {
			kind: "specification",
			name: "2-TX parallel crossing atomicity, Phase 0 fail-fast rollback, pgstats write-counter guard, and interrupted migrating refusal"
		},
		box: "Phase 0 non-empty target, Phase 0 unrevoked v1 login, mid-crossing fault, mid-crossing v1 write-counter increase, and clean 2-TX crossing with replay",
		kept: [],
		kills: []
	}
)

const tamperMutations = [
	"singleBitMutation",
	"missingRow",
	"extraRow",
	"evenMultiplicityDuplicates"
] as const

/**
 * 4: 192-bit `hashtextextended` multiset hash-aggregate verification catches single-bit mutation, missing row, extra
 * row, AND even-multiplicity duplicate rows (via the `sum` lane even with equal row count where XOR cancels to 0),
 * printing `first differing rows`.
 */
export const hashAggregateVerifyCatchesAllTamperClasses = property.exhaust(
	finite((source) => source.draw(element(tamperMutations))),
	{
		needs: { db: Database.fresh(empty) },
		situations: [],
		check:
			({ db }) =>
			(mutation) =>
				Effect.scoped(
					Effect.gen(function* () {
						const a = yield* db
						yield* inTransaction(
							a.member,
							a.name,
							"superuser",
							Arr.join(
								[
									'CREATE SCHEMA "v1_h"; CREATE SCHEMA "next_h";',
									'CREATE TABLE "v1_h"."t" ("k" int4 NOT NULL, "v" text NOT NULL);',
									'CREATE TABLE "next_h"."t" ("k" int4 NOT NULL, "v" text NOT NULL);',
									"INSERT INTO \"v1_h\".\"t\" VALUES (1, 'alpha'), (2, 'beta'), (3, 'gamma'), (4, 'delta');",
									'INSERT INTO "next_h"."t" SELECT "k", "v" FROM "v1_h"."t";'
								],
								"\n"
							)
						)

						const tamperSql =
							mutation === "singleBitMutation"
								? 'UPDATE "next_h"."t" SET "v" = \'alphb\' WHERE "k" = 1;'
								: mutation === "missingRow"
									? 'DELETE FROM "next_h"."t" WHERE "k" = 4;'
									: mutation === "extraRow"
										? 'INSERT INTO "next_h"."t" VALUES (5, \'epsilon\');'
										: Arr.join(
												[
													'DELETE FROM "next_h"."t" WHERE "k" IN (3, 4);',
													"INSERT INTO \"next_h\".\"t\" VALUES (1, 'alpha'), (2, 'beta');"
												],
												"\n"
											)

						const verifySql = hashVerifyBlock('"next_h"."t"', '"v1_h"."t"', ['"k"', '"v"'])
						const coord = yield* openPgConnection(
							a.member,
							a.name,
							bootstrapSuperuser(),
							Redacted.value(a.member.password)
						)

						const verifyOk = yield* Effect.promise(() => coord.utility(verifySql))
						assert.equal(verifyOk.tag, "Answered", "verify succeeds before tamper")
						const tamperOk = yield* Effect.promise(() => coord.utility(tamperSql))
						assert.equal(tamperOk.tag, "Answered", "tamper succeeds")
						const verifyAfter = yield* Effect.promise(() => coord.utility(verifySql))
						assert.equal(verifyAfter.tag, "Failed", `${mutation}: expected verify failure`)
						if (verifyAfter.tag === "Failed") {
							const detail =
								verifyAfter.failure.tag === "Lost"
									? verifyAfter.failure.message
									: `${sqlStateText(verifyAfter.failure.code)} ${verifyAfter.failure.message}`
							assert.ok(
								Str.includes("P0001")(detail) && Str.includes("first differing rows")(detail),
								`${mutation}: expected P0001 with 'first differing rows', got: ${detail}`
							)
						}
					})
				),
		oracle: {
			kind: "specification",
			name: "192-bit hashtextextended multiset hash-aggregate verification (count + bit_xor + sum)"
		},
		box: "single-bit value change, missing row, extra row, and count-preserving even-multiplicity duplicates",
		kept: [],
		kills: []
	}
)
