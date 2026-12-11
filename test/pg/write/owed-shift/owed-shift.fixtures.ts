/** What the property of owed-shift.test.ts reads: its schema, its space and each case's run. */

import { assert, nonEmpty } from "@bjornpagen/testing/assert"
import { boolean, element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect } from "effect"
import {
	attemptLabel,
	installWrites,
	observedChange,
	openFull
} from "#bench/write/support/writes.ts"
import { int8Max } from "#compiler/core/integers.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Num, Type } from "#compiler/public/compute.ts"
import { bool, generated, int8, natural } from "#compiler/public/fields.ts"
import { contained, mutable, on, relation, schema, select, unit } from "#compiler/public/schema.ts"

/**
 * A window of a sitting `s`, `n` its number, keyed by both, `prior` generated as n - 1; a linked window names the
 * window before it, so W at (s, prior) is a window of the sitting (ISEE-PARTS, "Windows in turn"). Its reverse probe,
 * at a removed window's n, reads the linked windows whose prior is it, by n = prior + 1 (sql/bind.ts OwedColumn
 * `source`), W's key.
 */
const W = relation.generated("W", { linked: bool, n: natural, s: int8 }, ["s", "n"], (r) => ({
	prior: generated(int8, Type.cast(Num.sub(Type.base(r.n), 1n), int8))
}))

const build = (name: string) =>
	schema(
		name,
		[W],
		[
			unit("U", { s: int8 }, "keyed"),
			mutable(W),
			contained(
				on(
					select(W, (w) => w.linked),
					"s",
					"prior"
				),
				on(W, "s", "n")
			)
		]
	)

type Schema = ReturnType<typeof build>

/** The numbers a window may hold: the first three, and the three greatest a natural holds, where n + 1 is past int8. */
const numbers = [0n, 1n, 2n, int8Max - 2n, int8Max - 1n, int8Max] as const

/** A case: the windows stored, each a number and whether it is linked, and the number of the one removed. */
interface ShiftCase {
	readonly stored: ReadonlyArray<{ readonly n: bigint; readonly linked: boolean }>
	readonly removed: bigint
}

/** Each number stored or not, a stored one linked where the window before it is stored too, and a stored one removed. */
export const shiftGen: Gen<ShiftCase> = (source) => {
	const present = Arr.filter(numbers, () => source.draw(boolean))
	const chosen = nonEmpty(present.length > 0 ? present : [numbers[0]], "a window is stored")
	const stored = Arr.map(chosen, (n) => ({
		n,
		linked: Arr.contains(chosen, n - 1n) && source.draw(boolean)
	}))
	return { stored, removed: source.draw(element(chosen)) }
}

export type ShiftFeature =
	| "a removal refused for the linked window after it"
	| "a removal accepted with no linked window after it"
	| "a removal of the greatest natural, its prior + 1 past int8"

/**
 * One case on a fresh installation: its windows inserted, then the one removed; refused exactly where a linked window
 * stored names it as its prior, n = removed + 1, and accepted otherwise: the reverse probe's read by W's key finds the
 * rows its read by prior did, the removal of the greatest natural, whose prior + 1 no int8 holds, raising nothing.
 */
export const runShift = (c: ShiftCase, noteReached: (f: ShiftFeature) => void) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fx = yield* installWrites(build("OwedShift"), "owedshift", {
				programs: {},
				writes: { W: "write" },
				logins: () => []
			})
			const S: Schema = build(fx.installed.declared)
			const db = yield* openFull(fx, S)
			const insert = yield* observedChange(
				db,
				ChangeSet.empty(S).insert(
					W,
					Arr.map(c.stored, (w) => ({ s: 1n, n: w.n, linked: w.linked }))
				),
				attemptLabel,
				{ kind: "none" }
			)
			const inserted = yield* insert.apply({})
			assert.equal(inserted.value._tag, "accepted", "the windows are stored")
			const remove = yield* observedChange(
				db,
				ChangeSet.empty(S).delete(
					W,
					Arr.map(
						Arr.filter(c.stored, (w) => w.n === c.removed),
						(w) => ({ s: 1n, n: w.n, linked: w.linked })
					)
				),
				attemptLabel,
				{ kind: "none" }
			)
			const removed = yield* remove.apply({})
			const named = Arr.some(c.stored, (w) => w.linked && w.n === c.removed + 1n)
			assert.equal(
				removed.value._tag,
				named ? "InvariantRejected" : "accepted",
				`the removal of window ${c.removed} beside ${Arr.join(
					Arr.map(c.stored, (w) => `${w.n}${w.linked ? " linked" : ""}`),
					", "
				)}`
			)
			noteReached(
				named
					? "a removal refused for the linked window after it"
					: "a removal accepted with no linked window after it"
			)
			if (c.removed === int8Max) {
				noteReached("a removal of the greatest natural, its prior + 1 past int8")
			}
		})
	)
