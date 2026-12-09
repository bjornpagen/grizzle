/**
 * An equation with a concatenation types its concatenation as Text.concat types it (scalar/compute/typing.ts
 * concatTree), however it nests: each concatenation's second operand meets its own first, so `t = a || (b || c)` and
 * `t = (a || b) || c` admit exactly the concatenations Text.concat admits of the same tree; and the equation's left, as
 * every comparison's, is a term, never a bare literal.
 *
 * The box, exhausted: a concatenation of three parts in either bracketing, each part a text column or a column of a text
 * domain, which meets no other text; equated with a text column standing on either side, or with a bare literal on the
 * left, each a description typed as a compile types it. The oracle: the equation is typed exactly where Text.concat types its tree, whose text every text column
 * meets, and a bare literal on the left is refused.
 *
 * Features: either bracketing, a domain part refused by its own first operand, a typed equation, a literal standing
 * first refused.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import type { ExprDesc } from "#compiler/ir/desc.ts"
import {
	baseParams,
	spelledExpr,
	testDomain,
	testPg,
	type TestField,
	typeWith,
	v
} from "#test/support/unit/compute/support.ts"

type Feature =
	| "left bracketing"
	| "right bracketing"
	| "a domain part refused by its own first operand"
	| "a typed equation"
	| "a literal standing first refused"

/** A text domain of no predicate, which meets no text but its own. */
const Code = testDomain("Code", testPg.text, undefined)

const parts = { text: testPg.text, domain: Code } as const satisfies Readonly<
	Record<string, TestField>
>
type Part = keyof typeof parts

const box = finite((source) => ({
	bracketing: source.draw(element(["left", "right"] as const)),
	a: source.draw(element(["text", "domain"] as const)),
	b: source.draw(element(["text", "domain"] as const)),
	c: source.draw(element(["text", "domain"] as const)),
	whole: source.draw(element(["left", "right", "literal"] as const))
}))

/** A concatenation of two descriptions, as Text.concat states one. */
const concat = (a: ExprDesc, b: ExprDesc): ExprDesc => ({
	kind: "compute",
	fn: "concat",
	args: [a, b]
})

/** The tree of three parts in its bracketing, as a description: (a || b) || c, or a || (b || c). */
const treeOf = (bracketing: "left" | "right", a: ExprDesc, b: ExprDesc, c: ExprDesc): ExprDesc =>
	bracketing === "left" ? concat(concat(a, b), c) : concat(a, concat(b, c))

/** The columns a case's description reads: its three parts and the whole. */
const columnsOf = (drawn: { readonly a: Part; readonly b: Part; readonly c: Part }) =>
	({
		a: { kind: "column", type: parts[drawn.a].scalar },
		b: { kind: "column", type: parts[drawn.b].scalar },
		c: { kind: "column", type: parts[drawn.c].scalar },
		t: { kind: "column", type: testPg.text.scalar }
	}) as const

/** An equation with a concatenation types its concatenation as Text.concat does, and its left is a term. */
export const anEquationWithAConcatenationTypesItsConcatenationAsTextConcatDoesAndItsLeftIsATerm =
	property.exhaust(box, {
		box: "a concatenation of three text or text-domain columns in either bracketing, equated with a text column on either side or a bare literal on the left",
		needs: {},
		situations: [
			"left bracketing",
			"right bracketing",
			"a domain part refused by its own first operand",
			"a typed equation",
			"a literal standing first refused"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (drawn) =>
			Effect.sync(() => {
				c.note(drawn.bracketing === "left" ? "left bracketing" : "right bracketing")
				const part = (name: string, of: Part) => spelledExpr(v(name, parts[of]).expr)
				const cat = treeOf(
					drawn.bracketing,
					part("a", drawn.a),
					part("b", drawn.b),
					part("c", drawn.c)
				)
				const whole = spelledExpr(v("t", testPg.text).expr)
				const vars = columnsOf(drawn)
				const tree = typeWith(cat, vars, false, baseParams)
				const equated: ExprDesc =
					drawn.whole === "left"
						? { kind: "compare", op: "eq", left: whole, right: cat }
						: drawn.whole === "right"
							? { kind: "compare", op: "eq", left: cat, right: whole }
							: { kind: "compare", op: "eq", left: { kind: "literal", value: "abc" }, right: cat }
				const equation = typeWith(equated, vars, true, baseParams)
				if (drawn.whole === "literal") {
					c.note("a literal standing first refused")
					assert.ok(!equation.ok, "a bare literal standing first is refused")
					return
				}
				if (!tree.ok) {
					c.note("a domain part refused by its own first operand")
				}
				if (tree.ok) {
					c.note("a typed equation")
				}
				assert.equal(
					equation.ok,
					tree.ok,
					`the equation with ${drawn.bracketing} bracketing of ${drawn.a}, ${drawn.b}, ${drawn.c} is typed exactly where Text.concat types its tree`
				)
			}),
		oracle: {
			kind: "specification",
			name: "Text.concat's typing of the same tree, and a comparison's left a term"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/compute/typing.ts",
				original:
					"\t\t\tconst second = this.concatTree(argOf(desc, 1, here), childLoc(here, 1), first.type)\n",
				replacement:
					"\t\t\tconst second = this.concatTree(argOf(desc, 1, here), childLoc(here, 1), undefined)\n",
				why: "A concatenation's second operand meets nothing, so an equation admits a text domain beside a text where Text.concat of the same tree refuses it."
			},
			{
				file: "packages/engine/src/scalar/compute/typing.ts",
				original: '\t\t\tthis.standsFirst(whole, childLoc(at, desc.op, "left"))\n',
				replacement: "",
				why: "A bare literal stands first in an equation with a concatenation, which every other comparison refuses."
			},
			{
				file: "packages/engine/src/scalar/compute/typing.ts",
				original: "\t\t\tif (against !== undefined && !meets(against, type)) {\n",
				replacement: "\t\t\tif (against !== undefined && false) {\n",
				why: "A nested concatenation standing second meets nothing, so a || (b || c) over a text domain a is typed where Text.concat refuses it."
			}
		]
	})
