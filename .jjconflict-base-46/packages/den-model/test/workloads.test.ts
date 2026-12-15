import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Option } from "effect"
import { INVARIANTS } from "#properties.ts"
import { decisionsGen, faultsGen, natureOf, platformGen } from "#scenarios.ts"
import { declares, observationsOf, holds } from "#search.ts"
import { simulate } from "#simulator.ts"
import { limitsGen, type Noticed, ownInvariants, worldGen } from "#workloads.fixtures.ts"
import { edullmOf } from "#workloads/edullm.ts"

/**
 * edullm's eight workloads as den programs, side by side on one model, under den's invariants: Timeback, AlphaTest, QTI,
 * Gold, the takedowns, the reports, enrollment and the seed keep every invariant and their own.
 */
export const edullmsWorkloadsPreserveEveryInvariant = property.explore(
	(source) => ({
		limits: source.draw(limitsGen),
		world: source.draw(worldGen),
		platform: source.draw(platformGen),
		faults: source.draw(faultsGen([])),
		decisions: source.draw(decisionsGen)
	}),
	{
		needs: {},
		situations: [
			"claimed",
			"reclaimed",
			"full",
			"behind",
			"stale",
			"held",
			"blocked",
			"timer",
			"read",
			"retired",
			"w1-moved",
			"w1-split",
			"w2-moved",
			"w2-kinds",
			"w3-moved",
			"w3-held",
			"w4-swapped",
			"w4-blocked",
			"w4-stopped",
			"w5-rearmed",
			"w5-hung-up",
			"w6-retried",
			"w6-delivered",
			"w7-reconciled",
			"w8-seeded"
		] satisfies ReadonlyArray<Reached<Noticed>>,
		check: (_, c: Case<Noticed>) => (scenario) =>
			Effect.gen(function* () {
				const { program, acts, horizon } = edullmOf(scenario.limits, scenario.world)
				if (!declares(program, scenario.platform.census)) {
					return
				}
				const run = simulate(
					{ program, acts, platform: scenario.platform, horizon },
					natureOf(scenario.decisions, scenario.faults)
				)
				c.noteAll(run.seen)
				yield* holds(INVARIANTS, observationsOf(run, program))
				const own = ownInvariants(run.trace, scenario.limits, scenario.world, run.end, (noticed) =>
					c.note(noticed)
				)
				if (Option.isSome(own)) {
					return yield* own.value
				}
			}),
		oracle: {
			kind: "specification",
			name: "den's invariants, and each workload's own: cursors move only over work that landed, no present child is hung up, every report is delivered"
		},
		budget: { floor: 125, steered: 300 },
		kept: [],
		kills: [
			{
				file: "packages/den-model/src/commands.ts",
				original: "startChildren(tx, rootGroup, at)",
				replacement: "{}",
				why: "Admitting a task group without its start children loses pending work. The workload must detect the lost effects."
			}
		]
	}
)
