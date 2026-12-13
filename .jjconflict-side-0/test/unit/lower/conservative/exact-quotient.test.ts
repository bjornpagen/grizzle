/**
 * An IEEE 754 quotient's exact path reads each operand's exact value once, and a statement that names the quotient
 * twice prints it alike (lower/conservative/expr/total.ts exactQuotient): a float's exact value is its bits read apart
 * (sql/build.ts exactNumericOfDouble, a CASE over float8send's bytes and two power() calls), which the quotient's
 * division, remainder and signs read four times between them, so the path computes the two exact values in a fenced
 * row of their own and reads them by column, and the rounding of the value it computes from them in a fenced row after
 * it. No stage holds a binding of its own, which a statement would lift into a LATERAL item named afresh at each place
 * the quotient stands, so a set of facts groups by the quotient as its target prints it.
 *
 * The box: the guarded quotient of two columns of doubles or of reals (ieee.fixtures.ts render), and a query of
 * Floats(id, x, y) that finds `Num.div(x, y)`, a set of facts whose core groups by its targets. Property, per case:
 * the quotient's form reads float8send exactly twice as often as one operand's exact value does; the query compiles
 * with every promise its lowering makes kept (test/support/oracle/verify, factsShape among them). Oracle:
 * specification, a compound value bound once, printed alike wherever it stands. Kills: the dividend's exact value
 * named inline at each of its uses; the rounding bound inside the stage of the exact values, a binding a statement
 * lifts afresh at each place.
 *
 * Features: float8, float4.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite, type Gen, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, String as Str } from "effect"
import { exactNumeric } from "#compiler/lower/conservative/expr/total.ts"
import { Num } from "#compiler/public/compute.ts"
import { float4, float8, int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import type { FloatCarrier } from "#compiler/scalar/compute/native.ts"
import { printExpr } from "#compiler/sql/print.ts"
import { succeeded } from "#test/support/assert.ts"
import { compileTemplate, testCompile } from "#test/support/compile.ts"
import { atom, render } from "#test/unit/lower/conservative/ieee.fixtures.ts"

/** A float carrier, double precision or real: a draw of one of the two. */
const carrierGen: Gen<FloatCarrier> = (s) => (s.draw(int(0, 1)) === 0 ? "float8" : "float4")

/** Each float carrier's field. */
const fieldOf = { float4, float8 } as const

/** How many times `text` calls float8send. */
const float8sends = (text: string): number => Str.split("float8send")(text).length - 1

/** A query of the case's quotient, compiled: its lowering's promises are checked as it compiles (compileTemplate). */
const compiledQuotient = (carrier: FloatCarrier): void => {
	const Floats = relation("Floats", { id: int4, x: fieldOf[carrier], y: fieldOf[carrier] }, ["id"])
	const s = schema("Quotients", [Floats], [])
	const read = query(s).rule((r) => {
		const { id, x, y } = v(Floats, "floats")
		return r.match(Floats, { id, x, y }).find({ id, q: Num.div(x, y) })
	})
	succeeded(compileTemplate(read, undefined, testCompile), "the case's query compiles")
}

/** An IEEE 754 quotient's exact path reads each operand's exact value once, printed alike wherever it stands. */
export const anIeeeQuotientsExactPathReadsEachOperandsExactValueOnce = property.exhaust(
	finite(carrierGen),
	{
		needs: {},
		situations: ["float8", "float4"] satisfies ReadonlyArray<Reached<FloatCarrier>>,
		check: (_, k: Case<FloatCarrier>) => (carrier) =>
			Effect.sync(() => {
				k.note(carrier)
				const quotient = printExpr(
					render(carrier, { kind: "op", op: "div", args: [{ kind: "column" }, { kind: "column" }] })
						.sql
				)
				assert.equal(
					float8sends(quotient),
					2 * float8sends(printExpr(exactNumeric(atom, carrier))),
					`each operand's bits read once in ${quotient}`
				)
				compiledQuotient(carrier)
			}),
		oracle: {
			kind: "specification",
			name: "a compound value bound once, printed alike wherever it stands"
		},
		box: "a quotient of two doubles and of two reals",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/conservative/expr/total.ts",
				original: "\tconst dividend = operand(0)\n",
				replacement: "\tconst dividend = exactNumeric(x, carrier)\n",
				why: "The dividend's exact value named inline at each of its uses, the division's, the remainder's and the sign's: its bits read three times more."
			},
			{
				file: "packages/engine/src/lower/conservative/expr/total.ts",
				original: "\t\trounded(carrier)\n\t)\n}\n",
				replacement:
					'\t\t([v]) => roundedOnce(binary("*", v, numericInteger(1n)), carrier)\n\t)\n}\n',
				why: "The rounding a binding of its own inside the last stage's core, which the statement lifts into a LATERAL item named afresh at the target and at its GROUP BY copy: the set of facts no longer groups by its target."
			}
		]
	}
)
