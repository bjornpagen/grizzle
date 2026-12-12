/**
 * A read whose columns are among a query's rows is bound as it is joined to those rows at them: a column among an
 * array's values, `w.c_a = ANY (ARRAY(SELECT DISTINCT h.v FROM k AS h))` (program/isolation/extract.ts equalitiesOf,
 * the one place the isolation facts read a conjunct as binding a value), and a level's membership (sql/ast.ts Among),
 * its columns taken together one row of the rows (extract.ts amongStated). An existence test reads its right side at
 * its left side's keys by a membership (lower/conservative/semi-join/exists.ts atLeftKeys, context.ts restrictedBy), L
 * a CTE of its own; a write's keys among a held CTE's values are an array's (write/probe.ts amongHeld). Before, the
 * facts read only `=`, so every right side the decorrelation restricted bound no key, and den's slice and qti-pie's
 * ledger refused their change members (BorrowRefused, lane G-SERVING). And an existence test, `EXISTS (SELECT 1 FROM
 * (<rows>) AS j WHERE j.v = w.c_a)`, holds W's a the column of the row it finds, a row of the rows (extract.ts
 * foundStated), as the join to them does, and as a row policy's filter function holds its relation's rows to its
 * argument (write/entry/render.ts renderFilter); before, the facts read no existence test, so a read the function made
 * at its argument's column bound no key, and the worlds model's alpha refused a delete of Share it allows (FOUND's
 * STEP-BORROW-SHARE).
 *
 * The box: `WITH k AS (<held>) SELECT w.c_id FROM app.w AS w <keyed>`, the held query `SELECT DISTINCT $1 AS v, $2 AS
 * u` or `SELECT DISTINCT r.c_a AS v, r.c_b AS u FROM app.r AS r WHERE r.c_id = $1`, the rows `SELECT DISTINCT h.v[,
 * h.u] FROM k AS h` or their computed `h.v + 1[, h.u + 1]`, and W keyed among them by an ARRAY, by a membership of its
 * a or of its a and b, by an existence test of the rows at its a or at its a and b, or by the join `FROM app.w AS w,
 * (<rows>) AS j WHERE w.c_a = j.v[ AND w.c_b = j.u]`: 20 cases, each read both ways.
 *
 * Oracle: a second implementation, the join form, which the facts read through `=` alone: W's keyed columns are bound
 * among the rows exactly as they are by the join, the rows and their columns under names of their own where the join's
 * are `j.v` and `j.u`, a membership's or an existence test's two columns under one name as the join's are; bound to
 * $1 and $2 or R's a and b
 * where the rows read `h.v` and `h.u`, and to the rows' own columns alone, which key nothing, where they are computed.
 */

import { assert } from "@bjornpagen/testing/assert"
import { boolean, element, finite, type Gen } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record } from "effect"
import type { ReadBinding } from "#compiler/analysis/isolation/facts.ts"
import { memberFacts } from "#compiler/program/isolation/extract.ts"
import type { Expr, Select, Target } from "#compiler/sql/ast.ts"
import {
	amongInside,
	arrayInside,
	binary,
	col,
	cteRefAs,
	derived,
	distinctCore,
	eq,
	exists,
	lit,
	operandSelect,
	param,
	select,
	simpleSelect,
	table,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { withAmong } from "#compiler/sql/identity.ts"
import { writtenSublink } from "#compiler/sql/written.ts"
import { NAMES } from "#test/unit/program/isolation/extract.fixtures.ts"

/**
 * How W is keyed among the rows: an `= ANY` of their ARRAY (write/probe.ts amongHeld's), its level's membership
 * (sql/ast.ts Among) of its a alone or of its a and b together, the rows' two columns one row of them, or an existence
 * test of the rows at its a alone or at its a and b together, `EXISTS (SELECT 1 FROM (<rows>) AS j WHERE j.v = w.c_a[
 * AND j.u = w.c_b])`.
 */
type Form =
	| "an array"
	| "a membership of a"
	| "a membership of a and b"
	| "an existence test at a"
	| "an existence test at a and b"

interface Case {
	/** Whether the held query reads R at c_id = $1, else states $1 and $2 itself. */
	readonly stored: boolean
	/** Whether the rows' columns are computed, `h.v + 1` and `h.u + 1`, else `h.v` and `h.u`. */
	readonly computed: boolean
	readonly form: Form
}

const caseGen: Gen<Case> = (s) => ({
	stored: s.draw(boolean),
	computed: s.draw(boolean),
	form: s.draw(
		element<Form>([
			"an array",
			"a membership of a",
			"a membership of a and b",
			"an existence test at a",
			"an existence test at a and b"
		])
	)
})

/** W's columns the form keys, each with the rows' column it is among: a's `v`, b's `u`. */
const keyedColumns = (form: Form): Arr.NonEmptyReadonlyArray<readonly ["c_a" | "c_b", "v" | "u"]> =>
	form === "a membership of a and b" || form === "an existence test at a and b"
		? [
				["c_a", "v"],
				["c_b", "u"]
			]
		: [["c_a", "v"]]

/** The statement keying W among the rows by the case's form, or by the join to them (`joined`). */
const statementOf = (c: Case, joined: boolean): Select => {
	const held = c.stored
		? distinctCore(
				[targetAs(col("r", "c_a"), "v"), targetAs(col("r", "c_b"), "u")],
				[table("app", "r", "r")],
				[eq(col("r", "c_id"), param(1, types.integer))]
			)
		: distinctCore(
				[targetAs(param(1, types.integer), "v"), targetAs(param(2, types.integer), "u")],
				[],
				[]
			)
	const keyed = keyedColumns(c.form)
	const value = (column: "v" | "u"): Expr =>
		c.computed ? binary("+", col("h", column), lit.int(1, types.integer)) : col("h", column)
	const values = select(
		distinctCore(
			Arr.map(keyed, ([, column]) => targetAs(value(column), column)),
			[cteRefAs("k", "h")],
			[]
		)
	)
	const target: Arr.NonEmptyReadonlyArray<Target> = [targetAs(col("w", "c_id"), "id")]
	const body = joined
		? distinctCore(
				target,
				[table("app", "w", "w"), derived(values, "j", false)],
				Arr.map(keyed, ([column, at]) => eq(col("w", column), col("j", at)))
			)
		: c.form === "an array"
			? distinctCore(
					target,
					[table("app", "w", "w")],
					[
						{
							kind: "equalsAny",
							expr: col("w", "c_a"),
							array: arrayInside(writtenSublink, () => values),
							schema: undefined
						}
					]
				)
			: c.form === "an existence test at a" || c.form === "an existence test at a and b"
				? distinctCore(
						target,
						[table("app", "w", "w")],
						[
							exists(writtenSublink, () =>
								simpleSelect(
									[targetAs(lit.int(1, types.integer), "one")],
									[derived(values, "j", false)],
									Arr.map(keyed, ([column, at]) => eq(col("j", at), col("w", column)))
								)
							)
						]
					)
				: withAmong(distinctCore(target, [table("app", "w", "w")], []), [
						amongInside(writtenSublink, () => ({
							columns: Arr.map(keyed, ([column, at]) => ({
								expr: col("w", column),
								key: value(at),
								schema: undefined
							})),
							from: [cteRefAs("k", "h")],
							where: []
						}))
					])
	return {
		...select(body),
		with: {
			kind: "ctes",
			recursive: false,
			ctes: [{ name: "k", materialized: "MATERIALIZED", use: "read", query: operandSelect(held) }]
		}
	}
}

/** What W's a and b are bound to in the statement's facts, by field, a field unbound left out. */
const wBindings = (s: Select): ReadonlyMap<string, ReadBinding> => {
	const facts = memberFacts("member", [s], NAMES, (_s, n) => ({ kind: "param", name: `p${n}` }))
	const w = Option.flatMap(Arr.head(facts.statements), (st) =>
		Arr.findFirst(st.reads, (r) => r.relation === "W")
	)
	return new Map(
		Arr.flatMap(
			w.pipe(
				Option.map((r) => r.bound),
				Option.getOrElse(() => [])
			),
			(b) => (b.field === "a" || b.field === "b" ? [[b.field, b.by] as const] : [])
		)
	)
}

/**
 * Bindings of the keyed form under the join form's names: each own column of the rows named as the join's derived
 * table names it, `j`, the first name the rows have, each other `j<n>`, so columns of two names apart differ from the
 * join's, whose columns are one row of `j`; and a's column `v`, b's `u`.
 */
const asJoined = (bindings: ReadonlyMap<string, ReadBinding>): ReadonlyMap<string, ReadBinding> => {
	const names = new Map<string, string>()
	return new Map(
		Arr.map([...bindings], ([field, by]): readonly [string, ReadBinding] => [
			field,
			by.kind === "own"
				? {
						...by,
						alias: names.getOrInsert(by.alias, names.size === 0 ? "j" : `j${names.size}`),
						column: field === "a" ? "v" : "u"
					}
				: by
		])
	)
}

export const aColumnAmongAnArraysValuesIsBoundAsTheJoinAtThemBindsIt = property.exhaust(
	finite(caseGen),
	{
		box: "WITH k AS ($1, $2 | R's a, b at c_id = $1) SELECT w.c_id FROM app.w AS w, keyed among SELECT DISTINCT (h.v | h.v + 1)[, (h.u | h.u + 1)] FROM k AS h by an ARRAY, a membership of a, or of a and b, an existence test at a, or at a and b, or joined to it",
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const where = `${c.form}, ${c.stored ? "R's a and b" : "$1 and $2"} held, ${c.computed ? "computed" : "read"}`
				const joined = wBindings(statementOf(c, true))
				const keyed = wBindings(statementOf(c, false))
				assert.deepEqual(
					Record.fromEntries(asJoined(keyed)),
					Record.fromEntries(joined),
					`${where}: W's keyed columns among the rows`
				)
				assert.equal(
					joined.get("a")?.kind === "own",
					c.computed,
					`${where}: W's a keyed by the join`
				)
				assert.equal(
					joined.has("b"),
					c.form === "a membership of a and b" || c.form === "an existence test at a and b",
					`${where}: W's b keyed by the join`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the join form at the rows, read through = alone"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\tconst among = statement.among(e, ctes, scope)\n",
				replacement: "\t\tconst among = statement.among(e, ctes, scope) && undefined\n",
				why: "A conjunct among an array's values states no equality, as before: W's a among a CTE's values of $1 or of R's a is unbound; the property fails."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					"\t\tequalities: among.columns.map((c, i) => [c.expr, col(own.alias, amongElement(i))] as const),\n",
				replacement: "\t\tequalities: [],\n",
				why: "A level's membership states no equality: W's a, and b, among a CTE's rows are unbound, the right side an existence test holds at its left side's keys keyed by nothing; the property fails."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					"\t\tequalities: among.columns.map((c, i) => [c.expr, col(own.alias, amongElement(i))] as const),\n\t\tnamed: [[own.alias, own.rows]]\n",
				replacement: `\t\tequalities: among.columns.map((c, i) => [c.expr, col(\`\${own.alias}:\${i}\`, amongElement(i))] as const),\n\t\tnamed: among.columns.map((_, i) => [\`\${own.alias}:\${i}\`, own.rows] as const)\n`,
				why: "Each column of a membership is among the rows apart, as an `= ANY` of each column states: W's a and b are bound to two rows of them, where the join binds them to one, a cross product of what each admits; the property fails."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					"\t\treturn e.not ? statesNothing : foundStated(e.query, ctes, scope, statement)\n",
				replacement: "\t\treturn statesNothing\n",
				why: "An existence test states no equality, as before: W's a at the rows an existence test finds of $1 or of R's a is unbound, as a policy's filter function's read at its argument was; the property fails."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\tnamed: [...own, ...stated.flatMap((s) => s.named)]\n",
				replacement: "\t\tnamed: stated.flatMap((s) => s.named)\n",
				why: "The sources of the row an existence test finds are named to no read outside it: W's a equal to their column is bound to nothing, where the join binds it to $1, R's a or the rows' own column; the property fails."
			}
		]
	}
)
