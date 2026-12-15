<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** An example schema, in the TypeScript API: a fixture of the description tests. */

import * as g from "@bjornpagen/grizzle-schema"

export const Qti = g.schema("Qti")

export const UserId = Qti.refinement(
	"UserId",
	g.str.matching(g.regex("^user_[0-9A-Za-z]{1,32}$", "u"))
)
export const ItemId = Qti.refinement("ItemId", g.str.matching(g.regex("^i_[0-9a-z]{1,32}$", "u")))
export const StandardId = Qti.refinement(
	"StandardId",
	g.str.matching(g.regex("^[A-Z0-9.]{1,64}$", "u"))
)

/** The standards the fixture's constant relation fixes, its literals checked against StandardId's pattern by tsc. */
export const Featured = Qti.constant(
	"Featured",
	{ standard: StandardId },
	["standard"],
	[{ standard: StandardId.of("CCSS.MATH.1") }, { standard: StandardId.of("NGSS.2") }]
)

/** An item, keyed by its id; an item's alignment to a standard, keyed by both. */
export const Item = Qti.relation("Item", { id: ItemId, title: g.str.bytes(200), author: UserId }, [
	"id"
])
export const Alignment = Qti.relation("Alignment", { item: ItemId, standard: StandardId }, [
	"item",
	"standard"
])
export const alignedItem = Qti.inclusion(
	"alignedItem",
	"hidden",
	g.cols(Alignment, "item"),
	g.cols(Item, "id")
)

/** The items aligned to one standard. */
export const itemsByStandard = Qti.query("itemsByStandard", (q) => {
	const a = q.atom(Alignment)
	const i = q.atomOn(Item, (m) => m.on("id", a.item))
	q.select(g.eq(a.standard, q.param("standard", StandardId)))
	return { id: i.id, title: i.title }
})

/** A prompt's text; its trigrams, declared as a set-returning function; the postings and sharded counts they route by. */
export const Prompt = Qti.relation(
	"Prompt",
	{ id: ItemId, text: g.str.bytes(2000), tokens: g.integral },
	["id"]
)
export const trigrams = Qti.relationFn(
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** An example schema, in the TypeScript API: a fixture of the description tests, and the TypeScript counterpart of the
 * Idris API's compiler/test/edsl/src/Counterpart/Qti.idr (test/unit/edsl/counterparts.test.ts). */

import * as g from "@bjornpagen/grizzle/schema"

export const UserId = g.refinement("UserId", g.str.matching(g.regex("^user_[0-9A-Za-z]{1,32}$")))
export const ItemId = g.refinement("ItemId", g.str.matching(g.regex("^i_[0-9a-z]{1,32}$")))
export const StandardId = g.refinement("StandardId", g.str.matching(g.regex("^[A-Z0-9.]{1,64}$")))

/** The standards the fixture's constant relation fixes, its literals checked against StandardId's pattern by tsc. */
const Featured = g.constant("Featured", { standard: StandardId }, (r) => [r.standard], [
	{ standard: StandardId.of("CCSS.MATH.1") },
	{ standard: StandardId.of("NGSS.2") }
])

/** An item, keyed by its id; an item's alignment to a standard, keyed by both. */
const Item = g.relation("Item", { id: ItemId, title: g.str.bytes(200), author: UserId }, (r) => [
	r.id
])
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	"trigrams",
	{ text: g.str.bytes(2000) },
	{ trigram: g.str.bytes(12) },
	1998,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	"sql",
	"immutable",
	"select distinct unnest(show_trgm(text))"
)
export const TrigramPosting = Qti.derived(
	"TrigramPosting",
	{ trigram: g.str.bytes(12), prompt: ItemId },
	["trigram", "prompt"],
	(d) => {
		const p = d.atom(Prompt)
		const t = d.callAtom(trigrams, { text: p.text })
		return { trigram: t.trigram, prompt: p.id }
	}
)
export const TrigramCount = Qti.derived(
	"TrigramCount",
	{ trigram: g.str.bytes(12), shard: g.int4, prompts: g.int8 },
	["trigram", "shard"],
	(d) => {
		const t = d.atom(TrigramPosting)
		return {
			trigram: t.trigram,
			shard: g.compute("shard", g.integer(16n), t.trigram, t.prompt),
			prompts: d.count()
		}
	}
)

export const Session = Qti.claims("Session", { sub: UserId }, g.claimsFrom.token)

/** An author aligns their own item to a standard. */
export const align = Qti.updateProgram(
	"align",
	"call",
	(u) => [
		u
			.insert(Alignment)
			.fromInput("tuples")
			.where((t, s) =>
				s.semijoin(Item, (m) => m.on("id", t.item).on("author", s.claim(Session, "sub")))
			)
	],
	[{ constraint: alignedItem, arm: "unknownItem" }]
)

/** The server's attested staff role, beside the token's subject: a request with no attestation holds no Staff tuple. */
export const Staff = Qti.claims("Staff", { role: g.str.bytes(32) }, g.claimsFrom.attested)
export const Author = Qti.principal("author", [Session, Staff], [itemsByStandard], [align], [], [])
export const authorReadsItems = Qti.readPolicy(Author, Item, ["id", "title"], g.allTuples)
export const authorReadsAlignments = Qti.readPolicy(
	Author,
	Alignment,
	["item", "standard"],
	g.allTuples
)
export const authorAligns = Qti.insertPolicy(
	Author,
	Alignment,
	g.tuplesWhere((t, p) =>
		p.semijoin(Item, (m) => m.on("id", t.item).on("author", p.claim(Session, "sub")))
	)
)
export const Web = Qti.loginRole("web", [Author], 20, 2_000)

export const QtiMcp = Qti.mcp(
	"qti",
	"QTI items",
	Web,
	Author,
	"Find QTI items by standard and align your own items.",
	"readsAndWrites",
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
export const align = g.updateProgram(
	"align",
	Qti,
	g.call,
	g
		.transition(Qti)
		.params({ tuples: g.tuplesOf(Alignment) })
		.changes((u, p) => [
			u
				.insert(Alignment, p.tuples)
				.where((t, j) => j.semijoin(Item, { id: t.item, author: Session.claim.sub }))
		]),
	[g.expected(alignedItem, "unknownItem")],
	[],
	() => []
)

export const author = g.principal(
	"author",
	Qti,
	[Session, Staff],
	[itemsByStandard],
	[align],
	[],
	[],
	[
		g.policy(Item, g.allTuples),
		g.policy(
			Alignment,
			g.tuplesWhere((t, j) => j.semijoin(Item, { id: t.item, author: Session.claim.sub }))
		)
	],
	[],
	[]
)
export const Web = g.loginRole("web", Qti, [author], 20, 2_000)

export const QtiMcp = g.mcp(
	"qti",
	Qti,
	"QTI items",
	"Find QTI items by standard and align your own items.",
	g.appsReadAndWrite,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	[
		g.tool(itemsByStandard, "Items by standard", g.unconfirmed, g.noView),
		g.tool(
			align,
			"Align an item",
			g.elicit("Align this item to the standard?", [
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				g.choiceField("reason", "Reason", "Why the item is aligned", [
					{ value: "teaches", title: "It teaches the standard" },
					{ value: "assesses", title: "It assesses the standard" }
				])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			]),
			g.noView
		)
	],
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	[],
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	[],
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	[],
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	[],
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	[]
)
