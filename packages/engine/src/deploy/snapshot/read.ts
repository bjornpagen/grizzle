import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { TextChunks } from "@bjornpagen/grizzle-text/chunks"
import { catchRefusal, everyProperty, type Json, toJson } from "#compiler/core/canonical.ts"
import {
	crossed,
	type Crossing,
	type CrossedRecord,
	crossingFrom
} from "#compiler/core/crossing.ts"
import { malformedArtifact, type CompileError } from "#compiler/core/errors.ts"
import { ownedDigest, sealAt } from "#compiler/core/fingerprint.ts"
import { formatOf } from "#compiler/core/format-version.ts"
import { formatKey } from "#compiler/core/format.ts"
import {
	type InstallationKey,
	installationKeyFaultText,
	parseInstallationKey
} from "#compiler/core/identity.ts"
import {
	SchemaFingerprint as toSchemaFingerprint,
	type SchemaFingerprint
} from "#compiler/core/ids.ts"
import { chunkedTextOf, type Lines } from "#compiler/core/lines.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { isList, isPlainRecord, isRecord } from "#compiler/core/record.ts"
import { trusted } from "#compiler/core/trusted.ts"
import type {
	CommittedSnapshot,
	DeploySnapshot,
	EmptySnapshot,
	InstallationState,
	PriorSnapshot,
	SnapshotFiles,
	SnapshotLayout,
	SnapshotRelation
} from "#compiler/deploy/snapshot/types.ts"
import {
	decodeFormat,
	decodeFormattedJson,
	parsedFormat,
	reviveFormat
} from "#compiler/ir/format-codec.ts"
import { noLive } from "#compiler/live/notify.ts"

/** The fingerprint of an installation's empty snapshot, which a database holds before its first migration: the source
 * of that migration and the latest target of a database without the installation's ledger. It depends on the
 * installation's key alone, so a compiler change never orphans a first migration. The digest's one member keeps the
 * name it has always had, `schema`, so an installation whose key is the name its root schema had before keys (QTI's,
 * `qti`) keeps the empty fingerprint its ledger's first folder records, and the identity check (deploy/ledger/decide.ts
 * historyFault) reads that ledger as its key's with no crossing step. */
export const emptyFingerprint = (key: InstallationKey): SchemaFingerprint =>
	toSchemaFingerprint(ownedDigest("empty-snapshot", { schema: key }, everyProperty))

/** The empty snapshot of the installation of key `key` (EmptySnapshot): its fingerprint is emptyFingerprint, not the
 * digest of any content. */
export const emptySnapshot = (key: InstallationKey): EmptySnapshot => ({
	kind: "empty",
	key,
	fingerprint: emptyFingerprint(key)
})

/**
 * What a database holds of an installation, as a draft reads the snapshot `prior` it starts from (InstallationState):
 * a committed snapshot's members; the empty snapshot's, nothing: no level, object, roster or login, so its codebook is
 * the empty one (codebookOf), under its own fingerprint. A draft reads this once, where it starts, and every reader
 * after it reads one state alike.
 */
export const installedState = (prior: PriorSnapshot): InstallationState => {
	switch (prior.kind) {
		case "installed":
			return prior
		case "empty":
			return {
				key: prior.key,
				fingerprint: prior.fingerprint,
				levels: [],
				theory: { relations: {}, laws: {}, spellings: {}, locks: [] },
				manifest: { objects: [], roleDefaults: [], publicRevokes: [], displays: {} },
				constraintToLaw: { tables: {}, domains: {} },
				logins: {},
				workload: {},
				live: noLive
			}
	}
}

/**
/**
 * The seal of a committed snapshot's two files as they lie on disk, `{ snapshot, manifest }`, each file's JSON value
 * whole under its name, manifest.json's seal aside (SnapshotLayout), so no member of either file
 * stands outside it and none moved from one to the other leaves it standing; the digest of every property of it, in
 * the domain of the snapshot's seal, its format, its files' shape among it (core/fingerprint.ts sealAt,
 * core/format-version.ts formatOf), over the value JSON gave: so a seal holds only over files written under this
 * grizzle's shape, and a pair relabelled with this format is refused as a hand edit is. manifest.json carries it, since
 * no reader can digest its fingerprint again from a record, which holds a PL/pgSQL function's and a constant's body by
 * its digest; it is total over any value, so a read pair is checked by it before anything reads it as a snapshot
 * (openSnapshot), and a file edited, corrupted or merged, or one of another snapshot than the other, is refused.
 */
export const snapshotSeal = (
	snapshot: unknown,
	manifest: unknown
): Result.Result<string, CompileError> => pairSealAt(formatOf, snapshot, manifest)

/** The seal of a committed snapshot's two files at the format they record, `formats.snapshot` (snapshotSeal;
 * crossSnapshot). */
const pairSealAt = (
	formats: Readonly<{ snapshot: string }>,
	snapshot: unknown,
	manifest: unknown
): Result.Result<string, CompileError> =>
	sealAt("snapshot", formats, { snapshot, manifest }, everyProperty)

/**
 * A JSON form's list or record written with tabs, `head` before its first line and `tail` after its last: one item or
 * member per line, each written by `write`, an object's keys in code point order (RFC 8785's order, as the canonical
 * text), a member's key in its head and its separating comma in its tail.
 */
export const nestedValue = <V>(
	out: Lines,
	head: string,
	value: ReadonlyArray<V> | { readonly [key: string]: V },
	tail: string,
	write: (out: Lines, head: string, value: V, tail: string) => void
): void => {
	if (isList(value)) {
		if (value.length === 0) {
			return out.line(`${head}[]${tail}`)
		}
		out.line(`${head}[`)
		const items = out.nested()
		for (const [i, item] of value.entries()) {
			write(items, "", item, i === value.length - 1 ? "" : ",")
		}
		return out.line(`]${tail}`)
	}
	const entries = Object.entries(value).toSorted(([a], [b]) => compareStrings(a, b))
	if (entries.length === 0) {
		return out.line(`${head}{}${tail}`)
	}
	out.line(`${head}{`)
	const members = out.nested()
	for (const [i, [key, member]] of entries.entries()) {
		write(members, `${JSON.stringify(key)}: `, member, i === entries.length - 1 ? "" : ",")
	}
	return out.line(`}${tail}`)
}

/** A JSON form value written with tabs, `head` before its first line and `tail` after its last (`nestedValue`). */
export const jsonValue = (out: Lines, head: string, value: Json, tail: string): void =>
	typeof value === "string" || typeof value === "number" || typeof value === "boolean"
		? out.line(`${head}${JSON.stringify(value)}${tail}`)
		: nestedValue(out, head, value, tail, jsonValue)

/** The reviewable text of a canonical value, a file's: its JSON form, keys in code point order, indented by tabs, ending
 * in a newline, as its chunks (core/lines.ts chunkedTextOf), never joined, so no length bounds it. Equal values are equal
 * bytes. A kernel Refusal its writer throws is its failure. */
export const writeJsonText = (value: unknown): Result.Result<TextChunks, CompileError> =>
	Result.flatMap(toJson(value, everyProperty), (json) =>
		catchRefusal(() =>
			chunkedTextOf("\t", (out) => {
				jsonValue(out, "", json, "")
				out.line("")
			})
		)
	)

/** The refusal of a pair of files whose seal is not the digest of both: no pair grizzle wrote as it stands. */
const unsealed = (): CompileError =>
	malformedArtifact(
		"snapshot",
		[],
		"a snapshot whose manifest.json's seal is the digest of both its files: this one was edited by hand"
	)

/**
 * The committed snapshot of a pair of files' texts: snapshot.json refused by its format before any tag of it is revived
 * (ir/format-codec.ts decodeFormatted), manifest.json parsed and revived (decodeFormat), then the seal manifest.json
 * carries checked over both files as read, each whole under its file's name, manifest.json's seal aside
 * (snapshotSeal): so no member of either file stands outside it, and none moved from one file to
 * the other leaves it standing. Only a pair whose seal holds is trusted, as the files `grizzle generate` wrote
 * (SnapshotLayout), and joined (`joined`); a pair whose seal does not (either file hand-edited, corrupted or merged, or
 * one from another snapshot than the other) is refused before anything reads it as a snapshot. The seal is digested
 * under this grizzle's format, whose shape is the files' (core/format-version.ts recordShapes), so a pair that seals
 * holds exactly the members, and the forms, this grizzle writes. The empty snapshot is no file: a schema without them
 * starts from emptySnapshot.
 */
export const openSnapshot = (
	files: SnapshotFiles
): Result.Result<CommittedSnapshot, CompileError> =>
	Result.flatMap(parsedFormat(files.snapshot), (json) => openParsed(json, files.manifest))

/** A committed snapshot of snapshot.json's parsed JSON `json` and manifest.json's text (openSnapshot). */
const openParsed = (
	json: unknown,
	manifestText: SnapshotFiles["manifest"]
): Result.Result<CommittedSnapshot, CompileError> =>
	Result.flatMap(decodeFormattedJson("snapshot", json), (runtime) =>
		Result.flatMap(decodeFormat(manifestText), (migration) => {
			if (!isRecord(migration)) {
				return Result.err(unsealed())
			}
			const { seal, ...manifest } = migration
			return Result.flatMap(snapshotSeal(runtime, manifest), (computed) =>
				computed === seal
					? Result.map(recordedKey(runtime), () =>
							joined(trusted<SnapshotLayout>({ snapshot: runtime, manifest: migration }))
						)
					: Result.err(unsealed())
			)
		})
	)

/**
 * The key a sealed snapshot.json of this grizzle's format records (SnapshotJson `key`), read by the key's one rule
 * (core/identity.ts parseInstallationKey): a file of this format holds it, so one without it, or with a text no key is,
 * is refused before anything reads it as the record of an installation, never read as one of no key.
 */
const recordedKey = (runtime: unknown): Result.Result<InstallationKey, CompileError> => {
	const key = isRecord(runtime) ? runtime["key"] : undefined
	if (typeof key !== "string") {
		return Result.err(
			malformedArtifact("snapshot", ["key"], "a snapshot.json that records its installation's key")
		)
	}
	return Result.mapError(parseInstallationKey(key), (fault) =>
		malformedArtifact(
			"snapshot",
			["key"],
			`a snapshot.json whose key is an installation key: ${installationKeyFaultText(fault)}`
		)
	)
}

/**
 * The committed snapshot two sealed files lay out (SnapshotLayout), the layout build.ts writeSnapshot writes undone:
 * manifest.json's members and snapshot.json's, which share none, each roster's codes put back into its record in the
 * theory; the derived runtime facts and the report set apart from the snapshot, and the format and the seal left out.
 */
const joined = ({ snapshot, manifest }: SnapshotLayout): CommittedSnapshot => {
	const { format: _format, derived, ...runtime } = snapshot
	const { seal: _seal, report, ...members } = manifest
	return { snapshot: installedOf(runtime, members), derived, report }
}

/**
 * The installed snapshot two files' members lay out, snapshot.json's but its format and derived facts and
 * manifest.json's but its seal and report (joined, crossSnapshot): manifest.json's members and snapshot.json's, which
 * share none, each roster's codes put back into its record in the theory.
 */
const installedOf = (
	runtime: Omit<SnapshotLayout["snapshot"], "format" | "derived">,
	members: Omit<SnapshotLayout["manifest"], "seal" | "report">
): DeploySnapshot => {
	const { rosters, ...rest } = runtime
	const { theory, ...manifest } = members
	const relations = Object.fromEntries(
		Object.entries(theory.relations).map(([name, r]): readonly [string, SnapshotRelation] =>
			r.kind === "closed"
				? [name, { ...r, codes: defined(rosters[name], "a roster's codes in snapshot.json") }]
				: [name, r]
		)
	)
	return { kind: "installed", ...manifest, ...rest, theory: { ...theory, relations } }
}

/**
 * How a committed snapshot's files are read where `grizzle generate` drafts from them: at this grizzle's format, the
 * committed snapshot whole (openSnapshot); at a format a crossing reads (core/crossing.ts crossingFrom), the installed
 * snapshot its record states once stepped to this grizzle's format, with the crossings that stepped it; its derived
 * facts and report are the old compile's, which generate writes again from its own and so never reads.
 */
export type DraftedFrom =
	| Readonly<{ kind: "current"; committed: CommittedSnapshot }>
	| Readonly<{ kind: "crossed"; snapshot: DeploySnapshot; chain: NonEmptyReadonlyArray<Crossing> }>

/**
 * A committed snapshot's files as `grizzle generate` reads them (DraftedFrom), the one reader of a format before this
 * grizzle's: snapshot.json's format member read first; this grizzle's opens as every command opens it
 * (openSnapshot); one a crossing reads has both files parsed and revived, the seal manifest.json carries checked under
 * that format's seal domain over both as read (pairSealAt), so a pair edited since its grizzle wrote it is refused
 * as at its own format, then its record (CrossedRecord) stepped through every crossing from it to this grizzle's
 * format (core/crossing.ts crossed), and laid out as installed (installedOf). Its fingerprint is the one it records,
 * which the ledger names as the database's snapshot, so the migration drafted from it starts where the database is.
 * Any other format is refused as openSnapshot refuses it.
 */
export const crossSnapshot = (files: SnapshotFiles): Result.Result<DraftedFrom, CompileError> =>
	Result.flatMap(parsedFormat(files.snapshot), (json) => {
		const crossing = crossingFrom(isPlainRecord(json) ? json[formatKey] : undefined)
		if (crossing.kind === "none") {
			return Result.map(openParsed(json, files.manifest), (committed): DraftedFrom => ({
				kind: "current",
				committed
			}))
		}
		const from = crossing.chain[0].from
		return Result.flatMap(reviveFormat(json), (runtime) =>
			Result.flatMap(decodeFormat(files.manifest), (migration) => {
				if (!isPlainRecord(runtime) || !isPlainRecord(migration)) {
					return Result.err(unsealed())
				}
				const { format: _format, derived, ...snapshot } = runtime
				if (!isPlainRecord(derived)) {
					return Result.err(unsealed())
				}
				const { seal, ...manifest } = migration
				return Result.flatMap(pairSealAt({ snapshot: from }, runtime, manifest), (computed) => {
					if (computed !== seal) {
						return Result.err(unsealed())
					}
					const { report: _report, ...members } = manifest
					return Result.map(
						crossed(crossing.chain, { snapshot, manifest: members, derived }),
						(record: CrossedRecord): DraftedFrom => ({
							kind: "crossed",
							snapshot: installedOf(
								trusted<Omit<SnapshotLayout["snapshot"], "format" | "derived">>(record.snapshot),
								trusted<Omit<SnapshotLayout["manifest"], "seal" | "report">>(record.manifest)
							),
							chain: crossing.chain
						})
					)
				})
			})
		)
	})
