/**
 * The borrow rules (analysis/isolation/borrows.ts memberBorrows) over drawn members: one member of one or two
 * statements, each reading up to two of L, M and F, positively, negated, counted or as an arbitration, its fields k and
 * n bound to the call's parameters :k or :n, to a column no binding names, or to nothing, and writing one of them by an
 * insert, an update or a delete, its rows joined with its statement's first read or not; L and M sit in the unit
 * Learner at k or in no unit, F in none; and each relation's grants are none, SELECT and INSERT, or every privilege.
 *
 * Oracle: the rules restated over the drawn shape (borrows.fixtures.ts expectedOf), apart from the code: exactly its
 * faults, by statement, relation and kind, and exactly its borrows, Learner's at the strongest mode its sites need,
 * locking each key its sites bind once. memberBorrows is total: every site is a borrow, needs none, or is a fault.
 *
 * And a law L ⊆ M over the two, none, probed, or a whole rule Learner holds (facts.ts LawHolding): a write making a row
 * of L present, or one of M absent, faults on the other occurrence where some role can make it true, unless the law's
 * unit holds it; and a foreign key into L(k, n) from M(k, n), from M(n, k) or none, whose check of a changed L at a
 * written M's row is held where M sits in Learner too and its key reaches L's unit key from M's, a fault otherwise; and
 * Learner sealed or open, a sealed Learner's tied rows fixed once a present row shows their key founded.
 *
 * Features: a unit written under its exclusive borrow and at no key, a held positive and a held absence read, a unit
 * read at no key, a change outside every unit, an insert into a relation a role changes, a read of a relation no role
 * writes, a read of a relation a role changes, an arbitration a unique check decides, an absence outside every unit, an
 * immutable fact, an unborrowed read, each of the gate's three faults, a law's occurrence held by a whole rule's unit
 * alone and one an open unit's present row shows at its key. Aims: the gate's case at its two faults, a foreign key
 * check's into a changed L (and its arbitration across units), an open unit's row a present row
 * shows, and a law's at an insert of L or M beside the other granted every change.
 */

import { assert } from "@bjornpagen/testing/assert"
import { aimed } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { memberBorrows } from "#compiler/analysis/isolation/borrows.ts"
import {
	type BorrowFeature,
	borrowKey,
	type Drawn,
	checkGen,
	drawnGen,
	expectedOf,
	faultKey,
	gateGen,
	lawGen,
	drawnInstallation,
	memberOf,
	shownGen
} from "#test/unit/analysis/isolation/borrows.fixtures.ts"

/** A member's borrows and faults are exactly the borrow rules' over its facts and the installation's. */
export const aMembersBorrowsAndFaultsAreExactlyTheBorrowRulesOverItsFactsAndTheInstallations =
	property.explore(
		aimed(drawnGen, [
			["a write not joined with a fact its statement reads", gateGen],
			["a write before a fact read only later", gateGen],
			["a foreign key check of a row its write's unit holds", checkGen],
			["a law's occurrence only a whole rule's unit holds", lawGen],
			["a law's occurrence in an open unit a present row shows at its key", shownGen],
			["an arbitration a unique check decides across units", checkGen]
		]),
		{
			needs: {},
			situations: [
				"a unit written under its exclusive borrow",
				"a unit written at no key",
				"a held positive read",
				"a held absence read",
				"a unit read at no key",
				"a change outside every unit",
				"an insert into a relation a role changes",
				"a read of a relation no role writes",
				"a read of a relation a role changes",
				"an arbitration a unique check decides",
				"an absence outside every unit",
				"an immutable fact",
				"an unborrowed read",
				"a write not joined with a fact its statement reads",
				"a write after a fact, joined with no held row",
				"a write before a fact read only later",
				"a law's occurrence another role can make true",
				"a law's occurrence its borrows hold",
				"an arbitration a unique check decides across units",
				"a foreign key check of a row its write's unit holds",
				"a foreign key check of a changed unit's row at no borrowed key",
				"a law's occurrence only a whole rule's unit holds",
				"a law's occurrence in an open unit a present row shows at its key"
			] satisfies ReadonlyArray<BorrowFeature>,
			check: (_, c: Case<BorrowFeature>) => (drawn: Drawn) =>
				Effect.sync(() => {
					const expected = expectedOf(drawn)
					for (const f of expected.features) {
						c.note(f)
					}
					const proof = memberBorrows(memberOf(drawn), drawnInstallation(drawn))
					assertThat(
						Arr.dedupe(Arr.map(proof.faults, faultKey)),
						setOf([...expected.faults]),
						"the member's faults"
					)
					assert.deepEqual(
						Arr.map(proof.borrows, borrowKey),
						[...expected.borrows],
						"the member's borrows"
					)
				}),
			oracle: {
				kind: "specification",
				name: "the borrow rules restated over the drawn member: its faults by statement, relation and kind, and its borrows"
			},
			kept: [
				{
					token: ReplayToken(
						"test/unit/analysis/isolation/borrows.test.ts#aMembersBorrowsAndFaultsAreExactlyTheBorrowRulesOverItsFactsAndTheInstallations:-:0.0.1.2.2.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.1.0.0.0.0.0"
					),
					reason:
						"rotating seed 0x50a7f1e9, case 39: a write joined with the fact its own statement first reads, no statement reading one before it",
					since: "2026-11-24"
				}
			],
			kills: [
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original: "\tif (place === undefined || !at.sealed.has(place.unit)) {\n",
					replacement: "\tif (place === undefined) {\n",
					why: "An open unit's row taken as fixed once a present row shows its key: a row another writer of the unit adds or removes there, unseen by the write's judge, read as founded."
				},
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original: "\t\treturn at >= 0 && r.fields[at] === from.fields[i]?.field\n",
					replacement: "\t\treturn at >= 0\n",
					why: "A foreign key into a unit's row taken as held wherever its columns reach the unit key, whatever the referencing row holds there: a check of another learner's row, which a delete and an insert there refuse, counted under the writer's own borrow."
				},
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original: "\t\t\t} else if (!sealed(p.seal)) {\n",
					replacement: "\t\t\t} else {\n",
					why: "A unit's relation read by an arbitration PostgreSQL's unique check decides, or one no role writes, faulted for the unit key it binds none of: every insert under a UNIQUE across packages refused."
				},
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original: '\t\t\t\ttake(place.unit, "exclusive", site)\n',
					replacement: '\t\t\t\ttake(place.unit, "shared", site)\n',
					why: "A unit a member writes borrowed shared, as a read alone needs: two writers of one learner run at once."
				},
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original:
						'\t\t} else if (p.mode === "negated" || p.mode === "counted" || p.mode === "arbiter") {\n',
					replacement: "\t\t} else if (false) {\n",
					why: "An absence outside every unit read as unborrowed and so the same fault, never the absence the help names; and a negated read of a whole key of an inserted relation read as an immutable fact."
				},
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original: "\t\t\t\t...(statement > firstFact && !(joined?.own ?? false)\n",
					replacement: "\t\t\t\t...(statement >= firstFact && !(joined?.own ?? false)\n",
					why: "A write in the statement that first reads an immutable fact counted as after it (analysis/isolation/borrows.ts gateFaults): joined with that fact, it is refused as unowned, as though an earlier statement had read it."
				},
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original:
						'\t\t(law.held.kind === "unit" && at.units.get(o.relation)?.unit === law.held.unit) || sameUnit(o)\n',
					replacement: "\t\tsameUnit(o)\n",
					why: "A whole rule's occurrence in the unit that holds it, which the write borrows exclusively at the written row's key, faulted as though another call could make it true unseen: every unit-local containment of a learner's rows refused."
				}
			]
		}
	)
