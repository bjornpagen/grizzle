/**
 * The correlated take, in its one probe form (lower/shapes/take), and the one fused attachment, against the
 * conservative lowering: the optimized output equals the conservative output.
 *
 * The cases are built over one fixed schema, their shapes and facts generated, so every one of them reaches a take of
 * a relation's first k rows per parent, in a total order, read LATERAL once per parent:
 *
 * - an attachment's delivered parent keys: accounts P(id, a, e) with each one's first k entries C(k, p, v) attached by
 *   p = id, through a narrow child over a region of C, a wide one that also delivers C's further columns, and one that
 *   delivers only the entry's key. Each is pipelined over the parent-key recordset, its parents reading no approximate
 *   search;
 * - the same attachments to the accounts nearest a probe vector by the cosine distance of their embedding e, one
 *   ApproximateNearest search over one rule's projection, which keeps the account's key id or only its group a (so the
 *   search deduplicates its candidates), the entries attached by p equal to that column. This is the one case an
 *   attachment fuses: its parent's rows read an approximate search, which a pipelined statement would run a second
 *   time (lower/shapes/index.ts rowsStatement), so the child is an array column of the parent statement, one field
 *   as text[] and several as jsonb[], which the runner unfuses and compares with the conservative lowering's pipelined
 *   statement. The oracle installation builds no HNSW index, so both lowerings' searches are the exact top k, ties at
 *   the cutoff settled by the heading's other column in both;
 * - a relation parameter: a region binding each id of the parameter to the first k entries with that p.
 *
 * Every case runs through the differential (support.ts): the program's statement, and the VALUES transport of a small
 * relation parameter, each compared with the conservative run as raw text sets
 * with no repeated row. Each case installs the schema in its own database (runner.ts installedPlacement), and loads
 * its facts in its own rolled-back transaction.
 *
 * Oracle: the conservative lowering's raw text sets, no repeated row on the optimized side.
 *
 * Features: the population's required features (suite.ts and the file's own).
 */
import type { Reached } from "@bjornpagen/testing/features"
import { differentialProperty, type OptimizedFeature } from "#test/pg/oracle/optimized/suite.ts"
import {
	resolve,
	variantCases,
	variantSituations
} from "#test/pg/oracle/optimized/variants.fixtures.ts"
import { installedPlacement } from "#test/support/oracle/runner.ts"

/** Correlated-take cases agree with the conservative lowering. */
export const variants = differentialProperty(
	variantCases,
	resolve,
	installedPlacement("variants"),
	{
		situations: variantSituations satisfies ReadonlyArray<Reached<OptimizedFeature>>,
		/**
		 * Its witness budget: one floor case, and a steered case per situation, each aimed at it.
		 *
		 * @limitKind derived
		 * @owner test/pg/oracle/optimized/variants.test.ts variants
		 * @unit cases
		 * @scope one search of this property: `floor` cases of its floor stream; `steered` the most its steered phase runs
		 *   while a required situation is unreached
		 * @derivation floor 1, unchanged: the floor is no coverage of a situation, and the cull rule's measure (grizzle main,
		 *   2026-11-23, lane CULL-ORACLE) found 1 keeps a floor case each run. steered, one case per
		 *   situation: each steered case reaches the situation its turn aims at on every draw (variants.fixtures.ts
		 *   variantAims, a total map over the situations, so a situation with no aim does not compile), and the runner's
		 *   turns aim a window's cases at distinct pending situations, so no situation is pending after as many steered
		 *   cases as there are situations, where the steered phase ran to the measured 250 cap while sketchGen drew the
		 *   nearest accounts by their group one case in six
		 */
		budget: { floor: 1, steered: variantSituations.length },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/dedup/place.ts",
				original: "\t\tconst outstanding = a.obligations.flatMap((o) => (o.discharged ? [] : [o]))",
				replacement: "\t\tconst outstanding = a.obligations.flatMap(() => [])",
				why: "The dedup placement discharges no obligation (lower/optimize/dedup/place.ts), so a DISTINCT owed is never placed and the optimized artifact repeats rows: the search over the nearest accounts' groups owes one, so R17.placement, which its aim reaches, stays pending."
			}
		]
	}
)
