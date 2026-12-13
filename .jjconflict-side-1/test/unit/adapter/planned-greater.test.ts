/**
 * A change member's bound is the greater of its variants' (adapter/served/planned.ts greater): of two bounds, at each
 * form and outcome, its total and each user's and level's count are each the most of the two, so it bounds a call of
 * either variant at every user and level its test reads (test/pg/plan-bounds/planned-queries.test.ts), and no count of
 * it is past both. Two variants' counts cross where one makes more entries in all and the other more at one user and
 * level: a variant writing more statements, the other a table whose triggers its owner runs. Its row probes are the
 * more of the two (PlannedQueries `probes`).
 *
 * Oracle: specification, each count the most of the two at that count. Kills: the greater taken whole by its total, a
 * variant's every count chosen by its total alone; the first variant's row probes taken for both.
 *
 * Features: two bounds whose counts cross at a user and level; two bounds, either one's every count the most.
 */
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { boolean, type Gen, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { greater } from "#adapter/served/planned.ts"
import type { PlannedEntries, PlannedQueries } from "#compiler/plan/migration.ts"

type Feature = "two bounds whose counts cross" | "two bounds, one the most at every count"

/** The users and levels a bound counts by (PlannedEntries `by`). */
const users = ["login", "role", "owner"] as const
const levels = ["top", "nested"] as const

/** A drawn count of one call's entries, its total their sum. */
const entriesGen: Gen<PlannedEntries> = (source) => {
	const count = () => source.draw(int(0, 6))
	const by = {
		login: { top: count(), nested: count() },
		role: { top: count(), nested: count() },
		owner: { top: count(), nested: count() }
	}
	return {
		queries: Arr.reduce(users, 0, (sum, u) => sum + by[u].top + by[u].nested),
		by
	}
}

/** A bound of a variant, each form's and outcome's count. */
type Bounded = Extract<PlannedQueries, { readonly kind: "bounded" }>

/** A bound whose each form's and outcome's count is one `count` makes, its row probes `probes`. */
const boundOf = (count: () => PlannedEntries, probes: number): Bounded => ({
	kind: "bounded",
	first: { succeeds: count(), refused: count() },
	warm: { succeeds: count(), refused: count() },
	probes
})

/** `entries` with each count lowered by a drawn amount, its total their sum: `entries` is the most at its every count. */
const belowGen =
	(entries: PlannedEntries): Gen<PlannedEntries> =>
	(source) => {
		const lower = (n: number) => n - source.draw(int(0, n))
		const by = {
			login: { top: lower(entries.by.login.top), nested: lower(entries.by.login.nested) },
			role: { top: lower(entries.by.role.top), nested: lower(entries.by.role.nested) },
			owner: { top: lower(entries.by.owner.top), nested: lower(entries.by.owner.nested) }
		}
		return { queries: Arr.reduce(users, 0, (sum, u) => sum + by[u].top + by[u].nested), by }
	}

/** Two variants' bounds: drawn apart, or the second's every count below the first's at its form and outcome. */
const boundsGen: Gen<{ readonly a: Bounded; readonly b: Bounded }> = (source) => {
	const a = boundOf(() => entriesGen(source), source.draw(int(0, 6)))
	const below = (e: PlannedEntries) => source.draw(belowGen(e))
	const b: Bounded = source.draw(boolean)
		? boundOf(() => entriesGen(source), source.draw(int(0, 6)))
		: {
				kind: "bounded",
				first: { succeeds: below(a.first.succeeds), refused: below(a.first.refused) },
				warm: { succeeds: below(a.warm.succeeds), refused: below(a.warm.refused) },
				probes: a.probes - source.draw(int(0, a.probes))
			}
	return { a, b }
}

export const theGreaterOfTwoBoundsIsTheMostOfTheTwoAtItsTotalAndAtEachUserAndLevel =
	property.explore(boundsGen, {
		needs: {},
		situations: [
			"two bounds whose counts cross",
			"two bounds, one the most at every count"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check:
			(_, c: Case<Feature>) =>
			({ a, b }) =>
				Effect.sync(() => {
					const most = greater(a, b)
					assert.ok(most.kind === "bounded", "two bounds' greater is a bound")
					assert.equal(most.probes, Math.max(a.probes, b.probes), "the more row probes of either")
					let crossed = false
					for (const form of ["first", "warm"] as const) {
						for (const outcome of ["succeeds", "refused"] as const) {
							const [x, y, m] = [a[form][outcome], b[form][outcome], most[form][outcome]]
							assert.equal(
								m.queries,
								Math.max(x.queries, y.queries),
								`${form} ${outcome}: the most entries of either`
							)
							for (const user of users) {
								for (const level of levels) {
									assert.equal(
										m.by[user][level],
										Math.max(x.by[user][level], y.by[user][level]),
										`${form} ${outcome}: the most entries as the ${user} at the ${level} level`
									)
									const over = x.queries >= y.queries ? y : x
									const under = x.queries >= y.queries ? x : y
									crossed ||= over.by[user][level] > under.by[user][level]
								}
							}
						}
					}
					c.note(
						crossed ? "two bounds whose counts cross" : "two bounds, one the most at every count"
					)
				}),
		oracle: {
			kind: "specification",
			name: "each count of the greater the most of the two bounds' at that count"
		},
		show: Formatter.format,
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/served/planned.ts",
				original: "const most = (a: PlannedEntries, b: PlannedEntries): PlannedEntries => {\n",
				replacement:
					"const most = (a: PlannedEntries, b: PlannedEntries): PlannedEntries => {\n\treturn a.queries >= b.queries ? a : b\n",
				why: "A variant's bound taken whole by its total, as greater took it: where the other variant makes more entries at one user and level, the greater's count there is below it, no bound of a call of that variant."
			},
			{
				file: "packages/grizzle/src/adapter/served/planned.ts",
				original: "\t\tprobes: Math.max(a.probes, b.probes)\n",
				replacement: "\t\tprobes: a.probes\n",
				why: "The first variant's row probes taken for both: where the other variant's writes fire a foreign key's check the first's do not, the greater counts fewer probes than a call of it makes."
			}
		]
	})
