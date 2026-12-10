import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { grizzleFieldName } from "#compiler/core/field-name.ts"
import type { Direction } from "#compiler/core/order.ts"
import type { Heading, HeadingColumn, NodeOf } from "#compiler/ir/rel.ts"
import { plainType } from "#compiler/scalar/native.ts"

/** A parent key column: the parent statement's own column it reads, and its position `at` in that statement's heading. */
export interface ParentKeyColumn extends HeadingColumn {
	readonly at: number
}

/**
 * What a statement delivers: the query's rows, or one heading group of a heterogeneous union delivered to the host (its
 * group index).
 */
export type RowsRole =
	| { readonly kind: "main" }
	| { readonly kind: "headingGroup"; readonly group: number }

/**
 * What a statement delivers, and so what it carries: rows, or an attachment's children. An attachment statement's output
 * columns are the parent key the children belong to, `parentKey`, named as the parent statement's own columns they read,
 * each at its position in the parent's heading, then its own, the child's heading (the statement's `heading`). The two
 * are separate namespaces: a child column may share a parent key column's name. The statement computes its parent's
 * rows itself, in the same snapshot; its parent is the statement whose tree holds it (StatementTree).
 */
export type StatementRole =
	| RowsRole
	| { readonly kind: "attachment"; readonly parentKey: ReadonlyArray<ParentKeyColumn> }

/** The name of the private column a zero-column relation carries. */
const unitColumn = "__unit"

const unitHeading: Heading = Object.freeze([
	{ name: grizzleFieldName(unitColumn), type: plainType("bool") }
])

/** The output columns of a delivered relation: its heading, or the private unit column. */
export const deliveredHeading = (heading: Heading): Heading =>
	heading.length === 0 ? unitHeading : heading

/**
 * The output names of a relation whose columns are `names`: those, or, for a relation of no column, the private unit
 * column's, deliveredHeading's rule over names. The one rule a derived table's or a CTE's heading is named by
 * (sql/naming.ts namedQuery), a read of no field's among them.
 */
export const namesOrUnit = (names: ReadonlyArray<string>): NonEmptyReadonlyArray<string> =>
	isNonEmpty(names) ? names : [unitColumn]

const noKey: ReadonlyArray<ParentKeyColumn> = Object.freeze([])

/** The output columns a statement's role puts before its own: an attachment's parent key, none otherwise. */
export const keyColumns = (role: StatementRole): ReadonlyArray<ParentKeyColumn> =>
	role.kind === "attachment" ? role.parentKey : noKey

/**
 * A statement's SQL output columns, position by position: the columns its role puts first (an attachment's parent key),
 * then its delivered relation's (deliveredHeading), which `heading` types and a decoder reads, then one array column
 * per attachment fused into it (none in a conservative statement). It is the one statement of a statement's columns:
 * every reader that names, counts, positions, casts or decodes them reads it.
 */
export interface StatementOutput<F> {
	readonly heading: Heading
	readonly fused: ReadonlyArray<F>
	/** Every output column's name, position by position: the heading's, then each fused attachment's. */
	readonly names: ReadonlyArray<string>
	/** The position of the delivered relation's i-th column, after the columns its role puts first. */
	readonly own: (i: number) => number
	/** The position of the j-th fused attachment's column, after the heading's. */
	readonly fusedAt: (j: number) => number
}

export const statementOutput = <F extends { readonly name: string }>(
	role: StatementRole,
	own: Heading,
	fused: ReadonlyArray<F>
): StatementOutput<F> => {
	const key = keyColumns(role)
	const delivered = deliveredHeading(own)
	const heading = key.length === 0 ? delivered : [...key, ...delivered]
	return {
		heading,
		fused,
		names: [...heading.map((c) => c.name), ...fused.map((f) => f.name)],
		own: (i) => key.length + i,
		fusedAt: (j) => heading.length + j
	}
}

/**
 * One output column a delivered statement orders by (DeliveredOrder): by its name on its side of the statement's output
 * (statementOutput), a column its role puts first (`key`, an attachment's parent key) or one of its relation's own
 * (`own`), the two names apart, and its direction.
 */
export interface OrderedOutput {
	readonly side: "key" | "own"
	readonly column: string
	readonly direction: Direction
}

/**
 * A run of a delivered statement's order: keys ordered as facts, each value and then each float's zero sign
 * (ir/compare.ts factOrderKeys), or by their values alone, a parent key's columns as its stitch reads them.
 */
export interface OrderSegment {
	readonly by: "facts" | "values"
	readonly keys: ReadonlyArray<OrderedOutput>
}

/**
 * A delivered statement's order, as the output columns its ORDER BY orders by, run by run: the statement's ORDER BY is
 * written from it over its own outputs (conservative/take/order.ts orderOver), and its executable form
 * (lower/template.ts) writes it over that form's, each key at the position of the output it names, never found again
 * from an expression.
 */
export type DeliveredOrder = ReadonlyArray<OrderSegment>

/** The order of a statement delivered in none. */
export const unordered: DeliveredOrder = Object.freeze([])

/**
 * The output position of each key of a delivered statement's order (DeliveredOrder), of role `role` and heading
 * `heading`: a key's column among the columns its role puts first, or among its relation's own after them
 * (statementOutput). Every key names a column of its side, by construction of the order; one that names none is a
 * defect.
 */
export const outputPosition =
	(role: StatementRole, heading: Heading) =>
	(key: OrderedOutput): number => {
		const names = key.side === "key" ? keyColumns(role) : deliveredHeading(heading)
		const i = names.findIndex((c) => c.name === key.column)
		if (i < 0) {
			defect("a delivered statement's order names a column of its output")
		}
		return key.side === "key" ? i : keyColumns(role).length + i
	}

/**
 * A delivered statement of a program, the main statement or a heading group's, or an attachment statement, with the
 * attachment statements stitched onto its rows, in emission order: each attachment's parent is the statement whose tree
 * holds it.
 */
export interface StatementTree<S> {
	readonly statement: S
	readonly attachments: ReadonlyArray<AttachedTree<S>>
}

/** An attachment statement under its parent's rows: the Attach node whose children it delivers. */
export interface AttachedTree<S> extends StatementTree<S> {
	readonly attach: NodeOf<"Attach">
}

/** A program's delivered statements, its main statement or one per heading group in group order, each with its tree. */
export type StatementRoots<S> = NonEmptyReadonlyArray<StatementTree<S>>

/** Each statement of `roots` mapped by `f`, with its position in flight order, the tree kept. */
export const mapTree = <A, B>(
	roots: StatementRoots<A>,
	f: (statement: A, position: number) => B
): StatementRoots<B> => {
	let position = 0
	const attached = (tree: AttachedTree<A>): AttachedTree<B> => {
		const statement = f(tree.statement, position++)
		return { statement, attach: tree.attach, attachments: tree.attachments.map(attached) }
	}
	return mapNonEmpty(roots, (tree): StatementTree<B> => {
		const statement = f(tree.statement, position++)
		return { statement, attachments: tree.attachments.map(attached) }
	})
}

/**
 * Each statement of `roots` mapped by `f`, with its position in flight order, the tree kept; or the first refusal, in
 * flight order.
 */
export const traverseTree = <A, B, E>(
	roots: StatementRoots<A>,
	f: (statement: A, position: number) => Result.Result<B, E>
): Result.Result<StatementRoots<B>, E> => {
	let position = 0
	const attached = (
		trees: ReadonlyArray<AttachedTree<A>>
	): Result.Result<ReadonlyArray<AttachedTree<B>>, E> =>
		Result.each(trees, (tree) =>
			Result.flatMap(f(tree.statement, position++), (statement) =>
				Result.map(attached(tree.attachments), (attachments) => ({
					statement,
					attach: tree.attach,
					attachments
				}))
			)
		)
	return Result.eachNonEmpty(roots, (root) =>
		Result.flatMap(f(root.statement, position++), (statement) =>
			Result.map(attached(root.attachments), (attachments) => ({ statement, attachments }))
		)
	)
}
