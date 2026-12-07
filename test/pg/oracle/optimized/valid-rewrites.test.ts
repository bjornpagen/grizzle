/**
 * The mutant suite's valid transformation V1, a DISTINCT elided where a projection retains a primary key, is performed
 * by the optimized lowering, which its certificate (R17.elide.retainedPrimaryKey) asserts.
 *
 * It runs on the generated population rooted at a projection (test/support/oracle/mutants cases.ts projectRoot, dense
 * facts) through the optimized differential, so every case also agrees with the conservative lowering in raw sets with
 * no repeated row. Some case records the certificate, and some records it of the optimized query's root (the property's
 * required situations); wherever the root carries it, the root's query, the derived table the delivered statement reads
 * its rows from, closes its own core with no set boundary (a DISTINCT or a grouped set of facts), read from the AST,
 * never from the text, which flattens a plain query into its reader: the root realized plain stands as its own query
 * where the conservative lowering's DISTINCT stood. A count of the boundaries of the whole statements proves nothing of
 * an elision: the optimized lowering's shapes read nodes at key sets the conservative lowering states as memberships, a
 * key set's CTE and a driven semi-join's keys each a DISTINCT of their own. That the optimizer reaches the other valid
 * transformations' certificates (V2 combinedJoinKeys, V3 R02.existence, V5 R17.unionAll, V6 R17.recursiveTerms) is the
 * optimizer population's required situations (optimizer.test.ts, suite.ts generatedRules).
 *
 * Oracle: the conservative lowering's raw text sets, and V1's certificate read against the root's query in the delivered
 * statement's AST.
 *
 * Features: V1's certificate recorded, and recorded of the root.
 */
import { type Case as PropertyCase, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import {
	agrees,
	baselineIsSet,
	differentialCase,
	plainDifferential,
	printDifferential
} from "#test/pg/oracle/optimized/support.ts"
import {
	atRoot,
	projectedCases,
	elidedRoot,
	retainedPrimaryKey,
	setBoundary,
	type ValidFeature
} from "#test/pg/oracle/optimized/valid-rewrites.fixtures.ts"
import { namedPlacement, oracleProperty, PropertyFailed } from "#test/support/oracle/runner.ts"

const validSituations = [
	retainedPrimaryKey,
	atRoot,
	"R17.placement"
] as const satisfies ReadonlyArray<ValidFeature>

/**
 * V1 is performed and certified on its mutant's population: no set boundary closes the root's query's own core wherever
 * its certificate names the root.
 */
export const retainedPrimaryKeyElided = oracleProperty(
	projectedCases,
	{
		situations: validSituations,
		perturb: "all",
		oracle: {
			kind: "second-implementation",
			name: "the conservative lowering's raw text sets, and V1's certificate read against the root's query in the delivered statement's AST"
		},
		kept: [
			{
				token: ReplayToken(
					"test/pg/oracle/optimized/valid-rewrites.test.ts#retainedPrimaryKeyElided:-:1.0.0.4.1.0.0.0.0.0.0.0.4.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.3.0.0.0.0.0.0.1.1.1.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.6.1.0.7.0.0.0.0.9.0.c.2.5.6.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.5.0.0.0.0.0.0.0.0.0.0.0.0.9.0.2.3.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"R1(a, b, c, d) keyed by a, a semi-join of R1 at d = p1 with R1 at d = p2 x R1, the left's a at the first a, projected to a (seed 0x734407dd, case 132): V1 names the root, a semi-join its right side drives, whose statement reads a key set's CTE, the right side's keys at it and the driven keys' DISTINCT, three boundaries over keys, where the conservative statement's three are over rows and its key list a membership's, so counted over the whole statements the optimized held as many",
				since: "2026-12-07"
			}
		],
		/**
		 * Its budget:
		 *
		 * @limitKind derived
		 * @owner test/pg/oracle/optimized/valid-rewrites.test.ts retainedPrimaryKeyElided
		 * @unit cases: the rotating stream's runs, and the steered phase's most
		 * @scope one search of this property in one run, on any run seed: its floor, its steered phase and its rotating
		 *   stream
		 * @derivation runs 9, the rotating stream's exploration as it stood, which no claim reads; steered, one case per
		 *   situation: each steered case reaches the situation its turn aims at by construction (valid-rewrites.fixtures.ts
		 *   projectedCases, an aim for every situation), and the runner's turns aim a window's cases at distinct pending
		 *   situations (the toolchain's features.ts Turns), so none is pending after as many steered cases as there are
		 *   situations, where it was 300 and the kill's witness the floor's case 2. The placement's kill's witness is
		 *   R17.placement's case, a DISTINCT placed over rows that repeat, which no placement leaves repeated and its
		 *   situation unreached; the realization's is the root's case, R0's projection on k, whose query keeps its DISTINCT
		 */
		budget: { floor: 3, steered: validSituations.length },
		kills: [
			{
				file: "packages/engine/src/lower/optimize/dedup/place.ts",
				original: "\t\tconst outstanding = a.obligations.flatMap((o) => (o.discharged ? [] : [o]))",
				replacement: "\t\tconst outstanding = a.obligations.flatMap(() => [])",
				why: "The dedup placement discharges no obligation (lower/optimize/dedup/place.ts), so a DISTINCT owed is never placed and the optimized artifact repeats rows."
			},
			{
				file: "packages/engine/src/lower/shapes/index.ts",
				original:
					'\t\treturn facts.realization(node) === "plain"\n\t\t\t? withoutBoundary(query, plainRows(facts, node))\n\t\t\t: withBoundary(cx, node, query)\n',
				replacement: "\t\treturn withBoundary(cx, node, query)\n",
				why: "A plain realization keeps its set boundary (lower/shapes/index.ts realized), so the root V1's certificate names closes its core with the DISTINCT whose elision R17.elide.retainedPrimaryKey records."
			}
		],
		show: Formatter.format,
		check: (k: PropertyCase<ValidFeature>) => (c) =>
			Effect.gen(function* () {
				const placement = yield* namedPlacement("valid")
				const o = yield* differentialCase(c, { ...plainDifferential, placement })
				if (Arr.some(o.certificates, (cert) => cert.rule === "R17.placement")) {
					k.note("R17.placement")
				}
				if (!baselineIsSet(o) || !agrees(o)) {
					return yield* new PropertyFailed({ report: printDifferential(o) })
				}
				if (!Arr.some(o.certificates, (cert) => cert.rule === retainedPrimaryKey)) {
					return
				}
				k.note(retainedPrimaryKey)
				const root = elidedRoot(o)
				if (root === undefined) {
					return
				}
				k.note(atRoot)
				if (setBoundary(root)) {
					return yield* new PropertyFailed({
						report: `V1: ${retainedPrimaryKey} names the root but the root's query closes its own core with a set boundary\n${printDifferential(o)}`
					})
				}
			})
	},
	property.explore
)
