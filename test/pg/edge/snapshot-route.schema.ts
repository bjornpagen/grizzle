/**
 * A 5-body depth-0 `g.snapshot` served directly by `g.route(g.GET, ...)` (test/pg/edge/snapshot-route.test.ts):
 * five base relations keyed by `docId`, read together at one REPEATABLE READ READ ONLY snapshot in one PostgreSQL
 * wire round trip.
 */

import * as g from "@bjornpagen/grizzle/schema"

const DocId = g.refinement("DocId", g.str.bytes(64))

const Doc = g.relation("Doc", { docId: DocId, title: g.str.bytes(200) }, (d) => [d.docId])
const Section = g.relation(
	"Section",
	{ docId: DocId, sectionId: g.str.bytes(64), heading: g.str.bytes(200) },
	(s) => [s.docId, s.sectionId]
)
const Tag = g.relation("Tag", { docId: DocId, tag: g.str.bytes(64) }, (t) => [t.docId, t.tag])
const Note = g.relation(
	"Note",
	{ docId: DocId, noteId: g.str.bytes(64), body: g.str.bytes(400) },
	(n) => [n.docId, n.noteId]
)
const Link = g.relation("Link", { docId: DocId, target: g.str.bytes(200) }, (l) => [
	l.docId,
	l.target
])

const Session = g.claims("Session", { sub: g.str.bytes(64) }, g.fromToken)

export const SnapScreen = g.schema("SnapScreen", [Doc, Section, Tag, Note, Link], [Session])

export const screenSnapshot = g
	.snapshot("screenSnapshot", SnapScreen)
	.params({ docId: DocId })
	.bodies((q, p) => ({
		summary: q.one.rule((r) => {
			const { d } = r.vars({ d: Doc })
			return r.atom(Doc, { docId: p.docId, title: d.title }).project({ docCount: r.count() })
		}),
		sections: q.rule((r) => {
			const { s } = r.vars({ s: Section })
			return r
				.atom(Section, { docId: p.docId, sectionId: s.sectionId, heading: s.heading })
				.project({ sectionId: s.sectionId, heading: s.heading })
		}),
		tags: q.rule((r) => {
			const { t } = r.vars({ t: Tag })
			return r.atom(Tag, { docId: p.docId, tag: t.tag }).project({ tag: t.tag })
		}),
		notes: q.rule((r) => {
			const { n } = r.vars({ n: Note })
			return r
				.atom(Note, { docId: p.docId, noteId: n.noteId, body: n.body })
				.project({ noteId: n.noteId, body: n.body })
		}),
		links: q.rule((r) => {
			const { l } = r.vars({ l: Link })
			return r.atom(Link, { docId: p.docId, target: l.target }).project({ target: l.target })
		})
	}))

export const viewer = g.principal(
	"viewer",
	SnapScreen,
	[Session],
	[screenSnapshot],
	[],
	[],
	[],
	[
		g.policy(Doc, g.allTuples),
		g.policy(Section, g.allTuples),
		g.policy(Tag, g.allTuples),
		g.policy(Note, g.allTuples),
		g.policy(Link, g.allTuples)
	],
	[],
	[]
)

export const app = g.loginRole("app", SnapScreen, [viewer], 4, 2_000)

export const api = g.http("api", SnapScreen, app, viewer, [
	g.route(g.GET, screenSnapshot, (p) => ["screens", p.docId])
])
