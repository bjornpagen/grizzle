/**
 * The QTI database as a consumer of grizzle v2: the program chosen to be QTI's first through the public entry, Timeback's
 * `modulePathsOf`, with the relation it reads (ModulePath), the relation ModulePath's inclusion lands on (MediaFile) and
 * the slice of the loader's write that inserts both, restated in v2's schema API from qti-pie 59868524
 * (packages/timeback/src/schema.ts and logins.ts). Each declaration names its source; the program and input names of
 * `loadModulePaths` and the access declarations are this fixture's, the minimum the two programs need. Requirement rows
 * QTI-034 and QTI-035 (packages/oracle/src/matrix/qti.ts).
 *
 * Left out, each a row of its own: MediaFile's and ModulePath's write-once lock group TimebackMedia (schema.ts:1710; v2
 * states no write-once lock group, QTI-012), so both are plain insert-only relations here, as v2's `relation` declares; and the loader's other
 * facts. v1's `str.bytes(n)` is a text of at most n bytes, any NFC text (v1 stated it with the pattern `^.*$`, flags su).
 */

import * as g from "@bjornpagen/grizzle-schema"
import { regex } from "arkregex"

export const TimebackStored = g.schema("TimebackStored")

/** schema.ts:1587 MediaExtension: a file's extension as stored, lower-case letters and digits, at most 16 bytes. */
export const MediaExtension = TimebackStored.refinement(
	"MediaExtension",
	g.str.matchingWithin(regex("^[a-z0-9]+$", "u"), 16)
)

/** schema.ts:1728 ModuleId: a PCI module's id as a module resolution file's `paths` names it. */
export const ModuleId = TimebackStored.refinement("ModuleId", g.str.bytes(256))

/** schema.ts:1734 ModulePathText: the path a module resolution file names a module at. */
export const ModulePathText = TimebackStored.refinement("ModulePathText", g.str.bytes(2048))

/** schema.ts:1721 MediaFile: each stored media file by the SHA-256 of its bytes, and its extension. */
export const MediaFile = TimebackStored.relation(
	g.noLockGroup,
	"MediaFile",
	{ extension: MediaExtension, mediaDigest: g.sha256 },
	["mediaDigest"]
)

/** schema.ts:1745 ModulePath: each PCI module resolution file's paths, by the file's digest and the module's id. */
export const ModulePath = TimebackStored.relation(
	g.noLockGroup,
	"ModulePath",
	{ configDigest: g.sha256, module: ModuleId, path: ModulePathText },
	["configDigest", "module"]
)

/** schema.ts:2953: a module resolution file is a stored media file (v1 named it TimebackStored_in_ModulePath_112). */
export const modulePathFile = TimebackStored.inclusion(
	"modulePathFile",
	"hidden",
	g.cols(ModulePath, "configDigest"),
	g.cols(MediaFile, "mediaDigest")
)

/**
 * logins.ts:1256 modulePathsOf: each module path stored under the given digests (`digests`, a set the caller sends);
 * a digest no ModulePath row holds has no row. That it reads one range of ModulePath's key a digest is the engine's to
 * prove (QTI-035).
 */
export const modulePathsOf = TimebackStored.query("modulePathsOf", (q) => {
	const d = q.atom(q.relationParam("digests", { configDigest: g.sha256 }))
	const m = q.atomOn(ModulePath, (f) => f.on("configDigest", d.configDigest))
	return { configDigest: d.configDigest, module: m.module, path: m.path }
})

/** logins.ts:2025 loadWrite, as it touches these two relations: the loader inserts media files and module paths. */
export const loadModulePaths = TimebackStored.updateProgram(
	"loadModulePaths",
	"call",
	(u) => [
		u.insert(MediaFile).fromInput("mediaFiles"),
		u.insert(ModulePath).fromInput("modulePaths")
	],
	[]
)

/** logins.ts:158, 167: the reader reads (its v1 role reads MediaFile too, for mediaExtensionsOf), the loader loads. */
export const Reader = TimebackStored.principal("reader", [], [modulePathsOf], [], [], [], [])
export const Loader = TimebackStored.principal("loader", [], [], [loadModulePaths], [], [], [])
export const readerReadsMediaFile = TimebackStored.readPolicy(
	Reader,
	MediaFile,
	["extension", "mediaDigest"],
	g.allTuples
)
export const readerReadsModulePath = TimebackStored.readPolicy(
	Reader,
	ModulePath,
	["configDigest", "module", "path"],
	g.allTuples
)
export const loaderInsertsMediaFile = TimebackStored.insertPolicy(Loader, MediaFile, g.allTuples)
export const loaderInsertsModulePath = TimebackStored.insertPolicy(Loader, ModulePath, g.allTuples)

/** logins.ts:4133 timeback_reader_app, 4435 timeback_loader_app: each login's roles, connections and SLA. */
export const TimebackReaderApp = TimebackStored.loginRole(
	"timeback_reader_app",
	[Reader],
	48,
	16_929
)
export const TimebackLoaderApp = TimebackStored.loginRole(
	"timeback_loader_app",
	[Loader],
	16,
	48_319
)
