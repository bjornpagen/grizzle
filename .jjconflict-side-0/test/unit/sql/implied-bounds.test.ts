/**
 * A level's comparisons order its terms, and that order implies comparisons no conjunct states (sql/bind.ts
 * orderingOf): `r.x <= s.y AND s.y <= $1` gives `r.x <= $1`. Its read of R, before S, takes an implied comparison of
 * its key with a term bound before its scan as a range of that key, on a side no conjunct of its own ranges, and the
 * binding states it in the read's conditions (Binder tableEntry `offered`, rangedOf), since PostgreSQL derives no
 * inequality by transitivity (equivclass.c derives equalities alone) and holds as an index condition only a comparison
 * a query states. A read's range was its own conjuncts' alone, so R, bounded only through S, was read whole: token 3
 * of the per-row EXISTS (per-row-exists.test.ts), `EXISTS (SELECT 1 FROM box AS low, box AS high WHERE high.k >= low.k
 * AND high.k <= outer.k)` over 16,700 boxes stored descending, read low from its first box until one at or below the
 * outer box's for each outer box, past 30 s; `low.k <= outer.k` ranges low's key at the outer box's, 212 ms.
 *
 * Property: over R(id, k, x), S(id, y, z) and T(id, w), each keyed by id, R's and S's columns integer and T's w bigint,
 * a read of R then S or T whose conditions bound R's x only through the other relation's columns asks of the relations
 * and states of R's x the requests and the comparisons with a parameter the specification states
 * (implied-bounds.fixtures.ts `specified`): a chain through S's y to a parameter, a class of S's y with a parameter's
 * bound, and a strict comparison on the way each a range of R's x and its implied bound, strict where an edge on the
 * way is, and both sides through S two; two chains of one side through S state both their bounds, and R's own
 * comparison of a side stands beside the one implied, PostgreSQL's B-tree taking the tighter of a side's bounds at each
 * scan (nbtree's _bt_preprocess_keys); a chain to no term bound before R, and one through T's w, of another type, none.
 *
 * Oracle: the specification of the binding's range rule over its level's order (sql/bind.ts orderingOf, rangedOf).
 *
 * Features: each placing of R's bounds.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import { bindSelect } from "#compiler/sql/bind.ts"
import { AdviceScope } from "#compiler/sql/naming.ts"
import { printStatement } from "#compiler/sql/print.ts"
import {
	boundsOf,
	catalog,
	type Placing,
	placings,
	requestsOf,
	specified,
	statementOf
} from "#test/unit/sql/implied-bounds.fixtures.ts"

/** A read bounded only through a later relation's columns is a range of its key at the bound its level's order implies. */
export const aBoundTheLevelsOrderImpliesRangesTheReadItBounds = property.exhaust(
	finite((source) => source.draw(element(placings))),
	{
		needs: {},
		situations: placings satisfies ReadonlyArray<Reached<Placing>>,
		check: (_, c: Case<Placing>) => (placing) =>
			Effect.sync(() => {
				c.note(placing)
				const bound = bindSelect(statementOf(placing), new AdviceScope(), catalog)
				const text = printStatement(bound.statement)
				assert.deepEqual(
					requestsOf(bound.plan),
					specified(placing).requests,
					`${placing}: the requests R and the other relation are read through\n${text}`
				)
				assert.deepEqual(
					boundsOf(bound.statement),
					specified(placing).bounds,
					`${placing}: R's x's comparisons with a parameter\n${text}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the binding's range rule over its level's order (sql/bind.ts orderingOf, rangedOf)"
		},
		show: Formatter.format,
		box: "each of the eight placings of R's bounds",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\tconst offered = ordering.implied(written, before)\n",
				replacement: "\t\tconst offered: ReadonlyArray<Expr> = []\n",
				why: "A read's range is its own conjuncts' alone again: R, bounded through S's y alone, is read whole, and token 3 of the per-row EXISTS reads every box as low for each outer box."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t\t\t\t\t\t\t\t\top: s ? strict : loose,\n",
				replacement: "\t\t\t\t\t\t\t\t\t\t\top: strict,\n",
				why: "Every implied comparison is strict: `r.x <= s.y AND s.y <= $1` states `r.x < $1`, which holds out the rows whose x is $1, a wrong result."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t\t\t\t\t\t\t\t\top: s ? strict : loose,\n",
				replacement: "\t\t\t\t\t\t\t\t\t\t\top: loose,\n",
				why: "No implied comparison is strict: `r.x < s.y AND s.y <= $1` states `r.x <= $1`, which reads the rows whose x is $1 that S's then rejects."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\tconst ranges = [...stated, ...rangesIn(offered).filter((o) => !statedBounds.has(boundText(o)))]\n",
				replacement: "\tconst ranges = [...stated, ...rangesIn(offered)]\n",
				why: "An implied comparison a conjunct of the read states is stated again: R's `x <= $2` reaches $2 by its own edge, and the read states it twice."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: `\t\t\t\t\t[...reached(edges, classes.root(\`\${alias}.\${column}\`), ends)].flatMap(\n`,
				replacement: `\t\t\t\t\t[...reached(edges, classes.root(\`\${alias}.\${column}\`), ends)].filter(([term]) => ends(term)).slice(0, 1).flatMap(\n`,
				why: "A side's implied comparisons are the first bound term its edges reach alone: of two chains of one side through S, R states `x <= $2`, reached first through S's z, and not `x <= $1` through S's y, read up to $2 where $1 may stand below it."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\t\tif (!rangeOperators.has(c.op) || l === undefined || r === undefined || !alike(l, r)) {\n",
				replacement: "\t\tif (!rangeOperators.has(c.op) || l === undefined || r === undefined) {\n",
				why: "An edge joins terms of two types: R's integer x reaches T's bigint w's bound, a comparison of one type's order with another's, which the binding never proves alike."
			}
		]
	}
)
