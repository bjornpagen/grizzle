/**
 * The context a write's host fills run in: the installation's codes, the evaluator of generated fields, and the
 * write's column index.
 */
import type { Codebook } from "#compiler/ir/codes.ts"
import type { ColumnIndex } from "#compiler/runtime/write/cells.ts"
import type { HostEvaluator } from "#compiler/runtime/write/fill.ts"

/** The context the host fills in: the installation's codes, the evaluator of generated fields, and the write's column
 * index (cells.ts ColumnIndex), which every row of the write is laid out by. */
export interface FillContext {
	readonly codes: Codebook
	readonly evaluate: HostEvaluator
	readonly columns: ColumnIndex
}
