import { dictionary } from "@bjornpagen/testing/dictionary"

/**
 * The structural faults a DAG can hold that the reference evaluator reads, each breaking one rule of a valid DAG: of
 * oracle/dag-validate.ts, a filter's predicate is boolean, a heading names each column once, an arm has its group's
 * heading (an arm of no row and an arm of a row, a projection reading its columns of either), a node's rows are of its
 * heading's width, an occurrence reads columns of its source, and a column reference names a column of its node (an
 * occurrence and an anti-join's pair each over a side of no row, which no row's read reaches); and of the IR, a range
 * operator is a pg_operator of two operands (ir/expr.ts rangeOpCodes), and a split's heading is its kind's (ir/rel.ts
 * TextSplit), of a split that makes a row and of one that makes none; and of the catalogue, an aggregate's argument is
 * of a type its overload takes (a sum over a text). A series holds both its ends (ir/rel.ts CallFunctionOver `series`),
 * so none lacks one. The rules of a valid DAG are the domain, never cases a person chose.
 */
export const faults = dictionary([
	"a predicate of another carrier than a boolean",
	"a heading naming a column twice",
	"a union arm without a column of the union, of no row",
	"a union arm without a column of the union, of a row",
	"a node's rows wider than its heading",
	"a range operator of one operand",
	"a split's heading of another column than its kind's, of a row",
	"a split's heading of another column than its kind's, of no row",
	"an occurrence binding a column its source lacks, of no row",
	"an anti-join's pair naming a column its right side lacks, of no row on that side",
	"a sum over a carrier no sum takes"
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
 * The aggregates a window states over its whole partition (ir/rel.ts WindowCallOver, R28's partition aggregate: no order, no
 * frame), each a group's aggregate as well (ir/rel.ts AggregateFn). The window functions are the domain, never cases a
 * person chose.
 */
export const partitionAggregates = dictionary(["count", "sum", "avg", "min", "max"] as const)

/**
 * The ordered-set aggregates whose value is one of the sorted values read alone (PostgreSQL's orderedsetaggs.c: mode's
 * run's first value, percentile_disc's value at its row, percentile_cont's at a whole position), each over values equal
 * under the sort's comparison yet two members, a float's -0 and +0, which the sort leaves in no stated order. The
 * aggregates PostgreSQL defines are the domain, never cases a person chose.
 */
export const undetermined = dictionary([
	"a mode over a run of -0 and +0",
	"a percentile_disc picking among -0 and +0",
	"a percentile_cont at a position among -0 and +0"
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
