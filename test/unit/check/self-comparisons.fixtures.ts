/** What the property of self-comparisons.test.ts reads: its box, its model and the compile of each case. */

import * as Result from "@bjornpagen/grizzle-text/base/result"
import { Array as Arr, String as Str } from "effect"
import { checkQuery } from "#compiler/check/index.ts"
import { catchCompileError } from "#compiler/core/canonical.ts"
import { malformationText } from "#compiler/core/causes.ts"
import { queryInput } from "#compiler/program/input.ts"
import { ALLEN } from "#compiler/public/allen.ts"
import { Num } from "#compiler/public/compute.ts"
import { closedId, int4, range } from "#compiler/public/fields.ts"
import { v } from "#compiler/public/query.ts"
import { closed, relation, schema } from "#compiler/public/schema.ts"
import { queryOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { succeeded } from "#test/support/assert.ts"
import { checking, checkOptions } from "#test/support/policy.ts"

/**
 * A scalar term a comparison reads: the variables x and y, at R's a and b, the parameter p, the compute x + 1, C's
 * payload v at R's key k, c, NULL where C holds no fact at k, and c + 1, each built anew where it is read, and the
 * literal 1, which stands only where a term is met.
 */
type ScalarTerm = "x" | "y" | "p" | "x + 1" | "c" | "c + 1" | 1

/** A range term an r.allen reads: the variables s and t, at R's s and t, and the parameter w. */
type RangeTerm = "s" | "t" | "w"

/** An Allen mask a case states: before, which equals is not; equals; and intersects, which holds equals. */
type Mask = "before" | "equals" | "intersects"

/** The comparison operators. */
type Op = "eq" | "ne" | "lt" | "le" | "gt" | "ge"

/** Where a case's comparison stands: a conjunct of the where, or a disjunct beside another under r.or. */
type Placed = "where" | "under or"

/** A case: one comparison of the box, placed (Placed). */
export type Comparison = { readonly placed: Placed } & (
	| {
			readonly kind: "compare"
			readonly op: Op
			readonly left: ScalarTerm
			readonly right: ScalarTerm
	  }
	| {
			readonly kind: "between"
			readonly arg: ScalarTerm
			readonly low: ScalarTerm
			readonly high: ScalarTerm
	  }
	| {
			readonly kind: "allen"
			readonly left: RangeTerm
			readonly mask: Mask
			readonly right: RangeTerm
	  }
)

const leading: ReadonlyArray<ScalarTerm> = ["x", "y", "p", "x + 1", "c", "c + 1"]
const met: ReadonlyArray<ScalarTerm> = [...leading, 1]
const ranges: ReadonlyArray<RangeTerm> = ["s", "t", "w"]
const ops: ReadonlyArray<Op> = ["eq", "ne", "lt", "le", "gt", "ge"]
const masks: ReadonlyArray<Mask> = ["before", "equals", "intersects"]
const placements: ReadonlyArray<Placed> = ["where", "under or"]

/**
 * Every case of the box (Comparison): each operator over a leading term and a met one, each between of a leading term
 * and two met bounds, and each r.allen of two range terms under each mask, each placed both ways.
 */
export const comparisons: ReadonlyArray<Comparison> = Arr.flatMap(placements, (placed) => [
	...Arr.flatMap(ops, (op) =>
		Arr.flatMap(leading, (left) =>
			Arr.map(met, (right): Comparison => ({ placed, kind: "compare", op, left, right }))
		)
	),
	...Arr.flatMap(leading, (arg) =>
		Arr.flatMap(met, (low) =>
			Arr.map(met, (high): Comparison => ({ placed, kind: "between", arg, low, high }))
		)
	),
	...Arr.flatMap(ranges, (left) =>
		Arr.flatMap(masks, (mask) =>
			Arr.map(ranges, (right): Comparison => ({ placed, kind: "allen", left, mask, right }))
		)
	)
])

/** What a value and itself give under each operator. */
const selfHolds: Readonly<Record<Op, boolean>> = {
	eq: true,
	ne: false,
	lt: false,
	le: true,
	gt: false,
	ge: true
}

/** Whether a term reads C's payload, NULL where C holds no fact at R's k. */
const nullable = (t: ScalarTerm): boolean => t === "c" || t === "c + 1"

/**
 * What a refusal states of a term NULL at a key C holds no fact at: that it reads C so, and, where the comparison is
 * true of every value, that it states the key is held, which C.has states.
 */
const nulls = (t: ScalarTerm, holds: boolean): string =>
	nullable(t) ? `, unheld at C${holds ? ", naming C.has(k…)" : ""}` : ""

/**
 * The model: a comparison is refused exactly where it compares one term with itself, the same variable, parameter,
 * payload read or compute of one term, and its refusal states what the term's type decides of it: an operator's result
 * on every value, the bound a between's argument is, and whether an r.allen's mask holds equals, the one relation a
 * range has to itself; where the term reads C's payload, NULL at a key no fact of C holds, it states so, and names
 * C.has where the comparison is true of every value, which then states that the key is held. Anything else is admitted.
 */
export const expected = (c: Comparison): string => {
	switch (c.kind) {
		case "compare":
			return c.left === c.right
				? `${c.op} of one term, ${selfHolds[c.op] ? "true" : "false"}${nulls(c.left, selfHolds[c.op])}`
				: "admitted"
		case "between": {
			const low = c.arg === c.low
			const high = c.arg === c.high
			return low || high
				? `between at its ${low && high ? "both" : low ? "low" : "high"} bound${nulls(c.arg, low && high)}`
				: "admitted"
		}
		case "allen":
			return c.left === c.right
				? `allen of one range, ${c.mask === "before" ? "false" : "true"}`
				: "admitted"
	}
}

const K = closed.ordered("K", ["k0", "k1"])
/** A payload v at k0 alone, so C.at("v", k) is NULL where k is k1. */
const C = closed.relation("C", { k: closedId(K), v: int4 }, ["k"], [{ k: "k0", v: 1 }])
const R = relation(
	"R",
	{ id: int4, a: int4, b: int4, s: range(int4), t: range(int4), k: closedId(K) },
	["id"]
)
const Comparisons = schema("Comparisons", [K, C, R], [])
const checked = checking(Comparisons)

/**
 * The compile of `c`'s query under the box's schema, as the model states it (expected), or the refusal it met: r.find's,
 * which reads the rule the author spells (query/build/self-comparison.ts), or else the checker's.
 */
export const outcomeOf = (c: Comparison): string => {
	const built = catchCompileError(() =>
		queryOver(Comparisons).rule((q: RuleValue) => {
			const i = v(R, "i").id
			const x = v(R, "x").a
			const y = v(R, "y").b
			const s = v(R, "s").s
			const t = v(R, "t").t
			const k = v(R, "k").k
			/**
			 * A term as a comparison led by `leading` reads it: the literal a bigint beside x + 1 and c + 1, whose sums are
			 * wider than int4.
			 */
			const scalar = (term: ScalarTerm, leading: ScalarTerm): unknown =>
				term === "x"
					? x
					: term === "y"
						? y
						: term === "p"
							? q.param("p", int4)
							: term === "x + 1"
								? Num.add(x, 1)
								: term === "c"
									? C.at("v", k)
									: term === "c + 1"
										? Num.add(C.at("v", k), 1)
										: leading === "x + 1" || leading === "c + 1"
											? 1n
											: term
			const ranged = (term: RangeTerm): unknown =>
				term === "s" ? s : term === "t" ? t : q.param("w", R.fields.s)
			const compared =
				c.kind === "compare"
					? q[c.op](scalar(c.left, c.left), scalar(c.right, c.left))
					: c.kind === "between"
						? q.between(scalar(c.arg, c.arg), scalar(c.low, c.arg), scalar(c.high, c.arg))
						: q.allen(ranged(c.left), ALLEN[c.mask], ranged(c.right))
			return q
				.match(R, { id: i, a: x, b: y, s, t, k })
				.where(c.placed === "where" ? compared : q.or([compared, q.eq(i, 0)]))
				.find({ i })
		})
	)
	const result = Result.flatMap(built, (query) =>
		checkQuery(
			checked,
			succeeded(queryInput(query), "the comparison's query").desc,
			checkOptions("self-comparisons")
		)
	)
	if (result.ok) {
		return "admitted"
	}
	const reason = result.error.reason
	if (reason._tag !== "MalformedDescription" || reason.what.kind !== "selfComparison") {
		return `refused otherwise: ${reason._tag}`
	}
	const refused = reason.what.comparison
	/** Whether the sentence states the comparison true of every value, as the type decides it (causes.ts selfHolds). */
	const holds = Str.includes("so it is true")(malformationText(reason.what)) ? "true" : "false"
	const unheld =
		reason.what.unheld.length === 0
			? ""
			: `, unheld at ${Arr.join(reason.what.unheld, ", ")}${Str.includes("C.has(k…)")(malformationText(reason.what)) ? ", naming C.has(k…)" : ""}`
	switch (refused.kind) {
		case "compare":
			return `${refused.op} of one term, ${holds}${unheld}`
		case "between":
			return `between at its ${refused.bound} bound${unheld}`
		case "allen":
			return `allen of one range, ${holds}${unheld}`
	}
}
