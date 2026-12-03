/**
 * A match whose own variable only its own condition reads is read once, an uncorrelated EXISTS
 * (lower/optimize/existence ownConditions): the rooms some booking holds where any booking's range overlaps a window,
 * the second booking bound at its range alone. At main 3f4b1d38 the read joined the two bookings as a product under
 * DISTINCT, `CROSS JOIN booking r3 WHERE r3.during && r3.during`, and serving's GiST kept case (X37), 20,000 bookings
 * a side, ran 4 * 10^8 pairs in one backend for minutes, past its 60 s budget. That overlap of the range with itself
 * is refused since main's ruling of 2026-12-02 (query/build/self-comparison.ts selfComparison), so the second booking's
 * own overlap is with a window parameter, one every booking's range overlaps.
 *
 * On PostgreSQL 19, over 400 to 1,000 bookings of 1 to 40 rooms, every table in each pg_class state (test/support/
 * advice.ts PgClassState), the read as a served Db of the full world runs it, under the advice it carries.
 *
 * Oracle: the host's rooms, and a bound: the rows the plan's nodes touch over their loops, those they return and those
 * their filters remove, at most the bookings stored for each node, where the product touched the square of them; and
 * the plan laws over the read's flight (test/support/advice.ts servedRun).
 *
 * Features: every table in each pg_class state.
 */
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	type OwnConditionFeature,
	ownConditionTemplate,
	runOwnCondition,
	stockedGen
} from "#test/pg/lower-shapes/own-condition.fixtures.ts"
import { pgClassStates } from "#test/support/advice.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * The rooms where a booking's range overlaps the window are read in rows linear in the bookings, the second booking an
 * EXISTS read once.
 *
 * Its budget, the least a generative search draws: its kill goes red on any case, every case's product being past the
 * bound.
 *
 * @limitKind measured
 * @owner test/pg/lower-shapes/own-condition.test.ts, this property's search
 * @unit cases of the rotating stream; the floor stream runs a quarter of them, rounded up
 * @scope one search of this property in one run; the steered phase's cases, its cap, run only while a required
 *   situation is pending
 * @evidence `pnpm exec toolchain-test kills test/pg/lower-shapes/own-condition.test.ts`, its kill red on the first case
 *   of its floor stream
 * @observed 2026-12-01
 * @environment cassowary, Ubuntu 26.04 on arm64 in AWS, 64 cores; PostgreSQL 19.0; Node 26.13.1; grizzle at 3f4b1d38
 *   with lane EXISTS-R02's change
 * @workload its kill applied alone and judged on the property's witnesses
 * @result its kill went red on the first case of its floor stream
 * @decision 1, the least a generative search draws; the steered phase reaches each pg_class state
 * @revalidate a change of its space, situations or kill, of its label, or of the runner's floor rule
 */
export const theRoomsWhereABookingsRangeOverlapsTheWindowAreReadInRowsLinearInTheBookings =
	property.explore(stockedGen, {
		needs: { stored: Substrate.rolledBack(ownConditionTemplate) },
		situations: Arr.map(
			pgClassStates,
			(s) => `with every table ${s}` as const
		) satisfies ReadonlyArray<OwnConditionFeature>,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.flatMap(stored, (clone) => runOwnCondition(clone, drawn, c)),
		oracle: {
			kind: "universal",
			name: "the host's rooms, and bound: the rows the plan's nodes touch over their loops at most the bookings stored for each node"
		},
		budget: { floor: 1, steered: 40 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/existence/index.ts",
				original:
					"(binders.get(c) ?? 0) > (classes.has(c) ? 1 : 0) || own.some((v) => v.id === b.var.id)",
				replacement: "(binders.get(c) ?? 0) > (classes.has(c) ? 1 : 0)",
				why: "A variable only its occurrence binds is never existence, as at main 3f4b1d38: the second booking stays a join operand, a product of the bookings under DISTINCT, and the rows touched grow with their square."
			}
		]
	})
