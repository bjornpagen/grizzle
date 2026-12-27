/**
 * Live PostgreSQL 19 contract of `@bjornpagen/grizzle/run`'s pipelined `adminConnection` / `meteredAdminConnection`
 * on its default `Env` path (`packages/run/src/layers.ts`, `packages/run/src/pg.ts`):
 *
 * Each case writes generated rows into a fresh database, then spawns a child Node process whose whole environment is
 * the libpq variables of that database (`PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER` — `PGPORT` is required because
 * `pg.config.ts` assigns each test cluster member a port starting at `20_000` rather than `5432`, and `PGUSER` is
 * required under `extendEnv: false` because node-postgres reads `defaults.user` from `process.env.USER` rather than
 * `os.userInfo()`; a separate scenario holds the ambient `USER` fallback with `PGUSER` unset). Inside the child,
 * `meteredAdminConnection` and `adminConnection` open with nothing provided (`AdminConnectionConfig = { tag: "Env" }`,
 * `AdminTlsConfig = { tag: "Default" }`) and run pipelined `statement` and `utility` calls inside
 * `BEGIN TRANSACTION ISOLATION LEVEL READ COMMITTED READ ONLY`:
 *
 * 1. Wire pipelining: `meteredAdminConnection.roundTrips()` proves that an entire unawaited burst (Tx 1, Tx 2, reuse,
 *    and Tx 3) crosses PostgreSQL in exactly 1 wire round trip per pipelined segment.
 * 2. Scope teardown: after every scope closes, the child writes its JSON report and pauses on stdin while the parent
 *    queries `pg_stat_activity` from the server side for every child backend PID, asserting zero live backends before
 *    releasing the child to exit cleanly, then asserting zero remaining backends after exit.
 * 3. Rows & large results: every written row returns in statement order as raw PostgreSQL `*_out` text strings
 *    (`text`, `int8` at and beyond `2^53`, `numeric` preserving scale, `bool` as `"t"`/`"f"`, `jsonb` canonical text,
 *    `text[]` array literal, `timestamptz` ISO UTC text, `bytea` `\\x` hex text, `uuid`, `int2`, `float8`), an empty
 *    query returns `rows: []`, `COALESCE`-projected nullable rows return exact non-null values, and a 400-row
 *    (~412 KiB) multi-DataRow result arrives complete and in order across multiple socket reads.
 * 4. Parameters & `SET LOCAL`: every column type selects the exact matching rows as a parameter, including `text[]`,
 *    `uuid[]`, and `int2[]` with zero, one, and many elements, `float8` range predicates, `bytea` as both binary
 *    `Uint8Array` and hex text, and uncast parameters (`= $1`, `decode($1, 'hex')`); `SET LOCAL` via `utility` takes
 *    effect within the transaction and resets after `COMMIT`.
 * 5. NULL cells: holds the `COALESCE` pattern across all eight nullable columns, and verifies that a raw SQL `NULL`
 *    cell settles as `Failed` without crashing the child or harming the live PostgreSQL session so the subsequent
 *    query and `COMMIT` succeed. The failure tag is deliberately not pinned here because a `NULL` cell on a live
 *    connection is not `Lost`, and replacing `Lost` with its own failure arm is a separate source lane.
 * 6. Pipeline order & fault recovery: `N` unawaited statements answer in sent order in 1 round trip; when statement `k`
 *    is refused (`22012` division by zero in row data, `22P02` cast failure, `42P01` missing relation), statement `k`
 *    settles as `Server` carrying that SQLSTATE, every statement after `k` in the segment settles as `Server` `25P02`,
 *    `ROLLBACK` succeeds, and the same connection serves a subsequent transaction on the same backend PID.
 * 7. Read-only: `INSERT`, `UPDATE`, and `DELETE` inside the `READ ONLY` transaction settle as typed `Server` failure
 *    `25006` (not a defect), followed by `25P02`; after `ROLLBACK`, a full-table read confirms every row and every
 *    column of `items` is unchanged.
 * 8. Concurrency: four `adminConnection` scopes open simultaneously hold four distinct backend PIDs, each seeing all
 *    four active backends in `pg_stat_activity` and its own isolated `SET LOCAL application_name`.
 * 9. Environment isolation & `USER` fallback: absent `PGDATABASE` fails closed with `Unavailable` (`phase: "connect"`)
 *    whose `detail` is PostgreSQL's exact `3D000` refusal naming the absent database; unset `PGHOST` fails closed with
 *    `Unavailable` (`phase: "signInRefused"`) naming the `hostssl` HBA refusal; omitting both `PGUSER` and `USER` fails
 *    closed with `Unavailable` (`phase: "signInRefused"`); and ambient `USER` without `PGUSER` opens cleanly.
 *
 * Oracle: pure PostgreSQL 19 `*_out` formatting and relational filtering derived directly from the generated written
 * rows, never compared against another reader.
 */

import { wire } from "@bjornpagen/grizzle-run"
import { Decimal } from "@bjornpagen/grizzle-text/decimal"
import { readJson } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, String as Str } from "effect"
import {
	type AdminCase,
	adminCaseGen,
	columnTypes,
	concurrentConnectionCount,
	expectedCoalescedNullableRows,
	expectedLargeRows,
	expectedRowCells,
	largeResultRowCount,
	pgByteaHex,
	pgInt8Out,
	pgJsonbOut,
	pgTextArrayOut,
	type PipelineFault,
	readIsolationReport,
	readMainReport,
	type ReportedOutcome,
	runIsolationChild,
	runMainChildAndObserveScope,
	schemaDdl,
	seedCaseDatabase,
	superuserClient,
	utcEpochMicros
} from "#test/pg/run/admin-connection.fixtures.ts"

/**
 * The CPU a worker may spend building the template database containing the two test tables.
 *
 * @limitKind provisional
 * @owner the runtime's PostgreSQL admin-connection tests (test/pg/run/admin-connection.test.ts)
 * @unit milliseconds of CPU
 * @scope one template build of two empty tables on one cluster member
 * @guards a hung DDL build holding a test worker without bound
 * @measure measure template build CPU of `schemaDdl` on local PG19 and replace with measured
 * @origin matches `test/pg/run/row-param.test.ts` and `test/pg/run/copy.test.ts` `templateBudgetMillis`
 * @recorded 2026-12-27
 */
const templateBudgetMillis = 10_000

const installed = Template.database({
	declaredIn: import.meta,
	name: "admin-connection-v2",
	content:
		"items (11 NOT NULL column types + divisor) and nullable_items (8 nullable column types)",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.scoped(
			superuserClient(target.member, target.name).pipe(
				Effect.flatMap((c) => Effect.promise(() => c.query(schemaDdl)))
			)
		)
})

const assertAnswered = (
	outcome: ReportedOutcome,
	expectedCommand: string,
	where: string
): ReadonlyArray<ReadonlyArray<string>> => {
	assert.equal(
		outcome.tag,
		"Answered",
		`${where}: expected Answered(${expectedCommand}), got ${JSON.stringify(outcome)}`
	)
	if (outcome.tag !== "Answered") {
		return assert.fail(where)
	}
	assert.equal(outcome.command, expectedCommand, `${where}: command tag`)
	return outcome.rows
}

const assertServerFailure = (
	outcome: ReportedOutcome,
	expectedSqlState: string,
	expectedCodeTag: string,
	where: string
): void => {
	assert.equal(
		outcome.tag,
		"Failed",
		`${where}: expected Failed(${expectedSqlState}), got ${JSON.stringify(outcome)}`
	)
	if (outcome.tag !== "Failed") {
		return
	}
	assert.equal(outcome.failureTag, "Server", `${where}: expected Server failure`)
	if (outcome.failureTag !== "Server") {
		return
	}
	assert.equal(outcome.sqlstate, expectedSqlState, `${where}: SQLSTATE`)
	assert.equal(outcome.codeTag, expectedCodeTag, `${where}: SqlState tag`)
	assert.ok(outcome.message.length > 0, `${where}: server error message is non-empty`)
}

const expectedFaultCode = (
	fault: PipelineFault
): { readonly sqlstate: string; readonly codeTag: string } => {
	switch (fault) {
		case "divisionByZero":
			return { sqlstate: "22012", codeTag: "Other" }
		case "castFailure":
			return { sqlstate: "22P02", codeTag: "Other" }
		case "missingRelation":
			return { sqlstate: "42P01", codeTag: "42P01" }
	}
}

const singleColumnIds = (rows: ReadonlyArray<ReadonlyArray<string>>): ReadonlyArray<string> =>
	Arr.map(rows, (row) => {
		assert.equal(row.length, 1, "id lookup returns one column")
		return Arr.getUnsafe(row, 0)
	})

type MainSituation =
	| "int8 beyond 2^53"
	| "numeric with trailing scale zeros"
	| "empty text[] parameter"
	| "singleton text[] parameter"
	| "multi-element text[] parameter"
	| "empty bytea"
	| "non-empty bytea"
	| "binary bytea parameter"
	| "hex text bytea parameter"
	| "ascending order"
	| "descending order"
	| "pipeline division by zero 22012"
	| "pipeline cast failure 22P02"
	| "pipeline missing relation 42P01"
	| "pipeline trailing 25P02 and rollback reuse"
	| "pipeline fail at first statement"
	| "read-only insert refused 25006"
	| "read-only update refused 25006"
	| "read-only delete refused 25006"
	| "four concurrent connections and large result"
	| "set local and uncast/uuid[]/int2[]/float8 params"

const maxSafeBigInt = 9_007_199_254_740_991n

const noteCaseSituations = (testCase: AdminCase, c: Case<MainSituation>): void => {
	c.note("four concurrent connections and large result")
	c.note("set local and uncast/uuid[]/int2[]/float8 params")
	c.note(testCase.orderDir === "ASC" ? "ascending order" : "descending order")
	c.note(
		testCase.byteaParamMode === "binary" ? "binary bytea parameter" : "hex text bytea parameter"
	)
	if (Arr.some(testCase.rows, (r) => r.int8 > maxSafeBigInt || r.int8 < -maxSafeBigInt)) {
		c.note("int8 beyond 2^53")
	}
	if (
		Arr.some(testCase.rows, (r) => Str.includes(".")(r.numeric) && Str.endsWith("0")(r.numeric))
	) {
		c.note("numeric with trailing scale zeros")
	}
	if (Arr.some(testCase.rows, (r) => r.textArr.length === 0)) {
		c.note("empty text[] parameter")
	}
	if (Arr.some(testCase.rows, (r) => r.textArr.length === 1)) {
		c.note("singleton text[] parameter")
	}
	if (Arr.some(testCase.rows, (r) => r.textArr.length >= 2)) {
		c.note("multi-element text[] parameter")
	}
	if (Arr.some(testCase.rows, (r) => r.bytea.byteLength === 0)) {
		c.note("empty bytea")
	}
	if (Arr.some(testCase.rows, (r) => r.bytea.byteLength > 0)) {
		c.note("non-empty bytea")
	}
	switch (testCase.pipelineFault) {
		case "divisionByZero":
			c.note("pipeline division by zero 22012")
			break
		case "castFailure":
			c.note("pipeline cast failure 22P02")
			break
		case "missingRelation":
			c.note("pipeline missing relation 42P01")
			break
	}
	if (testCase.pipelineFailAt === 0) {
		c.note("pipeline fail at first statement")
	}
	if (testCase.pipelineFailAt < testCase.pipelineCount - 1) {
		c.note("pipeline trailing 25P02 and rollback reuse")
	}
	switch (testCase.writeKind) {
		case "insert":
			c.note("read-only insert refused 25006")
			break
		case "update":
			c.note("read-only update refused 25006")
			break
		case "delete":
			c.note("read-only delete refused 25006")
			break
	}
}

/**
 * Over generated rows and questions in a fresh database, `adminConnection` / `meteredAdminConnection` on its `Env`
 * path holds wire pipelining (1 round trip per segment), event-driven server-side scope teardown before child exit,
 * raw PostgreSQL `*_out` cells across all 11 types plus 400-row multi-DataRow reads, cast and uncast parameters
 * (including `text[]`, `uuid[]`, `int2[]`, `float8`), `SET LOCAL`, pipeline refusal/25P02/ROLLBACK reuse, read-only
 * `25006` with full-table preservation, and four concurrent open connections.
 */
export const adminConnectionEnvHoldsRowsParametersPipelineOrderReadOnlyAndScope = property.explore(
	adminCaseGen,
	{
		needs: { db: Database.fresh(installed), checkout: Checkout.dir },
		situations: [
			"int8 beyond 2^53",
			"numeric with trailing scale zeros",
			"empty text[] parameter",
			"singleton text[] parameter",
			"multi-element text[] parameter",
			"empty bytea",
			"non-empty bytea",
			"binary bytea parameter",
			"hex text bytea parameter",
			"ascending order",
			"descending order",
			"pipeline division by zero 22012",
			"pipeline cast failure 22P02",
			"pipeline missing relation 42P01",
			"pipeline trailing 25P02 and rollback reuse",
			"pipeline fail at first statement",
			"read-only insert refused 25006",
			"read-only update refused 25006",
			"read-only delete refused 25006",
			"four concurrent connections and large result",
			"set local and uncast/uuid[]/int2[]/float8 params"
		] satisfies ReadonlyArray<Reached<MainSituation>>,
		check:
			({ db, checkout }, c: Case<MainSituation>) =>
			(testCase) =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const checkoutRoot = yield* checkout
						yield* seedCaseDatabase(clone.member, clone.name, testCase)

						const execution = yield* runMainChildAndObserveScope(
							checkoutRoot,
							clone.member,
							clone.name,
							testCase
						)
						const report = readMainReport(execution.run)

						assert.deepEqual(
							report.envKeys,
							["PGDATABASE", "PGHOST", "PGPORT", "PGUSER"],
							"child environment contains only the four libpq variables"
						)

						assert.equal(
							report.tx1.roundTrips,
							1,
							`tx1 pipelined burst of 29 statements must cross the wire in 1 round trip (got ${String(report.tx1.roundTrips)})`
						)
						assert.equal(
							report.nullObs.roundTrips,
							1,
							`nullObs pipelined burst must cross the wire in 1 round trip (got ${String(report.nullObs.roundTrips)})`
						)
						assert.equal(
							report.tx2.roundTrips,
							1,
							`tx2 faulting pipeline segment must cross the wire in 1 round trip (got ${String(report.tx2.roundTrips)})`
						)
						assert.equal(
							report.tx2.reuseRoundTrips,
							1,
							`tx2 post-rollback reuse transaction must cross the wire in 1 round trip (got ${String(report.tx2.reuseRoundTrips)})`
						)
						assert.equal(
							report.tx3.roundTrips,
							1,
							`tx3 read-only refusal pipeline must cross the wire in 1 round trip (got ${String(report.tx3.roundTrips)})`
						)

						assert.equal(
							execution.childPids.length,
							1 + concurrentConnectionCount,
							"observed backend pids for scope1 plus all 4 concurrent connections"
						)
						assert.deepEqual(
							execution.liveAfterScopeClose,
							[],
							"server pg_stat_activity shows zero live client backends for child pids immediately after scopes close while child is still alive"
						)
						assert.deepEqual(
							execution.liveAfterExit,
							[],
							"server pg_stat_activity shows zero client backends for the child or database after child exit"
						)

						assert.equal(report.key.tag, "Backend", "adminConnection reports BackendKeyData")
						if (report.key.tag !== "Backend") {
							return
						}
						const pid1 = report.key.pid
						assert.ok(pid1 > 0, "BackendKeyData pid is positive")

						assertAnswered(report.tx1.begin, "BEGIN", "tx1.begin")
						assertAnswered(report.tx1.setLocal, "SET", "tx1.setLocal")
						assert.deepEqual(
							assertAnswered(report.tx1.checkSetLocal, "SELECT", "tx1.checkSetLocal"),
							[["off"]],
							"SET LOCAL enable_seqscan = off takes effect inside the read-only transaction"
						)
						const pidRows = assertAnswered(report.tx1.pid, "SELECT", "tx1.pid")
						assert.deepEqual(
							pidRows,
							[[String(pid1)]],
							"pg_backend_pid() matches BackendKeyData pid"
						)

						const gotRows = assertAnswered(report.tx1.rows, "SELECT", "tx1.rows")
						const orderedRows =
							testCase.orderDir === "ASC" ? testCase.rows : Arr.reverse(testCase.rows)
						assert.deepEqual(
							gotRows,
							Arr.map(orderedRows, expectedRowCells),
							"every row returns in statement order with exact PostgreSQL *_out raw text cells"
						)
						for (const [idx, row] of orderedRows.entries()) {
							const cells = Arr.getUnsafe(gotRows, idx)
							assert.equal(wire.int8(Arr.getUnsafe(cells, 2)), row.int8, "int8 wire round-trip")
							assert.equal<string>(
								wire.numeric(Arr.getUnsafe(cells, 3)),
								row.numeric,
								"numeric wire round-trip"
							)
							assert.equal(wire.bool(Arr.getUnsafe(cells, 4)), row.bool, "bool wire round-trip")
							assert.equal(
								readJson(Arr.getUnsafe(cells, 5)).tag,
								"Read",
								"jsonb cell is valid RFC 8259 JSON text"
							)
							assert.deepEqual(
								wire.array(Arr.getUnsafe(cells, 6)),
								row.textArr,
								"text[] wire round-trip"
							)
							assert.equal(
								wire.timestamp(Arr.getUnsafe(cells, 7)),
								utcEpochMicros(row.tstz),
								"timestamptz wire round-trip"
							)
							assert.deepEqual(
								Array.from(wire.bytea(Arr.getUnsafe(cells, 8))),
								Array.from(row.bytea),
								"bytea wire round-trip"
							)
							assert.equal(wire.uuid(Arr.getUnsafe(cells, 9)), row.uuid, "uuid wire round-trip")
							assert.equal(wire.int2(Arr.getUnsafe(cells, 10)), row.int2, "int2 wire round-trip")
							assert.equal(
								wire.float8(Arr.getUnsafe(cells, 11)),
								row.float8,
								"float8 wire round-trip"
							)
						}

						const emptyRows = assertAnswered(report.tx1.empty, "SELECT", "tx1.empty")
						assert.deepEqual(emptyRows, [], "empty result returns zero rows")

						const probe = Arr.getUnsafe(testCase.rows, testCase.probeIndex)
						const probeNumeric = wire.numeric(probe.numeric)
						const probeJsonbOut = pgJsonbOut(probe.jsonb)
						const probeArrOut = pgTextArrayOut(probe.textArr)
						const probeMicros = utcEpochMicros(probe.tstz)
						const probeByteaHex = pgByteaHex(probe.bytea)

						const expectedTextIds = Arr.map(
							Arr.filter(testCase.rows, (r) => r.text === probe.text),
							(r) => String(r.id)
						)
						const expectedByteaIds = Arr.map(
							Arr.filter(testCase.rows, (r) => pgByteaHex(r.bytea) === probeByteaHex),
							(r) => String(r.id)
						)

						const expectedParamMatches: ReadonlyArray<readonly [string, ReadonlyArray<string>]> = [
							["text", expectedTextIds],
							[
								"int8",
								Arr.map(
									Arr.filter(testCase.rows, (r) => r.int8 === probe.int8),
									(r) => String(r.id)
								)
							],
							[
								"numeric",
								Arr.map(
									Arr.filter(testCase.rows, (r) =>
										Decimal.equals(wire.numeric(r.numeric), probeNumeric)
									),
									(r) => String(r.id)
								)
							],
							[
								"bool",
								Arr.map(
									Arr.filter(testCase.rows, (r) => r.bool === probe.bool),
									(r) => String(r.id)
								)
							],
							[
								"jsonb",
								Arr.map(
									Arr.filter(testCase.rows, (r) => pgJsonbOut(r.jsonb) === probeJsonbOut),
									(r) => String(r.id)
								)
							],
							[
								"text[]",
								Arr.map(
									Arr.filter(testCase.rows, (r) => pgTextArrayOut(r.textArr) === probeArrOut),
									(r) => String(r.id)
								)
							],
							[
								"timestamptz",
								Arr.map(
									Arr.filter(testCase.rows, (r) => utcEpochMicros(r.tstz) === probeMicros),
									(r) => String(r.id)
								)
							],
							[`bytea (${testCase.byteaParamMode})`, expectedByteaIds]
						]
						assert.equal(
							report.tx1.params.length,
							expectedParamMatches.length,
							"one lookup outcome per cast parameter type"
						)
						for (const [idx, [label, wantIds]] of expectedParamMatches.entries()) {
							const gotIds = singleColumnIds(
								assertAnswered(
									Arr.getUnsafe(report.tx1.params, idx),
									"SELECT",
									`tx1.params[${label}]`
								)
							)
							assert.deepEqual(
								gotIds,
								wantIds,
								`parameter lookup for ${label} selects exact written rows`
							)
						}

						const arrayProbeExpectations: ReadonlyArray<readonly [string, ReadonlyArray<string>]> =
							[
								["empty", testCase.arrayProbes.empty],
								["single", testCase.arrayProbes.single],
								["many", testCase.arrayProbes.many]
							]
						assert.equal(report.tx1.arrayProbes.length, 3, "three text[] cardinality probes")
						for (const [idx, [label, targetArr]] of arrayProbeExpectations.entries()) {
							const targetOut = pgTextArrayOut(targetArr)
							const wantIds = Arr.map(
								Arr.filter(testCase.rows, (r) => pgTextArrayOut(r.textArr) === targetOut),
								(r) => String(r.id)
							)
							const gotIds = singleColumnIds(
								assertAnswered(
									Arr.getUnsafe(report.tx1.arrayProbes, idx),
									"SELECT",
									`tx1.arrayProbes[${label}]`
								)
							)
							assert.deepEqual(
								gotIds,
								wantIds,
								`${label} text[] parameter selects exact written rows`
							)
						}

						assert.equal(report.tx1.uncast.length, 2, "two uncast parameter lookups")
						assert.deepEqual(
							singleColumnIds(
								assertAnswered(Arr.getUnsafe(report.tx1.uncast, 0), "SELECT", "tx1.uncast[text]")
							),
							expectedTextIds,
							"uncast $1 equality selects exact written rows"
						)
						assert.deepEqual(
							singleColumnIds(
								assertAnswered(
									Arr.getUnsafe(report.tx1.uncast, 1),
									"SELECT",
									"tx1.uncast[decodeHex]"
								)
							),
							expectedByteaIds,
							"uncast decode($1, 'hex') selects exact written rows"
						)

						const uuidProbeExpectations: ReadonlyArray<readonly [string, ReadonlyArray<string>]> = [
							["empty", testCase.uuidProbes.empty],
							["single", testCase.uuidProbes.single],
							["many", testCase.uuidProbes.many]
						]
						assert.equal(report.tx1.uuidProbes.length, 3, "three uuid[] cardinality probes")
						for (const [idx, [label, targetUuids]] of uuidProbeExpectations.entries()) {
							const wantIds = Arr.map(
								Arr.filter(testCase.rows, (r) => Arr.contains(targetUuids, r.uuid)),
								(r) => String(r.id)
							)
							const gotIds = singleColumnIds(
								assertAnswered(
									Arr.getUnsafe(report.tx1.uuidProbes, idx),
									"SELECT",
									`tx1.uuidProbes[${label}]`
								)
							)
							assert.deepEqual(
								gotIds,
								wantIds,
								`${label} uuid[] parameter selects exact written rows`
							)
						}

						const int2ProbeExpectations: ReadonlyArray<readonly [string, ReadonlyArray<number>]> = [
							["empty", testCase.int2Probes.empty],
							["single", testCase.int2Probes.single],
							["many", testCase.int2Probes.many]
						]
						assert.equal(report.tx1.int2Probes.length, 3, "three int2[] cardinality probes")
						for (const [idx, [label, targetInt2s]] of int2ProbeExpectations.entries()) {
							const wantIds = Arr.map(
								Arr.filter(testCase.rows, (r) => Arr.contains(targetInt2s, r.int2)),
								(r) => String(r.id)
							)
							const gotIds = singleColumnIds(
								assertAnswered(
									Arr.getUnsafe(report.tx1.int2Probes, idx),
									"SELECT",
									`tx1.int2Probes[${label}]`
								)
							)
							assert.deepEqual(
								gotIds,
								wantIds,
								`${label} int2[] parameter selects exact written rows`
							)
						}

						const expectedFloat8Ids = Arr.map(
							Arr.filter(testCase.rows, (r) => r.float8 <= probe.float8),
							(r) => String(r.id)
						)
						assert.deepEqual(
							singleColumnIds(assertAnswered(report.tx1.float8, "SELECT", "tx1.float8")),
							expectedFloat8Ids,
							"float8 parameter predicate selects exact written rows"
						)

						assert.deepEqual(
							assertAnswered(report.tx1.coalescedNulls, "SELECT", "tx1.coalescedNulls"),
							expectedCoalescedNullableRows(testCase),
							"COALESCE over nullable_items returns all 8 rows with non-null placeholders"
						)

						const largeRows = assertAnswered(report.tx1.large, "SELECT", "tx1.large")
						assert.equal(
							largeRows.length,
							largeResultRowCount,
							"large multi-DataRow result returns all 400 rows"
						)
						assert.deepEqual(
							largeRows,
							expectedLargeRows(testCase.largeToken),
							"large multi-DataRow result matches exact generated rows in order without truncation"
						)

						assertAnswered(report.tx1.commit, "COMMIT", "tx1.commit")

						assertAnswered(report.nullObs.begin, "BEGIN", "nullObs.begin")
						assert.deepEqual(
							assertAnswered(report.nullObs.setLocalReset, "SELECT", "nullObs.setLocalReset"),
							[["on"]],
							"SET LOCAL enable_seqscan reverted to 'on' in the transaction after COMMIT"
						)
						assert.equal(
							report.nullObs.probes.length,
							columnTypes.length,
							"one NULL-cell probe per nullable column type"
						)
						for (const [idx, col] of columnTypes.entries()) {
							const observed = Arr.getUnsafe(report.nullObs.probes, idx)
							assert.equal(
								observed.tag,
								"Failed",
								`nullObs.probes[${col}]: raw NULL-cell query settles as Failed without harming the session (tag deliberately unpinned)`
							)
						}
						assert.deepEqual(
							assertAnswered(report.nullObs.nullCount, "SELECT", "nullObs.nullCount"),
							[[String(columnTypes.length)]],
							"session stays healthy after NULL-cell refusals and all 8 NULL rows exist"
						)
						assertAnswered(report.nullObs.commit, "COMMIT", "nullObs.commit")

						assertAnswered(report.tx2.begin, "BEGIN", "tx2.begin")
						assert.equal(
							report.tx2.stmts.length,
							testCase.pipelineCount,
							"one settled outcome per pipelined statement"
						)
						const faultCode = expectedFaultCode(testCase.pipelineFault)
						for (let i = 0; i < testCase.pipelineCount; i += 1) {
							const outcome = Arr.getUnsafe(report.tx2.stmts, i)
							if (i < testCase.pipelineFailAt) {
								const row = Arr.getUnsafe(testCase.rows, i % testCase.rows.length)
								assert.deepEqual(
									assertAnswered(outcome, "SELECT", `tx2.stmts[${i}]`),
									[[`step-${String(i)}`, pgInt8Out(row.int8)]],
									`pipelined statement ${String(i)} before fault answers in sent order`
								)
							} else if (i === testCase.pipelineFailAt) {
								assertServerFailure(
									outcome,
									faultCode.sqlstate,
									faultCode.codeTag,
									`tx2.stmts[${i}] (${testCase.pipelineFault})`
								)
							} else {
								assertServerFailure(
									outcome,
									"25P02",
									"25P02",
									`tx2.stmts[${i}] after fault must fail 25P02`
								)
							}
						}
						assertAnswered(report.tx2.rollback, "ROLLBACK", "tx2.rollback")
						assert.equal(report.tx2.reuse.length, 3, "post-rollback reuse pipeline has 3 messages")
						assertAnswered(Arr.getUnsafe(report.tx2.reuse, 0), "BEGIN", "tx2.reuse.begin")
						assert.deepEqual(
							assertAnswered(Arr.getUnsafe(report.tx2.reuse, 1), "SELECT", "tx2.reuse.read"),
							[[String(pid1), String(testCase.rows.length)]],
							"connection is reusable after ROLLBACK on the exact same backend"
						)
						assertAnswered(Arr.getUnsafe(report.tx2.reuse, 2), "COMMIT", "tx2.reuse.commit")

						assertAnswered(report.tx3.begin, "BEGIN", "tx3.begin")
						assertServerFailure(
							report.tx3.write,
							"25006",
							"Other",
							`tx3.write (${testCase.writeKind}) inside READ ONLY transaction`
						)
						assertServerFailure(
							report.tx3.trailing,
							"25P02",
							"25P02",
							"tx3.trailing after 25006 fails 25P02"
						)
						assertAnswered(report.tx3.rollback, "ROLLBACK", "tx3.rollback")
						assert.equal(report.tx3.afterRo.length, 3, "post-25006 check has 3 messages")
						assertAnswered(Arr.getUnsafe(report.tx3.afterRo, 0), "BEGIN", "tx3.afterRo.begin")
						assert.deepEqual(
							assertAnswered(Arr.getUnsafe(report.tx3.afterRo, 1), "SELECT", "tx3.afterRo.rows"),
							Arr.map(testCase.rows, expectedRowCells),
							"every row and column of items is unchanged after read-only 25006 refusal"
						)
						assertAnswered(Arr.getUnsafe(report.tx3.afterRo, 2), "COMMIT", "tx3.afterRo.commit")

						assert.equal(
							report.concurrent.pids.length,
							concurrentConnectionCount,
							"four concurrent connections opened"
						)
						assert.equal(
							new Set(report.concurrent.pids).size,
							concurrentConnectionCount,
							"all four concurrent connections hold distinct backend PIDs"
						)
						assert.equal(
							report.concurrent.workers.length,
							concurrentConnectionCount,
							"one settled pipeline per concurrent worker"
						)
						for (let idx = 0; idx < concurrentConnectionCount; idx += 1) {
							const workerPid = Arr.getUnsafe(report.concurrent.pids, idx)
							const workerOutcomes = Arr.getUnsafe(report.concurrent.workers, idx)
							assert.equal(workerOutcomes.length, 4, `worker[${idx}] has 4 pipelined messages`)
							assertAnswered(Arr.getUnsafe(workerOutcomes, 0), "BEGIN", `worker[${idx}].begin`)
							assertAnswered(Arr.getUnsafe(workerOutcomes, 1), "SET", `worker[${idx}].setLocal`)
							assert.deepEqual(
								assertAnswered(Arr.getUnsafe(workerOutcomes, 2), "SELECT", `worker[${idx}].read`),
								[
									[
										String(workerPid),
										`oc_admin_worker_${String(idx)}`,
										String(concurrentConnectionCount)
									]
								],
								`worker[${idx}] sees its own PID, its own SET LOCAL application_name, and all 4 concurrent backends active`
							)
							assertAnswered(Arr.getUnsafe(workerOutcomes, 3), "COMMIT", `worker[${idx}].commit`)
						}

						assert.equal(
							execution.run.stderr,
							"",
							`child wrote unexpected stderr: ${execution.run.stderr}`
						)

						noteCaseSituations(testCase, c)
					})
				),
		oracle: {
			kind: "specification",
			name: "PostgreSQL 19 *_out text formats, 1-RTT wire pipelining, server-side pg_stat_activity teardown, SET LOCAL, cast/uncast/array/float8 params, multi-DataRow reads, 4 concurrent sessions, and 22012/22P02/42P01/25P02/25006 SQLSTATEs"
		},
		kept: [],
		kills: [
			{
				file: "packages/run/src/pg.ts",
				original:
					"export const rawTypes: Pg.CustomTypesConfig = { getTypeParser: () => (value: unknown) => value }",
				replacement:
					'export const rawTypes: Pg.CustomTypesConfig = {\n\tgetTypeParser: (oid) => (value: unknown) => (Number(oid) === 16 ? value === "t" : value)\n}',
				why: "Decoding bool (OID 16) as a JS boolean instead of raw text returns the wrong cell shape."
			},
			{
				file: "packages/run/src/pg.ts",
				original:
					"export const rawTypes: Pg.CustomTypesConfig = { getTypeParser: () => (value: unknown) => value }",
				replacement:
					"export const rawTypes: Pg.CustomTypesConfig = {\n\tgetTypeParser: (oid) => (value: unknown) => (Number(oid) === 20 ? String(Number(value)) : value)\n}",
				why: "Passing int8 (OID 20) through JS Number truncates integers beyond 2^53."
			},
			{
				file: "packages/run/src/pg.ts",
				original:
					'export const pipelinedConnectionOf = (client: PgClient): PipelinedConnection => ({\n\tstatement: (name, text, values) =>\n\t\trunSettled(() =>\n\t\t\tclient.query({ name, text, values: [...values], rowMode: "array", types: rawTypes })\n\t\t),\n\tutility: (text) =>\n\t\trunSettled(() =>\n\t\t\tclient.query({ name: "", text, values: [], rowMode: "array", types: rawTypes })\n\t\t),\n\tkey: client.key\n})',
				replacement:
					'export const pipelinedConnectionOf = (client: PgClient): PipelinedConnection => {\n\tlet held: { readonly p: Promise<StatementOutcome>; readonly r: (o: StatementOutcome) => void } | null = null\n\treturn {\n\t\tstatement: (name, text, values) => {\n\t\t\tconst actual = runSettled(() =>\n\t\t\t\tclient.query({ name, text, values: [...values], rowMode: "array", types: rawTypes })\n\t\t\t)\n\t\t\tif (held === null) {\n\t\t\t\tconst { promise: out, resolve: r } = Promise.withResolvers<StatementOutcome>()\n\t\t\t\tconst slot = { p: actual, r }\n\t\t\t\theld = slot\n\t\t\t\tqueueMicrotask(() => {\n\t\t\t\t\tif (held === slot) {\n\t\t\t\t\t\theld = null\n\t\t\t\t\t\tvoid actual.then(r)\n\t\t\t\t\t}\n\t\t\t\t})\n\t\t\t\treturn out\n\t\t\t}\n\t\t\tconst prev = held\n\t\t\theld = null\n\t\t\tvoid actual.then(prev.r)\n\t\t\treturn prev.p\n\t\t},\n\t\tutility: (text) =>\n\t\t\trunSettled(() =>\n\t\t\t\tclient.query({ name: "", text, values: [], rowMode: "array", types: rawTypes })\n\t\t\t),\n\t\tkey: client.key\n\t}\n}',
				why: "Swapping adjacent unawaited statement outcomes causes the pipeline to answer out of order."
			},
			{
				file: "packages/run/src/pg.ts",
				original:
					'export const pipelinedConnectionOf = (client: PgClient): PipelinedConnection => ({\n\tstatement: (name, text, values) =>\n\t\trunSettled(() =>\n\t\t\tclient.query({ name, text, values: [...values], rowMode: "array", types: rawTypes })\n\t\t),\n\tutility: (text) =>\n\t\trunSettled(() =>\n\t\t\tclient.query({ name: "", text, values: [], rowMode: "array", types: rawTypes })\n\t\t),\n\tkey: client.key\n})',
				replacement:
					'export const pipelinedConnectionOf = (client: PgClient): PipelinedConnection => {\n\tlet tail: Promise<unknown> = Promise.resolve()\n\tconst serial = (\n\t\tsend: () => Promise<PgResult | Arr.NonEmptyReadonlyArray<PgResult>>\n\t): Promise<StatementOutcome> => {\n\t\tconst next = tail.then(() => runSettled(send))\n\t\ttail = next\n\t\treturn next\n\t}\n\treturn {\n\t\tstatement: (name, text, values) =>\n\t\t\tserial(() =>\n\t\t\t\tclient.query({ name, text, values: [...values], rowMode: "array", types: rawTypes })\n\t\t\t),\n\t\tutility: (text) =>\n\t\t\tserial(() =>\n\t\t\t\tclient.query({ name: "", text, values: [], rowMode: "array", types: rawTypes })\n\t\t\t),\n\t\tkey: client.key\n\t}\n}',
				why: "Awaiting each previous answer inside pipelinedConnectionOf turns 1-RTT pipelined bursts into N sequential round trips."
			},
			{
				file: "packages/run/src/layers.ts",
				original: "\ttypes: rawTypes,\n\tpipeline: true,",
				replacement: "\ttypes: rawTypes,\n\tpipeline: false,",
				why: "Disabling pipeline mode on adminClientBaseConfig turns pipelined segments into N wire round trips (killed on round-trip count, not stderr deprecation)."
			},
			{
				file: "packages/run/src/layers.ts",
				original:
					'\t\t(c) =>\n\t\t\tEffect.promise(() => {\n\t\t\t\ttry {\n\t\t\t\t\tconst ending = c.end().then(\n\t\t\t\t\t\t() => undefined,\n\t\t\t\t\t\t() => undefined\n\t\t\t\t\t)\n\t\t\t\t\tif (hasPendingQueries(c)) {\n\t\t\t\t\t\tdestroyOn({ tag: "LongLived" })(c)\n\t\t\t\t\t}\n\t\t\t\t\treturn ending\n\t\t\t\t} catch {\n\t\t\t\t\treturn Promise.resolve(undefined)\n\t\t\t\t}\n\t\t\t})',
				replacement: "\t\t(_c) => Effect.void",
				why: "Removing the scope finalizer's c.end() leaks open PostgreSQL backends past scope close, caught by server-side pg_stat_activity before child exit."
			},
			{
				file: "packages/run/src/pg.ts",
				original:
					'const settledFailure = (cause: unknown): StatementOutcome => ({\n\ttag: "Failed",\n\tfailure: failureOf(cause)\n})',
				replacement:
					'const settledFailure = (_cause: unknown): StatementOutcome => ({\n\ttag: "Answered",\n\tanswer: { command: "SELECT", rows: [] }\n})',
				why: "Resolving refused statements as empty Answered hides server errors (22012, 22P02, 42P01, 25P02, 25006)."
			},
			{
				file: "packages/run/src/layers.ts",
				original:
					'const adminEnvClientConfigOf = (tls: AdminTls): Pg.ClientConfig => {\n\tswitch (tls.tag) {\n\t\tcase "Default":\n\t\t\treturn { ...adminClientBaseConfig }',
				replacement:
					'const adminEnvClientConfigOf = (tls: AdminTls): Pg.ClientConfig => {\n\tswitch (tls.tag) {\n\t\tcase "Default":\n\t\t\treturn { ...adminClientBaseConfig, database: "postgres" }',
				why: "Hardcoding an explicit database default on the Env path ignores PGDATABASE from the environment."
			}
		]
	}
)

const isolationScenarios = [
	"nonexistent PGDATABASE",
	"unset PGHOST",
	"no PGUSER and no USER",
	"ambient USER without PGUSER"
] as const
type IsolationScenario = (typeof isolationScenarios)[number]

/**
 * Environment-path isolation and `USER` fallback on live PostgreSQL 19:
 * - `nonexistent PGDATABASE`: fails closed with `Unavailable(phase: "connect")` whose `detail` is PostgreSQL's exact
 *   `3D000` message naming the absent database (`database "<absent>" does not exist`), so a missing socket or 3 s
 *   connect timeout cannot satisfy it.
 * - `unset PGHOST`: fails closed with `Unavailable(phase: "signInRefused")` carrying PostgreSQL's `28000`
 *   `no pg_hba.conf entry` refusal against the cluster's `hostssl`-only TCP HBA.
 * - `no PGUSER and no USER`: fails closed with `Unavailable(phase: "signInRefused")` carrying PostgreSQL's `28000`
 *   `no PostgreSQL user name` refusal.
 * - `ambient USER without PGUSER`: connects cleanly as `USER` when only `PGHOST`, `PGPORT`, `PGDATABASE`, and `USER`
 *   are present (matching the Metis consumer's `PGHOST` + `PGDATABASE` + ambient `USER` path; `PGPORT` stays required
 *   only because `pg.config.ts` allocates non-5432 ports).
 */
export const adminConnectionEnvIsolationRefusesMissingDatabaseAndUnsetHost = property.exhaust(
	finite((source) => source.draw(element(isolationScenarios))),
	{
		needs: { db: Database.fresh(installed), checkout: Checkout.dir },
		situations: [...isolationScenarios] satisfies ReadonlyArray<Reached<IsolationScenario>>,
		check:
			({ db, checkout }, c: Case<IsolationScenario>) =>
			(scenario) =>
				Effect.scoped(
					Effect.gen(function* () {
						c.note(scenario)
						const clone = yield* db
						const checkoutRoot = yield* checkout
						const absentDb = `${clone.name}_absent`
						const user = bootstrapSuperuser()
						const env: Readonly<Record<string, string>> = (() => {
							switch (scenario) {
								case "nonexistent PGDATABASE":
									return {
										PGHOST: clone.member.socket,
										PGPORT: String(clone.member.port),
										PGDATABASE: absentDb,
										PGUSER: user
									}
								case "unset PGHOST":
									return {
										PGPORT: String(clone.member.port),
										PGDATABASE: clone.name,
										PGUSER: user
									}
								case "no PGUSER and no USER":
									return {
										PGHOST: clone.member.socket,
										PGPORT: String(clone.member.port),
										PGDATABASE: clone.name
									}
								case "ambient USER without PGUSER":
									return {
										PGHOST: clone.member.socket,
										PGPORT: String(clone.member.port),
										PGDATABASE: clone.name,
										USER: user
									}
							}
						})()
						const ran = yield* runIsolationChild(checkoutRoot, env)
						const report = readIsolationReport(ran, scenario)
						assert.equal(ran.stderr, "", `${scenario}: child wrote unexpected stderr`)

						const expectedKeys: ReadonlyArray<string> = (() => {
							switch (scenario) {
								case "nonexistent PGDATABASE":
									return ["PGDATABASE", "PGHOST", "PGPORT", "PGUSER"]
								case "unset PGHOST":
									return ["PGDATABASE", "PGPORT", "PGUSER"]
								case "no PGUSER and no USER":
									return ["PGDATABASE", "PGHOST", "PGPORT"]
								case "ambient USER without PGUSER":
									return ["PGDATABASE", "PGHOST", "PGPORT", "USER"]
							}
						})()
						assert.deepEqual(
							report.envKeys,
							expectedKeys,
							`${scenario}: child environment matches expected keys`
						)

						if (scenario === "ambient USER without PGUSER") {
							assert.equal(
								report.tag,
								"Success",
								"ambient USER without PGUSER connects cleanly on Env path"
							)
							if (report.tag !== "Success") {
								return
							}
							assert.equal(report.keyTag, "Backend", "ambient USER path receives BackendKeyData")
							assert.deepEqual(
								report.rows,
								[[user, clone.name]],
								"ambient USER resolves current_user and PGDATABASE resolves current_database"
							)
							return
						}

						assert.equal(
							report.tag,
							"Failure",
							`${scenario}: adminConnection must fail closed instead of opening`
						)
						if (report.tag !== "Failure") {
							return
						}
						assert.equal(report.errorTag, "Unavailable", `${scenario}: typed Unavailable error`)
						assert.equal(report.retry, "safe", `${scenario}: Unavailable is retry-safe`)
						switch (scenario) {
							case "nonexistent PGDATABASE":
								assert.equal(report.phase, "connect", "nonexistent PGDATABASE phase is connect")
								assert.equal(
									report.detail,
									`database "${absentDb}" does not exist`,
									"nonexistent PGDATABASE detail holds PostgreSQL 3D000 refusal naming the absent database"
								)
								break
							case "unset PGHOST":
								assert.equal(report.phase, "signInRefused", "unset PGHOST phase is signInRefused")
								assert.ok(
									Str.includes("no pg_hba.conf entry")(report.detail),
									`unset PGHOST detail carries PostgreSQL 28000 hostssl refusal (got: ${report.detail})`
								)
								break
							case "no PGUSER and no USER":
								assert.equal(
									report.phase,
									"signInRefused",
									"no PGUSER and no USER phase is signInRefused"
								)
								assert.ok(
									Str.includes("no PostgreSQL user name")(report.detail),
									`no PGUSER and no USER detail carries PostgreSQL 28000 missing-user refusal (got: ${report.detail})`
								)
								break
						}
					})
				),
		oracle: {
			kind: "specification",
			name: "packages/run/src/layers.ts adminConnection Env path fails closed with exact PostgreSQL 3D000/28000 refusals on missing database, unset PGHOST, or absent user, and honors ambient USER when PGUSER is unset"
		},
		box: "nonexistent PGDATABASE, unset PGHOST, no PGUSER and no USER, and ambient USER without PGUSER",
		kept: [],
		kills: [
			{
				file: "packages/run/src/layers.ts",
				original:
					'const adminEnvClientConfigOf = (tls: AdminTls): Pg.ClientConfig => {\n\tswitch (tls.tag) {\n\t\tcase "Default":\n\t\t\treturn { ...adminClientBaseConfig }',
				replacement:
					'const adminEnvClientConfigOf = (tls: AdminTls): Pg.ClientConfig => {\n\tswitch (tls.tag) {\n\t\tcase "Default":\n\t\t\treturn { ...adminClientBaseConfig, database: "postgres" }',
				why: "Defaulting database to postgres on the Env path opens postgres instead of failing Unavailable when PGDATABASE names a nonexistent database."
			},
			{
				file: "packages/run/src/layers.ts",
				original:
					'const adminEnvClientConfigOf = (tls: AdminTls): Pg.ClientConfig => {\n\tswitch (tls.tag) {\n\t\tcase "Default":\n\t\t\treturn { ...adminClientBaseConfig }',
				replacement:
					'const adminEnvClientConfigOf = (tls: AdminTls): Pg.ClientConfig => {\n\tswitch (tls.tag) {\n\t\tcase "Default":\n\t\t\treturn { ...adminClientBaseConfig, host: "localhost" }',
				why: "Hardcoding an explicit host default on the Env path ignores PGHOST from the environment."
			},
			{
				file: "packages/run/src/layers.ts",
				original:
					'const adminEnvClientConfigOf = (tls: AdminTls): Pg.ClientConfig => {\n\tswitch (tls.tag) {\n\t\tcase "Default":\n\t\t\treturn { ...adminClientBaseConfig }',
				replacement:
					'const adminEnvClientConfigOf = (tls: AdminTls): Pg.ClientConfig => {\n\tswitch (tls.tag) {\n\t\tcase "Default":\n\t\t\treturn { ...adminClientBaseConfig, user: "postgres" }',
				why: "Hardcoding an explicit user default on the Env path ignores ambient USER and PGUSER."
			}
		]
	}
)
