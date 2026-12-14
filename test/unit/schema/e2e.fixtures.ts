/** What e2e.test.ts reads: the first end-to-end request (engine request version 1) the command line sends the engine. */

import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { compileInputShape } from "@bjornpagen/grizzle-schema/shape"
import { canonical } from "@bjornpagen/grizzle-schema/wire"
import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Record as Rec } from "effect"
import * as web from "#test/fixtures/e2e-v1/web.schema.ts"
import { fileText, joinPath, repoRoot } from "#test/support/files.ts"
import { installationKey } from "#test/support/installation.ts"

const module = "test/fixtures/e2e-v1/web.schema.ts"

/** The request's canonical text, as the command line writes it for a fresh installation. */
const requestText = (): string => {
	const described = descOf(
		installationKey("web"),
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
	const input = described.kind === "described" ? described.input : assert.fail("one installation")
	const written = canonical(compileInputShape, input, "$")
	return written.kind === "text"
		? `{"format":"grizzle.engine.request","request":{"installations":[{"history":{"kind":"fresh"},"input":${written.text}}],"kind":"generate"},"version":1}`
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
