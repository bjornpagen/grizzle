/**
 * Every rewrite pass, alone and composed, preserves what the query delivers over generated cases: the rewritten DAG
 * validates, lowers conservatively with every statement passing the structural audit, and the reference evaluator
 * computes the same statements, headings and row sets for it as for the original. A delivered term the reference
 * declines, such as a vector's distance, is compared as its term (reference/values.ts Declined), which the rewritten
 * query must deliver over the same values.
 *
 * The cases are the optimizer's population for the rewrite passes (gen/case.ts rewriteGenConfig), its wide payload
 * text alone, every carrier still in its palette, and with filters drawn directly over groups, unions and set
 * comparisons, whose schemas declare containments as native foreign keys that their facts satisfy (gen/schema.ts) and
 * whose queries read through them, so R03 runs against the immediate foreign keys a generated installation has; its
 * wide payload under takes with stated orders lets R06 late fetch fire on generated cases, and the hand-built
 * wide-payload cases (wide.ts) hold it to the transaction context too. No pass and no lowering refuses a generated
 * case: a refusal fails it.
 *
 * The population is steered: while a required feature is unreached, a case that reached a feature or pair no earlier
 * case reached is kept, and later cases mutate kept ones. The features are semantic: each rule fired, each rule paired
 * with the kind of node it rewrote, and each kind of node the query holds. The rule families the population must reach
 * are the composed pipeline's required features; those it reaches only a few times a run are planted, as kept cases of
 * the same population.
 *
 * Oracle: the reference evaluator's delivery of the query before the passes (a second implementation), and the strict
 * DAG re-reader beside the conservative lowering's audit.
 */

import { type Reached } from "@bjornpagen/testing/features"
import { element } from "@bjornpagen/testing/gen"
import { type Case, family, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec } from "effect"
import { lateFetchPass } from "#compiler/lower/optimize/late-fetch/index.ts"
import { defaultGenConfig } from "#test/support/oracle/gen/case.ts"
import {
	existsOverTakeRoot,
	fanoutJoinRoot,
	groupRoot,
	keyedJoinRoot,
	projectGroupRoot,
	projectRoot,
	rootedCaseGen,
	taggedUnionRoot,
	untaggedUnionRoot,
	witnessRoot
} from "#test/support/oracle/mutants/cases.ts"
import {
	exploreCases,
	exploreSteered,
	bare,
	fullPipeline,
	passNames,
	pipelineRules,
	preserves,
	resolvedGen,
	singlePasses,
	type SinglePassFeature,
	sketchGen
} from "#test/unit/lower/rewrite/generated.fixtures.ts"
import { wideCaseGen } from "#test/unit/lower/rewrite/wide.ts"

/**
 * Each rewrite pass preserves the delivered result on generated cases every pass alone, on cases of the population.
 *
 * Budget: 150 runs and 150 steered cases, what its suite stated before it became a property
 * (test/unit/lower/rewrite/generated.test.ts:477 at 8cad5bce, its runs and its coverage's cases).
 */
export const eachRewritePassPreservesTheDeliveredResultOnGeneratedCasesEveryPassAloneOnCasesOfThePopulation =
	property.explore(
		(source) => {
			const pass = source.draw(element(passNames))
			const [sketch, q] = source.draw(resolvedGen(sketchGen))
			return { pass, sketch, q }
		},
		{
			needs: {},
			budget: { floor: 38, steered: 150 },
			situations: Arr.map(
				passNames,
				(name): SinglePassFeature => `pass ${name}`
			) satisfies ReadonlyArray<Reached<SinglePassFeature>>,
			check:
				(_, c: Case<SinglePassFeature>) =>
				({ pass, q }) =>
					Effect.sync(() => {
						c.note(`pass ${pass}`)
						preserves(q, bare(singlePasses[pass]), "snapshot", c)
					}),
			oracle: {
				kind: "second-implementation",
				name: "the reference evaluator's delivery of the query before the passes"
			},
			kept: [
				{
					token: ReplayToken(
						"test/unit/lower/rewrite/generated.test.ts#eachRewritePassPreservesTheDeliveredResultOnGeneratedCasesEveryPassAloneOnCasesOfThePopulation:7f.6:0.1.1.0.4.2.0.0.0.0.0.1.0.0.1.0.0.0.0.1.0.0.1.0.0.0.0.1.0.0.1.0.0.0.0.1.0.0.0.0.0.0.1.3.2.2.2.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.1.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.0.1.1.3.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.1.0.0.1.0.0.1.2.2.2.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.2.0.2.0.0.2.0.0.0.0.0.0.0.0.4.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.4.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.0.1.0.0.0.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.5.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1"
					),
					reason:
						"a conditional of text ~ /^.*$/u whose other branch is text ~ /^.{0,2}$/su, coerced into it with no node of its own since bbfa4eca06 (a refined text's entered type subsumes it), which the DAG's rule refused as a branch of neither the conditional's type nor its entered type (the merged tree's floor stream, seed 0x6149ccb1, case 15): a branch stands at a type either subsumes (ir/expr.ts condProblems)",
					since: "2026-11-26"
				},
				{
					token: ReplayToken(
						"test/unit/lower/rewrite/generated.test.ts#eachRewritePassPreservesTheDeliveredResultOnGeneratedCasesEveryPassAloneOnCasesOfThePopulation:-:0.1.0.7.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.a.b.3.1.3.1.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.b.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.2.0.4.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
					),
					reason:
						"a relation parameter's two facts 0 and -0, delivered as two rows, -0 and 0 two values as the reference states them (the census's run at 0ac7bde7, seed 0x1a59507d, case 1005): the comparison reads each stated cell as a set's member (reference/values.ts sameMember)",
					since: "2026-12-01"
				},
				{
					token: ReplayToken(
						"test/unit/lower/rewrite/generated.test.ts#eachRewritePassPreservesTheDeliveredResultOnGeneratedCasesEveryPassAloneOnCasesOfThePopulation@small-stack:-:0.1.0.0.0.1.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.1.0.0.0.0.0.0.5.0.0.0.8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.2.d.2.7.0.0.0.0.0.0.0.0.0.1.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.1.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1"
					),
					reason:
						"a remainder of LEAST(a, a) by a + a over int4 columns, guarded nonzero with 0 otherwise: the remainder stands at its dividend's type, int4, since 2a0a5a74 (typing.ts narrowedBack), where the generator typed it an exact integer and spelled its otherwise 0n, which the checker refuses as no int4 literal, so the space threw while drawing (bare main 26aa5737, seeds 0x52e2df88 case 3029 and 0x96c3f9d0 case 2336): the generator reads each operation's result type from the engine's result tables (oracle/gen/compute.ts resultTables)",
					since: "2026-12-09"
				}
			],
			kills: [
				{
					file: "test/support/oracle/gen/compute.ts",
					original: "\tmod: remainderSql,\n",
					replacement: "\tmod: quotientSql,\n",
					why: "The generator types a remainder over the integers as a quotient, an exact integer, where the checker types it at its dividend's type: the kept case's otherwise is spelled 0n over int4, and its space throws while drawing."
				},
				{
					file: "test/support/unit/lower/rewrite/support.ts",
					original: "(key ? equal(a, b, type) : sameMember(a, b, type))",
					replacement: "equal(a, b, type)",
					why: "Every delivered cell compared by native equality, a float's -0 and 0 one: the kept case's two facts of a relation parameter, delivered as two rows, read as one row held twice (lane VALUE-ID)."
				},
				{
					file: "packages/engine/src/ir/expr.ts",
					original: "\t\t[t, e].every((b) => typed.some((branch) => subsumes(branch, b.type)))\n",
					replacement:
						"\t\t[t, e].every((b) => typed.some((branch) => sameScalarType(b.type, branch)))\n",
					why: "A conditional's branch held to the conditional's type or its entered type by equality, where a coercion into it builds no node for a branch either subsumes: the kept case's refined branch breaks the DAG's rule."
				},
				{
					file: "packages/engine/src/logical/props.ts",
					original: "\t\twhile (edge !== undefined) {",
					replacement: "\t\twhile (edge === undefined) {",
					why: "Operator mutant dc818727b1 at packages/engine/src/logical/props.ts:1244 in evert: `!==` becomes `===`; the property fails (the census, lane TESTPOLICY2)."
				}
			]
		}
	)

/**
 * Each rewrite pass preserves the delivered result on generated cases lateFetch over wide payload, where it fires.
 *
 * Budget: 200 runs and 200 steered cases, what its suite stated before it became a property
 * (test/unit/lower/rewrite/generated.test.ts:516 at 8cad5bce, its runs and its coverage's cases).
 */
export const eachRewritePassPreservesTheDeliveredResultOnGeneratedCasesLateFetchOverWidePayloadWhereItFires =
	exploreCases({
		budget: { floor: 50, steered: 200 },
		cases: wideCaseGen,
		passes: bare([lateFetchPass]),
		evidence: "snapshot",
		situations: ["R06.lateFetch"],
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/expr.ts",
				original:
					"\treturn distinct.length === 0 ? noIds : Object.freeze(distinct.toSorted(compareStrings))",
				replacement:
					"\treturn distinct.length === 1 ? noIds : Object.freeze(distinct.toSorted(compareStrings))",
				why: "Operator mutant (bound) at packages/engine/src/ir/expr.ts:563 in sortedUnique: `0` becomes `1`; the property fails (lane CATCH, grizzle 0baff5d6)."
			}
		]
	})

/**
 * Each rewrite pass preserves the delivered result on generated cases the composed pipeline over wide payload, in a
 * transaction.
 *
 * Budget: 100 runs and 0 steered cases, what its suite stated before it became a property
 * (test/unit/lower/rewrite/generated.test.ts:516 at 8cad5bce, its runs and its coverage's cases).
 */
export const eachRewritePassPreservesTheDeliveredResultOnGeneratedCasesTheComposedPipelineOverWidePayloadInATransaction =
	exploreCases({
		budget: { floor: 25, steered: 0 },
		cases: wideCaseGen,
		passes: fullPipeline,
		evidence: "transaction",
		situations: [],
		kept: [],
		kills: []
	})

/**
 * The composed rewrite phases preserve the delivered result demand, semantic simplification and relational rewrites in
 * a snapshot read, firing every rule family.
 *
 * Budget: 400 runs and 400 steered cases, what its suite stated before it became a property
 * (test/unit/lower/rewrite/generated.test.ts:546 at 8cad5bce, its runs and its coverage's cases).
 */
export const theComposedRewritePhasesPreserveTheDeliveredResultDemandSemanticSimplificationAndRelationalRewritesInASnapshotReadFiringEveryRuleFamily =
	exploreSteered({
		budget: { floor: 100, steered: 400 },
		passes: fullPipeline,
		evidence: "snapshot",
		situations: [...pipelineRules, "simplify.mergeProjections", "node Take"],
		aims: [
			["simplify.mergeProjections", ["project"]],
			["node Take", ["match", "filter", "take"]]
		],
		kept: [
			{
				token: ReplayToken(
					"test/unit/lower/rewrite/generated.test.ts#theComposedRewritePhasesPreserveTheDeliveredResultDemandSemanticSimplificationAndRelationalRewritesInASnapshotReadFiringEveryRuleFamily@small-stack:-:2.0.7.1.2.2.6.0.0.1.5.a.1.4.1.4.3.0.2.6.p.0.0.3.5.6.0.1.0.3.o.0.0.1.0.2.1.7.4.1.1.u.0.1.3.4.1.5.7.2.7.1.1.r.1.0.1.1.7.1.c.2.2.1.7.3.5.1.e.3.a.2.8.1.0.6.9.3.1.3.3.1.c.3.9.2.d.3.f.3.3.1.1.c.1.d.2.2.0.0.0.4.1.8.0.e.2.a.3.6.8.3.6.3.2.1.7.3.e.3.7.1.7.2.3.3.2.9.1.b.2.5.3.4.3.9.1.2.0.e.2.8.2.0.2.2.2.2.a.1.6.2.f.1.9.1.4.1.1.0.7.b.2.9.2.8.2.d.3.3.0.8.3.a.0.3.1.3.5.f.3.0.0.9.3.0.2.0.1.d.2.8.1.2.2.5.e.2.7.3.8.1.6.3.1.1.2.1.f.1.3.2.6.5.0.2.2.a.0.f.3.7.1.4.1.b.3.3.2.3.1.0.4.1.9.0.0.0.c.2.3.3.2.2.c.2.1.3.1.b.0.6.0.0.1.8.0.f.1.b.3.4.1.4.4.3.3.f.3.1.0.c.0.2.0.4.0.a.2.6.0.5.a.3.f.3.5.2.c.1.6.0.4.3.a.2.7.0.2.2.3.a.2.1.1.6.1.a.0.f.3.6.2.3.3.2.0.3.4.2.d.0.1.0.8.2.3.1.6.0.e.3.4.1.b.2.0.c.3.0.1.6.0.a.0.7.7.9.3.8.1.3.2.2.6.2.1.4.0.3.1.4.3.d.3.0.3.9.0.4.0.9.2.9.0.3.7.f.1.4.2.7.1.4.2.e.1.7.4.5.0.0.7.2.7.3.3.9.3.e.0.0.0.6.2.1.3.9.2.2.6.a.2.3.3.1.1.1.3.5.e.1.1.3.0.0.1.10.j.0.2.b.2.2.5.2.1.2.1.2.0.1.1.2.4.5.3.1.1.1.2.0.0.2.6.3.1.0.3.5.0.5.1.9.7.3.3.2.1.1.0.4.6.0.3.0.1.9.1.2.0.3.1.0.0.1.0.4.9.2.1.2.f.2.0.1.1.1.0.4.3.6.1.0.1.1.2.9.2.1.0.0.5.0.6.1.0.1.1.b.2.0.5.1.4.8.0.4.2.c.0.0.2.4.2.3.0.0.1.3.7.8.1.9.2.a.3.0.5.1.1.1.3.5.4.5.0.8.1.e.3.5.7.8.0.1.1.0.1.2.7.a.0.0.6.1.1.3.2.0.0.1.2.1.0.3.0.0.0.3.2.2.2.1.3.0.2.1.4.6.4.4.0.1.2.6.3.9.2.b.3.0.6.5.2.1.1.0.1.0.6.f.3.4.3.3.3.3.5.7.4.5.2.4.1.7.1.1.3.c.2.5.1.5.3.c.3.4.8.3.b.1.4.0.3.2.5.3.d.3.4.0.3.0.3.6.0.2.3.3.1.0.3.a.2.a.2.4.0.9.0.3.f.1.5.1.3.2.b.1.b.3.1.1.b.0.7.2.2.7.6.a.0.8.4.4.1.8.1.c.3.0.0.9.1.8.1.d.1.7.6.e.1.0.7.6.7.e.3.9.1.9.2.6.5.a.2.1.6.2.0.3.5.e.0.3.4.a.0.1.7.7.1.c.1.6.5.5.2.8.5.d.1.0.5.e.1.8.2.d.2.5.4.a.0.1.1.6.9.3.d.1.5.6.b.1.4.0.1.1.6.7.2.1.0.1.3.0.4.2.2.0.1.6.1.a.2.2.0.4.6.3.2.7.1.4.1.6.0.7.2.3.1.5.3.9.0.0.1.7.3.3.2.1.7.4.2.2.0.3.4.d.1.5.4.3.2.4.7.6.3.1.6.b.2.0.0.7.0.0.0.14.2.0.2.9.7.a.1.5.2.2.0.0.5.9.2.4.1.f.2.7.4.5.1.3.6.8.1.8.3.b.0.8.5.9.2.0.0.1.1.4.3.1.5.c.0.3.6.e.3.3.0.c.1.3.5.5.0.7.4.1.1.0.1.10.9.1.3.1.6.4.1.d.1.6.0.6.0.0.3.4.0.2.1.0.2.7.0.0.2.2.3.0.1.1.3.4.0.d.1.3.2.a.2.8.2.2.0.3.0.d.3.2.0.2.3.5.2.9.1.1.6.8.1.2.0.0.3.6.2.5.5.8.0.5.1.7.0.9.2.5.2.5.6.d.0.1.4.4.1.a.0.2.3.7.3.7.0.1.4.2.3.5.2.0.0.0.0.a.1.2.e.2.0.1.0.9.1.2.1.0.0.c.3.5.1.4.1.0.0.3.0.2.6.8.1.2.0.2.2.2.0.6.2.0.2.2.3.d.2.8.7.8.2.7.0.8.0.1.7.e.1.8.3.9.0.2.6.1.1.0.2.4.2.6.2.9.3.a.1.3.4.4.2.5.3.e.1.2.6.4.2.7.6.d.3.1.2.5.3.0.3.0.4.f.1.1.2.d.0.1.4.0.2.2.1.1.2.6.2.9.3.9.1.f.2.1.0.8.3.d.2.4.1.e.0.7.2.c.0.6.6.f.0.6.5.e.0.4.1.5.2.0.1.1.3.d.3.2.4.a.3.3.7.9.1.3.3.0.3.0.7.b.2.5.0.c.1.1.1.1.2.f.9.0.s.k.0.2.e.5.e.0.0.2.0.3.2.0.3.2.1.0.4.4.1.7.0.5.2.1.6.1.6.3.1.6.3.2.f.c.0.2.1.2.5.1.3.3.2.1.5.2.2.0.b.0.c.2.d.2.b.3.7.0.b.0.3.0.0.8.3.0.1.f.2.c.2.d.2.5.2.5.2.2.3.0.4.6.2.1.4.5.2.2.7.6.c.0.8.2.a.2.2.2.7.3.9.7.a.1.0.0.v.x.0.1.3.4.1.2.3.9.5.d.3.0.1.c.3.5.0.a.1.7.0.d.3.4.1.2.0.9.6.0.1.0.2.4.a.2.0.2.0.3.8.6.3.2.0.1.f.1.9.2.c.3.3.4.8.3.2.1.d.3.7.6.1.2.1.1.3.6.e.1.0.5.8.3.7.5.6.0.0.5.f.0.1.0.5.1.8.1.8.2.0.1.b.x.0.2.4.4.1.1.0.1.3.6.0.1.3.7.5.4.0.1.3.2.f.2.7.7.0.1.0.e.3.6.0.1.1.0.1.0.0.7.0.1.0.4.2.1.6.1.6.0.1.0.c.3.2.8.d.1.2.2.0.0.1.2.1.b.a.3.0.1.4.4.a.3.2.1.d.3.2.1.6.1.0.4.6.0.5.1.9.0.0.7.e.3.0.1.8.3.f.2.1.1.8.2.7.6.2.2.3.0.7.0.3.7.2.0.3.5.c.1.2.1.6.6.3.0.7.5.e.2.1.5.2.0.5.0.5.0.5.7.e.0.9.2.5.0.0.1.b.1d.0.1.2.6.1.3.1.0.0.2.2.0.1.9.1.5.4.1.1.1.0.1.2.2vf.1ei6.pi8.20j.p07.a97.1d5a.10ek.e.2.2.1.0.2.1.1.3.3.2.3.3.1.1.0.1.2.2.1.0.3.1.3.1.2.0.0.1.0.0.1.2.1.3.0.1.1.1.2.0.1.0.0.1.0.0.1.1.1.0.1.0.1.1.0.1.0.0.1.0.1.1.1.0.0.1.0.0.0.1.0.1.1.0.1.1.0.1.1.0.1.1.0.1.1.1.0.0.1.0.0.1.1.1.0.1.0.1.1.1.0.1"
				),
				reason:
					"a take per attachment parent over a region of R0's float a, an existential R0 and an inner region of two R3 occurrences, the second unkeyed, ordered by (b_2, c_2, a): the fuse pass inlined the inner region, and a region with any occurrence reading no one fact was read as one whose rows may differ in a float zero's sign alone, keyless, though its only float, a, is R0's keyed field; so once the compile's analysis annotated the DAG the take's order covered no key (logical/props.ts distinctOf; N-FX)",
				since: "2026-12-09"
			},
			{
				token: ReplayToken(
					"test/unit/lower/rewrite/generated.test.ts#theComposedRewritePhasesPreserveTheDeliveredResultDemandSemanticSimplificationAndRelationalRewritesInASnapshotReadFiringEveryRuleFamily@small-stack:-:3.0.f.0.7.1.0.2.3.1.0.4.f.0.1.r.1.0.0.4.6.2.4.6.6.1.0.1.0.1.6.1.3.4.1.e.1.a.0.5.2.9.1.3.2.a.0.0.7.1.2.1.1.0.b.2.c.3.e.1.8.3.4.2.4.e.0.6.2.6.3.b.2.0.3.0.0.3.3.8.3.5.c.1.6.0.4.1.0.2.c.3.e.3.7.0.5.2.4.5.0.4.0.b.1.9.0.f.0.f.0.b.3.d.2.3.3.0.0.2.e.3.b.2.d.1.8.3.b.0.c.2.1.1.5.0.8.3.3.3.e.2.d.3.7.0.9.0.d.1.2.5.a.2.8.2.b.0.a.0.f.2.0.0.5.0.4.1.3.e.1.9.2.5.3.e.1.2.2.5.0.c.1.8.1.1.9.2.0.0.3.0.8.2.b.0.1.2.3.2.4.0.7.9.0.2.3.7.1.2.1.9.0.d.3.6.1.0.0.6.4.1.8.2.6.3.6.2.0.1.6.1.2.3.7.0.7.2.7.2.2.3.6.3.f.0.1.0.8.0.5.0.c.0.0.2.2.e.0.c.2.a.1.d.2.6.2.d.1.c.0.6.0.5.c.b.2.1.3.8.0.b.3.9.4.5.2.5.2.8.3.3.2.9.2.5.1.d.2.8.0.c.1.2.3.5.3.a.3.6.7.1.2.1.2.2.2.0.0.e.1.0.1.2.1.2.4.2.1.0.2.1.1.2.0.0.f.0.2.e.2.0.0.2.j.0.1.6.6.6.2.1.3.1.2.2.0.3.c.3.5.1.a.1.4.6.d.1.4.4.6.2.3.3.6.1.3.7.2.2.1.0.6.1.0.6.6.2.d.3.8.6.c.1.5.7.1.3.5.6.2.2.1.7.e.3.4.1.b.2.0.3.1.3.4.3.b.2.9.0.4.2.2.1.2.2.2.5.7.1.9.5.4.3.0.3.e.3.2.2.7.4.5.1.2.6.3.2.2.1.e.1.0.0.a.3.4.0.5.2.2.5.7.0.1.2.6.2.e.0.1.7.d.1.7.1.d.3.0.0.a.1.0.0.f.3.3.1.2.2.0.1.2.4.7.1.1.1.0.1.1.0.0.a.2.2.4.0.0.0.0.1.1.6.1.1.0.6.2.5.3.2.2.8.2.8.2.2.5.1.2.8.7.8.3.2.1.0.3.3.5.0.3.1.6.d.1.0.0.7.6.2.0.7.0.8.3.2.0.a.0.8.3.7.1.5.6.4.0.0.0.7.3.1.7.1.2.7.1.3.5.4.3.2.6.e.2.7.6.e.1.0.0.6.2.8.7.e.3.0.0.y.d.0.1.7.6.2.0.4.4.7.7.3.0.2.f.2.6.6.e.0.2.7.e.2.1.0.b.2.2.0.6.2.0.1.2.6.0.0.4.3.9.2.9.2.b.1.9.4.1.0.3.1.6.2.4.0.7.3.1.4.7.2.6.d.2.8.b.0.1.3.1.1.2.19nx.en9.5k9.18zl.17mj.17zx.z3f.9n1.h.2.0.1.3.2.2.2.3.1.3.2.2.3.1.3.1.2.1.2.1.0.0.6.2.3.2.2.2.3.1.2.1.2.1.2.3.3.2.2.0.0.1.0.1.1.1.1.0.1.1.1.1.1"
				),
				reason:
					"the same in a snapshot read: a take whose order covers a key only R0's other key gave, through the occurrence of R0 the eliminate pass drops through a containment into it (logical/props.ts containedDependencies; N-FX)",
				since: "2026-12-09"
			},
			{
				token: ReplayToken(
					"test/unit/lower/rewrite/generated.test.ts#theComposedRewritePhasesPreserveTheDeliveredResultDemandSemanticSimplificationAndRelationalRewritesInASnapshotReadFiringEveryRuleFamily@small-stack:-:2.0.1.0.0.0.2.4.3.5.6.5.l.0.2.i.q.0.0.1.2.4.1.8.0.1.b.0.0.1.4.5.3.2.3.0.0.b.1.9.2.3.1.c.0.b.1.6.b.0.d.3.0.1.6.2.0.3.e.2.1.3.5.1.2.d.3.a.2.7.2.7.2.4.1.e.0.1.0.a.3.0.5.0.1.3.b.0.0.3.3.0.b.1.3.0.4.3.7.5.1.2.7.1.4.2.a.2.d.0.a.3.8.2.d.0.3.5.3.4.2.d.1.c.3.1.1.9.1.b.2.c.2.6.7.2.3.0.e.1.6.0.e.3.9.1.a.1.8.3.6.0.1.e.0.c.2.a.2.8.0.d.3.2.3.4.1.4.e.2.9.2.6.3.9.1.e.0.0.3.5.3.6.1.4.0.3.d.3.6.1.2.1.1.0.f.2.1.2.e.3.f.2.3.1.2.3.3.a.0.1.2.d.1.1.0.f.3.8.2.7.4.0.d.2.d.1.a.2.b.1.1.1.a.0.4.0.1.0.b.7.2.2.4.3.2.2.1.3.a.3.7.6.4.0.1.6.b.0.9.1.8.1.7.7.1.0.3.1.e.0.2.1.0.2.8.2.9.1.e.2.8.4.c.3.6.4.f.0.9.0.1.0.3.1.b.2.2.0.6.5.2.2.5.0.3.3.9.0.8.1.5.0.2.1.2.3.5.0.4.5.9.3.1.0.6.1.0.5.6.5.a.3.2.1.8.2.0.0.9.2.7.7.0.1.5.1.7.2.0.3.2.1.0.3.1.0.4.0.0.3.5.1.6.1.2.3.3.7.4.0.4.7.3.1.3.3.3.b.3.b.2.0.2.b.3.e.0.7.6.0.b.1.f.3.6.1.4.2.4.1.8.0.6.3.5.2.1.f.3.7.3.2.0.9.3.c.3.c.0.d.3.6.c.0.5.0.3.3.0.1.0.3.5.3.b.2.2.1.6.0.4.9.1.7.5.c.3.6.1.f.3.5.0.0.1.8.3.8.3.1.6.b.3.0.5.1.3.0.2.4.0.5.3.9.7.4.3.5.1.6.3.0.7.7.3.6.3.c.0.1.4.5.0.1.0.1.0.1.3.2.4.5.0.7.0.2.2.0.1.1.2.0.1.1.42k.6wr.1.1.atu.wu8.17yu.bgs.0.2.2.2.3.3.1.3.1.0.0.1.3.1.0.1.3.0.0.1.0.0.3.6.1.0.1.1.3.0.1.1.0.0.1.0.0.0.0.0.0.0.1.0.0.0.0.1"
				),
				reason:
					"an ordered root over a union whose arm projects c_2 and a_2 of an intersection, the order by x1 alone completed over (x0) by the arm's equality of x0 and x1: the right of the intersection copies one column of R1 into both, so the intersection held them equal, and the existence pass made it a semi-join on every column, whose analysis carried no equality of the right's, so once the compile's analysis annotated the DAG the arm's key was its whole heading (logical/props.ts pairedEqualities; N-FX)",
				since: "2026-12-09"
			},
			{
				token: ReplayToken(
					"test/unit/lower/rewrite/generated.test.ts#theComposedRewritePhasesPreserveTheDeliveredResultDemandSemanticSimplificationAndRelationalRewritesInASnapshotReadFiringEveryRuleFamily@small-stack:-:3.0.0.0.f.1.0.1.3.0.0.2.9.1.1.2.1.0.2.3.4.0.5.0.9.1.c.0.2.0.0.0.2.1.7.0.4.f.3.4.0.9.0.a.2.c.1.a.1.2.3.9.2.7.8.1.e.0.1.2.8.0.5.2.a.2.a.1.c.1.1.0.2.6.0.a.3.a.1.9.3.2.0.d.1.c.0.4.0.3.5.2.e.1.c.2.1.2.1.0.a.3.f.2.2.0.0.2.0.1.f.3.2.0.c.2.2.3.6.3.4.0.b.3.4.e.3.7.1.d.3.3.0.c.3.1.0.e.2.9.1.3.0.4.2.1.2.1.3.0.5.1.7.1.0.4.2.d.2.9.0.d.0.7.6.a.3.8.3.0.3.5.7.0.3.2.3.3.5.5.2.1.7.c.0.9.3.c.1.0.1.c.3.1.4.2.2.3.5.7.3.2.2.7.3.7.0.2.3.a.0.0.5.1.2.8.6.5.3.0.6.8.0.1.3.3.3.1.1.2.1.5.1.7.2.2.6.6.1.1.0.0.3.1.1.0.1.2.0.5.0.0.0.5.2.3.1.0.1.5.1.3.1.5.3.f.2.2.7.1.2.2.1.5.2.8.1.0.3.5.1.d.1.1.6.0.0.3.1.6.7.1.1.4.5.3.1.1.1.1.0.1.2.2.1.0.0.2.2.2.b.7.1.1.0.e.0.6.0.0.1.0.3.7.2.5.1.0.0.6.2.1.7.1.0.1.3.5.3.5.3.4.1.1.0.3.0.0.6.b.1.1.2.1.5.2.6.0.1.0.4.1.3.f.2.0.0.1.0.8.1.0.2.4.5.2.2.2.0.0.3.0.4.0.1.1.5.1.3.1.4.4.4.0.1.5.5.4.0.9.6.b.2.4.4.a.1.9.4.d.1.9.7.9.3.0.0.0.3.d.3.4.5.7.0.4.4.9.3.7.2.9.3.5.7.e.1.9.5.7.2.0.0.5.1.d.3.0.3.a.1.0.6.8.3.3.3.6.2.7.2.d.3.9.2.a.2.1.0.5.2.1.2.1.0.1.1.0.0.0.1.1.1.0.1.0.16.r.0.1.4.5.4.2.2.2.4.5.e.1.3.6.3.1.0.3.b.1.4.4.d.2.9.4.2.0.3.0.b.2.2.2.6.6.e.2.7.7.8.3.3.1.b.2.7.5.a.1.4.7.c.2.5.3.6.0.0.1.2.2.6.5.f.1.2.4.2.2.6.2.0.1.2.2.1.0.6.0.7.1.9.5.3.0.1.5.1.0.1.6.2.2.9.1.4.4.1.0.0.1.3.bbr.u4k.11b6.12la.w2p.916.hnn.2c2.k.2.0.3.1.1.1.2.0.3.0.3.2.2.1.0.1.2.1.2.1.1.1.2.1.1.0.2.0.0.1.2.1.1.3.0.0.2.0.0.0.1.1.1.0.1.1.0.1.1.1"
				),
				reason:
					"an ordered root over a union whose arm projects a constant column three times, the order completed over (x1, x0): simplify's merge of two projections made the copies x0, x1 and x2 three outputs of the literal 0, which no equality pairs, so the union's equality of x1 and x2, a chain in the other arm, held in no form in this one, and the union's key was its whole heading once the compile's analysis annotated the DAG; the arm fixes both to one literal, which the union reads as their equality there (logical/props.ts armEquality, ir/keys.ts ArmEquality fixedAlike; N-FX)",
				since: "2026-12-09"
			},
			{
				token: ReplayToken(
					"test/unit/lower/rewrite/generated.test.ts#theComposedRewritePhasesPreserveTheDeliveredResultDemandSemanticSimplificationAndRelationalRewritesInASnapshotReadFiringEveryRuleFamily@small-stack:-:3.0.0.0.1.0.2.1.0.0.1.2.7.0.0.0.0.1.0.0.0.0.0.0.1.b.7.2.2.2.3.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.5.0.0.0.5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.1.0.0.5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.5.0.0.0.8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.4.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.1.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.5.0.0.0.3.0.0.0.0.0.1.0.1.0.3.1.0.1.0.1.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.1.0.0.0.1"
				),
				reason:
					"a take of one row ordered by no column over a semi-join of a region joining a one-code roster's occurrence to R0 at its key: the region had at most one row only through the roster's one fact, and the closed pass dropped the occurrence as a tautology, so once the compile's analysis annotated the DAG the take's order covered no key (lower/optimize/closed/index.ts fixedAt; lane R2-LOWER-SHAPES at 5653ad1d)",
				since: "2026-12-09"
			},
			{
				token: ReplayToken(
					"test/unit/lower/rewrite/generated.test.ts#theComposedRewritePhasesPreserveTheDeliveredResultDemandSemanticSimplificationAndRelationalRewritesInASnapshotReadFiringEveryRuleFamily@small-stack:-:1.1.0.1.2.0.0.0.0.0.0.0.0.0.0.0.0.0.3.5.b.2.3.1.0.0.8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.5.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.3.0.0.1.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.1.0.0.0.0.0.1.0.0.0.0.0.0.0.0.1.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1"
				),
				reason:
					"an ordered root over a projection of a semi-join of a group of a take, the order completed over (b): the identity projection collapsed into its input (lower/optimize/simplify/rules.ts collapseInto, which copies no metadata since 080526048) handed its readers an input whose keys only the pass's analysis states, and the passes ran one after another unannotated, as no compile runs them, so the order's input claimed no key it covers (N-ORACLE-REF, seed 0x8db7a451, case 1829; red from 080526048 on). Each pass's DAG is annotated as the compile annotates it (lower/optimize/pipeline.ts claimed, test/support/unit/lower/rewrite/support.ts runCompiled)",
				since: "2026-12-09"
			},
			{
				token: ReplayToken(
					"test/unit/lower/rewrite/generated.test.ts#theComposedRewritePhasesPreserveTheDeliveredResultDemandSemanticSimplificationAndRelationalRewritesInASnapshotReadFiringEveryRuleFamily@small-stack:-:3.1.0.2.0.4.0.3.4.7.5.3.7.e.0.2.p.e.0.0.0.4.4.3.2.4.d.1.0.1.1.2.2.3.5.4.0.2.e.8.1.0.3.1.5.3.5.2.b.3.6.2.2.2.d.1.7.0.7.3.4.5.8.3.b.0.e.2.e.3.5.3.0.2.0.0.f.2.5.b.0.f.0.2.2.f.3.f.0.f.3.9.1.4.2.0.4.2.2.1.2.1.7.0.7.1.4.1.8.2.1.2.4.d.0.0.2.a.3.0.2.8.2.0.1.8.1.9.2.1.1.1.9.2.1.0.b.0.c.1.5.1.9.3.2.3.3.6.3.3.8.1.0.1.d.0.9.3.9.1.d.2.0.0.6.9.1.4.0.0.3.1.1.5.0.a.3.2.1.a.0.4.e.2.a.0.8.3.4.1.f.0.a.0.0.2.1.2.2.d.0.e.3.5.1.5.1.7.1.3.1.e.1.1.0.4.0.2.c.3.7.3.c.2.b.3.4.3.a.3.0.3.2.9.1.f.2.f.3.d.1.1.0.8.3.5.1.b.2.4.1.d.1.e.2.c.3.b.3.e.2.a.1.e.3.3.1.7.0.1.b.1.1.0.3.6.3.9.3.0.0.c.1.6.4.9.0.2.7.f.2.9.7.d.0.5.3.a.2.1.0.5.1.4.3.6.3.1.4.2.0.0.1.0.6.2.2.0.6.0.1.0.d.1.7.0.0.0.6.3.1.2.0.1.2.1.0.1.3.0.3.0.1.0.9.0.3.l.0.1.1.1.1.2.1.0.3.1.1.1.2.17pd.1e9m.ymh.5j.1ek0.z8w.5jy.bl9.5.2.1.2.2.3.2.2.2.3.1.1.1.2.2.3.3.0.2.1.1.3.3.4.0.0.0.0.0.0.0.0.4.2.2.2.3.3.1.2.0.0.1.0.1.1"
				),
				reason:
					"an ordered root completed over (a), a key of a take over a match only through its equality a = b, b the stored key: the late fetch fetched a by b and left the equality behind, so once the compile's analysis annotated the DAG the fetch's rows had the key (b) alone and the order covered none (lower/optimize/late-fetch/index.ts relatedVars)",
				since: "2026-12-09"
			},
			{
				token: ReplayToken(
					"test/unit/lower/rewrite/generated.test.ts#theComposedRewritePhasesPreserveTheDeliveredResultDemandSemanticSimplificationAndRelationalRewritesInASnapshotReadFiringEveryRuleFamily@small-stack:-:2.0.b.1.0.2.4.0.7.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.2.1.2.8.5.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.5.0.0.0.5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.4.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.3.2.1.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.5.0.0.0.5.0.0.0.5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.1.1.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.3.1.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.1.0.0.0.1.0.3.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.1"
				),
				reason:
					"an ordered root over a union of an intersection's float a copied into x0 and x1 and of a union's rows projected to the literal 0 at both, ordered by x0: the checker completed the order under the analysis of the DAG as stated, where both arms hold x0 equal to x1, then the arms' merge restated each float through the canonical zero, canon(0) where the arm stated 0, which the analysis read as two computed outputs, so the union's key was its whole heading and the order handed to simplify covered none (check/complete.ts completeStated, check/merge.ts canonicalTerms; lane ORDERED-KEY, red from 51b1efb8 on)",
				since: "2026-12-10"
			},
			{
				token: ReplayToken(
					"test/unit/lower/rewrite/generated.test.ts#theComposedRewritePhasesPreserveTheDeliveredResultDemandSemanticSimplificationAndRelationalRewritesInASnapshotReadFiringEveryRuleFamily:-:1.0.0.1.1.2.0.1.1.1.0.0.0.0.1.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.0.0.0.2.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.5.0.0.0.5.0.0.0.5.0.0.0.5.0.0.0.5.0.0.0.5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.3.3.3.3.3.3.3.3.3.3.3.3.3.3.3.3.3.3.3.3.0.0.2.3.3.3.3.3.3.0.0.2.3.3.3.3.3"
				),
				reason: "a roster occurrence joined to a relation on its handle",
				since: "2026-10-29"
			},
			{
				token: ReplayToken(
					"test/unit/lower/rewrite/generated.test.ts#theComposedRewritePhasesPreserveTheDeliveredResultDemandSemanticSimplificationAndRelationalRewritesInASnapshotReadFiringEveryRuleFamily:-:1.0.0.0.1.2.0.0.0.0.0.0.1.0.3.0.0.1.0.0.0.1.0.0.0.1.0.0.0.1.0.0.1.0.2.0.1.0.2.0.1.0.2.0.1.0.2.0.0.2.0.3.0.2.0.3.0.2.0.3.0.2.0.3.0.0.3.0.0.1.0.0.0.1.0.0.0.1.0.0.0.1.0.0.1.0.2.0.1.0.2.0.1.0.2.0.1.0.2.0.0.2.0.3.0.2.0.3.0.2.0.3.0.2.0.3.0.0.3.0.0.1.0.0.0.1.0.0.0.1.0.0.0.1.0.0.1.0.2.0.1.0.2.0.1.0.2.0.1.0.2.0.0.2.0.3.0.2.0.3.0.2.0.3.0.2.0.3.0.0.3.0.0.1.0.0.0.1.0.0.0.1.0.0.0.1.0.0.1.0.2.0.1.0.2.0.1.0.2.0.1.0.2.0.0.2.0.3.0.2.0.3.0.2.0.3.0.2.0.3.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.2.3.3.3.3.3.3.3.3.3.3.3.3.3.3.3.3.3.3.3.3.0.0.2.3.3.3.3.3.3.0.0.2.3.3.3.3.3"
				),
				reason: "a filter equating two variables",
				since: "2026-10-29"
			},
			{
				token: ReplayToken(
					"test/unit/lower/rewrite/generated.test.ts#theComposedRewritePhasesPreserveTheDeliveredResultDemandSemanticSimplificationAndRelationalRewritesInASnapshotReadFiringEveryRuleFamily:-:1.0.0.0.2.1.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.3.3.3.3.3.3.3.3.3.3.3.3.3.3.3.3.3.3.3.3.0.0.2.3.3.3.3.3.3.0.0.2.3.3.3.3.3"
				),
				reason: "a match through a containment its foreign key makes redundant",
				since: "2026-10-29"
			},
			{
				token: ReplayToken(
					"test/unit/lower/rewrite/generated.test.ts#theComposedRewritePhasesPreserveTheDeliveredResultDemandSemanticSimplificationAndRelationalRewritesInASnapshotReadFiringEveryRuleFamily:-:1.0.0.0.1.2.0.0.0.0.0.0.1.0.3.0.0.1.0.0.0.1.0.0.0.1.0.0.0.1.0.0.1.0.2.0.1.0.2.0.1.0.2.0.1.0.2.0.0.2.0.3.0.2.0.3.0.2.0.3.0.2.0.3.0.0.3.0.0.1.0.0.0.1.0.0.0.1.0.0.0.1.0.0.1.0.2.0.1.0.2.0.1.0.2.0.1.0.2.0.0.2.0.3.0.2.0.3.0.2.0.3.0.2.0.3.0.0.3.0.0.1.0.0.0.1.0.0.0.1.0.0.0.1.0.0.1.0.2.0.1.0.2.0.1.0.2.0.1.0.2.0.0.2.0.3.0.2.0.3.0.2.0.3.0.2.0.3.0.0.3.0.0.1.0.0.0.1.0.0.0.1.0.0.0.1.0.0.1.0.2.0.1.0.2.0.1.0.2.0.1.0.2.0.0.2.0.3.0.2.0.3.0.2.0.3.0.2.0.3.0.0.0.2.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.3.3.3.3.3.3.3.3.3.3.3.3.3.3.3.3.3.3.3.3.0.0.2.3.3.3.3.3.3.0.0.2.3.3.3.3.3"
				),
				reason: "a filter on a group's key",
				since: "2026-10-29"
			},
			{
				token: ReplayToken(
					"test/unit/lower/rewrite/generated.test.ts#theComposedRewritePhasesPreserveTheDeliveredResultDemandSemanticSimplificationAndRelationalRewritesInASnapshotReadFiringEveryRuleFamily:-:1.0.b.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.3.2.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.b.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1"
				),
				reason:
					"a relation parameter's two facts (0, 0) and (0, -0), delivered as two rows, -0 and 0 two values as the reference states them (the census's run at 0ac7bde7, seed 0x0c41b3d4, case 3124): the comparison reads each stated cell as a set's member (reference/values.ts sameMember)",
				since: "2026-12-01"
			},
			{
				token: ReplayToken(
					"test/unit/lower/rewrite/generated.test.ts#theComposedRewritePhasesPreserveTheDeliveredResultDemandSemanticSimplificationAndRelationalRewritesInASnapshotReadFiringEveryRuleFamily@small-stack:-:1.0.c.0.1.3.0.0.0.d.0.0.0.0.0.0.0.0.0.0.2.3.2.1.2.3.1.0.0.0.0.0.0.0.0.0.0.7.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.1.0.0.0.1.2.0.5.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.1.1.0.0.3.0.0.0.0.0.1.0.5.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.1.f.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.2.3.1.1.0.0.0.0.0.0.0.0.b.2.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.2.0.0.1.0.0.1.0.0.1.0.0.0.0.0.0.0.0.1.0.0.1.1.0.0.0.0.0.0.0.1.0.1.0.3.0.0.0.0.0.0.1.1.0.0.0.0.1.1"
				),
				reason:
					"simplify composes two projections into one whose x0 and x1 hold one expression, the clamp of a group's sum, under a union whose other arm copies R0's key, ordered by (x0, tag) (the census's case 3206, first red at da5d2bda): the projection's equality of x0 and x1 joined its classes but not its closure, so its key [x0] was listed and not proved, and the union kept only [x0, x1, tag], which the completed order does not cover (logical/props.ts finish states each equality a node states, Equality statedAt)",
				since: "2026-12-10"
			}
		],
		kills: [
			{
				file: "packages/engine/src/logical/props.ts",
				original:
					"\t\t\t\t\t(o) => readsOneFact(o) && o.bindings.some((b) => b.var.name === c.name)\n",
				replacement: "\t\t\t\t\t() => reading.occurrences.every(readsOneFact)\n",
				why: "A region whose every occurrence reads no one fact is read as told apart as members alone: the kept case's fused region, its float a R0's keyed field beside an existential R0 and an unkeyed R3, claims no key, and the take's order covers none."
			},
			{
				file: "packages/engine/src/logical/props.ts",
				original: "\t\t\tconst paired = pairedEqualities(pairs, right)\n",
				replacement: "\t\t\tconst paired: ReadonlyArray<Equality> = []\n",
				why: "A semi-join carries no equality of its right's: the kept case's arm, an intersection made a semi-join on every column, holds c_2 and a_2 apart, and the order by x1 covers no key."
			},
			{
				file: "packages/engine/src/logical/props.ts",
				original: "\tconst literal = headLiteralOf(a, c)\n",
				replacement: "\tconst literal = undefined\n",
				why: "A union's arm makes two columns equal by a chain alone, never by fixing both to one literal: the kept case's arm of three literals 0 holds x1 and x2 equal in no form, and the order over (x1, x0) covers no key."
			},
			{
				file: "packages/engine/src/lower/optimize/closed/index.ts",
				original: "\tif (fact !== undefined && more.length === 0) {",
				replacement: "\tif (fact !== undefined && more.length < 0) {",
				why: "A one-fact roster's occurrence dropped as a tautology, its fact unstated: the kept case's region has its one row only through that fact, and the take ordered by no column over it is no total order."
			},
			{
				file: "test/support/unit/lower/rewrite/support.ts",
				original: "Arr.map(passes, (pass) => claimed(pass, analyses))",
				replacement: "passes",
				why: "The passes run one after another unannotated, as no compile runs them: the kept case's identity projection collapsed into its input hands the order an input that claims no key, and the DAG the pass rewrites hands on breaks the order's rule."
			},
			{
				file: "packages/engine/src/lower/optimize/late-fetch/index.ts",
				original: "v === undefined || related.has(v.id)",
				replacement: "v === undefined",
				why: "The late fetch fetches a column an equality relates to the stored key: the kept case's order is completed over a key only that equality gives, which the fetch's rows no longer have."
			},
			{
				file: "packages/engine/src/lower/optimize/pipeline.ts",
				original:
					"\t\t\tout.query.dag === input.query.dag\n\t\t\t\t? Result.ok(out)\n\t\t\t\t: Result.map(annotateQuery(out.query, analyses), (query) => ({\n",
				replacement:
					"\t\t\ttrue\n\t\t\t\t? Result.ok(out)\n\t\t\t\t: Result.map(annotateQuery(out.query, analyses), (query) => ({\n",
				why: "A pass's DAG handed on unannotated where the pass built a node: the kept case's collapsed identity projection's input claims no key, and the order over it breaks its rule; the compile's lowering reads the same claims."
			},
			{
				file: "test/support/unit/lower/rewrite/support.ts",
				original: "(key ? equal(a, b, type) : sameMember(a, b, type))",
				replacement: "equal(a, b, type)",
				why: "Every delivered cell compared by native equality, a float's -0 and 0 one: the kept case's two facts of a relation parameter, delivered as two rows, read as one row held twice (lane VALUE-ID)."
			}
		]
	})

/**
 * The composed rewrite phases preserve the delivered result the same in a transaction, where only immediate evidence
 * holds.
 *
 * Budget: 200 runs and 0 steered cases, what its suite stated before it became a property
 * (test/unit/lower/rewrite/generated.test.ts:576 at 8cad5bce, its runs and its coverage's cases).
 */
export const theComposedRewritePhasesPreserveTheDeliveredResultTheSameInATransactionWhereOnlyImmediateEvidenceHolds =
	exploreSteered({
		budget: { floor: 50, steered: 0 },
		passes: fullPipeline,
		evidence: "transaction",
		situations: [],
		aims: [],
		kept: [
			{
				token: ReplayToken(
					"test/unit/lower/rewrite/generated.test.ts#theComposedRewritePhasesPreserveTheDeliveredResultTheSameInATransactionWhereOnlyImmediateEvidenceHolds@small-stack:-:1.1.0.3.3.5.7.3.d.1.1.9.0.0.2.3.2.2.3.i.1.0.1.0.0.3.6.1.2.a.1.1.b.0.0.3.3.0.3.3.3.c.0.f.1.6.0.c.0.c.3.a.0.3.d.3.5.3.7.3.6.2.0.1.4.3.3.0.e.0.5.7.3.c.1.c.1.9.0.f.3.4.3.8.1.c.3.5.0.1.f.2.f.2.c.1.6.3.c.1.4.2.5.3.e.0.7.6.1.2.f.3.d.0.0.3.c.3.f.1.e.2.a.3.5.7.0.e.1.f.2.2.2.a.0.e.1.a.3.e.0.2.8.0.6.1.a.1.2.1.9.0.e.2.3.3.3.1.7.e.3.c.3.0.2.0.3.1.1.e.3.8.0.6.2.7.e.3.9.1.b.0.0.1.3.0.a.0.7.0.c.2.7.7.2.2.2.9.3.d.2.6.1.a.0.e.1.0.1.5.0.9.7.2.1.3.3.1.1.2.2.3.4.1.3.2.9.2.2.3.7.2.e.2.f.1.4.d.2.0.2.7.3.1.2.9.3.c.3.c.1.6.1.5.0.4.a.1.8.7.e.2.3.6.2.1.5.4.2.1.7.7.7.0.7.5.4.0.3.3.2.4.5.2.5.0.7.2.f.2.1.2.4.1.c.3.8.0.b.0.4.1.2.0.2.9.0.0.1.1.3.d.0.9.3.8.2.6.8.7.b.0.0.7.e.2.6.3.0.3.5.7.4.3.7.0.5.1.7.1.9.1.1.2.7.3.0.3.9.6.5.1.9.0.6.3.0.4.0.3.5.1.6.1.3.4.4.0.1.4.4.0.0.1.0.0.0.f.1.b.3.0.6.8.6.7.1.1.6.7.1.3.7.4.2.5.7.4.3.7.2.2.2.7.1.8.1.1.0.2.1.6.2.7.4.e.1.0.4.5.2.7.4.8.2.0.5.f.3.0.6.8.1.3.3.4.2.7.1.5.1.1.3.9.0.2.2.f.1.0.3.0.2.a.3.0.9.5.7.3.2.2.c.2.2.5.1.2.1.1.a.1.1.1.4.3.8.6.4.1.0.0.2.1.1.2.0.0.0.1.3.0.2.5.0.6.2.0.3.3.3.6.6.7.4.0.3.8.1.1.0.8.0.5.3.c.3.9.3.e.1.4.f.1.4.3.0.1.2.0.8.0.d.0.9.3.7.3.3.d.3.8.0.1.3.3.2.a.2.6.3.f.2.7.0.3.7.1.f.2.6.1.8.3.7.1.8.1.1.0.4.0.5.6.5.8.2.1.1.1.2.0.0.b.2.7.2.6.3.7.7.b.2.0.2.6.1.0.0.0.4.3.1.9.3.6.3.0.4.7.1.5.4.0.2.5.2.1.3.6.5.2.2.1.2.3.1.c.0.9.7.6.3.5.1.a.2.7.0.7.2.6.0.1.1.4.5.4.0.0.1.4.w.0.2.6.2.e.0.0.3.0.6.2.0.0.4.1.5.2.1.6.2.5.1.1.4.1.8.1.5.3.6.3.8.0.b.2.8.6.3.0.3.2.1.3.0.0.4.4.7.2.8.2.5.3.0.0.7.1.8.0.a.1.2.3.3.2.7.6.f.1.0.1.a.o.0.1.4.0.3.2.1.1.3.4.0.3.6.5.1.3.2.c.0.6.6.1.3.4.2.6.1.1.5.d.1.3.1.5.0.3.2.d.1.2.6.d.0.0.0.e.2.9.2.c.1.0.1.2.0.7.4.e.3.3.3.1.0.7.2.6.1.c.1.9.2.0.1.0.2.0.0.6.3.f.0.2.d.2.7.0.9.3.b.0.3.1.4.2.6.3.2.2.5.0.0.1.3.6.1.c.2.3.4.e.2.3.3.6.1.4.3.8.0.8.0.3.3.1.1.1.0.2.d.f.3.4.6.6.1.0.2.1.1.3.13al.1eke.191r.19zk.9cs.xfg.nfp.mfs.c.2.1.3.3.2.1.1.3.1.3.3.1.1.1.1.2.1.2.1.3.3.1.2.1.0.3.0.2.3.0.0.4.2.2.3.2.2.0.2.1.1.1.1.1.0.0.0.1.0.1.1.0.0.1.1.0.0.0.0.0.0.1.1.0.1.0"
				),
				reason:
					"a take ordered over R0's (a, b, c) and R1's a_2 alone, beside an input set, of a region joining R1 to R0 at R0's primary key: R0's key a gave R1's row its b and c, and the eliminate pass dropped R0's occurrence through R1's containment into it, so once the compile's analysis annotated the DAG nothing keyed R1's (a_2, b_2, c_2) by a_2 and the order covered no key; R1 is keyed by a_2 through its containment, immediate, its dependency stated where the analysis's evidence admits it (logical/props.ts containedDependencies, logical/annotate.ts loweringEvidence; N-FX)",
				since: "2026-12-09"
			},
			{
				token: ReplayToken(
					"test/unit/lower/rewrite/generated.test.ts#theComposedRewritePhasesPreserveTheDeliveredResultTheSameInATransactionWhereOnlyImmediateEvidenceHolds@small-stack:-:2.0.c.1.2.1.0.2.e.4.1.d.2.c.9.1.6.1.2.2.1.f.0.0.1.1.0.2.1.2.2.3.2.1.1.1.0.1.1.6.7.1.0.3.1.3.a.2.8.2.d.2.d.1.1.0.3.0.1.7.3.5.3.9.2.6.1.3.0.d.0.c.1.3.9.2.d.3.2.1.d.0.8.3.4.3.c.3.e.2.7.3.2.f.2.e.3.4.3.2.0.4.2.2.1.2.0.2.4.2.7.1.e.1.9.2.5.1.6.1.c.0.5.2.6.a.3.9.3.a.3.7.1.a.2.c.2.6.1.2.3.4.1.5.1.f.0.a.3.0.1.a.0.2.1.9.0.7.1.4.1.8.0.5.1.6.3.6.2.c.2.0.1.7.3.1.1.1.6.e.0.0.3.9.0.6.3.5.1.0.2.b.1.4.0.0.f.1.7.2.2.3.0.0.e.2.a.1.b.3.b.0.4.2.0.3.0.9.0.e.2.d.2.d.1.2.3.7.0.7.d.3.5.0.2.2.2.2.b.3.9.3.6.3.4.3.6.4.0.8.0.9.1.d.1.b.2.9.2.4.3.8.3.5.c.0.4.0.6.1.7.0.7.2.c.0.0.0.d.3.1.0.7.3.a.2.5.3.1.4.8.3.6.1.3.0.8.3.5.2.b.3.0.7.d.1.3.4.3.1.2.6.9.0.1.2.5.2.2.0.1.5.4.2.9.0.5.2.0.1.7.0.5.0.4.1.6.5.0.2.0.2.2.6.4.2.7.7.c.0.2.2.d.2.4.4.4.0.6.3.1.1.7.1.3.1.1.5.1.2.0.0.6.2.3.3.9.5.0.1.4.1.5.3.0.7.3.0.2.3.8.0.8.3.6.3.0.4.7.0.c.2.8.0.3.0.9.5.8.2.4.6.b.0.8.5.d.2.6.7.3.0.1.2.6.3.0.2.0.0.0.0.0.1.0.0.e.1o.0.2.1.3.d.0.3.1.3.0.5.6.7.3.1.3.5.b.1.3.5.1.3.5.3.2.2.8.3.a.1.3.4.0.2.0.7.5.7.a.2.8.1.c.1.0.7.e.3.9.1.6.1.1.2.c.3.7.0.0.1.1.6.9.2.f.2.2.0.d.3.1.5.5.3.8.5.8.2.5.0.5.2.5.6.f.2.0.0.1.0.0.0.2.0.4.f.3.1.4.2.0.5.0.1.0.5.2.7.0.1.1.0.2.f.6.0.1.0.d.2.3.0.1.0.c.1.4.5.0.1.0.0.4.2.6.1.0.1.1.5.1.1.0.d.2.5.0.0.0.9.3.0.4.4.2.1.4.5.1.5.2.1.1.0.0.c.1.2.1.0.0.e.2.0.0.0.1.0.4.1.3.d.3.2.1.1.0.f.3.c.a.3.2.2.8.5.9.2.2.5.2.3.7.3.2.3.7.3.c.0.2.3.4.3.8.3.6.2.1.7.0.3.0.1.1.4.e.2.0.1.f.3.6.5.4.2.4.7.6.3.6.2.9.1.2.3.4.0.0.2.5.5.7.3.7.0.a.0.2.5.9.0.2.0.3.1.4.5.1.2.0.0.8.k.0.2.0.4.7.5.f.1.1.7.1.0.0.2.2.1.5.1.1.4.3.0.1.0.0.yxs.1ai2.wen.1261.qsc.11eo.6fa.8vf.4.2.2.1.1.2.0.0.3.0.0.3.2.3.1.0.0.3.2.0.1.3.3.3.2.2.2.3.2.2.2.1.2.2.2.2.1.1.2.2.1.1.1.1.0.1.1.1.1.1.0.1.1.1.1.1"
				),
				reason:
					"an ordered root over a union whose arm projects one computed column three times, the order completed over (x0, tag): simplify's merge of two projections stated the copies x0, x1 and x2 of y0 as three outputs of the one expression y0 computed, which the analysis held no equal, so the arm's key was its whole heading and the order covered no key once the compile's analysis annotated the DAG (logical/props.ts projectProps, the computed outputs of one expression; N-FX, from R2-LOWER-SHAPES's run at c3b60c87)",
				since: "2026-12-09"
			},
			{
				token: ReplayToken(
					"test/unit/lower/rewrite/generated.test.ts#theComposedRewritePhasesPreserveTheDeliveredResultTheSameInATransactionWhereOnlyImmediateEvidenceHolds@small-stack:-:1.0.0.0.1.2.0.0.0.0.0.1.0.0.0.0.0.0.0.3.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.2.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.3.0.0.0.0.0.0.0.0.1.0.3.0.0.0.0.0.0.1.1.1"
				),
				reason:
					"the same, in a transaction: an order completed over a key its input proves only once the pass's analysis states it (N-ORACLE-REF, seed 0x738b6c5f, case 303). Each pass's DAG is annotated as the compile annotates it (lower/optimize/pipeline.ts claimed)",
				since: "2026-12-09"
			},
			{
				token: ReplayToken(
					"test/unit/lower/rewrite/generated.test.ts#theComposedRewritePhasesPreserveTheDeliveredResultTheSameInATransactionWhereOnlyImmediateEvidenceHolds@small-stack:-:1.1.0.1.4.0.0.0.0.0.0.1.8.0.0.0.0.0.0.0.0.7.2.2.3.b.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.7.0.0.0.0.0.0.0.0.0.0.0.0.1.0.2.0.0.b.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.f.0.0.0.0.1.1.0.0.0.1.0.0.0.0.0.0.2.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1"
				),
				reason:
					"a take of a three-occurrence match whose stage key's stated column the late fetch narrows away, held through another of its minimal keys (the S-LOWER fuzz's red REWRITE-TAKE-ORDER): the fetch keeps the key, so the validator finds the second firing's take totally ordered",
				since: "2026-12-07"
			}
		],
		kills: [
			{
				file: "packages/engine/src/logical/props.ts",
				original: "\t\t\t\t\t\t...contained\n",
				replacement: "",
				why: "A Base states none of the dependencies its containments give it: the kept case's R1, its row one of R0's, keyed by a_2 through R0's key a, is keyed by its whole heading once the eliminate pass drops R0's occurrence, and the take's order covers no key."
			},
			{
				file: "packages/engine/src/logical/props.ts",
				original: '\t\t\tequal.push(statedEquality(first, o.name, { kind: "sameValue" }))\n',
				replacement: "",
				why: "Outputs of one value held no equal: the kept case's arm projects y0's expression three times, its key its whole heading, and the order over (x0, tag) covers none."
			}
		]
	})

/**
 * The mutant suite's counterexample shapes, each root's cases through the composed pipeline in a snapshot read.
 *
 * Budget: 120 runs and 0 steered cases, what its suite stated before it became a property
 * (test/unit/lower/rewrite/generated.test.ts:603 at 8cad5bce, its runs and its coverage's cases).
 */
export const theMutantSuitesCounterexampleShapes = family(
	Rec.map(
		{
			projectionsThatDropKeys: {
				root: projectRoot,
				kept: [],
				kills: []
			},
			keyedJoins: {
				root: keyedJoinRoot,
				kept: [],
				kills: []
			},
			fanoutJoins: {
				root: fanoutJoinRoot,
				kept: [],
				kills: []
			},
			existentialWitnesses: {
				root: witnessRoot,
				kept: [],
				kills: [
					{
						file: "packages/engine/src/sql/naming.ts",
						original:
							'\toperand.kind === "core" ? renameCore(operand, heading) : renameSelect(operand, heading)',
						replacement:
							'\toperand.kind !== "core" ? renameCore(operand, heading) : renameSelect(operand, heading)',
						why: "Operator mutant a9c352994a at packages/engine/src/sql/naming.ts:263 in renameOperand: `===` becomes `!==`; the property fails (the census, lane TESTPOLICY2)."
					}
				]
			},
			groups: {
				root: groupRoot,
				kept: [],
				kills: []
			},
			projectionsBeforeAFold: {
				root: projectGroupRoot,
				kept: [],
				kills: []
			},
			taggedUnions: {
				root: taggedUnionRoot,
				kept: [],
				kills: [
					{
						file: "packages/engine/src/sql/transform.ts",
						original: 'return this.setOp(b)\n\t\t\tcase "select":\n\t\t\t\treturn this.select(b)',
						replacement:
							'return this.select(b)\n\t\t\tcase "select":\n\t\t\t\treturn this.setOp(b)',
						why: 'Operator mutant 01b09889e6 at packages/engine/src/sql/transform.ts:634 in <module>: `return this.setOp(b)    case "select":     return this.select(b)` becomes `return this.select(b)    case "select":     return this.setOp(b)`; the property fails (the census, lane TESTPOLICY2).'
					}
				]
			},
			untaggedUnions: {
				root: untaggedUnionRoot,
				kept: [],
				kills: []
			},
			boundsUnderEXISTS: {
				root: existsOverTakeRoot,
				kept: [
					{
						token: ReplayToken(
							"test/unit/lower/rewrite/generated.test.ts#theMutantSuitesCounterexampleShapes/boundsUnderEXISTS@small-stack:-:1.d.0.1.5.0.0.0.0.0.h.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.5.0.0.0.5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.5.0.0.0.5.0.0.0.0.0.0.0.1.0.2.1.9.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0"
						),
						reason:
							"an EXISTS over a take whose join pairs two of its right columns with one left column: the pair's dependency stated that left column twice, a key proof stating a column twice, which the DAG description refuses (distinct key columns) once the compile's analysis annotates the DAG (logical/props.ts pairedDependencies)",
						since: "2026-12-09"
					}
				] as const,
				kills: [
					{
						file: "packages/engine/src/logical/props.ts",
						original: "\t\tconst from = [...new Set(paired)]\n",
						replacement: "\t\tconst from = paired\n",
						why: "A left column two right columns pair with stated twice in the pair's dependency: the kept case's key proof states it twice, and the DAG description refuses it."
					},
					{
						file: "packages/engine/src/ir/fold.ts",
						original: "\t\t\tif (next.done === true) {",
						replacement: "\t\t\tif (next.done !== true) {",
						why: "Operator mutant 2b80db5b5f at packages/engine/src/ir/fold.ts:46 in <module>: `===` becomes `!==`; the property fails (the census, lane TESTPOLICY2)."
					}
				]
			}
		},
		({ root, kept, kills }) =>
			exploreCases({
				budget: { floor: 30, steered: 0 },
				cases: rootedCaseGen(root, defaultGenConfig),
				passes: fullPipeline,
				evidence: "snapshot",
				situations: [],
				kept,
				kills
			})
	)
)
