/**
 * The borrow rules over a put that moves a family's member to another owner, the one way to append to a stored sequence
 * (docs/schema.md, "Writing a family"), compiled for READ COMMITTED as generate compiles it: a sequence's member or a
 * counted family's, its owner and itself each in a unit of its own, or both in one unit over the key field they share;
 * and a reader of a sequence member's slot. The second property puts a member of two counted families of one owner,
 * whose unit then sits at two places of the member, each family's group, under the same oracle: the merged write of the
 * shifted rows sets both families' slots, so the owner's unit is borrowed at each shifted row's group of the other
 * family too, a key found under the owner's unit itself.
 *
 * The put locks the moved member's unit at its input key, so its stored row's owner, read under that lock, is a held
 * lookup's row (core/certificate.ts KeySite `held`), and the call borrows the old owner's unit there (FoundKey). The
 * members after the moved one, read at the old owner's group, are held lookups under the owner's unit, which every
 * write of a member takes exclusively at its group: the call deletes and writes them again, changing only the columns
 * the family alone writes (FamilyGroup `kept`, the owner's data, a sequence's drawn slot among them), and takes their
 * own unit at the keys that read finds too (analysis/isolation/borrows.ts, a write's keys its held lookup finds). The
 * one borrow statement takes every one of these locks at once, the old owner's key learned under the member's unit and
 * the shifted members' keys under the owner's, and its guard reads each held lookup again once they are taken,
 * refusing the call where the row it finds moved (write/borrow/plan.ts guardedRelations, TransientReason
 * `LookupMoved`): no order between them is kept, so none is refused, under one unit, where each key is learned under
 * the very unit it keys, or apart. Every read of the owner's data borrows the owner's unit shared at its rows' group,
 * whatever unit it holds of the member: a reader of a member's slot at its key borrows the owner at the group the
 * member's row holds, read under the member's unit.
 *
 * Oracle: no fault, and the guard reads Member's lookups again. Apart, the member's unit exclusive at the moved
 * member's input key and at the shifted members' keys, the owner's exclusive at the old owner its stored row holds and
 * at the new owner its input names, in an order with no cycle; the reader of the slot, the member's unit exclusive at
 * its parameter alone and the owner's shared at its row's group. Under one unit, the one unit exclusive at all of them.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { guardedRelations } from "#compiler/write/borrow/plan.ts"
import {
	acyclic,
	byInput,
	type Case,
	caseGen,
	faultText,
	HOLDER,
	isOldOwner,
	isOtherGroup,
	isShifted,
	isSlotsOwner,
	isTwice,
	MEMBER,
	OWNER,
	proofsOf,
	twiceGen,
	unitsOf
} from "#test/unit/program/isolation/family-moves.fixtures.ts"

/** The oracle, over one case: its proofs' faults, none, the guard's relations, and the borrows the oracle names. */
const borrowsChecked = (c: Case) =>
	Effect.sync(() => {
		const proofs = proofsOf(c)
		const units = unitsOf(c)
		const oldOwner = isOldOwner(units.member)
		const shifted = isShifted(units.owner)
		assert.ok(proofs.length > 0, "the put's flight sends a statement")
		for (const proof of proofs) {
			assertThat(Arr.map(proof.faults, faultText), multisetOf<string>([]), "the put's faults")
			assert.deepEqual(
				guardedRelations(proof.borrows),
				[MEMBER],
				"the put's guard reads Member's lookups again"
			)
			assert.ok(acyclic(proof), "the put's borrows are taken in an order with no cycle")
			if (isTwice(c)) {
				const ownerKeys = Arr.flatMap(proof.borrows, (b) =>
					b.lock.kind === "unit" && b.lock.unit === units.owner ? b.keys : []
				)
				assert.ok(
					Arr.some(ownerKeys, isOtherGroup(units.owner, "of", "by")) &&
						Arr.some(ownerKeys, isOtherGroup(units.owner, "by", "of")),
					"the owner's unit is borrowed at each shifted row's group of the other family, whose slots the merged write sets again"
				)
			}
			const locks = Arr.map(proof.borrows, (b) =>
				b.lock.kind === "unit" ? `${b.lock.unit} ${b.mode}` : b.lock.kind
			)
			if (c.units === "one unit") {
				assertThat(locks, multisetOf([`${HOLDER} exclusive`]), "the put borrows the one unit")
				const [held] = proof.borrows
				assert.ok(
					held !== undefined &&
						Arr.some(held.keys, byInput) &&
						Arr.some(held.keys, oldOwner) &&
						Arr.some(held.keys, shifted),
					"the one unit is borrowed at the input's keys, the old owner and the shifted members"
				)
				continue
			}
			const reads = c.program === "read the slot"
			assertThat(
				locks,
				multisetOf([`${MEMBER} exclusive`, `${OWNER} ${reads ? "shared" : "exclusive"}`]),
				"the member borrows the member's unit exclusively and the owner's"
			)
			for (const b of proof.borrows) {
				if (b.lock.kind !== "unit") {
					continue
				}
				if (b.lock.unit === MEMBER && reads) {
					assert.ok(
						Arr.every(b.keys, byInput),
						"a reader of the slot borrows the member at its parameter alone"
					)
				} else if (b.lock.unit === MEMBER) {
					assert.ok(
						Arr.some(b.keys, byInput) && Arr.some(b.keys, shifted),
						"the member's unit is borrowed at the call's own key and at the shifted members'"
					)
				} else if (reads) {
					assert.ok(
						Arr.some(b.keys, isSlotsOwner),
						"a reader of the slot borrows the owner at its row's group"
					)
				} else {
					assert.ok(Arr.some(b.keys, oldOwner), "the owner's unit is borrowed at the old owner")
					assert.ok(Arr.some(b.keys, byInput), "the owner's unit is borrowed at the new owner")
				}
			}
		}
	})

/** The oracle both properties check (borrowsChecked). */
const oracle = {
	kind: "specification",
	name: "no fault, the guard reading Member's lookups; apart, the member's unit at the moved member's input key and the shifted members', the owner's at the old owner its stored row holds under the member's lock and at the new owner, in an order with no cycle; a reader of the slot, the owner shared at its row's group; under one unit, the one unit at all of them; a member of two families, the owner's unit at each shifted row's group of the other family too"
} as const

/**
 * A put moving a family's member borrows its old owner at the owner its stored row holds and the shifted members' unit
 * at their keys, its guard reading its lookups again, and a reader of the owner's data borrows the owner.
 */
export const aPutMovingAFamilysMemberBorrowsItsOldOwnerAtTheOwnerItsStoredRowHoldsAndItsShiftedMembersAtTheirKeys =
	property.exhaust(finite(caseGen), {
		box: "a sequence's member and a counted family's, its owner and itself each in a unit of its own or both in one unit, and a reader of a sequence member's slot",
		needs: {},
		situations: [],
		check: () => borrowsChecked,
		oracle,
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\t\tif (!p.read.columns.some((c) => family.kept.includes(c))) {\n",
				replacement: "\t\t\t\tif (p.read.columns.length >= 0) {\n",
				why: "No read of the owner's data borrows the owner: a reader holding the member's own unit at its key reads its slot, which a write of the family's kept columns alone, a re-index of the group, changes under the owner's unit alone (keptWrites), so the slot changes under it."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\treturn sites === undefined ? [] : [sites]\n",
				replacement:
					"\t\t\treturn sites === undefined || sites.some((site) => heldWithin(site).some((h) => sameLock(h.under, place.lock))) ? [] : [sites]\n",
				why: "A key is learned at no lookup held under the unit it keys, the order the plan refused before one statement took every flight lock and a guard read the lookups again: under one unit the old owner's and the shifted members' keys are learned under Holder itself, the put's reads and writes of them faults, and the move, the one way to append to a sequence, is refused (FOUND.md's FAMILY-MOVE)."
			},
			{
				file: "packages/engine/src/write/borrow/plan.ts",
				original: "\t\t\tconst held = heldUnder(site)[0]\n",
				replacement:
					'\t\t\tconst held = heldUnder(site).some((h) => h.under.kind === "unit" && lock.kind === "unit" && h.under.unit === lock.unit) ? undefined : heldUnder(site)[0]\n',
				why: "The guard reads again no lookup held under the very unit its borrow takes: under one unit the put takes Holder at the old owner its row held and at the shifted members its group held, each read before the lock, and a call that moved one of those rows between the read and the lock goes unrefused, the put writing a group it no longer holds."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: '\t\t\treturn by?.kind === "column" || by?.kind === "union" ? [by] : []\n',
				replacement: '\t\t\treturn by?.kind === "column" ? [by] : []\n',
				why: "A UNION's column of stored rows' fields binds no read: the old owner's update, at the owners the edit's ends hold (a UNION of the group's arms), reads Owner at no key, a fault of the owner's unit."
			},
			{
				file: "packages/engine/src/write/family/removals.ts",
				original: "\t\t\t\t\t\tbase.key.includes(c.name)\n",
				replacement: "\t\t\t\t\t\tfalse\n",
				why: "A shifted member's key column is the first of the put's row's value and the stored one by their tags, as it was once the COALESCE of the two, a value its own row computes, which binds no read: its delete and its write again key no unit, faults of the member's unit."
			},
			{
				file: "packages/engine/src/write/family/removals.ts",
				original: "\t\tif (keyField !== undefined) {\n\t\t\treturn storedAt(keyField)\n",
				replacement:
					"\t\tif (keyField !== undefined) {\n\t\t\treturn ownOr(key, storedAt(keyField))\n",
				why: "A re-placed member's key column in the merged write is the CASE of its written row's and its stored row's, equal by their join but a value its own row computes, which binds no read: the sequence's move, whose shifted members its statement inserts again, inserts and updates Member at no key of either unit, faults of both."
			}
		]
	})

/**
 * A put moving a member of two counted families of one owner borrows as a put moving one family's member does, each old
 * owner at the group its stored row holds, and the owner's unit at each shifted row's group of the other family, whose
 * slots the merged write of the shifted rows sets again from the snapshot.
 */
export const aPutMovingAMemberOfTwoCountedFamiliesOfOneOwnerBorrowsEachOldOwnerAtTheGroupItsStoredRowHolds =
	property.exhaust(finite(twiceGen), {
		box: "a member of two counted families of one owner, its owner and itself each in a unit of its own or both in one unit",
		needs: {},
		situations: [],
		check: () => borrowsChecked,
		oracle,
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\theld.keys.set(siteText(one), one)\n",
				replacement:
					"\t\t\tif (!heldWithin(one).some((h) => sameLock(h.under, lock))) {\n\t\t\t\theld.keys.set(siteText(one), one)\n\t\t\t}\n",
				why: "A unit is borrowed at no key found under that very unit, foundUnder's rule: each shifted row's group of the other family, found by the lookup of the rows at the old owner's group under the owner's unit, is no key of it, so the merged write of the shifted rows sets the other family's slots at owners it does not hold, a fault of the owner's unit."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					'\t\t(p) => site.under.kind === "unit" && p.unit === site.under.unit && heldAt(site, p)\n',
				replacement: '\t\t(p) => site.under.kind === "unit" && p.unit === site.under.unit\n',
				why: "A lookup held under an owner's unit is matched to that unit's first place among its relation's, though two families of one owner put it at two places of the member, each at its own group: the move of a member of two counted families of one owner, apart, takes the owner's unit at the first family's group for the members its second family's group holds, whose key their lookup does not bind, and dies on the internal error that a held site's lookup binds its unit's whole key."
			}
		]
	})
