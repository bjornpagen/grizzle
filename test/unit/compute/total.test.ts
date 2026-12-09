/**
 * A domain predicate's check mode (scalar/compute/lower.ts, scalar/compute/total.ts), and the DomainLiteral check.
 *
 * - The check fragment: a domain predicate lowered in the check mode reads only its VALUE and admits only the
 *   operations the host evaluates for the DomainLiteral check; every other verdict is the query mode's over a column
 *   of the base. Oracle: a differential, the same predicate lowered in the query mode.
 * - DomainLiteral: a literal opposite a domain's term, compared with it or beside it in arithmetic, is admitted
 *   exactly when the domain's predicate holds of it. Oracle: the README's rule, a value opposite a term is a value of
 *   its type.
 *
 * Features: each agreed verdict, a zero divisor, a conditional, least, greatest, abs and sign of a float admitted, and
 * each refusal the check mode alone makes; each site admitted and refused.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { computeCore } from "#compiler/scalar/compute/builders.ts"
import { refused, succeeded } from "#test/support/assert.ts"
import { baseParams, lowerWith, spelledExpr, v } from "#test/support/unit/compute/support.ts"
import {
	Cents,
	checkMode,
	featuresOf,
	type FragmentFeature,
	holds,
	isArithmetic,
	isRound,
	isValueArithmetic,
	lossy,
	fragmentSituations,
	literalSituations,
	literalSpace,
	type LiteralFeature,
	predicateSpace,
	queryMode,
	type Verdict,
	verdictOf
} from "#test/unit/compute/total.fixtures.ts"

/**
 * Domain predicate tables agree with the query mode's lowering of the same predicate, but for the reads, round and the
 * float and money arithmetic a check refuses.
 *
 * @limitKind derived
 * @owner test/unit/compute/total.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 100, a quarter of 400, its suite's before it was a property (test/unit/compute/total.test.ts at
 *   4ca3036a); steered, one case per situation: each steered case reaches the situation its turn aims at by
 *   construction (total.fixtures.ts predicateSpace: a term of each verdict's form at its base and read), and the
 *   runner's turns aim a window's cases at distinct pending situations (the toolchain's features.ts Turns), so no
 *   situation is pending after as many steered cases as there are situations
 */
export const domainPredicateTablesAgreeWithTheQueryModesLoweringOfTheSamePredicateButForTheReadsRoundAndTheFloatAndMoneyArithmeticACheckRefuses =
	property.explore(predicateSpace, {
		needs: {},
		budget: { floor: 100, steered: fragmentSituations.length },
		situations: fragmentSituations satisfies ReadonlyArray<Reached<FragmentFeature>>,
		check: (_, k: Case<FragmentFeature>) => (c) =>
			Effect.sync(() => {
				const check = verdictOf(checkMode(c))
				const query = verdictOf(queryMode(c))
				k.noteAll(featuresOf(c, check, query))
				const round = holds(c.left, isRound)
				if (c.read !== "value") {
					const own: Verdict =
						c.read === "parameter"
							? "Refused:a schema predicate reads no parameter"
							: "MalformedDescription"
					if (query === "admitted") {
						assert.ok(
							check === own || (round && check === "UnsupportedOperation"),
							`a ${c.read} read in a check: ${own}, not ${check}`
						)
					}
					return
				}
				const exempt = round || (lossy(c.base) && holds(c.left, isArithmetic))
				if (!exempt) {
					assert.equal(check, query, "the check mode's verdict is the query mode's")
					return
				}
				assert.ok(
					check === query || check === "UnsupportedOperation",
					`a check refuses what it holds no CHECK of, or agrees: ${check}, not ${query}`
				)
				if (
					query === "admitted" &&
					(round || (lossy(c.base) && holds(c.left, isValueArithmetic)))
				) {
					assert.equal(check, "UnsupportedOperation", "a check refuses round and lossy arithmetic")
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "the query mode's lowering of the same predicate over a column of the base"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/compute/registry.ts",
				original: '\tround: { arity: 1, sites: "query", nodes: ["round"] },',
				replacement: '\tround: { arity: 1, sites: "everywhere", nodes: ["round"] },',
				why: "round's spec says it stands everywhere (registry.ts computeSpecs), so a check admits it; the check fragment's property fails."
			}
		]
	})

/**
 * The DomainLiteral check checks a literal opposite a domain's term against its predicate, compared with it or beside
 * it in arithmetic.
 *
 * @limitKind derived
 * @owner test/unit/compute/total.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 25, a quarter of 100, its suite's before it was a property (test/unit/compute/total.test.ts at
 *   4ca3036a); steered, one case per situation: each steered case reaches the situation its turn aims at by
 *   construction (total.fixtures.ts literalSpace: a literal at least zero or below it, at each site), and the runner's
 *   turns aim a window's cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is
 *   pending after as many steered cases as there are situations
 */
export const theDomainLiteralCheckChecksALiteralOppositeADomainsTermAgainstItsPredicateComparedWithItOrBesideItInArithmetic =
	property.explore(literalSpace, {
		needs: {},
		budget: { floor: 25, steered: literalSituations.length },
		situations: literalSituations satisfies ReadonlyArray<Reached<LiteralFeature>>,
		check:
			(_, c: Case<LiteralFeature>) =>
			({ n, site }) =>
				Effect.sync(() => {
					const vars = { c: { kind: "column", type: Cents.scalar } } as const
					const result =
						site === "arithmetic"
							? lowerWith(
									"query",
									spelledExpr(computeCore.add(v("c", Cents), n).expr),
									vars,
									false,
									baseParams
								)
							: lowerWith(
									"query",
									{
										kind: "compare",
										op: "ge",
										left: { kind: "var", var: "c" },
										right: { kind: "literal", value: n }
									},
									vars,
									true,
									baseParams
								)
					if (n >= 0n) {
						c.note(`${site} admitted`)
						succeeded(result)
					} else {
						c.note(`${site} refused`)
						refused(result, "DomainLiteral")
					}
				}),
		oracle: {
			kind: "specification",
			name: "README: a value opposite a term is a value of its type, so the domain judges it wherever it stands"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/shape.ts",
				original:
					"\tfor (const key of keys) {\n\t\tconst child = key === skip ? undefined : value[key]\n\t\tif (child === undefined) {",
				replacement:
					"\tfor (const key of keys) {\n\t\tconst child = key !== skip ? undefined : value[key]\n\t\tif (child === undefined) {",
				why: "Operator mutant 22ac258f7b at packages/engine/src/ir/shape.ts:950 in readRequired: `===` becomes `!==`; the property fails (the census, lane TESTPOLICY2)."
			}
		]
	})
