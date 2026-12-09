/**
 * The property rules of a form or multipart alternative's parts (design 8.5 rules 2, 3 and 11) and of a 3.2
 * `querystring` entry's form content (design 6.1), over every part whatever its order: a part refused by a cause no
 * field carries, or a refused property counted as required, drops what holds it, every part's refusal reported at the
 * media type; otherwise each refused property is refused at `field` scope and only the rest keep a rule.
 *
 * Oracle: design 8.5's property rules and design 6.1's `querystring` content, stated per part.
 */
import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	settlementActual,
	settlementExpected,
	settlementSpace
} from "#test/normalize/part-settlement.fixtures.ts"

/**
 * Every part of a form, multipart or `querystring` alternative is settled together: each refusal is reported, at the
 * media type when one drops the alternative, else at its entry with its wire name, and a refused part keeps no rule.
 */
export const partSettlement = property.exhaust(finite(settlementSpace), {
	box: "every carrier on 3.1 and 3.2, and every requirement and fault of three properties in order",
	needs: {},
	situations: [],
	check: () => (sketch) =>
		Effect.gen(function* () {
			const actual = yield* settlementActual(sketch)
			assert.deepEqual(actual, settlementExpected(sketch))
		}),
	oracle: {
		kind: "specification",
		name: "design 8.5's property rules and design 6.1's `querystring` content, stated per part"
	},
	kept: [],
	kills: [
		{
			file: "packages/cli-generator/src/normalize/bodies.ts",
			original: "Dropping: () => true,",
			replacement: "Dropping: () => false,",
			why: "A part refused by a cause no field carries keeps the alternative; the property fails."
		},
		{
			file: "packages/cli-generator/src/normalize/bodies.ts",
			original: "Refusable: ({ input }) => isRequired(requirement, input.target.name)",
			replacement: "Refusable: () => false",
			why: "A required property refused at field scope keeps the alternative; the property fails."
		},
		{
			file: "packages/cli-generator/src/normalize/bodies.ts",
			original: "drops ? dropAt(home, cause) : fieldAt(input.actual, cause, input.target.name)",
			replacement: "fieldAt(input.actual, cause, input.target.name)",
			why: "A refused optional property in a dropped alternative is reported at field scope, not at the media type; the property fails."
		},
		{
			file: "packages/cli-generator/src/normalize/bodies.ts",
			original:
				'const parts = yield* formParts(ctx, media, (): Requirement => ({ kind: "every" }))',
			replacement: "const parts = yield* formParts(ctx, media, requirementOf)",
			why: "A querystring entry reads its schema's required list, so an optional property's refusal keeps the entry; the property fails."
		},
		{
			file: "packages/cli-generator/src/normalize/bodies.ts",
			original:
				"? PartOutcome.Refusable({ cause: step.cause, findings: step.findings, input })\n\t\t: PartOutcome.Accepted({ findings: step.findings, rule: step.value })",
			replacement:
				"? PartOutcome.Dropping({ cause: step.cause, findings: step.findings })\n\t\t: PartOutcome.Accepted({ findings: step.findings, rule: step.value })",
			why: "A form property's refusal drops the alternative even when the property is optional; the property fails."
		},
		{
			file: "packages/cli-generator/src/normalize/bodies.ts",
			original:
				"? PartOutcome.Dropping({ cause: step.cause, findings: step.findings })\n\t\t: BuiltRule.$match(step.value, {\n\t\t\t\tUsable: ({ rule }) => PartOutcome.Accepted({ findings: step.findings, rule }),\n\t\t\t\tUnsupportedStyle: ({ cause }) =>\n",
			replacement:
				"? PartOutcome.Refusable({ cause: step.cause, findings: step.findings, input })\n\t\t: BuiltRule.$match(step.value, {\n\t\t\t\tUsable: ({ rule }) => PartOutcome.Accepted({ findings: step.findings, rule }),\n\t\t\t\tUnsupportedStyle: ({ cause }) =>\n",
			why: "A multipart property refused by a cause no field carries is refused at field scope when optional and the alternative kept; the property fails."
		}
	]
})
