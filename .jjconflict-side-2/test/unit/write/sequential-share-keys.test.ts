/**
 * A share of a stratum its statements realize one after another is held at its keys where the stored relations its key
 * set reads are unchanged between the stratum's first statement, which computes the key set and fills the carrier, and
 * every statement that reads it (lower/shapes/share/statements.ts sequentialShares, write/schedule/plan.ts
 * sequentialChanges): a member's statement reads the carrier at the keys its own reads bind at its turn, which the key
 * set holds only so. A share some statement reads past a change to them is computed whole. Before, every share of such
 * a stratum was computed whole (Restricting `never`, which its note gave no reason for), its stored reads restricted by
 * what the statement's values fix alone: where the sittings are learned through an account lookup, the child no value
 * binds, the share's reads bound the stage alone and unit Learner's key went unbound: qti-pie's put of presenceClocks
 * beside its insertion of presenceStretches, which read alike the parts PartRunOut holds none of, their keys bound
 * through PartClock (FOUND METIS-LEARNED-DERIVED part 2, ISEE-PARTS, lane G-BORROWS).
 *
 * The box, exhausted: Clock(child, stage, part, banked, window), its candidate key (child, stage, window), Budget(child,
 * stage, part, micros), Win(child, stage, n) and Stretch, each open in unit Learner at child, Account(child, user), keyed (user); RunOut, derived, each
 * clock and budget at one key where the budget is at most the banked time; a change putting the clock of each part of
 * the call's sittings RunOut holds none of, rolled to its sitting's window, and opening one at each budgeted part with
 * none, several statements, the put split where its rows move the candidate key (write/put/choose.ts uniqueSplit),
 * as a scalar key's put alone is one statement; inserting the stretch of each rolled clock; or both, in either order; its sittings named by the call's parameters, or learned, the child the account at the call's user
 * holds. Two axes: 8 cases. The laps: the put and the insertion beside the lap of each budgeted part RunOut holds none
 * of, its keys bound through Budget, read inline at its turn, written before the put (Bank) or after it (Lap), the
 * share's key set reading Clock, which the put changes; each sittings. Two axes: 4 cases. The late parts: Late,
 * derived, each clock at a window other than its sitting's; the put of the clocks each budgeted part with none opens
 * beside the insertion of the stretches and the laps of each late part RunOut holds none of, both read inline: two
 * shares, the late parts held at the sittings' keys, and the parts RunOut holds none of held at the keys the late parts
 * bind, whose key set the stratum's first statement computes from the late parts' copy (write/schedule/plan.ts
 * fillReads, heldShares); each sittings: 2 cases.
 *
 * Oracle: the specification. Where the share is held at its keys, no site of the change goes unproved: every read of a
 * Learner relation binds the child, the call's parameter or its account's. Where the laps' statement reads the share
 * after the put changed Clock, the share is computed whole, its reads of Clock and Budget binding the stage alone where
 * the sittings are learned, two sites unproved; though the laps' own keys, bound through Budget, are in the key set,
 * which the stratum's first statement computes from every reader's keys, the rule holds a share at its keys only where
 * none of what its key set reads changes before a reader. The late parts are computed once in the statement that fills
 * the carriers, a MATERIALIZED CTE of its own, which the key set of the parts RunOut holds none of reads: the change
 * reads Win twice, there and in the clocks it opens.
 *
 * Features: each sittings, each change; each sittings, each place of the laps; each sittings of the late parts.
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
	faultsOf,
	type LapsDrawn,
	type LapsFeature,
	lapsFaultsOf,
	lapsGen,
	type LateFeature,
	lateGen,
	lateWinReadsOf,
	type Sittings
} from "#test/unit/write/sequential-share-keys.fixtures.ts"

/** A share statements realized one after another read, at the call's sittings, binds the child, however bound. */
export const aShareOfStatementsRealizedOneAfterAnotherIsHeldAtItsKeysWhereNoStatementChangesWhatItsKeySetReads =
	property.exhaust(finite(drawnGen), {
		box: "a change putting the clock of each part RunOut holds none of, of each of the call's sittings, named or learned through an account, inserting the stretch of each, or both in either order, every relation in unit Learner at child",
		needs: {},
		situations: [
			"sittings named by the call's parameters, the put of the clocks alone",
			"sittings named by the call's parameters, the insertion of the stretches alone",
			"sittings named by the call's parameters, the put of the clocks, then the insertion of the stretches",
			"sittings named by the call's parameters, the insertion of the stretches, then the put of the clocks",
			"sittings learned through the call's account, the put of the clocks alone",
			"sittings learned through the call's account, the insertion of the stretches alone",
			"sittings learned through the call's account, the put of the clocks, then the insertion of the stretches",
			"sittings learned through the call's account, the insertion of the stretches, then the put of the clocks"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (drawn: Drawn) =>
			Effect.sync(() => {
				c.note(`sittings ${drawn.sittings}, ${drawn.change}`)
				assert.deepEqual(
					faultsOf(drawn),
					[],
					`the change's sites no borrow proves, sittings ${drawn.sittings}, ${drawn.change}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "no site goes unproved: every read of a Learner relation binds the child, the call's parameter or its account's"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original: '\t\tthis.#rowReads = rowReading(nodes, paged, "no tests").readers\n',
				replacement: '\t\tthis.#rowReads = rowReading(nodes, paged, "tests").readers\n',
				why: "The key analysis counts an existence test's right side read per left row a row read again, dropping it from the share's key set though it reads the share's carrier: the parts RunOut holds none of, read only by a NOT EXISTS per part, are computed whole, their reads of Clock and Budget binding no child, two sites no borrow proves (49eb4cb9's red)."
			},
			{
				file: "packages/engine/src/lower/shapes/share/statements.ts",
				original:
					"\t\tconst shares = keyedShares(index, roots, whole, [], fixed, [...computedWhole])\n",
				replacement: "\t\tconst shares = whole\n",
				why: "Every share of a stratum realized one after another is computed whole, as before: the parts RunOut holds none of, which the put and the insertion read alike, bind the stage alone at the learned sittings, and the reads of Clock and Budget leave unit Learner's child unbound."
			}
		]
	})

/** The share is computed whole where the laps' statement reads it after the put changed Clock, which its keys read. */
export const aShareSomeStatementReadsAfterAChangeToWhatItsKeySetReadsIsComputedWhole =
	property.exhaust(finite(lapsGen), {
		box: "the put of the clocks and the insertion of the stretches beside the laps of each budgeted part RunOut holds none of, written before the put or after it, the call's sittings named or learned through an account",
		needs: {},
		situations: [
			"sittings named by the call's parameters, the laps written before the put of the clocks",
			"sittings named by the call's parameters, the laps written after the put of the clocks",
			"sittings learned through the call's account, the laps written before the put of the clocks",
			"sittings learned through the call's account, the laps written after the put of the clocks"
		] satisfies ReadonlyArray<Reached<LapsFeature>>,
		check: (_, c: Case<LapsFeature>) => (drawn: LapsDrawn) =>
			Effect.sync(() => {
				c.note(`sittings ${drawn.sittings}, the laps ${drawn.laps}`)
				const whole =
					drawn.sittings === "learned through the call's account" &&
					drawn.laps === "written after the put of the clocks"
				assert.deepEqual(
					lapsFaultsOf(drawn),
					whole ? ["statement 0, Clock|key", "statement 0, Budget|key"] : [],
					`the change's sites no borrow proves, sittings ${drawn.sittings}, the laps ${drawn.laps}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the share held at its keys where no statement before a reader changes what its key set reads, every site proved; whole where the laps read it after the put, its reads of Clock and Budget unbound at the learned sittings"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/share/statements.ts",
				original:
					"\t\t\treturn readers(share).some((root) => relations.some((relation) => changedAt(root, relation)))\n",
				replacement: "\t\t\treturn false\n",
				why: "A share is held at its keys whatever a statement before its reader changes: the laps' statement reads the parts RunOut holds none of at keys a key set computed before the put changed Clock."
			},
			{
				file: "packages/engine/src/write/schedule/plan.ts",
				original: "\t\t\t\t\t: changedBefore(frontend, drafted, family, draft.at.index)\n",
				replacement: "\t\t\t\t\t: () => false\n",
				why: "No statement of the stratum is taken to change a relation before an inline reader: the laps' statement, read inline after the put, reads the share at keys computed before the put changed Clock."
			}
		]
	})

/** A share a later share's key set reads is computed once in the statement that fills the carriers, which holds it. */
export const aShareTheKeySetOfALaterShareReadsIsComputedOnceInTheStatementThatFillsTheCarriers =
	property.exhaust(finite(lateGen), {
		box: "the put of the clocks each budgeted part with none opens beside the insertion of the stretches and the laps of each late part RunOut holds none of, the call's sittings named or learned through an account",
		needs: {},
		situations: [
			"sittings named by the call's parameters",
			"sittings learned through the call's account"
		] satisfies ReadonlyArray<Reached<LateFeature>>,
		check: (_, c: Case<LateFeature>) => (sittings: Sittings) =>
			Effect.sync(() => {
				c.note(`sittings ${sittings}`)
				assert.deepEqual(
					lateWinReadsOf(sittings),
					2,
					`the change's reads of Win, the late parts' and the opened clocks', sittings ${sittings}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the late parts computed once, in the statement that fills the carriers, which the key set of the parts RunOut holds none of reads there: Win read twice, there and in the clocks the put opens"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/schedule/plan.ts",
				original:
					"\t\t\t.some((later) => fillReads(later).some((node) => readsCarried(node, copies)))\n",
				replacement:
					'\t\t\t.some((later) => readsCarried(later.kind === "member" ? later.node : later.share.node, copies))\n',
				why: "A fill holds a share only where a later fill's node reads it, not its key set: the parts RunOut holds none of compute their key set from the late parts again, each reader's arm of it reading Win, four reads where two were."
			}
		]
	})
