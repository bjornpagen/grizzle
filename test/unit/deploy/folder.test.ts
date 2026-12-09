/**
 * A migration folder's name, its files' names and its meta.json, generated: each reader accepts exactly what its
 * grammar allows, judged by an oracle written apart from it, over valid names and values and their near misses.
 *
 * - A folder is `<ordinal>_<name>`: an ordinal, ASCII digits naming a positive integer with no leading zero, one `_`,
 *   and a migration name, lowercase ASCII letters and digits in words joined by single `_` or `-`, the whole at most
 *   one file name's bytes; parseMigrationName admits exactly those names, ordinals order as the integers they name and
 *   a chain's next is its last one's successor, and folderName builds from an ordinal and a name it admits the folder
 *   name parseFolderName reads back as the two, or refuses it past the bound.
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
 * Features: a folder name accepted and refused, a name at the bound accepted and past it refused, an ordinal with a
 * leading zero refused; a chain of none and one across a power of ten, a migration name admitted and refused, a folder
 * name past the bound refused; a folder of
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
import { silentPhases } from "#compiler/core/phase.ts"
import {
	compareOrdinals,
	type FolderOrdinal,
	ordinalAfter
} from "#compiler/deploy/ledger/ordinal.ts"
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
	provedRecord,
	readMeta,
	writeMeta
} from "#compiler/deploy/render/folder.ts"
import { generateMigration } from "#compiler/deploy/render/generate.ts"
import {
	splitStatements,
	statementDigest,
	statementTokens
} from "#compiler/deploy/render/markers.ts"
import { placeholderToken } from "#compiler/sql/print.ts"
import { failed, refused, succeeded, throwsDefect } from "#test/support/assert.ts"
import { chunked, joined } from "#test/support/chunked.ts"
import {
	asDrafted,
	compile,
	draftChain,
	draftedAt,
	fromEmpty,
	noDeclarations,
	asChange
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
	nameBound,
	type NamesFeature,
	namesSpace,
	type OrdinalFeature,
	ordinalSpace,
	pastOrdinals,
	type ProofFeature,
	proofSituations,
	proofSpace,
	confirmedLeftOut,
	writtenText
} from "#test/unit/deploy/folder.fixtures.ts"

/** The situations of a drawn folder name. */
type FolderNameNote = (typeof folderNameSituations)[number]

/** The folder grammar, written apart from the parser: an ordinal of no leading zero, `_`, and words. */
const folderShape = regex("^([1-9][0-9]*)_(.*)$")

/** Migration folders, generated a folder name is an ordinal of no leading zero, an underscore and lowercase words, within one file name. Its space is aimed at each of its situations, so its steered phase is one case per situation, derived. */
export const migrationFoldersGeneratedAFolderNameIsAnOrdinalOfNoLeadingZeroAnUnderscoreAndLowercaseWordsWithinOneFileName =
	property.explore(folderNameSpace, {
		needs: {},
		budget: { floor: 100, steered: folderNameSituations.length },
		situations: folderNameSituations satisfies ReadonlyArray<Reached<FolderNameNote>>,
		check: (_, c: Case<FolderNameNote>) => (name) =>
			Effect.sync(() => {
				const shape = folderShape.exec(name)
				const ordinal = shape === null ? "" : shape[1]
				const words = shape === null ? "" : shape[2]
				const shaped = shape !== null && isWordsOracle(words)
				const expected = shaped && name.length <= nameBound
				if (shaped && !expected) {
					c.note("a name past the bound")
				}
				if (expected && name.length === nameBound) {
					c.note("a name at the bound")
				}
				if (regex("^0[0-9]*_").test(name)) {
					c.note("an ordinal with a leading zero")
				}
				c.note(expected ? "a folder name" : "no folder name")
				const parsed = parseFolderName(name)
				assert.equal(parsed !== undefined, expected, Formatter.format(name))
				if (parsed !== undefined) {
					assert.deepEqual<ReadonlyArray<string>>(
						[parsed.name, parsed.ordinal, parsed.migration],
						[name, ordinal, words]
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "the folder grammar, written apart (folderShape, isWordsOracle), within one file name (nameBound)"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/ledger/ordinal.ts",
				original:
					'\ttext.length > 0 && !text.startsWith("0") && isAsciiDigits(text, 0, text.length)\n',
				replacement: "\ttext.length > 0 && isAsciiDigits(text, 0, text.length)\n",
				why: "An ordinal written with a leading zero is read as its ordinal, so 01_x is a folder beside 1_x, two numerals of one ordinal."
			},
			{
				file: "packages/engine/src/deploy/render/folder.ts",
				original:
					"\tconst migration = split === undefined ? undefined : parseMigrationName(split.rest)\n",
				replacement:
					"\tconst migration = split === undefined ? undefined : migrationName(split.rest)\n",
				why: "A folder's name after its ordinal is read as no grammar, so a hand-made folder of no migration's name is a folder."
			},
			{
				file: "packages/engine/src/deploy/ledger/ordinal.ts",
				original:
					"export const fitsFileName = (name: string): boolean => name.length <= fileNameMaxBytes\n",
				replacement:
					"export const fitsFileName = (name: string): boolean => name.length <= fileNameMaxBytes + 1\n",
				why: "A folder's name a byte past one file name is a folder, a name no directory holds."
			}
		]
	})

/** The integers a chain of `length` folders from `first` names, in chain order: none for a chain of none. */
const chainOrdinals = (first: bigint, length: number): ReadonlyArray<bigint> =>
	Array.from({ length }, (_, i) => first + BigInt(i))

/** Migration folders, generated ordinals order as the integers they name, a chain's next ordinal is its last one's successor, 1 for none, and folderName builds from it and a name parseMigrationName admits the folder parseFolderName reads back, refused past one file name. Its space is aimed at each of its situations. */
export const migrationFoldersGeneratedOrdinalsOrderAsTheirIntegersAChainsNextIsItsLastOnesSuccessorAndFolderNameBuildsTheNameParseFolderNameReadsBack =
	property.explore(ordinalSpace, {
		needs: {},
		budget: { floor: 100 },
		check: (_, c: Case<OrdinalFeature>) => (o) =>
			Effect.sync(() => {
				const integers = chainOrdinals(o.first, o.length)
				const chain = Arr.map(
					integers,
					(n): FolderOrdinal => defined(parseFolderName(`${n}_x`), "a chain's folder").ordinal
				)
				if (o.length === 0) {
					c.note("a chain of none")
				}
				if (Arr.some(integers, (n, i) => i > 0 && String(n).length > String(n - 1n).length)) {
					c.note("a chain across a power of ten")
				}
				for (const [i, a] of chain.entries()) {
					for (const [j, b] of chain.entries()) {
						assert.equal(Math.sign(compareOrdinals(a, b)), Math.sign(i - j), `${a} beside ${b}`)
					}
				}
				const next = ordinalAfter(chain)
				assert.equal(BigInt(next), o.length === 0 ? 1n : o.first + BigInt(o.length))
				const parsed = parseMigrationName(o.name)
				c.note(parsed === undefined ? "a name refused" : "a name admitted")
				assert.equal(parsed !== undefined, isWordsOracle(o.name), Formatter.format(o.name))
				if (parsed === undefined) {
					return
				}
				const built = folderName(next, parsed)
				const text = `${next}_${o.name}`
				if (text.length > nameBound) {
					c.note("a folder name past the bound refused")
					assert.deepEqual(refused(built, "ResourceBound").reason.bound, {
						kind: "folderNameBytes",
						folder: text,
						limit: nameBound,
						needed: text.length
					})
					return
				}
				const folder = succeeded(built, "a folder's name")
				assert.equal<string>(folder, text)
				assert.deepEqual(parseFolderName(folder), {
					name: folder,
					ordinal: next,
					migration: parsed
				})
			}),
		oracle: {
			kind: "specification",
			name: "the integers the ordinals name, counted as bigints, the words grammar and the file name bound, written apart"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/ledger/ordinal.ts",
				original: "\tmapInput(compareNumbers, (o: FolderOrdinal) => o.length),\n\tcompareStrings\n",
				replacement: "\tmapInput(compareNumbers, (o: FolderOrdinal) => 0),\n\tcompareStrings\n",
				why: "Ordinals compared by their code points alone, as folder names sorted: a chain's 10th folder sorts before its 9th."
			},
			{
				file: "packages/engine/src/deploy/ledger/ordinal.ts",
				original:
					"\treturn last === undefined ? firstOrdinal : folderOrdinal(String(BigInt(last) + 1n))\n",
				replacement:
					"\treturn last === undefined ? firstOrdinal : folderOrdinal(String(Number(last) + 1))\n",
				why: "The successor counted as a double: past 2^53 a chain's next ordinal is its last one, or rounds, a cap grizzle chose for its caller."
			},
			{
				file: "packages/engine/src/deploy/render/folder.ts",
				original: "\treturn fitsFileName(folder)\n",
				replacement: "\treturn true\n",
				why: "A --name the ordinal leaves too little room is drafted into a folder no file system holds."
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
				const relabelled = Arr.some(l.before, (label, i) => l.after[i] !== label)
				const grown = l.after.length > l.before.length
				c.note(
					relabelled && grown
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
					generateMigration(
						{
							previous: first.snapshot,
							installation: compile(labelSchema(l.after), asDrafted),
							declared: noDeclarations,
							naming: { kind: "derived" },
							ordinal: draftedAt(2),
							abandoned: []
						},
						silentPhases
					)
				)
				assert.equal(g.change, "schema")
				const name = Str.slice(`${draftedAt(2)}_`.length)(asChange(g).folder.name)
				assert.ok(parseFolderName(asChange(g).folder.name) !== undefined, asChange(g).folder.name)
				assert.ok(
					Str.startsWith(`${draftedAt(2)}_`)(asChange(g).folder.name),
					asChange(g).folder.name
				)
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
		kills: []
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
								rechecks: [],
								checkpointed: []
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
								origins: ["reviewer", ...Arr.map(statements, () => "drafted" as const)],
								checkpointed: []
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
									),
									checkpointed: []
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
				const relabelled = Arr.some(l.before, (label, i) => l.after[i] !== label)
				const grown = l.after.length > l.before.length
				c.note(
					relabelled && grown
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
						joined(asChange(again).folder.metaText),
						joined(asChange(first).folder.metaText),
						`${asChange(again).folder.name}'s meta.json`
					)
					assertVariant(asChange(first).folder.meta, "kind", "drafted", "a drafted folder's meta")
					const read = succeeded(
						readMeta(asChange(first).folder.metaText),
						"the first draft's meta.json"
					)
					for (const file of asChange(again).folder.files) {
						const recorded = defined(
							Option.getOrUndefined(
								Arr.findFirst(asChange(first).folder.meta.files, (f) => f.name === file.name)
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
									rechecks: [],
									checkpointed: []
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
					generateMigration(
						{
							previous: first.snapshot,
							installation: compile(levelSchema(f, true), asDrafted),
							declared: noDeclarations,
							naming: { kind: "derived" },
							ordinal: draftedAt(2),
							abandoned: []
						},
						silentPhases
					)
				)
				const relationName = f.at === "the root's relation" ? "note" : "memo"
				assert.equal<string>(
					defined(parseFolderName(asChange(g).folder.name), "a drafted folder").migration,
					`add_${relationName}_${f.field}`
				)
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
