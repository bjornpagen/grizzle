/**
 * A choice stream: the one source of every draw a run makes, a deterministic sequence of 32-bit words from its seed
 * (SplitMix32 over a 32-bit state), so a run with the same seed draws the same workload, schema and data, and a
 * failing draw is replayed by its seed alone.
 */
export interface Choices {
	/** A whole number from 0 to `bound` - 1; `bound` at least 1. */
	readonly below: (bound: number) => number
	/** Whether a draw of probability `numerator` / `denominator` comes up. */
	readonly chance: (numerator: number, denominator: number) => boolean
	/** One element of a nonempty list. */
	readonly pick: <A>(items: readonly [A, ...ReadonlyArray<A>]) => A
}

/** The choice stream of `seed`. */
export const choices = (seed: number): Choices => {
	let state = seed >>> 0
	const next = (): number => {
		state = (state + 0x9e3779b9) >>> 0
		let z = state
		z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0
		z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0
		return (z ^ (z >>> 16)) >>> 0
	}
	const below = (bound: number): number => (bound <= 1 ? 0 : next() % bound)
	return {
		below,
		chance: (numerator, denominator) => below(denominator) < numerator,
		pick: (items) => items[below(items.length)] ?? items[0]
	}
}
