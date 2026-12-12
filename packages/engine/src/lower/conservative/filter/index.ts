import { isNonEmpty, mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { patternColumnsOf } from "#compiler/logical/join-condition.ts"
import { conjuncts } from "#compiler/logical/props.ts"
import {
	columnIn,
	extendEnv,
	headingTargets,
	keptEnv,
	type Lowerers,
	type NodeLowerer,
	wholeSelect
} from "#compiler/lower/conservative/context.ts"
import { lowerExpr } from "#compiler/lower/conservative/expr/index.ts"
import { asc, keyedRead, operandSelect } from "#compiler/sql/build.ts"

/**
 * Filter: keep the tuples for which the predicate is true.
 *
 *   SELECT r2.c1, r2.c2 FROM (<input>) AS r2(c1, c2) WHERE <predicate>
 *
 * The predicate reads its input's columns only (valid DAG), and outer values through the environment. Its non-null
 * proof is the IR's, so the plain WHERE keeps exactly the true bindings. The heading is the input's, so the rows kept of
 * a set are a set (wholeSelect), and of rows that may repeat, the node's set boundary makes them one. The input is read
 * for this read alone, its rows kept at the predicate's conjuncts (context.ts Kept).
 *
 * A predicate that matches a column of its input as a pattern, a relation parameter's Text.patternColumn the input
 * carries (logical/join-condition.ts patternColumnsOf), reads its input in the order of those columns, apart:
 *
 *   SELECT r3.c1, r3.c2 FROM (SELECT ... FROM (<input>) AS r2 ORDER BY r2.<pattern> OFFSET 0) AS r3 WHERE <predicate>
 *
 * PostgreSQL keeps 32 compiled regexes a backend (src/backend/utils/adt/regexp.c MAX_CACHED_RES, an LRU): rows tested
 * in the order they come compile each pattern again at every row once a list holds more than 32, where rows in the
 * order of their patterns test each pattern's rows together, each pattern compiled once. The input keeps its rows at the
 * predicate's other conjuncts alone, never at a match of a pattern column, which would test the rows before the sort; the
 * OFFSET keeps the predicate above the sort (src/backend/optimizer/path/allpaths.c subquery_is_pushdown_safe refuses a qual into a subquery with
 * an OFFSET), so it is evaluated on the sorted rows as they come.
 */
const lowerFilter: NodeLowerer<"Filter"> = (node, cx, env) => {
	const patterns = patternColumnsOf([node.pred], node.input.id)
	const kept = conjuncts(node.pred).filter((c) => patternColumnsOf([c], node.input.id).length === 0)
	const input = cx.source(node.input, keptEnv(env, node.input, kept))
	const heading = cx.narrowing.heading(node.input)
	const read = isNonEmpty(patterns)
		? cx.wrap(
				{
					...operandSelect(keyedRead(headingTargets(heading, input.map), [input.item], [])),
					orderBy: mapNonEmpty(patterns, (name) => asc(columnIn(input.map, name))),
					fence: "barrier"
				},
				heading,
				{ kind: "node", node: node.id }
			)
		: input
	const scope = extendEnv(env, [[node.input.id, read.map]])
	return wholeSelect(cx, node, [read.item], headingTargets(node.heading, read.map), [
		lowerExpr(cx, node.pred, scope)
	])
}

/** This kind's entry of the conservative kind table (dispatch.ts). */
export const filterLowering: Lowerers<"Filter"> = { Filter: lowerFilter }
