import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { TextChunks } from "@bjornpagen/grizzle-text/chunks"
import { catchRefusal, everyProperty, type Json, toJson } from "#compiler/core/canonical.ts"
import { formatRefused, malformedArtifact, type CompileError } from "#compiler/core/errors.ts"
import { digest, ownedDigest } from "#compiler/core/fingerprint.ts"
import { formatKey, formatOf, isFormatOf } from "#compiler/core/format.ts"
import {
	SchemaFingerprint as toSchemaFingerprint,
	type SchemaFingerprint
} from "#compiler/core/ids.ts"
import { chunkedTextOf, type Lines } from "#compiler/core/lines.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { isList, isRecord } from "#compiler/core/record.ts"
import {
	type EmptySnapshot,
	type InstallationState,
	manifestFileName,
	type PriorSnapshot,
	snapshotFileName
} from "#compiler/deploy/snapshot/types.ts"
import { noLive } from "#compiler/live/notify.ts"

/** The fingerprint of a schema's empty snapshot, which a database holds before its first migration: the source of that
 * migration and the latest target of a database without the schema's ledger. It depends on the installed schema
 * identifier alone, so a compiler change never orphans a first migration. */
export const emptyFingerprint = (schema: string): SchemaFingerprint => {
	return toSchemaFingerprint(ownedDigest("empty-snapshot", { schema }, everyProperty))
}

/** The empty snapshot of a schema (EmptySnapshot), its root's declared name `schemaName` and PostgreSQL schema
 * `schema`: its fingerprint is emptyFingerprint, not the digest of any content. */
export const emptySnapshot = (input: {
	readonly schemaName: string
	readonly schema: string
}): EmptySnapshot => ({
	kind: "empty",
	root: { name: input.schemaName, schema: input.schema },
	fingerprint: emptyFingerprint(input.schema)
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
				fingerprint: prior.fingerprint,
				levels: [],
				theory: { relations: {}, laws: {}, spellings: {} },
				manifest: { objects: [], edges: [], roleDefaults: [], publicRevokes: [], comments: [] },
				constraintToLaw: { tables: {}, domains: {} },
				logins: {},
				workload: {},
				accessPaths: [],
				live: noLive
			}
	}
}

/**
 * The seal of a committed snapshot's JSON value, both its files joined whole (joinedSnapshot): its record with the
 * derived runtime facts and the report beside it (build.ts sealedForm), so no member of either file stands outside it;
 * the digest of every property of it, in the domain `manifest-` and its format, its files' shape among it (core/format.ts formatOf), its
 * fingerprint included, over the value JSON gave: so a seal holds only over a record written under this grizzle's
 * shape, and one relabelled with this format is refused as a hand edit is. manifest.json carries it, since
 * no reader can digest its fingerprint again from a record, which holds a PL/pgSQL function's and a constant's body
 * by its digest; it is total over any value, so a read pair is checked by it before anything reads it as a snapshot
 * (the shell's boundary/snapshot.ts), and a file edited, corrupted or merged, or one of another snapshot than the other,
 * is refused.
 */
export const snapshotSeal = (value: unknown): Result.Result<string, CompileError> =>
	digest(`manifest-${formatOf.snapshot}`, value, everyProperty)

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

/**
 * A snapshot's two files joined (joinedSnapshot): the record, the JSON form of the committed snapshot whole, its
 * fingerprint included; snapshot.json's derived runtime facts and manifest.json's report as recorded, kept out of the
 * content, absent from a file that holds none; and the seal manifest.json carries over the three (sealedValue).
 */
export interface JoinedSnapshot {
	readonly content: Readonly<Record<string, unknown>>
	readonly derived: unknown
	readonly report: unknown
	readonly seal: unknown
}

/** The value a joined snapshot's seal digests (snapshotSeal): its content with its derived facts and report beside it,
 * as build.ts sealedForm writes it. */
export const sealedValue = (joined: JoinedSnapshot): Readonly<Record<string, unknown>> => ({
	...joined.content,
	derived: joined.derived,
	report: joined.report
})

/** A member a snapshot file must hold that it does not: no pair grizzle wrote. */
const unjoined = (file: string, at: ReadonlyArray<string>, what: string): CompileError =>
	malformedArtifact("snapshot", at, `${file} ${what}`)

/**
 * The JSON form of a whole snapshot from the JSON values of its two files, the layout writeSnapshot writes undone:
 * manifest.json's members and snapshot.json's, which share none, each roster's codes put back into the record of the
 * theory manifest.json holds for it, manifest.json's seal and report and snapshot.json's derived runtime facts set apart
 * from the snapshot. A pair that does not join so, or of another format than this grizzle's, is refused as MalformedArtifact;
 * what joins is trusted only once its seal holds over the whole (the shell's boundary/snapshot.ts).
 */
export const joinedSnapshot = (
	runtime: unknown,
	migration: unknown
): Result.Result<JoinedSnapshot, CompileError> => {
	if (!isRecord(runtime)) {
		return Result.err(unjoined(snapshotFileName, [], "holding an object"))
	}
	if (!isRecord(migration)) {
		return Result.err(unjoined(manifestFileName, [], "holding an object"))
	}
	const { [formatKey]: format, rosters, derived, ...served } = runtime
	if (!isFormatOf("snapshot", format)) {
		return Result.err(formatRefused("snapshot", format))
	}
	const theory = migration["theory"]
	const relations = isRecord(theory) ? theory["relations"] : undefined
	if (!isRecord(rosters)) {
		return Result.err(unjoined(snapshotFileName, ["rosters"], "recording each roster's codes"))
	}
	if (!isRecord(theory) || !isRecord(relations)) {
		return Result.err(
			unjoined(manifestFileName, ["theory", "relations"], "recording the theory's relations")
		)
	}
	const shared = Object.keys(served).find((key) => Object.hasOwn(migration, key))
	if (shared !== undefined) {
		return Result.err(unjoined(manifestFileName, [shared], "holding no member snapshot.json holds"))
	}
	const joined: Record<string, unknown> = { ...relations }
	for (const [name, codes] of Object.entries(rosters)) {
		const relation = relations[name]
		if (!isRecord(relation) || relation["kind"] !== "closed" || Object.hasOwn(relation, "codes")) {
			return Result.err(
				unjoined(
					manifestFileName,
					["theory", "relations", name],
					"recording the roster whose codes snapshot.json holds"
				)
			)
		}
		joined[name] = { ...relation, codes }
	}
	if (!Object.hasOwn(migration, "seal")) {
		return Result.err(unjoined(manifestFileName, ["seal"], "carrying the seal of both files"))
	}
	const { seal, report, ...members } = migration
	return Result.map(joinedManifest(migration["manifest"]), (manifest) => ({
		content: { ...members, ...served, theory: { ...theory, relations: joined }, manifest },
		derived,
		report,
		seal
	}))
}

/**
 * The record of a manifest from manifest.json's layout of it (laidOutManifestForm): each object without what it is
 * created after (`after`), and the manifest's edges, each object's list in install order, each a list's `from` and the
 * object's identity as its `to`, as the record holds them (recordedManifestForm). A manifest whose objects do not each
 * state their identity and such a list of identities, or that lists its edges itself, is no layout grizzle wrote.
 */
const joinedManifest = (
	manifest: unknown
): Result.Result<Record<string, unknown>, CompileError> => {
	const objects = isRecord(manifest) ? manifest["objects"] : undefined
	if (!isRecord(manifest) || !isList(objects) || Object.hasOwn(manifest, "edges")) {
		return Result.err(
			unjoined(
				manifestFileName,
				["manifest"],
				"laying out the manifest's objects, each with its dependencies"
			)
		)
	}
	const recordedObjects: Array<Record<string, unknown>> = []
	const edges: Array<{ readonly from: string; readonly to: string }> = []
	for (const [at, o] of objects.entries()) {
		const ident = isRecord(o) ? o["ident"] : undefined
		const after = isRecord(o) ? o["after"] : undefined
		if (!isRecord(o) || typeof ident !== "string" || !isList(after)) {
			return Result.err(
				unjoined(
					manifestFileName,
					["manifest", "objects", String(at)],
					"recording each object's identity and what it is created after"
				)
			)
		}
		for (const from of after) {
			if (typeof from !== "string") {
				return Result.err(
					unjoined(
						manifestFileName,
						["manifest", "objects", String(at), "after"],
						"naming each dependency by its identity"
					)
				)
			}
			edges.push({ from, to: ident })
		}
		const { after: _after, ...object } = o
		recordedObjects.push(object)
	}
	return Result.ok({ ...manifest, objects: recordedObjects, edges })
}
