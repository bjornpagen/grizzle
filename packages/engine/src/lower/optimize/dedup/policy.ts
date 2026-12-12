import type { Realization } from "#compiler/analysis/physical/props.ts"
import { deliveredInput, type RelKind, type RelNode } from "#compiler/ir/rel.ts"

/** The kinds whose realization the policy fixes to their exact set form. */
const pinnedDistinctKinds: ReadonlyArray<RelKind> = ["Recursive", "Intersect", "Difference"]

/**
 * The fixed placement policy: which set forms are kept whatever the evidence, where a union starts, and where a node's
 * duplicate elimination can sit.
 *
 * - Recursive closure keeps its recursive UNION: it removes repeated complete states within and across iterations, and
 *   no evidence about seed, step, edges, acyclicity or depth replaces it. The compiler
 *   applies no UNION ALL elision to recursive feedback.
 * - INTERSECT and EXCEPT keep their set forms: the SQL grizzle prints has no ALL form of either.
 * - A union starts as set UNION, which absorbs its arms' repeats, so redundant per-arm DISTINCT is omitted.
 *   It becomes UNION ALL when each arm is unique and the final coerced headings are pairwise
 *   disjoint by a retained literal discriminant (R17.unionAll); distinct source identities projected away
 *   never qualify. It becomes UNION ALL too where only an existence test reads its repeats (place.ts
 *   repeatsIgnored), which asks whether a row exists (R02.existence). A root its consumer bounds, a write program's member, starts as UNION ALL: its rows are the
 *   facts the write states, which the write's statement forms into one set by their identity
 *   (write/insert/input.ts inputSet), where a set UNION, under PostgreSQL's equality, would keep one of -0 and +0.
 * - A Group with aggregates observes its input like any other observing consumer: its bound tuple is a key of the
 *   input (ir/rel.ts FoldInput), so the input made distinct over its heading holds one row per bound tuple.
 * - An attachment delivers its parent's rows, a law's Forbid its violation query's and an ordered result its input's,
 *   ordered (the conservative lowering lowers each as that input): none is a fragment of its own that a
 *   DISTINCT could close, so a duplicate elimination owed on one sits on the node whose rows it delivers, and none is
 *   ever realized `distinct`.
 */
export const isPinnedDistinct = (node: RelNode): boolean => pinnedDistinctKinds.includes(node.kind)

/**
 * Where placement starts: the pinned set forms and set UNION realized `distinct`, but a union its consumer bounds
 * (`bounded`, a root of a program that observes none), every other node plainly, so the physical analysis shows exactly
 * where a consumer observes repeats.
 */
export const initialRealization = (node: RelNode, bounded: boolean): Realization =>
	isPinnedDistinct(node) || (node.kind === "Union" && !bounded) ? "distinct" : "plain"

/**
 * The kinds whose conservative lowering closes their fragment with an exact duplicate elimination: a
 * plain realization of one of them proved unique is a DISTINCT elision and carries an R17.elide certificate. A Group
 * is unique by its grouping key and gets no DISTINCT after the fold. Attach and Forbid deliver another node's rows,
 * and an ordered result orders its input's.
 */
export const elisionKinds: ReadonlyArray<RelKind> = [
	"Base",
	"Closed",
	"InputSet",
	"Delta",
	"MatchRegion",
	"Filter",
	"ProjectSet",
	"SemiJoin",
	"AntiJoin",
	"MarkJoin",
	"Union",
	"Take",
	"Produce",
	"SelfRef",
	"ApproximateNearest",
	"Window",
	"OrderedSetAggregate"
]

/**
 * The input a node passes some of its rows on from, each row as that input holds it and as often, past a test of each
 * row that costs a probe of another relation: the left of a semi-join or an anti-join (rel.ts keptRowsOf), whose
 * heading, keys and multiplicity are its left's (analysis/physical/rules.ts). A duplicate elimination owed on such a
 * node is owed on its left as exactly: its rows are some of its left's, so its left made distinct makes them distinct,
 * and each distinct row is probed once where every repeat was probed again. A filter's test reads its own row alone,
 * a probe of nothing, so an elimination owed on it stays where it is owed.
 */
const probedLeft = (node: RelNode): RelNode | undefined =>
	node.kind === "SemiJoin" || node.kind === "AntiJoin" ? node.left : undefined

/**
 * The node that carries a duplicate elimination owed on `node`: through every node that delivers another node's rows
 * unchanged (rel.ts deliveredInput: an attachment, a law query, an ordered result), the node whose rows it delivers, and
 * through every semi-join and anti-join, its left (`probedLeft`), so each distinct row meets the probe once: a
 * containment's probe of a statement's delta, 4,000 rows at one key, descends its target once
 * (test/pg/laws/distinct-probes). A delivering node has no fragment of its own, since its lowering lowers that node, so
 * no emission can carry a DISTINCT realized on one: placement never realizes one `distinct`, and the test kernel's
 * verification (test/support/oracle/verify) fails a plan that does. Each node holds the one it delivers and its left,
 * built before it, so the walk ends.
 */
export const placementTarget = (node: RelNode): RelNode => {
	const below = deliveredInput(node) ?? probedLeft(node)
	return below === undefined ? node : placementTarget(below)
}
