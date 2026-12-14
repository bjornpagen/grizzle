/**
 * The rule builder every read uses (queries, derived relations, read-backs, a change's tuples, a nested relation): its
 * atoms, selection, parameters, claims, semijoins and antijoins, aggregates, order and take, collected while the
 * author's callback runs, with every refusal met, and lowered to one relational expression.
 */

import type * as D from "#schema/desc.ts"
import { shapes } from "#schema/shape.ts"
import type { SourceSpan } from "#schema/span.ts"
import {
	appendAll,
	attributesOf,
	type Bool,
	type Decl,
	type DeclInfo,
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
	type Lowering,
	nonEmptyOf,
	type Refusal,
	refusedWhen,
	type Row,
	rowOfHeading,
	type Tagged,
	thenLower,
	type Ty
} from "#schema/value.ts"
import { canonical, compareCodePoints } from "#schema/wire.ts"

/** A relation as a rule reads it: its name, its heading, its schema layer's name, and the declaration it is. */
export interface Readable<S extends string, H extends Tagged> extends Decl {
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
export interface RelationParam<H extends Tagged> {
	readonly [declaredParam]: {
		readonly name: string
		readonly heading: H
		readonly owner: Params
	}
}

/** The key of a bound query's read on its handle: this module's alone, so no other code builds one. */
const boundRead: unique symbol = Symbol("boundQuery")

/**
 * A query bound for an atom to read: the handle a query's `bind` returns, which atom and atomOn read like a relation.
 * Its read (the query's schema layer, its result's attributes, how its source lowers, the refusals its binding met)
 * sits under a key only this module holds, so no object built elsewhere reads as one.
 */
export interface BoundQuery<S extends string, H extends Tagged> {
	readonly [boundRead]: {
		readonly schema: S
		readonly result: H
		readonly source: (l: Lower) => D.Source
		readonly refusals: ReadonlyArray<Refusal>
	}
}

/** What an atom, a semijoin or an antijoin reads: a relation, the program's relation parameter, or a bound query. */
export type AtomSource<S extends string, H extends Tagged> =
	| Readable<S, H>
	| RelationParam<H>
	| BoundQuery<S, H>

const isRelationParam = <S extends string, H extends Tagged>(
	r: AtomSource<S, H>
): r is RelationParam<H> => Object.hasOwn(r, declaredParam)

const isBoundQuery = <S extends string, H extends Tagged>(
	r: AtomSource<S, H>
): r is BoundQuery<S, H> => Object.hasOwn(r, boundRead)

/** What a rule reads of a source: its heading, its Source, and the refusals of reading it in a program of `owner`. */
interface Read<H extends Tagged> {
	readonly heading: H
	readonly source: (l: Lower) => D.Source
	readonly refusals: ReadonlyArray<Refusal>
}

/** The read of `r` at `at` by a program whose parameters are `owner`: another program's relation parameter is GZ0103. */
const readOf = <S extends string, H extends Tagged>(
	r: AtomSource<S, H>,
	at: SourceSpan,
	owner: Params
): Read<H> => {
	if (isRelationParam(r)) {
		const declared = r[declaredParam]
		return {
			heading: declared.heading,
			source: () => ({ kind: "relationParam", name: declared.name }),
			refusals: refusedWhen(
				declared.owner !== owner,
				"GZ0103",
				at,
				`the relation parameter ${JSON.stringify(declared.name)} is another program's`
			)
		}
	}
	if (isBoundQuery(r)) {
		const bound = r[boundRead]
		return { heading: bound.result, source: bound.source, refusals: bound.refusals }
	}
	return { heading: r.heading, source: (l) => ({ kind: "relation", name: l.ref(r) }), refusals: [] }
}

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
export interface Filter<H extends Tagged> {
	readonly on: <K extends keyof H & string>(
		attribute: K,
		value: Expr<H[K]["ty"]> | Expr<Free>
	) => Filter<H>
	readonly [filterBindings]: ReadonlyArray<FilterBinding>
}

const filterOf = <H extends Tagged>(bindings: ReadonlyArray<FilterBinding>): Filter<H> =>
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

const filtered = <H extends Tagged>(heading: H, filter: (f: Filter<H>) => Filter<H>): Filtered => {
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

/** An aggregate over a rule's tuples, a projected attribute's value, of type tag `T`. */
export interface Aggregate<T extends Ty> {
	readonly ty: T
	readonly aggregate: (l: Lower) => D.Head
	readonly refusals: ReadonlyArray<Refusal>
}

/** A projected attribute's value, with its type tag. */
export type HeadValue = Expr<Ty> | Aggregate<Ty>
export type Projection = Readonly<Record<string, HeadValue>>

const isAggregate = (v: HeadValue): v is Aggregate<Ty> => "aggregate" in v

/**
 * Parameters a program declares, by name: one type each. A name stated again with the same type states the same
 * parameter (each arm of a union declares the parameters it reads); with another type, or as a relation parameter of
 * no attribute beside a typed one, it is refused (GZ0104).
 */
export interface Params {
	readonly add: (name: string, type: (l: Lower) => D.ParamType, span: SourceSpan) => void
	/**
	 * Takes `name` for a parameter whose own declaration is refused (a relation parameter of no attribute): the name is
	 * checked like any declaration's, and nothing is lowered for it.
	 */
	readonly claim: (name: string, span: SourceSpan) => void
	readonly lower: (l: Lower) => ReadonlyArray<D.Param>
	/** Each parameter declared, by name, and whether a caller binds it to a term (`term`) or passes it a relation. */
	readonly names: () => ReadonlyArray<{ readonly name: string; readonly kind: "term" | "relation" }>
	readonly refusals: () => ReadonlyArray<Refusal>
}

/** The canonical text of a type (its sets in canonical order, wire.ts canonical). */
const typeText = (t: D.Type): string => {
	const w = canonical(shapes.type, t, "$")
	return w.kind === "text" ? w.text : JSON.stringify(["refused", w.refusal.path, w.refusal.message])
}

/** A parameter as declared: its type and the call declaring it first, or a relation parameter of no attribute. */
type Declared =
	| {
			readonly kind: "typed"
			readonly type: (l: Lower) => D.ParamType
			readonly span: SourceSpan
	  }
	| { readonly kind: "refused" }

/** A program's parameters; `admits` says whether it takes any (a derived relation takes none). */
export const paramsOf = (admits: "parameters" | "none"): Params => {
	const declared = new Map<string, Declared>()
	const refusals: Array<Refusal> = []
	const decls = new Map<DeclInfo, number>()
	/**
	 * The text of a parameter's type, lowered (`probed`) through a Lower naming each declaration by its identity (one
	 * number per declaration this program's parameters name), so two statements of one type have one text: a relation
	 * parameter's heading is a set of attributes, its text sorted by them.
	 */
	const probed = (type: (l: Lower) => D.ParamType): D.ParamType =>
		type({
			ref: (target) => {
				const id = decls.get(target.decl) ?? decls.size
				decls.set(target.decl, id)
				return String(id)
			},
			spanned: (node) => node
		})
	const textOf = (type: (l: Lower) => D.ParamType): string => {
		const t = probed(type)
		switch (t.kind) {
			case "scalar":
				return JSON.stringify(["scalar", typeText(t.type)])
			case "relation":
				return JSON.stringify([
					"relation",
					t.heading
						.toSorted((a, b) => compareCodePoints(a.name, b.name))
						.map((a) => [a.name, typeText(a.type)])
				])
			case "pattern":
				return JSON.stringify(["pattern"])
		}
	}
	const same = (a: Declared, b: Declared): boolean =>
		a.kind === "typed"
			? b.kind === "typed" && textOf(a.type) === textOf(b.type)
			: b.kind === "refused"
	const take = (name: string, p: Declared, span: SourceSpan): void => {
		const before = declared.get(name)
		appendAll(refusals, [
			...refusedWhen(
				before !== undefined && !same(before, p),
				"GZ0104",
				span,
				`parameter ${JSON.stringify(name)} is declared twice, with other types`
			),
			...refusedWhen(
				admits === "none",
				"GZ0102",
				span,
				`a derived relation takes no parameter (${JSON.stringify(name)})`
			)
		])
		if (before === undefined) {
			declared.set(name, p)
		}
	}
	return {
		add: (name, type, span) => take(name, { kind: "typed", type, span }, span),
		claim: (name, span) => take(name, { kind: "refused" }, span),
		lower: (l) =>
			[...declared].flatMap(([name, p]) =>
				p.kind === "typed" ? [l.spanned({ name, type: p.type(l) }, p.span)] : []
			),
		names: () =>
			[...declared].flatMap(([name, p]) =>
				p.kind === "typed"
					? [{ name, kind: probed(p.type).kind === "relation" ? "relation" : "term" }]
					: []
			),
		refusals: () => refusals
	}
}

const bool: Bool = ["prim", "bool"]
const int8: readonly ["prim", "int8"] = ["prim", "int8"]
const freeTy: Free = ["free"]

const joined = <S extends string, H extends Tagged>(
	kind: "semijoin" | "antijoin",
	source: AtomSource<S, H>,
	filter: (f: Filter<H>) => Filter<H>,
	owner: Params
): Expr<Bool> => {
	const read = readOf(source, here(), owner)
	const f = filtered(read.heading, filter)
	return expr(
		bool,
		(l) => ({
			kind,
			source: read.source(l),
			bindings: f.bindings.map(([attribute, v]) => ({ attribute, value: v.expr(l) }))
		}),
		[f],
		read.refusals
	)
}

/** What every builder that reads claims and joins relations offers. */
export interface Lookups<S extends string> {
	readonly claim: <C extends Heading, K extends keyof C & string>(
		claims: ClaimsOf<S, C>,
		attribute: K
	) => Expr<C[K]["ty"]>
	/** Whether some tuple of `r` (a relation, the program's own relation parameter, a bound query) meets the filter. */
	readonly semijoin: <H extends Tagged>(
		r: AtomSource<S, H>,
		filter: (f: Filter<H>) => Filter<H>
	) => Expr<Bool>
	/** Whether no tuple of `r` (a relation, the program's own relation parameter, a bound query) meets the filter. */
	readonly antijoin: <H extends Tagged>(
		r: AtomSource<S, H>,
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

/**
 * The lookups of a builder whose relation parameters are `owner`'s (a program's parameters; a context that declares
 * none, a policy's, passes parameters of its own, so every handle it meets is another program's).
 */
export const lookupsOf = <S extends string>(owner: Params): Lookups<S> => ({
	claim: claimOf,
	semijoin: (r, filter) => joined("semijoin", r, filter, owner),
	antijoin: (r, filter) => joined("antijoin", r, filter, owner)
})

/**
 * What one rule reads with: its atoms, selection, parameters, claims, joins and aggregates. An arm of a union is built
 * with this alone, since a program orders, takes and nests over its whole body, never over one arm of it.
 */
export interface ArmBuilder<S extends string> extends Lookups<S> {
	/** An atom reading every tuple of `r`. */
	readonly atom: <H extends Tagged>(r: AtomSource<S, H>) => Row<H>
	/** An atom reading the tuples of `r` meeting the filter's equalities. */
	readonly atomOn: <H extends Tagged>(
		r: AtomSource<S, H>,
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
	readonly count: () => Aggregate<readonly ["prim", "int8"]>
	readonly sum: (arg: Expr<Ty>) => Aggregate<Free>
	readonly mean: (arg: Expr<Ty>) => Aggregate<Free>
	readonly min: <T extends Ty>(arg: Expr<T>) => Aggregate<T>
	readonly max: <T extends Ty>(arg: Expr<T>) => Aggregate<T>
}

/** What a program's one rule reads with: an arm's builder, and the order, take and nested relations of the program. */
export interface RuleBuilder<S extends string> extends ArmBuilder<S> {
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

/** A rule as its callback built it: the refusals met, the attributes it projects, and how it lowers. */
interface RuleOf<P extends Projection> {
	readonly refusals: ReadonlyArray<Refusal>
	readonly projection: P
	readonly attributes: ReadonlyArray<string>
	readonly rule: Lowering<D.Rule>
}

/**
 * Runs `body` over a fresh rule's builder, `refusals` collecting what it meets (with what a program's builder around
 * it meets, for a program's one rule), returning the rule it built. `params` collects the program's parameters.
 */
const ruleOf = <S extends string, P extends Projection>(
	span: SourceSpan,
	params: Params,
	refusals: Array<Refusal>,
	body: (arm: ArmBuilder<S>) => P
): RuleOf<P> => {
	const atoms: Array<AtomState> = []
	const selection: Array<{ readonly span: SourceSpan; readonly predicate: Expr<Bool> }> = []
	const atomOf = <H extends Tagged>(
		r: AtomSource<S, H>,
		filter: (f: Filter<H>) => Filter<H>
	): Row<H> => {
		const index = atoms.length
		const at = here()
		const read = readOf(r, at, params)
		const f = filtered(read.heading, filter)
		atoms.push({ span: at, source: read.source, bindings: f.bindings })
		appendAll(refusals, [...read.refusals, ...f.refusals])
		return rowOfHeading(read.heading, (attribute) => ({
			kind: "attribute",
			atom: index,
			attribute
		}))
	}
	const aggregate = <T extends Ty>(fn: D.AggregateFn, ty: T, arg: Expr<Ty>): Aggregate<T> => ({
		ty,
		aggregate: (l) => ({ kind: "aggregate", fn, arg: arg.expr(l) }),
		refusals: arg.refusals
	})
	const arm: ArmBuilder<S> = {
		...lookupsOf<S>(params),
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
			const handle: RelationParam<typeof heading> = {
				[declaredParam]: Object.freeze({
					name,
					heading: Object.freeze({ ...heading }),
					owner: params
				})
			}
			return Object.freeze(Object.defineProperty(handle, declaredParam, { enumerable: false }))
		},
		param: (name, type) => {
			params.add(name, (l) => ({ kind: "scalar", type: type.type(l) }), here())
			appendAll(refusals, type.refusals)
			return leaf(type.ty, { kind: "param", name })
		},
		count: () => ({ ty: int8, aggregate: () => ({ kind: "count" }), refusals: [] }),
		sum: (arg) => aggregate("sum", freeTy, arg),
		mean: (arg) => aggregate("mean", freeTy, arg),
		min: (arg) => aggregate("min", arg.ty, arg),
		max: (arg) => aggregate("max", arg.ty, arg)
	}
	const result = body(arm)
	const projection = nonEmptyOf(Object.entries(result))
	appendAll(refusals, [
		...(projection.kind === "nonEmpty" ? projection.items.flatMap(([, v]) => v.refusals) : []),
		...refusedWhen(
			projection.kind === "empty",
			"GZ0101",
			span,
			"a rule's projection needs at least one attribute"
		)
	])
	const attributes = projection.kind === "nonEmpty" ? projection.items.map(([name]) => name) : []
	if (projection.kind === "empty" || refusals.length > 0) {
		return { refusals, projection: result, attributes, rule: { kind: "refused" } }
	}
	const [[firstName, firstValue], ...restProjected] = projection.items
	const projected = (name: string, v: HeadValue, l: Lower): D.Projected => ({
		name,
		head: isAggregate(v) ? v.aggregate(l) : { kind: "term", value: v.expr(l) }
	})
	return {
		refusals,
		projection: result,
		attributes,
		rule: {
			kind: "lowers",
			lower: (l) =>
				l.spanned(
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
		}
	}
}

/** A program's body as its callbacks built it: its relational expression, and the projection of its (first) rule. */
export interface BodyOf<P extends Projection> extends ExprOf {
	readonly result: P
}

/** Runs a program's one rule callback, returning how its relational expression lowers. */
export const ruleExpr = <S extends string, P extends Projection>(
	span: SourceSpan,
	params: Params,
	body: (q: RuleBuilder<S>) => P
): BodyOf<P> => {
	const refusals: Array<Refusal> = []
	const nested: Array<{
		readonly span: SourceSpan
		readonly name: string
		readonly cardinality: "many" | "one"
		readonly child: ExprOf
	}> = []
	const ordering: Array<D.Ordering & { readonly span: SourceSpan }> = []
	const takes: Array<{ readonly span: SourceSpan; readonly count: D.Count }> = []
	const take = (count: D.Count, s: SourceSpan): void => {
		appendAll(refusals, refusedWhen(takes.length > 0, "GZ0104", s, "take is stated twice"))
		takes.push({ span: s, count })
	}
	const r = ruleOf<S, P>(span, params, refusals, (arm) =>
		body({
			...arm,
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
				const c = ruleExpr<S, Projection>(s, params, (b) => child(b, outerOf))
				nested.push({ span: s, name, cardinality, child: c })
				appendAll(refusals, c.refusals)
			}
		})
	)
	const over = (l: Lower, rules: D.RelationExpr): D.RelationExpr => {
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
	return {
		refusals,
		result: r.projection,
		lowering: thenLower(r.rule, (l, rule) => over(l, { kind: "rules", arms: [rule] }))
	}
}

/** An arm of a union: one rule, read with an arm's builder. */
export type Arm<S extends string, P extends Projection> = (q: ArmBuilder<S>) => P

/**
 * A program's body: one rule, which may order, take and nest; or a union of two or more arms, each a rule projecting the
 * same attributes, which share the program's parameters. The first arm's projection types the program's result.
 */
export type Body<S extends string, P extends Projection> =
	| ((q: RuleBuilder<S>) => P)
	| readonly [Arm<S, P>, Arm<S, Projection>, ...ReadonlyArray<Arm<S, Projection>>]

const attributeList = (attributes: ReadonlyArray<string>): string =>
	`{${attributes
		.toSorted(compareCodePoints)
		.map((a) => JSON.stringify(a))
		.join(", ")}}`

/** Whether two rules project the same attributes, by name. */
const sameAttributes = (a: ReadonlyArray<string>, b: ReadonlyArray<string>): boolean => {
	const names = new Set(a)
	return a.length === b.length && b.every((n) => names.has(n))
}

/**
 * Runs a union's arms in order over the program's parameters, returning its relational expression, the rules node of
 * one rule per arm; an arm projecting other attributes than the first is refused (GZ0103).
 */
const unionExpr = <S extends string, P extends Projection>(
	span: SourceSpan,
	params: Params,
	arms: readonly [Arm<S, P>, Arm<S, Projection>, ...ReadonlyArray<Arm<S, Projection>>]
): BodyOf<P> => {
	const [firstArm, ...moreArms] = arms
	const head = ruleOf<S, P>(span, params, [], firstArm)
	const tail = moreArms.map((a) => ruleOf<S, Projection>(span, params, [], a))
	const refusals = [
		head.refusals,
		...tail.map((r) => [
			...r.refusals,
			...(head.attributes.length > 0 &&
			r.attributes.length > 0 &&
			!sameAttributes(head.attributes, r.attributes)
				? [
						{
							code: "GZ0103",
							span,
							message: `a union's arms project other attributes: ${attributeList(head.attributes)} and ${attributeList(r.attributes)}`
						}
					]
				: [])
		])
	].flat()
	const rest = tail.flatMap((r) => (r.rule.kind === "lowers" ? [r.rule.lower] : []))
	if (head.rule.kind === "refused" || rest.length < tail.length || refusals.length > 0) {
		return { refusals, result: head.projection, lowering: { kind: "refused" } }
	}
	const first = head.rule.lower
	return {
		refusals,
		result: head.projection,
		lowering: {
			kind: "lowers",
			lower: (l) => ({ kind: "rules", arms: [first(l), ...rest.map((f) => f(l))] })
		}
	}
}

/** Runs a program's body, one rule or a union's arms, returning how its relational expression lowers. */
export const bodyExpr = <S extends string, P extends Projection>(
	span: SourceSpan,
	params: Params,
	body: Body<S, P>
): BodyOf<P> =>
	typeof body === "function" ? ruleExpr(span, params, body) : unionExpr(span, params, body)

/**
 * `query` (whose parameters `params` collects) bound for an atom to read, its result `result`: each parameter a caller
 * binds to a term bound to one of `args`. A name the query declares no such parameter for, a parameter left unbound,
 * and a relation parameter (which a read passes no relation yet) are refused (GZ0103) at the call binding it.
 */
export const bindQuery = <S extends string, H extends Tagged>(
	query: Decl & { readonly name: string; readonly schema: S },
	result: H,
	params: Params,
	args: Readonly<Record<string, Expr<Ty> | Expr<Free>>>
): BoundQuery<S, H> => {
	const at = here()
	const given = Object.entries(args)
	const declared = params.names()
	return {
		[boundRead]: Object.freeze({
			schema: query.schema,
			result,
			source: (l: Lower): D.Source => ({
				kind: "query",
				name: l.ref(query),
				bind: given.map(([name, v]) => ({ name, value: v.expr(l) }))
			}),
			refusals: [
				...given.flatMap(([, v]) => v.refusals),
				...given.flatMap(([name]) =>
					refusedWhen(
						!declared.some((p) => p.name === name && p.kind === "term"),
						"GZ0103",
						at,
						`query ${query.name} takes no parameter ${JSON.stringify(name)} bound to a term`
					)
				),
				...declared.flatMap((p) =>
					refusedWhen(
						p.kind === "term" && !Object.hasOwn(args, p.name),
						"GZ0103",
						at,
						`a read of query ${query.name} binds no ${JSON.stringify(p.name)}`
					)
				),
				...declared.flatMap((p) =>
					refusedWhen(
						p.kind === "relation",
						"GZ0103",
						at,
						`a read of query ${query.name} passes no relation for ${JSON.stringify(p.name)}`
					)
				)
			]
		})
	}
}
