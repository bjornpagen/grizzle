/**
 * A match whose own variable only conditions over it and the rest of its region read is an EXISTS, those conditions
 * with it (lower/optimize/existence ownConditions). The rooms some booking holds where any booking's range overlaps a
 * window, the second booking bound at its range alone, read it once, uncorrelated. At main 3f4b1d38 the read joined the
 * two bookings as a product under DISTINCT, `CROSS JOIN booking r3 WHERE r3.during && r3.during`, and serving's GiST
 * kept case (X37), 20,000 bookings a side, ran 4 * 10^8 pairs in one backend for minutes, past its 60 s budget. That
 * overlap of the range with itself is refused since main's ruling of 2026-12-02 (query/build/self-comparison.ts
 * selfComparison), so the second booking's own overlap is with a window parameter, one every booking's range overlaps.
 * The rooms whose booking's range some booking's range intersects, `r.allen(b.during, ALLEN.intersects, a.during)`,
 * read it correlated on the first booking's range, the condition the semi-join's own, where a condition relating the
 * second booking to the first left it a join operand, the same product (RED-D2, serving's hang). The rooms where a
 * second booking's range intersects the window or the first booking's room is the chosen one are one semi-join whose
 * condition is that disjunction, which the lowering spells as an EXISTS for each disjunct, ∃o (A(o) ∨ B) as ∃o A(o) ∨
 * (B ∧ ∃o) (lower/conservative/semi-join/exists.ts existenceOf), where the disjunction as one condition of one EXISTS
 * read every second booking for each first booking B left unmet (serving's generated workload at rotating seed
 * 0xcab56f27, a backend for minutes): this read holds that bound, so a lowering that spells the one correlated
 * disjunction again fails it, not merely runs slowly.
 *
 * On PostgreSQL 19, over 400 to 1,000 bookings of 1 to 40 rooms, every table in each pg_class state (test/support/
 * advice.ts PgClassState), each read as a served Db of the full world runs it, under the advice it carries: the
 * window's bookings apart, each over [i, i + 1), and the intersecting ones apart but for the first, alone in a room of
 * its own over every other's range, so each booking intersects it (a room's bookings never overlap, the table's key an
 * exclusion constraint); the chosen room's lie as the intersecting ones', the window past every booking's range and the
 * chosen room the first booking's.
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
	runChosen,
	runIntersected,
	runOwnCondition,
	stockedGen,
	stockedSpace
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

/**
 * The rooms whose booking's range some booking's range intersects are read in rows linear in the bookings, the second
 * booking an EXISTS correlated on the first's range, which the first booking it reads meets.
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
 * @observed 2026-12-03
 * @environment cassowary, Ubuntu 26.04 on arm64 in AWS, 64 cores; PostgreSQL 19.0; Node 26.13.1; grizzle at 4a43a7ad
 *   with lane G-SERVING's RED-D2 change
 * @workload its kill applied alone and judged on the property's witnesses
 * @result its kill went red on the first case of its floor stream
 * @decision 1, the least a generative search draws; the steered phase reaches each pg_class state
 * @revalidate a change of its space, situations or kill, of its label, or of the runner's floor rule
 */
export const theRoomsWhoseBookingsRangeSomeBookingsRangeIntersectsAreReadInRowsLinearInTheBookings =
	property.explore(stockedGen, {
		needs: { stored: Substrate.rolledBack(ownConditionTemplate) },
		situations: Arr.map(
			pgClassStates,
			(s) => `with every table ${s}` as const
		) satisfies ReadonlyArray<OwnConditionFeature>,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.flatMap(stored, (clone) => runIntersected(clone, drawn, c)),
		oracle: {
			kind: "universal",
			name: "the host's rooms, and bound: the rows the plan's nodes touch over their loops at most the bookings stored for each node"
		},
		budget: { floor: 1, steered: 40 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/existence/index.ts",
				original: "\t\t\t} else {\n\t\t\t\tjoining.push(part)\n\t\t\t}\n",
				replacement: "\t\t\t} else {\n\t\t\t\treturn undefined\n\t\t\t}\n",
				why: "A condition relating an occurrence's own variable to the rest of its region refuses the rewrite, as before RED-D2: the second booking stays a join operand, a product of the bookings under DISTINCT, and the rows touched grow with their square."
			}
		]
	})

/**
 * The rooms where a second booking's range intersects the window or the first booking's room is the chosen one are read
 * in rows linear in the bookings, each disjunct of the semi-join's condition its own EXISTS: the window's over the
 * second booking, and the chosen room's beside an EXISTS of any second booking, neither reading a pair of the two
 * bookings.
 *
 * Its budget, its floor alone, the least a generative search draws; its steered phase is one case per pg_class state,
 * each aimed at a case drawn in that state (own-condition.fixtures.ts stockedSpace): its kills go red on any case, every
 * case's product being past the bound.
 *
 * @limitKind measured
 * @owner test/pg/lower-shapes/own-condition.test.ts, this property's search
 * @unit cases of the rotating stream; the floor stream runs a quarter of them, rounded up
 * @scope one search of this property in one run
 * @evidence `pnpm exec toolchain-test kills test/pg/lower-shapes/own-condition.test.ts`, each kill red on the first case
 *   of its floor stream
 * @observed 2026-12-04
 * @environment cassowary, Ubuntu 26.04 on arm64 in AWS, 64 cores; PostgreSQL 19.0; Node 26.13.1; grizzle at 27fe57c2
 *   with lane G-SERVING's RED-D2 change
 * @workload each kill applied alone and judged on the property's witnesses
 * @result each kill went red on the first case of its floor stream
 * @decision 1, the least a generative search draws
 * @revalidate a change of its space, aims or kills, of its label, or of the runner's floor rule
 */
export const theRoomsWhereASecondBookingIntersectsTheWindowOrTheFirstIsInTheChosenRoomAreReadInRowsLinearInTheBookings =
	property.explore(stockedSpace, {
		needs: { stored: Substrate.rolledBack(ownConditionTemplate) },
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.flatMap(stored, (clone) => runChosen(clone, drawn, c)),
		oracle: {
			kind: "universal",
			name: "the host's rooms, and bound: the rows the plan's nodes touch over their loops at most the bookings stored for each node"
		},
		budget: { floor: 1 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/conservative/semi-join/exists.ts",
				original: "const apart = all.filter((d) => !d.deps.nodes.includes(node.right.id))",
				replacement: "const apart = all.filter(() => false)",
				why: "The lowering spells the semi-join's disjunction as one condition of one EXISTS, as before RED-D2: the EXISTS over the second booking is correlated on the first booking's room, read in full for each first booking outside the chosen room, and the rows touched grow with the square of the bookings."
			},
			{
				file: "packages/engine/src/lower/conservative/semi-join/exists.ts",
				original:
					"and([or(mapNonEmpty(split.apart, (d) => lowerExpr(cx, d, outside))), exists(rest)])",
				replacement: "exists(rest)",
				why: "The disjunct apart from the second booking is dropped beside the EXISTS of the rest: that EXISTS meets every first booking some second booking exists beside, and the read answers every room, where the host answers the chosen one."
			},
			{
				file: "packages/engine/src/lower/conservative/semi-join/exists.ts",
				original: "? [or(mapNonEmpty(split.reading, (d) => lowerExpr(inside, d, scope)))]",
				replacement: "? []",
				why: "The disjunct over the second booking is dropped from its EXISTS: that EXISTS meets every first booking some second booking exists beside, and the read answers every room, where no second booking intersects the window and the host answers the chosen one."
			},
			{
				file: "packages/engine/src/lower/optimize/existence/index.ts",
				original: "\t\t\t} else {\n\t\t\t\tjoining.push(part)\n\t\t\t}\n",
				replacement: "\t\t\t} else {\n\t\t\t\treturn undefined\n\t\t\t}\n",
				why: "A condition relating an occurrence's own variable to the rest of its region refuses the rewrite, as before RED-D2: the second booking stays a join operand, a product of the bookings under DISTINCT, and the rows touched grow with their square."
			}
		]
	})
