import { dictionary } from "@bjornpagen/testing/dictionary"

/**
 * The structural faults a DAG can hold that the reference evaluator reads, each breaking one rule of
 * oracle/dag-validate.ts: a filter's predicate is boolean, a heading names each column once, an arm has its group's
 * heading (an arm of no row and an arm of a row, a projection reading its columns of either), and a node's rows are of
 * its heading's width. The rules of a valid DAG are the domain, never cases a person chose.
 */
export const faults = dictionary([
	"a predicate of another carrier than a boolean",
	"a heading naming a column twice",
	"a union arm without a column of the union, of no row",
	"a union arm without a column of the union, of a row",
	"a node's rows wider than its heading"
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
