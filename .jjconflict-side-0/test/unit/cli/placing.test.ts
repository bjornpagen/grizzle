/**
 * Putting a draft in place that fails part way is refused naming every path the run had put in place by then and the
 * path it failed at with the operating system's code (cli/files.ts commitSnapshotFiles, commitFolder; errors.ts
 * PlacingFailed, FileFailure), never as though nothing had been written.
 *
 * Over each place a commit fails at, exhausted: the snapshot.json's rename, after manifest.json's, its staged file gone;
 * and a folder's rename after an earlier schema's snapshot, its staged folder gone. Oracle: the specification: the
 * paths the commit put in place before the failure, in order, and the path and code of the rename that failed.
 *
 * Features: none; the box is each place.
 */
import { chunksOf } from "@bjornpagen/grizzle-text/chunks"
import { assert } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect, FileSystem } from "effect"
import {
	commitFolder,
	commitSnapshotFiles,
	type Placed,
	stageSnapshotFiles,
	stagingArea
} from "#cli/files.ts"
import { wellFormed } from "#compiler/core/text.ts"
import { parsedKey } from "#test/support/kernel/key.ts"
import { type Place, places } from "#test/unit/cli/placing.dictionary.ts"

/** A commit failing at `place`: what it was refused for, as the refusal holds it. */
const failedAt = (place: Place) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const directory = yield* fs.makeTempDirectoryScoped()
			const staging = yield* stagingArea(parsedKey("s"), directory, directory)
			const placed: Placed = place === "folder after a placed file" ? [`${directory}/earlier`] : []
			if (place === "snapshot after its manifest") {
				const parts = yield* stageSnapshotFiles(
					parsedKey("s"),
					staging,
					{ snapshot: chunksOf(wellFormed("{}\n")), manifest: chunksOf(wellFormed("{}\n")) },
					1_000_000
				)
				yield* fs.remove(`${staging.scratch}/snapshot.json`)
				return {
					refused: yield* Effect.flip(commitSnapshotFiles(parsedKey("s"), staging, parts, placed)),
					placed: [`${directory}/manifest.json`],
					at: `${staging.scratch}/snapshot.json`
				}
			}
			return {
				refused: yield* Effect.flip(commitFolder(parsedKey("s"), staging, "1_init", placed)),
				placed: [`${directory}/earlier`],
				at: `${staging.scratch}/1_init`
			}
		})
	)

/** A commit that fails part way names what it had put in place and where it failed. */
export const aCommitThatFailsPartWayNamesEveryPathItHadPutInPlaceAndThePathAndCodeItFailedAt =
	property.exhaust(finite(word(places)), {
		box: "each place a commit fails at",
		needs: {},
		situations: [],
		check: () => (place) =>
			Effect.gen(function* () {
				const { refused, placed, at } = yield* failedAt(place)
				const reason = refused.reason
				assert.ok(reason._tag === "PlacingFailed", `${place}: refused as ${refused.message}`)
				assert.deepEqual(reason.placed, placed, `${place}: what was put in place`)
				assert.deepEqual(
					{ path: reason.failure.path, code: reason.failure.code },
					{ path: at, code: "ENOENT" },
					`${place}: where it failed`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the paths a commit puts in place, in order, and the rename that failed"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/cli/files.ts",
				original: "\t\t\t\tEffect.tap(() => Effect.sync(() => placed.push(at))),\n",
				replacement: "",
				why: "A manifest part renamed into place goes unrecorded: a snapshot's failed rename after it is reported as though nothing of the run were in place, as before neon-r3 pub-cli-refusals#6."
			},
			{
				file: "packages/grizzle/src/cli/errors.ts",
				original:
					'\t\tpath: typeof reason.pathOrDescriptor === "string" ? reason.pathOrDescriptor : at,',
				replacement: "\t\tpath: at,",
				why: "A file system failure names the directory it was asked about, not the path that failed, as before neon-r3 pub-cli-refusals#7."
			}
		]
	})
