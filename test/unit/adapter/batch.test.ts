import { indices } from "@bjornpagen/grizzle-text/base/array"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { array, finite, int } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { joinFlights, nothingImmediate, writeFrame } from "#adapter/wire/batch.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import { framedNow } from "#test/support/deadline.ts"
import { smallCases } from "#test/support/flight/cases.ts"
import { type FlightFeature, flightPrologue } from "#test/support/flight/model.ts"
import {
	answeringScript,
	immediateDelivery,
	scriptedSession,
	sentSql
} from "#test/support/flight/scripted.ts"
import {
	checkCase,
	drawnFlights,
	drawnRequired,
	type JoinedFeature,
	joinedFeatures,
	part,
	smallRequired
} from "#test/unit/adapter/batch.fixtures.ts"

/** A flight keeps its promise at every interruption point of every flight of one statement per part. */
export const aFlightKeepsItsPromiseAtEveryInterruptionPointOfEveryFlightOfOneStatementPerPart =
	property.exhaust(finite(smallCases), {
		needs: {},
		situations: smallRequired satisfies ReadonlyArray<Reached<FlightFeature>>,
		check: (_, k: Case<FlightFeature>) => (flightCase) =>
			Effect.sync(() => {
				checkCase(flightCase, k)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the flight model (test/support/flight/model.ts) over the answers made and given"
		},
		box: "every flight of one statement per part, interrupted after every number of delivered answers",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original: '\t\tcase "drained":\n\t\t\treturn severed\n',
				replacement: '\t\tcase "drained":\n\t\t\treturn draining\n',
				why: "A flight cancelled and drained keeps its connection, and a transaction's ROLLBACK is sent on a backend the CancelRequest may still reach: an alongside call or a write interrupted in its first flight sends its end alone after it; the flight properties fail on the flights' texts."
			},
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original:
					"\t\t\t\t\t\treturn answeredPast(sent, answered).pipe(\n\t\t\t\t\t\t\tEffect.as(answeredRound),",
				replacement:
					"\t\t\t\t\t\treturn Effect.succeed(unreachedRound).pipe(\n\t\t\t\t\t\t\tEffect.as(unreachedRound),",
				why: "abandon destroys the connection after a CancelRequest that reached the server, so the answers the server made after the request never reach the client; both flight properties fail."
			},
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original:
					'\t\tcase "answered":\n\t\t\treturn session.state() === "ended"\n\t\t\t\t? severed\n\t\t\t\t: { _tag: "cancelling", answered: answeredIn(sent) }',
				replacement: '\t\tcase "answered":\n\t\t\treturn draining',
				why: "abandon sends one CancelRequest and then only awaits the drain, so a second statement that waits for one, past the one the first request stopped, is never stopped: the interrupted call waits with nothing left to deliver; both flight properties fail."
			},
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original:
					"\t\t\t\t\t\treturn answeredPast(sent, answered).pipe(\n\t\t\t\t\t\t\tEffect.as(answeredRound),",
				replacement:
					'\t\t\t\t\t\treturn Effect.sleep("5 seconds").pipe(\n\t\t\t\t\t\t\tEffect.as(answeredRound),',
				why: "abandon paces its rounds by a clock, 5 seconds a round, the connect timeout P5 met, instead of the server's answers: the call waits on a clock nothing advances; both flight properties fail."
			},
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original: "\t\t\treturn yield* drainedThen(\n\t\t\t\tsession,\n\t\t\t\trestore,",
				replacement:
					"\t\t\treturn yield* drainedThen(\n\t\t\t\tsession,\n\t\t\t\t(self) => Effect.onInterrupt(restore(self), () => session.cancel),",
				why: "A flight whose answers already decided it sends a CancelRequest when an interruption meets it draining; both flight properties fail."
			},
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original: "\t\t\tyield* drainedBy(session, ending.success.sent, expiry)",
				replacement:
					"\t\t\tyield* Effect.interruptible(execute(session, Effect.interruptible, ending.success.sent, ending.success.sent.drained, expiry, Effect.void))",
				why: "An alongside call's end, once its first flight decided it, is cancelled when an interruption meets it, as a flight still in flight is; both flight properties fail."
			}
		]
	})

/**
 * A flight keeps its promise at every interruption point of drawn flights.
 *
 * Budget: its rotating stream runs its suite's 500 independent cases from before the conversion (unit/adapter/flight,
 * Vitest at grizzle 4ca3036a); its space is aimed at each of its situations (drawnFlights), so its steered phase is one
 * case per situation, derived.
 */
export const aFlightKeepsItsPromiseAtEveryInterruptionPointOfDrawnFlights = property.explore(
	drawnFlights,
	{
		needs: {},
		situations: drawnRequired satisfies ReadonlyArray<Reached<FlightFeature>>,
		check: (_, k: Case<FlightFeature>) => (flightCase) =>
			Effect.sync(() => {
				checkCase(flightCase, k)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the flight model (test/support/flight/model.ts) over the answers made and given"
		},
		budget: { floor: 125, steered: drawnRequired.length },
		kept: [
			{
				token: ReplayToken(
					"test/unit/adapter/batch.test.ts#aFlightKeepsItsPromiseAtEveryInterruptionPointOfDrawnFlights:-:0.1.0.0.0.0.0.0.0.1.4.1.0.2.1.0.0.1.1.0.0"
				),
				reason:
					"an alongside call in a rollback frame whose first flight meets a refused statement and then a lost connection: the refusal decides, and no second flight goes out over the ended session (071f77302 sent the end over it and failed the call as ConnectionLost)",
				since: "2026-11-19"
			}
		],
		kills: [
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original:
					"\t\t\t\t\t\treturn answeredPast(sent, answered).pipe(\n\t\t\t\t\t\t\tEffect.as(answeredRound),",
				replacement:
					"\t\t\t\t\t\treturn Effect.succeed(unreachedRound).pipe(\n\t\t\t\t\t\t\tEffect.as(unreachedRound),",
				why: "abandon destroys the connection after a CancelRequest that reached the server, so the answers the server made after the request never reach the client; both flight properties fail."
			},
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original:
					'\t\tcase "answered":\n\t\t\treturn session.state() === "ended"\n\t\t\t\t? severed\n\t\t\t\t: { _tag: "cancelling", answered: answeredIn(sent) }',
				replacement: '\t\tcase "answered":\n\t\t\treturn draining',
				why: "abandon sends one CancelRequest and then only awaits the drain, so a second statement that waits for one, past the one the first request stopped, is never stopped: the interrupted call waits with nothing left to deliver; both flight properties fail."
			},
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original:
					"\t\t\t\t\t\treturn answeredPast(sent, answered).pipe(\n\t\t\t\t\t\t\tEffect.as(answeredRound),",
				replacement:
					'\t\t\t\t\t\treturn Effect.sleep("5 seconds").pipe(\n\t\t\t\t\t\t\tEffect.as(answeredRound),',
				why: "abandon paces its rounds by a clock, 5 seconds a round, the connect timeout P5 met, instead of the server's answers: the call waits on a clock nothing advances; both flight properties fail."
			},
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original: "\t\t\treturn yield* drainedThen(\n\t\t\t\tsession,\n\t\t\t\trestore,",
				replacement:
					"\t\t\treturn yield* drainedThen(\n\t\t\t\tsession,\n\t\t\t\t(self) => Effect.onInterrupt(restore(self), () => session.cancel),",
				why: "A flight whose answers already decided it sends a CancelRequest when an interruption meets it draining; both flight properties fail."
			},
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original: "\t\t\tyield* drainedBy(session, ending.success.sent, expiry)",
				replacement:
					"\t\t\tyield* Effect.interruptible(execute(session, Effect.interruptible, ending.success.sent, ending.success.sent.drained, expiry, Effect.void))",
				why: "An alongside call's end, once its first flight decided it, is cancelled when an interruption meets it, as a flight still in flight is; both flight properties fail."
			},
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original: '\tfailure._tag === "UnreadableAnswer"\n',
				replacement: '\tfailure._tag === "UnreadableAnswer" || failure._tag === "BatchRefused"\n',
				why: "A statement's refusal in a call's first flight is read through its second flight, whose lost connection then decides: the kept call fails as ConnectionLost, as 071f77302's did; the drawn flights' property fails."
			},
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original: "\t\t\treturn new BeginRefused({ failure: answer.error })",
				replacement:
					'\t\t\treturn new ConnectionLost({ ended: { by: "server", error: answer.error } })',
				why: "A refused BEGIN is housed as a connection the server ended, its refusal read as a loss: the model's BeginRefused is answered ConnectionLost; the drawn flights' property fails."
			},
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original: "\t\t\t\t: new RollbackRefused({ failure: answer.error })",
				replacement: "\t\t\t\t: new DriverFailure()",
				why: "A refused ROLLBACK is housed as the driver's failure, the server's report dropped: the model's RollbackRefused is answered DriverFailure; the drawn flights' property fails."
			},
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original:
					'\t\t\tonSession(session, () =>\n\t\t\t\tsendPlan(session, [], asLogin, [], rollbackOf(transaction), "closing")\n\t\t\t)',
				replacement: '\t\t\tsendPlan(session, [], asLogin, [], rollbackOf(transaction), "closing")',
				why: "A call's ROLLBACK alone is written over the session its first flight ended: the call sends its end over the ended session; the drawn flights' property fails on the flights' texts."
			}
		]
	}
)

/**
 * Joined flights send every part's statements in part order and hand each part exactly its own outcomes.
 *
 * Budget: its suite's count before the conversion (unit/adapter/batch-2: 200 independent cases and 0 steered, Vitest
 * at grizzle 4ca3036a).
 */
export const joinedFlightsSendEveryPartsStatementsInPartOrderAndHandEachPartExactlyItsOwnOutcomes =
	property.explore(array(int(0, 3), { min: 0, max: 5 }), {
		needs: {},
		situations: ["no part", "a part of no statement", "several parts"] satisfies ReadonlyArray<
			Reached<JoinedFeature>
		>,
		check: (_, c: Case<JoinedFeature>) => (widths) =>
			Effect.gen(function* () {
				c.noteAll(joinedFeatures(widths))
				const session = scriptedSession(answeringScript, immediateDelivery)
				const joined = joinFlights(Arr.map(widths, (width, p) => part(`p${p}`, width)))
				const expected = Arr.map(widths, (width, p) => Arr.map(indices(width), (i) => `p${p}.${i}`))
				assert.deepEqual<ReadonlyArray<string>>(
					Arr.map(joined.statements, sentSql),
					expected.flat()
				)
				const values = yield* Effect.flatMap(
					framedNow(
						session,
						writeFrame(flightPrologue, nothingImmediate, noAdvice),
						joined.statements
					),
					joined.read
				)
				assert.deepEqual(values, expected)
				assert.equal(
					session.flights().length,
					2,
					"two flights, its frame sent with no statement too: the statements, then the write's COMMIT alone"
				)
			}),
		oracle: {
			kind: "specification",
			name: "each part's statements in part order, and each part's own outcomes back"
		},
		budget: { floor: 50, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original: "\t\t\t\t\tpart.read(outcomes.slice(from, from + part.statements.length)),",
				replacement:
					"\t\t\t\t\tpart.read(outcomes.slice(from, from + part.statements.length + 1)),",
				why: "A joined part reads the next part's first outcome as its own; the joined flights' property fails."
			}
		]
	})
