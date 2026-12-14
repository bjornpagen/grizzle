/**
 * The optimized lowering against the conservative lowering on the optimizer's population with its scalar and relation
 * parameters named from the parameter-name dictionary (gen/case.ts paramNameGenConfig, kernel/dict.ts parameterNames): a
 * relation parameter named like a page's own input ("pageSize", "page:limit") or a reserved word meets every optimized
 * form, the VALUES transport included.
 *
 * Oracle: the conservative lowering's raw text sets, no repeated row on the optimized side.
 *
 * Features: the population's required features (suite.ts and the file's own).
 */
import type { Reached } from "@bjornpagen/testing/features"
import { ReplayToken } from "@bjornpagen/testing/property"
import { Function } from "effect"
import { namedSpace } from "#test/pg/oracle/optimized/param-names.fixtures.ts"
import { type OptimizedFeature, differentialProperty } from "#test/pg/oracle/optimized/suite.ts"

const paramSituations = [
	"relation parameter named from the dictionary",
	"R17.placement"
] as const satisfies ReadonlyArray<Reached<OptimizedFeature>>

/** The optimized lowering agrees with the conservative on cases whose parameters are named from the dictionary. */
export const paramNames = differentialProperty(namedSpace, Function.identity, {
	situations: paramSituations,
	/**
	 * Its budget:
	 *
	 * @limitKind derived
	 * @owner test/pg/oracle/optimized/param-names.test.ts paramNames
	 * @unit cases: the rotating stream's runs, and the steered phase's most
	 * @scope one search of this property in one run, on any run seed: its kept case, its floor, its steered phase and
	 *   its rotating stream
	 * @derivation runs 25, the rotating stream's exploration as it stood, which no claim reads; steered, one case per
	 *   situation: each steered case reaches the situation its turn aims at by construction (param-names.fixtures.ts
	 *   namedSpace, an aim for every situation: a relation parameter named from the dictionary, and suite.ts
	 *   owedDistinctGen for R17.placement), and the runner's turns aim a window's cases at distinct pending situations
	 *   (the toolchain's features.ts Turns), so none is pending after as many steered cases as there are situations,
	 *   where it was 1250 and the dedup kill's witness the floor's case 6. Each kill's witness is the kept case's or a
	 *   situation's: the kept split of a guarded remainder, which the sharing rewrite takes where it raises; and
	 *   R17.placement's, a DISTINCT placed over rows that repeat, which no placement leaves repeated and its
	 *   situation unreached
	 */
	budget: { floor: 7, steered: paramSituations.length },
	kept: [
		{
			token: ReplayToken(
				"test/pg/oracle/optimized/param-names.test.ts#paramNames:-:1.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.2.0.2.2.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.2.f.3.2.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.1.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"f1bf91a2f's gate, rotating 0x09df2452, case 677: the sharing rewrite's split of a guarded remainder made (0::numeric) % (0::numeric) in a CASE arm no row reaches, which PostgreSQL's planner folds and raises at, 22012 (e0596ebe6)",
			since: "2026-11-22"
		},
		{
			token: ReplayToken(
				"test/pg/oracle/optimized/param-names.test.ts#paramNames:-:1.0.0.0.1.1.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.6.4.a.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.a.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.3.5.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.4.1.4.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.1.0.0.0.1.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.3.0.0.3.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"S-ATTACH's census at c86913fb: an anti-join of a region of R0 twice with a projection of a structurally equal region, which the optimized lowering shares as one NOT MATERIALIZED CTE printed in place at both reads, each copy declaring the region's aliases; the printer flattened both copies, so the NOT EXISTS's reference to the left side's column read the NOT EXISTS's own copy and the anti-join delivered nothing where the conservative form delivers (1, 0) and (1, 1) (sql/pull-up.ts Pinned)",
			since: "2026-12-09"
		},
		{
			token: ReplayToken(
				"test/pg/oracle/optimized/param-names.test.ts#paramNames:-:1.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.2.2.1.7.2.7.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.3.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.a.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.1.0.1.b.0.1.4.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.1.0.0.1.0.3.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.1.1.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"main's census at 9d49ddc0, rotating 0xdd2b9e74, case 117: an optimized program of tagged parts, a part reading the statement's $2 and not its $1; its delivered query as lowered kept the whole statement's numbering, so printing it as a statement of its own died at the printer's invariant that placeholders $1 to the highest are each spelled (sql/print.ts SpelledTypes.inOrder, since 7fc775e6). A part's delivered query is numbered as a statement of its own (lower/parts.ts ownNumbered)",
			since: "2026-12-10"
		}
	],
	kills: [
		{
			file: "packages/engine/src/lower/parts.ts",
			original: "\t\t\t.map((n, i) => [n, i + 1] as const)\n",
			replacement: "\t\t\t.map((n) => [n, n] as const)\n",
			why: "A tagged part's delivered query keeps the whole statement's numbering (lower/parts.ts ownNumbered): the kept part reads $2 and not $1, and printing it alone dies at the printer's invariant that every placeholder up to the highest is spelled."
		},
		{
			file: "packages/engine/src/lower/conservative/expr/share.ts",
			original: "\t\t\t\tif (!this.#raisesAsPlanned(split) || this.#raisesAsPlanned(unsplit)) {\n",
			replacement: "\t\t\t\tif (true) {\n",
			why: "The sharing rewrite takes a split that makes an operation over constants that raises (lower/conservative/expr/share.ts #raisesAsPlanned), as before e0596ebe6: the planner folds (0::numeric) % (0::numeric) in a CASE arm no row reaches, and the conservative statement raises 22012."
		},
		{
			file: "packages/engine/src/lower/optimize/dedup/place.ts",
			original: "\t\tconst outstanding = a.obligations.flatMap((o) => (o.discharged ? [] : [o]))",
			replacement: "\t\tconst outstanding = a.obligations.flatMap(() => [])",
			why: "The dedup placement discharges no obligation (lower/optimize/dedup/place.ts), so a DISTINCT owed is never placed and the optimized artifact repeats rows."
		},
		{
			file: "packages/engine/src/sql/pull-up.ts",
			original: "\t\tmoved.some((name) => declared(name) || reader.around.has(name)) ||\n",
			replacement: "\t\tmoved.some((name) => reader.around.has(name)) ||\n",
			why: "A flatten moves the names of a copy of a NOT MATERIALIZED CTE printed in place, which the other copy, in the rest of its reader, declares too: the anti-join's NOT EXISTS's reference to its left side's column reads the NOT EXISTS's own copy, and the kept case's anti-join delivers nothing."
		}
	]
})
