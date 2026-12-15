/**
 * Gate one's QTI relations, restated from qti-pie's v1 source at 598685248110b9c650d1ca09f87918e78a5600a6
 * (packages/timeback/src/schema.ts:1593-1757 and its inclusion dependencies, 2936-2963) so that this project's written
 * description is exactly gate one's control input (control.desc, Codex's six-relation input) (its six relations, two enumerations and seven
 * constraints, named as the v1 import names them).
 */

import * as g from "@bjornpagen/grizzle/schema"

/** schema.ts:1593 what fetching an outside media address found. */
const MediaVerdict = g.unorderedEnumeration("MediaVerdict", ["absent", "file"])

/** schema.ts:1606 why an outside media address is definitively absent. */
const MediaAbsentStatus = g.unorderedEnumeration("MediaAbsentStatus", [
	"dnsNotFound",
	"http400",
	"http404",
	"http410",
	"refusedOutside",
	"s3NoSuchKey",
	"unaddressable",
	"unreachable"
])

/** Any text of at most `bytes` bytes (v1's str.bytes). */
const anyWithin = (bytes: number) => g.str.matchingWithin(g.regexDotAll("^.*$"), bytes)

/** schema.ts:1587 a media file's extension. */
const mediaExtension = g.str.matchingWithin(g.regex("^[a-z0-9]+$"), 16)

/** schema.ts:1627 each outside media address by the SHA-256 of its bytes, and its one verdict. */
export const MediaAddress = g.relation(
	"MediaAddress",
	g.withComputed({ url: g.bytea.any, verdict: MediaVerdict.one }, (a) => ({
		urlDigest: g.computed(g.sha256, g.sha256Of(a.url))
	})),
	(a) => [a.urlDigest]
)

/** schema.ts:1643 each address whose verdict is a file: the file's digest and extension. */
export const MediaUrl = g.relation(
	"MediaUrl",
	{ extension: mediaExtension, mediaDigest: g.sha256, urlDigest: g.sha256 },
	(u) => [u.urlDigest]
)

/** schema.ts:1657 each address whose verdict is an absence, and why. */
export const MediaAbsent = g.relation(
	"MediaAbsent",
	{ status: MediaAbsentStatus.one, urlDigest: g.sha256 },
	(a) => [a.urlDigest]
)

/** schema.ts:1698 each address that has a content name, `<host>/<40 hex digits>.<extension>`. */
export const MediaContentName = g.relation(
	"MediaContentName",
	{
		contentName: g.str.matchingWithin(g.regex("^[^/]+/[0-9a-f]{40}\\.[a-z0-9]+$"), 320),
		urlDigest: g.sha256
	},
	(c) => [c.urlDigest]
)

/** schema.ts:1719 each stored media file by its digest, and its extension. */
export const MediaFile = g.relation(
	"MediaFile",
	{ extension: mediaExtension, mediaDigest: g.sha256 },
	(f) => [f.mediaDigest]
)

/** schema.ts:1745 each PCI module resolution file's paths, by the file's digest and the module's id. */
export const ModulePath = g.relation(
	"ModulePath",
	{ configDigest: g.sha256, module: anyWithin(256), path: anyWithin(2048) },
	(m) => [m.configDigest, m.module]
)

const files = g.select(MediaAddress, (a) => g.eq(a.verdict, MediaVerdict.value.file))
const absences = g.select(MediaAddress, (a) => g.eq(a.verdict, MediaVerdict.value.absent))

/** schema.ts:2938 "Media address": a file's address is a file verdict's. */
const cInMediaUrl108 = g.inclusion(
	"TimebackStored_in_MediaUrl_108",
	g.hidden,
	g.on(MediaUrl, (u) => [u.urlDigest]),
	g.on(files, (a) => [a.urlDigest])
)

/** schema.ts:2938 "Media address": a file verdict's address is a file's. */
const cInMediaAddress109 = g.inclusion(
	"TimebackStored_in_MediaAddress_109",
	g.hidden,
	g.on(files, (a) => [a.urlDigest]),
	g.on(MediaUrl, (u) => [u.urlDigest])
)

/** schema.ts:2948 "Media content name": a content name is an address's. */
const cInMediaContentName110 = g.inclusion(
	"TimebackStored_in_MediaContentName_110",
	g.hidden,
	g.on(MediaContentName, (c) => [c.urlDigest]),
	g.on(MediaAddress, (a) => [a.urlDigest])
)

/** schema.ts:2950 "Media content name": a name's addresses, by the candidate key. */
const cKeyMediaContentName111 = g.key(
	"TimebackStored_key_MediaContentName_111",
	g.hidden,
	g.on(MediaContentName, (c) => [c.contentName, c.urlDigest])
)

/** schema.ts:2953 "Module path": a module resolution file is a stored media file. */
const cInModulePath112 = g.inclusion(
	"TimebackStored_in_ModulePath_112",
	g.hidden,
	g.on(ModulePath, (m) => [m.configDigest]),
	g.on(MediaFile, (f) => [f.mediaDigest])
)

/** schema.ts:2957 "Media absent": an absence's address is an absent verdict's. */
const cInMediaAbsent113 = g.inclusion(
	"TimebackStored_in_MediaAbsent_113",
	g.hidden,
	g.on(MediaAbsent, (a) => [a.urlDigest]),
	g.on(absences, (a) => [a.urlDigest])
)

/** schema.ts:2957 "Media absent": an absent verdict's address is an absence's. */
const cInMediaAddress114 = g.inclusion(
	"TimebackStored_in_MediaAddress_114",
	g.hidden,
	g.on(absences, (a) => [a.urlDigest]),
	g.on(MediaAbsent, (a) => [a.urlDigest])
)

export const TimebackStored = g.schema(
	"TimebackStored",
	[MediaAddress, MediaUrl, MediaAbsent, MediaContentName, MediaFile, ModulePath],
	[
		cInMediaUrl108,
		cInMediaAddress109,
		cInMediaContentName110,
		cKeyMediaContentName111,
		cInModulePath112,
		cInMediaAbsent113,
		cInMediaAddress114
	]
)
