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
import { Array as Arr, Effect, Option } from "effect"
import { variantChanges } from "#compiler/plan/runtime.ts"
import { compiledServed } from "#test/support/compiled-served.ts"
import { ordering, server } from "#test/unit/write/borrow-input.fixtures.ts"

/** The column names of each array placeholder of every borrow statement of the served write. */
const borrowArrays = (): ReadonlyArray<ReadonlyArray<ReadonlyArray<string>>> =>
	Arr.flatMap(compiledServed(server).file.roles, (r) =>
		Arr.flatMap(r.members, (m) =>
			m.kind === "change"
				? Arr.flatMap(variantChanges(m.variants), (change) =>
						Arr.flatMap(change.program.statements, (statement) =>
							statement.step.kind === "borrow" && statement.kind === "whole"
								? [
										Arr.flatMap(statement.form.params, (slot) =>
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

/**
 * Each stratum's filled rows a borrow statement of `login`'s served writes binds, by its rows' identity: the column names
 * the borrow binds and those the write's other statements bind, the rows' whole sent layout.
 */
const filledColumns = (login: typeof server | typeof ordering) =>
	Arr.flatMap(compiledServed(login).file.roles, (r) =>
		Arr.flatMap(r.members, (m) =>
			m.kind === "change"
				? Arr.flatMap(variantChanges(m.variants), (change) => {
						const slots = Arr.flatMap(change.program.statements, (statement) =>
							statement.kind === "whole"
								? Arr.flatMap(statement.form.params, (slot) =>
										slot.kind === "nestedRows"
											? [
													{
														borrow: statement.step.kind === "borrow",
														rows: `${slot.stratum} ${slot.relation} ${slot.rows.kind === "fresh" ? slot.rows.family : "walked"}`,
														names: Arr.map(slot.columns, (c) => c.name)
													}
												]
											: []
									)
								: []
						)
						return Arr.map(
							Arr.filter(slots, (s) => s.borrow),
							(b) => ({
								borrowed: b.names,
								layout: Arr.findFirst(slots, (s) => !s.borrow && s.rows === b.rows).pipe(
									Option.map((s) => s.names),
									Option.getOrElse((): ReadonlyArray<string> => [])
								)
							})
						)
					})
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
				for (const login of [server, ordering]) {
					for (const { borrowed, layout } of filledColumns(login)) {
						assert.deepEqual(
							borrowed,
							Arr.take(layout, borrowed.length),
							"a borrow binds a stratum's filled rows as a prefix of their sent layout, which the binder reads by place"
						)
					}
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
