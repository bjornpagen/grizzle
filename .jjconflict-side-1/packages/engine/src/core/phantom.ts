/**
 * The keys every phantom of the type vocabulary rides under.
 *
 * A phantom is a type no runtime value holds: a field descriptor's host type, a term's host type, parameters and
 * origin, a query's heading and evidence. It is a required member under the declared symbol `phantom`, so the
 * member's type keeps the variance. `declare const` is erased: no runtime value has that key, and its export is
 * type-only (`import type { phantom }`), for an interface that refines an inherited bundle.
 *
 * No runtime value holds the member, so no value is made with it: a builder makes its value by spreading `builtMark`,
 * whose type is Made, the brand with every phantom key's member at `never`. `never` is a subtype of every bundle, so a
 * value a builder made stands wherever its builder's signature puts it, under the phantom that signature states, and
 * the member, read, is unreachable, as no code reads a declared symbol. Every phantom carrier also holds the required
 * brand `built`, a real symbol that only grizzle's builders set (`[built]: true`, through `builtMark`). No barrel
 * exports the symbol or builtMark, so a plain object never has a phantom type: `{ expr }` is no `Term<Cents>`, `{}` no
 * `Source<{ secret: string }>`. The brand is a plain own data property, so a branded value stays a frozen record of its
 * real members.
 *
 * The brand alone does not make the phantom the builder's: an object spread copies a branded value's members and its
 * brand, and TypeScript gives the copy the source's type, phantom included, whatever members the spread replaces. So no
 * builder reads a value's meaning from its members. Every value a builder admits is admitted by identity: queries,
 * sources, ChangeSets and owned schema values by the WeakMap state their builders keep, field descriptors by the
 * registry's owned set, and terms and predicates by the registry scalar/compute/term.ts keeps, which refuses a branded
 * copy of a term (MalformedDescription). A value is accepted, with its phantom, only when a builder made it, and the
 * phantom is the one that builder's signature gave it.
 *
 * It lives in core so that every layer that declares a phantom (scalar, text, schema, types, query, write) shares the
 * one pair of keys.
 *
 * A carrier's domain rides under `domain`, as every other phantom rides under `phantom`: the host type a term bound at
 * the carrier, or a variable minted over it, has (Domained); the facts its values are proved to have under `proved`
 * (Proving); and its language, the values of its type, under `language` (Languaged).
 */
export declare const phantom: unique symbol

/** The key a carrier's domain rides under: a phantom, as `phantom` is. */
export declare const domain: unique symbol

/** What a heading carrier states: its domain, the host type a term bound at it or a variable minted over it has. */
export interface Domained<out D> {
	readonly [domain]: D
}

/** The key the facts a carrier's values are proved to have ride under: a phantom, as `domain` is. */
export declare const proved: unique symbol

/** What a carrier or a term states beside its domain: the facts its values are proved to have. */
export interface Proving<out F> {
	readonly [proved]: F
}

/** The key a carrier's language rides under: a phantom, as `domain` is. */
export declare const language: unique symbol

/** The key a generated field's reads ride under: a phantom, as `domain` is. */
declare const generation: unique symbol

/**
 * What a generated field states beside its type: the origin of its term (types/core/phantom.ts OriginOfTerm), each
 * field of its row it reads named among its operands, which the types read as the engine reads a stored generated field,
 * determined by the fields its generation reads (ir/keys.ts GeneratedRead, types/evidence/evidence.ts GenerationsOf).
 */
export interface Generating<out O> {
	readonly [generation]: O
}

/**
 * What a carrier or a term states beside its domain: its language, every value of its type, which a JavaScript value
 * standing at it is one of: a refined text's pattern's language, a roster's handles, uuid_out's spelling, and the base
 * host type of every other type. A constant's values are one member of it.
 */
export interface Languaged<out L> {
	readonly [language]: L
}

/** The key the name law(...) declares for a declaration's laws rides under: a phantom, as `domain` is. */
export declare const lawNamed: unique symbol

/**
 * What a declaration law({ name, source }, declaration) returns states beside it: the name N its laws' catalog entry
 * declares, which a schema's laws are named by at the type level (types/schema LawNameOf), as its value carries the
 * entry at run time (schema/law-entries.ts).
 */
export interface LawNamed<out N extends string> {
	readonly [lawNamed]: N
}

/** The key a JavaScript value's stated domain in a head rides under (types/core/phantom.ts Retyped). */
export declare const retyped: unique symbol

/** The key a union carrier's constants' values ride under (types/core/phantom.ts Constants). */
export declare const constants: unique symbol

/** The key a delta source's relation rides under (types/changeset DeltaSource): a phantom, as `domain` is. */
export declare const delta: unique symbol

/** The key a constant's JavaScript value rides under (types/compute/scalar.ts Literal): a phantom, as `domain` is. */
export declare const literalValue: unique symbol

/** The key whether a rule may read a derived relation rides under (types/derived RuleRead): a phantom. */
export declare const ruleRead: unique symbol

/** The key the kind of a descriptor no signature takes rides under (types/fields/field.ts Unsigned): a phantom. */
export declare const unsigned: unique symbol

/**
 * The keys a level's bound and its refusal ride under (types/schema/schema.ts): the least level a base parameter's or a
 * role parameter's bound states (SchemaOver, world.ts RoleOver), never for a built level, and the refusal of a level
 * its instantiation refuses (Extended), false for every other.
 */
export declare const least: unique symbol
export declare const refused: unique symbol

/** The key the records a program delivers ride under: a phantom, as `domain` is. */
declare const delivers: unique symbol

/**
 * What a program states, in one place, of the records a handle of it delivers: a query's or ordered query's rows, a
 * ChangeSet's read-backs, a relation's, roster's or closed relation's facts, and a candidate key's relation's facts. Each
 * form's own type sets it where the form is built, and a workload handle reads its records here alone.
 */
export interface Delivering<out A> {
	readonly [delivers]: A
}

export const built: unique symbol = Symbol("grizzle.built")

/** What a builder sets on every value it makes: the brand. */
export interface Built {
	readonly [built]: true
}

/**
 * What a value states of every phantom as its builder makes it: nothing, a `never` member under each phantom key,
 * which stands under every phantom any signature states (the declared keys above). A value a builder made is
 * assignable to the public type its signature returns, and the member, never set, is never read.
 */
export interface Unstated {
	readonly [phantom]: never
	readonly [domain]: never
	readonly [proved]: never
	readonly [generation]: never
	readonly [language]: never
	readonly [lawNamed]: never
	readonly [delivers]: never
	readonly [delta]: never
	readonly [constants]: never
	readonly [literalValue]: never
	readonly [ruleRead]: never
	readonly [unsigned]: never
	readonly [least]: never
	readonly [refused]: never
}

/** A branded value as its builder makes it: the brand, and no phantom stated (Unstated). */
export interface Made extends Built, Unstated {}

/**
 * The claim that a value holds the members Unstated declares, unchecked: they are declared and never set, the one
 * place a runtime value is given members no runtime value holds. (core/brand.ts nominal is the same claim; this module
 * stays below it, as every module imports this one.)
 */
const stated: <V extends object>(value: V) => asserts value is V & Unstated = () => undefined

/**
 * The empty mark, for a builder to spread into a value of a phantom type that carries no brand (a carrier, a
 * relation's handle): nothing at run time, and the value Unstated.
 */
export const unstatedMark: Unstated = (() => {
	const mark = Object.freeze({})
	stated(mark)
	return mark
})()

/**
 * The empty mark law(...)'s copy of a declaration spreads (schema/law-entries.ts lawBuilder): the copy states no name
 * of its own, `never`, under the name its signature states (LawNamed).
 */
export const lawNamedMark: LawNamed<never> = unstatedMark

/** The brand, for a builder to spread into the value it makes: typed Made. */
export const builtMark: Made = (() => {
	const mark: Built = Object.freeze({ [built]: true } as const)
	stated(mark)
	return mark
})()

/** Whether a value carries the brand: a value a builder made, which no parameter's value is. */
export const isBuilt = (value: unknown): value is Built =>
	typeof value === "object" && value !== null && built in value

const field: unique symbol = Symbol("grizzle.field")

/**
 * What the field registry sets on every descriptor it makes, beside the brand (scalar/registry.ts defineDescriptor), a
 * real symbol no other builder sets: a term carries a column and an SQL type as a descriptor does, and is no field, so
 * FieldBase requires this and a term lacks it.
 */
export interface FieldMarked {
	readonly [field]: true
}

/** The field mark, for the field registry to spread into each descriptor it makes. */
export const fieldMark: FieldMarked = Object.freeze({ [field]: true } as const)

export interface Phantom<out Bundle> extends Built {
	readonly [phantom]: Bundle
}
