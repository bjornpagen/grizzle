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
 * read no index serves lands on none (IndexLanding `unserved`): a missed index, the internal compiler error of a compile
 * that planned the installation itself (sql/plan.ts plannedPlan), and the refusal of a served program's compile under a
 * snapshot planned for another workload (sql/advice.ts transactionAdvice, UninstalledIndex) (docs/limits.md "Keys and
 * indexes").
 */
import { nominal } from "#compiler/core/brand.ts"
import type { UnservedWhy } from "#compiler/core/errors.ts"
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

/** A request no index of an installation serves: its label, the relation it is installed on and why (UnservedWhy), as
 * the coverage rule finds it. */
export interface UnservedRequest {
	readonly kind: "unserved"
	readonly label: string
	readonly relation: string
	readonly why: UnservedWhy
}

/**
 * Where a request lands among an installation's indexes (physical/indexes/coverage.ts landingIn): on the index that
 * serves it, or on none (UnservedRequest), which its asker decides the meaning of (see the header).
 */
export type IndexLanding = { readonly kind: "served"; readonly index: IndexRef } | UnservedRequest

/**
 * Whether a read through `index` of the columns `needs` needs no heap fetch: an index-only scan's precondition, which
 * advice prints by (sql/advice.ts), and the cover a read's landing prefers among the indexes that serve it alike
 * (physical/indexes/coverage.ts hostOrder).
 */
export const onlyIndex = (index: IndexRef, needs: ReadonlyArray<string>): boolean =>
	index.returns && needs.every((c) => index.stores.includes(c))

/**
 * How a plan's index reads resolve (sql/plan.ts resolvePlan), each read with the installed columns it reads (`needs`,
 * sql/plan.ts PlanScan): the index each access request lands on (`index`), which its landing prefers an index holding,
 * or none (IndexLanding), and whether a bitmap read's search is pinned to its landing (`pinned`), else read whole. An installation's resolver
 * (physical/indexes/ref.ts IndexResolver), which resolves every request, a law's too, read at a plan's.
 */
export interface PlanResolver {
	readonly index: (request: AccessIndexRequest, needs: ReadonlyArray<string>) => IndexLanding
	readonly pinned: (request: AccessIndexRequest, needs: ReadonlyArray<string>) => boolean
}
