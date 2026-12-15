/**
 * metis's media copy flow (packages/media-copy/src/flow.ts, den's `MediaCopy`), ported to the typed flow API: the app
 * requests a Copy of an inventory; List reads its sources, Each fetches each one, and Fetch copies a source's bytes,
 * committing the file and the manifest row through `copiedOf`. The app's relations are stand-ins of the same shape;
 * the handlers stay app code.
 *
 * v1's inventory was a digest's hex in the input, read back to a sha256 by the read's host binding; the port's input
 * holds the sha256 itself, so the read binds it as it is.
 */

import * as g from "@bjornpagen/grizzle/schema"
import * as den from "@bjornpagen/grizzle/schema/flow"

const SourceUrl = g.str.bytes(2048)
const SourceReferrer = g.enumeration("SourceReferrer", ["audio", "video", "module", "file"])
const InventorySource = g.relation(
	"InventorySource",
	{ inventory: g.sha256, url: SourceUrl, referrer: SourceReferrer.one },
	(r) => [r.inventory, r.url]
)
const MediaObject = g.relation(
	"MediaObject",
	{ digest: g.sha256, type: g.str.bytes(255), bytes: g.natural },
	(r) => [r.digest]
)
const CopiedSource = g.relation("CopiedSource", { url: SourceUrl, digest: g.sha256 }, (r) => [
	r.url
])

export const MediaCopied = g.schema("MediaCopied", [InventorySource, MediaObject, CopiedSource], [])

export const sourcesOf = g
	.query("sourcesOf", MediaCopied)
	.params({ inventory: g.sha256 })
	.rule((r, p) => {
		const { s } = r.vars({ s: InventorySource })
		return r
			.atom(InventorySource, { inventory: p.inventory, url: s.url, referrer: s.referrer })
			.project({ url: s.url, referrer: s.referrer })
	})

export const copiedAs = g
	.query("copiedAs", MediaCopied)
	.params({ url: g.str.any })
	.rule((r, p) => {
		const { c, o } = r.vars({ c: CopiedSource, o: MediaObject })
		return r
			.atom(CopiedSource, { url: p.url, digest: c.digest })
			.atom(MediaObject, { digest: c.digest, type: o.type, bytes: o.bytes })
			.project({ copiedTo: c.digest, type: o.type })
	})

export const copiedOf = g.updateProgram(
	"copiedOf",
	MediaCopied,
	g.call,
	g
		.transition(MediaCopied)
		.params({ objects: g.tuplesOf(MediaObject), sources: g.tuplesOf(CopiedSource) })
		.changes((u, p) => [u.insert(MediaObject, p.objects), u.insert(CopiedSource, p.sources)]),
	[],
	[],
	() => []
)

export const MediaCopier = g.principal(
	"mediaCopier",
	MediaCopied,
	[],
	[sourcesOf, copiedAs],
	[copiedOf],
	[],
	[],
	[],
	[],
	[]
)

const Referrer = den.values("audio", "video", "module", "file")

const copying = {
	error: den.never,
	awaits: () => [],
	founded: () => [],
	waits: den.untilSettled,
	due: () => den.dueWhenSpawned,
	uses: [],
	retry: den.untilSettled
} as const

/** List: an inventory's sources. */
export const List = den.task("List", {
	input: den.payload({ inventory: den.flat(g.sha256) }),
	output: den.payload({ sources: den.sequenceOfTuples({ url: g.str.any, referrer: Referrer }) }),
	reads: (input) => [den.read("sources", sourcesOf, { inventory: input.inventory })],
	commit: den.commitsNothing,
	...copying
})

/** Fetch: one source copied to the bucket, its file and manifest row committed with its result. */
export const Fetch = den.task("Fetch", {
	input: den.payload({ url: den.flat(g.str.any), referrer: den.flat(Referrer) }),
	output: den.payload({
		fetched: den.tagged({
			Known: { digest: g.sha256 },
			Copied: {
				digest: g.sha256,
				type: g.str.any,
				bytes: g.float8,
				written: den.values("stored", "held")
			},
			Missing: { status: g.float8 },
			Refused: { status: g.float8 },
			Untyped: { why: g.str.any },
			Conflicted: { digest: g.sha256, stated: g.str.any, servedAs: g.str.any }
		})
	}),
	reads: (input) => [den.read("copied", copiedAs, { url: input.url })],
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	commit: den.commitsThrough(copiedOf, () => []),
=======
	commit: den.commitsThrough(copiedOf, () => [], {}),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	...copying
})

/** Each listed source is fetched. */
export const Each = den.edge("Each", List, Fetch, (_, output) => [
	den.each(output.sources, (source) => Fetch.of({ url: source.url, referrer: source.referrer }))
])

/** A copy, requested by the app: its inventory's every source fetched once. */
export const Copy = den.root("Copy", {
	entry: den.commanded(den.given),
	input: den.payload({ inventory: den.flat(g.sha256) }),
	start: (input) => [List.of({ inventory: input.inventory })],
	finish: {
		reads: [Fetch],
		output: den.payload({
			sources: den.flat(g.float8),
			known: den.flat(g.float8),
			stored: den.flat(g.float8),
			held: den.flat(g.float8),
			missing: den.flat(g.float8),
			refused: den.flat(g.float8),
			untyped: den.flat(g.float8),
			conflicted: den.flat(g.float8),
			failed: den.flat(g.float8),
			lostByHost: den.sequenceOfTuples({ host: g.str.any, status: g.float8, count: g.float8 })
		}),
		error: den.never,
		uses: [],
		retry: den.untilSettled,
		waits: den.untilSettled,
		commit: den.commitsNothing
	},
	exclusive: () => den.shared,
	window: den.always,
	precondition: den.noPrecondition
})

export const MediaCopy = den.flow("MediaCopy", MediaCopied, {
	writer: MediaCopier,
	tasks: [List, Fetch],
	groups: [],
	roots: [Copy],
	edges: [Each],
	resources: [],
	pauseHandles: []
})
