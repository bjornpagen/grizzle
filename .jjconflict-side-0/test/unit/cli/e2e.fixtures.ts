/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * What e2e.test.ts reads: the first end-to-end refused request (engine request version 1), the request the command line
=======
 * What e2e.test.ts reads: the first end-to-end refused request (engine request version 2), the request the command line
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
 * What e2e.test.ts reads: the first end-to-end refused request (engine request version 2), the request the command line
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 * What e2e.test.ts reads: the first end-to-end refused request (engine request version 2), the request the command line
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
 * What e2e.test.ts reads: the first end-to-end refused request (engine request version 2), the request the command line
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * sends the engine for test/fixtures/e2e-v1/refused.schema.ts on a fresh installation.
 */

import { requestLine } from "@bjornpagen/grizzle-engine/protocol"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Record as Rec } from "effect"
import * as refused from "#test/fixtures/e2e-v1/refused.schema.ts"
import { fileText, joinPath, repoRoot } from "#test/support/files.ts"

const module = "test/fixtures/e2e-v1/refused.schema.ts"

/** The request's line, as the command line writes it. */
const refusedRequest = (): string => {
	const described = descOf(
		repoRoot,
		Arr.map(Rec.toEntries(refused), ([name, value]) => ({ module, export: name, value }))
	)
	if (described.kind === "refused") {
		return assert.fail(
			`the writer refused the fixture: ${Arr.join(
				Arr.map(described.refusals, (r) => r.message),
				"; "
			)}`
		)
	}
	const [input, ...rest] = described.inputs
	if (input === undefined || Arr.isArrayNonEmpty(rest)) {
		return assert.fail("one installation")
	}
	const written = encodeInput(input)
	return written.kind === "text"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		? requestLine({ kind: "generate", inputs: [written.text] })
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		? requestLine({
				kind: "generate",
				installations: [
					{
						input: written.text,
						history: { kind: "fresh" },
						planAdvice: "off",
						installer: "bootstrapSuperuser"
					}
				]
			})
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
		: assert.fail(written.refusal.message)
}

/** The committed refused request is the one the command line writes now. */
export const committedRefusedRequestIsCurrent = Effect.gen(function* () {
	const committed = yield* fileText(joinPath(repoRoot, "test/fixtures/e2e-v1/refused.json"))
	assert.equal(
		committed,
		`${refusedRequest()}\n`,
		"test/fixtures/e2e-v1/refused.json is the command line's request"
	)
})
