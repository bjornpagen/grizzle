/** What the property of capture-events.test.ts reads: netting-image's box, and each capture trigger's compile. */

import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr } from "effect"
import { captureFiringsOf } from "#test/support/judge.ts"
import { installedShape } from "#test/unit/physical/netting-image.fixtures.ts"

type Shape = Parameters<typeof installedShape>[0]

export type CaptureReached = "an insert capture" | "an update capture" | "a delete capture"

/** The situation a capture of `event` reaches. */
const reachedBy = {
	insert: "an insert capture",
	update: "an update capture",
	delete: "a delete capture"
} as const satisfies Record<string, CaptureReached>

/**
 * Every capture trigger of `shape`'s installation runs a function no other trigger runs, no IF of it tests TG_OP, and
 * every side setting it sets is its own table's.
 */
export const eventsCompiledAlone = (
	shape: Shape,
	note: (reached: CaptureReached) => void
): void => {
	const firings = captureFiringsOf(installedShape(shape))
	for (const firing of firings) {
		note(reachedBy[firing.event])
	}
	assert.deepEqual(
		Arr.filter(firings, (f) => f.triggers !== 1 || f.eventTests !== 0),
		[],
		"a capture trigger compiles statements of another event"
	)
	assert.deepEqual(
		Arr.flatMap(firings, (f) => f.foreign),
		[],
		"a capture sets another table's sides"
	)
}
