/**
 * A node a write's statement reads at keys an enclosing region's variable holds is read at the keys the occurrence that
 * binds that variable reads (lower/shapes/share/keys.ts #outerSource): the key set of a shared node read inside a region
 * correlated to an outer read is that read's values, never every row of the unit the node is read in. qti-pie's
 * publish (pantry's uploader insertWrite, its resolve's statement) reads ItemTrait, a union every arm of which matches
 * Document, at each item ref's target; keyed at nothing, the union was derived over every document of the package, a
 * read of Document by the package alone and an index asked for it.
 *
 * The box, exhausted: relation-parameter-keys' (test/unit/analysis/isolation): a sealed unit U at k; documents keyed (k,
 * p), attributes, declarations, refs and marks; the attribute chain live or stored; the derived traits, one arm reading
 * the chain, the other under a negation; the call founds a document in each of its units, then resolves its refs to
 * their targets' traits, by one rule, two rules or one rule naming two units, its units named by scalar parameters or
 * a relation parameter: 12 cases.
 *
 * Oracle: specification, read off the bound statements: every read of Doc seeks its whole key (k, p), so the traits are
 * derived at the refs' targets alone and the one index Doc's reads ask is its key's, led by the unit's key.
 *
 * Features: each case.
 */

import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	drawnGen,
	type Feature
} from "#test/unit/analysis/isolation/relation-parameter-keys.fixtures.ts"
import { judged } from "#test/unit/write/unit-keyed-share.fixtures.ts"

/** A node read at keys an enclosing region's variable holds is read at the values its binding occurrence reads. */
export const aNodeReadAtAnOuterRegionsVariableIsReadAtTheValuesItsBindingOccurrenceReads =
	property.exhaust(finite(drawnGen), {
		box: "a sealed unit's documents, attributes, declarations and refs; a live or stored attribute chain shared by the arms of derived traits, one negated; the call founds its units' documents and resolves its refs to their targets' traits by one rule, two rules, or one rule naming two of its units, its units named by scalar parameters or a relation parameter",
		needs: {},
		situations: [
			"scalar parameters, one rule, live",
			"scalar parameters, one rule, stored",
			"scalar parameters, two rules, live",
			"scalar parameters, two rules, stored",
			"scalar parameters, two units in one rule, live",
			"scalar parameters, two units in one rule, stored",
			"a relation parameter, one rule, live",
			"a relation parameter, one rule, stored",
			"a relation parameter, two rules, live",
			"a relation parameter, two rules, stored",
			"a relation parameter, two units in one rule, live",
			"a relation parameter, two units in one rule, stored"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (drawn) => Effect.sync(() => judged(drawn, c.note)),
		oracle: {
			kind: "specification",
			name: "the bound statements: every read of Doc seeks its whole key (k, p), the refs' targets, never the unit alone"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original: "\t\t\t\tif (b !== undefined && outerOf(q.source).length === 0) {\n",
				replacement: "\t\t\t\t\tif (false) {\n",
				why: "An enclosing region's variable is read by no occurrence that binds it: the traits, read at each ref's target by two rules, are keyed by no read of the refs, so their arms read Doc at the unit and the root alone, every document of the unit, as qti-pie's publish read Document by the package; the property fails."
			}
		]
	})
