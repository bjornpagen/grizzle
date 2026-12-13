/**
 * A load refuses a document whose keys would take more bytes of its apply's credit maps than one jsonb object holds,
 * and binds every other (adapter/load/bind.ts keysWithin, which bindLoadDocument calls with creditMapMostBytes).
 *
 * Each case, a document's mapBytes and a limit, both small, often equal or one apart.
 *
 * Oracle: the specification: refused, naming the document, its bytes and the limit, exactly where its mapBytes pass
 * the limit; else bound as it is.
 */
import { assert } from "@bjornpagen/testing/assert"
import { int, oneOf } from "@bjornpagen/testing/gen"
import type { Gen } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect, Result } from "effect"
import { keysWithin } from "#adapter/load/bind.ts"
import { docOrdinal } from "#compiler/load/types.ts"

/** A document's mapBytes and a limit, the limit drawn at, one under or one over the bytes as often as anywhere. */
const caseGen: Gen<{ readonly bytes: number; readonly limit: number; readonly document: number }> = (source) => {
	const bytes = int(0, 64)(source)
	const limit = oneOf([int(0, 64), int(bytes, bytes), int(Math.max(bytes - 1, 0), bytes + 1)])(source)
	return { bytes, limit, document: int(0, 8)(source) }
}

/** A document is refused for its keys exactly where their bytes pass the limit. */
export const aDocumentIsRefusedForItsKeysExactlyWherePastTheLimit = property.explore(caseGen, {
	needs: {},
	situations: [],
	check: () => (drawn) =>
		Effect.sync(() => {
			const bound = {
				document: docOrdinal(drawn.document),
				stages: new Map(),
				bytes: 0,
				mapBytes: drawn.bytes,
				cutKeys: []
			}
			const within = keysWithin(bound, drawn.limit)
			if (drawn.bytes > drawn.limit) {
				assert.deepEqual(
					within,
					Result.fail({ kind: "keys", document: bound.document, bytes: drawn.bytes, bound: drawn.limit }),
					"a document past the limit is refused naming its bytes and the limit"
				)
				return
			}
			assert.deepEqual(within, Result.succeed(bound), "a document within the limit is bound as it is")
		}),
	oracle: {
		kind: "specification",
		name: "adapter/load/bind.ts keysWithin: refused iff mapBytes > limit"
	},
	kept: [],
	kills: [
		{
			file: "packages/grizzle/src/adapter/load/bind.ts",
			original: "\tbound.mapBytes > limit\n",
			replacement: "\tbound.mapBytes >= limit\n",
			why: "A document whose keys take exactly the bytes one jsonb object holds is refused, though its apply's map fits."
		},
		{
			file: "packages/grizzle/src/adapter/load/bind.ts",
			original: "\tbound.mapBytes > limit\n",
			replacement: "\tbound.mapBytes > limit + 1\n",
			why: "A document whose keys pass the bound by one byte is bound, and its apply's credit map fails at run time."
		}
	]
})
