/**
 * approximateNearest (check/approximate): which searches are eligible, and which results they make approximate.
 *
 * - **Eligibility:** a search is admitted exactly when its one rule, read once per execution, ranks by a query
 *   vector's cosine distance to a stored vector HNSW can index, the query vector a parameter or the vector of another
 *   match than the ranked vector's, whose whole key the match fixes to parameters, its `by` naming a column and its
 *   `take` a positive integer; every other search is refused for one of the reasons its broken rules name (test/unit/check/approximate.ts),
 *   and an admitted one seals one search node.
 * - **Provenance:** a page over a result, and a derived definition of it, are misuses exactly when a search lies among
 *   what the result is computed from, whatever lies between.
 *
 * Oracles: the eligibility rule restated over the drawn search; a result is approximate exactly when it is computed
 * from a search.
 *
 * Features: each broken rule, each reading refused or admitted, a vector at HNSW's bound, and each composition.
 */

import { aimed, type Aimed, constant, map } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { hnswPolicy } from "#compiler/check/approximate/policy.ts"
import { topoOrder } from "#compiler/ir/dag.ts"
import type { NodeOf, RelDag } from "#compiler/ir/rel.ts"
import {
	admittedGen,
	type Composition,
	type Provenance,
	provenanceGen,
	type Reading,
	type SearchCase,
	searchCaseGen,
	type SearchRule
} from "#test/unit/check/approximate.ts"

/** The sealed search nodes of a checked query. */
export const searches = (dag: RelDag): ReadonlyArray<NodeOf<"ApproximateNearest">> =>
	Arr.filter(
		topoOrder(dag),
		(n): n is NodeOf<"ApproximateNearest"> => n.kind === "ApproximateNearest"
	)

/** The readings of a search inside an attachment's child. */
type AttachedReading = Extract<
	Reading,
	"an attachment filtering by its parent" | "an attachment binding its parent"
>

/** What an eligibility case reached: the rules it broke, a reading refused or admitted, a vector at HNSW's bound. */
export type EligibilityFeature =
	| SearchRule
	| `refused, ${AttachedReading}`
	| `admitted, ${Extract<Reading, "the query" | "an import bound to a parameter">}`
	| "admitted at HNSW's bound"
	| "admitted, a keyed vector"
	| "admitted, a vector its where keys"
	| "refused, its own keyed vector"

const rules = [
	"by naming no column",
	"a bound that is no positive integer",
	"a source read per parent row",
	"a source read per outer row",
	"a score that is no query distance",
	"a union",
	"an aggregate",
	"an indexed vector past HNSW's bound",
	"by naming another column"
] as const satisfies ReadonlyArray<SearchRule>

/** The eligibility property's situations: each broken rule, each reading refused or admitted, each admitted score. */
export const eligibilitySituations = [
	...rules,
	"refused, an attachment filtering by its parent",
	"refused, an attachment binding its parent",
	"admitted, the query",
	"admitted, an import bound to a parameter",
	"admitted at HNSW's bound",
	"admitted, a keyed vector",
	"admitted, a vector its where keys",
	"refused, its own keyed vector"
] as const satisfies ReadonlyArray<EligibilityFeature>

/** An admitted search read as the query: a parameter's distance, a few dimensions, nearest by distance, bounded by 1. */
const admitted: SearchCase = {
	dimensions: 3,
	score: "query distance",
	union: false,
	by: "distance",
	take: 1,
	reading: "the query"
}

/**
 * The search each situation is reached by on every draw, the admitted search with one part changed, read off the
 * eligibility rule (approximate.ts searchVerdict): by a stray name the heading has not; take 0; read in an attachment
 * per parent row, or imported bound to an outer variable; a stored weight's score; a union; an aggregate; a vector
 * one dimension past HNSW's bound; by the id; the admitted search under each reading that admits one, at HNSW's bound,
 * or by a keyed vector or one its where keys; and the ranked match's own keyed vector, refused. Keyed by every
 * situation, so one with no search does not compile.
 */
const situationSearch: { readonly [F in (typeof eligibilitySituations)[number]]: SearchCase } = {
	"by naming no column": { ...admitted, by: "zstray" },
	"a bound that is no positive integer": { ...admitted, take: 0 },
	"a source read per parent row": { ...admitted, reading: "an attachment filtering by its parent" },
	"a source read per outer row": { ...admitted, reading: "an import bound to an outer variable" },
	"a score that is no query distance": { ...admitted, score: "a stored weight" },
	"a union": { ...admitted, union: true },
	"an aggregate": { ...admitted, score: "an aggregate" },
	"an indexed vector past HNSW's bound": { ...admitted, dimensions: hnswPolicy.maxDimensions + 1 },
	"by naming another column": { ...admitted, by: "id" },
	"refused, an attachment filtering by its parent": {
		...admitted,
		reading: "an attachment filtering by its parent"
	},
	"refused, an attachment binding its parent": {
		...admitted,
		reading: "an attachment binding its parent"
	},
	"admitted, the query": admitted,
	"admitted, an import bound to a parameter": {
		...admitted,
		reading: "an import bound to a parameter"
	},
	"admitted at HNSW's bound": { ...admitted, dimensions: hnswPolicy.maxDimensions },
	"admitted, a keyed vector": { ...admitted, score: "a keyed vector" },
	"admitted, a vector its where keys": { ...admitted, score: "a vector its where keys" },
	"refused, its own keyed vector": { ...admitted, score: "its own keyed vector" }
}

/** The searches, aimed at each situation by the search that reaches it. */
export const searchCaseSpace: Aimed<SearchCase, EligibilityFeature> = aimed(searchCaseGen, {
	"by naming no column": constant(situationSearch["by naming no column"]),
	"a bound that is no positive integer": constant(
		situationSearch["a bound that is no positive integer"]
	),
	"a source read per parent row": constant(situationSearch["a source read per parent row"]),
	"a source read per outer row": constant(situationSearch["a source read per outer row"]),
	"a score that is no query distance": constant(
		situationSearch["a score that is no query distance"]
	),
	"a union": constant(situationSearch["a union"]),
	"an aggregate": constant(situationSearch["an aggregate"]),
	"an indexed vector past HNSW's bound": constant(
		situationSearch["an indexed vector past HNSW's bound"]
	),
	"by naming another column": constant(situationSearch["by naming another column"]),
	"refused, an attachment filtering by its parent": constant(
		situationSearch["refused, an attachment filtering by its parent"]
	),
	"refused, an attachment binding its parent": constant(
		situationSearch["refused, an attachment binding its parent"]
	),
	"admitted, the query": constant(situationSearch["admitted, the query"]),
	"admitted, an import bound to a parameter": constant(
		situationSearch["admitted, an import bound to a parameter"]
	),
	"admitted at HNSW's bound": constant(situationSearch["admitted at HNSW's bound"]),
	"admitted, a keyed vector": constant(situationSearch["admitted, a keyed vector"]),
	"admitted, a vector its where keys": constant(
		situationSearch["admitted, a vector its where keys"]
	),
	"refused, its own keyed vector": constant(situationSearch["refused, its own keyed vector"])
})

/** The provenance property's situations: each composition over an admitted search. */
export const compositions = [
	"the search",
	"an import of the search",
	"a count over the search",
	"the source ordered by distance",
	"the source"
] as const satisfies ReadonlyArray<Composition>

/** The admitted searches read as the query, aimed at each composition by that composition over one of them. */
export const provenanceSpace: Aimed<Provenance, Composition> = aimed(provenanceGen, {
	"the search": map(admittedGen("the query"), (search): Provenance => ({
		search,
		composition: "the search"
	})),
	"an import of the search": map(admittedGen("the query"), (search): Provenance => ({
		search,
		composition: "an import of the search"
	})),
	"a count over the search": map(admittedGen("the query"), (search): Provenance => ({
		search,
		composition: "a count over the search"
	})),
	"the source ordered by distance": map(admittedGen("the query"), (search): Provenance => ({
		search,
		composition: "the source ordered by distance"
	})),
	"the source": map(admittedGen("the query"), (search): Provenance => ({
		search,
		composition: "the source"
	}))
})
