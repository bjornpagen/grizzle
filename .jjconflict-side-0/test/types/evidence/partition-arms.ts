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
 * The partition-arms program: an attachment stated the one child over a child of rules at the parent's key, each child
 * of the box, printed as one program the type batch checks (types/evidence/evidence.ts ArmsCover, ArmsExcluded).
 *
 * The oracle is the engine's: each child is built and compiled as the engine compiles a query, and the one child
 * typechecks exactly where the engine proves it exactly one per parent (logical/attach.ts partitionCover, at most one
 * by logical/props.ts unionProps), so the types and the engine read the rules' partition as one fact; elsewhere it is
 * refused under its directive. A query matched beside a negation, of itself or of the relation its head is read from,
 * is the class the types decline where the engine proves it: a query's type names no query (evidence.ts Shown), so
 * the types state its one child refused, stricter and never looser (`stricter`).
 */

/** The children of the box (see each `bodiesOf`). */
const children = [
	"the parent's own row",
	"the parent's own row where S holds none",
	"an unwitnessed read",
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
	"a gap",
	"a chain of three",
	"a joined arm",
	"edullm coding",
	"qti-pie openness",
	"twice"
] as const

type PartitionChild = (typeof children)[number]

/** The cells of partitionBox, minted as a dictionary in its door (test/types/evidence/partition-arms.dictionary.ts). */
export const partitionBoxItems: Arr.NonEmptyReadonlyArray<PartitionChild> = nonEmpty(
	[...children],
	"a cell of the partition-arms box"
)

const R = relation("R", { k: int4, flag: bool, n: int4 }, ["k"])
const S = relation("S", { k: int4, flag: bool }, ["k"])
const By = closed.ordered("By", ["candidate", "event"])
const End = relation("End", { k: int4, by: closedId(By) }, ["k"])
const Code = relation("Code", { k: int4, code: int4 }, ["k"])
const Session = relation("Session", { a: int4, b: int4, open: bool }, ["a", "b"])
const Base = schema("PartitionBase", [R, S, By, End, Code, Session], [])
const D = derived(
	"D",
	query(Base).rule((r) => {
		const { k } = v(R, "d")
		return r.match(R, { k, flag: true }).find({ k })
	})
)
const Control = derived(
	"Control",
	query(Base).rule((r) => {
		const { a, b } = v(Session, "control")
		return r.match(Session, { a, b }).find({ a, b })
	})
)
const Open = derived(
	"Open",
	query(Base).rule((r) => {
		const { a, b } = v(Session, "opened")
		return r.match(Session, { a, b, open: true }).find({ a, b })
	})
)
const Partition = schema.extend([Base], "Partition", [D, Control, Open], [])
/** R's rows whose flag is true, a query of R's keys. */
const flagged = query(Partition).rule((r) => {
	const { k } = v(R, "flagged")
	return r.match(R, { k, flag: true }).find({ k })
})
/** S's keys, a query whose head's origin is S's key. */
const sKeys = query(Partition).rule((r) => {
	const { k } = v(S, "keys")
	return r.match(S, { k }).find({ k })
})

/** The child of a case, at the parent's key, as the engine builds it, through the builder's JavaScript view. */
const childOf = (c: PartitionChild, p: Readonly<Record<string, unknown>>): QueryValue => {
	const child = queryOver(Partition)
	const k = p["k"]
	const two = (first: (r: RuleValue) => unknown, second: (r: RuleValue) => unknown): QueryValue =>
		child.rule(first).rule(second)
	switch (c) {
		case "the parent's own row":
			return child.rule((r: RuleValue) => r.match(R, { k }).find({ x: 1 }))
		case "the parent's own row where S holds none":
			return child.rule((r: RuleValue) => r.match(R, { k }).where(r.not(S, { k })).find({ x: 1 }))
		case "an unwitnessed read":
			return two(
				(r) => r.match(S, { k }).find({ x: 1 }),
				(r) =>
					r
						.match(Code, { k, code: varsOver(Code, "unwitnessed")["code"] })
						.where(r.not(S, { k }))
						.find({ x: 2 })
			)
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
		case "a gap":
			return two(
				(r) => r.match(S, { k }).find({ x: 1 }),
				(r) => r.match(R, { k }).where(r.not(S, { k }), r.not(D, { k })).find({ x: 2 })
			)
		case "a chain of three":
			return child
				.rule((r: RuleValue) => r.match(S, { k }).find({ x: 1 }))
				.rule((r: RuleValue) =>
					r
						.match(Code, { k, code: varsOver(Code, "chained")["code"] })
						.where(r.not(S, { k }))
						.find({ x: 2 })
				)
				.rule((r: RuleValue) =>
					r.match(R, { k }).where(r.not(S, { k }), r.not(Code, { k })).find({ x: 3 })
				)
		case "a joined arm":
			return two(
				(r) =>
					r
						.match(Code, { k, code: varsOver(Code, "joined")["code"] })
						.match(S, { k })
						.find({ x: 1 }),
				(r) => r.match(R, { k }).where(r.not(Code, { k })).find({ x: 2 })
			)
		case "edullm coding":
			return two(
				(r) => r.match(Code, { k, code: varsOver(Code, "coded")["code"] }).find({ x: 1 }),
				(r) => r.match(R, { k }).where(r.not(Code, { k })).find({ x: 2 })
			)
		case "qti-pie openness": {
			const at = { a: p["a"], b: p["b"] }
			return two(
				(r) => r.match(Open, at).find({ open: true }),
				(r) => r.match(Control, at).where(r.not(Open, at)).find({ open: false })
			)
		}
		case "twice":
			return two(
				(r) => r.match(R, { k }).find({ x: 1 }),
				(r) => r.match(R, { k }).find({ x: 2 })
			)
	}
}

/** The child's rules in the program, each a body over `r`, as `childOf` builds them. */
const bodiesOf = (c: PartitionChild): Arr.NonEmptyReadonlyArray<string> => {
	switch (c) {
		case "the parent's own row":
			return ["match(R, { k: p.k }).find({ x: 1 })"]
		case "the parent's own row where S holds none":
			return ["match(R, { k: p.k }).where(r.not(S, { k: p.k })).find({ x: 1 })"]
		case "an unwitnessed read":
			return [
				"match(S, { k: p.k }).find({ x: 1 })",
				'match(Code, { k: p.k, code: v(Code, "unwitnessed").code }).where(r.not(S, { k: p.k })).find({ x: 2 })'
			]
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
		case "a gap":
			return [
				"match(S, { k: p.k }).find({ x: 1 })",
				"match(R, { k: p.k }).where(r.not(S, { k: p.k }), r.not(D, { k: p.k })).find({ x: 2 })"
			]
		case "a chain of three":
			return [
				"match(S, { k: p.k }).find({ x: 1 })",
				'match(Code, { k: p.k, code: v(Code, "chained").code }).where(r.not(S, { k: p.k })).find({ x: 2 })',
				"match(R, { k: p.k }).where(r.not(S, { k: p.k }), r.not(Code, { k: p.k })).find({ x: 3 })"
			]
		case "a joined arm":
			return [
				'match(Code, { k: p.k, code: v(Code, "joined").code }).match(S, { k: p.k }).find({ x: 1 })',
				"match(R, { k: p.k }).where(r.not(Code, { k: p.k })).find({ x: 2 })"
			]
		case "edullm coding":
			return [
				'match(Code, { k: p.k, code: v(Code, "coded").code }).find({ x: 1 })',
				"match(R, { k: p.k }).where(r.not(Code, { k: p.k })).find({ x: 2 })"
			]
		case "qti-pie openness":
			return [
				"match(Open, { a: p.a, b: p.b }).find({ open: true })",
				"match(Control, { a: p.a, b: p.b }).where(r.not(Open, { a: p.a, b: p.b })).find({ open: false })"
			]
		case "twice":
			return ["match(R, { k: p.k }).find({ x: 1 })", "match(R, { k: p.k }).find({ x: 2 })"]
	}
}

/** The parent a case's child is attached under: the session's control, a derived relation, or R's keys. */
const parentOf = (c: PartitionChild): "controls" | "parent" =>
	c === "qti-pie openness" ? "controls" : "parent"

/**
 * The class the types decline where the engine proves it: a query matched beside a negation, of itself or of the
 * relation its head is read from (see the header).
 */
const stricter = (c: PartitionChild): boolean =>
	c === "negated query" || c === "negated through a query's origins"

/** Whether the engine proves a case's child exactly one per parent: its attachment's delivery, compiled as an array. */
const engineOne = (c: PartitionChild): boolean => {
	const q =
		parentOf(c) === "controls"
			? queryOver(Partition).rule((r: RuleValue) => {
					const { a, b } = varsOver(Control, "parent")
					return r.match(Control, { a, b }).find({ a, b })
				})
			: queryOver(Partition).rule((r: RuleValue) => {
					const { k } = varsOver(R, "parent")
					return r.match(R, { k }).find({ k })
				})
	const attached = q.attach("x", (p: Readonly<Record<string, unknown>>) => childOf(c, p), "array")
	const template = succeeded(
		compileTemplate(attached, undefined, testCompile),
		`${c}: the case compiles`
	)
	return (
		defined(
			Option.getOrUndefined(
				Arr.findFirst(
					topoOrder(template.analyzed),
					(n: RelNode): n is NodeOf<"Attach"> => n.kind === "Attach" && n.name === "x"
				)
			),
			"the attachment"
		).delivered === "one"
	)
}

/** The refusal the types state of the one child over a child they do not prove exactly one per parent. */
const refusal = "the one child needs a child the evidence proves exactly one per parent"

/** A cell's lines: its attachment stated the one child, under the refusal where the types do not prove it. */
const cellLines = (c: PartitionChild, index: number): ReadonlyArray<string> => {
	const directive =
		engineOne(c) && !stricter(c) ? [] : [`\t\t// @ts-expect-error -- refusal: ${refusal}`]
	return [
		`// ${c}`,
		`export const c${index} = ${parentOf(c)}.attach(`,
		'\t"x",',
		"\t(p) =>",
		...directive,
		"\t\tquery(Partition)",
		...Arr.map(bodiesOf(c), (body) => `\t\t.rule((r) => r.${body})`),
		',\n\t"one"',
		")",
		""
	]
}

/** The program's prelude (test/support/programs/partition-arms.ts). */
const prelude = await Effect.runPromise(preludeAt("test/support/programs/partition-arms.ts"))

/** The schema, the parents and the queries every cell's child reads, the batch's own. */
const header = `export const R = relation("R", { k: int4, flag: bool, n: int4 }, ["k"])
export const S = relation("S", { k: int4, flag: bool }, ["k"])
export const By = closed.ordered("By", ["candidate", "event"])
export const End = relation("End", { k: int4, by: closedId(By) }, ["k"])
export const Code = relation("Code", { k: int4, code: int4 }, ["k"])
export const Session = relation("Session", { a: int4, b: int4, open: bool }, ["a", "b"])
export const Base = schema("PartitionBase", [R, S, By, End, Code, Session], [])
export const D = derived(
	"D",
	query(Base).rule((r) => {
		const { k } = v(R, "d")
		return r.match(R, { k, flag: true }).find({ k })
	})
)
export const Control = derived(
	"Control",
	query(Base).rule((r) => {
		const { a, b } = v(Session, "control")
		return r.match(Session, { a, b }).find({ a, b })
	})
)
export const Open = derived(
	"Open",
	query(Base).rule((r) => {
		const { a, b } = v(Session, "opened")
		return r.match(Session, { a, b, open: true }).find({ a, b })
	})
)
export const Partition = schema.extend([Base], "Partition", [D, Control, Open], [])
export const flagged = query(Partition).rule((r) => {
	const { k } = v(R, "flagged")
	return r.match(R, { k, flag: true }).find({ k })
})
export const sKeys = query(Partition).rule((r) => {
	const { k } = v(S, "keys")
	return r.match(S, { k }).find({ k })
})
export const parent = query(Partition).rule((r) => {
	const { k } = v(R, "parent")
	return r.match(R, { k }).find({ k })
})
export const controls = query(Partition).rule((r) => {
	const { a, b } = v(Control, "parent")
	return r.match(Control, { a, b }).find({ a, b })
})
`

/** The program over a batch's cells, its imports read through its prelude as `entry` reaches it. */
export const partitionProgram = (
	cells: Arr.NonEmptyReadonlyArray<PartitionChild>,
	entry: Entry
): Program => [
	preludeModule(
		"index.ts",
		"// Generated by test/types/evidence/partition-arms.ts: the one child over a child of rules that may partition its parent.",
		preludeFrom(prelude, entry),
		[
			{ owner: batchOwned, lines: Str.split(header, "\n") },
			...Arr.map(cells, (c, at) => ({ owner: caseOwned(at), lines: cellLines(c, at) }))
		]
	)
]
