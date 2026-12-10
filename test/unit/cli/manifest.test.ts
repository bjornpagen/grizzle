import { assert, defined, unorderedEqual } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, String as Str } from "effect"
import { readDraftedFrom, readSnapshot } from "#adapter/boundary/snapshot.ts"
import { check } from "#cli/check.ts"
import { formatOf } from "#compiler/core/format.ts"
/**
 * A committed snapshot's two files as `grizzle check`, `grizzle generate` and `grizzle names` read them: a
 * snapshot.json of another format than this grizzle's (core/format.ts formatOf, the format's number and the record's
 * shape), one that records none, the format before this grizzle's or the one after it (holding a canonical tag no
 * reviver of this grizzle's reads among them), or the number alone, as a draft
 * of d76a61066 records it, is check's snapshotFormat finding alone, carrying the format it records and this grizzle's,
 * its fix the installation drafted afresh, and generate and names refuse it at the stage format, writing nothing
 * (cli/committed.ts SnapshotFormat, the one refusal every command reads); a manifest.json sealed under a domain that
 * names no format, one edited by hand under its seal, a snapshot.json whose derived runtime facts or a manifest.json
 * whose report is edited by hand under it, manifest.json holding a member snapshot.json holds or one moved into it
 * from snapshot.json under it, and a record of another shape relabelled with this grizzle's format, sealed
 * under this format's number, read as no snapshot, check's unreadableSnapshot finding alone, which generate refuses at
 * the stage snapshot; a sealed record that is not the one the schemas compile to is check's manifestRecord
 * finding, which generate writes back as the record, drafting no folder and leaving snapshot.json as it was.
 *
 * A case takes the committed directory of one schema's first draft (derived.fixtures.ts baseNeed) and commits one file
 * beside the other: snapshot.json of no format, of the format before this grizzle's or after it; both files as a draft
 * of format 3 left them, its constants recorded with no language, sealed under format 3's domain, which the format
 * check refuses before anything reads its record; both files as d76a61066 drafted them, qti-pie's pantry among them,
 * sealed under this format's number, snapshot.json recording the number
 * alone or this grizzle's format; manifest.json sealed under the earlier domain `manifest`; the record with an edge
 * left out, an edit no draft reads, sealed again; that edit under the draft's seal; or, under the draft's seal,
 * snapshot.json with a fact of a relation the schema lacks among its closed facts, or manifest.json with its report's
 * live derived relations left out, which no seal over the record alone would see.
 *
 * Oracle: the first draft's own snapshot.json and manifest.json, and the format each commit records.
 *
 * Features: each commit.
 */
import { silentPhases } from "#compiler/core/phase.ts"
import { manifestFileName, snapshotFileName } from "#compiler/deploy/snapshot/types.ts"
import { succeeded } from "#test/support/assert.ts"
import { chunked } from "#test/support/chunked.ts"
import { cliOver, configName, resolvedConfig, workspace } from "#test/support/pg/cli/support.ts"
import { baseNeed, config, schemaDir } from "#test/unit/cli/derived.fixtures.ts"
import {
	type Commit,
	commitSpace,
	crossedDraft,
	d76a61066Draft,
	editedDerived,
	editedManifest,
	editedReport,
	formatlessSealed,
	formatCommits,
	formatThree,
	formatted,
	laterTagged,
	movedLevels,
	plantedDerived
} from "#test/unit/cli/manifest.fixtures.ts"

/** A snapshot.json of another format is check's format finding, carrying the formats, which generate and names refuse at the stage format writing nothing; a seal naming no format and a hand edit read as no snapshot; and a record not the compile's is check's finding, which generate writes back drafting no folder. */
export const aSnapshotOfAnotherFormatIsItsOwnFindingASealNamingNoFormatOrAHandEditReadsAsNoSnapshotAndARecordNotTheCompilesIsWrittenBack =
	property.exhaust(commitSpace, {
		box: "snapshot.json of no format, of the format before this grizzle's and of the one after it, one of them holding a later format's tag, a draft of format 3, manifest.json under the earlier seal's domain, a record sealed again over an edit, that edit under the draft's seal, snapshot.json's derived facts and manifest.json's report edited under it, manifest.json holding snapshot.json's derived facts and snapshot.json's levels moved into manifest.json under it, and d76a61066's draft, of this format's number and relabelled with this grizzle's format, and a draft of the oldest format a crossing reads (core/crossing.ts), which check finds at its format, names refuses, and generate crosses, writing both files back as the draft's at this grizzle's format with no folder, and that draft edited under its seal, which generate refuses at the stage snapshot",
		needs: { baseNeed },
		situations: [
			"format none",
			"the format before",
			"the format after",
			"a later format's tag",
			"a format 3 draft",
			"a seal naming no format",
			"a record not the compile's",
			"a hand edit",
			"a hand edit of the derived facts",
			"a hand edit of the report",
			"a member planted beside snapshot.json's",
			"a member moved between the files",
			"a d76a61066 draft",
			"a d76a61066 record under this format"
		] satisfies ReadonlyArray<Reached<Commit>>,
		check:
			({ baseNeed }, c: Case<Commit>) =>
			(commit) =>
				Effect.gen(function* () {
					const { fs, base, snapshot, manifest, entries } = yield* baseNeed
					c.note(commit)
					const ws = yield* workspace("manifest-planted")
					yield* fs.copy(base, ws, { overwrite: true })
					const manifestFile = `${ws}/${schemaDir}/${manifestFileName}`
					const snapshotFile = `${ws}/${schemaDir}/${snapshotFileName}`
					const read = yield* resolvedConfig(config, `${ws}/${configName}`)
					const resolved = succeeded(read)
					const pair = ((): { readonly snapshot: string; readonly manifest: string } => {
						switch (commit) {
							case "format none":
							case "the format before":
							case "the format after":
								return { snapshot: formatted(snapshot, formatCommits[commit]), manifest }
							case "a later format's tag":
								return { snapshot: laterTagged(snapshot), manifest }
							case "a format 3 draft":
								return formatThree(snapshot, manifest)
							case "a seal naming no format":
								return { snapshot, manifest: formatlessSealed(snapshot, manifest) }
							case "a record not the compile's":
								return { snapshot, manifest: editedManifest(snapshot, manifest, true) }
							case "a hand edit":
								return { snapshot, manifest: editedManifest(snapshot, manifest, false) }
							case "a hand edit of the derived facts":
								return { snapshot: editedDerived(snapshot), manifest }
							case "a hand edit of the report":
								return { snapshot, manifest: editedReport(manifest) }
							case "a member planted beside snapshot.json's":
								return { snapshot, manifest: plantedDerived(snapshot, manifest) }
							case "a member moved between the files":
								return movedLevels(snapshot, manifest)
							case "a d76a61066 draft":
								return d76a61066Draft(snapshot, manifest, false)
							case "a d76a61066 record under this format":
								return d76a61066Draft(snapshot, manifest, true)
							case "a crossed draft":
								return crossedDraft(snapshot, manifest)
							case "a crossed hand edit": {
								const crossed = crossedDraft(snapshot, manifest)
								return {
									snapshot: crossed.snapshot,
									manifest: editedManifest(crossed.snapshot, crossed.manifest, false)
								}
							}
						}
					})()
					yield* fs.writeFileString(snapshotFile, pair.snapshot)
					yield* fs.writeFileString(manifestFile, pair.manifest)
					const converted = readSnapshot({
						snapshot: chunked(pair.snapshot),
						manifest: chunked(pair.manifest)
					})

					const [checked] = yield* check(resolved, ws, silentPhases)
					const findings = defined(checked, "the schema's check").findings
					const kinds = Arr.map(findings, (f) => f.kind)
					if (
						commit === "format none" ||
						commit === "the format before" ||
						commit === "the format after" ||
						commit === "a later format's tag" ||
						commit === "a format 3 draft" ||
						commit === "a d76a61066 draft"
					) {
						const recorded = formatCommits[commit]
						assert.deepEqual(
							Arr.map(findings, (f) =>
								f.kind === "snapshotFormat"
									? { kind: f.kind, recorded: f.recorded, expected: f.expected }
									: { kind: f.kind }
							),
							[{ kind: "snapshotFormat", recorded, expected: formatOf.snapshot }],
							`check finds ${commit} as the format it records, against this grizzle's`
						)
						for (const command of ["generate", "names"] as const) {
							const refused = yield* cliOver(ws, config, [command, configName])
							assert.equal(refused.code, 1, refused.stdout)
							assert.ok(
								Str.includes("refused at stage format")(refused.stderr),
								`${command} refuses ${commit} at the stage format: ${refused.stderr}`
							)
						}
						const snapshotLeft = yield* fs.readFileString(snapshotFile)
						const manifestLeft = yield* fs.readFileString(manifestFile)
						assert.equal(snapshotLeft, pair.snapshot, "nothing writes snapshot.json")
						assert.equal(manifestLeft, pair.manifest, "nothing writes manifest.json")
						return
					}
					if (commit === "a crossed hand edit") {
						assert.deepEqual(
							kinds,
							["snapshotFormat"],
							"check finds a crossing's format at its format, whatever it holds"
						)
						const refused = yield* cliOver(ws, config, ["generate", configName])
						assert.equal(refused.code, 1, refused.stdout)
						assert.ok(
							Str.includes("refused at stage snapshot")(refused.stderr),
							`generate refuses a crossed pair edited under its seal at the stage snapshot: ${refused.stderr}`
						)
						const snapshotLeft = yield* fs.readFileString(snapshotFile)
						const manifestLeft = yield* fs.readFileString(manifestFile)
						assert.equal(snapshotLeft, pair.snapshot, "generate writes nothing")
						assert.equal(manifestLeft, pair.manifest, "generate writes nothing")
						return
					}
					if (commit === "a crossed draft") {
						assert.deepEqual(
							Arr.map(findings, (f) =>
								f.kind === "snapshotFormat"
									? { kind: f.kind, recorded: f.recorded, expected: f.expected }
									: { kind: f.kind }
							),
							[
								{
									kind: "snapshotFormat",
									recorded: formatCommits[commit],
									expected: formatOf.snapshot
								}
							],
							"check finds a snapshot of a crossing's format as the format it records"
						)
						const stepped = succeeded(
							readDraftedFrom({
								snapshot: chunked(pair.snapshot),
								manifest: chunked(pair.manifest)
							}),
							"the crossed draft reads at its crossing's format"
						)
						assert.ok(stepped.kind === "crossed", "the crossed draft is crossed")
						assert.deepEqual(
							stepped.snapshot,
							succeeded(
								readSnapshot({ snapshot: chunked(snapshot), manifest: chunked(manifest) }),
								"the draft reads"
							).snapshot,
							"the chain steps the crossed draft to the draft's own record: each crossing keeps a node of the shape it writes"
						)
						const names = yield* cliOver(ws, config, ["names", configName])
						assert.equal(names.code, 1, names.stdout)
						assert.ok(
							Str.includes("refused at stage format")(names.stderr),
							`names refuses a crossing's format at the stage format: ${names.stderr}`
						)
						const crossed = yield* cliOver(ws, config, ["generate", configName])
						assert.equal(crossed.code, 0, crossed.stderr)
						const after = yield* fs.readDirectory(`${ws}/${schemaDir}`)
						unorderedEqual(after, entries, "generate crosses the record, drafting no folder")
						const snapshotCrossed = yield* fs.readFileString(snapshotFile)
						const manifestCrossed = yield* fs.readFileString(manifestFile)
						assert.equal(
							snapshotCrossed,
							snapshot,
							"snapshot.json is the draft's, at this grizzle's format"
						)
						assert.equal(
							manifestCrossed,
							manifest,
							"manifest.json is the draft's, sealed under this grizzle's format"
						)
						const passed = yield* cliOver(ws, config, ["check", configName])
						assert.equal(passed.code, 0, passed.stderr)
						return
					}
					if (commit !== "a record not the compile's") {
						assert.ok(converted._tag === "Failure", `${commit} reads as no snapshot`)
						assert.deepEqual(kinds, ["unreadableSnapshot"], Formatter.format(commit))
						const refused = yield* cliOver(ws, config, ["generate", configName])
						assert.equal(refused.code, 1, refused.stdout)
						assert.ok(
							Str.includes("refused at stage snapshot")(refused.stderr),
							`generate refuses ${commit} at the stage snapshot: ${refused.stderr}`
						)
						const snapshotAfter = yield* fs.readFileString(snapshotFile)
						const manifestAfter = yield* fs.readFileString(manifestFile)
						assert.equal(snapshotAfter, pair.snapshot, "generate writes nothing")
						assert.equal(manifestAfter, pair.manifest, "generate writes nothing")
						return
					}
					succeeded(converted, "the resealed record reads")
					assert.deepEqual(kinds, ["manifestRecord"], Formatter.format(commit))
					const regenerated = yield* cliOver(ws, config, ["generate", configName])
					assert.equal(regenerated.code, 0, regenerated.stderr)
					const after = yield* fs.readDirectory(`${ws}/${schemaDir}`)
					unorderedEqual(after, entries, "generate drafts no folder")
					const rewritten = yield* fs.readFileString(manifestFile)
					assert.equal(rewritten, manifest, "manifest.json is the draft's again")
					const standing = yield* fs.readFileString(snapshotFile)
					assert.equal(standing, snapshot, "snapshot.json stands")
					const passed = yield* cliOver(ws, config, ["check", configName])
					assert.equal(passed.code, 0, passed.stderr)
				}),
		oracle: {
			kind: "specification",
			name: "the first draft's own snapshot.json and manifest.json, which generate writes back"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/crossing.ts",
				original: "\tif (isList(filter)) {",
				replacement: "\tif (isList(filter) && filter !== filter) {",
				why: "The filters' crossing wraps a filter already the list of its conjuncts as one conjunct: an index's WHERE of this grizzle's record becomes a list holding a list, which the diff reads as an expression, an internal error where generate crosses the draft."
			},
			{
				file: "packages/engine/src/core/crossing.ts",
				original: '(count["kind"] === absent || count["kind"] === "count")',
				replacement: 'count["kind"] === "never"',
				why: "The clauses' crossing counts a LIMIT or OFFSET already naming its state as an expression: a query of this grizzle's record LIMITs by the state ALL, an internal error where generate crosses the draft."
			},
			{
				file: "packages/engine/src/core/crossing.ts",
				original: "isList(laws) ? {",
				replacement: "!isPlainRecord(laws) || isList(laws) || true ? {",
				why: "The table constraints' crossing gives an entry already of its kind a kind again, its laws the entry: the crossed draft's constraint map is not the draft's."
			},
			{
				file: "packages/engine/src/core/crossing.ts",
				original: `\treturn typeof named === "string" ? \`\${lock["kind"]} \${named}\` : undefined`,
				replacement: '\treturn typeof named === "string" ? named : undefined',
				why: "The lock classes' crossing names each kind otherwise than the compile does: the first generate after it finds every recorded class dead and numbers every kind again past them, so the crossed draft is not the draft's own and every lock id moves a second time."
			},
			{
				file: "packages/engine/src/core/formatted.ts",
				original: "\treturn format === formatOf[file]",
				replacement:
					"\treturn format === formatOf[file] || format === Number.parseInt(formatOf[file], 10)",
				why: "A file recording the format's number alone accepted, as format 8 recorded it: d76a61066's draft passes the format check, so check meets it as an unreadable record, whose fix restores it from git, where it is a format this grizzle drafts afresh."
			},
			{
				file: "packages/engine/src/core/formatted.ts",
				original: "\treturn format === formatOf[file]",
				replacement: "\treturn true",
				why: "A snapshot.json that records no format, as an earlier grizzle wrote it, or another, is joined as this grizzle's, so check passes it and generate drafts from it."
			},
			{
				file: "packages/engine/src/deploy/snapshot/read.ts",
				original: "\tsnapshotSealAt(format, { snapshot, manifest }, everyProperty)",
				replacement:
					"\tsnapshotSealAt(format, Object.assign({}, snapshot, manifest), everyProperty)",
				why: "The seal over both files merged into one record, as it was before neon-r2 bnd-artifacts#1: a member manifest.json holds under a name snapshot.json holds, or one moved from snapshot.json into manifest.json, leaves the seal standing, so the edited pair reads as the snapshot."
			},
			{
				file: "packages/engine/src/deploy/snapshot/read.ts",
				original: "\tResult.flatMap(parsedFormat(files.snapshot), (json) => {",
				replacement: "\tResult.flatMap(decodeFormat(files.snapshot), (json) => {",
				why: "A formatted file revived before its format is read, as snapshot.json and meta.json were before neon-r2 bnd-artifacts#5: one of a later format holding a tag this grizzle has no reviver of is refused as an unreadable canonical text, never by its format, so check finds unreadableSnapshot, whose fix restores it from git, where it is a format this grizzle drafts afresh."
			},
			{
				file: "packages/grizzle/src/cli/committed.ts",
				original: '\t\treason._tag === "ArtifactFormat"',
				replacement: "\t\tfalse",
				why: "A snapshot of another format is folded back into an unreadable one: check finds unreadableSnapshot, whose fix restores the files from git, and generate refuses at the stage snapshot."
			},
			{
				file: "packages/engine/src/core/fingerprint.ts",
				original: `const snapshotSealLine = (format: string): WellFormedText => wellFormed(\`manifest-\${format}\`)`,
				replacement:
					'const snapshotSealLine = (_format: string): WellFormedText => wellFormed("manifest")',
				why: "The seal is digested under a domain that names no format, so a manifest.json sealed so reads as this format's record."
			},
			{
				file: "packages/engine/src/core/fingerprint.ts",
				original: `const snapshotSealLine = (format: string): WellFormedText => wellFormed(\`manifest-\${format}\`)`,
				replacement: `const snapshotSealLine = (format: string): WellFormedText => wellFormed(\`manifest-\${format.slice(0, format.indexOf(":"))}\`)`,
				why: "The seal ignoring the record's shape, its domain this format's number alone: d76a61066's record relabelled with this grizzle's format seals under this format's number, so check trusts it as this format's record."
			},
			{
				file: "packages/engine/src/deploy/snapshot/build.ts",
				original:
					"\tcanonicalEquals(recordForm(committed, asValues), recordForm(computed, asValues))",
				replacement: "\ttrue",
				why: "A committed record is never held to the compile's, so a resealed record no draft reads stands."
			},
			{
				file: "packages/engine/src/deploy/snapshot/read.ts",
				original: '\t\tif (crossing.kind === "none") {',
				replacement: "\t\tif (true) {",
				why: "generate reads the committed snapshot as every other command does, refusing a crossing's format at the stage format: an installation drafted at the format before is purged, its data lost, where the crossing carries it."
			},
			{
				file: "packages/engine/src/deploy/snapshot/read.ts",
				original: "\t\t\t\t\tif (computed !== seal) {",
				replacement: "\t\t\t\t\tif (false) {",
				why: "A crossing trusts its pair without its seal: a pair of a crossing's format edited by hand is drafted from as the installation."
			},
			{
				file: "packages/engine/src/deploy/snapshot/read.ts",
				original: "\t\t\t\tcomputed === seal",
				replacement: "\t\t\t\ttrue",
				why: "manifest.json's seal is never held to the digest of both files, so a hand edit under the draft's seal reads as a snapshot."
			}
		]
	})
