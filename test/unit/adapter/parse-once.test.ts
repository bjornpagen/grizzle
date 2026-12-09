/**
 * `grizzle migrate` splits a folder's texts once however many times it checks and applies them: each folder's texts are
 * parsed where the schema's directory is read (adapter/migrate/input.ts folderSource, cli/files.ts readSchemaTree),
 * every file's statements split there once by the drafted files' own splitter (deploy/render/markers.ts
 * splitStatements), and the check of a tree's folders and its apply read that parse (cli/files-check.ts checkFiles,
 * targetOf), never the texts again; each file's standing against its folder's meta is read from the statements that
 * parse split (deploy/render/folder.ts recordedStanding).
 *
 * The box is exhausted: the shop's chain of three drafted folders, reviewed (its placeholders filled, its losses left
 * as comments), parsed once and handed to committedTarget one, two or three times.
 *
 * Oracle: the counted calls of the splitter (kernel/calls.ts callCounts), one split for each file of the folders
 * however many parses read them; and each parsed file's standing against its folder's meta (deploy/render/folder.ts
 * RecordedStanding) as its text reads afresh (test/support/migrate/review.ts standingOfText).
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { finite, int } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import { committedTarget, folderSource } from "#adapter/migrate/input.ts"
import { readMeta } from "#compiler/deploy/render/folder.ts"
import { succeeded } from "#test/support/assert.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import type { CountedFunction } from "#test/support/kernel/coverage.ts"
import { asChange } from "#test/support/migrate/kit.ts"
import { standingOfText } from "#test/support/migrate/review.ts"
import { reviewedText, shopChain, source } from "#test/unit/adapter/migrate.fixtures.ts"

/** The splitter of a file's text into statements, a pass over the text. */
const passes = Object.freeze({
	splitStatements: {
		file: "packages/engine/src/deploy/render/markers.ts",
		name: "splitStatements"
	} satisfies CountedFunction
})

/** The shop's three folders as a reviewer leaves them, as the command line hands their texts over. */
const folders = () => Arr.map(shopChain, (g) => source(asChange(g).folder, reviewedText))

/** The passes over the texts of `handed`, parsed once, that `applies` parses of them make, with the last parse. */
const passesOf = (handed: ReturnType<typeof folders>, applies: number) =>
	callCounts(
		Effect.sync(() => {
			const sources = Arr.map(handed, folderSource)
			return Array.from({ length: applies }, () =>
				committedTarget({
					snapshot: defined(
						Arr.last(shopChain).pipe(Option.getOrUndefined),
						"the shop's last version"
					).snapshot,
					folders: sources
				})
			)
		}),
		passes
	)

/**
 * k parses of a folder's texts, read once, split each file once, where the read parsed it, and each file stands against
 * its own folder's meta as its text reads afresh.
 *
 * Budget: one, two and three applies.
 */
export const aFoldersTextsAreSplitOnceHoweverManyTimesMigrateChecksAndAppliesThem =
	property.exhaust(finite(int(1, 3)), {
		box: "the shop's chain of three drafted folders, reviewed, read once and parsed one, two or three times",
		needs: { calls: callCounting },
		situations: [],
		check: () => (applies) =>
			Effect.gen(function* () {
				const handed = folders()
				const [parsed, counted] = yield* passesOf(handed, applies)
				const files = Arr.reduce(handed, 0, (n, f) => n + f.files.length)
				assert.equal(
					counted.splitStatements,
					files,
					`the read and ${String(applies)} parses of it split each file of the folders once`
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
							parsedFile.standing,
							standingOfText(meta, file),
							`${folder.name}/${file.name} stands against its own folder's meta as its text reads afresh`
						)
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "the counted passes of the splitter, one per file however many parses; each file's standing as folder.ts reads its text afresh"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/migrate/input.ts",
				original:
					"\t\t\t\tArr.map(file.statements, (statement, i) => statementOf(folder, file.name, statement, i + 1))\n",
				replacement:
					"\t\t\t\tArr.map(splitStatements(new ChunkView(file.text)), (statement, i) =>\n\t\t\t\t\tstatementOf(folder, file.name, statement, i + 1)\n\t\t\t\t)\n",
				why: "Each parse splits each file's text again, past the read's split: migrate's check and its apply split every file twice, and every apply of a directory again."
			}
		]
	})
