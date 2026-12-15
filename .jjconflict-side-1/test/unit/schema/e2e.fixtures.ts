/** What e2e.test.ts reads: the first end-to-end request (engine request version 1) the command line sends the engine. */

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { requestLine } from "@bjornpagen/grizzle-engine/protocol"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { compileInputShape } from "@bjornpagen/grizzle-schema/shape"
import { canonical } from "@bjornpagen/grizzle-schema/wire"
import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import * as web from "#test/fixtures/e2e-v1/web.schema.ts"
import { fileText, joinPath, repoRoot } from "#test/support/files.ts"

const module = "test/fixtures/e2e-v1/web.schema.ts"

/** The request's canonical text, as the command line writes it for a fresh installation. */
const requestText = (): string => {
	const described = descOf(
		repoRoot,
		Arr.map(Rec.toEntries(web), ([name, value]) => ({ module, export: name, value }))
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
	const written = canonical(compileInputShape, input, "$")
	return written.kind === "text"
		? requestLine({ kind: "generate", inputs: [written.text] })
		: assert.fail(written.refusal.message)
}

/** The committed request is the one the writer writes now. */
export const committedRequestIsCurrent = Effect.gen(function* () {
	const committed = yield* fileText(joinPath(repoRoot, "test/fixtures/e2e-v1/request.json"))
	assert.equal(
		committed,
		`${requestText()}\n`,
		"test/fixtures/e2e-v1/request.json is the writer's request"
	)
})
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { assert } from "@bjornpagen/testing/assert"
import { Effect } from "effect"
import { fileText, joinPath, repoRoot } from "#test/support/files.ts"
import { e2eRequest } from "#test/support/written.ts"

/** The committed request is the one the writer writes now (`pnpm gen:fixtures` writes it). */
export const committedRequestIsCurrent = Effect.gen(function* () {
	const written = yield* e2eRequest
	const committed = yield* fileText(joinPath(repoRoot, written.path))
	assert.equal(committed, written.text, `${written.path} is the writer's request`)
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
