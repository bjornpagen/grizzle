/**
 * QTI stores a media file once and gives each configuration file its module paths. The reader asks
 * for extensions by file digest and for paths by configuration digest. Both queries call their
 * relation parameter `digests`, with a different heading in each program.
 *
 * The loader inserts the two base relations together. This slice omits the other media facts and
 * the write-once lock group. Both relations are insert-only.
 */

import * as g from "@bjornpagen/grizzle/schema"

/** schema.ts:1587 MediaExtension: a file's extension as stored, lower-case letters and digits, at most 16 bytes. */
const MediaExtension = g.refinement(
	"MediaExtension",
	g.str.matchingWithin(g.regex("^[a-z0-9]+$"), 16)
)

/** schema.ts:1728 ModuleId: a PCI module's id as a module resolution file's `paths` names it. */
const ModuleId = g.refinement("ModuleId", g.str.bytes(256))

/** schema.ts:1734 ModulePathText: the path a module resolution file names a module at. */
const ModulePathText = g.refinement("ModulePathText", g.str.bytes(2048))

/** schema.ts:1721 MediaFile: each stored media file by the SHA-256 of its bytes, and its extension. */
const MediaFile = g.relation(
	"MediaFile",
	{ extension: MediaExtension, mediaDigest: g.sha256 },
	(f) => [f.mediaDigest]
)

/** schema.ts:1745 ModulePath: each PCI module resolution file's paths, by the file's digest and the module's id. */
const ModulePath = g.relation(
	"ModulePath",
	{ configDigest: g.sha256, module: ModuleId, path: ModulePathText },
	(m) => [m.configDigest, m.module]
)

/** schema.ts:2953: a module resolution file is a stored media file (v1 named it TimebackStored_in_ModulePath_112). */
const modulePathFile = g.inclusion(
	"modulePathFile",
	g.hidden,
	g.on(ModulePath, (m) => [m.configDigest]),
	g.on(MediaFile, (f) => [f.mediaDigest])
)

export const TimebackStored = g.schema("TimebackStored", [MediaFile, ModulePath], [modulePathFile])

/**
 * logins.ts:1256 modulePathsOf: each module path stored under the given digests (`digests`, a set the caller sends);
 * a digest no ModulePath row holds has no row. That it reads one range of ModulePath's key a digest is the engine's to
 * prove (QTI-035).
 */
export const modulePathsOf = g
	.query("modulePathsOf", TimebackStored)
	.params({ digests: g.relationParam({ configDigest: g.sha256 }) })
	.rule((r, p) => {
		const { d, m } = r.vars({ d: p.digests, m: ModulePath })
		return r
			.atom(p.digests, { configDigest: d.configDigest })
			.atom(ModulePath, { configDigest: d.configDigest, module: m.module, path: m.path })
			.project({ configDigest: d.configDigest, module: m.module, path: m.path })
	})

/** A digest with no stored file yields no row. The file's whole key determines its extension. */
export const mediaExtensionsOf = g
	.query("mediaExtensionsOf", TimebackStored)
	.params({ digests: g.relationParam({ mediaDigest: g.sha256 }) })
	.rule((r, p) => {
		const { d, f } = r.vars({ d: p.digests, f: MediaFile })
		return r
			.atom(p.digests, { mediaDigest: d.mediaDigest })
			.atom(MediaFile, { mediaDigest: d.mediaDigest, extension: f.extension })
			.project({ mediaDigest: d.mediaDigest, extension: f.extension })
	})

/** The loader's mediaVerdictsWrite restricted to files and their module paths. */
export const loadModulePaths = g.updateProgram(
	"loadModulePaths",
	TimebackStored,
	g.call,
	g
		.transition(TimebackStored)
		.params({ mediaFiles: g.tuplesOf(MediaFile), modulePaths: g.tuplesOf(ModulePath) })
		.changes((u, p) => [u.insert(MediaFile, p.mediaFiles), u.insert(ModulePath, p.modulePaths)]),
	[],
	[],
	() => []
)

/** The reader executes both lookups. Only the loader writes the two relations. */
export const reader = g.principal(
	"reader",
	TimebackStored,
	[],
	[modulePathsOf, mediaExtensionsOf],
	[],
	[],
	[]
)
export const loader = g.principal("loader", TimebackStored, [], [], [loadModulePaths], [], [])
export const policies = [
	g.readPolicy(reader, MediaFile, (f) => [f.extension, f.mediaDigest], g.allTuples),
	g.readPolicy(reader, ModulePath, (m) => [m.configDigest, m.module, m.path], g.allTuples),
	g.insertPolicy(loader, MediaFile, g.allTuples),
	g.insertPolicy(loader, ModulePath, g.allTuples)
]

/** logins.ts:4133 timeback_reader_app, 4435 timeback_loader_app: each login's roles, connections and SLA. */
export const timeback_reader_app = g.loginRole(
	"timeback_reader_app",
	TimebackStored,
	[reader],
	48,
	16_929
)
export const timeback_loader_app = g.loginRole(
	"timeback_loader_app",
	TimebackStored,
	[loader],
	16,
	48_319
)
