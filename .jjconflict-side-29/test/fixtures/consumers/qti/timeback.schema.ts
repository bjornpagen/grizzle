/**
 * QTI stores a media file once and gives each configuration file its module paths. The reader asks
 * for extensions by file digest and for paths by configuration digest. Both queries call their
 * relation parameter `digests`, with a different heading in each program.
 *
 * The loader inserts the two base relations together. This slice omits the other media facts and
 * the write-once lock group. Both relations are insert-only.
 */

import * as g from "@bjornpagen/grizzle-schema"

export const TimebackStored = g.schema("TimebackStored")

/** schema.ts:1587 MediaExtension: a file's extension as stored, lower-case letters and digits, at most 16 bytes. */
export const MediaExtension = TimebackStored.refinement(
	"MediaExtension",
	g.str.matchingWithin(g.regex("^[a-z0-9]+$", "u"), 16)
)

/** schema.ts:1728 ModuleId: a PCI module's id as a module resolution file's `paths` names it. */
export const ModuleId = TimebackStored.refinement("ModuleId", g.str.bytes(256))

/** schema.ts:1734 ModulePathText: the path a module resolution file names a module at. */
export const ModulePathText = TimebackStored.refinement("ModulePathText", g.str.bytes(2048))

/** schema.ts:1721 MediaFile: each stored media file by the SHA-256 of its bytes, and its extension. */
export const MediaFile = TimebackStored.relation(
	"MediaFile",
	{ extension: MediaExtension, mediaDigest: g.sha256 },
	["mediaDigest"]
)

/** schema.ts:1745 ModulePath: each PCI module resolution file's paths, by the file's digest and the module's id. */
export const ModulePath = TimebackStored.relation(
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

/** A digest with no stored file yields no row. The file's whole key determines its extension. */
export const mediaExtensionsOf = TimebackStored.query("mediaExtensionsOf", (q) => {
	const d = q.atom(q.relationParam("digests", { mediaDigest: g.sha256 }))
	const f = q.atomOn(MediaFile, (file) => file.on("mediaDigest", d.mediaDigest))
	return { mediaDigest: d.mediaDigest, extension: f.extension }
})

/** The loader's mediaVerdictsWrite restricted to files and their module paths. */
export const loadModulePaths = TimebackStored.updateProgram(
	"loadModulePaths",
	"call",
	(u) => [
		u.insert(MediaFile).fromInput("mediaFiles"),
		u.insert(ModulePath).fromInput("modulePaths")
	],
	[]
)

/** The reader executes both lookups. Only the loader writes the two relations. */
export const Reader = TimebackStored.principal(
	"reader",
	[],
	[modulePathsOf, mediaExtensionsOf],
	[],
	[],
	[]
)
export const Loader = TimebackStored.principal("loader", [], [], [loadModulePaths], [], [])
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
