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
import { Array as Arr, Effect, Order } from "effect"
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

/**
 * The suffix of the judge's setting `name` names (physical/ddl/rules.ts settingName): `<prefix> || '<suffix>'`, the
 * prefix variable concatenated with a text literal. Every name the judge's functions give set_config or current_setting
 * is one, so any other expression fails the property loudly rather than going uncounted.
 */
const suffixOf = (name: Expr | undefined): string => {
	assert.ok(
		name?.kind === "binary" &&
			name.op === "||" &&
			name.left.kind === "plVar" &&
			name.left.name === prefixVariable &&
			name.right.kind === "literal" &&
			name.right.value.kind === "text",
		"a judge's setting is named `<prefix> || '<suffix>'`"
	)
	return name.right.value.value
}

/** The suffix each set_config (`fn` "set_config") or current_setting (`fn` "current_setting") of `e` names, at any depth. */
const namedIn = (e: Expr, fn: "set_config" | "current_setting"): ReadonlyArray<string> => {
	const named: Array<string> = []
	new Transform({
		...identityHooks,
		expr: (x) => {
			if (x.kind === "call" && x.fn.kind === "builtin" && x.fn.name === fn) {
				named.push(suffixOf(x.args[0]))
			}
			return x
		}
	}).expr(e)
	return named
}

/**
 * The suffixes of the judge's settings the functions of `functions` set (set_config, a clearing to the empty text among
 * them), and those one of them reads (current_setting), each read counted but where it reads the very setting the
 * set_config around it sets, as an append does (rules.ts appendedTo, which reads its own setting to extend it): that
 * read serves the write alone.
 */
const settingsUsed = (
	functions: ReturnType<typeof settingFunctionsOf>
): { readonly set: ReadonlySet<string>; readonly read: ReadonlySet<string> } => {
	const set = new Set<string>()
	const reads = new Map<string, number>()
	const walk = new Transform({
		...identityHooks,
		expr: (e) => {
			if (e.kind === "call" && e.fn.kind === "builtin" && e.fn.name === "set_config") {
				const target = suffixOf(e.args[0])
				set.add(target)
				const own = Arr.filter(
					Arr.flatMap(e.args.slice(1), (arg) => namedIn(arg, "current_setting")),
					(suffix) => suffix === target
				).length
				reads.set(target, (reads.get(target) ?? 0) - own)
			}
			if (e.kind === "call" && e.fn.kind === "builtin" && e.fn.name === "current_setting") {
				const suffix = suffixOf(e.args[0])
				reads.set(suffix, (reads.get(suffix) ?? 0) + 1)
			}
			return e
		}
	})
	for (const f of functions) {
		walk.plStatements(f.created.body.body)
	}
	return {
		set,
		read: new Set(Arr.flatMap([...reads], ([suffix, n]) => (n > 0 ? [suffix] : [])))
	}
}

/**
 * Every setting a function of the judge's sets, one of them reads, beyond the read an append makes of its own setting: a setting no function reads is a
 * statement every run plans and evaluates for nothing (warm-memory.test.ts holds the plans a session keeps).
 */
export const everySettingTheJudgeSetsOneOfItsFunctionsReads = property.exhaust(finite(shapeGen), {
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
			const used = settingsUsed(settingFunctionsOf(installedShape(shape)))
			assert.ok(used.set.size > 0, "the judge's functions set its settings")
			assert.deepEqual(
				Arr.filter(Arr.sort([...used.set], Order.String), (suffix) => !used.read.has(suffix)),
				[],
				"every setting the judge's functions set, one of them reads"
			)
		}),
	oracle: {
		kind: "specification",
		name: "the suffixes of the settings the judge's functions set, each among those one of them reads beyond an append's read of its own"
	},
	box: "T, mutable, its removed side read by two or three readers' containments, its added side by checks of those or by no rule: no sealed unit, so no part reads a judge run's mark",
	kept: [],
	kills: [
		{
			file: "packages/engine/src/physical/ddl/rules.ts",
			original: "\tconst runMark = ordered.some((part) => sealedKeys(part).size > 0)\n",
			replacement: "\tconst runMark = ordered.length >= 0\n",
			why: "The judge draws its run's mark where no part reads it: the property fails on `_run`."
		},
		{
			file: "packages/engine/src/physical/ddl/rules.ts",
			original: "\t\t\tvalue: settingArray(tags, arrayOf(tagType))\n",
			replacement: '\t\t\tvalue: lit.text("{}", arrayOf(tagType))\n',
			why: "The judge's walk no longer reads the tags its captures append: only their own appends read `_tags`, which the property refuses to count."
		}
	]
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
