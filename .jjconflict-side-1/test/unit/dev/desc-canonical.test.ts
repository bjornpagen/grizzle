/**
 * Every description fixture of the repository is a compile input's canonical text: decoded and encoded again, it is
 * the same bytes. A fixture an editor touched (a trailing newline, members out of their order, an old format version)
 * fails here, by its name, rather than as a decode error inside the suite that reads it. A fixture a test reads as a
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
 * refused input (desc-canonical.fixtures.ts refusedFixtures) must not decode, and must exist.
 *
 * Oracle: the specification, the wire's one form (packages/schema/src/wire.ts decodeInput and encodeInput).
 */
import { decodeInput, encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { embeddedDescriptions } from "#scripts/dev/shared/desc-embeds.ts"
import { fileText, joinPath } from "#test/support/files.ts"
import { descFixtures, embeddingFiles } from "#test/unit/dev/desc-canonical.dictionary.ts"
import { formatVersion, refusedFixtures } from "#test/unit/dev/desc-canonical.fixtures.ts"
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * refused input (scripts/dev/shared/desc-canonical.ts refusedFixtures) must not decode, and must exist. The check is
 * scripts/dev/shared/desc-canonical.ts canonicalFault, which desc-embeds.ts runs on every landing too.
 *
 * Oracle: the specification, the wire's one form (packages/schema/src/wire.ts decodeInput and encodeInput).
 */
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import { canonicalFault } from "#scripts/dev/shared/desc-canonical.ts"
import { embeddedDescriptions } from "#scripts/dev/shared/desc-embeds.ts"
import { fileText, joinPath } from "#test/support/files.ts"
import { descFixtures, embeddingFiles } from "#test/unit/dev/desc-canonical.dictionary.ts"
import { formatVersion } from "#test/unit/dev/desc-canonical.fixtures.ts"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export const everyDescFixtureIsItsCanonicalText = property.exhaust(descFixtures, {
	box: "every .desc fixture under compiler/ and test/, each read whole",
	needs: { checkout: Checkout.dir },
	situations: [],
	check: (resources) => (file) =>
		Effect.gen(function* () {
			const checkout = yield* resources.checkout
			const text = yield* fileText(joinPath(checkout, file))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			const decoded = decodeInput(text)
			const refusedFor = refusedFixtures.get(file)
			if (refusedFor !== undefined) {
				assert.ok(
					decoded.kind === "refused",
					`${file} decodes, but its test reads it as refused: ${refusedFor}`
				)
				return
			}
			assert.ok(
				decoded.kind === "decoded",
				`${file} is no compile input's canonical text: ${decoded.kind === "refused" ? `${decoded.refusal.path}: ${decoded.refusal.message}` : ""}`
			)
			const written = encodeInput(decoded.input)
			assert.ok(
				written.kind === "text" && written.text === text,
				`${file} decodes but is not its own canonical text: write it as encodeInput writes it`
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			const fault = canonicalFault(file, text)
			assert.ok(
				Option.isNone(fault),
				Option.getOrElse(fault, () => "")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
