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

/**
 * A type tag: a primitive, a named type by its declared name (a refinement, a sum, one value of an enumeration or a
 * set of its values), a range, or `free` for a term only the engine types. A named type's tag holds the literal its
 * declaration was given, so two refinements of text are two types, and no layer: a type is placed in the layer its
 * readers reach it from (desc-of.ts).
 */
export type Ty =
	| readonly ["prim", string]
	| readonly ["refinement", string]
	| readonly ["sum", string]
	| readonly ["enum", string]
	| readonly ["set", string]
	| readonly ["range", Ty]
	| Free

export type Free = readonly ["free"]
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

export const isBaseField = (spec: FieldType<Ty>): spec is BaseField<Ty> => "writing" in spec

export const writingOf = (spec: FieldType<Ty>, l: Lower): D.Writing =>
	isBaseField(spec) ? spec.writing(l) : { kind: "caller" }

/**
 * The scope a logical variable belongs to: the rule that declared it (rule.ts). Compared by identity, so a variable
 * of another rule is never taken for one of this rule's.
 */
export interface RuleScope {
	readonly kind: "rule"
	readonly span: SourceSpan
}

export const ruleScope = (span: SourceSpan): RuleScope => ({ kind: "rule", span })

/** A logical variable's identity: its id, `alias.column`, and the rule that declared it. */
export interface VarRef<V extends string> {
	readonly id: V
	readonly scope: RuleScope
}

/**
 * An expression of type tag `T` reading the logical variables `V` (never: none). `vars` is the runtime list of what
 * it reads, so `V` is no phantom structural typing could drop, and `outers` the nested relations whose parent
 * attributes it reads.
 */
export interface Expr<T extends Ty, V extends string> extends Refused {
	readonly ty: T
	readonly vars: ReadonlyArray<VarRef<V>>
	readonly outers: ReadonlyArray<object>
	readonly expr: (l: Lower) => D.Expr
}

const freeTy: Free = ["free"]

/**
 * An expression of tag `ty` over the expressions `operands` (whose variables, parent reads and refusals it holds),
 * holding also the refusals of `others` and its `own`.
 */
export const expr = <T extends Ty, V extends string>(
	ty: T,
	build: (l: Lower) => D.Expr,
	operands: ReadonlyArray<Expr<Ty, V>>,
	others: ReadonlyArray<Refused>,
	own: ReadonlyArray<Refusal>
): Expr<T, V> => ({
	ty,
	expr: build,
	vars: operands.flatMap((o) => o.vars),
	outers: operands.flatMap((o) => o.outers),
	refusals: [...operands.flatMap((p) => p.refusals), ...others.flatMap((p) => p.refusals), ...own]
})

/** An expression only the engine types. */
export const freeExpr = <V extends string>(
	build: (l: Lower) => D.Expr,
	operands: ReadonlyArray<Expr<Ty, V>>,
	own: ReadonlyArray<Refusal>
): Expr<Free, V> => expr(freeTy, build, operands, [], own)

/** A leaf expression of tag `ty`, reading no variable. */
export const leaf = <T extends Ty>(ty: T, node: D.Expr): Expr<T, never> =>
	expr(ty, () => node, [], [], [])

/** A leaf the engine types. */
export const freeLeaf = (node: D.Expr): Expr<Free, never> => leaf(freeTy, node)

/**
 * An attribute of a relation's row: an expression of its type reading no variable, which also names the attribute, so
 * the same handle is a term in a predicate (`g.eq(row.kind, Kind.element)`) and an attribute in a key, a side or a
 * policy (`(r) => [r.test]`).
 */
export interface Field<T extends Ty, K extends string> extends Expr<T, never> {
	readonly attribute: K
}

/** A row of heading H: each attribute its field, reading no variable. */
export type Row<H extends Heading> = { readonly [K in keyof H & string]: Field<H[K]["ty"], K> }

/** A row of `heading` whose attributes are the leaves `leafOf` makes, each of its attribute's tag. */
export const rowOfHeading = <H extends Heading>(
	heading: H,
	leafOf: (attribute: string) => D.Expr
): Row<H> =>
	rowOf(
		heading,
		Object.fromEntries(
			Object.entries(heading).map(([a, t]): readonly [string, Field<Ty, string>] => [
				a,
				{ ...leaf(t.ty, leafOf(a)), attribute: a }
			])
		)
	)

/** A value: an expression and its Value, where a value is needed (tuples of a constant relation, `in` lists). */
export interface Valued<T extends Ty> extends Expr<T, never> {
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
	vars: [],
	outers: [],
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
	| { readonly kind: "watch"; readonly node: D.Watch }
	| { readonly kind: "psqlLogin"; readonly node: D.PsqlLogin }

/**
 * A declaration's kind: a kind of the emit map, or a constraint, a policy, a watch or a psql login, which no module
 * exports by name.
 */
export type DeclKindOf = D.DeclKind | "constraint" | "policy" | "watch" | "psqlLogin"

/** What a member reads by a rule: nothing, or a layer. */
export type MemberReads =
	| { readonly kind: "nothing" }
	| { readonly kind: "layer"; readonly layer: SchemaInfo }

/**
 * Where a declaration's node goes in the description:
 * - `member`: a relation, constraint, lock group, function or claims record, in the layer whose list holds it (a
 *   member two layers list is GZ0104; one no layer lists but a reader reaches is GZ0105). A derived relation or a
 *   denial constraint also reads a layer (`reads`), which must lie strictly below the layer that lists it;
 * - `type`: a refinement, enumeration or sum, in the lowest layer whose declarations reach it (one two unrelated
 *   layers reach is refused, naming both);
 * - `reads`: a query, update program or access declaration, in the layer it names as its argument;
 * - `layer`: a schema layer itself.
 */
export type Placement =
	| { readonly kind: "member"; readonly reads: MemberReads }
	| { readonly kind: "type" }
	| { readonly kind: "reads"; readonly layer: SchemaInfo }
	| { readonly kind: "layer"; readonly info: SchemaInfo }

/**
 * What every declaration value holds under `decl`: its kind, its placement, its name (the literal its constructor was
 * given), where it was built, its refusals, and how it lowers.
 */
export interface DeclInfo extends Refused {
	readonly kind: DeclKindOf
	readonly placement: Placement
	readonly name: string
	readonly span: SourceSpan
	readonly lowering: Lowering<Lowered>
}

export interface Decl {
	readonly decl: DeclInfo
}

/** A declaration a layer lists: its placement is `member`. */
export interface Member extends Decl {
	readonly member: true
}

/** A schema layer: its name, the layers below it, and where it was declared. */
export interface SchemaInfo {
	readonly name: string
	readonly bases: ReadonlyArray<SchemaInfo>
	readonly span: SourceSpan
	/** Its members: its relations, then its statements, as listed. */
	readonly members: ReadonlyArray<Member>
}

/** A declaration, lowering only where it holds no refusal. */
export const declInfo = (
	kind: DeclKindOf,
	placement: Placement,
	name: string,
	span: SourceSpan,
	refusals: ReadonlyArray<Refusal>,
	lowering: Lowering<Lowered>
): DeclInfo => ({
	kind,
	placement,
	name,
	span,
	refusals,
	lowering: refusals.length > 0 ? { kind: "refused" } : lowering
})

export const lowers = (lower: (l: Lower) => Lowered): Lowering<Lowered> => ({
	kind: "lowers",
	lower
})

export const refusedLowering: Lowering<Lowered> = { kind: "refused" }

export const memberPlacement: Placement = { kind: "member", reads: { kind: "nothing" } }
export const memberReading = (layer: SchemaInfo): Placement => ({
	kind: "member",
	reads: { kind: "layer", layer }
})
export const typePlacement: Placement = { kind: "type" }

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
