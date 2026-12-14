/**
 * What per-row-reads.test.ts reads: its box (test/support/fixtures/per-row-reads.ts) drawn whole; how each join of the
 * optimized delivery's plan of a read of the box joins its member to the members before it (sql/plan.ts JoinMethod);
 * and the judges of a rule over a join of stored relations, each reading one through a step at the rows of a write.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, String as Str } from "effect"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { contained, derived, mutable, on, relation, schema, unit } from "#compiler/public/schema.ts"
import type { JoinMember, JoinMethod } from "#compiler/sql/plan.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { succeeded } from "#test/support/assert.ts"
import { compileTemplate, testCompile, fixtureInstallation } from "#test/support/compile.ts"
import { queryOf, type Shape, shapes } from "#test/support/fixtures/per-row-reads.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { owning } from "#test/support/policy.ts"
import { pinnedAdvice } from "#test/support/unit/sql/advice.fixtures.ts"

/** A case of the box. */
export const shapeGen: Gen<Shape> = element(shapes)

/** The methods of every join of a member of a case's optimized delivery's plan, every level's, in join order. */
export const joinMethodsOf = (shape: Shape): ReadonlyArray<JoinMethod> => {
	const compiled = succeeded(
		compileTemplate(queryOf(shape), undefined, testCompile),
		"the case compiles"
	)
	const methods = (member: JoinMember<unknown>): ReadonlyArray<JoinMethod> =>
		member.kind === "tree"
			? [
					...methods(member.tree.first),
					...Arr.flatMap(member.tree.joined, (j) => [j.join, ...methods(j.member)])
				]
			: []
	return Arr.flatMap(compiled.runs.optimized.statement.spec.plan.levels, (level) =>
		level.kind === "joins" ? methods(level.problem) : []
	)
}

/** How many CTEs a case's optimized delivery's statement materializes: none but a key set's pair in the box. */
export const materializedOf = (shape: Shape): number =>
	Str.split("AS MATERIALIZED")(
		succeeded(compileTemplate(queryOf(shape), undefined, testCompile), "the case compiles").runs
			.optimized.statement.sql.text
	).length - 1

/** A write one of the judges reads (`judgeOf`): an addition to T, an addition to U or a removal from V. */
type Written = "T" | "U" | "V"

/** The box: each write. */
export const writtenGen: Gen<Written> = element<Written>(["T", "U", "V"])

/**
 * The judges' schema: T, keyed k, holding a u; U, keyed u, holding a w; V, keyed (k, w); each mutable in the unit of
 * the key it leads with; and J, T's rows joined to U at their u, held in V at (k, w), a rule whose judges read the rows
 * of each write that may break it (physical/ddl/rules.ts). Each judge reads a stored relation through a step (ir/rel.ts
 * Step) at the rows of a write, which may repeat the value it reads it at: an addition to T reads U at the u of each
 * (k, u) it adds, an addition to U reads T at the u of each (u, w) it adds, and a removal from V reads T at the k of
 * each (k, w) it removes, then U at the (u, w) of each.
 */
const judgedSchema = () => {
	const T = relation("T", { k: int4, u: int4 }, ["k"])
	const U = relation("U", { u: int4, w: int4 }, ["u"])
	const V = relation("V", { k: int4, w: int4 }, ["k", "w"])
	const Base = schema(
		"per_row_judges",
		[T, U, V],
		[
			unit("Ks", { k: int4 }, "keyed"),
			unit("Us", { u: int4 }, "keyed"),
			mutable(T),
			mutable(U),
			mutable(V)
		]
	)
	const J = derived(
		"J",
		query(Base).rule((r) => {
			const { k, u } = v(T, "t")
			const { w } = v(U, "u")
			return r.match(T, { k, u }).match(U, { u, w }).find({ k, w })
		})
	)
	return schema.extend([Base], "per_row_judged", [J], [contained(on(J, "k", "w"), on(V, "k", "w"))])
}

/** The judge of a write of the judges' schema: its routine's printed SQL and its advice (sql/advice.ts). */
export const judgeOf = (written: Written): { readonly text: string; readonly advice: string } => {
	const owned = owning(judgedSchema())
	const installation = succeeded(
		fixtureInstallation(owned, installOptions(owned, testKey, "pinned")),
		"the judges' installation compiles"
	)
	const judges = Arr.flatMap(installation.statements, (s) => {
		if (
			s.kind !== "createFunction" ||
			s.security !== "DEFINER" ||
			!Str.startsWith("judge_j_in_v_")(s.name.name)
		) {
			return []
		}
		const text = printStatement(s)
		return Str.includes(`TABLE = '${Str.toLowerCase(written)}'`)(text)
			? [{ text, advice: pinnedAdvice(s.advice) }]
			: []
	})
	assert.equal(judges.length, 1, `a write of ${written} has one judge of J's containment in V`)
	return defined(judges[0], "a write's judge")
}
