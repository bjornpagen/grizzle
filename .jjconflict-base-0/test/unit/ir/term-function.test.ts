/**
 * A term calls an immutable or a stable declared function, never a volatile one (ir/expr.ts TermFunction): the call
 * holds its volatility once, its function's, which its effects read (ownEffects). Its outside form (TableExpr) is
 * decoded by the same rule (ir/scalar-shape.ts tableExprShape): a call of a volatile function is refused, never read
 * back as a term under an immutable or stable effect of its own beside it.
 *
 * Property: over each function volatility, the outside form of a call of it decodes exactly where a term may call it,
 * and a call built over it is stable exactly where its function is.
 *
 * Oracle: the specification of a term's call (ir/expr.ts ExprSpecOver `call`): a function of its operands, so its
 * function is immutable or stable, and its effect its function's.
 *
 * Inputs, exhaustive: immutable, stable and volatile.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { admittedFunctionDigest } from "#compiler/core/fingerprint.ts"
import { type FunctionVolatility, functionVolatilities } from "#compiler/core/function.ts"
import { ExprId } from "#compiler/core/ids.ts"
import { builtExpr } from "#compiler/ir/expr.ts"
import { tableExprShape } from "#compiler/ir/scalar-shape.ts"
import { decodeWith } from "#compiler/ir/shape.ts"
import { plainType } from "#compiler/scalar/native.ts"

type Feature = "a term's function, decoded and built" | "a volatile function, refused"

/** A call's outside form, of a function of `volatility`, its effect immutable. */
const outsideCall = (volatility: FunctionVolatility) => ({
	id: ExprId("e#0"),
	kind: "call",
	args: [],
	type: plainType("int4"),
	nonNull: "returned",
	volatility: "immutable",
	deps: { params: [], nodes: [] },
	function: { name: "f", volatility, definition: admittedFunctionDigest("f's digest") },
	params: []
})

/** A call holds its function's volatility once: decoded where a term may call it, its effect its function's. */
export const aTermCallsAnImmutableOrStableFunctionWhoseVolatilityIsItsEffect = property.exhaust(
	finite((source) => source.draw(element(functionVolatilities))),
	{
		needs: {},
		situations: [
			"a term's function, decoded and built",
			"a volatile function, refused"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (volatility) =>
			Effect.sync(() => {
				const decoded = decodeWith(tableExprShape, outsideCall(volatility), "a call")
				if (volatility === "volatile") {
					c.note("a volatile function, refused")
					assert.ok(!decoded.ok, "the outside form of a call of a volatile function decodes")
					return
				}
				c.note("a term's function, decoded and built")
				assert.ok(decoded.ok, `the outside form of a call of a ${volatility} function is refused`)
				const call = builtExpr(
					{
						kind: "call",
						function: { name: "f", volatility, definition: admittedFunctionDigest("f's digest") },
						params: [],
						args: [],
						type: plainType("int4"),
						nonNull: "returned"
					},
					ExprId("e#0")
				)
				assert.equal(
					call.volatility,
					volatility,
					"a call's effect, against its function's volatility"
				)
			}),
		oracle: {
			kind: "specification",
			name: "a term's call: a function of its operands, its function immutable or stable and its effect its function's"
		},
		box: "a call of a declared function of each volatility, as its outside form and as built",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/scalar-shape.ts",
				original: '\tvolatility: S.literalsShape(["immutable", "stable"])\n})\n',
				replacement: "\tvolatility: S.literalsShape(functionVolatilities)\n})\n",
				why: "A term's function is decoded at any volatility: a call of a volatile function reads back as a term, its effect immutable beside it."
			},
			{
				file: "packages/engine/src/ir/expr.ts",
				original: "\t\t\treturn { volatility: spec.function.volatility }\n",
				replacement: '\t\t\treturn { volatility: "immutable" }\n',
				why: "A call's effect is no longer its function's: a call of a stable function is built immutable, so a statement reading it is planned as a constant of its operands."
			}
		]
	}
)
