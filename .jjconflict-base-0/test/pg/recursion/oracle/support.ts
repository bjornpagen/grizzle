import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { Reached } from "@bjornpagen/testing/features"
import type { Gen } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import type { Budget, Case, Kill, Oracle } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import type { CompileError } from "#compiler/core/errors.ts"
import { unnarrowed } from "#compiler/ir/narrowing.ts"
import type { LogicalQuery } from "#compiler/ir/products.ts"
import type { RelNode } from "#compiler/ir/rel.ts"
import { lowerConservative } from "#compiler/lower/conservative/index.ts"
import { type ConservativeProgram, conservativeInput } from "#compiler/lower/conservative/types.ts"
import type { OperandBody, OperandSelect, SelectCore } from "#compiler/sql/ast.ts"
import { setQueryOf } from "#compiler/sql/build.ts"
import { canonicalRows, rawRowKey, repeatsOn, rowMultiset } from "#test/support/oracle/compare.ts"
import { genParamDecls } from "#test/support/oracle/gen/query.ts"
import {
	type RecursionMutation,
	type RecursiveCase,
	type RecursiveFeature,
	resolveRecursiveCase
} from "#test/support/oracle/gen/recursive.ts"
import type { RawRow } from "#test/support/oracle/install/capture.ts"
import {
	aliasOrigins,
	identityVisitor,
	rewriteOperand,
	rewriteProgram,
	rewriteSelect,
	topLevelContext
} from "#test/support/oracle/mutants/ast.ts"
import { mutants } from "#test/support/oracle/mutants/mutants.ts"

import {
	comparisonFailed,
	conservativeProgram,
	type Lowering,
	type OracleOutcome,
	oracleProperty,
	type Perturb,
	runOracle,
	type RunnerSide,
	sentConservative
} from "#test/support/oracle/runner.ts"

/**
 * Every feature a recursion oracle suite notes: its generator's, and rows.
 *
 * Shared pieces of the recursion oracle suites.
 *
 * - recursiveEquivalence runs a left and a right side over seeded graph-shaped recursive cases (gen/recursive.ts) and
 *   requires every statement's raw text set to agree and the left side to repeat no row. The equivalence suite
 *   runs it with the conservative lowering against the reference evaluator, and the graph suite runs it with the
 *   optimized lowering on the left and the conservative lowering on the right, over the same seeds and population.
 * - atRoot lowers another root of a case's DAG: a fixed-length case carries its connected match through joins as the
 *   query root and the same answer through a recursive relation as its second root.
 * - The recursive counterexample mutants rewrite the conservative output the way an unsound optimizer would:
 *   feedbackUnionAll replaces recursive UNION with UNION ALL over plain seed and step SELECTs (the I8
 *   rewrite applied to every recursion, not only the generator's acyclic closure, in the V6 shape an optimizer emits);
 *   bagRecursion drops every DISTINCT inside the recursive term as well as the feedback deduplication, so the
 *   recursion believes each transition already unique.
 * - The rebuilt mutants (rebuiltAs) lower the case rebuilt by its generator under a mutation (gen/recursive.ts
 *   RecursionMutation): a predicate on the completed recursion moved inside it, an endpoint filter into the seed and
 *   a final inequality into every state, both unsound, and an origin filter into the seed, a valid pushdown of a bound
 *   root; and an edge count over the edges' endpoints rather than their edge id, which folds the projection's set and
 *   so merges parallel edges.
 */
export type RecursionOracleFeature = RecursiveFeature | "nonempty"

const deliveredRows = (o: OracleOutcome): boolean =>
	Arr.some(o.left.run.statements, (st) => st.rows.length > 0)

/** What a recursion equivalence states beside its population and its two sides. */
interface EquivalenceSpec {
	readonly oracle: Oracle
	readonly situations: ReadonlyArray<Reached<RecursionOracleFeature>>
	readonly perturb: Perturb
	readonly budget: Budget
	readonly kills: ReadonlyArray<Kill>
}

/**
 * Every case of `generator` agrees between `left` and `right`, as raw text sets, and `left` repeats no row: every
 * statement delivers a set, and recursive UNION collapses repeated complete states. Each case notes its generator's
 * features, and "nonempty" when a statement delivered a row. An oracle property (runner.ts oracleProperty): each case
 * in a database of its own, under a schema name the runner allocates.
 */
export const recursiveEquivalence = <C extends RecursiveCase>(
	generator: Gen<C>,
	left: CaseLowering<C>,
	right: RunnerSide,
	spec: EquivalenceSpec
) =>
	oracleProperty(
		generator,
		{
			situations: spec.situations,
			perturb: spec.perturb,
			oracle: spec.oracle,
			kept: [],
			kills: spec.kills,
			budget: spec.budget,
			show: Formatter.format,
			check: (notes: Case<RecursionOracleFeature>) => (c) =>
				Effect.gen(function* () {
					notes.noteAll(c.features)
					const outcome = yield* runOracle(c, forCase(left, c), right)
					if (!outcome.comparison.equal) {
						return yield* comparisonFailed(outcome)
					}
					if (deliveredRows(outcome)) {
						notes.note("nonempty")
					}
				})
		},
		property.explore
	)

/** The conservative lowering of another root of the case's DAG. */
const atRoot = (name: string, root: (query: LogicalQuery) => RelNode): Lowering => ({
	kind: "lowering",
	name,
	lower: ({ query, names }) =>
		Result.flatMap(
			lowerConservative(
				{ dag: query.dag, narrowing: unnarrowed, root: root(query) },
				{
					names,
					params: query.params,
					subject: { kind: "query" }
				}
			),
			sentConservative
		)
})

/** The second root of a fixed-length case: the same answer through a bounded recursive relation. */
export const recursiveForm: Lowering = atRoot("recursive CTE", (query) => {
	const root = query.dag.roots[1]
	if (root === undefined) {
		throw new Error("a fixed-length case carries its recursive form as the second root")
	}
	return root
})

interface MutatedProgram {
	readonly program: ConservativeProgram
	readonly sites: number
}

/** A core with its duplicate elimination removed, a DISTINCT or a set of facts' grouping (ir/compare.ts factSet): an operand. */
const dropDistinct = (core: SelectCore): SelectCore =>
	core.distinct !== false
		? { ...core, distinct: false, rows: "operand" }
		: core.rows === "facts"
			? { ...core, rows: "operand", groupBy: [] }
			: core

/** A UNION made UNION ALL, an operand: a recursive CTE's rows may repeat where its readers deduplicate them. */
const feedbackAll = (body: OperandBody): OperandBody =>
	body.kind === "setOp" && body.op === "UNION"
		? { kind: "setOp", op: "UNION ALL", rows: "operand", arms: body.arms }
		: body

/**
 * A recursion's lowering (recursive/index.ts) with its feedback UNION made UNION ALL and, for `bag`, every DISTINCT
 * inside its recursive CTE removed; undefined when the query is not a recursion's lowering.
 */
const mutateRecursion = (query: OperandSelect, bag: boolean, count: () => void): OperandSelect => {
	const w = query.with
	if (w.kind === "none" || !w.recursive) {
		return query
	}
	const ctes = Arr.map(w.ctes, (cte) => {
		if (cte.query.kind !== "select") {
			return cte
		}
		const inner = bag
			? rewriteOperand(
					cte.query,
					new Map(),
					{ ...identityVisitor, core: dropDistinct },
					topLevelContext
				)
			: cte.query
		const body = feedbackAll(inner.body)
		if (body === cte.query.body && inner === cte.query) {
			return cte
		}
		count()
		return { ...cte, query: { ...inner, body } }
	})
	return { ...query, with: { ...w, ctes } }
}

const recursionMutant = (
	program: ConservativeProgram,
	bag: boolean
): Result.Result<MutatedProgram, CompileError> => {
	let sites = 0
	const count = () => {
		sites++
	}
	const rewritten = rewriteProgram(program, (statement) =>
		setQueryOf(
			mutateRecursion(
				rewriteSelect(
					statement.ast,
					aliasOrigins(statement),
					{ ...identityVisitor, derived: (query) => mutateRecursion(query, bag, count) },
					topLevelContext
				),
				bag,
				count
			),
			"a recursion mutant, which rewrites only a recursive CTE"
		)
	)
	return Result.map(rewritten, (p) => ({ program: p, sites }))
}

/**
 * The recursive feedback UNION replaced by UNION ALL in the shape an optimizer emits: recursive UNION with plain seed
 * and step SELECTs (V6, a valid rewrite), then its UNION made UNION ALL (the invalid rewrite, applied
 * to every recursion of a case): unique edge tables, an acyclic graph or a depth bound do not make it sound. The plain step matters: the conservative step keeps its own DISTINCT, which happens to collapse the two
 * routes through a diamond when they arrive in the same iteration, so UNION ALL over the conservative step alone is
 * only caught when equal states arrive in different iterations (acyclic closures).
 */
export const feedbackUnionAllMutant: Lowering = {
	kind: "lowering",
	name: "mutant feedback UNION ALL",
	lower: (input) =>
		Result.flatMap(conservativeProgram(input), (p) =>
			Result.flatMap(mutants.V6.mutate(p, input.query.dag), (plain) =>
				Result.flatMap(recursionMutant(plain.program, false), (m) => sentConservative(m.program))
			)
		)
}

/**
 * feedbackUnionAll plus every DISTINCT inside the recursive term dropped: the recursion evaluated as a bag, as if each
 * transition were already unique because each edge relation has a key.
 */
export const bagRecursion: Lowering = {
	kind: "lowering",
	name: "mutant bag recursion",
	lower: (input) =>
		Result.flatMap(conservativeProgram(input), (p) =>
			Result.flatMap(recursionMutant(p, true), (m) => sentConservative(m.program))
		)
}

/**
 * A lowering of a generated recursive case: one lowering for every case, or one made for each case from the case
 * itself, as a recursion mutant that rebuilds the case from what it was generated from.
 */
export type CaseLowering<C> = Lowering | ((c: C) => Lowering)

/** The lowering of `c`. */
export const forCase = <C>(lowering: CaseLowering<C>, c: C): Lowering =>
	typeof lowering === "function" ? lowering(c) : lowering

/**
 * IR mutants: the case rebuilt by its generator under a mutation (gen/recursive.ts RecursionMutation), a result
 * predicate moved inside the recursion or an edge count's edge identity erased. The rebuilt query names the case's
 * parameters with the same values, so it runs against the case's own bindings. The lowering is made for the generated
 * case it lowers, so it reads the case's source.
 */
export const rebuiltAs =
	(mutation: RecursionMutation) =>
	(c: RecursiveCase): Lowering => ({
		kind: "lowering",
		name: `mutant ${mutation}`,
		lower: ({ names }) => {
			const source = c.source
			if (source.kind === "fixedLength") {
				throw new Error(`${mutation} rebuilds a generated recursive case`)
			}
			const m = resolveRecursiveCase(source.sketch, source.limits, mutation)
			return Result.flatMap(
				lowerConservative(conservativeInput(m.query), {
					names,
					params: genParamDecls(m.query),
					subject: { kind: "query" }
				}),
				sentConservative
			)
		}
	})

/** Whether the right run tells a mutant apart from the left: a differing set. */
export const told = (o: OracleOutcome): boolean => !o.comparison.equal

/**
 * The feedback UNION ALL counterexample shape: both runs read whole, the same distinct rows on both sides, the right
 * repeating some states and the left none (a repeated endpoint state, never a changed value), rows compared as values
 * (compare.ts canonicalRows).
 */
export const repeatsStates = (o: OracleOutcome): boolean => {
	const mutant = o.right
	if (
		mutant.kind !== "lowered" ||
		o.comparison.past.length > 0 ||
		o.comparison.structural.length > 0 ||
		repeatsOn(o.comparison, "left") > 0 ||
		repeatsOn(o.comparison, "right") === 0
	) {
		return false
	}
	return Arr.every(o.left.run.statements, (st, i) => {
		const other = mutant.run.statements[i]
		if (other === undefined) {
			return false
		}
		const a = rowMultiset(canonicalRows(st))
		const b = rowMultiset(canonicalRows(other))
		return a.size === b.size && Arr.every([...a.keys()], (k) => b.has(k))
	})
}

/**
 * The erased edge identity counterexample shape: both runs read whole, the same groups, every differing count smaller on
 * the right (parallel edges merged), and no repeated row on either side, rows compared as values (compare.ts
 * canonicalRows).
 */
export const undercounts = (o: OracleOutcome, countColumn: string): boolean => {
	const mutant = o.right
	if (
		mutant.kind !== "lowered" ||
		o.comparison.past.length > 0 ||
		o.comparison.structural.length > 0 ||
		o.comparison.repeated.length > 0
	) {
		return false
	}
	return Arr.every(o.left.run.statements, (st, i) => {
		const other = mutant.run.statements[i]
		if (other === undefined) {
			return false
		}
		const at = st.columns.indexOf(countColumn)
		if (at < 0) {
			return false
		}
		const keyOf = (row: RawRow) => rawRowKey(row.toSpliced(at, 1))
		const left = canonicalRows(st)
		const right = new Map(Arr.map(canonicalRows(other), (row) => [keyOf(row), Number(row[at])]))
		return (
			right.size === left.length &&
			Arr.every(left, (row) => {
				const r = right.get(keyOf(row))
				return r !== undefined && r <= Number(row[at])
			})
		)
	})
}
