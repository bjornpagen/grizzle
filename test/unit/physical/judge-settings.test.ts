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
 *
 * And a capture costs its own rows' text, whatever the captures before it in its transaction set: it reads no side's
 * captured rows (rules.ts judgeSuffixes `captured`), setting its own under its number, so no capture parses and writes
 * again what an earlier one set, n captures of a transaction n^2 rows' text where each appended to one setting. Oracle:
 * specification, every `current_setting` a capture's statements make, none of a captured side's name.
 *
 * And the judge's plans that name a setting are the same whatever tables it judges: it names no table's setting by its
 * tag, its clearing composing each name from a walked tag's value (rules.ts capturesCleared). Oracle: specification,
 * the suffix of every setting the judge's body names, none a table's.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached as ReachedOf } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Array as Arr, Effect, Order, String as Str } from "effect"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import { applyMark } from "#compiler/physical/ddl/definer.ts"
import type { Expr, PlStatement } from "#compiler/sql/ast.ts"
import { identityHooks, Transform } from "#compiler/sql/transform.ts"
import {
	captureFunctionsOf,
	isClearedName,
	settingFunctionsOf,
	settingSuffixOf
} from "#test/support/judge.ts"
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
			case "deleteEach":
				return readsPrefix((t) => t.select(s.query)) ? [s] : []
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
			case "guarded":
			case "perform":
			case "raise":
			case "return":
			case "modify":
			case "returnQuery":
			case "into":
			case "createSessionTable":
			case "setConstraints":
				return readsPrefix((t) => t.plStatement(s)) ? [s] : []
		}
	})

/**
 * The suffix of the judge's setting `name` names (test/support/judge.ts settingSuffixOf): `<prefix> || '<suffix>'`, or
 * a capture's numbered side, `<prefix> || '<stem>' || <number>::text`, by its stem, every capture's of that side alike.
 * Every name the judge's functions give set_config or current_setting is one, or, in the judge's own body (`judged`), a
 * name its clearing composes from a tag's value (test/support/judge.ts isClearedName), which sets back only a setting
 * another function set and names none of its own, so it is none: any other expression fails the property loudly rather
 * than going uncounted. A load's mark (physical/ddl/definer.ts applyMark), the public setting and the one under the
 * installation's prefix, which a function of the judge's reads to yield to a load's apply (definer.ts yieldToApply) and
 * never sets, is no setting of the judge's: the apply states and clears it (physical/ddl/load-apply.ts), and it names
 * none either.
 */
const suffixOf = (name: Expr | undefined, judged: boolean): ReadonlyArray<string> => {
	if (judged && name !== undefined && isClearedName(name)) {
		return []
	}
	if (name?.kind === "literal" && name.value.kind === "text" && name.value.value === applyMark.public) {
		return []
	}
	const suffix = name === undefined ? undefined : settingSuffixOf(name)
	assert.ok(suffix !== undefined, "a judge's setting is named `<prefix> || '<suffix>'`")
	return suffix === applyMark.suffix ? [] : [suffix]
}

/** The suffix each set_config (`fn` "set_config") or current_setting (`fn` "current_setting") of `e` names, at any depth. */
const namedIn = (
	e: Expr,
	fn: "set_config" | "current_setting",
	judged: boolean
): ReadonlyArray<string> => {
	const named: Array<string> = []
	new Transform({
		...identityHooks,
		expr: (x) => {
			if (x.kind === "call" && x.fn.kind === "builtin" && x.fn.name === fn) {
				for (const suffix of suffixOf(x.args[0], judged)) {
					named.push(suffix)
				}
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
	const judge = identifierOf(identity.ruleJudge())
	const walk = (judged: boolean) =>
		new Transform({
			...identityHooks,
			expr: (e) => {
				if (e.kind === "call" && e.fn.kind === "builtin" && e.fn.name === "set_config") {
					for (const target of suffixOf(e.args[0], judged)) {
						set.add(target)
						const own = Arr.filter(
							Arr.flatMap(e.args.slice(1), (arg) => namedIn(arg, "current_setting", judged)),
							(suffix) => suffix === target
						).length
						reads.set(target, (reads.get(target) ?? 0) - own)
					}
				}
				if (e.kind === "call" && e.fn.kind === "builtin" && e.fn.name === "current_setting") {
					for (const suffix of suffixOf(e.args[0], judged)) {
						reads.set(suffix, (reads.get(suffix) ?? 0) + 1)
					}
				}
				return e
			}
		})
	for (const f of functions) {
		walk(f.created.name.name === judge).plStatements(f.created.body.body)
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

/** Whether `e` reads a setting whose name holds a captured side's stem (rules.ts judgeSuffixes `captured`). */
const readsCaptured = (e: Expr): boolean => {
	let reads = false
	new Transform({
		...identityHooks,
		expr: (x) => {
			if (x.kind === "call" && x.fn.kind === "builtin" && x.fn.name === "current_setting") {
				new Transform({
					...identityHooks,
					expr: (y) => {
						reads ||=
							y.kind === "literal" && y.value.kind === "text" && Str.startsWith("_d")(y.value.value)
						return y
					}
				}).expr(x)
			}
			return x
		}
	}).expr(e)
	return reads
}

/** A capture reads no rows any capture set: each sets its own under its number, so its cost is its own rows' text. */
export const aCaptureReadsNoRowsAnyCaptureSet = property.exhaust(finite(shapeGen), {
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
			const captures = captureFunctionsOf(installedShape(shape))
			assert.ok(captures.length > 0, "the installation's captures")
			const reading: Array<string> = []
			for (const f of captures) {
				new Transform({
					...identityHooks,
					expr: (e) => {
						if (readsCaptured(e)) {
							reading.push(f.created.name.name)
						}
						return e
					}
				}).plStatements(f.created.body.body)
			}
			assert.deepEqual(Arr.dedupe(reading), [], "no capture reads a captured side's setting")
		}),
	oracle: {
		kind: "specification",
		name: "every current_setting a capture's statements make: none of a captured side's name"
	},
	box: "T, mutable, its removed side read by two or three readers' containments, its added side by checks of those or by no rule",
	kept: [],
	kills: [
		{
			file: "packages/engine/src/physical/ddl/rules.ts",
			original: "\t\t\t\t\t\t\t\tcast(variable(side.delta.name), types.text)\n",
			replacement:
				'\t\t\t\t\t\t\t\tcast(binary("||", settingArray(capturedName(variable(settingVariables.prefix), judgeSuffixes.captured(own.tag, side.side), lit.int(1, types.integer)), deltaArrayType("s", side.delta)), variable(side.delta.name)), types.text)\n',
			why: "Each capture appends its rows to the side's first capture's text, parsing and writing again every row an earlier capture set: the property fails."
		}
	]
})

/** A suffix of one table's setting (rules.ts judgeSuffixes `count`, `netted`, `captured`): its kind's stem, then its tag. */
const tableSuffix = regex("^_[cnd]\\d")

/**
 * The judge names no table's setting by its tag: every set_config and current_setting of its body names one of its own
 * (its arm, its tags, its lock ids, its run's mark) or a name its clearing composes from a walked tag's value
 * (rules.ts capturesCleared). Its plans that name a setting are then the same whatever tables it judges and walks, where
 * a clearing of each walked table by its own names planned some for each (N-PM-3, 243 cached plans more in qti-pie's
 * warmed session at 6184c708 than before the settings judge, 151 of them the walked tables' clearings).
 */
export const theJudgeNamesNoTablesSettingByItsTag = property.exhaust(finite(shapeGen), {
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
			const judge = identifierOf(identity.ruleJudge())
			const [judged, ...more] = Arr.filter(
				settingFunctionsOf(installedShape(shape)),
				(f) => f.created.name.name === judge
			)
			assert.ok(judged !== undefined && more.length === 0, "the installation's one judge")
			const named: Array<string> = []
			new Transform({
				...identityHooks,
				expr: (e) => {
					if (
						e.kind === "call" &&
						e.fn.kind === "builtin" &&
						(e.fn.name === "set_config" || e.fn.name === "current_setting")
					) {
						for (const suffix of suffixOf(e.args[0], true)) {
							named.push(suffix)
						}
					}
					return e
				}
			}).plStatements(judged.created.body.body)
			assert.deepEqual(
				Arr.dedupe(Arr.filter(named, (suffix) => tableSuffix.test(suffix))),
				[],
				"the judge names no table's setting by its tag"
			)
		}),
	oracle: {
		kind: "specification",
		name: "the suffix of every setting the judge's body names: none a table's, by its tag"
	},
	box: "T, mutable, its removed side read by two or three readers' containments, its added side by checks of those or by no rule",
	kept: [],
	kills: [
		{
			file: "packages/engine/src/physical/ddl/rules.ts",
			original: "\tconst tablesCleared = isNonEmpty(tables) ? capturesCleared(settings) : []\n",
			replacement:
				"\tconst tablesCleared = [...(isNonEmpty(tables) ? capturesCleared(settings) : []), ...tables.flatMap((t) => settingsSet([clearedSetting(settingName(settings, judgeSuffixes.count(tagNumber(t))))]))]\n",
			why: "The judge sets back each table's count by its own name besides the clearing: the property fails on `_c<tag>`."
		}
	]
})
