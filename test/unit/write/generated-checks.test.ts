/**
 * A CHECK over a generated field judges the field at the value PostgreSQL generates from its row, so the host finds the
 * row a refusal by such a CHECK names (runtime/write/witness.ts RowReading): a containment into a closed relation whose
 * source is a generated field, and a range's endpoint CHECK of a generated range field, each read through the row's one
 * reading, which evaluates a generated field over the row, never the stated fields alone.
 *
 * The box: Item's generated target of its stated kind, read off a closed relation, contained in the allowed targets, and Slot's generated copy of
 * its stated window, a range over a domain from 0; an insert of up to two rows that hold the CHECK, then one that breaks it.
 * The CHECK PostgreSQL reports is the one over the generated field.
 *
 * The oracle, the specification: the refusal's witness is the key of the first row that breaks the CHECK, and it names
 * every law of that CHECK, each the host judged.
 *
 * Features: each CHECK, a holding row before the breaking one.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { uuidOf } from "#test/support/unit/write/changeset/fixtures.ts"
import {
	caseGen,
	type CheckSituation,
	firstBreaking,
	judgementOf
} from "#test/unit/write/generated-checks.fixtures.ts"

/** A refusal by a CHECK over a generated field names the first row that breaks it and every law of the CHECK. */
export const aRefusalByACheckOverAGeneratedFieldNamesTheFirstRowThatBreaksItAndEveryLawOfTheCheck =
	property.exhaust(finite(caseGen), {
		needs: {},
		situations: [
			"a containment over a generated field",
			"an endpoint CHECK over a generated range field",
			"a holding row before the breaking one"
		] satisfies ReadonlyArray<Reached<CheckSituation>>,
		check: (_, k: Case<CheckSituation>) => (c) =>
			Effect.gen(function* () {
				const outcome = yield* judgementOf(c)
				assert.equal(outcome.kind, "judged", "the insert binds")
				if (outcome.kind !== "judged") {
					return
				}
				const first = firstBreaking(c)
				assert.deepEqual(
					outcome.judged.witness,
					{ kind: "key", relation: outcome.relation, values: { id: uuidOf(first + 1) } },
					"the refusal's witness"
				)
				const named = outcome.judged.laws
				assert.equal(named.kind, "every", "the refusal names every law the host judged")
				if (named.kind === "every") {
					assert.deepEqual(
						Arr.map(named.laws, (l): string => l.id),
						Arr.map(outcome.laws, (l): string => l),
						"the laws the refusal names"
					)
				}
				k.note(
					c.check === "closed"
						? "a containment over a generated field"
						: "an endpoint CHECK over a generated range field"
				)
				if (first > 0) {
					k.note("a holding row before the breaking one")
				}
			}),
		oracle: {
			kind: "specification",
			name: "the first row that breaks the CHECK, every law of it"
		},
		box: "a containment over a generated copy and an endpoint CHECK of a generated range copy, up to two holding rows before one that breaks it",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/runtime/write/witness.ts",
				original: '\t\tif (source.kind !== "value") {',
				replacement:
					'\t\tif (source.kind !== "value" || relation.fields.some((f) => f.name === pair.source.name && f.writing.kind === "generated")) {',
				why: "A containment's generated source is read as the stated fields hold it, which hold none of it, so the CHECK is unjudged and the refusal names no row."
			},
			{
				file: "packages/engine/src/runtime/write/witness.ts",
				original: "\t\t\t\tconst value = judge.reading(relation, row).field(test.field)",
				replacement:
					'\t\t\t\tconst value = relation.fields.some((f) => f.name === test.field && f.writing.kind === "generated") ? nullEvaluated : judge.reading(relation, row).field(test.field)',
				why: "An endpoint CHECK's generated range field is read as the stated fields hold it, which hold none of it, so the CHECK is unjudged and the refusal names no row."
			}
		]
	})
