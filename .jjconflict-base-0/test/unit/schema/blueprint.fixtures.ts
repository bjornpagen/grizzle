/** What blueprint.test.ts reads: metis's Learning Commons schema module and release admin, restated in v2's schema API. */

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { requestLine } from "@bjornpagen/grizzle-engine/protocol"
import type { CompileInput } from "@bjornpagen/grizzle-schema/desc"
import { descOf, type ModuleExport } from "@bjornpagen/grizzle-schema/desc-of"
import { decodeInput, encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import * as standards from "#test/fixtures/consumers/blueprint/standards.schema.ts"
import { fileText, joinPath, repoRoot } from "#test/support/files.ts"

const exportsOf = (
	module: string,
	ns: Readonly<Record<string, unknown>>
): ReadonlyArray<ModuleExport> =>
	Arr.map(Rec.toEntries(ns), ([name, value]) => ({ module, export: name, value }))

/** Every export of the schema module. */
const everyExport = exportsOf("test/fixtures/consumers/blueprint/standards.schema.ts", standards)

/**
 * currentRelease's slice, the first end-to-end program: the declarations it and its principal reach, closed under
 * reference (the writer refuses a reference to a declaration the slice leaves out).
 */
const currentReleaseExports: ReadonlyArray<string> = [
	"LearningCommons",
	"LearningCommonsRelease",
	"KnowledgeGraph",
	"StaffRole",
	"LoadRequested",
	"ReleaseLoaded",
	"ReleaseActivation",
	"loadWasRequested",
	"activationOfLoad",
	"Session",
	"ClerkRole",
	"currentRelease",
	"myRole",
	"Builder",
	"builderReadsActivations",
	"BlueprintApp",
	"BlueprintEndpoint"
]

/** The fixture's two export lists: the whole schema module, and currentRelease's slice of it. */
export const blueprintModules = [
	everyExport,
	Arr.filter(everyExport, (e) => Arr.contains(currentReleaseExports, e.export))
] as const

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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import type { ModuleExport } from "@bjornpagen/grizzle-schema/desc-of"
import { decodeInput, encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert } from "@bjornpagen/testing/assert"
import { Effect } from "effect"
import { fileText, joinPath, repoRoot } from "#test/support/files.ts"
import { blueprintReleaseRequest, inputOf } from "#test/support/written.ts"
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

/**
 * The writer describes the fixture with no refusal, and its canonical text reads back as the same text: every
 * construct the schema module and its release admin use has a description node.
 */
export const theWriterDescribes = (exported: ReadonlyArray<ModuleExport>) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	Effect.sync(() => {
		const written = encodeInput(inputOf(exported))
=======
	Effect.gen(function* () {
		const input = yield* inputOf("Blueprint's schema module", exported)
		const written = encodeInput(input)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	Effect.gen(function* () {
		const input = yield* inputOf("Blueprint's schema module", exported)
		const written = encodeInput(input)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	Effect.gen(function* () {
		const input = yield* inputOf("Blueprint's schema module", exported)
		const written = encodeInput(input)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	Effect.gen(function* () {
		const input = yield* inputOf("Blueprint's schema module", exported)
		const written = encodeInput(input)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	})

/** The path of currentRelease's request line, which the engine's end-to-end case reads. */
const releaseRequestPath = "test/fixtures/consumers/blueprint/release.request.json"

/** The committed request line for currentRelease's slice is the one the command line writes now (a fresh installation). */
export const committedReleaseRequestIsCurrent = Effect.gen(function* () {
	const written = encodeInput(inputOf(blueprintModules[1]))
	if (written.kind !== "text") {
		return assert.fail(written.refusal.message)
	}
	const committed = yield* fileText(joinPath(repoRoot, releaseRequestPath))
	assert.equal(
		committed,
		`${requestLine({ kind: "generate", inputs: [written.text] })}\n`,
		`${releaseRequestPath} is the command line's request`
	)
})
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	}).pipe(Effect.orDie)

/** The committed request line for currentRelease's slice is the one the command line writes now (a fresh installation). */
export const committedReleaseRequestIsCurrent = Effect.gen(function* () {
	const written = yield* blueprintReleaseRequest
	const committed = yield* fileText(joinPath(repoRoot, written.path))
	assert.equal(committed, written.text, `${written.path} is the command line's request`)
}).pipe(Effect.orDie)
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
