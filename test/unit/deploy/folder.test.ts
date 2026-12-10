/**
 * A migration folder's name, its files' names and its meta.json, generated: each reader accepts exactly what its
 * grammar allows, judged by an oracle written apart from it, over valid names and values and their near misses.
 *
 * - A folder is `<YYYYMMDDHHMMSS>_<name>`: fourteen ASCII digits naming a second, one `_`, and a migration name,
 *   lowercase ASCII letters and digits in words joined by single `_` or `-`, at most maxMigrationNameLength bytes;
 *   parseMigrationName admits exactly those names, and folderName builds from a timestamp and a name it admits the
 *   folder name parseFolderName reads back as the two.
 * - A drafted file is `NN-<words>.sql`, NN two or more ASCII digits and positive; a folder holds such files beside
 *   meta.json, one per ordinal, applied in ordinal order.
 * - meta.json holds four nonempty strings, its kind, drafted or custom, and its laws, the level schemas and each table's
 *   and domain's constraint names to the laws they report; a custom migration's source is its target. A drafted
 *   folder also holds the renames and drops it was drafted under, and its decisions, empty when it has none:
 *   each drafted statement in its place, each group of statements it confirms, one at least, and each loss of stored
 *   data, what it loses and its statement, each by its text, and every other statement by its tokens' digest, but one
 *   holding a placeholder, by its text. A value short of any of it is refused as malformed, and a valid one reads back
 *   as written, byte for byte when written again, its record as recorded, with no proof of it run again: generate
 *   proved it.
 * - generate proves a draft's record before it records it (provedRecord): a decision written as another drafted
 *   statement is refused; every other record is recorded with each statement that holds no placeholder by its tokens'
 *   digest, and reads back holding each of its files as written, a placeholder filled.
 * - A drafted folder is named after its change.
 *
 * Features: a folder name accepted and refused, a name past the bound refused; a migration name admitted and refused, a
 * timestamp refused; a folder of
 * no file, files in ordinal order, and a folder refused for a file's name or an ordinal twice; and as the meta and
 * derived-name searches name them.
 */

import { ChunkView } from "@bjornpagen/grizzle-text/chunks"
import { assert, assertVariant, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { allOf, assertThat, isSortedBy, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Array as Arr, Effect, Formatter, Option, Order, String as Str } from "effect"
import { stemOf } from "#compiler/core/identity.ts"
import {
	decodeMeta,
	type DraftedStep,
	folderName,
	type MetaFile,
	type MetaStep,
	metaFileName,
	orderFolderFiles,
	parseFolderName,
	parseMigrationName,
	parseFolderTimestamp,
	provedRecord,
	readMeta,
	timestampOf,
	writeMeta
} from "#compiler/deploy/render/folder.ts"
import { generateMigration } from "#compiler/deploy/render/generate.ts"
import {
	splitStatements,
	statementDigest,
	statementTokens
} from "#compiler/deploy/render/markers.ts"
import { placeholderToken } from "#compiler/sql/print.ts"
import { failed, succeeded, throwsDefect } from "#test/support/assert.ts"
import { secondOfDigits } from "#test/support/calendar.ts"
import { chunked, joined } from "#test/support/chunked.ts"
import {
	asDrafted,
	compile,
	draftChain,
	draftedAt,
	fromEmpty,
	noDeclarations
} from "#test/support/migrate/kit.ts"
import { standingOfText } from "#test/support/migrate/review.ts"
import {
	draftedMetaOf,
	faultedMeta,
	fileOrdinalOracle,
	folderNameSituations,
	folderNameSpace,
	handEdited,
	isWordsOracle,
	type LabelFeature,
	labelSchema,
	type LevelFeature,
	levelFieldGen,
	levelSchema,
	labelsSpace,
	type MetaFeature,
	metaSpace,
	monthPastRange,
	nameBound,
	type NamesFeature,
	namesSpace,
	pastOrdinals,
	type ProofFeature,
	proofSituations,
	proofSpace,
	type StampedNameFeature,
	stampedNameSpace,
	confirmedLeftOut,
	writtenText
} from "#test/unit/deploy/folder.fixtures.ts"

/** The situations of a drawn folder name. */
type FolderNameNote = (typeof folderNameSituations)[number]

/** Migration folders, generated a folder name is fourteen ASCII digits, an underscore and lowercase words. Its rotating stream runs its suite's 400 runs from before it was a property (test/unit/deploy/folder.test.ts at 4ca3036a); its space is aimed at each of its situations, so its steered phase is one case per situation, derived. */
export const migrationFoldersGeneratedAFolderNameIsFourteenASCIIDigitsAnUnderscoreAndLowercaseWords =
	property.explore(folderNameSpace, {
		needs: {},
		budget: { floor: 100, steered: folderNameSituations.length },
		situations: folderNameSituations satisfies ReadonlyArray<Reached<FolderNameNote>>,
		check: (_, c: Case<FolderNameNote>) => (name) =>
			Effect.sync(() => {
				const stamp = Str.slice(0, 14)(name)
				const words = Str.slice(15)(name)
				const shaped = regex("^[0-9]{14}_").test(name) && isWordsOracle(words)
				const bounded = shaped && words.length <= nameBound
				const expected = bounded && Option.isSome(secondOfDigits(stamp))
				if (shaped && !bounded) {
					c.note("a name past the bound")
				}
				if (bounded && !expected) {
					c.note("fourteen digits naming no second")
				}
				if (bounded && monthPastRange(stamp)) {
					c.note("a month one past its range")
				}
				c.note(expected ? "a folder name" : "no folder name")
				const parsed = parseFolderName(name)
				assert.equal(parsed !== undefined, expected, Formatter.format(name))
				if (parsed !== undefined) {
					assert.deepEqual<ReadonlyArray<string>>(
						[parsed.name, parsed.timestamp.text, parsed.migration],
						[name, stamp, words]
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "the folder grammar, written apart (isWordsOracle), its name within the bound (nameBound), its timestamp the second day arithmetic reads (secondOfDigits)"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/render/folder.ts",
				original: "\tconst timestamp = parseFolderTimestamp(name.slice(0, timestampLength))\n",
				replacement:
					"\tconst timestamp = { text: folderTimestamp(name.slice(0, timestampLength)), parts: { year: 1, month: 1, day: 1, hour: 0, minute: 0, second: 0 } }\n",
				why: "A folder name's timestamp is unread, so any fourteen characters before the separator pass."
			},
			{
				file: "packages/engine/src/deploy/render/folder.ts",
				original: "\tconst migration = parseMigrationName(name.slice(nameStart))\n",
				replacement:
					"\tconst migration = isWords(name.slice(nameStart)) ? migrationName(name.slice(nameStart)) : undefined\n",
				why: "A folder's name is read by the words grammar alone, as folderParts read it before 2026-12-08, so a hand-made folder named past maxMigrationNameLength's bytes is a folder, a name no draft writes (review neon-2026-12-08 deploy-rest.4 #4)."
			},
			{
				file: "packages/engine/src/deploy/render/folder.ts",
				original: "\tconst days = daysInMonth(parts.year, parts.month)\n",
				replacement:
					"\tconst days = daysInMonth(parts.year, Math.min(Math.max(parts.month, 1), 12))\n",
				why: "A month out of 1 to 12 read as the nearest month: a hand-made folder of month 00 or 13 is admitted, its digits naming no second."
			}
		]
	})

/** Migration folders, generated parseMigrationName admits exactly the words of at most maxMigrationNameLength bytes, and folderName builds from each and a timestamp the name parseFolderName reads back as the two. Its rotating stream runs its suite's 400 runs from before it was a property (test/unit/deploy/folder.test.ts at 4ca3036a); its space is aimed at each of its situations, so its steered phase is one case per situation, derived. */
export const migrationFoldersGeneratedParseMigrationNameAdmitsExactlyTheWordsOfAtMostMaxMigrationNameLengthBytesAndFolderNameBuildsFromEachAndATimestampTheNameParseFolderNameReadsBackAsTheTwo =
	property.explore(stampedNameSpace, {
		needs: {},
		budget: { floor: 100 },
		check:
			(_, c: Case<StampedNameFeature>) =>
			([timestamp, name]) =>
				Effect.sync(() => {
					const parsed = parseMigrationName(name)
					c.note(parsed === undefined ? "a name refused" : "a name admitted")
					assert.equal(
						parsed !== undefined,
						isWordsOracle(name) && name.length <= nameBound,
						Formatter.format(name)
					)
					if (parsed === undefined) {
						return
					}
					const stamp = parseFolderTimestamp(timestamp)
					assert.equal(
						stamp !== undefined,
						Option.isSome(secondOfDigits(timestamp)),
						Formatter.format([timestamp, name])
					)
					if (stamp === undefined) {
						c.note("a timestamp refused")
						return
					}
					assert.equal<string>(
						succeeded(timestampOf(stamp.parts), "its second's timestamp"),
						timestamp
					)
					const built = folderName(stamp.text, parsed)
					assert.equal<string>(built, `${timestamp}_${name}`)
					assert.deepEqual(parseFolderName(built), {
						name: built,
						timestamp: stamp,
						migration: parsed
					})
				}),
		oracle: {
			kind: "specification",
			name: "the words grammar and the name bound, written apart"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/render/folder.ts",
				original:
					"\tisWords(name) && utf8Length(name) <= maxMigrationNameLength ? migrationName(name) : undefined",
				replacement:
					"\tisWords(name) && utf8Length(name) <= maxMigrationNameLength + 1 ? migrationName(name) : undefined",
				why: "A migration name a byte past maxMigrationNameLength is admitted."
			}
		]
	})

/** Migration folders, generated a folder's files are NN-<words>.sql beside meta.json, one per positive ordinal, in ordinal order. Its rotating stream runs its suite's 400 runs from before it was a property (test/unit/deploy/folder.test.ts at 4ca3036a); its space is aimed at each of its situations, so its steered phase is one case per situation, derived. */
export const migrationFoldersGeneratedAFoldersFilesAreNNWordsSqlBesideMetaJsonOnePerPositiveOrdinalInOrdinalOrder =
	property.explore(namesSpace, {
		needs: {},
		budget: { floor: 100 },
		check: (_, c: Case<NamesFeature>) => (names) =>
			Effect.sync(() => {
				const files = Arr.filter(names, (n) => n !== metaFileName)
				const ordinals = Arr.map(files, fileOrdinalOracle)
				const named = Arr.every(ordinals, (o) => o !== undefined)
				const valid = named && new Set(ordinals).size === ordinals.length
				c.note(
					Arr.some(files, (f) => Arr.some(pastOrdinals, (o) => Str.startsWith(`${o}-`)(f)))
						? "an ordinal past the ledger's integer refused"
						: !named
							? "a file's name refused"
							: !valid
								? "an ordinal twice refused"
								: files.length === 0
									? "no file"
									: "files in order"
				)
				const ordered = orderFolderFiles(Arr.map(names, (name) => ({ name })))
				assert.equal(ordered.ok, valid, Formatter.format(names))
				if (ordered.ok) {
					assertThat(
						Arr.map(ordered.value, ({ file, ordinal }) => ({ name: file.name, ordinal })),
						allOf([
							isSortedBy(
								Order.mapInput(Order.Number, (file: { readonly ordinal: number }) => file.ordinal)
							),
							multisetOf(Arr.map(files, (name, i) => ({ name, ordinal: ordinals[i] ?? 0 })))
						])
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "the file grammar's ordinals, written apart (fileOrdinalOracle), in order"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/render/folder.ts",
				original: "\t\tif (seen.has(ordinal)) {",
				replacement: "\t\tif (seen.has(-ordinal)) {",
				why: "Two files of one ordinal are admitted."
			},
			{
				file: "packages/engine/src/deploy/render/folder.ts",
				original: "\treturn n >= 1 && n <= int4Max ? n : undefined",
				replacement: "\treturn n >= 1 ? n : undefined",
				why: "An ordinal past the ledger's integer column is admitted, to fail at its record."
			}
		]
	})

/** Migration folders, generated names a draft after its first change, a closed relation's refined payload changed or a handle appended, in a folder's name. Its rotating stream runs its suite's 60 runs from before it was a property (test/unit/deploy/folder.test.ts at 4ca3036a); its space is aimed at each of its situations (labelsSpace), so its steered phase is one case per situation, derived. */
export const migrationFoldersGeneratedNamesADraftAfterItsFirstChangeAClosedRelationsRefinedPayloadChangedOrAHandleAppendedInAFoldersName =
	property.explore(labelsSpace, {
		needs: {},
		budget: { floor: 15 },
		check: (_, c: Case<LabelFeature>) => (l) =>
			Effect.sync(() => {
				const changed = Arr.some(l.before, (label, i) => l.after[i] !== label)
				const grown = l.after.length > l.before.length
				c.note(
					changed && grown
						? "both at once"
						: grown
							? "a handle appended"
							: "a refined payload changed alone"
				)
				const first = defined(
					draftChain(
						[{ desc: labelSchema(l.before), options: asDrafted, declared: noDeclarations }],
						fromEmpty
					)[0]
				)
				const g = succeeded(
					generateMigration({
						previous: first.snapshot,
						installation: compile(labelSchema(l.after), asDrafted),
						declared: noDeclarations,
						naming: { kind: "derived" },
						timestamp: draftedAt(2),
						abandoned: []
					})
				)
				assert.equal(g.change, "schema")
				const name = Str.slice(15)(g.folder.name)
				assert.ok(parseFolderName(g.folder.name) !== undefined, g.folder.name)
				assert.ok(Str.startsWith(`${draftedAt(2)}_`)(g.folder.name), g.folder.name)
				assert.ok(
					name === "update" || regex("^(add|drop|change)_[a-z0-9_-]+$").test(name),
					`${name} leads with its change's verb`
				)
				/** Every word an object's identity names, a hashed name read by its stem alone: the words a derived name may
				 * spell beside its verb and `and_more`, so no digest and no COMMENT's prose reaches it. */
				const named = new Set([
					"add",
					"drop",
					"change",
					"and",
					"more",
					"update",
					...Arr.flatMap(
						[...first.snapshot.manifest.objects, ...g.snapshot.manifest.objects],
						(o) =>
							Arr.flatMap(Str.split(regex("[^a-z0-9_]"))(o.ident), (part) =>
								Str.split("_")(stemOf(part))
							)
					)
				])
				for (const word of Str.split(regex("[_-]"))(name)) {
					assert.ok(named.has(word), `${name}: ${word} is a word of an object's name or stem`)
				}
			}),
		oracle: {
			kind: "specification",
			name: "the derived name's rule: its change's verb and its object's words, a hashed object's stem's, or update, in the folder grammar's words"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/render/naming.ts",
				original: "\t\t.map(stemOf)\n",
				replacement: "\t\t.map((word) => word)\n",
				why: "A hashed object's identifier read whole, its digest with it, where its stem names it (R76): a closed relation's changed constant names the folder by its digest's letters and digits."
			},
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original: '\t\t\tif (w.kind !== "lawColumn") {',
				replacement: '\t\t\tif (w.kind === "lawColumn") {',
				why: "Operator mutant aa27faabf2 at packages/engine/src/deploy/diff/diff.ts:1091 in <module>: `!==` becomes `===`; the property fails (the census, lane TESTPOLICY2)."
			}
		]
	})

/** Meta.json, generated reads back exactly what it writes, byte for byte, its declarations and every decision, and refuses a value short of the format. Its rotating stream runs its suite's 400 runs from before it was a property (test/unit/deploy/folder.test.ts at 4ca3036a); its space is aimed at each of its situations, so its steered phase is one case per situation, derived. */
export const metaJsonGeneratedReadsBackExactlyWhatItWritesByteForByteItsDeclarationsAndEveryDecisionAndRefusesAValueShortOfTheFormat =
	property.explore(metaSpace, {
		needs: {},
		budget: { floor: 100 },
		check:
			(_, c: Case<MetaFeature>) =>
			([meta, fault]) =>
				Effect.sync(() => {
					const written = succeeded(writeMeta(meta))
					if (fault.kind === "none") {
						assert.equal(
							joined(succeeded(writeMeta(succeeded(decodeMeta(written))))),
							joined(written)
						)
						const read = succeeded(readMeta(written))
						if (meta.kind === "custom") {
							assertVariant(read, "kind", "custom", "a custom meta reads back custom")
							assert.deepEqual(read, meta)
							return
						}
						assertVariant(read, "kind", "drafted", "a drafted meta reads back drafted")
						assert.deepEqual(read.laws, meta.laws, "the laws read back")
						assert.deepEqual(read.declared, meta.declared, "the declarations read back")
						if (meta.declared.renames.length + meta.declared.drops.length > 0) {
							c.note("declarations, read")
						}
						const kinds = (
							files: ReadonlyArray<{
								readonly steps: ReadonlyArray<MetaStep | { readonly kind: string }>
							}>
						) => Arr.map(files, (f) => Arr.map(f.steps, (step) => step.kind))
						assert.deepEqual(
							kinds(read.record.files),
							kinds(meta.files),
							"every decision, in its place"
						)
						if (Arr.some(meta.files, (f) => Arr.some(f.steps, (step) => step.kind === "loss"))) {
							c.note("a drafted meta with a loss, read")
						}
						return
					}
					const text = chunked(handEdited(joined(written), faultedMeta(meta, fault)))
					assert.equal(
						failed(readMeta(text), `${Formatter.format(fault)} is read`).reason._tag,
						"MalformedArtifact"
					)
				}),
		oracle: {
			kind: "universal",
			name: "readMeta ∘ writeMeta = id, byte for byte, each fault refused"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/registry.ts",
				original:
					'(typeof value === "object" || typeof value === "function") && value !== null && owned.has(value)',
				replacement: "false",
				why: 'Operator mutant 54e278d231 at packages/engine/src/scalar/registry.ts:260 in isOwnedDescriptor: `(typeof value === "object" || typeof value === "function") && value !== null && owned.has(value)` becomes `false`; the property fails (the census, lane TESTPOLICY2).'
			}
		]
	})

/** A drafted step as meta.json records it, the rule restated apart from provedRecord: a statement whose text holds no
 * placeholder token by its tokens' digest, every other step as drafted. */
const recordedAs = (s: DraftedStep): MetaStep =>
	s.kind === "statement" && !Str.includes(placeholderToken)(s.statement)
		? {
				kind: "digest",
				digest: succeeded(statementDigest(statementTokens(s.statement)), "a statement's digest")
			}
		: s

/** Generate proves a draft's record before it records it, generated: a draft whose decision is written as another drafted statement is refused, one whose decision holds a placeholder is the generator's defect, and every other is recorded with each statement that holds no placeholder by its tokens' digest, its record holding each of its files as a reviewer writes it, its placeholder filled. */
export const generateProvesADraftsRecordRefusingADecisionWrittenAsAnotherStatementAndRecordingEveryOtherStatementByItsTokensDigest =
	property.exhaust(proofSpace, {
		box: "a draft with a loss or none, a near miss of each kind planted or none",
		needs: {},
		situations: proofSituations,
		check:
			(_, c: Case<ProofFeature>) =>
			({ files, miss }) =>
				Effect.sync(() => {
					if (Option.isSome(miss)) {
						c.note(miss.value)
						if (miss.value === "a decision holding a placeholder") {
							throwsDefect(() => provedRecord(files), `${miss.value} is drafted`)
							return
						}
						assert.equal(
							failed(provedRecord(files), `${miss.value} is recorded`).reason._tag,
							"UnsupportedOperation"
						)
						return
					}
					const recorded = succeeded(provedRecord(files), "a draft whose decisions read apart")
					assert.deepEqual<ReadonlyArray<MetaFile>>(
						recorded.files,
						Arr.map(files, (f) => ({ ...f, steps: Arr.map(f.steps, recordedAs) })),
						"each statement recorded as its readers read it"
					)
					const read = succeeded(
						readMeta(succeeded(writeMeta(draftedMetaOf(recorded.files)), "a drafted meta written")),
						"a drafted meta read"
					)
					assertVariant(read, "kind", "drafted", "a drafted meta reads back drafted")
					assert.deepEqual(
						read.record,
						recorded.record,
						"the draft's decisions are its meta.json's as its readers read them"
					)
					for (const f of files) {
						const written = { name: f.name, text: chunked(writtenText(f)) }
						assert.deepEqual(
							standingOfText(read, written),
							{
								kind: "asWritten",
								mode: "transaction",
								advice: f.advice,
								locks: f.locks,
								rechecks: []
							},
							`${f.name} is recorded as written, its advice over each of its statements, with its locks`
						)
						const statements = splitStatements(new ChunkView(written.text))
						const reviewed = { name: f.name, text: chunked(`SELECT 1;\n${writtenText(f)}`) }
						assert.deepEqual(
							standingOfText(read, reviewed),
							{
								kind: "advised",
								mode: "transaction",
								advice: f.advice,
								origins: ["reviewer", ...Arr.map(statements, () => "drafted" as const)]
							},
							`${f.name} with a reviewer's statement before its own keeps its advice over its own, none over the reviewer's`
						)
						if (Arr.some(f.steps, (s) => s.kind === "confirm")) {
							const declined = { name: f.name, text: chunked(confirmedLeftOut(f)) }
							assert.deepEqual(
								standingOfText(read, declined),
								{
									kind: "advised",
									mode: "transaction",
									advice: f.advice,
									origins: Arr.map(
										splitStatements(new ChunkView(declined.text)),
										() => "drafted" as const
									)
								},
								`${f.name} with its confirmed group decided against, left out whole, keeps its advice over its other statements`
							)
							c.note("a confirmed group left out")
						}
						const reordered = {
							name: f.name,
							text: chunked(
								Arr.join(
									Arr.map(Arr.reverse(statements), (x) => `${x};`),
									"\n"
								)
							)
						}
						assert.deepEqual(
							standingOfText(read, reordered),
							{ kind: "unrecorded", mode: "transaction", advice: "" },
							`${f.name} with its recorded statements out of their order runs under no advice`
						)
					}
					c.note("a record proved, each statement by its digest")
					if (Arr.some(recorded.files, (f) => Arr.some(f.steps, (s) => s.kind === "statement"))) {
						c.note("a placeholder kept by its text")
					}
				}),
		oracle: {
			kind: "specification",
			name: "the record's rule restated (recordedAs): a decision written as another statement refused, one holding a placeholder a defect, a statement holding no placeholder by its tokens' digest, every file of the record read back as written"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/render/folder.ts",
				original:
					'\t\ts.kind !== "confirm" || read.some((r) => writtenAs(s.statements[0].tokens, r.tokens))',
				replacement: '\t\ts.kind !== "confirm" || true',
				why: "Every confirmed group reads kept, so a file whose group the reviewer decided against reads unrecorded and its data steps run under no advice."
			},
			{
				file: "packages/engine/src/deploy/render/folder.ts",
				original: "\t\t\tconst fault = indistinct(classified.flatMap(fileSites))",
				replacement: "\t\t\tconst fault = undefined",
				why: "generate records a draft whose decision is written as another drafted statement, which no reader proves again, so a review cannot tell the two apart (lane META8)."
			},
			{
				file: "packages/engine/src/deploy/render/folder.ts",
				original: "\t\tconst d = drafted[next]\n",
				replacement: "\t\tconst d = drafted.find((x) => writtenAsRecorded(x, t))\n",
				why: "A file's recorded statements are matched in any order, so a file whose statements a reviewer moved keeps its advice, and its transaction runs under plans proved of statements in another order."
			},
			{
				file: "packages/engine/src/deploy/render/folder.ts",
				original: "\treturn holdsPlaceholder(spelled.tokens)",
				replacement: "\treturn holdsPlaceholder([])",
				why: "A statement holding a placeholder is recorded by its digest, which no filled statement gives, so no reviewed file that fills it is recorded as written (lane META8)."
			},
			{
				file: "packages/engine/src/deploy/render/folder.ts",
				original: '\tif (statement.shape === "template") {',
				replacement: "\tif (false) {",
				why: "A decision's statement holding a placeholder is recorded, which one written statement fills alike with another drafted statement, so a review could not tell the decision apart, and generate records it unproved."
			}
		]
	})

/** A chain of two drafts, its schema's first migration and a change, drafted, then drafted again: each folder's
 * meta.json alike byte for byte, and each file of the redraft, as it is drafted and as a reviewer lays its statements
 * out apart, recorded as written by the first draft's meta.json, with the locks it records. Its rotating stream runs
 * 20 cases, each drafting four folders; its space is aimed at each of its situations (labelsSpace), so its steered phase
 * is one case per situation, derived. */
export const aDraftDraftedAgainRecordsAlikeByteForByteAndItsMetaJsonHoldsEveryFileOfTheRedraftAsWritten =
	property.explore(labelsSpace, {
		needs: {},
		budget: { floor: 5 },
		check: (_, c: Case<LabelFeature>) => (l) =>
			Effect.sync(() => {
				const changed = Arr.some(l.before, (label, i) => l.after[i] !== label)
				const grown = l.after.length > l.before.length
				c.note(
					changed && grown
						? "both at once"
						: grown
							? "a handle appended"
							: "a refined payload changed alone"
				)
				const chain = () =>
					draftChain(
						Arr.map([l.before, l.after], (labels) => ({
							desc: labelSchema(labels),
							options: asDrafted,
							declared: noDeclarations
						})),
						fromEmpty
					)
				const drafted = chain()
				const redrafted = chain()
				for (const [i, again] of redrafted.entries()) {
					const first = defined(drafted[i], "the first draft of the redraft's folder")
					assert.equal(
						joined(again.folder.metaText),
						joined(first.folder.metaText),
						`${again.folder.name}'s meta.json`
					)
					assertVariant(first.folder.meta, "kind", "drafted", "a drafted folder's meta")
					const read = succeeded(readMeta(first.folder.metaText), "the first draft's meta.json")
					for (const file of again.folder.files) {
						const recorded = defined(
							Option.getOrUndefined(
								Arr.findFirst(first.folder.meta.files, (f) => f.name === file.name)
							),
							`${file.name}, a file the first draft records`
						)
						const laidOut = {
							name: file.name,
							text: chunked(
								Arr.join(
									Arr.map(splitStatements(new ChunkView(file.text)), (x) => `${x};`),
									"\n\n-- reviewed\n"
								)
							)
						}
						for (const written of [file, laidOut]) {
							assert.deepEqual(
								standingOfText(read, written),
								{
									kind: "asWritten",
									mode: "transaction",
									advice: recorded.advice,
									locks: recorded.locks,
									rechecks: []
								},
								`${file.name} recorded as written, under its advice, with its locks`
							)
						}
					}
				}
			}),
		oracle: {
			kind: "universal",
			name: "a draft is a function of its inputs, and its meta.json records each file it writes as written"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/render/folder.ts",
				original:
					'\t\t: { shape: "concrete", spelled, digest: unwrap(statementDigest(spelled.tokens)) }',
				replacement:
					'\t\t: { shape: "concrete", spelled, digest: unwrap(statementDigest(spelled.tokens.slice(1))) }',
				why: "meta.json records each statement by a digest of fewer tokens than a reader digests, so no redraft's file, nor the draft's own, is recorded as written (lane META8)."
			}
		]
	})

/**
 * A draft that adds one field to a relation is named after that field alone, `add_<relation>_<field>`, whatever level the
 * relation stands in: its column stands in its own level's schema, inside its table (naming.ts), so the table's change
 * with it is no change of its own.
 */
export const aDraftThatAddsOneFieldIsNamedAfterTheFieldWhateverLevelItsRelationStandsIn =
	property.exhaust(finite(levelFieldGen), {
		needs: {},
		box: "a field of each of three names added to a relation of the root level or of the level over it",
		situations: ["the root's relation", "the upper level's relation"] satisfies ReadonlyArray<
			Reached<LevelFeature>
		>,
		check: (_, c: Case<LevelFeature>) => (f) =>
			Effect.sync(() => {
				c.note(f.at)
				const first = defined(
					draftChain(
						[{ desc: levelSchema(f, false), options: asDrafted, declared: noDeclarations }],
						fromEmpty
					)[0]
				)
				const g = succeeded(
					generateMigration({
						previous: first.snapshot,
						installation: compile(levelSchema(f, true), asDrafted),
						declared: noDeclarations,
						naming: { kind: "derived" },
						timestamp: draftedAt(2),
						abandoned: []
					})
				)
				const relationName = f.at === "the root's relation" ? "note" : "memo"
				assert.equal(Str.slice(15)(g.folder.name), `add_${relationName}_${f.field}`)
			}),
		oracle: {
			kind: "specification",
			name: "the derived name's rule: a change of an object inside another names the inner one alone"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/render/naming.ts",
				original:
					'\t\tconst column = (c: string) => innerIdent("column", levelSchemaOf(next, now), now.ident, c)\n',
				replacement:
					'\t\tconst column = (c: string) => innerIdent("column", next.levels[0].schema, now.ident, c)\n',
				why: "A column of an upper level's relation is named in the root's schema, outside its table: the draft is named after the table as well, add_memo_and_more."
			}
		]
	})
