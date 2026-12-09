import { array, int, steeredAtList } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { conservativeMeta } from "#compiler/ir/rel.ts"
import { boundaryCore } from "#compiler/lower/shapes/index.ts"
import type { OperandSelect } from "#compiler/sql/ast.ts"
import { owedDistinctGen, type validRewriteRules } from "#test/pg/oracle/optimized/suite.ts"
import type { DifferentialOutcome } from "#test/pg/oracle/optimized/support.ts"
import { defaultGenConfig, type QueryCase } from "#test/support/oracle/gen/case.ts"
import { canonicallySpelled, int4Type } from "#test/support/oracle/gen/domain.ts"
import { normalQuery } from "#test/support/oracle/gen/query.ts"
import { integers, schemaName } from "#test/support/oracle/gen/schema.ts"
import { projectRoot, rootedCaseGen } from "#test/support/oracle/mutants/cases.ts"
import { literalOfValue } from "#test/support/oracle/reference/values.ts"
import { Q } from "#test/support/unit/lower/conservative/fixtures.ts"

/** The certificate of the valid transformation V1: a DISTINCT elided where the projection retains a primary key. */
export const retainedPrimaryKey =
	"R17.elide.retainedPrimaryKey" satisfies (typeof validRewriteRules)[number]

/**
 * Whether V1's certificate names the optimized query's one root (analysis/certificates/builder.ts elisionCertificate,
 * its node its output): the projection the population roots its cases at (mutants/cases.ts projectRoot), or the node
 * a rewrite left in its place, is realized plain on a retained primary key.
 */
const rootElided = (o: DifferentialOutcome): boolean =>
	Arr.some(o.optimizedProgram.query.dag.roots, (root) =>
		Arr.some(o.certificates, (c) => c.rule === retainedPrimaryKey && c.outputs.includes(root.id))
	)

/**
 * The root's query where V1's certificate names the root (rootElided): the derived table the optimized program's one
 * delivered statement reads its rows from, its outermost core's first FROM item (lower/conservative/deliver.ts
 * deliveredSelect, SELECT <columns> FROM (<the root's query>) AS r(...)), read from the AST, which the printer
 * flattens where the query is simple (sql/pull-up.ts), so never from the text. None where V1 names no root, or the
 * statement is of tagged parts and has no one root.
 */
export const elidedRoot = (o: DifferentialOutcome): OperandSelect | undefined => {
	const parts = o.optimizedProgram.parts
	const outer = parts.kind === "one" && rootElided(o) ? parts.delivered.ast.body : undefined
	const first = outer?.kind === "core" ? outer.from[0] : undefined
	return first?.kind === "derived" && first.lateral === false ? first.query : undefined
}

/**
 * Whether a query closes its own core with a set boundary (lower/shapes/index.ts boundaryCore, the boundary a plain
 * realization drops): a root realized plain is its own query with no boundary over it (lower/shapes/index.ts realized,
 * withoutBoundary), the core where the conservative lowering's DISTINCT stands, so the root V1 names closes its core
 * with none.
 */
export const setBoundary = (query: OperandSelect): boolean =>
	query.body.kind === "core" && boundaryCore(query.body)

/** V1's certificate naming the optimized query's root, its query read (elidedRoot). */
export const atRoot = "R17.elide.retainedPrimaryKey at the root"

/**
 * What a case of V1's property reaches: V1's certificate recorded, it naming the root, and a DISTINCT placed over rows
 * that repeat.
 */
export type ValidFeature = typeof retainedPrimaryKey | typeof atRoot | "R17.placement"

/**
 * The case V1 names: one relation R0(k integer, a integer, b integer) keyed by k, holding a row (k, k, k) for each of
 * `keys`, and its projection onto (k, a), a region binding both, which retains R0's key, so the DISTINCT a projection
 * owes is elided by it.
 */
const retainedKeyCase = (keys: ReadonlyArray<number>): QueryCase => {
	const r0 = integers("R0", ["k", "a", "b"], ["k"])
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

/** The keys a constructed case of V1 holds rows at (retainedKeyCase): up to four, of 0 to 5. */
const keysGen = array(int(0, 5), { min: 0, max: 4 })

/**
 * The generated population rooted at a projection (mutants/cases.ts projectRoot), aimed at each situation by a case
 * constructed to reach it: a projection that retains R0's key (retainedKeyCase), V1's certificate naming it, and a
 * DISTINCT owed over rows that repeat (suite.ts owedDistinctGen).
 */
export const projectedCases = steeredAtList<QueryCase, ValidFeature>(
	rootedCaseGen(projectRoot, defaultGenConfig),
	[
		[retainedPrimaryKey, (source) => retainedKeyCase(source.draw(keysGen))],
		[atRoot, (source) => retainedKeyCase(source.draw(keysGen))],
		["R17.placement", owedDistinctGen]
	]
)
