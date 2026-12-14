/**
 * The login's session as Grizzle.Emit.Session prints it (web.login.g.js) against the interpreter (packages/run run.ts),
 * differentially, on the protocol property's drawings (protocol.fixtures.ts) and on drawn pairs of a 23505 followed by
 * 25P02 on every message after it (a pipeline whose transaction aborted). Every call ends as the interpreter ends it
 * (where the classification is unchanged) and as the contract states: a 42501 at the prologue or the statement is
 * AccessRefused (role, statement), where the interpreter answers Unavailable or Unreadable; the messages go out in one
 * pipeline (BEGIN, the prologue, the statement, COMMIT), the client goes back clean only after a success, and a
 * cancellation is asked exactly after silence.
 *
 * Oracle: a second implementation, run.ts, and the contract's model (protocol.fixtures.ts modelOf) where they part.
 *
 * Features: each outcome the contract names.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import {
	deadlineMillis,
	drawingGen,
	modelOf,
	runScripted,
	scriptOf,
	type Situation,
	situationOf,
	situations
} from "#test/unit/run/protocol.fixtures.ts"
import { type Outcome, runEmitted } from "#test/unit/run/session.fixtures.ts"

type Drawing = Parameters<typeof modelOf>[0]
type Drawn = Drawing["replies"][number]

const ordinary: Drawn = { tag: "Ordinary" }
const uniqueViolation: Drawn = { tag: "Server", code: "23505", constraint: "alignment_pkey", detail: "i_1", fatal: false }
const inFailedTransaction: Drawn = { tag: "Server", code: "25P02", constraint: "", detail: "", fatal: false }

/** A 23505 at message `at` (the prologue, the statement or COMMIT), every message after it 25P02. */
const abortedGen: Gen<Drawing> = (source) => {
	const call = source.draw(element(["read", "write"] as const))
	const at = source.draw(int(1, 3))
	const reply = (i: number): Drawn => (i < at ? ordinary : i === at ? uniqueViolation : inFailedTransaction)
	return { call, replies: [reply(0), reply(1), reply(2), reply(3)] }
}

const sessionDrawingGen: Gen<Drawing> = weighted([
	[4, drawingGen],
	[1, abortedGen]
])

/** The first failure in pipeline order that decides, skipping 25P02: its reply and index. */
const decisive = (drawing: Drawing): Option.Option<{ readonly code: string; readonly at: number }> =>
	Arr.findFirst(
		Arr.map(drawing.replies, (r, at) => ({ r, at })),
		({ r }) => r.tag === "Lost" || (r.tag === "Server" && r.code !== "25P02")
	).pipe(Option.map(({ r, at }) => ({ code: r.tag === "Server" ? r.code : "", at })))

/** A drawing the contract answers AccessRefused: its decisive failure a 42501 at the prologue or the statement, nothing silent. */
const accessRefused = (drawing: Drawing): Option.Option<Outcome> =>
	Arr.some(drawing.replies, (r) => r.tag === "Silent")
		? Option.none()
		: Option.flatMap(decisive(drawing), ({ code, at }) =>
				code === "42501" && (at === 1 || at === 2)
					? Option.some<Outcome>({ tag: "Error", error: "AccessRefused", detail: at === 1 ? "privilege role" : "privilege statement" })
					: Option.none()
			)

/** The emitted session ends every call as the interpreter does (or, for a 42501, as the contract states), in protocol order. */
export const theEmittedSessionEndsEveryCallAsTheInterpreterDoesInProtocolOrderItsClientCleanOnlyAfterASuccess =
	property.explore(sessionDrawingGen, {
		needs: {},
		situations: situations satisfies ReadonlyArray<Reached<Situation>>,
		check: (_, c: Case<Situation>) => (drawing) =>
			Effect.gen(function* () {
				const emitted = yield* runEmitted(drawing.call, scriptOf(drawing), deadlineMillis)
				c.note(situationOf(emitted.outcome))
				const contract = accessRefused(drawing)
				if (Option.isSome(contract)) {
					assert.deepEqual(emitted.outcome, contract.value, "a 42501 at the prologue or the statement is AccessRefused")
				} else {
					const interpreted = yield* runScripted(drawing.call, scriptOf(drawing), deadlineMillis)
					assert.deepEqual(emitted.outcome, interpreted.outcome, "the interpreter's outcome")
					assert.deepEqual(emitted.outcome, modelOf(drawing).outcome, "the outcome the contract states")
					assert.deepEqual(emitted.record.cancels.length > 0, interpreted.record.cancels.length > 0, "a cancellation where the interpreter asks one")
				}
				const pipeline = Arr.map(
					Arr.take(Arr.filter(emitted.record.sent, (s) => s.name !== "s_handshake"), 4),
					(s) => (s.name === "" ? s.text : s.name)
				)
				assert.deepEqual(
					pipeline,
					[drawing.call === "read" ? "BEGIN READ ONLY" : "BEGIN", "s_prologue", drawing.call === "read" ? "s_titles" : "s_align", "COMMIT"],
					"one pipeline: BEGIN, the prologue, the statement, COMMIT"
				)
				assert.equal(
					emitted.record.releases[1] ?? "none",
					emitted.outcome.tag === "Value" ? "clean" : "destroy",
					"the call's client goes back clean only after a success"
				)
				assert.equal(emitted.record.cancels.length > 0, Arr.some(drawing.replies, (r) => r.tag === "Silent"), "a cancellation exactly after silence")
			}),
		oracle: { kind: "second-implementation", name: "packages/run run.ts, and the contract's model for a 42501" },
		kept: [],
		kills: [
			{
				file: "scratch-t2tx/web.login.g.ts",
				original: 'Exit.isSuccess(exit) && exit.value.tag === "Answered" ? "clean" : "destroy"',
				replacement: '"clean"',
				why: "A client whose call failed goes back to the pool with its pipeline's answers still owed."
			},
			{
				file: "scratch-t2tx/web.login.g.ts",
				original: 'f.failure.tag === "Lost" || f.failure.code !== "25P02"',
				replacement: "true",
				why: "A 25P02 at COMMIT masks the 23505 that aborted the transaction, and a refusal reads as an unavailable server."
			}
		]
	})
