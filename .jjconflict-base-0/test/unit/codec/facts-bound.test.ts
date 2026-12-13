/**
 * A call is refused as the fact that takes it past what the host holds of one call is read (core/text.ts
 * hostMapMaxEntries, FactTally), before any map holds it: an input's read and its kept reads each count every fact
 * among those the call states (codec/recordset.ts RelationNormalizer `read`, `kept`), so the fact past the bound is the
 * FactsBound, never the untyped RangeError a native Map throws past its capacity.
 *
 * Oracle: the bound restated, 2^24 entries, V8's last Map capacity; the call's tally is begun next to it, so the edge is
 * met by a few facts, not sixteen million.
 */

import * as Result from "@bjornpagen/grizzle-text/base/result"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	positionalColumns,
	type ReadRelation,
	relationNormalizer
} from "#compiler/codec/recordset.ts"
import type { EncodingFailure } from "#compiler/core/errors.ts"
import { hostMapMaxEntries, FactTally } from "#compiler/core/text.ts"
import { emptyCodebook } from "#compiler/ir/codes.ts"
import type { FactsBound } from "#compiler/ir/products.ts"
import { succeeded } from "#test/support/assert.ts"
import { codecTypes } from "#test/support/unit/codec/support.ts"

type Edge =
	| "a read whose last fact is the bound's"
	| "a read whose last fact passes the bound"
	| "kept reads that pass the bound"

/** A relation input of one boolean field. */
const normalizer = relationNormalizer({
	relation: "Case",
	columns: positionalColumns([{ name: "v", type: codecTypes.bool }]),
	slot: { kind: "slot", name: "Case" },
	codes: emptyCodebook
})

/** A call's tally that has stated `count` facts already. */
const statedAt = (count: number): FactTally => {
	const stated = new FactTally()
	stated.add(count)
	return stated
}

/** A call's facts are refused as the one past the host's bound is read, and admitted up to it. */
export const aCallsFactsAreRefusedAsTheOnePastTheHostsBoundIsReadAndAdmittedUpToIt =
	property.exhaust(
		finite((source) =>
			source.draw(
				element<Edge>([
					"a read whose last fact is the bound's",
					"a read whose last fact passes the bound",
					"kept reads that pass the bound"
				])
			)
		),
		{
			needs: {},
			situations: [
				"a read whose last fact is the bound's",
				"a read whose last fact passes the bound",
				"kept reads that pass the bound"
			] satisfies ReadonlyArray<Reached<Edge>>,
			check: (_, c: Case<Edge>) => (edge) =>
				Effect.sync(() => {
					c.note(edge)
					assert.equal(hostMapMaxEntries, 2 ** 24, "V8's last Map capacity")
					const facts = [{ v: true }, { v: false }]
					const bound: Result.Result<ReadRelation, EncodingFailure | FactsBound> = Result.err({
						_tag: "FactsBound",
						count: hostMapMaxEntries + 1,
						limit: hostMapMaxEntries
					})
					switch (edge) {
						case "a read whose last fact is the bound's": {
							const read = normalizer.read(facts, statedAt(hostMapMaxEntries - 2))
							assert.equal(succeeded(read).count, 2)
							return
						}
						case "a read whose last fact passes the bound":
							assert.deepEqual(normalizer.read(facts, statedAt(hostMapMaxEntries - 1)), bound)
							return
						case "kept reads that pass the bound": {
							const reads = Arr.map(facts, (fact) => succeeded(normalizer.readRow(fact)))
							assert.deepEqual(normalizer.kept(reads, statedAt(hostMapMaxEntries - 1)), bound)
							return
						}
					}
				}),
			oracle: { kind: "specification", name: "the host's bound of facts per call, 2^24, restated" },
			box: "a call's tally begun next to the bound, then two facts read, or kept",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/codec/recordset.ts",
					original: "\t\t\tif (!stated.add(1)) {",
					replacement: "\t\t\tif (!stated.add(0)) {",
					why: "An input's read counts none of its facts, so a call past the host's bound reaches a native Map past its capacity, an untyped RangeError."
				},
				{
					file: "packages/engine/src/codec/recordset.ts",
					original: "\t\tif (!stated.add(reads.length)) {",
					replacement: "\t\tif (!stated.add(0)) {",
					why: "Kept reads count none of their facts, so a call whose inputs decode admitted passes the host's bound unrefused."
				}
			]
		}
	)
