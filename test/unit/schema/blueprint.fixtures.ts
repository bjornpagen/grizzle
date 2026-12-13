/** What blueprint.test.ts reads: metis's Learning Commons schema module and release admin, restated in v2's schema API. */

import type { CompileInput } from "@bjornpagen/grizzle-schema/desc"
import { descOf, type ModuleExport } from "@bjornpagen/grizzle-schema/desc-of"
import { decodeInput, encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import * as standards from "#test/fixtures/consumers/blueprint/standards.schema.ts"
import { repoRoot } from "#test/support/files.ts"

const module = "test/fixtures/consumers/blueprint/standards.schema.ts"

const exported: ReadonlyArray<ModuleExport> = Arr.map(
	Rec.toEntries(standards),
	([name, value]) => ({
		module,
		export: name,
		value
	})
)

/** The fixture's one compile input, or a failure naming every refusal and where its call stands. */
const inputOf = (exports: ReadonlyArray<ModuleExport>): CompileInput => {
	const described = descOf(repoRoot, exports)
	if (described.kind === "refused") {
		return assert.fail(
			`refused: ${Arr.join(
				Arr.map(described.refusals, (r) => `${r.file}:${r.line} ${r.code} ${r.message}`),
				"; "
			)}`
		)
	}
	assert.equal(described.inputs.length, 1, "one installation")
	return Option.getOrElse(Arr.head(described.inputs), () => assert.fail("one installation"))
}

/**
 * The writer describes the fixture with no refusal, and its canonical text reads back as the same text: every
 * construct the schema module and its release admin use has a description node.
 */
export const theWriterDescribesTheSchema = Effect.sync(() => {
	const written = encodeInput(inputOf(exported))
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
})
