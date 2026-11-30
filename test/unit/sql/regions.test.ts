/**
 * No statement updates a row twice (sql/regions.ts disjointUpdates): a statement's emission holds every two updates of
 * one table apart by the rows each states it may change (sql/ast.ts UpdateRegion), the seam and the drawn rows of one
 * family over one groups CTE alone, and refuses any other pair as an internal compiler error, since PostgreSQL applies
 * one change of a row two data-modifying parts of a statement update and drops the other's.
 *
 * Oracle: specification, the rule as a checker: over every pair of two regions drawn from two families, two groups CTEs,
 * each side and a `rows` region, on one table or two, a statement holding both as WITH parts is emitted exactly where
 * they update two tables or are one family's seam and drawn rows over one groups CTE.
 *
 * Bound: each region of the box's five, paired with each, on one table or two, exhausted.
 *
 * Features: two tables, one family's seam beside its drawn rows, a pair refused.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { boolean, element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import type { Update, UpdateRegion } from "#compiler/sql/ast.ts"
import { col, cte, lit, provedCore, select, targetAs, unitTargets } from "#compiler/sql/build.ts"
import { assignments, ungenerated } from "#compiler/sql/generation.ts"
import { disjointUpdates } from "#compiler/sql/regions.ts"

const features = [
	"two tables",
	"one family's seam beside its drawn rows",
	"a pair refused"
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
	with: undefined,
	table: { schema: "s", name: table },
	alias: "t",
	set: assignments(ungenerated, "t", [{ column: "c", value: lit.bool(true) }]),
	from: [],
	where: undefined,
	returning: [targetAs(col("t", "c"), "c")],
	region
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
			sameTable: s.draw(boolean)
		})),
		{
			needs: {},
			box: "each region of five paired with each, on one table or two",
			situations: features satisfies ReadonlyArray<Reached<Feature>>,
			check: (_, c: Case<Feature>) => (s) =>
				Effect.sync(() => {
					const statement = {
						...select(provedCore("keyed", unitTargets, [], undefined)),
						with: {
							recursive: false,
							ctes: [
								cte("u1", updateOf("A", s.a)),
								cte("u2", updateOf(s.sameTable ? "A" : "B", s.b))
							] as const
						}
					}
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
				name: "PostgreSQL updates a row of one statement once: two updates of one table only as one family's seam and drawn rows over one groups CTE"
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
				}
			]
		}
	)
