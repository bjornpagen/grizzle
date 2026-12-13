/**
 * A ChangeSet's enumerated members travel by their stages, one stage column per field, whatever their count
 * (write/program/stages.ts): an input drawn up to a quarter of a million facts binds every statement with no refusal,
 * each stage carrying every fact. No bound smaller than PostgreSQL's longest message refuses an input, and it is
 * met by inputs far past what a unit test builds. Every label holds a quote, a backslash and braces.
 *
 * Oracle: the bounds' statement (a specification): no bound a unit test reaches refuses an input, and each stage
 * carries every fact. Features: a few facts, a hundred thousand or more.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec } from "effect"
import { collectInputs } from "#adapter/apply/collect.ts"
import { bindWrite } from "#compiler/runtime/write/bind.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import { servableWrite } from "#compiler/write/program/served.ts"
import { succeeded } from "#test/support/assert.ts"
import { offlineFlight } from "#test/support/offline-flight.ts"
import { parsedOf } from "#test/support/unit/write/changeset/fixtures.ts"
import { upTo } from "#test/support/up-to.ts"
import {
	type CountFeature,
	fact,
	factCount,
	Item,
	program,
	Shop
} from "#test/unit/lower/shapes/relparam.fixtures.ts"

/**
 * A write's enumerated members lower to stage columns, and an input of any count binds every statement with no refusal,
 * each stage carrying every fact.
 *
 * Budget: 2 runs and 6 steered cases, what its suite stated before it became a property
 * (test/unit/lower/shapes/relparam.test.ts:66 at 8cad5bce, its runs and its coverage's cases).
 */
export const aWritesEnumeratedMembersLowerToStageColumnsAndAnInputOfAnyCountBindsEveryStatementWithNoRefusalEachStageCarryingEveryFact =
	property.explore(factCount, {
		needs: {},
		budget: { floor: 1, steered: 6 },
		situations: ["a few facts", "a hundred thousand facts or more"] satisfies ReadonlyArray<
			Reached<CountFeature>
		>,
		check: (_, c: Case<CountFeature>) => (sketch) =>
			Effect.sync(() => {
				const rows = ((count) => upTo(count, fact))(sketch)

				c.note(rows.length >= 100_000 ? "a hundred thousand facts or more" : "a few facts")
				const changes = ChangeSet.empty(Shop).insert(Item, rows)
				const compiled = program(changes)
				const members = collectInputs(compiled.binding.groups, parsedOf(changes).inputs)
				const flight = offlineFlight(servableWrite(compiled), compiled.frontend.codes)
				const bound = succeeded(bindWrite(flight, { members, params: {} }))
				if (bound.kind !== "bound") {
					return assert.fail(`the input binds, not ${bound.kind}`)
				}
				for (const s of bound.sent) {
					succeeded(s.execution())
					for (const step of succeeded(s.stages())) {
						assert.equal(step.rows.count, rows.length, "a stage carries every fact")
					}
				}
				const columnsStaged = Arr.reduce(
					[...flight.stages.values()],
					0,
					(n, stage) => n + Arr.filter(stage.fills, (fill) => fill.kind === "member").length
				)
				assert.ok(
					columnsStaged >= Rec.keys(Item.fields).length,
					`${columnsStaged} member columns staged, one per column`
				)
			}),
		oracle: {
			kind: "specification",
			name: "no bound a unit test reaches refuses an input, and its stages carry every fact"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/codec/recordset.ts",
				original: "\t\tmeasuredArray(column.send, input, values)",
				replacement:
					"\t\tmeasuredArray(column.send, input, { length: Math.min(values.length, 65_535), at: (i) => values.at(i) })",
				why: "A member column of more than 65,535 facts carries only its first 65,535, an invented bound; the search fails."
			}
		]
	})
