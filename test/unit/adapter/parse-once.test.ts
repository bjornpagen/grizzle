/**
 * `grizzle migrate` reads a folder's texts once however many times it checks and applies them: each folder's texts are
 * parsed once (adapter/migrate/input.ts folderSource), every file's statements split once by the drafted files' own
 * splitter (deploy/render/markers.ts splitStatements), and each file's standing against its folder's meta read in one
 * walk of its statements' tokens (deploy/render/folder.ts recordedStanding, input.ts standingOf), once for a file
 * whichever parse reads it, as the check of a tree's folders and then its apply read the same texts
 * (cli/files-check.ts checkFiles, targetOf).
 *
 * The box is exhausted: the shop's chain of three drafted folders, reviewed (its placeholders filled, its losses left
 * as comments), handed to parseTarget one, two or three times over the same texts.
 *
 * Oracle: the counted calls of the splitter and the tokenizer (kernel/calls.ts callCounts), k applies' against one
 * apply's, one split for each file of the folders; and each parsed file's advice and lock demand against its folder's
 * meta as deploy/render/folder.ts statedAdvice and statedLocks read the file's text afresh.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { finite, int } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import { readMeta } from "#adapter/boundary/meta.ts"
import { folderSource, parseTarget } from "#adapter/migrate/input.ts"
import { statedAdvice, statedLocks } from "#compiler/deploy/render/folder.ts"
import { succeeded } from "#test/support/assert.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import type { CountedFunction } from "#test/support/kernel/coverage.ts"
import {
	reviewedText,
	shopChain,
	source,
	stemsInstallation
} from "#test/unit/adapter/migrate.fixtures.ts"

/** The splitter of a file's text into statements and the tokenizer of a statement, each a pass over the text. */
const passes = Object.freeze({
	splitStatements: {
		file: "packages/engine/src/deploy/render/markers.ts",
		name: "splitStatements"
	} satisfies CountedFunction,
	statementTokens: {
		file: "packages/engine/src/deploy/render/markers.ts",
		name: "statementTokens"
	} satisfies CountedFunction
})

/** The shop's three folders as a reviewer leaves them, as the command line hands their texts over. */
const folders = () => Arr.map(shopChain, (g) => source(g.folder, reviewedText))

/** The passes over the texts of `handed` that `applies` parses of them make, with the last parse. */
const passesOf = (handed: ReturnType<typeof folders>, applies: number) =>
	callCounts(
		Effect.sync(() =>
			Array.from({ length: applies }, () =>
				parseTarget(
					{
						snapshot: defined(
							Arr.last(shopChain).pipe(Option.getOrUndefined),
							"the shop's last version"
						).snapshot,
						folders: Arr.map(handed, folderSource)
					},
					stemsInstallation
				)
			)
		),
		passes
	)

/**
 * k parses of a folder's texts split each file once and walk each file's statements once, as one parse does, and each
 * file stands against its own folder's meta as its text reads afresh.
 *
 * Budget: one, two and three applies, each counted against one.
 */
export const aFoldersTextsAreSplitAndWalkedOnceHoweverManyTimesMigrateChecksAndAppliesThem =
	property.exhaust(finite(int(1, 3)), {
		box: "the shop's chain of three drafted folders, reviewed, parsed one, two or three times over the same texts",
		needs: { calls: callCounting },
		situations: [],
		check: () => (applies) =>
			Effect.gen(function* () {
				const [, once] = yield* passesOf(folders(), 1)
				const handed = folders()
				const [parsed, counted] = yield* passesOf(handed, applies)
				const files = Arr.reduce(handed, 0, (n, f) => n + f.files.length)
				assert.equal(once.splitStatements, files, "one parse splits each file of the folders once")
				assert.deepEqual(
					counted,
					once,
					`${String(applies)} parses of the same texts split and walk them as often as one`
				)
				const target = succeeded(defined(Arr.last(parsed).pipe(Option.getOrUndefined), "a parse"))
				for (const folder of handed) {
					const meta = succeeded(readMeta(folder.metaText))
					const read = defined(
						Option.getOrUndefined(Arr.findFirst(target.folders, (f) => f.name === folder.name)),
						`the parsed folder ${folder.name}`
					)
					for (const file of folder.files) {
						const parsedFile = defined(
							Option.getOrUndefined(Arr.findFirst(read.files, (f) => f.name === file.name)),
							`the parsed file ${folder.name}/${file.name}`
						)
						assert.deepEqual(
							{ advice: parsedFile.advice, locks: parsedFile.locks },
							{ advice: statedAdvice(meta, file), locks: statedLocks(meta, file) },
							`${folder.name}/${file.name} stands against its own folder's meta as its text reads afresh`
						)
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "the counted passes of the splitter and the tokenizer, k parses' against one's; each file's standing as folder.ts reads its text afresh"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/migrate/input.ts",
				original:
					"export const folderSource = (folder: FolderTexts): FolderSource =>\n\tsources.getOrInsertComputed(folder, () => ({\n",
				replacement:
					"export const folderSource = (folder: FolderTexts): FolderSource =>\n\tnew WeakMap<FolderTexts, FolderSource>().getOrInsertComputed(folder, () => ({\n",
				why: "A folder's texts parsed again at each parse: every apply splits every file of every folder again, a directory applied with each folder it adds splitting its first folder once per folder."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/input.ts",
				original: "\tstandings\n\t\t.getOrInsertComputed(meta, () => new WeakMap())\n",
				replacement:
					"\tnew WeakMap<ReadMeta, WeakMap<SourceFile, RecordedStanding>>()\n\t\t.getOrInsertComputed(meta, () => new WeakMap())\n",
				why: "A file's standing walked again at each parse: every apply tokenizes every recorded statement of every file again."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/input.ts",
				original:
					"\t\t.getOrInsertComputed(file, () => recordedStanding(meta, file.name, file.statements))\n",
				replacement:
					"\t\t.getOrInsertComputed(meta as never, () => recordedStanding(meta, file.name, file.statements))\n",
				why: "A file's standing memoized by its folder's meta alone: every file of a folder takes its first file's advice and lock demand."
			}
		]
	})
