/**
 * A relation parameter binds the unit keys it reaches as a scalar parameter does: a read the call keys by one of its
 * set's values binds the unit's key wherever a scalar parameter in its place binds it, so the borrow proof is the same
 * whichever form names the call's units. qti-pie's batched TimeBack load at grizzle c4722b8e: pantry's insertWrite keyed
 * by the relation parameter `packages` where it took `param("package")`, refused (BorrowRefused, statement 74,
 * Attribute: a read of sealed unit Package's rows at no key of it), its resolvedTraits reading ItemTrait, whose arms
 * share a chain of attribute views read whole, where the scalar form compiled.
 *
 * Two causes, one class: what the statement's values restrict a read to reached the read for a scalar parameter alone.
 * The constant-column pass (lower/optimize/propagate) carried a parameter's value to every node its readers keep at it,
 * a shared CTE among them, and stated it at the stored read, but a set the call passes in kept nothing, so the shared
 * attribute chain was read at every unit. And a key source of a shared node's key set (lower/shapes/share/keys.ts
 * #crossing) read a step at its constants, a scalar parameter's among them, but at none of the seeds beside it, so a
 * ref read at the call's units as its targets' units was read at every unit of its own.
 *
 * The box, exhausted: a sealed unit U at k; documents, their attributes and declarations, refs and marks, each keyed by
 * k first; the attribute chain (qti-pie's declarationBaseTypes: an attribute of one name, its value of no byte bound
 * spelled as a kind, the kind's base) live, as it reads a relation outside the unit, or stored; derived traits (qti-pie's
 * ItemTrait), one arm reading the chain, the other under a negation of declarations the chain bases; the call founds a
 * document in each of its units, then resolves its refs to their targets' traits. Three axes: the form (one scalar
 * parameter per unit, or a relation parameter of the units), the readers of the traits (one rule; two rules; one rule
 * naming two of the call's units, a ref's and its target's), and the chain's holding: 12 cases.
 *
 * Oracle: specification. No site of the member goes unproved: every read of U's rows binds its key, in either form, so
 * the verdicts of the two forms are equal, and the scalar form's are the specification's.
 *
 * Features: each case.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type Drawn,
	drawnGen,
	type Feature,
	unprovedOf
} from "#test/unit/analysis/isolation/relation-parameter-keys.fixtures.ts"

/** A relation parameter binds the unit keys it reaches as a scalar parameter does: no site goes unproved in either. */
export const aRelationParameterBindsTheUnitKeysItReachesAsAScalarParameterDoes = property.exhaust(
	finite(drawnGen),
	{
		box: "a sealed unit's documents, attributes, declarations and refs; a live or stored attribute chain shared by the arms of derived traits, one negated; the call founds its units' documents and resolves its refs by one rule, two rules, or one rule naming two of its units, its units named by scalar parameters or a relation parameter",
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
		check: (_, c: Case<Feature>) => (drawn: Drawn) =>
			Effect.sync(() => {
				const name: Feature = `${drawn.form}, ${drawn.readers}, ${drawn.holding}`
				c.note(name)
				assert.deepEqual(unprovedOf(drawn), [], `every read of U's rows binds its key: ${name}`)
			}),
		oracle: {
			kind: "specification",
			name: "no site of the member goes unproved, a relation parameter's keys bound as a scalar parameter's are"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/propagate/index.ts",
				original:
					'\t\t\tif (one !== undefined) {\n\t\t\t\tput(one.name, { kind: "member", set: cell }, false)\n\t\t\t}\n',
				replacement: "",
				why: "A set the call passes in holds no column a member of it, as before: the shared attribute chain is kept at nothing and read at every unit, a read of sealed unit U's rows at no key of it, where the scalar form keeps it at the parameter."
			},
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original:
					"\t\t\tif (a.seed && !kept.has(i) && a.atom.bindings.some((b) => stepSlots.has(b.slot))) {\n",
				replacement: "\t\t\tif (false) {\n",
				why: "A key source reads a step at its constants alone, as before: a ref read at the call's units as its target's units is read at every unit of its own, a read of U's rows at no key of it."
			}
		]
	}
)
