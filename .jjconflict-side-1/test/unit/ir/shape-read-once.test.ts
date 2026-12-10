/**
 * The structural decoders (ir/shape.ts) read a caller's value once, and decide one input alike whatever decoder reads
 * it:
 *
 * - A plain object's symbol keys are no member of what it decodes to, for every object decoder alike, a strict
 *   object's, a tagged union's and a record's (readObject): the host's builders mark values under symbols of their own
 *   (core/phantom.ts builtMark), and the object decodes as it would without them, where a strict object's refused
 *   them and a tagged union's and a record's dropped them.
 * - An array of a fixed count (single, pairShape, empty) or of at most one (atMostOne) is read once (arrayRead) and its
 *   count is the count of what was read: an array whose length the caller's code changes between two reads (a proxy)
 *   is refused for the count it read, where one read of its length admitted the count and a second read the items,
 *   whose leading ones the tuple kept.
 *
 * Oracles: the rule restated for each decoder; the proxy's reads counted.
 *
 * Features: each object decoder, each counted array decoder.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { boolean, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import * as S from "#compiler/ir/shape.ts"
import { refused, succeeded } from "#test/support/assert.ts"

type ObjectDecoder = "a strict object" | "a tagged union" | "a record"

/** Each object decoder: a record, or of an object of named fields, a tagged union or a strict object. */
const objectDecoderGen = finite((source): ObjectDecoder =>
	source.draw(boolean) ? "a record" : source.draw(boolean) ? "a tagged union" : "a strict object"
)

const shapeOf = (d: ObjectDecoder): S.Shape<unknown> => {
	switch (d) {
		case "a strict object":
			return S.struct({ kind: S.string, n: S.integer })
		case "a tagged union":
			return S.tagged<{ readonly kind: "a"; readonly n: number }>()("kind", {
				a: S.struct({ n: S.integer })
			})
		case "a record":
			return S.recordShape(S.integer, S.nonEmptyString)
	}
}

/** Every object decoder decodes a plain object holding a symbol key as it decodes it without the key. */
export const everyObjectDecoderDecodesAPlainObjectHoldingASymbolKeyAsItDecodesItWithout =
	property.exhaust(objectDecoderGen, {
		box: "a strict object, a tagged union and a record, each over a value with and without a symbol key",
		needs: {},
		situations: ["a strict object", "a tagged union", "a record"] satisfies ReadonlyArray<
			Reached<ObjectDecoder>
		>,
		check: (_, c: Case<ObjectDecoder>) => (d: ObjectDecoder) =>
			Effect.sync(() => {
				const shape = shapeOf(d)
				const plainValue = d === "a record" ? { n: 1 } : { kind: "a", n: 1 }
				const plainly = succeeded(
					S.decodeWith(shape, plainValue, "v"),
					`${d}: a plain object decodes`
				)
				const keyed = { ...plainValue, [Symbol("extra")]: 1 }
				assert.deepEqual(
					succeeded(S.decodeWith(shape, keyed, "v"), `${d}: a symbol-keyed object decodes`),
					plainly,
					`${d}: as it decodes without the symbol key`
				)
				c.note(d)
			}),
		oracle: {
			kind: "specification",
			name: "ir/shape.ts readObject restated: a symbol key is no member of a Description, whatever decoder reads it"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/shape.ts",
				original:
					"\t\tconst copy: Record<string, unknown> = {}\n\t\tfor (const key of Object.keys(value)) {\n",
				replacement:
					'\t\tif (Object.getOwnPropertySymbols(value).length > 0) {\n\t\t\treturn { kind: "other" }\n\t\t}\n\t\tconst copy: Record<string, unknown> = {}\n\t\tfor (const key of Object.keys(value)) {\n',
				why: "An object decoder refuses a value its host's builder marked under a symbol, though the mark is no member of the Description."
			}
		]
	})

type Counted = "single" | "a pair" | "at most one"

/** Each counted decoder: at most one, or of a fixed count, one or two. */
const countedGen = finite((source): Counted =>
	source.draw(boolean) ? "at most one" : source.draw(boolean) ? "a pair" : "single"
)

/** The counted decoder, and the length the proxy reports first: the count it admits. */
const countedOf = (
	d: Counted
): { readonly shape: S.Shape<ReadonlyArray<number>>; readonly n: number } => {
	switch (d) {
		case "single":
			return { shape: S.single(S.integer), n: 1 }
		case "a pair":
			return { shape: S.pairShape(S.integer), n: 2 }
		case "at most one":
			return { shape: S.atMostOne(S.integer), n: 1 }
	}
}

/**
 * An array whose length reads `n` the first time and `n + 1` after, over n + 1 items: the caller's code changing it
 * between two reads.
 */
const growing = (n: number): ReadonlyArray<number> => {
	const items = Array.from({ length: n + 1 }, (_, i) => i)
	let reads = 0
	return new Proxy(items, {
		get: (target, property, receiver): unknown => {
			if (property === "length") {
				reads += 1
				return reads === 1 ? n : n + 1
			}
			const value: unknown = Reflect.get(target, property, receiver)
			return value
		}
	})
}

/** A counted array decoder reads its array once, and refuses one that grows between two reads for the count it read. */
export const aCountedArrayDecoderReadsItsArrayOnceAndRefusesOneThatGrowsForTheCountItRead =
	property.exhaust(countedGen, {
		box: "single, a pair and at most one, each over an array that grows by one between two reads of its length",
		needs: {},
		situations: ["single", "a pair", "at most one"] satisfies ReadonlyArray<Reached<Counted>>,
		check: (_, c: Case<Counted>) => (d: Counted) =>
			Effect.sync(() => {
				const { shape, n } = countedOf(d)
				refused(
					S.decodeWith(shape, growing(n), "v"),
					"MalformedDescription",
					`${d}: refused, not truncated`
				)
				c.note(d)
			}),
		oracle: {
			kind: "specification",
			name: "ir/shape.ts readArray restated: a caller's array is read once, and every decision reads that one copy"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/shape.ts",
				original: "\t\t\tif (read.items.length !== n) {\n",
				replacement: "\t\t\tif (false) {\n",
				why: "A fixed count is judged by no count of what was read, so an array that grows past the count between two reads is truncated to it."
			}
		]
	})
