/**
 * A committed write rings the flows its program wakes (packages/run run.ts `write` and `load`, den-wake.ts `ringOf`):
 * the program's `wakes` are the compiler's (Den.Wakes), and the runtime rings each once, at the commit's UTC minute, on
 * the `DenQueue` required in the caller's context, as the session's background work. A call that rolled back (an
 * expected conflict, a refusal) rings nothing; one whose commit is unknown rings, since it may have made work; a
 * program with `wakes: []` needs no `DenQueue` and rings nothing; and whatever the queue does, the call ends as it
 * would have ended ringing nothing, having sent its session the same statements.
 *
 * Oracle: the specification, over a fake server and a recording queue.
 *
 * @unit the commit ring of packages/run (run.ts write and load, den-wake.ts ringOf)
 */
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	runWaking,
	type WakingCase,
	wakingCalls,
	wakingEndings,
	wakingFlows,
	wakingMinuteMillis,
	wakingModes
} from "#test/unit/run/protocol.fixtures.ts"

/** Whether the case's transaction committed, or may have. */
const mayHaveCommitted = (c: WakingCase): boolean =>
	c.ending === "committed" || c.ending === "commit unknown"

const commitRings = (c: WakingCase) =>
	Effect.gen(function* () {
		const ran = yield* runWaking(c)
		const quiet = yield* runWaking({ ...c, mode: "none without queue" })
		assert.deepEqual(
			ran.outcome,
			quiet.outcome,
			"the call ends as it does ringing nothing, whatever its queue does"
		)
		assert.deepEqual(
			ran.sent,
			quiet.sent,
			"the ring sends the session no statement: the call's statements are those of the call ringing nothing"
		)
		assert.deepEqual(
			ran.rings,
			mayHaveCommitted(c) && c.mode === "two flows with queue"
				? [
						Arr.map(wakingFlows, (flow) => ({
							wake: { flow, minuteMillis: wakingMinuteMillis },
							delaySeconds: 0
						}))
					]
				: [],
			"one ring of every flow the program wakes, at the commit's minute, only where the call may have committed"
		)
	})

/** A write or load rings its program's flows once where it committed, and nothing where it rolled back. */
export const aCommittedWriteRingsItsFlows = property.exhaust(
	finite((source): WakingCase => ({
		call: source.draw(element(wakingCalls)),
		ending: source.draw(element(wakingEndings)),
		mode: source.draw(element(wakingModes))
	})),
	{
		needs: {},
		situations: [],
		check: () => commitRings,
		oracle: {
			kind: "specification",
			name: "a committed write rings each flow its program wakes, once; a rolled back one rings none"
		},
		box: "a write and a load; committed, an expected conflict, a refusal, a commit unknown; waking two flows with a provided or dying queue, or none with a provided, absent, or dying queue",
		kept: [],
		kills: [
			{
				file: "packages/run/src/den-wake.ts",
				original: "if (!Arr.isReadonlyArrayNonEmpty(flows)) {",
				replacement: "if (flows.length >= 0) {",
				why: "ringOf skips ringing even when wakes is non-empty."
			}
		]
	}
)
