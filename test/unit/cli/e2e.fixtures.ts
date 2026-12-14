/**
 * What e2e.test.ts reads: the first end-to-end refused request (engine request version 1), the request the command line
 * sends the engine for test/fixtures/e2e-v1/refused.schema.ts on a fresh installation.
 */

import { generateRequest } from "@bjornpagen/grizzle-engine/protocol"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Record as Rec } from "effect"
import * as refused from "#test/fixtures/e2e-v1/refused.schema.ts"
import { fileText, joinPath, repoRoot } from "#test/support/files.ts"
import { installationKey } from "#test/support/installation.ts"

const module = "test/fixtures/e2e-v1/refused.schema.ts"

/** The request's line, as the command line writes it. */
const requestLine = (): string => {
	const described = descOf(
		installationKey("wide"),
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
	if (described.kind === "noLayer") {
		return assert.fail("one installation")
	}
	const input = described.input
	const written = encodeInput(input)
	return written.kind === "text"
		? generateRequest([{ input: written.text, history: { kind: "fresh" } }])
		: assert.fail(written.refusal.message)
}

/** The committed refused request is the one the command line writes now. */
export const committedRefusedRequestIsCurrent = Effect.gen(function* () {
	const committed = yield* fileText(joinPath(repoRoot, "test/fixtures/e2e-v1/refused.json"))
	assert.equal(
		committed,
		`${requestLine()}\n`,
		"test/fixtures/e2e-v1/refused.json is the command line's request"
	)
})
