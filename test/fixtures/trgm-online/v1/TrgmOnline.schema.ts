/**
 * Initial schema before trigram indexes: a populated catalog table queried only by key.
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
	[TrgmDoc, docById],
	[docsWrite],
	[],
	[],
	[g.policy(TrgmDoc, g.allTuples)],
	[],
	[]
)

export const trgm_app = g.loginRole("trgm_app", TrgmOnline, [trgm_app_reader], 8, 10_000)
