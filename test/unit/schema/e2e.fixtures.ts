/** What e2e.test.ts reads: the first end-to-end request (engine request version 1) the command line sends the engine. */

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
