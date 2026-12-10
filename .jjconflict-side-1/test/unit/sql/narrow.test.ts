/**
 * Print narrow (sql/narrow.ts): a listed relation is printed with exactly the columns its references read, beside
 * those whose absence would change its rows or drop a placeholder, and at least one; so a lowering's stage that
 * carries a column no stage after it reads never reaches PostgreSQL's parser and planner.
 *
 * Box: a derived table fenced by OFFSET 0, a MATERIALIZED CTE and a derived UNION ALL of two arms, over s.T0, of two
 * targets each of six kinds (a column, a computed value, an aggregate, a VOLATILE call, a placeholder, a set-returning
 * call), under a plain, a DISTINCT or a grouped core, its reader reading each column or not: 1,296 cases.
 *
 * Oracle: specification, the columns the module header keeps, read off the shape by hand (narrow.fixtures.ts
 * keptByHand), against the printed statement's listed relation (sql/print-once.ts printedOnce); and the printed
 * statement held to the invariant (sql/narrow.ts assertNarrowed).
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { cteColumns, type SqlStatement, selectColumns, ctesOfWith } from "#compiler/sql/ast.ts"
import { assertNarrowed } from "#compiler/sql/narrow.ts"
import { printedOnce } from "#compiler/sql/print-once.ts"
import {
	keptByHand,
	keptFor,
	type NarrowFeature,
	narrowFeatures,
	narrowGen,
	type NarrowShape,
	narrowStatementOf
} from "#test/unit/sql/narrow.fixtures.ts"

/** The columns the printed statement lists of the shape's listed relation: the CTE's, or the derived table d's. */
const listedColumns = (printed: SqlStatement): ReadonlyArray<string> => {
	if (printed.kind !== "select") {
		return assert.fail("a reader prints as a query")
	}
	const [only] = ctesOfWith(printed.with)
	if (only !== undefined) {
		return cteColumns(only)
	}
	const body = printed.body
	const [item] = body.kind === "core" ? body.from : []
	return item?.kind === "derived" ? selectColumns(item.query) : assert.fail("the reader reads d")
}

/** The features a shape reaches (narrow.fixtures.ts narrowFeatures). */
const featuresOf = (shape: NarrowShape): ReadonlyArray<NarrowFeature> => {
	const kept = keptByHand(shape)
	const dropped = Arr.filter(["c0", "c1"] as const, (c) => !kept.includes(c))
	const reasons = Arr.flatMap([0, 1] as const, (k) => {
		const why = shape.reads[k] ? undefined : keptFor(shape, k)
		return why === undefined ? [] : [why]
	})
	const lonely: ReadonlyArray<NarrowFeature> =
		!shape.reads[0] && !shape.reads[1] && reasons.length === 0
			? ["a column kept as the relation's one column"]
			: []
	const droppedIn: ReadonlyArray<NarrowFeature> =
		dropped.length === 0
			? []
			: [
					"a column no reference reads dropped",
					...(shape.holder === "unionAll"
						? (["a UNION ALL's column dropped in both arms"] as const)
						: []),
					...(shape.holder === "cte" ? (["a CTE's column dropped"] as const) : [])
				]
	return [...droppedIn, ...reasons, ...lonely]
}

export const aListedRelationIsPrintedWithTheColumnsItsReferencesReadAndThoseItsRowsNeed =
	property.exhaust(finite(narrowGen), {
		needs: {},
		situations: narrowFeatures satisfies ReadonlyArray<Reached<NarrowFeature>>,
		check: (_, c: Case<NarrowFeature>) => (shape: NarrowShape) =>
			Effect.sync(() => {
				for (const feature of featuresOf(shape)) {
					c.note(feature)
				}
				const printed = printedOnce(narrowStatementOf(shape))
				assert.deepEqual(
					listedColumns(printed),
					keptByHand(shape),
					`${Formatter.format(shape)}: the listed relation's columns`
				)
				assertNarrowed(printed)
			}),
		oracle: {
			kind: "specification",
			name: "the columns print narrow keeps, read off the shape by hand, and the invariant held"
		},
		box: "a fenced derived table, a MATERIALIZED CTE and a derived UNION ALL of two targets of six kinds under a plain, DISTINCT or grouped core, each column read or not",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/print-once.ts",
				original: "\t\tconst nested = transformStatement(narrowedStatement(current), {\n",
				replacement: "\t\tconst nested = transformStatement(current, {\n",
				why: "The printer prints a statement as its lowering built it: every column of a listed relation stated, read or not."
			},
			{
				file: "packages/engine/src/sql/narrow.ts",
				original: "\tif (holdsPlaceholder(e)) {\n\t\treturn false\n\t}\n",
				replacement: "",
				why: "A target holding a placeholder dropped: its unit's block of placeholders loses one, and the placeholder no text reads leaves PostgreSQL to infer its type."
			},
			{
				file: "packages/engine/src/sql/narrow.ts",
				original:
					"\t\t\treturn body.distinct === false && !aggregatesAll(body) && t !== undefined && droppable(t.expr)\n",
				replacement: "\t\t\treturn !aggregatesAll(body) && t !== undefined && droppable(t.expr)\n",
				why: "A DISTINCT core's column dropped: the rows it deduplicates by every column are deduplicated by fewer, so fewer remain."
			},
			{
				file: "packages/engine/src/sql/narrow.ts",
				original:
					"\t\t\treturn body.distinct === false && !aggregatesAll(body) && t !== undefined && droppable(t.expr)\n",
				replacement:
					"\t\t\treturn body.distinct === false && t !== undefined && droppable(t.expr)\n",
				why: "An aggregate of no GROUP BY dropped beside its peers: a core of no aggregate left reads a row for each row of its FROM, where it read one."
			},
			{
				file: "packages/engine/src/sql/narrow.ts",
				original: "\t\tkept ||= returnsSet(x)\n",
				replacement: "\t\tkept ||= false\n",
				why: "A set-returning target dropped: each row it multiplied is one row again."
			},
			{
				file: "packages/engine/src/sql/narrow.ts",
				original: "\t\tdrop.delete(0)\n",
				replacement: "",
				why: "A relation no reference reads printed with no column: its derived table reads the unit relation, a CTE of no column."
			}
		]
	})
