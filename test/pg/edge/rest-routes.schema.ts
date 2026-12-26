/**
 * REST HTTP verbs (`PUT`, `PATCH`, `DELETE`, `POST`, `GET`), typed query parameters (`required` and `defaulted`),
 * declared success status codes (`200`, `201`, `202`, `204`), empty write bodies on fully-bound `PUT`/`DELETE`,
 * coexisting `PUT`+`DELETE` on one path, and OpenAPI 3.2 output (test/pg/edge/rest-routes.test.ts).
 */

import * as g from "@bjornpagen/grizzle/schema"

const DocId = g.refinement("DocId", g.str.bytes(64))
const Email = g.refinement("Email", g.str.bytes(128))
const Status = g.refinement("Status", g.str.bytes(32))

const DocLock = g.lockGroup("DocLock", { docId: DocId }, g.anyFirstInsert, g.keyed, g.kept)

const Doc = g.mutable(
	DocLock,
	"Doc",
	{ docId: DocId, title: g.str.bytes(200), status: Status },
	(d) => [d.docId]
)

const Owner = g.mutable(DocLock, "Owner", { docId: DocId, email: Email }, (o) => [o.docId, o.email])

const Session = g.claims("Session", { sub: g.str.bytes(64) }, g.fromToken)

export const RestApi = g.schema("RestApi", [Doc, Owner], [DocLock, Session])

const createDocTransition = g
	.transition(RestApi)
	.params({ docId: DocId, title: g.str.bytes(200), status: Status })
	.changes((u, p) => [
		u.insert(Doc, (r) => r.project({ docId: p.docId, title: p.title, status: p.status })),
		u.readBack("created", (q) =>
			q.rule((r) => {
				const { d } = r.vars({ d: Doc })
				return r
					.atom(Doc, { docId: p.docId, title: d.title, status: d.status })
					.project({ docId: p.docId, title: d.title, status: d.status })
			})
		)
	])

export const createDoc = g.updateProgram(
	"createDoc",
	RestApi,
	g.call,
	createDocTransition,
	[],
	[],
	() => []
)

const patchDocTransition = g
	.transition(RestApi)
	.params({ docId: DocId, status: Status })
	.changes((u, p) => [
		u.put(Doc, (r) => {
			const { d } = r.vars({ d: Doc })
			return r
				.atom(Doc, { docId: p.docId, title: d.title, status: d.status })
				.project({ docId: p.docId, title: d.title, status: p.status })
		})
	])

export const patchDoc = g.updateProgram(
	"patchDoc",
	RestApi,
	g.call,
	patchDocTransition,
	[],
	[],
	() => []
)

const addOwnerTransition = g
	.transition(RestApi)
	.params({ docId: DocId, email: Email })
	.changes((u, p) => [u.insert(Owner, (r) => r.project({ docId: p.docId, email: p.email }))])

export const addOwner = g.updateProgram(
	"addOwner",
	RestApi,
	g.call,
	addOwnerTransition,
	[],
	[],
	() => []
)

const removeOwnerTransition = g
	.transition(RestApi)
	.params({ docId: DocId, email: Email })
	.changes((u, p) => [u.delete(Owner, (r) => r.project({ docId: p.docId, email: p.email }))])

export const removeOwner = g.updateProgram(
	"removeOwner",
	RestApi,
	g.call,
	removeOwnerTransition,
	[],
	[],
	() => []
)

export const searchDocs = g
	.query("searchDocs", RestApi)
	.params({ docId: DocId, status: Status })
	.rule((r, p) => {
		const { d } = r.vars({ d: Doc })
		return r
			.atom(Doc, { docId: p.docId, title: d.title, status: p.status })
			.project({ docId: p.docId, title: d.title, status: p.status })
	})

export const ownersOf = g
	.query("ownersOf", RestApi)
	.params({ docId: DocId })
	.rule((r, p) => {
		const { o } = r.vars({ o: Owner })
		return r.atom(Owner, { docId: p.docId, email: o.email }).project({ email: o.email })
	})

export const editor = g.principal(
	"editor",
	RestApi,
	[Session],
	[searchDocs, ownersOf],
	[createDoc, patchDoc, addOwner, removeOwner],
	[],
	[],
	[g.policy(Doc, g.allTuples), g.policy(Owner, g.allTuples)],
	[],
	[]
)

export const app = g.loginRole("app", RestApi, [editor], 4, 2_000)

export const api = g.http("api", RestApi, app, editor, [
	g.route(g.POST, createDoc, () => ["api", "docs"]).status(201),
	g.route(g.PATCH, patchDoc, (p) => ["api", "docs", p.docId]).status(202),
	g.route(g.PUT, addOwner, (p) => ["api", "docs", p.docId, "owners", p.email]),
	g.route(g.DELETE, removeOwner, (p) => ["api", "docs", p.docId, "owners", p.email]).status(204),
	g.route(g.GET, ownersOf, (p) => ["api", "docs", p.docId, "owners"]),
	g
		.route(g.GET, searchDocs, () => ["api", "search"])
		.query((p) => [g.queryParamAs("q", p.docId), g.queryDefault(p.status, "draft")])
])
