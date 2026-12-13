/**
 * The borrow rules (analysis/isolation/borrows.ts memberBorrows) over drawn members: one member of one or two
 * statements, each reading up to two of L, M and F, positively, negated, counted or as an arbitration, its fields k and
 * n bound to the call's parameters :k or :n, to a column no binding names, or to nothing, and writing one of them by an
 * insert, an update or a delete, its rows joined with its statement's first read or not, and setting a setting a later
 * statement may read or not; a statement after the last that does either is an observation, whose reads need no
 * borrow, and one before it that does neither, a precheck, has its reads borrowed as a write's, though the gate judges
 * no fact it reads; L and M sit in the unit
 * Learner at k or in no unit, F in none; and each relation's grants are none, SELECT and INSERT, or every privilege.
 *
 * Oracle: the rules restated over the drawn shape (borrows.fixtures.ts expectedOf), apart from the code: exactly its
 * faults, by statement, relation and kind, and exactly its borrows, Learner's at the strongest mode its sites need,
 * locking each key its sites bind once. memberBorrows is total: every site is a borrow, needs none, or is a fault.
 *
 * And a law L ⊆ M over the two, none, probed, or a whole rule Learner holds (facts.ts LawHolding): a write making a row
 * of L present, or one of M absent, faults on the other occurrence where some role can make it true, unless the law's
 * unit holds it or, the other in Learner and the witness tied, the write borrows Learner shared at each parameter its
 * relation's read binds k to (borrowedAt); and a foreign key into L(k, n) from M(k, n), from M(n, k) or none, whose check of a changed L at a
 * written M's row is held where M sits in Learner too and its key reaches L's unit key from M's, borrowed shared at
 * Learner's key where M's field referencing L's unit key binds a parameter, or where a read finding the written row,
 * held at a parameter k of M in Learner, leaves it to the row, at the key that row holds there, found under Learner
 * itself; a fault otherwise; and
 * Learner sealed or open, a sealed Learner's tied rows held wherever a present row, the written one or one the write
 * holds, holds their unit key in a field of its own, in Learner or outside it; and a point read of an insert-only
 * relation at a key an earlier statement's arbitration of its insert fixed, sealed, where an arbitration of a statement
 * inserting nothing there fixes nothing.
 *
 * Features: a unit written under its exclusive borrow and at no key, a held positive and a held absence read, a unit
 * read at no key, a change outside every unit, an insert into a relation a role changes, a read of a relation no role
 * writes, a read of a relation a role changes, an arbitration a unique check decides, an absence outside every unit, a
 * whole-key count outside every unit read as an absence, an immutable fact, an unborrowed read, each of the gate's
 * three faults, a write after a fact joined with a row of the unit it holds alone, which may have been committed before
 * the call, a law's occurrence a whole rule's unit alone holds, which faults without it, one an open unit's present
 * row shows at its key and one borrowed shared at the written row's key, a crossed foreign key check from a row its
 * write's unit holds at another key, and one at the field of a held row of the write's unit, found under the unit
 * itself; an observation's read a decision's rules would fault, a precheck's read they fault, and a precheck's
 * immutable fact the gate leaves unjudged where it would refuse a later write. Aims: the gate's case at its two
 * faults, a foreign key check's into a changed L, crossed from a row its write's unit holds too, an update's crossed
 * check at the field of the row it holds, a held row after a fact, an arbitration across units where no write of it
 * stands, an open unit's row a present row shows, a sealed unit's row a write outside it reads, a law's at an insert
 * of L or M beside the other granted every change, an arbitration's fixed row read again, beside one that fixes
 * nothing, and a statement that neither writes nor stashes before an insert or after it.
 */

import { assert } from "@bjornpagen/testing/assert"
import { steeredAt } from "@bjornpagen/testing/gen"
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
	carriedGen,
	heldGen,
	lawGen,
	drawnInstallation,
	memberOf,
	shownGen,
	arbitratedGen,
	acrossGen,
	asideGen,
	foundGen,
	sealedGen
} from "#test/unit/analysis/isolation/borrows.fixtures.ts"

/** A member's borrows and faults are exactly the borrow rules' over its facts and the installation's. */
export const aMembersBorrowsAndFaultsAreExactlyTheBorrowRulesOverItsFactsAndTheInstallations =
	property.explore(
		steeredAt(drawnGen, {
			"a write not joined with a fact its statement reads": gateGen,
			"a write before a fact read only later": gateGen,
			"a foreign key check of a row its write's unit holds": checkGen,
			"a crossed foreign key check from a row its write's unit holds at another key, borrowed shared":
				checkGen,
			"a law's occurrence only a whole rule's unit holds": lawGen,
			"an observation's read a decision's rules would fault, unjudged": asideGen,
			"a precheck's read faulted as a decision's": asideGen,
			"a precheck's immutable fact the gate leaves unjudged, which would refuse a write": asideGen,
			"a law's occurrence in an open unit a present row shows at its key": shownGen,
			"an arbitration a unique check decides across units": acrossGen,
			"a point read of a row an earlier statement's arbitration fixed": arbitratedGen,
			"a point read at a key an arbitration of a statement inserting nothing there read":
				arbitratedGen,
			"a point read at a key an arbitration of an insert joined with a held row read":
				arbitratedGen,
			"a sealed unit's row a write outside it reads at its own field's key": sealedGen,
			"a write after a fact, joined with a carrier a gated fill filled": carriedGen,
			"a write after a fact, through a carrier its fill filled apart from it": carriedGen,
			"a write after a fact, joined with a held row alone": heldGen,
			"a foreign key crossed from a row of the write's unit": checkGen,
			"a crossed foreign key check at the field of a held row of the write's unit, found under the unit itself":
				foundGen
		}),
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
				"a whole-key count outside every unit, read as an absence",
				"an unborrowed read",
				"a write not joined with a fact its statement reads",
				"a write after a fact, joined with no row its call wrote",
				"a write after a fact, joined with a held row alone",
				"a write after a fact, joined with a carrier a gated fill filled",
				"a write after a fact, through a carrier its fill filled apart from it",
				"a write before a fact read only later",
				"a law's occurrence another role can make true",
				"a law's occurrence its borrows hold",
				"an arbitration a unique check decides across units",
				"a foreign key check of a row its write's unit holds",
				"a foreign key check of a changed unit's row borrowed shared at its referencing key",
				"a foreign key check of a changed unit's row at no borrowed key",
				"a foreign key crossed from a row of the write's unit",
				"a law's occurrence only a whole rule's unit holds",
				"a law's occurrence in an open unit a present row shows at its key",
				"a point read of a row an earlier statement's arbitration fixed",
				"a flight that decides nothing",
				"an observation's read a decision's rules would fault, unjudged",
				"a statement that writes nothing but stashes, its reads borrowed",
				"a precheck's read faulted as a decision's",
				"a precheck's immutable fact the gate leaves unjudged, which would refuse a write",
				"a point read at a key an arbitration of a statement inserting nothing there read",
				"a point read at a key an arbitration of an insert joined with a held row read",
				"a sealed unit's row a write outside it reads at its own field's key",
				"a law's occurrence in another unit borrowed shared at the written row's key",
				"a crossed foreign key check from a row its write's unit holds at another key, borrowed shared",
				"a crossed foreign key check at the field of a held row of the write's unit, found under the unit itself"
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
						"test/unit/analysis/isolation/borrows.test.ts#aMembersBorrowsAndFaultsAreExactlyTheBorrowRulesOverItsFactsAndTheInstallations:-:2.0.3.1.0.0.0.0.0.0.1.2.0.0.0.0.0.0.0.0.1.0.0.0.1.0.2.0.0.0.0.0.0.0.1.0"
					),
					reason:
						"rotating seed 0x614bf89d, case 0, with seals.ts's kill of a unit's arbitration applied (lane G-BORROWS): an arbitration of L, a unit's relation a role updates and deletes, at k = :n beside a held read at :k, which takes no borrow at :n, its seal proven whatever lock the call holds; no witness reached it, and the kill survived",
					since: "2026-12-04"
				},
				{
					token: ReplayToken(
						"test/unit/analysis/isolation/borrows.test.ts#aMembersBorrowsAndFaultsAreExactlyTheBorrowRulesOverItsFactsAndTheInstallations:-:0.0.1.2.2.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0"
					),
					reason:
						"rotating seed 0x50a7f1e9, case 39: a write joined with the fact its own statement first reads, no statement reading one before it",
					since: "2026-11-24"
				},
				{
					token: ReplayToken(
						"test/unit/analysis/isolation/borrows.test.ts#aMembersBorrowsAndFaultsAreExactlyTheBorrowRulesOverItsFactsAndTheInstallations:-:2.0.0.0.0.0.0.0.0.1.1.0.0.0.1.0.1.0.0.2.1.0.1.0.0"
					),
					reason:
						"rotating seed 0x04756e95, case 3: a sealed Learner's tied row a write of M outside the unit reads at its own field's key, held by the founding's rows, which the sealed check at the written key alone decides (its kill's one witness once observations drew a stash per statement)",
					since: "2026-12-01"
				},
				{
					token: ReplayToken(
						"test/unit/analysis/isolation/borrows.test.ts#aMembersBorrowsAndFaultsAreExactlyTheBorrowRulesOverItsFactsAndTheInstallations:-:1.1.0.0.3.1.1.1.0.1.0.0.1.1.2.0.0.0.0.0.0.2.0.0"
					),
					reason:
						"lane G-BORROWS's rotating run, red at main since ed562380: an update of M in Learner read at :k alone, M's foreign key into a changed L crossed, its check borrowed Learner shared at the n of the row held at :k, a key found under the very unit it keys, where the oracle still kept foundUnder's rule and predicted a check at no borrowed key",
					since: "2026-12-03"
				}
			],
			kills: [
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original:
						"const makesRows = (s: StatementFacts): boolean => s.writes.length > 0 || s.stashes\n",
					replacement: "const makesRows = (s: StatementFacts): boolean => s.writes.length > 0\n",
					why: "A statement that only fills a carrier makes no rows: the gate judges no fact its fill reads, and a statement after it reads the carrier joined with no row the call holds (its put-admission witness unreached since F-PUT 26dc2598, reached by this property's drawn members)."
				},
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original:
						'\tp.mode === "positive" && (p.seal.kind === "point" || p.seal.kind === "counted")\n',
					replacement:
						'\tp.seal.kind === "point"\n\t\t? p.mode === "positive" || p.mode === "counted"\n\t\t: p.mode === "positive" && p.seal.kind === "counted"\n',
					why: "A whole-key count read as an immutable fact, as before the counted-drop: the gate judges a count no write of its statement is joined with, where its group's lock holds it (its put-admission witness unreached since F-PUT 26dc2598)."
				},
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original: "\tconst placed = read.placed.filter((p) => p.statement <= decided)\n",
					replacement: "\tconst placed = read.placed\n",
					why: "An observation's reads borrowed as a decision's: a statement after the member's last that writes or stashes faults at its unbound reads (edullm's decideStage: its read-back of the items' modes and controls at the packages the learner's sessions name, refused as binding no key of unit Package)."
				},
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original: "\tconst placed = read.placed.filter((p) => p.statement <= decided)\n",
					replacement:
						"\tconst placed = read.placed.filter((p) => { const s = member.statements[p.statement]; return s !== undefined && makesRows(s) })\n",
					why: "A precheck's reads unborrowed, as an observation's: a statement that neither writes nor stashes, before one that writes, decides whether that write runs, and its unbound reads go unjudged (a coach's note held to the grant its precheck reads, raced by the grant's revocation: test/pg/isolation/revocation.test.ts)."
				},
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original:
						"const makesRows = (s: StatementFacts): boolean => s.writes.length > 0 || s.stashes\n",
					replacement: "const makesRows = (s: StatementFacts): boolean => s.writes.length > 0\n",
					why: "A statement that writes nothing makes no rows even where it sets a setting a later statement reads: a member's last statement that only stashes is taken for an observation, its reads, which the setting carries on, unborrowed, and the gate judges no fact it reads."
				},
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original:
						'\t\t\tmakesRows(defined(member.statements[p.statement], "a placed read\'s statement"))\n',
					replacement: "\t\t\tmember.statements[p.statement] !== undefined\n",
					why: "A precheck's immutable facts judged by the gate as a write's: a write after a statement that reads one and makes no row faults as joined with no row its call wrote, every entry insert whose precheck reads a fact refused."
				},
				{
					file: "packages/engine/src/analysis/isolation/seals.ts",
					original:
						"\t\t\t\ts.writes.some((w, place) => w.relation === read.relation && proposesItsKey(s, place)) &&\n",
					replacement: "",
					why: "A probe of a relation its statement inserts nothing into taken as an arbitration that fixes the row: a later point read of an insert-only fact at that key read as arbitrated, and the write it gates before it is no gate."
				},
				{
					file: "packages/engine/src/analysis/isolation/seals.ts",
					original:
						"\t\t\t\ts.writes.some((w, place) => w.relation === read.relation && proposesItsKey(s, place)) &&\n",
					replacement:
						'\t\t\t\ts.writes.some((w) => w.relation === read.relation && w.op === "insert") &&\n',
					why: "Any insert of the relation taken as proposing its key for certain: one joined with L's row the call holds proposes nothing where L holds none, yet a later read of F at that key, absent or present, is read as arbitrated, neither refused as an absence nor gated, and meets whatever another call commits there."
				},
				{
					file: "packages/engine/src/analysis/isolation/seals.ts",
					original:
						"\t\treturn at.writers.insertOnly(read.relation) || at.writers.inUnit(read.relation)\n",
					replacement: "\t\treturn at.writers.insertOnly(read.relation)\n",
					why: "An arbitration of a unit's relation a role updates or deletes taken as no unique check's: an insert under a UNIQUE across units of a mutable relation faulted for the unit key the probe binds none of, and an arbitration binding the unit key borrowed there (kept)."
				},
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original: "\t\tinUnit: (relation) => at.units.has(relation)\n",
					replacement: "\t\tinUnit: () => true\n",
					why: "Every relation taken as held by a unit: an arbitration of a relation a role changes outside every unit, whose occupant may be replaced, read as decided by its unique check."
				},
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original: "\tif (place === undefined || !at.sealed.has(place.unit)) {\n",
					replacement: "\tif (place === undefined) {\n",
					why: "An open unit's row taken as fixed once a present row shows its key: a row another writer of the unit adds or removes there, unseen by the write's judge, read as founded."
				},
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original: "\t\t\t\tconst checked = checkedPlace(unitKey(place), r)\n",
					replacement: "\t\t\t\tconst checked = undefined\n",
					why: "A foreign key check of a changed unit's row borrows nothing at the key its referencing fields bind: den's chainClaim, whose ChainEnded write references DenRoot's row at a parameter, refused as a check at no borrowed key."
				},
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original:
						"\t\tfor (const one of each) {\n\t\t\theld.keys.set(siteText(one), one)\n\t\t}\n",
					replacement:
						"\t\tif (!heldWithin(site).some((h) => lockName(h.under) === lockName(lock))) {\n\t\t\tfor (const one of each) {\n\t\t\t\theld.keys.set(siteText(one), one)\n\t\t\t}\n\t\t}\n",
					why: "A unit is borrowed at no key found under that very unit, foundUnder's rule: the crossed foreign key check of an update of M's row held at :k under Learner, at the n that row holds, takes Learner at :k alone, so another call changes the row of L the check reads there."
				},
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original:
						"\t\treturn held !== undefined && r.pairs.some((p) => p.to === f.field && p.from === held.field)\n",
					replacement: "\t\treturn held !== undefined && r.pairs.some((p) => p.to === f.field)\n",
					why: "A foreign key into a unit's row taken as held wherever its columns reach the unit key, whatever the referencing row holds there: a check of another learner's row, which a delete and an insert there refuse, counted under the writer's own borrow."
				},
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original: "\t\tif (proven(p.seal)) {\n",
					replacement: "\t\tif (false) {\n",
					why: "A unit's relation read by an arbitration PostgreSQL's unique check decides, or one no role writes, faulted for the unit key it binds none of: every insert under a UNIQUE across packages refused."
				},
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original: '\t\t\t\ttake(lock, "exclusive", unfounded(at, lock, w.relation, site))\n',
					replacement: '\t\t\t\ttake(lock, "shared", unfounded(at, lock, w.relation, site))\n',
					why: "A unit a member writes borrowed shared, as a read alone needs: two writers of one learner run at once."
				},
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original:
						'\t\t\t\t\t: p.mode === "negated" || p.mode === "counted" || arbitrating(p.mode)\n',
					replacement: "\t\t\t\t\t: false\n",
					why: "An absence outside every unit read as unborrowed and so the same fault, never the absence the help names; and a negated read of a whole key of an inserted relation read as an immutable fact."
				},
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original:
						'\tp.mode === "positive" && (p.seal.kind === "point" || p.seal.kind === "counted")\n',
					replacement:
						'\tp.seal.kind === "point"\n\t\t? p.mode === "positive" || p.mode === "counted"\n\t\t: p.mode === "positive" && p.seal.kind === "counted"\n',
					why: "A count at a whole key of an insert-only relation outside every unit read as an immutable fact, the gate's, as before the counted-drop: no absence fault at it, where no group's lock holds it, and a write it alone reads refused by the gate, the count joining no write."
				},
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original: "\t\t...(statement > firstFact && !",
					replacement: "\t\t...(statement >= firstFact && !",
					why: "A write in the statement that first reads an immutable fact counted as after it (analysis/isolation/borrows.ts gateFaults): joined with that fact, it is refused as unowned, as though an earlier statement had read it."
				},
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original:
						"\t\t...(statement > firstFact && ![...fed.carriers].some((c) => gated.get(c) === true)\n",
					replacement: "\t\t...(statement > firstFact && true\n",
					why: "A carrier's rows never the call's own: a write after the gate's fact whose rows come only through the carrier a fact-joined fill filled refused as unowned (metis's admitStudent, its EmailHolder and PersonEmail puts read from the carrier its first statement filled from the admitting service account, lane GATE-PUT)."
				},
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original: "\t\t\tgated.set(fill.carrier, gateOf(statement, fill.fed).length === 0)\n",
					replacement: "\t\t\tgated.set(fill.carrier, true)\n",
					why: "Every carrier's rows the call's own, whatever its fill joined: a write after a fact through a carrier filled apart from that fact writes where an earlier statement missed it."
				},
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original:
						'\t\t(law.held.kind === "unit" && at.units.get(o.relation)?.unit === law.held.unit) || sameUnit(o)\n',
					replacement: "\t\tsameUnit(o)\n",
					why: "A whole rule's occurrence in the unit that holds it, which the write borrows exclusively at the written row's key, faulted as though another call could make it true unseen: every unit-local containment of a learner's rows refused."
				},
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original: "\tif ([...key.values()].every((c) => c !== undefined && held.has(c))) {\n",
					replacement: "\tif (key.size < 0) {\n",
					why: "A sealed unit's row read at the unit key the written row's own field holds, from a write outside the unit, faulted as another call's to make true unseen, though the founding's rows there are all committed or none and never change (qti-pie's ledger at hub trunk ae1c5a38: ClosedSnapshot's and LinearPresentations' witnesses over Package-sealed TestMember and TestPart from Learner-unit writes, 10 law faults in 6 members)."
				}
			]
		}
	)
