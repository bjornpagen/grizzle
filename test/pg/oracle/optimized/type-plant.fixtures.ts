import { aimed, array, type Gen, int } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { conservativeMeta } from "#compiler/ir/rel.ts"
import { flight } from "#compiler/lower/conservative/types.ts"
import type { OptimizedProgram } from "#compiler/lower/optimize/pipeline.ts"
import { builtinType, cast, types } from "#compiler/sql/build.ts"
import { printStatement } from "#compiler/sql/print.ts"
import type { TypePlant } from "#test/pg/oracle/optimized/support.ts"
import { optimizerGenConfig, type QueryCase, queryCaseGen } from "#test/support/oracle/gen/case.ts"
import { canonicallySpelled, int4Type } from "#test/support/oracle/gen/domain.ts"
import { normalQuery } from "#test/support/oracle/gen/query.ts"
import { type GenRelation, schemaName } from "#test/support/oracle/gen/schema.ts"
import { literalOfValue } from "#test/support/oracle/reference/values.ts"
import { programJudged } from "#test/support/oracle/verify/types.ts"
import { Q } from "#test/support/unit/lower/conservative/fixtures.ts"

/** What a case reaches: an attachment's part planted, or a program with no attachment's part to plant. */
export type PlantFeature = "a part planted" | "no attachment's part to plant"

/** The type the plant casts to: a pg_catalog type no delivered column is claimed as. */
const planted = builtinType("name")

/**
 * Each plant of a program: for each attachment's part of a statement of tagged parts whose query as lowered ends in a
 * core, which has a target, that query with its first output column cast through text to `planted`, beside every other
 * part as lowered.
 */
export const plantsOf = (program: OptimizedProgram): ReadonlyArray<TypePlant> => {
	const parts = program.parts
	if (parts.kind !== "tagged") {
		return []
	}
	const judged = programJudged(program, "optimized statement")
	const relations = flight(program.roots)
	return Arr.flatMap(parts.parts, (part, tag): ReadonlyArray<TypePlant> => {
		const body = part.delivered.body
		if (
			body.kind !== "core" ||
			!Arr.some(relations, (r) => r.answer === tag && r.role.kind === "attachment")
		) {
			return []
		}
		const [first, ...rest] = body.targets
		const text = printStatement({
			...part.delivered,
			body: {
				...body,
				targets: [{ ...first, expr: cast(cast(first.expr, types.text), planted) }, ...rest]
			}
		})
		const where = `optimized statement part ${tag}`
		return [
			{
				where,
				judged: Arr.map(judged, (j) =>
					j.where === where ? { ...j, statement: { ...j.statement, sql: { text } } } : j
				)
			}
		]
	})
}

/** An integer in its canonical spelling. */
const integer = (v: number) => canonicallySpelled(literalOfValue(BigInt(v), int4Type))

/** A relation of integer `columns` keyed by `key`. */
const integers = (
	name: string,
	columns: ReadonlyArray<string>,
	key: ReadonlyArray<string>
): GenRelation => ({
	name,
	columns: Arr.map(columns, (c) => ({ name: c, type: int4Type })),
	primaryKey: key,
	keys: [],
	mutable: false
})

/**
 * An attachment's part to plant: R0(k) keyed by k, its rows the parents, and R1(k, v) keyed by (k, v) attached to each
 * at its k as an array, so the optimized program delivers the parents and the attachment as parts of one statement,
 * the attachment's part a core whose first output column the plant casts.
 */
const attachedCase = (
	parents: ReadonlyArray<number>,
	children: ReadonlyArray<readonly [number, number]>
): QueryCase => {
	const r0 = integers("R0", ["k"], ["k"])
	const r1 = integers("R1", ["k", "v"], ["k", "v"])
	const q = new Q()
	const base = (r: GenRelation) =>
		q.base({ name: r.name, heading: r.columns, primaryKey: r.primaryKey }, conservativeMeta)
	const parent = q.region([{ source: base(r0), bind: { k: "k" }, constants: {} }])
	const child = q.region([{ source: base(r1), bind: { k: "k", v: "v" }, constants: {} }])
	const root = q.attach(parent, child, "child", [["k", "k"]], "array", undefined)
	return {
		schema: { name: schemaName, relations: [r0, r1], closed: [], containments: [] },
		facts: {
			R0: Arr.map(Arr.dedupe(parents), (k) => [integer(k)]),
			R1: Arr.map(
				Arr.dedupeWith(children, (a, b) => a[0] === b[0] && a[1] === b[1]),
				([k, v]) => [integer(k), integer(v)]
			)
		},
		query: { dag: normalQuery(q.b.build(Arr.of(root))), params: {} },
		spelling: { mode: "drawn", edge: false }
	}
}

/** An attachment's part to plant (attachedCase), its facts drawn, small. */
const attachedGen: Gen<QueryCase> = (source) =>
	attachedCase(
		source.draw(array(int(0, 3), { min: 0, max: 3 })),
		source.draw(array((s) => [s.draw(int(0, 3)), s.draw(int(0, 3))] as const, { min: 0, max: 4 }))
	)

/** The optimizer's population, aimed at an attachment's part planted by a case that has one (attachedGen). */
export const typePlantSpace = aimed<QueryCase, PlantFeature>(queryCaseGen(optimizerGenConfig), [
	["a part planted", attachedGen]
])
