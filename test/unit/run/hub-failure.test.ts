/**
 * A hub statement's failure, by its SQLSTATE: a code naming a catalog the statement was not prepared against (a drift
 * code: an undefined function, table or column, a changed plan, a statement name gone) is the engine's own fault, an
 * EngineFault naming the SQLSTATE, since the hub's login holds no fence that could confirm its installation migrated;
 * an installation without the hub's schema (3F000) stays Stale NotInstalled.
 *
 * Oracle: the specification, packages/run's rule that only a fence's confirmation makes a failure Stale.
 */
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Clock, Duration, Effect, Exit, Fiber, Result, Stream, String as Str } from "effect"
import { TestClock } from "effect/testing"
import { Deadline } from "#run/deadline.ts"
import { type Hub, hubFailed, serve } from "#run/hub.ts"
import { type Failure, type ServerFailure, type StatementOutcome } from "#run/pg.ts"
import { HubDb, type HubSession } from "#run/session.ts"
import { type SqlTool, type SqlToolSession, sqlTool } from "#run/sql-tool.ts"
import { type KnownSqlState, SqlStateCode } from "#run/sqlstate.ts"

const failure = (code: KnownSqlState): ServerFailure => ({
	tag: "Server",
	code: { tag: code },
	target: { tag: "None" },
	detail: "",
	message: "the server's message"
})

const driftCodes = [
	SqlStateCode.FeatureNotSupported,
	SqlStateCode.InvalidSqlStatementName,
	SqlStateCode.DuplicatePreparedStatement,
	SqlStateCode.InsufficientPrivilege,
	SqlStateCode.UndefinedFunction,
	SqlStateCode.UndefinedTable,
	SqlStateCode.UndefinedColumn,
	SqlStateCode.UndefinedObject,
	SqlStateCode.InternalError
] as const

export const aHubDriftCodeIsAnEngineFaultAndAMissingSchemaIsNotInstalled = property.exhaust(
	finite((source) => source.draw(element([SqlStateCode.InvalidSchemaName, ...driftCodes]))),
	{
		box: "every drift SQLSTATE and the missing hub schema's, as a hub statement's failure",
		needs: {},
		situations: [],
		check: () => (code) =>
			Effect.sync(() => {
				const e = hubFailed(failure(code))
				if (code === SqlStateCode.InvalidSchemaName) {
					assert.ok(
						e._tag === "Stale" && e.reason === "NotInstalled",
						"a missing hub schema is Stale NotInstalled"
					)
				} else {
					assert.ok(
						e._tag === "EngineFault" && e.sqlstate === code,
						`${code} is an EngineFault naming it, never Stale`
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "packages/run: only a fence's confirmation makes a failure Stale"
		},
		kept: [],
		kills: [
			{
				file: "packages/run/src/hub.ts",
				original:
					"\t\t\treturn new EngineFault({ sqlstate: sqlStateText(failure.code), message: failure.message })\n",
				replacement: '\t\t\treturn new Stale({ reason: "Migrated" })\n',
				why: "A hub drift code reads as a migrated installation, unconfirmed, for what may be grizzle's own bug."
			}
		]
	}
)

const testHub: Hub = {
	callGate: { utility: "LOCK TABLE internals.call_gate IN ACCESS SHARE MODE" },
	poll: {
		name: "s_poll",
		text: "SELECT watch_poll($1)",
		advice: "",
		params: ["text"],
		columns: [{ name: "v", type: "text" }]
	},
	gc: {
		name: "s_gc",
		text: "SELECT watch_gc($1)",
		advice: "",
		params: ["int8"],
		columns: []
	},
	scans: []
}

const testTool: SqlTool = {
	name: "reader",
	call: "SELECT * FROM cursor_sql($1)",
	budget: 1024
}

const hubSessionOf = (onStatement: () => Promise<StatementOutcome>): HubSession => {
	const acquire = Effect.succeed({
		origin: "Fresh" as const,
		connection: {
			statement: () => onStatement(),
			utility: (text: string) =>
				Promise.resolve({
					tag: "Answered" as const,
					answer: {
						command: Str.startsWith("BEGIN")(text)
							? "BEGIN"
							: Str.startsWith("LOCK")(text)
								? "LOCK"
								: text === "COMMIT"
									? "COMMIT"
									: "SELECT",
						rows: Str.startsWith("SELECT pg_catalog.pg_current_snapshot")(text) ? [["10:11:"]] : []
					}
				}),
			copyIn: () => Effect.void,
			key: { tag: "Backend" as const, key: { pid: 1, secret: 2 } }
		},
		release: () => Effect.void
	})
	return {
		login: { name: "hub", slaMillis: 50 },
		transport: {
			mode: { tag: "Direct", cancel: () => Effect.void },
			acquire,
			acquireFresh: acquire,
			background: () => Effect.void,
			deploymentId: "hub-test"
		}
	}
}

const sqlToolSessionOf = (acquire: SqlToolSession["transport"]["acquire"]): SqlToolSession => ({
	login: { name: "reader", slaMillis: 50 },
	transport: {
		mode: { tag: "Direct", cancel: () => Effect.void },
		acquire,
		acquireFresh: acquire,
		background: () => Effect.void,
		deploymentId: "sqltool-test"
	}
})

const terminalHubFaults = ["Stale", "EngineFault"] as const
const sqlToolTimeoutCases = ["57014", "55P03", "25P04"] as const

/**
 * `hubFailed` preserves `25P04` as `deadline`, `serve(hub)` never hangs `handle.round` or subscribers after `Stale` or
 * `EngineFault` (stopping on `EngineFault` instead of hot-looping), and `sqlTool` bounds `acquire` by `Deadline`, checks
 * `BEGIN`, and maps server timeouts / `25P04` to `Unavailable("deadline")`.
 */
export const hubAndSqlToolHonorDeadlinesAndNeverHangOnTerminalFaults = property.exhaust(
	finite((source) => ({
		terminal: source.draw(element(terminalHubFaults)),
		timeoutCode: source.draw(element(sqlToolTimeoutCases))
	})),
	{
		box: "hub terminal faults (Stale, EngineFault), 25P04 phase, and sqlTool deadline/BEGIN/timeout handling",
		needs: {},
		situations: [],
		check:
			() =>
			({ terminal, timeoutCode }) =>
				Effect.gen(function* () {
					const ended25P04: Failure = {
						tag: "Ended",
						code: { tag: SqlStateCode.TransactionTimeout },
						message: "transaction timeout"
					}
					const hub25P04 = hubFailed(ended25P04)
					assert.ok(
						hub25P04._tag === "Unavailable" && hub25P04.phase === "deadline",
						"hubFailed classifies Ended 25P04 as deadline"
					)

					let pollCalls = 0
					const hubFailCode =
						terminal === "Stale" ? SqlStateCode.InvalidSchemaName : SqlStateCode.UndefinedFunction
					const hubSession = hubSessionOf(() => {
						pollCalls += 1
						return Promise.resolve({ tag: "Failed", failure: failure(hubFailCode) })
					})
					yield* Effect.scoped(
						Effect.gen(function* () {
							const handle = yield* serve(testHub).pipe(Effect.provideService(HubDb, hubSession))
							const wakeups = yield* handle.subscribe([], Duration.millis(10))
							const subFiber = yield* Stream.runDrain(wakeups).pipe(Effect.exit, Effect.forkChild)
							const firstRound = yield* handle.round.pipe(
								Effect.result,
								Effect.timeoutOption(Duration.millis(200))
							)
							assert.ok(
								firstRound._tag === "Some" &&
									Result.isFailure(firstRound.value) &&
									firstRound.value.failure._tag === terminal,
								`first handle.round fails with ${terminal}`
							)
							const subExit = yield* Fiber.join(subFiber).pipe(
								Effect.timeoutOption(Duration.millis(200))
							)
							assert.ok(
								subExit._tag === "Some" && Exit.isFailure(subExit.value),
								`subscriber terminates after ${terminal}`
							)
							yield* Effect.yieldNow
							const lateRound = yield* handle.round.pipe(
								Effect.result,
								Effect.timeoutOption(Duration.millis(200))
							)
							assert.ok(
								lateRound._tag === "Some" &&
									Result.isFailure(lateRound.value) &&
									lateRound.value.failure._tag === terminal,
								`late handle.round after ${terminal} fails immediately instead of hanging`
							)
							assert.equal(
								pollCalls,
								1,
								`hub stops after one ${terminal} round instead of hot-looping`
							)
						})
					)

					const blockedAcquire = yield* Effect.gen(function* () {
						const fiber = yield* sqlTool(sqlToolSessionOf(Effect.never), testTool, [
							"SELECT 1"
						]).pipe(Deadline.within(Duration.millis(25)), Effect.result, Effect.forkChild)
						yield* TestClock.adjust(Duration.millis(50))
						return yield* Fiber.join(fiber)
					}).pipe(Effect.provideServiceEffect(Clock.Clock, TestClock.make()))
					assert.ok(
						Result.isFailure(blockedAcquire) &&
							blockedAcquire.failure._tag === "Unavailable" &&
							blockedAcquire.failure.phase === "deadline",
						"sqlTool bounds acquire by Deadline"
					)

					const badBegin = yield* sqlTool(
						sqlToolSessionOf(
							Effect.succeed({
								origin: "Fresh",
								connection: {
									statement: () =>
										Promise.resolve({
											tag: "Answered" as const,
											answer: { command: "SELECT", rows: [] }
										}),
									utility: () =>
										Promise.resolve({
											tag: "Answered" as const,
											answer: { command: "ROLLBACK", rows: [] }
										}),
									copyIn: () => Effect.void,
									key: { tag: "Backend" as const, key: { pid: 1, secret: 2 } }
								},
								release: () => Effect.void
							})
						),
						testTool,
						["SELECT 1"]
					).pipe(Deadline.within(Duration.millis(100)), Effect.result)
					assert.ok(
						Result.isFailure(badBegin) &&
							badBegin.failure._tag === "Unavailable" &&
							badBegin.failure.phase === "server",
						"sqlTool refuses non-BEGIN answer"
					)

					const timeoutFailure: Failure =
						timeoutCode === "25P04"
							? ended25P04
							: failure(
									timeoutCode === "57014"
										? SqlStateCode.QueryCanceled
										: SqlStateCode.LockNotAvailable
								)
					const timedOut = yield* sqlTool(
						sqlToolSessionOf(
							Effect.succeed({
								origin: "Fresh",
								connection: {
									statement: () =>
										Promise.resolve({ tag: "Failed" as const, failure: timeoutFailure }),
									utility: (text) =>
										Promise.resolve({
											tag: "Answered" as const,
											answer: {
												command: Str.startsWith("BEGIN")(text) ? "BEGIN" : "ROLLBACK",
												rows: []
											}
										}),
									copyIn: () => Effect.void,
									key: { tag: "Backend" as const, key: { pid: 1, secret: 2 } }
								},
								release: () => Effect.void
							})
						),
						testTool,
						["SELECT 1"]
					).pipe(Deadline.within(Duration.millis(100)), Effect.result)
					assert.ok(
						Result.isFailure(timedOut) &&
							timedOut.failure._tag === "Unavailable" &&
							timedOut.failure.phase === "deadline",
						`sqlTool maps ${timeoutCode} to Unavailable(deadline)`
					)

					const sqlErr = yield* sqlTool(
						sqlToolSessionOf(
							Effect.succeed({
								origin: "Fresh",
								connection: {
									statement: () =>
										Promise.resolve({
											tag: "Failed" as const,
											failure: failure(SqlStateCode.InsufficientPrivilege)
										}),
									utility: (text) =>
										Promise.resolve({
											tag: "Answered" as const,
											answer: {
												command: Str.startsWith("BEGIN")(text) ? "BEGIN" : "ROLLBACK",
												rows: []
											}
										}),
									copyIn: () => Effect.void,
									key: { tag: "Backend" as const, key: { pid: 1, secret: 2 } }
								},
								release: () => Effect.void
							})
						),
						testTool,
						["SELECT 1"]
					).pipe(Deadline.within(Duration.millis(100)), Effect.result)
					assert.ok(
						Result.isFailure(sqlErr) &&
							sqlErr.failure._tag === "StatementRefused" &&
							sqlErr.failure.code === "42501",
						"sqlTool keeps non-timeout SQL errors as StatementRefused"
					)
				}),
		oracle: {
			kind: "specification",
			name: "PGL-05 hub terminal shutdown / 25P04 deadline phase and sqlTool deadline/BEGIN/timeout contracts"
		},
		kept: [],
		kills: [
			{
				file: "packages/run/src/hub.ts",
				original: "\t\treturn unavailable(endedPhase(failure), sessionGone(failure))",
				replacement: '\t\treturn unavailable("connection", sessionGone(failure))',
				why: "hubFailed misclassifies FATAL 25P04 transaction_timeout as connection loss instead of deadline."
			},
			{
				file: "packages/run/src/hub.ts",
				original:
					'\t\tconst round: Effect.Effect<void, HubError> = Effect.gen(function* () {\n\t\t\tconst current = yield* Ref.get(registry)\n\t\t\tif (current.tag === "Ended") {\n\t\t\t\treturn yield* current.reason\n\t\t\t}\n\t\t\tconst done = yield* Deferred.make<void, HubError>()\n\t\t\tyield* Ref.update(requests, Arr.append(done))\n\t\t\tconst after = yield* Ref.get(registry)\n\t\t\tif (after.tag === "Ended") {\n\t\t\t\tyield* Ref.update(\n\t\t\t\t\trequests,\n\t\t\t\t\tArr.filter((d) => d !== done)\n\t\t\t\t)\n\t\t\t\treturn yield* after.reason\n\t\t\t}\n\t\t\tyield* Queue.offer(kick, undefined)\n\t\t\treturn yield* Deferred.await(done)\n\t\t})',
				replacement:
					"\t\tconst round: Effect.Effect<void, HubError> = Effect.gen(function* () {\n\t\t\tconst done = yield* Deferred.make<void, HubError>()\n\t\t\tyield* Ref.update(requests, Arr.append(done))\n\t\t\tyield* Queue.offer(kick, undefined)\n\t\t\treturn yield* Deferred.await(done)\n\t\t})",
				why: "handle.round hangs forever when called after the hub ended Stale or EngineFault."
			},
			{
				file: "packages/run/src/hub.ts",
				original:
					'\t\t\t\tif (error.value._tag === "EngineFault") {\n\t\t\t\t\tyield* end(error.value)\n\t\t\t\t\treturn yield* Effect.die(error.value)\n\t\t\t\t}',
				replacement: "",
				why: "Hub hot-loops forever on permanent EngineFault instead of ending."
			},
			{
				file: "packages/run/src/sql-tool.ts",
				original:
					'\t\t\t\t\t\t\t\t\tif (ran.answers[0]?.command !== "BEGIN") {\n\t\t\t\t\t\t\t\t\t\treturn Effect.fail(\n\t\t\t\t\t\t\t\t\t\t\tunavailable(\n\t\t\t\t\t\t\t\t\t\t\t\t"server",\n\t\t\t\t\t\t\t\t\t\t\t\t`BEGIN answered ${ran.answers[0]?.command ?? "nothing"}`\n\t\t\t\t\t\t\t\t\t\t\t)\n\t\t\t\t\t\t\t\t\t\t)\n\t\t\t\t\t\t\t\t\t}',
				replacement: "",
				why: "sqlTool ignores a BEGIN that answered another command."
			},
			{
				file: "packages/run/src/sql-tool.ts",
				original: '\t\t\t\t\t\t\t\t\t\t? callClassOf(ran.failure.code) === "Timeout"',
				replacement: '\t\t\t\t\t\t\t\t\t\t? callClassOf(ran.failure.code) === "Deadlock"',
				why: "sqlTool misclassifies server timeouts (57014/55P03) as agent StatementRefused."
			}
		]
	}
)
