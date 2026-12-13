/**
 * The live gate's visibility (packages/run/src/live/handoff.ts placement): a commit whose 32-bit xid pgoutput's Begin
 * carries is shown by the gate's `pg_current_snapshot()` exactly when its 64-bit xid is below the snapshot's xmin, or below its
 * xmax and not running, whichever epoch the xids sit in and however near the 32-bit wrap.
 *
 * Oracle: a model, the 64-bit xid compared with the snapshot directly.
 *
 * Features: a commit before the snapshot, a running one, one after it, one across the 32-bit wrap.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { array, element, type Gen, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Result } from "effect"
import { placement, snapshotOf } from "#run/live/handoff.ts"

type Feature = "before" | "running" | "after" | "across the wrap"

interface Visibility {
	readonly xmin: bigint
	readonly xmax: bigint
	readonly running: ReadonlyArray<bigint>
	readonly xid: bigint
}

const span = 1n << 32n

const visibilityGen: Gen<Visibility> = (source) => {
	const epoch = BigInt(source.draw(int(0, 3)))
	const low = BigInt(source.draw(element([3, 1_000, 2_147_483_000, 4_294_967_200] as const)))
	const xmin = epoch * span + low + BigInt(source.draw(int(0, 50)))
	const xmax = xmin + BigInt(source.draw(int(0, 6)))
	const running = Arr.filter(
		Arr.dedupe(Arr.map(source.draw(array(int(0, 5), { min: 0, max: 3 })), (d) => xmin + BigInt(d))),
		(x) => x < xmax
	)
	const xid = xmax + BigInt(source.draw(int(-40, 40)))
	return { xmin, xmax, running, xid: xid < 3n ? 3n : xid }
}

/** A snapshot shows a commit exactly when its whole xid is below xmin, or below xmax and not running. */
export const aSnapshotShowsACommitExactlyWhenItsWholeXidIsBelowXminOrBelowXmaxAndNotRunning =
	property.explore(visibilityGen, {
		needs: {},
		situations: ["before", "running", "after", "across the wrap"] satisfies ReadonlyArray<
			Reached<Feature>
		>,
		check: (_, c: Case<Feature>) => (d) =>
			Effect.sync(() => {
				const text = `${d.xmin}:${d.xmax}:${Arr.join(Arr.map(d.running, String), ",")}`
				const expected = d.xid < d.xmin || (d.xid < d.xmax && !d.running.includes(d.xid))
				const snapshot = snapshotOf(text)
				assert.equal(Result.isSuccess(snapshot), true, "the snapshot's text reads")
				if (Result.isSuccess(snapshot)) {
					assert.equal(
						placement(snapshot.success, Number(d.xid % span)) === "shown",
						expected,
						"the visibility"
					)
				}
				c.note(d.running.includes(d.xid) ? "running" : expected ? "before" : "after")
				if (d.xid / span !== d.xmax / span) {
					c.note("across the wrap")
				}
			}),
		oracle: { kind: "second-implementation", name: "the 64-bit xid compared with the snapshot" },
		kept: [],
		kills: []
	})
