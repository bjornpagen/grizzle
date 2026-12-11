/**
 * Worlds schedules: a call through a query entry never meets a row outside its entry that a rival commits at its key
 * after its precheck (write/insert/protocol.ts `outsideArms`, write/stored.ts outsideOf). Every statement of a call runs
 * as the writer, who sees every row (physical/ddl/writer.ts), so the INSERT's own arbitration holds the met row to the
 * entry: a met row outside it refuses the call on the key's law, as the precheck refuses it serially.
 *
 * - **The repeat** (aRepeatOutsideTheEntryIsRefusedByTheKeysLaw): the rival is the owner's raw SQL session, the
 *   installation's migration identity, which takes no borrow: it deletes ann's membership and inserts her own claim,
 *   equal to her request at every field, between her precheck and her INSERT. No rival call can reach this case: the
 *   claim equals ann's request at every field it states (protocol.ts `repeats`), so it lies outside Mine only through
 *   Member, which Mine's filter reads; every call that changes Member at the group borrows the group's unit
 *   exclusively, which ann's call holds shared from before its first statement to its commit, and a negated read of a
 *   relation a role inserts outside every unit is refused at generate as `absence` (docs/errors-and-concurrency.md "A
 *   read" and its fault table), so a positive read of an insert-only relation only grows the entry. The argument is
 *   unverified: a Neon round on it came back empty five times (~/.cache/grizzle/research/f-a1/wit-r1 q1*, exhausted),
 *   and this witness, with its raw rival, is the coverage.
 * - **The met row** (aRacedRowOutsideTheEntryNeverReachesTheCaller): the rival is dan's call, whose claim at the key,
 *   `by` dan, lies outside ann's Mine, into Claim, declared race(Claim), whose arbitration meets a stored row whatever
 *   it holds and returns it among the call's met rows. No value of dan's claim may reach ann: her rows, read-backs,
 *   witness and every text of her error are judged with them hidden (drive/index.ts judged).
 *
 * Oracle: the worlds model, judging each call in the state the rival's commit leaves (the serial order the commits
 * fix), and the stored state after both.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { metRace, raceCaseGen, repeatRace } from "#test/schedules/worlds/outside-race.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

type RepeatFeature = "the repeat refused by the key's law" | "the repeat refused outside the world"

/** The owner's raw rival commits ann's exact claim outside her entry after her precheck: her call is refused. */
export const aRepeatOutsideTheEntryIsRefusedByTheKeysLaw = property.explore(raceCaseGen, {
	needs: { substrate: Substrate.fresh(baseSubstrate) },
	situations: ["the repeat refused by the key's law"] satisfies ReadonlyArray<
		Reached<RepeatFeature>
	>,
	check:
		({ substrate }, c: Case<RepeatFeature>) =>
		(rc) =>
			repeatRace(rc).pipe(
				Effect.map((observation) => {
					if (observation.kind === "invariant-rejected") {
						c.note("the repeat refused by the key's law")
					}
					if (observation.kind === "outside-world") {
						c.note("the repeat refused outside the world")
					}
				}),
				Effect.scoped,
				Effect.provideServiceEffect(
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				)
			),
	oracle: {
		kind: "second-implementation",
		name: "the worlds model judging ann's call in the state the owner's raw commit leaves, and the stored state after it"
	},
	budget: { floor: 2, steered: 4 },
	kept: [],
	kills: [
		{
			file: "packages/engine/src/write/stored.ts",
			original:
				"\treturn isNonEmpty(held) ? [not(and(mapNonEmpty(held, (c) => c.holds(value))))] : []\n",
			replacement: "\treturn []\n",
			why: "An insertion's arbitration judges no membership of the rows it meets (write/stored.ts outsideOf), so ann's claim the owner committed outside Mine at her key after her precheck is met as an exact repeat and her call commits unchanged, where serially it is refused."
		}
	]
})

/** dan's call commits a raced claim outside ann's entry after her precheck: nothing of it reaches her. */
export const aRacedRowOutsideTheEntryNeverReachesTheCaller = property.explore(raceCaseGen, {
	needs: { substrate: Substrate.fresh(baseSubstrate) },
	situations: ["the met row refused by the key's law"] satisfies ReadonlyArray<
		Reached<"the met row refused by the key's law">
	>,
	check:
		({ substrate }, c: Case<"the met row refused by the key's law">) =>
		(rc) =>
			metRace(rc).pipe(
				Effect.map(({ call }) => {
					if (call.kind === "invariant-rejected") {
						c.note("the met row refused by the key's law")
					}
				}),
				Effect.scoped,
				Effect.provideServiceEffect(
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				)
			),
	oracle: {
		kind: "second-implementation",
		name: "the worlds model judging dan's call first and ann's in the state his commit leaves, every value of his claim hidden from her, and the stored state after both"
	},
	budget: { floor: 2, steered: 4 },
	kept: [],
	kills: [
		{
			file: "packages/engine/src/write/stored.ts",
			original:
				"\treturn isNonEmpty(held) ? [not(and(mapNonEmpty(held, (c) => c.holds(value))))] : []\n",
			replacement: "\treturn []\n",
			why: "An insertion's arbitration judges no membership of the rows it meets (write/stored.ts outsideOf), so dan's raced claim outside ann's Mine, committed after her precheck, is met and returned to her, where serially her call is refused on the key's law."
		}
	]
})
