/**
 * A field-equality deletion through a query entry deletes the rows of its target the entry holds at those values, never
 * every row of the target there (program/isolation/borrows.ts MemberTarget `rows`), so it takes no row a law needs
 * present with it: a deletion of a row a law needs absent is held by a co-deletion of the joined row it needs present
 * only where that co-deletion is of the joined relation itself (analysis/isolation/borrows.ts covered), and one through
 * an entry that filters the relation leaves rows there another call's view of the law reads.
 *
 * The box, den's seat level (law-exposure.test.ts) compiled as generate compiles it: Claim(root, step) and Ended(root,
 * step) open under unit Root(root), Hold(res, seat, root, step) under unit Seat(res); Laws above it states the key
 * (res, seat) over Live, each Hold joined to its Claim where no Ended is. One role writes Claim, Ended and Hold, and
 * a query entry First over Claim, its rows at step 0. Two members: `claim`, inserting Claims and Holds, and `retire`,
 * deleting Ended at root = :root and Claim at :root as drawn: nowhere, through Claim itself, or through First.
 *
 * Oracle (specification): `retire` is held exactly where it deletes Claim at :root through Claim itself: every Live row
 * its deletion of Ended could expose loses its Claim in the same write, which no other call writes there while it
 * holds Root. Through First the Claims at :root of any other step survive it, joined to a Hold whose Live row its
 * deletion of Ended exposes, beside another call's Live row at the same seat: the key's fault.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { compiledMembers } from "#test/support/change-login.ts"
import {
	ALONGSIDE,
	type Alongside,
	alongsideGen,
	loginOf
} from "#test/unit/program/isolation/entry-deletes.fixtures.ts"

/** A deletion through a filtered query entry takes only the rows the entry holds, never every row of its target there. */
export const aDeletionThroughAFilteredEntryTakesOnlyTheEntrysRowsWithIt = property.exhaust(
	finite(alongsideGen),
	{
		box: "den's seat level: Live = Hold ⋈ Claim where no Ended is, keyed (res, seat), Claim and Ended under Root(root), Hold under Seat(res); retire deleting Ended at :root and Claim at :root nowhere, through Claim, or through an entry of Claim at step 0",
		needs: {},
		situations: ALONGSIDE satisfies ReadonlyArray<Reached<Alongside>>,
		check: (_, k: Case<Alongside>) => (alongside: Alongside) =>
			Effect.sync(() => {
				k.note(alongside)
				const members = compiledMembers(loginOf(alongside))
				const retire = Arr.filter(members, (m) => m.member === "retire")
				assert.ok(retire.length > 0, "retire compiles a variant")
				for (const { entry } of retire) {
					const laws = Arr.flatMap(entry.compiled.locks.faults, (f) =>
						f.kind === "law" ? [`${f.relation} ${f.law}`] : [`${f.relation} ${f.kind}`]
					)
					assert.deepEqual(
						laws.length === 0,
						alongside === "Claim itself",
						`retire deleting ${alongside}: held (faults ${Arr.join(laws, "; ")})`
					)
				}
				assert.ok(
					Arr.some(members, (m) => m.member === "claim"),
					"claim compiles"
				)
			}),
		oracle: {
			kind: "specification",
			name: "retire is held exactly where its co-deletion of Claim at :root is of Claim itself, every Claim there"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/borrows.ts",
				original:
					'\t\t\t: { relation: writtenBy(write), deletion: write.kind === "whole" ? "whole" : "rows" }\n',
				replacement: '\t\t\t: { relation: writtenBy(write), deletion: "whole" }\n',
				why: "A deletion through First counted as every Claim at :root: retire's co-deletion covers the Live rows its deletion of Ended exposes, though the Claims at :root of every other step survive it."
			}
		]
	}
)
