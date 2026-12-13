/**
 * A world's installation is drafted and planned once for each seat it holds, however many cases of a worker realize it
 * (test/support/worlds/execute/index.ts Seat): a case takes a vacant seat of its installation, the name its last case
 * dropped every object of, with the draft and plan made for that name, or seats the installation anew when none is
 * vacant; and a vacant seat whose name still holds anything is retired, never taken again, its leftovers never
 * dropped by the taking.
 *
 * Each case runs the counting child (kernel/child-counts.ts) in the place the case lends it (substrate/shared.ts lend:
 * the case's own database, and a test pool's permits of its budget), from the checkout's directory (Checkout.dir), so a
 * kill reaches the child on disk: it realizes one or two installations, one or two worlds of each held at once, in two
 * turns, each a scope of its own, and, where the case says so, leaves a schema under each name a turn's worlds stood
 * under once its scope has closed. The box is exhausted: each number of installations and each number of worlds at
 * once, with the leftovers and without them (seats.fixtures.ts seatsCaseGen).
 *
 * Oracle: the counts, which are work, never time (V8's precise coverage, in a process that runs nothing but the work).
 * A seat costs one draft (install-migrate.ts generatedDrafting) and one plan (worldPlanOf), and an installation one
 * fresh install's catalog image (freshCatalog) and its draft: so the drafts are the seats and the installations, the
 * plans the seats, the images the installations, and the seats an installation's worlds at once, each turn's worlds
 * under distinct names, the second turn under the first's. Under the leftovers, the second turn seats anew under names
 * the first never stood under, and each name a leftover holds still holds it once both turns are done.
 *
 * Features: the installations, the worlds at once, and the leftovers.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { finite } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	type SeatsCase,
	type SeatsCounted,
	seatsCaseGen,
	seatsWork,
	turns
} from "#test/pg/world-model/seats.fixtures.ts"
import { countedInChild } from "#test/support/kernel/child-counts.ts"
import { testPoolMax } from "#test/support/substrate/connections.ts"
import { lend } from "#test/support/substrate/shared.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

type SeatsFeature = `${1 | 2} installations` | `${1 | 2} at once` | "leftovers" | "no leftovers"

/** The seats the case's worlds hold: an installation's worlds at once, seated again each turn under leftovers. */
const seatsOf = (c: SeatsCase): number => c.installs * c.atOnce * (c.leftover ? turns : 1)

/** Each installation is drafted and planned once per seat, however many turns realize it. */
export const aWorldIsDraftedAndPlannedOncePerSeatAndASeatWhoseNameHoldsALeftoverIsRetired =
	property.exhaust(finite(seatsCaseGen), {
		needs: { checkout: Checkout.dir, substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"1 installations",
			"2 installations",
			"1 at once",
			"2 at once",
			"leftovers",
			"no leftovers"
		] satisfies ReadonlyArray<SeatsFeature>,
		check:
			({ substrate }, k: Case<SeatsFeature>) =>
			(c) =>
				Effect.scoped(
					Effect.gen(function* () {
						const { substrate: s } = yield* substrate
						const lent = yield* lend(s, testPoolMax)
						const seen = yield* countedInChild<SeatsCounted>(seatsWork, c, lent)
						k.note(`${c.installs} installations`)
						k.note(`${c.atOnce} at once`)
						k.note(c.leftover ? "leftovers" : "no leftovers")
						const seats = seatsOf(c)
						assert.equal(seen.plans, seats, "one plan for each seat")
						assert.equal(seen.images, c.installs, "one fresh install's image for each installation")
						assert.equal(
							seen.drafts,
							seats + c.installs,
							"one draft for each seat and one for each installation's fresh install"
						)
						assert.equal(seen.turns.length, turns, "every turn ran")
						for (const names of seen.turns) {
							assert.equal(
								Arr.dedupe(names).length,
								c.installs * c.atOnce,
								"worlds held at once stand under distinct names"
							)
						}
						const [first = []] = seen.turns
						const used = Arr.dedupe(Arr.flatten(seen.turns))
						if (c.leftover) {
							assert.equal(
								used.length,
								seats,
								"every turn seats anew under names no turn before stood under"
							)
							assertThat(
								seen.held,
								setOf(used),
								"every leftover is still held once every turn is done: none is dropped by a taking"
							)
						} else {
							assertThat(used, setOf(first), "every turn stands under the first turn's names")
							assert.deepEqual(seen.held, [], "a turn's scope leaves nothing under its names")
						}
					})
				),
		oracle: {
			kind: "specification",
			name: "one draft and one plan for each seat, one image and its draft for each installation, and a seat whose name holds a leftover retired"
		},
		box: "two turns, of one installation's one world and two installations' two each without a leftover, and of one installation's two worlds and two installations' one each with a leftover under each name a turn stood under",
		kept: [],
		kills: [
			{
				file: "test/support/worlds/execute/index.ts",
				original:
					"\t\t\tEffect.sync(() => {\n\t\t\t\tvacantSeats.getOrInsertComputed(installSpec, () => []).push(seat)\n\t\t\t})\n",
				replacement: "\t\t\tEffect.void\n",
				why: "A seat never vacated: every case seats its installation anew, drafting and planning it again, and the drafts and plans grow with the turns."
			},
			{
				file: "test/support/worlds/execute/index.ts",
				original: "\t\tfor (let seat = vacant.pop(); seat !== undefined; seat = vacant.pop()) {\n",
				replacement: "\t\tfor (let seat = vacant.at(-1); seat !== undefined; seat = undefined) {\n",
				why: "A vacant seat handed on and kept vacant: the next world held at once finds its name holding the first's install and seats anew, so the plans pass the seats."
			},
			{
				file: "test/support/worlds/execute/index.ts",
				original:
					"\t\t\tif ((yield* substrate.heldBy(seat.name)).length === 0) {\n\t\t\t\treturn seat\n\t\t\t}\n",
				replacement: "\t\t\treturn seat\n",
				why: "No leftover guard: a vacant seat whose name holds a leftover is taken, and the install under its name meets the leftover instead of a name nothing holds."
			},
			{
				file: "test/support/substrate/substrate.ts",
				original: "\t\t\t\t...schema\n\t\t\t]\n",
				replacement: "\t\t\t]\n",
				why: "The name's own schema left out of what it holds: its drop leaves the schema behind, and the next case's install under the name meets it."
			}
		]
	})
