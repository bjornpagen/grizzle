/**
 * A worker's warm compiler holds what its open batch needs and nothing of a batch it has left
 * (test/support/types/batch/checker.ts WarmChecker): a server checks 2k batches in turn, each a program of the standard
 * library and one module of its own, carrying `mib` MiB of text, and the heap the server holds live after the last
 * grows less, from the heap it held after the k-th, than half the text of the k batches between. A server that kept
 * any part of each batch it left, its files' text (tsgo's session caches every file it reads until a file-change notice
 * makes it drop those no open project reads) or its program, grows by about the k batches' text; one that holds only
 * the batch it has open holds the same after the k-th as after the last, within its profile's sampling. Every batch
 * checks clean.
 *
 * Its budget is a ratio, not a size: half of what the k batches carried, so it reads the same on any machine and any
 * text size. Measured (~/.cache/grizzle-release/census/warmcheck2/proto.log, 2026-12-02, k 16, 2 MiB): the live heap
 * after the 16th and the 32nd batch 13.8 to 16.8 MiB and 14.8 to 15.3 MiB, a change of -2.0 to +1.5 MiB against the
 * budget's 16; with the files' text kept, +32.2 to +32.7 MiB; with the programs kept as well, +37.7 to +40.8 MiB.
 *
 * Oracle: the server's own heap profile (Go's runtime/pprof, inuse_space after a collection), read through
 * WarmChecker.held.
 */
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { finite, int } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Scratch } from "@bjornpagen/testing/resources"
import { Effect, FileSystem, Path, Record, String as Str } from "effect"
import { jsonText } from "#compiler/core/trusted.ts"
import { WarmChecker } from "#test/support/types/batch/checker.ts"

/** How many batches a server checks before each reading of its heap: enough that a batch's residue stands far above the profile's sampling. */
const leftBatches = 16

/** A batch's program: the standard library and one module of `mib` MiB of text, its own export apart. */
const batchFiles = (index: number, mib: number) => ({
	"tsconfig.json": jsonText({
		compilerOptions: {
			noEmit: true,
			strict: true,
			target: "esnext",
			lib: ["esnext"],
			types: [],
			moduleDetection: "force"
		},
		files: ["batch.ts"]
	}),
	"batch.ts": `// ${Str.repeat(mib * 2 ** 20)("x")}\nexport const checked${index}: number = ${index}\n`
})

/** A server's live heap grows by less than half the text of the batches it has left. */
export const aServerHoldsNoBatchItHasLeft = property.exhaust(finite(int(1, 2)), {
	box: "every batch text of one and two MiB, sixteen batches a reading",
	needs: { dir: Scratch.dir, checkout: Checkout.dir, checker: WarmChecker },
	situations: [],
	check: (resources) => (mib) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const path = yield* Path.Path
			const dir = yield* resources.dir
			const checker = yield* resources.checker
			const checkedBatches = (from: number) =>
				Effect.forEach(
					Array.from({ length: leftBatches }, (_, i) => from + i),
					(index) =>
						Effect.gen(function* () {
							const at = path.join(dir, `batch-${index}`)
							yield* fs.makeDirectory(at)
							for (const [name, text] of Record.toEntries(batchFiles(index, mib))) {
								yield* fs.writeFileString(path.join(at, name), text)
							}
							const diagnostics = yield* checker.check(at, [path.join(at, "batch.ts")])
							assert.deepEqual(diagnostics, [], `batch ${index} checks clean`)
							yield* fs.remove(at, { recursive: true })
						})
				)
			yield* checkedBatches(0)
			const before = yield* checker.held
			yield* checkedBatches(leftBatches)
			const after = yield* checker.held
			const budget = (leftBatches * mib * 2 ** 20) / 2
			assert.ok(
				after - before < budget,
				`the server's live heap grew by ${after - before} bytes over ${leftBatches} batches of ${mib} MiB, past half their text (${budget})`
			)
		}),
	oracle: {
		kind: "specification",
		name: "the server's own heap profile, inuse_space after a collection"
	},
	show: (mib) => `${mib} MiB a batch`,
	kept: [],
	kills: [
		{
			file: "test/support/types/batch/checker.ts",
			original: "fileNotifications: { deleted: [...opened.placed] }",
			replacement: "fileNotifications: { deleted: [] }",
			why: "The update that leaves a batch reports none of its files gone, so tsgo's session never drops the text it cached of them: a server keeps every batch's files for the worker's life."
		},
		{
			file: "test/support/types/batch/checker.ts",
			original:
				'onSome: (opened) => asked("releasing the last program", () => opened.snapshot.dispose())',
			replacement: "onSome: () => Effect.void",
			why: "The last batch's snapshot is never released, so the server keeps every batch's program and its files."
		}
	]
})
