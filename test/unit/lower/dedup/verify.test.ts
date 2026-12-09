/**
 * The kernel's verification of a lowering (test/support/oracle/verify): every required set boundary discharged, no
 * sensitive consumer seeing unproved multiplicity, every certificate the one its rewrite's proof gives, and codecs and
 * result channels aligned. That the plans and programs the compiler builds pass is dedup/soundness's over generated
 * cases, and every compiled template's (test/support/compile.ts checkedLowering). Here each rule is held to its break,
 * as planted faults: a population of plans and programs, the oracle generator's query cases and its rooted
 * counterexample cases for what it seldom builds at a root (folds over projections, unions told apart by their tags and
 * not, bounds under an existence, closures), each broken at one drawn site of one drawn break, picked by kind first and
 * aimed at a break no case has reached yet, is reported under the break's rule (exactly that rule where the break
 * touches nothing else), and passes unbroken. That a fused attachment decodes as its pipelined statement does is the
 * optimized differential's, which requires one and holds both artifacts to the rows PostgreSQL delivers
 * (test/pg/oracle/optimized/variants.test.ts).
 */

import { assert, nonEmpty } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { propsUnder, unplaced } from "#compiler/analysis/physical/analyze.ts"
import { placeDeduplication } from "#compiler/lower/optimize/dedup/place.ts"
import { succeeded } from "#test/support/assert.ts"
import { artifactProblems, channelProblems } from "#test/support/oracle/verify/channels.ts"
import { verifyMultiplicity } from "#test/support/oracle/verify/multiplicity.ts"
import { pickFrom } from "#test/support/pick.ts"
import {
	aimedOptions,
	type ArtifactBreak,
	artifactBreakNames,
	artifactBreaks,
	brokenSpace,
	type ChannelBreak,
	channelBreakNames,
	channelBreaks,
	planBreakNames,
	planBreaks,
	type PlanFeature,
	planFeatures,
	planSubjectGen,
	programSubjectGen,
	reported,
	rulesOf
} from "#test/unit/lower/dedup/verify.fixtures.ts"

/**
 * Structural obligation verification reports each break of a placed plan under its rule, and passes the plan unbroken.
 *
 * Budget: 250 runs and 300 steered cases, what its suite stated before it became a property
 * (test/unit/lower/dedup/verify.test.ts:382 at 8cad5bce, its runs and its coverage's cases).
 */
export const structuralObligationVerificationReportsEachBreakOfAPlacedPlanUnderItsRuleAndPassesThePlanUnbroken =
	property.explore(brokenSpace(planSubjectGen, planFeatures), {
		needs: {},
		budget: { floor: 63, steered: 300 },
		situations: planFeatures satisfies ReadonlyArray<Reached<PlanFeature>>,
		check:
			(_, c: Case<PlanFeature>) =>
			([subject, kindPick, sitePick, aims]) =>
				Effect.sync(() => {
					const env = {
						context: "snapshot" as const,
						catalog: subject.catalog,
						roots: "result" as const
					}
					const placed = succeeded(
						placeDeduplication(subject.dag, {
							context: env.context,
							carried: propsUnder({ ...env, realization: unplaced }),
							roots: env.roots
						})
					)
					assert.deepEqual(
						succeeded(verifyMultiplicity(subject.dag, placed, env)).problems,
						[],
						`the placed plan of ${subject.label}`
					)
					const applicable = nonEmpty(
						Arr.filter(planBreakNames, (b) => planBreaks[b].sites(placed, subject.dag).length > 0),
						"a break that applies: a realization can always be dropped"
					)
					/** A case aimed at a union's certificate drops it where the plan holds one. */
					const unions = Arr.filter(
						planBreaks["a certificate dropped"].sites(placed, subject.dag),
						(s) => s.union
					)
					const aimedAtUnion =
						Arr.isReadonlyArrayNonEmpty(unions) &&
						Arr.contains(aims, "a union's certificate dropped")
					const name = aimedAtUnion
						? "a certificate dropped"
						: pickFrom(aimedOptions(aims, applicable), kindPick)
					const chosen = pickFrom(
						Arr.isReadonlyArrayNonEmpty(unions) && aimedAtUnion
							? unions
							: nonEmpty(planBreaks[name].sites(placed, subject.dag), "a site"),
						sitePick
					)
					const found = succeeded(
						verifyMultiplicity(subject.dag, chosen.plan, {
							context: chosen.context,
							catalog: subject.catalog,
							roots: "result"
						})
					).problems
					reported(found, planBreaks[name].expect, `${name} in ${subject.label}`)
					c.note(name)
					if (chosen.union) {
						c.note("a union's certificate dropped")
					}
				}),
		oracle: {
			kind: "specification",
			name: "each planted break's rule, and no problem in the plan the placement builds"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/lower/dedup/verify.test.ts#structuralObligationVerificationReportsEachBreakOfAPlacedPlanUnderItsRuleAndPassesThePlanUnbroken@small-stack:-:2.1.0.0.1.1.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.1.2.2.0.0.0.0.0.0.0.7.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.a.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.11xc.0"
				),
				reason:
					"A tagged union whose arm's placed DISTINCT the break removed: the verifier reported a certificate where an unproved multiplicity stood (\"a placed DISTINCT removed in a tagged union\", lane G-SERVE's full run at 16eb3866, rotating seed 0x2ba0632e case 89, red at 16eb3866, green since)",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/unit/lower/dedup/verify.test.ts#structuralObligationVerificationReportsEachBreakOfAPlacedPlanUnderItsRuleAndPassesThePlanUnbroken@small-stack:-:2.1.0.0.1.3.0.0.0.0.1.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.1.0.0.0.0.0.0.0.0.0.0.7.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.0.0.0.0.0.11xc.0"
				),
				reason:
					"A tagged union whose arm reads a product of a base table and a region over another, the region's lone factor, which its product reads DISTINCT for work alone (R17.placement into the product, whose own DISTINCT R17.elide.combinedJoinKeys elides): the break removed that DISTINCT, which no reader reads as a set, and kept its placement certificate, so the verifier rightly reported stale certificates and no reader seeing repeats (bare main's seed 0xf3529007 case 95, and lane S-LOWER's fuzz seed 0x34ea070e case 416, at 03504f9c)",
				since: "2026-12-08"
			}
		],
		kills: [
			{
				file: "test/unit/lower/dedup/verify.fixtures.ts",
				original: "Arr.filter(p.placements, (placed) => readAsSet(dag, placed))",
				replacement: "p.placements",
				why: "A placed DISTINCT removed at every placement, its work-alone ones included: the kept tagged union's lone factor is reported as stale certificates and no reader seeing repeats, and the break's rule fails (lane S-LOWER)."
			},
			{
				file: "packages/engine/src/lower/optimize/dedup/place.ts",
				original: "\t\t\tplacementCerts.push(cert.value)",
				replacement: "\t\t\t{}",
				why: "Operator mutant (statement) at packages/engine/src/lower/optimize/dedup/place.ts:188 in placeDeduplication: `placementCerts.push(cert.value)` becomes `{}`; the property fails (lane CATCH, grizzle 0baff5d6)."
			}
		]
	})

/**
 * Codec and result-channel alignment reports each break of a lowered program's statements under its rule, and passes
 * the program unbroken.
 *
 * Budget: 300 runs and 300 steered cases, what its suite stated before it became a property
 * (test/unit/lower/dedup/verify.test.ts:765 at 8cad5bce, its runs and its coverage's cases).
 */
export const codecAndResultChannelAlignmentReportsEachBreakOfALoweredProgramsStatementsUnderItsRuleAndPassesTheProgramUnbroken =
	property.explore(brokenSpace(programSubjectGen, channelBreakNames), {
		needs: {},
		budget: { floor: 75, steered: 300 },
		situations: channelBreakNames satisfies ReadonlyArray<Reached<ChannelBreak>>,
		check:
			(_, c: Case<ChannelBreak>) =>
			([subject, kindPick, sitePick, aims]) =>
				Effect.sync(() => {
					assert.deepEqual(channelProblems(subject.program, "statement"), [], subject.label)
					const applicable = nonEmpty(
						Arr.filter(
							channelBreakNames,
							(b) => channelBreaks[b].sites(subject.program).length > 0
						),
						"a break that applies: a text can always be edited"
					)
					const name = pickFrom(aimedOptions(aims, applicable), kindPick)
					const broken = pickFrom(
						nonEmpty(channelBreaks[name].sites(subject.program), "a site"),
						sitePick
					)
					reported(
						channelProblems(broken, "statement"),
						channelBreaks[name].expect,
						`${name} in ${subject.label}`
					)
					c.note(name)
				}),
		oracle: {
			kind: "specification",
			name: "each planted break's rule, and no problem in the program the conservative lowering builds"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/index.ts",
				original:
					"\tconst [only, ...others] = flight(roots)\n\tif (!isNonEmpty(others)) {\n\t\tconst delivered: FusedStatement<Slot> = { ...only, fused: [] }",
				replacement:
					"\tconst [only, ...others] = flight(roots)\n\tif (isNonEmpty(others)) {\n\t\tconst delivered: FusedStatement<Slot> = { ...only, fused: [] }",
				why: "Operator mutant (negation) at packages/engine/src/lower/shapes/index.ts:261 in partedConservative: `!isNonEmpty(others)` becomes `isNonEmpty(others)`; the property fails (lane CATCH, grizzle 0baff5d6)."
			}
		]
	})

/**
 * Codec and result-channel alignment reports each artifact that delivers other rows channels than its twin, in both
 * directions.
 *
 * Budget: 150 runs and 200 steered cases, what its suite stated before it became a property
 * (test/unit/lower/dedup/verify.test.ts:812 at 8cad5bce, its runs and its coverage's cases).
 */
export const codecAndResultChannelAlignmentReportsEachArtifactThatDeliversOtherRowsChannelsThanItsTwinInBothDirections =
	property.explore(brokenSpace(programSubjectGen, artifactBreakNames), {
		needs: {},
		budget: { floor: 38, steered: 200 },
		situations: artifactBreakNames satisfies ReadonlyArray<Reached<ArtifactBreak>>,
		check:
			(_, c: Case<ArtifactBreak>) =>
			([subject, kindPick, sitePick, aims]) =>
				Effect.sync(() => {
					assert.deepEqual(artifactProblems(subject.program, subject.program), [], subject.label)
					const applicable = Arr.filter(
						artifactBreakNames,
						(b) => artifactBreaks[b](subject.program).length > 0
					)
					if (!Arr.isReadonlyArrayNonEmpty(applicable)) {
						return
					}
					const name = pickFrom(aimedOptions(aims, applicable), kindPick)
					const broken = pickFrom(
						nonEmpty(artifactBreaks[name](subject.program), "a site"),
						sitePick
					)
					assert.deepEqual(rulesOf(artifactProblems(broken, subject.program)), ["artifacts"], name)
					assert.deepEqual(rulesOf(artifactProblems(subject.program, broken)), ["artifacts"], name)
					c.note(name)
				}),
		oracle: {
			kind: "specification",
			name: "each planted break is the artifacts rule both ways, and a program is its own twin"
		},
		kept: [],
		kills: [
			{
				file: "packages/text/src/base/array.ts",
				original: "\ta === b || (a.length === b.length && a.every((x, i) => x === b[i]))",
				replacement: "\ta === b",
				why: "Operator mutant (disjunct) at packages/engine/src/core/array.ts:16 in sameOrder: `a === b || (a.length === b.length && a.every((x, i) => x === b[i]))` becomes `a === b`; the property fails (lane CATCH, grizzle 0baff5d6)."
			}
		]
	})
