import { aimed, array, int } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { conservativeMeta } from "#compiler/ir/rel.ts"
import { flight } from "#compiler/lower/conservative/types.ts"
import type { Select, SelectCore } from "#compiler/sql/ast.ts"
import { identityHooks, transformStatement } from "#compiler/sql/transform.ts"
import { owedDistinctGen, type validRewriteRules } from "#test/pg/oracle/optimized/suite.ts"
import type { DifferentialOutcome } from "#test/pg/oracle/optimized/support.ts"
import { programAsts } from "#test/support/compile.ts"
import { defaultGenConfig, type QueryCase } from "#test/support/oracle/gen/case.ts"
import { canonicallySpelled, int4Type } from "#test/support/oracle/gen/domain.ts"
import { normalQuery } from "#test/support/oracle/gen/query.ts"
import { type GenRelation, schemaName } from "#test/support/oracle/gen/schema.ts"
import { projectRoot, rootedCaseGen } from "#test/support/oracle/mutants/cases.ts"
import { literalOfValue } from "#test/support/oracle/reference/values.ts"
import { Q } from "#test/support/unit/lower/conservative/fixtures.ts"

/** The certificate of the valid transformation V1: a DISTINCT elided where the projection retains a primary key. */
export const retainedPrimaryKey =
	"R17.elide.retainedPrimaryKey" satisfies (typeof validRewriteRules)[number]

/** How many SELECT cores of some statements' ASTs carry a DISTINCT, read through the transform's typed hooks. */
const distinctCores = (statements: ReadonlyArray<{ readonly ast: Select }>): number => {
	const cores: Array<SelectCore> = []
	for (const s of statements) {
		transformStatement(s.ast, {
			...identityHooks,
			core: (core) => {
				cores.push(core)
				return core
			}
		})
	}
	return Arr.filter(cores, (core) => core.distinct !== false).length
}

/** Whether the optimized program's statements hold fewer DISTINCT cores than the conservative lowering's. */
export const fewerDistinctCores = (o: DifferentialOutcome): boolean =>
	distinctCores(Arr.map(programAsts(o.optimizedProgram), (ast) => ({ ast }))) <
	distinctCores(flight(o.conservativeProgram.roots))

/** What a case of V1's property reaches: V1's certificate recorded, and a DISTINCT placed over rows that repeat. */
export type ValidFeature = typeof retainedPrimaryKey | "R17.placement"

/**
 * The case V1 names: one relation R0(k integer, a integer, b integer) keyed by k, holding a row (k, k, k) for each of
 * `keys`, and its projection onto (k, a), a region binding both, which retains R0's key, so the DISTINCT a projection
 * owes is elided by it.
 */
const retainedKeyCase = (keys: ReadonlyArray<number>): QueryCase => {
	const r0: GenRelation = {
		name: "R0",
		columns: [
			{ name: "k", type: int4Type },
			{ name: "a", type: int4Type },
			{ name: "b", type: int4Type }
		],
		primaryKey: ["k"],
		keys: [],
		mutable: false
	}
	const q = new Q()
	const base = q.base(
		{ name: r0.name, heading: r0.columns, primaryKey: r0.primaryKey },
		conservativeMeta
	)
	const root = q.region([{ source: base, bind: { k: "k", a: "a" }, constants: {} }])
	const value = (v: number) => canonicallySpelled(literalOfValue(BigInt(v), int4Type))
	return {
		schema: { name: schemaName, relations: [r0], closed: [], containments: [] },
		facts: { R0: Arr.map(Arr.dedupe(keys), (k) => [value(k), value(k), value(k)]) },
		query: { dag: normalQuery(q.b.build(Arr.of(root))), params: {} },
		spelling: { mode: "drawn", edge: false }
	}
}

/**
 * The generated population rooted at a projection (mutants/cases.ts projectRoot), aimed at each situation by a case
 * constructed to reach it: a projection that retains R0's key (retainedKeyCase), and a DISTINCT owed over rows that
 * repeat (suite.ts owedDistinctGen).
 */
export const projectedCases = aimed<QueryCase, ValidFeature>(
	rootedCaseGen(projectRoot, defaultGenConfig),
	[
		[
			retainedPrimaryKey,
			(source) => retainedKeyCase(source.draw(array(int(0, 5), { min: 0, max: 4 })))
		],
		["R17.placement", owedDistinctGen]
	]
)
