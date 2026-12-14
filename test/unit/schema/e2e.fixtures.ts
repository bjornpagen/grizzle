/** What e2e.test.ts reads: the first end-to-end request (engine request version 1) the command line sends the engine. */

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
