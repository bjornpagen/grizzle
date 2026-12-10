/**
 * A cast into numeric of no typmod, Type.cast(x, numeric), `x::numeric`, is the value's own numeric: the computed
 * numeric of the bound its operand proves (scalar/compute/typing.ts castTo, ownNumeric), never numeric's whole range.
 * A numeric(p, s) has its typmod dropped into the bound of p − s integer and s fraction digits, and a computed numeric
 * of a bound, numeric.within(digits, scale)'s, keeps its bound.
 *
 * The box, exhausted: numeric(p, s) for every precision 1 to 12 and scale 0 to p, and numeric.within(digits, scale) for
 * every digits 0 to 12 and scale 0 to 6, each cast into numeric. The oracle is the specification: the bound numeric(p,
 * s) states of every value it holds, PostgreSQL's numeric typmod, and the bound a computed numeric declares.
 *
 * Features: a numeric of a typmod, a computed numeric.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite, int, oneOf } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { numericBoundOf } from "#compiler/ir/scalar.ts"
import { computeCore } from "#compiler/scalar/compute/builders.ts"
import { succeeded } from "#test/support/assert.ts"
import {
	baseParams,
	field,
	spelledExpr,
	testPg,
	typeWith,
	v
} from "#test/support/unit/compute/support.ts"

type Feature = "a numeric of a typmod" | "a computed numeric"

/** An operand's type: numeric(p, s), or a computed numeric of a bound. */
type Source =
	| { readonly kind: "typmod"; readonly precision: number; readonly scale: number }
	| { readonly kind: "bound"; readonly digits: number; readonly scale: number }

const box = finite(
	oneOf<Source>([
		(source) => {
			const precision = source.draw(int(1, 12))
			return { kind: "typmod", precision, scale: source.draw(int(0, precision)) }
		},
		(source) => ({ kind: "bound", digits: source.draw(int(0, 12)), scale: source.draw(int(0, 6)) })
	])
)

/** The operand's field, and the bound its cast into numeric is of by the specification. */
const sourceOf = (s: Source) => {
	switch (s.kind) {
		case "typmod":
			return {
				operand: testPg.numericOf(s.precision, s.scale),
				bound: { digits: s.precision - s.scale, scale: s.scale },
				feature: "a numeric of a typmod" as const
			}
		case "bound":
			return {
				operand: field(
					{ kind: "computedNumeric", bound: { digits: s.digits, scale: s.scale } },
					"numeric"
				),
				bound: { digits: s.digits, scale: s.scale },
				feature: "a computed numeric" as const
			}
	}
}

/** A cast into numeric of no typmod is of the computed numeric of the bound its operand proves. */
export const aCastIntoNumericOfNoTypmodIsTheComputedNumericOfTheBoundItsOperandProves =
	property.exhaust(box, {
		box: "numeric(p, s) for every precision 1 to 12 and scale 0 to p, and numeric.within(digits, scale) for digits 0 to 12 and scale 0 to 6, each cast into numeric",
		needs: {},
		situations: ["a numeric of a typmod", "a computed numeric"] satisfies ReadonlyArray<
			Reached<Feature>
		>,
		check: (_, c: Case<Feature>) => (drawn) =>
			Effect.sync(() => {
				const { operand, bound, feature } = sourceOf(drawn)
				c.note(feature)
				const typed = succeeded(
					typeWith(
						spelledExpr(computeCore.cast(v("x", operand), testPg.toNumeric).expr),
						{ x: { kind: "column", type: operand.scalar } },
						false,
						baseParams
					)
				)
				assert.deepEqual(numericBoundOf(typed.root.actual), bound)
			}),
		oracle: {
			kind: "specification",
			name: "the bound numeric(p, s) states of its values, and the bound a computed numeric declares"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/compute/typing.ts",
				original:
					"\t\tif (sameScalarType(to, numericOwnLimits)) {\n\t\t\treturn this.ownNumeric(arg, at)\n\t\t}\n",
				replacement: "",
				why: "A cast into numeric of no typmod is of numeric's whole range, numericOwnLimits, whatever its operand proves: numeric(10, 2) cast into numeric is of numeric's own limits, not of its 8 integer and 2 fraction digits."
			}
		]
	})
