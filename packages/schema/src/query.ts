/**
 * Queries: a named read of a schema layer, its parameters a record (each key a parameter's name, each value its type,
 * or a relation parameter's heading), its body a union of Datalog rules (rule.ts), then nested relations, an order and
 * a take. `g.query("recordedForm", Published).params({ test: FormTest }).rule((r, p) => r.atom(...).project({...}))`.
 * A query states its cardinality by its constructor: `g.query` many tuples, `g.queryOne` exactly one.
 */

import { recordAs } from "#schema/claim.ts"
import type * as D from "#schema/desc.ts"
import {
	type Aggregate,
	type HeadShape,
	type Joins,
	type Projected,
	type Rule,
	ruleOf,
	type Source,
	type TagsOf
} from "#schema/rule.ts"
import type { SourceSpan } from "#schema/span.ts"
import {
	appendAll,
	attributesOf,
	type Decl,
	type Expr,
	expr,
	type FieldType,
	type Heading,
	headingOf,
	here,
	type Lower,
	type Lowering,
	type Refusal,
	type Refused,
	refusedWhen,
	ruleScope,
	type Ty
} from "#schema/value.ts"

// ---------------------------------------------------------------------------------------------------------------
// Parameters

/** A relation parameter's declaration: the heading of the tuples the caller sends. */
export interface RelationParamType<H extends Heading> extends Refused {
	readonly relationParam: H
}

/** `g.relationParam({ configDigest: g.sha256 })`: a parameter that is a set of tuples of this heading. */
export const relationParam = <const H extends Heading>(heading: H): RelationParamType<H> => ({
	relationParam: heading,
	refusals: Object.values(heading).flatMap((t) => t.refusals)
})

export type ParamSpec = FieldType<Ty> | RelationParamType<Heading>

/** Each parameter as a rule reads it: a scalar one a term of its type, a relation one a source. */
export type ParamsOf<P> = {
	readonly [K in keyof P & string]: P[K] extends RelationParamType<infer H>
		? Source<never, H, never>
		: P[K] extends FieldType<infer T>
			? Expr<T, never>
			: never
}

const isRelationParam = (spec: ParamSpec): spec is RelationParamType<Heading> =>
	"relationParam" in spec

/** A program's parameters: their terms and sources, and their declarations. */
export interface Params<P> {
	readonly terms: ParamsOf<P>
	readonly lower: (l: Lower) => ReadonlyArray<D.Param>
	readonly refusals: ReadonlyArray<Refusal>
}

export const paramsOf = <P extends Readonly<Record<string, ParamSpec>>>(
	params: P,
	span: SourceSpan
): Params<P> => {
	const entries = Object.entries(params)
	const refusals: Array<Refusal> = []
	const terms = Object.fromEntries(
		entries.map(([name, spec]) => {
			appendAll(refusals, spec.refusals)
			if (isRelationParam(spec)) {
				const h = headingOf(spec.relationParam, span, `the relation parameter ${name}`)
				appendAll(refusals, h.refusals)
				const source: Source<never, Heading, never> = {
					relations: [],
					heading: spec.relationParam,
					reads: [],
					refusals: [],
					source: () => ({ kind: "relationParam", name })
				}
				return [name, source]
			}
			return [name, expr(spec.ty, () => ({ kind: "param", name }), [], [], [])]
		})
	)
	return {
		terms: recordAs(terms),
		refusals,
		lower: (l) =>
			entries.flatMap(([name, spec]): ReadonlyArray<D.Param> => {
				if (!isRelationParam(spec)) {
					return [{ name, type: { kind: "scalar", type: spec.type(l) } }]
				}
				const h = headingOf(spec.relationParam, span, name)
				return h.entries.kind === "nonEmpty"
					? [{ name, type: { kind: "relation", heading: attributesOf(h.entries.items, l) } }]
					: []
			})
	}
}

// ---------------------------------------------------------------------------------------------------------------
// Layers as rules read them

/** What a query reads: a layer, by the names of the relations it and its bases hold. */
export interface ReadLayer<N extends string> extends Decl {
	readonly relationNames: ReadonlyArray<N>
}

/** A rule body: given the rule, its joins and the parameters, its projection. */
export type RuleBody<N extends string, P, Tags> = (
	r: Rule<N, never, never> & Joins<N>,
	p: ParamsOf<P>
) => Projected<Tags>

/** Runs a rule body in a fresh scope. */
export const runRule = <N extends string, P, Tags>(
	params: ParamsOf<P>,
	body: RuleBody<N, P, Tags>
): Projected<Tags> => {
	const span = here()
	const { rule, joins } = ruleOf<N>(ruleScope(span), span)
	return body({ ...rule, ...joins }, params)
}

// ---------------------------------------------------------------------------------------------------------------
// Relational expressions

/** A relational expression under construction: its heading's tags, its refusals, and its lowering. */
export interface RelExpr<Tags extends object> extends Refused {
	readonly tags: Tags
	readonly body: Lowering<D.RelationExpr>
}

/** Values in nested position: a nested relation's parent attributes, read as terms of their tags. */
export type Outer<Tags extends object> = {
	readonly [K in keyof Tags]: Tags[K] extends Ty ? Expr<Tags[K], never> : never
}

const outerOf = <Tags extends object>(tags: Tags, owner: object): Outer<Tags> =>
	recordAs(
		Object.fromEntries(
			Object.entries(tags).map(([attribute, ty]) => [
				attribute,
				{ ty, vars: [], outers: [owner], refusals: [], expr: () => ({ kind: "outer", attribute }) }
			])
		)
	)

/** A nested relation's cardinality: every child tuple (`g.many`), or exactly one (`g.one`). */
export interface Cardinality<C extends "many" | "one"> {
	readonly cardinality: C
}
export const many: Cardinality<"many"> = { cardinality: "many" }
export const one: Cardinality<"one"> = { cardinality: "one" }

/** An ordering term: an attribute of the result, ascending or descending. */
export interface OrderTerm {
	readonly ordering: (l: Lower) => D.Ordering
}
export const asc = (attribute: Expr<Ty, never>): OrderTerm => ({
	ordering: (l) => orderingOf(attribute, l, "asc")
})
export const desc = (attribute: Expr<Ty, never>): OrderTerm => ({
	ordering: (l) => orderingOf(attribute, l, "desc")
})
const orderingOf = (
	attribute: Expr<Ty, never>,
	l: Lower,
	direction: "asc" | "desc"
): D.Ordering => {
	const e = attribute.expr(l)
	return { attribute: e.kind === "outer" ? e.attribute : "", direction }
}

/** A take's count: a literal number of tuples, or a natural parameter. */
export type TakeCount = number | Expr<readonly ["prim", "natural"], never>

const countOf = (count: TakeCount, l: Lower): D.Count => {
	if (typeof count === "number") {
		return { kind: "literal", count }
	}
	const e = count.expr(l)
	return e.kind === "param" ? { kind: "param", name: e.name } : { kind: "literal", count: 0 }
}

/** The stages of a read: rules (union arms), then nested relations, then an order, then a take. */
export interface Rules<N extends string, P, Tags extends object> extends Nested<Tags> {
	/** Another arm of the union: its projection's tags must be this one's. */
	readonly rule: (body: RuleBody<N, P, Tags>) => Rules<N, P, Tags>
}

export interface Nested<Tags extends object> extends Ordered<Tags> {
	/** Nested relations, by name: each child read with its parent's attributes as terms, `g.many` or `g.one`. */
	readonly nest: <
		const C extends Readonly<Record<string, (outer: Outer<Tags>) => RelExpr<object>>>
	>(
		children: C,
		cardinality: Cardinality<"many" | "one">
	) => Nested<Tags>
	/** The result's order: attributes of its heading, each ascending or descending. */
	readonly orderBy: (
		terms: (h: Outer<Tags>) => readonly [OrderTerm, ...Array<OrderTerm>]
	) => Ordered<Tags>
}

export interface Ordered<Tags extends object> extends RelExpr<Tags> {
	/** The first `count` tuples of the ordered result. */
	readonly take: (count: TakeCount) => RelExpr<Tags>
}

const relExprOf = <Tags extends object>(
	tags: Tags,
	refusals: ReadonlyArray<Refusal>,
	body: Lowering<D.RelationExpr>
): RelExpr<Tags> => ({
	tags,
	refusals,
	body: refusals.length > 0 ? { kind: "refused" } : body
})

const ordered = <Tags extends object>(e: RelExpr<Tags>): Ordered<Tags> => ({
	...e,
	take: (count) => {
		const span = here()
		return relExprOf(
			e.tags,
			[
				...e.refusals,
				...refusedWhen(
					typeof count === "number" && (!Number.isSafeInteger(count) || count < 1),
					"GZ0102",
					span,
					"a take keeps at least one tuple"
				)
			],
			thenLowers(e.body, (l, input) =>
				l.spanned({ kind: "take", input, count: countOf(count, l) }, span)
			)
		)
	}
})

const nested = <Tags extends object>(e: RelExpr<Tags>): Nested<Tags> => ({
	...ordered(e),
	nest: (children, cardinality) => {
		const span = here()
		const owner = {}
		const outer = outerOf(e.tags, owner)
		const made = Object.entries(children).map(([name, child]) => [name, child(outer)] as const)
		const refusals = [
			...e.refusals,
			...made.flatMap(([, c]) => c.refusals),
			...made.flatMap(([name]) =>
				refusedWhen(
					Object.hasOwn(e.tags, name),
					"GZ0104",
					span,
					`the nested relation ${name} shadows an attribute`
				)
			)
		]
		return nested(
			relExprOf(
				e.tags,
				refusals,
				made.reduce<Lowering<D.RelationExpr>>(
					(input, [name, c]) =>
						bothLower(input, c.body, (l, i, child) =>
							l.spanned(
								{ kind: "nest", input: i, name, cardinality: cardinality.cardinality, child },
								span
							)
						),
					e.body
				)
			)
		)
	},
	orderBy: (terms) => {
		const span = here()
		const [first, ...rest] = terms(outerOf(e.tags, {}))
		return ordered(
			relExprOf(
				e.tags,
				e.refusals,
				thenLowers(e.body, (l, input) =>
					l.spanned(
						{
							kind: "order",
							input,
							by: [first.ordering(l), ...rest.map((t) => t.ordering(l))]
						},
						span
					)
				)
			)
		)
	}
})

const thenLowers = <A, B>(x: Lowering<A>, f: (l: Lower, a: A) => B): Lowering<B> =>
	x.kind === "refused" ? { kind: "refused" } : { kind: "lowers", lower: (l) => f(l, x.lower(l)) }

const bothLower = <A, B, C>(
	x: Lowering<A>,
	y: Lowering<B>,
	f: (l: Lower, a: A, b: B) => C
): Lowering<C> =>
	x.kind === "refused" || y.kind === "refused"
		? { kind: "refused" }
		: { kind: "lowers", lower: (l) => f(l, x.lower(l), y.lower(l)) }

/** A union of rules: its arms, each a projection of the same tags. */
export const rulesOf = <N extends string, P, Tags extends object>(
	params: ParamsOf<P>,
	first: Projected<Tags>
): Rules<N, P, Tags> => {
	const rest: Array<Projected<Tags>> = []
	const make = (): Rules<N, P, Tags> => {
		const refusals = [first, ...rest].flatMap((a) => a.refusals)
		const head = first.rule
		const tail = rest.map((a) => a.rule)
		const body: Lowering<D.RelationExpr> =
			head.kind === "lowers" && tail.every((r) => r.kind === "lowers")
				? {
						kind: "lowers",
						lower: (l) => ({
							kind: "rules",
							arms: [
								head.lower(l),
								...tail.flatMap((r) => (r.kind === "lowers" ? [r.lower(l)] : []))
							]
						})
					}
				: { kind: "refused" }
		return {
			...nested(relExprOf(first.tags, refusals, body)),
			rule: (b) => {
				rest.push(runRule(params, b))
				return make()
			}
		}
	}
	return make()
}

export type { Aggregate, HeadShape, TagsOf }
