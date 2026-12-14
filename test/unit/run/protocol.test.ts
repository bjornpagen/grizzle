/**
 * The interpreter's protocols (packages/run/src/run.ts read, write) against a fake pg connection whose replies are
 * drawn: each of a call's four messages (BEGIN, the prologue, the statement, COMMIT) answers ordinarily or fails (a
 * refusal's SQLSTATE and constraint, a domain CHECK, the fence, a catalog change, a server timeout, a session the
 * server ended (FATAL), another server error, a lost connection, silence). Every call ends as the contract's "Errors" table states, sends its messages in
 * protocol order, gives its client back clean only after a success, and asks a cancellation exactly when the server
 * fell silent past the deadline.
 *
 * Oracle: a model (protocol.fixtures.ts modelOf), the contract's classification restated over the drawing alone.
 *
 * Features: each outcome the contract names.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	deadlineMillis,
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

/** Every call ends as the contract states, in protocol order, its client clean only after a success, cancelled only after silence. */
export const everyCallEndsAsTheContractStatesInProtocolOrderItsClientCleanOnlyAfterASuccessCancelledOnlyAfterSilence =
	property.explore(drawingGen, {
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
				c.note(situationOf(outcome))
				assert.deepEqual(outcome, expected.outcome, "the outcome the contract states")
				const pipeline = Arr.map(
					Arr.take(
						Arr.filter(record.sent, (s) => s.name !== "s_handshake" && s.name !== "s_lease"),
						4
					),
					(s) => (s.name === "" ? s.text : s.name)
				)
				const statement = drawing.call === "read" ? "s_titles" : "s_align"
				assert.deepEqual(
					pipeline,
					[
						drawing.call === "read" ? "BEGIN READ ONLY" : "BEGIN",
						"s_prologue",
						statement,
						"COMMIT"
					],
					"one pipeline: BEGIN, the prologue, the statement, COMMIT"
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
		kept: [],
		kills: [
			{
				file: "packages/run/src/run.ts",
				original: 'const settledUnknown = failure.tag === "Lost" || (failure.fatal && atCommit)',
				replacement: 'const settledUnknown = failure.tag === "Server" && failure.fatal && atCommit',
				why: "A write whose connection was lost after its pipeline left reads as retry-safe, and a retry commits it twice."
			},
			{
				file: "packages/run/src/run.ts",
				original: 'const settledUnknown = failure.tag === "Lost" || (failure.fatal && atCommit)',
				replacement: 'const settledUnknown = failure.tag === "Lost"',
				why: "A session the server ended while answering COMMIT may have committed; reading it as a rollback invites a second commit."
			},
			{
				file: "packages/run/src/run.ts",
				original: "\t\tdriftCodes.has(failure.code) ||",
				replacement: "",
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
					'\t\t\t\t\t\t? diagnose(session)\n\t\t\t\t\t\t: Effect.fail(unavailable("handshake", f.message))',
				replacement:
					'\t\t\t\t\t\t? Effect.fail(unavailable("handshake", f.message))\n\t\t\t\t\t\t: Effect.fail(unavailable("handshake", f.message))',
				why: "A lease the installation refuses reads as an unavailable server, never as the stale binding it is."
			}
		]
	}
)
