/**
 * The resolution of an installation's index requests to the indexes it holds (sql/index-ref.ts IndexRef, which a plan
 * names): every request, a law's and an access's, resolved by the coverage rule (physical/indexes/coverage.ts resolverOf).
 */
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { IndexRequest } from "#compiler/ir/products.ts"
import type { IndexRef } from "#compiler/sql/index-ref.ts"

/**
 * How an installation's requests resolve to its indexes (physical/indexes/coverage.ts resolverOf):
 * - `index`: the index each request resolves to, the one its coverage rule lands it on among the installation's indexes,
 *   read with the installed columns the read through it reads (`needs`, sql/plan.ts PlanScan), which its landing prefers
 *   an index holding (coverage.ts hostOrder), the request's own landing where no read's columns are given, as planning
 *   lands it; a request no index of them serves its asker's internal compiler error;
 * - `pinned`: whether a bitmap read of the searches `requests`, read with the columns `needs`, reads through their
 *   landings alone among the installation's indexes (coverage.ts pinnedIn), which its advice names none of.
 */
export interface IndexResolver {
	readonly index: (request: IndexRequest, needs: ReadonlyArray<string> | undefined) => IndexRef
	readonly pinned: (
		requests: NonEmptyReadonlyArray<IndexRequest>,
		needs: ReadonlyArray<string>
	) => boolean
}

/**
 * The index each request lands on among an installation's indexes (physical/indexes/coverage.ts servingOf), none where no
 * index of them serves it: the partial form of IndexResolver `index`, what a read no index planning planned for reads
 * through.
 */
export type IndexServing = (request: IndexRequest) => IndexRef | undefined
