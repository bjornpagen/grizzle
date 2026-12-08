/**
 * A BETWEEN is its two comparisons, `x >= low AND x <= high`, as PostgreSQL's parser writes it (parse_expr.c
 * transformAExprBetween), so each bound is a side of a range that binds where its terms are bound before a read's scan
 * (sql/bind.ts decomposed, rangedOf): a bound read from a relation the read joins later ranges that relation's read, a
 * probe of it per row of the read, and the other bound still ranges x in the read's index. A BETWEEN was one range of
 * both sides, bound only where both bounds were, so a bound of a later relation left the other a filter, PostgreSQL's
 * Index Scan of the key's equality reading every row of it; and a range made no probe, so the later relation's bound
 * was the join's condition, the later relation read whole.
 *
 * Property: over R(id, k, x) and S(id, y, z), each keyed by id, a read of R then S at `r.k = $1 AND r.x BETWEEN low AND
 * high` asks of R and S the requests the specification states (between-bounds.fixtures.ts `specified`): of R a B-tree
 * of (k, x), k fixed and x ranged, where either bound is a parameter, and a lookup of k alone where both are S's; of S
 * a B-tree of y, ranged by R's x, where a bound is S's.
 *
 * Oracle: the specification of the binding's range rule (sql/bind.ts rangedOf).
 *
 * Features: each placing of the bounds.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import { bindSelect } from "#compiler/sql/bind.ts"
import { AdviceScope } from "#compiler/sql/naming.ts"
import {
	catalog,
	type Placing,
	placings,
	requestsOf,
	specified,
	statementOf
} from "#test/unit/sql/between-bounds.fixtures.ts"

/** Each bound of a BETWEEN ranges a key where its terms are bound, whatever relation the other bound reads. */
export const eachBoundOfABetweenRangesAKeyWhereItsTermsAreBound = property.exhaust(
	finite((source) => source.draw(element(placings))),
	{
		needs: {},
		situations: placings satisfies ReadonlyArray<Reached<Placing>>,
		check: (_, c: Case<Placing>) => (placing) =>
			Effect.sync(() => {
				c.note(placing)
				const bound = bindSelect(statementOf(placing), new AdviceScope(), catalog)
				assert.deepEqual(
					requestsOf(bound.plan),
					specified(placing),
					`${placing}: the requests R and S are read through`
				)
			}),
		oracle: { kind: "specification", name: "the binding's range rule (sql/bind.ts rangedOf)" },
		show: Formatter.format,
		box: "each of the four placings of the bounds",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\tif (e.kind === "between" && !e.not) {\n',
				replacement: '\tif (e.kind === "between" && e.not) {\n',
				why: "A BETWEEN is one conjunct again, no range of either side: R's x between a parameter and S's y, or between two parameters, is a filter, R read by a lookup of k alone."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\t\t\t[...bindings.map((b) => b.conjunct), ...(range?.conjuncts ?? [])].some(drives)\n",
				replacement: "\t\t\tbindings.map((b) => b.conjunct).some(drives)\n",
				why: "A range an earlier item drives makes no probe: S, which R's x bounds and nothing binds, is read whole, the bound the join's condition."
			}
		]
	}
)
