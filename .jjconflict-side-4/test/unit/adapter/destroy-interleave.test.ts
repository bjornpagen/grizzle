/**
 * Every destroy source, at every point a served flight waits at, leaves every waiter settled once and every permit back
 * once (packages/grizzle/src/adapter/wire/session.ts makeSession send, wire/batch.ts byDeadline, execute, abandon,
 * drainedThen, interruptedDrain; wire/pool.ts release).
 *
 * Each schedule runs a framed call (wire/batch.ts runFramed) on a session leased from a pool of one over a fake socket
 * (destroy-interleave.fixtures.ts FakeSocket, a WebSocket transport's) in front of a fake server, with no network and no
 * PostgreSQL: the real pg client, session, flight and pool run above it, on a clock the schedule moves by hand. Once the
 * flight is on the wire, the server's every answer is a unit the schedule delivers, one at a time.
 *
 * The points, derived from the code's own waits: after each step the run turns the event loop until nothing it
 * records changes (quiesce), so a point is wherever the call stands suspended with nothing left to run but what only
 * the outside can do: a unit of the server's, the deadline's timer, the caller's interruption, the server's close, or the
 * holder's destroy. A new await in send, onEnd, execute, abandon or byDeadline that waits on any of them is a new point
 * the search meets by itself, since it reads the points off the running code, never off a list of them. At each point
 * the search tries every step the run can take (fixtures enabledSteps): the next unit delivered; each source not fired
 * yet; and each source beside a delivery in one turn, before anything either wakes has run, in each order a source
 * acting a turn later allows. Each source fires at most once per schedule; the search is exhaustive and stateless, each
 * schedule run from scratch along its path, until every schedule's call has ended.
 *
 * Oracle: the specification, read off the probe around the session (fixtures Probe), the server's record and the
 * pool's permits (PoolState):
 * - every waiter settles exactly once: the call ends in every schedule (a point with nothing left to happen and the
 *   call still waiting fails), each query of each flight answers once, and each flight ends once;
 * - every permit returns exactly once: the pool's permits all free after the lease ends;
 * - 'end' reaching a flight after destroy ends it once (its ends counted past the call, through the pool's end);
 * - abandon never sends after destroy: no CancelRequest begun on an ended session, no byte written on a closed socket;
 * - a deadline after COMMIT's bytes left, its answer never delivered, reads CommitLost (commitUnknown), `timedOut` where
 *   only the deadline ended the session, never retryable; a call whose COMMIT never left never reads CommitLost, and one
 *   only its deadline ended never reads ConnectionLost;
 * - a deadline passed before the call sends nothing, fails FlightTimedOut and destroys nothing.
 *
 * Box, exhausted: each flight (a read, a write, a write whose COMMIT is refused, one whose statement is refused), each
 * first step (none; each source before the call; each source at each point before the last unit, alone or beside a
 * delivery), and every schedule after it.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	explore,
	firstsOf,
	type FlightKind,
	flights,
	type Interleaving
} from "#test/unit/adapter/destroy-interleave.fixtures.ts"

type InterleaveFeature = `${FlightKind} searched`

/** Every destroy source at every point of every flight settles every waiter once and returns every permit once. */
export const everyDestroySourceAtEveryPointOfAFlightSettlesEveryWaiterOnceAndReturnsEveryPermitOnce =
	property.exhaust(
		finite((source): Interleaving => {
			const flight = source.draw(element(flights))
			return { flight, first: source.draw(element(firstsOf(flight))) }
		}),
		{
			needs: {},
			situations: [
				"read searched",
				"write searched",
				"write, COMMIT refused searched",
				"write, statement refused searched"
			] satisfies ReadonlyArray<Reached<InterleaveFeature>>,
			check: (_, c: Case<InterleaveFeature>) => (interleaving) =>
				Effect.map(explore(interleaving), () => {
					c.note(`${interleaving.flight} searched`)
				}),
			oracle: {
				kind: "specification",
				name: "every waiter settled once, every permit back once, nothing sent after destroy, and a COMMIT whose answer never came read as of unknown fate"
			},
			box: "each flight, each first step of each destroy source before the call or at each point, and every schedule of the sources and the server's units after it",
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/adapter/wire/session.ts",
					original: '\t\tclient.on("drain", drain)\n\t\tclient.on("end", drain)\n',
					replacement: '\t\tclient.on("drain", drain)\n',
					why: "A flight ends only at the client's drain, never at its connection's end: one destroyed once every query had answered and before the ReadyForQuery after the last one (a refused COMMIT's) never ends, and its call waits with nothing left to happen."
				},
				{
					file: "packages/grizzle/src/adapter/wire/pool.ts",
					original: '\t\t\t\tgiveBack(client, session.state() !== "open")',
					replacement: '\t\t\t\tclient.release(session.state() !== "open")',
					why: "A lease's end gives its client back and never its permit: the pool's permits are not all free once the call's lease ended."
				},
				{
					file: "packages/grizzle/src/adapter/wire/session.ts",
					original: '\t\t\tclient.off("end", drain)\n',
					replacement: "",
					why: "A flight that ended keeps listening for its connection's end: the 'end' a later destroy brings ends it a second time."
				},
				{
					file: "packages/grizzle/src/adapter/wire/batch.ts",
					original:
						'\t\t\treturn session.state() === "ended"\n\t\t\t\t? severed\n\t\t\t\t: { _tag: "cancelling", answered: answeredIn(sent) }',
					replacement: '\t\t\treturn { _tag: "cancelling", answered: answeredIn(sent) }',
					why: "abandon starts another round on a session destroyed during the last one: a CancelRequest begun after the session ended, for an interrupted flight whose deadline, server or holder ended its session."
				},
				{
					file: "packages/grizzle/src/adapter/wire/batch.ts",
					original:
						'\t\tcase "CommitLost":\n\t\t\treturn new CommitLost({ why: "timedOut", standing: failure.standing })\n',
					replacement: '\t\tcase "CommitLost":\n\t\t\treturn new FlightTimedOut()\n',
					why: "A write whose deadline passed after its COMMIT left reads FlightTimedOut, retryable, though its transaction may have committed."
				},
				{
					file: "packages/grizzle/src/adapter/wire/batch.ts",
					original: '\t\t\tcase "expired":\n\t\t\t\treturn Effect.failSync(timedOut)\n',
					replacement:
						'\t\t\tcase "expired":\n\t\t\t\treturn Effect.andThen(flight(unbounded), Effect.failSync(timedOut))\n',
					why: "A call whose deadline passed before it started still writes its flight: the server reads its bytes."
				},
				{
					file: "packages/grizzle/src/adapter/wire/batch.ts",
					original: '\t\tcase "ConnectionLost":\n\t\t\treturn new FlightTimedOut()\n',
					replacement: '\t\tcase "ConnectionLost":\n\t\t\treturn failure\n',
					why: "A call only its deadline ended reads as its connection's loss, `transport`, not as timed out."
				}
			]
		}
	)
