/**
 * A borrow statement binds of each input it keys by only the fields its keys read, the unit key's projection
 * (write/borrow/plan.ts keyReader): a member slot's, a relation parameter's and a stratum's host-filled rows' arrays
 * alike, never another column, which travels once, in the statements that write it. Lane HOST-FORM-MEM measured qti-pie
 * Timeback's metadata write sending every string's seq, depth, path, value and 32-byte digest to the borrow, 2.36 MB of
 * an 8.4 MB flight per 2,000 items, to lock their 2,000 identifiers.
 *
 * The box, exhausted: that write's shape (borrow-input.fixtures.ts), unit Item "bulk" by identifier, its edits a
 * relation parameter, its metadata and strings the call's facts, the strings a counted family the host fills.
 *
 * Property: every array placeholder of each borrow statement of the served write is of a column named `identifier`,
 * Item's key field, one placeholder an input. Oracle: specification, a lock's id is a function of its unit's key alone.
 * Kill: the borrow reading each input over its whole heading.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import type { ServedSlot, WriteParamSlot } from "#compiler/lower/conservative/types.ts"
import { variantChanges } from "#compiler/plan/runtime.ts"
import type { ServedPartedForm } from "#compiler/runtime/write/flight.ts"
import { compiledServed } from "#test/support/compiled-served.ts"
import { server } from "#test/unit/write/borrow-input.fixtures.ts"

/** Every placeholder of a statement's form, its units' in order. */
const formParams = (form: ServedPartedForm): ReadonlyArray<ServedSlot<WriteParamSlot>> =>
	Arr.flatMap(form.units, (unit) => unit.params)

/** The column names of each array placeholder of every borrow statement of the served write. */
const borrowArrays = (): ReadonlyArray<ReadonlyArray<ReadonlyArray<string>>> =>
	Arr.flatMap(compiledServed(server).file.roles, (r) =>
		Arr.flatMap(r.members, (m) =>
			m.kind === "change"
				? Arr.flatMap(variantChanges(m.variants), (change) =>
						Arr.flatMap(change.program.statements, (statement) =>
							statement.step.kind === "borrow" && statement.kind === "whole"
								? [
										Arr.flatMap(formParams(statement.form), (slot) =>
											slot.kind === "member" ||
											slot.kind === "nestedRows" ||
											slot.kind === "relation"
												? [Arr.map(slot.columns, (c) => c.name)]
												: []
										)
									]
								: []
						)
					)
				: []
		)
	)

/** A borrow statement binds of each input only the unit key's fields its keys read. */
export const aBorrowStatementBindsOfEachInputOnlyTheUnitKeyFieldsItsKeysRead = property.exhaust(
	finite((): "the metadata write" => "the metadata write"),
	{
		needs: {},
		situations: ["a borrow statement"] satisfies ReadonlyArray<"a borrow statement">,
		check: (_, k: Case<"a borrow statement">) => () =>
			Effect.sync(() => {
				const borrows = borrowArrays()
				assert.ok(borrows.length > 0, "the write borrows Item")
				k.note("a borrow statement")
				for (const columns of borrows) {
					assert.ok(columns.length > 0, "the borrow binds its inputs' keys")
					assert.deepEqual(
						Arr.dedupe(columns.flat()),
						["identifier"],
						"each array the borrow binds is of Item's key field alone"
					)
				}
			}),
		box: "qti-pie Timeback's metadata write: unit Item bulk by identifier, edits, metadata and family strings",
		oracle: {
			kind: "specification",
			name: "a lock's id is a function of its unit's key alone, so the borrow needs no other column"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/borrow/plan.ts",
				original: "\t\t\t\t\theading.filter((c) => fields.has(c.name)),\n",
				replacement: "\t\t\t\t\theading,\n",
				why: "The borrow reads each input over its whole heading: every string's seq, depth, path, value and digest travel to the borrow, 2.36 MB of an 8.4 MB flight per 2,000 items, to lock their identifiers."
			}
		]
	}
)
