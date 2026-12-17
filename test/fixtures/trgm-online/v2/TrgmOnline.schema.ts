/**
 * Upgraded schema adding substring search over `titleFolded` and QTI-style disjunction over
 * `titleFolded` and `identifierFolded` on the existing populated `TrgmDoc` table.
 */

import * as g from "@bjornpagen/grizzle/schema"

const within = (bytes: number) => g.str.matchingWithin(g.regexDotAll("^.*$"), bytes)

export const TrgmDoc = g.relation(
	"TrgmDoc",
	{
		id: g.int8,
		identifierFolded: within(128),
		kind: within(16),
		titleFolded: within(256)
	},
	(d) => [d.id]
)

export const TrgmOnline = g.schema("TrgmOnline", [TrgmDoc], [])

export const docById = g
	.query("docById", TrgmOnline)
	.params({ id: g.int8 })
	.rule((r, p) => {
		const { d } = r.vars({ d: TrgmDoc })
		return r
			.atom(TrgmDoc, {
				id: p.id,
				identifierFolded: d.identifierFolded,
				kind: d.kind,
				titleFolded: d.titleFolded
			})
			.project({
				id: p.id,
				identifierFolded: d.identifierFolded,
				kind: d.kind,
				titleFolded: d.titleFolded
			})
	})

export const searchByTitle = g
	.query("searchByTitle", TrgmOnline)
	.params({ term: within(256) })
	.rule((r, p) => {
		const { d } = r.vars({ d: TrgmDoc })
		return r
			.atom(TrgmDoc, {
				id: d.id,
				identifierFolded: d.identifierFolded,
				kind: d.kind,
				titleFolded: d.titleFolded
			})
			.select(g.contains(d.titleFolded, p.term))
			.project({ id: d.id, titleFolded: d.titleFolded })
	})

export const searchBoth = g
	.query("searchBoth", TrgmOnline)
	.params({ kind: within(16), term: within(256) })
	.rule((r, p) => {
		const { d } = r.vars({ d: TrgmDoc })
		return r
			.atom(TrgmDoc, {
				id: d.id,
				identifierFolded: d.identifierFolded,
				kind: d.kind,
				titleFolded: d.titleFolded
			})
			.select(g.eq(d.kind, p.kind))
			.select(g.or(g.contains(d.titleFolded, p.term), g.contains(d.identifierFolded, p.term)))
			.project({ id: d.id, identifierFolded: d.identifierFolded, titleFolded: d.titleFolded })
	})

export const docsWrite = g.updateProgram(
	"docsWrite",
	TrgmOnline,
	g.call,
	g
		.transition(TrgmOnline)
		.params({ docs: g.tuplesOf(TrgmDoc) })
		.changes((u, p) => [u.insert(TrgmDoc, p.docs)]),
	[],
	[],
	() => []
)

export const trgm_app_reader = g.principal(
	"trgm_app_reader",
	TrgmOnline,
	[],
	[TrgmDoc, docById, searchByTitle, searchBoth],
	[docsWrite],
	[],
	[],
	[g.policy(TrgmDoc, g.allTuples)],
	[],
	[]
)

export const trgm_app = g.loginRole("trgm_app", TrgmOnline, [trgm_app_reader], 8, 10_000)
