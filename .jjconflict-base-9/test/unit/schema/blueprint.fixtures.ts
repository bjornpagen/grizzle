/** What blueprint.test.ts reads: metis's Learning Commons schema module and release admin, restated in v2's schema API. */

import type { ModuleExport } from "@bjornpagen/grizzle-schema/desc-of"
import { decodeInput, encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert } from "@bjornpagen/testing/assert"
import { Effect } from "effect"
import { fileText, joinPath, repoRoot } from "#test/support/files.ts"
import { blueprintReleaseRequest, inputOf } from "#test/support/written.ts"

/**
 * The writer describes the fixture with no refusal, and its canonical text reads back as the same text: every
 * construct the schema module and its release admin use has a description node.
 */
export const theWriterDescribes = (exported: ReadonlyArray<ModuleExport>) =>
	Effect.gen(function* () {
		const input = yield* inputOf("Blueprint's schema module", exported)
		const written = encodeInput(input)
		if (written.kind !== "text") {
			return assert.fail(
				`the writer's input is refused at ${written.refusal.path}: ${written.refusal.message}`
			)
		}
		const decoded = decodeInput(written.text)
		if (decoded.kind !== "decoded") {
			return assert.fail("the writer's text reads back")
		}
		const again = encodeInput(decoded.input)
		assert.equal(again.kind === "text" ? again.text : "", written.text, "and writes the same bytes")
	}).pipe(Effect.orDie)

/** The committed request line for currentRelease's slice is the one the command line writes now (a fresh installation). */
export const committedReleaseRequestIsCurrent = Effect.gen(function* () {
	const written = yield* blueprintReleaseRequest
	const committed = yield* fileText(joinPath(repoRoot, written.path))
	assert.equal(committed, written.text, `${written.path} is the command line's request`)
}).pipe(Effect.orDie)
