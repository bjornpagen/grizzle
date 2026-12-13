/**
 * The live read's handoff, every interleaving (handoff.model.ts): transactions assigned, flushed and made visible as
 * separate moves; a slot made with its exported snapshot or found; leaders that decode, gate and hand over through the
 * real Hub, and may fail and be followed; watches that subscribe, read their snapshot, read their invalidated keys
 * again, and may be cancelled. With the real gate (placement), the fresh slot's barrier and the hub's TRUNCATE rule, no
 * interleaving leaves a watch at a catch-up boundary holding other rows than a clean read, or waiting on a leader that
 * ended; each negative control (no gate, the window ff1e89f1a widened xids in, no barrier, a TRUNCATE dropped) is
 * caught by some interleaving.
 *
 * Oracle: the model's clean read, the initial rows with every visible transaction applied in flush order.
 *
 * Features: the real handoff over a scenario, a negative control caught.
 */
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { type Config, explore, scenarios } from "#test/unit/run/handoff.model.ts"

type Feature = "the real handoff" | "a negative control caught"

/** The first xids the model's transactions take: far from the 32-bit wrap, and straddling it. */
const bases = [1_000n, (1n << 32n) - 1n] as const

const real = (scenario: (typeof scenarios)[number], base: bigint, failover: boolean): Config => ({
	scenario,
	base,
	gate: "placement",
	barrier: true,
	truncates: true,
	failover,
	cancel: !failover
})

interface Control {
	readonly name: string
	readonly configs: ReadonlyArray<Config>
}

/** Each control breaks one rule; some scenario must expose it. */
const controls: ReadonlyArray<Control> = [
	{
		name: "no gate: each transaction handed over as it is decoded",
		configs: Arr.map(scenarios, (s) => ({ ...real(s, 1_000n, false), gate: "none" }))
	},
	{
		name: "the gate widening a 32-bit xid to the 64-bit one at or below xmax (ff1e89f1a)",
		configs: Arr.map(scenarios, (s) => ({ ...real(s, 1_000n, false), gate: "belowXmax" }))
	},
	{
		name: "no barrier: watches start before the fresh slot's exported snapshot is shown",
		configs: Arr.map(scenarios, (s) => ({ ...real(s, 1_000n, false), barrier: false }))
	},
	{
		name: "a TRUNCATE dropped",
		configs: Arr.map(scenarios, (s) => ({ ...real(s, 1_000n, false), truncates: false }))
	}
]

type Subject =
	| { readonly tag: "Real"; readonly config: Config }
	| { readonly tag: "Control"; readonly control: Control }

const subjects = Arr.appendAll(
	Arr.flatMap(scenarios, (scenario) =>
		Arr.flatMap(bases, (base) =>
			Arr.map([false, true] as const, (failover): Subject => ({
				tag: "Real",
				config: real(scenario, base, failover)
			}))
		)
	),
	Arr.map(controls, (control): Subject => ({ tag: "Control", control }))
)

const subjectGen: Gen<Subject> = (source) => source.draw(element(subjects))

/** No interleaving breaks the handoff; each negative control is caught by one. */
export const noInterleavingLeavesAWatchApartFromACleanReadAndEachControlIsCaught = property.exhaust(
	finite(subjectGen),
	{
		needs: {},
		box: "the 4 scenarios at the 2 bases, with and without a leader's failure, and the 4 negative controls: 20 subjects",
		situations: ["the real handoff", "a negative control caught"] satisfies ReadonlyArray<
			Reached<Feature>
		>,
		check: (_, c: Case<Feature>) => (subject) =>
			Effect.sync(() => {
				if (subject.tag === "Real") {
					const explored = explore(subject.config)
					assert.equal(
						explored.violation.tag === "Found"
							? `${explored.violation.what} after ${explored.violation.path}`
							: "none",
						"none",
						`every interleaving of ${subject.config.scenario.name}`
					)
					assert.equal(explored.boundaries > 0, true, "some catch-up boundary was checked")
					c.note("the real handoff")
				} else {
					const caught = Arr.some(
						subject.control.configs,
						(config) => explore(config).violation.tag === "Found"
					)
					assert.equal(caught, true, `the control "${subject.control.name}" is caught`)
					c.note("a negative control caught")
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "the model's clean read of the visible transactions"
		},
		kept: [],
		kills: []
	}
)
