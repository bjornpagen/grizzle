/**
 * Strict parser and raw-byte SHA-256 verifier for compiler-emitted `reports/<root>/build.json` (`grizzle.build` v1),
 * shared by `grizzle ready` (`ready.ts`) and `grizzle migrate` / `grizzle drain` (`apply.ts` `adminOf`) so every
 * generated module (`admin/<root>.ts` and every `.g.js`) matches the digest recorded in `build.json` and the exact
 * hashed bytes are served to Node on `import()`.
 *
 * Scope: `build.json` is not cryptographically signed or authenticated. `ready` closes stale outputs after an input
 * or compiler change, accidental edits to generated files, partial checkouts, and missing or orphaned artifacts.
 * `migrate` and `drain` close lone edits to `admin/<root>.ts` and missing or malformed build reports while accepting
 * a stale self-consistent `build.json` + `admin/<root>.ts` pair on purpose so schema changes can lead `generate`.
 * Coordinated edits to both an artifact and its `build.json` digest are caught by `grizzle check`, not here.
 */

import { type DocumentKind, readCanonical } from "@bjornpagen/grizzle-text/protocol"
import {
	Array as Arr,
	Effect,
	FileSystem,
	Path,
	Predicate,
	Record as Rec,
	String as Str
} from "effect"
import { isOwnedSegment } from "#cli/config.ts"
import { AdminUnloaded, type CliError, cliError } from "#cli/errors.ts"
import { contained, isHex32 } from "#cli/installations.ts"
import type { Project } from "#cli/project.ts"
import { sha256 } from "#cli/sha256.ts"

/** Report file name the compiler emits per installation (`reports/<root>/build.json`) recording its compiler identity, bundle digest, and output SHA-256 digests. */
export const buildReportName = "build.json"

/** One schema module pair recorded in `reports/<root>/build.json`. */
export interface BuildModuleDigest {
	readonly module: string
	readonly js: string
	readonly dts: string
}

/** One browser-safe HTTP client module recorded in `reports/<root>/build.json`. */
export interface BuildClientDigest {
	readonly login: string
	readonly sha256: string
}

/** One OpenAPI or MCP document recorded in `reports/<root>/build.json`. */
export interface BuildDocumentDigest {
	readonly kind: DocumentKind
	readonly name: string
	readonly sha256: string
}

/** Publication pins entry in `reports/<root>/build.json`: absent when the installation publishes nothing. */
export type BuildPublicationsDigest =
	| { readonly kind: "none" }
	| { readonly kind: "present"; readonly sha256: string }

/**
 * Compiler-emitted build report (`reports/<root>/build.json`, format `grizzle.build` v1): the compiler identity
 * (`engine`), bundle input digest (`bundle`), and exact SHA-256 of every file the compiler emitted for `root`.
 */
export interface BuildReport {
	readonly root: string
	readonly engine: string
	readonly bundle: string
	readonly admin: string
	readonly modules: ReadonlyArray<BuildModuleDigest>
	readonly clients: ReadonlyArray<BuildClientDigest>
	readonly documents: ReadonlyArray<BuildDocumentDigest>
	readonly publications: BuildPublicationsDigest
}

/** Result of parsing `reports/<root>/build.json`: validated `BuildReport` or exact refusal detail. */
export type BuildReportParse =
	| { readonly kind: "ok"; readonly report: BuildReport }
	| { readonly kind: "malformed"; readonly detail: string }

const isRecord = (v: unknown): v is Readonly<Record<string, unknown>> =>
	Predicate.isObject(v) && !Arr.isArray(v)

const hasExactKeys = (
	obj: Readonly<Record<string, unknown>>,
	expected: ReadonlyArray<string>
): boolean => {
	const keys = Rec.keys(obj)
	return keys.length === expected.length && Arr.every(expected, (k, i) => keys[i] === k)
}

const malformedReport = (detail: string): BuildReportParse => ({ kind: "malformed", detail })

const genericMalformed: BuildReportParse = malformedReport(
	"is no generated build report; run grizzle generate"
)

/** Computes lower-case hex SHA-256 over exact raw file bytes. */
export const sha256Bytes = (bytes: Uint8Array): string => sha256(bytes).toHex()

/**
 * Strictly parses a compiler-emitted `reports/<root>/build.json` (`grizzle.build` v1): enforces the single canonical
 * byte form (canonical JSON followed by one trailing `\n`), names unsupported `format` or `version` explicitly, checks
 * exact member sets at every level, matching `root`, and valid 64-hex SHA-256 digests for `engine`, `bundle`, and every
 * recorded output.
 */
export const parseBuildReport = (text: string, expectedRoot: string): BuildReportParse => {
	if (!Str.endsWith("\n")(text)) {
		return malformedReport(
			"is no generated build report (missing trailing newline); run grizzle generate"
		)
	}
	const body = Str.slice(0, -1)(text)
	const parsed = readCanonical(body)
	if (parsed.kind !== "read" || !isRecord(parsed.value)) {
		return genericMalformed
	}
	const v = parsed.value
	const fmt = v["format"]
	if (fmt !== "grizzle.build") {
		return malformedReport(
			`has unsupported build report format ${String(fmt)}, expected grizzle.build; run grizzle generate`
		)
	}
	const ver = v["version"]
	if (ver !== 1) {
		return malformedReport(
			`has unsupported build report version ${String(ver)}, expected 1; run grizzle generate`
		)
	}
	if (
		!hasExactKeys(v, [
			"admin",
			"bundle",
			"clients",
			"documents",
			"engine",
			"format",
			"modules",
			"publications",
			"root",
			"version"
		])
	) {
		return genericMalformed
	}
	const admin = v["admin"]
	const bundle = v["bundle"]
	const rawClients = v["clients"]
	const rawDocuments = v["documents"]
	const engine = v["engine"]
	const rawModules = v["modules"]
	const rawPublications = v["publications"]
	if (
		v["root"] !== expectedRoot ||
		!isHex32(admin) ||
		!isHex32(bundle) ||
		!isHex32(engine) ||
		!Arr.isArray(rawClients) ||
		!Arr.isArray(rawDocuments) ||
		!Arr.isArray(rawModules) ||
		!isRecord(rawPublications)
	) {
		return genericMalformed
	}
	const modules: Array<BuildModuleDigest> = []
	for (const entry of rawModules) {
		if (!isRecord(entry) || !hasExactKeys(entry, ["dts", "js", "module"])) {
			return genericMalformed
		}
		const mod = entry["module"]
		const js = entry["js"]
		const dts = entry["dts"]
		if (typeof mod !== "string" || !Str.endsWith(".ts")(mod) || !isHex32(js) || !isHex32(dts)) {
			return genericMalformed
		}
		modules.push({ module: mod, js, dts })
	}
	const clients: Array<BuildClientDigest> = []
	for (const entry of rawClients) {
		if (!isRecord(entry) || !hasExactKeys(entry, ["login", "sha256"])) {
			return genericMalformed
		}
		const login = entry["login"]
		const digest = entry["sha256"]
		if (typeof login !== "string" || !isOwnedSegment(login) || !isHex32(digest)) {
			return genericMalformed
		}
		clients.push({ login, sha256: digest })
	}
	const documents: Array<BuildDocumentDigest> = []
	for (const entry of rawDocuments) {
		if (!isRecord(entry) || !hasExactKeys(entry, ["kind", "name", "sha256"])) {
			return genericMalformed
		}
		const kind = entry["kind"]
		const name = entry["name"]
		const digest = entry["sha256"]
		if (
			(kind !== "mcp" && kind !== "openapi") ||
			typeof name !== "string" ||
			!isOwnedSegment(name) ||
			!isHex32(digest)
		) {
			return genericMalformed
		}
		documents.push({ kind, name, sha256: digest })
	}
	let publications: BuildPublicationsDigest
	if (rawPublications["kind"] === "none" && hasExactKeys(rawPublications, ["kind"])) {
		publications = { kind: "none" }
	} else if (
		rawPublications["kind"] === "present" &&
		hasExactKeys(rawPublications, ["kind", "sha256"]) &&
		isHex32(rawPublications["sha256"])
	) {
		publications = { kind: "present", sha256: rawPublications["sha256"] }
	} else {
		return genericMalformed
	}
	return {
		kind: "ok",
		report: {
			root: expectedRoot,
			engine,
			bundle,
			admin,
			modules,
			clients,
			documents,
			publications
		}
	}
}

/**
 * Reads `admin/<root>.ts` once under symlink confinement, verifies its raw-byte SHA-256 against
 * `reports/<root>/build.json` (`build.admin`), and returns those exact verified bytes for Node's `load` hook.
 * Closes missing/malformed build reports and lone edits to `admin/<root>.ts` with `AdminUnloaded` (`GZ0915`);
 * intentionally does not check `build.bundle` so a stale self-consistent pair still works while schema edits lead `generate`.
 */
export const verifyAdminBytesAgainstBuildReport = (
	project: Project,
	root: string
): Effect.Effect<Uint8Array, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const adminRel = `admin/${root}.ts`
		const reportRel = `reports/${root}/${buildReportName}`
		yield* contained(project, reportRel)
		const reportAbs = path.join(project.root, reportRel)
		const reportPresent = yield* fs
			.exists(reportAbs)
			.pipe(
				Effect.mapError((e) =>
					cliError(new AdminUnloaded({ at: reportRel, detail: `does not read: ${e.message}` }))
				)
			)
		if (!reportPresent) {
			return yield* cliError(
				new AdminUnloaded({ at: reportRel, detail: "does not exist; run grizzle generate" })
			)
		}
		const reportText = yield* fs
			.readFileString(reportAbs)
			.pipe(
				Effect.mapError((e) =>
					cliError(new AdminUnloaded({ at: reportRel, detail: `does not read: ${e.message}` }))
				)
			)
		const parsed = parseBuildReport(reportText, root)
		if (parsed.kind === "malformed") {
			return yield* cliError(new AdminUnloaded({ at: reportRel, detail: parsed.detail }))
		}
		yield* contained(project, adminRel)
		const adminAbs = path.join(project.root, adminRel)
		const adminPresent = yield* fs
			.exists(adminAbs)
			.pipe(
				Effect.mapError((e) =>
					cliError(new AdminUnloaded({ at: adminRel, detail: `does not read: ${e.message}` }))
				)
			)
		if (!adminPresent) {
			return yield* cliError(
				new AdminUnloaded({ at: adminRel, detail: "does not exist; run grizzle generate" })
			)
		}
		const adminBytes = yield* fs
			.readFile(adminAbs)
			.pipe(
				Effect.mapError((e) =>
					cliError(new AdminUnloaded({ at: adminRel, detail: `does not read: ${e.message}` }))
				)
			)
		if (sha256Bytes(adminBytes) !== parsed.report.admin) {
			return yield* cliError(
				new AdminUnloaded({
					at: adminRel,
					detail: "admin module differs from what grizzle generate wrote; run grizzle generate"
				})
			)
		}
		return adminBytes
	})
