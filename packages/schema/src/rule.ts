/**
 * The Datalog rule builder every read is written with (queries, derived relations, denial constraints, an update
 * program's computed tuples and read-backs), in v1's shape under the semantic names (docs/names.md): logical
 * variables declared over sources (`r.vars`), atoms binding a source's attributes to them (`r.atom(R, { col: v })`,
 * a variable named by two atoms being their natural join), selection conjuncts (`r.select`), antijoins and semijoins,
 * and the projection (`r.project`).
 *
 * Types are shallow and honest: a variable is an expression of its column's type, and the rule's type tracks two
 * unions of variable ids, B (bound by an atom) and R (read anywhere else), so a projection over a variable no atom binds
 * is a type error naming it (`{ "unbound variable": "pkg.status" }`). What TypeScript cannot see is refused when the
 * rule is built, GZ0110: a variable another rule declared, or a selection's variable no atom of this rule binds. Every
 * deeper fact (keys, cardinality, stratification, plans) is the Idris compiler's, over the description.
 *
 * Lowering: atoms in call order; a variable's first atom binding defines it (that atom's attribute leaf), every other
 * occurrence lowers to that leaf; a variable bound twice in one atom lowers its second occurrence to a selection
 * equality, as does an atom binding to a variable an atom after it defines.
 */

import { aggregateAs, readingAs, recordAs } from "#schema/claim.ts"
import * as D from "#schema/desc.ts"
import type {
	Additive,
	Arg,
	Extremal,
	MeanOf,
	Multiplicative,
	Prim,
	Refined,
	SumOf,
	Term,
	Text
} from "#schema/index.ts"
import type { SourceSpan } from "#schema/span.ts"
import {
	appendAll,
	type Bool,
	type Expr,
	expr,
	type Field,
	foreignOrigins,
	type FieldType,
	hasLiteral,
	type Heading,
	givenKind,
	givenTerm,
	here,
	isTerm,
	type Literals,
	type Lower,
	type Lowering,
	nonEmptyOf,
	type Refusal,
	type Refused,
	refusedWhen,
	type RuleScope,
	type TransactionClock,
	type PatternTy,
	type Ty,
	type Valued,
	valued,
	type VarRef
} from "#schema/value.ts"

/**
 * What an atom reads: a relation of the layer `N` names, a relation parameter of the program, a query with its
 * parameters bound, or a recursive rule's own tuples. `V` are the variables a bound query's arguments read.
 */
export interface Source<N extends string, H extends Heading, V extends string> extends Refused {
	/** The layer relations it reads, by name: one for a relation, none for a parameter. */
	readonly relations: ReadonlyArray<N>
	readonly heading: H
	readonly reads: ReadonlyArray<Expr<Ty, V>>
	/** The scopes it belongs to: a relation parameter's program; none for a relation. */
	readonly origins: ReadonlyArray<object>
	readonly source: (l: Lower) => D.Source
}

/** A logical variable: an expression of its column's type, reading itself. */
export interface Var<in out T extends Ty, Id extends string> extends Expr<T, Id> {
	readonly variable: VarRef<Id>
	readonly type: FieldType<T>
}

export type Vars<H extends Heading, A extends string> = {
	readonly [K in keyof H & string]: Var<H[K]["ty"], `${A}.${K}`>
}

/**
 * A source typed `any` (a value whose type was lost) is no source: `never`, so nothing reaches an atom or a rule's
 * variables untyped. Every source read states it of its argument. It reads the source's members, not its heading, so a
 * source of a heading a factory takes as a type parameter (`g.Relation<MN, H, M>`) is known: a heading typed `any`
 * comes only from a cast or an annotation, escapes the surface states none of.
 */
type Known<S> = string extends keyof S ? never : unknown

/** A source's heading. */
type HeadingOf<S extends Source<string, Heading, string>> = S["heading"]

/** The variables a source's own terms read (a bound query's arguments). */
type ReadsOf<S> = S extends Source<string, Heading, infer V> ? V : never

/** Each source of a `vars` record, each one no `any`. */
type TypedSources<M> = { readonly [A in keyof M]: Known<M[A]> }

type VarsOf<M extends Readonly<Record<string, Source<string, Heading, string>>>> = {
	readonly [A in keyof M & string]: Vars<M[A]["heading"], A>
}

/** A host value of a column's type, where its type has literals (value.ts Literals). */
type HostOf<F> = F extends { readonly of: (value: infer V) => unknown } ? V : never

/** What an atom may bind a column of type F to: a term of its type (a variable among them), or a host literal. */
type Slot<F extends FieldType<Ty>> = Expr<F["ty"], string> | HostOf<F>

/** The tag of a term given where a column goes; none for a host literal. */
type GivenTag<X> = X extends { readonly ty: infer T } ? T : never

/**
 * A refinement's brand, held where its column's type is a type parameter: a term of a refinement binds a column only
 * of that same refinement. Slot alone relates a term to a generic column through its constraint (`Learner["ty"]`
 * read as `["refinement", string, Scalar]`), so any refinement would bind a generic learner's column; here the
 * given tag and the column's must each be the other's.
 */
type SameBrand<A, B> = [B] extends [never]
	? unknown
	: [B] extends [A]
		? [A] extends [B]
			? unknown
			: [B] extends [readonly ["refinement", string, Ty]]
				? { readonly "a refinement binds a column of that refinement alone": never }
				: unknown
		: unknown

/** An atom's bindings: exactly the columns it names, each to a slot of its type; a name of no column is never. */
export type BindingMap<H extends Heading, M> = {
	readonly [K in keyof M & keyof H]:
		| Var<H[K]["ty"], string>
		| (Slot<H[K]> & SameBrand<H[K]["ty"], GivenTag<M[K]>>)
} & ([keyof M] extends [keyof H] ? unknown : { readonly [K in Exclude<keyof M, keyof H>]: never })

type IsUnion<T, U = T> = T extends unknown ? ([U] extends [T] ? false : true) : never

/** The id a slot binds: a variable of one literal id; a union or widened id binds nothing (it is read instead). */
type MustBind<X> = [X] extends [{ readonly variable: VarRef<infer Id> }]
	? string extends Id
		? never
		: IsUnion<Id> extends true
			? never
			: Id
	: never

/**
 * The ids a slot reads. Matched by its `vars` alone, never by `Expr<Ty, …>`: a term of a type parameter's type (a
 * column of a generic factory's refinement) is still a term whose variables are known, and a match over its type would
 * defer the rule's bound check (qti-pie's generic learner levels).
 */
type MayRead<X> = X extends { readonly vars: ReadonlyArray<VarRef<infer V>> } ? V : never

type BoundIds<M> = { [K in keyof M]: MustBind<M[K]> }[keyof M]
type ReadIds<M> = { [K in keyof M]: Exclude<MayRead<M[K]>, MustBind<M[K]>> }[keyof M]
type AllReadIds<M> = { [K in keyof M]: MayRead<M[K]> }[keyof M]

/** An aggregation (γ) over a rule's tuples, a projected attribute's value. */
export interface Aggregate<T extends Ty, V extends string> extends Refused {
	readonly ty: T
	/** Its value over no tuple, where its head groups by no term: a count's and a sum's zero, or none (then no tuple). */
	readonly overNone: OverNone
	readonly vars: ReadonlyArray<VarRef<V>>
	readonly fields: ReadonlyArray<Field<Ty, string>>
	readonly origins: ReadonlyArray<object>
	readonly head: (l: Lower) => D.Head
}

/** Whether an aggregation of no grouping term yields a tuple over no tuple (the engine's Plan.Project groupNeedsRows). */
export type OverNone = "valued" | "absent"

const overNoneOf: Readonly<Record<D.AggregateFn, OverNone>> = {
	sum: "valued",
	mean: "absent",
	min: "absent",
	max: "absent"
}

/** A projected attribute's value: a term of any type a result holds (a caller pattern is never projected), or an aggregate. */
export type HeadValue = Expr<Exclude<Ty, PatternTy>, string> | Aggregate<Ty, string>
export type HeadShape = Readonly<Record<string, HeadValue>>

/** An aggregate of tag `ty` over the terms `operands` (whose variables, parent reads and refusals it holds). */
const aggregateOf = (
	ty: Ty,
	operands: ReadonlyArray<Expr<Ty, string>>,
	overNone: OverNone,
	head: (l: Lower) => D.Head
): Aggregate<Ty, string> => ({
	ty,
	overNone,
	head,
	vars: operands.flatMap((o) => o.vars),
	origins: operands.flatMap((o) => o.origins),
	fields: operands.flatMap((o) => o.fields),
	refusals: operands.flatMap((o) => o.refusals)
})

/** The aggregate `fn` of `arg`, of tag `ty`. */
const applied = (fn: D.AggregateFn, ty: Ty, arg: Expr<Ty, string>): Aggregate<Ty, string> =>
	aggregateOf(ty, [arg], overNoneOf[fn], (l) => ({ kind: "aggregate", fn, arg: arg.expr(l) }))

/** A tag's base: a refinement's base, any other tag itself (a sum or a mean is of its argument's base values). */
const baseOf = (ty: Ty): Ty => (ty[0] === "refinement" ? ty[2] : ty)

const primIn = (ty: Ty, kinds: ReadonlyArray<string>): boolean =>
	ty[0] === "prim" && kinds.includes(ty[1])

/** index.ts SumOf at run time. */
const sumTy = (base: Ty): Ty =>
	primIn(base, ["int2", "int4"])
		? ["prim", "int8"]
		: primIn(base, ["int8", "natural", "numeric"])
			? ["prim", "numeric"]
			: base

/** index.ts MeanOf at run time. */
const meanTy = (base: Ty): Ty =>
	primIn(base, ["float4", "float8"]) ? ["prim", "float8"] : ["prim", "numeric"]

type HeadVars<H> = {
	[K in keyof H]: H[K] extends { readonly vars: ReadonlyArray<VarRef<infer V>> } ? V : never
}[keyof H]

export type CheckBound<Read extends string, Bound extends string> = [Exclude<Read, Bound>] extends [
	never
]
	? unknown
	: { readonly "unbound variable": Exclude<Read, Bound> }

type NonEmptyHead<H> = [keyof H] extends [never] ? { readonly "empty projection": never } : unknown

/** A projection's heading: each attribute's type tag. */
export type TagsOf<H> = {
	readonly [K in keyof H]: H[K] extends { readonly ty: infer T } ? T : never
}

/** A finished rule: its heading's tags, and how it lowers (or its refusals). */
export interface Projected<Tags> extends Refused {
	readonly tags: Tags
	/** The projection as written: each attribute's value, a term (a variable among them) or an aggregation. */
	readonly head: HeadShape
	readonly span: SourceSpan
	readonly rule: Lowering<D.Rule>
	readonly ruleAt: Lowering<(atomOffset: number) => D.Rule>
}

/** A projection's heading as a source of its tuples reads it: each attribute a field type of its tag. */
export type ProjectedHeading<Tags> = {
	readonly [K in keyof Tags]: FieldType<Tags[K] extends Ty ? Tags[K] : never>
}

/** Whether a primitive is one the description spells by its kind alone (no bound, pattern, precision or argument). */
const isScalarKind = (kind: string): kind is D.ScalarKind => D.scalarKinds.some((k) => k === kind)

/**
 * Each attribute of a projection as a field type: a variable's, its column's type; a constant's, its declared type; a
 * computed term's or an aggregation's, its type where that is a primitive the description spells by its kind alone (a
 * SHA-256 digest, an integer, a date, ...), and any other (a numeric's precision, a text's bound, a refinement a cast
 * or a range bound reads, a sum's result) `inferred`: the engine types it from the term, the one typer, and the
 * generated module carries that type back.
 */
export const projectionHeading = <Tags>(projected: Projected<Tags>): ProjectedHeading<Tags> => {
	const heading = Object.fromEntries(
		Object.entries(projected.head).map(([attribute, v]): readonly [string, FieldType<Ty>] => {
			if (isVar(v)) {
				return [attribute, v.type]
			}
			if (isDeclared(v)) {
				return [attribute, { ty: v.ty, refusals: [], type: v.type }]
			}
			const ty: Ty = v.ty
			if (ty[0] === "prim" && isScalarKind(ty[1])) {
				const kind = ty[1]
				return [attribute, { ty: v.ty, refusals: [], type: () => ({ kind }) }]
			}
			return [attribute, { ty: v.ty, refusals: [], type: () => ({ kind: "inferred" }) }]
		})
	)
	return recordAs(heading)
}

type Int8 = Prim<"int8">

/** A builtin's text column or argument: any text (PostgreSQL's text), its literals a JavaScript string's. */
const textTy: Text = ["prim", "text"]
const int8Ty: Int8 = ["prim", "int8"]

const textLiteral = (text: string): Valued<Text> =>
	valued(
		{ ty: textTy, type: () => ({ kind: "text", patterns: [], bytes: { kind: "unbounded" } }) },
		() => ({ kind: "text", text }),
		[]
	)
const int8Literal = (n: bigint): Valued<Int8> =>
	valued(
		{ ty: int8Ty, type: () => ({ kind: "int8" }) },
		() => ({ kind: "integer", integer: n.toString() }),
		[]
	)

const textColumn: FieldType<Text> & Literals<Text, string> = {
	ty: textTy,
	refusals: [],
	type: () => ({ kind: "text", patterns: [], bytes: { kind: "unbounded" } }),
	of: textLiteral
}
const int8Column: FieldType<Int8> & Literals<Int8, bigint> = {
	ty: int8Ty,
	refusals: [],
	type: () => ({ kind: "int8" }),
	of: int8Literal
}

/** A rest's heading (Rule.rest): the text past the prefix. */
export type RestHeading = { readonly rest: typeof textColumn }
/** A split's heading (Rule.split): each piece's place from 0, and the piece. */
export type PiecesHeading = { readonly at: typeof int8Column; readonly piece: typeof textColumn }
/** A split at the last separator's heading (Rule.splitLast): the text before it and the text after it. */
export type SplitLastHeading = {
	readonly before: typeof textColumn
	readonly after: typeof textColumn
}
/** A token split's heading (Rule.tokens): each token's place from 0, and the token. */
export type TokensHeading = { readonly at: typeof int8Column; readonly token: typeof textColumn }
/** A series' heading (Rule.series): each integer. */
export type SeriesHeading = { readonly at: typeof int8Column }

/** A builtin's text argument: a term of text (or of a refinement over it) reading `V`, or a JavaScript string. */
type TextArg<V extends string> = Arg<Text, V>
/** A builtin's integer argument: a term of int8 (or of a refinement over it) reading `V`, or a JavaScript bigint. */
type Int8Arg<V extends string> = Term<Int8, V> | bigint

/** A separator is no empty text (one Unicode scalar value but U+0000, which the builder holds it to). */
type OneSeparator<S extends string> = S extends ""
	? { readonly "a separator of one character": S }
	: unknown

/** A builtin, a source the rule matches: its heading, its arguments' terms, its node. */
export type BuiltinOf<H extends Heading, V extends string> = Source<never, H, V>

/** The set-returning builtins a rule matches as it matches a relation (Rule.rest, .split, .splitLast, .tokens, .series). */
export interface Builtins {
	/** One row, `rest`, the text past the prefix, where the text starts with the prefix; none where it does not. */
	readonly rest: <V extends string = never, W extends string = never>(
		text: TextArg<V>,
		prefix: TextArg<W>
	) => BuiltinOf<RestHeading, V | W>
	/**
	 * The pieces of the text between its separator's occurrences, `at` each one's place from 0: n occurrences give
	 * n + 1 pieces, the empty ones kept, so the empty text is one empty piece.
	 */
	readonly split: <const S extends string, V extends string = never>(
		text: TextArg<V>,
		separator: S & OneSeparator<S>
	) => BuiltinOf<PiecesHeading, V>
	/** One row, the text `before` and `after` its separator's last occurrence, where it holds one; none otherwise. */
	readonly splitLast: <const S extends string, V extends string = never>(
		text: TextArg<V>,
		separator: S & OneSeparator<S>
	) => BuiltinOf<SplitLastHeading, V>
	/** The text's XML-whitespace-collapsed tokens, `at` each one's place from 0; none of a text of whitespace alone. */
	readonly tokens: <V extends string = never>(text: TextArg<V>) => BuiltinOf<TokensHeading, V>
	/** Each integer `at` from `low` to `high`, both included; none where `low` lies above `high`. */
	readonly series: <V extends string = never, W extends string = never>(
		low: Int8Arg<V>,
		high: Int8Arg<W>
	) => BuiltinOf<SeriesHeading, V | W>
}

const textArg = <V extends string>(value: TextArg<V>): Expr<Ty, V> =>
	typeof value === "string" ? textLiteral(value) : value
const int8Arg = <V extends string>(value: Int8Arg<V>): Expr<Ty, V> =>
	typeof value === "bigint" ? int8Literal(value) : value

/** Whether a separator is one Unicode scalar value but U+0000 (the description's Separator). */
const isSeparator = (s: string): boolean => {
	const points = Array.from(s)
	return points.length === 1 && s !== "\u0000"
}

/** A builtin over `args`, of `heading`, its node built from the arguments' lowered terms. */
const builtinOf = <H extends Heading, V extends string>(
	heading: H,
	args: ReadonlyArray<Expr<Ty, V>>,
	refusals: ReadonlyArray<Refusal>,
	node: (l: Lower) => D.BuiltinSource
): BuiltinOf<H, V> => ({
	relations: [],
	heading,
	reads: args,
	origins: [],
	refusals,
	source: node
})

const separatorRefusals = (separator: string): ReadonlyArray<Refusal> =>
	refusedWhen(
		!isSeparator(separator),
		"GZ0102",
		here(),
		`a separator is one Unicode scalar value but U+0000, not ${JSON.stringify(separator)}`
	)

const builtins: Builtins = {
	rest: <V extends string = never, W extends string = never>(
		text: TextArg<V>,
		prefix: TextArg<W>
	) => {
		const t: Expr<Ty, V | W> = textArg(text)
		const p: Expr<Ty, V | W> = textArg(prefix)
		return builtinOf({ rest: textColumn }, [t, p], [], (l) => ({
			kind: "rest",
			text: t.expr(l),
			prefix: p.expr(l)
		}))
	},
	split: (text, separator) => {
		const t = textArg(text)
		return builtinOf(
			{ at: int8Column, piece: textColumn },
			[t],
			separatorRefusals(separator),
			(l) => ({
				kind: "split",
				text: t.expr(l),
				separator
			})
		)
	},
	splitLast: (text, separator) => {
		const t = textArg(text)
		return builtinOf(
			{ before: textColumn, after: textColumn },
			[t],
			separatorRefusals(separator),
			(l) => ({ kind: "splitLast", text: t.expr(l), separator })
		)
	},
	tokens: (text) => {
		const t = textArg(text)
		return builtinOf({ at: int8Column, token: textColumn }, [t], [], (l) => ({
			kind: "tokens",
			text: t.expr(l)
		}))
	},
	series: <V extends string = never, W extends string = never>(
		low: Int8Arg<V>,
		high: Int8Arg<W>
	) => {
		const lo: Expr<Ty, V | W> = int8Arg(low)
		const hi: Expr<Ty, V | W> = int8Arg(high)
		return builtinOf({ at: int8Column }, [lo, hi], [], (l) => ({
			kind: "series",
			low: lo.expr(l),
			high: hi.expr(l)
		}))
	}
}

/**
 * A rule under construction over the layer whose relations `N` names. B: the variable ids its atoms bind; R: the ids
 * everything else reads. Each step returns the same builder, typed by what it added.
 */
export interface Rule<N extends string, B extends string, R extends string> extends Builtins {
	/** Logical variables over sources, by alias: `const { f } = r.vars({ f: Form })`, then `f.test`. */
	readonly vars: <const M extends Readonly<Record<string, Source<N, Heading, string>>>>(
		sources: M & TypedSources<M>
	) => VarsOf<M>
	/** An atom: `source`, its named attributes bound to terms. */
	readonly atom: <S extends Source<N, Heading, string>, const M extends object>(
		source: S & Known<S>,
		bindings: M & BindingMap<HeadingOf<S>, M>
	) => Rule<N, B | BoundIds<M>, R | ReadsOf<S> | ReadIds<M>>
	/** A conjunct of the rule's selection (σ). */
	readonly select: <V extends string>(predicate: Expr<Bool, V>) => Rule<N, B, R | V>
	/**
	 * The count of the tuples of a head's group (γ, PostgreSQL's count(*)): natural (non-negative int8), whatever it
	 * counts. A head holding an aggregate groups the rule's tuples by its other attributes; with none, the rule is one
	 * group.
	 */
	readonly count: () => Aggregate<Prim<"natural">, never>
	/** The sum of a term over a head's group, at PostgreSQL's result type (index.ts SumOf). */
	readonly sum: <T extends Additive, V extends string>(arg: Term<T, V>) => Aggregate<SumOf<T>, V>
	/** The mean of a term over a head's group (PostgreSQL's avg), at its result type (index.ts MeanOf). */
	readonly mean: <T extends Multiplicative, V extends string>(
		arg: Term<T, V>
	) => Aggregate<MeanOf<T>, V>
	/** The least value of a term over a head's group: one of its values, of its type. */
	readonly min: <T extends Extremal | Refined<Extremal>, V extends string>(
		arg: Expr<T, V>
	) => Aggregate<T, V>
	/** The greatest value of a term over a head's group: one of its values, of its type. */
	readonly max: <T extends Extremal | Refined<Extremal>, V extends string>(
		arg: Expr<T, V>
	) => Aggregate<T, V>
	/**
	 * The rule's projection (π): every variable it and the rule read must be bound by an atom, or be the transaction's
	 * clock, which every rule binds (value.ts TransactionClock).
	 */
	readonly project: <const H extends HeadShape>(
		head: H & NonEmptyHead<H> & CheckBound<R | HeadVars<H>, B | TransactionClock>
	) => Projected<TagsOf<H>>
}

/**
 * The terms a rule's body builds beside its atoms: antijoins and semijoins over its variables. Each is a test: a
 * selection states it to keep the rows it holds for, and a program's projected attribute states it as its value, true
 * or false and never absent, read by one probe of an index of `source` for each row of the rule.
 */
export interface Joins<N extends string> {
	/** No tuple of `source` holds the bindings (▷, stratified negation): binds nothing, reads every variable it names. */
	readonly antijoin: <S extends Source<N, Heading, string>, const M extends object>(
		source: S & Known<S>,
		bindings: M & BindingMap<HeadingOf<S>, M>
	) => Expr<Bool, ReadsOf<S> | AllReadIds<M>>
	/** Some tuple of `source` holds the bindings (⋉): binds nothing. */
	readonly semijoin: <S extends Source<N, Heading, string>, const M extends object>(
		source: S & Known<S>,
		bindings: M & BindingMap<HeadingOf<S>, M>
	) => Expr<Bool, ReadsOf<S> | AllReadIds<M>>
}

/**
 * A transition guard's Datalog clause under construction over the layer whose relations `N` names: atoms and
 * selections (no projection, no aggregation). `B` are the variable ids its atoms bind; `R` are the ids it reads;
 * `Has` is whether at least one atom or selection has been stated.
 */
export interface GuardRule<
	N extends string,
	B extends string,
	R extends string,
	Has extends boolean = boolean
>
	extends Builtins, Joins<N> {
	/** Logical variables over sources, by alias: `const { s } = r.vars({ s: Standing })`, then `s.active`. */
	readonly vars: <const M extends Readonly<Record<string, Source<N, Heading, string>>>>(
		sources: M & TypedSources<M>
	) => VarsOf<M>
	/** An atom: `source`, its named attributes bound to terms. */
	readonly atom: <S extends Source<N, Heading, string>, const M extends object>(
		source: S & Known<S>,
		bindings: M & BindingMap<HeadingOf<S>, M>
	) => GuardRule<N, B | BoundIds<M>, R | ReadsOf<S> | ReadIds<M>, true>
	/** A conjunct of the guard's selection (σ). */
	readonly select: <V extends string>(predicate: Expr<Bool, V>) => GuardRule<N, B, R | V, true>
	/** Type witness holding the bound/read variable sets and non-emptiness with exact variance. */
	readonly guardBounds: (bound: B) => ReadonlyArray<readonly [R, Has]>
}

/** A guard's lowered atoms and selection conjuncts at a given starting atom index. */
export interface GuardParts {
	readonly atoms: ReadonlyArray<D.Atom>
	readonly selection: ReadonlyArray<D.Expr>
}

/** A compiled transition guard: its refusals, atom count, and lowering at any starting atom index. */
export interface CompiledGuard extends Refused {
	readonly atomCount: number
	readonly lowering: Lowering<(atomOffset: number) => GuardParts>
}

interface AtomState {
	readonly span: SourceSpan
	readonly source: Source<string, Heading, string>
	readonly bindings: ReadonlyArray<readonly [string, Expr<Ty, string>]>
}

/** A slot's term: itself, or the literal of its column's type its host value is. */
const termOf = (
	spec: FieldType<Ty>,
	value: unknown,
	span: SourceSpan,
	column: string
): Expr<Ty, string> => {
	if (isTerm(value)) {
		return value
	}
	if (hasLiteral(spec)) {
		const made: unknown = spec.of(value)
		if (isTerm(made)) {
			return made
		}
	}
	return expr(
		spec.ty,
		() => ({ kind: "literal", value: { kind: "text", text: "" } }),
		[],
		[],
		[
			{
				code: "GZ0102",
				span,
				message: `column ${column} takes no host literal: write a term of its type`
			}
		]
	)
}

const isVar = (e: Expr<Ty, string> | Aggregate<Ty, string>): e is Var<Ty, string> => "variable" in e

/** A term of a declared type (a constant, a parameter), which a projection of it is. */
const isDeclared = (
	e: Expr<Ty, string> | Aggregate<Ty, string>
): e is Expr<Ty, string> & { readonly type: (l: Lower) => D.Type } =>
	typeof Reflect.get(e, "type") === "function"

/**
 * Whether a caller's value is a source this surface made (a relation, a parameter's rows, a bound query, a sum's arm):
 * its heading, what it reads and its lowering, as opposed to anything an untyped caller passes where a source goes.
 */
const isSource = (v: unknown): v is Source<string, Heading, string> =>
	typeof v === "object" &&
	v !== null &&
	typeof Reflect.get(v, "source") === "function" &&
	typeof Reflect.get(v, "heading") === "object" &&
	Array.isArray(Reflect.get(v, "reads")) &&
	Array.isArray(Reflect.get(v, "origins")) &&
	Array.isArray(Reflect.get(v, "relations")) &&
	Array.isArray(Reflect.get(v, "refusals"))

/** A source given that is none, refused GZ0102 where it was given, naming the site (givenTerm's for a source). */
const strayRefusal = (given: unknown, span: SourceSpan, site: string): Refusal => ({
	code: "GZ0102",
	span,
	message: `${site} is ${given === null ? "null" : typeof given}, no source: write a relation, a relation parameter, a bound query (\`q.bind(...)\`) or a sum's arm`
})

/** The bindings of a record over `heading`, each a term, with the refusals of a name of no column. */
const bindingsOf = (
	heading: Heading,
	record: object,
	span: SourceSpan
): {
	readonly bindings: ReadonlyArray<readonly [string, Expr<Ty, string>]>
	readonly refusals: ReadonlyArray<Refusal>
} => {
	const entries = Object.entries(record)
	const refusals: Array<Refusal> = []
	const bindings = entries.flatMap(
		([column, value]): ReadonlyArray<readonly [string, Expr<Ty, string>]> => {
			const spec = heading[column]
			if (spec === undefined) {
				refusals.push({
					code: "GZ0103",
					span,
					message: `no attribute ${JSON.stringify(column)} to bind`
				})
				return []
			}
			return [[column, termOf(spec, value, span, column)]]
		}
	)
	return { bindings, refusals }
}

/**
 * A head as its caller gave it, each attribute a term or an aggregate, or (a JavaScript caller's raw value, a type, a
 * Decimal) refused GZ0102 at the projection by the writer's one guard (value.ts givenTerm), never read as one.
 */
const headGiven = <H extends HeadShape>(head: H, span: SourceSpan): H =>
	recordAs<H>(
		Object.fromEntries(
			Object.entries(head).map(([attribute, v]): readonly [string, unknown] => [
				attribute,
				isAggregate(v) ? v : givenTerm(v, span, `head attribute ${attribute}`)
			])
		)
	)

/** Whether a head value is an aggregate (its `head` lowering and what it reads). */
const isAggregate = (v: unknown): v is Aggregate<Ty, string> =>
	typeof v === "object" &&
	v !== null &&
	typeof Reflect.get(v, "head") === "function" &&
	Array.isArray(Reflect.get(v, "vars")) &&
	Array.isArray(Reflect.get(v, "refusals"))

/** Shared atom, variable, selection and site-resolution state of a Datalog rule or transition guard. */
const clauseOf = (scope: RuleScope, allowed: ReadonlyArray<object>) => {
	const atoms: Array<AtomState> = []
	const selection: Array<{ readonly span: SourceSpan; readonly predicate: Expr<Bool, string> }> = []
	const refusals: Array<Refusal> = []
	const declared = new Set<string>()
	const sites = new Map<string, { readonly atom: number; readonly attribute: string }>()
	let activeOffset = 0

	const varsOf = <H extends Heading, A extends string>(
		source: Source<string, H, string>,
		alias: A
	): Vars<H, A> => {
		const at = here()
		if (!isSource(source)) {
			appendAll(refusals, [strayRefusal(source, at, `the source of variables ${alias}`)])
			return recordAs<Vars<H, A>>({})
		}
		appendAll(refusals, [
			...source.refusals,
			...refusedWhen(
				declared.has(alias),
				"GZ0104",
				at,
				`variables ${JSON.stringify(alias)} are declared twice`
			)
		])
		declared.add(alias)
		const made = Object.fromEntries(
			Object.entries(source.heading).map(([column, type]) => {
				const id = `${alias}.${column}`
				const variable: VarRef<string> = { id, scope }
				const v: Var<Ty, string> = {
					ty: type.ty,
					type,
					variable,
					vars: [variable],
					origins: [],
					fields: [],
					refusals: [],
					expr: () => {
						const site = sites.get(id)
						return site === undefined
							? { kind: "outer", attribute: id }
							: { kind: "attribute", atom: site.atom + activeOffset, attribute: site.attribute }
					}
				}
				return [column, v]
			})
		)
		return recordAs(made)
	}

	const addAtom = (
		source: Source<string, Heading, string>,
		bindings: object,
		at: SourceSpan
	): void => {
		if (!isSource(source)) {
			appendAll(refusals, [strayRefusal(source, at, "an atom's source")])
			return
		}
		const b = bindingsOf(source.heading, bindings, at)
		appendAll(refusals, [...source.refusals, ...b.refusals])
		atoms.push({ span: at, source, bindings: b.bindings })
	}

	const addSelect = (predicate: Expr<Bool, string>, at: SourceSpan): void => {
		selection.push({ span: at, predicate })
	}

	const resolve = (
		at: SourceSpan,
		extraReads: ReadonlyArray<Expr<Ty, string> | Aggregate<Ty, string>>,
		what: string
	) => {
		const equalities: Array<{
			readonly span: SourceSpan
			readonly atom: number
			readonly attribute: string
			readonly value: Expr<Ty, string>
		}> = []
		const kept: Array<ReadonlyArray<readonly [string, Expr<Ty, string>]>> = atoms.map((a, i) =>
			a.bindings.filter(([attribute, t]) => {
				if (isVar(t) && t.variable.scope === scope && !sites.has(t.variable.id)) {
					sites.set(t.variable.id, { atom: i, attribute })
					return false
				}
				return true
			})
		)
		const bindingsAt = kept.map((bs, i) =>
			bs.filter(([attribute, t]) => {
				const later = t.vars.some((v) => (sites.get(v.id)?.atom ?? -1) >= i)
				if (later) {
					equalities.push({ span: atoms[i]?.span ?? at, atom: i, attribute, value: t })
				}
				return !later
			})
		)
		const reads: ReadonlyArray<Expr<Ty, string> | Aggregate<Ty, string>> = [
			...atoms.flatMap((a) => [...a.bindings.map(([, t]) => t), ...a.source.reads]),
			...selection.map((s) => s.predicate),
			...extraReads
		]
		appendAll(refusals, [
			...reads.flatMap((r) => r.refusals),
			...foreignOrigins([...reads, ...atoms.map((a) => a.source)], allowed, at, what),
			...reads.flatMap((r) =>
				r.fields.map((f) => ({
					code: "GZ0103",
					span: at,
					message: `${what} reads ${f.attribute} of a relation's row: bind it to a variable by an atom`
				}))
			),
			...reads.flatMap((r) =>
				r.vars.flatMap((v) =>
					v.scope !== scope
						? [{ code: "GZ0110", span: at, message: `variable ${v.id} is another rule's` }]
						: sites.has(v.id)
							? []
							: [
									{
										code: "GZ0110",
										span: at,
										message: `unbound variable ${v.id}: no atom of the rule binds it`
									}
								]
				)
			)
		])
		const withOffset = <T>(offset: number, run: () => T): T => {
			activeOffset = offset
			const result = run()
			activeOffset = 0
			return result
		}
		const buildParts = (l: Lower, atomOffset: number): GuardParts => ({
			atoms: atoms.map((a, i) =>
				l.spanned(
					{
						source: a.source.source(l),
						bindings: (bindingsAt[i] ?? []).map(([attribute, t]) => ({
							attribute,
							value: t.expr(l)
						}))
					},
					a.span
				)
			),
			selection: [
				...equalities.map((e) =>
					l.spanned(
						{
							kind: "compare" as const,
							op: "eq" as const,
							left: {
								kind: "attribute" as const,
								atom: e.atom + atomOffset,
								attribute: e.attribute
							},
							right: e.value.expr(l)
						},
						e.span
					)
				),
				...selection.map((s) => l.spanned(s.predicate.expr(l), s.span))
			]
		})
		return { withOffset, buildParts }
	}

	return { atoms, selection, refusals, varsOf, addAtom, addSelect, resolve }
}

/** A rule's body as the builder collects it, then checked and lowered once (`project`). */
export const ruleOf = <N extends string>(
	scope: RuleScope,
	span: SourceSpan,
	/** The origins its reads may name: its program's parameters and the parents it is nested in. */
	allowed: ReadonlyArray<object>
): { readonly rule: Rule<N, never, never>; readonly joins: Joins<N> } => {
	const clause = clauseOf(scope, allowed)
	const rule: Rule<N, never, never> = builder()

	function builder<B extends string, R extends string>(): Rule<N, B, R> {
		return {
			...builtins,
			vars: (sources) =>
				recordAs(
					Object.fromEntries(Object.entries(sources).map(([a, s]) => [a, clause.varsOf(s, a)]))
				),
			atom: (source, bindings) => {
				clause.addAtom(source, bindings, here())
				return builder()
			},
			select: (predicate) => {
				clause.addSelect(predicate, here())
				return builder()
			},
			count: () =>
				aggregateAs(
					aggregateOf(["prim", "natural"], [], "valued", () => ({ kind: "countNatural" }))
				),
			sum: (arg) => aggregateAs(applied("sum", sumTy(baseOf(arg.ty)), arg)),
			mean: (arg) => aggregateAs(applied("mean", meanTy(baseOf(arg.ty)), arg)),
			min: (arg) => aggregateAs(applied("min", arg.ty, arg)),
			max: (arg) => aggregateAs(applied("max", arg.ty, arg)),
			project: (head) => projectOf(head)
		}
	}

	const projectOf = <H extends HeadShape>(given: H): Projected<TagsOf<H>> => {
		const at = here()
		const head = headGiven(given, at)
		const resolved = clause.resolve(at, Object.values(head), "a rule")
		const entries = nonEmptyOf(Object.entries(head))
		appendAll(
			clause.refusals,
			refusedWhen(
				entries.kind === "empty",
				"GZ0101",
				at,
				"a rule's projection needs at least one attribute"
			)
		)
		const tags = Object.fromEntries(Object.entries(head).map(([k, v]) => [k, v.ty]))
		const ruleAt: Lowering<(atomOffset: number) => D.Rule> =
			entries.kind === "empty" || clause.refusals.length > 0
				? { kind: "refused" }
				: loweringAt(entries.items)
		return {
			tags: recordAs(tags),
			head,
			span,
			refusals: clause.refusals,
			rule:
				ruleAt.kind === "lowers"
					? { kind: "lowers", lower: (l) => ruleAt.lower(l)(0) }
					: { kind: "refused" },
			ruleAt
		}
		function loweringAt(
			items: D.NonEmpty<readonly [string, HeadValue]>
		): Lowering<(atomOffset: number) => D.Rule> {
			return {
				kind: "lowers",
				lower: (l) => (atomOffset) =>
					resolved.withOffset(atomOffset, () => {
						const parts = resolved.buildParts(l, atomOffset)
						const [first, ...rest] = items
						const projected = ([name, v]: readonly [string, HeadValue]): D.Projected => ({
							name,
							head: "head" in v ? v.head(l) : { kind: "term", value: v.expr(l) }
						})
						return l.spanned(
							{
								atoms: parts.atoms,
								selection: parts.selection,
								projection: [projected(first), ...rest.map(projected)]
							},
							span
						)
					})
			}
		}
	}

	return { rule, joins: joinsOf<N>() }
}

/** A transition guard's clause as the builder collects it, then validated and lowered at any atom offset. */
export const guardOf = <N extends string>(
	scope: RuleScope,
	allowed: ReadonlyArray<object>
): {
	readonly guard: GuardRule<N, never, never, false>
	readonly finish: (returned: unknown, at: SourceSpan) => CompiledGuard
} => {
	const clause = clauseOf(scope, allowed)
	const joins = joinsOf<N>()
	const owned = new WeakSet<object>()
	const guard: GuardRule<N, never, never, false> = builder()

	function builder<B extends string, R extends string, Has extends boolean>(): GuardRule<
		N,
		B,
		R,
		Has
	> {
		const made: GuardRule<N, B, R, Has> = {
			...builtins,
			...joins,
			vars: (sources) =>
				recordAs(
					Object.fromEntries(Object.entries(sources).map(([a, s]) => [a, clause.varsOf(s, a)]))
				),
			atom: (source, bindings) => {
				clause.addAtom(source, bindings, here())
				return builder()
			},
			select: (predicate) => {
				clause.addSelect(predicate, here())
				return builder()
			},
			guardBounds: () => []
		}
		owned.add(made)
		return made
	}

	const finish = (returned: unknown, at: SourceSpan): CompiledGuard => {
		if (typeof returned !== "object" || returned === null || !owned.has(returned)) {
			appendAll(clause.refusals, [
				{
					code: "GZ0102",
					span: at,
					message: `a guard's body returns ${givenKind(returned)}, no guard: return r.atom(...) or r.select(...)`
				}
			])
			return { atomCount: 0, refusals: clause.refusals, lowering: { kind: "refused" } }
		}
		const resolved = clause.resolve(at, [], "a guard")
		appendAll(
			clause.refusals,
			refusedWhen(
				clause.atoms.length === 0 && clause.selection.length === 0,
				"GZ0101",
				at,
				"a guard needs at least one atom or selection"
			)
		)
		return {
			atomCount: clause.atoms.length,
			refusals: clause.refusals,
			lowering:
				clause.refusals.length > 0
					? { kind: "refused" }
					: {
							kind: "lowers",
							lower: (l) => (atomOffset) =>
								resolved.withOffset(atomOffset, () => resolved.buildParts(l, atomOffset))
						}
		}
	}

	return { guard, finish }
}

const joined = (
	kind: "antijoin" | "semijoin",
	source: Source<string, Heading, string>,
	record: object
): Expr<Bool, string> => {
	const at = here()
	const b = bindingsOf(source.heading, record, at)
	const terms = b.bindings.map(([, t]) => t)
	return expr(
		["prim", "bool"],
		(l) =>
			l.spanned(
				{
					kind,
					source: source.source(l),
					bindings: b.bindings.map(([attribute, t]) => ({ attribute, value: t.expr(l) }))
				},
				at
			),
		[...terms, ...source.reads],
		[source],
		b.refusals
	)
}

/**
 * Antijoins and semijoins over the layer whose relations `N` names: a rule's (whose variables they read), and a guard's
 * or a policy's beside its row (whose fields they read).
 */
export const joinsOf = <N extends string>(): Joins<N> => ({
	antijoin: (source, bindings) => readingAs(joined("antijoin", source, bindings)),
	semijoin: (source, bindings) => readingAs(joined("semijoin", source, bindings))
})
