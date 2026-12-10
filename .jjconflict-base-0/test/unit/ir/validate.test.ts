/**
 * The DAG validator (test/support/oracle/dag-validate.ts validateTable and dagProblems), the checker every artifact this
 * package builds is held to, over the every-kind fixture, generated DAGs and their live variants, each broken by one
 * named corruption (test/unit/ir/corruptions.ts) at any of its sites.
 *
 * - A live DAG and every live variant of it is accepted and comes back validated.
 * - A corrupted one is a defect naming the first problem the validator reports, its place's label and path and its
 *   rule, and the problem its site expects is among those reported, at the corruption's place or within it: a problem
 *   under the corruption's own rule; under another the site names, where breaking its own breaks that one and the
 *   validator holds its own nowhere else; or the shape stage's refusal, where the value breaks the table's shape.
 *
 * Oracle: each corruption's rule restated over the table, and the place it breaks, compared by label and path.
 *
 * Features: live, every corruption's rule, every node kind a live DAG holds, and the live variant a case drew.
 */

import { type Reached } from "@bjornpagen/testing/features"
import { steeredAtList } from "@bjornpagen/testing/gen"
import { corruptedFeature } from "@bjornpagen/testing/lsw"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Record as Rec } from "effect"
import {
	dagAims,
	type DagFeature,
	dagSituations,
	drawnCase,
	judged
} from "#test/unit/ir/validate.fixtures.ts"

/**
 * ValidateDag accepts every live DAG and its live variants, and raises a defect for each one a corruption breaks at
 * any site.
 *
 * Its space is aimed (validate.fixtures.ts dagAims): a steered case whose turn aims at a pending situation is the
 * every-kind fixture, live or broken under the rule aimed at, so the steered phase reaches every situation the floor
 * left in at most as many cases as there are situations.
 *
 * @limitKind derived
 * @owner test/unit/ir/validate.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 38, a quarter of 150, what its suite stated before it became a property
 *   (test/unit/ir/validate.test.ts:307 at 8cad5bce); steered, one case per situation: each steered case reaches the
 *   situation its turn aims at by construction (dagAims, an aim for every situation, which dagSituations lists), and
 *   the runner's turns aim a window's cases at distinct pending situations (the toolchain's features.ts Turns), so no
 *   situation is pending after as many steered cases as there are situations, where 600 was the suite's measured
 *   coverage count
 */
export const validateDagAcceptsEveryLiveDAGAndItsLiveVariantsAndRaisesADefectForEachOneACorruptionBreaksAtAnySite =
	property.explore(steeredAtList(drawnCase, dagAims), {
		needs: {},
		budget: { floor: 38, steered: dagSituations.length },
		situations: dagSituations satisfies ReadonlyArray<Reached<DagFeature>>,
		check:
			(_, n: Case<DagFeature>) =>
			({ live, corrupted: c }) =>
				Effect.sync(() => {
					if (live.variant.kind === "at") {
						n.note(`variant ${live.variant.at}`)
					}
					n.note(corruptedFeature(c))
					const validated = judged(c)
					for (const node of validated === undefined ? [] : Rec.values(validated.nodes)) {
						n.note(`node ${node.kind}`)
					}
				}),
		oracle: {
			kind: "second-implementation",
			name: "each corruption's rule restated over the table"
		},
		kept: [],
		kills: [
			{
				file: "test/support/oracle/dag-validate.ts",
				original: "\t\t\t\tif (seen.has(o.source)) {",
				replacement: "\t\t\t\tif (seen.size < 0) {",
				why: "The validator admits a region reading a column of a source two of its occurrences scan, whose row an expression of the region names by that source's id alone, and the corruption twinning a region's first occurrence under a constant reading its source goes unreported."
			},
			{
				file: "test/support/oracle/proof.ts",
				original: "\tArr.every(premises, (p) => premiseGrounded(p, site))",
				replacement: "\ttrue",
				why: "The proof kernel judges an operation's premises as given again, never grounding them in its operands (neon-r2 h-oracle-core#3): a domain cast's checked premise restated as checked by a literal its column operand is not, or a fact of a column sourced from a literal's value, stands, and the corruption restating a premise its operand does not ground goes unreported."
			},
			{
				file: "test/support/oracle/dag-validate.ts",
				original: "\treturn admitted && carrierOf(type) === signature.result",
				replacement: "\treturn signature.operands.length >= 0",
				why: "The validator types no operation or cast against its overload again (neon-r2 h-oracle-core#4): an operation retyped to a carrier its overload does not give stands, and the corruption retyping an operation goes unreported."
			},
			{
				file: "packages/engine/src/ir/expr.ts",
				original: `\t\t\treturn inRange(literal.value, range) ? undefined : \`\${literal.value} lies outside \${carrier}\``,
				replacement: "\t\t\treturn undefined",
				why: "An integer literal past its carrier is admitted (ir/expr.ts literalProblem), the half of lane CATCH's arm-swap (grizzle 0baff5d6) a module can load under, since its other half, a literal within its carrier refused, refuses every schema at its load: the corruption's 2^70 goes unreported."
			}
		]
	})
