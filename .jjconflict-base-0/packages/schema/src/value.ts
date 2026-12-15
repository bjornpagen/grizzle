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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { rowOf } from "#schema/claim.ts"
=======
import { recordAs, rowOf } from "#schema/claim.ts"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import { recordAs, rowOf } from "#schema/claim.ts"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { recordAs, rowOf } from "#schema/claim.ts"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { recordAs, rowOf } from "#schema/claim.ts"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import type * as D from "#schema/desc.ts"
import { callSpan, type SourceSpan } from "#schema/span.ts"

/** An author's mistake, at the call that made it. */
export interface Refusal {
	readonly code: string
	readonly span: SourceSpan
	readonly message: string
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** A type tag: a primitive, a schema-qualified named type, a range, or `free` for a term only the engine types. */
export type Ty =
	| readonly ["prim", string]
	| readonly ["refinement", string, string]
	| readonly ["sum", string, string]
	| readonly ["enum", string, string]
	| readonly ["set", string, string]
	| readonly ["range", Ty]
	| Free

export type Free = readonly ["free"]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** Whether an enumeration's values are ordered as listed (`g.enumeration`) or not (`g.unorderedEnumeration`). */
export type Order = "ordered" | "unordered"

/**
 * A type tag: a primitive, a named type by its declared name (a refinement and its base's tag, a sum and its tags
 * enumeration's tag, one value of an enumeration and its order, or a set of its values), a range, a vector of its dimension count, or `free` for a term
 * only the engine types. A named type's tag holds the literal its declaration was given, so two refinements of text
 * are two types, and no layer: a type belongs to the layer its readers reach it from (desc-of.ts). A refinement's
 * tag holds its base's, so a catalogue function applies to it at its base (the engine's FnAtBase).
 */
export type Ty =
	| readonly ["prim", string]
	| readonly ["refinement", string, Ty]
	| readonly ["sum", string, readonly ["enum", string, Order]]
	| readonly ["enum", string, Order]
	| readonly ["set", string]
	| readonly ["range", Ty]
	| readonly ["vector", number]
	| PatternTy
	| Free

export type Free = readonly ["free"]

/** A caller pattern's tag (`g.pattern`): matched by `g.matches`, never stored, compared or projected. */
export type PatternTy = readonly ["pattern"]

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
export type Bool = readonly ["prim", "bool"]

/** Lowers a value to its node of the semantic description, resolving what it names (desc-of.ts). */
export interface Lower {
	/** The name of a declaration this node refers to; a declaration no module exports is refused (GZ0105). */
	readonly ref: (decl: Decl) => string
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	/** Notes where `node` was built, returning the node to put in the description (a fresh object, so each occurrence has its own). */
	readonly spanned: <N extends object>(node: N, span: SourceSpan) => N
}

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	/**
	 * A declaration of another installation: the name of the one installation's root that reaches the layer holding
	 * `decl`, and that layer's name. A `decl` no layer lists or no module exports, or whose layer no root or two roots
	 * reach, is refused (GZ0105).
	 */
	readonly foreign: (decl: Decl) => Foreign
	/**
	 * The recipients of `publication`: each principal every `g.grant` of it the schema modules export names, once, with
	 * its installation's root (a grant is the publisher's authorization, declared apart from the publication's
	 * identity). A publication no grant names, or a principal whose installation `foreign` refuses, is refused (GZ0105).
	 */
	readonly recipients: (publication: Decl) => D.NonEmpty<D.Recipient>
	/**
	 * Notes where `node` was built, returning the node to put in the description; a node already noted keeps its own
	 * span (a semijoin a selection holds is located at its own call, not at the selection's).
	 */
	readonly spanned: <N extends object>(node: N, span: SourceSpan) => N
	/**
	 * What a relation parameter named `name` reads where this node is lowered: the program's parameter, or the let a
	 * transition's `bind` bound it to (program.ts), so a part's relation parameter lowers to the let its program binds.
	 */
	readonly rows: (name: string) => Rows
	/** A let's name, `base__n`, no other let's of the description and no declared name (none holds `__`). */
	readonly fresh: (base: string) => string
}

/** A declaration of another installation, by that installation's root and the layer holding it. */
export interface Foreign {
	readonly root: string
	readonly layer: string
}

/** What a relation parameter reads: the update program's parameter, or a let of it. */
export type Rows =
	| { readonly kind: "param"; readonly name: string }
	| { readonly kind: "let"; readonly name: string }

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
/** Whatever holds refusals. */
export interface Refused {
	readonly refusals: ReadonlyArray<Refusal>
}

/** A field's type, as a declaration states it, with its tag. */
export interface FieldType<T extends Ty> extends Refused {
	readonly ty: T
	readonly type: (l: Lower) => D.Type
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** A base attribute's type and how it is written: an attribute its caller writes is its FieldType alone. */
export interface BaseField<T extends Ty> extends FieldType<T> {
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** How a base attribute is written other than by its caller: a database stamp, a computed attribute, a position, an
 * accumulator of a sequence or fold. */
export type WriteKind = "transactionTime" | "stamp" | "computed" | "position" | "accumulated"

/** A base attribute's type and how it is written: an attribute its caller writes is its FieldType alone. */
export interface BaseField<T extends Ty, W extends WriteKind> extends FieldType<T> {
	readonly writeKind: W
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
	readonly writing: (l: Lower) => D.Writing
}

export type Heading = Readonly<Record<string, FieldType<Ty>>>

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export const isBaseField = (spec: FieldType<Ty>): spec is BaseField<Ty> => "writing" in spec
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** A heading a relation stores: no attribute of a caller pattern (`g.pattern`), which is never stored. */
export type StoredHeading = Readonly<Record<string, FieldType<Exclude<Ty, PatternTy>>>>

export const isBaseField = (spec: FieldType<Ty>): spec is BaseField<Ty, WriteKind> =>
	"writing" in spec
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

export const writingOf = (spec: FieldType<Ty>, l: Lower): D.Writing =>
	isBaseField(spec) ? spec.writing(l) : { kind: "caller" }

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
export type Row<H extends Heading> = { readonly [K in keyof H]: Expr<H[K]["ty"]> }
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
 * it reads, so `V` is no phantom structural typing could drop; `origins` the scopes of what it reads beyond its row
 * and variables (a program's parameters, a nested relation's parent), each the scope object it was made in, so a
 * read of another program's parameter or of a parent it is not nested in is refused; `fields` the row fields it reads
 * (value.ts Row), so a constructor over one relation refuses another relation's field.
 */
export interface Expr<T extends Ty, V extends string> extends Refused {
	readonly ty: T
	readonly vars: ReadonlyArray<VarRef<V>>
	readonly origins: ReadonlyArray<object>
	readonly fields: ReadonlyArray<Field<Ty, string>>
	readonly expr: (l: Lower) => D.Expr
}

/**
 * The variable a program's transaction binds: the database's clock at the instant the call's transaction began
 * (index.ts transactionTimestamp). Every rule and every change's guard binds it (rule.ts project, program.ts `where`),
 * so a term reading it types there; a tuple constraint, a computed attribute, a refinement's check and a policy take
 * an `Expr<_, never>`, which binds no variable, so a term reading the clock is refused there by tsc, as the engine
 * refuses it (ReadsTransactionTime). No rule's variable has this id: theirs are `alias.column`.
 */
export type TransactionClock = "transaction clock"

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
): Expr<T, V> => {
	// The writer's one guard (givenTerm): a JavaScript caller's operand that is no term refuses the whole term here,
	// at its caller's line, before anything reads a member it lacks.
	const given: ReadonlyArray<unknown> = operands
	const strays = given.filter((o) => !isTerm(o))
	if (strays.length > 0) {
		const span = here()
		return {
			ty,
			expr: () => ({ kind: "literal", value: { kind: "boolean", boolean: false } }),
			vars: [],
			origins: [],
			fields: [],
			refusals: strays.flatMap((o) => givenTerm(o, span, "an operand").refusals)
		}
	}
	return {
		ty,
		expr: build,
		vars: operands.flatMap((o) => o.vars),
		origins: operands.flatMap((o) => o.origins),
		fields: operands.flatMap((o) => o.fields),
		refusals: [...operands.flatMap((p) => p.refusals), ...others.flatMap((p) => p.refusals), ...own]
	}
}

/**
 * Whether a caller's value is a term this surface made (an expression: its tag, its lowering, what it reads and its
 * refusals), as opposed to anything else a JavaScript caller can pass where a term goes: a raw value, a type, a
 * Decimal, a v1 value.
 */
export const isTerm = (value: unknown): value is Expr<Ty, string> =>
	typeof value === "object" &&
	value !== null &&
	typeof Reflect.get(value, "expr") === "function" &&
	Array.isArray(Reflect.get(value, "ty")) &&
	Array.isArray(Reflect.get(value, "vars")) &&
	Array.isArray(Reflect.get(value, "origins")) &&
	Array.isArray(Reflect.get(value, "fields")) &&
	Array.isArray(Reflect.get(value, "refusals"))

/**
 * The one guard at the writer's boundary: a value given where a term goes is that term, or a term refused GZ0102 at
 * `span`, naming `site` and what was given, never read as one (describe refuses it at its module and line instead
 * of failing on a member it lacks).
 */
export const givenTerm = <V extends string>(
	value: unknown,
	span: SourceSpan,
	site: string
): Expr<Ty, V> =>
	isTerm(value)
		? readingAsTerm<V>(value)
		: expr(
				freeTy,
				() => ({ kind: "literal", value: { kind: "boolean", boolean: false } }),
				[],
				[],
				[
					{
						code: "GZ0102",
						span,
						message: `${site} is ${givenKind(value)}, no term: write a term (a variable, an attribute, a type's \`of\`, an enumeration's value) or a host literal of its type`
					}
				]
			)

/** What a caller gave, as a refusal names it. */
export const givenKind = (value: unknown): string =>
	value === null
		? "null"
		: value === undefined
			? "undefined"
			: typeof value === "number"
				? "a JavaScript number"
				: typeof value === "object"
					? typeof Reflect.get(value, "type") === "function"
						? "a type"
						: "an object"
					: `a ${typeof value}`

/** A term read as reading `V`: its variables are what it read where it was built. */
const readingAsTerm = <V extends string>(e: Expr<Ty, string>): Expr<Ty, V> =>
	recordAs<Expr<Ty, V>>(e)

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

/** A row of `heading` whose attributes are the leaves `leafOf` makes, each of its attribute's tag. */
export const rowOfHeading = <H extends Heading>(
	heading: H,
	leafOf: (attribute: string) => D.Expr
): Row<H> =>
	rowOf(
		heading,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		Object.fromEntries(
			attributesGiven(heading).map(([a, t]) => [
				a,
				fieldOf(isFieldType(t) ? t.ty : freeTy, a, leafOf(a))
			])
		)
	)

/** A field: its leaf, reading itself. */
const fieldOf = (ty: Ty, attribute: string, node: D.Expr): Field<Ty, string> => {
	const fields: Array<Field<Ty, string>> = []
	const field: Field<Ty, string> = {
		ty,
		attribute,
		expr: () => node,
		vars: [],
		origins: [],
		fields,
		refusals: []
	}
	fields.push(field)
	return field
}

/**
 * A value: an expression and its Value, where a value is needed (tuples of a constant relation, `in` lists), and the
 * type it is a value of as its declaration states it, which a projection of the constant is (rule.ts
 * projectionHeading).
 */
export interface Valued<T extends Ty> extends Expr<T, never> {
	readonly value: (l: Lower) => D.Value
	readonly type: (l: Lower) => D.Type
}

/** A value of the type `of` (its tag and its declared type). */
export const valued = <T extends Ty>(
	of: { readonly ty: T; readonly type: (l: Lower) => D.Type },
	value: (l: Lower) => D.Value,
	refusals: ReadonlyArray<Refusal>
): Valued<T> => ({
	ty: of.ty,
	type: of.type,
	value,
	expr: (l) => ({ kind: "literal", value: value(l) }),
	vars: [],
	origins: [],
	fields: [],
	refusals
})

/** A value's PostgreSQL input text: what a typed literal of another type over the same value states. */
export const valueText = (value: D.Value): string => {
	switch (value.kind) {
		case "text":
			return value.text
		case "integer":
			return value.integer
		case "decimal":
			return value.decimal
		case "boolean":
			return value.boolean ? "true" : "false"
		case "typed":
			return value.text
	}
}

/**
 * A type's literals: `of(value)` is the literal of `value`, of the type's own tag `T`, whose TypeScript type `V` is the
 * type's literal type (a pattern's text type, arkregex's inference of it, for a text matching a pattern), so tsc
 * refuses a literal outside it.
 */
export interface Literals<T extends Ty, V> {
	readonly of: (value: V) => Valued<T>
}

/**
 * A type stating its byte bound in its type: `g.str.bytes(803)` and `g.str.matchingWithin(p, 803)` are each a
 * Within<803>, and a refinement over one is too. `within` is the one value the type's description lowers its bound
 * from, so the bound a consumer's type requires (`g.TextWithin<803>`) is the bound the engine sizes keys by.
 */
export interface Within<B> {
	readonly within: B
}

/** A refinement's byte bound: its base's, where its base states one; none otherwise. */
export type WithinOf<W> = W extends Within<infer B> ? Within<B> : unknown

/** `base`'s stated byte bound, carried to a type over it (a refinement), at the type WithinOf states. */
export const withinOf = <W extends object>(base: W): WithinOf<W> =>
	recordAs<WithinOf<W>>("within" in base ? { within: base.within } : {})

type Digit = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9"
type Leading = Exclude<Digit, "0">
/** The digit strings of as many digits as `S` has characters, none led by a zero. */
type DigitsOfLength<S extends string> = S extends `${string}${infer R}`
	? R extends ""
		? Leading
		: `${Leading}${DigitTail<R>}`
	: never
type DigitTail<R extends string> = R extends `${string}${infer Q}` ? `${Digit}${DigitTail<Q>}` : ""
type Prefixes<S extends string, Acc extends string = ""> = S extends `${infer C}${infer R}`
	? `${Acc}${C}` | Prefixes<R, `${Acc}${C}`>
	: never
type Shorter<A extends string, B extends string> = B extends `${string}${infer R}`
	? A extends `${string}${infer Q}`
		? Shorter<Q, R>
		: true
	: false
type SameLength<A extends string, B extends string> =
	Shorter<A, B> extends true ? false : Shorter<B, A> extends true ? false : true
type DigitAtMost<A extends string, B extends string> = A extends B
	? true
	: "0123456789" extends `${string}${A}${string}${B}${string}`
		? true
		: false
type AtMostSameLength<A extends string, B extends string> = A extends `${infer X}${infer XR}`
	? B extends `${infer Y}${infer YR}`
		? X extends Y
			? AtMostSameLength<XR, YR>
			: DigitAtMost<X, Y>
		: true
	: true
type AtMostText<C extends string, M extends string> = C extends string
	? Shorter<C, M> extends true
		? C
		: SameLength<C, M> extends true
			? AtMostSameLength<C, M> extends true
				? C
				: never
			: never
	: never
type NumberOf<S> = S extends `${infer N extends number}` ? N : never

/** The byte counts from 1 to `Max`: a bound of at most `Max` bytes is one of them. */
export type UpTo<Max extends number> = NumberOf<
	AtMostText<DigitsOfLength<Prefixes<`${Max}`>>, `${Max}`>
>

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	| { readonly kind: "policy"; readonly node: D.Policy }
	| { readonly kind: "query"; readonly node: D.Query }
	| { readonly kind: "updateProgram"; readonly node: D.UpdateProgram }
	| { readonly kind: "principal"; readonly node: D.Principal }
	| { readonly kind: "loginRole"; readonly node: D.LoginRole }
	| { readonly kind: "endpoint"; readonly node: D.Endpoint }
	| { readonly kind: "flow"; readonly node: D.Flow }

/** A declaration's kind: a kind of the emit map, or a constraint or a policy, which no module exports by name. */
export type DeclKindOf = D.DeclKind | "constraint" | "policy"

/**
 * What every declaration value holds under `decl`: its kind, its schema layer, its name, where it was built, its
 * refusals, and how it lowers.
 */
export interface DeclInfo extends Refused {
	readonly kind: DeclKindOf
	readonly schema: SchemaInfo
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	| { readonly kind: "query"; readonly node: D.Query }
	| { readonly kind: "snapshot"; readonly node: D.Snapshot }
	| { readonly kind: "updateProgram"; readonly node: D.UpdateProgram }
	| {
			readonly kind: "principal"
			readonly node: D.Principal
			readonly policies: ReadonlyArray<D.Policy>
	  }
	| { readonly kind: "loginRole"; readonly node: D.LoginRole }
	| { readonly kind: "endpoint"; readonly node: D.Endpoint }
	| { readonly kind: "flow"; readonly node: D.Flow }
	| { readonly kind: "watch"; readonly node: D.Watch }
	| { readonly kind: "psqlLogin"; readonly node: D.PsqlLogin }
	| { readonly kind: "publication"; readonly node: D.Publication }

/**
 * A declaration's kind: a kind of the emit map, or a constraint, a policy, a watch or a psql login, which no module
 * exports by name.
 */
export type DeclKindOf = D.DeclKind | "constraint" | "watch" | "psqlLogin" | "publication"

/**
 * Where a declaration's node goes in the description:
 * - `member`: a relation, constraint, lock group, function or claims record, in the layer whose list holds it (a
 *   member two layers list is GZ0104; one no layer lists but a reader reaches is GZ0105; a relation a member reads
 *   that its listing layer does not reach is GZ0105);
 * - `type`: a refinement, enumeration or sum, in the lowest layer whose declarations reach it (one two unrelated
 *   layers reach is refused, naming both);
 * - `reads`: a query, update program or access declaration, in the layer it names as its argument;
 * - `layer`: a schema layer itself.
 */
export type Locus =
	| { readonly kind: "member" }
	| { readonly kind: "type" }
	| { readonly kind: "reads"; readonly layer: SchemaInfo }
	| { readonly kind: "layer"; readonly info: SchemaInfo }

/**
 * What every declaration value holds under `decl`: its kind, its locus, its name (the literal its constructor was
 * given), where it was built, its refusals, and how it lowers.
 */
export interface DeclInfo extends Refused {
	readonly kind: DeclKindOf
	readonly locus: Locus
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
	readonly name: string
	readonly span: SourceSpan
	readonly lowering: Lowering<Lowered>
}

export interface Decl {
	readonly decl: DeclInfo
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** A declaration a layer lists: its locus is `member`. */
export interface Member extends Decl {
	readonly member: true
}

/** A schema layer: its name, the layers below it, and where it was declared. */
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
export interface SchemaInfo {
	readonly name: string
	readonly bases: ReadonlyArray<SchemaInfo>
	readonly span: SourceSpan
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
}

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	/** Its members: its relations, then its statements, as listed. */
	readonly members: ReadonlyArray<Member>
}

/** A declaration, lowering only where it holds no refusal. */
export const declInfo = (
	kind: DeclKindOf,
	locus: Locus,
	name: string,
	span: SourceSpan,
	refusals: ReadonlyArray<Refusal>,
	lowering: Lowering<Lowered>
): DeclInfo => ({
	kind,
	locus,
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

export const memberLocus: Locus = { kind: "member" }
export const typeLocus: Locus = { kind: "type" }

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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** A caller's heading's attributes as given, none for what is no object (headingRefusals refuses it). */
const attributesGiven = (heading: unknown): ReadonlyArray<readonly [string, unknown]> =>
	typeof heading === "object" && heading !== null ? Object.entries(heading) : []

/**
 * Whether a caller's value is a field type this surface made (its tag, its lowering and its refusals), as opposed to
 * anything else a JavaScript caller can give an attribute: a type's constructor not called (`g.transactionTime`), a
 * term, a raw value.
 */
export const isFieldType = (value: unknown): value is FieldType<Ty> =>
	(typeof value === "object" || typeof value === "function") &&
	value !== null &&
	Array.isArray(Reflect.get(value, "ty")) &&
	typeof Reflect.get(value, "type") === "function" &&
	Array.isArray(Reflect.get(value, "refusals"))

/**
 * The one guard at the writer's boundary for a heading: each attribute's field type's refusals, and for an attribute
 * given what is no field type, the refusal GZ0102 at `span` naming `what`, the attribute and what was given, never read
 * as one (describe refuses it at its module and line instead of failing on a member it lacks).
 */
export const headingRefusals = (
	heading: unknown,
	span: SourceSpan,
	what: string
): ReadonlyArray<Refusal> =>
	typeof heading !== "object" || heading === null
		? [
				{
					code: "GZ0102",
					span,
					message: `${what} is ${givenKind(heading)}, no heading: write { a: g.int8, ... }`
				}
			]
		: attributesGiven(heading).flatMap(([name, t]): ReadonlyArray<Refusal> =>
				isFieldType(t)
					? t.refusals
					: [
							{
								code: "GZ0102",
								span,
								message: `attribute ${name} of ${what} is ${givenKind(t)}, no type: write a type (g.int8, a refinement, a relation's key) or call the function that makes one (g.transactionTime(g.timestamp))`
							}
						]
			)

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	const entries = nonEmptyOf(Object.entries(heading))
	return {
		entries,
		refusals: [
			...Object.values(heading).flatMap((t) => t.refusals),
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	const given: unknown = heading
	const entries = nonEmptyOf(
		typeof given === "object" && given !== null ? Object.entries(heading) : []
	)
	return {
		entries,
		refusals: [
			...headingRefusals(heading, span, what),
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/**
 * The refusals of `e` reading a field of a row other than `row` (`what` names the constructor): a predicate, a guard or
 * a computed attribute reads only its own relation's tuple.
 */
export const foreignFields = (
	e: { readonly fields: ReadonlyArray<Field<Ty, string>> },
	row: object,
	span: SourceSpan,
	what: string
): ReadonlyArray<Refusal> => {
	const own = new Set<unknown>(Object.values(row))
	return e.fields.flatMap((f) =>
		refusedWhen(
			!own.has(f),
			"GZ0103",
			span,
			`${what} reads ${f.attribute}, an attribute of another relation`
		)
	)
}

/**
 * The context `g.added` reads: the tuples the call added, which only an update program's strata hold, so only its
 * changes and read-backs allow it (program.ts updateOf). A query reading them, bound as a later stratum's rows or not,
 * is a second way to read what a stratum reads directly, and is refused where it reads them.
 */
export const addedOrigin: object = {}

/** The refusals of `reads` reading a context (a parameter, a parent, the call's added tuples) outside `allowed`, `what` naming the reader. */
export const foreignOrigins = (
	reads: ReadonlyArray<{ readonly origins: ReadonlyArray<object> }>,
	allowed: ReadonlyArray<object>,
	span: SourceSpan,
	what: string
): ReadonlyArray<Refusal> => {
	const foreign = reads.flatMap((r) => r.origins.filter((c) => !allowed.includes(c)))
	return [
		...refusedWhen(
			foreign.includes(addedOrigin),
			"GZ0103",
			span,
			`${what} reads g.added, the tuples the call added, which only an update program's stratum reads: read g.added in the later stratum's own changes, never through a query`
		),
		...refusedWhen(
			foreign.some((c) => c !== addedOrigin),
			"GZ0103",
			span,
			`${what} reads another program's parameter or the parent of a nested relation it is not nested in`
		)
	]
}

/** An atom's source over a relation parameter's rows: the parameter, or the let bound to it. */
export const sourceOfRows = (rows: Rows): D.Source =>
	rows.kind === "param"
		? { kind: "relationParam", name: rows.name }
		: { kind: "let", name: rows.name }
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
