/**
 * What the property of delta-solved.test.ts reads: the definitions of the box over a place, its link and its marks,
 * each stored by its checked delta form at the place under the unit of the place, the variables each gained rule of
 * its upkeep states a computed equality solved for (analysis/theory/upkeep.ts withSolved, analysis/theory/unit.ts
 * solvedConjuncts), and those the rule restated gives.
 */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Option, Order } from "effect"
import type { InferredQuery, InferredRule, InferredStage } from "#compiler/ir/desc.ts"
import type { SchemaArtifacts } from "#compiler/program/schema.ts"
import { Logic, Num } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { derived, relation, schema, unit } from "#compiler/public/schema.ts"

/** A place, keyed by its document and its place; its one link, to a place of its document; and its marks, by number. */
const Doc = relation("Doc", { doc: int4, at: int4, v: int4 }, ["doc", "at"])
const Link = relation("Link", { doc: int4, at: int4, toAt: int4 }, ["doc", "at"])
const Mark = relation("Mark", { doc: int4, at: int4, n: int4, v: int4 }, ["doc", "at", "n"])

/** The base: the places, links and marks, in the unit of the place, the stored relation's own unit. */
const base = schema(
	"DeltaSolved",
	[Doc, Link, Mark],
	[unit("Place", { doc: int4, at: int4 }, "keyed")]
)

/**
 * A derived relation's definition, one rule, stored at the place by its checked delta form:
 *
 * - `previous number's mark`: each mark beside the mark numbered one less, delivered at the later number: ledger's
 *   SittingOrder, the earlier number solved from the later, the later computed from the earlier, an equality of the
 *   delta's own variables either way;
 * - `linked mark`: each place's value beside the value of its mark numbered one less than its link's target, the link
 *   read at the place's key, the mark's number solved from the target the link's key binds: a solution of a variable a
 *   key step binds, never one of the delta's own.
 */
export type Shape = "previous number's mark" | "linked mark"

export const shapeGen: Gen<Shape> = element<Shape>(["previous number's mark", "linked mark"])

/** The name of the case's derived relation. */
const derivedName = "Solved"

/** The derived relation of shape `shape` over the base. */
const derivedOf = (shape: Shape) => {
	switch (shape) {
		case "previous number's mark":
			return derived(
				derivedName,
				query(base).rule((r) => {
					const { doc, at, n, v: x } = v(Mark, "earlier")
					const { n: later, v: y } = v(Mark, "later")
					return r
						.match(Mark, { doc, at, n, v: x })
						.match(Mark, { doc, at, n: later, v: y })
						.where(Logic.eq(later, Num.add(n, 1)))
						.find({ doc, at, n: later, v: y, w: x })
				})
			)
		case "linked mark":
			return derived(
				derivedName,
				query(base).rule((r) => {
					const { doc, at, v: x } = v(Doc, "place")
					const { toAt } = v(Link, "link")
					const { n, v: w } = v(Mark, "mark")
					return r
						.match(Doc, { doc, at, v: x })
						.match(Link, { doc, at, toAt })
						.match(Mark, { doc, at, n, v: w })
						.where(Logic.eq(toAt, Num.add(n, 1)))
						.find({ doc, at, x, w })
				})
			)
	}
}

/** The case's schema: the base and above it the derived relation of its shape. */
export const solvedSchemaOf = (shape: Shape) =>
	schema.extend([base], "DeltaSolvedTop", [derivedOf(shape)], [])

/**
 * Each gained rule of the stored relation's upkeep, by the relation its delta reads, in name order, with the fields,
 * as relation.field by each variable's origin, it states a solution for, in order: `base(x) = CASE … END`, an index
 * qual of x's key (analysis/theory/unit.ts probeAt).
 */
type Stated = ReadonlyArray<readonly [string, ReadonlyArray<string>]>

/**
 * The solutions the rule restated gives (a specification): a gained rule states a solution for every variable its
 * closure from the delta's bindings binds by a computed equality, the variables its keys bind among what the equality
 * reads, so navigation reads every relation it reaches by a key.
 *
 * - `previous number's mark`: a write of a mark is read at either occurrence, the later number computed from the
 *   earlier one's or the earlier solved from the later's, Mark.n each way;
 * - `linked mark`: a write of a place reads the link at its key, whose target the mark's number is solved from, Mark.n;
 *   a write of a link solves the mark's number from its own target, Mark.n; a write of a mark computes the link's
 *   target, Link.toAt.
 */
export const statedOf = (shape: Shape): Stated => {
	switch (shape) {
		case "previous number's mark":
			return [["Mark", ["Mark.n", "Mark.n"]]]
		case "linked mark":
			return [
				["Doc", ["Mark.n"]],
				["Link", ["Mark.n"]],
				["Mark", ["Link.toAt"]]
			]
	}
}

/** The rules of a stage, its rules' and a union's input's and arms. */
const rulesOf = (stage: InferredStage): ReadonlyArray<InferredRule> => {
	switch (stage.kind) {
		case "rules":
			return stage.arms
		case "union":
			return [...rulesOf(stage.input), ...stage.arms]
		case "named":
			return rulesOf(stage.input)
		case "recursive":
		case "attach":
		case "order":
		case "take":
		case "approx":
			return []
	}
}

/** The solutions the installation states (`Stated`): the stored relation's delta form's gained rules, grouped by the
 * relation each one's delta reads, each rule's solved fields in order, the rules of one relation joined in order. */
export const statedIn = (artifacts: SchemaArtifacts): Stated | `other ${string}` => {
	const upkeep = Option.getOrUndefined(
		Arr.findFirst(artifacts.laws.theory.upkeeps, (u) => u.relation === derivedName)
	)
	if (upkeep?.form.kind !== "delta") {
		return `other ${upkeep?.form.kind ?? "no"} upkeep`
	}
	const gained: InferredQuery = upkeep.form.gained
	const by = new Map<string, Array<string>>()
	for (const rule of rulesOf(gained.stage)) {
		const [delta] = rule.matches
		if (delta?.source.kind !== "delta") {
			return "other a gained rule led by no delta"
		}
		const origins = new Map(Arr.map(rule.vars, (x) => [x.id, x.origin] as const))
		const solved = Arr.flatMap(rule.where, (c) => {
			if (c.kind !== "compare" || c.left.kind !== "base" || c.right.kind !== "when") {
				return []
			}
			const arg = c.left.arg
			const origin = arg.kind === "var" ? origins.get(arg.var) : undefined
			return origin === undefined ? [] : [`${origin.relation}.${origin.field}`]
		})
		by.set(delta.source.relation, [...(by.get(delta.source.relation) ?? []), ...solved])
	}
	return Arr.sort(
		[...by],
		Order.mapInput(Order.String, ([relation]: readonly [string, ReadonlyArray<string>]) => relation)
	)
}
