/**
 * A fresh case's run draws as a random search draws, each draw spread as its generator asks and independent of the
 * others (test/support/worlds/drive/suite.ts runDecisionsGen, decidedDraw): the decisions a case's space draws for its
 * run are seeds, each of the run's draws a random search's on its run's stream at its position (suite.ts seedWords), so
 * a weighted option is taken as often as its weight, a magnitude over a wide range leans toward its ends, and no draw
 * follows another. The situations a worlds suite requires rest on that spread:
 * an education reality draws its enrollments and assignments by weighted draws. At 373337da a run's decision was a
 * whole number read as its draw's value, wrapped into the draw's range, so a fresh run's every draw was spread evenly
 * over its range, a weighted option one value of it, and educationSuites/laws and staffSuites/teacher reached none of
 * the school's writes; a suite's witnesses are fixed by its identity, so whether an even spread still reaches a
 * situation there is a matter of which witnesses they are, and this property is the spread's own witness.
 *
 * The box, exhausted: a weighted draw, a leaning one (source.ts Spread) and two weighted draws in turn, each made by
 * the decisions of each of SAMPLES fresh runs of one draw, sampled from one floor seed as a random search samples its
 * cases (source.ts sample).
 *
 * Oracle: the law of a random search's draws, each check failing a random search's draws at most once in MISSED: the
 * heavier of two options, of weight HEAVY to the other's one, is taken a number of times within the central bounds of
 * Binomial(SAMPLES, HEAVY / (HEAVY + 1)) (binomialBounds), each tail at most MISSED / 2; a magnitude over one word's
 * values reaches both its least and its greatest, each with the chance random.ts biased gives it (endChance), which
 * SAMPLES draws miss at most MISSED / 2 of the time; and two weighted draws in turn both take the heavier option a
 * number of times within the central bounds of Binomial(SAMPLES, (HEAVY / (HEAVY + 1))^2), the chance of two
 * independent draws, each tail at most MISSED / 2.
 *
 * Features: each law.
 */

import { assert } from "@bjornpagen/testing/assert"
import { constant, element, finite, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { floorSeed } from "@bjornpagen/testing/random"
import { sample } from "@bjornpagen/testing/source"
import { Array as Arr, Effect, Number as Num } from "effect"
import { decidedDraw, runDecisionsGen } from "#test/support/worlds/drive/suite.ts"

/**
 * A law of a random search's draws that a run's decisions keep: a spread it draws a decision by (source.ts Spread),
 * weighted or leaning, which an even reading of a run's decisions loses, or the independence of its draws, which a
 * seed's words lose when they are its run's alone and not its position's.
 */
type Law = "weighted" | "leaning" | "independent"

/** The laws, in the order the box exhausts them. */
const LAWS = ["weighted", "leaning", "independent"] as const satisfies ReadonlyArray<Law>

/** The chance, stated, that a random search's draws fail one check of the property: one in a million. */
const MISSED = 1e-6

/** The weight of the heavier of the weighted draw's two options, the lighter's one. */
const HEAVY = 7

/** How many values a word of the testing library's random streams takes: the widest range one decision draws (gen.ts int). */
const WORD_VALUES = 2 ** 32

/**
 * The chance a random search's leaning decision over `range` values, more than 256, draws its least value, and alike
 * its greatest (random.ts biased): one draw in eight leans, to either end alike, at a distance drawn uniformly below
 * 2^e, e drawn uniformly from 0 to log2(range), so at the end itself with the chance 2^-e; every other draw is uniform
 * over the range.
 */
const endChance = (range: number): number => {
	const exponents = Math.floor(Math.log2(range)) + 1
	let atEnd = 0
	for (let e = 0; e < exponents; e += 1) {
		atEnd += 2 ** -e / exponents
	}
	const leans = 1 / 8
	return (leans / 2) * atEnd + (1 - leans) / range
}

/**
 * How many fresh runs each check draws: the fewest whose draws a random search misses one end of a word's range in
 * (endChance) at most MISSED / 2 of the time, so it misses either at most MISSED.
 */
const SAMPLES = Math.ceil(Math.log(MISSED / 2) / Math.log(1 - endChance(WORD_VALUES)))

/**
 * The central bounds of Binomial(`n`, `p`) that each tail past them holds at most `tail` of: the least count the
 * chance of fewer is at most `tail` of, and the greatest the chance of more is. Each count's mass is computed from the
 * last's in logarithms, so no power of `p` underflows.
 */
const binomialBounds = (n: number, p: number, tail: number): readonly [number, number] => {
	const masses: Array<number> = []
	let logMass = n * Math.log1p(-p)
	for (let k = 0; k <= n; k += 1) {
		masses.push(Math.exp(logMass))
		logMass += Math.log((n - k) / (k + 1)) + Math.log(p) - Math.log1p(-p)
	}
	const least = (ordered: ReadonlyArray<number>): number => {
		let held = 0
		for (const [k, mass] of ordered.entries()) {
			held += mass
			if (held > tail) {
				return k
			}
		}
		return ordered.length - 1
	}
	return [least(masses), n - least(Arr.reverse(masses))]
}

/** The weighted draw: the heavier option (`true`) of weight HEAVY, the lighter (`false`) of one. */
const heavierGen = weighted([
	[1, constant(false)],
	[HEAVY, constant(true)]
])

/** The leaning draw: a whole number over one word's values. */
const wordGen = int(0, WORD_VALUES - 1)

/** Two weighted draws in turn (heavierGen), the second at the decision after the first's: whether both took the heavier option. */
const bothHeavierGen: Gen<boolean> = (source) => {
	const first = heavierGen(source)
	const second = heavierGen(source)
	return first && second
}

/**
 * A fresh run's draws are spread as their generators ask, each independent of the others: a weighted option as often
 * as its weight, a magnitude to its ends, two draws' heavier options together as often as two independent draws'.
 */
export const aFreshRunsDrawsAreSpreadAsTheirGeneratorsAsk = property.exhaust(
	finite((source): Law => source.draw(element(LAWS))),
	{
		box: "a weighted draw, a leaning one and two weighted draws in turn, each made by the decisions of SAMPLES fresh runs of one draw",
		needs: {},
		situations: LAWS,
		check: (_, c: Case<Law>) => (law) =>
			Effect.sync(() => {
				c.note(law)
				const runs = sample(runDecisionsGen(1), floorSeed(`a fresh run's ${law} draws`), SAMPLES)
				switch (law) {
					case "weighted": {
						const heavier = Arr.filter(runs, (run) => decidedDraw(run)(heavierGen)).length
						const [least, most] = binomialBounds(SAMPLES, HEAVY / (HEAVY + 1), MISSED / 2)
						assert.ok(
							Num.between(heavier, { minimum: least, maximum: most }),
							`the heavier option is taken ${heavier} times of ${SAMPLES}, where a random search takes it ${least} to ${most} times but once in ${1 / MISSED}`
						)
						return
					}
					case "leaning": {
						const drawn = new Set(Arr.map(runs, (run) => decidedDraw(run)(wordGen)))
						assert.ok(
							drawn.has(0) && drawn.has(WORD_VALUES - 1),
							`a word's least and greatest are both drawn in ${SAMPLES} runs, as a random search draws them but once in ${1 / MISSED}`
						)
						return
					}
					case "independent": {
						const both = Arr.filter(runs, (run) => decidedDraw(run)(bothHeavierGen)).length
						const [least, most] = binomialBounds(SAMPLES, (HEAVY / (HEAVY + 1)) ** 2, MISSED / 2)
						assert.ok(
							Num.between(both, { minimum: least, maximum: most }),
							`two draws in turn both take the heavier option ${both} times of ${SAMPLES}, where a random search's independent draws do ${least} to ${most} times but once in ${1 / MISSED}`
						)
						return
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "a random search's draws: a weighted option within its binomial's central bounds, a leaning word at both its ends, two draws' heavier options together within two independent draws' bounds"
		},
		kept: [],
		kills: [
			{
				file: "test/support/worlds/drive/suite.ts",
				original:
					"\t\t\t\treturn randomChooser(seedWords(run.stream, position)).draw(lo, hi, position, spread)\n",
				replacement: "\t\t\t\treturn lo + ((run.stream ^ position) % (hi - lo + 1))\n",
				why: "A seed decision of a run is read as an index of its run's stream at its position, as a run's whole-number decision was read at 373337da: every draw of a fresh run is spread evenly over its range whatever its generator asks, so the heavier option is taken about half the time, far below its binomial's least, and a word's ends are each drawn once in 2^32 draws, never in the property's runs."
			},
			{
				file: "test/support/worlds/drive/suite.ts",
				original:
					"const seedWords = (stream: number, position: number): Words => wordsOf(mix(stream ^ position))\n",
				replacement:
					"const seedWords = (stream: number, _position: number): Words => wordsOf(mix(stream))\n",
				why: "A seed draws on its run's stream alone, not at its position: every seed of a run draws on the same words, so two weighted draws in turn take one option, both the heavier one as often as one draw does, 7/8 of the runs, far above the 49/64 two independent draws take it together."
			}
		]
	}
)
