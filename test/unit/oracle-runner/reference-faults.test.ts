/**
 * The reference evaluator throws a structural fault of the DAG it reads, or of its own reading, as a defect: never a
 * refusal of the case (ReferenceUnsupported), which a suite skips as a case its reference does not state, and never a
 * set of rows, which a suite compares a lowering against (test/support/oracle/reference/evaluate.ts layoutOf,
 * relationUnder, columnIndex, twoOperands, splitShape, and Reference truth through values.ts asBoolean). It refuses a
 * valid DAG's case PostgreSQL raises an error on, never stating rows PostgreSQL does not deliver (evaluate.ts doubleOf,
 * Reference bound). And a declined term's identity names the variant operation it applies, so two operations over one
 * operand are two terms (evaluate.ts variantAtoms).
 *
 * Oracle: the specification, the rules of a valid DAG, each fault breaking one: oracle/dag-validate.ts's, a filter's
 * predicate is boolean, a heading names each column once, an arm has its group's heading, and a node's rows are of its
 * heading's width (a closed row has the heading's width); and the IR's, a range operator a pg_operator of two operands
 * (ir/expr.ts rangeOpCodes) and a split's heading its kind's (ir/rel.ts TextSplit); PostgreSQL's errors, numeric_float8
 * raising 22003 on a numeric out of float8's range and LIMIT raising 2201W on a negative count; and
 * packages/engine/src/ir/expr.ts VariantOp, whose kind, arm and field tell its operations apart.
 *
 * Features: each fault, each error, and each pair of variant operations by what tells it apart.
 */

import { assert } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	faults,
	raised,
	variantDifferences
} from "#test/unit/oracle-runner/reference-faults.dictionary.ts"
import {
	type FaultFeature,
	faultOutcome,
	type RaisedFeature,
	raisedOutcome,
	type VariantFeature,
	variantIdentities
} from "#test/unit/oracle-runner/reference-faults.fixtures.ts"

/** The reference throws each structural fault of a DAG as a defect, never a refusal of the case or a set of rows. */
export const theReferenceThrowsEachStructuralFaultOfADagAsADefectNeverARefusalOfTheCaseOrASetOfRows =
	property.exhaust(finite(word(faults)), {
		box: "a predicate of int4, a heading naming a column twice, a union arm without the union's column of no row and of a row, a node's rows wider than its heading, a range overlap of one operand, and a token split under a separator split's heading of a token and of none",
		needs: {},
		situations: faults satisfies ReadonlyArray<Reached<FaultFeature>>,
		check: (_, c: Case<FaultFeature>) => (fault) =>
			Effect.sync(() => {
				c.note(fault)
				assert.deepEqual(faultOutcome(fault), { kind: "defect" }, fault)
			}),
		oracle: {
			kind: "specification",
			name: "the rules of a valid DAG: oracle/dag-validate.ts's, a filter's predicate is boolean, a heading names each column once, an arm has its group's heading, a node's rows are of its heading's width; the IR's, a range operator of two operands, a split's heading its kind's"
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
			},
			{
				file: "test/support/oracle/reference/evaluate.ts",
				original: `\t\tassert.fail(\`\${describeOp(e.op)} of \${e.args.length} operand(s), not two\`)`,
				replacement: `\t\treferenceUnsupported(\`\${describeOp(e.op)} without two operands\`)`,
				why: "A range operator of one operand refuses the case, which a suite skips, so a rewrite that drops an operand is never caught."
			},
			{
				file: "test/support/oracle/reference/evaluate.ts",
				original:
					"\tif (\n\t\torder.length !== heading.length ||\n\t\theading.length !== names.length ||\n\t\tnew Set(order).size !== names.length\n\t) {",
				replacement: "\tif (order.length < 0) {",
				why: "A split's heading of another column than its kind's is read only where the split makes a row, so a token split of no token under a separator split's heading delivers no row where the DAG is no query."
			}
		]
	})

/** The reference refuses each case PostgreSQL raises an error on, never stating rows PostgreSQL does not deliver. */
export const theReferenceRefusesEachCasePostgreSQLRaisesAnErrorOnNeverStatingRowsItDoesNotDeliver =
	property.exhaust(finite(word(raised)), {
		box: "a percentile_cont over the numeric 10^400 and over the numeric 10^-400, and a take of a bound parameter of -1",
		needs: {},
		situations: raised satisfies ReadonlyArray<Reached<RaisedFeature>>,
		check: (_, c: Case<RaisedFeature>) => (error) =>
			Effect.sync(() => {
				c.note(error)
				assert.deepEqual(raisedOutcome(error), { kind: "refused" }, error)
			}),
		oracle: {
			kind: "specification",
			name: "PostgreSQL's numeric_float8, through float8in, raising 22003 on a numeric whose double is infinite or zero for a nonzero value, and its LIMIT raising 2201W on a negative count"
		},
		kept: [],
		kills: [
			{
				file: "test/support/oracle/reference/evaluate.ts",
				original: "\t\tif (!Number.isFinite(d)) {",
				replacement: "\t\tif (Number.isNaN(d)) {",
				why: "A numeric beyond float8's range is the infinite double, so a percentile_cont over it delivers infinity where PostgreSQL raises 22003."
			},
			{
				file: "test/support/oracle/reference/evaluate.ts",
				original: "\t\tif (d === 0 && n.parts.coefficient !== 0n) {",
				replacement: "\t\tif (d === 0 && n.parts.coefficient < 0n) {",
				why: "A nonzero numeric nearer zero than float8's least is the double zero, so a percentile_cont over it delivers 0 where PostgreSQL raises 22003."
			},
			{
				file: "test/support/oracle/reference/evaluate.ts",
				original: "\t\tif (k < 0n) {",
				replacement: "\t\tif (k < -1n) {",
				why: "A take of a negative bound keeps a prefix of a negative length, every row but the last, where PostgreSQL raises 2201W."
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
