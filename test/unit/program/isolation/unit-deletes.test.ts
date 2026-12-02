/**
 * A deletion of an open relation's rows is a write of its unit's rows, admitted under READ COMMITTED only where the call
 * holds the unit exclusively at the key its rows sit at (analysis/isolation/borrows.ts memberBorrows): a deletion that
 * binds the unit's key, at the call's parameter or at each row the call states, borrows the unit exclusively there and
 * faults nowhere; one that names its rows at no key of the unit, every row or the rows at a field outside its key, holds
 * no lock that keeps another call's write of those rows out, and faults `key`, naming the unit's fields it leaves
 * unbound, so generate refuses it (BorrowRefused). grizzle's own CLI tier stated its reset as a deletion of every item
 * (packages/cli-generator/test/grizzle/world.ts `clear`), which generate refused once writes ran READ COMMITTED; it now
 * deletes the item at the call's id.
 *
 * The box: Item(id, n) keyed (id), open in its unit Item keyed by id, written by one role whose one member deletes
 * Item as the case says, compiled as generate compiles it.
 *
 * Oracle: the borrow rules restated: a deletion binding the key borrows unit Item exclusively and faults nowhere; every
 * other faults `key` at its first statement (0), Item, its field id unbound, and borrows nothing.
 *
 * Features: each deletion.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { compiledMembers } from "#test/support/change-login.ts"
import {
	bindsTheKey,
	DELETIONS,
	type Deletion,
	deletionGen,
	deletionLoginOf
} from "#test/unit/program/isolation/unit-deletes.fixtures.ts"

/** A deletion of a unit's rows borrows the unit exclusively at the key it binds, and faults at the key it leaves unbound. */
export const aDeletionOfAUnitsRowsBorrowsItAtTheKeyItBindsAndFaultsWhereItBindsNone =
	property.exhaust(finite(deletionGen), {
		box: "Item(id, n) keyed (id), open in unit Item at id, deleted by one member at every row, a field outside the key, the key, or the rows the call states",
		needs: {},
		situations: DELETIONS satisfies ReadonlyArray<Reached<Deletion>>,
		check: (_, c: Case<Deletion>) => (deletion: Deletion) =>
			Effect.sync(() => {
				c.note(deletion)
				const entries = Arr.map(
					compiledMembers(deletionLoginOf(deletion)),
					({ entry }) => entry.compiled.locks
				)
				assert.ok(entries.length > 0, "the member compiles a variant")
				for (const locks of entries) {
					assert.deepEqual(
						Arr.map(locks.faults, (f) =>
							f.kind === "key"
								? `${f.statement} ${f.relation} key ${f.unit} ${Arr.join(f.missing, ",")}`
								: `${f.statement} ${f.relation} ${f.kind}`
						),
						bindsTheKey(deletion) ? [] : ["0 Item key Item id"],
						`${deletion}: the member's faults`
					)
					assert.deepEqual(
						Arr.dedupe(
							Arr.map(locks.borrows, (b) =>
								b.lock.kind === "unit" ? `${b.lock.unit} ${b.mode}` : b.lock.kind
							)
						),
						bindsTheKey(deletion) ? ["Item exclusive"] : [],
						`${deletion}: the member's borrows`
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "a deletion binding unit Item's key borrows it exclusively and faults nowhere; any other faults key at Item, id unbound"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\t\t\tconst place = at.units.get(w.relation) ?? ownerPlaces(at, w.relation)[0]\n",
				replacement:
					'\t\t\tconst place = w.op === "delete" ? undefined : (at.units.get(w.relation) ?? ownerPlaces(at, w.relation)[0])\n',
				why: "A deletion is judged outside its relation's unit: Item's rows deleted at the unit's key borrow no lock of it and fault as a change outside every unit, and grizzle's own CLI tier's deletion of every item (world.ts `clear`, refused at main d13cb2ca) faults beside its key fault as a delete of no unit; the property fails."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\tfaults.getOrInsert(canonicalTextOf(f), f)\n",
				replacement: "\t\tfaults.getOrInsert(JSON.stringify(f), f)\n",
				why: "A member's faults are kept once by their JSON text, as distinctFaults kept them before: the deletion's key fault at Item, stated once by its write and once by its read in another key order, is listed twice."
			}
		]
	})
