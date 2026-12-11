/**
 * The sub-link scope's type law (sql/ast.ts SublinkScope, BuiltInside): a sub-link builder (sql/build.ts exists,
 * notExists, subquery, arrayInside, amongInside) takes its query through the scope inside the sub-link, which a lowering's
 * LowerContext inSublink alone returns (lower/conservative/context.ts SublinkContext), and a sub-link holds no query
 * its builder did not make. A call passing the outer context, or a sub-link written as an object of a query built
 * anywhere, is refused by the type checker: no query lowered outside a sub-link, which would open its own WITH there,
 * derived again at each row the sub-link is read at, stands in one.
 */

import type { LowerContext } from "#compiler/lower/conservative/context.ts"
import type { AmongBody, Expr, OperandSelect, Select } from "#compiler/sql/ast.ts"
import { amongInside, arrayInside, exists, notExists, subquery } from "#compiler/sql/build.ts"

/** Each builder over the scope inside its sub-link, which LowerContext inSublink returns: admitted. */
export const builtInside = (
	cx: LowerContext,
	q: OperandSelect,
	s: Select,
	m: AmongBody
): ReadonlyArray<unknown> => [
	exists(cx.inSublink(), () => q),
	notExists(cx.inSublink(), () => q),
	subquery(cx.inSublink(), () => q),
	arrayInside(cx.inSublink(), () => s),
	amongInside(cx.inSublink(), () => m)
]

/** Each builder over the outer context, and each sub-link of a query built anywhere: refused. */
export const builtOutside = (
	cx: LowerContext,
	q: OperandSelect,
	s: Select,
	m: AmongBody
): ReadonlyArray<unknown> => [
	// @ts-expect-error -- refused: the outer LowerContext is no SublinkScope; EXISTS builds its query inside (cx.inSublink())
	exists(cx, () => q),
	// @ts-expect-error -- refused: the outer LowerContext is no SublinkScope; NOT EXISTS builds its query inside
	notExists(cx, () => q),
	// @ts-expect-error -- refused: the outer LowerContext is no SublinkScope; a scalar sub-query builds its query inside
	subquery(cx, () => q),
	// @ts-expect-error -- refused: the outer LowerContext is no SublinkScope; an ARRAY builds its query inside
	arrayInside(cx, () => s),
	// @ts-expect-error -- refused: the outer LowerContext is no SublinkScope; a membership builds its rows inside
	amongInside(cx, () => m),
	// @ts-expect-error -- refused: a sub-link holds only a query its builder made (BuiltInside), never one built anywhere
	((): Expr => ({ kind: "exists", query: q, not: false }))(),
	// @ts-expect-error -- refused: an ARRAY holds only a query its builder made (BuiltInside)
	((): Expr => ({ kind: "array", query: s }))()
]
