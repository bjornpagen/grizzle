/** An example schema, in the TypeScript API: a fixture of the description tests, and the TypeScript counterpart of the
 * Idris API's compiler/test/edsl/src/Counterpart/Qti.idr (test/unit/edsl/counterparts.test.ts). */

import * as g from "@bjornpagen/grizzle-schema"

export const UserId = g.refinement("UserId", g.str.matching(g.regex("^user_[0-9A-Za-z]{1,32}$")))
export const ItemId = g.refinement("ItemId", g.str.matching(g.regex("^i_[0-9a-z]{1,32}$")))
export const StandardId = g.refinement("StandardId", g.str.matching(g.regex("^[A-Z0-9.]{1,64}$")))

/** The standards the fixture's constant relation fixes, its literals checked against StandardId's pattern by tsc. */
const Featured = g.constant(
	"Featured",
	{ standard: StandardId },
	(r) => [r.standard],
	[{ standard: StandardId.of("CCSS.MATH.1") }, { standard: StandardId.of("NGSS.2") }]
)

/** An item, keyed by its id; an item's alignment to a standard, keyed by both. */
const Item = g.relation("Item", { id: ItemId, title: g.str.bytes(200), author: UserId }, (r) => [r.id])
const Alignment = g.relation("Alignment", { item: ItemId, standard: StandardId }, (r) => [
	r.item,
	r.standard
])
const alignedItem = g.inclusion(
	"alignedItem",
	g.hidden,
	g.on(Alignment, (a) => [a.item]),
	g.on(Item, (i) => [i.id])
)

/** A prompt's text; its trigrams, declared as a set-returning function; the postings they route by. */
const Prompt = g.relation(
	"Prompt",
	{ id: ItemId, text: g.str.bytes(2000), tokens: g.integral },
	(r) => [r.id]
)
const trigrams = g.relationFn(
	"trigrams",
	{ text: g.str.bytes(2000) },
	{ trigram: g.str.bytes(12) },
	1998,
	g.sql,
	g.immutable,
	"select distinct unnest(show_trgm(text))"
)
const TrigramPosting = g.derivedRelationKeyed(
	"TrigramPosting",
	(r) => {
		const { p } = r.vars({ p: Prompt })
		const { t } = r.vars({ t: trigrams.call({ text: p.text }) })
		return r
			.atom(Prompt, { id: p.id, text: p.text })
			.atom(trigrams.call({ text: p.text }), { trigram: t.trigram })
			.project({ prompt: p.id, trigram: t.trigram })
	},
	(h) => [h.trigram, h.prompt]
)

const Session = g.claims("Session", { sub: UserId }, g.fromToken)
/** The server's attested staff role, beside the token's subject: a request with no attestation holds no Staff tuple. */
const Staff = g.claims("Staff", { role: g.str.bytes(32) }, g.attested)

export const Qti = g.schema(
	"Qti",
	[Featured, Item, Alignment, Prompt, TrigramPosting],
	[alignedItem, trigrams, Session, Staff]
)

/** The items aligned to one standard. */
export const itemsByStandard = g
	.query("itemsByStandard", Qti)
	.params({ standard: StandardId })
	.rule((r, p) => {
		const { a, i } = r.vars({ a: Alignment, i: Item })
		return r
			.atom(Alignment, { item: a.item, standard: a.standard })
			.atom(Item, { id: a.item, title: i.title })
			.select(g.eq(a.standard, p.standard))
			.project({ id: a.item, title: i.title })
	})

/** An author aligns their own item to a standard. */
export const align = g
	.updateProgram("align", Qti, g.call)
	.params({ tuples: g.tuplesOf(Alignment) })
	.changes(
		(u, p) => [
			u
				.insert(Alignment, p.tuples)
				.where((t, j) => j.semijoin(Item, { id: t.item, author: Session.claim.sub }))
		],
		[g.expected(alignedItem, "unknownItem")]
	)

export const author = g.principal("author", Qti, [Session, Staff], [itemsByStandard], [align], [], [])
export const policies = [
	g.readPolicy(author, Item, (i) => [i.id, i.title], g.allTuples),
	g.readPolicy(author, Alignment, (a) => [a.item, a.standard], g.allTuples),
	g.insertPolicy(
		author,
		Alignment,
		g.tuplesWhere((t, j) => j.semijoin(Item, { id: t.item, author: Session.claim.sub }))
	)
]
export const Web = g.loginRole("web", Qti, [author], 20, 2_000)

export const QtiMcp = g.mcp(
	"qti",
	Qti,
	"QTI items",
	Web,
	author,
	"Find QTI items by standard and align your own items.",
	g.appsReadAndWrite,
	[
		g.tool(itemsByStandard, "Items by standard", g.unconfirmed, g.noView),
		g.tool(
			align,
			"Align an item",
			g.elicit("Align this item to the standard?", [
				{
					kind: "choice",
					name: "reason",
					title: "Reason",
					description: "Why the item is aligned",
					options: [
						{ value: "teaches", title: "It teaches the standard" },
						{ value: "assesses", title: "It assesses the standard" }
					]
				}
			]),
			g.noView
		)
	],
	[]
)
