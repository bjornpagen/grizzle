/**
 * The borrow rules over a put that moves a family's member to another owner, the one way to append to a stored sequence
 * (docs/schema.md, "Writing a family"), compiled for READ COMMITTED as generate compiles it: a sequence's member or a
 * counted family's, its owner and itself each in a unit of its own, or both in one unit over the key field they share;
 * and a reader of a sequence member's slot. The second property puts a member of two counted families of one owner,
 * whose unit then sits at two places of the member, each family's group, under the same oracle.
 *
 * The put locks the moved member's unit at its input key first, so its stored row's owner, read under that lock, is
 * a held lookup's row (core/certificate.ts KeySite `held`): every mover of the row holds that lock, so the old owner
 * stays the row's while the call holds it, and the call borrows the old owner's unit there (FoundKey). The members after
 * the moved one, read at the old owner's group, are rows of that group, which every write of a member writes its owner
 * at, under the owner's unit borrowed exclusively (analysis/isolation/borrows.ts ownerHeldKey): the call deletes and
 * writes them again under the owner's unit, changing only the columns the family alone writes (FamilyGroup `kept`, the
 * owner's data, a sequence's drawn slot among them), and takes their own unit at none of their keys, which it learns
 * under the owner's unit, itself learned under the member's (lockOrder's cycle). So every read of the owner's data
 * borrows the owner's unit shared at its rows' group, whatever unit it holds of the member: a reader of a member's slot
 * at its key borrows the owner at the group the member's row holds, read under the member's unit. Under one unit the
 * old owner's key is learned under the very unit it keys, an order no call keeps: refused.
 *
 * Oracle: apart, no fault; the member's unit exclusive at the moved member's input key alone, the owner's exclusive at
 * the old owner its stored row holds and at the new owner its input names, the two in an order with no cycle; the
 * reader of the slot, the member's unit exclusive at its parameter and the owner's shared at its row's group. Under one
 * unit, the faults faultsOf names.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	acyclic,
	byInput,
	type Case,
	caseGen,
	faultsOf,
	faultText,
	isOldOwner,
	isSlotsOwner,
	MEMBER,
	OWNER,
	proofsOf,
	twiceGen
} from "#test/unit/program/isolation/family-moves.fixtures.ts"

/** The oracle, over one case: its proofs' faults (faultsOf) and, apart, the borrows the oracle names. */
const borrowsChecked = (c: Case) =>
	Effect.sync(() => {
		const proofs = proofsOf(c)
		assert.ok(proofs.length > 0, "the put's flight sends a statement")
		for (const proof of proofs) {
			assertThat(Arr.map(proof.faults, faultText), multisetOf(faultsOf(c)), "the put's faults")
			if (c.units === "one unit") {
				continue
			}
			const locks = Arr.map(proof.borrows, (b) =>
				b.lock.kind === "unit" ? `${b.lock.unit} ${b.mode}` : b.lock.kind
			)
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
				if (b.lock.unit === MEMBER) {
					assert.ok(
						Arr.every(b.keys, byInput),
						"the member's unit is borrowed at the call's own key alone, at no shifted member's"
					)
				} else if (reads) {
					assert.ok(
						Arr.some(b.keys, isSlotsOwner),
						"a reader of the slot borrows the owner at its row's group"
					)
				} else {
					assert.ok(Arr.some(b.keys, isOldOwner), "the owner's unit is borrowed at the old owner")
					assert.ok(Arr.some(b.keys, byInput), "the owner's unit is borrowed at the new owner")
				}
			}
			assert.ok(acyclic(proof), "the put's borrows are taken in an order with no cycle")
		}
	})

/** The oracle both properties check (borrowsChecked). */
const oracle = {
	kind: "specification",
	name: "apart, no fault, the member's unit at the moved member's input key alone, the owner's at the old owner its stored row holds under the member's lock and at the new owner, in an order with no cycle; a reader of the slot, the owner shared at its row's group; under one unit, the old owner's and the shifted members' reads and writes refused"
} as const

/** A put moving a family's member borrows its old owner at the owner its stored row holds and no shifted member's unit, and a
 * reader of the owner's data borrows the owner. */
export const aPutMovingAFamilysMemberBorrowsItsOldOwnerAtTheOwnerItsStoredRowHoldsAndNoShiftedMembersUnit =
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
				why: "No read of the owner's data borrows the owner: a reader holding the member's own unit at its key reads its slot across a shift, which writes it under the owner's unit alone, so the slot changes under it."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					'\t\t\t\t\t? [{ lock: site.under, site: { kind: "bound", fields: siteUnder(site, owner) } }]\n',
				replacement:
					'\t\t\t\t\t? [\n\t\t\t\t\t\t\t{ lock: site.under, site: { kind: "bound", fields: siteUnder(site, owner) } },\n\t\t\t\t\t\t\t{ lock: keyed.lock, site }\n\t\t\t\t\t\t]\n',
				why: "The shift takes the member's unit too, at the keys it learns under the owner's unit, itself learned under the member's: the member's unit is borrowed at the shifted members' keys, held under the owner's, the cycle the owner's unit alone avoids."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\t\theld.length === found.length\n",
				replacement: "\t\t\t\theld.length < 0\n",
				why: "The learned owner keys no shifted member: the members after the moved one, read at the old owner its stored row holds under the member's lock, are written at no key of the member's unit, which the call cannot take at keys it learns under the owner's unit (a cycle with the member's lock), so the put is refused at its family write, as on main (append-cost's sequence, KEY-RESIDUAL's putMember)."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: '\t\t\treturn by?.kind === "column" || by?.kind === "union" ? [by] : []\n',
				replacement: '\t\t\treturn by?.kind === "column" ? [by] : []\n',
				why: "A UNION's column of stored rows' fields binds no read: the old owner's update, at the owners the edit's ends hold (a UNION of the group's arms), reads Owner at no key, a fault of the owner's unit."
			},
			{
				file: "packages/engine/src/write/family/removals.ts",
				original: "\t\tif (isKeyColumn(member.relation, k)) {\n\t\t\treturn stored\n\t\t}\n",
				replacement: "",
				why: "A shifted member's key column is the COALESCE of the put's row at that key and the stored one, a value its own row computes, which binds no read: its delete and its write again key no unit, faults of the member's unit."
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

/** A put moving a member of two counted families of one owner borrows as a put moving one family's member does, each old
 * owner at the group its stored row holds. */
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
				original:
					'\t\t\t\tconst owner = site.kind === "held" ? heldPlace(site, ofLock) : undefined',
				replacement: '\t\t\t\tconst owner = site.kind === "held" ? ofLock[0] : undefined',
				why: "A lookup held under an owner's lock is matched to the first owner place of that lock, though two families of one owner share it, each at its own group of the member: the move of a member of two counted families of one owner, apart, matches the members its second family's group holds to the first family's group, whose key their lookup does not bind, and dies on the internal error that a held site's lookup binds its unit's whole key."
			}
		]
	})
