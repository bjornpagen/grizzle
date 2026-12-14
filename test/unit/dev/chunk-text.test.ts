/**
 * Grizzle.Emit.ChunkText is exactly what scripts/gen/chunks.ts writes from compiler/lower/chunks/*.ts: the chunks'
 * files are the one source of the text a generated module carries, so a chunk edited without regenerating, or the
 * Idris edited by hand, fails here.
 *
 * Oracle: the specification, the generator's output over the checkout's chunk files.
 */
import { assert } from "@bjornpagen/testing/assert"
import { constant, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { chunkTextIsFresh } from "#scripts/gen/chunks.ts"

export const chunkTextIsWhatTheChunkFilesGenerate = property.exhaust(
	finite(constant("ChunkText.idr")),
	{
		box: "the one generated Idris module of the chunks",
		needs: {},
		situations: [],
		check: () => () =>
			Effect.sync(() => {
				assert.ok(
					chunkTextIsFresh(),
					"ChunkText.idr differs from its chunks: run node scripts/gen/chunks.ts"
				)
			}),
		oracle: { kind: "specification", name: "scripts/gen/chunks.ts over compiler/lower/chunks" },
		show: (name) => name,
		kept: [],
		kills: [
			{
				file: "compiler/lower/chunks/is-nfc.ts",
				original: 'text.normalize("NFC") === text',
				replacement: 'text.normalize("NFD") === text',
				why: "A chunk changed without regenerating ChunkText would ship the old text in every generated module."
			}
		]
	}
)
