/**
 * Gate one's QTI relations, restated from qti-pie's v1 source at 598685248110b9c650d1ca09f87918e78a5600a6
 * (packages/timeback/src/schema.ts:1593-1757 and its inclusion dependencies, 2936-2963) so that this project's written
 * description is exactly gate one's control input (control.desc, Codex's six-relation input) (its six relations, two enumerations and seven
 * constraints, named as the v1 import names them).
 */

import * as g from "@bjornpagen/grizzle-schema"

export const TimebackStored = g.schema("TimebackStored")

/** schema.ts:1593 what fetching an outside media address found. */
export const MediaVerdict = TimebackStored.unorderedEnumeration("MediaVerdict", ["absent", "file"])

/** schema.ts:1606 why an outside media address is definitively absent. */
export const MediaAbsentStatus = TimebackStored.unorderedEnumeration("MediaAbsentStatus", [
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
const anyWithin = (bytes: number) => g.str.matchingWithin(g.regex("^.*$", "su"), bytes)

/** schema.ts:1587 a media file's extension. */
const mediaExtension = g.str.matchingWithin(g.regex("^[a-z0-9]+$", "u"), 16)

/** schema.ts:1627 each outside media address by the SHA-256 of its bytes, and its one verdict. */
export const MediaAddress = TimebackStored.relation(
	"MediaAddress",
	{
		url: g.bytea.any,
		urlDigest: g.computed(g.sha256, (row) => g.compute("sha256", row.field("url"))),
		verdict: MediaVerdict.one
	},
	["urlDigest"]
)

/** schema.ts:1643 each address whose verdict is a file: the file's digest and extension. */
export const MediaUrl = TimebackStored.relation(
	"MediaUrl",
	{ extension: mediaExtension, mediaDigest: g.sha256, urlDigest: g.sha256 },
	["urlDigest"]
)

/** schema.ts:1657 each address whose verdict is an absence, and why. */
export const MediaAbsent = TimebackStored.relation(
	"MediaAbsent",
	{ status: MediaAbsentStatus.one, urlDigest: g.sha256 },
	["urlDigest"]
)

/** schema.ts:1698 each address that has a content name, `<host>/<40 hex digits>.<extension>`. */
export const MediaContentName = TimebackStored.relation(
	"MediaContentName",
	{
		contentName: g.str.matchingWithin(g.regex("^[^/]+/[0-9a-f]{40}\\.[a-z0-9]+$", "u"), 320),
		urlDigest: g.sha256
	},
	["urlDigest"]
)

/** schema.ts:1719 each stored media file by its digest, and its extension. */
export const MediaFile = TimebackStored.relation(
	"MediaFile",
	{ extension: mediaExtension, mediaDigest: g.sha256 },
	["mediaDigest"]
)

/** schema.ts:1745 each PCI module resolution file's paths, by the file's digest and the module's id. */
export const ModulePath = TimebackStored.relation(
	"ModulePath",
	{ configDigest: g.sha256, module: anyWithin(256), path: anyWithin(2048) },
	["configDigest", "module"]
)

/** schema.ts:2938 "Media address": a file's address is a file verdict's. */
export const TimebackStored_in_MediaUrl_108 = TimebackStored.inclusion(
	"TimebackStored_in_MediaUrl_108",
	"hidden",
	g.cols(MediaUrl, "urlDigest"),
	g.cols(MediaAddress, "urlDigest").where((a) => g.eq(a.verdict, g.text("file")))
)

/** schema.ts:2938 "Media address": a file verdict's address is a file's. */
export const TimebackStored_in_MediaAddress_109 = TimebackStored.inclusion(
	"TimebackStored_in_MediaAddress_109",
	"hidden",
	g.cols(MediaAddress, "urlDigest").where((a) => g.eq(a.verdict, g.text("file"))),
	g.cols(MediaUrl, "urlDigest")
)

/** schema.ts:2948 "Media content name": a content name is an address's. */
export const TimebackStored_in_MediaContentName_110 = TimebackStored.inclusion(
	"TimebackStored_in_MediaContentName_110",
	"hidden",
	g.cols(MediaContentName, "urlDigest"),
	g.cols(MediaAddress, "urlDigest")
)

/** schema.ts:2950 "Media content name": a name's addresses, by the candidate key. */
export const TimebackStored_key_MediaContentName_111 = TimebackStored.key(
	"TimebackStored_key_MediaContentName_111",
	"hidden",
	g.cols(MediaContentName, "contentName", "urlDigest")
)

/** schema.ts:2953 "Module path": a module resolution file is a stored media file. */
export const TimebackStored_in_ModulePath_112 = TimebackStored.inclusion(
	"TimebackStored_in_ModulePath_112",
	"hidden",
	g.cols(ModulePath, "configDigest"),
	g.cols(MediaFile, "mediaDigest")
)

/** schema.ts:2957 "Media absent": an absence's address is an absent verdict's. */
export const TimebackStored_in_MediaAbsent_113 = TimebackStored.inclusion(
	"TimebackStored_in_MediaAbsent_113",
	"hidden",
	g.cols(MediaAbsent, "urlDigest"),
	g.cols(MediaAddress, "urlDigest").where((a) => g.eq(a.verdict, g.text("absent")))
)

/** schema.ts:2957 "Media absent": an absent verdict's address is an absence's. */
export const TimebackStored_in_MediaAddress_114 = TimebackStored.inclusion(
	"TimebackStored_in_MediaAddress_114",
	"hidden",
	g.cols(MediaAddress, "urlDigest").where((a) => g.eq(a.verdict, g.text("absent"))),
	g.cols(MediaAbsent, "urlDigest")
)
