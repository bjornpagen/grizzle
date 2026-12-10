import { assert } from "@bjornpagen/testing/assert"
/**
 * A change member's count of one call as it ran is its variant's that the call's Db runs (adapter/served/planned.ts
 * realizedLogin), and it counts every query PostgreSQL runs behind the call's statements, a context source's claims
 * reader's among them: a ChangeSet writing into a query entry over a claimed context compiles a variant for a Db whose
 * claims hold a fact of it and one for a Db whose claims hold none (program/workload/change.ts Variants), and a call
 * runs the one its Db's claims select (adapter/db/handles.ts variantOf). A call that succeeds on a Db holding the desk
 * makes exactly its count's entries, total and at every user and level, a session's first call and a later one; one on
 * a Db holding none reads Desk at no row, so PostgreSQL never evaluates the claims document's InitPlan, a decision of
 * the data the count makes at its greatest (engine program/planned.ts realizedQueries), and makes at most its count's.
 *
 * The box: the desk notes (test/support/programs/desk-notes.ts), measured on a Db whose token names a desk and on one
 * whose token names none, each call on a brand-new backend, then again on the same session, each after
 * pg_stat_statements_reset of its database (planned-queries.fixtures.ts measuredWorld).
 *
 * Oracle: PostgreSQL's pg_stat_statements, track all and track_planning on, every entry of the case's database a call
 * made, by its user and its level. Kill: the statement walk (sql/transform.ts) passing over a context source's claims
 * reader, so the reach of a statement reading Desk misses the reader's queries, which the installation's owner runs.
 *
 * Features: a Db holding the desk, a Db holding no desk.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { boolean, finite } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Number as Num } from "effect"
import { measuredWorld } from "#test/pg/plan-bounds/planned-queries.fixtures.ts"
import {
	type VariantFeature,
	variantWorld
} from "#test/pg/plan-bounds/realized-variant.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

export const aChangeMembersCountAsItRanIsTheVariantItsDbRuns = property.exhaust(finite(boolean), {
	box: "the one login, on a Db whose token names a desk and on one whose token names none",
	needs: { substrate: Substrate.fresh(baseSubstrate) },
	situations: ["a Db holding the desk", "a Db holding no desk"] satisfies ReadonlyArray<
		Reached<VariantFeature>
	>,
	check:
		({ substrate }, c: Case<VariantFeature>) =>
		(holding) =>
			Effect.gen(function* () {
				const calls = yield* measuredWorld(variantWorld(holding), c.note)
				for (const call of calls) {
					for (const [made, which] of [
						[call.first, "a session's first call"],
						[call.warm, "a warm call"]
					] as const) {
						assert.equal(made.outcome, "succeeds", `${call.program}, ${which}, succeeds`)
						const texts = Arr.join(made.texts, "; ")
						const realized = made.realized
						assert.ok(realized.kind === "counted", `${call.program} is counted as it ran`)
						/** A Db holding no desk reads Desk at no row, so its claims are never read: counted at its greatest. */
						const holds = (made: number, counted: number) =>
							holding ? made === counted : made <= counted
						for (const user of ["login", "role", "owner"] as const) {
							for (const level of ["top", "nested"] as const) {
								const at = made.entries.get(`${user} ${level}`) ?? 0
								assert.ok(
									holds(at, realized.entries.by[user][level]),
									`${call.program}, ${which}, made ${String(at)} entries as the ${user} at the ${level} level where its count as it ran is ${String(realized.entries.by[user][level])}: ${texts}`
								)
							}
						}
						const total = Num.sumAll(made.entries.values())
						assert.ok(
							holds(total, realized.entries.queries),
							`${call.program}, ${which}, made ${String(total)} entries where its count as it ran is ${String(realized.entries.queries)}: ${texts}`
						)
					}
				}
			}).pipe(
				Effect.scoped,
				Effect.provideServiceEffect(
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				)
			),
	oracle: {
		kind: "postgresql",
		name: "pg_stat_statements, track all and track_planning on, every entry of the case's database one call on a brand-new backend made after its reset, by user and level"
	},
	show: Formatter.format,
	kept: [
		{
			token: ReplayToken(
				"test/pg/plan-bounds/realized-variant.test.ts#aChangeMembersCountAsItRanIsTheVariantItsDbRuns:-:1"
			),
			reason:
				"a change member's first call made 5 entries as the owner at the nested level where its count as it ran was 7: the walk counted the snapshot guard's queries, which the entry runs only to refuse (deploy/ledger/ledger.ts plannedEntry; main bf35958b)",
			since: "2026-12-11"
		}
	],
	kills: [
		{
			file: "packages/engine/src/sql/transform.ts",
			original: "\t\t\t\tconst reader = this.#functionRef(claims.reader)\n",
			replacement: "\t\t\t\tconst reader = claims.reader\n",
			why: "The walk of a statement passes over a context source's claims reader: a call reading Desk on a Db holding the desk runs the reader's queries as the installation's owner, which its count as it ran, read off the statements' reach, misses."
		}
	]
})
