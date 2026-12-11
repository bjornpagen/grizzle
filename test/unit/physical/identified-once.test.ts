/**
 * The planned graph outlines each PL/pgSQL body once (physical/planned/graph.ts outlineOf), each query of it made
 * canonical once and identified once on each relation it reads a row of, once where it reads none (BodyQuery), so each
 * event a trigger of it fires for walks the outline (walkOutline) and makes no query again, where each event walked the
 * body whole, every query it met made canonical and identified again: pantry's generate at 8ee4da21, 37,427 identities
 * in 3,962 ms of plannedGraph, against 35,395 in 3,683 ms, its graph the same byte for byte.
 *
 * The box: installations of one or two trigger functions and a routine no trigger runs, over one or two relations, each
 * running each trigger function on some of INSERT, UPDATE and DELETE, by a capture of each or by one constraint
 * trigger; each body PERFORMs calls and RAISEs them as options, calls of four functions of NEW.c or of nothing, around
 * an IF of up to three branches and an ELSE, nested two deep, each branch's condition TG_OP's comparison with an event
 * or a call.
 *
 * The property: each walk's reach is the model's walk of the sketch, its calls, its RAISEs, and its queries as the
 * graph numbers them (which walks and which of their RAISEs share each); and the graph makes each piece of each body
 * canonical once, identified once on each relation that reads a row and meets it, once where it reads none.
 *
 * Oracle: the model of the sketch (identified-once.fixtures.ts modelOf), sharing nothing with the graph but the printed
 * names of functions and relations; and the counted calls of canonicalPiece and identityOf (kernel/calls.ts
 * callCounts).
 *
 * Features: one function fired by several events on one table, and on two tables; a branch an event decides against,
 * one it decides for before what follows it, and one no event decides; a nested IF; a RAISE met; a piece of a row, and
 * one of none, met on two tables; a capture and a constraint trigger; a trigger function no trigger runs; a routine.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { type Reached } from "@bjornpagen/testing/features"
import { assertThat, multisetOf, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { installedLocks } from "#compiler/deploy/locks/demand.ts"
import { judgeNames, plannedCapture } from "#compiler/physical/ddl/rules.ts"
import {
	noPins,
	type PlannedReachKey,
	type PlannedStep,
	plannedGraph
} from "#compiler/physical/planned/graph.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import type { CountedFunction } from "#test/support/kernel/coverage.ts"
import {
	type Feature,
	modelOf,
	routineName,
	signatureOf,
	sketchGen,
	slotsOf,
	statementsOf,
	type Walk
} from "#test/unit/physical/identified-once.fixtures.ts"

const graphFile = "packages/engine/src/physical/planned/graph.ts"

/** The graph's making of a piece canonical, and of a query's identity. */
const sites = Object.freeze({
	canonicalPiece: { file: graphFile, name: "canonicalPiece" } satisfies CountedFunction,
	identityOf: { file: graphFile, name: "identityOf" } satisfies CountedFunction
})

/**
 * Each walk of a body is the model's, and the graph makes each piece of the bodies canonical once and identifies it
 * once on each relation that reads a row and meets it, once where it reads none.
 */
export const thePlannedGraphOutlinesEachBodyOnceAndIdentifiesEachQueryOncePerRelationItReadsARowOf =
	property.explore(sketchGen, {
		needs: { calls: callCounting },
		situations: [
			"one function fired by several events on one table",
			"one function on two tables",
			"a branch an event decides against",
			"a branch an event decides for, before what follows it",
			"an undecided branch of a trigger's walk",
			"a nested IF",
			"a RAISE met",
			"a row piece met on two tables",
			"a piece of no row met on two tables",
			"a capture",
			"a constraint trigger",
			"a trigger function no trigger runs",
			"a routine"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (sketch) =>
			Effect.gen(function* () {
				const statements = statementsOf(sketch)
				const modeled = modelOf(sketch)
				for (const feature of modeled.reached) {
					c.note(feature)
				}
				const [graph, counted] = yield* callCounts(
					Effect.sync(() =>
						plannedGraph(
							statements,
							{
								deltas: [],
								capture: plannedCapture,
								parts: [],
								tags: [],
								tagVariable: judgeNames.tags,
								dispatchVariable: judgeNames.tag
							},
							installedLocks(statements),
							new Map(
								Arr.flatMap(statements, (s) =>
									s.kind === "createFunction" ? [[printObjectName(s.name), noPins] as const] : []
								)
							)
						)
					),
					sites
				)
				const slots: Array<readonly [number, string]> = []
				/** The steps of the reach of `key` (PlannedReach). */
				const stepsOf = (key: PlannedReachKey): ReadonlyArray<PlannedStep> =>
					defined(graph.reaches[key], `the reach ${key}`).steps
				/** Every query the reach of `key` may run, its guarded branches' and its refusals' among them. */
				const queriesIn = (key: PlannedReachKey): ReadonlyArray<number> =>
					Arr.flatMap(stepsOf(key), (step) => {
						switch (step.kind) {
							case "run":
								return step.queries
							case "loop":
								return [...step.head.queries, ...queriesIn(step.body)]
							case "guarded":
								return queriesIn(step.reach)
							case "refusal":
								return queriesIn(step.refusal.reach)
						}
					})
				/** Every function the reach of `key` may call, its guarded branches' and its refusals' among them. */
				const callsIn = (key: PlannedReachKey): ReadonlyArray<string> =>
					Arr.flatMap(stepsOf(key), (step) => {
						switch (step.kind) {
							case "run":
								return step.calls
							case "loop":
								return [...step.head.calls, ...callsIn(step.body)]
							case "guarded":
								return callsIn(step.reach)
							case "refusal":
								return callsIn(step.refusal.reach)
						}
					})
				/** The queries the reach of `key` runs, its guarded branches' among them, and each refusal's apart. */
				const slotsIn = (
					key: PlannedReachKey
				): { readonly queries: ReadonlyArray<number>; readonly raises: ReadonlyArray<ReadonlyArray<number>> } => {
					const parts = Arr.map(stepsOf(key), (step) => {
						switch (step.kind) {
							case "run":
								return { queries: step.queries, raises: [] }
							case "loop": {
								const body = slotsIn(step.body)
								return { queries: [...step.head.queries, ...body.queries], raises: body.raises }
							}
							case "guarded":
								return slotsIn(step.reach)
							case "refusal":
								return { queries: [], raises: [[...new Set(queriesIn(step.refusal.reach))]] }
						}
					})
					return {
						queries: [...new Set(Arr.flatMap(parts, (p) => p.queries))],
						raises: Arr.flatMap(parts, (p) => p.raises)
					}
				}
				const walked = (key: PlannedReachKey, walk: Walk): void => {
					const { queries, raises } = slotsIn(key)
					assertThat([...new Set(callsIn(key))], setOf(walk.calls), `the functions ${walk.id} calls`)
					assert.equal(raises.length, walk.raises.length, `the RAISEs ${walk.id} may run`)
					for (const slot of slotsOf({ id: walk.id, queries: [...new Set(queries)], raises })) {
						slots.push(slot)
					}
				}
				for (const table of modeled.tables) {
					const triggers = graph.relations[table.name]?.triggers ?? []
					assert.deepEqual(
						Arr.map(triggers, (t) => `${t.event} ${t.fires}`),
						Arr.map(table.walks, (w) => `${w.event ?? "no event"} ${w.fires}`),
						`the triggers of ${table.name}`
					)
					for (const [i, walk] of table.walks.entries()) {
						walked(defined(triggers[i], `the trigger of ${walk.id}`).reach, walk)
					}
				}
				if (modeled.routine !== undefined) {
					const routine = defined(graph.functions[printObjectName(routineName)], "the routine")
					walked(
						routine.kind === "declared" ? assert.fail("the routine is declared") : routine.reach,
						modeled.routine
					)
				}
				const walks = [
					...Arr.flatMap(modeled.tables, (table) => table.walks),
					...(modeled.routine === undefined ? [] : [modeled.routine])
				]
				assertThat(
					signatureOf(slots),
					multisetOf(signatureOf(Arr.flatMap(walks, (walk) => slotsOf(walk)))),
					"the walks and RAISEs that share each query"
				)
				assert.equal(counted.canonicalPiece, modeled.pieces, "the pieces made canonical")
				assert.equal(counted.identityOf, modeled.identities, "the identities made")
			}),
		oracle: {
			kind: "specification",
			name: "the model's walks of the sketch (modelOf), and the counted canonical pieces and identities"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/planned/graph.ts",
				original:
					"\t\t\twalked: walkOutline(\n\t\t\t\toutline,\n",
				replacement:
					'\t\t\twalked: walkOutline(\n\t\t\t\toutlineOf(defined(indexed.plFunctions.get(printObjectName(shape.function)), "the trigger\'s function"), deltaTypes, { kind: "other", variable: judge.dispatchVariable, walked: walkedTags }),\n',
				why: "Each event a trigger fires for outlines its body again, every piece made canonical and identified again, as each event's walk of the body did."
			},
			{
				file: "packages/engine/src/physical/planned/graph.ts",
				original: '\t\tif (!this.#row || runner.kind === "call") {\n',
				replacement: '\t\tif (runner.kind === "call") {\n',
				why: "A query that reads no row is identified on each relation whose trigger meets it: one query id, two identities, the bound counting it twice."
			},
			{
				file: "packages/engine/src/physical/planned/graph.ts",
				original:
					'\t\tconst made = identityOf([...this.#parts, ["row", runner.table], this.#value])\n',
				replacement: "\t\tconst made = identityOf([...this.#parts, this.#value])\n",
				why: "A query that reads a row is identified once whatever relation it reads it of: two relations' query ids, one identity, the bound counting one."
			},
			{
				file: "packages/engine/src/physical/planned/graph.ts",
				original:
					"\t\tconst known = this.#rowed.get(runner.table)\n\t\tif (known !== undefined) {\n",
				replacement:
					"\t\tconst known = this.#rowed.get(runner.table)\n\t\tif (known !== undefined && this.#rowed.size < 0) {\n",
				why: "A query is identified again at each walk that meets it on a relation it was identified on."
			},
			{
				file: "packages/engine/src/physical/planned/graph.ts",
				original: "\t\t\tif (holds !== false) {\n",
				replacement: '\t\t\tif (holds !== false || runner.kind === "trigger") {\n',
				why: "A trigger's walk meets the body of a branch its event decides against."
			},
			{
				file: "packages/engine/src/physical/planned/graph.ts",
				original: "\t\t\tif (holds === true) {\n\t\t\t\treturn\n",
				replacement: '\t\t\tif (holds === true && runner.kind === "call") {\n\t\t\t\treturn\n',
				why: "A trigger's walk goes on past a branch its event decides for, to the branches and the ELSE it never runs."
			},
			{
				file: "packages/engine/src/physical/planned/graph.ts",
				original:
					"\t\t\tran(b.conditionRun)\n\t\t\tconst holds = decided(b.condition, runner)\n",
				replacement: "\t\t\tconst holds = decided(b.condition, runner)\n",
				why: "A walk plans no branch's condition, which PL/pgSQL plans at each test of it."
			}
		]
	})
