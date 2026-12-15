/**
 * The prebuilt engine, `grizzle-compile`, as this package ships it. One package holds every target, so a lockfile
 * written on one platform installs the engine for every other with no optional dependency, and the lockfile's integrity
 * of this package is in every Turbo key of a consumer (in grizzle's own repository the key holds `compiler/**`). It is a
 * build-time dependency of `@bjornpagen/grizzle` at the same version; nothing the runtime or the edge imports reaches it.
 *
 * `targets/<target>/` holds the artifact and its manifest, `engine.json`, one canonical JSON text (Manifest). `entry` is
 * the executable: a native one, never a script, that locates its boot files and libraries beside itself through any
 * symbolic links pnpm puts before it, linked against no shared library but the platform's C library, signed on macOS
 * (ad hoc at least), mode 0755 in the published package; it runs on a stock system of its target with nothing
 * installed. The directory holds no symbolic link. The command line picks the target from the platform and
 * architecture Node reports (any other pair refused by name), reads the manifest, and runs the entry only after its
 * digest (artifactDigest) holds. This module names the targets, picks one, reads a manifest and computes the digest.
 */

import { createHash } from "node:crypto"
import { join } from "node:path"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import { canonicalJson, jsonNumber, jsonObject } from "@bjornpagen/grizzle-text/json"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import { canonicalJson, jsonNumber, jsonObject } from "@bjornpagen/grizzle-text/json"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { canonicalJson, jsonNumber, jsonObject } from "@bjornpagen/grizzle-text/json"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { canonicalJson, jsonNumber, jsonObject } from "@bjornpagen/grizzle-text/json"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

/** The directory of a target's artifact. */
export const targetDirectory = (target: Target): string =>
	join(import.meta.dirname, "..", "targets", target)

/** A target's manifest: its executable's path inside the target's directory and the digest of the artifact. */
export interface Manifest {
	readonly format: "grizzle.engine.manifest"
	readonly version: 1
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** The canonical text of a manifest: its five members sorted, no whitespace. */
export const manifestText = (m: Manifest): string =>
	JSON.stringify({
		digest: m.digest,
		entry: m.entry,
		format: m.format,
		target: m.target,
		version: m.version
	})
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** The canonical text of a manifest, the one its reader accepts (readCanonical): its five members sorted, no whitespace. */
export const manifestText = (m: Manifest): string =>
	canonicalJson(
		jsonObject([
			["digest", m.digest],
			["entry", m.entry],
			["format", m.format],
			["target", m.target],
			["version", jsonNumber(String(m.version))]
		])
	)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/**
 * Reads the manifest of `target` from its text: exactly the canonical text of a manifest of this format and version,
 * filed under the target it names, its entry a path inside the target's directory, its digest a SHA-256.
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
	if (
		Reflect.get(parsed, "format") !== "grizzle.engine.manifest" ||
		Reflect.get(parsed, "version") !== 1
	) {
		return { kind: "malformed", detail: "not grizzle.engine.manifest version 1" }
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
		version: 1,
		target,
		entry,
		digest
	}
	return manifestText(manifest) === text
		? { kind: "read", manifest }
		: { kind: "malformed", detail: "holds a member other than its five" }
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
