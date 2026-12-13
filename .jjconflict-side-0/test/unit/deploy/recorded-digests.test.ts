/**
 * A committed folder stands against its meta.json as the grizzle that drafted it recorded it, whichever grizzle reads
 * it: each drafted statement meta.json records by its tokens' digest is read back from the folder's own files under the
 * encoding its folder was drafted under (deploy/render/markers.ts recordsDigest, digestEncodings), never under how this
 * grizzle holds a token in memory, so `grizzle check` and `grizzle migrate` read every applied folder as they did when
 * it was applied, and a reviewer's data step beside the drafted statements stands at the draft's slot.
 *
 * The box is exhausted: the second version of the shop (test/unit/adapter/migrate.fixtures.ts shopChain, booked(shopV2)
 * from shopV1) as two grizzles drafted it, committed byte for byte under test/unit/deploy/recorded-digests/ as history
 * no later grizzle drafts again: `absent/`, by grizzle f15c3e4fb2, under the digest encoding that states no prefix of an
 * unprefixed string constant (deploy/render/markers.ts digestEncodings), and `stated/`, by grizzle e4ce2195fc, under
 * the one that states every string constant's prefix; each of its files as a reviewer
 * commits it (test/unit/adapter/migrate.fixtures.ts reviewedText: its placeholder filled, its losses left as comments),
 * and its Structure file with a data step of the reviewer's own written right after its SET CONSTRAINTS ALL IMMEDIATE.
 *
 * Oracle: the record's own statements, each a drafted one: a file as reviewed stands as written (RecordedStanding
 * `asWritten`), every statement the record's; the Structure file with the reviewer's data step stands advised, the
 * data step at the slot (StatementOrigin `slot`) and every other statement the draft's.
 */
import { ChunkView } from "@bjornpagen/grizzle-text/chunks"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { readMeta, recordedStanding } from "#compiler/deploy/render/folder.ts"
import { isNoTransaction, splitStatements } from "#compiler/deploy/render/markers.ts"
import { succeeded } from "#test/support/assert.ts"
import { chunked } from "#test/support/chunked.ts"
import { fileText, joinPath } from "#test/support/files.ts"
import { dataStepSlot } from "#test/support/migrate/review.ts"
import { reviewedText } from "#test/unit/adapter/migrate.fixtures.ts"

/** Each committed folder, by the digest encoding it was drafted under: its directory and its SQL files' names. */
const committed = {
	absent: {
		folder: "absent/20261013000002_step_2",
		files: [
			"01-setup.sql",
			"02-structure.sql",
			"03-indexes.sql",
			"04-validate.sql",
			"05-publish.sql"
		]
	},
	stated: {
		folder: "stated/3_step_2",
		files: [
			"01-setup.sql",
			"02-structure.sql",
			"03-indexes.sql",
			"04-validate.sql",
			"05-publish.sql"
		]
	}
} as const

/** A file of a committed folder's directory. */
const committedPath = (encoding: keyof typeof committed, file: string): string =>
	joinPath(import.meta.dirname, "recorded-digests", committed[encoding].folder, file)

/** The reviewer's data step, written right after the draft's SET CONSTRAINTS ALL IMMEDIATE. */
const dataStep = `UPDATE "shop"."task" SET "weight" = "pg_catalog"."length"('reviewed')`

/** A file of a committed folder as its reviewer commits it, by its encoding and its name, or the Structure file with
 * the reviewer's data step. */
interface Reviewed {
	readonly encoding: keyof typeof committed
	readonly file: string
	readonly dataStep: boolean
}

const reviewedCases: Arr.NonEmptyReadonlyArray<Reviewed> = Arr.flatMap(
	["absent", "stated"] as const,
	(encoding): Arr.NonEmptyReadonlyArray<Reviewed> => [
		{ encoding, file: "02-structure.sql", dataStep: true },
		...Arr.map(committed[encoding].files, (file) => ({ encoding, file, dataStep: false }))
	]
)

const labelOf = (r: Reviewed): string =>
	`${r.encoding} ${r.file}${r.dataStep ? " with a data step" : ""}`

const labels = Arr.map(reviewedCases, labelOf)

/** The text of a committed file as its reviewer commits it, with the data step at the slot where `withStep`. */
const reviewedFile = (drafted: string, file: string, withStep: boolean): string => {
	const text = reviewedText({ name: file, text: drafted })
	return withStep
		? Str.replace(`${dataStepSlot}\n`, `${dataStepSlot}\n\n${dataStep};\n`)(text)
		: text
}

/**
 * Each file of a folder drafted at an older grizzle, or at this one, stands against its meta.json as written, every
 * statement the record's, and a reviewer's data step at the slot stands there, beside every drafted statement.
 *
 * Budget: every file of the folder under each encoding, and its Structure file with a data step.
 */
export const aCommittedFolderStandsAsTheGrizzleThatDraftedItRecordedItUnderEachDigestEncoding =
	property.exhaust(
		finite((source): string => source.draw(element(labels))),
		{
			box: "the shop's second version as drafted under each digest encoding, each file reviewed, and its Structure file with a data step",
			needs: {},
			situations: labels,
			check: (_, c: Case<string>) => (label) =>
				Effect.gen(function* () {
					c.note(label)
					const r = reviewedCases[labels.indexOf(label)]
					assert.ok(r !== undefined, "a case of the box")
					const metaText = yield* fileText(committedPath(r.encoding, "meta.json"))
					const drafted = yield* fileText(committedPath(r.encoding, r.file))
					const meta = succeeded(readMeta(chunked(metaText)))
					const text = reviewedFile(drafted, r.file, r.dataStep)
					assert.ok(
						!r.dataStep || Str.includes(dataStep)(text),
						"the data step is written at the slot"
					)
					const view = new ChunkView(chunked(text))
					const statements = splitStatements(view)
					const standing = recordedStanding(
						meta,
						r.file,
						statements,
						isNoTransaction(view) ? "apart" : "transaction"
					)
					assert.ok(
						standing.ok,
						`${label} stands as written, never refused as a drafted statement deleted, rewritten or moved`
					)
					if (!r.dataStep) {
						assert.equal(
							standing.value.kind,
							"asWritten",
							`${label}: every statement of the file is its record's, as drafted`
						)
						return
					}
					assert.ok(standing.value.kind === "advised", `${label} stands advised`)
					assert.deepEqual(
						standing.value.origins,
						Arr.map(statements, (s) => (Str.trim(s) === dataStep ? "slot" : "drafted")),
						`${label}: the data step stands at the slot, every other statement the draft's`
					)
				}),
			oracle: {
				kind: "specification",
				name: "the record's own statements: a reviewed file is every statement the record's, the data step at the slot"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/deploy/render/markers.ts",
					original: '\t\t\t? { kind: "string", text: t.text }\n',
					replacement: '\t\t\t? { kind: "string", prefix: t.prefix, text: t.text }\n',
					why: "The digests of a folder drafted before an unprefixed string's prefix was held as the empty one are read under this grizzle's encoding alone: every recorded statement holding an unprefixed string no longer stands in its own file, so a file whose data steps a reviewer wrote at the slot is refused as rewritten, and every other runs unrecorded, under no advice."
				},
				{
					file: "packages/engine/src/deploy/render/markers.ts",
					original:
						'\tstated: encoding((t) => ({ kind: "string", prefix: t.prefix, text: t.text })),\n',
					replacement:
						'\tstated: encoding((t) => (t.prefix === "" ? { kind: "string", text: t.text } : { kind: "string", prefix: t.prefix, text: t.text })),\n',
					why: "The encoding a folder drafted from e35e062f on was recorded under is read no more: its every statement holding an unprefixed string no longer stands in its own file, so a consumer's applied folder whose data steps a reviewer wrote is refused as rewritten, and every other runs unrecorded, under no advice."
				}
			]
		}
	)
