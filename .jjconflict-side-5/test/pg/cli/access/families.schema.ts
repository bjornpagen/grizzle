/**
 * One owner of two families (test/pg/cli/access.test.ts, "two families of one owner"; R4-ICE's current-counts.desc,
 * which created `loader__append_select__policy` twice on one table, 42710 on PostgreSQL 19): a Bag counts its Lines and
 * its Tags, and `packer`'s one program inserts both, so its writer reads and advances the Bag through both families.
 * Each of its append policies is stated once on each table.
 */

import * as g from "@bjornpagen/grizzle/schema"

const Bag = g.relation(
	"Bag",
	{
		bag: g.int8,
		lines: g.accumulated(g.natural, g.Monoid.count),
		tags: g.accumulated(g.natural, g.Monoid.count)
	},
	(b) => [b.bag]
)
const Line = g.relation("Line", { bag: g.int8, at: g.int8 }, (l) => [l.bag, l.at])
const Tag = g.relation("Tag", { bag: g.int8, tag: g.str.bytes(32) }, (t) => [t.bag, t.tag])
const lineCount = g.counted(
	"lineCount",
	g.hidden,
	g.on(Line, (l) => [l.bag]),
	g.slots(Bag, (b) => b.lines)
)
const tagCount = g.counted(
	"tagCount",
	g.hidden,
	g.on(Tag, (t) => [t.bag]),
	g.slots(Bag, (b) => b.tags)
)

export const Catalog = g.schema("Catalog", [Bag, Line, Tag], [lineCount, tagCount])

/** Opens bags. */
export const openBags = g.updateProgram(
	"openBags",
	Catalog,
	g.call,
	g
		.transition(Catalog)
		.params({ bags: g.tuplesOf(Bag) })
		.changes((u, p) => [u.insert(Bag, p.bags)]),
	[],
	[],
	() => []
)

/** Adds lines and tags to their bags, one call. */
export const fill = g.updateProgram(
	"fill",
	Catalog,
	g.call,
	g
		.transition(Catalog)
		.params({ lines: g.tuplesOf(Line), tags: g.tuplesOf(Tag) })
		.changes((u, p) => [u.insert(Line, p.lines), u.insert(Tag, p.tags)]),
	[],
	[],
	() => []
)

export const packer = g.principal(
	"packer",
	Catalog,
	[],
	[],
	[openBags, fill],
	[],
	[],
	[g.policy(Bag, g.allTuples), g.policy(Line, g.allTuples), g.policy(Tag, g.allTuples)],
	[],
	[]
)
export const packing = g.loginRole("packing", Catalog, [packer], 4, 1_000)
