/** What the property of kill-search.test.ts reads: its space, its planted verdict and the seat its searches run on. */

import { array, element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Data, Effect, String as Str } from "effect"
import { OracleSeat } from "#test/support/oracle/seat.ts"

/** How a planted witness ends: it passes, fails with a verdict, or dies (a harness failure, never a verdict). */
export type Ending = "passes" | "verdict" | "dies"

/** A kill population planted to end each witness as its value names: witness `i` ends as `endings[i]`. */
export interface Planted {
	readonly endings: ReadonlyArray<Ending>
}

/** What the planted search's result was. */
export type KillSituation = "survived" | "killed" | "failed"

/** Every planting of three witnesses' endings. */
export const plantedGen: Gen<Planted> = (source) => ({
	endings: array(element(["passes", "verdict", "dies"] as const), { min: 3, max: 3 })(source)
})

/** The planted verdict: witness `witness` failed with one. */
export class PlantedVerdict extends Data.TaggedError("PlantedVerdict")<{
	readonly witness: number
}> {}

/** A witness as the population prints it. */
export const showWitness = (witness: number): string => `witness ${witness}`

/** The witnesses a kill search's report names: the case it printed alone, when it names one. */
export const reportedWitnesses = (report: string): ReadonlyArray<number> =>
	Arr.filter([0, 1, 2], (witness) => Str.includes(showWitness(witness))(report))

/** A seat no planted witness reads: every read of it dies, so a search that read it would fail, never pass. */
export const unreadSeat = OracleSeat.of({
	database: "unread",
	schema: () => Effect.die("the planted kill population read its seat's schema"),
	reading: () => Effect.die("the planted kill population read its seat")
})
