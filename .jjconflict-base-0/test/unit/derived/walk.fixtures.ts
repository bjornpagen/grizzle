/** What the properties of walk.test.ts read: its spaces, models and helpers. */

import {
	aimed,
	type Aimed,
	constant,
	element,
	type Gen,
	int,
	map,
	option,
	weighted
} from "@bjornpagen/testing/gen"
import { Array as Arr, Option, Order, Record as Rec, String as Str } from "effect"

import { defined } from "@bjornpagen/testing/assert"
import { SourceLoc } from "#compiler/core/loc.ts"
import type {
	BindMapDesc,
	BindTermDesc,
	ExprDesc,
	FieldDesc,
	HeadTermDesc,
	MatchDesc,
	QueryDesc,
	RowsDesc,
	RuleDesc,
	SourceDesc
} from "#compiler/ir/desc.ts"
import { param } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { logicValue } from "#compiler/query/build/logic.ts"
import { queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { paramValue } from "#compiler/query/build/rule.ts"
import { Id } from "#test/support/ids.ts"

type Binding =
	| { readonly kind: "open" }
	| { readonly kind: "variable" }
	| { readonly kind: "parameter"; readonly name: number }
	| { readonly kind: "literal" }

/** How the import binds one of its free fields: left free, to a variable, or to a parameter by its name's number. */
type Field =
	| { readonly kind: "free" }
	| { readonly kind: "variable" }
	| { readonly kind: "parameter"; readonly name: number }

interface ImportCase {
	readonly imported: number
	readonly importer: number
	readonly fields: readonly [Field, Field]
	/** Whether the importer binds the import, or matches it itself. */
	readonly binds: boolean
	/** The binding of each parameter name of the pool, read only for the names the import holds. */
	readonly bindings: readonly [Binding, Binding, Binding]
	readonly own: Option.Option<number>
}

const pool = 3

const parameterName = (n: number): string => `p${n}`

const fieldGen: Gen<Field> = weighted<Field>([
	[1, (): Field => ({ kind: "free" })],
	[1, (): Field => ({ kind: "variable" })],
	[2, map(int(0, pool - 1), (name): Field => ({ kind: "parameter", name }))]
])

const bindingGen: Gen<Binding> = weighted<Binding>([
	[1, (): Binding => ({ kind: "open" })],
	[1, (): Binding => ({ kind: "variable" })],
	[2, map(int(0, pool - 1), (name): Binding => ({ kind: "parameter", name }))],
	[1, (): Binding => ({ kind: "literal" })]
])

const importCaseGen: Gen<ImportCase> = (source) => ({
	imported: source.draw(int(0, 1)),
	importer: source.draw(int(0, 1)),
	fields: [source.draw(fieldGen), source.draw(fieldGen)],
	binds: source.draw(int(0, 3)) > 0,
	bindings: [source.draw(bindingGen), source.draw(bindingGen), source.draw(bindingGen)],
	own: source.draw(option(int(0, pool - 1)))
})

const R0 = relation("R0", { f0: Id, f1: Id, f2: Id }, ["f0"])

const R1 = relation("R1", { f0: Id, f1: Id, f2: Id }, ["f0"])

const S = schema("S", [R0, R1], [])

const relationAt = (i: number) => (i === 0 ? R0 : R1)

/** The parameter names the import holds. */
const importParameters = (c: ImportCase): ReadonlyArray<number> =>
	Arr.dedupe(Arr.flatMap(c.fields, (f) => (f.kind === "parameter" ? [f.name] : [])))

const bindingOf = (c: ImportCase, name: number): Binding => defined(c.bindings[name])

/** The importer, built through the builders a JavaScript caller drives. */
export const importerOf = (c: ImportCase): unknown => {
	const imported = relationAt(c.imported)
	const importValue = queryOver(S).rule((r: RuleValue) => {
		const vars = varsOver(imported, "i")
		const bindings = Rec.fromEntries(
			Arr.flatMap(c.fields, (f, i) => {
				const name = `f${i + 1}`
				return f.kind === "free"
					? []
					: [[name, f.kind === "variable" ? vars[name] : param(parameterName(f.name), Id)] as const]
			})
		)
		return r.match(imported, { ...bindings, f0: vars["f0"] }).find({ f0: vars["f0"] })
	})
	const outer = relationAt(c.importer)
	return queryOver(S).rule((r: RuleValue) => {
		const vars = varsOver(outer, "o")
		const source = c.binds
			? importValue.bind(
					Rec.fromEntries(
						Arr.flatMap(importParameters(c), (name): ReadonlyArray<readonly [string, unknown]> => {
							const b = bindingOf(c, name)
							switch (b.kind) {
								case "open":
									return []
								case "variable":
									return [[parameterName(name), vars["f1"]] as const]
								case "parameter":
									return [[parameterName(name), param(parameterName(b.name), Id)] as const]
								case "literal":
									return [[parameterName(name), "00000000-0000-4000-8000-000000000001"] as const]
							}
						})
					)
				)
			: importValue
		const matched = r
			.match(outer, { f0: vars["f0"], f1: vars["f1"] })
			.match(source, { f0: vars["f0"] })
		const conditioned = Option.match(c.own, {
			onNone: () => matched,
			onSome: (name) =>
				matched.where(logicValue.eq(vars["f1"], paramValue(parameterName(name), Id)))
		})
		return conditioned.find({ f0: vars["f0"] })
	})
}

/** The inputs the rule gives the importer, as `queryUses` spells a parameter. */
export const expectedInputs = (c: ImportCase): ReadonlyArray<string> => {
	const imported = importParameters(c)
	const open = c.binds ? Arr.filter(imported, (n) => bindingOf(c, n).kind === "open") : imported
	const fromBindings = c.binds
		? Arr.flatMap(imported, (n) => {
				const b = bindingOf(c, n)
				return b.kind === "parameter" ? [b.name] : []
			})
		: []
	const own = Option.toArray(c.own)
	return Arr.sort(
		Arr.map(Arr.dedupe([...open, ...fromBindings, ...own]), (n) => `parameter ${parameterName(n)}`),
		Order.String
	)
}

export type ImportFeature =
	| "an input bound to a variable"
	| "an input bound to an importer's parameter"
	| "an input bound to a literal"
	| "an input the binding leaves open"
	| "the import matched itself"
	| "an importer's parameter named as an import's"
	| "a parameterless importer of a parameterized import"

export const featuresOf = (
	c: ImportCase,
	inputs: ReadonlyArray<string>
): ReadonlyArray<ImportFeature> => {
	const imported = importParameters(c)
	const kinds = c.binds ? Arr.map(imported, (n) => bindingOf(c, n).kind) : []
	return [
		...(Arr.contains(kinds, "variable") ? ["an input bound to a variable" as const] : []),
		...(Arr.contains(kinds, "parameter")
			? ["an input bound to an importer's parameter" as const]
			: []),
		...(Arr.contains(kinds, "literal") ? ["an input bound to a literal" as const] : []),
		...(Arr.contains(kinds, "open") ? ["an input the binding leaves open" as const] : []),
		...(!c.binds && imported.length > 0 ? ["the import matched itself" as const] : []),
		...(Option.exists(c.own, (n) => Arr.contains(imported, n))
			? ["an importer's parameter named as an import's" as const]
			: []),
		...(inputs.length === 0 && imported.length > 0
			? ["a parameterless importer of a parameterized import" as const]
			: [])
	]
}

/**
 * R1 importing R0's query of one parameter, p0 at f1, under `binding` for it (or matching it itself where `binds` is
 * false), with `own` a parameter of its own.
 */
const importing = (
	binding: Binding,
	more: Partial<Pick<ImportCase, "binds" | "own">>
): Gen<ImportCase> =>
	constant<ImportCase>({
		imported: 0,
		importer: 1,
		fields: [{ kind: "parameter", name: 0 }, { kind: "free" }],
		binds: true,
		bindings: [binding, { kind: "open" }, { kind: "open" }],
		own: Option.none(),
		...more
	})

/**
 * A case that reaches `feature` on every draw: the import's one parameter bound to a variable, to the importer's p1,
 * to a literal, which leaves the importer no parameter, or left open; the import matched itself; or the importer's own
 * parameter named p0.
 */
const aimOf = (feature: ImportFeature): Gen<ImportCase> => {
	switch (feature) {
		case "an input bound to a variable":
			return importing({ kind: "variable" }, {})
		case "an input bound to an importer's parameter":
			return importing({ kind: "parameter", name: 1 }, {})
		case "an input bound to a literal":
		case "a parameterless importer of a parameterized import":
			return importing({ kind: "literal" }, {})
		case "an input the binding leaves open":
			return importing({ kind: "open" }, {})
		case "the import matched itself":
			return importing({ kind: "open" }, { binds: false })
		case "an importer's parameter named as an import's":
			return importing({ kind: "open" }, { own: Option.some(0) })
	}
}

/**
 * The property's space: importCaseGen, and a steered case whose turn aims at a pending situation drawn at it (aimOf),
 * so the steered phase reaches every situation in at most as many cases as there are.
 */
export const importCaseSpace: Aimed<ImportCase, ImportFeature> = aimed(importCaseGen, {
	"an input bound to a variable": aimOf("an input bound to a variable"),
	"an input bound to an importer's parameter": aimOf("an input bound to an importer's parameter"),
	"an input bound to a literal": aimOf("an input bound to a literal"),
	"an input the binding leaves open": aimOf("an input the binding leaves open"),
	"the import matched itself": aimOf("the import matched itself"),
	"an importer's parameter named as an import's": aimOf(
		"an importer's parameter named as an import's"
	),
	"a parameterless importer of a parameterized import": aimOf(
		"a parameterless importer of a parameterized import"
	)
})

/** The type a scalar parameter of the bound-input cases is read at. */
const int4Desc: FieldDesc = { kind: "pg", type: "int4" }

/** The one place every Description the parts' cases build is written at. */
const loc = SourceLoc("walk.fixtures", [])

/** A rules stage of one arm, as a Description holds it. */
const ruleQuery = (arm: Partial<Omit<RuleDesc, "loc">>): QueryDesc => ({
	stage: {
		kind: "rules",
		loc,
		arms: [{ loc, vars: [], matches: [], where: [], head: {}, interiors: [], attach: [], ...arm }]
	}
})

/** A match of `source` at `bindings`. */
const matching = (source: SourceDesc, bindings: Readonly<Record<string, ExprDesc>>): MatchDesc => ({
	loc,
	source,
	bindings
})

/** A query matching the relation `name` alone. */
const reading = (name: string): QueryDesc =>
	ruleQuery({ matches: [matching({ kind: "relation", name }, {})] })

/** An import of `query` under `bind`. */
const importOf = (query: QueryDesc, bind: BindMapDesc): SourceDesc => ({
	kind: "query",
	query,
	bind
})

/** Rows of `query` under `bind`, as a bind map or a call binds them. */
const rowsOf = (query: QueryDesc, bind: BindMapDesc): RowsDesc => ({
	kind: "rows",
	query,
	bind
})

/** A relational negation of `source`. */
const absentOf = (source: SourceDesc): ExprDesc & HeadTermDesc => ({
	kind: "absent",
	source,
	bindings: {}
})

/**
 * Every part of a query a nested query is read in (schema/walk.ts queryUses): a match, a negation in a filter or in the
 * head, a call's rows argument, an import's bind map, a bind map's rows' own bind map, an attachment and an interior
 * stage's arm.
 */
const nestedParts = [
	"match",
	"negation",
	"headNegation",
	"callRows",
	"bindRows",
	"nestedBindRows",
	"attachment",
	"interior"
] as const
export type NestedPart = (typeof nestedParts)[number]

export const nestedPartGen: Gen<NestedPart> = element(nestedParts)

/** The query each part's case reads: a nearest-neighbour search over Near, read under the empty bind map. */
export const nearest: QueryDesc = {
	stage: {
		kind: "approx",
		loc,
		input: reading("Near").stage,
		by: "distance",
		take: { kind: "literal", k: 3 }
	}
}

/** A query over T that reads `nearest` in `part`, every other import it makes bound to a literal. */
export const readingIn = (part: NestedPart): QueryDesc => {
	const t = matching({ kind: "relation", name: "T" }, {})
	const bound: BindMapDesc = { p: { kind: "literal", value: 1 } }
	switch (part) {
		case "match":
			return ruleQuery({ matches: [t, matching(importOf(nearest, {}), {})] })
		case "negation":
			return ruleQuery({ matches: [t], where: [absentOf(importOf(nearest, {}))] })
		case "headNegation":
			return ruleQuery({ matches: [t], head: { h: absentOf(importOf(nearest, {})) } })
		case "callRows":
			return ruleQuery({
				matches: [
					t,
					matching({ kind: "call", function: "f", args: { rows: rowsOf(nearest, {}) } }, {})
				]
			})
		case "bindRows":
			return ruleQuery({
				matches: [t, matching(importOf(reading("P"), { x: rowsOf(nearest, {}) }), {})]
			})
		case "nestedBindRows":
			return ruleQuery({
				matches: [
					t,
					matching(
						importOf(reading("P"), {
							x: rowsOf(reading("P"), { ...bound, y: rowsOf(nearest, {}) })
						}),
						{}
					)
				]
			})
		case "attachment":
			return ruleQuery({
				matches: [t],
				attach: [
					{ loc, name: "a", child: ruleQuery({ matches: [matching(importOf(nearest, {}), {})] }) }
				]
			})
		case "interior":
			return ruleQuery({
				matches: [t],
				interiors: [
					{
						id: "i",
						arms: [
							{
								loc,
								vars: [],
								matches: [matching(importOf(nearest, {}), {})],
								where: [],
								head: {},
								interiors: [],
								attach: []
							}
						]
					}
				]
			})
	}
}

/**
 * Each input an imported query reads under a bind map that names it, by the input's kind and the binding's: a scalar
 * parameter or a relation parameter, bound to a literal, to a relation parameter of the importer's (y) or to rows of a
 * query reading R.
 */
const boundInputs = [
	"parameter/literal",
	"parameter/relationParam",
	"parameter/rows",
	"relationParameter/literal",
	"relationParameter/relationParam",
	"relationParameter/rows"
] as const
export type BoundInput = (typeof boundInputs)[number]

export const boundInputGen: Gen<BoundInput> = element(boundInputs)

/** The query `form` reads: one reading its input x, imported under a bind map binding x as `form` says. */
export const importBinding = (form: BoundInput): QueryDesc => {
	const [input, binding] = Str.split(form, "/")
	const imported =
		input === "parameter"
			? ruleQuery({
					matches: [
						matching(
							{ kind: "relation", name: "R" },
							{ a: { kind: "param", name: "x", type: int4Desc } }
						)
					]
				})
			: ruleQuery({ matches: [matching({ kind: "param", name: "x", heading: {} }, {})] })
	const term: BindTermDesc =
		binding === "literal"
			? { kind: "literal", value: 1 }
			: binding === "relationParam"
				? { kind: "relationParam", name: "y" }
				: rowsOf(reading("R"), {})
	return ruleQuery({ matches: [matching(importOf(imported, { x: term }), {})] })
}

/**
 * The inputs the importer of `form` needs, as a refusal names them, in name order: x where the binding is of another
 * kind than x, so it binds nothing of it, and the importer's own relation parameter y where the binding is it.
 */
export const boundInputsOf = (form: BoundInput): ReadonlyArray<string> => {
	const [input, binding] = Str.split(form, "/")
	const relational = binding === "relationParam" || binding === "rows"
	const open = (input === "parameter") === relational
	return Arr.sort(
		[
			...(open ? [input === "parameter" ? "parameter x" : "relation parameter x"] : []),
			...(binding === "relationParam" ? ["relation parameter y"] : [])
		],
		Order.String
	)
}
