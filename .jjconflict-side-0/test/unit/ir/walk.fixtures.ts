/** What the properties of walk.test.ts read: its space and its oracle. */

import { defined } from "@bjornpagen/testing/assert"
import {
	array,
	boolean,
	constant,
	element,
	type Gen,
	map,
	oneOf,
	recursive
} from "@bjornpagen/testing/gen"
import { Array as Arr, Record as Rec } from "effect"
import { SourceLoc } from "#compiler/core/loc.ts"
import {
	type BindTermDesc,
	type ExprDesc,
	guardedExpr,
	type Inferred,
	type InferredExpr,
	type InferredHead,
	type InferredMatch,
	type InferredQuery,
	type InferredRule,
	type InferredSource,
	type InferredStage,
	type Located,
	type QueryStageDesc
} from "#compiler/ir/desc.ts"

/** Every kind of expression, each once. */
const kindRoster: { readonly [K in ExprDesc["kind"]]: K } = {
	var: "var",
	field: "field",
	value: "value",
	parent: "parent",
	param: "param",
	literal: "literal",
	compute: "compute",
	cast: "cast",
	base: "base",
	retype: "retype",
	guarded: "guarded",
	cond: "cond",
	cases: "cases",
	when: "when",
	compare: "compare",
	between: "between",
	in: "in",
	and: "and",
	or: "or",
	not: "not",
	allen: "allen",
	pointIn: "pointIn",
	absent: "absent",
	exists: "exists",
	closedAt: "closedAt",
	closedRow: "closedRow",
	closedHas: "closedHas",
	call: "call",
	variant: "variant"
}

export const exprKinds = Rec.values(kindRoster)

/**
 * What a case reached: each kind of expression it holds, a variable and a parameter only an imported query's bind map
 * reads, a relation parameter a bind map binds, and a variable an imported query reads in its own scope.
 */
export type Feature =
	| `holds ${ExprDesc["kind"]}`
	| "a variable only a bind map reads"
	| "a parameter only a bind map reads"
	| "a relation parameter bound"
	| "an import's own variable"

/** A few names, so one name stands for a variable, a field and a parameter in several places. */
const name = element(["a", "b", "c"])

const loc = SourceLoc("a walked expression", ["walk"])

const integer = { kind: "pg", type: "int4" } as const

const leaf: Gen<InferredExpr> = oneOf<InferredExpr>([
	map(name, (v) => ({ kind: "var", var: v })),
	map(name, (field) => ({ kind: "field", field })),
	constant({ kind: "value" }),
	map(name, (column) => ({ kind: "parent", column })),
	map(name, (n) => ({ kind: "param", name: n, type: integer })),
	constant({ kind: "literal", value: 1 })
])

/** A record over two names, each present or not, its values `value`'s. */
const record =
	<A>(value: Gen<A>): Gen<Readonly<Record<string, A>>> =>
	(source) =>
		Rec.fromEntries(
			Arr.flatMap(["a", "b"], (key) =>
				source.draw(boolean) ? [[key, source.draw(value)] as const] : []
			)
		)

/** A query of one rule in its own scope: a match's bindings, a condition and a head term, each of `inner`'s terms. */
const nested =
	(inner: Gen<InferredExpr>): Gen<InferredQuery> =>
	(source) => ({
		stage: {
			kind: "rules",
			loc,
			arms: [
				{
					vars: [],
					matches: [
						{ source: { kind: "relation", name: "R" }, bindings: source.draw(record(inner)), loc }
					],
					where: [source.draw(inner)],
					head: { h: source.draw(inner) },
					interiors: [],
					attach: [],
					loc
				}
			]
		}
	})

/** What a bind map binds a parameter to: a term of `inner`'s, or a relation parameter of the importer. */
const bound = (inner: Gen<InferredExpr>): Gen<BindTermDesc<Located, Inferred>> =>
	oneOf<BindTermDesc<Located, Inferred>>([
		inner,
		map(name, (n) => ({ kind: "relationParam", name: n }))
	])

/** How a space holds each query it imports: as generated, or behind a tripwire (tripwire). */
type Imported = (q: InferredQuery) => InferredQuery

const asGenerated: Imported = (q) => q

/**
 * What an absent negates or an exists asks of: every kind of source, an imported query and a step with a bind map and
 * a scope of its own, and a call of a value argument and of rows of an imported query under a bind map, each imported
 * query held as `imported` holds it.
 */
const sourceOf = (inner: Gen<InferredExpr>, imported: Imported): Gen<InferredSource> =>
	oneOf<InferredSource>([
		constant({ kind: "relation", name: "R" }),
		(source) => ({
			kind: "query",
			query: imported(source.draw(nested(inner))),
			bind: source.draw(record(bound(inner)))
		}),
		(source) => ({
			kind: "step",
			query: imported(source.draw(nested(inner))),
			bind: source.draw(record(bound(inner)))
		}),
		map(name, (n) => ({ kind: "param", name: n, heading: { x: integer } })),
		map(name, (n) => ({ kind: "paramOf", name: n, relation: "R" })),
		constant({ kind: "interior", id: "i" }),
		constant({ kind: "self" }),
		constant({ kind: "delta", side: "added", relation: "R" }),
		constant({
			kind: "context",
			context: {
				name: "Session",
				fields: { x: integer },
				source: { kind: "token", claim: undefined }
			}
		}),
		constant({ kind: "row", heading: { x: integer } }),
		(source) => ({
			kind: "call",
			function: "f",
			args: {
				v: source.draw(inner),
				r: {
					kind: "rows",
					query: imported(source.draw(nested(inner))),
					bind: source.draw(record(bound(inner)))
				}
			}
		})
	])

/**
 * One more level over `inner`: every kind that holds terms, each with its terms of `inner`'s, each imported query held
 * as `imported` holds it.
 */
const node =
	(imported: Imported) =>
	(inner: Gen<InferredExpr>): Gen<InferredExpr> => {
		const some = array(inner, { min: 0, max: 3 })
		const nonEmpty: Gen<Arr.NonEmptyReadonlyArray<InferredExpr>> = (source) => [
			source.draw(inner),
			...source.draw(array(inner, { min: 0, max: 2 }))
		]
		return oneOf<InferredExpr>([
			map(some, (args) => ({ kind: "compute", fn: "add", args })),
			map(inner, (a) => ({ kind: "compute", fn: "round", args: [a], scale: 2 })),
			map(inner, (arg) => ({ kind: "cast", to: integer, arg })),
			map(inner, (arg) => ({ kind: "base", arg })),
			map(inner, (arg) => guardedExpr({ kind: "nonzero" }, arg)),
			(source) => ({
				kind: "cond",
				pred: source.draw(inner),
				onTrue: source.draw(inner),
				onFalse: source.draw(inner)
			}),
			(source) => ({
				kind: "when",
				guard: { kind: "nonzero" },
				subject: source.draw(inner),
				proved: source.draw(inner),
				otherwise: source.draw(inner)
			}),
			(source) => ({
				kind: "compare",
				op: "eq",
				left: source.draw(inner),
				right: source.draw(inner)
			}),
			(source) => ({
				kind: "between",
				arg: source.draw(inner),
				low: source.draw(inner),
				high: source.draw(inner)
			}),
			map(inner, (arg) => ({ kind: "in", arg, values: [1, 2] })),
			map(nonEmpty, (args) => ({ kind: "and", args })),
			map(nonEmpty, (args) => ({ kind: "or", args })),
			map(inner, (arg) => ({ kind: "not", arg })),
			(source) => ({ kind: "allen", left: source.draw(inner), mask: 1, right: source.draw(inner) }),
			(source) => ({ kind: "pointIn", point: source.draw(inner), range: source.draw(inner) }),
			(source) => ({
				kind: "absent",
				source: source.draw(sourceOf(inner, imported)),
				bindings: source.draw(record(inner))
			}),
			(source) => ({
				kind: "exists",
				source: source.draw(sourceOf(inner, imported)),
				bindings: source.draw(record(inner))
			}),
			map(nonEmpty, (args) => ({ kind: "closedAt", relation: "C", field: "f", args })),
			map(some, (args) => ({ kind: "closedRow", relation: "C", args })),
			map(nonEmpty, (args) => ({ kind: "closedHas", relation: "C", args })),
			map(record(inner), (args) => ({ kind: "call", function: "f", args })),
			map(inner, (arg) => ({ kind: "retype", to: integer, arg })),
			map(inner, (arg) => ({ kind: "variant", op: { kind: "tag" }, args: [arg] })),
			map(inner, (arg) => ({
				kind: "variant",
				op: { kind: "field", handle: "a", field: "b" },
				args: [arg]
			}))
		])
	}

/**
 * Expressions at most three levels deep, of every kind, a leaf first so a failure shrinks toward one, each imported
 * query held as `imported` holds it.
 */
const exprsHolding = (imported: Imported, depth: number): Gen<InferredExpr> =>
	recursive(leaf, node(imported), depth)

/** Expressions at most three levels deep, of every kind, a leaf first so a failure shrinks toward one. */
export const exprs: Gen<InferredExpr> = exprsHolding(asGenerated, 3)

/** A value's members that hold no expression of its scope: a cast's type, a literal's, a guard, an in's values, a
 * variant's operation. */
const termless: ReadonlySet<string> = new Set([
	"to",
	"type",
	"guard",
	"values",
	"heading",
	"context",
	"op"
])

/** A node the oracle reached: whether it stands in the walked expression's own scope, and whether through a bind map. */
interface Site {
	readonly node: object
	readonly kind: unknown
	readonly own: boolean
	readonly bound: boolean
}

/**
 * The oracle: the nodes below `value`'s members, walked over the description's own values rather than by its kinds,
 * every one if `deep`, else the first on each path. Each object reachable is visited but through a member `termless`
 * names; one at an import's `query` member stands in a scope of its own, one at a `bind` member is bound, and an object
 * at a `source` member is a source, and a call's rows argument (kind "rows") the query and bind map it passes, never
 * a node.
 */
const sitesBelow = (value: object, deep: boolean): ReadonlyArray<Site> => {
	const out: Array<Site> = []
	const members = (v: object, own: boolean, bound: boolean): void => {
		for (const [key, member] of Rec.toEntries(v)) {
			if (!termless.has(key)) {
				reach(member, own && key !== "query", bound || key === "bind", key === "source")
			}
		}
	}
	const reach = (v: unknown, own: boolean, bound: boolean, isSource: boolean): void => {
		if (Arr.isArray(v)) {
			for (const item of v) {
				reach(item, own, bound, false)
			}
			return
		}
		if (v === null || typeof v !== "object") {
			return
		}
		const kind: unknown = Reflect.get(v, "kind")
		if (kind !== undefined && !isSource && kind !== "rows") {
			out.push({ node: v, kind, own, bound })
			if (!deep) {
				return
			}
		}
		members(v, own, bound)
	}
	members(value, true, false)
	return out
}

/** Every node `e` holds, itself among them, at any depth of its own scope or an import's. */
const sitesOf = (e: InferredExpr): ReadonlyArray<Site> => [
	{ node: e, kind: e.kind, own: true, bound: false },
	...sitesBelow(e, true)
]

const nameOf = (site: Site): unknown => Reflect.get(site.node, site.kind === "var" ? "var" : "name")

/** The names of the leaves of `kind` an expression holds: in its own scope (`own`), or in an import's (not `own`). */
export const leafNames = (
	e: InferredExpr,
	kind: "var" | "param" | "relationParam",
	own: boolean
): ReadonlySet<unknown> =>
	new Set(
		Arr.map(
			Arr.filter(sitesOf(e), (s) => s.kind === kind && s.own === own),
			nameOf
		)
	)

/** The kinds of every node `e` holds in its own scope. */
export const kindsIn = (e: InferredExpr): ReadonlySet<unknown> =>
	new Set(
		Arr.map(
			Arr.filter(sitesOf(e), (s) => s.own),
			(s) => s.kind
		)
	)

/** The names of the leaves of `kind` `e` reads in its own scope only through a bind map. */
export const bindOnly = (e: InferredExpr, kind: "var" | "param"): ReadonlySet<unknown> => {
	const own = Arr.filter(sitesOf(e), (s) => s.kind === kind && s.own)
	const unbound = new Set(
		Arr.map(
			Arr.filter(own, (s) => !s.bound),
			nameOf
		)
	)
	return new Set(Arr.filter(Arr.map(own, nameOf), (n) => !unbound.has(n)))
}

/**
 * The terms `e` holds directly, in the order its description states them, as the oracle walks its values: the first
 * node on each path from its own members, an imported query's and a relation parameter aside.
 */
export const directTerms = (e: InferredExpr): ReadonlyArray<unknown> =>
	Arr.map(
		Arr.filter(sitesBelow(e, false), (s) => s.own && s.kind !== "relationParam"),
		(s) => s.node
	)

/** The reads of the stage of any query a description imports: none, for a walk that never enters one. */
interface ImportReads {
	count: number
}

/** `q` behind a tripwire: each read of its stage counted in `reads`. */
const tripwire =
	(reads: ImportReads): Imported =>
	(q) => ({
		get stage(): InferredStage {
			reads.count += 1
			return q.stage
		}
	})

/** A head term of every kind: a scalar term, a count, an aggregate of a term, and a producer of one and of two. */
const headTerm = (inner: Gen<InferredExpr>): Gen<InferredHead> =>
	oneOf<InferredHead>([
		inner,
		constant({ kind: "aggregate", fn: "count" }),
		map(inner, (arg) => ({ kind: "aggregate", fn: "sum", arg })),
		map(inner, (arg) => ({ kind: "producer", fn: "pack", args: [arg] })),
		(source) => ({
			kind: "producer",
			fn: "intersection",
			args: [source.draw(inner), source.draw(inner)]
		})
	])

/** At least one and at most two of `gen`'s. */
const oneOrTwo =
	<A>(gen: Gen<A>): Gen<Arr.NonEmptyReadonlyArray<A>> =>
	(source) => [source.draw(gen), ...source.draw(array(gen, { min: 0, max: 1 }))]

/**
 * A rule of every part: matches of every source, conditions and head terms of every kind of `inner`'s, and, where
 * `child` is given, an interior of one arm and an attachment of one of its queries, all in the rule's own namespace.
 */
const ruleOf = (
	inner: Gen<InferredExpr>,
	imported: Imported,
	child: Gen<InferredQuery> | undefined
): Gen<InferredRule> => {
	const match: Gen<InferredMatch> = (source) => ({
		source: source.draw(sourceOf(inner, imported)),
		bindings: source.draw(record(inner)),
		loc
	})
	const flat: Gen<InferredRule> = (source) => ({
		vars: [],
		matches: source.draw(array(match, { min: 0, max: 2 })),
		where: source.draw(array(inner, { min: 0, max: 2 })),
		head: source.draw(record(headTerm(inner))),
		interiors: [],
		attach: [],
		loc
	})
	if (child === undefined) {
		return flat
	}
	return (source) => ({
		...source.draw(flat),
		interiors: source.draw(
			array(
				map(flat, (arm) => ({ id: "i", arms: [arm] })),
				{ min: 0, max: 1 }
			)
		),
		attach: source.draw(
			array(
				map(child, (c) => ({ name: "a", child: c, loc })),
				{ min: 0, max: 1 }
			)
		)
	})
}

/** A take's bound: a literal, or a parameter. */
const takeBound: Gen<
	Extract<QueryStageDesc<Located, Inferred>, { readonly kind: "take" }>["take"]
> = oneOf<Extract<QueryStageDesc<Located, Inferred>, { readonly kind: "take" }>["take"]>([
	constant({ kind: "literal", k: 1 }),
	map(name, (n) => ({ kind: "param", name: n }))
])

/** A kind of stage a walked query's last stage may be: any but an order, which only a take reads. */
type StageKind = Exclude<InferredStage["kind"], "order">

/** Every kind of stage a walked query's last stage may be, each once. */
const stageRoster: { readonly [K in StageKind]: K } = {
	rules: "rules",
	recursive: "recursive",
	union: "union",
	attach: "attach",
	named: "named",
	approx: "approx",
	take: "take"
}

/** Every kind of stage a walked query's last stage may be. */
const stageKinds = Rec.values(stageRoster)

/** What a query's case reached: each kind of its last stage, and each place only a parameter of one kind stands. */
export type QueryFeature =
	| `a ${InferredStage["kind"]} stage`
	| "a take bound to a parameter"
	| "a relation parameter as a source"
	| "an imported query read"

/**
 * A stage of each kind over rules of `inner`'s terms: rules, a recursive definition, a union, a name, an approximation,
 * a take of an order, and, `depth` above zero, an attachment, whose child and whose rules' interiors and attachments
 * are queries `depth - 1` deep; a take's bound drawn by `bound`.
 */
const stagesOf = (
	inner: Gen<InferredExpr>,
	imported: Imported,
	depth: number,
	bound: typeof takeBound
): Readonly<Partial<Record<StageKind, Gen<InferredStage>>>> &
	Readonly<Record<Exclude<StageKind, "attach">, Gen<InferredStage>>> => {
	const child = depth === 0 ? undefined : queryOf(inner, imported, depth - 1)
	const arms = oneOrTwo(ruleOf(inner, imported, child))
	const rules: Gen<InferredStage> = map(arms, (a) => ({ kind: "rules", arms: a, loc }))
	const flat = {
		rules,
		recursive: (source) => ({
			kind: "recursive",
			recursive: { name: "r", row: {}, base: source.draw(arms), rec: source.draw(arms) },
			loc
		}),
		union: (source) => ({
			kind: "union",
			input: source.draw(rules),
			arms: source.draw(arms),
			loc
		}),
		named: map(rules, (input) => ({ kind: "named", input, name: "n", loc })),
		approx: map(rules, (input) => ({
			kind: "approx",
			input,
			by: "v",
			take: { kind: "literal", k: 1 },
			loc
		})),
		take: (source) => ({
			kind: "take",
			input: { kind: "order", input: source.draw(rules), order: [], loc },
			take: source.draw(bound),
			loc
		})
	} as const satisfies Readonly<Record<Exclude<StageKind, "attach">, Gen<InferredStage>>>
	return child === undefined
		? flat
		: {
				...flat,
				attach: (source) => ({
					kind: "attach",
					input: source.draw(rules),
					attach: { name: "a", child: source.draw(child), loc }
				})
			}
}

/**
 * A query of every kind of stage over rules of `inner`'s terms: rules, a recursive definition, a union, a name, an
 * approximation, a take of an order, and, `depth` above zero, an attachment, whose child and whose rules' interiors and
 * attachments are queries `depth - 1` deep.
 */
const queryOf = (
	inner: Gen<InferredExpr>,
	imported: Imported,
	depth: number
): Gen<InferredQuery> => {
	const {
		rules,
		recursive: recursiveStage,
		union,
		named,
		approx,
		take,
		attach
	} = stagesOf(inner, imported, depth, takeBound)
	const flat: Arr.NonEmptyReadonlyArray<Gen<InferredStage>> = [
		rules,
		recursiveStage,
		union,
		named,
		approx,
		take
	]
	return map(oneOf<InferredStage>(attach === undefined ? flat : [...flat, attach]), (stage) => ({
		stage
	}))
}

/** A query of every stage, its rules of every part, and the count of reads of the queries it imports. */
interface WalkedQuery {
	readonly query: InferredQuery
	readonly reads: ImportReads
}

/**
 * Queries of every stage and every part of a rule, an attachment's child and an interior's arms among them, holding
 * expressions at most two levels deep of every kind, each imported query behind a tripwire counting the reads of its
 * stage (ImportReads), one count per case.
 */
export const walkedQueries: Gen<WalkedQuery> = (source) => {
	const reads: ImportReads = { count: 0 }
	const imported = tripwire(reads)
	return { query: source.draw(queryOf(exprsHolding(imported, 2), imported, 1)), reads }
}

/** An object a query's own namespace holds, by the oracle: its kind, and its name where it has one. */
interface OwnSite {
	readonly kind: unknown
	readonly name: unknown
}

/**
 * The objects a query holds in its own namespace, by the oracle: each object with a kind its values reach outside an
 * imported query (a member `query`) and outside a member `termless` names, walked as data by no stage's, rule's or
 * source's spelling. It reads no imported query's stage.
 */
export const ownSites = (q: InferredQuery): ReadonlyArray<OwnSite> => {
	const out: Array<OwnSite> = []
	const reach = (v: unknown): void => {
		if (Arr.isArray(v)) {
			for (const item of v) {
				reach(item)
			}
			return
		}
		if (v === null || typeof v !== "object") {
			return
		}
		const kind: unknown = Reflect.get(v, "kind")
		if (kind !== undefined) {
			out.push({ kind, name: Reflect.get(v, "name") })
		}
		for (const [key, member] of Rec.toEntries(v)) {
			if (key !== "query" && !termless.has(key)) {
				reach(member)
			}
		}
	}
	reach(q)
	return out
}

/** The parameters a query reads in its own namespace, by the oracle: the name of each own site of kind param, paramOf or relationParam. */
export const ownParamNames = (q: InferredQuery): ReadonlySet<unknown> =>
	new Set(
		Arr.map(
			Arr.filter(
				ownSites(q),
				(site) => site.kind === "param" || site.kind === "paramOf" || site.kind === "relationParam"
			),
			(site) => site.name
		)
	)

/**
 * An expression of each kind over `inner`'s terms, as `node` draws it, an absent's and an exists' source a relation: a
 * record over every kind, so a kind without one does not compile.
 */
const kindWitness = (
	inner: Gen<InferredExpr>
): { readonly [K in ExprDesc["kind"]]: Gen<InferredExpr> } => {
	const relation: InferredSource = { kind: "relation", name: "R" }
	return {
		var: map(name, (v) => ({ kind: "var", var: v })),
		field: map(name, (field) => ({ kind: "field", field })),
		value: constant({ kind: "value" }),
		parent: map(name, (column) => ({ kind: "parent", column })),
		param: map(name, (n) => ({ kind: "param", name: n, type: integer })),
		literal: constant({ kind: "literal", value: 1 }),
		compute: map(inner, (a) => ({ kind: "compute", fn: "round", args: [a], scale: 2 })),
		cast: map(inner, (arg) => ({ kind: "cast", to: integer, arg })),
		base: map(inner, (arg) => ({ kind: "base", arg })),
		retype: map(inner, (arg) => ({ kind: "retype", to: integer, arg })),
		guarded: map(inner, (arg) => guardedExpr({ kind: "nonzero" }, arg)),
		cond: (source) => ({
			kind: "cond",
			pred: source.draw(inner),
			onTrue: source.draw(inner),
			onFalse: source.draw(inner)
		}),
		cases: (source) => ({
			kind: "cases",
			subject: source.draw(inner),
			arms: [
				{ handle: "a", branch: source.draw(inner) },
				{ handle: "b", branch: source.draw(inner) }
			]
		}),
		when: (source) => ({
			kind: "when",
			guard: { kind: "nonzero" },
			subject: source.draw(inner),
			proved: source.draw(inner),
			otherwise: source.draw(inner)
		}),
		compare: (source) => ({
			kind: "compare",
			op: "eq",
			left: source.draw(inner),
			right: source.draw(inner)
		}),
		between: (source) => ({
			kind: "between",
			arg: source.draw(inner),
			low: source.draw(inner),
			high: source.draw(inner)
		}),
		in: map(inner, (arg) => ({ kind: "in", arg, values: [1, 2] })),
		and: map(inner, (arg) => ({ kind: "and", args: [arg] })),
		or: map(inner, (arg) => ({ kind: "or", args: [arg] })),
		not: map(inner, (arg) => ({ kind: "not", arg })),
		allen: (source) => ({
			kind: "allen",
			left: source.draw(inner),
			mask: 1,
			right: source.draw(inner)
		}),
		pointIn: (source) => ({
			kind: "pointIn",
			point: source.draw(inner),
			range: source.draw(inner)
		}),
		absent: map(record(inner), (bindings) => ({ kind: "absent", source: relation, bindings })),
		exists: map(record(inner), (bindings) => ({ kind: "exists", source: relation, bindings })),
		closedAt: map(inner, (arg) => ({ kind: "closedAt", relation: "C", field: "f", args: [arg] })),
		closedRow: map(inner, (arg) => ({ kind: "closedRow", relation: "C", args: [arg] })),
		closedHas: map(inner, (arg) => ({ kind: "closedHas", relation: "C", args: [arg] })),
		call: map(record(inner), (args) => ({ kind: "call", function: "f", args })),
		variant: map(inner, (arg) => ({ kind: "variant", op: { kind: "tag" }, args: [arg] }))
	}
}

/** A query of one rule whose terms are literals: it reads no variable and no parameter of its own. */
const literalQuery: InferredQuery = {
	stage: {
		kind: "rules",
		loc,
		arms: [
			{
				vars: [],
				matches: [{ source: { kind: "relation", name: "R" }, bindings: {}, loc }],
				where: [{ kind: "literal", value: 1 }],
				head: { h: { kind: "literal", value: 1 } },
				interiors: [],
				attach: [],
				loc
			}
		]
	}
}

/** The negation of an absent of `query` imported under `bind`: what it reads, it reads through the bind map alone. */
const negatedImport = (
	query: InferredQuery,
	bind: Readonly<Record<string, BindTermDesc<Located, Inferred>>>
): InferredExpr => ({
	kind: "not",
	arg: { kind: "absent", source: { kind: "query", query, bind }, bindings: {} }
})

/**
 * Each situation of the expression walks and an expression built to reach it on every draw: an expression of each kind
 * it holds over drawn leaves (kindWitness, over every kind); an imported query of literals whose bind map alone reads a
 * variable, a parameter or a relation parameter; an imported query whose terms read a variable of its own.
 */
export const exprAims: Arr.NonEmptyReadonlyArray<readonly [Feature, Gen<InferredExpr>]> = [
	[
		"a variable only a bind map reads",
		constant(negatedImport(literalQuery, { b: { kind: "var", var: "a" } }))
	],
	[
		"a parameter only a bind map reads",
		constant(negatedImport(literalQuery, { b: { kind: "param", name: "a", type: integer } }))
	],
	[
		"a relation parameter bound",
		constant(negatedImport(literalQuery, { b: { kind: "relationParam", name: "a" } }))
	],
	[
		"an import's own variable",
		map(nested(constant<InferredExpr>({ kind: "var", var: "a" })), (query) =>
			negatedImport(query, {})
		)
	],
	...Arr.map(exprKinds, (kind) => [`holds ${kind}`, kindWitness(leaf)[kind]] as const)
]

/** A query a walked query's aim builds over the inner expressions and the imported-query holder of its case. */
type QueryBuild = (inner: Gen<InferredExpr>, imported: Imported) => Gen<InferredQuery>

/** A walked query `build` draws, its imported queries behind a tripwire of its own case, as walkedQueries holds them. */
const walkedBy =
	(build: QueryBuild): Gen<WalkedQuery> =>
	(source) => {
		const reads: ImportReads = { count: 0 }
		const imported = tripwire(reads)
		return { query: source.draw(build(exprsHolding(imported, 2), imported)), reads }
	}

/** A take's bound to the parameter a. */
const paramBound: typeof takeBound = constant({ kind: "param", name: "a" })

/** A query whose last stage is `kind`'s, of a depth that holds an attachment, a take bound to a literal. */
const stageQuery =
	(kind: StageKind, bound: typeof takeBound): QueryBuild =>
	(inner, imported) =>
		map(
			defined(stagesOf(inner, imported, 1, bound)[kind], `a ${kind} stage at depth 1`),
			(stage) => ({ stage })
		)

/** A query of one rule matching `source`, its terms literals. */
const matching =
	(match: (imported: Imported) => InferredSource): QueryBuild =>
	(_inner, imported) =>
		constant({
			stage: {
				kind: "rules",
				loc,
				arms: [
					{
						vars: [],
						matches: [{ source: match(imported), bindings: {}, loc }],
						where: [],
						head: {},
						interiors: [],
						attach: [],
						loc
					}
				]
			}
		})

/**
 * Each situation of the query walk and a walked query built to reach it on every draw: a query whose last stage is of
 * each kind; a take bound to a parameter; a rule matching a relation parameter's rows; a rule matching an imported
 * query, which the rebuilding walk reads.
 */
export const queryAims: Arr.NonEmptyReadonlyArray<readonly [QueryFeature, Gen<WalkedQuery>]> = [
	["a take bound to a parameter", walkedBy(stageQuery("take", paramBound))],
	[
		"a relation parameter as a source",
		walkedBy(matching(() => ({ kind: "paramOf", name: "a", relation: "R" })))
	],
	[
		"an imported query read",
		walkedBy(matching((imported) => ({ kind: "query", query: imported(literalQuery), bind: {} })))
	],
	...Arr.map(
		stageKinds,
		(kind) => [`a ${kind} stage`, walkedBy(stageQuery(kind, takeBound))] as const
	)
]
