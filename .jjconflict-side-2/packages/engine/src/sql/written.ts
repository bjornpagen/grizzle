import { nominal } from "#compiler/core/brand.ts"
import type { SublinkScope } from "#compiler/sql/ast.ts"

/**
 * The scope inside a sub-link of a statement grizzle writes by hand (sql/ast.ts SublinkScope): a law's, a write's, an
 * installation's or a binding's, each query it holds a sub-link of built over named relations, CTEs and VALUES, lowering
 * no node, so no WITH a lowering opens stands in it. A lowering's sub-links are built in its own (LowerContext
 * inSublink), and no module of lower/ imports this one (.fallowrc.json zone `sql-written`).
 */
export const writtenSublink: SublinkScope = nominal<object, SublinkScope>()(Object.freeze({}))
