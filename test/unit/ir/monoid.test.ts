/**
 * The closed monoids (ir/monoid.ts): each one's combine and identity against the monoid laws, and its carriers.
 *
 * - The laws, universal: from the identity, one step is the step's value alone; two steps commute, so a fold over a
 *   counted family, whose order is hidden, has one value, for every monoid that says it is commutative; concat's two
 *   steps are one step of their concatenation, its associativity, and the box holds two steps it does not commute,
 *   so its flag is no lie; or's step is idempotent; and twos holds, after two steps, the codes both of them set (the
 *   two-plane model), so a set stepped twice is twice.
 * - The combine is evaluated over host values: bigints for count, sum and max over natural, Sets of handles for or and
 *   twos, handles in roster order for max over a closed id, and strings for concat.
 * - `identityOf`, against the validators its construction must pass, over every generated field type: a monoid admits a
 *   carrier exactly when its identity there is one value of the carrier per plane (literalProblem) and the CHECK that
 *   proves its combine types over it (check/fold.ts combineRule), but count, which reads no step value and counts in
 *   natural alone.
 *
 * The box, exhausted: accumulators and steps over naturals 0 to 4, over every subset of a five-code roster with a
 * hole (a twos state's twos plane within its ones plane, as every fold's is), over its live codes, and over five texts:
 * the empty text, two letters, their concatenation and a supplementary-plane character.
 *
 * Features: every monoid's laws, and concat's two steps that do not commute; every monoid admitting and refusing.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite, steeredAtList } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { monoidSpecs } from "#compiler/ir/monoid.ts"
import {
	admitsCaseGen,
	type AdmitsFeature,
	admitsAims,
	admitsSituations,
	constructs,
	isNatural,
	isPgNumeric,
	laws,
	type LawCase,
	patterns
} from "#test/unit/ir/monoid.fixtures.ts"

/** The closed monoids keep the monoid laws on every admitted carrier. */
export const theClosedMonoidsKeepTheMonoidLawsOnEveryAdmittedCarrier = property.exhaust(
	finite(patterns),
	{
		needs: {},
		situations: [
			"count",
			"sum",
			"or",
			"twos",
			"maxNatural",
			"maxCode",
			"concat",
			"concat noncommuting"
		] satisfies ReadonlyArray<Reached<LawCase["monoid"] | "concat noncommuting">>,
		check: (_, c: Case<LawCase["monoid"] | "concat noncommuting">) => (value) => laws(value, c),
		oracle: { kind: "universal", name: "the monoid laws and the two-plane model" },
		box: "naturals 0 to 4, every subset of a five-code roster with a hole, its live codes, five texts",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/monoid.ts",
				original: "\tcommutative: false,",
				replacement: "\tcommutative: true,",
				why: "concat claims to commute, so the laws' two steps it does not commute break its flag."
			}
		]
	}
)

/**
 * The closed monoids admit exactly the carriers whose identity and combine their validators admit, count natural
 * alone.
 *
 * Its space is aimed (monoid.fixtures.ts admitsAims): a steered case whose turn aims at a pending situation is drawn
 * at it, each monoid at a carrier it admits and at one no monoid admits, and sum at numeric, so the steered phase
 * reaches every situation the floor left in at most as many cases as there are situations.
 *
 * @limitKind derived
 * @owner test/unit/ir/monoid.test.ts's admits property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 100, a quarter of 400, what its suite stated before it became a property
 *   (test/unit/ir/monoid.test.ts:328 at 8cad5bce); steered, one case per situation: each steered case reaches the
 *   situation its turn aims at by construction (admitsAims, an aim for every situation of admitsSituations), and the
 *   runner's turns aim a window's cases at distinct pending situations (the toolchain's features.ts Turns), so no
 *   situation is pending after as many steered cases as there are situations, where 2000 was the suite's measured
 *   coverage count
 */
export const theClosedMonoidsAdmitExactlyTheCarriersWhoseIdentityAndCombineTheirValidatorsAdmitCountNaturalAlone =
	property.explore(steeredAtList(admitsCaseGen, admitsAims), {
		needs: {},
		budget: { floor: 100, steered: admitsSituations.length },
		situations: admitsSituations satisfies ReadonlyArray<Reached<AdmitsFeature>>,
		check:
			(_, c: Case<AdmitsFeature>) =>
			([name, carrier]) =>
				Effect.sync(() => {
					const spec = monoidSpecs[name]
					const admitted = spec.identityOf(carrier) !== undefined
					c.note(`${name} ${admitted ? "admits" : "refuses"}`)
					if (admitted && name === "sum" && isPgNumeric(carrier)) {
						c.note("sum admits numeric")
					}
					if (admitted) {
						assert.ok(
							constructs(spec, carrier) && (spec.step === "value" || isNatural(carrier)),
							`${name} constructs over what it admits`
						)
						return
					}
					assert.ok(
						spec.step === "none" ? !isNatural(carrier) : !constructs(spec, carrier),
						`${name} refuses only a carrier its construction has no valid identity or combine over`
					)
				}),
		oracle: {
			kind: "second-implementation",
			name: "the literal validator and the combine's CHECK typing over the monoid's construction"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/monoid.ts",
				original: '\t\tcase "money":\n\t\t\treturn [{ kind: "money"',
				replacement: '\t\tcase "money":\n\t\tcase "numeric":\n\t\t\treturn [{ kind: "money"',
				why: "max admits a numeric, which has no least value to start from; `identityOf` disagrees with the validators."
			},
			{
				file: "packages/engine/src/ir/monoid.ts",
				original:
					'\t\tcase "numeric":\n\t\t\treturn [{ kind: "numeric", value: defined(DecimalText.parse("0"), "0") }]',
				replacement:
					'\t\tcase "numeric":\n\t\t\treturn base.typmod === undefined ? undefined : [{ kind: "numeric", value: defined(DecimalText.parse("0"), "0") }]',
				why: "sum refuses numeric of no typmod, numeric's, whose identity its literal validator and whose combine its CHECK admit: summable as it stood before numeric was a declared type, its zero none."
			}
		]
	})
