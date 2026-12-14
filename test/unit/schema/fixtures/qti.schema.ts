/** An example schema, in the TypeScript API: a fixture of the description tests. */

import * as g from "@bjornpagen/grizzle-schema"
import { regex } from "arkregex"

export const Qti = g.schema("Qti")

export const UserId = Qti.refinement(
	"UserId",
	g.str.matching(regex("^user_[0-9A-Za-z]{1,32}$", "u"))
)
export const ItemId = Qti.refinement("ItemId", g.str.matching(regex("^i_[0-9a-z]{1,32}$", "u")))
export const StandardId = Qti.refinement(
	"StandardId",
	g.str.matching(regex("^[A-Z0-9.]{1,64}$", "u"))
)

/** The standards the fixture's constant relation fixes, its literals checked against StandardId's pattern by tsc. */
export const Featured = Qti.constant(
	"Featured",
	{ standard: StandardId },
	["standard"],
	[{ standard: StandardId.of("CCSS.MATH.1") }, { standard: StandardId.of("NGSS.2") }]
)

/** An item, keyed by its id; an item's alignment to a standard, keyed by both. */
export const Item = Qti.relation(
	g.noLockGroup,
	"Item",
	{ id: ItemId, title: g.str.bytes(200), author: UserId },
	["id"]
)
export const Alignment = Qti.relation(
	g.noLockGroup,
	"Alignment",
	{ item: ItemId, standard: StandardId },
	["item", "standard"]
)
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
	g.noLockGroup,
	"Prompt",
	{ id: ItemId, text: g.str.bytes(2000), tokens: g.integral },
	["id"]
)
export const trigrams = Qti.relationFn(
	"trigrams",
	{ text: g.str.bytes(2000) },
	{ trigram: g.str.bytes(12) },
	1998,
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
	[{ target: alignedItem, arm: "unknownItem" }]
)

/** The server's attested staff role, beside the token's subject: a request with no attestation holds no Staff tuple. */
export const Staff = Qti.claims("Staff", { role: g.str.bytes(32) }, g.claimsFrom.attested)
export const Author = Qti.principal(
	"author",
	[Session, Staff],
	[itemsByStandard],
	[align],
	[],
	[],
	[]
)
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
	{ uri: "https://qti.example.com/mcp", scopes: ["items:read", "items:align"] },
	"Find QTI items by standard and align your own items.",
	"readsAndWrites",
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
