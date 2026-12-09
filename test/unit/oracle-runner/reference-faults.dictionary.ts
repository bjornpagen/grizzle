import { dictionary } from "@bjornpagen/testing/dictionary"

/**
 * The structural faults a DAG can hold that the reference evaluator reads, each breaking one rule of a valid DAG: of
 * oracle/dag-validate.ts, a filter's predicate is boolean, a heading names each column once, an arm has its group's
 * heading (an arm of no row and an arm of a row, a projection reading its columns of either), and a node's rows are of
 * its heading's width; and of the IR, a range operator is a pg_operator of two operands (ir/expr.ts rangeOpCodes), and
 * a split's heading is its kind's (ir/rel.ts TextSplit), of a split that makes a row and of one that makes none. The
 * rules of a valid DAG are the domain, never cases a person chose.
 */
export const faults = dictionary([
	"a predicate of another carrier than a boolean",
	"a heading naming a column twice",
	"a union arm without a column of the union, of no row",
	"a union arm without a column of the union, of a row",
	"a node's rows wider than its heading",
	"a range operator of one operand",
	"a split's heading of another column than its kind's, of a row",
	"a split's heading of another column than its kind's, of no row"
] as const)

/**
 * The errors PostgreSQL raises over a valid DAG's case, where the reference would state rows PostgreSQL never delivers:
 * a numeric cast to float8 (numeric_float8, through float8in) whose double lies out of float8's range, 22003, infinite
 * or zero for a nonzero value; and a LIMIT of a negative count, 2201W. PostgreSQL's errors are the domain, never cases
 * a person chose.
 */
export const raised = dictionary([
	"a numeric beyond float8's range",
	"a nonzero numeric nearer zero than float8's least",
	"a negative take bound"
] as const)

/**
 * What tells two variant operations apart (packages/engine/src/ir/expr.ts VariantOp): their kinds, a tag's and a
 * digest's or a field's and a make's of one arm; a field read's field, of one arm; a field read's arm, of one field; and
 * a make's arm. The fields of a variant operation are the domain, never cases a person chose.
 */
export const variantDifferences = dictionary([
	"the tag and the digest",
	"two fields of one arm",
	"one field of two arms",
	"two arms made",
	"a field and a make of one arm"
] as const)
