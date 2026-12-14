/**
 * Gate one's QTI programs and logins over TimebackStored, restated from qti-pie's v1 logins at
 * 598685248110b9c650d1ca09f87918e78a5600a6 (packages/timeback/src/logins.ts): the loader's mediaVerdictsWrite (2090),
 * and modulePathsOf (1256), mediaExtensionsOf, contentNameKeysOf, mediaAbsentOf and mediaUrlsOf, each declared once
 * and read by every principal whose v1 login serves it (Codex's F2: one member per read, its roles from its readers),
 * and each v1 role (167: the loader, reader and writer read every relation whole; the loader and writer write every
 * relation whole), so this project's written description is exactly gate one's control input (control.desc).
 */

import * as g from "@bjornpagen/grizzle/schema"
import {
	MediaAbsent,
	MediaAddress,
	MediaContentName,
	MediaFile,
	MediaUrl,
	ModulePath,
	TimebackStored
} from "./TimebackStored.schema.ts"

export const TimebackLists = g.layer("TimebackLists", [TimebackStored], [], [])

/** logins.ts:2090 the loader's statement of MEDIA-CRAWL's verdicts, every row the caller's. */
export const mediaVerdictsWrite = g.updateProgram(
	"mediaVerdictsWrite",
	TimebackLists,
	g.call,
	g
		.transition(TimebackLists)
		.params({
			MediaAbsent: g.tuplesOf(MediaAbsent),
			MediaAddress: g.tuplesOf(MediaAddress),
			MediaContentName: g.tuplesOf(MediaContentName),
			MediaFile: g.tuplesOf(MediaFile),
			MediaUrl: g.tuplesOf(MediaUrl),
			ModulePath: g.tuplesOf(ModulePath)
		})
		.changes((u, p) => [
			u.insert(MediaAbsent, p.MediaAbsent),
			u.insert(MediaAddress, p.MediaAddress),
			u.insert(MediaContentName, p.MediaContentName),
			u.insert(MediaFile, p.MediaFile),
			u.insert(MediaUrl, p.MediaUrl),
			u.insert(ModulePath, p.ModulePath)
		]),
	[],
	[],
	() => []
)

/** logins.ts:1256 each module path stored under the given configuration digests. */
export const modulePathsOf = g
	.query("modulePathsOf", TimebackLists)
	.params({ digests: g.relationParam({ configDigest: g.sha256 }) })
	.rule((r, p) => {
		const { d, m } = r.vars({ d: p.digests, m: ModulePath })
		return r
			.atom(p.digests, { configDigest: d.configDigest })
			.atom(ModulePath, { configDigest: d.configDigest, module: m.module, path: m.path })
			.project({ configDigest: d.configDigest, module: m.module, path: m.path })
	})

/** Each stored file's extension under the given file digests. */
export const mediaExtensionsOf = g
	.query("mediaExtensionsOf", TimebackLists)
	.params({ digests: g.relationParam({ mediaDigest: g.sha256 }) })
	.rule((r, p) => {
		const { d, f } = r.vars({ d: p.digests, f: MediaFile })
		return r
			.atom(p.digests, { mediaDigest: d.mediaDigest })
			.atom(MediaFile, { mediaDigest: d.mediaDigest, extension: f.extension })
			.project({ mediaDigest: d.mediaDigest, extension: f.extension })
	})

/** Each content name's address, its file and its URL, under the given names (send755, Codex 08:04). */
export const contentNameKeysOf = g
	.query("contentNameKeysOf", TimebackLists)
	.params({
		names: g.relationParam({
			contentName: g.str.matchingWithin(g.regex("^[^/]+/[0-9a-f]{40}\\.[a-z0-9]+$"), 320)
		})
	})
	.rule((r, p) => {
		const { n, c, u, a } = r.vars({ n: p.names, c: MediaContentName, u: MediaUrl, a: MediaAddress })
		return r
			.atom(p.names, { contentName: n.contentName })
			.atom(MediaContentName, { contentName: n.contentName, urlDigest: c.urlDigest })
			.atom(MediaUrl, { urlDigest: c.urlDigest, mediaDigest: u.mediaDigest })
			.atom(MediaAddress, { urlDigest: c.urlDigest, url: a.url })
			.project({
				contentName: n.contentName,
				urlDigest: c.urlDigest,
				mediaDigest: u.mediaDigest,
				url: a.url
			})
	})

/** Each absent address's status under the given URL digests (send755). */
export const mediaAbsentOf = g
	.query("mediaAbsentOf", TimebackLists)
	.params({ urls: g.relationParam({ urlDigest: g.sha256 }) })
	.rule((r, p) => {
		const { d, a } = r.vars({ d: p.urls, a: MediaAbsent })
		return r
			.atom(p.urls, { urlDigest: d.urlDigest })
			.atom(MediaAbsent, { urlDigest: d.urlDigest, status: a.status })
			.project({ urlDigest: d.urlDigest, status: a.status })
	})

/** Each resolved address's file and extension under the given URL digests (send755). */
export const mediaUrlsOf = g
	.query("mediaUrlsOf", TimebackLists)
	.params({ urls: g.relationParam({ urlDigest: g.sha256 }) })
	.rule((r, p) => {
		const { d, u } = r.vars({ d: p.urls, u: MediaUrl })
		return r
			.atom(p.urls, { urlDigest: d.urlDigest })
			.atom(MediaUrl, {
				urlDigest: d.urlDigest,
				extension: u.extension,
				mediaDigest: u.mediaDigest
			})
			.project({ urlDigest: d.urlDigest, extension: u.extension, mediaDigest: u.mediaDigest })
	})

/** Every relation, read whole by each v1 role (g.wholeEntriesOf). */
const everyRelation = [
	MediaAbsent,
	MediaAddress,
	MediaContentName,
	MediaFile,
	MediaUrl,
	ModulePath
] as const

export const timeback_loader_app_loader = g.principal(
	"timeback_loader_app_loader",
	TimebackLists,
	[],
	[...everyRelation, mediaAbsentOf, mediaExtensionsOf, mediaUrlsOf],
	[mediaVerdictsWrite],
	[],
	[]
)
export const timeback_reader_app_reader = g.principal(
	"timeback_reader_app_reader",
	TimebackLists,
	[],
	[
		...everyRelation,
		contentNameKeysOf,
		mediaAbsentOf,
		mediaExtensionsOf,
		modulePathsOf,
		mediaUrlsOf
	],
	[],
	[],
	[]
)
export const timeback_writer_app_writer = g.principal(
	"timeback_writer_app_writer",
	TimebackLists,
	[],
	[
		...everyRelation,
		contentNameKeysOf,
		mediaAbsentOf,
		mediaExtensionsOf,
		modulePathsOf,
		mediaUrlsOf
	],
	[],
	[],
	[]
)

/** Every relation, by its whole heading, as each v1 role reads it (g.wholeEntriesOf). */
const wholeReads = (principal: g.Principal) =>
	[
		g.readPolicy(principal, MediaAbsent, (a) => [a.status, a.urlDigest], g.allTuples),
		g.readPolicy(principal, MediaAddress, (a) => [a.url, a.urlDigest, a.verdict], g.allTuples),
		g.readPolicy(principal, MediaContentName, (c) => [c.contentName, c.urlDigest], g.allTuples),
		g.readPolicy(principal, MediaFile, (f) => [f.extension, f.mediaDigest], g.allTuples),
		g.readPolicy(
			principal,
			MediaUrl,
			(u) => [u.extension, u.mediaDigest, u.urlDigest],
			g.allTuples
		),
		g.readPolicy(principal, ModulePath, (m) => [m.configDigest, m.module, m.path], g.allTuples)
	] as const

/** Every relation's inserts, as each writing v1 role writes it (g.wholeWritesOf). */
const wholeInserts = (principal: g.Principal) =>
	[
		g.insertPolicy(principal, MediaAbsent, g.allTuples),
		g.insertPolicy(principal, MediaAddress, g.allTuples),
		g.insertPolicy(principal, MediaContentName, g.allTuples),
		g.insertPolicy(principal, MediaFile, g.allTuples),
		g.insertPolicy(principal, MediaUrl, g.allTuples),
		g.insertPolicy(principal, ModulePath, g.allTuples)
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
export const timeback_loader_app = g.loginRole(
	"timeback_loader_app",
	TimebackLists,
	[timeback_loader_app_loader],
	16,
	48_319
)
export const timeback_writer_app = g.loginRole(
	"timeback_writer_app",
	TimebackLists,
	[timeback_writer_app_writer],
	24,
	44_326
)
export const timeback_reader_app = g.loginRole(
	"timeback_reader_app",
	TimebackLists,
	[timeback_reader_app_reader],
	48,
	16_929
)
