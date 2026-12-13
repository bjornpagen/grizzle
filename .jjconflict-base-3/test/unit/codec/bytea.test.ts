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
import { word } from "@bjornpagen/testing/dictionary"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { binaryArray, bytesSend, copyRows, measuredArray } from "#compiler/codec/binary.ts"
import { carrierSpecOf } from "#compiler/codec/scalar.ts"
import { emptyCodebook } from "#compiler/ir/codes.ts"
import { AdmittedBytes } from "#compiler/scalar/values/bytes.ts"
import { parseValue } from "#compiler/scalar/values/identity.ts"
import { codecTypes } from "#test/support/unit/codec/support.ts"
import { stagedTouches } from "#test/unit/codec/bytea.dictionary.ts"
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

/** What a staged bytes column's case reached (aStagedBytesColumn...). */
type StagedFeature = (typeof stagedTouches)[number]

/** A short frame, so the stream of a few values takes many pieces and a caller can act between two. */
const shortFrame = 24

/**
 * A bytes column staged for a COPY (codec/binary.ts measuredArray `staged`, copyRows) holds each value as admitted:
 * it refuses, as byteaChanged at its stream's first read, a value its caller changed since admission before the stream,
 * and its stream, written whole at that first read, sends the values as admitted whatever its caller does between two of
 * its pieces (the socket's drain, when the caller's code runs), its bytes changed or its buffer detached; and a
 * value over a resizable or growable buffer, whose length could change after admission, is refused at admission
 * (scalar/values/bytes.ts checkBytes), so the length a staged row declares is the length its bytes have. The law is
 * that what reaches the server equals the admitted value, held by construction: each value digest-checked as it is
 * encoded, then owned by the stream; a change its caller makes after that is never sent, so nothing refuses it.
 */
export const aStagedBytesColumnRefusesAValueItsCallerChangedSinceAdmissionWhereverItsStreamReachesIt =
	property.exhaust(finite(word(stagedTouches)), {
		needs: {},
		situations: stagedTouches satisfies ReadonlyArray<Reached<StagedFeature>>,
		check: (_, c: Case<StagedFeature>) => (feature) =>
			Effect.sync(() => {
				c.note(feature)
				const spec = carrierSpecOf(codecTypes.bytes, emptyCodebook)
				if (feature === "a resizable buffer" || feature === "a growable shared buffer") {
					const buffer =
						feature === "a resizable buffer"
							? new ArrayBuffer(4, { maxByteLength: 64 })
							: new SharedArrayBuffer(4, { maxByteLength: 64 })
					const admitted = parseValue(spec, new Uint8Array(buffer))
					assert.ok(!admitted.ok, "refused at admission")
					return
				}
				const arrays = Array.from({ length: 6 }, (_, i) =>
					Uint8Array.from([i, i + 1, i + 2, i + 3, i + 4])
				)
				assert.ok(
					Arr.every(arrays, (a) => parseValue(spec, a).ok),
					"each value is admitted"
				)
				const columns = measuredArray(
					bytesSend,
					"Input",
					Arr.map(arrays, (a) => new AdmittedBytes(a))
				).staged
				const rows = copyRows("Input", { document: 0, count: arrays.length, columns })
				assert.ok(rows.ok, "the stage numbers every row")
				const last = defined(arrays[arrays.length - 1], "the last value")
				if (feature === "a byte changed before the stream") {
					last[0] = (last[0] ?? 0) ^ 0xff
				}
				const stream = rows.value.open()
				let refusal: string | undefined
				for (let piece = 0; ; piece += 1) {
					const next = stream.next(shortFrame)
					if (!next.ok) {
						refusal = next.error.reason._tag
						break
					}
					if (piece === 0 && feature === "a byte changed between two pieces") {
						last[1] = (last[1] ?? 0) ^ 0xff
					}
					if (piece === 0 && feature === "a buffer detached between two pieces") {
						last.buffer.transfer()
					}
					if (next.value.last) {
						break
					}
				}
				assert.equal(
					refusal,
					feature === "a byte changed before the stream" ? "byteaChanged" : undefined,
					feature !== "a byte changed before the stream"
						? "a stream whose values were as admitted at its first read ends whole"
						: "the stream refuses the changed value as byteaChanged"
				)
			}),
		oracle: { kind: "specification", name: "a value as admitted, or byteaChanged" },
		box: "one bytes column of a few values streamed at a 24-byte frame: left alone, a byte changed before the stream or between two pieces, its buffer detached between two pieces, or held over a resizable or growable buffer",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/values/bytes.ts",
				original: "(buffer instanceof ArrayBuffer && (buffer.detached || buffer.resizable)) ||",
				replacement: "(buffer instanceof ArrayBuffer && buffer.detached) ||",
				why: "A value over a resizable buffer is admitted, so a caller that grows it after admission makes a staged row write more bytes than its length word states."
			}
		]
	})
