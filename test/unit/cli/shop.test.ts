/**
 * The Shop consumer's compiler input (test/e2e/consumer/v1, the e2e harness's shop), read through the same project and
 * schema loaders as grizzle generate: the committed request compiler/compile/test/differential/shop.request.jsonl, which
 * the engines' differential replays, is the command line's request for that project now.
 */

import { requestLine } from "@bjornpagen/grizzle-engine/protocol"
import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { installationsOf } from "#cli/installations.ts"
import { loadProject } from "#cli/project.ts"
import { fileText, joinPath, repoRoot } from "#test/support/files.ts"

/** The committed Shop request is the command line's request for the Shop project. */
export const theCommittedShopRequestIsTheCommandLinesRequest = property.exhaust(
	finite(() => joinPath(repoRoot, "test/e2e/consumer/v1/grizzle.config.ts")),
	{
		needs: {},
		situations: [],
		check: () => (config) =>
			Effect.gen(function* () {
				const loaded = yield* loadProject(config)
				const installations = yield* installationsOf(loaded)
				const line = requestLine({
					kind: "generate",
					inputs: Arr.map(installations, (i) => i.text)
				})
				const recorded = yield* fileText(
					joinPath(repoRoot, "compiler/compile/test/differential/shop.request.jsonl")
				)
				assert.equal(recorded, `${line}\n`, "the committed request is the command line's")
			}).pipe(Effect.orDie),
		oracle: { kind: "specification", name: "the CLI's canonical generate request" },
		box: "the e2e Shop project",
		kept: [],
		kills: []
	}
)
