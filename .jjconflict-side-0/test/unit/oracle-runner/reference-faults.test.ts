/**
 * The reference evaluator throws a structural fault of the DAG it reads, or of its own reading, as a defect: never a
 * refusal of the case (ReferenceUnsupported), which a suite skips as a case its reference does not state, and never a
 * set of rows, which a suite compares a lowering against (test/support/oracle/reference/evaluate.ts layoutOf,
 * relationUnder, columnIndex, twoOperands, splitShape, occurrencePlan, planExistence, and Reference truth through
 * values.ts asBoolean). It refuses a valid DAG's case PostgreSQL raises an error on, never stating rows PostgreSQL does
 * not deliver (evaluate.ts doubleOf, Reference bound), and a case whose value PostgreSQL's sort leaves undetermined
 * (Reference orderedSetAggregate). A declined term's identity names the variant operation it applies, so two
 * operations over one operand are two terms (evaluate.ts variantAtoms). And a window's aggregate over its whole
 * partition is its group's over the same rows, at its out column's type (Reference window).
 *
 * Oracle: the specification, the rules of a valid DAG, each fault breaking one: oracle/dag-validate.ts's, a filter's
 * predicate is boolean, a heading names each column once, an arm has its group's heading, a node's rows are of its
 * heading's width (a closed row has the heading's width), an occurrence reads columns of its source, and a column
 * reference names a column of its node; and the IR's, a range operator a pg_operator of two operands (ir/expr.ts
 * rangeOpCodes) and a split's heading its kind's (ir/rel.ts TextSplit); PostgreSQL's errors, numeric_float8 raising
 * 22003 on a numeric out of float8's range and LIMIT raising 2201W on a negative count; PostgreSQL's orderedsetaggs.c,
 * which reads its values after a sort that leaves equal values in no stated order; packages/engine/src/ir/expr.ts
 * VariantOp, whose kind, arm and field tell its operations apart; and a second implementation, the reference's group,
 * which states each aggregate at its column's type.
 *
 * Features: each fault, each error, each undetermined value, each pair of variant operations by what tells it apart,
 * and each aggregate a window states over its whole partition.
 */

import { assert } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	faults,
	partitionAggregates,
	raised,
	undetermined,
	variantDifferences
} from "#test/unit/oracle-runner/reference-faults.dictionary.ts"
import {
	type FaultFeature,
	faultOutcome,
	type PartitionAggregate,
	partitionValues,
	type RaisedFeature,
	raisedOutcome,
	type UndeterminedFeature,
	undeterminedOutcome,
	type VariantFeature,
	variantIdentities
} from "#test/unit/oracle-runner/reference-faults.fixtures.ts"

/** The reference throws each structural fault of a DAG as a defect, never a refusal of the case or a set of rows. */
export const theReferenceThrowsEachStructuralFaultOfADagAsADefectNeverARefusalOfTheCaseOrASetOfRows =
	property.exhaust(finite(word(faults)), {
		box: "a predicate of int4, a heading naming a column twice, a union arm without the union's column of no row and of a row, a node's rows wider than its heading, a range overlap of one operand, a token split under a separator split's heading of a token and of none, a region's occurrence binding y of a source of x and no row, an anti-join's pair naming z of a right side of y and no row, a sum over a text, and a series of its low end alone",
		needs: {},
		situations: faults satisfies ReadonlyArray<Reached<FaultFeature>>,
		check: (_, c: Case<FaultFeature>) => (fault) =>
			Effect.sync(() => {
				c.note(fault)
				assert.deepEqual(faultOutcome(fault), { kind: "defect" }, fault)
			}),
		oracle: {
			kind: "specification",
			name: "the rules of a valid DAG: oracle/dag-validate.ts's, a filter's predicate is boolean, a heading names each column once, an arm has its group's heading, a node's rows are of its heading's width, an occurrence reads columns of its source, a column reference names a column of its node; the IR's, a range operator of two operands, a split's heading its kind's"
		},
		kept: [],
		kills: [
			{
				file: "test/support/oracle/reference/aggregate.ts",
				original: `\t\t\treturn assert.fail(\`sum over \${carrier}, which no sum overload takes\`)`,
				replacement: `\t\t\treturn referenceUnsupported(\`sum over \${carrier}\`)`,
				why: "A sum over a carrier no sum overload takes is a refusal of the case again, as before neon-r2 h-reference#a3, so a suite that skips refusals skips a DAG no checker gives."
			},
			{
				file: "test/support/oracle/reference/evaluate.ts",
				original: `\t\t\t\t\tconst a = defined(\n\t\t\t\t\t\tOption.getOrUndefined(Arr.findFirst(node.args, (x) => x.name === name)),\n\t\t\t\t\t\t\`\${node.id}: a series' argument \${name}\`\n\t\t\t\t\t)\n`,
				replacement: `\t\t\t\t\tconst a =\n\t\t\t\t\t\tOption.getOrUndefined(Arr.findFirst(node.args, (x) => x.name === name)) ??\n\t\t\t\t\t\treferenceUnsupported(\`a series' \${name} end that is no integer\`)\n`,
				why: "A series missing an end is a refusal of the case again, as before neon-r2 h-reference#a3, so a suite that skips refusals skips a DAG no checker gives."
			},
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
			},
			{
				file: "test/support/oracle/reference/evaluate.ts",
				original: "\t\tindex: columnIndex(layout, b.column, o.source.id),",
				replacement: "\t\tindex: layout.positions.get(b.column) ?? -1,",
				why: "An occurrence binding a column its source lacks is read only where the source holds a row, so a region over a source of no row delivers no row where the DAG is no query."
			},
			{
				file: "test/support/oracle/reference/evaluate.ts",
				original: "\t\t\t\tright: columnIndex(right, p.right, node.id),",
				replacement: "\t\t\t\tright: right.positions.get(p.right) ?? -1,",
				why: "An anti-join's pair naming a column its right side lacks is read only where that side holds a row, so an anti-join of a right side of no row keeps every left row where the DAG is no query."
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
				replacement: "\t\tif (!(Number.isFinite(d) || Math.abs(d) === Infinity)) {",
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

/** The reference refuses each ordered-set aggregate whose value PostgreSQL's sort leaves undetermined. */
export const theReferenceRefusesEachOrderedSetAggregateWhoseValuePostgreSQLsSortLeavesUndetermined =
	property.exhaust(finite(word(undetermined)), {
		box: "a mode, a percentile_disc at 0.5 and a percentile_cont at 0, each over the float8 rows -0 and +0",
		needs: {},
		situations: undetermined satisfies ReadonlyArray<Reached<UndeterminedFeature>>,
		check: (_, c: Case<UndeterminedFeature>) => (feature) =>
			Effect.sync(() => {
				c.note(feature)
				assert.deepEqual(undeterminedOutcome(feature), { kind: "refused" }, feature)
			}),
		oracle: {
			kind: "specification",
			name: "PostgreSQL's orderedsetaggs.c: mode_final, percentile_disc_final and percentile_cont_final read their values after tuplesort, which leaves values its comparison holds equal in no stated order, and float8's -0 and +0 compare equal"
		},
		kept: [],
		kills: [
			{
				file: "test/support/oracle/reference/evaluate.ts",
				original:
					"\t\t\t\tif (Arr.some(values, (w) => equal(w, v, type) && !sameMember(w, v, type))) {",
				replacement: "\t\t\t\tif (values.length < 0) {",
				why: "The reference reads the value its own sort placed, -0, where PostgreSQL's sort may place +0, so a lowering's +0 fails a case PostgreSQL may legally answer so."
			}
		]
	})

/** A window's aggregate over its whole partition is its group's over the same rows, at its out column's type. */
export const aWindowsAggregateOverItsWholePartitionIsItsGroupsOverTheSameRowsAtItsOutColumnsType =
	property.exhaust(finite(word(partitionAggregates)), {
		box: "count, sum, avg, min and max over the numeric(10,2) rows 0.01 and 0.02, as a window of no partition key, order or frame and as a group of no key, each out column of numeric(10,2) but count's int8",
		needs: {},
		situations: partitionAggregates satisfies ReadonlyArray<Reached<PartitionAggregate>>,
		check: (_, c: Case<PartitionAggregate>) => (fn) =>
			Effect.sync(() => {
				c.note(fn)
				const { window, group } = partitionValues(fn)
				assert.deepEqual(window, [...group, ...group], fn)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the reference's group of no key over the same rows, which states each aggregate at its column's type"
		},
		kept: [],
		kills: [
			{
				file: "test/support/oracle/reference/evaluate.ts",
				original: "\t\t\t\tout.push([...row, coerce(value, outType)])",
				replacement: "\t\t\t\tout.push([...row, value])",
				why: "A window's avg over numeric(10,2) stands at the aggregate's own scale, 0.015, where its column, and the group's, holds 0.02."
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
