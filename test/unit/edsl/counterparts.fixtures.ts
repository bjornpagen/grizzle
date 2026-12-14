/**
 * What counterparts.test.ts reads: the description text the TypeScript writer writes for each schema module the Idris
 * API has a counterpart of (compiler/test/edsl/src/Counterpart), and the text committed beside the counterpart
 * (compiler/test/edsl/counterparts/<name>.desc.json), which compiler/test/edsl/counterparts.sh holds the Idris API's
 * text to. One committed text, two writers held to it: either drifting fails.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Effect, Record as Rec } from "effect"
import { fileText, joinPath, repoRoot } from "#test/support/files.ts"
import { counterpart } from "#test/support/written.ts"
import * as qti from "#test/unit/schema/fixtures/qti.schema.ts"

/** Each counterpart's writer, by its name: the TypeScript schema module and what it exports. */
export const counterparts: Readonly<Record<string, ReturnType<typeof counterpart>>> = {
	qti: counterpart("qti", "test/unit/schema/fixtures/qti.schema.ts", qti)
}

/** The counterparts' names, the box the test exhausts. */
export const counterpartNames: ReadonlyArray<string> = Rec.keys(counterparts)

/** The committed counterpart text is the TypeScript writer's text now. */
export const committedTextIsTheWriters = (name: string) =>
	Effect.gen(function* () {
		const writer = Rec.get(counterparts, name)
		if (writer._tag === "None") {
			return assert.fail(`no counterpart ${name}`)
		}
		const written = yield* writer.value
		const committed = yield* fileText(joinPath(repoRoot, written.path))
		assert.equal(committed, written.text, `${written.path} is the writer's`)
	}).pipe(Effect.orDie)
