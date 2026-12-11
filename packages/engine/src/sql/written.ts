import { nominal } from "#compiler/core/brand.ts"
import type { CorrelatedScope } from "#compiler/sql/ast.ts"

/**
 * The scope inside a correlated scope of a statement grizzle writes by hand (sql/ast.ts CorrelatedScope), a sub-link or
 * a LATERAL derived table: a law's, a write's, an installation's or a binding's, each query it holds built over named
 * relations, CTEs and VALUES, lowering no node, so no WITH a lowering opens stands in it. A lowering's are built in its own (LowerContext inSublink, inLateral), and no module of lower/
 * imports this one (.fallowrc.json zone `sql-written`).
 */
export const writtenCorrelated: CorrelatedScope = nominal<object, CorrelatedScope>()(
	Object.freeze({})
)
