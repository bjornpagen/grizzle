/**
 * A read binding a generated field that shifts a field of its row binds that field (sql/bind.ts owedEqualities,
 * OwedColumn `source`): W's prior is n - 1, so the reverse probe of "Windows in turn", which reads the linked windows
 * whose prior is a removed window's n, reads them by n = prior + 1, W's key, where it read an index of its own over
 * prior. The restated read finds exactly the rows the read by prior did: a removal is refused exactly where a linked
 * window stored names the removed one; and a value of prior past int8's greatest less one, whose n = prior + 1 int8
 * holds no value of, is clamped, so its read raises nothing: the removal of the greatest natural is judged as any other.
 *
 * The box: the windows 0, 1, 2 and the natural's three greatest, each stored or not, linked where the one before it is
 * stored, and a stored one removed.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	runShift,
	type ShiftFeature,
	shiftGen
} from "#test/pg/write/owed-shift/owed-shift.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A removal is refused exactly where a linked window names it, its probe reading W by its key. */
export const aReadByAGeneratedShiftFindsTheRowsItsReadByTheShiftedKeyFinds = property.explore(
	shiftGen,
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"a removal refused for the linked window after it",
			"a removal accepted with no linked window after it",
			"a removal of the greatest natural, its prior + 1 past int8"
		] satisfies ReadonlyArray<Reached<ShiftFeature>>,
		budget: { floor: 4, steered: 16 },
		check:
			({ substrate }, c: Case<ShiftFeature>) =>
			(drawn) =>
				Effect.provideServiceEffect(
					runShift(drawn, (f) => c.note(f)),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "specification",
			name: "the containment over the stored windows: a removal refused exactly where a linked window's prior is the removed n"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"				{ kind: owed.clamp.kind, args: [value, lit.int(owed.clamp.bound, owed.type)] },\n",
				replacement: "				value,\n",
				why: "The owed n = prior + 1 unclamped: the removal of the greatest natural reads W at n = 9223372036854775807 + 1, which raises bigint out of range where the removal is lawful."
			},
			{
				file: "packages/engine/src/physical/access/catalog.ts",
				original: '			? { field: a, shift: fn === "sub" ? b.value.value : -b.value.value }\n',
				replacement: '			? { field: a, shift: fn === "sub" ? -b.value.value : b.value.value }\n',
				why: "The shift's sign turned: the probe reads W at n = prior - 1, two windows back, so a removal of a window a linked window names is accepted, the containment broken."
			}
		]
	}
)
