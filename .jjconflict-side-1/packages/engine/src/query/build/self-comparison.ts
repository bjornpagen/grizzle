import { allenBit, emptyAllenMask, parseAllenMask } from "#compiler/allen/mask.ts"
import { allenRelations } from "#compiler/core/allen.ts"
import { orThrow } from "#compiler/core/canonical.ts"
import type { Malformation } from "#compiler/core/causes.ts"
import { descText, type ExprDesc, exprChildren, mapExpr } from "#compiler/ir/desc.ts"

/** The one leaf ownParts reads every term an expression holds and every leaf it is as: a variable no rule names. */
const hole: ExprDesc = { kind: "var", var: "" }

/**
 * The identity text of what an expression states of its own: its kind and every part but its terms, each term it holds
 * read as one hole (a compute's function and scale, a cast's type, a comparison's operator, an Allen mask, an in's
 * values, a closed relation's name).
 */
const ownParts = (e: ExprDesc): string =>
	orThrow(descText(mapExpr(e, { leaf: () => hole, term: () => hole, source: (s) => s })))

/**
 * Whether two terms are one term, which every row gives one value: the same rule variable, parent column or parameter,
 * literals of one text, or one operation over terms that are one term pairwise, a Logic.when branch's parameter read as
 * its subject (GuardedDesc, a stand-in). A closed relation's payload at one key is one term, one fact's field, as main ruled
 * (2026-12-02). A term that may take two values on a row is no
 * term with itself: a declared function's call, which may be volatile, and a relation's existence or absence, a filter
 * rather than a value; so is a check's field and VALUE, which no rule reads.
 */
const oneTerm = (a: ExprDesc, b: ExprDesc): boolean => {
	if (a.kind === "guarded") {
		return oneTerm(a.arg, b)
	}
	if (b.kind === "guarded") {
		return oneTerm(a, b.arg)
	}
	switch (a.kind) {
		case "var":
			return b.kind === "var" && a.var === b.var
		case "parent":
			return b.kind === "parent" && a.column === b.column
		case "param":
			return b.kind === "param" && a.name === b.name
		case "literal":
			return b.kind === "literal" && orThrow(descText(a)) === orThrow(descText(b))
		case "field":
		case "value":
		case "call":
		case "absent":
		case "exists":
			return false
		case "compute":
		case "cast":
		case "base":
		case "retype":
		case "cond":
		case "cases":
		case "variant":
		case "when":
		case "compare":
		case "between":
		case "in":
		case "and":
		case "or":
		case "not":
		case "allen":
		case "pointIn":
		case "closedAt":
		case "closedRow":
		case "closedHas": {
			const left = exprChildren(a)
			const right = exprChildren(b)
			return (
				b.kind === a.kind &&
				ownParts(a) === ownParts(b) &&
				left.length === right.length &&
				left.every((c, i) => {
					const other = right[i]
					return other !== undefined && oneTerm(c.term, other.term)
				})
			)
		}
	}
}

/**
 * The name a self-comparison's sentence gives its term: a variable's, a parameter's or a parent column's, a closed
 * relation's payload by its relation and field, or its kind.
 */
const termName = (e: ExprDesc): string =>
	e.kind === "guarded"
		? termName(e.arg)
		: e.kind === "var"
			? `variable ${e.var}`
			: e.kind === "param"
				? `parameter ${e.name}`
				: e.kind === "parent"
					? `parent variable ${e.column}`
					: e.kind === "closedAt"
						? `${e.relation}.at(${e.field}, …)`
						: `a ${e.kind} term`

/**
 * The self-comparison `e` is (Malformation selfComparison), none where it is no comparison or compares two terms: an
 * eq, ne, lt, le, gt or ge of one term (oneTerm), a between whose argument is one term with a bound, or an r.allen of one
 * term under a mask that holds a relation, true of every row where the mask holds equals and false of every row where it
 * does not. An r.allen of a term that is no range is refused by r.allen itself, before its rule is found.
 *
 * The spelling of what the author wrote reads it of each term it spells (walk.ts spellExpr), and so of no rule grizzle
 * writes. It is refused, never simplified away, as main ruled (2026-12-02): serving's drawn r.allen(v2, before, v2)
 * holds of no row, and PostgreSQL, which reads no range operator of a column with itself as false, scanned every page of
 * the relation for it (test/pg/physical/serving.test.ts, 148 pages past the page law's 4).
 */
export const selfComparison = (e: ExprDesc): Malformation | undefined => {
	if (e.kind === "compare") {
		return oneTerm(e.left, e.right)
			? {
					kind: "selfComparison",
					term: termName(e.left),
					comparison: { kind: "compare", op: e.op }
				}
			: undefined
	}
	if (e.kind === "between") {
		const low = oneTerm(e.arg, e.low)
		const high = oneTerm(e.arg, e.high)
		return low || high
			? {
					kind: "selfComparison",
					term: termName(e.arg),
					comparison: { kind: "between", bound: low && high ? "both" : low ? "low" : "high" }
				}
			: undefined
	}
	if (e.kind === "allen") {
		const mask = parseAllenMask(e.mask)
		return mask !== undefined && mask !== emptyAllenMask && oneTerm(e.left, e.right)
			? {
					kind: "selfComparison",
					term: termName(e.left),
					comparison: {
						kind: "allen",
						relations: allenRelations.filter((r) => (mask & allenBit(r)) !== 0)
					}
				}
			: undefined
	}
	return undefined
}
