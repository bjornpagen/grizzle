/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * The interpreter's protocols (packages/run/src/run.ts read, write) against a fake pg connection whose replies are
 * drawn: each of a call's four messages (BEGIN, the prologue, the statement, COMMIT) answers ordinarily or fails (a
 * refusal's SQLSTATE and constraint, a domain CHECK, the fence, a catalog change, a server timeout, a session the
 * server ended (FATAL), another server error, a lost connection, silence). Every call ends as the contract's "Errors" table states, sends its messages in
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * The interpreter's protocols (packages/run/src/run.ts read, write) against a fake pg connection, over every pipeline
 * the contract tells apart: a call's four messages (BEGIN, the prologue, the statement, COMMIT) all answer ordinarily,
 * or one of them fails (a refusal's SQLSTATE and constraint, a domain CHECK named by its schema, data type and
 * constraint, a table's or another schema's CHECK of the same name, the fence, a catalog change, a server timeout, a
 * session the server ended (FATAL), another server error, a lost connection, silence). Every call ends as the contract's "Errors" table states, sends its messages in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * protocol order, gives its client back clean only after a success, and asks a cancellation exactly when the server
 * fell silent past the deadline.
 *
 * Oracle: a model (protocol.fixtures.ts modelOf), the contract's classification restated over the drawing alone.
 *
 * Features: each outcome the contract names.
 */

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	deadlineMillis,
	drawingGen,
	modelOf,
	runScripted,
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { CopyDb, NodeDb, Unavailable } from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Context, Effect, FileSystem, Layer, Result, String as Str } from "effect"
import {
	deadlineMillis,
	login,
	runShared,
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	scriptOf,
	type Situation,
	situationOf,
	situations
} from "#test/unit/run/protocol.fixtures.ts"

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** Every call ends as the contract states, in protocol order, its client clean only after a success, cancelled only after silence. */
export const everyCallEndsAsTheContractStatesInProtocolOrderItsClientCleanOnlyAfterASuccessCancelledOnlyAfterSilence =
	property.explore(drawingGen, {
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				c.note(situationOf(outcome))
				assert.deepEqual(outcome, expected.outcome, "the outcome the contract states")
				const pipeline = Arr.map(
					Arr.take(
						Arr.filter(record.sent, (s) => s.name !== "s_handshake"),
						4
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				c.note(situationOf(outcome, drawing))
				assert.deepEqual(outcome, expected.outcome, "the outcome the contract states")
				const pipeline = Arr.map(
					Arr.take(
						Arr.filter(record.sent, (s) => s.name !== "s_handshake" && s.name !== "s_lease"),
						5
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					),
					(s) => (s.name === "" ? s.text : s.name)
				)
				const statement = drawing.call === "read" ? "s_titles" : "s_align"
				assert.deepEqual(
					pipeline,
					[
						drawing.call === "read" ? "BEGIN READ ONLY" : "BEGIN",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
						login.callGate.utility,
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
						login.callGate.utility,
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
						login.callGate.utility,
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
						login.callGate.utility,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
						"s_prologue",
						statement,
						"COMMIT"
					],
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					"one pipeline: BEGIN, the prologue, the statement, COMMIT"
=======
					"one pipeline: BEGIN, the call gate, the prologue, the statement, COMMIT"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
					"one pipeline: BEGIN, the call gate, the prologue, the statement, COMMIT"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
					"one pipeline: BEGIN, the call gate, the prologue, the statement, COMMIT"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
					"one pipeline: BEGIN, the call gate, the prologue, the statement, COMMIT"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				)
				assert.equal(
					record.releases[1] ?? "none",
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
		box: "a read and a write, each with its pipeline answered ordinarily or with one failure (each server error, a lost connection or silence) at one of its four messages",
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		box: "a read and a write, each with its pipeline answered ordinarily or with one failure (each server error, a lost connection or silence) at one of its four messages",
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		box: "a read and a write, each with its pipeline answered ordinarily or with one failure (each server error, a lost connection or silence) at one of its four messages",
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		box: "a read and a write, each with its pipeline answered ordinarily or with one failure (each server error, a lost connection or silence) at one of its four messages",
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		kept: [],
		kills: [
			{
				file: "packages/run/src/run.ts",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				original: 'const settledUnknown = failure.tag === "Lost" || (failure.fatal && atCommit)',
				replacement: 'const settledUnknown = failure.tag === "Server" && failure.fatal && atCommit',
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
					'\t\treturn Effect.fail(new CommitUnknown({ retry: "never", phase: "connection" }))',
				replacement:
					'\t\treturn Effect.fail(\n\t\t\tfailure.tag === "Lost"\n\t\t\t\t? unavailable("connection", failure.message)\n\t\t\t\t: new CommitUnknown({ retry: "never", phase: "connection" })\n\t\t)',
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				why: "A write whose connection was lost after its pipeline left reads as retry-safe, and a retry commits it twice."
			},
			{
				file: "packages/run/src/run.ts",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				original: 'const settledUnknown = failure.tag === "Lost" || (failure.fatal && atCommit)',
=======
				original:
					'const settledUnknown = failure.tag === "Lost" || (failure.tag === "Ended" && atCommit)',
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
				original:
					'const settledUnknown = failure.tag === "Lost" || (failure.tag === "Ended" && atCommit)',
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				original:
					'const settledUnknown = failure.tag === "Lost" || (failure.tag === "Ended" && atCommit)',
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				original:
					'const settledUnknown = failure.tag === "Lost" || (failure.tag === "Ended" && atCommit)',
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				replacement: 'const settledUnknown = failure.tag === "Lost"',
				why: "A session the server ended while answering COMMIT may have committed; reading it as a rollback invites a second commit."
			},
			{
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				file: "packages/run/src/run.ts",
				original: "\t\tdriftCodes.has(failure.code) ||",
				replacement: "",
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				file: "packages/run/src/pg.ts",
				original: ': severity === "FATAL" || severity === "PANIC"',
				replacement: ': severity === "none"',
				why: "A session the server ended (57P01, 57P05, 25P03, a FATAL 53200, a proxy's XX000 or 08P01) is classified by its code as a statement error: a stale binding or the server's refusal, never the retry-safe Unavailable it is."
			},
			{
				file: "packages/run/src/run.ts",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
				original: '\t\tcase "Drift":\n\t\t\treturn true\n',
				replacement: '\t\tcase "Drift":\n\t\t\treturn false\n',
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
				original:
					'\t\tcase "Drift":\n\t\t\treturn Option.some({\n\t\t\t\ttag: "Drifted",\n\t\t\t\tsqlstate: sqlStateText(failure.code),\n\t\t\t\tmessage: failure.message\n\t\t\t})\n',
				replacement: '\t\tcase "Drift":\n\t\t\treturn Option.none()\n',
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				original:
					'\t\tcase "Drift":\n\t\t\treturn Option.some({\n\t\t\t\ttag: "Drifted",\n\t\t\t\tsqlstate: sqlStateText(failure.code),\n\t\t\t\tmessage: failure.message\n\t\t\t})\n',
				replacement: '\t\tcase "Drift":\n\t\t\treturn Option.none()\n',
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				original:
					'\t\tcase "Drift":\n\t\t\treturn Option.some({\n\t\t\t\ttag: "Drifted",\n\t\t\t\tsqlstate: sqlStateText(failure.code),\n\t\t\t\tmessage: failure.message\n\t\t\t})\n',
				replacement: '\t\tcase "Drift":\n\t\t\treturn Option.none()\n',
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
					'\t).pipe(Effect.catchTag("NotAnswered", () => diagnose(session, { tag: "Fenced" })))',
				replacement:
					'\t).pipe(Effect.catchTag("NotAnswered", () => Effect.fail(unavailable("handshake", "the lease was refused"))))',
=======
					'\t\tEffect.catchTag("NotAnswered", (e) =>\n\t\t\tdiagnose(\n\t\t\t\tsession,\n\t\t\t\te.ran.tag === "Failed"\n\t\t\t\t\t? Option.getOrElse(suspicionOf(session, e.ran.failure), (): Suspicion => ({\n\t\t\t\t\t\t\ttag: "Fenced"\n\t\t\t\t\t\t}))\n\t\t\t\t\t: { tag: "Fenced" }\n\t\t\t)\n\t\t)\n',
				replacement:
					'\t\tEffect.catchTag("NotAnswered", () => Effect.fail(unavailable("handshake", "the lease was refused")))\n',
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
					'\t\tEffect.catchTag("NotAnswered", (e) =>\n\t\t\tdiagnose(\n\t\t\t\tsession,\n\t\t\t\te.ran.tag === "Failed"\n\t\t\t\t\t? Option.getOrElse(suspicionOf(session, e.ran.failure), (): Suspicion => ({\n\t\t\t\t\t\t\ttag: "Fenced"\n\t\t\t\t\t\t}))\n\t\t\t\t\t: { tag: "Fenced" }\n\t\t\t)\n\t\t)\n',
				replacement:
					'\t\tEffect.catchTag("NotAnswered", () => Effect.fail(unavailable("handshake", "the lease was refused")))\n',
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
					'\t\tEffect.catchTag("NotAnswered", (e) =>\n\t\t\tdiagnose(\n\t\t\t\tsession,\n\t\t\t\te.ran.tag === "Failed"\n\t\t\t\t\t? Option.getOrElse(suspicionOf(session, e.ran.failure), (): Suspicion => ({\n\t\t\t\t\t\t\ttag: "Fenced"\n\t\t\t\t\t\t}))\n\t\t\t\t\t: { tag: "Fenced" }\n\t\t\t)\n\t\t)\n',
				replacement:
					'\t\tEffect.catchTag("NotAnswered", () => Effect.fail(unavailable("handshake", "the lease was refused")))\n',
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
				const run = yield* runShared(leaderMillis, followerMillis)
				assert.deepEqual(
					run.follower,
					{ tag: "Error", error: "Unavailable", detail: "deadline" },
					"the follower's end"
				)
				assert.ok(run.followerFirst, "the follower ends while the leader still waits")
				assert.equal(run.followerSent, 0, "the follower sends nothing")
				assert.equal(run.leader.tag, "Error", "the leader's handshake is never answered")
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
					'\t\t\t\treturn waitWithin(\n\t\t\t\t\tDeferred.await(learned.answer),\n\t\t\t\t\t"the handshake did not finish by the deadline"\n\t\t\t\t)',
				replacement: "\t\t\t\treturn Deferred.await(learned.answer)",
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * A write's expected conflict is an outcome, never a refusal: its own statement failing 23505 under the program's
 * expected constraint answers that arm as the call's value, and the same SQLSTATE under another constraint of the same
 * program, one a refusal claims, stays that refusal.
 */
export const anExpectedConflictAnswersItsArmAndNoOtherConstraintDoes = property.exhaust(
	finite((source) => source.draw(element(["alignment_turn", "alignment_pkey"] as const))),
	{
		needs: {},
		situations: [],
		check: () => (constraint) =>
			Effect.gen(function* () {
				const script = (sent: Sent): Reply =>
					sent.name === "s_align"
						? {
								tag: "Server",
								code: "23505",
								schema: "qti",
								dataType: "",
								constraint,
								detail: "i_1",
								fatal: false
							}
						: ordinary(sent)
				const { outcome } = yield* runScripted("write", script, deadlineMillis)
				assert.deepEqual(
					outcome,
					constraint === "alignment_turn"
						? { tag: "Value", value: "busy" }
						: { tag: "Error", error: "Refused", detail: "Alignment.key Confirmed i_1" },
					"the expected constraint answers its arm; another constraint stays its refusal"
				)
			}),
		oracle: {
			kind: "specification",
			name: "DEN-LIVE-CLAIMS (a): run.write maps only (23505, the program's expected constraint) to its arm"
		},
		box: "the write's own statement failing 23505 under its expected constraint and under a refusal's",
		kept: [],
		kills: [
			{
				file: "packages/run/src/run.ts",
				original: "Arr.findFirst(expected, (e) => e.constraint === target.constraint),",
				replacement: "Arr.head(expected),",
				why: "Any unique violation answers the expected arm, so a refused key reads as a met conflict."
			},
			{
				file: "packages/run/src/run.ts",
				original: 'failure.code.tag !== "23505") return Option.none()',
				replacement: 'failure.code.tag !== "23514") return Option.none()',
				why: "A met expected conflict reads as a failure, never as the arm its program declares."
			}
		]
	}
)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
