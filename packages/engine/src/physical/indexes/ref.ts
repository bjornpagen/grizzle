/**
 * The resolution of an installation's index requests to the indexes it holds (sql/index-ref.ts IndexRef, which a plan
 * names): every request, a law's and an access's, resolved by the coverage rule (physical/indexes/coverage.ts resolverOf).
 */
import type { IndexRequest } from "#compiler/ir/products.ts"
import type { IndexRef } from "#compiler/sql/index-ref.ts"

/**
 * The index each request of an installation resolves to (physical/indexes/coverage.ts resolverOf): the one its coverage
 * rule lands it on among the installation's indexes, read with the installed columns the read through it reads
 * (`needs`, sql/plan.ts PlanScan), which its landing prefers an index holding (coverage.ts hostOrder), the request's own
 * landing where no read's columns are given, as planning lands it; a request no index of them serves its asker's
 * internal compiler error.
 */
export type IndexResolver = (
	request: IndexRequest,
	needs: ReadonlyArray<string> | undefined
) => IndexRef

/**
 * The index each request lands on among an installation's indexes (physical/indexes/coverage.ts servingOf), none where no
 * index of them serves it: the partial form of IndexResolver, what a read no index planning planned for reads through.
 */
export type IndexServing = (request: IndexRequest) => IndexRef | undefined
