/**
 * A rule's aggregate heads (r.count, r.sum, r.mean, r.min, r.max), held by the type checker: each `accepted` read's
 * heading is at the result type PostgreSQL 19 defines for its aggregate and argument (the engine's Logical.Rel
 * AggTyping), and each `@ts-expect-error` an aggregate PostgreSQL does not define, or a result read at another type,
 * which tsc must refuse (an unused directive is itself an error, so a signature that loosens fails the typecheck).
 */

import * as g from "@bjornpagen/grizzle-schema"

const Score = g.refinement("AggScore", g.int4)
const Level = g.enumeration("AggLevel", ["low", "high"])
const Color = g.unorderedEnumeration("AggColor", ["red", "blue"])

const Fact = g.relation(
	"AggFact",
	{
		id: g.int8,
		group: g.str.bytes(16),
		small: g.int2,
		count4: g.int4,
		count8: g.int8,
		amount: g.numeric,
		ratio: g.float4,
		share: g.float8,
		price: g.money,
		score: Score,
		level: Level.one,
		color: Color.one,
		flag: g.bool,
		at: g.timestamp
	},
	(f) => [f.id]
)
const L = g.schema("Aggregates", [Fact], [])

type I8 = g.Prim<"int8">
type Nat = g.Prim<"natural">
type F8 = g.Prim<"float8">

/** Every aggregate grouped by `group`: the read whose heading the tests below read. */
const grouped = g.query("grouped", L).rule((r) => {
	const { f } = r.vars({ f: Fact })
	return r.atom(Fact, { ...f }).project({
		group: f.group,
		rows: r.count(),
		sum2: r.sum(f.small),
		sum4: r.sum(f.count4),
		sum8: r.sum(f.count8),
		sumNumeric: r.sum(f.amount),
		sumFloat4: r.sum(f.ratio),
		sumMoney: r.sum(f.price),
		sumScore: r.sum(f.score),
		mean4: r.mean(f.count4),
		meanFloat4: r.mean(f.ratio),
		meanFloat8: r.mean(f.share),
		minScore: r.min(f.score),
		maxLevel: r.max(f.level),
		maxAt: r.max(f.at)
	})
})

const PartQuestionsKind = g.unorderedEnumeration("AggPartQuestionsKind", ["memberless", "placed"])
const PartQuestionsInt8 = g.sum(
	"AggPartQuestionsInt8",
	PartQuestionsKind,
	{ memberless: {}, placed: { first: g.int8, last: g.natural } },
	{ memberless: g.noCheck, placed: g.noCheck }
)
const PartQuestionsIntegral = g.sum(
	"AggPartQuestionsIntegral",
	PartQuestionsKind,
	{ memberless: {}, placed: { first: g.integral, last: g.natural } },
	{ memberless: g.noCheck, placed: g.noCheck }
)

const byGroup = g.query("byGroup", L).rule((r) => {
	const { f } = r.vars({ f: Fact })
	return r.atom(Fact, { id: f.id, group: f.group }).project({ group: f.group, n: r.count() })
})

export const accepted = {
	grouped: grouped.tags satisfies {
		readonly group: g.Prim<"text">
		readonly rows: Nat
		readonly sum2: I8
		readonly sum4: I8
		readonly sum8: g.Numeric
		readonly sumNumeric: g.Numeric
		readonly sumFloat4: g.Prim<"float4">
		readonly sumMoney: g.Prim<"money">
		readonly sumScore: I8
		readonly mean4: g.Numeric
		readonly meanFloat4: F8
		readonly meanFloat8: F8
		readonly minScore: readonly ["refinement", string, g.Prim<"int4">]
		readonly maxLevel: readonly ["enum", string, "ordered"]
		readonly maxAt: g.Prim<"timestamp">
	},
	/** One group: no grouping attribute. */
	total: g.query("total", L).rule((r) => {
		const { f } = r.vars({ f: Fact })
		return r.atom(Fact, { id: f.id }).project({ rows: r.count() })
	}).tags satisfies { readonly rows: Nat },
	/** Union of r.count() with g.natural.of(0n) stays natural. */
	unionedWithZero: g
		.query("unionedWithZero", L)
		.rule((r) => {
			const { f } = r.vars({ f: Fact })
			return r.atom(Fact, { id: f.id, group: f.group }).project({ group: f.group, rows: r.count() })
		})
		.rule((r) => {
			const { f } = r.vars({ f: Fact })
			return r
				.atom(Fact, { group: f.group })
				.select(r.antijoin(Fact, { group: f.group, flag: true }))
				.project({ group: f.group, rows: g.natural.of(0n) })
		}).tags satisfies { readonly group: g.Prim<"text">; readonly rows: Nat },
	/** PartRange arithmetic and sum arm construction: last is natural with zero casts/guards. */
	partRangeInt8First: g.query("partRangeInt8First", L).rule((r) => {
		const { a, b } = r.vars({ a: byGroup.bind({}), b: byGroup.bind({}) })
		const first = g.add(g.sub(a.n, b.n), 1n)
		const last = a.n
		return r
			.atom(byGroup.bind({}), { group: a.group, n: a.n })
			.atom(byGroup.bind({}), { group: a.group, n: b.n })
			.project({ group: a.group, questions: PartQuestionsInt8.make.placed({ first, last }) })
	}).tags,
	partRangeIntegralFirst: g.query("partRangeIntegralFirst", L).rule((r) => {
		const { a, b } = r.vars({ a: byGroup.bind({}), b: byGroup.bind({}) })
		const first = g.add(g.sub(a.n, b.n), 1n)
		const last = a.n
		return r
			.atom(byGroup.bind({}), { group: a.group, n: a.n })
			.atom(byGroup.bind({}), { group: a.group, n: b.n })
			.project({
				group: a.group,
				questions: PartQuestionsIntegral.make.placed({ first: g.cast(g.integral, first), last })
			})
	}).tags
}

export const refused = {
	sumOfText: g.query("q", L).rule((r) => {
		const { f } = r.vars({ f: Fact })
		// @ts-expect-error PostgreSQL defines no sum of a text
		return r.atom(Fact, { ...f }).project({ s: r.sum(f.group) })
	}),
	meanOfMoney: g.query("q", L).rule((r) => {
		const { f } = r.vars({ f: Fact })
		// @ts-expect-error PostgreSQL defines no avg of money
		return r.atom(Fact, { ...f }).project({ m: r.mean(f.price) })
	}),
	minOfBool: g.query("q", L).rule((r) => {
		const { f } = r.vars({ f: Fact })
		// @ts-expect-error PostgreSQL defines no min of a boolean
		return r.atom(Fact, { ...f }).project({ m: r.min(f.flag) })
	}),
	maxOfUnordered: g.query("q", L).rule((r) => {
		const { f } = r.vars({ f: Fact })
		// @ts-expect-error an unordered enumeration has no greatest value
		return r.atom(Fact, { ...f }).project({ m: r.max(f.color) })
	}),
	sumOfInt4IsNotInt4: g.query("q", L).rule((r) => {
		const { f } = r.vars({ f: Fact })
		return r.atom(Fact, { ...f }).project({ s: r.sum(f.count4) })
	})
		// @ts-expect-error a sum of int4 is an int8, as PostgreSQL's sum(int4) returns
		.tags satisfies { readonly s: g.Prim<"int4"> },
	sumOfInt8IsNumeric: g.query("q", L).rule((r) => {
		const { f } = r.vars({ f: Fact })
		return r.atom(Fact, { ...f }).project({ s: r.sum(f.count8) })
	})
		// @ts-expect-error a sum of int8 is a numeric, as PostgreSQL's sum(int8) returns
		.tags satisfies { readonly s: I8 },
	countIsNotInt8: g.query("q", L).rule((r) => {
		const { f } = r.vars({ f: Fact })
		return r.atom(Fact, { id: f.id }).project({ rows: r.count() })
	})
		// @ts-expect-error r.count() is natural, not int8
		.tags satisfies { readonly rows: I8 },
	countNotUnionedWithInt8Zero: g
		.query("q", L)
		.rule((r) => {
			const { f } = r.vars({ f: Fact })
			return r.atom(Fact, { id: f.id, group: f.group }).project({ group: f.group, rows: r.count() })
		})
		// @ts-expect-error r.count() is natural so a sibling rule cannot project int8
		.rule((r) => {
			const { f } = r.vars({ f: Fact })
			return r.atom(Fact, { group: f.group }).project({ group: f.group, rows: g.int8.of(0n) })
		}),
	unboundArgument: g.query("q", L).rule((r) => {
		const { f } = r.vars({ f: Fact })
		const { o } = r.vars({ o: Fact })
		const atoms = r.atom(Fact, { id: f.id })
		// @ts-expect-error the aggregate reads o.count4, which no atom binds
		return atoms.project({ id: f.id, s: r.sum(o.count4) })
	})
}
