import { defined, nonEmpty } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import { topoOrder } from "#compiler/ir/dag.ts"
import type { NodeOf, RelNode } from "#compiler/ir/rel.ts"
import { bool, closedId, int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { closed, derived, relation, schema } from "#compiler/public/schema.ts"
import { queryOver, type QueryValue, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { succeeded } from "#test/support/assert.ts"
import { compileTemplate, testCompile } from "#test/support/compile.ts"
import { preludeAt, preludeFrom, preludeModule } from "#test/support/prelude.ts"
import { batchOwned, caseOwned, type Entry, type Program } from "#test/support/types/batch/batch.ts"

/**
 * The disjoint-arms program: an attachment stated an Option over a child of two rules at the parent's k, each child of
 * the box, printed as one program the type batch checks (types/evidence/evidence.ts ArmsExcluded, RowsOf).
 *
 * The oracle is the engine's: each child is built and compiled as the engine compiles a query, and the attachment's
 * Option typechecks exactly where the engine proves the child at most one per parent (logical/props.ts unionProps,
 * ir/keys.ts KeyedSeparation and AbsentSeparation), so the types and the engine read the two rules' exclusion as one
 * fact; elsewhere it is refused under its directive. A query matched beside a negation, of itself or of the relation
 * its head is read from, is the class the types decline where the engine proves it: a query's type names no query
 * (evidence.ts Shown), and its head's origins are its readers' to read (evidence.ts RowsOf), so the types state its
 * Option refused, stricter and never looser (`stricter`).
 */

/** The children of the box (see each `bodiesOf`). */
const children = [
	"keyed apart",
	"keyed alike",
	"keyed by handles",
	"keyed apart at no key",
	"negated relation",
	"negated relation fixing a field",
	"negated relation, the other fixing it apart",
	"negated derived relation",
	"negated through a query's origins",
	"negated query",
	"twice"
] as const

export type DisjointChild = (typeof children)[number]

/** The cells of disjointBox, minted as a dictionary in its door (test/types/evidence/disjoint-arms.dictionary.ts). */
export const disjointBoxItems: Arr.NonEmptyReadonlyArray<DisjointChild> = nonEmpty(
	[...children],
	"a cell of the disjoint-arms box"
)

const R = relation("R", { k: int4, flag: bool, n: int4 }, ["k"])
const S = relation("S", { k: int4, flag: bool }, ["k"])
const By = closed.ordered("By", ["candidate", "event"])
const End = relation("End", { k: int4, by: closedId(By) }, ["k"])
const Base = schema("DisjointBase", [R, S, By, End], [])
const D = derived(
	"D",
	query(Base).rule((r) => {
		const { k } = v(R, "d")
		return r.match(R, { k, flag: true }).find({ k })
	})
)
const Disjoint = schema.extend([Base], "Disjoint", [D], [])
/** R's rows whose flag is true, a query of R's keys. */
const flagged = query(Disjoint).rule((r) => {
	const { k } = v(R, "flagged")
	return r.match(R, { k, flag: true }).find({ k })
})
/** S's keys, a query whose head's origin is S's key. */
const sKeys = query(Disjoint).rule((r) => {
	const { k } = v(S, "keys")
	return r.match(S, { k }).find({ k })
})

/** The child of a case, at the parent's k, as the engine builds it, through the builder's JavaScript view. */
const childOf = (c: DisjointChild, p: Readonly<Record<string, unknown>>): QueryValue => {
	const child = queryOver(Disjoint)
	const k = p["k"]
	const two = (first: (r: RuleValue) => unknown, second: (r: RuleValue) => unknown): QueryValue =>
		child.rule(first).rule(second)
	switch (c) {
		case "keyed apart":
			return two(
				(r) => r.match(R, { k, flag: true }).find({ x: 1 }),
				(r) => r.match(R, { k, flag: false }).find({ x: 2 })
			)
		case "keyed alike":
			return two(
				(r) => r.match(R, { k, flag: true }).find({ x: 1 }),
				(r) => r.match(R, { k, flag: true }).find({ x: 2 })
			)
		case "keyed by handles":
			return two(
				(r) => r.match(End, { k, by: By.handle("candidate") }).find({ x: 1 }),
				(r) => r.match(End, { k, by: By.handle("event") }).find({ x: 2 })
			)
		case "keyed apart at no key":
			return two(
				(r) => r.match(R, { n: k, flag: true }).find({ x: 1 }),
				(r) => r.match(R, { n: k, flag: false }).find({ x: 2 })
			)
		case "negated relation":
			return two(
				(r) => r.match(S, { k }).find({ x: 1 }),
				(r) => r.match(R, { k }).where(r.not(S, { k })).find({ x: 2 })
			)
		case "negated relation fixing a field":
			return two(
				(r) => r.match(S, { k, flag: true }).find({ x: 1 }),
				(r) =>
					r
						.match(R, { k })
						.where(r.not(S, { k, flag: true }))
						.find({ x: 2 })
			)
		case "negated relation, the other fixing it apart":
			return two(
				(r) => r.match(S, { k, flag: false }).find({ x: 1 }),
				(r) =>
					r
						.match(R, { k })
						.where(r.not(S, { k, flag: true }))
						.find({ x: 2 })
			)
		case "negated derived relation":
			return two(
				(r) => r.match(D, { k }).find({ x: 1 }),
				(r) => r.match(R, { k }).where(r.not(D, { k })).find({ x: 2 })
			)
		case "negated through a query's origins":
			return two(
				(r) => r.match(sKeys, { k }).find({ x: 1 }),
				(r) => r.match(R, { k }).where(r.not(S, { k })).find({ x: 2 })
			)
		case "negated query":
			return two(
				(r) => r.match(flagged, { k }).find({ x: 1 }),
				(r) => r.match(R, { k }).where(r.not(flagged, { k })).find({ x: 2 })
			)
		case "twice":
			return two(
				(r) => r.match(R, { k }).find({ x: 1 }),
				(r) => r.match(R, { k }).find({ x: 2 })
			)
	}
}

/** The child's two rules in the program, each a body over `r`, as `childOf` builds them. */
const bodiesOf = (c: DisjointChild): readonly [string, string] => {
	switch (c) {
		case "keyed apart":
			return [
				"match(R, { k: p.k, flag: true }).find({ x: 1 })",
				"match(R, { k: p.k, flag: false }).find({ x: 2 })"
			]
		case "keyed alike":
			return [
				"match(R, { k: p.k, flag: true }).find({ x: 1 })",
				"match(R, { k: p.k, flag: true }).find({ x: 2 })"
			]
		case "keyed by handles":
			return [
				'match(End, { k: p.k, by: By.handle("candidate") }).find({ x: 1 })',
				'match(End, { k: p.k, by: By.handle("event") }).find({ x: 2 })'
			]
		case "keyed apart at no key":
			return [
				"match(R, { n: p.k, flag: true }).find({ x: 1 })",
				"match(R, { n: p.k, flag: false }).find({ x: 2 })"
			]
		case "negated relation":
			return [
				"match(S, { k: p.k }).find({ x: 1 })",
				"match(R, { k: p.k }).where(r.not(S, { k: p.k })).find({ x: 2 })"
			]
		case "negated relation fixing a field":
			return [
				"match(S, { k: p.k, flag: true }).find({ x: 1 })",
				"match(R, { k: p.k }).where(r.not(S, { k: p.k, flag: true })).find({ x: 2 })"
			]
		case "negated relation, the other fixing it apart":
			return [
				"match(S, { k: p.k, flag: false }).find({ x: 1 })",
				"match(R, { k: p.k }).where(r.not(S, { k: p.k, flag: true })).find({ x: 2 })"
			]
		case "negated derived relation":
			return [
				"match(D, { k: p.k }).find({ x: 1 })",
				"match(R, { k: p.k }).where(r.not(D, { k: p.k })).find({ x: 2 })"
			]
		case "negated through a query's origins":
			return [
				"match(sKeys, { k: p.k }).find({ x: 1 })",
				"match(R, { k: p.k }).where(r.not(S, { k: p.k })).find({ x: 2 })"
			]
		case "negated query":
			return [
				"match(flagged, { k: p.k }).find({ x: 1 })",
				"match(R, { k: p.k }).where(r.not(flagged, { k: p.k })).find({ x: 2 })"
			]
		case "twice":
			return ["match(R, { k: p.k }).find({ x: 1 })", "match(R, { k: p.k }).find({ x: 2 })"]
	}
}

/**
 * The class the types decline where the engine proves it: a query matched beside a negation, of itself or of the
 * relation its head is read from (see the header).
 */
const stricter = (c: DisjointChild): boolean =>
	c === "negated query" || c === "negated through a query's origins"

/** Whether the engine proves a case's child at most one per parent: its attachment's delivery, compiled as an array. */
const engineOption = (c: DisjointChild): boolean => {
	const q = queryOver(Disjoint)
		.rule((r: RuleValue) => {
			const { k } = varsOver(R, "parent")
			return r.match(R, { k }).find({ k })
		})
		.attach("x", (p: Readonly<Record<string, unknown>>) => childOf(c, p), "array")
	const template = succeeded(compileTemplate(q, undefined, testCompile), `${c}: the case compiles`)
	return (
		defined(
			Option.getOrUndefined(
				Arr.findFirst(
					topoOrder(template.analyzed),
					(n: RelNode): n is NodeOf<"Attach"> => n.kind === "Attach" && n.name === "x"
				)
			),
			"the attachment"
		).delivered !== "array"
	)
}

/** The refusal the types state of an Option over a child they do not prove at most one per parent. */
const refusal = "an Option needs a child the evidence proves at most one per parent"

/** A cell's lines: its attachment stated an Option, under the refusal where the types do not prove it. */
const cellLines = (c: DisjointChild, index: number): ReadonlyArray<string> => {
	const directive =
		engineOption(c) && !stricter(c) ? [] : [`\t\t// @ts-expect-error -- refusal: ${refusal}`]
	return [
		`// ${c}`,
		`export const c${index} = parent.attach(`,
		'\t"x",',
		"\t(p) =>",
		...directive,
		"\t\tquery(Disjoint)",
		...Arr.map(bodiesOf(c), (body) => `\t\t.rule((r) => r.${body})`),
		',\n\t"option"',
		")",
		""
	]
}

/** The program's prelude (test/support/programs/disjoint-arms.ts). */
const prelude = await Effect.runPromise(preludeAt("test/support/programs/disjoint-arms.ts"))

/** The schema, the parent and the queries every cell's child reads, the batch's own. */
const header = `export const R = relation("R", { k: int4, flag: bool, n: int4 }, ["k"])
export const S = relation("S", { k: int4, flag: bool }, ["k"])
export const By = closed.ordered("By", ["candidate", "event"])
export const End = relation("End", { k: int4, by: closedId(By) }, ["k"])
export const Base = schema("DisjointBase", [R, S, By, End], [])
export const D = derived(
	"D",
	query(Base).rule((r) => {
		const { k } = v(R, "d")
		return r.match(R, { k, flag: true }).find({ k })
	})
)
export const Disjoint = schema.extend([Base], "Disjoint", [D], [])
export const flagged = query(Disjoint).rule((r) => {
	const { k } = v(R, "flagged")
	return r.match(R, { k, flag: true }).find({ k })
})
export const sKeys = query(Disjoint).rule((r) => {
	const { k } = v(S, "keys")
	return r.match(S, { k }).find({ k })
})
export const parent = query(Disjoint).rule((r) => {
	const { k } = v(R, "parent")
	return r.match(R, { k }).find({ k })
})
`

/** The program over a batch's cells, its imports read through its prelude as `entry` reaches it. */
export const disjointProgram = (
	cells: Arr.NonEmptyReadonlyArray<DisjointChild>,
	entry: Entry
): Program => [
	preludeModule(
		"index.ts",
		"// Generated by test/types/evidence/disjoint-arms.ts: an Option over a child of two rules that may exclude each other.",
		preludeFrom(prelude, entry),
		[
			{ owner: batchOwned, lines: Str.split(header, "\n") },
			...Arr.map(cells, (c, at) => ({ owner: caseOwned(at), lines: cellLines(c, at) }))
		]
	)
]
