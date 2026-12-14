/**
 * A `not` (normalize/schemas.ts, emit/domain.ts): a string schema negating an operand that admits every value, the
 * boolean schema `true` or an object of keywords that assert nothing (annotations, identifiers, extensions), admits
 * nothing, so normalize keeps its `not` asserted on the client and the domain module reads the schema as `nothing`;
 * one negating an operand that asserts is not asserted here, a notice, and the schema reads as its string.
 *
 * Oracle: JSON Schema 2020-12 (Core §4.3.2, Validation §9): `true` and a schema of annotations alone admit every
 * instance, so their negation admits none.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	actualOf,
	expectedOf,
	type NegationFeature,
	negationFeatures,
	negationSpace
} from "#test/normalize/negation.fixtures.ts"

/** A drawn `not` reads as JSON Schema states it, in normalize and in the domain module alike. */
export const negation = property.explore(negationSpace, {
	needs: {},
	situations: [
		"an empty operand",
		"an annotated operand",
		"an extension operand",
		"the boolean true",
		"an asserting operand"
	] satisfies ReadonlyArray<Reached<NegationFeature>>,
	check: (_, c: Case<NegationFeature>) => (sketch) =>
		Effect.gen(function* () {
			c.noteAll(negationFeatures(sketch))
			const actual = yield* actualOf(sketch)
			assert.deepEqual(actual, expectedOf(sketch))
		}),
	oracle: {
		kind: "specification",
		name: "JSON Schema 2020-12: `true` and a schema of annotations alone admit every instance, so their negation admits none"
	},
	kept: [],
	budget: { floor: 8, steered: 32 },
	kills: [
		{
			file: "packages/cli-generator/src/model/annotation.ts",
			original:
				"schema === true || (isObject(schema) && Arr.every(Record.keys(schema), assertsNothing))",
			replacement: "isObject(schema) && Record.isEmptyReadonlyRecord(schema)",
			why: "A `not` of an annotated operand or of `true` is read as not asserted, so a value it refuses is sent unvalidated; the property fails (the census 5 shape: an annotation read as a keyword)."
		},
		{
			file: "packages/cli-generator/src/emit/domain.ts",
			original: '\tOption.exists(keyword(node, "not"), admitsEverything)',
			replacement:
				'\tOption.exists(keyword(node, "not"), (value) => isObject(value) && Record.isEmptyReadonlyRecord(value))',
			why: "The domain module reads only `not: {}` as admitting nothing, so a kept annotated `not` admits its string; the property fails."
		}
	]
})
