/**
 * The TypeScript API's values: field types, expressions, and the declaration record every constructor returns. Plain
 * values with shallow types (no conditional types, no inference over headings): a field type and an expression carry
 * their type tag `ty` (a tuple naming a primitive, or a schema-qualified refinement, sum or enumerated type), so `g.eq`
 * refuses comparing two refinement types in tsc, and nothing deeper is computed by the type checker.
 *
 * Nothing here throws at an author's mistake: a malformed value is built anyway, holding its refusals (each a code,
 * the span of the call that made the mistake, and a message), and every value made of other values holds theirs too,
 * so `descOf` reports every refusal of a schema module at once, each on its line. A declaration that holds a refusal
 * has no lowering (Lowering `refused`), so lowering never meets a malformed value and is total.
 */

import { rowOf } from "#schema/claim.ts"
import type * as D from "#schema/desc.ts"
import { callSpan, type SourceSpan } from "#schema/span.ts"

/** An author's mistake, at the call that made it. */
export interface Refusal {
	readonly code: string
	readonly span: SourceSpan
	readonly message: string
}

/** A type tag: a primitive, a schema-qualified named type, a range, or `free` for a term only the engine types. */
export type Ty =
	| readonly ["prim", string]
	| readonly ["refinement", string, string]
	| readonly ["sum", string, string]
	| readonly ["enum", string, string]
	| readonly ["set", string, string]
	| readonly ["range", Ty]
	| Pattern
	| Free

export type Free = readonly ["free"]
/** A pattern a caller gives, a column of a relation parameter alone. */
export type Pattern = readonly ["pattern"]
export type Bool = readonly ["prim", "bool"]

/** Lowers a value to its node of the semantic description, resolving what it names (desc-of.ts). */
export interface Lower {
	/** The name of a declaration this node refers to; a declaration no module exports is refused (GZ0105). */
	readonly ref: (decl: Decl) => string
	/** Notes where `node` was built, returning the node to put in the description (a fresh object, so each occurrence has its own). */
	readonly spanned: <N extends object>(node: N, span: SourceSpan) => N
}

/** Whatever holds refusals. */
export interface Refused {
	readonly refusals: ReadonlyArray<Refusal>
}

/** A field's type, as a declaration states it, with its tag. */
export interface FieldType<T extends Ty> extends Refused {
	readonly ty: T
	readonly type: (l: Lower) => D.Type
}

/** A base attribute's type and how it is written: an attribute its caller writes is its FieldType alone. */
export interface BaseField<T extends Ty> extends FieldType<T> {
	readonly writing: (l: Lower) => D.Writing
}

export type Heading = Readonly<Record<string, FieldType<Ty>>>

/** A relation parameter's column of caller-given patterns: no type a stored relation holds. */
export interface PatternColumn extends Refused {
	readonly ty: Pattern
	readonly column: "pattern"
	readonly flags: ReadonlyArray<D.CallerPatternFlag>
}

export const isPatternColumn = (c: FieldType<Ty> | PatternColumn): c is PatternColumn =>
	"column" in c

/** A relation parameter's heading: its columns' value types, or patterns. */
export type ParamHeading = Readonly<Record<string, FieldType<Ty> | PatternColumn>>

/** A relation parameter's columns as the description states them, or `empty`, with their refusals. */
export const paramColumnsOf = (
	heading: ParamHeading,
	span: SourceSpan,
	what: string
): {
	readonly columns:
		| { readonly kind: "nonEmpty"; readonly lower: (l: Lower) => D.NonEmpty<D.ParamColumn> }
		| { readonly kind: "empty" }
	readonly refusals: ReadonlyArray<Refusal>
} => {
	const column = (
		[name, c]: readonly [string, FieldType<Ty> | PatternColumn],
		l: Lower
	): D.ParamColumn =>
		isPatternColumn(c)
			? { name, column: { kind: "pattern", flags: c.flags } }
			: { name, column: { kind: "value", type: c.type(l) } }
	const entries = nonEmptyOf(Object.entries(heading))
	return {
		columns:
			entries.kind === "nonEmpty"
				? {
						kind: "nonEmpty",
						lower: (l) => {
							const [first, ...rest] = entries.items
							return [column(first, l), ...rest.map((e) => column(e, l))]
						}
					}
				: { kind: "empty" },
		refusals: [
			...Object.values(heading).flatMap((c) => c.refusals),
			...refusedWhen(entries.kind === "empty", "GZ0101", span, `${what} needs at least one column`)
		]
	}
}

export const isBaseField = (spec: FieldType<Ty>): spec is BaseField<Ty> => "writing" in spec

export const writingOf = (spec: FieldType<Ty>, l: Lower): D.Writing =>
	isBaseField(spec) ? spec.writing(l) : { kind: "caller" }

/** An expression of type tag `T`. */
export interface Expr<T extends Ty> extends Refused {
	readonly ty: T
	readonly expr: (l: Lower) => D.Expr
}

const freeTy: Free = ["free"]

/** An expression of tag `ty` built of `parts`, holding their refusals and `own`. */
export const expr = <T extends Ty>(
	ty: T,
	build: (l: Lower) => D.Expr,
	parts: ReadonlyArray<Refused>,
	own: ReadonlyArray<Refusal>
): Expr<T> => ({ ty, expr: build, refusals: [...parts.flatMap((p) => p.refusals), ...own] })

/** An expression only the engine types. */
export const freeExpr = (
	build: (l: Lower) => D.Expr,
	parts: ReadonlyArray<Refused>,
	own: ReadonlyArray<Refusal>
): Expr<Free> => expr(freeTy, build, parts, own)

/** A leaf expression of tag `ty`. */
export const leaf = <T extends Ty>(ty: T, node: D.Expr): Expr<T> => expr(ty, () => node, [], [])

/** A leaf the engine types. */
export const freeLeaf = (node: D.Expr): Expr<Free> => leaf(freeTy, node)

/** A row of heading H: each attribute an expression of its type. */
export type Row<H extends ParamHeading> = { readonly [K in keyof H]: Expr<H[K]["ty"]> }

/** A row of `heading` whose attributes are the leaves `leafOf` makes, each of its attribute's tag. */
export const rowOfHeading = <H extends ParamHeading>(
	heading: H,
	leafOf: (attribute: string) => D.Expr
): Row<H> =>
	rowOf(
		heading,
		Object.fromEntries(Object.entries(heading).map(([a, t]) => [a, leaf(t.ty, leafOf(a))]))
	)

/** A value: an expression and its Value, where a value is needed (tuples of a constant relation, `in` lists). */
export interface Valued<T extends Ty> extends Expr<T> {
	readonly value: (l: Lower) => D.Value
}

/** A literal the engine types by its context. */
export type Literal = Valued<Free>

/** A value of tag `ty`. */
export const valued = <T extends Ty>(
	ty: T,
	value: (l: Lower) => D.Value,
	refusals: ReadonlyArray<Refusal>
): Valued<T> => ({
	ty,
	value,
	expr: (l) => ({ kind: "literal", value: value(l) }),
	refusals
})

export const literal = (value: (l: Lower) => D.Value, refusals: ReadonlyArray<Refusal>): Literal =>
	valued(freeTy, value, refusals)

/**
 * A type's literals: `of(value)` is the literal of `value`, whose TypeScript type `V` is the type's literal type (a
 * pattern's text type, arkregex's inference of it, for a text matching a pattern), so tsc refuses a literal outside it.
 */
export interface Literals<V> {
	readonly of: (value: V) => Literal
}

/** How a declaration lowers: to its node, or not at all, where it holds a refusal. */
export type Lowering<N> =
	| { readonly kind: "lowers"; readonly lower: (l: Lower) => N }
	| { readonly kind: "refused" }

/** A declaration's lowered node, by the member of its schema layer it joins. */
export type Lowered =
	| { readonly kind: "refinement"; readonly node: D.Refinement }
	| { readonly kind: "enumeration"; readonly node: D.Enumeration }
	| { readonly kind: "sum"; readonly node: D.SumType }
	| { readonly kind: "relation"; readonly node: D.Relation }
	| { readonly kind: "constraint"; readonly node: D.Constraint }
	| { readonly kind: "lockGroup"; readonly node: D.LockGroup }
	| { readonly kind: "function"; readonly node: D.Fn }
	| { readonly kind: "claims"; readonly node: D.Claims }
	| { readonly kind: "policy"; readonly node: D.Policy }
	| { readonly kind: "query"; readonly node: D.Query }
	| { readonly kind: "updateProgram"; readonly node: D.UpdateProgram }
	| { readonly kind: "principal"; readonly node: D.Principal }
	| { readonly kind: "loginRole"; readonly node: D.LoginRole }
	| { readonly kind: "endpoint"; readonly node: D.Endpoint }
	| { readonly kind: "flow"; readonly node: D.Flow }
	| { readonly kind: "export"; readonly node: D.OwnerExport }
	| { readonly kind: "import"; readonly node: D.OwnerImport }
	| { readonly kind: "gate"; readonly node: D.Gate }

/** A declaration's kind: a kind of the emit map, or a constraint or a policy, which no module exports by name. */
export type DeclKindOf = D.DeclKind | "constraint" | "policy" | "export" | "import" | "gate"

/**
 * What every declaration value holds under `decl`: its kind, its schema layer, its name, where it was built, its
 * refusals, and how it lowers.
 */
export interface DeclInfo extends Refused {
	readonly kind: DeclKindOf
	readonly schema: SchemaInfo
	readonly name: string
	readonly span: SourceSpan
	readonly lowering: Lowering<Lowered>
}

export interface Decl {
	readonly decl: DeclInfo
}

export interface SchemaInfo {
	readonly name: string
	readonly bases: ReadonlyArray<SchemaInfo>
	readonly span: SourceSpan
}

export const isDecl = (v: unknown): v is Decl =>
	typeof v === "object" &&
	v !== null &&
	"decl" in v &&
	typeof v.decl === "object" &&
	v.decl !== null

/** The span of the API call running now (span.ts). */
export const here = (): SourceSpan => callSpan()

/** The refusal `code` at `span` when `fails`, none otherwise. */
export const refusedWhen = (
	fails: boolean,
	code: string,
	span: SourceSpan,
	message: string
): ReadonlyArray<Refusal> => (fails ? [{ code, span, message }] : [])

/** `items` as a NonEmpty array, or `empty`. */
export const nonEmptyOf = <T>(
	items: ReadonlyArray<T>
): { readonly kind: "nonEmpty"; readonly items: D.NonEmpty<T> } | { readonly kind: "empty" } => {
	const [first, ...rest] = items
	return first === undefined ? { kind: "empty" } : { kind: "nonEmpty", items: [first, ...rest] }
}

/** A heading's attributes, in its declared order. */
export type HeadingOf = D.NonEmpty<readonly [string, FieldType<Ty>]>

/** A heading's attributes, or `empty`, with its refusals: its field types', and its own when it has no attribute. */
export const headingOf = (
	heading: Heading,
	span: SourceSpan,
	what: string
): {
	readonly entries:
		| { readonly kind: "nonEmpty"; readonly items: HeadingOf }
		| { readonly kind: "empty" }
	readonly refusals: ReadonlyArray<Refusal>
} => {
	const entries = nonEmptyOf(Object.entries(heading))
	return {
		entries,
		refusals: [
			...Object.values(heading).flatMap((t) => t.refusals),
			...refusedWhen(
				entries.kind === "empty",
				"GZ0101",
				span,
				`${what} needs at least one attribute`
			)
		]
	}
}

export const attributesOf = (entries: HeadingOf, l: Lower): D.NonEmpty<D.Attribute> => {
	const [[name, t], ...rest] = entries
	return [{ name, type: t.type(l) }, ...rest.map(([n, f]) => ({ name: n, type: f.type(l) }))]
}

/** Appends every item of `items` to `into`, one at a time (a spread would put them all on the call stack). */
export const appendAll = <A>(into: Array<A>, items: ReadonlyArray<A>): void => {
	for (const item of items) {
		into.push(item)
	}
}

/** `x`'s lowering followed by `f`, or refused where `x` is. */
export const thenLower = <A, B>(x: Lowering<A>, f: (l: Lower, a: A) => B): Lowering<B> => {
	if (x.kind === "refused") {
		return { kind: "refused" }
	}
	const lower = x.lower
	return { kind: "lowers", lower: (l) => f(l, lower(l)) }
}
