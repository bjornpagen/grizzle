/**
 * The prebuilt engine, `grizzle-compile`, as this package ships it. One package holds every target, so a lockfile
 * written on one platform installs the engine for every other with no optional dependency, and the lockfile's integrity
 * of this package is in every Turbo key of a consumer (in grizzle's own repository the key holds `compiler/**`). It is a
 * build-time dependency of `@bjornpagen/grizzle` at the same version; nothing the runtime or the edge imports reaches it.
 *
 * `targets/<source>/<target>/` holds the artifact and its manifest, `engine.json`, one canonical JSON text (Manifest),
 * keyed by the source digest of the compiler it was built from (sourceDigest of each compiler package's .ipkg and src/):
 * the command line looks for its engine only under the digest of the compiler it ships beside (engineSource), so an
 * engine built from any other source, one a repin of the tree left behind, is never found, never run. `entry` is
 * the executable: a native one, never a script, that locates its boot files and libraries beside itself through any
 * symbolic links pnpm puts before it, linked against no shared library but the platform's C library, signed on macOS
 * (ad hoc at least), mode 0755 in the published package; it runs on a stock system of its target with nothing
 * installed. The directory holds no symbolic link. The command line picks the target from the platform and
 * architecture Node reports (any other pair refused by name), reads the manifest, and runs the entry only after its
 * digest (artifactDigest) holds. This module names the targets, picks one, reads a manifest and computes the digest.
 */

import { createHash } from "node:crypto"
import { join } from "node:path"
import { canonicalJson, jsonNumber, jsonObject } from "@bjornpagen/grizzle-text/json"
import { readCanonical } from "#engine/protocol.ts"

/** Every target the package ships an engine for. */
export const targets = ["linux-arm64", "darwin-arm64", "linux-x64"] as const
export type Target = (typeof targets)[number]

/** The target of a platform and architecture as Node reports them, or the pair no target serves. */
export type TargetOf =
	| { readonly kind: "target"; readonly target: Target }
	| { readonly kind: "unsupported"; readonly platform: string; readonly arch: string }

const nodeNames: Readonly<Record<Target, { readonly platform: string; readonly arch: string }>> = {
	"linux-arm64": { platform: "linux", arch: "arm64" },
	"darwin-arm64": { platform: "darwin", arch: "arm64" },
	"linux-x64": { platform: "linux", arch: "x64" }
}

export const targetOf = (platform: string, arch: string): TargetOf => {
	const [target] = targets.filter(
		(t) => nodeNames[t].platform === platform && nodeNames[t].arch === arch
	)
	return target === undefined ? { kind: "unsupported", platform, arch } : { kind: "target", target }
}

/** The directory every packed engine lives under, one directory per source digest. */
export const targetsRoot: string = join(import.meta.dirname, "..", "targets")

/** The directory of the artifact of `target` built from the compiler of source digest `source`, under `root`. */
export const targetDirectory = (root: string, source: string, target: Target): string =>
	join(root, source, target)

/**
 * A target's manifest: the digest of the compiler source it was built from (sourceDigest), its executable's path inside
 * the target's directory and the digest of the artifact.
 */
export interface Manifest {
	readonly format: "grizzle.engine.manifest"
	readonly version: 2
	readonly source: string
	readonly target: Target
	readonly entry: string
	readonly digest: string
}

export type ManifestRead =
	| { readonly kind: "read"; readonly manifest: Manifest }
	| { readonly kind: "malformed"; readonly detail: string }

const isHexDigit = (code: number): boolean =>
	(code >= 0x30 && code <= 0x39) || (code >= 0x61 && code <= 0x66)

const isDigest = (v: unknown): v is string => {
	if (typeof v !== "string" || v.length !== 64) {
		return false
	}
	for (let i = 0; i < v.length; i++) {
		if (!isHexDigit(v.charCodeAt(i))) {
			return false
		}
	}
	return true
}

/** A path inside a directory: `/`-separated, every segment a name (none zero-length, `.` or `..`). */
export const isInsidePath = (path: string): boolean =>
	!path.includes("\\") && path.split("/").every((s) => s !== "" && s !== "." && s !== "..")

/** The canonical text of a manifest, the one its reader accepts (readCanonical): its six members sorted, no whitespace. */
export const manifestText = (m: Manifest): string =>
	canonicalJson(
		jsonObject([
			["digest", m.digest],
			["entry", m.entry],
			["format", m.format],
			["source", m.source],
			["target", m.target],
			["version", jsonNumber(String(m.version))]
		])
	)

/**
 * Reads the manifest of `target` built from `source` from its text: exactly the canonical text of a manifest of this
 * format and version, filed under the source and the target it names, its entry a path inside the target's directory,
 * its digest a SHA-256.
 */
export const readManifest = (source: string, target: Target, text: string): ManifestRead => {
	const canonical = readCanonical(text)
	if (canonical.kind === "malformed") {
		return { kind: "malformed", detail: canonical.detail }
	}
	const parsed = canonical.value
	if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
		return { kind: "malformed", detail: "not an object" }
	}
	const digest: unknown = Reflect.get(parsed, "digest")
	const entry: unknown = Reflect.get(parsed, "entry")
	if (
		Reflect.get(parsed, "format") !== "grizzle.engine.manifest" ||
		Reflect.get(parsed, "version") !== 2
	) {
		return { kind: "malformed", detail: "not grizzle.engine.manifest version 2" }
	}
	if (Reflect.get(parsed, "source") !== source) {
		return { kind: "malformed", detail: `filed under the source ${source}, naming another source` }
	}
	if (Reflect.get(parsed, "target") !== target) {
		return { kind: "malformed", detail: `filed under ${target}, naming another target` }
	}
	if (typeof entry !== "string" || !isInsidePath(entry)) {
		return { kind: "malformed", detail: "its entry is no path inside the target's directory" }
	}
	if (!isDigest(digest)) {
		return { kind: "malformed", detail: "its digest is no lowercase hex SHA-256" }
	}
	const manifest: Manifest = {
		format: "grizzle.engine.manifest",
		version: 2,
		source,
		target,
		entry,
		digest
	}
	return manifestText(manifest) === text
		? { kind: "read", manifest }
		: { kind: "malformed", detail: "holds a member other than its six" }
}

/** One regular file of an artifact: its path inside the target's directory, whether it is executable, its bytes. */
export interface ArtifactFile {
	readonly path: string
	readonly executable: boolean
	readonly bytes: Uint8Array
}

const zero = Uint8Array.of(0)

/**
 * The digest a manifest states for its artifact: the lowercase hex SHA-256 of `grizzle.engine.manifest.v1`, the
 * target and the entry, each ended by a 0x00 byte, then every file but the manifest, ascending by the UTF-8 bytes of
 * its path: its path, its mode (`x` executable, `-` not), its length in bytes in decimal, each ended by 0x00, then its
 * bytes.
 */
export const artifactDigest = (
	target: Target,
	entry: string,
	files: ReadonlyArray<ArtifactFile>
): string => {
	const hash = createHash("sha256")
	const field = (text: string): void => {
		hash.update(Buffer.from(text, "utf8"))
		hash.update(zero)
	}
	field("grizzle.engine.manifest.v1")
	field(target)
	field(entry)
	const sorted = files.toSorted((a, b) =>
		Buffer.compare(Buffer.from(a.path, "utf8"), Buffer.from(b.path, "utf8"))
	)
	for (const f of sorted) {
		field(f.path)
		field(f.executable ? "x" : "-")
		field(`${f.bytes.byteLength}`)
		hash.update(f.bytes)
	}
	return hash.digest("hex")
}

/** One source file of the compiler: its path under compiler/ and its bytes. */
export interface SourceFile {
	readonly path: string
	readonly bytes: Uint8Array
}

/** Whether a path under compiler/ is an engine source: a package's manifest (`<package>/<name>.ipkg`) or under its src/. */
export const isEngineSource = (path: string): boolean => {
	const [pkg, second, ...rest] = path.split("/")
	return (
		pkg !== undefined &&
		second !== undefined &&
		((rest.length === 0 && second.endsWith(".ipkg")) || (second === "src" && rest.length > 0))
	)
}

/**
 * The digest of the compiler source an engine is built from: the lowercase hex SHA-256 of `grizzle.engine.source.v1`
 * ended by a 0x00 byte, then every source file ascending by the UTF-8 bytes of its path: its path and its length in
 * bytes in decimal, each ended by 0x00, then its bytes.
 */
export const sourceDigest = (files: ReadonlyArray<SourceFile>): string => {
	const hash = createHash("sha256")
	const field = (text: string): void => {
		hash.update(Buffer.from(text, "utf8"))
		hash.update(zero)
	}
	field("grizzle.engine.source.v1")
	const sorted = files.toSorted((a, b) =>
		Buffer.compare(Buffer.from(a.path, "utf8"), Buffer.from(b.path, "utf8"))
	)
	for (const f of sorted) {
		field(f.path)
		field(`${f.bytes.byteLength}`)
		hash.update(f.bytes)
	}
	return hash.digest("hex")
}
