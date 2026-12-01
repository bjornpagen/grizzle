import { ok } from "#test/support/schedules/match.ts"
import type { Expectation, Schedule, ScheduleOutcome, Step } from "#test/support/schedules/types.ts"

/**
 * Constructors for schedules and steps. Every argument is required: what a step expects is stated at each step, and
 * every session step must complete without waiting on a lock another session of the schedule holds.
 *
 *   schedule("a direct writer's refused insert", [
 *   	sql("w", insert, refused),
 *   	rollback("w")
 *   ])
 */
export const schedule = <D extends string>(
	name: string,
	steps: ReadonlyArray<Step<D>>
): Schedule<D> => ({ name, steps })

export const sql = <D extends string>(
	session: D,
	text: string,
	expect: Expectation<ScheduleOutcome>
): Step<D> => ({ _tag: "Perform", session, action: { _tag: "Sql", sql: text }, expect })

export const rollback = <D extends string>(session: D): Step<D> => ({
	_tag: "Perform",
	session,
	action: { _tag: "Rollback" },
	expect: ok()
})
