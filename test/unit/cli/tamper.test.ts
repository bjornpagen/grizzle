/**
 * A committed migrations directory tampered with, generated: generate refuses before writing anything, by the reason
 * that names the tampered entry, and check reports the entry.
 *
 * A case takes a committed directory of one or two drafted migrations and tampers with one entry, the newest or the
 * oldest folder where the tampering applies to either: the snapshot's files replaced by another schema's or removed,
 * or manifest.json removed from beside snapshot.json; a folder renamed out of `<ordinal>_<name>`, removed, or
 * holding a directory; a meta.json removed, malformed, naming another schema, or breaking the chain (a source that is
 * no previous target), one as the format before this grizzle's wrote it (no format, sealed under the domain `meta`),
 * or that one relabelled with this grizzle's format under its seal; a fork, a second folder at a folder's second as two lines of work on one chain draft it, a custom
 * migration of the chain before the folder sorting first, whose source is its target, so its links alone would pass it,
 * or a copy of the folder under a name sorting after it; a stray file beside the folders; two parts of manifest.json beside the whole file, or a
 * migration file renamed as a lone part of itself, neither a layout generate writes (deploy/render/parts.ts laidOutFiles); or
 * a migration file holding a byte that is no UTF-8, which every reader refuses, never replaces (boundary/files.ts readText). Every
 * kind of tampering runs in every case, on directories and folders the case draws.
 *
 * - **generate refuses by the entry's reason:** `grizzle generate` is refused, its CliError's reason the one the
 *   directory's reading gives the tampering, by its tag and the fields that name the entry (cli/files.ts TreeRefused,
 *   cli/committed.ts SnapshotForeign, MetaFormat and ChainRefused), and the directory is byte for byte as it was: a
 *   meta.json of another format at the stage format, its fix the installation drafted afresh, and one relabelled with
 *   this format under another format's seal as a hand edit is, at the stage snapshot.
 * - **check reports the entry:** `grizzle check` exits 1, and its findings (cli/check.ts check) hold the one the
 *   tampering is, by its kind and where it lies.
 *
 * Oracle: the specification of the committed directory's reading, restated per tampering (tamperingOf): the reason and
 * the fields a refusal names, and the finding check reports there; never a refusal's or a finding's prose.
 *
 * Features: each kind of tampering.
 *
 * A second property edits a drafted folder's meta.json by hand under the seal grizzle wrote for it, a statement's
 * recorded digest or a decision's text, and reads it with each of meta.json's readers: generate's committed tree,
 * check, migrate before it connects, and the lock report. Each refuses it, by the
 * reason or the finding that names the folder's meta.json, since every reader decodes meta.json through its seal and
 * none proves its record again.
 */
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"

import {
	casesGen,
	committedNeed,
	decidedNeed,
	type Kind,
	kinds,
	type MetaEdit,
	metaEdited,
	metaEditGen,
	metaEdits,
	tampered
} from "#test/unit/cli/tamper.fixtures.ts"

/**
 * A committed migrations directory tampered with, generated: generate refuses by the reason naming the entry and
 * writes nothing, and check reports it.
 *
 * Budget: its suite's count before the conversion (unit/cli/tamper: 2 independent cases and 0 steered, Vitest at
 * grizzle 4ca3036a). Every case tampers with both committed directories, of one folder and of two (casesGen), so each
 * kill turns its floor's one case red: at TEST_SEED=1 to 5 (toolchain-test run, 2026-11-16) every required kind is
 * reached and its three kills are killed. Its kept case is the fork a custom migration hides, which its search found
 * under the fork check's kill.
 */
export const aCommittedMigrationsDirectoryTamperedWithGeneratedGenerateRefusesByTheReasonNamingTheEntryAndWritesNothingAndCheckReportsIt =
	property.explore(casesGen, {
		needs: { committedNeed },
		situations: kinds satisfies ReadonlyArray<Reached<Kind>>,
		check:
			({ committedNeed }, c: Case<Kind>) =>
			(cases) =>
				Effect.gen(function* () {
					const committed = yield* committedNeed
					yield* Effect.forEach(
						cases,
						(x) =>
							Effect.andThen(
								Effect.sync(() => {
									c.note(x.kind)
								}),
								tampered(x, committed)
							),
						{ discard: true }
					)
				}),
		oracle: {
			kind: "specification",
			name: "the reason and the finding the committed directory's reading gives each tampering"
		},
		budget: { floor: 1, steered: 0 },
		kept: [
			{
				token: ReplayToken(
					"test/unit/cli/tamper.test.ts#aCommittedMigrationsDirectoryTamperedWithGeneratedGenerateRefusesByTheReasonNamingTheEntryAndWritesNothingAndCheckReportsIt:3ffff.0:0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"under the fork check dropped (its kill), shrunk in 18 candidates: two folders of one ordinal, the first a custom migration of the chain's first folder, 2_a beside 2_add_customer_tier_and_more, whose source is its target, so the chain links and generate drafts on the forked chain; it replaces the case first found beside the empty chain, which a custom migration no longer stands on (CustomBeforeInstall)",
				since: "2026-12-10"
			}
		],
		kills: [
			{
				file: "packages/grizzle/src/cli/files-check.ts",
				original: "\t\t\t\t\ttreeFinding[reason.fault.kind],\n",
				replacement: '\t\t\t\t\t"strayEntry",\n',
				why: "check reports every refusal of a schema's directory as a stray entry, its fix to remove what is to restore: a half snapshot, a folder without its meta.json, broken parts, a file of no UTF-8."
			},
			{
				file: "packages/grizzle/src/adapter/boundary/files.ts",
				original: "\t\t\tEffect.mapError(piece, () => new NotUtf8({ path }))\n",
				replacement: '\t\t\tEffect.orElseSucceed(piece, () => "\\uFFFD")\n',
				why: "A byte that is no UTF-8 is replaced, as a non-fatal decoder does, so a migration file holding one is read and nothing is refused."
			},
			{
				file: "packages/grizzle/src/cli/committed.ts",
				original: "\t\tconst newest = Arr.last(folders)",
				replacement: "\t\tconst newest = Arr.head(folders)",
				why: "A diverged chain names its oldest folder."
			},
			{
				file: "packages/grizzle/src/cli/files-check.ts",
				original: '\t\tat("chainEnd", path(snapshotFileName), refusalText.chainEnd.problem)\n',
				replacement: "",
				why: "check drops a chain that does not end at snapshot.json."
			},
			{
				file: "packages/grizzle/src/cli/committed.ts",
				original: "\t\t\t\tbefore?.ordinal === ordinal\n",
				replacement: "\t\t\t\tfalse\n",
				why: "Two folders of one ordinal are no fork: a custom migration forked before a folder, sorting first, its source its target, links, and generate drafts on the forked chain; a copy of a folder sorting after it is refused only as a broken chain."
			},
			{
				file: "packages/engine/src/deploy/render/folder.ts",
				original: "\t\t? { name: brandFolderName(name), ordinal: split.ordinal, migration }\n",
				replacement: "\t\t? undefined\n",
				why: "Operator mutant (boolean-return) in deploy/render/folder.ts parseFolderName, once isFolderName's: no directory's name reads as a folder's; the property fails (lane CATCH, grizzle 0baff5d6)."
			},
			{
				file: "packages/engine/src/deploy/render/parts.ts",
				original:
					"\t\tif (whole.has(name) || ordered.length < 2 || ordered.some((p, i) => p.number !== i + 1)) {",
				replacement: "\t\tif (ordered.length < 2 || ordered.some((p, i) => p.number !== i + 1)) {",
				why: "Parts beside the whole file lay out a file too: manifest.json is read as its two parts joined, not refused by name."
			},
			{
				file: "packages/engine/src/deploy/render/parts.ts",
				original:
					"\t\tif (whole.has(name) || ordered.length < 2 || ordered.some((p, i) => p.number !== i + 1)) {",
				replacement: "\t\tif (whole.has(name) || ordered.some((p, i) => p.number !== i + 1)) {",
				why: "A lone part is read as its file whole, so a migration file renamed as one is read as the file and nothing is refused."
			},
			{
				file: "packages/engine/src/core/formatted.ts",
				original: "\treturn format === formatOf[file]",
				replacement: "\treturn true",
				why: "A meta.json of another format is read as far as its seal, which refuses the one the format before wrote as a hand edit: generate refuses it at the stage snapshot, and check finds unreadableMeta, whose fix restores it from git, where it is a format this grizzle drafts afresh."
			},
			{
				file: "packages/engine/src/core/fingerprint.ts",
				original: `\tmeta: (format: string): WellFormedText => wellFormed(\`meta-\${format}\`)`,
				replacement: '\tmeta: (_format: string): WellFormedText => wellFormed("meta")',
				why: "The seal is digested under a domain that names no format, as the format before sealed it: that meta.json relabelled with this grizzle's format reads as this format's meta, and generate drafts from it."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/input.ts",
				original: '\t\t\treason._tag === "ArtifactFormat"\n\t\t\t\t? { kind: "metaFormat"',
				replacement: '\t\t\tfalse\n\t\t\t\t? { kind: "metaFormat"',
				why: "A meta.json of another format is folded back into an unreadable one: generate refuses it at the stage snapshot, and check finds unreadableMeta, whose fix restores it from git."
			}
		]
	})

/**
 * A meta.json edited by hand under its seal, generated: a recorded statement's digest changed at any digit, or a
 * decision's text changed by words, a comment or whitespace, is refused by every reader of meta.json (generate, check,
 * migrate and the lock report), each naming the folder's meta.json, where the folder as drafted reads.
 *
 * Budget: every case edits a copy of the drafted directory (decidedNeed) each way, where it draws, and runs the four
 * readers over each, so each kill turns its floor's one case red; four cases.
 */
export const aMetaJsonEditedByHandUnderItsSealIsRefusedByEveryReaderOfMetaJsonEachNamingTheFolder =
	property.explore(metaEditGen, {
		needs: { decidedNeed },
		situations: metaEdits satisfies ReadonlyArray<Reached<MetaEdit>>,
		check:
			({ decidedNeed }, c: Case<MetaEdit>) =>
			(e) =>
				Effect.gen(function* () {
					const decided = yield* decidedNeed
					yield* Effect.forEach(
						metaEdits,
						(edit) =>
							Effect.andThen(
								Effect.sync(() => {
									c.note(edit)
								}),
								metaEdited(edit, e, decided)
							),
						{ discard: true }
					)
				}),
		oracle: {
			kind: "specification",
			name: "every reader decodes meta.json through its seal: the refusal and the finding a meta.json that does not decode gives each reader"
		},
		budget: { floor: 1, steered: 0 },
		kept: [
			{
				token: ReplayToken(
					"test/unit/cli/tamper.test.ts#aMetaJsonEditedByHandUnderItsSealIsRefusedByEveryReaderOfMetaJsonEachNamingTheFolder:3.0:0.0.0"
				),
				reason:
					"full-suite red at 88338e2a: a digest of an installation's meta.json changed, and migrate connected for the installation before it in the directory's order, refused at connect (ECONNREFUSED), where every installation's committed files are checked before any connects",
				since: "2026-12-09"
			}
		],
		kills: [
			{
				file: "packages/grizzle/src/cli/migrate.ts",
				original:
					'\t\t\tconst checked = yield* Effect.forEach(schemas, (schema) => checkedMigration(config, schema))\n\t\t\tconst applied = yield* Effect.forEach(checked, (c) =>\n\t\t\t\tEffect.catchTag(appliedMigration(c, command.lockWait), "MigrateError", (error) =>\n',
				replacement:
					'\t\t\tconst applied = yield* Effect.forEach(schemas, (schema) =>\n\t\t\t\tEffect.catchTag(migrate(config, schema, command.lockWait), "MigrateError", (error) =>\n',
				why: "Each installation's files checked only as its turn comes: an installation before the tampered one connects first, and migrate is refused at connect, never naming the tampered folder."
			},
			{
				file: "packages/engine/src/deploy/render/folder.ts",
				original: '\treturn computed.ok && computed.value === file["seal"]',
				replacement: "\treturn computed.ok",
				why: "meta.json's seal is not checked: a meta.json edited by hand, a digest or a decision's text, is read as grizzle wrote it, and no reader proves its record again (lane META8)."
			}
		]
	})
