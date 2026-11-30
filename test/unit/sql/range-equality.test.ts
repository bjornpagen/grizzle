/**
 * A range's equality is bound as an equality (sql/bind.ts matchOperators, physical/access/catalog.ts columnOf): a range's
 * `=` joins its read's bindings and the B-tree lookup they ask, as any column's does, and only its Allen relations ask
 * GiST. The public oracle's floor case 7 met the GiST route: `r.not(Rel0x0, { field0, range40 })`, two equalities, a
 * vector's and a range's, asked a GiST index of the vector through btree_gist, which has no class of it, and grizzle
 * refused a read a B-tree of the two columns serves (UnrepresentableKey, "field field0 has no btree_gist operator
 * class").
 *
 * Property: over R(k, x, s, t) keyed by k, x a vector and s and t ranges, each read binds the requests the specification
 * states (range-equality.fixtures.ts `specified`): a range's equality beside a vector's and alone, one B-tree equality
 * lookup of the columns bound; beside another range's Allen relation, one GiST request, the equality ahead of the range.
 *
 * Oracle: the specification of the binding's access rules (sql/bind.ts #classified).
 *
 * Features: each read.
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
	requestsOf,
	type RangeRead,
	rangeReads,
	specified,
	statementOf
} from "#test/unit/sql/range-equality.fixtures.ts"

/** Every read of R binds the requests the specification states: a range's equality a B-tree's, its Allen relations GiST's. */
export const aRangesEqualityIsBoundAsAnEquality = property.exhaust(
	finite((source) => source.draw(element(rangeReads))),
	{
		needs: {},
		situations: rangeReads satisfies ReadonlyArray<Reached<RangeRead>>,
		check: (_, c: Case<RangeRead>) => (read) =>
			Effect.sync(() => {
				c.note(read)
				const bound = bindSelect(statementOf(read), new AdviceScope(), catalog)
				assert.deepEqual(
					requestsOf(bound.plan),
					specified(read),
					`${read}: the requests R is read through`
				)
			}),
		oracle: { kind: "specification", name: "the binding's access rules (sql/bind.ts #classified)" },
		show: Formatter.format,
		box: "each of the three reads of R",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\tallen: new Set(["&&", "@>", "<@", "<<", ">>", "&<", "&>", "-|-"]),\n',
				replacement: '\tallen: new Set(["&&", "@>", "<@", "<<", ">>", "&<", "&>", "-|-", "="]),\n',
				why: "A range's equality matched as an Allen relation again: the read of floor case 7 asks GiST of a vector through btree_gist, which has no class of it, and the range's equality alone a GiST index where a B-tree serves it."
			}
		]
	}
)
