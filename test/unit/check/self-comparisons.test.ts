/**
 * A comparison of a term with itself, whose result the term's type decides on every row, is refused (core/causes.ts
 * Malformation selfComparison, check/checker.ts RuleCheck #selfCompared): an eq, ne, lt, le, gt or ge of one term, a
 * between whose argument is its low or high bound, and an r.allen of one range under any mask; a comparison of two
 * terms is admitted. A closed relation's payload at one key is one term, NULL where no fact holds the key, and so is a
 * strict operation over it: its comparison true of every value states that the key is held, and its refusal names
 * C.has(k…). serving's drawn r.allen(v2, before, v2) held no row and scanned every page of its relation, and main ruled
 * it refused, payload reads with it (2026-12-02).
 *
 * Oracle: the model of self-comparisons.fixtures.ts (expected): refused exactly where the operands are one term, the
 * same variable, parameter, payload read or compute of one term, its refusal stating what the type decides, and where
 * the term reads C's payload, that it is NULL at a key C holds no fact at and, where the comparison is true of every
 * value, C.has.
 *
 * Features: refused by a variable, by a parameter, by a compute term, by a payload read, by an operation over a payload
 * read and by a range; refused naming C.has; refused under r.or; admitted, two terms.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, String as Str } from "effect"
import {
	type Comparison,
	comparisons,
	expected,
	outcomeOf
} from "#test/unit/check/self-comparisons.fixtures.ts"

type Feature =
	| "refused, one variable"
	| "refused, one parameter"
	| "refused, one compute term"
	| "refused, one payload read"
	| "refused, one operation over a payload read"
	| "refused, naming C.has"
	| "refused, one range"
	| "refused, under r.or"
	| "admitted, two terms"

const [first, ...rest] = comparisons
const box: ReadonlyArray<Comparison> & Readonly<{ 0: Comparison }> =
	first === undefined ? assert.fail("the box holds a comparison") : [first, ...rest]

/** The term a refused case compares with itself. */
const selfTerm = (c: Comparison): string => (c.kind === "between" ? String(c.arg) : String(c.left))

/** A comparison of a term with itself is refused, exactly where its operands are one term, stating what its type decides. */
export const aComparisonOfATermWithItselfIsRefusedExactlyWhereItsOperandsAreOneTerm =
	property.exhaust(
		finite((source) => source.draw(element(box))),
		{
			needs: {},
			situations: [
				"refused, one variable",
				"refused, one parameter",
				"refused, one compute term",
				"refused, one payload read",
				"refused, one operation over a payload read",
				"refused, naming C.has",
				"refused, one range",
				"refused, under r.or",
				"admitted, two terms"
			] satisfies ReadonlyArray<Reached<Feature>>,
			check: (_, c: Case<Feature>) => (comparison) =>
				Effect.sync(() => {
					const model = expected(comparison)
					if (model === "admitted") {
						c.note("admitted, two terms")
					} else {
						const term = selfTerm(comparison)
						c.note(
							comparison.kind === "allen"
								? "refused, one range"
								: term === "p"
									? "refused, one parameter"
									: term === "x + 1"
										? "refused, one compute term"
										: term === "c"
											? "refused, one payload read"
											: term === "c + 1"
												? "refused, one operation over a payload read"
												: "refused, one variable"
						)
						if (Str.includes("C.has")(model)) {
							c.note("refused, naming C.has")
						}
						if (comparison.placed === "under or") {
							c.note("refused, under r.or")
						}
					}
					assert.equal(outcomeOf(comparison), model)
				}),
			oracle: {
				kind: "specification",
				name: "a comparison refused exactly where its operands are one term, with what the type decides of it"
			},
			box: "R(id, a, b, s, t, k) beside C(k, v), a payload at k0 of K(k0, k1): each eq, ne, lt, le, gt and ge of x, y, p, x + 1, C.at(v, k) or C.at(v, k) + 1 with those or 1; each between of one of them and two of those or 1; each r.allen of s, t or w with one of them under before, equals or intersects; each a conjunct of the where or a disjunct under r.or",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/check/checker.ts",
					original: "\t\tthis.#selfCompared()\n",
					replacement: "",
					why: "A self-comparison is admitted: r.eq(x, x), true of every row, and r.allen(s, before, s), false of every row, compile as filters."
				},
				{
					file: "packages/engine/src/check/checker.ts",
					original: '\t\t\treturn b.kind === "param" && a.cell === b.cell\n',
					replacement: "\t\t\treturn false\n",
					why: "A parameter is no term with itself: r.lt(p, p), false of every value, is admitted."
				},
				{
					file: "packages/engine/src/check/checker.ts",
					original: "\t\t\t\tvisit(c.term, locBelow(at, c.at))\n",
					replacement: "",
					why: "Only a comparison at a conjunct of the where is read: r.or([r.le(x, x), r.eq(i, 0)]), true of every row, is admitted."
				},
				{
					file: "packages/engine/src/check/checker.ts",
					original: '\t\t\t\t\t\tholds: (mask & allenBit("equals")) !== 0\n',
					replacement: "\t\t\t\t\t\tholds: false\n",
					why: "An r.allen of a range with itself under intersects, which holds equals and so every row, is refused as false of every row."
				},
				{
					file: "packages/engine/src/check/checker.ts",
					original:
						'\t\tcase "call":\n\t\tcase "absent":\n\t\tcase "exists":\n\t\t\treturn false\n',
					replacement:
						'\t\tcase "call":\n\t\tcase "absent":\n\t\tcase "exists":\n\t\tcase "closedAt":\n\t\t\treturn false\n',
					why: "A closed relation's payload is no term with itself: r.eq(C.at(v, k), C.at(v, k)), NULL where C holds no fact at k and true elsewhere, is admitted."
				},
				{
					file: "packages/engine/src/check/checker.ts",
					original: "\t\t\treturn [x.relation, ...x.args.flatMap(read)]\n",
					replacement: "\t\t\treturn x.args.flatMap(read)\n",
					why: "A payload read is a value on every row: r.ge(C.at(v, k), C.at(v, k)) is refused as true of every row, naming no C.has(k…)."
				},
				{
					file: "packages/engine/src/core/causes.ts",
					original: "\t\tif (unheld.length === 0) {\n",
					replacement: "\t\tif (true) {\n",
					why: "The nullable arm of the refusal is dropped: r.le(C.at(v, k) + 1, C.at(v, k) + 1), which states that C holds k, is refused naming no C.has(k…)."
				}
			]
		}
	)
