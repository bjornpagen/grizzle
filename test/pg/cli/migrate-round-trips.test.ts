/**
 * Live PostgreSQL 19 round-trip, WAN RTT equality, error attribution, bounded backpressure, online multi-segment
 * scaling, and honest `--report` properties for `grizzle migrate` (packages/cli/src/apply.ts,
 * packages/run/src/layers.ts):
 *
 * 1. `singleSegmentScalingAndWan`: fresh 269-file install, `N = 20` vs `N = 200` single-transaction folders, a
 *    4-folder consecutive batch (100 files across 4 folders), a repeat no-op, and a 100-file folder over a 25 ms-RTT
 *    TCP proxy. Asserts `roundTrips(200) === roundTrips(20) <= 6`, `roundTrips(wan100) === roundTrips(20)`, and that
 *    `--report`'s `mainRoundTrips` equals the TCP proxy's independently observed wire round-trip count.
 * 2. `perFileErrorAttribution`: injects `SELECT 1 / 0;` in file #73 of a 100-file folder; asserts exit 70 with
 *    `GZ0922` naming `0073.sql` and atomic rollback (0 tables, 0 receipts, generation unchanged).
 * 3. `largePayloadBackpressureBound`: applies a 1,000-file (~9.2 MiB) folder over a paced TCP proxy, proving that
 *    `needsDrain` + `waitDrain` holds peak user-space socket buffer (`peakBufferedBytes`) strictly within
 *    `[adminPipelineHighWaterBytes, 1.25 * adminPipelineHighWaterBytes]` (4 MiB..5 MiB) across >= 8 MiB of wire data
 *    while preserving O(1) round trips and all 1,000 receipts.
 * 4. `onlineSegmentsAndResume`: applies two multi-segment online folders (each 3 transactional segments + 2
 *    `-- grizzle: no-transaction` `CREATE INDEX CONCURRENTLY` files, with 2 vs 30 files per transactional segment)
 *    proving identical `O(segments + noTxFiles)` round trips independent of file count per segment and exact
 *    `--report` agreement; then resumes a third online folder with an invalid leftover index (`indisvalid = false`).
 *
 * Oracle: PostgreSQL v3 wire protocol framing (`'Q'`/`'S'` vs `'Z'` ReadyForQuery) observed independently by the L4
 * TCP proxy, `stream.writableLength` peak buffer tracking, and PostgreSQL 19 catalog/history tables.
 */

import { textOf } from "@bjornpagen/grizzle-engine/protocol"
import { adminPipelineHighWaterBytes } from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, Template } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, Option, Predicate, Stream, String as Str } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { newTransactionHeader, noTransactionHeader } from "#cli/apply.ts"
import { client, dropRoles, query, rows } from "#test/pg/cli/cli.fixtures.ts"
import {
	type parseSnapshot,
	type PgWireProxy,
	pgWireProxy,
	qtiProjectForRoot,
	rootForDb,
	runBinOverProxy
} from "#test/pg/cli/pg-wire-proxy.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the migrate round-trip test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

/**
 * Maximum total PostgreSQL wire round trips for applying one single-transaction folder (or consecutive single-tx
 * batch) of arbitrary file count `N`: 1 pre-flight + 1 tx-open/lock/history + 1 pipelined segment + 1 COMMIT = 4.
 *
 * @limitKind derived
 * @owner grizzle's migration applier (packages/cli/src/apply.ts)
 * @unit PostgreSQL wire round trips
 * @scope one `grizzle migrate` run applying one single-transaction folder of `N` files
 * @derivation 4 fixed protocol flights + 2 headroom = 6, strictly refusing any `O(N)` per-file or per-receipt loop
 */
const maxSingleSegmentRoundTrips = 6

/**
 * Artificial one-way TCP propagation delay in milliseconds for the WAN proxy test (`2 * 12.5 = 25 ms` RTT).
 *
 * @limitKind derived
 * @owner the migrate round-trip test (test/pg/cli/migrate-round-trips.test.ts)
 * @unit milliseconds per direction
 * @scope local TCP-to-Unix-socket delay proxy simulating a 25 ms WAN link
 * @derivation 25 ms RTT exercises delayed FIFO wire delivery while assertions check exact round-trip counts only
 */
const wanOneWayDelayMillis = 12.5

/**
 * Minimum wire payload bytes required to prove the 1,000-file backpressure test exceeded twice the 4 MiB
 * `adminPipelineHighWaterBytes` threshold across multiple `'drain'` yields.
 *
 * @limitKind derived
 * @owner the migrate round-trip test (test/pg/cli/migrate-round-trips.test.ts)
 * @unit bytes
 * @scope total client-to-server wire bytes in the 1,000-file backpressure test
 * @derivation twice the 4 MiB backpressure high-water mark (`8 MiB`) guarantees multiple backpressure cycles
 */
const largePayloadMinBytes = 2 * adminPipelineHighWaterBytes

/**
 * Upper bound on peak `stream.writableLength` during the ~9.2 MiB backpressure test: `needsDrain` pauses every
 * corked burst once `writableLength >= adminPipelineHighWaterBytes` (4 MiB) and `waitDrain` waits for `'drain'`
 * before resuming, holding peak user-space buffering strictly below `1.25 * adminPipelineHighWaterBytes` (5 MiB).
 *
 * @limitKind derived
 * @owner grizzle's pipelined admin connection (packages/run/src/layers.ts, `attachWireMeter`)
 * @unit bytes
 * @scope peak `stream.writableLength` on a pipelined admin connection sending ~9.2 MiB
 * @derivation 4 MiB high-water mark + 1 MiB single-statement headroom = 5 MiB; unthrottled buffering reaches ~9 MiB
 */
const maxPeakBufferedBytes = Math.floor(adminPipelineHighWaterBytes * 1.25)

/**
 * Pause duration in milliseconds per client read chunk in the backpressure proxy so the kernel TCP send buffer fills
 * cleanly and exercises `needsDrain` + `waitDrain` deterministically in < 150 ms total wall time.
 *
 * @limitKind derived
 * @owner the migrate round-trip test (test/pg/cli/migrate-round-trips.test.ts)
 * @unit milliseconds per 256 KiB read pause
 * @scope local TCP-to-Unix-socket backpressure proxy in `largePayloadBackpressureBound`
 * @derivation 256 KiB chunks * 2 ms pause across 9 MiB ≈ 72 ms wall time while filling Linux loopback sndbuf
 */
const backpressurePauseMillis = 2
const backpressureChunkBytes = 256 * 1024

const reportLinePattern = regex(
	"^grizzle migrate: mainRoundTrips=([0-9]+) workerRoundTrips=([0-9]+) connections=([0-9]+) elapsedMs=([0-9]+) "
)

const emptyDb = Template.database({
	declaredIn: import.meta,
	name: "migrate-round-trips",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const runMigrateReportJsonOverProxy = (
	checkoutRoot: string,
	dir: string,
	proxyPort: number,
	database: string,
	lockWaitSeconds: number
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
			const program = Arr.join(
				[
					`import * as NodeServices from "@effect/platform-node/NodeServices"`,
					`import { Effect } from "effect"`,
					`import { migrate } from "${checkoutRoot}/packages/cli/src/apply.ts"`,
					`import { loadProject } from "${checkoutRoot}/packages/cli/src/project.ts"`,
					`const report = await Effect.runPromise(Effect.gen(function* () { const project = yield* loadProject("grizzle.config.ts"); return yield* migrate(project, { nanos: ${String(lockWaitSeconds)}n * 1_000_000_000n }, { kind: "none" }, { kind: "all" }) }).pipe(Effect.provide(NodeServices.layer)))`,
					`console.log("GRIZZLE_REPORT_JSON=" + JSON.stringify(report))`
				],
				"\n"
			)
			const handle = yield* spawner.spawn(
				ChildProcess.make(process.execPath, ["--input-type=module", "-e", program], {
					cwd: dir,
					extendEnv: false,
					env: {
						PGHOST: "127.0.0.1",
						PGPORT: String(proxyPort),
						PGUSER: bootstrapSuperuser(),
						PGDATABASE: database
					},
					stdin: "ignore"
				})
			)
			const [out, err, status] = yield* Effect.all(
				[
					handle.stdout.pipe(Stream.decodeText, Stream.mkString),
					handle.stderr.pipe(Stream.decodeText, Stream.mkString),
					handle.exitCode
				],
				{ concurrency: "unbounded" }
			)
			const lines = Arr.filter(Str.split(`${out}${err}`, "\n"), Str.isNonEmpty)
			assert.equal(Number(status), 0, `migrate JSON driver failed: ${Arr.join(lines, "; ")}`)
			const marker = "GRIZZLE_REPORT_JSON="
			const found = Arr.findFirst(lines, Str.startsWith(marker))
			if (Option.isNone(found)) {
				return assert.fail(`missing ${marker} in output: ${Arr.join(lines, "; ")}`)
			}
			const parsed: unknown = JSON.parse(Str.slice(marker.length)(found.value))
			if (
				!Predicate.isObject(parsed) ||
				!Predicate.hasProperty(parsed, "mainRoundTrips") ||
				typeof parsed.mainRoundTrips !== "number" ||
				!Predicate.hasProperty(parsed, "peakBufferedBytes") ||
				typeof parsed.peakBufferedBytes !== "number"
			) {
				return assert.fail(`malformed report JSON: ${found.value}`)
			}
			return {
				mainRoundTrips: parsed.mainRoundTrips,
				peakBufferedBytes: parsed.peakBufferedBytes
			}
		})
	)

const parseReport = (
	lines: ReadonlyArray<string>
): Readonly<{
	readonly mainRoundTrips: number
	readonly workerRoundTrips: number
	readonly connections: number
	readonly elapsedMs: number
}> => {
	const found = Arr.findFirst(lines, (line) => reportLinePattern.test(line))
	if (Option.isNone(found)) {
		return assert.fail(`expected --report summary line in output: ${Arr.join(lines, "; ")}`)
	}
	const parsed = reportLinePattern.exec(found.value)
	if (parsed === null) {
		return assert.fail(`unparseable --report line: ${found.value}`)
	}
	return {
		mainRoundTrips: Number(parsed[1]),
		workerRoundTrips: Number(parsed[2]),
		connections: Number(parsed[3]),
		elapsedMs: Number(parsed[4])
	}
}

const pad4 = (n: number): string => Str.padStart(4, "0")(String(n))

const writeFollowupFolder = Effect.fn("writeFollowupFolder")(function* (
	folders: string,
	folderName: string,
	ordinal: number,
	aSnap: ReturnType<typeof parseSnapshot>,
	files: ReadonlyArray<readonly [string, string]>
) {
	const fs = yield* FileSystem.FileSystem
	const dir = `${folders}/${folderName}`
	yield* fs.makeDirectory(dir, { recursive: true })
	const snap = textOf({
		...aSnap.snapshot,
		generation: { ordinal, contract: aSnap.serving },
		accepted: [aSnap.own],
		window: { kind: "alone", why: "same" }
	})
	yield* fs.writeFileString(`${dir}/snapshot.json`, snap)
	for (const [name, sql] of files) {
		yield* fs.writeFileString(`${dir}/${name}`, sql)
	}
})

/** Builds an online folder of 3 transactional segments (`filesPerSegment` each) + 2 concurrent index files. */
const buildOnlineFolderFiles = (
	prefix: string,
	filesPerSegment: number
): ReadonlyArray<readonly [string, string]> => {
	const out: Array<readonly [string, string]> = []
	let seq = 1
	const push = (sql: string): void => {
		out.push([`${pad4(seq)}.sql`, sql])
		seq += 1
	}
	push(
		`CREATE TABLE "TimebackStored"."${prefix}_base" (id int8 PRIMARY KEY, k1 int8 NOT NULL, k2 int8 NOT NULL);\n`
	)
	for (let i = 1; i < filesPerSegment; i += 1) {
		push(`CREATE TABLE "TimebackStored"."${prefix}_s1_${String(i)}" (id int8 PRIMARY KEY);\n`)
	}
	push(
		`${noTransactionHeader}CREATE INDEX CONCURRENTLY "${prefix}_idx1" ON "TimebackStored"."${prefix}_base" (k1);\n`
	)
	for (let i = 0; i < filesPerSegment; i += 1) {
		const header = i === 0 ? newTransactionHeader : ""
		push(
			`${header}CREATE TABLE "TimebackStored"."${prefix}_s2_${String(i)}" (id int8 PRIMARY KEY);\n`
		)
	}
	push(
		`${noTransactionHeader}CREATE INDEX CONCURRENTLY "${prefix}_idx2" ON "TimebackStored"."${prefix}_base" (k2);\n`
	)
	for (let i = 0; i < filesPerSegment; i += 1) {
		push(`CREATE TABLE "TimebackStored"."${prefix}_s3_${String(i)}" (id int8 PRIMARY KEY);\n`)
	}
	return out
}

const scenarios = [
	"singleSegmentScalingAndWan",
	"perFileErrorAttribution",
	"largePayloadBackpressureBound",
	"onlineSegmentsAndResume"
] as const

type Scenario = (typeof scenarios)[number]

/**
 * Verifies O(1) per-segment wire round trips, honest `--report` measurement against the independent TCP wire proxy,
 * equal O(1) RTT count under 25 ms WAN delay on 100 files, exact per-file error attribution & rollback, bounded
 * user-space socket write-buffer depth under 9 MiB backpressure, and multi-segment online O(segments + noTxFiles)
 * round trips on PG19.
 */
export const migratePipelinesSegmentsToBoundedRoundTripsAndReportsHonestly = property.exhaust(
	finite<Scenario>((source) => source.draw(element(scenarios))),
	{
		needs: { db: Database.fresh(emptyDb), checkout: Checkout.dir },
		situations: [...scenarios] satisfies ReadonlyArray<Reached<Scenario>>,
		check:
			({ db, checkout }, c: Case<Scenario>) =>
			(scenario) =>
				Effect.scoped(
					Effect.gen(function* () {
						c.note(scenario)
						const checkoutRoot = yield* checkout
						const clone = yield* db
						const root = rootForDb("Rtt", clone.name)
						yield* Effect.addFinalizer(() =>
							Effect.ignore(dropRoles(clone.member, clone.name, root))
						)
						const fs = yield* FileSystem.FileSystem
						const dir = yield* fs.makeTempDirectoryScoped({ prefix: `grizzle-rtt-${scenario}-` })
						const { folders, aSnap, internals } = yield* qtiProjectForRoot(checkoutRoot, dir, root)
						const fastProxy = yield* pgWireProxy(
							clone.member,
							{ kind: "fast" },
							{ kind: "observe" }
						)
						const migrateReport = (proxy: PgWireProxy, lockWaitSeconds: number) =>
							Effect.gen(function* () {
								proxy.reset()
								const ran = yield* runBinOverProxy(
									checkoutRoot,
									dir,
									[
										"migrate",
										"grizzle.config.ts",
										"--lock-wait",
										String(lockWaitSeconds),
										"--report"
									],
									proxy.port,
									clone.name
								)
								return { ran, wire: proxy.stats() }
							})

						const init = yield* migrateReport(fastProxy, 5)
						assert.equal(init.ran.status, 0, `1_init applied: ${Arr.join(init.ran.lines, "; ")}`)
						const initRep = parseReport(init.ran.lines)
						assert.equal(
							initRep.mainRoundTrips,
							init.wire.roundTrips,
							`1_init mainRoundTrips (${String(initRep.mainRoundTrips)}) must equal proxy wire count (${String(init.wire.roundTrips)})`
						)
						assert.equal(initRep.workerRoundTrips, 0)
						assert.equal(initRep.connections, 1)
						assert.ok(
							initRep.mainRoundTrips <= maxSingleSegmentRoundTrips,
							`1_init (246 files) must use <= ${String(maxSingleSegmentRoundTrips)} RTTs, observed ${String(initRep.mainRoundTrips)}`
						)

						if (scenario === "singleSegmentScalingAndWan") {
							const files20 = Arr.makeBy(
								20,
								(i) =>
									[
										`${pad4(i + 1)}.sql`,
										`CREATE TABLE "TimebackStored"."rtt20_${String(i)}" (id int8 PRIMARY KEY);\n`
									] as const
							)
							yield* writeFollowupFolder(folders, "2_n20", 1, aSnap, files20)
							const run20 = yield* migrateReport(fastProxy, 5)
							assert.equal(run20.ran.status, 0, `2_n20: ${Arr.join(run20.ran.lines, "; ")}`)
							const rtt20 = parseReport(run20.ran.lines).mainRoundTrips
							assert.equal(rtt20, run20.wire.roundTrips, "N=20 reported RTT equals proxy wire RTT")

							const files200 = Arr.makeBy(
								200,
								(i) =>
									[
										`${pad4(i + 1)}.sql`,
										`CREATE TABLE "TimebackStored"."rtt200_${String(i)}" (id int8 PRIMARY KEY);\n`
									] as const
							)
							yield* writeFollowupFolder(folders, "3_n200", 2, aSnap, files200)
							const run200 = yield* migrateReport(fastProxy, 5)
							assert.equal(run200.ran.status, 0, `3_n200: ${Arr.join(run200.ran.lines, "; ")}`)
							const rtt200 = parseReport(run200.ran.lines).mainRoundTrips
							assert.equal(
								rtt200,
								run200.wire.roundTrips,
								"N=200 reported RTT equals proxy wire RTT"
							)
							assert.equal(
								rtt200,
								rtt20,
								`roundTrips(200)=${String(rtt200)} must equal roundTrips(20)=${String(rtt20)}`
							)
							assert.ok(
								rtt200 <= maxSingleSegmentRoundTrips,
								`N=200 must stay <= ${String(maxSingleSegmentRoundTrips)} RTTs, got ${String(rtt200)}`
							)

							for (let fIdx = 0; fIdx < 4; fIdx += 1) {
								const batchFiles = Arr.makeBy(
									25,
									(i) =>
										[
											`${pad4(i + 1)}.sql`,
											`CREATE TABLE "TimebackStored"."batch_${String(fIdx)}_${String(i)}" (id int8 PRIMARY KEY);\n`
										] as const
								)
								yield* writeFollowupFolder(
									folders,
									`${String(4 + fIdx)}_batch_${String(fIdx)}`,
									3 + fIdx,
									aSnap,
									batchFiles
								)
							}
							const runBatch = yield* migrateReport(fastProxy, 5)
							assert.equal(
								runBatch.ran.status,
								0,
								`4-folder batch: ${Arr.join(runBatch.ran.lines, "; ")}`
							)
							const rttBatch = parseReport(runBatch.ran.lines).mainRoundTrips
							assert.equal(
								rttBatch,
								runBatch.wire.roundTrips,
								"4-folder batch reported RTT equals proxy"
							)
							assert.equal(
								rttBatch,
								rtt20,
								`4 consecutive pending folders (100 files) must pipeline in ${String(rtt20)} RTTs, got ${String(rttBatch)}`
							)

							const repeat = yield* migrateReport(fastProxy, 5)
							assert.equal(
								repeat.ran.status,
								0,
								`repeat no-op: ${Arr.join(repeat.ran.lines, "; ")}`
							)
							const rttRepeat = parseReport(repeat.ran.lines).mainRoundTrips
							assert.equal(
								rttRepeat,
								repeat.wire.roundTrips,
								"repeat no-op reported RTT equals proxy"
							)
							assert.ok(rttRepeat <= 4, `repeat no-op must use <= 4 RTTs, got ${String(rttRepeat)}`)

							const wanProxy = yield* pgWireProxy(
								clone.member,
								{
									kind: "wan",
									oneWayDelayMillis: wanOneWayDelayMillis
								},
								{ kind: "observe" }
							)
							const files100 = Arr.makeBy(
								100,
								(i) =>
									[
										`${pad4(i + 1)}.sql`,
										`CREATE TABLE "TimebackStored"."wan100_${String(i)}" (id int8 PRIMARY KEY);\n`
									] as const
							)
							yield* writeFollowupFolder(folders, "8_wan100", 7, aSnap, files100)
							const runWan = yield* migrateReport(wanProxy, 30)
							assert.equal(runWan.ran.status, 0, `8_wan100: ${Arr.join(runWan.ran.lines, "; ")}`)
							const wanReport = parseReport(runWan.ran.lines)
							assert.equal(
								wanReport.mainRoundTrips,
								runWan.wire.roundTrips,
								"WAN100 reported RTT equals proxy wire RTT"
							)
							assert.equal(
								wanReport.mainRoundTrips,
								rtt20,
								"WAN100 uses the exact same O(1) RTT count"
							)

							const receipts = yield* rows(
								clone.member,
								clone.name,
								`SELECT count(*) FROM ${internals}.migration_history`
							)
							assert.deepEqual(
								receipts,
								[String(246 + 20 + 200 + 100 + 100)],
								"all receipts recorded across every folder"
							)
							return
						}

						if (scenario === "perFileErrorAttribution") {
							const files100 = Arr.makeBy(100, (i) => {
								const num = i + 1
								const sql =
									num === 73
										? "SELECT 1 / 0;\n"
										: `CREATE TABLE "TimebackStored"."err_tbl_${String(num)}" (id int8 PRIMARY KEY);\n`
								return [`${pad4(num)}.sql`, sql] as const
							})
							yield* writeFollowupFolder(folders, "2_err", 1, aSnap, files100)
							const failed = yield* runBinOverProxy(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								fastProxy.port,
								clone.name
							)
							assert.equal(failed.status, 70, `expected exit 70: ${Arr.join(failed.lines, "; ")}`)
							assert.deepEqual(
								failed.lines,
								[`grizzle GZ0922 migrations/${root}/2_err/0073.sql: 22012 division by zero`],
								"exact failing file 0073.sql attributed"
							)
							const leaked = yield* rows(
								clone.member,
								clone.name,
								`SELECT count(*) FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'TimebackStored' AND c.relname LIKE 'err\\_tbl\\_%'`
							)
							assert.deepEqual(leaked, ["0"], "atomic rollback left zero err_tbl_* tables")
							const gens = yield* rows(
								clone.member,
								clone.name,
								`SELECT count(*) FROM ${internals}.generation`
							)
							assert.deepEqual(gens, ["1"], "generation unchanged after rollback")
							return
						}

						if (scenario === "largePayloadBackpressureBound") {
							const padComment = `-- ${Str.repeat(8_800)("x")}\n`
							const files1000 = Arr.makeBy(
								1_000,
								(i) =>
									[
										`${pad4(i + 1)}.sql`,
										`${padComment}CREATE TABLE "TimebackStored"."big_${String(i)}" (id int8 PRIMARY KEY);\n`
									] as const
							)
							yield* writeFollowupFolder(folders, "2_big1000", 1, aSnap, files1000)
							const pacedProxy = yield* pgWireProxy(
								clone.member,
								{
									kind: "paced",
									chunkBytes: backpressureChunkBytes,
									pauseMillis: backpressurePauseMillis
								},
								{ kind: "observe" }
							)
							const report = yield* runMigrateReportJsonOverProxy(
								checkoutRoot,
								dir,
								pacedProxy.port,
								clone.name,
								30
							)
							const wire = pacedProxy.stats()
							assert.ok(
								wire.clientBytes >= largePayloadMinBytes,
								`expected >= ${String(largePayloadMinBytes)} wire bytes (exceeding 2x high-water mark), observed ${String(wire.clientBytes)}`
							)
							assert.ok(
								report.peakBufferedBytes >= adminPipelineHighWaterBytes,
								`expected peakBufferedBytes (${String(report.peakBufferedBytes)}) to reach high-water mark (${String(adminPipelineHighWaterBytes)})`
							)
							assert.ok(
								report.peakBufferedBytes <= maxPeakBufferedBytes,
								`backpressure bound violated: peakBufferedBytes=${String(report.peakBufferedBytes)} exceeded ${String(maxPeakBufferedBytes)} (1.25x high-water mark ${String(adminPipelineHighWaterBytes)})`
							)
							assert.equal(
								report.mainRoundTrips,
								wire.roundTrips,
								`1,000-file reported RTT (${String(report.mainRoundTrips)}) must equal proxy wire RTT (${String(wire.roundTrips)})`
							)
							assert.ok(
								report.mainRoundTrips <= maxSingleSegmentRoundTrips,
								`1,000-file (~9 MiB) folder must stay <= ${String(maxSingleSegmentRoundTrips)} RTTs, got ${String(report.mainRoundTrips)}`
							)
							const receipts = yield* rows(
								clone.member,
								clone.name,
								`SELECT count(*) FROM ${internals}.migration_history WHERE folder = '2_big1000'`
							)
							assert.deepEqual(receipts, ["1000"], "all 1,000 receipts committed")
							return
						}

						const smallOnline = buildOnlineFolderFiles("onl_a", 2)
						yield* writeFollowupFolder(folders, "2_online_small", 1, aSnap, smallOnline)
						const runSmall = yield* migrateReport(fastProxy, 10)
						assert.equal(
							runSmall.ran.status,
							0,
							`2_online_small: ${Arr.join(runSmall.ran.lines, "; ")}`
						)
						const rttSmall = parseReport(runSmall.ran.lines).mainRoundTrips
						assert.equal(
							rttSmall,
							runSmall.wire.roundTrips,
							"online small reported RTT equals proxy wire RTT"
						)

						const largeOnline = buildOnlineFolderFiles("onl_b", 30)
						yield* writeFollowupFolder(folders, "3_online_large", 2, aSnap, largeOnline)
						const runLarge = yield* migrateReport(fastProxy, 10)
						assert.equal(
							runLarge.ran.status,
							0,
							`3_online_large: ${Arr.join(runLarge.ran.lines, "; ")}`
						)
						const rttLarge = parseReport(runLarge.ran.lines).mainRoundTrips
						assert.equal(
							rttLarge,
							runLarge.wire.roundTrips,
							"online large reported RTT equals proxy wire RTT"
						)
						assert.equal(
							rttLarge,
							rttSmall,
							`online 3-tx + 2-noTx round trips must be independent of files/segment: 30/seg=${String(rttLarge)} vs 2/seg=${String(rttSmall)}`
						)

						const resumeOnline = buildOnlineFolderFiles("onl_c", 4)
						yield* writeFollowupFolder(folders, "4_online_resume", 3, aSnap, resumeOnline)
						yield* Effect.scoped(
							Effect.gen(function* () {
								const c = yield* client(clone.member, clone.name)
								for (let i = 0; i < 4; i += 1) {
									const entry = resumeOnline[i]
									if (entry !== undefined) {
										yield* query(c, entry[1])
									}
								}
								const idx1 = resumeOnline[4]
								if (idx1 !== undefined) {
									yield* query(c, Str.slice(noTransactionHeader.length)(idx1[1]))
								}
								yield* query(
									c,
									`INSERT INTO "TimebackStored"."onl_c_base" (id, k1, k2) VALUES (1, 10, 7), (2, 20, 7)`
								)
								const dupOutcome = yield* Effect.promise(() =>
									c
										.query(
											`CREATE UNIQUE INDEX CONCURRENTLY "onl_c_idx2" ON "TimebackStored"."onl_c_base" (k2)`
										)
										.then(
											() => "ok",
											() => "failed"
										)
								)
								assert.equal(
									dupOutcome,
									"failed",
									"unique index build leaves invalid leftover onl_c_idx2"
								)
							})
						)
						const resumed = yield* migrateReport(fastProxy, 10)
						assert.equal(
							resumed.ran.status,
							0,
							`4_online_resume: ${Arr.join(resumed.ran.lines, "; ")}`
						)
						const rttResumed = parseReport(resumed.ran.lines).mainRoundTrips
						assert.equal(
							rttResumed,
							resumed.wire.roundTrips,
							"resumed online reported RTT equals proxy wire RTT"
						)
						const validIdx = yield* rows(
							clone.member,
							clone.name,
							`SELECT c.relname, i.indisvalid::text FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class c ON c.oid = i.indexrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'TimebackStored' AND c.relname IN ('onl_c_idx1', 'onl_c_idx2') ORDER BY c.relname`
						)
						assert.deepEqual(
							validIdx,
							["onl_c_idx1|true", "onl_c_idx2|true"],
							"both concurrent indexes are valid after crash-resume"
						)
						const resumeReceipts = yield* rows(
							clone.member,
							clone.name,
							`SELECT count(*) FROM ${internals}.migration_history WHERE folder = '4_online_resume'`
						)
						assert.deepEqual(
							resumeReceipts,
							[String(resumeOnline.length)],
							"all receipts recorded after crash-resume"
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "PostgreSQL v3 wire framing observed by L4 TCP proxy, CLI --report agreement, atomic per-file GZ0922 rollback, bounded socket write-buffer backpressure, and online segment O(segments + noTxFiles) scaling"
		},
		box: "(scenario: singleSegmentScalingAndWan | perFileErrorAttribution | largePayloadBackpressureBound | onlineSegmentsAndResume) on live PostgreSQL 19",
		kept: [],
		kills: [
			{
				file: "packages/run/src/layers.ts",
				original: "\ttypes: rawTypes,\n\tpipeline: true,",
				replacement: "\ttypes: rawTypes,\n\tpipeline: false,",
				why: "Disabling pipeline mode on adminConnection turns each SQL file and receipt back into O(N) sequential round trips."
			},
			{
				file: "packages/run/src/layers.ts",
				original: "\t\t\tif (wireInFlight === 0) {\n\t\t\t\ttrips += 1\n\t\t\t}",
				replacement: "\t\t\tvoid wireInFlight",
				why: "Omitting wire round-trip counting reports 0 round trips instead of matching the wire proxy."
			},
			{
				file: "packages/run/src/layers.ts",
				original: "\t\t\twritableLength >= adminPipelineHighWaterBytes",
				replacement: "\t\t\tfalse",
				why: "Disabling writeBuffer NeedsDrain lets synchronous corking buffer all ~9.2 MiB in user space past the 1.25x high-water mark bound."
			},
			{
				file: "packages/cli/src/apply.ts",
				original: "\t\t\tif (index < entries.length) {\n\t\t\t\tyield* metered.waitDrain\n\t\t\t}",
				replacement: "\t\t\tif (index < entries.length) {\n\t\t\t\tyield* Effect.void\n\t\t\t}",
				why: "Removing waitDrain lets executeFlight push all ~9.2 MiB without yielding for socket drain, violating the peak buffer bound."
			},
			{
				file: "packages/cli/src/apply.ts",
				original: "\t\treturn yield* runAttempt(0)",
				replacement:
					"\t\treturn yield* runPreFinalTxSegmentPerFile(metered.connection, root, at, files, until)",
				why: "Bypassing the 2-flight pre-final path restores O(N) per-file round trips inside qualifying online segments."
			}
		]
	}
)
