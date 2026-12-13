/** What the properties of manifest.test.ts read: its space and the manifest.json files a case commits. */

import { defined } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { Array as Arr, Option, Record as Rec } from "effect"
import type { Json } from "#compiler/core/canonical.ts"
import { crossings } from "#compiler/core/crossing.ts"
import { artifactFormat, formatOf } from "#compiler/core/format-version.ts"
import { formatKey, type RecordedFormat } from "#compiler/core/format.ts"
import { jsonText, trusted, trustedJson } from "#compiler/core/trusted.ts"
import { snapshotSeal } from "#compiler/deploy/snapshot/read.ts"
import { decodeFormat } from "#compiler/ir/format-codec.ts"
import { succeeded } from "#test/support/assert.ts"
import { chunked } from "#test/support/chunked.ts"
import { digestUnder } from "#test/unit/core/fingerprint.fixtures.ts"

/**
 * What a case commits beside the first draft's other file: a snapshot.json that records no format, or that records the
 * format before this grizzle's or the one after it, or the one after it holding a canonical tag no reviver of this
 * grizzle's reads (`a later format's tag`); both files as a draft of format 3 left them (`formatThree`); a
 * manifest.json sealed under a domain that names no format (`manifest`); a record sealed again over an edit no draft
 * reads, so it reads but is not the record the schemas compile to; that edit under the draft's seal, a hand edit;
 * snapshot.json's derived runtime facts or manifest.json's report edited under the draft's seal, each a hand edit of
 * what the record leaves out, which the seal covers as it does the record; manifest.json holding the derived facts
 * snapshot.json holds, or snapshot.json's levels moved into manifest.json, under the draft's seal, hand edits of the
 * files' partition, which the seal covers as it does each member; both files as d76a61066
 * drafted them, qti-pie's pantry among them, its format the number alone, sealed under that format
 * (`a d76a61066 draft`); or that record relabelled with this grizzle's format,
 * sealed as d76a61066 sealed it (`a d76a61066 record under this format`).
 */
const commits = [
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
	"a d76a61066 record under this format",
	"a crossed draft",
	"a crossed hand edit"
] as const
export type Commit = (typeof commits)[number]

/** The oldest format a crossing reads (core/crossing.ts crossings): metis production's, at the cutover. */
const crossingFormat = defined(crossings[0], "the oldest crossing").from

/** The commits of a snapshot.json of another format than this grizzle's, each with the format it records. */
export const formatCommits = {
	"format none": { kind: "none" },
	"the format before": { kind: "recorded", text: String(artifactFormat - 1) },
	"the format after": { kind: "recorded", text: String(artifactFormat + 1) },
	"a later format's tag": { kind: "recorded", text: String(artifactFormat + 1) },
	"a format 3 draft": { kind: "recorded", text: "3" },
	"a d76a61066 draft": { kind: "recorded", text: String(artifactFormat) },
	"a crossed draft": { kind: "recorded", text: jsonText(crossingFormat) },
	"a crossed hand edit": { kind: "recorded", text: jsonText(crossingFormat) }
} as const satisfies { readonly [C in Commit]?: RecordedFormat }

/** Every case: each commit once. */
export const commitSpace = finite((source): Commit => source.draw(element(commits)))

/** A JSON record of a file's text, its canonical tags as written. */
const recordOf = (text: string): { readonly [key: string]: Json } =>
	trustedJson<{ readonly [key: string]: Json }>(text)

/** The manifest member of a manifest.json's JSON record. */
const manifestOf = (members: { readonly [key: string]: Json }): { readonly [key: string]: Json } =>
	recordOf(jsonText(defined(members["manifest"], "manifest.json's manifest")))

/** snapshot.json recording `recorded` as its format: the draft's members, its format left out or that value. */
export const formatted = (snapshot: string, recorded: RecordedFormat): string => {
	const { [formatKey]: _format, ...members } = recordOf(snapshot)
	return recorded.kind === "none"
		? jsonText(members)
		: jsonText({ ...members, [formatKey]: trustedJson<Json>(recorded.text) })
}

/**
 * snapshot.json recording the format after this grizzle's, a member of it a value under a canonical tag no reviver of
 * this grizzle's reads, as a later format's carrier would be written: refused by its format before any tag is revived.
 */
export const laterTagged = (snapshot: string): string =>
	jsonText({
		...recordOf(formatted(snapshot, formatCommits["a later format's tag"])),
		later: "~later:1"
	})

/** The pair as it lies on disk, each file's value whole under its name, manifest.json's seal aside: what a seal
 * digests (read.ts snapshotSeal, types.ts SnapshotLayout). */
const joinedValue = (
	snapshot: string,
	manifest: string
): { readonly snapshot: unknown; readonly manifest: unknown } => ({
	snapshot: succeeded(decodeFormat(chunked(snapshot)), "snapshot.json decodes"),
	manifest: Rec.remove(
		trusted<Readonly<Record<string, unknown>>>(
			succeeded(decodeFormat(chunked(manifest)), "manifest.json decodes")
		),
		"seal"
	)
})

/** The seal of the pair as it lies on disk (read.ts snapshotSeal). */
const pairSeal = (snapshot: string, manifest: string): string => {
	const pair = joinedValue(snapshot, manifest)
	return succeeded(snapshotSeal(pair.snapshot, pair.manifest), "the pair's seal")
}

/** manifest.json sealed again over the pair, as a generate that wrote both files seals them (read.ts snapshotSeal). */
export const resealed = (snapshot: string, manifest: string): string =>
	jsonText({
		...recordOf(manifest),
		seal: pairSeal(snapshot, manifest)
	})

/** snapshot.json with a fact of a relation the schema does not declare planted among its closed facts, under the seal
 * manifest.json carries: a hand edit of its derived facts. */
export const editedDerived = (snapshot: string): string => {
	const members = recordOf(snapshot)
	const derived = recordOf(jsonText(defined(members["derived"], "snapshot.json's derived facts")))
	const closed = recordOf(jsonText(defined(derived["closed"], "the closed facts")))
	return jsonText({
		...members,
		derived: { ...derived, closed: { ...closed, Edited: { function: "edited" } } }
	})
}

/** manifest.json with its report's live derived relations left out, under the seal it carries: a hand edit of its
 * report. */
export const editedReport = (manifest: string): string => {
	const members = recordOf(manifest)
	const report = recordOf(jsonText(defined(members["report"], "manifest.json's report")))
	return jsonText({ ...members, report: Rec.remove(report, "liveDerived") })
}

/**
 * manifest.json holding a member named as one snapshot.json holds, the derived runtime facts, under the seal it
 * carries: a hand edit of what the record's own reading of the files would replace by snapshot.json's.
 */
export const plantedDerived = (snapshot: string, manifest: string): string =>
	jsonText({
		...recordOf(manifest),
		derived: defined(recordOf(snapshot)["derived"], "snapshot.json's derived facts")
	})

/**
 * A member of snapshot.json, its levels, moved into manifest.json under the seal manifest.json carries: both files hold
 * every member they held, in another partition than the one grizzle writes, which no application reading snapshot.json
 * alone reads.
 */
export const movedLevels = (
	snapshot: string,
	manifest: string
): { readonly snapshot: string; readonly manifest: string } => {
	const members = recordOf(snapshot)
	return {
		snapshot: jsonText(Rec.remove(members, "levels")),
		manifest: jsonText({
			...recordOf(manifest),
			levels: defined(members["levels"], "snapshot.json's levels")
		})
	}
}

/** manifest.json sealed under a domain that names no format: the digest of both files under the domain `manifest`. */
export const formatlessSealed = (snapshot: string, manifest: string): string =>
	jsonText({
		...recordOf(manifest),
		seal: digestUnder("manifest", joinedValue(snapshot, manifest))
	})

/** The record `record` with its last stated edge left out, the last dependency the last object that states one states
 * (RecordedObject `unnamed`), an edit no draft reads: sealed again over the edit, or under the seal it carries. */
export const editedManifest = (snapshot: string, record: string, sealed: boolean): string => {
	const members = recordOf(record)
	const manifest = manifestOf(members)
	const objects = trustedJson<ReadonlyArray<Members & { readonly unnamed: ReadonlyArray<Json> }>>(
		jsonText(defined(manifest["objects"], "the objects"))
	)
	const last = defined(
		Option.getOrUndefined(Arr.findLastIndex(objects, (o) => o.unnamed.length > 0)),
		"an object created after another"
	)
	const edited = jsonText({
		...members,
		manifest: {
			...manifest,
			objects: Arr.map(objects, (o, i) =>
				i === last ? { ...o, unnamed: Arr.dropRight(o.unnamed, 1) } : o
			)
		}
	})
	if (!sealed) {
		return edited
	}
	return jsonText({
		...recordOf(edited),
		seal: pairSeal(snapshot, edited)
	})
}

/** A JSON object's members. */
type Members = { readonly [key: string]: Json }

/** A manifest.json record with the language left out of each constant's header it records (snapshot/recorded.ts
 * RecordedConstant). */
const withoutLanguage = (members: Members): Members => {
	const manifest = trustedJson<
		Members & {
			readonly objects: ReadonlyArray<Members & { readonly ddl: ReadonlyArray<Members> }>
		}
	>(jsonText(defined(members["manifest"], "manifest.json's manifest")))
	return {
		...members,
		manifest: {
			...manifest,
			objects: Arr.map(manifest.objects, (o) => ({
				...o,
				ddl: Arr.map(o.ddl, (s): Members => {
					const header = s["header"]
					return s["kind"] === "recordedConstant" && header !== undefined
						? { ...s, header: Rec.remove(trustedJson<Members>(jsonText(header)), "language") }
						: s
				})
			}))
		}
	}
}

/**
 * Both files as a draft of format `sealed` left them: snapshot.json recording `recorded` as its format, and
 * manifest.json's record as that format held it (`shape`), sealed under its domain (`manifest-<format>`, build.ts
 * snapshotSeal) over the content both files hold, which leaves the format out, as a grizzle of that format wrote and
 * sealed it.
 */
const formatDraft = (
	snapshot: string,
	manifest: string,
	recorded: Json,
	sealed: number,
	shape: (record: Members) => Members
): { readonly snapshot: string; readonly manifest: string } => {
	const shaped = jsonText(shape(recordOf(manifest)))
	return {
		snapshot: formatted(snapshot, { kind: "recorded", text: jsonText(recorded) }),
		manifest: jsonText({
			...recordOf(shaped),
			seal: digestUnder(`manifest-${sealed}`, joinedValue(snapshot, shaped))
		})
	}
}

/**
 * Both files as d76a61066 drafted them, qti-pie's pantry among them, which 8b75446f4's `grizzle check` failed reading:
 * sealed under the domain of this grizzle's format's number, snapshot.json recording that number alone as its format,
 * or, `relabelled`, this grizzle's format.
 */
export const d76a61066Draft = (
	snapshot: string,
	manifest: string,
	relabelled: boolean
): { readonly snapshot: string; readonly manifest: string } =>
	formatDraft(
		snapshot,
		manifest,
		relabelled ? formatOf.snapshot : artifactFormat,
		artifactFormat,
		(record) => record
	)

/**
 * Both files as a draft of format 3 left them, edullm's reset folder of 2026-11-20 11:54Z among them: each constant
 * recorded by its name, its parameters and its result type, with no language (56f26ca01 added it, riding format 3). A
 * reader that trusted it replayed a constant of no language, whose print fell into another statement's arm and failed
 * (TypeError: name.replaceAll is not a function).
 */
export const formatThree = (
	snapshot: string,
	manifest: string
): { readonly snapshot: string; readonly manifest: string } =>
	formatDraft(snapshot, manifest, 3, 3, withoutLanguage)

/** A JSON member of `record` that is a record, by its name. */
const memberOf = (
	record: { readonly [key: string]: Json },
	name: string
): { readonly [key: string]: Json } =>
	recordOf(jsonText(defined(record[name], `the member ${name}`)))

/**
 * Both files as the grizzle of the oldest crossing's format drafted them (core/crossing.ts crossings): snapshot.json
 * recording that format, its lock order the kinds in rank order alone (derived.borrows.order `ranked`), and
 * manifest.json's theory recording no lock classes, as every format before lane B-LOCKID's wrote them; manifest.json
 * sealed under its seal domain over both files as they lie, as that grizzle seals them. The draft's record is one no
 * other crossing rewrites (it holds no compute of a deleted spelling), and a fresh compile's classes are its ranks
 * (analysis/isolation/borrows.ts lockClasses), the ones the lock classes' crossing restates, so a crossing reads it as
 * the draft's own.
 */
export const crossedDraft = (
	snapshot: string,
	manifest: string
): { readonly snapshot: string; readonly manifest: string } => {
	const current = recordOf(snapshot)
	const derived = memberOf(current, "derived")
	const borrows = memberOf(derived, "borrows")
	const ranked = defined(memberOf(borrows, "order")["ranked"], "the lock order's ranked kinds")
	const relabelled = formatted(
		jsonText({ ...current, derived: { ...derived, borrows: { ...borrows, order: ranked } } }),
		formatCommits["a crossed draft"]
	)
	const drafted = recordOf(manifest)
	const { locks: _locks, ...theory } = memberOf(drafted, "theory")
	const { seal: _seal, theory: _theory, ...others } = drafted
	const members = { ...others, theory }
	const unsealed = jsonText(members)
	return {
		snapshot: relabelled,
		manifest: jsonText({
			...members,
			seal: digestUnder(`manifest-${crossingFormat}`, joinedValue(relabelled, unsealed))
		})
	}
}
