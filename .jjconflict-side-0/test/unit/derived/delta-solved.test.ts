/**
 * A delta rule states a solution for every variable its closure binds by a computed equality (analysis/theory/upkeep.ts
 * withSolved, analysis/theory/unit.ts solvedConjuncts): the closure from the delta's bindings is the one fixpoint a
 * rule's closure is (unit.ts closure), each equality's forward value or backward solution read beside the keys it
 * reaches, so an equality that reads a variable a key binds is solved too, and navigation reads the solved variable's
 * relation by its key, where the equality alone left it read across the unit and filtered.
 *
 * The box is each shape of delta-solved.fixtures.ts, stored at the place by its checked delta form: ledger's
 * SittingOrder, a mark beside the mark numbered one less, its equality over the delta's own variables; and a place's
 * value beside the value of its mark numbered one less than its link's target, the target bound by the link's key.
 *
 * The oracle is the rule restated as a model (a specification): delta-solved.fixtures.ts statedOf.
 *
 * Features: each shape.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { succeeded } from "#test/support/assert.ts"
import { compiledOf } from "#test/support/unit/analysis/theory/rule-query.fixtures.ts"
import {
	type Shape,
	shapeGen,
	solvedSchemaOf,
	statedIn,
	statedOf
} from "#test/unit/derived/delta-solved.fixtures.ts"

/** A delta rule states a solution for every variable its closure binds by an equality, one a key binds among them. */
export const aDeltaRuleStatesASolutionForEveryVariableItsClosureBindsByAnEqualityOneAKeyBindsAmongThem =
	property.exhaust(finite(shapeGen), {
		needs: {},
		situations: ["previous number's mark", "linked mark"] satisfies ReadonlyArray<Reached<Shape>>,
		check: (_, c: Case<Shape>) => (shape) =>
			Effect.sync(() => {
				const artifacts = succeeded(
					compiledOf(solvedSchemaOf(shape)),
					"every schema of the box compiles"
				)
				assert.deepEqual(statedIn(artifacts), statedOf(shape), shape)
				c.note(shape)
			}),
		oracle: {
			kind: "specification",
			name: "analysis/theory/upkeep.ts withSolved: a gained rule states a solution for every variable its closure from the delta's bindings binds by a computed equality, the variables its keys bind among what the equality reads"
		},
		box: "a mark beside the mark numbered one less, and a place's value beside its mark numbered one less than its link's target, each stored at the place by its checked delta form",
		kept: [
			{
				token: ReplayToken(
					"test/unit/derived/delta-solved.test.ts#aDeltaRuleStatesASolutionForEveryVariableItsClosureBindsByAnEqualityOneAKeyBindsAmongThem:-:1"
				),
				reason:
					"A place's value beside its mark numbered one less than its link's target: the gained rule of a place's write reads the link at its key and states no solution of the mark's number, which the target its key binds gives, so navigation reads every mark of the place and filters them by n + 1 = target, where one probe of Mark's key finds the row (neon-r2 theory-units#6)",
				since: "2026-12-09"
			}
		],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/unit.ts",
				original: "\tconst { steps } = closure(conjuncts, occurrences, bound)\n",
				replacement: "\tconst { steps } = closure(conjuncts, [], bound)\n",
				why: "A delta rule's equalities solved from the delta's own variables alone, no key read beside them: a place's write reads its link by the key and leaves the mark's number unsolved, so its upkeep reads every mark of the place where one probe of Mark's key finds the row."
			}
		]
	})
