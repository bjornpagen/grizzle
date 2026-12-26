/**
 * `u.update(R, p.rows)` on mutable relations holding `g.transactionTime` attributes (`timestamp`, `int8`, and a
 * refinement over `int8`), run on stock PostgreSQL 19 through the built engine:
 *
 * 1. `anUpdateRestampsTimestampAndInt8TransactionTimes`:
 *    - `tsOnly`: updating a mutable relation with `g.transactionTime(g.timestamp)` advances `at` to the updating
 *      transaction's `transaction_timestamp()` (`t2 > t1`).
 *    - `bothFull`: updating a mutable relation with `timestamp`, `int8`, and refined `int8` `g.transactionTime`
 *      columns succeeds (no 42703 missing column error) and stamps all three to `t2 > t1` strictly matching the
 *      updating transaction's `transaction_timestamp()`.
 *    - `bothPartial`: a partial `u.update` (`{ k, note }`) keeps `tag`, recomputes `digest`, and restamps all three
 *      transaction-time columns to `t2 > t1`.
 *    - `bothKeyOnly`: a key-only `u.update` (`{ k }`) preserves all caller columns and restamps all three
 *      transaction-time columns to `t2 > t1`.
 *    - `batchAndUntouched`: a multi-row update stamps every updated key to one shared `t2 > t1` and leaves untouched
 *      rows byte-identical at `t1`.
 * 2. `anUpdateWithTransactionTimeProbesItsKeyOncePerRow`:
 *    - On 2,000 and 200,000 stored rows, `u.update` of `k` rows executes 1 statement, 0 sequential scans, 1 PK index
 *      scan, `k` updated tuples, and shared pages bounded by `O(k log n)` B-tree descents.
 *
 * Oracle: PostgreSQL's `transaction_timestamp()` in each transaction, and the `O(k log n)` B-tree probe bound.
 */

import { itemsOf, member as memberAt, parseJson } from "@bjornpagen/grizzle-oracle/json"
import { safeInteger } from "@bjornpagen/grizzle-text/json"
import { sha256 } from "@bjornpagen/grizzle-text/sha256"
import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, Option, String as Str } from "effect"
import type * as Pg from "pg"
import {
	asSuperuser,
	begin,
	client,
	copied,
	grizzle,
	node,
	printedJson,
	query,
	readRole
} from "#test/pg/cli/cli.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"

/**
 * The CPU one template build of the update-txtime installation may take: generate, draft, and apply its migration.
 *
 * @limitKind provisional
 * @owner the update-txtime test (test/pg/cli/update-txtime.test.ts)
 * @unit milliseconds of CPU
 * @scope one template build of root Stamps's installation on one member
 * @guards a build that hangs holds a worker without bound
 */
const installationBudgetMillis = 60_000

const CREATE_ROLE = regex('^CREATE ROLE "([^"]+)"')
const SQL_FILE = regex("^\\d+\\.sql$")

const sha256Hex = (text: string): string =>
	Buffer.from(sha256(Buffer.from(text, "utf8"))).toString("hex")

const root = "Stamps"

const programNames = [
	"insertBoth",
	"updateBoth",
	"patchBoth",
	"touchBoth",
	"insertTsOnly",
	"updateTsOnly"
] as const

type ProgramName = (typeof programNames)[number]

/** Makes `CREATE ROLE` idempotent, so a role standing on the cluster never fails a template's build. */
const installable = (sql: string): string =>
	Arr.join(
		Arr.map(Str.split(sql, "\n"), (line) => {
			const role = CREATE_ROLE.exec(line)?.[1]
			return role === undefined
				? line
				: `DO $role$ BEGIN IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${role}') THEN ${line} END IF; END $role$;`
		}),
		"\n"
	)

/** Prints each program's installed SQL call statement from the generated module. */
const programPrinter = Arr.join(
	[
		`import * as T from "./stamps.schema.g.js"`,
		`console.log(JSON.stringify(Object.fromEntries(process.argv.slice(1).map((n) => [n, T[n].calls.writer.statement.text]))))`
	],
	"\n"
)

const installation = Template.database({
	declaredIn: import.meta,
	name: "update-txtime",
	content:
		"the update-txtime installation (test/fixtures/update-txtime) and its programs' call statements",
	from: Template.cluster,
	budget: installationBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.scoped(
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem
				const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-update-txtime-" })
				const fixture = `${repoRoot}/test/fixtures/update-txtime`
				yield* copied(`${fixture}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
				yield* copied(`${fixture}/stamps.schema.ts`, `${dir}/stamps.schema.ts`)
				yield* fs.symlink(`${repoRoot}/node_modules`, `${dir}/node_modules`)
				const run = (argv: ReadonlyArray<string>) =>
					grizzle(repoRoot, dir, argv, target.member, target.name, asSuperuser)
				const generated = yield* run(["generate", "grizzle.config.ts"])
				assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
				const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
				assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)
				const folder = `${dir}/migrations/${root}/1_init`
				const files = Arr.sort(
					Arr.filter(yield* fs.readDirectory(folder), (f) => SQL_FILE.test(f)),
					Str.Order
				)
				const pg = yield* client(target.member, target.name)
				for (const file of files) {
					const sql = yield* fs.readFileString(`${folder}/${file}`)
					yield* Effect.promise(() => pg.query(installable(sql)))
				}
				const printed = yield* node(
					dir,
					programPrinter,
					programNames,
					target.member,
					target.name,
					asSuperuser
				)
				assert.equal(printed.status, 0, `programPrinter: ${Arr.join(printed.lines, "; ")}`)
				const map = printedJson(printed)
				yield* query(
					pg,
					"CREATE TABLE public.program (name text PRIMARY KEY, statement text NOT NULL)"
				)
				for (const name of programNames) {
					const stmt = memberAt(map, name).pipe(
						Option.filter((v): v is string => typeof v === "string"),
						Option.getOrElse(() => assert.fail(`program ${name} statement`))
					)
					yield* query(
						pg,
						`INSERT INTO public.program (name, statement) VALUES ('${name}', '${Str.replaceAll("'", "''")(stmt)}')`
					)
				}
			}).pipe(Effect.orDie)
		)
})

const programsOf = (pg: Pg.Client) =>
	Effect.map(query(pg, "SELECT name, statement FROM public.program"), (lines) => {
		const out: Record<string, string> = {}
		for (const line of lines) {
			const idx = Str.indexOf("|")(line)
			if (Option.isSome(idx)) {
				out[Str.slice(0, idx.value)(line)] = Str.slice(idx.value + 1)(line)
			}
		}
		return {
			insertBoth: defined(out["insertBoth"], "insertBoth"),
			updateBoth: defined(out["updateBoth"], "updateBoth"),
			patchBoth: defined(out["patchBoth"], "patchBoth"),
			touchBoth: defined(out["touchBoth"], "touchBoth"),
			insertTsOnly: defined(out["insertTsOnly"], "insertTsOnly"),
			updateTsOnly: defined(out["updateTsOnly"], "updateTsOnly")
		} satisfies Record<ProgramName, string>
	})

/** Starts a new transaction whose `transaction_timestamp()` is strictly past `afterMicros`. */
const beginTx = (
	pg: Pg.Client,
	role: string,
	afterMicros: bigint
): Effect.Effect<{ readonly at: string; readonly micros: bigint }> =>
	Effect.gen(function* () {
		yield* begin(pg, role)
		const [line] = yield* query(
			pg,
			"SELECT pg_catalog.transaction_timestamp()::text, (floor(extract(epoch FROM pg_catalog.transaction_timestamp()) * 1000000))::int8"
		)
		const parts = Str.split(defined(line, "tx timestamp"), "|")
		const at = defined(parts[0], "tx at")
		const micros = BigInt(defined(parts[1], "tx micros"))
		if (micros > afterMicros) {
			return { at, micros }
		}
		yield* query(pg, "ROLLBACK")
		return yield* beginTx(pg, role, afterMicros)
	})

const execWrite = (pg: Pg.Client, statement: string, rowsLiteral: string) =>
	Effect.promise(() => pg.query(statement, [rowsLiteral])).pipe(Effect.asVoid)

interface BothRow {
	readonly k: bigint
	readonly note: string
	readonly tag: string
	readonly at: string
	readonly micros: bigint
	readonly refinedMicros: bigint
	readonly digest: string
}

const readBoth = (pg: Pg.Client): Effect.Effect<ReadonlyArray<BothRow>> =>
	Effect.map(
		query(
			pg,
			`SELECT k, note, tag, at::text, micros, "refinedMicros", encode(digest, 'hex') FROM "${root}"."StampBoth" ORDER BY k`
		),
		(lines) =>
			Arr.map(lines, (line) => {
				const p = Str.split(line, "|")
				return {
					k: BigInt(defined(p[0], "k")),
					note: defined(p[1], "note"),
					tag: defined(p[2], "tag"),
					at: defined(p[3], "at"),
					micros: BigInt(defined(p[4], "micros")),
					refinedMicros: BigInt(defined(p[5], "refinedMicros")),
					digest: defined(p[6], "digest")
				}
			})
	)

interface TsOnlyRow {
	readonly k: bigint
	readonly note: string
	readonly at: string
}

const readTsOnly = (pg: Pg.Client): Effect.Effect<ReadonlyArray<TsOnlyRow>> =>
	Effect.map(
		query(pg, `SELECT k, note, at::text FROM "${root}"."StampTsOnly" ORDER BY k`),
		(lines) =>
			Arr.map(lines, (line) => {
				const p = Str.split(line, "|")
				return {
					k: BigInt(defined(p[0], "k")),
					note: defined(p[1], "note"),
					at: defined(p[2], "at")
				}
			})
	)

const updateModes = [
	"tsOnly",
	"bothFull",
	"bothPartial",
	"bothKeyOnly",
	"batchAndUntouched"
] as const
type UpdateMode = (typeof updateModes)[number]

/** `u.update` restamps both `timestamp` and `int8`/refined `g.transactionTime` columns to the updating transaction's time. */
export const anUpdateRestampsTimestampAndInt8TransactionTimes = property.exhaust(
	finite<UpdateMode>((source) => source.draw(element(updateModes))),
	{
		needs: { db: Database.fresh(installation) },
		situations: [...updateModes] satisfies ReadonlyArray<Reached<UpdateMode>>,
		check:
			({ db }, c: Case<UpdateMode>) =>
			(mode) =>
				Effect.scoped(
					Effect.gen(function* () {
						c.note(mode)
						const clone = yield* db
						const pg = yield* client(clone.member, clone.name)
						const programs = yield* programsOf(pg)
						const role = yield* readRole(pg, root)

						if (mode === "tsOnly") {
							const t1 = yield* beginTx(pg, role, 0n)
							yield* execWrite(pg, programs.insertTsOnly, '{"(1,alpha)","(2,beta)"}')
							yield* query(pg, "COMMIT")
							const before = yield* readTsOnly(pg)
							assert.deepEqual(
								before,
								[
									{ k: 1n, note: "alpha", at: t1.at },
									{ k: 2n, note: "beta", at: t1.at }
								],
								"insert stamps both rows with t1"
							)

							const t2 = yield* beginTx(pg, role, t1.micros)
							yield* execWrite(pg, programs.updateTsOnly, '{"(1,gamma)"}')
							yield* query(pg, "COMMIT")
							const after = yield* readTsOnly(pg)
							assert.deepEqual(
								after,
								[
									{ k: 1n, note: "gamma", at: t2.at },
									{ k: 2n, note: "beta", at: t1.at }
								],
								"u.update advances timestamp transactionTime to t2 and leaves untouched row at t1"
							)
							assert.notEqual(t2.at, t1.at, "t2 strictly advances past t1")
							return
						}

						const t1 = yield* beginTx(pg, role, 0n)
						yield* execWrite(
							pg,
							programs.insertBoth,
							'{"(1,alpha,t1)","(2,beta,t2)","(3,delta,t3)"}'
						)
						yield* query(pg, "COMMIT")
						const before = yield* readBoth(pg)
						assert.deepEqual(
							before,
							[
								{
									k: 1n,
									note: "alpha",
									tag: "t1",
									at: t1.at,
									micros: t1.micros,
									refinedMicros: t1.micros,
									digest: sha256Hex("alpha")
								},
								{
									k: 2n,
									note: "beta",
									tag: "t2",
									at: t1.at,
									micros: t1.micros,
									refinedMicros: t1.micros,
									digest: sha256Hex("beta")
								},
								{
									k: 3n,
									note: "delta",
									tag: "t3",
									at: t1.at,
									micros: t1.micros,
									refinedMicros: t1.micros,
									digest: sha256Hex("delta")
								}
							],
							"insert stamps timestamp, int8, and refined int8 transaction times with t1"
						)

						const t2 = yield* beginTx(pg, role, t1.micros)
						if (mode === "bothFull") {
							yield* execWrite(pg, programs.updateBoth, '{"(1,omega,newtag)"}')
						} else if (mode === "bothPartial") {
							yield* execWrite(pg, programs.patchBoth, '{"(1,patched)"}')
						} else if (mode === "bothKeyOnly") {
							yield* execWrite(pg, programs.touchBoth, '{"(1)"}')
						} else {
							yield* execWrite(pg, programs.updateBoth, '{"(1,first,b1)","(3,third,b3)"}')
						}
						yield* query(pg, "COMMIT")
						assert.ok(t2.micros > t1.micros, "t2 strictly greater than t1")

						const after = yield* readBoth(pg)
						const expectedRow1: BothRow =
							mode === "bothFull"
								? {
										k: 1n,
										note: "omega",
										tag: "newtag",
										at: t2.at,
										micros: t2.micros,
										refinedMicros: t2.micros,
										digest: sha256Hex("omega")
									}
								: mode === "bothPartial"
									? {
											k: 1n,
											note: "patched",
											tag: "t1",
											at: t2.at,
											micros: t2.micros,
											refinedMicros: t2.micros,
											digest: sha256Hex("patched")
										}
									: mode === "bothKeyOnly"
										? {
												k: 1n,
												note: "alpha",
												tag: "t1",
												at: t2.at,
												micros: t2.micros,
												refinedMicros: t2.micros,
												digest: sha256Hex("alpha")
											}
										: {
												k: 1n,
												note: "first",
												tag: "b1",
												at: t2.at,
												micros: t2.micros,
												refinedMicros: t2.micros,
												digest: sha256Hex("first")
											}
						const expectedRow3: BothRow =
							mode === "batchAndUntouched"
								? {
										k: 3n,
										note: "third",
										tag: "b3",
										at: t2.at,
										micros: t2.micros,
										refinedMicros: t2.micros,
										digest: sha256Hex("third")
									}
								: {
										k: 3n,
										note: "delta",
										tag: "t3",
										at: t1.at,
										micros: t1.micros,
										refinedMicros: t1.micros,
										digest: sha256Hex("delta")
									}
						assert.deepEqual(
							after,
							[expectedRow1, defined(before[1], "untouched row 2"), expectedRow3],
							"u.update restamps timestamp, int8, and refined int8 transaction times to t2 and leaves untouched rows at t1"
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "u.update restamps timestamp, int8, and refined int8 g.transactionTime columns to transaction_timestamp()"
		},
		box: "update mode: tsOnly | bothFull | bothPartial | bothKeyOnly | batchAndUntouched across two committed PG19 transactions",
		kept: [],
		kills: []
	}
)

/**
 * Small relation size for B-tree depth comparison: several leaf pages beneath a root.
 *
 * @limitKind derived
 * @owner the update-txtime bound test (test/pg/cli/update-txtime.test.ts)
 * @unit stored rows
 * @scope StampBoth before the second bulk load
 * @derivation an int8 B-tree leaf holds ~400 tuples, so 2,000 rows span ~5 leaves (height 2)
 */
const few = 2_000

/**
 * Large relation size for B-tree depth comparison: strictly deeper B-tree than `few`.
 *
 * @limitKind derived
 * @owner the update-txtime bound test (test/pg/cli/update-txtime.test.ts)
 * @unit stored rows
 * @scope StampBoth after the second bulk load
 * @derivation 200,000 int8 keys span ~500 leaves (height 3), one level deeper than `few`
 */
const many = 200_000

/**
 * Maximum B-tree descents per updated row: PK index probe plus non-HOT index insert if the new tuple leaves its page.
 *
 * @limitKind derived
 * @owner the update-txtime bound test (test/pg/cli/update-txtime.test.ts)
 * @unit B-tree descents per updated row
 * @scope one keyed UPDATE probing the primary key index
 * @derivation 1 descent to probe the primary key + at most 1 descent to insert the new index entry
 */
const descentsPerRow = 2

const pagesOf = (text: string): number => {
	const plan = parseJson(text).pipe(
		Option.flatMap((doc) => Arr.head(itemsOf(doc))),
		Option.flatMap((top) => memberAt(top, "Plan")),
		Option.getOrElse(() => assert.fail(`no plan: ${text}`))
	)
	const blocks = (key: string): number =>
		memberAt(plan, key).pipe(
			Option.flatMapNullishOr(safeInteger),
			Option.getOrElse(() => assert.fail(`the plan states no ${key}`))
		)
	return blocks("Shared Hit Blocks") + blocks("Shared Read Blocks")
}

const countersOf = (c: Pg.Client) =>
	Effect.map(
		query(
			c,
			`SELECT seq_scan, idx_scan, n_tup_upd FROM pg_catalog.pg_stat_xact_user_tables WHERE relid = '"${root}"."StampBoth"'::regclass`
		),
		(found) =>
			Arr.map(Str.split(defined(found[0], "the relation's counters"), "|"), (cell) => Number(cell))
	)

const batchCounts = [1, 5] as const
type BatchCount = (typeof batchCounts)[number]

/** Updating `k` rows with `g.transactionTime` uses 0 sequential scans, 1 PK index scan, and O(k log n) buffer growth. */
export const anUpdateWithTransactionTimeProbesItsKeyOncePerRow = property.exhaust(
	finite<BatchCount>((source) => source.draw(element(batchCounts))),
	{
		needs: { db: Database.fresh(installation) },
		situations: [],
		check:
			({ db }) =>
			(kRows) =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const pg = yield* client(clone.member, clone.name)
						const programs = yield* programsOf(pg)
						const role = yield* readRole(pg, root)
						yield* query(pg, "CREATE EXTENSION IF NOT EXISTS pageinspect")
						const [inspect] = yield* query(
							pg,
							"SELECT quote_ident(extnamespace::regnamespace::text) FROM pg_extension WHERE extname = 'pageinspect'"
						)
						yield* query(pg, `PREPARE upd AS ${programs.updateBoth}`)
						const rowsArg = (base: number): string =>
							`{${Arr.join(
								Array.from(
									{ length: kRows },
									(_, i) => `"(${String(base + i)},note_${String(i)},tag)"`
								),
								","
							)}}`
						const measureOne = (arg: string) =>
							Effect.gen(function* () {
								yield* query(pg, "BEGIN")
								const before = yield* countersOf(pg)
								yield* query(pg, `SET LOCAL ROLE "${role}"`)
								yield* query(pg, "SELECT set_config('grizzle_r.claims', '{}', true)")
								const [plan] = yield* query(
									pg,
									`EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, FORMAT JSON) EXECUTE upd('${arg}')`
								)
								yield* query(pg, "RESET ROLE")
								const after = yield* countersOf(pg)
								yield* query(pg, "COMMIT")
								const grown = (i: number): number => (after[i] ?? 0) - (before[i] ?? 0)
								return {
									pages: pagesOf(defined(plan, "update plan")),
									seqScans: grown(0),
									idxScans: grown(1),
									updated: grown(2)
								}
							})
						const measureAt = (from: number, to: number) =>
							Effect.gen(function* () {
								yield* query(
									pg,
									`INSERT INTO "${root}"."StampBoth" (at, k, micros, note, "refinedMicros", tag) SELECT pg_catalog.now(), g, 1, 'stored', 1, 't' FROM generate_series(${String(from)}, ${String(to)}) g`
								)
								yield* query(pg, `VACUUM (ANALYZE) "${root}"."StampBoth"`)
								yield* measureOne(rowsArg(to - 2 * kRows))
								const cost = yield* measureOne(rowsArg(to - kRows))
								const [depth] = yield* query(
									pg,
									`SELECT (${inspect ?? ""}.bt_metap((SELECT indexrelid::regclass::text FROM pg_catalog.pg_index WHERE indrelid = '"${root}"."StampBoth"'::regclass AND indisprimary))).level`
								)
								return { cost, depth: Number(depth) }
							})
						const onFew = yield* measureAt(1, few)
						const onMany = yield* measureAt(few + 1, many)
						for (const [stored, { cost }] of [
							[few, onFew],
							[many, onMany]
						] as const) {
							assert.deepEqual(
								{ seqScans: cost.seqScans, idxScans: cost.idxScans, updated: cost.updated },
								{ seqScans: 0, idxScans: kRows, updated: kRows },
								`on ${String(stored)} rows, updating ${String(kRows)} rows runs 0 Seq Scans, ${String(kRows)} PK Index Scan probes, and updates ${String(kRows)} tuples`
							)
						}
						assert.ok(
							onMany.depth > onFew.depth,
							`B-tree is deeper at ${String(many)} (${String(onMany.depth)}) than ${String(few)} (${String(onFew.depth)})`
						)
						assert.ok(
							onMany.cost.pages - onFew.cost.pages <=
								kRows * descentsPerRow * (onMany.depth - onFew.depth),
							`pages grew within O(k log n): ${String(onFew.cost.pages)} at depth ${String(onFew.depth)} -> ${String(onMany.cost.pages)} at depth ${String(onMany.depth)} for k=${String(kRows)}`
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "O(k log n): 1 statement, 0 Seq Scans, 1 PK index scan probing once per updated row"
		},
		box: "k = 1 or 5 updated rows on 2,000 and 200,000 stored rows",
		kept: [],
		kills: []
	}
)
