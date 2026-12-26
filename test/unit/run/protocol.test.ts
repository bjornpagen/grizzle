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

import { CopyDb, NodeDb, QueryDb, Refused, Unavailable } from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Context, Effect, FileSystem, Layer, Result, String as Str } from "effect"
import { lessorOf } from "#run/lessor.ts"
import { failureOf } from "#run/pg.ts"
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
				original: "(e) => e.sqlstate === failure.code.tag && e.constraint === target.constraint",
				replacement: "(e) => e.constraint === target.constraint",
				why: "Ignoring sqlstate matches an arm even when a different SQLSTATE fired under the same constraint name."
			},
			{
				file: "packages/run/src/run.ts",
				original: "(e) => e.sqlstate === failure.code.tag && e.constraint === target.constraint",
				replacement: '(e) => failure.code.tag === "23505" && e.constraint === target.constraint',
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
