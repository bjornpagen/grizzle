/**
 * A query CTE whose core fills a carrier and reads another query CTE (program/isolation/extract.ts Statement.nested,
 * Nested `feeds`): the reads beneath a carrier's fill feed the fill (Walk #core), so the query CTE the fill's core reads
 * is read for the fill, whatever site reads the filling CTE, and each instance of the filling CTE resolves the place its
 * walk recorded to that one instance. Before, the walk of the filling CTE's query named the read CTE by its place among
 * the statement's instances where every use of a query CTE's walk names a place among the CTEs that walk reads, and
 * statementFacts died "an instance resolves every query CTE its walk reads" on every write whose read-back carried a
 * delta (write/readback: carrier-bound, readback-lowerings, readback-placement, readback-surroundings, at 0c95bb7e).
 *
 * The box: `q`, app.r's c_a at c_id = $1; `f`, a query CTE filling a carrier from q's rows, read in its core directly or
 * beneath a derived table; read by the statement's body once, twice, or through a query CTE `g` of its own; the body a
 * SELECT or an INSERT into app.w of $2: 12 cases.
 *
 * Oracle: a model. The statement fills the carrier once, joined with q's one read, positive: q is one instance whatever
 * reads f, fed by the fill alone, and every instance of f reads it there. The INSERT, whose rows come through f's one
 * aggregate row, is joined with nothing.
 *
 * Features: each read of q by the fill, each site of f, each body.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { memberFacts } from "#compiler/program/isolation/extract.ts"
import type { Cte, FromItem, SqlStatement, WithClause } from "#compiler/sql/ast.ts"
import {
	call,
	cast,
	col,
	core,
	cteRefAs,
	derived,
	eq,
	firstNonNull,
	lit,
	objectName,
	operandSelect,
	param,
	proved,
	select,
	table,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { carrierSetting } from "#compiler/sql/carriers.ts"
import { carrierName } from "#compiler/sql/naming.ts"
import { NAMES, slotFill } from "#test/unit/program/isolation/extract.fixtures.ts"

/** A case: how the fill's core reads q, which sites read f, and the statement's body. */
interface Drawn {
	readonly fill: "directly" | "beneath a derived table"
	readonly sites: "the body once" | "the body twice" | "through g"
	readonly body: "a select" | "an insert"
}

type Situation =
	| `the fill reads q ${Drawn["fill"]}`
	| `f read by ${Drawn["sites"]}`
	| `the body ${Drawn["body"]}`

const drawnGen: Gen<Drawn> = (source) => ({
	fill: source.draw(element(["directly", "beneath a derived table"] as const)),
	sites: source.draw(element(["the body once", "the body twice", "through g"] as const)),
	body: source.draw(element(["a select", "an insert"] as const))
})

const CARRIER = carrierName(0)

/** `q`: app.r's c_a, as c, at c_id = $1. */
const q: Cte = {
	name: "q",
	materialized: "planner",
	query: operandSelect(
		core(
			[targetAs(col("r", "c_a"), "c")],
			[table("app", "r", "r")],
			eq(col("r", "c_id"), param(1, types.integer))
		)
	)
}

/** `f`: the carrier filled with the c of q's rows, as `filled`, read in the fill's core directly or beneath a derived table. */
const filling = (d: Drawn): Cte => ({
	name: "f",
	materialized: "planner",
	query: operandSelect(
		core(
			[
				targetAs(
					call("set_config", [
						lit.text(carrierSetting(CARRIER, "c1"), types.text),
						cast(
							firstNonNull([
								call("array_agg", [cast(col("s", "c"), types.bigint)]),
								cast(lit.text("{}", types.text), types.codes)
							]),
							types.text
						),
						lit.bool(true)
					]),
					"filled"
				)
			],
			[
				d.fill === "directly"
					? cteRefAs("q", "s")
					: derived(
							operandSelect(core([targetAs(col("x", "c"), "c")], [cteRefAs("q", "x")], undefined)),
							"s",
							false
						)
			],
			undefined
		)
	)
})

/** `g`: one row of f's. */
const through: Cte = {
	name: "g",
	materialized: "planner",
	query: operandSelect(
		core([targetAs(lit.int(1, types.integer), "one")], [cteRefAs("f", "f")], undefined)
	)
}

/** The body's FROM: f once, f twice, or g. */
const sitesOf = (d: Drawn): ReadonlyArray<FromItem> =>
	d.sites === "the body once"
		? [cteRefAs("f", "a")]
		: d.sites === "the body twice"
			? [cteRefAs("f", "a"), cteRefAs("f", "b")]
			: [cteRefAs("g", "a")]

/** The statement of a drawn case: q, f and, where drawn, g, under a SELECT of 1 or an INSERT of $2 into app.w. */
const statementOf = (d: Drawn): SqlStatement => {
	const w: WithClause = {
		kind: "ctes",
		recursive: false,
		ctes: d.sites === "through g" ? ([q, filling(d), through] as const) : ([q, filling(d)] as const)
	}
	if (d.body === "a select") {
		return {
			...select(
				proved("oneRow", core([targetAs(lit.int(1, types.integer), "one")], sitesOf(d), undefined))
			),
			with: w
		}
	}
	return {
		kind: "insert",
		with: w,
		table: objectName("app", "w"),
		alias: { kind: "table" },
		onConflict: { kind: "none" },
		returning: [],
		columns: ["c_id"],
		source: {
			kind: "query",
			query: select(
				proved("oneRow", core([targetAs(param(2, types.bigint), "c_id")], sitesOf(d), undefined))
			)
		}
	}
}

/** The carrier a query CTE fills from another query CTE is fed by that CTE's one read, whatever reads the filling CTE. */
export const aQueryCteFillingACarrierFromAnotherQueryCteReadsItForTheFillWhateverSiteReadsIt =
	property.exhaust(finite(drawnGen), {
		needs: {},
		situations: [
			"the fill reads q directly",
			"the fill reads q beneath a derived table",
			"f read by the body once",
			"f read by the body twice",
			"f read by through g",
			"the body a select",
			"the body an insert"
		] satisfies ReadonlyArray<Reached<Situation>>,
		check: (_, k: Case<Situation>) => (d) =>
			Effect.sync(() => {
				k.note(`the fill reads q ${d.fill}`)
				k.note(`f read by ${d.sites}`)
				k.note(`the body ${d.body}`)
				const facts = memberFacts("member", [statementOf(d)], NAMES, (_s, n) => slotFill(n))
				const statement = Arr.getUnsafe(facts.statements, 0)
				const reading = Arr.flatMap(statement.ctes, (cte, at) => (cte.reads.length > 0 ? [at] : []))
				assert.equal(reading.length, 1, "one instance reads app.r: q's, read for the fill alone")
				const qAt = Arr.getUnsafe(reading, 0)
				assert.deepEqual(
					Arr.map(Arr.getUnsafe(statement.ctes, qAt).reads, (r) => r.mode),
					["positive"],
					"q's one read, positive"
				)
				assert.deepEqual(
					statement.fills,
					[{ carrier: CARRIER, joined: [[{ kind: "read", at: { cte: qAt, read: 0 } }]] }],
					"the statement's one fill, joined with q's read"
				)
				assert.ok(
					Arr.every(statement.ctes, (cte) =>
						Arr.every(cte.uses, (u) => {
							const used = statement.ctes[u.cte]
							return used !== undefined && (used.reads.length === 0 || u.cte === qAt)
						})
					),
					"every use of a CTE's instance names an instance of the statement, each of q the one q's read is"
				)
				assert.deepEqual(
					Arr.map(statement.writes, (w) => ({ relation: w.relation, joined: w.joined })),
					d.body === "an insert" ? [{ relation: "W", joined: [] }] : [],
					"the INSERT, through f's one aggregate row, is joined with nothing"
				)
			}),
		oracle: {
			kind: "specification",
			name: "a model: one fill joined with q's one read, positive, q one instance fed by the fill whatever reads f; the INSERT joined with nothing"
		},
		box: "q read by f's fill directly or beneath a derived table, f read by the body once, twice or through g, under a SELECT or an INSERT",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					"\t\t\tthis.instance(n.name, n.cte, n.polarity, n.counted, fedAt(n.feeds, feeds))\n",
				replacement: "\t\t\tthis.instance(n.name, n.cte, n.polarity, n.counted, feeds)\n",
				why: "A query CTE the walk of another's query reads is read for the site's writes wherever in that walk its source stands: q, read beneath f's fill, feeds the writes f's site feeds, so the fill is joined with nothing and an INSERT through f's aggregate row with q's read."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: '\t\t\t\tthis.#arrival === "site" || feeds === "site"\n',
				replacement: '\t\t\t\tfeeds === "site"\n',
				why: "A query CTE's walk names the CTE a fill's core reads by its place among the statement's instances, as at 0c95bb7e: an instance of f resolves no place there, and statementFacts dies."
			}
		]
	})
