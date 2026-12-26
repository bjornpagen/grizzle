/**
 * End-to-end browser-safe HTTP client + REST routes + HTTP caching + snapshot schema (test/pg/edge/client-routes.test.ts):
 * declares one HTTP route of every kind on a single login (`app`):
 * 1. `spaceOverview`: `GET` `g.snapshot` (multi-body `One` + `Many`, 1 wire RTT)
 * 2. `searchDocs`: `GET` with required + defaulted query parameters (`Default` vs `Value`)
 * 3. `spaceScreen`: `GET` validator route (`If-None-Match` -> `304 NotModified` + weak `ETag` + `Cache-Control`)
 * 4. `createDoc`: `POST` returning `201 Created` with JSON body (excluding path param)
 * 5. `bumpStamp`: `PUT` with `If-Match` and `g.expectedRefusal(staleStamp, "staleStamp", 412)` (428 / 412 / 200)
 * 6. `patchDoc`: `PATCH` returning `202 Accepted` with JSON body (excluding path params)
 * 7. `deleteDoc`: `DELETE` fully path-bound (`bodyMode: "emptyOrJson"`) returning `204 No Content`
 * 8. `getRevision`: `GET` with `g.cacheImmutable` (`Cache-Control: private, max-age=31536000, immutable`)
 */

import * as g from "@bjornpagen/grizzle/schema"

const SpaceId = g.refinement("SpaceId", g.str.bytes(64))
const DocId = g.refinement("DocId", g.str.bytes(64))
const RevId = g.refinement("RevId", g.str.bytes(64))
const Response = g.refinement("Response", g.str.bytes(400))
const StampText = g.refinement("StampText", g.str.bytes(64))
const DocStatus = g.refinement("DocStatus", g.str.bytes(32))

const SpaceLock = g.lockGroup("SpaceLock", { spaceId: SpaceId }, g.anyFirstInsert, g.keyed, g.kept)

const SpaceStamp = g.mutable(
	SpaceLock,
	"SpaceStamp",
	{ spaceId: SpaceId, stamp: StampText },
	(s) => [s.spaceId]
)

const StampTarget = g.mutable(
	SpaceLock,
	"StampTarget",
	{ spaceId: SpaceId, targetStamp: StampText },
	(t) => [t.spaceId]
)

const Doc = g.mutable(
	SpaceLock,
	"Doc",
	{
		spaceId: SpaceId,
		docId: DocId,
		title: g.str.bytes(200),
		status: DocStatus,
		archived: g.bool
	},
	(d) => [d.spaceId, d.docId]
)

const Tag = g.mutable(
	SpaceLock,
	"Tag",
	{ spaceId: SpaceId, docId: DocId, label: g.str.bytes(64) },
	(t) => [t.spaceId, t.docId, t.label]
)

const Revision = g.relation("Revision", { revId: RevId, docId: DocId, content: Response }, (r) => [
	r.revId
])

const staleStamp = g.denialConstraint("staleStamp", g.disclosed, (r) => {
	const { s, t } = r.vars({ s: SpaceStamp, t: StampTarget })
	return r
		.atom(SpaceStamp, { spaceId: s.spaceId, stamp: s.stamp })
		.atom(StampTarget, { spaceId: s.spaceId, targetStamp: t.targetStamp })
		.select(g.ne(s.stamp, t.targetStamp))
		.project({ spaceId: s.spaceId })
})

const Session = g.claims("Session", { sub: g.str.bytes(64) }, g.fromToken)

export const ClientRoutes = g.schema(
	"ClientRoutes",
	[SpaceStamp, StampTarget, Doc, Tag, Revision],
	[SpaceLock, staleStamp, Session]
)

/** 1. Multi-body `g.snapshot` combining a `One` summary body with `Many` docs and tags bodies. */
export const spaceOverview = g
	.snapshot("spaceOverview", ClientRoutes)
	.params({ spaceId: SpaceId })
	.bodies((q, p) => ({
		summary: q.one.rule((r) => {
			const { d } = r.vars({ d: Doc })
			return r
				.atom(Doc, {
					spaceId: p.spaceId,
					docId: d.docId,
					title: d.title,
					status: d.status,
					archived: d.archived
				})
				.project({ docCount: r.count() })
		}),
		docs: q.rule((r) => {
			const { d } = r.vars({ d: Doc })
			return r
				.atom(Doc, {
					spaceId: p.spaceId,
					docId: d.docId,
					title: d.title,
					status: d.status,
					archived: d.archived
				})
				.project({ docId: d.docId, title: d.title, status: d.status, archived: d.archived })
		}),
		tags: q.rule((r) => {
			const { t } = r.vars({ t: Tag })
			return r
				.atom(Tag, { spaceId: p.spaceId, docId: t.docId, label: t.label })
				.project({ docId: t.docId, label: t.label })
		})
	}))

/** 2. `GET` query taking required `spaceId` plus defaulted `status` and `archived` query parameters. */
export const searchDocs = g
	.query("searchDocs", ClientRoutes)
	.params({ spaceId: SpaceId, status: DocStatus, archived: g.bool })
	.rule((r, p) => {
		const { d } = r.vars({ d: Doc })
		return r
			.atom(Doc, {
				spaceId: p.spaceId,
				docId: d.docId,
				title: d.title,
				status: p.status,
				archived: p.archived
			})
			.project({ docId: d.docId, title: d.title, status: p.status, archived: p.archived })
	})

/** 3. Validator `g.snapshot` short-circuiting heavy bodies on matching `If-None-Match` stamp in 1 wire RTT. */
export const spaceScreen = g
	.snapshot("spaceScreen", ClientRoutes)
	.params({ spaceId: SpaceId, ifNoneMatchStamp: StampText })
	.bodies((q, p) => ({
		validator: q.rule((r) => {
			const { s } = r.vars({ s: SpaceStamp })
			return r.atom(SpaceStamp, { spaceId: p.spaceId, stamp: s.stamp }).project({
				stamp: s.stamp,
				matched: g.cond(g.eq(s.stamp, p.ifNoneMatchStamp), g.bool.of(true), g.bool.of(false))
			})
		}),
		summary: q.one.rule((r) => {
			const { d } = r.vars({ d: Doc })
			return r
				.atom(Doc, {
					spaceId: p.spaceId,
					docId: d.docId,
					title: d.title,
					status: d.status,
					archived: d.archived
				})
				.select(r.antijoin(SpaceStamp, { spaceId: p.spaceId, stamp: p.ifNoneMatchStamp }))
				.project({ docCount: r.count() })
		}),
		docs: q.rule((r) => {
			const { d } = r.vars({ d: Doc })
			return r
				.atom(Doc, {
					spaceId: p.spaceId,
					docId: d.docId,
					title: d.title,
					status: d.status,
					archived: d.archived
				})
				.select(r.antijoin(SpaceStamp, { spaceId: p.spaceId, stamp: p.ifNoneMatchStamp }))
				.project({ docId: d.docId, title: d.title, status: d.status, archived: d.archived })
		})
	}))

/** 4. `POST` returning `201 Created` with read-back. */
const createDocTransition = g
	.transition(ClientRoutes)
	.params({
		spaceId: SpaceId,
		docId: DocId,
		title: g.str.bytes(200),
		status: DocStatus,
		archived: g.bool
	})
	.changes((u, p) => [
		u.insert(Doc, (r) =>
			r.project({
				spaceId: p.spaceId,
				docId: p.docId,
				title: p.title,
				status: p.status,
				archived: p.archived
			})
		),
		u.readBack("created", (q) =>
			q.rule((r) => {
				const { d } = r.vars({ d: Doc })
				return r
					.atom(Doc, {
						spaceId: p.spaceId,
						docId: p.docId,
						title: d.title,
						status: d.status,
						archived: d.archived
					})
					.project({
						docId: p.docId,
						title: d.title,
						status: d.status,
						archived: d.archived
					})
			})
		)
	])

export const createDoc = g.updateProgram(
	"createDoc",
	ClientRoutes,
	g.call,
	createDocTransition,
	[],
	[],
	() => []
)

/** 5. `PUT` requiring `If-Match` and refusing stale stamps with `412 ExpectedRefusal`. */
const bumpStampTransition = g
	.transition(ClientRoutes)
	.params({ spaceId: SpaceId, expectedStamp: StampText, nextStamp: StampText })
	.changes((u, p) => [
		u.put(SpaceStamp, (r) =>
			r
				.atom(SpaceStamp, { spaceId: p.spaceId, stamp: p.expectedStamp })
				.project({ spaceId: p.spaceId, stamp: p.nextStamp })
		),
		u.put(StampTarget, (r) => r.project({ spaceId: p.spaceId, targetStamp: p.nextStamp })),
		u.readBack("current", (q) =>
			q.rule((r) => {
				const { s } = r.vars({ s: SpaceStamp })
				return r
					.atom(SpaceStamp, { spaceId: p.spaceId, stamp: s.stamp })
					.project({ stamp: s.stamp })
			})
		)
	])

export const bumpStamp = g.updateProgram(
	"bumpStamp",
	ClientRoutes,
	g.call,
	bumpStampTransition,
	[g.expectedRefusal(staleStamp, "staleStamp", 412)],
	[],
	() => []
)

/** 6. `PATCH` returning `202 Accepted` with JSON body. */
const patchDocTransition = g
	.transition(ClientRoutes)
	.params({
		spaceId: SpaceId,
		docId: DocId,
		title: g.str.bytes(200),
		status: DocStatus,
		archived: g.bool
	})
	.changes((u, p) => [
		u.put(Doc, (r) => {
			const { d } = r.vars({ d: Doc })
			return r
				.atom(Doc, {
					spaceId: p.spaceId,
					docId: p.docId,
					title: d.title,
					status: d.status,
					archived: d.archived
				})
				.project({
					spaceId: p.spaceId,
					docId: p.docId,
					title: p.title,
					status: p.status,
					archived: p.archived
				})
		})
	])

export const patchDoc = g.updateProgram(
	"patchDoc",
	ClientRoutes,
	g.call,
	patchDocTransition,
	[],
	[],
	() => []
)

/** 7. `DELETE` fully path-bound returning `204 No Content`. */
const deleteDocTransition = g
	.transition(ClientRoutes)
	.params({ spaceId: SpaceId, docId: DocId })
	.changes((u, p) => [u.delete(Doc, (r) => r.project({ spaceId: p.spaceId, docId: p.docId }))])

export const deleteDoc = g.updateProgram(
	"deleteDoc",
	ClientRoutes,
	g.call,
	deleteDocTransition,
	[],
	[],
	() => []
)

/** 8. Immutable `GET` reading content-addressed revision by id. */
export const getRevision = g
	.query("getRevision", ClientRoutes)
	.params({ revId: RevId })
	.rule((r, p) => {
		const { rev } = r.vars({ rev: Revision })
		return r
			.atom(Revision, { revId: p.revId, docId: rev.docId, content: rev.content })
			.project({ revId: p.revId, docId: rev.docId, content: rev.content })
	})

/** 9. Leading-member-segment route (`/:revId/rest`) for protocol-relative `//rest` refusal coverage (Item 40). */
export const getRevisionBySlug = g
	.query("getRevisionBySlug", ClientRoutes)
	.params({ revId: RevId })
	.rule((r, p) => {
		const { rev } = r.vars({ rev: Revision })
		return r
			.atom(Revision, { revId: p.revId, docId: rev.docId, content: rev.content })
			.project({ revId: p.revId, docId: rev.docId, content: rev.content })
	})

export const editor = g.principal(
	"editor",
	ClientRoutes,
	[Session],
	[spaceOverview, searchDocs, spaceScreen, getRevision, getRevisionBySlug],
	[createDoc, bumpStamp, patchDoc, deleteDoc],
	[],
	[],
	[
		g.policy(SpaceStamp, g.allTuples),
		g.policy(StampTarget, g.allTuples),
		g.policy(Doc, g.allTuples),
		g.policy(Tag, g.allTuples),
		g.policy(Revision, g.allTuples)
	],
	[],
	[]
)

export const app = g.loginRole("app", ClientRoutes, [editor], 4, 5_000)

export const api = g.http("api", ClientRoutes, app, editor, [
	g.route(g.GET, spaceOverview, (p) => ["api", "spaces", p.spaceId, "overview"]),
	g
		.route(g.GET, searchDocs, () => ["api", "docs"])
		.query((p) => [
			g.queryParam(p.spaceId),
			g.queryDefault(p.status, "draft"),
			g.queryDefaultAs("archived", p.archived, "false")
		]),
	g
		.route(g.GET, spaceScreen, (p) => ["api", "spaces", p.spaceId, "screen"])
		.validator((p) => p.ifNoneMatchStamp, g.bodyValidator("validator", "stamp", "matched")),
	g.route(g.POST, createDoc, (p) => ["api", "spaces", p.spaceId, "docs"]).status(201),
	g
		.route(g.PUT, bumpStamp, (p) => ["api", "spaces", p.spaceId, "stamp"])
		.ifMatch((p) => p.expectedStamp),
	g.route(g.PATCH, patchDoc, (p) => ["api", "spaces", p.spaceId, "docs", p.docId]).status(202),
	g.route(g.DELETE, deleteDoc, (p) => ["api", "spaces", p.spaceId, "docs", p.docId]).status(204),
	g.route(g.GET, getRevision, (p) => ["api", "revisions", p.revId]).cache(g.cacheImmutable),
	g.route(g.GET, getRevisionBySlug, (p) => [p.revId, "rest"])
])
