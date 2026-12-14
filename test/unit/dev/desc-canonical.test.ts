/**
 * Every description fixture of the repository is a compile input's canonical text: decoded and encoded again, it is
 * the same bytes. A fixture an editor touched (a trailing newline, members out of their order, an old format version)
 * fails here, by its name, rather than as a decode error inside the suite that reads it. A fixture a test reads as a
 * refused input (desc-canonical.fixtures.ts refusedFixtures) must not decode, and must exist.
 *
 * Oracle: the specification, the wire's one form (packages/schema/src/wire.ts decodeInput and encodeInput).
 */
import { decodeInput, encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { fileText, joinPath } from "#test/support/files.ts"
import { descFixtures } from "#test/unit/dev/desc-canonical.dictionary.ts"
import { refusedFixtures } from "#test/unit/dev/desc-canonical.fixtures.ts"

export const everyDescFixtureIsItsCanonicalText = property.exhaust(descFixtures, {
	box: "every .desc fixture under compiler/ and test/, each read whole",
	needs: { checkout: Checkout.dir },
	situations: [],
	check: (resources) => (file) =>
		Effect.gen(function* () {
			const checkout = yield* resources.checkout
			const text = yield* fileText(joinPath(checkout, file))
			const decoded = decodeInput(text)
			const refusedFor = refusedFixtures.get(file)
			if (refusedFor !== undefined) {
				assert.ok(decoded.kind === "refused", `${file} decodes, but its test reads it as refused: ${refusedFor}`)
				return
			}
			assert.ok(
				decoded.kind === "decoded",
				`${file} is no compile input's canonical text: ${decoded.kind === "refused" ? `${decoded.refusal.path}: ${decoded.refusal.message}` : ""}`
			)
			if (decoded.kind !== "decoded") return
			const written = encodeInput(decoded.input)
			assert.ok(
				written.kind === "text" && written.text === text,
				`${file} decodes but is not its own canonical text: write it as encodeInput writes it`
			)
		}),
	oracle: { kind: "specification", name: "the wire's one form: decode, then encode, is the identity on a fixture" },
	show: (file) => file,
	kept: [],
	kills: [
		{
			file: "compiler/plan/test/fixtures/scan.desc",
			original: '{"description":',
			replacement: '{ "description":',
			why: "A fixture an editor reformatted: whitespace out of its one form, which every reader refuses."
		}
	]
})

