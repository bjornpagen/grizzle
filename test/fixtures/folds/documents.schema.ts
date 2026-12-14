/**
 * The QTI list totals of the PlanetScale triage of 14 Dec (item 3), as a counted family (lane N-FOLDS): every live
 * document of a kind is a member of its kind's total, whose `live` count the programs that publish and retire
 * documents keep, so a list's total is one keyed read of DocumentTotal, never a count of the live documents.
 */

import * as g from "@bjornpagen/grizzle/schema"

const DocumentRoot = g.enumeration("DocumentRoot", ["item", "stimulus", "test"])
const DocumentId = g.refinement("DocumentId", g.str.bytes(512))
const DocumentKey = g.lockGroup(
	"DocumentKey",
	{ identifier: DocumentId },
	g.anyFirstInsert,
	g.keyed,
	g.kept
)

const DocumentTotal = g.relation(
	"DocumentTotal",
	{ kind: DocumentRoot.one, live: g.accumulated(g.natural, g.Monoid.count) },
	(t) => [t.kind]
)
const CurrentDocument = g.mutable(
	DocumentKey,
	"CurrentDocument",
	{ identifier: DocumentId, kind: DocumentRoot.one, digest: g.sha256 },
	(d) => [d.identifier, d.kind]
)
const liveDocuments = g.counted(
	"liveDocuments",
	g.hidden,
	g.on(CurrentDocument, (d) => [d.kind]),
	g.slots(DocumentTotal, (t) => t.live)
)

export const Documents = g.schema(
	"Documents",
	[DocumentTotal, CurrentDocument],
	[DocumentKey, liveDocuments]
)

/** A kind's live documents, as a list's total: one keyed read. */
export const totalOf = g
	.query("totalOf", Documents)
	.params({ kind: DocumentRoot.one })
	.rule((r, p) => {
		const { t } = r.vars({ t: DocumentTotal })
		return r.atom(DocumentTotal, { kind: p.kind, live: t.live }).project({ live: t.live })
	})

/** Opens the kinds' totals. */
export const openTotals = g.updateProgram(
	"openTotals",
	Documents,
	g.call,
	g
		.transition(Documents)
		.params({ totals: g.tuplesOf(DocumentTotal) })
		.changes((u, p) => [u.insert(DocumentTotal, p.totals)]),
	[],
	[],
	() => []
)

/** Publishes documents: a new key joins its kind's total, a republished one replaces its row. */
export const publish = g.updateProgram(
	"publish",
	Documents,
	g.call,
	g
		.transition(Documents)
		.params({ documents: g.tuplesOf(CurrentDocument) })
		.changes((u, p) => [u.put(CurrentDocument, p.documents)]),
	[],
	[],
	() => []
)

/** Retires documents by their keys: each leaves its kind's total. */
export const retire = g.updateProgram(
	"retire",
	Documents,
	g.call,
	g
		.transition(Documents)
		.params({ documents: g.keysOf(CurrentDocument) })
		.changes((u, p) => [u.delete(CurrentDocument, p.documents)]),
	[],
	[],
	() => []
)

export const librarian = g.principal(
	"librarian",
	Documents,
	[],
	[totalOf],
	[openTotals, publish, retire],
	[],
	[]
)
export const policies = [
	g.readPolicy(librarian, DocumentTotal, (t) => [t.kind, t.live], g.allTuples),
	g.insertPolicy(librarian, DocumentTotal, g.allTuples),
	g.readPolicy(librarian, CurrentDocument, (d) => [d.identifier, d.kind, d.digest], g.allTuples),
	g.insertPolicy(librarian, CurrentDocument, g.allTuples),
	g.updatePolicy(librarian, CurrentDocument, (d) => [d.digest], g.allTuples, g.allTuples),
	g.deletePolicy(librarian, CurrentDocument, g.allTuples)
]
export const site = g.loginRole("library", Documents, [librarian], 4, 1_000)
