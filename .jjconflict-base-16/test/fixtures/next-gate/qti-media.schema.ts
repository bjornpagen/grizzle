/**
 * Gate one's QTI write, restated from qti-pie's v1 source at 598685248110b9c650d1ca09f87918e78a5600a6: the loader's
 * `mediaVerdictsWrite` (packages/timeback/src/logins.ts:2090) and every relation, enumeration and containment it
 * writes or is held by (packages/timeback/src/schema.ts:1593-1757, 2936-2963). It imports the QTI slice
 * (test/fixtures/consumers/qti/timeback.schema.ts: MediaExtension, MediaFile, ModulePath, modulePathFile and the two
 * reads, modulePathsOf and mediaExtensionsOf) unchanged and declares only what the slice omits. A proposal to fold into
 * that slice, for Bjorn.
 *
 * Where the public API cannot state v1's form, the nearest statement stands and its comment says so; every refusal the
 * checker answers is a gate finding.
 */

import * as g from "@bjornpagen/grizzle-schema"
import {
	Loader,
	MediaExtension,
	MediaFile,
	ModulePath,
	TimebackStored
} from "../consumers/qti/timeback.schema.ts"

/** schema.ts:1593 MediaVerdict: what fetching an outside media address found, a file or a definitive absence. */
export const MediaVerdict = TimebackStored.unorderedEnumeration("MediaVerdict", ["absent", "file"])

/** schema.ts:1606 MediaAbsentStatus: why an outside media address is definitively absent. */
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

/**
 * schema.ts:1627 MediaAddress: each outside media address the store has a verdict on, by the SHA-256 of its bytes
 * (`urlDigest`, v1's generated sha256 of `url`, the schema's own explicit digest), the address as documents write it,
 * and its one verdict.
 */
export const MediaAddress = TimebackStored.relation(
	"MediaAddress",
	{
		url: g.bytea.any,
		verdict: MediaVerdict.one,
		urlDigest: g.computed(g.sha256, (row) => g.compute("sha256", row.field("url")))
	},
	["urlDigest"]
)

/** schema.ts:1643 MediaUrl: each address whose verdict is a file, by its digest: the file's digest and extension. */
export const MediaUrl = TimebackStored.relation(
	"MediaUrl",
	{ extension: MediaExtension, mediaDigest: g.sha256, urlDigest: g.sha256 },
	["urlDigest"]
)

/** schema.ts:1657 MediaAbsent: each address whose verdict is an absence, by its digest, and why. */
export const MediaAbsent = TimebackStored.relation(
	"MediaAbsent",
	{ status: MediaAbsentStatus.one, urlDigest: g.sha256 },
	["urlDigest"]
)

/** schema.ts:1688 MediaContentNameText: `<host>/<40 hex digits>.<extension>`, at most 320 bytes. */
export const MediaContentNameText = TimebackStored.refinement(
	"MediaContentNameText",
	g.str.matchingWithin(g.regex("^[^/]+/[0-9a-f]{40}\\.[a-z0-9]+$", "u"), 320)
)

/** schema.ts:1698 MediaContentName: each address that has a content name, by its digest, and the name. */
export const MediaContentName = TimebackStored.relation(
	"MediaContentName",
	{ contentName: MediaContentNameText, urlDigest: g.sha256 },
	["urlDigest"]
)

/**
 * schema.ts:2936 "Media address": MediaUrl mirrors the addresses whose verdict is a file. v1 states it over a
 * selection of MediaAddress (verdict = file); the public API's inclusion takes plain columns, so this states the two
 * containments over the unselected digest, and the verdict's half is a gate finding.
 */
export const mediaUrlAddress = TimebackStored.inclusion(
	"mediaUrlAddress",
	"hidden",
	g.cols(MediaUrl, "urlDigest"),
	g.cols(MediaAddress, "urlDigest")
)

/** schema.ts:2955 "Media absent": MediaAbsent mirrors the addresses whose verdict is an absence (as above). */
export const mediaAbsentAddress = TimebackStored.inclusion(
	"mediaAbsentAddress",
	"hidden",
	g.cols(MediaAbsent, "urlDigest"),
	g.cols(MediaAddress, "urlDigest")
)

/** schema.ts:2946 "Media content name": a content name is an address's. */
export const mediaContentNameAddress = TimebackStored.inclusion(
	"mediaContentNameAddress",
	"hidden",
	g.cols(MediaContentName, "urlDigest"),
	g.cols(MediaAddress, "urlDigest")
)

/** schema.ts:2950 "Media content name": a name's addresses, by the candidate key (contentName, urlDigest). */
export const mediaContentNameKey = TimebackStored.key(
	"mediaContentNameKey",
	"hidden",
	g.cols(MediaContentName, "contentName", "urlDigest")
)

/**
 * logins.ts:2090 mediaVerdictsWrite: the loader's statement of MEDIA-CRAWL's verdicts, before any document: each
 * address with its one verdict, its content name where it has one, each module resolution file's paths, and each
 * configuration's MediaFile, every row from the caller's relation parameters.
 */
export const mediaVerdictsWrite = TimebackStored.updateProgram(
	"mediaVerdictsWrite",
	"call",
	(u) => [
		u.insert(MediaAbsent).fromInput("MediaAbsent"),
		u.insert(MediaAddress).fromInput("MediaAddress"),
		u.insert(MediaContentName).fromInput("MediaContentName"),
		u.insert(MediaUrl).fromInput("MediaUrl"),
		u.insert(ModulePath).fromInput("ModulePath"),
		u.insert(MediaFile).fromInput("MediaFile")
	],
	[]
)

/**
 * logins.ts:167 the loader role (`g.role(TimebackLists, "loader", g.wholeEntriesOf(TimebackLists), { contexts: [],
 * scope: {}, writes: g.wholeWritesOf(TimebackLists) })`), whose login (logins.ts:4435) serves mediaVerdictsWrite: it
 * reads every relation whole and writes every relation whole, so each relation it writes here has its whole read and
 * its insert. The slice's own `loader` principal and its login are the slice's, unchanged, so this principal stands
 * beside them.
 */
export const VerdictLoader = TimebackStored.principal("verdictLoader", [], [], [mediaVerdictsWrite], [], [])
export const verdictLoaderReadsMediaAddress = TimebackStored.readPolicy(
	VerdictLoader,
	MediaAddress,
	["url", "urlDigest", "verdict"],
	g.allTuples
)
export const verdictLoaderReadsMediaUrl = TimebackStored.readPolicy(
	VerdictLoader,
	MediaUrl,
	["extension", "mediaDigest", "urlDigest"],
	g.allTuples
)
export const verdictLoaderReadsMediaAbsent = TimebackStored.readPolicy(
	VerdictLoader,
	MediaAbsent,
	["status", "urlDigest"],
	g.allTuples
)
export const verdictLoaderReadsMediaContentName = TimebackStored.readPolicy(
	VerdictLoader,
	MediaContentName,
	["contentName", "urlDigest"],
	g.allTuples
)
export const verdictLoaderReadsMediaFile = TimebackStored.readPolicy(
	VerdictLoader,
	MediaFile,
	["extension", "mediaDigest"],
	g.allTuples
)
export const verdictLoaderReadsModulePath = TimebackStored.readPolicy(
	VerdictLoader,
	ModulePath,
	["configDigest", "module", "path"],
	g.allTuples
)
export const verdictLoaderInsertsMediaAddress = TimebackStored.insertPolicy(VerdictLoader, MediaAddress, g.allTuples)
export const verdictLoaderInsertsMediaUrl = TimebackStored.insertPolicy(VerdictLoader, MediaUrl, g.allTuples)
export const verdictLoaderInsertsMediaAbsent = TimebackStored.insertPolicy(VerdictLoader, MediaAbsent, g.allTuples)
export const verdictLoaderInsertsMediaContentName = TimebackStored.insertPolicy(
	VerdictLoader,
	MediaContentName,
	g.allTuples
)
export const verdictLoaderInsertsMediaFile = TimebackStored.insertPolicy(VerdictLoader, MediaFile, g.allTuples)
export const verdictLoaderInsertsModulePath = TimebackStored.insertPolicy(VerdictLoader, ModulePath, g.allTuples)

/** The verdict loader's login (v1's timeback_loader_app serves mediaVerdictsWrite; the slice's login stays its own). */
export const TimebackVerdictLoaderApp = TimebackStored.loginRole(
	"timeback_verdict_loader_app",
	[VerdictLoader],
	16,
	48_319
)

/**
 * The fold-in of v1's Loader reads into the slice's own `loader` (logins.ts:167: `g.wholeEntriesOf(TimebackLists)`, every
 * relation read whole): its whole reads of the two relations its loadModulePaths writes. The slice alone, without them,
 * is the denied case (its loader would learn whether hidden rows exist, GZ0707), held by the slice's own request.
 */
export const loaderReadsMediaFile = TimebackStored.readPolicy(
	Loader,
	MediaFile,
	["extension", "mediaDigest"],
	g.allTuples
)
export const loaderReadsModulePath = TimebackStored.readPolicy(
	Loader,
	ModulePath,
	["configDigest", "module", "path"],
	g.allTuples
)
