/**
 * The read forms past a union of rules, held by the type checker: each `accepted` read types, and each
 * `@ts-expect-error` states a read tsc must refuse (an unused directive is itself an error, so a form that loosens
 * fails the typecheck). A nearest search and a page name attributes of their read's own heading; a page's form and a
 * search's count are values of their kinds, never strings.
 */

import * as g from "@bjornpagen/grizzle-schema"

const Doc = g.relation("Doc", { id: g.int8, embedding: g.vector(3) }, (d) => [d.id])
const L = g.schema("ReadForms", [Doc], [])
const probe = g.typed(g.vector(3), "[1,2,3]")

const docs = () =>
	g.query("docs", L).rule((r) => {
		const { d } = r.vars({ d: Doc })
		return r
			.atom(Doc, { id: d.id, embedding: d.embedding })
			.project({ id: d.id, distance: g.cosineDistance(d.embedding, probe) })
	})

const paged = () => docs().page((h) => [g.asc(h.id)], g.keyset)

export const accepted = {
	nearest: docs().nearest((h) => h.distance, 10),
	page: docs().page((h) => [g.asc(h.distance), g.desc(h.id)], g.keyset),
	pagePositioned: docs().page((h) => [g.asc(h.id)], g.positioned),
	paged: paged()
}

export const refused = {
	// @ts-expect-error a nearest search ranks by an attribute its read's heading holds; Doc's embedding is no attribute of it
	nearestElsewhere: docs().nearest(() => Doc.row.embedding, 10),
	// @ts-expect-error a page's form is a value (g.keyset, g.bidirectional, g.positioned), never a string
	pageFormText: docs().page((h) => [g.asc(h.id)], "keyset"),
	// @ts-expect-error a page orders by at least one attribute
	pageOfNoOrder: docs().page(() => [], g.keyset),
	// @ts-expect-error a search's count is a number or a natural parameter, never a text
	nearestCountText: docs().nearest((h) => h.distance, "10"),
	// @ts-expect-error nothing follows a page: it is its read's last stage
	takeAfterPage: paged().take(10)
}
