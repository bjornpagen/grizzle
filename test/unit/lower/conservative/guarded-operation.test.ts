/**
 * The sharing rewrite evaluates a partial operation only where its guard holds (lower/conservative/expr/share.ts
 * Hazard): a remainder, a quotient or a narrowing cast stands, with its proof (ir/proof.ts OperationProof), only in
 * the branch of the Logic.when whose guard its proof rests on, and renders natively (lower/conservative/expr/index.ts
 * lowerScalar), raising where its precondition fails (22012, 22003). A CASE evaluates its arm only where its condition
 * holds; AND and OR promise no order of their operands, as PostgreSQL splits a qual into conjuncts it orders by cost
 * (createplan.c order_qual_clauses) and pushes apart. So a boolean `cond(g, P, false)` whose THEN arm P holds such an
 * operation stays a conditional: as `g AND P` it would evaluate P where g fails. The red (neon-r2 lower-conservative#11):
 * #cond counted only a declared call as raising, and reduced `Logic.when(Num.nonzero(n), (x) => m % x = 0, false)` to
 * `n <> 0 AND m % n = 0`.
 *
 * The box: a generated boolean of Gen (share.fixtures.ts installationOfBoolean), `Logic.when(guard, (x) => P(x), k)`,
 * the guard Num.nonzero of a row's integer under a remainder or a quotient, or Num.within of a row's big integer under
 * its narrowing to an integer, P a comparison of that operation to a literal, and k a boolean literal, true or false,
 * the arm a connective would join P to by OR or by AND; the rewrite taken over the term whole, each split it may take
 * accepted (a size that never refuses).
 *
 * Property, per case: no partial operation of the rewritten term is evaluated on any evaluation of the term outside a
 * conditional's arm: every one stands below a conditional's THEN or ELSE arm, never only below connectives, operations
 * and conditions from the term's root. Oracle: specification, PostgreSQL evaluates a CASE's arm only where its condition
 * holds, and a connective's operands in an order of its own. Kill: #cond joins an arm that refuses nothing to its
 * condition, a partial operation's among them, as it did.
 *
 * Features: a remainder, a quotient, a narrowing cast, a false ELSE arm, a true ELSE arm.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { boolean, element, finite, type Gen, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import type { ScalarExpr } from "#compiler/ir/expr.ts"
import { FieldNumbers, sharedExpr } from "#compiler/lower/conservative/expr/share.ts"
import { bool, int4, int8 } from "#compiler/public/fields.ts"
import { closedLeaf } from "#compiler/runtime/write/fill.ts"
import { computeCore as C } from "#compiler/scalar/compute/builders.ts"
import {
	countedWorld,
	generatedExpr,
	installationOfBoolean
} from "#test/unit/lower/conservative/share.fixtures.ts"

type Operation = "a remainder" | "a quotient" | "a narrowing cast"

type Feature = Operation | "a false ELSE arm" | "a true ELSE arm"

/** Two partial operations under one guard, compared, and whether their ELSE arms are equal. */
interface GuardedCase {
	readonly operation: Operation
	readonly otherwise: number
	readonly equalElse: boolean
}

const guardedCaseGen: Gen<GuardedCase> = (s) => ({
	operation: s.draw(element(["a remainder", "a quotient", "a narrowing cast"] as const)),
	otherwise: s.draw(int(-2, 2)),
	equalElse: s.draw(boolean)
})

/**
 * The case's term over Gen's row, the boolean of
 * `Logic.when(guard, (x) => op(m, x), a) = Logic.when(guard, (x) => op(id, x), b)`,
 * op(over, x) the remainder or the quotient of `over` by x, or x narrowed to an integer whatever `over`, `b` `a`
 * where the ELSE arms are equal and `a + 1` where not, so a split on the guard, which the term reads twice,
 * makes `cond(guard, op(m, n) = op(id, n), a = b)`, its ELSE arm a constant.
 */
const termOf =
	(gc: GuardedCase) =>
	(row: Readonly<Record<string, unknown>>): unknown => {
		const a = C.literal(int4, gc.otherwise)
		const b = C.literal(int4, gc.equalElse ? gc.otherwise : gc.otherwise + 1)
		const guarded = (over: unknown, otherwise: unknown): unknown => {
			switch (gc.operation) {
				case "a remainder":
					return C.when(C.nonzero(row["n"]), (x: unknown) => C.mod(over, x), otherwise)
				case "a quotient":
					return C.when(
						C.nonzero(row["n"]),
						(x: unknown) => C.div(over, x),
						C.mul(otherwise, C.literal(int4, 1))
					)
				case "a narrowing cast":
					return C.when(
						C.within(C.cast(row["n"], int8), -1000n, 1000n),
						(x: unknown) => C.cast(x, int4),
						otherwise
					)
			}
		}
		return C.cond(
			C.eq(guarded(row["m"], a), guarded(row["id"], b)),
			C.literal(bool, true),
			C.literal(bool, false)
		)
	}

/** Whether `e` is a partial operation, standing with the proof of its precondition (ir/expr.ts PartialOp). */
const partial = (e: ScalarExpr): boolean => "proof" in e

/**
 * The partial operations of `e` some evaluation of `e` evaluates outside every conditional's arm: `e`'s own, and those
 * of each argument but a conditional's arms, a connective's operands each among them.
 */
const exposed = (e: ScalarExpr): ReadonlyArray<string> => [
	...(partial(e) ? [e.id] : []),
	...Arr.flatMap(e.kind === "cond" ? [e.args[0]] : e.args, exposed)
]

/** The sharing rewrite evaluates a partial operation only where its guard holds. */
export const theSharingRewriteEvaluatesAPartialOperationOnlyWhereItsGuardHolds = property.exhaust(
	finite(guardedCaseGen),
	{
		needs: {},
		situations: [
			"a remainder",
			"a quotient",
			"a narrowing cast",
			"a false ELSE arm",
			"a true ELSE arm"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: Case<Feature>) => (gc) =>
			Effect.sync(() => {
				k.note(gc.operation)
				k.note(gc.equalElse ? "a true ELSE arm" : "a false ELSE arm")
				const installation = installationOfBoolean(countedWorld(1, 1), (_, row) => termOf(gc)(row))
				const term = generatedExpr(installation, "g")
				assert.deepEqual(
					exposed(term),
					[],
					"the term evaluates its partial operation in its arm alone"
				)
				const rewritten = sharedExpr(term, {
					closed: installation.names.closedRelations,
					host: closedLeaf(installation.names.closedIndex),
					size: () => 0,
					numbers: new FieldNumbers()
				})
				assert.deepEqual(
					exposed(rewritten),
					[],
					"the rewrite evaluates a partial operation in a conditional's arm alone"
				)
			}),
		oracle: {
			kind: "specification",
			name: "PostgreSQL evaluates a CASE's arm only where its condition holds, a connective's operands in its own order"
		},
		box: "each partial operation, a remainder, a quotient or a narrowing cast, at ELSE arms of -2 to 2, equal or not",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/conservative/expr/share.ts",
				original: '\t\t\t\tif (value !== undefined && this.#hazardOf(other) === "total") {\n',
				replacement: "\t\t\t\tif (value !== undefined && this.#droppable(other)) {\n",
				why: "#cond counts a declared call alone as raising, as it did: the split on the guard reduces `cond(n <> 0, m % n = id % n, false)` to `n <> 0 AND m % n = id % n`, whose remainders a connective may evaluate where n is 0, and the search fails."
			}
		]
	}
)
