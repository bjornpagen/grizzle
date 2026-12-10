import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { Expr, FromItem, OperandSelect } from "#compiler/sql/ast.ts"
import {
	col,
	derived,
	operandSelect,
	provedCore,
	select,
	subquery,
	target
} from "#compiler/sql/build.ts"
import { namedQuery } from "#compiler/sql/naming.ts"
import { writtenSublink } from "#compiler/sql/written.ts"

/**
 * The alias of the derived row that binds an operation's operands, in the reserved __ namespace no lowering mints: the
 * one FROM item of its own scalar subquery, so a nested binding shadows an enclosing one and reads only its own row.
 */
export const operandsAlias = "__operands"

/** The name of a stage's `i`th operand (operandStage): its row's generated column c<i + 1>. */
const operandName = (i: number): string => `c${i + 1}`

/** The `i`th operand of the stage a core reads (operandStage). */
export const operand = (i: number): Expr => col(operandsAlias, operandName(i))

/**
 * The one row of an operation's operands, SELECT a, b FROM <from>, fenced (sql/ast.ts Fence), read as the derived
 * table __operands(c1, c2, ...), its columns the generated c<n> names every stage's columns take (operand). `from` is
 * none for a binding's first stage, and the stage before it for a stage that computes from it (exactQuotient). The
 * fence keeps PostgreSQL's planner from pulling the row up into the subquery that reads it, which would put a copy of
 * each operand at each of its references and plan the copies' own bindings again, so nesting would cost exponential
 * planning time.
 */
const operandStage = (
	operands: NonEmptyReadonlyArray<Expr>,
	from: ReadonlyArray<FromItem>
): FromItem =>
	derived(
		namedQuery(
			{
				...select(provedCore("oneRow", mapNonEmpty(operands, target), from, [])),
				fence: "barrier"
			},
			mapNonEmpty(operands, (_, i) => operandName(i))
		),
		operandsAlias,
		false
	)

/**
 * `form` over the operands of the last of `stages`, as a one-row scalar subquery, a binding (isOperandBinding);
 * undefined where `form` is. Each stage is the row of its operands (operandStage) over the stage before it, which its
 * operands read through `operand`, the first over nothing. An operation's operand binding (lower/conservative/expr/
 * total.ts bindOperands, exactQuotient) is built of expressions alone, so it holds no lowered rows and no WITH: its
 * scalar subquery is a sub-link grizzle writes by hand (sql/written.ts). A CHECK, an expression index and a query render
 * it alike.
 */
export const boundOver = <F extends Expr | undefined>(
	stages: NonEmptyReadonlyArray<NonEmptyReadonlyArray<Expr>>,
	form: (operands: NonEmptyReadonlyArray<Expr>) => F
): F | Expr => {
	const [first, ...above] = stages
	const top = above.reduce(
		(below, operands) => ({ operands, row: operandStage(operands, [below.row]) }),
		{ operands: first, row: operandStage(first, []) }
	)
	const body = form(mapNonEmpty(top.operands, (_, i) => operand(i)))
	return body === undefined
		? body
		: subquery(writtenSublink, () =>
				operandSelect(provedCore("oneRow", [target(body)], [top.row], []))
			)
}

/** Whether a query is an operation's operand binding (boundOver): a core whose first FROM item is its operand row. */
export const isOperandBinding = (query: OperandSelect): boolean => {
	const body = query.body
	if (body.kind !== "core") {
		return false
	}
	const [row] = body.from
	return row?.kind === "derived" && row.alias === operandsAlias
}
