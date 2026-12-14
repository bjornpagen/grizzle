/** What blueprint.test.ts reads: metis's Learning Commons schema module and release admin, restated in v2's schema API. */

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

/**
 * The writer describes the fixture with no refusal, and its canonical text reads back as the same text: every
 * construct the schema module and its release admin use has a description node.
 */
export const theWriterDescribes = (exported: ReadonlyArray<ModuleExport>) =>
	Effect.sync(() => {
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
		`${requestLine({
			kind: "generate",
			installations: [
				{
					input: written.text,
					history: { kind: "fresh" },
					planAdvice: "off",
					installer: "bootstrapSuperuser"
				}
			]
		})}\n`,
		`${releaseRequestPath} is the command line's request`
	)
})
