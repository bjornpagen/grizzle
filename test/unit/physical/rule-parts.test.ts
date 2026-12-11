/**
 * A probed rule is one block of the judge, in one part (physical/ddl/rules.ts probedBlock, partsOf): its block takes the
 * delta of every side its arms read, its source's gains and each of its target's relations' losses, so the class of
 * blocks under reading a delta in common holds all of a rule's arms, and a transaction that writes several of its sides
 * runs one part and one block of it. A block a side, in parts by the deltas each read alone, ran qti-pie's beacon, a put
 * of PartClock beside Presence, through seven parts where the rules' whole judgement ran two, and called their block
 * functions 65% more often (research/agent-raw/f-delta, beacon pairs).
 *
 * Oracle: specification, the parts the installation's judge holds: one a rule, its rules over relations apart; and the
 * statements each rule's block runs for a write of every side it reads, its counted budget.
 *
 * Features: one rule, two and three apart.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached as ReachedOf } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	armsPerRule,
	partsPerRule,
	type Reached,
	rulesGen
} from "#test/unit/physical/rule-parts.fixtures.ts"

/** A rule's probes stand in one part, the judge holding one part a rule over relations apart. */
export const aRulesProbesStandInOnePartOfTheJudge = property.exhaust(finite(rulesGen), {
	needs: {},
	situations: ["one rule", "two rules apart", "three rules apart"] satisfies ReadonlyArray<
		ReachedOf<Reached>
	>,
	check: (_, c: Case<Reached>) => (rules) => Effect.sync(() => partsPerRule(rules, c.note)),
	oracle: {
		kind: "specification",
		name: "the parts the installation's judge holds: one a rule, its rules over relations apart"
	},
	box: "one to three containments over relations apart, each of a learner's rows in the union of two relations at the learner and key, probed from its source's gains and each of its target's relations' losses",
	kept: [],
	kills: [
		{
			file: "packages/engine/src/physical/ddl/rules.ts",
			original: "\t\t\t\t\t\tmapNonEmpty([first, ...rest], (a) => a.delta),\n",
			replacement: "\t\t\t\t\t\t[first.delta],\n",
			why: "A rule's block reads only its first arm's delta: its other arms' deltas are claimed by parts of their own, three parts a rule; the property fails."
		}
	]
})

/**
 * The budget of a probed rule's statements a write runs, a ratchet: where a write touches every side a rule's arms read,
 * its block runs one statement an arm (physical/ddl/rules.ts probedBlock), three for a containment probed from its
 * source's gains and each of its target's two relations' losses, where a whole rule's block ran one. A beacon of
 * qti-pie's ledger, a put of PartClock beside Presence, runs some 24 statements more than its rules' whole judgement did,
 * each a statement's SPI and executor start, +1 to 2 ms of a 6 ms call (research/agent-raw/f-delta r9 to r11): an open
 * regression whose fix folds a rule's co-written arms into one statement (docs/open-work.md ARM-FOLD), which lowers
 * this count to 1 in the same commit.
 */
export const aProbedRulesBlockRunsItsCountedStatementsAWrite = property.exhaust(finite(rulesGen), {
	needs: {},
	situations: ["one rule", "two rules apart", "three rules apart"] satisfies ReadonlyArray<
		ReachedOf<Reached>
	>,
	check: (_, c: Case<Reached>) => (rules) =>
		Effect.sync(() => {
			c.note(
				rules.rules === 1 ? "one rule" : rules.rules === 2 ? "two rules apart" : "three rules apart"
			)
			for (const arms of armsPerRule(rules)) {
				assert.equal(
					arms,
					counted,
					`a rule's block runs ${arms} statements, its counted ${counted}: a count only goes down, stated here`
				)
			}
		}),
	oracle: {
		kind: "specification",
		name: "the counted statements a rule's block runs for a write of every side it reads"
	},
	box: "one to three containments over relations apart, each probed from its source's gains and each of its target's two relations' losses",
	kept: [],
	kills: [
		{
			file: "packages/engine/src/physical/ddl/rules.ts",
			original: "\t\t\t\t\t\tbody: [a.statement]\n",
			replacement: "\t\t\t\t\t\tbody: [a.statement, a.statement]\n",
			why: "Each arm runs its probe twice: a rule's block runs six statements for a write of every side it reads, past its counted three; the property fails."
		}
	]
})

/** The statements a probed rule's block runs for a write of every side its arms read: one an arm, until ARM-FOLD. */
const counted = 3
