/**
 * What counterparts.test.ts reads: the description text the TypeScript writer writes for each schema module the Idris
 * API has a counterpart of (compiler/test/edsl/src/Counterpart), and the text committed beside the counterpart
 * (compiler/test/edsl/counterparts/<name>.desc.json), which compiler/test/edsl/counterparts.sh holds the Idris API's
 * text to. One committed text, two writers held to it: either drifting fails.
 */

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { descShape } from "@bjornpagen/grizzle-schema/shape"
import { canonical } from "@bjornpagen/grizzle-schema/wire"
import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import { fileText, joinPath, repoRoot } from "#test/support/files.ts"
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
	const input = Option.getOrElse(Arr.head(described.inputs), () => assert.fail("one installation"))
	const written = canonical(descShape, input.description, "$")
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

/** The committed counterpart text is the TypeScript writer's text now. */
export const committedTextIsTheWriters = (name: string) =>
	Effect.gen(function* () {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		const committed = yield* fileText(
			joinPath(repoRoot, `compiler/test/edsl/counterparts/${name}.desc.json`)
		)
		assert.equal(
			committed,
			writtenText(name),
			`compiler/test/edsl/counterparts/${name}.desc.json is the writer's`
		)
	})
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		const writer = Rec.get(counterparts, name)
		if (writer._tag === "None") {
			return assert.fail(`no counterpart ${name}`)
		}
		const written = yield* writer.value
		const committed = yield* fileText(joinPath(repoRoot, written.path))
		assert.equal(committed, written.text, `${written.path} is the writer's`)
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
