/**
 * A load apply's borrow (write/borrow/apply.ts applyBorrow): one call of the borrow function handing each unit the apply
 * borrows once, its own lock (write/borrow/lock.ts kindLockOf of its key prefix), exclusive where the apply writes it and
 * shared where it only reads it, in the installation's lock order, by rank, with the reserve its caller hands it; one
 * lock table entry borrowed for each unit.
 *
 * Box: installations of two to five units in a drawn order and drawn classes, an apply writing and reading drawn units
 * of them, a unit among both, and a reserve of 0 to 40.
 * Oracle: specification, the borrow function's arguments restated: each unit once, written exclusive over read shared,
 * ordered by rank, its id its class field alone.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { array, followed, int, map, shuffled } from "@bjornpagen/testing/gen"
import type { Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { type BorrowLock, classPrefix, type LockOrder } from "#compiler/core/certificate.ts"
import { lit, provedSelect, target, types } from "#compiler/sql/build.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { applyBorrow, borrowedUnits } from "#compiler/write/borrow/apply.ts"

const names = ["A", "B", "C", "D", "E"] as const

/** A case: the installation's units in rank order, each's class, and the units an apply writes and reads. */
interface ApplyCase {
	readonly ranked: ReadonlyArray<string>
	readonly classes: ReadonlyArray<string>
	readonly written: ReadonlyArray<string>
	readonly read: ReadonlyArray<string>
	readonly reserve: number
}

const applyCases: Gen<ApplyCase> = map(
	followed(int(2, 5), (n) =>
		followed(shuffled(names.slice(0, n), { min: n, max: n }), (ranked) =>
			followed(shuffled(ranked, { min: ranked.length, max: ranked.length }), () =>
				followed(
					array(
						map(int(0, ranked.length - 1), (at) => Arr.getUnsafe(ranked, at)),
						{ min: 1, max: 3 }
					),
					() =>
						followed(
							array(
								map(int(0, ranked.length - 1), (at) => Arr.getUnsafe(ranked, at)),
								{ min: 0, max: 3 }
							),
							() => int(0, 40)
						)
				)
			)
		)
	),
	([, [ranked, [classes, [written, [read, reserve]]]]]) => ({
		ranked,
		classes,
		written,
		read,
		reserve
	})
)

const unit = (name: string): BorrowLock => ({ kind: "unit", unit: name })

type ApplyFeature = "a unit written and read" | "a unit only read" | "a unit written twice"

/** The arguments the apply's call hands the borrow function, restated: each unit once, by rank, its mode, its id. */
const specified = (c: ApplyCase): { readonly ids: string; readonly modes: string } => {
	const taken = Arr.filter(c.ranked, (u) => c.written.includes(u) || c.read.includes(u))
	return {
		ids: Arr.join(
			Arr.map(taken, (u) => String(classPrefix(c.classes.indexOf(u)))),
			","
		),
		modes: Arr.join(
			Arr.map(taken, (u) => (c.written.includes(u) ? "t" : "f")),
			","
		)
	}
}

/** A load apply borrows each unit once, its own lock, written exclusive and read shared, by rank, with its reserve. */
export const aLoadApplyBorrowsEachUnitOnceItsOwnLockWrittenExclusiveReadSharedByRank =
	property.explore(applyCases, {
		needs: {},
		situations: [
			"a unit written and read",
			"a unit only read",
			"a unit written twice"
		] satisfies ReadonlyArray<Reached<ApplyFeature>>,
		check: (_, c: Case<ApplyFeature>) => (given) =>
			Effect.sync(() => {
				if (Arr.some(given.written, (u) => given.read.includes(u))) {
					c.note("a unit written and read")
				}
				if (Arr.some(given.read, (u) => !given.written.includes(u))) {
					c.note("a unit only read")
				}
				if (new Set(given.written).size < given.written.length) {
					c.note("a unit written twice")
				}
				const order: LockOrder = {
					ranked: Arr.map(given.ranked, unit),
					classes: Arr.map(given.classes, (u) => ({ kind: "live" as const, handle: `unit ${u}` }))
				}
				const borrow = applyBorrow(
					"gz",
					order,
					{ written: Arr.map(given.written, unit), read: Arr.map(given.read, unit) },
					lit.int(given.reserve, types.bigint)
				)
				const { ids, modes } = specified(given)
				const text = printStatement(provedSelect("oneRow", [target(borrow.call)], [], []))
				assert.ok(
					Str.includes(`'{${ids}}'`)(text) && Str.includes(`'{${modes}}'`)(text),
					`the apply hands the borrow function '{${ids}}' and '{${modes}}': ${text}`
				)
				assert.ok(Str.includes(`${given.reserve}`)(text), `its reserve ${given.reserve}: ${text}`)
				assert.equal(
					borrowedUnits({ written: Arr.map(given.written, unit), read: Arr.map(given.read, unit) }),
					Arr.filter(given.ranked, (u) => given.written.includes(u) || given.read.includes(u)).length,
					"it borrows one lock for each unit"
				)
			}),
		oracle: {
			kind: "specification",
			name: "the borrow function's arguments restated: each unit once, written exclusive over read shared, by rank, its id its class field alone"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/borrow/apply.ts",
				original:
					"a.rank !== b.rank ? (a.rank < b.rank ? -1 : 1) : a.id < b.id ? -1 : a.id > b.id ? 1 : 0",
				replacement: "a.id < b.id ? -1 : a.id > b.id ? 1 : 0",
				why: "The apply takes its units by id, not by rank: its locks leave the installation's one order, and an apply and a call that take two units in opposite orders deadlock."
			},
			{
				file: "packages/engine/src/write/borrow/apply.ts",
				original: ".filter((lock) => !written.has(lockName(lock)))",
				replacement: ".filter(() => true)",
				why: "A unit the apply writes and reads is handed shared after exclusive, the read's mode replacing the write's: the apply holds it shared, and a call writes it beside the apply."
			}
		]
	})
