/**
 * What counterparts.test.ts reads: the description text the TypeScript writer writes for each schema module the Idris
 * API has a counterpart of (compiler/test/edsl/src/Counterpart), and the text committed beside the counterpart
 * (compiler/test/edsl/counterparts/<name>.desc.json), which compiler/test/edsl/counterparts.sh holds the Idris API's
 * text to. One committed text, two writers held to it: either drifting fails.
 */

import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { descShape } from "@bjornpagen/grizzle-schema/shape"
import { canonical } from "@bjornpagen/grizzle-schema/wire"
import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import { fileText, joinPath, repoRoot } from "#test/support/files.ts"
import { installationKey } from "#test/support/installation.ts"
import * as qti from "#test/unit/schema/fixtures/qti.schema.ts"

/** Each counterpart: its name, the TypeScript schema module and what it exports. */
const counterparts = [
	{ name: "qti", module: "test/unit/schema/fixtures/qti.schema.ts", exports: qti }
] as const

/** The counterparts' names, the box the test exhausts. */
export const counterpartNames: ReadonlyArray<string> = Arr.map(counterparts, (c) => c.name)

/** The TypeScript writer's canonical text of the counterpart's description. */
const writtenText = (name: string): string => {
	const c = Option.getOrElse(
		Arr.findFirst(counterparts, (x) => x.name === name),
		() => assert.fail(`no counterpart ${name}`)
	)
	const described = descOf(
		installationKey("qti"),
		repoRoot,
		Arr.map(Rec.toEntries(c.exports), ([e, value]) => ({ module: c.module, export: e, value }))
	)
	if (described.kind === "refused") {
		return assert.fail(
			`refused: ${Arr.join(
				Arr.map(described.refusals, (r) => r.message),
				"; "
			)}`
		)
	}
	const input = described.kind === "described" ? described.input : assert.fail("one installation")
	const written = canonical(descShape, input.description, "$")
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

/** The committed counterpart text is the TypeScript writer's text now. */
export const committedTextIsTheWriters = (name: string) =>
	Effect.gen(function* () {
		const committed = yield* fileText(
			joinPath(repoRoot, `compiler/test/edsl/counterparts/${name}.desc.json`)
		)
		assert.equal(
			committed,
			writtenText(name),
			`compiler/test/edsl/counterparts/${name}.desc.json is the writer's`
		)
	})
