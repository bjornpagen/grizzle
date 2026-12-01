import type { Reached } from "@bjornpagen/testing/features"
import { aimed, type Gen } from "@bjornpagen/testing/gen"
import { type Case as PropertyCase, family, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Record as Rec } from "effect"
import {
	type CounterMutant,
	counterexampleOf
} from "#test/pg/oracle/optimized/counterexamples.fixtures.ts"
import { owedDistinctGen } from "#test/pg/oracle/optimized/suite.ts"
import {
	agrees,
	baselineIsSet,
	differentialCase,
	plainDifferential,
	printDifferential
} from "#test/pg/oracle/optimized/support.ts"
import type { QueryCase } from "#test/support/oracle/gen/case.ts"
import { defaultGenConfig } from "#test/support/oracle/gen/case.ts"
import {
	closureRoot,
	existsOverTakeRoot,
	fanoutJoinRoot,
	noninjectiveKeyCaseGen,
	projectGroupRoot,
	projectRoot,
	rootedCaseGen,
	untaggedUnionRoot
} from "#test/support/oracle/mutants/cases.ts"
import { mutantLowering, mutationSites } from "#test/support/oracle/mutants/index.ts"
import { mutants } from "#test/support/oracle/mutants/mutants.ts"
import { namedPlacement, oracleProperty, PropertyFailed } from "#test/support/oracle/runner.ts"

/**
 * What a population's case reaches: a case the mutant rewrote, one on which the mutant was told apart, and a DISTINCT
 * the optimized lowering placed over rows that repeat (R17.placement).
 */
type NonReproductionFeature = "mutant rewrote" | "mutant killed" | "R17.placement"

interface Population {
	readonly id: CounterMutant
	readonly gen: Gen<QueryCase>
}

/** Each invalid mutant's population: the cases its rule's construct roots (test/support/oracle/mutants cases.ts). */
const populations: ReadonlyArray<Population> = [
	{ id: "I1", gen: rootedCaseGen(projectRoot, defaultGenConfig) },
	{ id: "I2", gen: rootedCaseGen(fanoutJoinRoot, defaultGenConfig) },
	{ id: "I3", gen: noninjectiveKeyCaseGen },
	{ id: "I5", gen: rootedCaseGen(projectGroupRoot, defaultGenConfig) },
	{ id: "I6", gen: rootedCaseGen(untaggedUnionRoot, defaultGenConfig) },
	{ id: "I7", gen: rootedCaseGen(existsOverTakeRoot, defaultGenConfig) },
	{ id: "I8", gen: rootedCaseGen(closureRoot(true), defaultGenConfig) }
]

/**
 * The mutant suite's invalid transformations, held against the optimized lowering: the optimized lowering never
 * reproduces an invalid mutant's counterexample.
 *
 * Each invalid mutant I1-I8 is an optimizer rule with a named flaw, applied to the conservative lowering's
 * statements exactly where the flaw matters (test/support/oracle/mutants). The mutant suite proves the harness
 * kills each on its population's witnesses. Here the same populations, each explored as a suite of its own, run
 * through the optimized differential with the mutant beside it on the same installation and facts: on every case the
 * optimized artifact must deliver the conservative sets with no repeated row, while the mutant, on the cases it
 * rewrites, is killed at least once (required features), so the population demonstrably holds the counterexample the
 * optimized lowering does not reproduce.
 *
 * Every case of the population through the optimized differential, the mutant beside it where it rewrites
 * something, in a named exploration of the kernel. A case on which the optimized artifact disagrees fails and shrinks;
 * the mutant must have found a site to rewrite and must have been killed on some case (its required features), and a
 * mutant that refuses a case is a defect of the harness. The planner settings are perturbed, never the facts: a
 * population's counterexample rests on its facts as drawn. Each artifact is compiled for `snapshot` against the
 * installation's catalog.
 */
const counterSituations = [
	"mutant rewrote",
	"mutant killed",
	"R17.placement"
] as const satisfies ReadonlyArray<Reached<NonReproductionFeature>>

const nonReproduction = (population: Population) => {
	const mutant = mutants[population.id]
	const lowering = mutantLowering(mutant)
	return oracleProperty(
		aimed<QueryCase, NonReproductionFeature>(population.gen, [
			["mutant rewrote", counterexampleOf[population.id]],
			["mutant killed", counterexampleOf[population.id]],
			["R17.placement", owedDistinctGen]
		]),
		{
			situations: counterSituations,
			perturb: "planner",
			oracle: {
				kind: "second-implementation",
				name: "the conservative lowering's raw text sets, the invalid mutant beside the optimized artifact"
			},
			kept: [],
			/**
			 * Its budget:
			 *
			 * @limitKind derived
			 * @owner test/pg/oracle/optimized/counterexamples.ts nonReproduction, each member's
			 * @unit cases: the floor stream's, and the steered phase's most
			 * @scope one search of one member in one run, on any run seed: its floor and its steered phase
			 * @derivation floor 1, the fewest a search draws; steered, one case per situation: each is aimed by
			 *   construction, "mutant rewrote" and "mutant killed" at the member's counterexample built by hand
			 *   (counterexamples.fixtures.ts counterexampleOf), which its mutant rewrites and is told apart on, and
			 *   R17.placement at suite.ts owedDistinctGen, so none is pending after as many steered cases as there are
			 *   situations, where it was 500 and each member's floor its kill's measured need (I6's 9, I8's 16). The kill's
			 *   witness is R17.placement's case, a DISTINCT placed over rows that repeat, which no placement leaves repeated
			 *   and its situation unreached
			 */
			budget: { floor: 1, steered: counterSituations.length },
			kills: [
				{
					file: "packages/engine/src/lower/optimize/dedup/place.ts",
					original:
						"\t\tconst outstanding = a.obligations.flatMap((o) => (o.discharged ? [] : [o]))",
					replacement: "\t\tconst outstanding = a.obligations.flatMap(() => [])",
					why: "The dedup placement discharges no obligation (lower/optimize/dedup/place.ts), so a DISTINCT owed is never placed and the optimized artifact repeats rows."
				}
			],
			show: Formatter.format,
			check: (k: PropertyCase<NonReproductionFeature>) => (c) =>
				Effect.gen(function* () {
					const placement = yield* namedPlacement("counter")
					const sites = mutationSites(mutant, c)
					if (sites.kind === "refused") {
						return yield* new PropertyFailed({
							report: `mutant ${mutant.id} refused at ${sites.stage}: ${sites.message}`
						})
					}
					const o = yield* differentialCase(c, {
						...plainDifferential,
						placement,
						others: sites.sites > 0 ? [lowering] : []
					})
					if (Arr.some(o.certificates, (cert) => cert.rule === "R17.placement")) {
						k.note("R17.placement")
					}
					if (sites.sites > 0) {
						k.note("mutant rewrote")
						if (Arr.some(o.others, (m) => !m.comparison.equal)) {
							k.note("mutant killed")
						}
					}
					if (!baselineIsSet(o)) {
						return yield* new PropertyFailed({
							report: `the conservative baseline repeats a row\n${printDifferential(o)}`
						})
					}
					if (!agrees(o)) {
						return yield* new PropertyFailed({
							report: `the optimized lowering reproduces ${mutant.id}'s counterexample\n${printDifferential(o)}`
						})
					}
				})
		},
		property.explore
	)
}

/** Every population's non-reproduction (nonReproduction), one member of a family each, keyed by its mutant. */
export const nonReproductions = () =>
	family(Rec.fromEntries(Arr.map(populations, (p) => [p.id, nonReproduction(p)] as const)))
