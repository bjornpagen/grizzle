import * as Result from "@bjornpagen/grizzle-text/base/result"
import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Data, Effect, Formatter, Record as Rec } from "effect"
import { planNodeTypes } from "#bench/harness/explain.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import { identity } from "#compiler/core/identity.ts"
import { ParamId } from "#compiler/core/ids.ts"
import type { ParamDecl } from "#compiler/ir/products.ts"
import type { OptimizedProgram } from "#compiler/lower/optimize/pipeline.ts"
import type { PartedStatement } from "#compiler/lower/shapes/index.ts"
import type { OperandBody, OperandSelect } from "#compiler/sql/ast.ts"
import { setQueryOf } from "#compiler/sql/build.ts"
import { emit, costChosen } from "#compiler/sql/emit.ts"
import { printObjectName, printStatement } from "#compiler/sql/print.ts"
import { lowerAligned, partStatement, filledSql } from "#test/support/compile.ts"
import { genCatalog } from "#test/support/evidence.ts"
import type { QueryCase } from "#test/support/oracle/gen/case.ts"
import { type GenParam, genParamDecls } from "#test/support/oracle/gen/query.ts"
import { schemaCodes, schemaDesc } from "#test/support/oracle/gen/schema.ts"
import { oraclePlanUnder } from "#test/support/oracle/install/drafted.ts"
import { factStatements } from "#test/support/oracle/install/load.ts"
import {
	aliasOrigins,
	identityVisitor,
	rewriteSelect,
	topLevelContext
} from "#test/support/oracle/mutants/ast.ts"

import {
	factSet,
	inputText,
	type Lowering,
	type LoweringInput
} from "#test/support/oracle/runner.ts"
import { OracleSeat, type Refusal, staged } from "#test/support/oracle/seat.ts"

/** The parameter declarations of a case's query, for the lowering's typed placeholders. */
const caseParams = (c: QueryCase): ReadonlyArray<ParamDecl> =>
	Arr.map(Rec.toEntries(c.query.params), ([id, p]): ParamDecl =>
		p.kind === "scalar"
			? { id: ParamId(id), name: id, kind: "scalar", type: p.type }
			: { id: ParamId(id), name: id, kind: "relation", heading: p.heading }
	)

const literalKey = (row: ReadonlyArray<unknown>): string => Formatter.format(row)

/**
 * A case whose relation parameters hold each fact once. The host encoder deduplicates a relation parameter's complete
 * facts before any SQL runs (packages/engine/src/codec/recordset.ts), and the optimized lowering's
 * InputSet rests on that (lower/shapes/relparam); the oracle runner binds a case's rows as given, repeats
 * included, which only the conservative lowering, deduplicating on entry, tolerates. A relation parameter is a set,
 * so the deduplicated case means the same as the original.
 */
export const withEncodedParams = <C extends QueryCase>(c: C): C => {
	const params: Record<string, GenParam> = {}
	for (const [id, p] of Rec.toEntries(c.query.params)) {
		if (p.kind !== "relation") {
			params[id] = p
			continue
		}
		const seen = new Set<string>()
		params[id] = {
			...p,
			rows: Arr.filter(p.rows, (row) => {
				const key = literalKey(row)
				if (seen.has(key)) {
					return false
				}
				seen.add(key)
				return true
			})
		}
	}
	return { ...c, query: { ...c.query, params } }
}

export const lowerCase = (
	c: QueryCase,
	names: LoweringInput["names"]
): Result.Result<OptimizedProgram, CompileError> =>
	lowerAligned({ dag: c.query.dag, params: caseParams(c) }, "query", {
		binding: costChosen,
		names,
		context: "snapshot",
		catalog: genCatalog(c.schema)
	})

/**
 * Shared pieces of the optimized recursive lowering suites.
 *
 * - optimizedLowering is the oracle's left side: the full optimized pipeline (rewrites, placement, CTE policy, the
 *   shape kind table with the recursion plug-in) over a generated case, checked by the kernel's verification (it lowers
 *   through test/support/compile.ts lowerAligned), with the case's declared containments as installed evidence.
 * - optimizedFeedbackUnionAll is the feedback UNION ALL mutant applied to the optimized output itself: every recursion's
 *   recursive UNION turned into UNION ALL. The seed and step SELECTs are already plain there (V6), so a diamond kills
 *   it when two routes reach one state.
 */
export const optimizedLowering = (name: string): Lowering => ({
	kind: "lowering",
	name,
	lower: ({ case: c, names }) => lowerCase(c, names)
})

/** A statement of explainMain's reading that PostgreSQL refused, at its stage. */
class ExplainRefused extends Data.TaggedError("ExplainRefused")<Refusal<string>> {}

/**
 * EXPLAIN (FORMAT JSON), without ANALYZE (no trial run at preparation; plan shape only), of a lowering's main part
 * alone (test/support/compile.ts partStatement) over a case installed and loaded in one reading of the case (OracleSeat
 * reading), after ANALYZE of its tables. Only scalar parameters are bound; the plan's node types are returned in
 * depth-first order. A statement PostgreSQL refuses is a defect of the test.
 */
export const explainMain = (c: QueryCase, lowering: Lowering) =>
	Effect.gen(function* () {
		const seat = yield* OracleSeat
		const schema = yield* seat.schema("explain")
		const codes = schemaCodes(c.schema)
		const planned = oraclePlanUnder(
			schemaDesc(c.schema),
			identity.schema(schema),
			codes,
			genParamDecls(c.query)
		)
		if (!planned.ok) {
			return yield* Effect.die(new Error(planned.error.message))
		}
		const plan = planned.value
		const facts = factStatements(plan, factSet(c))
		if (!facts.ok) {
			return yield* Effect.die(new Error(facts.error.message))
		}
		const lowered = lowering.lower({ case: c, names: plan.installation.names })
		if (!lowered.ok) {
			return yield* Effect.die(new Error(lowered.error.message))
		}
		const program = lowered.value
		const params = Arr.map(program.statement.params, (slot) => {
			const p = slot.kind === "scalar" ? c.query.params[slot.param] : undefined
			if (p?.kind !== "scalar") {
				throw new Error(`explainMain binds scalar parameters only, not ${slot.kind}`)
			}
			return inputText(p.value, p.type, codes)
		})
		const tables = Arr.map(Rec.values(plan.tables), (t) => printObjectName(t.name))
		const main = printStatement(partStatement(program, program.roots[0].statement.answer))
		return yield* seat
			.reading(
				[
					...staged("install", filledSql(plan.drafted, seat.database)),
					...staged("facts", facts.value),
					...staged("analyze", tables.length > 0 ? [`ANALYZE ${Arr.join(tables, ", ")}`] : [])
				],
				(refusal) => new ExplainRefused(refusal),
				(session) =>
					Effect.map(session.query(`EXPLAIN (FORMAT JSON) ${main}`, params), (result) => {
						const [record] = result.rows
						/** The plan's node types, a node before its children (bench/harness/explain.ts planNodeTypes). */
						const explained = Rec.values(defined(record, "the EXPLAIN row"))[0]
						return { sql: main, nodes: planNodeTypes(explained) }
					})
			)
			.pipe(Effect.orDie)
	})

/** The I8 rewrite on the optimized output: each recursion's feedback union made UNION ALL. */
const unionAll = (body: OperandBody, count: () => void): OperandBody => {
	if (body.kind !== "setOp" || body.op !== "UNION") {
		return body
	}
	count()
	return { kind: "setOp", op: "UNION ALL", rows: "operand", arms: body.arms }
}

/** A recursive CTE's body with its feedback union made UNION ALL; any other query as it is. */
const mutateFeedback = (query: OperandSelect, count: () => void): OperandSelect => {
	const w = query.with
	if (w === undefined || !w.recursive) {
		return query
	}
	const ctes = Arr.map(w.ctes, (cte) =>
		cte.query.kind === "select"
			? { ...cte, query: { ...cte.query, body: unionAll(cte.query.body, count) } }
			: cte
	)
	return { ...query, with: { ...w, ctes } }
}

interface MutatedFeedback {
	readonly program: PartedStatement
	readonly sites: number
}

/**
 * The I8 rewrite on a program's statement, emitted again under its name map and placeholders (mutants/ast.ts
 * rewriteProgram), its parts as they were: every recursion's feedback union made UNION ALL, and how many it made so.
 */
export const feedbackUnionAll = (
	program: PartedStatement
): Result.Result<MutatedFeedback, CompileError> => {
	let sites = 0
	const count = () => {
		sites++
	}
	const statement = program.statement
	const ast = setQueryOf(
		mutateFeedback(
			rewriteSelect(
				statement.ast,
				aliasOrigins(statement),
				{ ...identityVisitor, derived: (query) => mutateFeedback(query, count) },
				topLevelContext
			),
			count
		),
		"the I8 rewrite, which rewrites only a recursive CTE"
	)
	return Result.map(emit(ast, statement.sql.nameMap, costChosen), (sql) => ({
		program: { ...program, statement: { ...statement, ast, sql } },
		sites
	}))
}

export const optimizedFeedbackUnionAll: Lowering = {
	kind: "lowering",
	name: "mutant optimized feedback UNION ALL",
	lower: ({ case: c, names }) =>
		Result.flatMap(lowerCase(c, names), (p) => Result.map(feedbackUnionAll(p), (m) => m.program))
}
