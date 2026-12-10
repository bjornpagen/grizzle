/**
 * No statement updates a row twice (sql/regions.ts disjointUpdates): a statement's emission holds every two updates of
 * one table apart by the rows each states it may change (sql/ast.ts UpdateRegion), the seam and the drawn rows of one
 * family over one groups CTE alone, and refuses any other pair as an internal compiler error, since PostgreSQL applies
 * one change of a row two data-modifying parts of a statement update and drops the other's. A MERGE is one update
 * however many of its WHEN clauses update, since it changes each target row once (sql/ast.ts Merge).
 *
 * Oracle: specification, the rule as a checker: over every pair of two regions drawn from two families, two groups CTEs,
 * each side and a `rows` region, on one table or two, a statement holding both as WITH parts is emitted exactly where
 * they update two tables or are one family's seam and drawn rows over one groups CTE, the first an UPDATE or a MERGE
 * updating at two WHEN clauses, which alone is always emitted.
 *
 * Bound: each region of the box's five, paired with each, on one table or two, the first part either form, exhausted.
 *
 * Features: two tables, one family's seam beside its drawn rows, a pair refused, a MERGE updating at two WHENs.
 */

import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { boolean, element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import type { Cte, Merge, SqlStatement, Update, UpdateRegion } from "#compiler/sql/ast.ts"
import {
	col,
	cte,
	eq,
	lit,
	provedCore,
	select,
	table,
	targetAs,
	unitTargets
} from "#compiler/sql/build.ts"
import { assignments, ungenerated } from "#compiler/sql/generation.ts"
import { disjointUpdates } from "#compiler/sql/regions.ts"

const features = [
	"two tables",
	"one family's seam beside its drawn rows",
	"a pair refused",
	"a MERGE updating at two WHENs"
] as const

type Feature = (typeof features)[number]

/** The box's regions: each side of two families over two groups CTEs, and rows no region proves apart. */
const regions: Readonly<[UpdateRegion, ...Array<UpdateRegion>]> = [
	{ kind: "slots", family: "F", groups: "g", side: "seam" },
	{ kind: "slots", family: "F", groups: "g", side: "drawn" },
	{ kind: "slots", family: "F", groups: "h", side: "drawn" },
	{ kind: "slots", family: "E", groups: "g", side: "drawn" },
	{ kind: "rows", of: "the rows a put reaches" }
]

/** An UPDATE of `table` stating `region`. */
const updateOf = (table: string, region: UpdateRegion): Update => ({
	kind: "update",
	with: { kind: "none" },
	table: { schema: "s", name: table },
	alias: "t",
	set: assignments(ungenerated, "t", [{ column: "c", value: lit.bool(true) }]),
	from: [],
	where: undefined,
	returning: [targetAs(col("t", "c"), "c")],
	region
})

/** A MERGE into `table` stating `region`, updating its matched rows at two WHEN clauses, one under a condition. */
const mergeOf = (target: string, region: UpdateRegion): Merge => {
	const set = assignments(ungenerated, "t", [{ column: "c", value: lit.bool(true) }])
	return {
		kind: "merge",
		with: { kind: "none" },
		table: { schema: "s", name: target },
		alias: "t",
		using: table("s", "src", "u"),
		on: eq(col("t", "k"), col("u", "k")),
		whens: [
			{ match: "MATCHED", condition: col("u", "c"), action: { kind: "update", set } },
			{ match: "MATCHED", condition: undefined, action: { kind: "update", set } }
		],
		returning: [targetAs(col("t", "c"), "c")],
		region
	}
}

/** A SELECT of no column under a WITH of `parts`. */
const withParts = (parts: NonEmptyReadonlyArray<Cte>): SqlStatement => ({
	...select(provedCore("keyed", unitTargets, [], undefined)),
	with: { kind: "ctes", recursive: false, ctes: parts }
})

/** Whether the rule holds the two regions apart: the seam and the drawn rows of one family over one groups CTE. */
const apartBySpecification = (a: UpdateRegion, b: UpdateRegion): boolean =>
	a.kind === "slots" &&
	b.kind === "slots" &&
	a.family === b.family &&
	a.groups === b.groups &&
	a.side !== b.side

/** A statement updating one table twice is emitted only where the two updates are proved apart by their regions. */
export const aStatementUpdatingOneTableTwiceIsEmittedOnlyWhereItsTwoUpdatesAreProvedApartByTheirRegions =
	property.exhaust(
		finite((s) => ({
			a: s.draw(element(regions)),
			b: s.draw(element(regions)),
			sameTable: s.draw(boolean),
			merge: s.draw(boolean)
		})),
		{
			needs: {},
			box: "each region of five paired with each, on one table or two, the first an UPDATE or a MERGE",
			situations: features satisfies ReadonlyArray<Reached<Feature>>,
			check: (_, c: Case<Feature>) => (s) =>
				Effect.sync(() => {
					const first = cte("u1", s.merge ? mergeOf("A", s.a) : updateOf("A", s.a))
					if (s.merge) {
						disjointUpdates(withParts([first]))
						c.note("a MERGE updating at two WHENs")
					}
					const statement = withParts([first, cte("u2", updateOf(s.sameTable ? "A" : "B", s.b))])
					const admitted = !s.sameTable || apartBySpecification(s.a, s.b)
					if (!s.sameTable) {
						c.note("two tables")
					} else if (admitted) {
						c.note("one family's seam beside its drawn rows")
					} else {
						c.note("a pair refused")
					}
					if (admitted) {
						disjointUpdates(statement)
						return
					}
					assert.throwsAny(() => disjointUpdates(statement))
				}),
			oracle: {
				kind: "specification",
				name: "PostgreSQL updates a row of one statement once: two updates of one table only as one family's seam and drawn rows over one groups CTE, a MERGE one update"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/sql/regions.ts",
					original: "\ta.groups === b.groups &&\n\ta.side !== b.side",
					replacement: "\ta.groups === b.groups",
					why: "Two updates of one family's drawn rows over one groups CTE held apart: a statement updating those rows twice is emitted, PostgreSQL dropping one of its changes; the pair of two drawn regions fails."
				},
				{
					file: "packages/engine/src/sql/regions.ts",
					original: "\t\t\tif (a.table === b.table && !apart(a.region, b.region)) {",
					replacement:
						'\t\t\tif (a.table === b.table && a.region.kind === "slots" && !apart(a.region, b.region)) {',
					why: "A rows region read apart from every other: a put's rows and a family's drawn rows of one table in one statement are emitted; the pairs led by the rows region fail."
				},
				{
					file: "packages/engine/src/sql/regions.ts",
					original:
						'\t\treturn statement.whens.some((w) => w.action.kind === "update")\n\t\t\t? [{ table: printObjectName(statement.table), region: statement.region }]\n\t\t\t: []',
					replacement:
						'\t\treturn statement.whens.flatMap((w) =>\n\t\t\tw.action.kind === "update" ? [{ table: printObjectName(statement.table), region: statement.region }] : []\n\t\t)',
					why: "A MERGE read as one update per WHEN ... UPDATE: a MERGE updating its matched rows at two WHEN clauses, which changes each row once, is refused alone as two updates of its table (the SQL audit's drawn MERGE, I5); every MERGE case fails."
				}
			]
		}
	)
