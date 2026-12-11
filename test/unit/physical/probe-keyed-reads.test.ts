/**
 * A probe reads what the write reaches: every read of Node in a probed rule's statement binds a column past the
 * document by equality, never the document alone, where a definition the rule reads more than once is read at a field
 * another read of it delivers (analysis/theory/navigate.ts RegionExtent `written`). Over the written rows each read of
 * an import navigation keeps whole read at a variable another read of an import bound is a step of its own, restricted
 * inside to what the steps before it bind (`sharedWithin`, Placement `keyed`); one node for several reads was keyed at
 * what every read binds before it, and a read of a union at the `b` of another read of it binds nothing before it but
 * the unit (the key analysis steps through no import's rows, lower/shapes/share/keys.ts Lookups): the containment's negated
 * definition read the level's every node of the written document, the shape of the reset line's
 * targeted_branch_rule_in_forward_branch_rule (test/unit/physical/judge-size's containment box).
 *
 * Oracle: a specification: a read keyed by the written rows binds a column of Node past its document.
 *
 * Features: a union read at a field another read of it delivers, under a negation, over a union; a chain of one-rule
 * definitions.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type KeyedReached,
	keyedGen,
	keyedReads
} from "#test/unit/physical/probe-keyed-reads.fixtures.ts"

/** Every read of Node in a probe statement binds a column past the document, whatever reads of a definition chain. */
export const everyReadOfNodeInAProbeStatementBindsAColumnPastTheDocument = property.exhaust(
	finite(keyedGen),
	{
		needs: {},
		situations: [
			"a union read at a field another read of it delivers",
			"a negated definition over the union",
			"a union over a union",
			"a chain of one-rule definitions"
		] satisfies ReadonlyArray<Reached<KeyedReached>>,
		check: (_, c: Case<KeyedReached>) => (keyed) => Effect.sync(() => keyedReads(keyed, c.note)),
		oracle: {
			kind: "specification",
			name: "a read keyed by the written rows binds a column of Node past its document"
		},
		box: "the containment of a definition's rows in a union of rules over it, one negating a definition over it, the union over Node or over itself; and a check over a chain of one-rule walks two or three deep",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: '\t\tselections,\n\t\t"written"\n\t)\n',
				replacement: '\t\tselections,\n\t\t"units"\n\t)\n',
				why: "A probe is navigated over the units, each read of an import kept whole one node keyed at what every read of it binds before it: the containment's negated definition reads every node of the written document, kind and doc alone; the property fails."
			},
			{
				file: "packages/engine/src/analysis/theory/navigate.ts",
				original: '(placement?.kind === "keyed" && !readsImported(at))',
				replacement: '(placement?.kind === "keyed")',
				why: "Every read of an import over the written rows is one node, a match of the rule's own, even one read at a variable another read of an import bound: the key analysis keys it at the document alone; the property fails."
			}
		]
	}
)
