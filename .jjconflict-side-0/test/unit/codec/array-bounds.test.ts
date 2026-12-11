/**
 * A column's binary array is refused on the host past each bound PostgreSQL 19 receives an array under
 * (codec/binary.ts measuredArray), before a byte of it is allocated: its count of elements, past array_recv's
 * MaxArraySize (maxArrayElements), however few bytes it takes; and the bytes of the array array_recv builds of it, its
 * header and each element as its receive function holds it, aligned (maxArrayHeldBytes), though its message fits.
 *
 * Oracle: array_recv's own checks restated at their edges (arrayfuncs.c ReadArrayBinary and array_recv, arrayutils.c
 * ArrayGetNItemsSafe): MaxArraySize, 134,217,727 elements; and a bytea of 1,021 bytes, which ReadArrayBinary holds as
 * its 4-byte varlena header and its bytes aligned to 4, 1,028 bytes, beside the array's 24-byte header, so 1,044,495
 * of them take 1,073,740,884 bytes, within MaxAllocSize (1,073,741,823), and 1,044,496 take 1,073,741,912, past it,
 * while their message, 20 + 1,025 bytes each, 1,070,608,420 bytes, fits the longest PostgreSQL reads. The held size of
 * every carrier's array is test/pg/codec/binary.test.ts's, against PostgreSQL's pg_column_size of the array it built.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { arrayHeld, bytesSend, columnSend, measuredArray } from "#compiler/codec/binary.ts"
import { maxArrayElements, maxArrayHeldBytes, messageMaxBytes } from "#compiler/core/wire.ts"
import { emptyCodebook } from "#compiler/ir/codes.ts"
import { AdmittedBytes } from "#compiler/scalar/values/bytes.ts"
import { codecTypes } from "#test/support/unit/codec/support.ts"

type Edge =
	| "booleans one past MaxArraySize"
	| "byteas at the held bound"
	| "byteas one past the held bound"

/** A bytea of 1,021 bytes: 1,028 held, 1,025 on the wire. */
const bytea = new AdmittedBytes(new Uint8Array(1021))

/** `n` byteas of 1,021 bytes, each the one value. */
const byteas = (n: number): ReadonlyArray<AdmittedBytes> => Array.from({ length: n }, () => bytea)

/** The most 1,021-byte byteas whose array array_recv holds within MaxAllocSize. */
const byteasAtBound = 1_044_495

/**
 * A column's array is refused past MaxArraySize elements whatever its bytes, and past MaxAllocSize held bytes though its
 * message fits, each as its own bound, and the array at the held bound is admitted.
 */
export const aColumnsArrayIsRefusedPastMaxArraySizeElementsAndPastMaxAllocSizeHeldBytesThoughItsMessageFits =
	property.exhaust(
		finite((source) =>
			source.draw(
				element<Edge>([
					"booleans one past MaxArraySize",
					"byteas at the held bound",
					"byteas one past the held bound"
				])
			)
		),
		{
			needs: {},
			situations: [
				"booleans one past MaxArraySize",
				"byteas at the held bound",
				"byteas one past the held bound"
			] satisfies ReadonlyArray<Reached<Edge>>,
			check: (_, c: Case<Edge>) => (edge) =>
				Effect.sync(() => {
					c.note(edge)
					switch (edge) {
						case "booleans one past MaxArraySize": {
							assert.equal(maxArrayElements, 134_217_727, "MaxAllocSize / sizeof(Datum)")
							/** An array of that length holding no element, so the count alone is read. */
							const values: Array<boolean> = []
							values.length = maxArrayElements + 1
							const measured = measuredArray(
								columnSend(codecTypes.bool, emptyCodebook),
								"Case",
								"v",
								values
							)
							assert.ok(!measured.ok, "refused by its count before any element is read")
							assert.deepEqual(measured.error, {
								_tag: "LiteralBound",
								input: "Case",
								column: "v",
								excess: { kind: "elements", count: maxArrayElements + 1, limit: maxArrayElements }
							})
							return
						}
						case "byteas at the held bound": {
							const measured = measuredArray(bytesSend, "Case", "v", byteas(byteasAtBound))
							assert.ok(measured.ok, "admitted")
							assert.equal(arrayHeld(measured.value.measure), 1_073_740_884)
							assert.ok(arrayHeld(measured.value.measure) <= maxArrayHeldBytes)
							return
						}
						case "byteas one past the held bound": {
							const values = byteas(byteasAtBound + 1)
							const measured = measuredArray(bytesSend, "Case", "v", values)
							assert.ok(20 + 1025 * values.length <= messageMaxBytes, "its message fits")
							assert.ok(!measured.ok, "refused by its held bytes")
							assert.deepEqual(measured.error, {
								_tag: "LiteralBound",
								input: "Case",
								column: "v",
								excess: { kind: "memory", bytes: 1_073_741_912, limit: maxArrayHeldBytes }
							})
							return
						}
					}
				}),
			oracle: {
				kind: "specification",
				name: "array_recv's MaxArraySize and ReadArrayBinary's and palloc0's MaxAllocSize, at their edges"
			},
			box: "each bound one past its edge, and the held bound at its edge",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/codec/binary.ts",
					original:
						'\tcount > maxArrayElements ? { kind: "elements", count, limit: maxArrayElements } : undefined',
					replacement:
						'\tcount > maxArrayElements + 1 ? { kind: "elements", count, limit: maxArrayElements } : undefined',
					why: "An array of one element past MaxArraySize, which array_recv refuses with 54000 mid-flight, is sent."
				},
				{
					file: "packages/engine/src/codec/binary.ts",
					original: "\treturn held > maxArrayHeldBytes\n",
					replacement: "\treturn held > maxArrayHeldBytes + 1028\n",
					why: "An array whose held bytes pass MaxAllocSize, which ReadArrayBinary or palloc0 refuses mid-flight, is sent."
				},
				{
					file: "packages/engine/src/codec/binary.ts",
					original: "const arrayOverheadBytes = 24",
					replacement: "const arrayOverheadBytes = 16",
					why: "The array's header is counted as ArrayType alone, without its dimension's length and lower bound and MAXALIGN's padding."
				}
			]
		}
	)
