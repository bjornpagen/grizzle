/**
 * A transition's relation parameter bound to a query that has a relation parameter of its own (qti-pie's ledger, every
 * graded write's close: `start.bind({ entries })`): the bound program takes the query's relation parameter as its own,
 * and the let that reads the query binds it to that parameter, whole. Built from qti-pie's probe
 * (LEDGER-NEXT probes/ev/bind-relparam.ts), which was refused GZ0103 "the bound query entries lacks its parameter
 * sittings" when the let passed the query its scalar parameters alone.
 *
 * Oracle: the specification, program.ts queryRows's JSDoc (every parameter the query declares, read as itself).
 */

import * as g from "@bjornpagen/grizzle-schema"
import type * as D from "@bjornpagen/grizzle-schema/desc"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import { repoRoot } from "#test/support/files.ts"

const Sitting = g.relation("Sitting", { stage: g.int8, item: g.str.bytes(16) }, (r) => [r.stage])
const Started = g.relation("Started", { stage: g.int8, item: g.str.bytes(16) }, (r) => [r.stage])
const S = g.schema("S", [Sitting, Started], [])

/** The entries of the asked stages: a query over a relation parameter. */
const entries = g
	.query("entries", S)
	.params({ sittings: g.relationParam({ stage: g.int8 }) })
	.rule((r, p) => {
		const { stage } = r.vars({ asked: p.sittings }).asked
		const { item } = r.vars({ s: Sitting }).s
		return r.atom(p.sittings, { stage }).atom(Sitting, { stage, item }).project({ stage, item })
	})

const start = g
	.transition(S)
	.params({ entries: g.relationParam({ stage: g.int8, item: g.str.bytes(16) }) })
	.changes((u) => [
		u.insert(Started, (r, q) => {
			const row = r.vars({ e: q.entries }).e
			return r.atom(q.entries, row).project(row)
		})
	])

const startProgram = g.updateProgram("start", S, g.call, start.bind({ entries }), [], [], () => [])

/** The rows arguments of each query atom of a let's body. */
const letRows = (program: D.UpdateProgram): ReadonlyArray<ReadonlyArray<D.RowsArgument>> =>
	Arr.flatMap(program.strata, (stratum) =>
		Arr.flatMap(stratum.lets, (l) =>
			l.body.kind === "rules"
				? Arr.flatMap(l.body.arms, (arm) =>
						Arr.flatMap(arm.atoms, (a) => (a.source.kind === "query" ? [a.source.rows] : []))
					)
				: []
		)
	)

const cases = ["the bound program"] as const

export const aTransitionBindsAQueryWithARelationParameter = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => () =>
			Effect.sync(() => {
				const described = descOf(
					repoRoot,
					Arr.map(Rec.toEntries({ S, entries, startProgram }), ([name, value]) => ({
						module: "bind-relparam.schema.ts",
						export: name,
						value
					}))
				)
				assert.ok(
					described.kind === "described",
					`described, not refused: ${
						described.kind === "refused"
							? Arr.join(
									Arr.map(described.refusals, (r) => `${r.code} ${r.message}`),
									"; "
								)
							: ""
					}`
				)
				const input = Option.getOrElse(Arr.head(described.inputs), () =>
					assert.fail("one installation")
				)
				const layer = Option.getOrElse(Arr.head(input.description.schemas), () =>
					assert.fail("the layer")
				)
				const program = Option.getOrElse(Arr.head(layer.updatePrograms), () =>
					assert.fail("the program")
				)
				assert.deepEqual(
					Arr.map(program.params, (p) => [p.name, p.type.kind]),
					[["sittings", "relation"]],
					"the bound program takes the query's relation parameter as its own"
				)
				assert.deepEqual(
					letRows(program),
					[
						[
							{
								name: "sittings",
								value: {
									kind: "rules",
									arms: [
										{
											atoms: [
												{ source: { kind: "relationParam", name: "sittings" }, bindings: [] }
											],
											selection: [],
											projection: [
												{
													name: "stage",
													head: {
														kind: "term",
														value: { kind: "attribute", atom: 0, attribute: "stage" }
													}
												}
											]
										}
									]
								}
							}
						]
					],
					"the let reads the query with its relation parameter bound to the program's, whole"
				)
			}),
		oracle: { kind: "specification", name: "program.ts queryRows's JSDoc" },
		box: "a transition binding a query whose one parameter is a relation parameter",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/program.ts",
				original: "q.bind(recordAs<never>(params.scope.terms))",
				replacement:
					'q.bind(recordAs<never>(Object.fromEntries(Object.entries(params.scope.terms).filter(([n]) => !("relationParam" in (q.params[n] ?? {}))))))',
				why: "The let passes the query its scalar parameters alone, so a relation parameter is dropped and the bind is refused GZ0103."
			}
		]
	}
)
