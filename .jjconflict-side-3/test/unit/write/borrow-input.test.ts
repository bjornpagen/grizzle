/**
 * A borrow statement reads of each input it keys by only the fields its keys read, the unit key's projection
 * (write/borrow/plan.ts keyReader): of a member slot's, a relation parameter's and a stratum's host-filled rows' stages
 * alike, never another column. Lane HOST-FORM-MEM measured qti-pie
 * Timeback's metadata write sending every string's seq, depth, path, value and 32-byte digest to the borrow, 2.36 MB of
 * an 8.4 MB flight per 2,000 items, to lock their 2,000 identifiers.
 *
 * The box, exhausted: that write's shape (borrow-input.fixtures.ts), unit Item "bulk" by identifier, its edits a
 * relation parameter, its metadata and strings the call's facts, the strings a counted family the host fills.
 *
 * Property: every stage column each borrow statement of the served write reads for its keys holds `identifier`, Item's
 * key field; the admission the borrow carries as the flight's first statement reads its relation parameter whole, and is
 * none of its keys' reads. Oracle: specification, a lock's id is a function of its unit's key alone.
 * Kill: the borrow reading each input over its whole heading.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Array as Arr, Effect, String as Str } from "effect"
import type { ServedSlot, StageFill } from "#compiler/lower/conservative/types.ts"
import { variantChanges } from "#compiler/plan/runtime.ts"
import { compiledServed } from "#test/support/compiled-served.ts"
import { server } from "#test/unit/write/borrow-input.fixtures.ts"

/** A staged read's column of its stage, `"<scan>"."c<n>"` (sql/print.ts printStaged). */
const stageColumnRead = regex('"[^"]+"\\."c(\\d+)"', "g")

/** The field a column of a stage holds: its fill's column at its part (ServedStage `fills`, one column a fill). */
const fieldOf = (fill: ServedSlot<StageFill>): string =>
	fill.part.kind === "column"
		? (fill.columns[fill.part.index]?.name ?? "a column past its fill's")
		: "a count"

/**
 * The fields of each input every borrow statement of the served write reads, by the stage columns its input holes read
 * (runtime/write/parted.ts CutText `input`), each the field of the stage's fill at that column.
 */
const borrowReads = (): ReadonlyArray<ReadonlyArray<string>> =>
	Arr.flatMap(compiledServed(server).file.roles, (r) =>
		Arr.flatMap(r.members, (m) =>
			m.kind === "change"
				? Arr.flatMap(variantChanges(m.variants), (change) =>
						Arr.flatMap(change.program.statements, (statement) =>
							statement.step.kind === "borrow" && statement.kind === "whole"
								? Arr.flatMap(statement.form.units, (unit) =>
										Arr.flatMap(
											[unit.ctes, ...(unit.kind === "always" ? unit.arms : [unit.arm])],
											(cut) =>
												Arr.flatMap(cut.holes, (hole) => {
													if (hole.kind !== "input") {
														return []
													}
													const stage = Arr.findFirst(
														change.program.stages,
														(one) => one.stage === hole.stage
													)
													if (stage._tag === "None") {
														return [["a stage the write does not hold"]]
													}
													const fills = stage.value.fills
													const read = Arr.map(
														Arr.fromIterable(Str.matchAll(stageColumnRead)(hole.staged)),
														(m) => {
															const fill = fills[Number(m[1]) - 1]
															return fill === undefined
																? "a column past the stage's"
																: fieldOf(fill)
														}
													)
													/** The admission of a relation parameter (write/program/admission.ts), which reads every field
													 * of it in the statement a call sends first, the borrow here: no read of the borrow's keys. */
													const admission =
														Arr.every(fills, (fill) => fill.kind === "relation") &&
														Arr.dedupe(read).length === fills.length
													return admission ? [] : [read]
												})
										)
									)
								: []
						)
					)
				: []
		)
	)

/** A borrow statement binds of each input only the unit key's fields its keys read. */
export const aBorrowStatementReadsOfEachInputOnlyTheUnitKeyFieldsItsKeysRead = property.exhaust(
	finite((): "the metadata write" => "the metadata write"),
	{
		needs: {},
		situations: ["a borrow statement"] satisfies ReadonlyArray<"a borrow statement">,
		check: (_, k: Case<"a borrow statement">) => () =>
			Effect.sync(() => {
				const borrows = borrowReads()
				assert.ok(borrows.length > 0, "the write borrows Item")
				k.note("a borrow statement")
				for (const fields of borrows) {
					assert.ok(fields.length > 0, "the borrow reads its inputs' keys")
					assert.deepEqual(
						Arr.dedupe(fields),
						["identifier"],
						"each input the borrow reads, it reads of Item's key field alone"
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
