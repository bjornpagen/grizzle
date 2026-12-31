/**
 * The interpreter's protocols (packages/run/src/run.ts read, write) against a fake pg connection, over every pipeline
 * the contract tells apart: a call's four messages (BEGIN, the prologue, the statement, COMMIT) all answer ordinarily,
 * or one of them fails (a refusal's SQLSTATE and constraint, a domain CHECK named by its schema, data type and
 * constraint, a table's or another schema's CHECK of the same name, the fence, a catalog change, a server timeout, a
 * session the server ended (FATAL), another server error, a lost connection, silence). Every call ends as the contract's "Errors" table states, sends its messages in
 * protocol order, gives its client back clean only after a success, and asks a cancellation exactly when the server
 * fell silent past the deadline.
 *
 * Oracle: a model (protocol.fixtures.ts modelOf), the contract's classification restated over the drawing alone.
 *
 * Features: each outcome the contract names.
 */

import {
	CopyDb,
	Deadline,
	DenQueue,
	den,
	frozen,
	kit,
	load,
	measureWrite,
	NodeDb,
	principal,
	QueryDb,
	Refused,
	Unavailable,
	wire,
	write,
	type ExpectedArm,
	type ExpectedRefusalStatus,
	type Load,
	type Role,
	type Statement,
	type WakeRequest,
	type Write,
	type WriteError
} from "@bjornpagen/grizzle-run"
import { jsonObject } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import {
	Array as Arr,
	Cause,
	Clock,
	Context,
	Duration,
	Effect,
	Exit,
	FileSystem,
	Layer,
	Option,
	Result,
	String as Str
} from "effect"
import { TestClock } from "effect/testing"
import { backgroundOf, lessorOf } from "#run/lessor.ts"
import { failureOf, pipelinedConnectionOf, type StatementOutcome } from "#run/pg.ts"
import type { Lease, Session } from "#run/session.ts"
import {
	deadlineMillis,
	login,
	runColdCall,
	runNodeErrnoWrite,
	runUnserved,
	runPostCommitLoad,
	runOverlappingReads,
	runProbe,
	runSnapshotRead,
	type ProbeReads,
	scriptedSnapshot,
	drawingGen,
	modelOf,
	ordinary,
	type Reply,
	runScripted,
	type Sent,
	scriptOf,
	type Situation,
	situationOf,
	situations
} from "#test/unit/run/protocol.fixtures.ts"

/** A login with no loads refuses COPY locally on either host. */
export const aQueryOnlyLoginLeasesNoCopySession = property.exhaust(
	finite((s) => s.draw(element(["LongLived", "Freezable"] as const))),
	{
		needs: {},
		situations: [],
		check: () => (host) =>
			Effect.scoped(
				Effect.gen(function* () {
					const fs = yield* FileSystem.FileSystem
					const directory = yield* fs.makeTempDirectoryScoped()
					const services = yield* Layer.build(
						NodeDb.layer({
							login: { ...login, loadConnections: 0 },
							reach: { tag: "Socket", directory, port: 5432, database: "unused" },
							credential: { tag: "Peer" },
							deploymentId: "query-only",
							host: host === "LongLived" ? { tag: host } : { tag: host, waitUntil: () => undefined }
						})
					)
					const copy = yield* Effect.result(
						Context.get(services, CopyDb.of(login.name)).transport.acquire
					)
					assert.ok(
						Result.isFailure(copy) &&
							copy.failure instanceof Unavailable &&
							copy.failure.detail === "the login declares no load connections",
						"COPY stops before contacting PostgreSQL"
					)
				})
			),
		oracle: { kind: "specification", name: "a query-only login holds no COPY session" },
		box: "both long-lived and freezable Node hosts with no load connections",
		kept: [],
		kills: [
			{
				file: "packages/run/src/layers.ts",
				original: "login.loadConnections === 0",
				replacement: "false",
				why: "The lessor tries to open a session for an undeclared COPY."
			}
		]
	}
)

/** Every call ends as the contract states, in protocol order, its client clean only after a success, cancelled only after silence. */
export const everyCallEndsAsTheContractStatesInProtocolOrderItsClientCleanOnlyAfterASuccessCancelledOnlyAfterSilence =
	property.exhaust(finite(drawingGen), {
		needs: {},
		situations: situations satisfies ReadonlyArray<Reached<Situation>>,
		check: (_, c: Case<Situation>) => (drawing) =>
			Effect.gen(function* () {
				const expected = modelOf(drawing)
				const { outcome, record } = yield* runScripted(
					drawing.call,
					scriptOf(drawing),
					deadlineMillis
				)
				c.note(situationOf(outcome, drawing))
				assert.deepEqual(outcome, expected.outcome, "the outcome the contract states")
				const pipeline = Arr.map(
					Arr.take(
						Arr.filter(record.sent, (s) => s.name !== "s_handshake" && s.name !== "s_lease"),
						5
					),
					(s) => (s.name === "" ? s.text : s.name)
				)
				const statement = drawing.call === "read" ? "s_titles" : "s_align"
				assert.deepEqual(
					pipeline,
					[
						drawing.call === "read"
							? "BEGIN ISOLATION LEVEL READ COMMITTED READ ONLY"
							: "BEGIN ISOLATION LEVEL READ COMMITTED",
						login.callGate.utility,
						"s_prologue",
						statement,
						"COMMIT"
					],
					"one pipeline: BEGIN, the call gate, the prologue, the statement, COMMIT"
				)
				assert.equal(
					record.releases[0] ?? "none",
					outcome.tag === "Value" ? "clean" : "destroy",
					"the call's client goes back clean only after a success"
				)
				assert.equal(
					record.cancels.length > 0,
					expected.cancels,
					"a cancellation exactly after silence"
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the contract's Errors classification restated over the drawn replies"
		},
		box: "a read and a write, each with its pipeline answered ordinarily or with one failure (each server error, a lost connection or silence) at one of its four messages",
		kept: [],
		kills: [
			{
				file: "packages/run/src/run.ts",
				original: "Arr.findFirst(patterns, (p) => p.constraint === target.constraint)",
				replacement: "Arr.findFirst(patterns, () => false)",
				why: "A write's pattern guard (23514 under its pattern's constraint) would read as an unclaimed integrity violation, never the caller's input refused at its path."
			},
			{
				file: "packages/run/src/run.ts",
				original: ": patternRefused(only.path)",
				replacement: ": patternRefused([])",
				why: "A read's invalid pattern (2201B) would be refused naming no input, where the program states the one pattern it takes."
			},
			{
				file: "packages/run/src/run.ts",
				original:
					"\tbegin: connection.utility(beginOf[form]),\n\tgate: connection.utility(callGate.utility)\n",
				replacement:
					"\tgate: connection.utility(callGate.utility),\n\tbegin: connection.utility(beginOf[form])\n",
				why: "The call gate's lock is sent before BEGIN: it runs in its own implicit transaction and is released before the call's snapshot, so a retirement committing in between is never fenced."
			},
			{
				file: "packages/run/src/run.ts",
				original:
					'\t\treturn Effect.fail(new CommitUnknown({ retry: "never", phase: endedPhase(failure) }))',
				replacement:
					'\t\treturn Effect.fail(\n\t\t\tfailure.tag === "Lost"\n\t\t\t\t? unavailable("connection", failure.message)\n\t\t\t\t: new CommitUnknown({ retry: "never", phase: endedPhase(failure) })\n\t\t)',
				why: "A write whose connection was lost after its pipeline left reads as retry-safe, and a retry commits it twice."
			},
			{
				file: "packages/run/src/run.ts",
				original:
					'const settledUnknown = failure.tag === "Lost" || (failure.tag === "Ended" && atCommit)',
				replacement: 'const settledUnknown = failure.tag === "Lost"',
				why: "A session the server ended while answering COMMIT may have committed; reading it as a rollback invites a second commit."
			},
			{
				file: "packages/run/src/pg.ts",
				original: ': severity === "FATAL" || severity === "PANIC"',
				replacement: ': severity === "none"',
				why: "A session the server ended (57P01, 57P05, 25P03, a FATAL 53200, a proxy's XX000 or 08P01) is classified by its code as a statement error: a stale binding or the server's refusal, never the retry-safe Unavailable it is."
			},
			{
				file: "packages/run/src/run.ts",
				original:
					'\t\tcase "Drift":\n\t\t\treturn Option.some({\n\t\t\t\ttag: "Drifted",\n\t\t\t\tsqlstate: sqlStateText(failure.code),\n\t\t\t\tmessage: failure.message\n\t\t\t})\n',
				replacement: '\t\tcase "Drift":\n\t\t\treturn Option.none()\n',
				why: "A catalog change under the client reads as an unavailable server, never as the stale binding it is."
			},
			{
				file: "packages/run/src/run.ts",
				original: 'lease.release(Exit.isSuccess(exit) ? "clean" : "destroy")',
				replacement: 'lease.release("clean")',
				why: "A client whose call failed goes back to the pool with its pipeline's answers still owed."
			}
		]
	})

/**
 * A lease the installation refuses at the handshake (the fence's SQLSTATE and constraint: the binding is not accepted)
 * ends the call Stale with the fence's diagnosis, as a call the prologue's fence refuses does, never Unavailable.
 */
export const aLeaseTheInstallationRefusesAtTheHandshakeIsStaleWithTheDiagnosis = property.exhaust(
	finite((source) => source.draw(element(["read", "write"] as const))),
	{
		needs: {},
		situations: [],
		check: () => (call) =>
			Effect.gen(function* () {
				const script = (sent: Sent): Reply =>
					sent.name === "s_lease"
						? {
								tag: "Server",
								code: "GZ001",
								schema: "",
								dataType: "",
								constraint: "grizzle__fence",
								detail: "",
								fatal: false
							}
						: ordinary(sent)
				const { outcome } = yield* runScripted(call, script, deadlineMillis)
				assert.deepEqual(
					outcome,
					{ tag: "Error", error: "Stale", detail: "Migrated" },
					"Stale, its reason the diagnosis"
				)
			}),
		oracle: {
			kind: "specification",
			name: "packages/run's contract: a binding the installation does not accept is Stale"
		},
		box: "both calls, read and write, whose session's handshake lease the installation refuses",
		kept: [],
		kills: [
			{
				file: "packages/run/src/run.ts",
				original:
					'const diagnoseHandshake = (\n\tsession: Session,\n\te: HandshakeNotAnswered\n): Effect.Effect<never, Stale | EngineFault | Unavailable, Deadline> =>\n\tdiagnose(\n\t\tsession,\n\t\te.ran.tag === "Failed"\n\t\t\t? Option.getOrElse(suspicionOf(session, e.ran.failure), (): Suspicion => ({\n\t\t\t\t\ttag: "Fenced"\n\t\t\t\t}))\n\t\t\t: { tag: "Fenced" }\n\t)',
				replacement:
					'const diagnoseHandshake = (\n\t_session: Session,\n\t_e: HandshakeNotAnswered\n): Effect.Effect<never, Stale | EngineFault | Unavailable, Deadline> =>\n\tEffect.fail(unavailable("handshake", "the lease was refused"))',
				why: "A lease the installation refuses reads as an unavailable server, never as the stale binding it is."
			}
		]
	}
)

/** The leader's deadline in the shared-handshake cases: longer than every follower's. */
const leaderMillis = 10_000

/**
 * A cold session's follower waiting on the handshake another call sent ends at its own deadline, Unavailable past the
 * deadline, while the leader still waits on its own, and sends nothing; the leader then ends at its own.
 */
export const aFollowerWaitingOnAnotherCallsHandshakeEndsAtItsOwnDeadline = property.exhaust(
	finite((source) => source.draw(element([1, 200, 5_000] as const))),
	{
		needs: {},
		situations: [],
		check: () => (followerMillis) =>
			Effect.gen(function* () {
				const run = yield* runOverlappingReads(leaderMillis, followerMillis, "Shared")
				assert.deepEqual(
					run.follower,
					{ tag: "Error", error: "Unavailable", detail: "deadline" },
					"the follower's end"
				)
				assert.ok(run.followerFirst, "the follower ends while the leader still waits")
				assert.equal(run.followerSent, 0, "the follower sends nothing")
				assert.equal(run.leader.tag, "Error", "the leader's handshake is never answered")
				const isolated = yield* runOverlappingReads(leaderMillis, followerMillis, "PerRequest")
				assert.ok(
					isolated.followerFirst,
					"a Worker request finishes while another handshake is pending"
				)
				assert.ok(isolated.followerSent > 0, "the Worker sends its own handshake")
				assert.equal(isolated.follower.tag, "Value", "independent request can read")
				assert.equal(isolated.leader.tag, "Error", "the stalled handshake still times out")
			}),
		oracle: {
			kind: "specification",
			name: "packages/run's deadline: each call keeps its own, including while another call opens the session"
		},
		box: "two reads on one cold session whose handshake the server never answers, the follower's deadline 1, 200 or 5,000 ms, the leader's 10,000 ms",
		kept: [],
		kills: [
			{
				file: "packages/run/src/run.ts",
				original:
					'\twaitWithin(Deferred.await(answer), "the handshake did not finish by the deadline")',
				replacement: "\tDeferred.await(answer)",
				why: "A follower waits on another call's handshake past its own deadline, until the leader's ends."
			}
		]
	}
)

/**
 * A read at its snapshot runs in one REPEATABLE READ READ ONLY transaction whose pipeline reads the snapshot after the
 * statement and before COMMIT, and answers the rows with that snapshot's text.
 */
export const aReadAtItsSnapshotReadsTheSnapshotInItsOwnTransaction = property.exhaust(
	finite((source) => source.draw(element(["warm"] as const))),
	{
		needs: {},
		situations: [],
		check: () => () =>
			Effect.gen(function* () {
				const run = yield* runSnapshotRead
				assert.deepEqual(run.outcome, { tag: "Value", value: ["a", "b"] }, "the read's rows")
				assert.equal(run.snapshot, scriptedSnapshot, "the snapshot it was read at")
				const pipeline = Arr.map(
					Arr.filter(run.sent, (s) => s.name !== "s_handshake" && s.name !== "s_lease"),
					(s) => (s.name === "" ? s.text : s.name)
				)
				assert.deepEqual(
					pipeline,
					[
						"BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
						login.callGate.utility,
						"s_prologue",
						"s_titles",
						"SELECT pg_catalog.pg_current_snapshot()::text",
						"COMMIT"
					],
					"one pipeline, the snapshot read after the statement and before COMMIT"
				)
			}),
		oracle: {
			kind: "specification",
			name: "packages/run's readAtSnapshot: one REPEATABLE READ transaction, its snapshot read before COMMIT"
		},
		box: "the titles read at its snapshot on a cold session of the ordinary scripted server",
		kept: [],
		kills: [
			{
				file: "packages/run/src/run.ts",
				original: '	snapshot: "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"',
				replacement: '	snapshot: "BEGIN READ ONLY"',
				why: "A read at its snapshot runs under READ COMMITTED, so a transaction may commit between its rows and its snapshot."
			}
		]
	}
)

/**
 * The cache probe refuses a binding whose two reads answer one count (it caches reads), passes one whose reads answer
 * the bump, and dies on a read of no row: a broken answer is never a probe passed.
 */
export const theCacheProbeRefusesACachedReadAndNeverPassesOnAMissingRow = property.exhaust(
	finite((source) =>
		source.draw(element(["a bumped count", "one count twice", "no row"] as const))
	),
	{
		box: "the probe's two reads: a bumped count, one count twice, no row",
		needs: {},
		situations: ["a bumped count", "one count twice", "no row"] satisfies ReadonlyArray<
			Reached<ProbeReads>
		>,
		check: (_, c: Case<ProbeReads>) => (reads) =>
			Effect.gen(function* () {
				c.note(reads)
				const ended = yield* runProbe(reads)
				assert.equal(
					ended,
					reads === "a bumped count" ? "passed" : reads === "one count twice" ? "cache" : "defect",
					reads
				)
			}),
		oracle: { kind: "specification", name: "packages/run/src/run.ts probeCache" },
		kept: [],
		kills: [
			{
				file: "packages/run/src/run.ts",
				original: "\tconst [cell, ...rest] = row ?? []\n",
				replacement: '\tconst [cell = "", ...rest] = row ?? []\n',
				why: "A read of no row reads as an empty count, so a binding that answers nothing reads as one that caches, never as the broken answer it is."
			}
		]
	}
)

/** The statement of each call whose failure a case scripts: the read's and the write's own. */
const ownStatement = (call: "read" | "write"): string => (call === "read" ? "s_titles" : "s_align")

/**
 * An integrity violation no refusal of the call claims, on an installation whose diagnosis accepts the binding while
 * ready (`Behind`), is a defect (UnclaimedViolation), never Stale: Stale lets a caller close its writes, and nothing
 * about the binding is stale. A fenced or drifted call's `Behind` stays Stale (the lease case above, the model).
 */
export const anUnclaimedViolationOnAServingInstallationIsADefectNeverStale = property.exhaust(
	finite((source) => source.draw(element(["read", "write"] as const))),
	{
		needs: {},
		situations: [],
		check: () => (call) =>
			Effect.gen(function* () {
				const script = (sent: Sent): Reply =>
					sent.name === ownStatement(call)
						? {
								tag: "Server",
								code: "23505",
								schema: "qti",
								dataType: "",
								constraint: "unclaimed_key",
								detail: "",
								fatal: false
							}
						: sent.name === "s_diagnose"
							? { tag: "Ok", command: "SELECT", rows: [["Behind"]] }
							: ordinary(sent)
				const { outcome } = yield* runScripted(call, script, deadlineMillis)
				assert.equal(outcome.tag, "Error", "the call fails")
				assert.equal(
					outcome.tag === "Error" ? outcome.error : "",
					"Defect",
					"a defect, never Stale"
				)
				assert.ok(
					outcome.tag === "Error" && Str.includes("UnclaimedViolation")(outcome.detail),
					"the defect names the unclaimed violation"
				)
			}),
		oracle: {
			kind: "specification",
			name: "QTI-NEXT-GAPS R3: a constraint violation no refusal claims is a Defect, never Stale"
		},
		box: "both calls, read and write, whose own statement fails 23505 under a constraint no refusal claims",
		kept: [],
		kills: [
			{
				file: "packages/run/src/run.ts",
				original:
					'\t\t\t\tcase "Unclaimed":\n\t\t\t\t\treturn Effect.die(new UnclaimedViolation({ violation: suspicion.violation }))\n',
				replacement:
					'\t\t\t\tcase "Unclaimed":\n\t\t\t\t\treturn Effect.fail(new Stale({ reason }))\n',
				why: "An unclaimed violation reads as a stale binding, which closes a caller's writes for a compiler defect."
			}
		]
	}
)

/**
 * A write's expected constraint arm is an outcome, never a refusal: its own statement failing under a declared
 * `(sqlstate, constraint)` pair (`23505`, `23514`, `23503`, `23P01`) answers that arm as the call's value; another
 * constraint or a mismatched SQLSTATE stays a refusal or fault.
 */
export const anExpectedConflictAnswersItsArmAndNoOtherConstraintDoes = property.exhaust(
	finite((source) => ({
		code: source.draw(element(["23505", "23514", "23503", "23P01"] as const)),
		constraint: source.draw(
			element([
				"alignment_turn",
				"alignment_score_check",
				"alignment_doc_fkey",
				"alignment_period_excl",
				"alignment_pkey"
			] as const)
		)
	})),
	{
		needs: {},
		situations: [],
		check:
			() =>
			({ code, constraint }) =>
				Effect.gen(function* () {
					const script = (sent: Sent): Reply =>
						sent.name === "s_align"
							? {
									tag: "Server",
									code,
									schema: "qti",
									dataType: "",
									constraint,
									detail: "i_1",
									fatal: false
								}
							: ordinary(sent)
					const { outcome } = yield* runScripted("write", script, deadlineMillis)
					const matchedArm =
						code === "23505" && constraint === "alignment_turn"
							? "busy"
							: code === "23514" && constraint === "alignment_score_check"
								? "badScore"
								: code === "23503" && constraint === "alignment_doc_fkey"
									? "missingDoc"
									: code === "23P01" && constraint === "alignment_period_excl"
										? "overlap"
										: ""
					assert.deepEqual(
						outcome,
						matchedArm !== ""
							? { tag: "Value", value: matchedArm }
							: code === "23505" && constraint === "alignment_pkey"
								? { tag: "Error", error: "Refused", detail: "Alignment.key Confirmed i_1" }
								: { tag: "Error", error: "Stale", detail: "Migrated" },
						"the expected (sqlstate, constraint) answers its arm; any other pair stays a refusal or diagnosed failure"
					)
				}),
		oracle: {
			kind: "specification",
			name: "run.write maps exact (sqlstate, constraint) pairs across 23505, 23514, 23503, 23P01 to their declared expected arm and leaves all others refused"
		},
		box: "every (sqlstate, constraint) pair over the four constraint SQLSTATEs and four declared expected constraints plus a refusal key",
		kept: [],
		kills: [
			{
				file: "packages/run/src/run.ts",
				original: ": e.sqlstate === failure.code.tag && e.constraint === target.constraint",
				replacement: ": e.constraint === target.constraint",
				why: "Ignoring sqlstate matches an arm even when a different SQLSTATE fired under the same constraint name."
			},
			{
				file: "packages/run/src/run.ts",
				original: ": e.sqlstate === failure.code.tag && e.constraint === target.constraint",
				replacement: ': failure.code.tag === "23505" && e.constraint === target.constraint',
				why: "Hardcoding 23505 drops CHECK (23514), FK (23503) and exclusion (23P01) expected arms."
			}
		]
	}
)

/** A caller's pattern ARE refuses (2201B, a read's pattern parameter) is the input's refusal, never Unavailable. */
export const aPatternTheServerRefusesIsTheInputsRefusal = property.exhaust(
	finite((source) => source.draw(element(["read", "write"] as const))),
	{
		needs: {},
		situations: [],
		check: () => (call) =>
			Effect.gen(function* () {
				const script = (sent: Sent): Reply =>
					sent.name === ownStatement(call)
						? {
								tag: "Server",
								code: "2201B",
								schema: "",
								dataType: "",
								constraint: "",
								detail: "",
								fatal: false
							}
						: ordinary(sent)
				const { outcome } = yield* runScripted(call, script, deadlineMillis)
				assert.equal(
					outcome.tag === "Error" ? outcome.error : "",
					"InputRefused",
					"the input's refusal"
				)
			}),
		oracle: {
			kind: "specification",
			name: "QTI-NEXT-GAPS R1: an invalid caller regex (2201B) answers the caller's 400, a typed input refusal"
		},
		box: "both calls, read and write, whose own statement fails 2201B",
		kept: [],
		kills: [
			{
				file: "packages/run/src/run.ts",
				original: '\t\tcase SqlStateCode.InvalidRegularExpression:\n\t\t\treturn "Pattern"\n',
				replacement: '\t\tcase SqlStateCode.InvalidRegularExpression:\n\t\t\treturn "Server"\n',
				why: "An invalid caller pattern reads as an unavailable server, losing the caller's 400."
			}
		]
	}
)

/**
 * A statement that meets a catalog it was not prepared against (42P01: here an undefined table the engine itself named
 * wrongly) on an installation whose diagnosis accepts the binding while ready (`Behind`) is the engine's own fault, a
 * typed EngineFault naming the SQLSTATE, never Stale: nothing about the binding is stale. Only the fence's confirmation
 * that the binding is not served (Migrated, Migrating, NotInstalled) makes such a failure Stale (the model's drift case).
 */
export const aDriftCodeOnAServedContractIsAnEngineFaultNeverStale = property.exhaust(
	finite((source) => source.draw(element(["read", "write"] as const))),
	{
		needs: {},
		situations: [],
		check: () => (call) =>
			Effect.gen(function* () {
				const script = (sent: Sent): Reply =>
					sent.name === ownStatement(call)
						? {
								tag: "Server",
								code: "42P01",
								schema: "",
								dataType: "",
								constraint: "",
								detail: "",
								fatal: false
							}
						: sent.name === "s_diagnose"
							? { tag: "Ok", command: "SELECT", rows: [["Behind"]] }
							: ordinary(sent)
				const { outcome } = yield* runScripted(call, script, deadlineMillis)
				assert.deepEqual(
					outcome,
					{ tag: "Error", error: "EngineFault", detail: "42P01" },
					"an EngineFault naming 42P01, never Stale"
				)
			}),
		oracle: {
			kind: "specification",
			name: "qti-pie's report: a 42P01 from an emitter bug must not read as contract drift (Stale Behind)"
		},
		box: "both calls, read and write, whose own statement fails 42P01 on a binding the installation serves",
		kept: [],
		kills: [
			{
				file: "packages/run/src/run.ts",
				original:
					'\t\t\t\tcase "Drifted":\n\t\t\t\t\treturn Effect.fail(\n\t\t\t\t\t\tnew EngineFault({ sqlstate: suspicion.sqlstate, message: suspicion.message })\n\t\t\t\t\t)\n',
				replacement:
					'\t\t\t\tcase "Drifted":\n\t\t\t\t\treturn Effect.fail(new Stale({ reason }))\n',
				why: "An emitter bug's 42P01 reads as a stale contract, telling the caller to redeploy for grizzle's own fault."
			}
		]
	}
)

const fiveCharErrnos = ["EPIPE", "EBADF", "EPERM", "ENXIO", "EINTR", "ESRCH"] as const
const driftSqlStates = ["42501", "42704"] as const
const postReadFaults = ["Lost", "Stale"] as const

/**
 * 5-character Node system errnos (such as `EPIPE`) are classified as `Lost` (yielding `CommitUnknown` on writes, never
 * retry-safe `Unavailable`); `3F000` on handshake diagnoses `Stale(NotInstalled)` and `42501`/`42704` classify as drift;
 * post-COMMIT `load()` `Read`-violating lookup failures preserve the committed outcome as `ConcurrentChange`; `lessorOf`
 * separates idle `end` from forced `destroy`; and `NodeDb.layer` shares `SessionState` between `QueryDb` and `CopyDb`.
 */
export const nodeErrnosMapToLostAndCommitUnknownAndDriftAndPostCommitLoadHold = property.exhaust(
	finite((source) => ({
		errno: source.draw(element(fiveCharErrnos)),
		driftCode: source.draw(element(driftSqlStates)),
		postReadFault: source.draw(element(postReadFaults))
	})),
	{
		needs: {},
		situations: [],
		check:
			() =>
			({ errno, driftCode, postReadFault }) =>
				Effect.scoped(
					Effect.gen(function* () {
						const raw = Object.assign(new Error(`socket ${errno}`), { code: errno })
						assert.deepEqual(
							failureOf(raw),
							{ tag: "Lost", message: `socket ${errno}` },
							`${errno} without PG severity is Lost, never Server`
						)
						const writeOutcome = yield* runNodeErrnoWrite(errno)
						assert.deepEqual(
							writeOutcome,
							{ tag: "Error", error: "CommitUnknown", detail: "connection" },
							`${errno} on a write is CommitUnknown (retry: never), never retry-safe Unavailable`
						)

						const handshake3F000 = yield* runScripted(
							"read",
							(sent) =>
								sent.name === "s_handshake" || sent.name === "s_diagnose"
									? {
											tag: "Server",
											code: "3F000",
											schema: "",
											dataType: "",
											constraint: "",
											detail: "",
											fatal: false
										}
									: ordinary(sent),
							deadlineMillis
						)
						assert.deepEqual(
							handshake3F000.outcome,
							{ tag: "Error", error: "Stale", detail: "NotInstalled" },
							"3F000 during cold handshake diagnoses Stale(NotInstalled)"
						)

						const driftOnServed = yield* runScripted(
							"read",
							(sent) =>
								sent.name === "s_titles"
									? {
											tag: "Server",
											code: driftCode,
											schema: "",
											dataType: "",
											constraint: "",
											detail: "",
											fatal: false
										}
									: sent.name === "s_diagnose"
										? { tag: "Ok", command: "SELECT", rows: [["Behind"]] }
										: ordinary(sent),
							deadlineMillis
						)
						assert.deepEqual(
							driftOnServed.outcome,
							{ tag: "Error", error: "EngineFault", detail: driftCode },
							`${driftCode} on a served contract diagnoses EngineFault, never retry-safe Unavailable`
						)

						const loaded = yield* runPostCommitLoad(postReadFault)
						assert.equal(
							loaded.outcome.tag,
							"Value",
							"committed load never fails with retry-safe Unavailable on post-COMMIT Read lookup error"
						)
						assert.deepEqual(loaded.outcome, {
							tag: "Value",
							value: {
								tag: "committed",
								documents: [
									{ tag: "Applied" },
									{
										tag: "Refused",
										pass: 0,
										refusal: new Refused({
											constraint: "Alignment.item",
											violating: { tag: "ConcurrentChange" }
										})
									}
								]
							}
						})

						const lifecycle: Array<string> = []
						let nextClient = 0
						const lessor = lessorOf<number>(
							{
								open: () => Promise.resolve(++nextClient),
								end: (id) => {
									lifecycle.push(`end:${id}`)
								},
								destroy: (id) => {
									lifecycle.push(`destroy:${id}`)
								},
								watchIdle: () => () => undefined
							},
							{ kind: "none" }
						)
						const cleanClient = yield* lessor.acquire
						assert.equal(cleanClient.origin, "Fresh", "first open has origin Fresh")
						lessor.give(cleanClient.client)
						const failedClient = yield* lessor.acquire
						assert.equal(failedClient.origin, "Fresh", "none-policy second open has origin Fresh")
						lessor.end(failedClient.client)
						assert.deepEqual(
							lifecycle,
							["end:1", "destroy:2"],
							"lessor.give uses graceful end while lessor.end uses forced destroy"
						)

						const fs = yield* FileSystem.FileSystem
						const directory = yield* fs.makeTempDirectoryScoped()
						const services = yield* Layer.build(
							NodeDb.layer({
								login,
								reach: { tag: "Socket", directory, port: 5432, database: "unused" },
								credential: { tag: "Peer" },
								deploymentId: "shared-state",
								host: { tag: "LongLived" }
							})
						)
						const querySession = Context.get(services, QueryDb.of(login.name))
						const copySession = Context.get(services, CopyDb.of(login.name))
						assert.equal(
							querySession.state === copySession.state,
							true,
							"NodeDb.layer shares SessionState between QueryDb and CopyDb"
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "PGL-05 fail-closed PG error classification, drift diagnosis, post-COMMIT load preservation, forced destroy, and shared SessionState"
		},
		box: "5-char Node errnos, 3F000/42501/42704 drift codes, post-COMMIT load Read lookup failures, lessor end vs destroy, and NodeDb.layer state sharing",
		kept: [],
		kills: [
			{
				file: "packages/run/src/pg.ts",
				original: 'return severity === "" || !sqlstatePattern.test(code)',
				replacement: "return code.length !== 5",
				why: "5-character Node errnos like EPIPE misclassify as Server errors and turn write CommitUnknown into retry-safe Unavailable."
			},
			{
				file: "packages/run/src/lessor.ts",
				original: "return { acquire, acquireFresh, give, end: safeDestroy, closeAll }",
				replacement: "return { acquire, acquireFresh, give, end: safeEnd, closeAll }",
				why: "Error/timeout teardown invokes graceful end() on pipelined clients instead of forced destroy(), leaking sockets."
			},
			{
				file: "packages/run/src/layers.ts",
				original:
					"\t\t\t\tconst query: Session = {\n\t\t\t\t\tlogin,\n\t\t\t\t\ttransport: queryTransport,\n\t\t\t\t\tstate\n\t\t\t\t}",
				replacement:
					"\t\t\t\tconst query: Session = {\n\t\t\t\t\tlogin,\n\t\t\t\t\ttransport: queryTransport,\n\t\t\t\t\tstate: freshState()\n\t\t\t\t}",
				why: "QueryDb and CopyDb fail to share SessionState, repeating handshake, lease_binding, and verifier."
			},
			{
				file: "packages/run/src/run.ts",
				original:
					"\t\tcase SqlStateCode.InvalidSchemaName:\n\t\tcase SqlStateCode.InsufficientPrivilege:",
				replacement:
					'\t\tcase SqlStateCode.InvalidSchemaName:\n\t\t\treturn "Server"\n\t\tcase SqlStateCode.InsufficientPrivilege:',
				why: "3F000 during cold handshake returns retry-safe Unavailable instead of diagnosing Stale(NotInstalled)."
			},
			{
				file: "packages/run/src/run.ts",
				original:
					"\t\tconst keys = yield* postCommit\n\t\t\t? readKeys.pipe(\n\t\t\t\t\tEffect.catchTags({\n\t\t\t\t\t\tUnavailable: () => Effect.succeed<ReadonlyArray<Ks[K]>>([]),\n\t\t\t\t\t\tStale: () => Effect.succeed<ReadonlyArray<Ks[K]>>([])\n\t\t\t\t\t})\n\t\t\t\t)\n\t\t\t: readKeys",
				replacement: "\t\tconst keys = yield* readKeys",
				why: "A post-COMMIT Read-violating lookup failure fails an already-committed load with retry-safe Unavailable."
			}
		]
	}
)

export const programMembershipPrecedesAnyDatabaseWork = property.exhaust(
	finite((source) => source.draw(element(["login" as const, "role" as const]))),
	{
		needs: {},
		situations: [],
		check: () => (mismatch) =>
			Effect.gen(function* () {
				const r = yield* runUnserved(mismatch)
				for (const result of [r.rows, r.atSnapshot, r.written]) {
					assert.equal(
						result._tag === "Failure" ? result.failure._tag : "success",
						"NotPermitted",
						"the mismatched caller gets one typed refusal"
					)
				}
				assert.equal(r.sent, 0, "an unserved call sends no SQL")
			}),
		oracle: {
			kind: "specification",
			name: "only a login and role served by the program may make the call"
		},
		box: "a wrong login with the correct role or a wrong role on the correct login",
		kept: [],
		kills: []
	}
)

/**
 * A cold read or write runs its handshake and its own transaction on one leased connection (never opening a second
 * session), skips the Hyperdrive cache probe on direct `Pooled` poolers while still probing `Hyperdrive`, and schedules
 * the background plan verifier strictly after the call finishes and releases its lease.
 */
export const aColdCallReusesItsHandshakeLeaseSkipsCacheProbeWhenPooledAndDefersVerifier =
	property.exhaust(
		finite((source) => ({
			scope: source.draw(element(["PerRequest", "Shared"] as const)),
			pooler: source.draw(element(["Hyperdrive", "Pooled"] as const)),
			call: source.draw(element(["read", "write"] as const))
		})),
		{
			needs: {},
			situations: [],
			check:
				() =>
				({ scope, pooler, call }) =>
					Effect.gen(function* () {
						const run = yield* runColdCall(scope, pooler, call)
						assert.equal(run.outcome.tag, "Value", "cold call succeeds")
						assert.equal(
							run.acquires,
							1,
							"cold call reuses its handshake lease instead of opening a second connection"
						)
						assert.equal(
							run.probeStatements,
							pooler === "Hyperdrive" ? 3 : 0,
							"Hyperdrive runs cacheProbe (read, bump, read); direct Pooled skips it"
						)
						const commitAt = Arr.findFirstIndex(run.events, (e) => e === "commit")
						const releaseAt = Arr.findFirstIndex(run.events, (e) => e === "release:clean")
						const verifyAt = Arr.findFirstIndex(run.events, (e) => e === "verify")
						assert.ok(
							commitAt._tag === "Some" &&
								releaseAt._tag === "Some" &&
								verifyAt._tag === "Some" &&
								verifyAt.value > commitAt.value &&
								verifyAt.value > releaseAt.value,
							`background verifier runs strictly after commit and lease release (${Arr.join(run.events, " -> ")})`
						)
					}),
			oracle: {
				kind: "specification",
				name: "docs/generated-module.md Handshake: single-lease cold call, Hyperdrive-only cache probe, and post-call deferred verifier"
			},
			box: "all 8 combinations of (scope: PerRequest | Shared, pooler: Hyperdrive | Pooled, call: read | write)",
			kept: [],
			kills: [
				{
					file: "packages/run/src/run.ts",
					original: 'if (session.transport.mode.tag === "Hyperdrive") {',
					replacement: 'if (session.transport.mode.tag !== "Direct") {',
					why: "Direct Pooled connections (such as PlanetScale port-6432 PgBouncer) run the Hyperdrive cache probe and contend on the cache_probe row."
				},
				{
					file: "packages/run/src/run.ts",
					original:
						'const scheduleDeferredVerify = (session: Session, pending: DeferredVerify): Effect.Effect<void> =>\n\tpending.tag === "Run" ? session.transport.background(verify(session, pending.mode)) : Effect.void',
					replacement:
						"const scheduleDeferredVerify = (_session: Session, _pending: DeferredVerify): Effect.Effect<void> =>\n\tEffect.void",
					why: "The deferred background plan verifier never runs after a cold call completes."
				}
			]
		}
	)

type OutcomeWriteOut =
	| { readonly tag: "completed"; readonly version: number; readonly row: { readonly ok: boolean } }
	| { readonly tag: "recorded"; readonly pending: boolean; readonly row: { readonly ok: boolean } }
	| { readonly tag: "notOwner" }
	| { readonly tag: "missing" }
	| { readonly tag: "blocked" }
	| { readonly tag: "staleVersion" }
	| { readonly tag: "invalidNote" }
	| { readonly tag: "alreadyApproved" }
	| { readonly tag: "duplicateKey" }

type OutcomeWriteKeys = { readonly "Approval.key": { readonly id: string } }

const outcomeArmOf = (
	arm: "notOwner" | "missing" | "blocked" | "staleVersion" | "invalidNote" | "alreadyApproved",
	status: 200 | ExpectedRefusalStatus
): ExpectedArm<OutcomeWriteOut> => ({
	sqlstate: "GZ006",
	arm,
	status,
	answer: { tag: arm }
})

const outcomeWriteStatement: Statement = {
	name: "s_outcome_write",
	text: "SELECT * FROM w_outcome_write($1)",
	advice: "",
	params: ["text"],
	columns: [{ name: "v", type: "text" }]
}

const outcomeWriteProgram = frozen<
	Write<
		{ readonly id: string },
		OutcomeWriteOut,
		OutcomeWriteKeys,
		"web",
		"author",
		readonly ["Notify"]
	>
>({
	tag: "Write",
	name: "outcomeWrite",
	logins: ["web"],
	roles: ["author"],
	patterns: [],
	calls: {
		author: {
			statement: outcomeWriteStatement,
			encode: (i) => ({ tag: "Encoded", value: [i.id] })
		}
	},
	outcome: (rows) => ({
		tag: "completed",
		version: Number(rows[0]?.[0] ?? "0"),
		row: { ok: true }
	}),
	commitTags: ["completed", "recorded"],
	expected: [
		outcomeArmOf("notOwner", 403),
		outcomeArmOf("missing", 404),
		outcomeArmOf("blocked", 409),
		outcomeArmOf("staleVersion", 412),
		outcomeArmOf("invalidNote", 422),
		outcomeArmOf("alreadyApproved", 200),
		{
			constraint: "approval_unique_key",
			sqlstate: "23505",
			arm: "duplicateKey",
			status: 409,
			answer: { tag: "duplicateKey" }
		}
	],
	refusals: [
		{
			sqlstate: "23505",
			constraint: "approval_pkey",
			id: "Approval.key",
			violating: { tag: "Detail", decode: (d) => [{ id: d }] },
			keyJson: (k) => jsonObject([["id", k.id]])
		}
	],
	footprint: { fixed: 2, perRow: [] },
	wakes: ["Notify"]
})

const outcomeAuthor: Role<"web", "author", { readonly sub: string }, false> = {
	login: "web",
	name: "author",
	dbRole: "r_author",
	admission: { tag: "AllOpen", open: [] },
	readsAttestation: false,
	claims: () => ({ tag: "Encoded", value: { sub: "user_1" } }),
	json: (claims) => `{"sub":"${claims.sub}"}`
}

const outcomeReplyCodes = ["committed", "GZ006", "23505"] as const
const outcomeTargets = [
	"notOwner",
	"missing",
	"blocked",
	"staleVersion",
	"invalidNote",
	"alreadyApproved",
	"approval_unique_key",
	"duplicateKey",
	"approval_pkey",
	"undeclaredArm",
	""
] as const
const outcomeDiagnoses = ["Behind", "Migrated"] as const

const declaredOutcomeArms: ReadonlySet<string> = new Set([
	"notOwner",
	"missing",
	"blocked",
	"staleVersion",
	"invalidNote",
	"alreadyApproved"
])

type NormalizedOutcome =
	| { readonly tag: "Success"; readonly value: unknown }
	| { readonly tag: "Failure"; readonly error: string; readonly detail: string }
	| { readonly tag: "Defect"; readonly detail: string }

const normalizeExit = <A, E extends { readonly _tag: string }>(
	exit: Exit.Exit<A, E>
): NormalizedOutcome =>
	Exit.match(exit, {
		onSuccess: (value): NormalizedOutcome => ({ tag: "Success", value }),
		onFailure: (cause): NormalizedOutcome =>
			cause.pipe(
				Cause.findErrorOption,
				Option.match({
					onNone: (): NormalizedOutcome => ({ tag: "Defect", detail: String(cause) }),
					onSome: (error): NormalizedOutcome => ({
						tag: "Failure",
						error: error._tag,
						detail:
							"constraint" in error && typeof error.constraint === "string"
								? error.constraint
								: "reason" in error && typeof error.reason === "string"
									? error.reason
									: error._tag
					})
				})
			)
	})

const outcomeSessionOf = (
	replyCode: (typeof outcomeReplyCodes)[number],
	targetName: (typeof outcomeTargets)[number],
	diagnosis: (typeof outcomeDiagnoses)[number],
	tasks: Array<Promise<unknown>>
): Session => {
	const statementReply = (name: string): Promise<StatementOutcome> => {
		if (name === outcomeWriteStatement.name) {
			if (replyCode === "committed") {
				return Promise.resolve({
					tag: "Answered",
					answer: { command: "SELECT", rows: [["7"]] }
				})
			}
			return Promise.resolve({
				tag: "Failed",
				failure: failureOf(
					Object.assign(new Error(replyCode), {
						code: replyCode,
						schema: "",
						dataType: "",
						constraint: targetName,
						detail: "row_1",
						severity: "ERROR"
					})
				)
			})
		}
		if (name === login.fence.diagnose.name) {
			return Promise.resolve({
				tag: "Answered",
				answer: { command: "SELECT", rows: [[diagnosis]] }
			})
		}
		return Promise.resolve({
			tag: "Answered",
			answer: { command: "SELECT", rows: [["1"]] }
		})
	}
	const utilityReply = (text: string): Promise<StatementOutcome> => {
		if (Str.startsWith("SELECT schemaname")(text)) {
			return Promise.resolve({
				tag: "Answered",
				answer: { command: "SELECT", rows: [] }
			})
		}
		return Promise.resolve({
			tag: "Answered",
			answer: {
				command: Str.startsWith("BEGIN")(text)
					? "BEGIN"
					: Str.startsWith("LOCK TABLE")(text)
						? "LOCK"
						: text,
				rows: []
			}
		})
	}
	const lease: Lease = {
		origin: "Fresh",
		connection: {
			statement: (name) => statementReply(name),
			utility: (text) => utilityReply(text),
			copyIn: () => Effect.void,
			key: { tag: "Pooled" }
		},
		release: () => Effect.void
	}
	return {
		login,
		transport: {
			mode: { tag: "Pooled" },
			acquire: Effect.succeed(lease),
			acquireFresh: Effect.succeed(lease),
			background: backgroundOf({
				tag: "Freezable",
				waitUntil: (task) => {
					tasks.push(task)
				}
			}),
			deploymentId: "outcome-arms-unit"
		},
		state: {
			scope: "PerRequest",
			facts: { tag: "Known", value: { mode: "Off", recorded: "Off", lockShare: 64 } }
		}
	}
}

/**
 * SQLSTATE `GZ006` whose `CONSTRAINT` names a declared pre-state outcome arm answers that arm's `{ tag: arm }` on the
 * success channel with zero Den wakes; `GZ006` naming no declared arm of the program dies as `UnclaimedViolation` on a
 * serving installation (`Behind`) or fails `Stale` on a migrated one, never succeeding; constraint SQLSTATEs never
 * cross-match `GZ006` arms or vice versa; and `measureWrite` agrees with `write` for every case.
 */
export const outcomeArmGZ006MatchesDeclaredArmsFailsLoudlyWhenUnmatchedAndMeasureWriteAgrees =
	property.exhaust(
		finite((source) => ({
			replyCode: source.draw(element(outcomeReplyCodes)),
			targetName: source.draw(element(outcomeTargets)),
			diagnosis: source.draw(element(outcomeDiagnoses))
		})),
		{
			needs: {},
			situations: [],
			check:
				() =>
				({ replyCode, targetName, diagnosis }) =>
					Effect.gen(function* () {
						const who = principal(outcomeAuthor, { sub: "user_1" })
						const writeTasks: Array<Promise<unknown>> = []
						const writeRings: Array<ReadonlyArray<WakeRequest>> = []
						const writeSession = outcomeSessionOf(replyCode, targetName, diagnosis, writeTasks)
						const measureTasks: Array<Promise<unknown>> = []
						const measureSession = outcomeSessionOf(replyCode, targetName, diagnosis, measureTasks)
						const writeExit = yield* write(outcomeWriteProgram, { id: "d_1" }, who).pipe(
							Deadline.within(Duration.millis(deadlineMillis)),
							Effect.provideService(QueryDb.of("web"), writeSession),
							Effect.provideService(DenQueue, {
								ring: (batch) =>
									Effect.sync(() => {
										writeRings.push(batch)
									})
							}),
							Effect.exit
						)
						yield* Effect.forEach(writeTasks, (t) => Effect.promise(() => t))
						const measureExit = yield* measureWrite(outcomeWriteProgram, { id: "d_1" }, who).pipe(
							Deadline.within(Duration.millis(deadlineMillis)),
							Effect.provideService(QueryDb.of("web"), measureSession),
							Effect.exit
						)
						const writeOutcome = normalizeExit(writeExit)
						const measureOutcome = normalizeExit(measureExit)

						if (replyCode === "committed") {
							const expectedValue = { tag: "completed", version: 7, row: { ok: true } }
							assert.deepEqual(
								writeOutcome,
								{ tag: "Success", value: expectedValue },
								"committed write succeeds with armed commit output"
							)
							assert.deepEqual(
								measureOutcome,
								{ tag: "Success", value: { output: expectedValue, tables: [] } },
								"measureWrite agrees on committed output"
							)
							assert.equal(writeRings.length, 1, "committed armed write rings Den wakes once")
							return
						}

						assert.equal(
							writeRings.length,
							0,
							`${replyCode}/${targetName}: rolled-back write never rings Den wakes`
						)

						if (replyCode === "GZ006" && declaredOutcomeArms.has(targetName)) {
							const expectedValue = { tag: targetName }
							assert.deepEqual(
								writeOutcome,
								{ tag: "Success", value: expectedValue },
								`GZ006 ${targetName} answers its arm on success channel`
							)
							assert.deepEqual(
								measureOutcome,
								{ tag: "Success", value: { output: expectedValue, tables: [] } },
								`measureWrite agrees with write on GZ006 ${targetName}`
							)
							return
						}

						if (replyCode === "23505" && targetName === "approval_unique_key") {
							const expectedValue = { tag: "duplicateKey" }
							assert.deepEqual(
								writeOutcome,
								{ tag: "Success", value: expectedValue },
								"23505 constraint-backed expected arm answers its arm"
							)
							assert.deepEqual(
								measureOutcome,
								{ tag: "Success", value: { output: expectedValue, tables: [] } },
								"measureWrite agrees with write on constraint-backed expected arm"
							)
							return
						}

						if (replyCode === "23505" && targetName === "approval_pkey") {
							const expectedFailure: NormalizedOutcome = {
								tag: "Failure",
								error: "Refused",
								detail: "Approval.key"
							}
							assert.deepEqual(writeOutcome, expectedFailure, "declared refusal stays Refused")
							assert.deepEqual(
								measureOutcome,
								expectedFailure,
								"measureWrite agrees with write on Refused"
							)
							return
						}

						if (diagnosis === "Behind") {
							assert.equal(
								writeOutcome.tag,
								"Defect",
								`unmatched ${replyCode}/${targetName} on Behind dies loudly`
							)
							assert.ok(
								writeOutcome.tag === "Defect" &&
									Str.includes("UnclaimedViolation")(writeOutcome.detail),
								"unmatched GZ006/constraint on Behind dies with UnclaimedViolation"
							)
							assert.equal(
								measureOutcome.tag,
								"Defect",
								`measureWrite agrees: unmatched ${replyCode}/${targetName} on Behind dies loudly`
							)
							assert.ok(
								measureOutcome.tag === "Defect" &&
									Str.includes("UnclaimedViolation")(measureOutcome.detail),
								"measureWrite dies with UnclaimedViolation on Behind"
							)
							return
						}

						const expectedStale: NormalizedOutcome = {
							tag: "Failure",
							error: "Stale",
							detail: "Migrated"
						}
						assert.deepEqual(
							writeOutcome,
							expectedStale,
							`unmatched ${replyCode}/${targetName} on Migrated fails Stale`
						)
						assert.deepEqual(
							measureOutcome,
							expectedStale,
							`measureWrite agrees with write on Migrated`
						)
					}).pipe(Effect.provideServiceEffect(Clock.Clock, TestClock.make()), Effect.scoped),
			oracle: {
				kind: "specification",
				name: "packages/run expectedOf, write and measureWrite: GZ006 matches declared pre-state arms only, fails loudly when unmatched, rings wakes only on commit, and write/measureWrite agree"
			},
			box: "all 66 combinations of (replyCode: committed | GZ006 | 23505) x 11 target names x (diagnosis: Behind | Migrated)",
			kept: [],
			kills: [
				{
					file: "packages/run/src/run.ts",
					original:
						"e.sqlstate === SqlStateCode.OutcomeArmRefused\n\t\t\t\t? failure.code.tag === SqlStateCode.OutcomeArmRefused && e.arm === target.constraint\n\t\t\t\t: e.sqlstate === failure.code.tag && e.constraint === target.constraint",
					replacement:
						"e.sqlstate === SqlStateCode.OutcomeArmRefused\n\t\t\t\t? false\n\t\t\t\t: e.sqlstate === failure.code.tag && e.constraint === target.constraint",
					why: "Dropping the GZ006 branch makes every pre-state outcome arm fail as an unclaimed violation instead of answering its arm."
				},
				{
					file: "packages/run/src/run.ts",
					original:
						"failure.code.tag === SqlStateCode.OutcomeArmRefused && e.arm === target.constraint",
					replacement: "e.arm === target.constraint",
					why: "Omitting the GZ006 SQLSTATE check lets a 23505 constraint failure whose constraint name matches a pre-state arm name answer that arm."
				},
				{
					file: "packages/run/src/run.ts",
					original:
						"failure.code.tag === SqlStateCode.OutcomeArmRefused && e.arm === target.constraint",
					replacement: "failure.code.tag === SqlStateCode.OutcomeArmRefused",
					why: "Omitting the arm-name match makes an unmatched GZ006 silently succeed with the first pre-state arm instead of failing loudly."
				},
				{
					file: "packages/run/src/measure.ts",
					original:
						"const met = expectedOf(program.expected, ran.failure)\n\t\t\t\t\t\tif (Option.isSome(met)) {\n\t\t\t\t\t\t\treturn { output: met.value, tables: [] }\n\t\t\t\t\t\t}",
					replacement:
						"const met = Option.none<O>()\n\t\t\t\t\t\tif (Option.isSome(met)) {\n\t\t\t\t\t\t\treturn { output: met.value, tables: [] }\n\t\t\t\t\t\t}",
					why: "Skipping expectedOf in measureWrite makes measureWrite disagree with write on both GZ006 outcome arms and constraint expected arms."
				}
			]
		}
	)

const denBindModes = ["plain", "armed"] as const
const denBindEndings = [
	"commitFirst",
	"commitSecond",
	"unchanged200",
	"refused409",
	"constraint200",
	"nonCommitTag"
] as const

type DenEndAnswer =
	| { readonly tag: "committed"; readonly row: den.HolderEndRow }
	| { readonly tag: "completed"; readonly version: number; readonly row: den.HolderEndRow }
	| { readonly tag: "recorded"; readonly pending: boolean; readonly row: den.HolderEndRow }
	| { readonly tag: "alreadyApproved" }
	| { readonly tag: "blocked" }
	| { readonly tag: "busy" }

const denOutcomeArm = <T extends "alreadyApproved" | "blocked">(
	arm: T,
	status: 200 | ExpectedRefusalStatus
): ExpectedArm<{ readonly tag: T }> => ({
	sqlstate: "GZ006",
	arm,
	status,
	answer: { tag: arm }
})

const denConstraintArm = (
	constraint: string,
	arm: "busy",
	status: 200 | ExpectedRefusalStatus
): ExpectedArm<DenEndAnswer> => ({
	constraint,
	sqlstate: "23505",
	arm,
	status,
	answer: { tag: arm }
})

const denBindExpected: ReadonlyArray<ExpectedArm<DenEndAnswer>> = [
	denOutcomeArm("alreadyApproved", 200),
	denOutcomeArm("blocked", 409),
	denConstraintArm("turn_key", "busy", 200)
]

const denBindStatement: Statement = {
	name: "s_den_end_write",
	text: "SELECT * FROM w_den_end($1)",
	advice: "",
	params: ["text"],
	columns: [{ name: "v", type: "text" }]
}

/**
 * `den.bindExpected` and `den.bind` treat an answer as committed iff its tag is in `program.commitTags` when declared,
 * else `"committed"`; an unchanged or refused pre-state arm (`GZ006`) or expected constraint arm never wakes a flow
 * observer and routes to `onExpected`.
 */
export const denCommittedUsesCommitTagsWhenPresentAndNeverWakesOnRefusedOrUnchangedArms =
	property.exhaust(
		finite((source) => ({
			mode: source.draw(element(denBindModes)),
			ending: source.draw(element(denBindEndings))
		})),
		{
			needs: {},
			situations: [],
			check:
				() =>
				({ mode, ending }) =>
					Effect.gen(function* () {
						const who = principal(outcomeAuthor, { sub: "user_1" })
						const doneRow: den.HolderEndRow = { ended: [{ how: "done" }], leaseLost: [] }
						const lostRow: den.HolderEndRow = { ended: [], leaseLost: [{}] }
						const baseWrite = {
							tag: "Write" as const,
							name: mode === "armed" ? "endArmed" : "endPlain",
							logins: ["web"] as const,
							roles: ["author"] as const,
							patterns: [] as const,
							calls: {
								author: {
									statement: denBindStatement,
									encode: (i: { readonly id: string }) => ({
										tag: "Encoded" as const,
										value: [i.id]
									})
								}
							},
							outcome: (): DenEndAnswer => {
								if (ending === "nonCommitTag") {
									return mode === "armed"
										? { tag: "committed", row: doneRow }
										: { tag: "completed", version: 1, row: doneRow }
								}
								if (mode === "armed") {
									return ending === "commitFirst"
										? { tag: "completed", version: 7, row: doneRow }
										: { tag: "recorded", pending: true, row: lostRow }
								}
								return ending === "commitFirst"
									? { tag: "committed", row: doneRow }
									: { tag: "committed", row: lostRow }
							},
							expected: denBindExpected,
							refusals: [] as const,
							footprint: { fixed: 2, perRow: [] },
							wakes: ["Notify"] as const
						}
						const program: Write<
							{ readonly id: string },
							DenEndAnswer,
							Record<string, never>,
							"web",
							"author",
							readonly ["Notify"]
						> = mode === "armed"
							? { ...baseWrite, commitTags: ["completed", "recorded"] as const }
							: baseWrite

						const tasks: Array<Promise<unknown>> = []
						const rings: Array<ReadonlyArray<WakeRequest>> = []
						const session = ((): Session => {
							const lease: Lease = {
								origin: "Fresh",
								connection: {
									statement: (name) => {
										if (name === denBindStatement.name) {
											if (ending === "unchanged200") {
												return Promise.resolve({
													tag: "Failed",
													failure: failureOf(
														Object.assign(new Error("GZ006"), {
															code: "GZ006",
															schema: "",
															dataType: "",
															constraint: "alreadyApproved",
															detail: "",
															severity: "ERROR"
														})
													)
												})
											}
											if (ending === "refused409") {
												return Promise.resolve({
													tag: "Failed",
													failure: failureOf(
														Object.assign(new Error("GZ006"), {
															code: "GZ006",
															schema: "",
															dataType: "",
															constraint: "blocked",
															detail: "",
															severity: "ERROR"
														})
													)
												})
											}
											if (ending === "constraint200") {
												return Promise.resolve({
													tag: "Failed",
													failure: failureOf(
														Object.assign(new Error("23505"), {
															code: "23505",
															schema: "",
															dataType: "",
															constraint: "turn_key",
															detail: "",
															severity: "ERROR"
														})
													)
												})
											}
										}
										return Promise.resolve({
											tag: "Answered",
											answer: { command: "SELECT", rows: [["1"]] }
										})
									},
									utility: (text) =>
										Promise.resolve({
											tag: "Answered",
											answer: {
												command: Str.startsWith("BEGIN")(text)
													? "BEGIN"
													: Str.startsWith("LOCK TABLE")(text)
														? "LOCK"
														: text,
												rows: []
											}
										}),
									copyIn: () => Effect.void,
									key: { tag: "Pooled" }
								},
								release: () => Effect.void
							}
							return {
								login,
								transport: {
									mode: { tag: "Pooled" },
									acquire: Effect.succeed(lease),
									acquireFresh: Effect.succeed(lease),
									background: backgroundOf({
										tag: "Freezable",
										waitUntil: (task) => {
											tasks.push(task)
										}
									}),
									deploymentId: "den-commit-tags"
								},
								state: {
									scope: "PerRequest",
									facts: { tag: "Known", value: { mode: "Off", recorded: "Off", lockShare: 64 } }
								}
							}
						})()

						const fallbackSeen: Array<string> = []
						const bound = den.bindExpected(program, { id: "d_1" }, (answer) => {
							fallbackSeen.push(answer.tag)
							return () => Effect.succeed<den.EndOutcome>({ tag: "ended", how: "failed" })
						})
						const outcome = yield* bound(who).pipe(
							Deadline.within(Duration.millis(deadlineMillis)),
							Effect.provideService(QueryDb.of("web"), session),
							Effect.provideService(CopyDb.of("web"), session),
							Effect.provideService(DenQueue, {
								ring: (batch) =>
									Effect.sync(() => {
										rings.push(batch)
									})
							})
						)
						yield* Effect.forEach(tasks, (t) => Effect.promise(() => t))

						if (ending === "commitFirst") {
							assert.deepEqual(
								outcome,
								{ tag: "ended", how: "done" },
								`${mode}/commitFirst commits`
							)
							assert.deepEqual(fallbackSeen, [], `${mode}/commitFirst never invokes onExpected`)
							assert.equal(rings.length, 1, `${mode}/commitFirst rings Den wakes once`)
							const directBindProgram: Write<
								{ readonly id: string },
								den.HolderEndRow | { readonly tag: "completed"; readonly row: den.HolderEndRow },
								Record<string, never>,
								"web",
								"author",
								readonly []
							> = mode === "armed"
								? {
										...baseWrite,
										expected: [],
										wakes: [],
										commitTags: ["completed", "recorded"] as const,
										outcome: () => ({ tag: "completed" as const, row: doneRow })
									}
								: {
										...baseWrite,
										expected: [],
										wakes: [],
										outcome: () => doneRow
									}
							const directOutcome = yield* den
								.bind(directBindProgram, { id: "d_1" })(who)
								.pipe(
									Deadline.within(Duration.millis(deadlineMillis)),
									Effect.provideService(QueryDb.of("web"), session),
									Effect.provideService(CopyDb.of("web"), session)
								)
							assert.deepEqual(
								directOutcome,
								{ tag: "ended", how: "done" },
								`${mode}/den.bind extracts HolderEndRow`
							)
							if (mode === "armed") {
								type StrictArmedOut =
									| {
											readonly tag: "completed"
											readonly version: number
											readonly row: den.HolderEndRow
									  }
									| {
											readonly tag: "recorded"
											readonly pending: boolean
											readonly row: den.HolderEndRow
									  }
									| { readonly tag: "alreadyApproved" }
									| { readonly tag: "blocked" }
								const strictArmed = frozen<
									Write<
										{ readonly id: string },
										StrictArmedOut,
										Record<string, never>,
										"web",
										"author",
										readonly []
									>
								>({
									...baseWrite,
									wakes: [],
									commitTags: ["completed", "recorded"] as const,
									outcome: () => ({ tag: "completed" as const, version: 7, row: doneRow }),
									expected: [denOutcomeArm("alreadyApproved", 200), denOutcomeArm("blocked", 409)]
								})
								const strictOut = yield* den
									.bindExpected(strictArmed, { id: "d_1" }, (answer) => {
										const narrowed: "alreadyApproved" | "blocked" = answer.tag
										return () =>
											Effect.succeed<den.EndOutcome>({
												tag: "ended",
												how: narrowed === "blocked" ? "failed" : "done"
											})
									})(who)
									.pipe(
										Deadline.within(Duration.millis(deadlineMillis)),
										Effect.provideService(QueryDb.of("web"), session),
										Effect.provideService(CopyDb.of("web"), session)
									)
								assert.deepEqual(
									strictOut,
									{ tag: "ended", how: "done" },
									"armed bindExpected narrows onExpected to non-committed arms"
								)
							}
							return
						}
						if (ending === "commitSecond") {
							assert.deepEqual(outcome, { tag: "leaseLost" }, `${mode}/commitSecond reads row`)
							assert.deepEqual(fallbackSeen, [], `${mode}/commitSecond never invokes onExpected`)
							assert.equal(rings.length, 1, `${mode}/commitSecond rings Den wakes once`)
							return
						}
						if (ending === "nonCommitTag") {
							assert.deepEqual(
								fallbackSeen,
								[mode === "armed" ? "committed" : "completed"],
								`${mode}/nonCommitTag is not treated as committed`
							)
							if (mode === "armed") {
								const badBindProgram = frozen<
									Write<
										{ readonly id: string },
										{ readonly tag: string; readonly row: den.HolderEndRow },
										Record<string, never>,
										"web",
										"author",
										readonly []
									>
								>({
									...baseWrite,
									expected: [],
									wakes: [],
									commitTags: ["completed", "recorded"] as const,
									outcome: () => ({ tag: "committed", row: doneRow })
								})
								const badBindExit = yield* den
									.bind(badBindProgram, { id: "d_1" })(who)
									.pipe(
										Deadline.within(Duration.millis(deadlineMillis)),
										Effect.provideService(QueryDb.of("web"), session),
										Effect.provideService(CopyDb.of("web"), session),
										Effect.exit
									)
								assert.ok(Exit.isFailure(badBindExit), "den.bind dies on tag outside commitTags")
							}
							return
						}
						const expectedArmTag =
							ending === "unchanged200"
								? "alreadyApproved"
								: ending === "refused409"
									? "blocked"
									: "busy"
						assert.deepEqual(
							fallbackSeen,
							[expectedArmTag],
							`${mode}/${ending} dispatches to onExpected with exact arm tag`
						)
						assert.deepEqual(
							outcome,
							{ tag: "ended", how: "failed" },
							`${mode}/${ending} returns fallback outcome`
						)
						assert.equal(rings.length, 0, `${mode}/${ending} never wakes a Den observer`)
					}).pipe(Effect.provideServiceEffect(Clock.Clock, TestClock.make()), Effect.scoped),
			oracle: {
				kind: "specification",
				name: "packages/run/src/den.ts bindExpected: committed iff tag is in commitTags (when declared) else 'committed'; pre-state refused/unchanged arms never wake observers"
			},
			box: "all 12 combinations of (mode: plain | armed) x (ending: commitFirst | commitSecond | unchanged200 | refused409 | constraint200 | nonCommitTag)",
			kept: [],
			kills: [
				{
					file: "packages/run/src/den.ts",
					original:
						'"commitTags" in program ? Arr.contains(program.commitTags, tag) : tag === "committed"',
					replacement: 'tag === "committed"',
					why: "Ignoring commitTags treats committed arms of an armed write as non-committed expected arms and runs onExpected instead."
				},
				{
					file: "packages/run/src/den.ts",
					original:
						'"commitTags" in program ? Arr.contains(program.commitTags, tag) : tag === "committed"',
					replacement: '"commitTags" in program ? true : tag === "committed"',
					why: "Skipping membership check in commitTags treats any tag (including 'committed' or an unchanged arm) as committed on an armed write."
				},
				{
					file: "packages/run/src/den.ts",
					original:
						'"commitTags" in program ? Arr.contains(program.commitTags, tag) : tag === "committed"',
					replacement: '"commitTags" in program ? Arr.contains(program.commitTags, tag) : true',
					why: "Skipping tag === 'committed' on a plain write treats non-committed tags as committed."
				}
			]
		}
	)

type NativeViolatingSqlState = "23503" | "23505" | "23P01"

type NativeViolatingKeys = {
	readonly "Native.fk": { readonly item: string }
	readonly "Native.uniq": { readonly item: string }
	readonly "Native.excl": { readonly item: string }
}

const nativeViolatingStatement: Statement = {
	name: "s_native_violating",
	text: "SELECT item FROM native_violating($1)",
	advice: "",
	params: ["text"],
	columns: [{ name: "item", type: "text" }]
}

const nativeViolatingRefusals = [
	{
		sqlstate: "23503" as const,
		constraint: "native_fk",
		id: "Native.fk" as const,
		violating: {
			tag: "Read" as const,
			prepared: {
				statement: nativeViolatingStatement,
				encode: (i: { readonly item: string }) => ({ tag: "Encoded" as const, value: [i.item] })
			},
			decode: (cells: ReadonlyArray<string>) => ({ item: cells[0] ?? "" })
		},
		keyJson: (key: { readonly item: string }) => jsonObject([["item", key.item]])
	},
	{
		sqlstate: "23505" as const,
		constraint: "native_uniq",
		id: "Native.uniq" as const,
		violating: {
			tag: "Read" as const,
			prepared: {
				statement: nativeViolatingStatement,
				encode: (i: { readonly item: string }) => ({ tag: "Encoded" as const, value: [i.item] })
			},
			decode: (cells: ReadonlyArray<string>) => ({ item: cells[0] ?? "" })
		},
		keyJson: (key: { readonly item: string }) => jsonObject([["item", key.item]])
	},
	{
		sqlstate: "23P01" as const,
		constraint: "native_excl",
		id: "Native.excl" as const,
		violating: {
			tag: "Read" as const,
			prepared: {
				statement: nativeViolatingStatement,
				encode: (i: { readonly item: string }) => ({ tag: "Encoded" as const, value: [i.item] })
			},
			decode: (cells: ReadonlyArray<string>) => ({ item: cells[0] ?? "" })
		},
		keyJson: (key: { readonly item: string }) => jsonObject([["item", key.item]])
	}
] as const

const nativeViolatingWriteProgram = frozen<
	Write<{ readonly item: string }, string, NativeViolatingKeys, "web", "author", readonly []>
>({
	tag: "Write",
	name: "nativeViolatingWrite",
	logins: ["web"],
	roles: ["author"],
	patterns: [],
	calls: {
		author: {
			statement: {
				name: "s_native_write",
				text: "SELECT * FROM w_native($1)",
				advice: "",
				params: ["text"],
				columns: [{ name: "o__0", type: "xid8" }]
			},
			encode: (i) => ({ tag: "Encoded", value: [i.item] })
		}
	},
	outcome: () => "ok",
	expected: [],
	refusals: nativeViolatingRefusals,
	footprint: { fixed: 2, perRow: [] },
	wakes: []
})

const nativeViolatingLoadProgram = frozen<
	Load<
		{ readonly batch: string },
		{ readonly item: string },
		never,
		NativeViolatingKeys,
		"web",
		"author",
		readonly []
	>
>({
	tag: "Load",
	name: "nativeViolatingLoad",
	logins: ["web"],
	roles: ["author"],
	patterns: [],
	stagingTables: [
		{
			copy: "COPY stage FROM STDIN (FORMAT BINARY)",
			columns: [{ name: "item", type: "text" }],
			encode: () => ({ tag: "Encoded", value: [new Uint8Array([1])] })
		}
	],
	calls: {
		author: {
			statement: {
				name: "s_native_load",
				text: "SELECT * FROM l_native($1)",
				advice: "",
				params: ["text"],
				columns: [{ name: "doc", type: "int4" }]
			},
			encode: (p) => ({ tag: "Encoded", value: [p.batch] })
		}
	},
	expected: [],
	refusals: nativeViolatingRefusals,
	footprint: { fixed: 2, perRow: [] },
	wakes: []
})

const nativeConstraintOf = (
	sqlstate: NativeViolatingSqlState
): { readonly constraint: string; readonly id: keyof NativeViolatingKeys } =>
	sqlstate === "23503"
		? { constraint: "native_fk", id: "Native.fk" }
		: sqlstate === "23505"
			? { constraint: "native_uniq", id: "Native.uniq" }
			: { constraint: "native_excl", id: "Native.excl" }

/**
 * A native `23503`, `23505`, or `23P01` refusal whose violating strategy is `Read` destroys the failed write or load
 * lease strictly before acquiring a clean connection for `readRows` (never running in an aborted `25P02` transaction),
 * runs `s_native_violating` in its own `READ COMMITTED READ ONLY` transaction per input (single-input write or
 * multi-input load), and answers `ConcurrentChange` on zero rows or `Confirmed` with every decoded key and JSON.
 */
export const violatingReadRunsOnACleanLeaseAfterRollbackAcrossNativeConstraintSqlstates =
	property.exhaust(
		finite((source) => ({
			sqlstate: source.draw(element(["23503", "23505", "23P01"] as const)),
			mode: source.draw(element(["write", "load"] as const)),
			foundCount: source.draw(element([0, 1, 2] as const))
		})),
		{
			needs: {},
			situations: [],
			check:
				() =>
				({ sqlstate, mode, foundCount }) =>
					Effect.gen(function* () {
						const { constraint, id } = nativeConstraintOf(sqlstate)
						const events: Array<string> = []
						const violatingLeaseIds: Array<number> = []
						const violatingParams: Array<string> = []
						let nextLeaseId = 0
						const acquireLease: Effect.Effect<Lease> = Effect.sync(() => {
							const leaseId = ++nextLeaseId
							let abortedTx = false
							events.push(`acquire:${leaseId}`)
							return {
								origin: "Fresh" as const,
								connection: {
									statement: (name, _text, values) => {
										events.push(`stmt:${leaseId}:${name}`)
										if (abortedTx) {
											return Promise.resolve({
												tag: "Failed" as const,
												failure: failureOf(
													Object.assign(new Error("25P02"), {
														code: "25P02",
														schema: "",
														dataType: "",
														constraint: "",
														detail: "",
														severity: "ERROR"
													})
												)
											})
										}
										if (name === "s_native_write" || name === "s_native_load") {
											abortedTx = true
											return Promise.resolve({
												tag: "Failed" as const,
												failure: failureOf(
													Object.assign(new Error(sqlstate), {
														code: sqlstate,
														schema: "qti",
														table: "native_rel",
														dataType: "",
														constraint,
														detail: "",
														severity: "ERROR"
													})
												)
											})
										}
										if (name === nativeViolatingStatement.name) {
											violatingLeaseIds.push(leaseId)
											const item = typeof values[0] === "string" ? values[0] : ""
											violatingParams.push(item)
											const rows: ReadonlyArray<ReadonlyArray<string>> = Array.from(
												{ length: foundCount },
												(_, k) => [k === 0 ? "shared_v0" : `${item}_v${k}`]
											)
											return Promise.resolve({
												tag: "Answered" as const,
												answer: { command: "SELECT", rows }
											})
										}
										return Promise.resolve({
											tag: "Answered" as const,
											answer: { command: "SELECT", rows: [["1"]] }
										})
									},
									utility: (text) => {
										events.push(`util:${leaseId}:${text}`)
										const command = Str.startsWith("BEGIN")(text)
											? "BEGIN"
											: Str.startsWith("LOCK TABLE")(text)
												? "LOCK"
												: text === "COMMIT" && abortedTx
													? "ROLLBACK"
													: text
										if (text === "COMMIT" || text === "ROLLBACK") {
											abortedTx = false
										}
										return Promise.resolve({
											tag: "Answered" as const,
											answer: { command, rows: [] }
										})
									},
									copyIn: () => Effect.void,
									key: { tag: "Pooled" as const }
								},
								release: (how) =>
									Effect.sync(() => {
										events.push(`release:${leaseId}:${how}`)
									})
							}
						})
						const session: Session = {
							login,
							transport: {
								mode: { tag: "Pooled" },
								acquire: acquireLease,
								acquireFresh: acquireLease,
								background: () => Effect.void,
								deploymentId: "violating-read-unit"
							},
							state: {
								scope: "PerRequest",
								facts: { tag: "Known", value: { mode: "Off", recorded: "Off", lockShare: 64 } }
							}
						}
						const who = principal(outcomeAuthor, { sub: "user_1" })
						const callEffect: Effect.Effect<
							unknown,
							WriteError<NativeViolatingKeys>,
							Deadline
						> = mode === "write"
							? write(nativeViolatingWriteProgram, { item: "i_1" }, who).pipe(
									Effect.provideService(QueryDb.of("web"), session)
								)
							: load(
									nativeViolatingLoadProgram,
									{ batch: "b_1" },
									[{ item: "i_1" }, { item: "i_2" }],
									who
								).pipe(Effect.provideService(CopyDb.of("web"), session))
						const exit = yield* callEffect.pipe(
							Deadline.within(Duration.millis(deadlineMillis)),
							Effect.exit
						)

						const error = Exit.findErrorOption(exit)
						assert.ok(
							Option.isSome(error) && error.value instanceof Refused,
							`${mode}/${sqlstate}/${foundCount} fails with Refused`
						)
						if (Option.isSome(error) && error.value instanceof Refused) {
							assert.equal(error.value.constraint, id, "Refused names the matching constraint id")
							const expectedInputItems = mode === "write" ? ["i_1"] : ["i_1", "i_2"]
							assert.deepEqual(
								violatingParams,
								expectedInputItems,
								"s_native_violating runs once per input with its encoded params"
							)
							if (foundCount === 0) {
								assert.deepEqual(
									error.value.violating,
									{ tag: "ConcurrentChange" },
									"zero violating rows report ConcurrentChange"
								)
							} else {
								const expectedValues: Array<string> = []
								for (const item of expectedInputItems) {
									for (let k = 0; k < foundCount; k++) {
										const v = k === 0 ? "shared_v0" : `${item}_v${k}`
										if (!Arr.contains(expectedValues, v)) {
											expectedValues.push(v)
										}
									}
								}
								const expectedRows = Arr.map(expectedValues, (v) => ({
									key: { item: v },
									json: jsonObject([["item", v]])
								}))
								assert.ok(
									Arr.isReadonlyArrayNonEmpty(expectedRows),
									"foundCount > 0 builds non-empty expected rows"
								)
								if (Arr.isReadonlyArrayNonEmpty(expectedRows)) {
									assert.deepEqual(
										error.value.violating,
										{ tag: "Confirmed", rows: expectedRows },
										"confirmed violating rows carry every deduplicated key and keyJson in first-seen order"
									)
								}
							}
						}
						const destroyedAt = Arr.findFirstIndex(events, (e) => e === "release:1:destroy")
						const nextAcquireAt = Arr.findFirstIndex(events, (e) => e === "acquire:2")
						assert.ok(
							Option.isSome(destroyedAt) &&
								Option.isSome(nextAcquireAt) &&
								destroyedAt.value < nextAcquireAt.value,
							`failed lease 1 is destroyed strictly before violating read acquires lease 2 (${Arr.join(events, " -> ")})`
						)
						assert.ok(
							Arr.every(violatingLeaseIds, (lid) => lid >= 2),
							"violating read never reuses the failed write/load lease"
						)
						for (const lid of violatingLeaseIds) {
							assert.ok(
								Arr.contains(
									events,
									`util:${lid}:BEGIN ISOLATION LEVEL READ COMMITTED READ ONLY`
								) && Arr.contains(events, `release:${lid}:clean`),
								`violating read lease ${lid} runs its own READ COMMITTED READ ONLY transaction and releases clean`
							)
						}
					}).pipe(Effect.provideServiceEffect(Clock.Clock, TestClock.make()), Effect.scoped),
			oracle: {
				kind: "specification",
				name: "packages/run/src/run.ts classifyWriteFailure and refusedFor: Read-violating runs on a clean post-rollback lease across 23503/23505/23P01 for single- and multi-input writes"
			},
			box: "all 18 combinations of (sqlstate: 23503 | 23505 | 23P01) x (mode: write | load) x (foundCount: 0 | 1 | 2)",
			kept: [],
			kills: [
				{
					file: "packages/run/src/run.ts",
					original:
						"\t\t\t\tr.sqlstate === code.tag &&\n\t\t\t\tr.constraint === target.constraint &&",
					replacement:
						'\t\t\t\tr.sqlstate === "23503" &&\n\t\t\t\tr.constraint === target.constraint &&',
					why: "Hardcoding 23503 drops Read-violating matching for native 23505 and 23P01 failures."
				},
				{
					file: "packages/run/src/run.ts",
					original:
						"\t\treturn yield* refused(refusal.id, dedupeKeys(keys, refusal.keyJson), refusal.keyJson)",
					replacement: "\t\treturn yield* refused(refusal.id, keys, refusal.keyJson)",
					why: "Skipping dedupeKeys duplicates overlapping violating keys across multi-input load documents."
				}
			]
		}
	)

const plainReadBackWrite = frozen<
	Write<
		{ readonly id: string },
		{ readonly items: ReadonlyArray<{ readonly name: string }> },
		Record<string, never>,
		"web",
		"author",
		readonly []
	>
>({
	tag: "Write",
	name: "plainReadBack",
	logins: ["web"],
	roles: ["author"],
	patterns: [],
	calls: {
		author: {
			statement: {
				name: "s_mark_plain",
				text: "SELECT * FROM w_mark_plain($1)",
				advice: "",
				params: ["text"],
				columns: [
					{ name: "o__0", type: "xid8" },
					{ name: "o__1", type: "text[]" }
				]
			},
			encode: (i) => ({ tag: "Encoded", value: [i.id] })
		}
	},
	outcome: (rows) => ({
		items: kit.backRead(rows, 1, { width: 1, kids: [] }, (level) =>
			Arr.map(level.rows, (r) => ({ name: wire.text(kit.at(r, 0)) }))
		)
	}),
	expected: [],
	refusals: [],
	footprint: { fixed: 2, perRow: [] },
	wakes: []
})

const armedCommitMarkWrite = frozen<
	Write<
		{ readonly id: string },
		{
			readonly tag: "applied"
			readonly note: string
			readonly row: Readonly<Record<string, never>>
		},
		Record<string, never>,
		"web",
		"author",
		readonly []
	>
>({
	tag: "Write",
	name: "armedCommitMark",
	logins: ["web"],
	roles: ["author"],
	patterns: [],
	calls: {
		author: {
			statement: {
				name: "s_mark_armed",
				text: "SELECT * FROM w_mark_armed($1)",
				advice: "",
				params: ["text"],
				columns: [
					{ name: "o__0", type: "xid8" },
					{ name: "o__1", type: "int2" },
					{ name: "o__2", type: "text[]" }
				]
			},
			encode: (i) => ({ tag: "Encoded", value: [i.id] })
		}
	},
	commitTags: ["applied"],
	outcome: (rows) =>
		kit.one(rows, (row) => ({
			tag: kit.handleOf(kit.at(row, 1), { "0": "applied" as const }),
			note: wire.text(kit.armCell(row, 2)),
			row: {}
		})),
	expected: [],
	refusals: [],
	footprint: { fixed: 2, perRow: [] },
	wakes: []
})

/**
 * A no-op write returning `'0'::xid8` (`"0"` in cell `o__0`) decodes identically to a positive assigned `xid8` across
 * `pg.ts` `cellsOf`, `kit.backRead`, `kit.one`, `kit.armCell`, and `run.write`, whereas an uncoalesced SQL `NULL` in
 * `o__0` is rejected by `cellsOf` as `Lost` (`CommitUnknown`).
 */
export const unassignedCommitMarkZeroDecodesCleanlyWhileNullCommitMarkFailsLost = property.exhaust(
	finite((source) => ({
		markKind: source.draw(element(["zero", "assigned", "nullCell"] as const)),
		shape: source.draw(element(["plainReadBack", "armedCommit"] as const))
	})),
	{
		needs: {},
		situations: [],
		check:
			() =>
			({ markKind, shape }) =>
				Effect.gen(function* () {
					const markCell: string | null =
						markKind === "zero" ? "0" : markKind === "assigned" ? "42" : null
					const pgRow: ReadonlyArray<string | null> =
						shape === "plainReadBack" ? [markCell, '{"alpha"}'] : [markCell, "0", '{"ok"}']
					const connection = pipelinedConnectionOf({
						key: { tag: "Pooled" },
						query: (q) => {
							if (q.name === "s_mark_plain" || q.name === "s_mark_armed") {
								return Promise.resolve({ command: "SELECT", rows: [pgRow] })
							}
							if (q.name === "") {
								const command = Str.startsWith("BEGIN")(q.text)
									? "BEGIN"
									: Str.startsWith("LOCK TABLE")(q.text)
										? "LOCK"
										: q.text
								return Promise.resolve({ command, rows: [] })
							}
							return Promise.resolve({ command: "SELECT", rows: [["1"]] })
						}
					})
					const lease: Lease = {
						origin: "Fresh",
						connection: { ...connection, copyIn: () => Effect.void },
						release: () => Effect.void
					}
					const session: Session = {
						login,
						transport: {
							mode: { tag: "Pooled" },
							acquire: Effect.succeed(lease),
							acquireFresh: Effect.succeed(lease),
							background: () => Effect.void,
							deploymentId: "commit-mark-unit"
						},
						state: {
							scope: "PerRequest",
							facts: { tag: "Known", value: { mode: "Off", recorded: "Off", lockShare: 64 } }
						}
					}
					const who = principal(outcomeAuthor, { sub: "user_1" })
					const callEffect: Effect.Effect<
						unknown,
						WriteError<Record<string, never>>,
						QueryDb<"web"> | Deadline
					> = shape === "plainReadBack"
						? write(plainReadBackWrite, { id: "x" }, who)
						: write(armedCommitMarkWrite, { id: "x" }, who)
					const exit = yield* callEffect.pipe(
						Deadline.within(Duration.millis(deadlineMillis)),
						Effect.provideService(QueryDb.of("web"), session),
						Effect.exit
					)
					if (markKind === "nullCell") {
						const err = Exit.findErrorOption(exit)
						assert.ok(
							Option.isSome(err) && err.value._tag === "CommitUnknown",
							"uncoalesced SQL NULL in o__0 fails cellsOf as Lost -> CommitUnknown"
						)
					} else {
						assert.ok(
							Exit.isSuccess(exit),
							`${shape} with o__0=${String(markCell)} commits and decodes cleanly`
						)
						if (Exit.isSuccess(exit)) {
							assert.deepEqual(
								exit.value,
								shape === "plainReadBack"
									? { items: [{ name: "alpha" }] }
									: { tag: "applied", note: "ok", row: {} },
								"decoded outcome matches regardless of o__0 being '0' or positive xid8"
							)
						}
					}
				}).pipe(Effect.provideServiceEffect(Clock.Clock, TestClock.make()), Effect.scoped),
		oracle: {
			kind: "specification",
			name: "packages/run/src/pg.ts cellsOf and kit.ts/run.ts write outcome decoding with o__0 = '0'::xid8"
		},
		box: "all 6 combinations of (markKind: zero | assigned | nullCell) x (shape: plainReadBack | armedCommit)",
		kept: [],
		kills: [
			{
				file: "packages/run/src/pg.ts",
				original:
					'\t\tif (typeof cell !== "string") {\n\t\t\tthrow new StatementFailed({ failure: { tag: "Lost", message: "a result cell is NULL" } })\n\t\t}',
				replacement:
					'\t\tif (typeof cell !== "string") {\n\t\t\tcells.push("")\n\t\t\tcontinue\n\t\t}',
				why: "Silently turning a NULL result cell into empty string masks missing coalesce(..., '0'::xid8) defects."
			}
		]
	}
)
