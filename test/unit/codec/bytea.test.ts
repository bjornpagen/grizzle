/**
 * A bytes column's binary array (codec/binary.ts binaryArray, bytesSend) over admitted values whose callers may change them after
 * admission: each value is copied once into the array from its caller's array, and the copy is checked against the
 * digest worked out at admission, so the array is written exactly when no value changed, its bytes, its length or its
 * buffer, detached since, and is refused as byteaChanged otherwise. A case admits a few short values, some sharing one array, then writes into some
 * of them, a byte changed or a byte written as it was, or detaches one's buffer, and writes the array.
 *
 * Oracle: the array binary format read back by a second reader (array_recv's layout: dimensions, flags, element type,
 * then each dimension's length and lower bound, then each element's length and bytes), and the values as admitted.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { binaryArray, bytesSend } from "#compiler/codec/binary.ts"
import { AdmittedBytes } from "#compiler/scalar/values/bytes.ts"
import { arraysOf, cases, type Feature, readArray } from "#test/unit/codec/bytea.fixtures.ts"

/**
 * A bytes column's binary array holds each value as admitted, and refuses an array a caller changed since admission.
 *
 * Budget: its suite's count before the conversion (unit/codec/bytea: 200 independent cases and 0 steered, Vitest at
 * grizzle 4ca3036a).
 */
export const aBytesColumnsBinaryArrayHoldsEachValueAsAdmittedAndRefusesAnArrayACallerChangedSinceAdmission =
	property.explore(cases, {
		needs: {},
		situations: [
			"no value",
			"a value its caller left alone",
			"a byte changed",
			"a byte written as it was",
			"a buffer detached",
			"two values of one array"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (values) =>
			Effect.sync(() => {
				const arrays = arraysOf(values)
				const admitted = Arr.map(arrays, (a) => new AdmittedBytes(a))
				const before = Arr.map(arrays, (a) => [...a])
				if (values.length === 0) {
					c.note("no value")
				}
				for (const [i, v] of values.entries()) {
					const a = defined(arrays[i], "each value's array")
					if (v.shares !== undefined) {
						c.note("two values of one array")
					}
					if (v.touch === "none" || (v.touch !== "its buffer detached" && a.length === 0)) {
						c.note("a value its caller left alone")
						continue
					}
					if (v.touch === "its buffer detached") {
						if (!a.buffer.detached) {
							a.buffer.transfer()
						}
						c.note("a buffer detached")
						continue
					}
					const at = v.at % a.length
					const old = defined(a[at], "a byte of the value")
					a[at] = v.touch === "a byte changed" ? (old + 1) & 0xff : old
					c.note(v.touch)
				}
				const changed = Arr.some(arrays, (a, i) => {
					const was = defined(before[i], "each value as admitted")
					return (
						a.buffer.detached || a.length !== was.length || a.some((byte, at) => byte !== was[at])
					)
				})
				const written = binaryArray(bytesSend, "Input", "body", admitted)
				if (changed) {
					assert.ok(
						!written.ok && written.error._tag === "EncodingFailure",
						"an array a caller changed since admission is refused"
					)
					assert.equal(written.error.reason._tag, "byteaChanged", "as byteaChanged")
					return
				}
				assert.ok(written.ok, "an array no caller changed is written")
				assert.deepEqual(readArray(written.value), before, "each value as admitted, in order")
			}),
		oracle: { kind: "second-implementation", name: "the array binary format read back" },
		budget: { floor: 50, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/codec/binary.ts",
				original:
					'\t\treturn sha256Hex(out.bytes.subarray(at, out.at)) === v.digest\n\t\t\t? written\n\t\t\t: Result.err("byteaChanged")',
				replacement: "\t\treturn written",
				why: "The copy is written without its digest checked, so a value whose bytes changed since admission is written rather than refused as byteaChanged."
			}
		]
	})
