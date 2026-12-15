/** The public runtime's relation input codec on the digest rows of modulePathsOf. */
import * as gRun from "@bjornpagen/grizzle/run"
import { assert, assertVariant } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { array, finite, int } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"

type Shape = "empty" | "single" | "multiple" | "too short" | "too long"

/** SHA-256 is 256 bits, addressed by byte. */
const width = 256 / 8

/** Each wire row carries its exact digest. A refusal locates the first wrong width in the input. */
export const modulePathsDigestsRoundTripOrNameTheFirstBadRow = property.exhaust(
	finite(array(int(width - 1, width + 1), { min: 0, max: 3 })),
	{
		needs: {},
		situations: ["empty", "single", "multiple", "too short", "too long"] satisfies ReadonlyArray<
			Reached<Shape>
		>,
		check: (_, c) => (widths) =>
			Effect.sync(() => {
				const digests = Arr.map(widths, (length, i) => ({
					configDigest: Uint8Array.from({ length }, (_, j) => i + j)
				}))
				const encoded = gRun.kit.encode(Number.MAX_SAFE_INTEGER, (k) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					k.rows(digests, ["digests"], (row, field, path) => [
=======
					k.columns(digests, ["digests"], 1, (row, field, path) => [
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
					k.columns(digests, ["digests"], 1, (row, field, path) => [
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
					k.rows(digests, ["digests"], (row, field, path) => [
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
					k.rows(digests, ["digests"], (row, field, path) => [
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
						field.sha256Text(row.configDigest, Arr.append(path, "configDigest"))
					])
				)
				const bad = Arr.findFirstIndex(widths, (length) => length !== width)
				if (Option.isSome(bad)) {
					assertVariant(encoded, "tag", "InputRefused")
					assert.deepEqual(encoded.fault.path, ["digests", String(bad.value), "configDigest"])
					c.note(Arr.getUnsafe(widths, bad.value) < width ? "too short" : "too long")
					return
				}
				assertVariant(encoded, "tag", "Encoded")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				const rows = Arr.map(gRun.wire.array(encoded.value), (row) =>
					Arr.map(gRun.wire.record(row), gRun.wire.sha256)
				)
				assert.deepEqual(
					rows,
					Arr.map(digests, (row) => [row.configDigest])
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
				assert.equal(encoded.value.length, 1)
				const rows: Array<Uint8Array> = Arr.map(
					gRun.wire.array(gRun.kit.at(encoded.value, 0)),
					gRun.wire.sha256
=======
				const rows: Array<Uint8Array> = Arr.map(gRun.wire.array(encoded.value), (row) =>
					gRun.wire.sha256(gRun.kit.at(gRun.wire.record(row), 0))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				const rows: Array<Uint8Array> = Arr.map(gRun.wire.array(encoded.value), (row) =>
					gRun.wire.sha256(gRun.kit.at(gRun.wire.record(row), 0))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				)
				assert.deepEqual(
					rows,
					Arr.map(digests, (row) => row.configDigest)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				)
				c.note(Arr.isArrayEmpty(rows) ? "empty" : rows.length === 1 ? "single" : "multiple")
			}),
		oracle: {
			kind: "second-implementation",
			name: "SHA-256 width and the PostgreSQL wire reader against the encoder"
		},
		box: "zero to three rows, each a byte short, exact or a byte long, including an interior refusal",
		kept: [],
		kills: []
	}
)
