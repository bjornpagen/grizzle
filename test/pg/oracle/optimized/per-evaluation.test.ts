/**
 * The optimized lowering against the conservative lowering on the optimizer's population with the per-evaluation shapes
 * (gen/case.ts perEvaluationGenConfig): correlated takes, correlated variables and lateral constants reading an earlier
 * source, shared right sides, beside the nested attachment chains every attach root may draw, each level under its own
 * per-parent take, among them a child that reads its parent with an attachment of its own, whose key set reads children
 * keyed within one parent only. Its facts hold within one evaluation of a correlated subtree only. Each case runs under a plan
 * perturbation drawn with it (test/support/oracle/perturb.ts), under the optimized artifact compiled for the `snapshot`
 * context against the installation's own evidence catalog, against the conservative lowering (support.ts). Its escaped counterexamples are recorded beside its population and kept by their tokens
 * (per-evaluation.fixtures.ts escapedCounterexamples). No
 * generated term raises (every partial operation is guarded, gen/compute.ts), so an execution error of any form is a
 * defect.
 *
 * Oracle: the conservative lowering's raw text sets, no repeated row on the optimized side.
 *
 * Features: the population's required features (suite.ts and the file's own), "a fold key correlated with two parent
 * columns" among them, which a case whose turn aims at it reaches by the case built to (suite.ts foldKeyTwiceGen).
 */
import type { Reached } from "@bjornpagen/testing/features"
import { recorded } from "@bjornpagen/testing/gen"
import { ReplayToken } from "@bjornpagen/testing/property"
import { Function } from "effect"
import { aimedAt, stratified } from "#test/pg/oracle/optimized/aims.ts"
import {
	escapedCounterexamples,
	perEvaluationRequired
} from "#test/pg/oracle/optimized/per-evaluation.fixtures.ts"
import { differentialProperty, type OptimizedFeature } from "#test/pg/oracle/optimized/suite.ts"
import { perEvaluationGenConfig, queryCaseGen } from "#test/support/oracle/gen/case.ts"

/** The optimized lowering agrees with the conservative on the optimizer's population with per-evaluation shapes, raw text sets, with no repeated row. */
export const perEvaluation = differentialProperty(
	aimedAt(
		recorded(stratified(queryCaseGen(perEvaluationGenConfig)), escapedCounterexamples),
		perEvaluationRequired
	),
	Function.identity,
	{
		situations: perEvaluationRequired satisfies ReadonlyArray<Reached<OptimizedFeature>>,
		/**
		 * Its witness budget: one floor case, and a steered case per situation, each aimed at it.
		 *
		 * @limitKind derived
		 * @owner test/pg/oracle/optimized/per-evaluation.test.ts perEvaluation
		 * @unit cases
		 * @scope one search of this property: `floor` cases of its floor stream; `steered` the most its steered phase runs
		 *   while a required situation is unreached
		 * @derivation floor 1, unchanged: the cull rule's measure (grizzle main, 2026-11-23, lane CULL-ORACLE) found 1 keeps
		 *   a floor case each run, and the floor is no coverage of a situation. steered, one case per situation: each steered
		 *   case reaches the situation its turn aims at on every draw (aims.ts situationAims, a total map over every
		 *   optimized differential's situations, so a situation with no aim does not compile), and the runner's turns aim a
		 *   window's cases at distinct pending situations, so no situation is pending after as many steered cases as there
		 *   are situations, where the steered phase ran to the measured 1,250 cap while its kept cases, not its steered phase, held its kills
		 */
		budget: { floor: 1, steered: perEvaluationRequired.length },
		kept: [
			{
				token: ReplayToken(
					"test/pg/oracle/optimized/per-evaluation.test.ts#perEvaluation:-:0.0.1.0.0.2.1.0.0.1.0.0.1.3.0.0.0.j.0.0.0.0.0.0.0.0.0.2.2.1.1.9.2.3.3.0.0.4.0.0.0.0.0.7.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.guu.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.2.0.2.1.1.0.0.1.2.0.0.0.1.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.1.0.0.3.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.0.0.0.0.1.1.1.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"a step whose correlation reads a column of a row before it no variable is bound to, at rows that repeat its key: its key set would hold no class of that column, so it is read where it stands; read at the key set all the same its lowering refuses it (MalformedDescription, a column of a node in scope)",
				since: "2026-12-10"
			},
			{
				token: ReplayToken(
					"test/pg/oracle/optimized/per-evaluation.test.ts#perEvaluation:-:0.0.1.0.0.0.1.5.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.1.5.b.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.a.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.3.a.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.7.0.0.0.7.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.7.0.0.0.7.0.0.0.7.0.0.0.0.0.0.0.0.0.1.0.0.0.1.0.0.0.0.1.2.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.1.0.0.0.0.0.0.0.1.0.0.1.b.8.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.3.0.0.1.0.1.1.0.1.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.3.0.0.3.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"a correlated EXISTS whose right side's region reads a step at rows that repeat its key: read at a key set there, its WITH stopped PostgreSQL pulling the sub-link up and was derived again at each row it read (the sub-link audit, statementPlan)",
				since: "2026-12-10"
			},
			{
				token: ReplayToken(
					"test/pg/oracle/optimized/per-evaluation.test.ts#perEvaluation:-:1.0.0.0.0.0.0.0.0.1.0"
				),
				reason:
					"an occurrence binding a variable another binds too, whose source the other's constant reads",
				since: "2026-11-04"
			},
			{
				token: ReplayToken(
					"test/pg/oracle/optimized/per-evaluation.test.ts#perEvaluation:-:2.0.0.0.0.0.0.0.0.1.0"
				),
				reason: "an occurrence binding nothing, whose source another occurrence's constant reads",
				since: "2026-11-04"
			},
			{
				token: ReplayToken(
					"test/pg/oracle/optimized/per-evaluation.test.ts#perEvaluation:-:3.0.0.0.0.0.0.0.0.1.0"
				),
				reason: "a semi-join of a group with itself on two of its grouping columns",
				since: "2026-11-04"
			},
			{
				token: ReplayToken(
					"test/pg/oracle/optimized/per-evaluation.test.ts#perEvaluation:-:4.0.0.0.0.0.0.0.0.1.0"
				),
				reason:
					"page/generated-optimized, TEST_SEED=28094260: a nested key set over children keyed within one parent only",
				since: "2026-11-11"
			},
			{
				token: ReplayToken(
					"test/pg/oracle/optimized/per-evaluation.test.ts#perEvaluation:-:5.0.0.0.0.0.0.0.0.1.0"
				),
				reason:
					"TEST_SEED=1951254937, case 107, shrunk by hand: a fold attached on two pairs that name one key of it",
				since: "2026-11-14"
			},
			{
				token: ReplayToken(
					"test/pg/oracle/optimized/per-evaluation.test.ts#perEvaluation:-:6.0.0.0.0.0.0.0.0.1.0"
				),
				reason:
					"seed 0x6e1e5955, case 469, built by hand: a region another reads laterally, held where its reader reads it",
				since: "2026-11-21"
			},
			{
				token: ReplayToken(
					"test/pg/oracle/optimized/per-evaluation.test.ts#perEvaluation:-:7.0.0.0.0.0.0.0.0.1.0"
				),
				reason:
					"built by hand beside key-sets' rotating 0x9368d051 case 35: a chain's take of two rows per parent, which cannot lead the chain as a one-row take would, correlated to a column of the closed relation it leads with that no variable is bound to, so its key set holds no class of it, read per row (lower/shapes/region keyScope), where read at its key set the optimized lowering would refuse it",
				since: "2026-11-26"
			},
			{
				token: ReplayToken(
					"test/pg/oracle/optimized/per-evaluation.test.ts#perEvaluation:-:8.0.0.0.0.0.0.0.0.1.0"
				),
				reason:
					"built by hand from the sixth: its tested region, its first region read once more by a region of its own, read twice by one region beside R0, shared as a CTE of the statement, the first region held inside that CTE's body (cte-policy holderOf's first holder); the sixth reaches that branch no more, its tested region read once, inline, holding no CTE either way",
				since: "2026-11-26"
			},
			{
				token: ReplayToken(
					"test/pg/oracle/optimized/per-evaluation.test.ts#perEvaluation:-:9.0.0.0.0.0.0.0.0.1.0"
				),
				reason:
					"seed 0x65864fa3, case 4, built by hand: an attachment's child region whose occurrence holds a constant at another occurrence's column, beside two regions correlated to that occurrence's source",
				since: "2026-12-01"
			},
			{
				token: ReplayToken(
					"test/pg/oracle/optimized/per-evaluation.test.ts#perEvaluation:-:a.0.0.0.0.0.0.0.0.1.0"
				),
				reason:
					"seed 0x61837f8b, case 457, built by hand: a closure whose base, read at each row of its working table, is an existence test whose right side holds a set, read as a set where the test stands",
				since: "2026-12-05"
			},
			{
				token: ReplayToken(
					"test/pg/oracle/optimized/per-evaluation.test.ts#perEvaluation:-:0.0.1.0.0.0.1.1.0.0.0.0.1.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.4.c.b.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.2.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.1.4.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.1.3.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"lane S-LOWER's fuzz: a closure whose base region equates a column of R0 to a correlated region's output that a correlation alone values, R0's column of the occurrence it is correlated with; the step reads the base at the row it joins, so the correlated region is restricted at that output too",
				since: "2026-12-08"
			}
		],
		kills: [
			{
				file: "packages/engine/src/lower/conservative/context.ts",
				original:
					'\t\treturn this.#scope.within === "statement"\n\t\t\t? { kind: "query", table: freshCtes() }\n\t\t\t: { kind: "correlated" }\n',
				replacement: '\t\treturn { kind: "query", table: freshCtes() }\n',
				why: "A query inside a sub-link opens a WITH of its own (context.ts openCtes), so a region inside one reads a step at a key set: the kept correlated EXISTS holds the key set's WITH, which PostgreSQL derives again at each row the sub-link reads, refused by the sub-link audit."
			},
			{
				file: "packages/engine/src/lower/shapes/region/index.ts",
				original:
					"\treturn correlationOf(region, o).some((v) => v === undefined || keyOf(v) < 0)\n\t\t? undefined\n\t\t: (scope, at) =>",
				replacement: "\treturn (scope: Env, at: ReadonlyArray<Expr>): Env =>",
				why: "A source whose correlation reads a column of the region its key set holds no class of read at the key set all the same: the kept take's correlation reads the lead's p1, which no variable is bound to, where only the key is in scope, and the optimized lowering refuses the query."
			},
			{
				file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
				original: "\t\t\tif (read.size === 0) {\n\t\t\t\tbreak\n\t\t\t}\n",
				replacement: "",
				why: "A node that reads no outer value is held in the outermost region on its chain of dominators: the eighth kept case's first region is held in the root region's query while every read of it stands in the body of the CTE the statement shares its tested region as, out of its reach, which the printer refuses."
			},
			{
				file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
				original: "\treturn e.deps.nodes.every((n) => !locals.has(n))",
				replacement: "\treturn e.deps.nodes.every((n) => n !== region.id)",
				why: "A constant reading another occurrence's column counted as an outer row's: the ninth kept case's child region is read at a correlated site whose restriction, that constant, is lowered where only the attachment's parent is in scope, and the optimized lowering refuses the query."
			},
			{
				file: "packages/engine/src/lower/shapes/region/index.ts",
				original: "classOf(c.v) === classOf(v) ? [{ type: v.type, column: c.e, at }] : []",
				replacement: "[]",
				why: "A restricted class's variable its correlation alone values held at no value: the kept closure's step reads its base region at the row it joins, the correlated region inside it restricted at its output a_2, which no occurrence binds, so a_2 stands at no value and the base's equality of it to R0's column is lost, and the optimized step returns (0, 1) and (1, 0), which the conservative lowering does not."
			}
		]
	}
)
