/**
 * Gate one's QTI programs and logins over TimebackStored, restated from qti-pie's v1 logins at
 * 598685248110b9c650d1ca09f87918e78a5600a6 (packages/timeback/src/logins.ts): the loader's mediaVerdictsWrite (2090),
 * modulePathsOf (1256), mediaExtensionsOf, contentNameKeysOf, mediaAbsentOf and mediaUrlsOf for each login that serves them, and each v1 role (167: the loader,
 * reader and writer read every relation whole; the loader and writer write every relation whole), named as the v1
 * import names them, so this project's written description is exactly gate one's control input (control.desc, Codex's six-relation input).
 */

import * as g from "@bjornpagen/grizzle-schema"
import {
	MediaAbsent,
	MediaAddress,
	MediaContentName,
	MediaFile,
	MediaUrl,
	ModulePath,
	TimebackStored
} from "./TimebackStored.schema.ts"

export const TimebackLists = g.layer("TimebackLists", TimebackStored)

/** logins.ts:2090 the loader's statement of MEDIA-CRAWL's verdicts, every row the caller's. */
export const timeback_loader_app_loader_mediaVerdictsWrite = TimebackLists.updateProgram(
	"timeback_loader_app_loader_mediaVerdictsWrite",
	"call",
	(u) => [
		u.insert(MediaAbsent).fromInput("MediaAbsent"),
		u.insert(MediaAddress).fromInput("MediaAddress"),
		u.insert(MediaContentName).fromInput("MediaContentName"),
		u.insert(MediaFile).fromInput("MediaFile"),
		u.insert(MediaUrl).fromInput("MediaUrl"),
		u.insert(ModulePath).fromInput("ModulePath")
	],
	[]
)

/** logins.ts:1256 each module path stored under the given configuration digests. */
const modulePathsOf = (name: string) =>
	TimebackLists.query(name, (q) => {
		const d = q.atom(q.relationParam("digests", { configDigest: g.sha256 }))
		const m = q.atomOn(ModulePath, (f) => f.on("configDigest", d.configDigest))
		return { configDigest: d.configDigest, module: m.module, path: m.path }
	})

/** Each stored file's extension under the given file digests. */
const mediaExtensionsOf = (name: string) =>
	TimebackLists.query(name, (q) => {
		const d = q.atom(q.relationParam("digests", { mediaDigest: g.sha256 }))
		const f = q.atomOn(MediaFile, (file) => file.on("mediaDigest", d.mediaDigest))
		return { mediaDigest: d.mediaDigest, extension: f.extension }
	})

/** Each content name's address, its file and its URL, under the given names (send755, Codex 08:04). */
const contentNameKeysOf = (name: string) =>
	TimebackLists.query(name, (q) => {
		const n = q.atom(
			q.relationParam("names", {
				contentName: g.str.matchingWithin(g.regex("^[^/]+/[0-9a-f]{40}\\.[a-z0-9]+$", "u"), 320)
			})
		)
		const c = q.atomOn(MediaContentName, (f) => f.on("contentName", n.contentName))
		const u = q.atomOn(MediaUrl, (f) => f.on("urlDigest", c.urlDigest))
		const a = q.atomOn(MediaAddress, (f) => f.on("urlDigest", c.urlDigest))
		return {
			contentName: n.contentName,
			urlDigest: c.urlDigest,
			mediaDigest: u.mediaDigest,
			url: a.url
		}
	})

/** Each absent address's status under the given URL digests (send755). */
const mediaAbsentOf = (name: string) =>
	TimebackLists.query(name, (q) => {
		const d = q.atom(q.relationParam("urls", { urlDigest: g.sha256 }))
		const a = q.atomOn(MediaAbsent, (f) => f.on("urlDigest", d.urlDigest))
		return { urlDigest: d.urlDigest, status: a.status }
	})

/** Each resolved address's file and extension under the given URL digests (send755). */
const mediaUrlsOf = (name: string) =>
	TimebackLists.query(name, (q) => {
		const d = q.atom(q.relationParam("urls", { urlDigest: g.sha256 }))
		const u = q.atomOn(MediaUrl, (f) => f.on("urlDigest", d.urlDigest))
		return { urlDigest: d.urlDigest, extension: u.extension, mediaDigest: u.mediaDigest }
	})

export const timeback_reader_app_reader_contentNameKeysOf = contentNameKeysOf(
	"timeback_reader_app_reader_contentNameKeysOf"
)
export const timeback_writer_app_writer_contentNameKeysOf = contentNameKeysOf(
	"timeback_writer_app_writer_contentNameKeysOf"
)
export const timeback_loader_app_loader_mediaAbsentOf = mediaAbsentOf(
	"timeback_loader_app_loader_mediaAbsentOf"
)
export const timeback_reader_app_reader_mediaAbsentOf = mediaAbsentOf(
	"timeback_reader_app_reader_mediaAbsentOf"
)
export const timeback_writer_app_writer_mediaAbsentOf = mediaAbsentOf(
	"timeback_writer_app_writer_mediaAbsentOf"
)
export const timeback_loader_app_loader_mediaUrlsOf = mediaUrlsOf(
	"timeback_loader_app_loader_mediaUrlsOf"
)
export const timeback_reader_app_reader_mediaUrlsOf = mediaUrlsOf(
	"timeback_reader_app_reader_mediaUrlsOf"
)
export const timeback_writer_app_writer_mediaUrlsOf = mediaUrlsOf(
	"timeback_writer_app_writer_mediaUrlsOf"
)

export const timeback_reader_app_reader_modulePathsOf = modulePathsOf(
	"timeback_reader_app_reader_modulePathsOf"
)
export const timeback_writer_app_writer_modulePathsOf = modulePathsOf(
	"timeback_writer_app_writer_modulePathsOf"
)
export const timeback_loader_app_loader_mediaExtensionsOf = mediaExtensionsOf(
	"timeback_loader_app_loader_mediaExtensionsOf"
)
export const timeback_reader_app_reader_mediaExtensionsOf = mediaExtensionsOf(
	"timeback_reader_app_reader_mediaExtensionsOf"
)
export const timeback_writer_app_writer_mediaExtensionsOf = mediaExtensionsOf(
	"timeback_writer_app_writer_mediaExtensionsOf"
)

/** Every relation, read whole by each v1 role (g.wholeEntriesOf). */
const everyRelation = [
	MediaAbsent,
	MediaAddress,
	MediaContentName,
	MediaFile,
	MediaUrl,
	ModulePath
] as const

export const timeback_loader_app_loader = TimebackLists.principal(
	"timeback_loader_app_loader",
	[],
	[
		...everyRelation,
		timeback_loader_app_loader_mediaAbsentOf,
		timeback_loader_app_loader_mediaExtensionsOf,
		timeback_loader_app_loader_mediaUrlsOf
	],
	[timeback_loader_app_loader_mediaVerdictsWrite],
	[],
	[]
)
export const timeback_reader_app_reader = TimebackLists.principal(
	"timeback_reader_app_reader",
	[],
	[
		...everyRelation,
		timeback_reader_app_reader_contentNameKeysOf,
		timeback_reader_app_reader_mediaAbsentOf,
		timeback_reader_app_reader_mediaExtensionsOf,
		timeback_reader_app_reader_modulePathsOf,
		timeback_reader_app_reader_mediaUrlsOf
	],
	[],
	[],
	[]
)
export const timeback_writer_app_writer = TimebackLists.principal(
	"timeback_writer_app_writer",
	[],
	[
		...everyRelation,
		timeback_writer_app_writer_contentNameKeysOf,
		timeback_writer_app_writer_mediaAbsentOf,
		timeback_writer_app_writer_mediaExtensionsOf,
		timeback_writer_app_writer_modulePathsOf,
		timeback_writer_app_writer_mediaUrlsOf
	],
	[],
	[],
	[]
)

/** Every relation, by its whole heading, as each v1 role reads it (g.wholeEntriesOf). */
const wholeReads = (principal: typeof timeback_loader_app_loader) =>
	[
		TimebackLists.readPolicy(principal, MediaAbsent, ["status", "urlDigest"], g.allTuples),
		TimebackLists.readPolicy(principal, MediaAddress, ["url", "urlDigest", "verdict"], g.allTuples),
		TimebackLists.readPolicy(
			principal,
			MediaContentName,
			["contentName", "urlDigest"],
			g.allTuples
		),
		TimebackLists.readPolicy(principal, MediaFile, ["extension", "mediaDigest"], g.allTuples),
		TimebackLists.readPolicy(
			principal,
			MediaUrl,
			["extension", "mediaDigest", "urlDigest"],
			g.allTuples
		),
		TimebackLists.readPolicy(principal, ModulePath, ["configDigest", "module", "path"], g.allTuples)
	] as const

/** Every relation's inserts, as each writing v1 role writes it (g.wholeWritesOf). */
const wholeInserts = (principal: typeof timeback_loader_app_loader) =>
	[
		TimebackLists.insertPolicy(principal, MediaAbsent, g.allTuples),
		TimebackLists.insertPolicy(principal, MediaAddress, g.allTuples),
		TimebackLists.insertPolicy(principal, MediaContentName, g.allTuples),
		TimebackLists.insertPolicy(principal, MediaFile, g.allTuples),
		TimebackLists.insertPolicy(principal, MediaUrl, g.allTuples),
		TimebackLists.insertPolicy(principal, ModulePath, g.allTuples)
	] as const

export const loaderPolicies = [
	...wholeReads(timeback_loader_app_loader),
	...wholeInserts(timeback_loader_app_loader)
] as const
export const readerPolicies = wholeReads(timeback_reader_app_reader)
export const writerPolicies = [
	...wholeReads(timeback_writer_app_writer),
	...wholeInserts(timeback_writer_app_writer)
] as const

/** logins.ts:4435, 4133 and the writer's: each login, its connections and its SLA. */
export const timeback_loader_app = TimebackLists.loginRole(
	"timeback_loader_app",
	[timeback_loader_app_loader],
	16,
	48_319
)
export const timeback_writer_app = TimebackLists.loginRole(
	"timeback_writer_app",
	[timeback_writer_app_writer],
	24,
	44_326
)
export const timeback_reader_app = TimebackLists.loginRole(
	"timeback_reader_app",
	[timeback_reader_app_reader],
	48,
	16_929
)
