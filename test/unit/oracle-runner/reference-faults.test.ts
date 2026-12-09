/**
 * The reference evaluator throws a structural fault of the DAG it reads, or of its own reading, as a defect: never a
 * refusal of the case (ReferenceUnsupported), which a suite skips as a case its reference does not state, and never a
 * set of rows, which a suite compares a lowering against (test/support/oracle/reference/evaluate.ts layoutOf,
 * relationUnder, columnIndex, and Reference truth through values.ts asBoolean). And a declined term's identity names the
 * variant operation it applies, so two operations over one operand are two terms (evaluate.ts variantAtoms).
 *
 * Oracle: the specification, oracle/dag-validate.ts's rules of a valid DAG, each fault breaking one: a filter's
 * predicate is boolean, a heading names each column once, an arm has its group's heading, and a node's rows are of its
 * heading's width (a closed row has the heading's width); and packages/engine/src/ir/expr.ts VariantOp, whose kind,
 * arm and field tell its operations apart.
 *
 * Features: each fault, and each pair of variant operations by what tells it apart.
 */

import { assert } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { faults, variantDifferences } from "#test/unit/oracle-runner/reference-faults.dictionary.ts"
import {
	type FaultFeature,
	faultOutcome,
	type VariantFeature,
	variantIdentities
} from "#test/unit/oracle-runner/reference-faults.fixtures.ts"

/** The reference throws each structural fault of a DAG as a defect, never a refusal of the case or a set of rows. */
export const theReferenceThrowsEachStructuralFaultOfADagAsADefectNeverARefusalOfTheCaseOrASetOfRows =
	property.exhaust(finite(word(faults)), {
		box: "a predicate of int4, a heading naming a column twice, a union arm without the union's column of no row and of a row, and a node's rows wider than its heading",
		needs: {},
		situations: faults satisfies ReadonlyArray<Reached<FaultFeature>>,
		check: (_, c: Case<FaultFeature>) => (fault) =>
			Effect.sync(() => {
				c.note(fault)
				assert.deepEqual(faultOutcome(fault), { kind: "defect" }, fault)
			}),
		oracle: {
			kind: "specification",
			name: "oracle/dag-validate.ts: a filter's predicate is boolean, a heading names each column once, an arm has its group's heading, a node's rows are of its heading's width"
		},
		kept: [],
		kills: [
			{
				file: "test/support/oracle/reference/evaluate.ts",
				original: "\t\treturn asBoolean(this.expr(e, scope))",
				replacement: "\t\treturn this.expr(e, scope) === true",
				why: "A predicate of another carrier than a boolean is false, so a filter of an int4 predicate keeps no row where the DAG is no query."
			},
			{
				file: "test/support/oracle/reference/evaluate.ts",
				original: `\t\tif (positions.has(c.name)) {\n\t\t\tassert.fail(\`a heading naming its column \${c.name} twice\`)\n\t\t}\n`,
				replacement: "",
				why: "A heading naming a column twice reads one of its positions by name, and its rows stand as a set."
			},
			{
				file: "test/support/oracle/reference/evaluate.ts",
				original: "\tconst index = Arr.map(to, (c) => columnIndex(from, c.name, at))\n",
				replacement:
					"\tif (rows.length === 0) {\n\t\treturn []\n\t}\n\tconst index = Arr.map(to, (c) => columnIndex(from, c.name, at))\n",
				why: "A projection of no row finds none of its columns, so a union arm without the union's column delivers no row where the DAG is no query."
			},
			{
				file: "test/support/oracle/reference/evaluate.ts",
				original: `\tdefined(layout.positions.get(name), \`\${at}: a column \${name} of its heading\`)`,
				replacement: `\tlayout.positions.get(name) ?? referenceUnsupported(\`\${at}: a column \${name}\`)`,
				why: "A column a heading lacks refuses the case, which a suite skips, so a rewrite that drops a column is never caught."
			},
			{
				file: "test/support/oracle/reference/evaluate.ts",
				original: "\t\tif (row.length !== layout.heading.length) {",
				replacement: "\t\tif (row.length < 0) {",
				why: "A relation holds rows of another width than its heading, a filter's rows under a heading of none of their columns."
			}
		]
	})

/** A declined term's identity tells apart two variant operations over one operand at one type. */
export const aDeclinedTermsIdentityTellsApartTwoVariantOperationsOverOneOperandAtOneType =
	property.exhaust(finite(word(variantDifferences)), {
		box: "the tag and the digest, two fields of one arm, one field of two arms, two arms made, and a field and a make of one arm, each over the operand 1 at int4",
		needs: {},
		situations: variantDifferences satisfies ReadonlyArray<Reached<VariantFeature>>,
		check: (_, c: Case<VariantFeature>) => (difference) =>
			Effect.sync(() => {
				c.note(difference)
				const [a, b] = variantIdentities(difference)
				assert.notDeepEqual(a, b, difference)
			}),
		oracle: {
			kind: "specification",
			name: "packages/engine/src/ir/expr.ts VariantOp: an operation's kind, the arm it reads a field of or makes, and the field it reads"
		},
		kept: [],
		kills: [
			{
				file: "test/support/oracle/reference/evaluate.ts",
				original: '\t\tcase "variant":\n\t\t\treturn variantAtoms(expr.op)',
				replacement: '\t\tcase "variant":\n\t\t\treturn []',
				why: "A variant operation applies nothing its kind and type do not name, so two operations over one operand are one term."
			},
			{
				file: "test/support/oracle/reference/evaluate.ts",
				original: "\t\t\treturn [op.kind, op.handle, op.field]",
				replacement: "\t\t\treturn [op.kind, op.handle]",
				why: "A field read names its arm alone, so two fields of one arm are one term."
			}
		]
	})
