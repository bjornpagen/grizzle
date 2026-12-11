/**
 * What arm-laws.test.ts reads: metis's SittingLimit in its smallest shape, its space and each case's run. A test's
 * timing is a variant, untimed or timed by its seconds, stored on the test's own fact; a sitting names its test; the
 * derived SittingLimit reads a timed test's seconds through its arm (Limit.arm) at the sitting; and two
 * laws over it are judged by the probes of laws that are not unit-local, as the relations they read are neither all
 * immutable nor all of one unit: every budget past a second is its sitting's limit (a containment of a selected side), no limit passes an hour (a
 * check), and an untimed sitting holds no budget (a check over UntimedBudget, which negates the timed arm).
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4, int8, variant } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	check,
	closed,
	contained,
	derived,
	on,
	relation,
	schema,
	select,
	unit
} from "#compiler/public/schema.ts"
import type { Law } from "#compiler/types/changeset/changeset.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { writeAnswerOf, writeOnce } from "#test/support/calls.ts"
import { installGenerated } from "#test/support/install-migrate.ts"
import { refusedLaws } from "#test/support/refused.ts"
import { member, withServedDb } from "#test/support/served-db.ts"
import { fullWorld } from "#test/support/worlds.ts"

/** A test's timing: untimed, or timed by its seconds. */
const LimitKind = closed.unordered("LimitKind", ["untimed", "timed"])
const Limit = variant("Limit", LimitKind, { untimed: {}, timed: { seconds: int8 } })

/** A test and its timing, pantry's content. */
const Timing = relation("Timing", { test: int4, limit: Limit }, ["test"])

/** A learner's sitting of a test, which names a test pantry holds, in the learner's unit. */
const Sitting = relation("Sitting", { child: int4, test: int4 }, ["child"])

/** A sitting's first budget, in seconds, in the learner's unit. */
const Budget = relation("Budget", { child: int4, seconds: int8 }, ["child"])

/** An hour's seconds, the longest limit the check admits. */
const hour = 3_600n

const levelsOf = (name: string) => {
	const Base = schema(
		name,
		[LimitKind, Limit, Timing, Sitting, Budget],
		[unit("Learner", { child: int4 }, "keyed"), contained(on(Sitting, "test"), on(Timing, "test"))]
	)
	/** Each timed sitting's limit: its test's timed arm's seconds. */
	const SittingLimit = derived(
		"SittingLimit",
		query(Base).rule((r) => {
			const { child, test } = v(Sitting, "sitting")
			const { limit } = v(Timing, "timing")
			const timed = Limit.arm(limit, "timed")
			const { seconds } = v(timed, "timed")
			return r
				.match(Sitting, { child, test })
				.match(Timing, { test, limit })
				.match(timed, { seconds })
				.find({ child, seconds })
		})
	)
	/** Each budget of a sitting whose test is not timed: one that negates the timed arm of its test's timing. */
	const UntimedBudget = derived(
		"UntimedBudget",
		query(Base).rule((r) => {
			const { child, seconds } = v(Budget, "budget")
			const { test } = v(Sitting, "sitting")
			const { limit } = v(Timing, "timing")
			return r
				.match(Budget, { child, seconds })
				.match(Sitting, { child, test })
				.match(Timing, { test, limit })
				.where(r.not(Limit.arm(limit, "timed"), {}))
				.find({ child, seconds })
		})
	)
	return schema.extend(
		[Base],
		`${name}_1`,
		[SittingLimit, UntimedBudget],
		[
			contained(
				on(
					select(Budget, (b) => Logic.gt(b.seconds, 1n)),
					"child",
					"seconds"
				),
				on(SittingLimit, "child", "seconds")
			),
			check("Hour", SittingLimit, (l) => Logic.le(l.seconds, hour)),
			check("Untimed", UntimedBudget, (u) => Logic.le(u.seconds, 0n))
		]
	)
}

/** The sitting's test's timing: untimed, timed within the hour, or timed past it. */
const timings = ["untimed", "half a minute", "two hours"] as const

/** The budget written beside the sitting: none, its limit, or another. */
const budgets = ["none", "its limit", "another"] as const

export type ArmLawFeature =
	| "a lawful write accepted"
	| "refused by the containment"
	| "refused by the check"
	| "refused by the check over a negated arm"
	| "an untimed sitting"
	| "a timed sitting"

interface ArmLaw {
	readonly timing: (typeof timings)[number]
	readonly budget: (typeof budgets)[number]
}

export const armLawGen: Gen<ArmLaw> = (source) => ({
	timing: source.draw(element(timings)),
	budget: source.draw(element(budgets))
})

/** The seconds a timing holds, none for an untimed test. */
const secondsOf = (timing: ArmLaw["timing"]): bigint | undefined => {
	switch (timing) {
		case "untimed":
			return undefined
		case "half a minute":
			return 30n
		case "two hours":
			return 7_200n
	}
}

/**
 * The laws a case's write breaks, as their texts: the containment where a budget past a second is written that is not
 * the sitting's limit (an untimed sitting's budget is a second, which it selects none of, or two), the check Hour where the limit passes the hour, and the check Untimed where an
 * untimed sitting holds a budget, every budget here being positive. A refusal at COMMIT names the one law
 * the judge's object that refused it discharges (BrokenLaws `every`), one of these where the write breaks both.
 */
const brokenOf = (c: ArmLaw): ReadonlyArray<string> => {
	const limit = secondsOf(c.timing)
	return [
		...(c.budget === "another" ? ["contained Budget"] : []),
		...(limit !== undefined && limit > hour ? ["check Hour"] : []),
		...(limit === undefined && c.budget !== "none" ? ["check Untimed"] : [])
	]
}

const lawText = (law: Law): string =>
	law.kind === "contained"
		? `contained ${law.from.relation}`
		: law.kind === "check"
			? `check ${law.name}`
			: Formatter.format(law)

/**
 * One case on a fresh clone: the two levels installed with one login whose ChangeSet inserts a test's timing, its
 * sitting and the sitting's budget in one call. Oracle: the laws over the call's facts, a lawful call accepted and an
 * unlawful one refused by a law it breaks.
 */
export const runArmLaw = (c: ArmLaw, cs: Case<ArmLawFeature>) =>
	Effect.gen(function* () {
		const world = (name: string) => fullWorld(levelsOf(name), {}, [])
		const { installed: done } = yield* installGenerated(
			(name) => ({ schema: levelsOf(name), logins: [world(name).server] }),
			{ ambient: ordinarySession, label: "arm_laws" }
		)
		const levels = levelsOf(done.schema)
		const write = ChangeSet.empty(levels).insert(Timing, []).insert(Sitting, []).insert(Budget, [])
		const seconds = secondsOf(c.timing)
		cs.note(seconds === undefined ? "an untimed sitting" : "a timed sitting")
		const limit = seconds ?? 1n
		yield* withServedDb(done, world(done.schema).server.roles.app, {}, ({ serve }) =>
			Effect.gen(function* () {
				const served = yield* serve({ write })
				const call = writeOnce(member(served, "write"))
				const outcome = yield* writeAnswerOf(
					call({
						params: {},
						facts: {
							insert: {
								Timing: [
									{
										test: 1,
										limit: seconds === undefined ? { tag: "untimed" } : { tag: "timed", seconds }
									}
								],
								Sitting: [{ child: 7, test: 1 }],
								Budget:
									c.budget === "none"
										? []
										: [{ child: 7, seconds: c.budget === "its limit" ? limit : limit + 1n }]
							}
						}
					})
				)
				const where = `a ${c.timing} sitting with ${c.budget} budget`
				const broken = brokenOf(c)
				if (broken.length === 0) {
					assert.equal(
						outcome._tag,
						"accepted",
						`${where} is accepted: ${Formatter.format(outcome)}`
					)
					cs.note("a lawful write accepted")
					return
				}
				assert.ok("refused" in outcome, `${where} is refused: ${Formatter.format(outcome)}`)
				const refused = Arr.map(refusedLaws(outcome.refused), lawText)
				assert.deepEqual(
					Arr.filter(refused, (law) => !broken.includes(law)),
					[],
					`${where} is refused by a law it breaks, the one the judge's object discharges at COMMIT: ${Arr.join(refused, ", ")} of ${Arr.join(broken, ", ")}`
				)
				for (const law of refused) {
					cs.note(
						law === "check Hour"
							? "refused by the check"
							: law === "check Untimed"
								? "refused by the check over a negated arm"
								: "refused by the containment"
					)
				}
			})
		)
	})
