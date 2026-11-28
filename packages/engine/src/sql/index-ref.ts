/**
 * A reference to an index the installation holds, as a plan names it (sql/plan.ts ReadPlan, sql/advice.ts printAdvice):
 * its schema-qualified name, which advice prints; its access method; the installed columns it stores as themselves, in
 * key order, an expression key storing none, which an index-only scan's cover is judged by; and whether its access
 * method returns the values it stores (amcanreturn: a B-tree does, and a GiST index of an operator class with a fetch
 * function; GIN and HNSW never), without which no scan of it is index-only.
 *
 * An IndexRef is minted only by the index engine (physical/indexes/engine.ts planIndexes), for each index the
 * installation holds, a key's, a stored derived relation's unique index or one it created, and a read resolves to the one
 * the coverage rule lands it on (coverage.ts resolverOf), so no plan can name an index the installation does not hold. A
 * read no index serves is a missed index, the internal compiler error of whatever compile asked it (docs/limits.md "Keys and
 * indexes").
 */
import { nominal } from "#compiler/core/brand.ts"
import type { IndexMethod } from "#compiler/core/identity.ts"
import type { ObjectName } from "#compiler/sql/ast.ts"
import type { AccessIndexRequest } from "#compiler/sql/requests.ts"

declare const indexRefBrand: unique symbol

/** What an IndexRef states of its index (see the header). */
interface IndexFacts {
	readonly name: ObjectName
	readonly method: IndexMethod
	readonly stores: ReadonlyArray<string>
	readonly returns: boolean
}

/** An index the installation holds, as a plan names it (see the header). */
export type IndexRef = IndexFacts & { readonly [indexRefBrand]: true }

/** The IndexRef of an index the engine planned or found serving a request: physical/indexes/engine.ts's alone. */
export const indexRef = nominal<IndexFacts, IndexRef>()

/**
 * The index each access request of a plan resolves to (sql/plan.ts resolvePlan): an installation's resolver
 * (physical/indexes/ref.ts IndexResolver), which resolves every request, a law's too, read at a plan's.
 */
export type PlanResolver = (request: AccessIndexRequest) => IndexRef
