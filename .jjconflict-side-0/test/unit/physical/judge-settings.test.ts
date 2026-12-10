/**
 * No plan holds a name of the rule judge's settings (physical/ddl/rules.ts settingName): each function of the judge's
 * that names one reads the installation's prefix as it runs into a variable (rules.ts prefixRead), the prefix function
 * STABLE, and every expression that names a setting is a simple expression of PL/pgSQL, an assignment or an IF's
 * condition, which it plans generically, never with a variable's value. A statement PL/pgSQL plans with its variables'
 * values, a PERFORM, a SELECT ... INTO or a FOR's query, under a session's plan_cache_mode force_custom_plan, folds the
 * prefix into its plan as a constant, and a session's debug_print_plan prints that plan to its client: a login that read
 * the names could set, empty or forge the judge's settings.
 *
 * Box: netting-image's, T, mutable, its removed side read by two or three readers' containments, its added side by
 * checks of those or by no rule, so the installation holds the judge, captures, nettings and parts of both deliveries.
 *
 * Oracle: specification, the statements of every function of the judge's that read its prefix variable: each an
 * assignment or an IF whose condition alone reads it, and the prefix read only by its one assignment.
 *
 * Features: two and three readers; a netting of olds; a capture alone.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached as ReachedOf } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import type { Expr, PlStatement } from "#compiler/sql/ast.ts"
import { identityHooks, Transform } from "#compiler/sql/transform.ts"
import { settingFunctionsOf } from "#test/support/judge.ts"
import {
	installedShape,
	type Reached,
	shapeGen
} from "#test/unit/physical/netting-image.fixtures.ts"

/** The variable each function of the judge's reads its prefix into (physical/ddl/rules.ts settingVariables). */
const prefixVariable = "__prefix"

/** Whether `read`, walked by `walk`, reads the prefix variable at any depth. */
const readsPrefix = (walk: (t: Transform) => unknown): boolean => {
	let reads = false
	walk(
		new Transform({
			...identityHooks,
			expr: (e) => {
				reads ||= e.kind === "plVar" && e.name === prefixVariable
				return e
			}
		})
	)
	return reads
}

/** Whether `e` holds a sub-query, which makes an expression no simple expression of PL/pgSQL. */
const holdsQuery = (e: Expr): boolean => {
	let held = false
	new Transform({
		...identityHooks,
		expr: (x) => {
			held ||= x.kind === "subquery" || x.kind === "exists"
			return x
		}
	}).expr(e)
	return held
}

/**
 * The statements of `body`, at any depth, that read the prefix where PL/pgSQL may plan it with its value: any statement
 * but an assignment of an expression of no sub-query, an IF's condition or an IF itself, whose branches are walked in
 * turn.
 */
const foldable = (body: ReadonlyArray<PlStatement>): ReadonlyArray<PlStatement> =>
	Arr.flatMap(body, (s): ReadonlyArray<PlStatement> => {
		switch (s.kind) {
			case "assign":
				return holdsQuery(s.value) && readsPrefix((t) => t.expr(s.value)) ? [s] : []
			case "if":
				return [
					...Arr.flatMap(s.branches, (b) =>
						holdsQuery(b.condition) && readsPrefix((t) => t.expr(b.condition)) ? [s] : []
					),
					...Arr.flatMap(s.branches, (b) => foldable(b.body)),
					...foldable(s.else)
				]
			case "forQuery":
				return [...(readsPrefix((t) => t.select(s.query)) ? [s] : []), ...foldable(s.body)]
			case "forRange":
				return [
					...(Arr.some([s.from, s.to], (e) => holdsQuery(e) && readsPrefix((t) => t.expr(e)))
						? [s]
						: []),
					...foldable(s.body)
				]
			case "case":
			case "whenFound":
			case "wholeReads":
			case "perform":
			case "raise":
			case "return":
			case "modify":
			case "returnQuery":
			case "into":
			case "deferConstraints":
				return readsPrefix((t) => t.plStatement(s)) ? [s] : []
		}
	})

/** No function of the judge's names a setting in a statement PL/pgSQL may plan with the prefix's value. */
export const noPlanOfTheJudgesHoldsANameOfItsSettings = property.exhaust(finite(shapeGen), {
	needs: {},
	situations: [
		"two readers",
		"three readers",
		"a netting of olds",
		"a capture alone"
	] satisfies ReadonlyArray<ReachedOf<Reached>>,
	check: (_, c: Case<Reached>) => (shape) =>
		Effect.sync(() => {
			c.note(shape.read === 2 ? "two readers" : "three readers")
			c.note(shape.netted ? "a netting of olds" : "a capture alone")
			const functions = settingFunctionsOf(installedShape(shape))
			assert.ok(functions.length > 0, "the judge's functions")
			assert.deepEqual(
				Arr.flatMap(functions, (f) =>
					Arr.map(foldable(f.created.body.body), (s) => `${f.created.name.name}: ${s.kind}`)
				),
				[],
				"no statement but a simple expression reads the judge's prefix"
			)
		}),
	oracle: {
		kind: "specification",
		name: "every statement of a function of the judge's that reads its prefix: an assignment or an IF's condition of no sub-query"
	},
	box: "T, mutable, its removed side read by two or three readers' containments, its added side by checks of those or by no rule",
	kept: [],
	kills: [
		{
			file: "packages/engine/src/physical/ddl/rules.ts",
			original: "\t\t...settingsSet([clearedSetting(tags)]),\n",
			replacement:
				'\t\t{ kind: "perform", query: core([{ expr: clearedSetting(tags), name: { kind: "derived" } }], [], []) },\n',
			why: "The judge's walk clears its tags by a PERFORM, a statement PL/pgSQL plans with the prefix's value under force_custom_plan: the property fails."
		}
	]
})
