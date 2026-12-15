/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * The rule builder every read uses (queries, derived relations, read-backs, a change's tuples, a nested relation): its
 * atoms, selection, parameters, claims, semijoins and antijoins, aggregates, order and take, collected while the
 * author's callback runs, with every refusal met, and lowered to one relational expression.
 */

import type * as D from "#schema/desc.ts"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * Reads: a union of Datalog rules (rule.ts) over a schema layer, then nested relations, an order and a take, with the
 * read's parameters a record (each key a parameter's name, each value its type, or a relation parameter's heading).
 * `g.query("recordedForm", Published).params({ test: FormTest }).rule((r, p) => r.atom(...).project({...}))` (program.ts)
 * is the one named read; a nested relation's child, a derived relation's body and a denial's violations are reads too.
 * Each stage is typed so it takes only what may follow it: rules, then nested relations, then an order, then a take.
 */

import { recordAs } from "#schema/claim.ts"
import type * as D from "#schema/desc.ts"
import {
	type Aggregate,
	type HeadShape,
	type Joins,
	type Projected,
	type ProjectedHeading,
	projectionHeading,
	type Rule,
	ruleOf,
	type Source,
	type TagsOf
} from "#schema/rule.ts"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import type { SourceSpan } from "#schema/span.ts"
import {
	appendAll,
	attributesOf,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	type Bool,
	type Decl,
	type Expr,
	expr,
	type FieldType,
	type Free,
	freeLeaf,
	type Heading,
	headingOf,
	here,
	leaf,
	type Lower,
	nonEmptyOf,
	type Refusal,
	refusedWhen,
	type Row,
	rowOfHeading,
	type Ty
} from "#schema/value.ts"

/** A relation as a rule reads it: its name, its heading, its schema layer's name, and the declaration it is. */
export interface Readable<S extends string, H extends Heading> extends Decl {
	readonly name: string
	readonly heading: H
	readonly schema: S
}

/** The key of a relation parameter's declaration on its handle: this module's alone, so no other code builds one. */
const declaredParam: unique symbol = Symbol("relationParam")

/**
 * A relation parameter as a rule reads it: the handle q.relationParam returns, which atom and atomOn read like a
 * relation. Its declaration (the parameter's name, a frozen copy of its heading as declared, the program declaring it)
 * sits under a key only this module holds, so no object built or changed elsewhere reads as one.
 */
export interface RelationParam<H extends Heading> {
	readonly [declaredParam]: {
		readonly name: string
		readonly heading: H
		readonly owner: Params
	}
}

const isRelationParam = <S extends string, H extends Heading>(
	r: Readable<S, H> | RelationParam<H>
): r is RelationParam<H> => declaredParam in r

/** A claims record as a rule reads it. */
export interface ClaimsOf<S extends string, C extends Heading> extends Decl {
	readonly name: string
	readonly attributes: C
	readonly schema: S
}

type Binding = readonly [string, Expr<Ty>]

const filterBindings: unique symbol = Symbol("filterBindings")

/** One equality a filter states: the attribute, its value, and the call that stated it. */
interface FilterBinding {
	readonly attribute: string
	readonly value: Expr<Ty>
	readonly span: SourceSpan
}

/**
 * Equalities binding an atom's attributes, chained one attribute at a time. Its bindings sit under a key only this
 * module holds, so a filter is only ever one `on` built; every refusal is derived from them where the filter is used,
 * against the heading of the relation it filters.
 */
export interface Filter<H extends Heading> {
	readonly on: <K extends keyof H & string>(
		attribute: K,
		value: Expr<H[K]["ty"]> | Expr<Free>
	) => Filter<H>
	readonly [filterBindings]: ReadonlyArray<FilterBinding>
}

const filterOf = <H extends Heading>(bindings: ReadonlyArray<FilterBinding>): Filter<H> =>
	Object.freeze<Filter<H>>({
		[filterBindings]: Object.freeze(bindings),
		on: (attribute, value) =>
			filterOf([...bindings, Object.freeze({ attribute, value, span: here() })])
	})

/** A filter's bindings over `heading`, and its refusals: a value's own, an attribute outside it, one bound twice. */
interface Filtered {
	readonly bindings: ReadonlyArray<Binding>
	readonly refusals: ReadonlyArray<Refusal>
}

const filtered = <H extends Heading>(heading: H, filter: (f: Filter<H>) => Filter<H>): Filtered => {
	const bindings = Array.from(filter(filterOf([]))[filterBindings], (b) => ({
		attribute: b.attribute,
		value: b.value,
		span: b.span
	}))
	return {
		bindings: bindings.map((b): Binding => [b.attribute, b.value]),
		refusals: bindings.flatMap((b, i) => [
			...b.value.refusals,
			...refusedWhen(
				!Object.hasOwn(heading, b.attribute),
				"GZ0103",
				b.span,
				`no attribute ${JSON.stringify(b.attribute)} to bind`
			),
			...refusedWhen(
				bindings.some((o, k) => k < i && o.attribute === b.attribute),
				"GZ0104",
				b.span,
				`attribute ${JSON.stringify(b.attribute)} is bound twice`
			)
		])
	}
}

/** An aggregate over a rule's tuples, a projected attribute's value. */
export interface Aggregate {
	readonly aggregate: (l: Lower) => D.Head
	readonly refusals: ReadonlyArray<Refusal>
}

export type HeadValue = Expr<Ty> | Aggregate
export type Projection = Readonly<Record<string, HeadValue>>

const isAggregate = (v: HeadValue): v is Aggregate => "aggregate" in v

/** Parameters a program declares, by name: one type each. */
export interface Params {
	readonly add: (name: string, type: (l: Lower) => D.ParamType, span: SourceSpan) => void
	/**
	 * Takes `name` for a parameter whose own declaration is refused (a relation parameter of no attribute): the name is
	 * checked like any declaration's, and nothing is lowered for it.
	 */
	readonly claim: (name: string, span: SourceSpan) => void
	readonly lower: (l: Lower) => ReadonlyArray<D.Param>
	readonly refusals: () => ReadonlyArray<Refusal>
}

/** A program's parameters; `admits` says whether it takes any (a derived relation takes none). */
export const paramsOf = (admits: "parameters" | "none"): Params => {
	const declared = new Map<
		string,
		| {
				readonly kind: "typed"
				readonly type: (l: Lower) => D.ParamType
				readonly span: SourceSpan
		  }
		| { readonly kind: "refused" }
	>()
	const refusals: Array<Refusal> = []
	const take = (name: string, span: SourceSpan): boolean => {
		appendAll(refusals, [
			...refusedWhen(
				declared.has(name),
				"GZ0104",
				span,
				`parameter ${JSON.stringify(name)} is declared twice`
			),
			...refusedWhen(
				admits === "none",
				"GZ0102",
				span,
				`a derived relation takes no parameter (${JSON.stringify(name)})`
			)
		])
		return !declared.has(name)
	}
	return {
		add: (name, type, span) => {
			if (take(name, span)) {
				declared.set(name, { kind: "typed", type, span })
			}
		},
		claim: (name, span) => {
			if (take(name, span)) {
				declared.set(name, { kind: "refused" })
			}
		},
		lower: (l) =>
			[...declared].flatMap(([name, p]) =>
				p.kind === "typed" ? [l.spanned({ name, type: p.type(l) }, p.span)] : []
			),
		refusals: () => refusals
	}
}

const bool: Bool = ["prim", "bool"]

const joined = (kind: "semijoin" | "antijoin", source: Decl, filter: Filtered): Expr<Bool> =>
	expr(
		bool,
		(l) => ({
			kind,
			source: { kind: "relation", name: l.ref(source) },
			bindings: filter.bindings.map(([attribute, v]) => ({ attribute, value: v.expr(l) }))
		}),
		[filter],
		[]
	)

/** What every builder that reads claims and joins relations offers. */
export interface Lookups<S extends string> {
	readonly claim: <C extends Heading, K extends keyof C & string>(
		claims: ClaimsOf<S, C>,
		attribute: K
	) => Expr<C[K]["ty"]>
	readonly semijoin: <H extends Heading>(
		r: Readable<S, H>,
		filter: (f: Filter<H>) => Filter<H>
	) => Expr<Bool>
	readonly antijoin: <H extends Heading>(
		r: Readable<S, H>,
		filter: (f: Filter<H>) => Filter<H>
	) => Expr<Bool>
}

const claimOf = <S extends string, C extends Heading, K extends keyof C & string>(
	claims: ClaimsOf<S, C>,
	attribute: K
): Expr<C[K]["ty"]> =>
	expr(
		claims.attributes[attribute]?.ty ?? ["free"],
		(l) => ({ kind: "claim", claims: l.ref(claims), attribute }),
		[],
		refusedWhen(
			!Object.hasOwn(claims.attributes, attribute),
			"GZ0103",
			here(),
			`claims ${claims.name} have no attribute ${JSON.stringify(attribute)}`
		)
	)

export const lookupsOf = <S extends string>(): Lookups<S> => ({
	claim: claimOf,
	semijoin: (r, filter) => joined("semijoin", r, filtered(r.heading, filter)),
	antijoin: (r, filter) => joined("antijoin", r, filtered(r.heading, filter))
})

export interface RuleBuilder<S extends string> extends Lookups<S> {
	/** An atom reading every tuple of `r`. */
	readonly atom: <H extends Heading>(r: Readable<S, H> | RelationParam<H>) => Row<H>
	/** An atom reading the tuples of `r` meeting the filter's equalities. */
	readonly atomOn: <H extends Heading>(
		r: Readable<S, H> | RelationParam<H>,
		filter: (f: Filter<H>) => Filter<H>
	) => Row<H>
	/** An atom reading the tuples a set-returning function returns for `args`, each argument a term. */
	readonly callAtom: <A extends Heading, H extends Heading>(
		f: CallableOf<S, A, H>,
		args: { readonly [K in keyof A]: Expr<A[K]["ty"]> | Expr<Free> }
	) => Row<H>
	/** A conjunct of the rule's selection. */
	readonly select: (predicate: Expr<Bool>) => void
	/** A scalar parameter of the program, by name. */
	readonly param: <T extends Ty>(name: string, type: FieldType<T>) => Expr<T>
	/**
	 * The program's relation parameter `name` of heading `heading`, a set of tuples the caller sends, declared once; `atom`
	 * and `atomOn` read it like a relation, as often as the rule (or a nested rule) needs.
	 */
	readonly relationParam: <H extends Heading>(name: string, heading: H) => RelationParam<H>
	readonly count: () => Aggregate
	readonly sum: (arg: Expr<Ty>) => Aggregate
	readonly mean: (arg: Expr<Ty>) => Aggregate
	readonly min: (arg: Expr<Ty>) => Aggregate
	readonly max: (arg: Expr<Ty>) => Aggregate
	/** Orders the result by one of its attributes; called again, by the next one. */
	readonly orderBy: (attribute: string, direction: "asc" | "desc") => void
	/** Keeps the first `count` tuples (a literal) of the ordered result. */
	readonly take: (count: number) => void
	/** Keeps the first tuples of the ordered result, as many as the parameter `name` says. */
	readonly takeParam: (name: string) => void
	/** A nested relation `name`: the child rule's tuples (`many`), or exactly one (`one`), reading the `outer` projection. */
	readonly nest: (
		name: string,
		cardinality: "many" | "one",
		child: (c: RuleBuilder<S>, outer: (attribute: string) => Expr<Free>) => Projection
	) => void
}

interface AtomState {
	readonly span: SourceSpan
	readonly source: (l: Lower) => D.Source
	readonly bindings: ReadonlyArray<Binding>
}

/** A set-returning function as a rule reads it: its name, its arguments' heading, its result's heading. */
export interface CallableOf<S extends string, A extends Heading, H extends Heading> extends Decl {
	readonly name: string
	readonly args: A
	readonly heading: H
	readonly schema: S
}

/** A relational expression's lowering and the refusals met building it. */
export interface ExprOf {
	readonly refusals: ReadonlyArray<Refusal>
	readonly lowering:
		| { readonly kind: "lowers"; readonly lower: (l: Lower) => D.RelationExpr }
		| { readonly kind: "refused" }
}

const outerOf = (attribute: string): Expr<Free> => freeLeaf({ kind: "outer", attribute })

/** Runs a rule callback, returning how its relational expression lowers. `params` collects the program's parameters. */
export const ruleExpr = <S extends string>(
	span: SourceSpan,
	params: Params,
	body: (q: RuleBuilder<S>) => Projection
): ExprOf => {
	const atoms: Array<AtomState> = []
	const selection: Array<{ readonly span: SourceSpan; readonly predicate: Expr<Bool> }> = []
	const nested: Array<{
		readonly span: SourceSpan
		readonly name: string
		readonly cardinality: "many" | "one"
		readonly child: ExprOf
	}> = []
	const ordering: Array<D.Ordering & { readonly span: SourceSpan }> = []
	const takes: Array<{ readonly span: SourceSpan; readonly count: D.Count }> = []
	const refusals: Array<Refusal> = []
	const atomOf = <H extends Heading>(
		r: Readable<S, H> | RelationParam<H>,
		filter: (f: Filter<H>) => Filter<H>
	): Row<H> => {
		const index = atoms.length
		const at = here()
		const heading = isRelationParam(r) ? r[declaredParam].heading : r.heading
		const f = filtered(heading, filter)
		if (isRelationParam(r)) {
			const declared = r[declaredParam]
			atoms.push({
				span: at,
				source: () => ({ kind: "relationParam", name: declared.name }),
				bindings: f.bindings
			})
			appendAll(
				refusals,
				refusedWhen(
					declared.owner !== params,
					"GZ0103",
					at,
					`the relation parameter ${JSON.stringify(declared.name)} is another program's`
				)
			)
		} else {
			atoms.push({
				span: at,
				source: (l) => ({ kind: "relation", name: l.ref(r) }),
				bindings: f.bindings
			})
		}
		appendAll(refusals, f.refusals)
		return rowOfHeading(heading, (attribute) => ({ kind: "attribute", atom: index, attribute }))
	}
	const aggregate = (fn: D.AggregateFn, arg: Expr<Ty>): Aggregate => ({
		aggregate: (l) => ({ kind: "aggregate", fn, arg: arg.expr(l) }),
		refusals: arg.refusals
	})
	const take = (count: D.Count, s: SourceSpan): void => {
		appendAll(refusals, refusedWhen(takes.length > 0, "GZ0104", s, "take is stated twice"))
		takes.push({ span: s, count })
	}
	const q: RuleBuilder<S> = {
		...lookupsOf<S>(),
		atom: (r) => atomOf(r, (f) => f),
		callAtom: (f, args) => {
			const at = here()
			const index = atoms.length
			const terms: Readonly<Record<string, Expr<Ty> | Expr<Free>>> = args
			const given = Object.entries(terms)
			atoms.push({
				span: at,
				source: (l) => ({
					kind: "call",
					function: l.ref(f),
					args: given.map(([name, v]) => ({ name, value: v.expr(l) }))
				}),
				bindings: []
			})
			appendAll(refusals, [
				...given.flatMap(([, v]) => v.refusals),
				...Object.keys(f.args).flatMap((a) =>
					refusedWhen(
						!Object.hasOwn(args, a),
						"GZ0103",
						at,
						`a call of ${f.name} gives no ${JSON.stringify(a)}`
					)
				),
				...given.flatMap(([a]) =>
					refusedWhen(
						!Object.hasOwn(f.args, a),
						"GZ0103",
						at,
						`${f.name} takes no argument ${JSON.stringify(a)}`
					)
				)
			])
			return rowOfHeading(f.heading, (attribute) => ({ kind: "attribute", atom: index, attribute }))
		},
		atomOn: (r, filter) => atomOf(r, filter),
		select: (predicate) => {
			selection.push({ span: here(), predicate })
			appendAll(refusals, predicate.refusals)
		},
		relationParam: (name, heading) => {
			const at = here()
			const h = headingOf(heading, at, `the relation parameter ${name}`)
			if (h.entries.kind === "nonEmpty") {
				const items = h.entries.items
				params.add(name, (l) => ({ kind: "relation", heading: attributesOf(items, l) }), at)
			} else {
				params.claim(name, at)
			}
			appendAll(refusals, h.refusals)
			return {
				[declaredParam]: Object.freeze({
					name,
					heading: Object.freeze({ ...heading }),
					owner: params
				})
			}
		},
		param: (name, type) => {
			params.add(name, (l) => ({ kind: "scalar", type: type.type(l) }), here())
			appendAll(refusals, type.refusals)
			return leaf(type.ty, { kind: "param", name })
		},
		count: () => ({ aggregate: () => ({ kind: "count" }), refusals: [] }),
		sum: (arg) => aggregate("sum", arg),
		mean: (arg) => aggregate("mean", arg),
		min: (arg) => aggregate("min", arg),
		max: (arg) => aggregate("max", arg),
		orderBy: (attribute, direction) => {
			ordering.push({ attribute, direction, span: here() })
		},
		take: (count) => {
			const s = here()
			appendAll(
				refusals,
				refusedWhen(
					!Number.isSafeInteger(count) || count < 1,
					"GZ0102",
					s,
					"take keeps at least one tuple"
				)
			)
			take({ kind: "literal", count }, s)
		},
		takeParam: (name) => {
			const s = here()
			params.add(name, () => ({ kind: "scalar", type: { kind: "natural" } }), s)
			take({ kind: "param", name }, s)
		},
		nest: (name, cardinality, child) => {
			const s = here()
			const c = ruleExpr<S>(s, params, (b) => child(b, outerOf))
			nested.push({ span: s, name, cardinality, child: c })
			appendAll(refusals, c.refusals)
		}
	}
	const projection = nonEmptyOf(Object.entries(body(q)))
	appendAll(refusals, [
		...(projection.kind === "nonEmpty" ? projection.items.flatMap(([, v]) => v.refusals) : []),
		...refusedWhen(
			projection.kind === "empty",
			"GZ0101",
			span,
			"a rule's projection needs at least one attribute"
		)
	])
	if (projection.kind === "empty" || refusals.length > 0) {
		return { refusals, lowering: { kind: "refused" } }
	}
	const [[firstName, firstValue], ...restProjected] = projection.items
	const projected = (name: string, v: HeadValue, l: Lower): D.Projected => ({
		name,
		head: isAggregate(v) ? v.aggregate(l) : { kind: "term", value: v.expr(l) }
	})
	return {
		refusals,
		lowering: {
			kind: "lowers",
			lower: (l) => {
				const rule: D.Rule = l.spanned(
					{
						atoms: atoms.map((a) =>
							l.spanned(
								{
									source: a.source(l),
									bindings: a.bindings.map(([attribute, v]) => ({ attribute, value: v.expr(l) }))
								},
								a.span
							)
						),
						selection: selection.map((s) => l.spanned(s.predicate.expr(l), s.span)),
						projection: [
							projected(firstName, firstValue, l),
							...restProjected.map(([name, v]) => projected(name, v, l))
						]
					},
					span
				)
				const rules: D.RelationExpr = { kind: "rules", arms: [rule] }
				const withNested = nested.reduce<D.RelationExpr>(
					(input, n) =>
						n.child.lowering.kind === "lowers"
							? l.spanned(
									{
										kind: "nest",
										input,
										name: n.name,
										cardinality: n.cardinality,
										child: n.child.lowering.lower(l)
									},
									n.span
								)
							: input,
					rules
				)
				const [first, ...rest] = ordering
				const ordered: D.RelationExpr =
					first === undefined
						? withNested
						: l.spanned(
								{
									kind: "order",
									input: withNested,
									by: [
										{ attribute: first.attribute, direction: first.direction },
										...rest.map((o) => ({ attribute: o.attribute, direction: o.direction }))
									]
								},
								first.span
							)
				const [t] = takes
				return t === undefined
					? ordered
					: l.spanned({ kind: "take", input: ordered, count: t.count }, t.span)
			}
		}
	}
}
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	type Decl,
	type Expr,
	expr,
	type Field,
	type FieldType,
	givenKind,
	givenTerm,
	type Heading,
	headingOf,
	type HeadingOf,
	headingRefusals,
	here,
	isFieldType,
	isTerm,
	type Lower,
	type Lowering,
	type Refusal,
	type Refused,
	type SchemaInfo,
	refusedWhen,
	ruleScope,
	sourceOfRows,
	thenLower,
	type Ty
} from "#schema/value.ts"

// ---------------------------------------------------------------------------------------------------------------
// Parameters

/** A relation parameter's declaration: the heading of the tuples the caller sends. */
export interface RelationParamType<H extends Heading> extends Refused {
	readonly relationParam: H
	/** `g.tuplesOf(R).without("package")`: the parameter of its heading less those attributes. */
	readonly without: <const K extends keyof H & string>(
		first: K,
		...rest: ReadonlyArray<K>
	) => RelationParamType<Omit<H, K>>
}

/** `g.relationParam({ configDigest: g.sha256 })`: a parameter that is a set of tuples of this heading. */
export const relationParam = <const H extends Heading>(heading: H): RelationParamType<H> => ({
	relationParam: { ...heading },
	refusals: headingRefusals(heading, here(), "a relation parameter"),
	without: (first, ...rest) => {
		const dropped = new Set<string>([first, ...rest])
		return relationParam(
			recordAs<Omit<H, typeof first>>(
				Object.fromEntries(Object.entries(heading).filter(([a]) => !dropped.has(a)))
			)
		)
	}
})

export type ParamSpec = FieldType<Ty> | RelationParamType<Heading>

/** A scalar parameter as a term: an expression of its type, naming its parameter, and its declared type. */
export interface Param<T extends Ty> extends Expr<T, never> {
	readonly param: string
	readonly type: (l: Lower) => D.Type
}

/** A relation parameter as a source, naming its parameter. */
export interface RelationParam<H extends Heading> extends Source<never, H, never> {
	readonly param: string
}

/** Each parameter as a read uses it: a scalar one a term of its type, a relation one a source. */
export type ParamsOf<P> = {
	readonly [K in keyof P & string]: P[K] extends RelationParamType<infer H>
		? RelationParam<H>
		: P[K] extends FieldType<infer T>
			? Param<T>
			: never
}

/**
 * A parameter's declaration as a JavaScript caller gave it: a scalar's field type, a relation parameter's heading, or
 * what is neither (a relation given where `g.tuplesOf` of it goes, a term, a type's constructor uncalled, undefined),
 * refused GZ0102 at the declaring call, naming the parameter and what was given, never read as a declaration.
 */
type GivenParam =
	| { readonly kind: "scalar"; readonly spec: FieldType<Ty> }
	| { readonly kind: "relation"; readonly spec: RelationParamType<Heading> }
	| { readonly kind: "stray"; readonly refusal: Refusal }

const givenParam = (name: string, given: unknown, span: SourceSpan): GivenParam => {
	if (isFieldType(given)) {
		return { kind: "scalar", spec: given }
	}
	const heading: unknown =
		typeof given === "object" && given !== null ? Reflect.get(given, "relationParam") : undefined
	if (
		typeof given === "object" &&
		given !== null &&
		typeof heading === "object" &&
		heading !== null &&
		Array.isArray(Reflect.get(given, "refusals"))
	) {
		return { kind: "relation", spec: recordAs<RelationParamType<Heading>>(given) }
	}
	return {
		kind: "stray",
		refusal: {
			code: "GZ0102",
			span,
			message: `parameter ${name} is ${givenKind(given)}, no parameter's type: write a type (g.int8, a refinement) or g.tuplesOf(R) for a relation's tuples`
		}
	}
}

/**
 * What a read's rules may read beside their variables: the program's parameters, and the origins their terms may
 * name (the parameters' own scope, the parents of the nested relations the rule is in); a term of another context is
 * refused (value.ts foreignOrigins).
 */
export interface ReadScope<P> {
	readonly terms: ParamsOf<P>
	readonly allowed: ReadonlyArray<object>
}

/** A program's parameters: the scope its reads read them in, and their declarations. */
export interface Params<P> {
	readonly scope: ReadScope<P>
	readonly lower: (l: Lower) => ReadonlyArray<D.Param>
	readonly refusals: ReadonlyArray<Refusal>
}

export const paramsOf = <P extends Readonly<Record<string, ParamSpec>>>(
	params: P,
	span: SourceSpan
): Params<P> => {
	const owner = {}
	const given: Readonly<Record<string, unknown>> = params
	const entries = Object.entries(given).map(
		([name, g]) => [name, givenParam(name, g, span)] as const
	)
	const refusals: Array<Refusal> = []
	const terms = Object.fromEntries(
		entries.map(([name, decoded]) => {
			if (decoded.kind === "stray") {
				refusals.push(decoded.refusal)
				return [name, { ...givenTerm(undefined, span, `parameter ${name}`), refusals: [] }]
			}
			appendAll(refusals, decoded.spec.refusals)
			if (decoded.kind === "relation") {
				const spec = decoded.spec
				const h = headingOf(spec.relationParam, span, `the relation parameter ${name}`)
				appendAll(refusals, h.refusals)
				const source: RelationParam<Heading> = {
					param: name,
					relations: [],
					heading: spec.relationParam,
					reads: [],
					origins: [owner],
					refusals: [],
					source: (l) => sourceOfRows(l.rows(name))
				}
				return [name, source]
			}
			const spec = decoded.spec
			const term: Param<Ty> = {
				...expr(spec.ty, () => ({ kind: "param", name }), [], [], []),
				origins: [owner],
				param: name,
				type: spec.type
			}
			return [name, term]
		})
	)
	return {
		scope: { terms: recordAs(terms), allowed: [owner] },
		refusals,
		lower: (l) =>
			entries.flatMap(([name, decoded]): ReadonlyArray<D.Param> => {
				if (decoded.kind === "stray") {
					return []
				}
				if (decoded.kind === "scalar") {
					return [{ name, type: { kind: "scalar", type: decoded.spec.type(l) } }]
				}
				const h = headingOf(decoded.spec.relationParam, span, name)
				return h.entries.kind === "nonEmpty"
					? [{ name, type: { kind: "relation", heading: attributesOf(h.entries.items, l) } }]
					: []
			})
	}
}

/** No parameters: a derived relation's body, a denial's violations. */
export const noParams: Params<Record<never, never>> = {
	scope: { terms: {}, allowed: [] },
	lower: () => [],
	refusals: []
}

// ---------------------------------------------------------------------------------------------------------------
// Layers as rules read them

/** What a read reads: a layer, by the names of the relations it and its bases hold. */
export interface ReadLayer<N extends string> extends Decl {
	readonly info: SchemaInfo
	readonly relationNames: ReadonlyArray<N>
}

/** A rule body: given the rule with its joins and the parameters, its projection. */
export type RuleBody<N extends string, P, Tags> = (
	r: Rule<N, never, never> & Joins<N>,
	p: ParamsOf<P>
) => Projected<Tags>

/** Whether a rule body's result is a projection this surface made (`r.atom(...).project({...})`). */
const isProjected = (value: unknown): boolean => {
	const rule: unknown =
		typeof value === "object" && value !== null ? Reflect.get(value, "rule") : undefined
	return (
		typeof value === "object" &&
		value !== null &&
		typeof Reflect.get(value, "tags") === "object" &&
		typeof Reflect.get(value, "head") === "object" &&
		typeof rule === "object" &&
		rule !== null &&
		Array.isArray(Reflect.get(value, "refusals"))
	)
}

/**
 * Runs a rule body in a fresh scope: the one place a JavaScript caller's body runs, so a body that is no function, or
 * returns what is no projection (a rule its author did not end with `.project`, undefined), is refused GZ0102 at the
 * rule, its stand-in a refused projection of no attribute, never read as one.
 */
export const runRule = <N extends string, P, Tags>(
	scope: ReadScope<P>,
	body: RuleBody<N, P, Tags>
): Projected<Tags> => {
	const span = here()
	const { rule, joins } = ruleOf<N>(ruleScope(span), span, scope.allowed)
	const given: unknown = body
	const made: unknown =
		typeof given === "function" ? body({ ...rule, ...joins }, scope.terms) : given
	return isProjected(made)
		? recordAs<Projected<Tags>>(Object(made))
		: {
				tags: recordAs<Tags>({}),
				head: {},
				rule: { kind: "refused" },
				refusals: [
					{
						code: "GZ0102",
						span,
						message:
							typeof given === "function"
								? `a rule's body returns ${givenKind(made)}, no projection: end it with .project({ ... })`
								: `a rule's body is ${givenKind(given)}, no function: write (r, p) => r.atom(...).project({ ... })`
					}
				]
			}
}

// ---------------------------------------------------------------------------------------------------------------
// Relational expressions

/** A relational expression under construction: its heading's tags, its refusals, and its lowering. */
export interface RelExpr<Tags extends object> extends Refused {
	readonly tags: Tags
	readonly body: Lowering<D.RelationExpr>
}

/** A read's result row: each attribute a term of its tag, naming the attribute (a nested relation's `outer` leaves). */
export type Outer<Tags extends object> = {
	readonly [K in keyof Tags & string]: Tags[K] extends Ty ? Field<Tags[K], K> : never
}

const outerOf = <Tags extends object>(tags: Tags, owner: object): Outer<Tags> =>
	recordAs(
		Object.fromEntries(
			Object.entries(tags).map(([attribute, ty]: readonly [string, Ty]) => [
				attribute,
				{
					ty,
					attribute,
					vars: [],
					origins: [owner],
					fields: [],
					refusals: [],
					expr: () => ({ kind: "outer", attribute })
				}
			])
		)
	)

/** A nested relation's cardinality: every child tuple (`g.many`), at least one (`g.nonEmpty`), or exactly one (`g.one`). */
export interface Cardinality {
	readonly cardinality: D.Cardinality
}
export const many: Cardinality = { cardinality: "many" }
export const nonEmpty: Cardinality = { cardinality: "nonEmpty" }
export const one: Cardinality = { cardinality: "one" }

/** An ordering term: an attribute of the result, ascending or descending. */
export interface OrderTerm {
	readonly ordering: D.Ordering
}
/**
 * The attribute a caller's value names: a field's, or none (the empty name, which givenOrderings refuses at the order)
 * for what is no field (an attribute its heading lacks read as undefined, a term).
 */
const attributeGiven = (attribute: unknown): string => {
	const named: unknown =
		typeof attribute === "object" && attribute !== null
			? Reflect.get(attribute, "attribute")
			: undefined
	return typeof named === "string" ? named : ""
}
export const asc = (attribute: Field<Ty, string>): OrderTerm => ({
	ordering: { attribute: attributeGiven(attribute), direction: "asc" }
})
export const desc = (attribute: Field<Ty, string>): OrderTerm => ({
	ordering: { attribute: attributeGiven(attribute), direction: "desc" }
})

/** A take's count: a literal number of tuples, or a natural parameter. */
export type TakeCount = number | Param<readonly ["prim", "natural"]>

/** How a page is read on: from a cursor forward (`g.keyset`), from a cursor either way, or at an offset. */
export interface PageForm {
	readonly pageForm: Extract<D.RelationExpr, { readonly kind: "page" }>["form"]
}
export const keyset: PageForm = { pageForm: "keyset" }
export const bidirectional: PageForm = { pageForm: "bidirectional" }
export const positioned: PageForm = { pageForm: "positioned" }

/**
 * A stage's argument as a JavaScript caller gave it, decoded once: its value as the description states it and the
 * refusals of what is none (refused GZ0102 at the stage's call, naming it and what was given), so no stage reads a
 * member a caller's value lacks. The refused value's stand-in is never lowered: a refusal refuses the expression.
 */
interface Given<A> {
	readonly value: A
	readonly refusals: ReadonlyArray<Refusal>
}

const strayGiven = <A>(standIn: A, span: SourceSpan, message: string): Given<A> => ({
	value: standIn,
	refusals: [{ code: "GZ0102", span, message }]
})

/** A take's or a search's count: a whole number of at least one tuple, or a parameter. */
const givenCount = (count: unknown, span: SourceSpan, what: string): Given<D.Count> => {
	if (typeof count === "number") {
		return {
			value: { kind: "literal", count },
			refusals: refusedWhen(
				!Number.isSafeInteger(count) || count < 1,
				"GZ0102",
				span,
				`${what} keeps at least one tuple`
			)
		}
	}
	const param: unknown = isTerm(count) ? Reflect.get(count, "param") : undefined
	return typeof param === "string"
		? { value: { kind: "param", name: param }, refusals: [] }
		: strayGiven(
				{ kind: "literal", count: 1 },
				span,
				`${what}'s count is ${givenKind(count)}, no count: write a whole number or a natural parameter`
			)
}

const pageForms: ReadonlyArray<PageForm["pageForm"]> = ["keyset", "bidirectional", "positioned"]

/** A page's form: `g.keyset`, `g.bidirectional` or `g.positioned`. */
const givenPageForm = (form: unknown, span: SourceSpan): Given<PageForm["pageForm"]> => {
	const word: unknown =
		typeof form === "object" && form !== null ? Reflect.get(form, "pageForm") : undefined
	const found = pageForms.find((f) => f === word)
	return found === undefined
		? strayGiven(
				"keyset",
				span,
				`a page's form is ${givenKind(form)}, no form: write g.keyset, g.bidirectional or g.positioned`
			)
		: { value: found, refusals: [] }
}

const cardinalities: ReadonlyArray<D.Cardinality> = ["many", "nonEmpty", "one"]

/** A nested relation's cardinality: `g.many`, `g.nonEmpty` or `g.one`. */
const givenCardinality = (cardinality: unknown, span: SourceSpan): Given<D.Cardinality> => {
	const word: unknown =
		typeof cardinality === "object" && cardinality !== null
			? Reflect.get(cardinality, "cardinality")
			: undefined
	const found = cardinalities.find((c) => c === word)
	return found === undefined
		? strayGiven(
				"many",
				span,
				`a nested relation's cardinality is ${givenKind(cardinality)}, no cardinality: write g.many, g.nonEmpty or g.one`
			)
		: { value: found, refusals: [] }
}

const isOrdering = (term: unknown): term is OrderTerm => {
	const ordering: unknown =
		typeof term === "object" && term !== null ? Reflect.get(term, "ordering") : undefined
	return (
		typeof ordering === "object" &&
		ordering !== null &&
		typeof Reflect.get(ordering, "attribute") === "string" &&
		Reflect.get(ordering, "attribute") !== "" &&
		["asc", "desc"].includes(String(Reflect.get(ordering, "direction")))
	)
}

/** What a caller gave where an order term goes, as a refusal names it: g.asc or g.desc of no attribute, or itself. */
const termKind = (term: unknown): string => {
	const ordering: unknown =
		typeof term === "object" && term !== null ? Reflect.get(term, "ordering") : undefined
	return typeof ordering === "object" && ordering !== null
		? "g.asc or g.desc of no attribute of the heading"
		: givenKind(term)
}

/** An order's terms: at least one, each `g.asc(h.a)` or `g.desc(h.a)` of an attribute of the heading. */
const givenOrderings = (
	terms: unknown,
	span: SourceSpan,
	what: string
): Given<D.NonEmpty<D.Ordering>> => {
	const given: ReadonlyArray<unknown> = Array.isArray(terms) ? terms : [terms]
	const strays = given.filter((t) => !isOrdering(t))
	const orderings = given.flatMap((t) => (isOrdering(t) ? [t.ordering] : []))
	const [first, ...rest] = orderings
	return first === undefined || strays.length > 0
		? strayGiven(
				[{ attribute: "", direction: "asc" }],
				span,
				`${what}'s terms are ${strays.length > 0 ? strays.map(termKind).join(", ") : "none"}, no order: write [g.asc(h.a), g.desc(h.b)] of the heading's attributes`
			)
		: { value: [first, ...rest], refusals: [] }
}

/** Starts a read: its first rule, or a recursive rule. */
export interface Read<N extends string, P> {
	readonly rule: <Tags extends object>(body: RuleBody<N, P, Tags>) => Rules<N, P, Tags, object>
	/** `child.over([itemsOf]).rule((r, p, [items]) => ...)`: the read over served queries, bound at its parameters. */
	readonly over: OverRead<N, P, object>
	readonly recursiveRule: <Tags extends object>(
		arms: RecursiveArms<N, P, Tags>
	) => Nested<N, P, Tags, object>
}

/** The stages of a read, each holding `X` beside it (a query's declaration): rules, nested relations, order, take. */
export type Rules<N extends string, P, Tags extends object, X extends object> = RuleArms<
	N,
	P,
	Tags,
	X,
	RuleBody<N, P, Tags>
>

/** A union's stages, each further arm written by a body `B` (a rule's, or one over served queries' rows). */
export type RuleArms<N extends string, P, Tags extends object, X extends object, B> = Nested<
	N,
	P,
	Tags,
	X
> & {
	/** Another arm of the union: its projection's tags must be this one's. */
	readonly rule: (body: B) => RuleArms<N, P, Tags, X, B>
}

/** A rule's body over served queries: given the rule, the parameters `p` it reads and each served query's rows. */
export type OverBody<N extends string, Own, Rows, Tags> = (
	r: Rule<N, never, never> & Joins<N>,
	p: ParamsOf<Own>,
	rows: Rows
) => Projected<Tags>

export type Nested<N extends string, P, Tags extends object, X extends object> = Ordered<
	Tags,
	X
> & {
	/**
	 * Nested relations, by name: each child a read with the parent's parameters, its parent's attributes as terms,
	 * `g.many` or `g.one`.
	 */
	readonly nest: (
		children: Readonly<Record<string, (child: Read<N, P>, outer: Outer<Tags>) => RelExpr<object>>>,
		cardinality: Cardinality
	) => Nested<N, P, Tags, X>
	/** The result's order: attributes of its heading, each ascending or descending. */
	readonly orderBy: (
		terms: (h: Outer<Tags>) => readonly [OrderTerm, ...Array<OrderTerm>]
	) => Ordered<Tags, X>
	/**
	 * The `count` tuples nearest first by an attribute of its heading (a distance the projection computes), read from an
	 * approximate index: a search, its result in that order.
	 */
	readonly nearest: (
		by: (h: Outer<Tags>) => Field<Ty, keyof Tags & string>,
		count: TakeCount
	) => RelExpr<Tags> & X
	/** The result read page by page in an order of its heading's attributes, in `form` (`g.keyset`, `g.bidirectional`, `g.positioned`). */
	readonly page: (
		terms: (h: Outer<Tags>) => readonly [OrderTerm, ...Array<OrderTerm>],
		form: PageForm
	) => RelExpr<Tags> & X
}

export type Ordered<Tags extends object, X extends object> = RelExpr<Tags> &
	X & {
		/** The first `count` tuples of the ordered result. */
		readonly take: (count: TakeCount) => RelExpr<Tags> & X
	}

/** What a read's stages hold beside their expression: a query's declaration, built from the expression. */
export type Finish<X extends object> = <Tags extends object>(e: RelExpr<Tags>) => X

/** Whether a caller's value is a relational expression this surface made: its tags, its refusals and its lowering. */
const isRelExpr = (v: unknown): v is RelExpr<object> => {
	const body: unknown = typeof v === "object" && v !== null ? Reflect.get(v, "body") : undefined
	return (
		typeof v === "object" &&
		v !== null &&
		typeof Reflect.get(v, "tags") === "object" &&
		Array.isArray(Reflect.get(v, "refusals")) &&
		typeof body === "object" &&
		body !== null &&
		typeof Reflect.get(body, "kind") === "string"
	)
}

/** What a caller gave where a read goes, refused GZ0102 at `span`: a refused expression of no attribute. */
const strayExpr = (span: SourceSpan, message: string): RelExpr<object> => ({
	tags: {},
	refusals: [{ code: "GZ0102", span, message }],
	body: { kind: "refused" }
})

const relExprOf = <Tags extends object>(
	tags: Tags,
	refusals: ReadonlyArray<Refusal>,
	body: Lowering<D.RelationExpr>
): RelExpr<Tags> => ({
	tags,
	refusals,
	body: refusals.length > 0 ? { kind: "refused" } : body
})

const finished = <Tags extends object, X extends object>(
	e: RelExpr<Tags>,
	finish: Finish<X>
): RelExpr<Tags> & X => ({ ...e, ...finish(e) })

const ordered = <Tags extends object, X extends object>(
	e: RelExpr<Tags>,
	finish: Finish<X>
): Ordered<Tags, X> => ({
	...finished(e, finish),
	take: (count) => {
		const span = here()
		const n = givenCount(count, span, "a take")
		return finished(
			relExprOf(
				e.tags,
				[...e.refusals, ...n.refusals],
				thenLower(e.body, (l, input) => l.spanned({ kind: "take", input, count: n.value }, span))
			),
			finish
		)
	}
})

const nested = <N extends string, P, Tags extends object, X extends object>(
	scope: ReadScope<P>,
	e: RelExpr<Tags>,
	finish: Finish<X>
): Nested<N, P, Tags, X> => ({
	...ordered(e, finish),
	nest: (children, cardinality) => {
		const span = here()
		const owner = {}
		const outer = outerOf(e.tags, owner)
		const given: unknown = children
		const listed: ReadonlyArray<readonly [string, unknown]> =
			typeof given === "object" && given !== null ? Object.entries(given) : []
		const made = listed.map(([name, child]) => {
			const c: unknown =
				typeof child === "function"
					? Reflect.apply(child, undefined, [
							readOf<N, P>({ terms: scope.terms, allowed: [...scope.allowed, owner] }),
							outer
						])
					: child
			return [
				name,
				isRelExpr(c)
					? c
					: strayExpr(
							span,
							typeof child === "function"
								? `the nested relation ${name} returns ${givenKind(c)}, no read: end it with .rule((r) => ...)`
								: `the nested relation ${name} is ${givenKind(child)}, no function: write ${name}: (child) => child.rule((r) => ...)`
						)
			] as const
		})
		const unlisted = refusedWhen(
			listed.length === 0,
			"GZ0102",
			span,
			`a nest's children are ${givenKind(given)}, none: write .nest({ name: (child) => child.rule(...) }, g.many)`
		)
		const card = givenCardinality(cardinality, span)
		const refusals = [
			...e.refusals,
			...card.refusals,
			...unlisted,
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
			scope,
			relExprOf(
				e.tags,
				refusals,
				made.reduce<Lowering<D.RelationExpr>>(
					(input, [name, c]) =>
						bothLower(input, c.body, (l, i, child) =>
							l.spanned({ kind: "nest", input: i, name, cardinality: card.value, child }, span)
						),
					e.body
				)
			),
			finish
		)
	},
	orderBy: (terms) => {
		const span = here()
		const by = givenOrderings(terms(outerOf(e.tags, {})), span, "an order")
		return ordered(
			relExprOf(
				e.tags,
				[...e.refusals, ...by.refusals],
				thenLower(e.body, (l, input) => l.spanned({ kind: "order", input, by: by.value }, span))
			),
			finish
		)
	},
	nearest: (by, count) => {
		const span = here()
		const chosen: unknown = typeof by === "function" ? by(outerOf(e.tags, {})) : undefined
		const attribute = attributeGiven(chosen)
		const n = givenCount(count, span, "a nearest search")
		const unranked = refusedWhen(
			attribute === "",
			"GZ0102",
			span,
			`a nearest search ranks by ${typeof by === "function" ? givenKind(chosen) : givenKind(by)}, no attribute: write (h) => h.distance of its heading`
		)
		return finished(
			relExprOf(
				e.tags,
				[
					...e.refusals,
					...n.refusals,
					...unranked,
					...(attribute === "" ? [] : notInHeading(e.tags, [attribute], span))
				],
				thenLower(e.body, (l, input) =>
					l.spanned({ kind: "nearest", input, by: attribute, count: n.value }, span)
				)
			),
			finish
		)
	},
	page: (terms, form) => {
		const span = here()
		const by = givenOrderings(terms(outerOf(e.tags, {})), span, "a page")
		const pageForm = givenPageForm(form, span)
		return finished(
			relExprOf(
				e.tags,
				[
					...e.refusals,
					...by.refusals,
					...pageForm.refusals,
					...(by.refusals.length > 0
						? []
						: notInHeading(
								e.tags,
								by.value.map((o) => o.attribute),
								span
							))
				],
				thenLower(e.body, (l, input) =>
					l.spanned({ kind: "page", input, by: by.value, form: pageForm.value }, span)
				)
			),
			finish
		)
	}
})

/** An attribute an order or a search names that the heading lacks (another read's), refused. */
const notInHeading = (
	tags: object,
	attributes: ReadonlyArray<string>,
	span: SourceSpan
): ReadonlyArray<Refusal> =>
	attributes.flatMap((a) =>
		refusedWhen(!Object.hasOwn(tags, a), "GZ0103", span, `the result has no attribute ${a}`)
	)

const bothLower = <A, B, C>(
	x: Lowering<A>,
	y: Lowering<B>,
	f: (l: Lower, a: A, b: B) => C
): Lowering<C> =>
	x.kind === "refused" || y.kind === "refused"
		? { kind: "refused" }
		: { kind: "lowers", lower: (l) => f(l, x.lower(l), y.lower(l)) }

/** Rules as one lowering of their nonempty list: refused where any arm is. */
export const armsLowering = (arms: D.NonEmpty<Projected<object>>): Lowering<D.NonEmpty<D.Rule>> => {
	const [head, ...tail] = arms
	return tail.reduce<Lowering<D.NonEmpty<D.Rule>>>(
		(acc, a) =>
			bothLower(acc, a.rule, (_, [r, ...rs], next): D.NonEmpty<D.Rule> => [r, ...rs, next]),
		thenLower(head.rule, (_, r): D.NonEmpty<D.Rule> => [r])
	)
}

/**
 * A union of rules, its first arm `first`, each stage holding what `finish` builds of it. Every later arm projects
 * the first's heading, or is refused GZ0103 where its `.rule` was called, naming `site` and both headings (TypeScript
 * refuses it at `.rule`'s tags; a JavaScript caller, a codemod's output or a cast does not).
 */
export const rulesOf = <N extends string, P, Tags extends object, X extends object, B>(
	scope: ReadScope<P>,
	site: string,
	first: Projected<Tags>,
	finish: Finish<X>,
	arm: (body: B) => Projected<Tags>
): RuleArms<N, P, Tags, X, B> => {
	const names = attributeNames(first.tags)
	const make = (
		rest: ReadonlyArray<Projected<Tags>>,
		strays: ReadonlyArray<Refusal>
	): RuleArms<N, P, Tags, X, B> => ({
		...nested(
			scope,
			relExprOf(
				first.tags,
				[...[first, ...rest].flatMap((a) => a.refusals), ...strays],
				thenLower(armsLowering([first, ...rest]), (_, arms) => ({ kind: "rules", arms }))
			),
			finish
		),
		rule: (b) => {
			const span = here()
			const next = arm(b)
			return make(
				[...rest, next],
				[
					...strays,
					...refusedWhen(
						attributeNames(next.tags) !== names,
						"GZ0103",
						span,
						`${site}'s arms project one heading: arm ${rest.length + 2} projects ${attributeNames(next.tags)} beside its first arm's ${names}`
					)
				]
			)
		}
	})
	return make([], [])
}

/** A recursive rule's inductive arm: a rule over the layer's relations and its own tuples, `self`. */
export type InductiveBody<N extends string, P, Tags> = (
	r: Rule<N, never, never> & Joins<N>,
	p: ParamsOf<P>,
	self: Source<never, ProjectedHeading<Tags>, never>
) => Projected<Tags>

/**
 * A recursive rule's arms (v1's `{ base, rec }`): its base arms, the first of which fixes its heading, and its
 * inductive arms, each projecting that heading.
 */
export interface RecursiveArms<N extends string, P, Tags> {
	readonly base: readonly [RuleBody<N, P, Tags>, ...ReadonlyArray<RuleBody<N, P, NoInfer<Tags>>>]
	readonly inductive: readonly [
		InductiveBody<N, P, NoInfer<Tags>>,
		...ReadonlyArray<InductiveBody<N, P, NoInfer<Tags>>>
	]
}

/** A heading's attribute names, in code point order: two arms project one heading where they agree. */
const attributeNames = (tags: object): string => JSON.stringify(Object.keys(tags).toSorted())

/**
 * A recursive rule's arms of `key` as a JavaScript caller gave them: each element as given (runRule refuses one that
 * is no body), at least one, a missing list or element standing as a body that returns no projection.
 */
const armsGiven = <B>(arms: unknown, key: string): readonly [B, ...Array<B>] => {
	const listed: unknown =
		typeof arms === "object" && arms !== null ? Reflect.get(arms, key) : undefined
	const items: ReadonlyArray<unknown> = Array.isArray(listed) ? listed : [listed]
	const stray = recordAs<B>(() => undefined)
	const [first, ...rest] = items.map((b) => (typeof b === "function" ? recordAs<B>(b) : stray))
	return [first ?? stray, ...rest]
}

/**
 * A recursive rule (its least fixpoint), each stage holding what `finish` builds of its first base arm: `self` reads
 * the rule's own tuples in its inductive arms alone (a base arm reading it is refused, an origin foreign to it).
 */
export const recursiveOf = <N extends string, P, Tags extends object, X extends object>(
	scope: ReadScope<P>,
	arms: RecursiveArms<N, P, Tags>,
	finish: (first: Projected<Tags>) => Finish<X>
): Nested<N, P, Tags, X> => {
	const span = here()
	const given: unknown = arms
	const [firstBody, ...restBodies] = armsGiven<RuleBody<N, P, Tags>>(given, "base")
	const first = runRule(scope, firstBody)
	const columns = projectionHeading(first)
	const owner = {}
	const self: Source<never, ProjectedHeading<Tags>, never> = {
		relations: [],
		heading: columns,
		reads: [],
		origins: [owner],
		refusals: [],
		source: () => ({ kind: "self" })
	}
	const inner: ReadScope<P> = { terms: scope.terms, allowed: [...scope.allowed, owner] }
	const base: D.NonEmpty<Projected<Tags>> = [first, ...restBodies.map((b) => runRule(scope, b))]
	const [inductiveBody, ...inductiveRest] = armsGiven<InductiveBody<N, P, Tags>>(given, "inductive")
	const runInductive = (body: InductiveBody<N, P, Tags>): Projected<Tags> =>
		runRule(inner, (r: Rule<N, never, never> & Joins<N>, p: ParamsOf<P>) => body(r, p, self))
	const inductive: D.NonEmpty<Projected<Tags>> = [
		runInductive(inductiveBody),
		...inductiveRest.map(runInductive)
	]
	const heading = headingOf(columns, span, "a recursive rule's heading")
	const names = attributeNames(first.tags)
	const refusals = [
		...heading.refusals,
		...[...base, ...inductive].flatMap((a) => [
			...a.refusals,
			...refusedWhen(
				attributeNames(a.tags) !== names,
				"GZ0103",
				span,
				`a recursive rule's arms project one heading: ${attributeNames(a.tags)} beside ${names}`
			)
		])
	]
	const body: Lowering<D.RelationExpr> =
		heading.entries.kind === "nonEmpty"
			? ((items: HeadingOf) =>
					bothLower(armsLowering(base), armsLowering(inductive), (l, b, i) =>
						l.spanned(
							{ kind: "recursive", heading: attributesOf(items, l), base: b, inductive: i },
							span
						)
					))(heading.entries.items)
			: { kind: "refused" }
	return nested(scope, relExprOf(first.tags, refusals, body), finish(first))
}

/**
 * A query another reads the rows of at its own parameters (`.over`): its name, its parameters, its declaration and
 * its head's tags; what a factory bounds a served query by (`S extends g.Served<g.ParamSpecs, SittingTags>`).
 */
export type Served<
	P extends Readonly<Record<string, ParamSpec>>,
	Tags extends object
> = RelExpr<Tags> & {
	readonly query: true
	readonly name: string
	readonly params: P
	readonly decl: object
}

/** Any served query, whatever its parameters and head. */
export type AnyServed = Served<Readonly<Record<string, ParamSpec>>, object>

/**
 * Each served query's rows at the reader's parameters, as its rule's atoms read them: a source of its head, at the
 * head its reader states of it (a factory's bound), never a head a type parameter defers.
 */
export type ServedRows<Ts extends ReadonlyArray<object>> = {
	readonly [I in keyof Ts]: Source<never, ProjectedHeading<Ts[I]>, never>
}

/**
 * Each built query's binding, as `.over` binds it at its reader's parameters: registered by its declaration when the
 * query is built (each stage of it a copy holding that one declaration).
 */
export const binders: WeakMap<
	object,
	(given: Readonly<Record<string, unknown>>, at: SourceSpan) => Source<never, Heading, never>
> = new WeakMap()

/**
 * What `.over` was given, decoded once (a query's, a transition's, a nested or a snapshot's read): the served queries
 * this surface built (each registered by its declaration in `binders`), the refusals of each element that is none
 * (GZ0102 at `at`, naming what was given, never read as a query), and each served query's rows bound at the reader's
 * parameters of the same names, in the order given (an element that is no query stands as no rows).
 */
export interface ServedGiven<Ts extends ReadonlyArray<object>> {
	readonly queries: ReadonlyArray<AnyServed>
	readonly refusals: ReadonlyArray<Refusal>
	readonly rows: (terms: Readonly<Record<string, unknown>>) => ServedRows<Ts>
}

export const servedGiven = <Ts extends ReadonlyArray<object>>(
	served: unknown,
	at: SourceSpan,
	site: string
): ServedGiven<Ts> => {
	const given = (Array.isArray(served) ? served : [served]).map((q: unknown) =>
		typeof q === "object" &&
		q !== null &&
		binders.has(Reflect.get(q, "decl")) &&
		typeof Reflect.get(q, "params") === "object"
			? { kind: "query" as const, query: recordAs<AnyServed>(q) }
			: { kind: "stray" as const, given: q }
	)
	return {
		queries: given.flatMap((q) => (q.kind === "query" ? [q.query] : [])),
		refusals: given.flatMap((q) =>
			q.kind === "stray"
				? [
						{
							code: "GZ0102",
							span: at,
							message: `${site} reads ${givenKind(q.given)} over, which is no query: write .over([q, ...]) of queries`
						}
					]
				: []
		),
		rows: (terms) =>
			recordAs<ServedRows<Ts>>(
				given.map((q) => {
					const bind = q.kind === "query" ? binders.get(q.query.decl) : undefined
					return bind === undefined || q.kind !== "query"
						? undefined
						: bind(Object.fromEntries(Object.keys(q.query.params).map((n) => [n, terms[n]])), at)
				})
			)
	}
}

/**
 * Each served query's rows at a read's own parameters, the parameters of the same names (a nested or a snapshot's
 * read, whose parameters its reader declares): a served query of a parameter the read lacks refused GZ0103 at `at`.
 */
const servedAt = <Ts extends ReadonlyArray<object>>(
	served: ReadonlyArray<AnyServed>,
	terms: Readonly<Record<string, unknown>>,
	at: SourceSpan,
	site: string
): { readonly rows: ServedRows<Ts>; readonly refusals: ReadonlyArray<Refusal> } => {
	const s = servedGiven<Ts>(served, at, site)
	return {
		rows: s.rows(terms),
		refusals: [...s.refusals, ...s.queries.flatMap((q) => servedRefusals(q, terms, at, site))]
	}
}

const servedRefusals = (
	q: AnyServed,
	terms: Readonly<Record<string, unknown>>,
	at: SourceSpan,
	site: string
): ReadonlyArray<Refusal> => [
	...Object.keys(q.params).flatMap((n) =>
		refusedWhen(
			!Object.hasOwn(terms, n),
			"GZ0103",
			at,
			`${site} reads ${q.name} over, whose parameter ${n} the read does not declare`
		)
	)
]

/** A read's first rule over served queries: given the rule, its parameters and each served query's rows. */
export interface ReadOver<N extends string, P, Ts extends ReadonlyArray<object>, X extends object> {
	readonly rule: <Tags extends object>(
		body: OverBody<N, P, ServedRows<Ts>, Tags>
	) => RuleArms<N, P, Tags, X, OverBody<N, P, ServedRows<Ts>, Tags>>
}

/** A read's `.over`, binding served queries at its own parameters of the same names. */
export type OverRead<N extends string, P, X extends object> = <
	const Ss extends readonly [AnyServed, ...Array<AnyServed>],
	const Ts extends readonly [object, ...Array<object>]
>(
	served: Ss & { readonly [I in keyof Ts]: Served<Readonly<Record<string, ParamSpec>>, Ts[I]> }
) => ReadOver<N, P, Ts, X>

/** A read over served queries in `scope`, its rules finished by `finish` (a nested read's, a snapshot body's). */
export const overRead =
	<N extends string, P, X extends object>(
		scope: ReadScope<P>,
		site: string,
		finish: Finish<X>
	): OverRead<N, P, X> =>
	<
		const Ss extends readonly [AnyServed, ...Array<AnyServed>],
		const Ts extends readonly [object, ...Array<object>]
	>(
		served: Ss
	): ReadOver<N, P, Ts, X> => {
		const at = here()
		const terms: Readonly<Record<string, unknown>> = scope.terms
		const o = servedAt<Ts>(served, terms, at, site)
		return {
			rule: (body) => {
				const run = (b: typeof body) => runRule(scope, (r, p) => b(r, p, o.rows))
				const first = run(body)
				return rulesOf(
					scope,
					site,
					{ ...first, refusals: [...first.refusals, ...o.refusals] },
					finish,
					run
				)
			}
		}
	}

/** A read with no declaration of its own (a nested relation's child), in `scope`. */
export const readOf = <N extends string, P>(scope: ReadScope<P>): Read<N, P> => ({
	rule: (body) =>
		rulesOf(
			scope,
			"a nested relation's read",
			runRule(scope, body),
			() => ({}),
			(b: typeof body) => runRule(scope, b)
		),
	over: overRead<N, P, object>(scope, "a nested relation's read", () => ({})),
	recursiveRule: (arms) => recursiveOf(scope, arms, () => () => ({}))
})

export type { Aggregate, HeadShape, TagsOf }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
