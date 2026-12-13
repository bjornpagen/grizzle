/**
 * An array a query aggregates is built by one of two constructors (sql/build.ts), and `call` spells array_agg in no
 * other way: `rowsArray`, the array of an ungrouped query's rows, `COALESCE(array_agg(x [ORDER BY ...]), '{}')`, its
 * answer over no row the empty array; and `groupArray`, a group's, bare, which stands only in a grouped core, where
 * every group holds a row. The printer refuses a bare array_agg an ungrouped core reaches (sql/print.ts coreClauses),
 * so no statement prints an array whose answer over no row is NULL.
 *
 * The box is exhausted: each constructor, ordered or not, in an ungrouped core and in a grouped one.
 *
 * Oracle: the structural audit's NULL-on-empty rule (test/support/oracle/verify/sql.ts), each printed statement passing
 * it, and the printer's refusal where a bare array stands in an ungrouped core.
 *
 * Features: each constructor, order and core.
 */

import { Defect } from "@bjornpagen/grizzle-text/base/invariant"
import { assert, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { constant, finite, oneOf } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import type { Expr, FromItem, Select } from "#compiler/sql/ast.ts"
import {
	arrayOf,
	asc,
	col,
	core,
	groupArray,
	grouped,
	lit,
	provedCore,
	type RowsOrder,
	rowsArray,
	select,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { auditStatementViolations } from "#test/support/oracle/verify/sql.ts"

type Constructor = "rowsArray" | "groupArray"
type Ordering = "unordered" | "ordered"
type Placement = "ungrouped" | "grouped"

interface ArrayCase {
	readonly constructor: Constructor
	readonly ordering: Ordering
	readonly placement: Placement
}

type ArrayFeature = Constructor | Ordering | Placement

const constructors = ["rowsArray", "groupArray"] as const
const orderings = ["unordered", "ordered"] as const
const placements = ["ungrouped", "grouped"] as const

const cases: Arr.NonEmptyReadonlyArray<ArrayCase> = Arr.flatMap(constructors, (constructor) =>
	Arr.flatMap(orderings, (ordering) =>
		Arr.map(placements, (placement): ArrayCase => ({ constructor, ordering, placement }))
	)
)

const value = col("r1", "c1")

const orderOf = (ordering: Ordering): RowsOrder =>
	ordering === "ordered" ? { kind: "ordered", by: [asc(value)] } : { kind: "unordered" }

const arrayOfCase = (c: ArrayCase): Expr =>
	c.constructor === "rowsArray"
		? rowsArray(value, defined(arrayOf(types.integer)), orderOf(c.ordering))
		: groupArray(value, orderOf(c.ordering))

const one = lit.int(1, types.integer)

const rows: FromItem = { kind: "values", rows: [[one, one]], alias: "r1", columns: ["c1", "c2"] }

/** The query `SELECT <array> FROM (VALUES (1, 1)) AS r1(c1, c2) [GROUP BY r1.c2]` of the case. */
const queryOf = (c: ArrayCase): Select => {
	const targets = [targetAs(arrayOfCase(c), "c3")]
	return c.placement === "grouped"
		? select(grouped(core(targets, [rows], []), [col("r1", "c2")]))
		: select(provedCore("oneRow", targets, [rows], []))
}

/** The printer's refusal of a bare array in an ungrouped core: the one defect it met. */
const refusal =
	"an ungrouped query core aggregates array_agg with no empty answer: build its array by rowsArray"

/** Whether a thrown value is the printer's refusal (`refusal`). */
const bareArrayRefused = (thrown: unknown): boolean =>
	thrown instanceof Defect && thrown.met.length === 1 && thrown.met[0].what === refusal

/** Every array a query aggregates states its empty answer where its core is ungrouped, and the printer refuses one that does not. */
export const anArrayAQueryAggregatesStatesItsEmptyAnswerWhereItsCoreIsUngroupedAndThePrinterRefusesOneThatDoesNot =
	property.exhaust(finite(oneOf(Arr.map(cases, (c) => constant(c)))), {
		box: "each constructor, ordered or not, in an ungrouped core and in a grouped one",
		needs: {},
		situations: [
			"rowsArray",
			"groupArray",
			"unordered",
			"ordered",
			"ungrouped",
			"grouped"
		] satisfies ReadonlyArray<Reached<ArrayFeature>>,
		check: (_, c: Case<ArrayFeature>) => (arrayCase) =>
			Effect.sync(() => {
				c.note(arrayCase.constructor)
				c.note(arrayCase.ordering)
				c.note(arrayCase.placement)
				const query = queryOf(arrayCase)
				if (arrayCase.constructor === "groupArray" && arrayCase.placement === "ungrouped") {
					assert.throws(() => printStatement(query), bareArrayRefused)
					return
				}
				const text = printStatement(query)
				assert.deepEqual(auditStatementViolations(query), [], text)
				assert.equal(
					Str.includes("COALESCE(")(text),
					arrayCase.constructor === "rowsArray",
					`the empty answer stated exactly where the array is the rows':\n${text}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the structural audit's NULL-on-empty rule and the printer's refusal of a bare array an ungrouped core reaches"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/build.ts",
				original: '\tfirstNonNull([arrayAggregate(value, order), lit.text("{}", array)])',
				replacement: "\tarrayAggregate(value, order)",
				why: "rowsArray states no empty answer: an ungrouped core's array prints bare, NULL over no row, and the printer refuses it."
			},
			{
				file: "packages/engine/src/sql/print.ts",
				original: "\t\t\tforEachAggregateCall(e, refuseBareRowsArray)\n",
				replacement: "",
				why: "The printer prints a bare array_agg in an ungrouped core: groupArray outside a group prints, NULL over no row, where the property expects the refusal."
			}
		]
	})
