/**
 * The correlated scope's type law (sql/ast.ts CorrelatedScope, BuiltInside): a sub-link builder (sql/build.ts exists,
 * notExists, subquery, arrayInside, amongInside) and the LATERAL builder (sql/build.ts correlatedQuery, lateralDerived;
 * LowerContext wrapLateral) take their query through the scope inside the correlated scope, which a lowering's
 * LowerContext inSublink or inLateral alone returns (lower/conservative/context.ts CorrelatedContext), and a correlated
 * scope holds no query its builder did not make. A call passing the outer context, or a sub-link or a LATERAL derived
 * table written as an object of a query built anywhere, is refused by the type checker: no query lowered outside a
 * correlated scope, which would open its own WITH there, derived again at each outer row it reads, stands in one.
 */

import type { Heading } from "#compiler/ir/rel.ts"
import type { LowerContext } from "#compiler/lower/conservative/context.ts"
import type { AmongBody, DerivedTable, Expr, OperandSelect, Select } from "#compiler/sql/ast.ts"
import {
	amongInside,
	arrayInside,
	correlatedQuery,
	exists,
	lateralDerived,
	notExists,
	subquery
} from "#compiler/sql/build.ts"
import type { NameOrigin } from "#compiler/sql/naming.ts"

/** Each builder over the scope inside its correlated scope, which LowerContext inSublink or inLateral returns: admitted. */
export const builtInside = (
	cx: LowerContext,
	q: OperandSelect,
	s: Select,
	m: AmongBody,
	heading: Heading,
	origin: NameOrigin
): ReadonlyArray<unknown> => [
	exists(cx.inSublink(), () => q),
	notExists(cx.inSublink(), () => q),
	subquery(cx.inSublink(), () => q),
	arrayInside(cx.inSublink(), () => s),
	amongInside(cx.inSublink(), () => m),
	lateralDerived(
		cx.lateralQuery(() => q),
		"r1",
		true
	),
	cx.wrapLateral(
		cx.lateralQuery(() => q),
		heading,
		origin,
		"perValue"
	)
]

/** Each builder over the outer context, and each correlated scope of a query built anywhere: refused. */
export const builtOutside = (
	cx: LowerContext,
	q: OperandSelect,
	s: Select,
	m: AmongBody,
	heading: Heading,
	origin: NameOrigin
): ReadonlyArray<unknown> => [
	// @ts-expect-error -- refused: the outer LowerContext is no CorrelatedScope; EXISTS builds its query inside (cx.inSublink())
	exists(cx, () => q),
	// @ts-expect-error -- refused: the outer LowerContext is no CorrelatedScope; NOT EXISTS builds its query inside
	notExists(cx, () => q),
	// @ts-expect-error -- refused: the outer LowerContext is no CorrelatedScope; a scalar sub-query builds its query inside
	subquery(cx, () => q),
	// @ts-expect-error -- refused: the outer LowerContext is no CorrelatedScope; an ARRAY builds its query inside
	arrayInside(cx, () => s),
	// @ts-expect-error -- refused: the outer LowerContext is no CorrelatedScope; a membership builds its rows inside
	amongInside(cx, () => m),
	// @ts-expect-error -- refused: the outer LowerContext is no CorrelatedScope; a LATERAL builds its query inside (cx.inLateral())
	correlatedQuery(cx, () => q),
	// @ts-expect-error -- refused: a LATERAL derived table holds only a query built inside it (CorrelatedQuery)
	lateralDerived(q, "r1", true),
	// @ts-expect-error -- refused: a LATERAL read of a lowering holds only a query built inside it (CorrelatedQuery)
	cx.wrapLateral(q, heading, origin, true),
	// @ts-expect-error -- refused: a sub-link holds only a query its builder made (BuiltInside), never one built anywhere
	((): Expr => ({ kind: "exists", query: q, not: false }))(),
	// @ts-expect-error -- refused: an ARRAY holds only a query its builder made (BuiltInside)
	((): Expr => ({ kind: "array", query: s }))(),
	// @ts-expect-error -- refused: a LATERAL derived table holds only a query built inside it, never one built anywhere
	((): DerivedTable => ({ kind: "derived", query: q, alias: "r1", lateral: true }))()
]
