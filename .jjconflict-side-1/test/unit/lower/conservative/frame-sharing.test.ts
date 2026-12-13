/**
 * A frame of the conservative lowering shares a class of copies whose copies its lowering lowers once, and nothing under
 * a copy its shared class's one CTE never lowers (lower/conservative/dispatch.ts sharedOf). Copies of one sub-query
 * (cte-policy copyClassesOf) are one node lowered as often as all of them are, one CTE of the class whose body is the
 * first copy's lowering, so only that copy's inputs are lowered; the class's count is its copies' consumers' summed
 * before the class is shared or not. Counting each copy apart and collapsing classes after, the frame shared the class
 * of the copies' inputs too, each of which one copy alone reached once: a MATERIALIZED CTE read once, an optimization
 * fence for nothing (neon-r2 lower-conservative#9).
 *
 * The box: a DAG of the work model (test/support/fixtures/ir/work.ts) whose root is a semi-join or an anti-join of two
 * copies of one sub-query, each a filter over its own fold of Task by account over its own scan, `n` above a bound,
 * the join on account. Property, per case: the conservative lowering's statement holds one MATERIALIZED CTE, the
 * class of the filters', and the fold's class none. Oracle: specification, a CTE read once is no sharing. Kill: the
 * copies counted apart and their classes collapsed after, as they were.
 *
 * Features: a semi-join, an anti-join.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { emptyCodebook } from "#compiler/ir/codes.ts"
import { rooted } from "#compiler/ir/dag.ts"
import { conservativeMeta } from "#compiler/ir/rel.ts"
import { lowerConservative } from "#compiler/lower/conservative/index.ts"
import { conservativeInput, flight } from "#compiler/lower/conservative/types.ts"
import { Ir } from "#test/support/fixtures/ir/build.ts"
import { workModel } from "#test/support/fixtures/ir/work.ts"
import { localVectorSchema, productionNames } from "#test/support/kernel/naming.ts"

type Join = "a semi-join" | "an anti-join"

/** A case: the join of the two copies and the bound each copy keeps a count above. */
interface FrameCase {
	readonly join: Join
	readonly bound: number
}

const frameCaseGen: Gen<FrameCase> = (s) => ({
	join: s.draw(element(["a semi-join", "an anti-join"] as const)),
	bound: s.draw(int(0, 3))
})

/** The case's statement as the conservative lowering prints it. */
const statementOf = (fc: FrameCase): string => {
	const ir = new Ir(workModel())
	const copy = () => {
		const fold = ir.group(
			ir.base("Task"),
			["id", "account"],
			["account"],
			[{ name: "n", agg: "count" }],
			conservativeMeta
		)
		const n = ir.col(fold, "n")
		return ir.filter(fold, ir.op("gt", [n, ir.lit(BigInt(fc.bound), n.type)]))
	}
	const [left, right] = [copy(), copy()]
	const root =
		fc.join === "a semi-join"
			? ir.semi(left, right, [["account", "account"]])
			: ir.anti(left, right, [["account", "account"]])
	const lowered = lowerConservative(conservativeInput({ dag: rooted([root]) }), {
		names: productionNames("Work", { kind: "declared" }, localVectorSchema, emptyCodebook),
		params: [],
		subject: { kind: "query" }
	})
	return lowered.ok
		? Arr.join(
				Arr.map(flight(lowered.value.roots), (st) => st.sql.text),
				"\n"
			)
		: assert.fail(`the case lowers: ${lowered.error.message}`)
}

/** A frame shares a class of copies once, and nothing under it its one CTE never lowers. */
export const aFrameSharesAClassOfCopiesAndNothingUnderItsOneCteTwice = property.exhaust(
	finite(frameCaseGen),
	{
		needs: {},
		situations: ["a semi-join", "an anti-join"] satisfies ReadonlyArray<Reached<Join>>,
		check: (_, k: Case<Join>) => (fc) =>
			Effect.sync(() => {
				k.note(fc.join)
				const sql = statementOf(fc)
				assert.equal(
					Str.split("MATERIALIZED")(sql).length - 1,
					1,
					`one CTE, the copies' class's, in ${sql}`
				)
			}),
		oracle: { kind: "specification", name: "a CTE read once is no sharing" },
		box: "a semi-join and an anti-join of two copies of a filter over a fold of Task, at bounds 0 to 3",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/conservative/dispatch.ts",
				original: "\t\tfor (const input of loweredInputs(node)) {\n",
				replacement: "\t\tfor (const input of all.flatMap((c) => loweredInputs(c))) {\n",
				why: "Each copy's inputs are counted, as they were, where the class's one CTE lowers its first copy's alone: the folds' class, reached once by each filter, counts as lowered twice and is shared, a MATERIALIZED CTE its one read reads, and the search fails."
			}
		]
	}
)
