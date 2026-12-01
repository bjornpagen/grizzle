/**
 * The Description boundary's one default (ir/desc.ts): an import's empty bind map, which a query may omit.
 *
 * - A generated query written with each import's bind map as drawn, omitted, stated empty or stated with entries,
 *   decodes to the canonical text of the same query with every bind map stated.
 *
 * Oracle: universal, an omitted default and its stated value decode to one canonical text.
 *
 * Features: a bind omitted, a bind stated, a bind with entries.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	decodedText,
	type Feature,
	querySpace,
	situations,
	Writer
} from "#test/unit/ir/defaults.fixtures.ts"

/**
 * The Description boundary's defaults a query omitting an import's empty bind map and one stating it decode to one
 * canonical text.
 *
 * @limitKind derived
 * @owner test/unit/ir/defaults.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 100, a quarter of 400, what its suite stated before it became a property
 *   (test/unit/ir/defaults.test.ts:180 at 8cad5bce); steered, one case per situation: each steered case reaches the
 *   situation its turn aims at by construction (defaults.fixtures.ts querySpace, an import under the bind map that
 *   writes it), and the runner's turns aim a window's cases at distinct pending situations (the toolchain's features.ts
 *   Turns), so no situation is pending after as many steered cases as there are situations
 */
export const theDescriptionBoundarysDefaultsAQueryOmittingAnImportsEmptyBindMapAndOneStatingItDecodeToOneCanonicalText =
	property.explore(querySpace, {
		needs: {},
		budget: { floor: 100, steered: situations.length },
		situations: situations satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (query) =>
			Effect.sync(() => {
				const asDrawn = new Writer({ kind: "drawn", note: c.note })
				const canonical = new Writer({ kind: "canonical" })
				assert.equal(
					decodedText("query", asDrawn.query(query), "drawn"),
					decodedText("query", canonical.query(query), "canonical")
				)
			}),
		oracle: {
			kind: "universal",
			name: "an omitted default and its stated value decode to one canonical text"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/desc.ts",
				original: "\t\t(q) => ({ query: q.query, bind: q.bind ?? {} })",
				replacement: "\t\t(q) => q",
				why: "An omitted bind map is left absent rather than filled as the empty map; the omitted and stated defaults decode to different texts."
			}
		]
	})
