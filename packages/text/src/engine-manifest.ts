/**
 * The engine artifact's targets, manifest and digest: pure helpers shared by `@bjornpagen/grizzle-engine` and
 * `@bjornpagen/grizzle` without loading the prebuilt engine package.
 *
 * `targets/<target>/` holds the artifact and its manifest, `engine.json`, one canonical JSON text (Manifest). `entry` is
 * the executable: a native one, never a script, that locates its boot files and libraries beside itself through any
 * symbolic links pnpm puts before it, linked against no shared library but the platform's C library, signed on macOS
 * (ad hoc at least), mode 0755 in the published package; it runs on a stock system of its target with nothing
 * installed. The directory holds no symbolic link. The command line picks the target from the platform and
 * architecture Node reports (any other pair refused by name), reads the manifest, and runs the entry only after its
 * digest (artifactDigest) holds.
 */

import { canonicalJson, jsonNumber, jsonObject } from "#text/json.ts"
import { readCanonical } from "#text/protocol.ts"
import { sha256 } from "#text/sha256.ts"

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

/** A target's manifest: its executable's path inside the target's directory, the digest of the artifact, and the compiler source identity baked into the binary. */
export interface Manifest {
	readonly format: "grizzle.engine.manifest"
	readonly version: 2
	readonly target: Target
	readonly entry: string
	readonly digest: string
	readonly identity: string
}

export type ManifestRead =
	| { readonly kind: "read"; readonly manifest: Manifest }
	| { readonly kind: "olderVersion"; readonly version: number }
	| { readonly kind: "malformed"; readonly detail: string }

const isHexDigit = (code: number): boolean =>
	(code >= 0x30 && code <= 0x39) || (code >= 0x61 && code <= 0x66)

/** Whether `v` is a 64-character lowercase hexadecimal SHA-256 digest. */
export const isEngineDigest = (v: unknown): v is string => {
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
			["identity", m.identity],
			["target", m.target],
			["version", jsonNumber(String(m.version))]
		])
	)

/**
 * Reads the manifest of `target` from its text: exactly the canonical text of a manifest of this format and version,
 * filed under the target it names, its entry a path inside the target's directory, its digest and compiler identity
 * lowercase hex SHA-256 strings.
 */
export const readManifest = (target: Target, text: string): ManifestRead => {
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
	const identity: unknown = Reflect.get(parsed, "identity")
	const format: unknown = Reflect.get(parsed, "format")
	const version: unknown = Reflect.get(parsed, "version")
	if (format !== "grizzle.engine.manifest") {
		return { kind: "malformed", detail: "not grizzle.engine.manifest version 2" }
	}
	if (typeof version === "number" && Number.isInteger(version) && version >= 1 && version < 2) {
		return { kind: "olderVersion", version }
	}
	if (version !== 2) {
		return { kind: "malformed", detail: "not grizzle.engine.manifest version 2" }
	}
	if (Reflect.get(parsed, "target") !== target) {
		return { kind: "malformed", detail: `filed under ${target}, naming another target` }
	}
	if (typeof entry !== "string" || !isInsidePath(entry)) {
		return { kind: "malformed", detail: "its entry is no path inside the target's directory" }
	}
	if (!isEngineDigest(digest)) {
		return { kind: "malformed", detail: "its digest is no lowercase hex SHA-256" }
	}
	if (!isEngineDigest(identity)) {
		return { kind: "malformed", detail: "its identity is no lowercase hex SHA-256" }
	}
	const manifest: Manifest = {
		format: "grizzle.engine.manifest",
		version: 2,
		target,
		entry,
		digest,
		identity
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
const utf8Encoder = new TextEncoder()

/** Unsigned byte-order comparison of two byte arrays, matching UTF-8 byte order. */
const compareBytes = (a: Uint8Array, b: Uint8Array): number => {
	const n = Math.min(a.byteLength, b.byteLength)
	for (let i = 0; i < n; i++) {
		const diff = (a[i] ?? 0) - (b[i] ?? 0)
		if (diff !== 0) {
			return diff
		}
	}
	return a.byteLength - b.byteLength
}

/**
 * The digest a manifest states for its artifact: the lowercase hex SHA-256 of `grizzle.engine.manifest.v2`, the
 * target, the entry and the compiler source identity, each ended by a 0x00 byte, then every file but the manifest,
 * ascending by the UTF-8 bytes of its path: its path, its mode (`x` executable, `-` not), its length in bytes in
 * decimal, each ended by 0x00, then its bytes.
 */
export const artifactDigest = (
	target: Target,
	entry: string,
	identity: string,
	files: ReadonlyArray<ArtifactFile>
): string => {
	const chunks: Array<Uint8Array> = []
	let total = 0
	const push = (bytes: Uint8Array): void => {
		chunks.push(bytes)
		total += bytes.byteLength
	}
	const field = (text: string): void => {
		push(utf8Encoder.encode(text))
		push(zero)
	}
	field("grizzle.engine.manifest.v2")
	field(target)
	field(entry)
	field(identity)
	const sorted = files.toSorted((a, b) =>
		compareBytes(utf8Encoder.encode(a.path), utf8Encoder.encode(b.path))
	)
	for (const f of sorted) {
		field(f.path)
		field(f.executable ? "x" : "-")
		field(`${f.bytes.byteLength}`)
		push(f.bytes)
	}
	const message = new Uint8Array(total)
	let offset = 0
	for (const chunk of chunks) {
		message.set(chunk, offset)
		offset += chunk.byteLength
	}
	return sha256(message).toHex()
}
