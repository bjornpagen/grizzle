/**
 * A refused statement of a described action is judged over its own actions' facts alone (runtime/write/witness.ts
 * hostJudgement, StatementAt `actions`): a described member's rows only PostgreSQL computes, so the statement states
 * none the host holds, and the host never names a fact another statement of the stratum states, which that statement
 * writes, before it or after.
 *
 * The box: Described holds T(id, x), its CHECK Small (x at most 10), and S(id, x), stored. A case's one stratum inserts
 * into T a described member, every row of S, and puts an enumerated fact, (2, x), x drawn from 0 to 20, in a drawn
 * order: two actions of T, each its own statement. T is mutable in its unit, so a put writes it.
 * PostgreSQL refuses the described action's statement by Small, a stored S row's x past 10.
 *
 * The oracle, the specification: the host's judgement of that statement names no witness, `unreported`, whatever the
 * enumerated fact, which its own statement writes, and its laws are what the host decides with no stated row: every law of
 * Small, T's only law CHECK and so the one PostgreSQL refused by (`every`). The enumerated action's statement, refused by Small, is witnessed by its own fact
 * where it breaks Small.
 *
 * Features: the enumerated fact breaking Small, or holding it; the enumerated action written before the described one,
 * or after it.
 */

import { assert, assertVariant, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import { collectInputs } from "#adapter/apply/collect.ts"
import { bindFrame } from "#adapter/wire/batch.ts"
import { StoredRelationName } from "#compiler/core/ids.ts"
import { actionsAt, strataAt } from "#compiler/ir/stratum.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int8 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { check, mutable, relation, schema, unit } from "#compiler/public/schema.ts"
import { bindWrite } from "#compiler/runtime/write/bind.ts"
import { keyWitness } from "#compiler/runtime/write/outcome.ts"
import { inForce } from "#compiler/runtime/write/transport.ts"
import { hostJudgement } from "#compiler/runtime/write/witness.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { flightOf, servableWrite } from "#compiler/write/program/served.ts"
import { succeeded } from "#test/support/assert.ts"
import { unitBracket } from "#test/support/bracket.ts"
import { testArtifacts, testCompile, writeOver } from "#test/support/compile.ts"
import { checking } from "#test/support/policy.ts"
import { descOf, parsedOf } from "#test/support/unit/write/changeset/fixtures.ts"
import { withinMessage } from "#test/support/worlds/execute/offline.ts"

const T = relation("T", { id: int8, x: int8 }, ["id"])
const S = relation("S", { id: int8, x: int8 }, ["id"])
const Described = schema(
	"Described",
	[T, S],
	[unit("T", { id: int8 }, "keyed"), mutable(T), check("Small", T, (t) => Logic.le(t.x, 10n))]
)
const reality = writeOver(succeeded(testArtifacts(Described, testCompile)))
const tName = StoredRelationName("T")

/** Every row of S, the described member. */
const everyS = query(Described).rule((r) => {
	const { id, x } = v(S, "s")
	return r.match(S, { id, x }).find({ id, x })
})

type Situation =
	| "the enumerated fact breaking Small"
	| "the enumerated fact holding Small"
	| "the enumerated action first"
	| "the described action first"

interface Drawn {
	readonly x: number
	readonly enumeratedFirst: boolean
}

const drawnGen = (source: Parameters<ReturnType<typeof int>>[0]): Drawn => ({
	x: source.draw(int(0, 20)),
	enumeratedFirst: source.draw(element([true, false] as const))
})

export const aRefusedDescribedActionsStatementIsJudgedOverItsOwnActionsFactsAloneNeverAnotherStatementsOfItsStratum =
	property.exhaust(finite(drawnGen), {
		box: "a put of (2, x), x from 0 to 20, before or after a described insert of every S into T, in one stratum",
		needs: {},
		situations: [
			"the enumerated fact breaking Small",
			"the enumerated fact holding Small",
			"the enumerated action first",
			"the described action first"
		] satisfies ReadonlyArray<Reached<Situation>>,
		check: (_, c: Case<Situation>) => (drawn) =>
			Effect.sync(() => {
				const breaking = drawn.x > 10
				c.note(
					breaking ? "the enumerated fact breaking Small" : "the enumerated fact holding Small"
				)
				c.note(drawn.enumeratedFirst ? "the enumerated action first" : "the described action first")
				const enumerated = [{ id: 2n, x: BigInt(drawn.x) }]
				const empty = ChangeSet.empty(Described)
				const value = drawn.enumeratedFirst
					? empty.put(T, enumerated).insert(T, everyS)
					: empty.insert(T, everyS).put(T, enumerated)
				const program = succeeded(compileWrite(checking(Described), descOf(value), reality))
				const members = collectInputs(program.binding.groups, parsedOf(value).inputs)
				const flight = flightOf(
					servableWrite(program, unitBracket),
					program.frontend.codes,
					noAdvice
				)
				const bound = succeeded(
					withinMessage(bindWrite(flight, { members, params: {}, transport: inForce(bindFrame) }))
				)
				assertVariant(bound, "kind", "bound", "the ChangeSet binds")
				const w = flight.prepared.witness
				const table = defined(
					Option.getOrUndefined(Arr.findFirst(w.data.tables, (t) => t.name === tName)),
					"T's witness table"
				)
				const small = defined(Arr.head(table.checks).pipe(Option.getOrUndefined), "Small's CHECK")
				const refuser = { kind: "check", owner: table.ident, name: small.name } as const
				const strata = Arr.flatMap(strataAt(w.data.actions), ([stratum, actions]) =>
					Arr.flatMap(actionsAt(actions), ([index, action]) =>
						action.relation === tName ? [{ stratum, index, source: action.source.kind }] : []
					)
				)
				const described = defined(
					Arr.findFirst(strata, (a) => a.source === "described").pipe(Option.getOrUndefined),
					"the described action"
				)
				const slot = defined(
					Arr.findFirst(strata, (a) => a.source === "slot").pipe(Option.getOrUndefined),
					"the enumerated action"
				)
				assert.equal(described.stratum, slot.stratum, "one stratum writes both actions")
				const ofDescribed = hostJudgement(
					w,
					bound.stated,
					{ kind: "actions", stratum: described.stratum, actions: [described.index] },
					refuser
				)
				assert.deepEqual(
					ofDescribed.witness,
					{ kind: "unreported" },
					"the described statement states no fact the host holds, and names none of another statement's"
				)
				assertVariant(
					ofDescribed.laws,
					"kind",
					"every",
					"T's only law CHECK decides the laws with no stated row"
				)
				if (breaking) {
					const ofSlot = hostJudgement(
						w,
						bound.stated,
						{ kind: "actions", stratum: slot.stratum, actions: [slot.index] },
						refuser
					)
					assert.deepEqual(
						ofSlot.witness,
						keyWitness(tName, { id: 2n }),
						"the enumerated statement is witnessed by its own fact"
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "the host names only a fact the refused statement itself states"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/runtime/write/witness.ts",
				original: '\t\t\tcase "described":\n\t\t\t\treturn describedFacts\n',
				replacement:
					'\t\t\tcase "described":\n\t\t\t\treturn { rows: "some", facts: relationsFacts(w, stated, at.stratum, [action.relation]) }\n',
				why: "A described action's statement is judged over every fact the ChangeSet states for its relation at the stratum, the put's among them, which its own statement writes, so the refusal of the described insert names the put's fact as its witness."
			}
		]
	})
