/**
 * A read whose condition names a column of a source an enclosing level holds in scope is bound to that source's read
 * (program/isolation/extract.ts enclosingPlace, analysis/isolation/facts.ts ReadBinding `placed`): a query CTE whose
 * WITH stands inside a LATERAL subquery may read the outer query's columns (PostgreSQL: a subquery's CTE is correlated
 * to its enclosing levels), and its instance's body holds no read of that source, so the column is the field of the
 * row the statement's body that holds the read finds; a LATERAL table beside a DISTINCT derived table reads its column
 * as that derived table's read's field. Before, the CTE's read bound nothing there, and metis's network restriction,
 * whose helper CTE reads RestrictionNetwork, NetworkRemoved and the canonical views at the org of the child's RoleHeld
 * row, faulted `key` at Org in every member that reads it (lane GREEN6).
 *
 * The box: `SELECT 1 FROM <driver>, LATERAL (<reader>) AS l`, the driver app.r AS r at r.c_id = $1, or a DISTINCT
 * derived table e over (SELECT r.c_a AS v FROM app.r AS r WHERE r.c_id = $1 OFFSET 0); the reader W at w.c_a = the
 * driver's a, read in the LATERAL's own core or in a query CTE its WITH defines: 4 cases.
 *
 * Oracle: a model: W's a is bound to R's a, read 0 of the statement's body, as a stored field where W is read in the
 * statement's body, and as the field of statement 0's read where W is read in the CTE's instance.
 *
 * And an enclosing column carries up into a query reading it correlated only what it carries itself (extract.ts
 * enclosingBinding, carriedAt): a column of an own source of many rows that carries nothing is its own row's value,
 * which names no row outside the core that holds the source, so the LATERAL's column equal to it carries nothing,
 * and a read outside, bound to a column it reaches, holds that column's own rows. The box: SELECT 1 FROM app.w AS w,
 * (SELECT <x> AS x FROM <driver> [, LATERAL (SELECT g.v AS x) AS l]) AS d WHERE w.c_a = d.x, the driver (VALUES (1))
 * AS g(v) or generate_series(1, 2) AS g(v), x g.v in d's own core or l.x through the LATERAL: 4 cases. Oracle: a
 * model, which the LATERAL changes nothing of: W's a is bound to the constant 1 the VALUES row carries, or to d's x,
 * one value per row of d's own, where generate_series's v carries nothing.
 */

import { assert, nonEmpty } from "@bjornpagen/testing/assert"
import { boolean, element, finite, type Gen } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import type { ReadBinding, ReadFact } from "#compiler/analysis/isolation/facts.ts"
import { memberFacts } from "#compiler/program/isolation/extract.ts"
import type { FromItem, FromSource, OperandSelect, Select } from "#compiler/sql/ast.ts"
import {
	call,
	col,
	core,
	cteRefAs,
	derived,
	distinctCore,
	eq,
	lit,
	operandSelect,
	param,
	proved,
	select,
	table,
	targetAs,
	types,
	rowCount
} from "#compiler/sql/build.ts"
import { NAMES } from "#test/unit/program/isolation/extract.fixtures.ts"

interface Case {
	/** Whether the driver is a DISTINCT derived table over R, else R itself. */
	readonly distinct: boolean
	/** Whether W is read in a query CTE the LATERAL's WITH defines, else in the LATERAL's own core. */
	readonly cte: boolean
}

const caseGen: Gen<Case> = (s) => ({ distinct: s.draw(boolean), cte: s.draw(boolean) })

const statementOf = (c: Case): Select => {
	const keyed = eq(col("r", "c_id"), param(1, types.integer))
	const driver = c.distinct
		? derived(
				operandSelect(
					distinctCore(
						[targetAs(col("d", "v"), "v")],
						[
							derived(
								{
									...operandSelect(
										core([targetAs(col("r", "c_a"), "v")], [table("app", "r", "r")], keyed)
									),
									fence: "barrier"
								},
								"d",
								false
							)
						],
						undefined
					)
				),
				"e",
				false
			)
		: table("app", "r", "r")
	const outer = c.distinct ? col("e", "v") : col("r", "c_a")
	const reading = core(
		[targetAs(col("w", "c_b"), "v")],
		[table("app", "w", "w")],
		eq(col("w", "c_a"), outer)
	)
	const reader: OperandSelect = c.cte
		? {
				...operandSelect(core([targetAs(col("kk", "v"), "v")], [cteRefAs("k", "kk")], undefined)),
				with: {
					kind: "ctes",
					recursive: false,
					ctes: [{ name: "k", materialized: "planner", query: operandSelect(reading) }]
				}
			}
		: { ...operandSelect(reading), limit: rowCount(lit.int(1, types.bigint)) }
	return select(
		proved(
			"keyed",
			core(
				[targetAs(lit.int(1, types.integer), "one")],
				[driver, derived(reader, "l", true)],
				c.distinct ? undefined : keyed
			)
		)
	)
}

/** W's read, wherever it stands: the statement's body or a CTE instance's. */
const wRead = (reads: ReadonlyArray<ReadFact>): Option.Option<ReadFact> =>
	Arr.findFirst(reads, (r) => r.relation === "W")

export const aReadAtAnEnclosingSourcesColumnIsBoundToThatSourcesRead = property.exhaust(
	finite(caseGen),
	{
		box: "SELECT 1 FROM (app.r | DISTINCT derived over app.r), LATERAL (W at w.c_a = the driver's a, in its core | in a CTE of its WITH)",
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const facts = memberFacts("member", [statementOf(c)], NAMES, (_s, n) => ({
					kind: "param",
					name: `p${n}`
				}))
				const statement = facts.statements[0]
				const w = Option.orElse(wRead(statement.reads), () =>
					Arr.findFirst(
						Arr.flatMap(statement.ctes, (i) => i.reads),
						(r) => r.relation === "W"
					)
				)
				const a = Option.flatMap(w, (r) =>
					Arr.findFirst(r.group?.bound ?? [], (b) => b.field === "a")
				)
				const stored = { uses: [], read: 0, field: "a" }
				const expected: ReadBinding = c.cte
					? { kind: "placed", statement: 0, at: [stored] }
					: { kind: "stored", at: [stored] }
				assert.deepEqual(
					a.pipe(
						Option.map((b) => b.by),
						Option.getOrUndefined
					),
					expected,
					`${c.distinct ? "a DISTINCT driver" : "R"}, W ${c.cte ? "in a CTE" : "in the LATERAL's core"}: W's a`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "a model: W's a is R's a, read 0 of the statement's body, stored in that body or placed from a CTE's"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\t\tconst outer = enclosingPlace(walk, by.of.at, by.via)\n",
				replacement: "\t\t\tconst outer = undefined as ReturnType<typeof enclosingPlace>\n",
				why: "A CTE's read at an enclosing source's column binds nothing, as before GREEN6: W's a in the CTE is unbound; the property fails."
			}
		]
	}
)

/** A driver of the second box: its source g(v), and what W's a is bound to through d's x over it. */
interface Driver {
	readonly name: string
	readonly source: FromSource
	readonly bound: ReadBinding
}

const DRIVERS: ReadonlyArray<Driver> = [
	{
		name: "(VALUES (1)) AS g(v)",
		source: { kind: "values", rows: [[lit.int(1, types.integer)]], alias: "g", columns: ["v"] },
		bound: {
			kind: "constant",
			spelled: "1",
			value: { kind: "int", value: 1n },
			type: types.integer
		}
	},
	{
		name: "generate_series(1, 2) AS g(v)",
		source: {
			kind: "function",
			call: call("generate_series", [lit.int(1, types.integer), lit.int(2, types.integer)]),
			alias: "g",
			columns: { kind: "named", names: ["v"], ordinality: false },
			lateral: false,
			rows: "operand"
		},
		bound: { kind: "own", alias: "d", column: "x", rows: "many" }
	}
]

/** How d's x reaches g's v: in d's own core, or through a LATERAL beside g. */
interface Hop {
	readonly name: string
	readonly from: (driver: FromSource) => ReadonlyArray<FromItem>
	readonly x: ReturnType<typeof col>
}

const HOPS: ReadonlyArray<Hop> = [
	{ name: "g.v in d's own core", from: (driver) => [driver], x: col("g", "v") },
	{
		name: "l.x through a LATERAL",
		from: (driver) => [
			driver,
			derived(operandSelect(core([targetAs(col("g", "v"), "x")], [], undefined)), "l", true)
		],
		x: col("l", "x")
	}
]

interface Carrying {
	readonly driver: Driver
	readonly hop: Hop
}

const CARRYINGS = nonEmpty(
	Arr.flatMap(DRIVERS, (driver) => Arr.map(HOPS, (hop): Carrying => ({ driver, hop }))),
	"every driver and hop"
)

const carryingOf = (c: Carrying): Select =>
	select(
		proved(
			"keyed",
			core(
				[targetAs(lit.int(1, types.integer), "one")],
				[
					table("app", "w", "w"),
					derived(
						operandSelect(core([targetAs(c.hop.x, "x")], c.hop.from(c.driver.source), undefined)),
						"d",
						false
					)
				],
				eq(col("w", "c_a"), col("d", "x"))
			)
		)
	)

export const anEnclosingColumnCarriesIntoAQueryReadingItCorrelatedOnlyWhatItCarries =
	property.exhaust(
		finite((source) => source.draw(element(CARRYINGS))),
		{
			box: "SELECT 1 FROM app.w AS w, (SELECT <x> FROM (VALUES (1)) | generate_series(1, 2) AS g(v)[, LATERAL (SELECT g.v AS x) AS l]) AS d WHERE w.c_a = d.x",
			needs: {},
			situations: [],
			check: () => (c: Carrying) =>
				Effect.sync(() => {
					const facts = memberFacts("member", [carryingOf(c)], NAMES, (_s, n) => ({
						kind: "param",
						name: `p${n}`
					}))
					const a = Option.flatMap(wRead(facts.statements[0].reads), (r) =>
						Arr.findFirst(r.group?.bound ?? [], (b) => b.field === "a")
					)
					assert.deepEqual(
						a.pipe(
							Option.map((b) => b.by),
							Option.getOrUndefined
						),
						c.driver.bound,
						`${c.driver.name}, ${c.hop.name}: W's a`
					)
				}),
			oracle: {
				kind: "second-implementation",
				name: "a model: W's a is the VALUES row's constant, or d's own x over generate_series, through the LATERAL or not"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original: "\t\t? callOf(carriedAt(scope, u.table, u.column))\n",
					replacement: "\t\t? callOf(ownBinding(scope, u.table, u.column))\n",
					why: "An enclosing own source's column that carries nothing carries itself, one value per row, into the query reading it correlated: the LATERAL's x over generate_series carries g's v up through d, and W's a is bound at `own g.v`, an alias no source in W's scope has; the property fails."
				}
			]
		}
	)
