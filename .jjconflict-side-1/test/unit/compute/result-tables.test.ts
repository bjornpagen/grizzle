/**
 * The result tables the typed builders type an arithmetic result by (scalar/compute/tables.ts arithmeticSql,
 * quotientSql, remainderSql, divisorSql), each keyed by the first operand's SQL type, are the engine's typing
 * (scalar/compute/typing.ts arithmetic, gcdLcm): over every pair of the numeric family's operands, the table holds the
 * first operand's SQL type exactly where the engine types the operation, and its entry is the SQL type of the carrier
 * the engine types the result at, a plain integer's remainder by an exact divisor among them, which stands at its
 * dividend's type.
 *
 * The box, exhausted: +, -, *, /, %, gcd and lcm over every pair of a smallint, an integer, a bigint, an exact integer,
 * a numeric, a real, a double precision and a money column. The oracle is the engine's own typing of the call
 * (computeCore, which a JavaScript caller's Num.* reaches): its result's carrier, or its refusal.
 *
 * Features: each operation, a plain integer beside an exact one, a refused pair.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { catchCompileError } from "#compiler/core/canonical.ts"
import type { OpenExpr } from "#compiler/ir/open.ts"
import { baseOf } from "#compiler/ir/scalar.ts"
import { computeCore } from "#compiler/scalar/compute/builders.ts"
import {
	arithmeticSql,
	divisorSql,
	quotientSql,
	remainderSql
} from "#compiler/scalar/compute/tables.ts"
import type { ScalarTerm } from "#compiler/scalar/compute/term.ts"
import { carrierSql, type SqlTag } from "#compiler/scalar/registry.ts"
import {
	baseParams,
	lowerWith,
	spelledExpr,
	testPg,
	v
} from "#test/support/unit/compute/support.ts"
import { typeOf } from "#test/unit/compute/builders.fixtures.ts"

const operations = ["add", "sub", "mul", "div", "mod", "gcd", "lcm"] as const
type Operation = (typeof operations)[number]

type Feature = Operation | "a plain integer beside an exact one" | "a refused pair"

/** The numeric family's operands, by the SQL type each is of. */
const columns = {
	int2: testPg.smallint,
	int4: testPg.integer,
	int8: testPg.bigint,
	"exact integer": testPg.exactInteger,
	numeric: testPg.numeric,
	float4: testPg.real,
	float8: testPg.double,
	money: testPg.money
} as const
type ColumnSql = keyof typeof columns
const sqls = [
	"int2",
	"int4",
	"int8",
	"exact integer",
	"numeric",
	"float4",
	"float8",
	"money"
] as const satisfies ReadonlyArray<ColumnSql>

/** The table each operation's typed builder reads its result's SQL type from. */
const tables: { readonly [O in Operation]: Readonly<Partial<Record<ColumnSql, SqlTag>>> } = {
	add: arithmeticSql,
	sub: arithmeticSql,
	mul: arithmeticSql,
	div: quotientSql,
	mod: remainderSql,
	gcd: divisorSql,
	lcm: divisorSql
}

const box = finite((source) => ({
	operation: source.draw(element(operations)),
	a: source.draw(element(sqls)),
	b: source.draw(element(sqls))
}))

const integers: ReadonlyArray<ColumnSql> = ["int2", "int4", "int8"]

/** Whether a SQL type is one of the box's columns'. */
const isColumnSql = (sql: SqlTag): sql is ColumnSql => Arr.some(sqls, (c) => c === sql)

/** A zero of each column's SQL type, as a literal of its column states it; money's none. */
const zeros = {
	int2: 0,
	int4: 0,
	int8: 0n,
	"exact integer": 0n,
	numeric: "0",
	float4: 0,
	float8: 0,
	money: undefined
} as const satisfies Readonly<Record<ColumnSql, unknown>>

/**
 * The call as a check lowers it: a quotient's and a remainder's under a guard proving its divisor nonzero, with zero
 * of its result's type otherwise, every other operation's as it is.
 */
const guardedOf = (
	operation: Operation,
	a: ScalarTerm,
	b: ScalarTerm,
	result: SqlTag
): { readonly expr: OpenExpr } => {
	const call = (divisor: unknown) => computeCore[operation](a, divisor)
	if ((operation !== "div" && operation !== "mod") || !isColumnSql(result)) {
		return call(b)
	}
	return computeCore.when(
		computeCore.nonzero(b),
		call,
		computeCore.literal(columns[result], zeros[result])
	)
}

/** The typed builders' result tables are the engine's typing of every arithmetic over the numeric family. */
export const theTypedBuildersResultTablesAreTheEnginesTypingOfEveryArithmeticOverTheNumericFamily =
	property.exhaust(box, {
		box: "+, -, *, /, %, gcd and lcm over every pair of smallint, integer, bigint, exact integer, numeric, real, double precision and money columns",
		needs: {},
		situations: [
			...operations,
			"a plain integer beside an exact one",
			"a refused pair"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (drawn) =>
			Effect.sync(() => {
				const a = v("a", columns[drawn.a])
				const b = v("b", columns[drawn.b])
				const typed = catchCompileError(() => computeCore[drawn.operation](a, b))
				const what = `${drawn.operation}(${drawn.a}, ${drawn.b})`
				if (!typed.ok) {
					c.note("a refused pair")
					return
				}
				c.note(drawn.operation)
				if (
					(integers.includes(drawn.a) && drawn.b === "exact integer") ||
					(integers.includes(drawn.b) && drawn.a === "exact integer")
				) {
					c.note("a plain integer beside an exact one")
				}
				const entry = tables[drawn.operation][drawn.a]
				assert.ok(entry !== undefined, `${what} is typed, so its table holds ${drawn.a}`)
				assert.equal(
					entry,
					carrierSql[baseOf(typeOf(typed.value)).carrier],
					`${what}'s table entry is the SQL type of the carrier the engine types it at`
				)
				const lowered = lowerWith(
					"check",
					spelledExpr(guardedOf(drawn.operation, a, b, entry).expr),
					{
						a: { kind: "column", type: columns[drawn.a].scalar },
						b: { kind: "column", type: columns[drawn.b].scalar }
					},
					false,
					baseParams
				)
				if (lowered.ok) {
					assert.equal(
						carrierSql[baseOf(lowered.value.root.nominal).carrier],
						entry,
						`${what} lowers at its table entry's SQL type`
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "the engine's typing of each call (computeCore): its result's carrier, or its refusal"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/compute/typing.ts",
				original:
					'\t\treturn fn === "mod" && a !== a0 ? this.narrowedBack(result, baseOf(a0.nominal), at) : result\n',
				replacement: "\t\treturn result\n",
				why: "An integer's remainder by an exact integer is typed an exact integer, a bigint delivered from numeric, where the typed builder types it an integer delivered as a number from its dividend's table entry."
			},
			{
				file: "packages/engine/src/scalar/compute/bounds.ts",
				original: '\t\t\ta.low.kind === "infinite" ? infinite : lowest(a.low, zero)\n',
				replacement: "\t\t\tinfinite\n",
				why: "A remainder's interval is its divisor's digits alone, so an integer's remainder by an exact integer is not proved within the integer's range, and its cast back into the dividend's type has no proof."
			}
		]
	})
