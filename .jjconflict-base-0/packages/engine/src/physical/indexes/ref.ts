/**
 * The resolution of an installation's index requests to the indexes it holds (sql/index-ref.ts IndexRef, which a plan
 * names): every request, a law's and an access's, resolved by the coverage rule (physical/indexes/coverage.ts resolverOf).
 */
import type { IndexRequest } from "#compiler/ir/products.ts"
import type { IndexLanding, IndexRef } from "#compiler/sql/index-ref.ts"

/**
 * The installed columns a read through a request's index reads (sql/plan.ts PlanScan `needs`), or "planning" where
 * planning lands the request and no read's columns are given.
 */
export type ReadNeeds = ReadonlyArray<string> | "planning"

/**
 * How an installation's requests resolve to its indexes (physical/indexes/coverage.ts resolverOf):
 * - `index`: the index each request resolves to, the one its coverage rule lands it on among the installation's indexes,
 *   read with the installed columns the read through it reads (`needs`, sql/plan.ts PlanScan), which its landing prefers
 *   an index holding (coverage.ts hostOrder), the request's own landing where no read's columns are given, as planning
 *   lands it, or none where no index of them serves it (IndexLanding `unserved`), whose meaning its asker decides;
 * - `pinned`: whether a bitmap read of the search `request`, read with the columns `needs`, reads through its landing
 *   alone among the installation's indexes (coverage.ts pinnedIn), which its advice names none of.
 */
export interface IndexResolver {
	readonly index: (request: IndexRequest, needs: ReadNeeds) => IndexLanding
	readonly pinned: (request: IndexRequest, needs: ReadonlyArray<string>) => boolean
}

/**
 * The index each request lands on among an installation's indexes (physical/indexes/coverage.ts servingOf), none where no
 * index of them serves it: the partial form of IndexResolver `index`, what a read no index planning planned for reads
 * through.
 */
export type IndexServing = (request: IndexRequest) => IndexRef | undefined
