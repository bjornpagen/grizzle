/**
 * A declared swap of the fields of two families alike but for their names, drafted with no database: Member's ga and gb
 * the groups of two counted families over it, counted by Owner's na and nb, the second version the same schema with ga
 * swapped with gb and na with nb, every rename declared. A law column is named by its statement (core/identity.ts
 * lawColumn), so each column the second version plans under a family's statement is named as the first version named
 * the other family's: the column the target's family over ga holds is the one the first version's family over gb drew,
 * which the swap renamed ga. So each of Member's law columns that one family reads is renamed to the other's name, a
 * swap through aside names, and none is kept under its own name holding the other family's values
 * (deploy/diff/declared.ts lawColumnRenames). With nothing renamed, no law column is renamed.
 *
 * The oracle is a specification: the swapped draft renames each of Member's law columns to another of them, a
 * permutation with no fixed point, and the kept draft renames none.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	columnRenames,
	swapDraft,
	type SwapKind,
	swapKinds
} from "#test/unit/deploy/law-column-swaps.fixtures.ts"

/** A declared swap of two alike families' fields renames each family's law columns to the other's names; a draft that
 * renames nothing renames no law column. */
export const aDeclaredSwapOfTwoAlikeFamiliesFieldsRenamesEachFamilysLawColumnsToTheOthersNames =
	property.exhaust(
		finite((source) => source.draw(element(swapKinds))),
		{
			needs: {},
			situations: swapKinds satisfies ReadonlyArray<Reached<SwapKind>>,
			check: (_, c: Case<SwapKind>) => (kind) =>
				Effect.sync(() => {
					c.note(kind)
					const { statements, table, lawColumns } = swapDraft(kind)
					assert.ok(lawColumns.length >= 2, "each family plans a law column on Member")
					const renamed = columnRenames(statements, table)
					const lawRenames = Arr.filter([...renamed], ([from]) => lawColumns.includes(from))
					if (kind === "kept") {
						assert.deepEqual(lawRenames, [], "a draft that renames nothing renames no law column")
						return
					}
					assertThat(
						Arr.map(lawRenames, ([from]) => from),
						setOf(lawColumns),
						"every law column of Member is renamed"
					)
					for (const [from, to] of lawRenames) {
						assert.ok(
							from !== to && lawColumns.includes(to),
							`the law column ${from} is renamed to another family's law column, not ${to}`
						)
					}
				}),
			oracle: {
				kind: "specification",
				name: "a law column is named by its statement, so a swap of two alike families' fields swaps their law columns' names"
			},
			box: "two counted families alike but for their names over one member, their fields kept or swapped, every rename declared",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/deploy/diff/declared.ts",
					original:
						"\t\t\t\t\tconst was = restatedLawColumn(plan, laws, names, installation.laws)\n",
					replacement:
						"\t\t\t\t\tconst was = holds.has(column) ? column : restatedLawColumn(plan, laws, names, installation.laws)\n",
					why: "A target law column the previous snapshot holds under its own name is taken for that column before its restated identity is read: under a swap of two alike families' fields each family's drawn column is kept holding the other family's values, and the diff, finding the records equal, keeps it."
				}
			]
		}
	)
