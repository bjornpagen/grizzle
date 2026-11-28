/**
 * The resolution of an installation's index requests to the indexes it holds (sql/index-ref.ts IndexRef, which a plan
 * names): every request, a law's and an access's, resolved by the coverage rule (physical/indexes/coverage.ts resolverOf).
 */
import type { IndexRequest } from "#compiler/ir/products.ts"
import type { IndexRef } from "#compiler/sql/index-ref.ts"

/**
 * The index each request of an installation resolves to (physical/indexes/coverage.ts resolverOf): the one its coverage
 * rule lands it on among the installation's indexes, a request no index of them serves its asker's internal compiler
 * error.
 */
export type IndexResolver = (request: IndexRequest) => IndexRef

/**
 * The index each request lands on among an installation's indexes (physical/indexes/coverage.ts servingOf), none where no
 * index of them serves it: the partial form of IndexResolver, what a read no index planning planned for reads through.
 */
export type IndexServing = (request: IndexRequest) => IndexRef | undefined
