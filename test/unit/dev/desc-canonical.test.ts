/**
 * Every description fixture of the repository is a compile input's canonical text: decoded and encoded again, it is
 * the same bytes. A fixture an editor touched (a trailing newline, members out of their order, an old format version)
 * fails here, by its name, rather than as a decode error inside the suite that reads it. A fixture a test reads as a
 * refused input (scripts/dev/shared/desc-canonical.ts refusedFixtures) must not decode, and must exist. The check is
 * scripts/dev/shared/desc-canonical.ts canonicalFault, which desc-embeds.ts runs on every landing too.
 *
 * Oracle: the specification, the wire's one form (packages/schema/src/wire.ts decodeInput and encodeInput).
 */
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { property } from "@bjornpagen/testing/property"
<<<<<<< 604343eda74f0250f674f39dea033add3077dd84
import { Array as Arr, Effect, Option } from "effect"
import { canonicalFault } from "#scripts/dev/shared/desc-canonical.ts"
import { embeddedDescriptions } from "#scripts/dev/shared/desc-embeds.ts"
=======
import { Array as Arr, Effect } from "effect"
import { embeddedDescriptions, isBareDescription } from "#scripts/dev/shared/desc-embeds.ts"
>>>>>>> ad2738a4a9e8e693c55fbd3ed19b0cf024515031
import { fileText, joinPath } from "#test/support/files.ts"
import { descFixtures, embeddingFiles } from "#test/unit/dev/desc-canonical.dictionary.ts"
import { formatVersion } from "#test/unit/dev/desc-canonical.fixtures.ts"

export const everyDescFixtureIsItsCanonicalText = property.exhaust(descFixtures, {
	box: "every .desc fixture under compiler/ and test/, each read whole",
	needs: { checkout: Checkout.dir },
	situations: [],
	check: (resources) => (file) =>
		Effect.gen(function* () {
			const checkout = yield* resources.checkout
			const text = yield* fileText(joinPath(checkout, file))
			const fault = canonicalFault(file, text)
			assert.ok(
				Option.isNone(fault),
				Option.getOrElse(fault, () => "")
			)
		}),
	oracle: {
		kind: "specification",
		name: "the wire's one form: decode, then encode, is the identity on a fixture"
	},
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

/**
 * Every description the repository embeds states the format version the compiler reads, whatever file holds it: a
 * .desc fixture, a request or refusal fixture (.json, .jsonl), an Idris test's escaped string, a TypeScript fixture.
 * Each is found by its own format marker (scripts/dev/shared/desc-embeds.ts, the finder a Desc bump's crossing runs),
 * never by a file's extension, so a bump that leaves one behind fails here by its file, line and version: IndexTest's
 * stood at v29 under v30 (38599a11 crossed it by hand), and test/fixtures/e2e-v1/refused.json at v30 under v31
 * (f5c25bde).
 */
export const everyEmbeddedDescStatesTheCurrentVersion = property.exhaust(embeddingFiles, {
	box: "every file of compiler/, test/, packages/ and scripts/ embedding a description, each read whole",
	needs: { checkout: Checkout.dir },
	situations: [],
	check: (resources) => (file) =>
		Effect.gen(function* () {
			const checkout = yield* resources.checkout
			const text = yield* fileText(joinPath(checkout, file))
			assert.ok(
				!isBareDescription(text),
				`${file} holds a description stating no format version: write it beside its format and version (encodeVersionedDesc), so a Desc bump finds it`
			)
			const stale = Arr.filter(embeddedDescriptions(text), (e) => e.version !== formatVersion)
			assert.ok(
				stale.length === 0,
				`${file} embeds descriptions not at format version ${formatVersion}: ${Arr.join(
					Arr.map(stale, (e) => `line ${e.line} at v${e.version}`),
					", "
				)}; cross it (node scripts/dev/desc-embeds.ts lists every one)`
			)
		}),
	oracle: {
		kind: "specification",
		name: "Grizzle.Desc.Ast's formatVersion, the one version a compile input states"
	},
	show: (file) => file,
	kept: [],
	kills: [
		{
			file: "compiler/analysis/test/src/IndexTest.idr",
			original: '\\"spans\\":{\\"files\\":[],\\"spans\\":[]},\\"version\\":',
			replacement: '\\"spans\\":{\\"files\\":[],\\"spans\\":[]},\\"version\\":1',
			why: "An Idris test's escaped description a Desc bump left behind, at a version no reader takes."
		},
		{
			file: "test/fixtures/e2e-v1/refused.json",
			original: '"spans":{"files":["test/fixtures/e2e-v1/refused.schema.ts"],',
			replacement: '"version":1,"spans":{"files":["test/fixtures/e2e-v1/refused.schema.ts"],',
			why: "A request fixture's embedded description at a version no reader takes."
		}
	]
})
