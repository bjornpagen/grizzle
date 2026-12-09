import { type HeadOnly, headOnlyText } from "#compiler/core/causes.ts"
import type { Column } from "#compiler/core/decoder.ts"
import { malformedBy } from "#compiler/core/errors.ts"
import { captureLoc } from "#compiler/core/loc.ts"
import { type Built, type Made, built, builtMark } from "#compiler/core/phantom.ts"
import { hasProperties } from "#compiler/core/record.ts"
import type { GuardDesc } from "#compiler/ir/desc.ts"
import type { OpenExpr, OpenHead } from "#compiler/ir/open.ts"
import { baseOf, type ScalarType } from "#compiler/ir/scalar.ts"
import type { SqlTag } from "#compiler/scalar/registry.ts"

export interface PredicateValue extends Made {
	readonly predicate: true
	readonly expr: OpenExpr
}

/**
 * The key a guard holds the term its Logic.when branch receives under: the branch's parameter, the guard's subject as
 * a guarded node of the guard (ir/desc.ts guardedExpr), the one term the guard refines inside the branch. The public
 * barrel exports no key, so only Logic.when hands it out, to its branch's function, and compilation proves its facts
 * only inside the branch: the subject read past the parameter keeps its own facts, and a copy of the parameter used
 * elsewhere is refused (PartialOperation).
 */
export const guarded: unique symbol = Symbol("grizzle.guarded")

/** A guard a scalar guard builder made: a predicate, and under `guarded` the term its branch receives. */
export interface GuardValue<out S> extends PredicateValue {
	readonly [guarded]: S
}

/** A term's carrier: the column that reads its cell into its host value, and its SQL type. */
export interface TermCarrier<out T = unknown, out S extends SqlTag = SqlTag> {
	readonly column: Column<T>
	readonly sql: S
}

/**
 * The runtime protocol of scalar terms and predicates, one language for schema, queries and changes.
 *
 * A term is a frozen value with an `expr` member holding its expression; a predicate has `predicate: true` and an
 * `expr`. The phantom members the public types give
 * Term and Predicate (`type`, `params`, `origin`) exist only in the types. A parameter (r.param) is a term over
 * `{ kind: "param", name, type }` of its descriptor's type, which stands wherever a term of that type stands. An
 * expression is open (ir/open.ts OpenExpr): a query variable, a parent variable or an interior stage in it is the builder's reference object until the
 * rule that uses it spells it, and a row check or a domain parses it into a Description's. This is the protocol the field
 * package's domain predicates (scalar/domain.ts), the query builder and the row checks build terms with, so a
 * scalar expression over a domain's VALUE is compared as any term is:
 * `domain("Body", text, (v) => Logic.le(Text.charLength(v), 2000))`.
 *
 * Terms and predicates are admitted by identity, as queries and sources are. Every builder that makes one registers
 * the frozen value here with its expression and type (registerTerm, registerPredicate), and termExpr, termOf and
 * predicateExpr read the registry, never the value's members. A registered expression is its builder's checked one: a
 * builder checks only the level it adds (each literal it encodes, each name and option it takes), over operands that
 * are registered terms' expressions, checked when those were built, so a reader takes it as it is and building a chain
 * of terms is linear. A value the user passes that no builder made is no term; the Description it ends up in is decoded
 * whole where it leaves the builders (ir/desc.ts decodeDesc). A term's phantoms are the ones its builder's signature
 * gave it, and its members are not its meaning: an object spread copies a term's members and its brand
 * (core/phantom.ts), and the copy's static type keeps the source's phantom, so `{ ...name, expr: balance.expr }` would
 * be a Term of name's type over balance's expression. Such a copy is refused (MalformedDescription), and a value no
 * builder made, whatever its members, is no term.
 *
 * A term carries no comparison of its own: its comparisons are Logic's (Logic.eq), a row's helpers (row.eq) and a
 * rule's (r.eq).
 *
 * A typed term: its expression and its carrier, whose column delivers T; the ScalarType its literal operands adopt is
 * the one its builder registered (registerTerm).
 */
export interface ScalarTerm<out T = unknown, out S extends SqlTag = SqlTag>
	extends Made, TermCarrier<T, S> {
	readonly expr: OpenExpr
}

/**
 * What a builder recorded for a value it made: a typed term, with its type and carrier; a carried term, whose carrier
 * is known but whose type the checker reads from the term it meets (a JavaScript value in a head, or a variable over a
 * union field whose arms disagree on its type); a field of a query rebuilt from its Description alone, which has
 * neither type nor carrier; a predicate; or a head-only value, an aggregate or a producer, which stands only in a
 * find head and is no term: its Description and what the builder knows of its result's type.
 */
type Registered =
	| {
			readonly kind: "typed"
			readonly expr: OpenExpr
			readonly scalarType: ScalarType
			readonly carrier: TermCarrier
	  }
	| { readonly kind: "carried"; readonly expr: OpenExpr; readonly carrier: TermCarrier }
	| { readonly kind: "untyped"; readonly expr: OpenExpr }
	| { readonly kind: "predicate"; readonly expr: OpenExpr }
	| {
			readonly kind: "guard"
			readonly expr: OpenExpr
			readonly guardTest: GuardTest
			readonly subject: GuardSubject
			readonly parameter: GuardParameter
	  }
	| { readonly kind: "head"; readonly desc: OpenHead; readonly typing: Typing }

/**
 * The terms and predicates the builders made, by identity. A WeakMap holds nothing alive and is never enumerated, so
 * it is no cache.
 */
const registered = new WeakMap<object, Registered>()

/**
 * Registers `value`, a frozen typed term a builder made over `expr`, and returns it. Its type is one this package
 * built, frozen by its constructor (ir/scalar.ts, scalar/registry.ts scalarTypeOf), so it is kept as it is, never
 * decoded again.
 */
export const registerTerm = <V extends Built & TermCarrier>(
	value: V,
	expr: OpenExpr,
	scalarType: ScalarType
): V => {
	registered.set(value, {
		kind: "typed",
		expr,
		scalarType,
		carrier: value
	})
	return value
}

/** Registers `value`, a frozen carried term over `expr` whose type the builder does not know, and returns it. */
export const registerCarried = <V extends Built & TermCarrier>(value: V, expr: OpenExpr): V => {
	registered.set(value, { kind: "carried", expr, carrier: value })
	return value
}

/** Registers `value`, a frozen term over `expr` whose type the builder cannot know, and returns it. */
export const registerUntyped = <V extends Built>(value: V, expr: OpenExpr): V => {
	registered.set(value, { kind: "untyped", expr })
	return value
}

/**
 * Registers `value`, a frozen head-only value a builder made, an aggregate or a producer, with its Description and
 * what the builder knows of its result's type, and returns it.
 */
export const registerHead = <V extends Built>(value: V, desc: OpenHead, typing: Typing): V => {
	registered.set(value, { kind: "head", desc, typing })
	return value
}

/** The Description and result typing of a head-only value, or undefined when `value` is none. */
export const headOf = (
	value: unknown
): { readonly desc: OpenHead; readonly typing: Typing } | undefined => {
	const entry = registeredOf(value)
	return entry?.kind === "head" ? { desc: entry.desc, typing: entry.typing } : undefined
}

/**
 * Why a head-only value stands nowhere a term does, the refusal `wanted` names: an aggregate or a producer is a find
 * head's own column, never an operand. A computation over its result reads it from an interior stage that finds it.
 */
export const headOnlyOperand = (wanted: string, head: OpenHead): string =>
	headOnlyText(wanted, headOnlyOf(head))

/** What a head-only value is, as its refusal names it (HeadOnly): an aggregate's or a producer's call, or a head term. */
export const headOnlyOf = (head: OpenHead): HeadOnly =>
	head.kind === "aggregate" || head.kind === "producer"
		? { kind: head.kind, fn: head.fn }
		: { kind: "term" }

/** Registers `value`, a frozen predicate a builder made over `expr`, and returns it. */
export const registerPredicate = <V extends Built>(value: V, expr: OpenExpr): V => {
	registered.set(value, { kind: "predicate", expr })
	return value
}

/**
 * What a guard's branch knows of its parameter: what its builder's test establishes of the subject (GuardDesc), which
 * the parameter, a guarded node of that guard, holds; or nothing, the test of a match against a pattern term, whose
 * values hold no one language, whose parameter is the subject itself. Logic.when over the second is a conditional
 * over its test.
 */
export type GuardTest =
	| { readonly kind: "refines"; readonly guard: GuardDesc }
	| { readonly kind: "tests" }

/** A guard's subject as its builder typed it: the term's expression and its type, which Logic.when reads as they are. */
export interface GuardSubject {
	readonly expr: OpenExpr
	readonly type: ScalarType
}

/**
 * What a guard's branch receives: the guarded subject, a term, or a closed read's held key terms (C.has), the list
 * its function takes.
 */
export type GuardParameter = ScalarTerm | ReadonlyArray<unknown>

/**
 * A guard a scalar guard builder made (Num.nonzero and its kin): a predicate, `expr`, that Logic.when also reads
 * as its guard over `subject`, the typed term it tests, and `parameter`, the term its branch receives, the one the
 * guard refines there.
 */
export const registerGuard = <V extends Built>(
	value: V,
	expr: OpenExpr,
	guardTest: GuardTest,
	subject: GuardSubject,
	parameter: GuardParameter
): V => {
	registered.set(value, { kind: "guard", expr, guardTest, subject, parameter })
	return value
}

/** A guard's test, its typed subject and its branch's parameter, where `value` is a guard a builder made. */
export const guardOf = (
	value: unknown
):
	| {
			readonly guardTest: GuardTest
			readonly subject: GuardSubject
			readonly parameter: GuardParameter
	  }
	| undefined => {
	const entry = registeredOf(value)
	return entry?.kind === "guard"
		? { guardTest: entry.guardTest, subject: entry.subject, parameter: entry.parameter }
		: undefined
}

/**
 * What the registry holds for `value`. A value that carries the brand and an `expr` member but that no builder
 * registered is a copy of a term or predicate, an object spread of one: it is refused, since its static type keeps a
 * phantom its expression need not have. Any other unregistered value is simply no term.
 */
const registeredOf = (value: unknown): Registered | undefined => {
	if (!hasProperties(value)) {
		return undefined
	}
	const entry = registered.get(value)
	if (entry === undefined && built in value && "expr" in value) {
		throw malformedBy(captureLoc("term", []), { kind: "builder", fault: { kind: "termCopy" } })
	}
	return entry
}

/** The expression of a scalar term, or undefined when the value is not one. */
export const termExpr = (value: unknown): OpenExpr | undefined => {
	const entry = registeredOf(value)
	return entry === undefined ||
		entry.kind === "predicate" ||
		entry.kind === "guard" ||
		entry.kind === "head"
		? undefined
		: entry.expr
}

/**
 * What a builder knows of a term's or a heading field's type: the ScalarType its literal operands adopt, or nothing,
 * for the checker to read from the term it meets.
 */
export type Typing =
	| { readonly kind: "typed"; readonly type: ScalarType }
	| { readonly kind: "untyped" }

export const typed = (type: ScalarType): Typing => Object.freeze({ kind: "typed", type })
export const untyped: Typing = Object.freeze({ kind: "untyped" })

/** A scalar term as its builder recorded it: its expression and what the builder knows of its type. */
export interface RecordedTerm {
	readonly expr: OpenExpr
	readonly typing: Typing
}

/**
 * The scalar term `value` is, or undefined when it is none. A carried term, whose type the builder does not know,
 * is untyped.
 */
export const termOf = (value: unknown): RecordedTerm | undefined => {
	const entry = registeredOf(value)
	if (
		entry === undefined ||
		entry.kind === "predicate" ||
		entry.kind === "guard" ||
		entry.kind === "head"
	) {
		return undefined
	}
	return { expr: entry.expr, typing: entry.kind === "typed" ? typed(entry.scalarType) : untyped }
}

/** A scalar term its builder typed: its expression, its type and its carrier, the term itself. */
export interface TypedTerm {
	readonly expr: OpenExpr
	readonly type: ScalarType
	readonly carrier: TermCarrier
}

/**
 * The typed term `value` is, or undefined when it is none: a value that is no term, a predicate, or a term whose type
 * the builder does not know.
 */
export const typedTermOf = (value: unknown): TypedTerm | undefined => {
	const entry = registeredOf(value)
	return entry?.kind === "typed"
		? { expr: entry.expr, type: entry.scalarType, carrier: entry.carrier }
		: undefined
}

/**
 * The carrier of a scalar term, its column and SQL type, or undefined when the value is not one or carries none: a
 * field of a query rebuilt from its Description alone.
 */
export const termCarrier = (value: unknown): TermCarrier | undefined => {
	const entry = registeredOf(value)
	return entry?.kind === "typed" || entry?.kind === "carried" ? entry.carrier : undefined
}

/** The expression of a predicate, or undefined when the value is not one. */
export const predicateExpr = (value: unknown): OpenExpr | undefined => {
	const entry = registeredOf(value)
	return entry?.kind === "predicate" || entry?.kind === "guard" ? entry.expr : undefined
}

export const predicateValue = (expr: OpenExpr): PredicateValue =>
	registerPredicate(Object.freeze({ ...builtMark, predicate: true, expr }), expr)

/**
 * A boolean term where a predicate stands: its equality with `value`, `b = true`, or `b = false` where a negation reads
 * it. A boolean is a predicate itself, so `r.where(flag)`, `Logic.and([flag, …])` and `Logic.not(flag)` are the one
 * spelling of "flag holds" and "flag fails", and every builder that reads a term as a predicate (heldPredicate) writes
 * it as the one Description an equality of a boolean with a constant is, which every analysis reads as fixing the
 * boolean's value (a key it pins, a constant an index seeks), and no builder takes that comparison from a caller
 * (scalar/compute/builders.ts booleanLiteral). Under three-valued logic the forms agree: neither holds of NULL.
 */
export const booleanHolds = <E>(
	expr: E,
	value: boolean
): {
	readonly kind: "compare"
	readonly op: "eq"
	readonly left: E
	readonly right: { readonly kind: "literal"; readonly value: boolean }
} => ({
	kind: "compare",
	op: "eq",
	left: expr,
	right: { kind: "literal", value }
})

/**
 * The expression of `value` where a predicate stands: a predicate's own, or a boolean term's as booleanHolds reads it,
 * holding where its value is true; undefined where it is neither, a term its builder typed as no boolean among them
 * (heldBoolean). A term whose type its builder does not know the checker types as boolean (scalar/compute/typing.ts
 * predicate).
 */
export const heldPredicate = (value: unknown): OpenExpr | undefined => {
	const entry = registeredOf(value)
	if (entry === undefined || entry.kind === "head") {
		return undefined
	}
	return entry.kind === "predicate" || entry.kind === "guard"
		? entry.expr
		: heldBoolean(entry, true)
}

/**
 * The negation of what `value` states where a predicate stands: a predicate's NOT, or a term's equality with false
 * (booleanHolds), so `Logic.not(flag)` is the Description an equality of the boolean with false is, an existence's its
 * negation (termHolds); undefined where it is neither.
 */
export const negatedPredicate = (value: unknown): OpenExpr | undefined => {
	const entry = registeredOf(value)
	if (entry === undefined || entry.kind === "head") {
		return undefined
	}
	return entry.kind === "predicate" || entry.kind === "guard"
		? { kind: "not", arg: entry.expr }
		: heldBoolean(entry, false)
}

/**
 * A term's equality with `value` where a predicate stands it (booleanHolds), or undefined where its builder typed it as
 * no boolean: an integer's `v = true` is no predicate, so every position a predicate stands refuses it by one rule.
 */
const heldBoolean = (
	entry: Extract<Registered, { readonly kind: "typed" | "carried" | "untyped" }>,
	value: boolean
): OpenExpr | undefined =>
	entry.kind === "typed" && baseOf(entry.scalarType).carrier !== "bool"
		? undefined
		: termHolds(entry.expr, value)

/**
 * A boolean term `expr` where a predicate stands, holding where its value is `value`: its equality with the value
 * (booleanHolds), but an existence's (r.exists, ir/desc.ts ExprDesc `exists`), which is the relational filter itself
 * where it holds and its negation, `absent` of the same source and bindings, where it fails, so `r.where(r.exists(S,
 * b))` is the semi-join a filter is and `Logic.not(r.exists(S, b))` the anti-join r.not(S, b) is, one Description each.
 * Every builder that reads a term as a predicate reads it so (heldPredicate, negatedPredicate, scalar/compute/builders.ts
 * Call predicate).
 */
export const termHolds = (expr: OpenExpr, value: boolean): OpenExpr =>
	expr.kind !== "exists"
		? booleanHolds(expr, value)
		: value
			? expr
			: { kind: "absent", source: expr.source, bindings: expr.bindings }
