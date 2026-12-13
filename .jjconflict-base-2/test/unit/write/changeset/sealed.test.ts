/**
 * A ChangeSet owns every host value it holds, to any depth: a caller writing to a buffer it passed, a bytes value's or a
 * vector's, in an inserted fact (one it froze with its array among them), a fact of a relation parameter bind closes,
 * or a scalar parameter bind closes, changes nothing the ChangeSet holds (write/changeset/value.ts owned).
 *
 * The box, exhausted: each place a ChangeSet holds a caller's buffer, by each kind of buffer. Property, per case: the
 * held value is a buffer of its own, which reads 1 and 2 after the caller writes 99 to its own. Oracle: specification,
 * the sealed ChangeSet. Kill: an inserted fact copied one level deep, its buffers the caller's, as it was.
 *
 * Features: each place, each buffer.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { heldGen, heldOf } from "#test/unit/write/changeset/sealed.fixtures.ts"

/** Whatever a caller writes to a buffer it passed, the ChangeSet holds the buffer's values as they were. */
export const aChangeSetHoldsACallersBufferAsItWasWhateverTheCallerWritesToItAfter =
	property.exhaust(
		finite((source) => source.draw(heldGen)),
		{
			needs: {},
			situations: [
				"an inserted fact",
				"an inserted fact the caller froze",
				"a bound relation parameter's fact",
				"a bound scalar parameter",
				"bytes",
				"vector"
			],
			check:
				(_, k) =>
				([place, buffer]) =>
					Effect.sync(() => {
						k.note(place)
						k.note(buffer)
						const { callers, held } = heldOf(place, buffer)
						callers[0] = 99
						const now = held()
						assert.ok(now.value !== callers, "the held value is a buffer of its own")
						assert.deepEqual(now.numbers, [1, 2], "the held buffer's values as they were")
					}),
			oracle: {
				kind: "specification",
				name: "a ChangeSet owns every host value it holds, to any depth"
			},
			box: "a bytes value's or a vector's buffer, in an inserted fact, one the caller froze, a bound relation parameter's fact or a bound scalar parameter",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/write/changeset/value.ts",
					original: "\t\t\t\t\t() => Result.ok(ownership().items(facts))\n",
					replacement:
						"\t\t\t\t\t() => Result.ok(Object.freeze(facts.map((fact) => (isPlainRecord(fact) ? Object.freeze({ ...fact }) : fact))))\n",
					why: "An inserted fact is copied one level deep, its bytes and vector buffers the caller's, so a write to one after the insert changes the ChangeSet's facts."
				}
			]
		}
	)
