/**
 * A share read through a fold of it and beside the fold is read at the keys the call's sittings key it at
 * (lower/shapes/share/keys.ts KeyAnalysis crossing, #over), never whole at what the call's values restrict alone:
 * metis's liftProctored, start and showItem read qti-pie's NextBudget, every learner's suspended candidate sessions'
 * budgets left, through the fold of the sitting's last one and beside it at the fold's key, and the crossing keyed the
 * share at that fold, which reads the share, and at the key set of the region above it, which reads it too: a cycle no
 * order computes first (keyedOrder), so the share was computed whole, every learner's visits, presence and suspensions
 * at the call's stage, and the borrow checker found the child unbound at those reads (program/isolation/extract.ts). A
 * fold over the share that the call's values bind to one row is over it all the same (keys.ts tighterOver): the share
 * read beside it is keyed at the sittings, never at a loose seed beside them, a fold no index reads at a key, which the
 * call's stage alone restricts. A share of stored relations alone, which an index reads at a key, that the statement
 * computes once at its key set, a MATERIALIZED CTE of the statement's own, is computed there LATERAL per key
 * (keyed.ts KeyedLowering body, keys.ts Lookups computedByLookup), as a carrier's fill computes one: its CTE counted it
 * a node the statement computes once, which no index reads, so its body was computed whole, and metis's start
 * (statement 6) read every learner's test sessions joined to their response snapshots at the call's stage for a key
 * set of the call's own child.
 *
 * The box, exhausted: the budget the sitting's last suspended visit left at the call's clerk's person and at its
 * session's child, each a sitting the call's value binds through a key, the share read through its fold and beside it;
 * that budget where the visit was signed, at the clerk's person, the visit's last sign, every child's signs at the
 * call's stage, read beside the fold and the share; the sitting's next visit at the clerk's person, the share read
 * through its fold alone; and the budget left at the sitting the call names, which its values bind whole; each over the
 * share at its last sign, a fold beside the stored relations, and at its opening, the stored relations alone.
 *
 * Oracle: specification, every read of a visit's table binds the child.
 *
 * Features: the share through its fold and beside it; beside a loose seed and a fold its values bind to one row; through
 * its fold alone; at a sitting a key binds; at a sitting the values bind; a share over a fold and one over stored
 * relations alone.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	type Box,
	boxGen,
	shares,
	statementsOf,
	unkeyedReads,
	writtens
} from "#test/unit/lower/shapes/fold-beside-share.fixtures.ts"

type Situation = `${Box["written"]}, ${Box["share"]}`

/** A share read through its fold and beside it is read at each sitting's child, never at the call's stage alone. */
export const aShareReadThroughItsFoldAndBesideItIsReadAtEachSittingsChildNeverAtTheCallsStageAlone =
	property.exhaust(finite(boxGen), {
		needs: {},
		situations: Arr.flatMap(writtens, (written) =>
			Arr.map(shares, (share): Situation => `${written}, ${share}`)
		),
		check: (_, k: Case<Situation>) => (box) =>
			Effect.sync(() => {
				k.note(`${box.written}, ${box.share}`)
				const statements = statementsOf(box)
				assert.deepEqual(
					unkeyedReads(statements),
					[],
					`${box.written}, the share ${box.share}: every read of a visit's table binds the child\n${Arr.join(
						Arr.map(statements, (s) => s.text),
						"\n\n"
					)}`
				)
			}),
		oracle: { kind: "specification", name: "every read of a visit's table binds the child" },
		box: "the budget left at the clerk's person and at the session's child, the share through its fold and beside it; the signed budget left at the clerk's person, beside the visit's last sign; the next visit at the clerk's person, through its fold alone; the budget left at the named sitting; each over the share at its last sign, a fold beside stored relations, and at its opening, stored relations alone",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original: "\t\tconst over = this.#over(o.source)\n",
				replacement: "\t\tconst over = new Set<RelNode>()\n",
				why: "No node is computed over the share as before: the crossing keys the share at the fold over it and at the key set above that reads it, a cycle keyedOrder computes whole, the share's answers and marks read at the call's stage alone."
			},
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original: "\t\tif (!done() && !tighterOver && !unitAtValues(region, o)) {\n",
				replacement: "\t\tif (!done() && !unitAtValues(region, o)) {\n",
				why: "The loose seeds seed past a fold over the share that the call's values bind to one row: the share is keyed at the visit's last sign's rows, a fold of every child's signs computed whole at the call's stage, its answers and marks read at the call's stage alone."
			},
			{
				file: "packages/engine/src/lower/shapes/share/keyed.ts",
				original: "\t\tif (!scope.lookups.computedByLookup(node)) {\n",
				replacement: "\t\tif (!scope.lookups.readByLookup(node)) {\n",
				why: "A share of stored relations alone that the statement's own CTE computes once is computed whole there, as before: the budget each suspended visit opened with, read through its fold and beside it, is keyed at the sittings' children, and its CTE reads every child's budgets, visits and suspensions at the call's stage alone, as metis's start read every learner's test sessions joined to their response snapshots."
			}
		]
	})
