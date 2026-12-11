/**
 * A recursion a unit's restricted read reads inside another recursion's seed is read at the unit's channels
 * as the outer one is (analysis/theory/unit.ts unitLocalRecursion): the restricting walk reads a recursion's seeds and
 * steps bound to the channels, so a recursion one of their imports reads is channelled in turn and its import passes
 * the channels (unit.ts passedChannels), its every read an index range at the unit's key, where walked as the deciding
 * walk reads them it stood unrestricted inside the outer step, PostgreSQL computing it over every document for each
 * unit the transaction wrote.
 *
 * The box is a walk over a document's nodes up their parents seeded by another walk down their children, read directly
 * or through a query of its own, stored over the sealed document, under a containment of a claim into it; each walk,
 * the inner one stored apart as its canonical relation, is read by its upkeep at the documents a founding write founded
 * (nested-recursion.fixtures.ts, analysis/theory/unit.ts FoundedForm), the one read restricted to written units a
 * recursion stands in: a rule over a recursion outside a sealed unit is refused, and one over a sealed unit reads its
 * stored rows. A recursion's step reads no other recursion, which the checker refuses.
 *
 * The oracle is the rule restated (a specification): each recursion of the founded reads, one for each walk, reads the
 * channel of the unit's one key field, unit0.
 *
 * Features: the inner walk read directly and through a query.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { succeeded } from "#test/support/assert.ts"
import { compiledOf } from "#test/support/unit/analysis/theory/rule-query.fixtures.ts"
import {
	channelsRead,
	nestedSchemaOf,
	type Reads,
	readsGen
} from "#test/unit/analysis/theory/nested-recursion.fixtures.ts"

/** A recursion read inside another recursion's seed reads the unit's channels as the outer one does. */
export const aRecursionReadInsideAnotherRecursionReadsTheUnitsChannelsAsTheOuterOneDoes =
	property.exhaust(finite(readsGen), {
		needs: {},
		situations: ["seed", "import"] satisfies ReadonlyArray<Reached<Reads>>,
		check: (_, c: Case<Reads>) => (reads) =>
			Effect.sync(() => {
				const artifacts = succeeded(
					compiledOf(nestedSchemaOf(reads)),
					"every schema of the box compiles"
				)
				assert.deepEqual(channelsRead(artifacts), [["unit0"], ["unit0"]], reads)
				c.note(reads)
			}),
		oracle: {
			kind: "specification",
			name: "analysis/theory/unit.ts unitLocalRecursion: every recursion of a unit's restricted read, one read inside another's seed, directly or through a query, among them, reads the unit's channels"
		},
		box: "a walk up a document's nodes seeded by a walk down them, directly or through a query, under a containment of a claim into the outer walk",
		kept: [
			{
				token: ReplayToken(
					"test/unit/analysis/theory/nested-recursion.test.ts#aRecursionReadInsideAnotherRecursionReadsTheUnitsChannelsAsTheOuterOneDoes:-:0"
				),
				reason:
					"A walk seeded by another walk: the seed walked as the deciding walk reads it, so the inner walk read no channel and PostgreSQL computed it over every document for each document the transaction wrote (neon-r2 theory-units#2)",
				since: "2026-12-09"
			}
		],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/unit.ts",
				original: '\t\tconst text = restrictedBody(r, "bound", cx)\n',
				replacement: "\t\tconst text = r.rule\n",
				why: "A recursion's seeds and steps read as the deciding walk read them: a walk its seed or step reads stands unrestricted inside the outer recursion, read over every document for each document a transaction wrote."
			}
		]
	})
