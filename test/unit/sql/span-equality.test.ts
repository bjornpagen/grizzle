/**
 * A span's equality is bound as an equality (sql/bind.ts matchOperators, physical/access/catalog.ts columnOf): a span's
 * `=` joins its read's bindings and the B-tree lookup they ask, as any column's does, and only its Allen relations ask
 * GiST. The public oracle's floor case 7 met the GiST route: `r.not(Rel0x0, { field0, span40 })`, two equalities, a
 * vector's and a span's, asked a GiST index of the vector through btree_gist, which has no class of it, and grizzle
 * refused a read a B-tree of the two columns serves (UnrepresentableKey, "field field0 has no btree_gist operator
 * class").
 *
 * Property: over R(k, x, s, t) keyed by k, x a vector and s and t spans, each read binds the requests the specification
 * states (span-equality.fixtures.ts `specified`): a span's equality beside a vector's and alone, one B-tree equality
 * lookup of the columns bound; beside another span's Allen relation, one GiST request, the equality ahead of the span.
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
	type SpanRead,
	spanReads,
	specified,
	statementOf
} from "#test/unit/sql/span-equality.fixtures.ts"

/** Every read of R binds the requests the specification states: a span's equality a B-tree's, its Allen relations GiST's. */
export const aSpansEqualityIsBoundAsAnEquality = property.exhaust(
	finite((source) => source.draw(element(spanReads))),
	{
		needs: {},
		situations: spanReads satisfies ReadonlyArray<Reached<SpanRead>>,
		check: (_, c: Case<SpanRead>) => (read) =>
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
				original: '\tspan: new Set(["&&", "@>", "<@", "<<", ">>", "&<", "&>", "-|-"]),\n',
				replacement: '\tspan: new Set(["&&", "@>", "<@", "<<", ">>", "&<", "&>", "-|-", "="]),\n',
				why: "A span's equality matched as an Allen relation again: the read of floor case 7 asks GiST of a vector through btree_gist, which has no class of it, and the span's equality alone a GiST index where a B-tree serves it."
			}
		]
	}
)
