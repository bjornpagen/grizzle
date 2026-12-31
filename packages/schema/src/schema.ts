/**
 * Schema layers and their members, as free constructors (`g.relation`, `g.inclusion`, ...): every member is a plain
 * value named by the literal its constructor is given, and a layer lists its members, `g.schema("Published",
 * [PublishedForm, ...], [g.inclusion(...), ...])`, or `g.layer("Grading", [Published], relations, statements)` over its
 * bases. The layer's relation names type the rules that read it (rule.ts), so an atom over a relation of no layer below
 * is a type error. Named types (refinements, enumerations, sums) are listed by no layer: each belongs to the lowest
 * layer whose members reach it (desc-of.ts).
 *
 * Every option is a value (`g.hidden`, `g.keyed`, `g.immutable`), never a string; every attribute a member names is a
 * handle of its relation's row (`(r) => [r.test]`), never a string. Each constructor returns a value holding its
 * refusals and, where it holds none, its lowering (value.ts DeclInfo).
 */

import { allReadingAs, readingAs, recordAs, resultAs } from "#schema/claim.ts"
import type * as D from "#schema/desc.ts"
import { languages, volatilities } from "#schema/desc.ts"
import type { Prim, Refined } from "#schema/index.ts"
import { armsLowering, noParams, type ReadLayer, type RuleBody, runRule } from "#schema/query.ts"
import {
	projectionHeading,
	type ProjectedHeading,
	type Projected,
	type Source
} from "#schema/rule.ts"
import type { SourceSpan } from "#schema/span.ts"
import {
	attributesOf,
	type Bool,
	type Decl,
	declInfo,
	type DeclKindOf,
	type Expr,
	expr,
	type FieldType,
	type Field,
	type Heading,
	type StoredHeading,
	type HeadingOf,
	headingOf,
	headingRefusals,
	here,
	leaf,
	type Literals,
	type Lower,
	type Lowered,
	type Lowering,
	lowers,
	type Member,
	type Order,
	memberLocus,
	nonEmptyOf,
	type PgSchemaTarget,
	type Refusal,
	refusedLowering,
	refusedWhen,
	addedOrigin,
	foreignOrigins,
	foreignFields,
	type Row,
	rowOfHeading,
	type SchemaInfo,
	thenLower,
	type PatternTy,
	type Ty,
	typeLocus,
	type Valued,
	valued,
	valueText,
	withinOf,
	type WithinOf,
	writingOf
} from "#schema/value.ts"
import { compareCodePoints } from "#schema/wire.ts"

/** Whether a write refused by a constraint may disclose that a tuple its caller cannot read exists. */
export interface Disclosure {
	readonly disclosure: D.Constraint["disclosure"]
}
export const hidden: Disclosure = { disclosure: "hidden" }
export const disclosed: Disclosure = { disclosure: "disclosed" }

/** Whether a lock group's first insert of a key is its only one. */
export interface FirstInsert {
	readonly firstInsert: D.LockGroup["firstInsert"]
}
export const writeOnce: FirstInsert = { firstInsert: "writeOnce" }
export const anyFirstInsert: FirstInsert = { firstInsert: "any" }

/**
 * How a lock group's writers lock it, over a key of attributes `K`: one lock per key a write holds (`g.keyed`), or one
 * per value of its grain (`g.bulk({ by: ["kind"] })`, a non-empty set of the key's attributes), which a batch write
 * takes exclusively in place of its rows' keys and a write of single keys takes shared beside its key's own.
 */
export interface Locking<K extends string> {
	readonly locking: D.Locking
	readonly grain: ReadonlyArray<K>
}
export const keyed: Locking<never> = { locking: { kind: "keyed" }, grain: [] }
/** A bulk group's grain: the key attributes a batch write locks by, one lock per value it writes. */
export const bulk = <const K extends string>(grain: {
	readonly by: D.NonEmpty<K>
}): Locking<K> => ({
	locking: { kind: "bulk", by: grain.by },
	grain: grain.by
})

/** Whether a lock group's rows are kept for ever, or erasable at a key by its generated erase program. */
export interface Retention {
	readonly retention: D.Retention
}
export const kept: Retention = { retention: { kind: "kept" } }
/** Erasable: `identity` the refinement typing one column of the group's key, `by` the principal who may erase. */
export const erasable = (identity: string, by: string): Retention => ({
	retention: { kind: "erasable", identity, by }
})

/** A declared function's language. */
export interface Language {
	readonly language: D.Fn["language"]
}
export const sql: Language = { language: "sql" }
export const plpgsql: Language = { language: "plpgsql" }

/** A declared function's volatility. */
export interface Volatility {
	readonly volatility: D.Fn["volatility"]
}
export const immutable: Volatility = { volatility: "immutable" }
export const stable: Volatility = { volatility: "stable" }
export const volatile: Volatility = { volatility: "volatile" }

export interface Refinement<
	N extends string,
	B extends Ty,
	V,
	T extends readonly ["refinement", N, B] = readonly ["refinement", N, B]
>
	extends FieldType<T>, Decl {
	readonly name: N
	/** The literal of `value`, of the refinement type: `V` is its base's literal type (a pattern's inferred text type). */
	readonly of: (value: V) => Valued<T>
}

export interface Enumeration<N extends string, Vs extends string, O extends Order> extends Decl {
	readonly name: N
	/** Each value of the enumerated type, by its name: `Kind.value.element`. */
	readonly value: { readonly [V in Vs]: Valued<readonly ["enum", N, O]> }
	/**
	 * Its values' names in declared order, as the host holds them: `Kind.values.includes(text)`. None for an uninhabited
	 * type, whose attributes hold no value, so a relation with one holds no row.
	 */
	readonly values: ReadonlyArray<Vs>
	/**
	 * One value of the enumerated type, as an attribute's type; its literals are its values' names, so an atom binds an
	 * attribute of it to `"draft"` as it binds it to `Kind.value.draft`, a name of no value refused by tsc.
	 */
	readonly one: FieldType<readonly ["enum", N, O]> & Literals<readonly ["enum", N, O], Vs>
	/**
	 * `Role.only(["admin"])`: one value of the enumerated type among `values` alone, as an attribute's type; a value
	 * outside them is refused where it is written, its literals `values`' names. A name of no value does not type-check.
	 */
	readonly only: <const Ws extends Vs>(
		values: readonly [Ws, ...Array<Ws>]
	) => FieldType<readonly ["enum", N, O]> & Literals<readonly ["enum", N, O], Ws>
	/**
	 * `Role.except(["admin"])`: one value of the enumerated type among every value but `values`, as an attribute's
	 * type; written as the values it keeps, in declared order. Leaving none is refused (GZ0102).
	 */
	readonly except: <const Ws extends Vs>(
		values: readonly [Ws, ...Array<Ws>]
	) => FieldType<readonly ["enum", N, O]> & Literals<readonly ["enum", N, O], Exclude<Vs, Ws>>
	/** A set of its values, as an attribute's type, with `.of([...])` for constant set literals. */
	readonly set: FieldType<readonly ["set", N]> & Literals<readonly ["set", N], ReadonlyArray<Vs>>
}

/** An arm's attributes, each a term of its type: what makes a value of the arm, and what its arm in `cases` reads. */
export type ArmTerms<H extends Heading, V extends string> = {
	readonly [K in keyof H & string]: Expr<H[K]["ty"], V>
}

/** The variables a record of terms reads: the union of its values'. */
export type ReadOf<M> = { [K in keyof M]: M[K] extends Expr<Ty, infer V> ? V : never }[keyof M]

/** No key beyond `Allowed`'s: a record inferred as a type parameter is held to its keys, which inference alone does not. */
export type NoExtra<M, Allowed> = { readonly [K in Exclude<keyof M, keyof Allowed>]: never }

/** An enumeration's type tag: the type a sum's tags are. */
export type TagTy = readonly ["enum", string, Order]

/**
 * One field of one arm of a sum-typed attribute of a row, for folds, keys and inclusions:
 * `Allocation.field(t.allocation, "fixed", "perForm")`.
 */
export interface SumFieldTerm<T extends Ty> {
	readonly sumField: true
	readonly cell: Field<Ty, string>
	readonly tag: string
	readonly field: string
	readonly ty: T
	readonly refusals: ReadonlyArray<Refusal>
}

export interface Sum<N extends string, G extends TagTy, A extends Readonly<Record<string, Heading>>>
	extends FieldType<readonly ["sum", N, G]>, Decl {
	readonly name: N
	/** Each arm's attributes, by its tag. */
	readonly arms: A
	/**
	 * Each arm's tag, by its name: the value of the sum's tags enumeration it is (`ShapeTag.value.circle`), compared
	 * with `g.sumTag(value)`: `Shape.tag.circle`.
	 */
	readonly tag: { readonly [K in keyof A & string]: Valued<G> }
	/**
	 * A value of an arm, every attribute of the arm stated: `Shape.make.circle({ radius: r.size })`.
	 */
	readonly make: {
		readonly [K in keyof A & string]: <const M extends ArmTerms<A[K], string>>(
			attributes: M & NoExtra<M, A[K]>
		) => Expr<readonly ["sum", N, G], ReadOf<M>>
	}
	/**
	 * Case analysis of a value of the sum: one arm per arm of the sum, every arm stated (the record's type demands each),
	 * each a term of one type over the arm's attributes, which only its own arm reads (an arm's attribute outside its arm
	 * would be a value that may be absent): `Shape.cases(shape, { circle: (c) => c.radius, square: (s) => s.side })`. Over
	 * a sum of no arm (itself refused, GZ0101) it is refused too, and never lowers.
	 */
	readonly cases: <
		T extends Exclude<Ty, readonly ["free"]>,
		V extends string = never,
		W extends string = never
	>(
		subject: Expr<readonly ["sum", N, G], V>,
		arms: { readonly [K in keyof A & string]: (arm: ArmTerms<A[K], V>) => Expr<T, W> }
	) => Expr<T, V | W>
	/**
	 * A cell's arm, read as a source (v1's `Variant.arm`): `QtiValue.arm(c.value, "float")` holds one tuple, the arm's
	 * attributes, where the cell is of that arm, and none where it is of another, so a rule reading it matches only
	 * rows of the arm (`r.vars({ f: QtiValue.arm(c.value, "float") })`, `r.atom(QtiValue.arm(c.value, "float"), { value:
	 * f.value })`). The cell's terms are read by the atom, so the rule binds them before it.
	 */
	readonly arm: <K extends keyof A & string, V extends string>(
		cell: Expr<readonly ["sum", N, G], V>,
		tag: K
	) => Source<never, A[K], V>
	/**
	 * One field of one arm of a sum-typed column on a row, for folds, partial keys, and inclusions:
	 * `Allocation.field(t.allocation, "fixed", "perForm")`.
	 */
	readonly field: <const K extends keyof A & string, const F extends keyof A[K] & string>(
		cell: Field<readonly ["sum", N, G], string>,
		tag: K,
		field: F
	) => SumFieldTerm<A[K][F]["ty"]>
}

const refinementOf = <
	const N extends string,
	B extends Ty,
	V,
	W extends object,
	T extends readonly ["refinement", N, B]
>(
	span: SourceSpan,
	name: N,
	base: FieldType<B> & Literals<B, V> & W,
	ty: T,
	check:
		| { readonly kind: "none" }
		| { readonly kind: "check"; readonly predicate: Expr<Bool, never> }
): Refinement<N, B, V, T> & WithinOf<W> => {
	const decl = declInfo(
		"refinement",
		typeLocus,
		name,
		span,
		[...base.refusals, ...(check.kind === "check" ? check.predicate.refusals : [])],
		lowers((l) => ({
			kind: "refinement",
			node: l.spanned(
				{
					name,
					base: base.type(l),
					check:
						check.kind === "none"
							? { kind: "none" }
							: { kind: "check", predicate: check.predicate.expr(l) }
				},
				span
			)
		}))
	)
	const ref: Decl = { decl }
	const refined: Refinement<N, B, V, T> = {
		name,
		decl,
		refusals: [],
		ty,
		type: (l) => ({ kind: "refinement", name: l.ref(ref) }),
		of: (value) => {
			const inner = base.of(value)
			const type = (l: Lower): D.Type => ({ kind: "refinement", name: l.ref(ref) })
			return valued(
				{ ty, type },
				(l) => ({ kind: "typed", type: type(l), text: valueText(inner.value(l)) }),
				inner.refusals
			)
		}
	}
	return Object.assign(refined, withinOf(base))
}

/**
 * `g.refinement("UserId", g.str.matching(...))`: a type of its base's values, named, stating the byte bound its base
 * states (a refinement of `g.str.bytes(803)` is a Within<803>).
 */
export const refinement = <
	const N extends string,
	B extends Exclude<Ty, PatternTy>,
	V,
	W extends object
>(
	name: N,
	base: FieldType<B> & Literals<B, V> & W
): Refinement<N, B, V> & WithinOf<W> =>
	refinementOf(here(), name, base, ["refinement", name, base.ty], { kind: "none" })

/** A refinement whose values also meet `check`, a predicate over the value, a term of its base's type. */
export const checkedRefinement = <
	const N extends string,
	B extends Exclude<Ty, PatternTy>,
	V,
	W extends object
>(
	name: N,
	base: FieldType<B> & Literals<B, V> & W,
	check: (value: Expr<B, never>) => Expr<Bool, never>
): Refinement<N, B, V, readonly ["refinement", N, B] & { readonly checked: true }> &
	WithinOf<W> => {
	const baseTuple: readonly ["refinement", N, B] = ["refinement", name, base.ty]
	const checkedTy = Object.assign(baseTuple, { checked: true } as const)
	return refinementOf(here(), name, base, checkedTy, {
		kind: "check",
		predicate: check(leaf(base.ty, { kind: "value" }))
	})
}

const enumerationOf = <const N extends string, const Vs extends string, O extends Order>(
	span: SourceSpan,
	name: N,
	values: ReadonlyArray<Vs>,
	order: O
): Enumeration<N, Vs, O> => {
	const decl = declInfo(
		"enumeration",
		typeLocus,
		name,
		span,
		refusedWhen(
			new Set(values).size !== values.length,
			"GZ0104",
			span,
			`enumerated type ${name} names a value twice`
		),
		lowers((l) => ({
			kind: "enumeration",
			node: l.spanned(
				{
					name,
					values:
						order === "ordered"
							? { kind: "ordered", values: [...values] }
							: { kind: "unordered", values: [...values] }
				},
				span
			)
		}))
	)
	const ref: Decl = { decl }
	const ty: readonly ["enum", N, O] = ["enum", name, order]
	const member = (v: Vs): Valued<readonly ["enum", N, O]> =>
		valued(
			{ ty, type: (l) => ({ kind: "enum", name: l.ref(ref), only: { kind: "every" } }) },
			(l) => ({
				kind: "typed",
				text: v,
				type: { kind: "enum", name: l.ref(ref), only: { kind: "every" } }
			}),
			refusedWhen(
				!values.includes(v),
				"GZ0102",
				here(),
				`${v} is no value of the enumerated type ${name}`
			)
		)
	/** The values `kept` of those `named` (by `only` or `except`): written as `some`, at least one. */
	const subset = (
		form: "only" | "except",
		named: ReadonlyArray<string>,
		retained: ReadonlyArray<Vs>,
		at: SourceSpan
	): FieldType<readonly ["enum", N, O]> & Literals<readonly ["enum", N, O], Vs> => {
		const [first, ...rest] = retained
		return {
			ty,
			refusals: [
				...refusedWhen(
					named.some((v) => !values.some((w) => w === v)),
					"GZ0102",
					at,
					`${name}.${form} names a value of no value of ${name}`
				),
				...refusedWhen(
					new Set(named).size !== named.length,
					"GZ0104",
					at,
					`${name}.${form} names a value twice`
				),
				...refusedWhen(
					first === undefined,
					"GZ0102",
					at,
					`${name}.${form} leaves no value of ${name}`
				)
			],
			type: (l) => ({
				kind: "enum",
				name: l.ref(ref),
				only: first === undefined ? { kind: "every" } : { kind: "some", values: [first, ...rest] }
			}),
			of: member
		}
	}
	const setType: FieldType<readonly ["set", N]> = {
		ty: ["set", name],
		refusals: [],
		type: (l) => ({ kind: "set", enumeration: l.ref(ref) })
	}
	const setOf = (chosen: ReadonlyArray<Vs>): Valued<readonly ["set", N]> => {
		const at = here()
		const given: unknown = chosen
		const isArr = Array.isArray(given)
		const list: ReadonlyArray<string> = isArr ? chosen : []
		const sorted = list.toSorted(compareCodePoints)
		return valued(
			setType,
			(l) => ({
				kind: "typed",
				type: { kind: "set", enumeration: l.ref(ref) },
				text: JSON.stringify(sorted)
			}),
			[
				...refusedWhen(!isArr, "GZ0102", at, `${name}.set.of takes an array of values of ${name}`),
				...refusedWhen(
					list.some((v) => !values.some((w) => w === v)),
					"GZ0102",
					at,
					`${name}.set.of names a value of no value of ${name}`
				),
				...refusedWhen(
					new Set(list).size !== list.length,
					"GZ0104",
					at,
					`${name}.set.of names a value twice`
				)
			]
		)
	}
	return {
		name,
		decl,
		value: recordOf(values.map((v) => [v, member(v)] as const)),
		values,
		one: {
			ty,
			refusals: [],
			type: (l) => ({ kind: "enum", name: l.ref(ref), only: { kind: "every" } }),
			of: member
		},
		only: (chosen) => subset("only", chosen, chosen, here()),
		except: (dropped) =>
			subset(
				"except",
				dropped,
				values.filter((v) => !dropped.some((d) => d === v)),
				here()
			),
		set: {
			...setType,
			of: setOf
		}
	}
}

/** The empty set of values of `enumeration`: a constant set value usable in expressions and `g.constant` tuples. */
export const emptySet = <N extends string, Vs extends string, O extends Order>(
	enumeration: Enumeration<N, Vs, O>
): Valued<readonly ["set", N]> => {
	const at = here()
	const given: unknown = enumeration
	if (typeof given === "object" && given !== null) {
		const setObj: unknown = Reflect.get(given, "set")
		if (typeof setObj === "object" && setObj !== null) {
			const ofFn: unknown = Reflect.get(setObj, "of")
			if (typeof ofFn === "function") {
				return enumeration.set.of([])
			}
		}
	}
	const fallbackType: FieldType<readonly ["set", N]> = {
		ty: recordAs<readonly ["set", N]>(["set", ""]),
		refusals: [],
		type: () => ({ kind: "set", enumeration: "" })
	}
	return valued(
		fallbackType,
		() => ({ kind: "typed", type: { kind: "set", enumeration: "" }, text: "[]" }),
		refusedWhen(true, "GZ0102", at, "g.emptySet takes an enumerated type")
	)
}

/** An enumerated type whose values are ordered as listed; of no value, a type no value inhabits. */
export const enumeration = <const N extends string, const Vs extends string>(
	name: N,
	values: ReadonlyArray<Vs>
): Enumeration<N, Vs, "ordered"> => enumerationOf(here(), name, values, "ordered")

/** An enumerated type whose values have no order; of no value, a type no value inhabits. */
export const unorderedEnumeration = <const N extends string, const Vs extends string>(
	name: N,
	values: ReadonlyArray<Vs>
): Enumeration<N, Vs, "unordered"> => enumerationOf(here(), name, values, "unordered")

/**
 * A sum type: one of its arms, each its tag and attributes. Its tags are an enumeration's values, each the tag of
 * exactly one arm (`arms` has a key for each value and no other), and its order is the enumeration's (v1's
 * g.variant(name, tagEnum, arms)): `g.sum("Shape", ShapeTag, { circle: { radius: g.int4 }, square: { side: g.int4 } })`.
 */
/** An arm's check: none, or a predicate over the arm's attributes every value of the arm holds. */
export type ArmCheck<H extends Heading> =
	| { readonly kind: "none" }
	| { readonly kind: "check"; readonly predicate: (arm: Row<H>) => Expr<Bool, never> }

/** An arm every value of holds. */
export const noCheck: { readonly kind: "none" } = { kind: "none" }

/** `g.armCheck((a) => g.le(a.least, a.greatest))`: a predicate over the arm's attributes, which the database checks. */
export const armCheck = <H extends Heading>(
	predicate: (arm: Row<H>) => Expr<Bool, never>
): { readonly kind: "check"; readonly predicate: (arm: Row<H>) => Expr<Bool, never> } => ({
	kind: "check",
	predicate
})

/**
 * An arm's check as its caller gave it: `g.noCheck`, `g.armCheck(...)`, or nothing a check is (a JavaScript
 * caller's omitted or malformed argument), refused where the sum is declared, never read as unchecked.
 */
type GivenCheck = ArmCheck<Heading> | { readonly kind: "absent" }

const givenCheck = (checks: unknown, tag: string): GivenCheck => {
	const c: unknown =
		typeof checks === "object" && checks !== null ? Reflect.get(checks, tag) : undefined
	if (typeof c !== "object" || c === null) {
		return { kind: "absent" }
	}
	const kind: unknown = Reflect.get(c, "kind")
	const predicate: unknown = Reflect.get(c, "predicate")
	return kind === "none"
		? noCheck
		: kind === "check" && typeof predicate === "function"
			? armCheck(recordAs<(arm: Row<Heading>) => Expr<Bool, never>>(predicate))
			: { kind: "absent" }
}

export const sum = <
	const N extends string,
	E extends string,
	Vs extends string,
	O extends Order,
	const A extends { readonly [K in Vs]: Heading }
>(
	name: N,
	tags: Enumeration<E, Vs, O>,
	arms: A & NoExtra<A, { readonly [K in Vs]: Heading }>,
	checks: { readonly [K in keyof A & string]: ArmCheck<A[K]> }
): Sum<N, readonly ["enum", E, O], A> => {
	const span = here()
	const heads: Readonly<Record<string, Heading>> = arms
	/**
	 * Each arm with its check's refusals and lowering; an arm `checks` states no check of (a JavaScript caller's omitted
	 * or malformed argument) is refused GZ0103, naming the sum and the arm, never read as unchecked.
	 */
	const withChecks = Object.entries(heads).map(([tag, fields]) => {
		const c = givenCheck(checks, tag)
		if (c.kind === "absent") {
			return {
				tag,
				fields,
				refusals: refusedWhen(
					true,
					"GZ0103",
					span,
					`${name}'s arm ${tag} states no check: write g.armCheck((a) => ...) or g.noCheck`
				),
				check: (): D.Check => ({ kind: "none" })
			}
		}
		if (c.kind === "none") {
			return { tag, fields, refusals: [], check: (): D.Check => ({ kind: "none" }) }
		}
		const row = rowOfHeading(fields, (attribute) => ({ kind: "field", attribute }))
		const p = c.predicate(row)
		return {
			tag,
			fields,
			refusals: [
				...p.refusals,
				...foreignFields(p, row, span, `the check of ${name}'s arm ${tag}`),
				...foreignOrigins([p], [], span, `the check of ${name}'s arm ${tag}`)
			],
			check: (l: Lower): D.Check => ({ kind: "check", predicate: p.expr(l) })
		}
	})
	const entries = nonEmptyOf(withChecks)
	const decl = declInfo(
		"sum",
		typeLocus,
		name,
		span,
		[
			...Object.entries(heads).flatMap(([tag, fields]) =>
				headingRefusals(fields, span, `${name}'s arm ${tag}`)
			),
			...withChecks.flatMap((c) => c.refusals),
			...refusedWhen(
				entries.kind === "empty",
				"GZ0101",
				span,
				`sum type ${name} needs at least one arm`
			)
		],
		entries.kind === "nonEmpty"
			? lowers((l) => {
					const arm = (a: (typeof withChecks)[number]): D.SumArm => ({
						tag: a.tag,
						attributes: Object.entries(a.fields).map(([n, t]) => ({ name: n, type: t.type(l) })),
						check: a.check(l)
					})
					const [first, ...rest] = entries.items
					return {
						kind: "sum",
						node: l.spanned({ name, tags: l.ref(tags), arms: [arm(first), ...rest.map(arm)] }, span)
					}
				})
			: refusedLowering
	)
	const ref: Decl = { decl }
	const sumTy: readonly ["sum", N, readonly ["enum", E, O]] = ["sum", name, tags.one.ty]
	const cases = (
		subject: Expr<Ty, string>,
		bodies: Readonly<Record<string, (arm: never) => Expr<Ty, string>>>
	): Expr<Ty, string> => {
		const callSite = here()
		const stated = Object.entries(heads).flatMap(([tag, fields]) => {
			const body = bodies[tag]
			const attributes = Object.fromEntries(
				Object.entries(fields).map(([attribute, t]) => [
					attribute,
					expr(
						t.ty,
						(l) => ({ kind: "sumAttribute", arg: subject.expr(l), tag, attribute }),
						[subject],
						[],
						[]
					)
				])
			)
			return body === undefined ? [] : [{ tag, value: body(recordAs(attributes)) }]
		})
		const values = nonEmptyOf(stated)
		const operands = [subject, ...stated.map((a) => a.value)]
		return values.kind === "nonEmpty"
			? expr(
					values.items[0].value.ty,
					(l) => {
						const [first, ...rest] = values.items
						const arm = (a: (typeof stated)[number]): D.CaseArm => ({
							tag: a.tag,
							value: a.value.expr(l)
						})
						return { kind: "cases", subject: subject.expr(l), arms: [arm(first), ...rest.map(arm)] }
					},
					operands,
					[],
					[]
				)
			: expr(
					sumTy,
					(l) => subject.expr(l),
					operands,
					[],
					[{ code: "GZ0101", span: callSite, message: `cases over ${name}, a sum of no arm` }]
				)
	}
	const make =
		(tag: string, fields: Heading) =>
		(attributes: Readonly<Record<string, Expr<Ty, string>>>): Expr<Ty, string> => {
			const stated = Object.keys(fields).flatMap((a) => {
				const value = attributes[a]
				return value === undefined ? [] : [[a, value] as const]
			})
			return expr(
				sumTy,
				(l) => ({
					kind: "sumMake",
					sum: l.ref(ref),
					tag,
					attributes: stated.map(([a, value]) => ({ name: a, value: value.expr(l) }))
				}),
				stated.map(([, value]) => value),
				[],
				[]
			)
		}
	return {
		name,
		decl,
		refusals: [],
		ty: sumTy,
		type: (l) => ({ kind: "sum", name: l.ref(ref) }),
		arms,
		make: recordAs(
			Object.fromEntries(Object.entries(heads).map(([tag, fields]) => [tag, make(tag, fields)]))
		),
		cases: (subject, bodies) => resultAs(cases(subject, bodies)),
		arm: (cell, tag) => {
			const callSite = here()
			const fields = heads[tag]
			return recordAs({
				relations: [],
				heading: fields ?? {},
				reads: [cell],
				origins: cell.origins,
				refusals: [
					...cell.refusals,
					...refusedWhen(fields === undefined, "GZ0103", callSite, `${name} has no arm ${tag}`)
				],
				source: (l: Lower): D.Source => ({ kind: "sumArm", cell: cell.expr(l), tag })
			})
		},
		field: (cell, tag, fieldName) => {
			const callSite = here()
			const fields = heads[tag]
			const f = fields?.[fieldName]
			return recordAs({
				sumField: true as const,
				cell,
				tag,
				field: fieldName,
				ty: f?.ty ?? (["free"] as const),
				refusals: [
					...cell.refusals,
					...refusedWhen(fields === undefined, "GZ0103", callSite, `${name} has no arm ${tag}`),
					...refusedWhen(
						fields !== undefined && f === undefined,
						"GZ0103",
						callSite,
						`${name}.${tag} has no field ${fieldName}`
					)
				]
			})
		},
		tag: recordAs(tags.value)
	}
}

const member = (
	kind: DeclKindOf,

	name: string,
	span: SourceSpan,
	refusals: ReadonlyArray<Refusal>,
	lowering: Lowering<Lowered>
): Member => ({
	member: true,
	decl: declInfo(kind, memberLocus, name, span, refusals, lowering)
})

/**
 * How a relation is written: insert-only, mutable within a lock group, or not at all (a derived or constant relation,
 * or one imported from another installation's publication).
 */
export type Mode = "insertOnly" | "mutable" | "derived" | "imported"

/**
 * What a change writes, and a source a rule's atom reads: a relation, or one of a den root's request relations
 * (flow.ts `requests`, `requestsOf`), which no layer declares. `target` is the change's target it lowers to.
 */
export interface Target<N extends string, H extends Heading, M extends Mode> extends Source<
	N,
	H,
	never
> {
	readonly name: string
	readonly mode: M
	readonly target: (l: Lower) => D.Change["target"]
}

/** A relation, base, derived or constant: a member, and a source a rule's atom reads. */
export interface Relation<N extends string, H extends Heading, M extends Mode>
	extends Target<N, H, M>, Member {
	readonly name: N
	/** Its row: each attribute's field, for predicates and handles over it. */
	readonly row: Row<H>
	/** Its key's attributes, in order. */
	readonly key: ReadonlyArray<keyof H & string>
	readonly narrow: (predicate: (row: Row<H>) => Expr<Bool, never>) => Selected<H>
}

/** A key's attributes: at least one field of the relation's row, in order. */
export type KeyOf<H extends Heading> = (
	row: Row<H>
) => readonly [Field<Ty, keyof H & string>, ...Array<Field<Ty, keyof H & string>>]

const isFieldOf = (row: object, f: unknown): boolean => Object.values(row).includes(f)

/** An attribute a caller's callback read of a row that lacks it (rowProbe), named so its refusal can say which. */
class Unheld {
	readonly unheld: string
	constructor(unheld: string) {
		this.unheld = unheld
	}
}

/**
 * `row` as a caller's callback reads it: each attribute it holds as itself, and one it lacks (a key column a
 * publication omits, read by a JavaScript caller tsc does not see) as an Unheld naming it, so attributesNamed refuses
 * it by name instead of a TypeError on the `undefined` a plain row reads.
 */
export const rowProbe = <R extends object>(row: R): R =>
	new Proxy(row, {
		get: (target, key, receiver) =>
			typeof key === "string" && !Object.hasOwn(target, key) && !(key in Object.prototype)
				? new Unheld(key)
				: Reflect.get(target, key, receiver)
	})

/** What a field a callback gave that is no attribute of its row reads as in a refusal. */
const strayName = (f: unknown): string =>
	f instanceof Unheld
		? `${f.unheld}, which it does not hold`
		: typeof f === "object" && f !== null && typeof Reflect.get(f, "attribute") === "string"
			? `${Reflect.get(f, "attribute")}, an attribute of another relation`
			: `${f === null ? "null" : typeof f}, no attribute`

/**
 * The attributes `fields` name, with the refusals of a value that is no attribute of `row` (another row's, one it
 * lacks, or no field at all) or of one named twice.
 */
export const attributesNamed = (
	row: object,
	fields: ReadonlyArray<Field<Ty, string>>,
	span: SourceSpan,
	what: string
): { readonly attributes: ReadonlyArray<string>; readonly refusals: ReadonlyArray<Refusal> } => {
	const attributes = fields.flatMap((f) => (isFieldOf(row, f) ? [f.attribute] : []))
	return {
		attributes,
		refusals: [
			...fields.flatMap((f) =>
				refusedWhen(!isFieldOf(row, f), "GZ0103", span, `${what} names ${strayName(f)}`)
			),
			...refusedWhen(
				new Set(attributes).size !== attributes.length,
				"GZ0104",
				span,
				`${what} names an attribute twice`
			)
		]
	}
}

export const fieldRow = <H extends Heading>(heading: H): Row<H> =>
	rowOfHeading(heading, (attribute) => ({ kind: "field", attribute }))

/** A declared key's attributes, or the engine's to infer (a derived relation's alone). */
type KeyGiven<H extends Heading, K extends D.DerivedKey> = K extends {
	readonly kind: "declared"
}
	? { readonly kind: "declared"; readonly key: (row: Row<H>) => ReadonlyArray<Field<Ty, string>> }
	: { readonly kind: "inferred" }

export const relationValue = <
	N extends string,
	H extends Heading,
	M extends Mode,
	K extends D.DerivedKey
>(
	span: SourceSpan,
	name: N,
	heading: H,
	mode: M,
	key: KeyGiven<H, K>,
	refusals: ReadonlyArray<Refusal>,
	definition: Lowering<(l: Lower, key: K) => D.Definition>
): Relation<N, H, M> => {
	const row = fieldRow(heading)
	const k =
		key.kind === "declared"
			? attributesNamed(row, key.key(rowProbe(row)), span, `relation ${name}'s key`)
			: { attributes: [], refusals: [] }
	const ks = nonEmptyOf(k.attributes)
	const keyLowering: Lowering<K> =
		key.kind === "inferred"
			? { kind: "lowers", lower: () => recordAs<K>({ kind: "inferred" }) }
			: ks.kind === "nonEmpty"
				? ((attributes: D.NonEmpty<string>) => ({
						kind: "lowers" as const,
						lower: () => recordAs<K>({ kind: "declared", attributes })
					}))(ks.items)
				: { kind: "refused" }
	const self: Relation<N, H, M> = {
		member: true,
		name,
		heading,
		mode,
		row,
		key: k.attributes.filter((a): a is keyof H & string => Object.hasOwn(heading, a)),
		narrow: (predicate) => ({ relation: self, where: [predicate(row)] }),
		relations: [name],
		reads: [],
		origins: [],
		refusals: [],
		source: (l) => ({ kind: "relation", name: l.ref(self) }),
		target: (l) => ({ kind: "relation", name: l.ref(self) }),
		decl: declInfo(
			"relation",
			memberLocus,
			name,
			span,
			[
				...k.refusals,
				...refusedWhen(
					key.kind === "declared" && ks.kind === "empty",
					"GZ0101",
					span,
					`relation ${name}'s key needs at least one attribute`
				),
				...refusals
			],
			keyLowering.kind === "lowers" && definition.kind === "lowers"
				? ((keyOf: (l: Lower) => K, define: (l: Lower) => (l: Lower, key: K) => D.Definition) =>
						lowers((l) => ({
							kind: "relation",
							node: l.spanned({ name, definition: define(l)(l, keyOf(l)) }, span)
						})))(keyLowering.lower, definition.lower)
				: refusedLowering
		)
	}
	return self
}

export type Declared = Extract<D.DerivedKey, { readonly kind: "declared" }>

/** A base relation's definition: its attributes in declared order, each with how it is written, and its key. */
const baseLowering = <H extends Heading>(
	heading: H,
	span: SourceSpan,
	name: string,
	writeMode: (l: Lower) => D.WriteMode
): {
	readonly refusals: ReadonlyArray<Refusal>
	readonly definition: Lowering<(l: Lower, key: Declared) => D.Definition>
} => {
	const h = headingOf(heading, span, `relation ${name}`)
	return {
		refusals: h.refusals,
		definition:
			h.entries.kind === "nonEmpty"
				? ((entries: HeadingOf) => ({
						kind: "lowers" as const,
						lower:
							() =>
							(l: Lower, key: Declared): D.Definition => {
								const [[first, firstSpec], ...rest] = entries
								const attribute = (n: string, spec: FieldType<Ty>): D.BaseAttribute => ({
									name: n,
									type: spec.type(l),
									writing: writingOf(spec, l)
								})
								return {
									kind: "base",
									key: key.attributes,
									writeMode: writeMode(l),
									attributes: [
										attribute(first, firstSpec),
										...rest.map(([n, s]) => attribute(n, s))
									]
								}
							}
					}))(h.entries.items)
				: { kind: "refused" }
	}
}

const baseRelation = <N extends string, H extends Heading, M extends "insertOnly" | "mutable">(
	span: SourceSpan,
	name: N,
	heading: H,
	mode: M,
	key: KeyOf<H>,
	writeMode: (l: Lower) => D.WriteMode
): Relation<N, H, M> => {
	const b = baseLowering(heading, span, name, writeMode)
	return relationValue<N, H, M, Declared>(
		span,
		name,
		heading,
		mode,
		{ kind: "declared", key },
		b.refusals,
		b.definition
	)
}

/**
 * `g.added(Package)`, an update program's atom source: the tuples of `relation` now that were not in it before the
 * call. In a stratum's changes (and lets), now is the state the strata before it left, so a later stratum reads what an
 * earlier one wrote; in a read-back, the state after the last stratum, so a read-back answers what the whole call
 * added. A stored relation's alone: a derived relation is no one's to add to.
 */
export const added = <N extends string, H extends Heading>(
	relation: Relation<N, H, "insertOnly" | "mutable">
): Source<N, H, never> => ({
	relations: [relation.name],
	heading: relation.heading,
	reads: [],
	origins: [addedOrigin],
	refusals: [],
	source: (l) => ({ kind: "added", relation: l.ref(relation) })
})

/** `g.relation("Item", { id: ItemId, title: g.str.bytes(200) }, (r) => [r.id])`: insert-only, on its own clock. */
export const relation = <const N extends string, const H extends StoredHeading>(
	name: N,
	heading: H,
	key: KeyOf<H>
): Relation<N, H, "insertOnly"> =>
	baseRelation(here(), name, heading, "insertOnly", key, () => ({
		kind: "insertOnly",
		clock: { kind: "own" }
	}))

/** An insert-only relation on its lock group's clock: its key leads with the group's key, its stamps share the group's head. */
export const relationUnder = <const N extends string, const H extends StoredHeading>(
	group: LockGroup,
	name: N,
	heading: H,
	key: KeyOf<H>
): Relation<N, H, "insertOnly"> =>
	baseRelation(here(), name, heading, "insertOnly", key, (l) => ({
		kind: "insertOnly",
		clock: { kind: "group", lockGroup: l.ref(group) }
	}))

/** A relation mutable within its lock group, whose key its key leads with. */
export const mutable = <const N extends string, const H extends StoredHeading>(
	group: LockGroup,
	name: N,
	heading: H,
	key: KeyOf<H>
): Relation<N, H, "mutable"> =>
	baseRelation(here(), name, heading, "mutable", key, (l) => ({
		kind: "mutable",
		lockGroup: l.ref(group)
	}))

/**
 * The rule of a derived relation or a denial reads relations of any layer in tsc (a member cannot name the layer
 * that lists it); describing refuses a relation the listing layer does not reach, naming both (desc-of.ts, GZ0105).
 */
type MemberRule<Tags> = RuleBody<string, object, Tags>

/**
 * A derived relation: its rules' union, the relation its first rule's projection heads (each later rule projects that
 * heading; the engine refuses one that does not, RulesOfDifferentHeadings). `rule` adds a rule, as a query's does.
 */
export interface Derived<N extends string, Tags> extends Relation<
	N,
	ProjectedHeading<Tags>,
	"derived"
> {
	readonly rule: (body: MemberRule<NoInfer<Tags>>) => Derived<N, Tags>
}

const derivedValue = <N extends string, Tags extends object, K extends D.DerivedKey>(
	span: SourceSpan,
	name: N,
	arms: D.NonEmpty<Projected<Tags>>,
	key: KeyGiven<ProjectedHeading<Tags>, K>
): Derived<N, Tags> => {
	const [first] = arms
	const columns = projectionHeading(first)
	const h = headingOf(columns, span, `derived relation ${name}`)
	const derivedRelation = relationValue<N, ProjectedHeading<Tags>, "derived", K>(
		span,
		name,
		columns,
		"derived",
		key,
		[...arms.flatMap((a) => a.refusals), ...h.refusals],
		h.entries.kind === "nonEmpty"
			? ((entries: HeadingOf) =>
					thenLower(armsLowering(arms), (_, rules) => (l: Lower, k: K): D.Definition => ({
						kind: "derived",
						key: k,
						heading: attributesOf(entries, l),
						body: { kind: "rules", arms: rules },
						gates: []
					})))(h.entries.items)
			: { kind: "refused" }
	)
	return {
		...derivedRelation,
		rule: (body) =>
			derivedValue<N, Tags, K>(span, name, [...arms, runRule(noParams.scope, body)], key)
	}
}

/**
 * `g.derivedRelation("OutlineRoots", (r) => ...)`: the tuples of a rule, and with `.rule((r) => ...)` of each further rule
 * (their union). Its heading is its projection's; its key the
 * one minimal key the engine proves of its body, refused where the body proves none or several, or a composite one
 * whose order nothing fixes (then `g.derivedRelationKeyed` states it).
 */
export const derivedRelation = <const N extends string, Tags extends object>(
	name: N,
	body: MemberRule<Tags>
): Derived<N, Tags> =>
	derivedValue(here(), name, [runRule(noParams.scope, body)], { kind: "inferred" })

/** A derived relation whose key its author declares: a minimal key its body proves, which the engine checks. */
export const derivedRelationKeyed = <const N extends string, Tags extends object>(
	name: N,
	body: MemberRule<Tags>,
	key: KeyOf<ProjectedHeading<Tags>>
): Derived<N, Tags> =>
	derivedValue<N, Tags, Declared>(here(), name, [runRule(noParams.scope, body)], {
		kind: "declared",
		key
	})

/** A constant relation's tuple: each attribute a value of its type. */
export type ConstantTuple<H extends Heading> = { readonly [K in keyof H]: Valued<H[K]["ty"]> }

/**
 * A constant relation: its key's attributes `K` stated in its type, so a lookup by its key (`g.constantHas`,
 * `g.constantAt`) binds exactly them.
 */
export interface Constant<
	N extends string,
	H extends Heading,
	K extends keyof H & string
> extends Relation<N, H, "derived"> {
	readonly lookupKey: readonly [K, ...Array<K>]
}

/**
 * `g.constant("Featured", { standard: StandardId }, (r) => [r.standard], [{ standard: StandardId.of("...") }])`: a
 * derived relation of fixed tuples, its key declared.
 */
export const constant = <
	const N extends string,
	const H extends StoredHeading,
	K extends keyof H & string
>(
	name: N,
	heading: H,
	key: (row: Row<H>) => readonly [Field<Ty, K>, ...Array<Field<Ty, K>>],
	tuples: ReadonlyArray<ConstantTuple<H>>
): Constant<N, H, K> => {
	const span = here()
	/** The values heading is a set: written in canonical order, each tuple's values moved with it (desc.ts `values`). */
	const ordered: H = recordAs(
		Object.fromEntries(Object.entries(heading).toSorted(([a], [b]) => compareCodePoints(a, b)))
	)
	const attributes = Object.keys(ordered)
	const cells = tuples.map((t) => attributes.map((a): Valued<Ty> | undefined => t[a]))
	const h = headingOf(ordered, span, `relation ${name}`)
	const constantRelation = relationValue<N, H, "derived", Declared>(
		span,
		name,
		ordered,
		"derived",
		{ kind: "declared", key },
		[
			...h.refusals,
			...cells.flatMap((row) => row.flatMap((c) => (c === undefined ? [] : c.refusals))),
			...refusedWhen(
				cells.some((row) => row.includes(undefined)),
				"GZ0103",
				span,
				`a tuple of ${name} lacks a value of an attribute`
			)
		],
		h.entries.kind === "nonEmpty"
			? ((entries: HeadingOf) => ({
					kind: "lowers" as const,
					lower:
						() =>
						(l: Lower, k: Declared): D.Definition => ({
							kind: "derived",
							key: k,
							heading: attributesOf(entries, l),
							body: l.spanned(
								{
									kind: "values",
									heading: attributesOf(entries, l),
									tuples: cells.map((row) =>
										row.flatMap((c) => (c === undefined ? [] : [c.value(l)]))
									)
								},
								span
							),
							gates: []
						})
				}))(h.entries.items)
			: { kind: "refused" }
	)
	const [first, ...rest] = key(constantRelation.row)
	return Object.assign(constantRelation, {
		lookupKey: [first.attribute, ...rest.map((f) => f.attribute)] as const
	})
}

export interface LockGroup extends Member {
	readonly name: string
}

/** `g.lockGroup("BuyerGroup", { buyer: BuyerId }, g.anyFirstInsert, g.keyed, g.kept)`. */
export const lockGroup = <const N extends string, const H extends Heading>(
	name: N,
	key: H,
	firstInsert: FirstInsert,
	locking: Locking<keyof H & string>,
	retention: Retention
): LockGroup => {
	const span = here()
	const h = headingOf(key, span, `lock group ${name}'s key`)
	return {
		name,
		...member(
			"lockGroup",
			name,
			span,
			h.refusals,
			h.entries.kind === "nonEmpty"
				? ((items: HeadingOf) =>
						lowers((l) => ({
							kind: "lockGroup",
							node: l.spanned(
								{
									name,
									key: attributesOf(items, l),
									firstInsert: firstInsert.firstInsert,
									locking: locking.locking,
									retention: retention.retention
								},
								span
							)
						})))(h.entries.items)
				: refusedLowering
		)
	}
}

/** A call's arguments: a term of each declared argument's type. */
export type ArgsOf<A extends Heading> = { readonly [K in keyof A]: Expr<A[K]["ty"], string> }

const argumentsOf = (
	args: Heading,
	given: Readonly<Record<string, Expr<Ty, string>>>,
	l: Lower
): ReadonlyArray<D.Argument> =>
	Object.keys(args).flatMap((name) => {
		const v = given[name]
		return v === undefined ? [] : [{ name, value: v.expr(l) }]
	})

/** A call's refusals: an argument the function declares and the call lacks, or one it does not declare. */
const callRefusals = (
	fnName: string,
	args: Heading,
	given: Readonly<Record<string, Expr<Ty, string>>>,
	span: SourceSpan
): ReadonlyArray<Refusal> => [
	...Object.keys(args).flatMap((a) =>
		refusedWhen(
			!Object.hasOwn(given, a),
			"GZ0103",
			span,
			`the call of ${fnName} lacks its argument ${a}`
		)
	),
	...Object.keys(given).flatMap((a) =>
		refusedWhen(!Object.hasOwn(args, a), "GZ0103", span, `${fnName} takes no argument ${a}`)
	)
]

/** A declared scalar function: a member, and its calls. */
export interface ScalarFn<A extends Heading, T extends Ty> extends Member {
	readonly name: string
	readonly call: <const G extends ArgsOf<A>>(args: G) => Expr<T, VarsOfArgs<G>>
}

/** A declared set-returning function: a member, and its calls, each a source an atom reads. */
export interface RelationFn<A extends Heading, H extends Heading> extends Member {
	readonly name: string
	readonly call: <const G extends ArgsOf<A>>(args: G) => Source<never, H, VarsOfArgs<G>>
}

type VarsOfArgs<G> = {
	[K in keyof G]: G[K] extends Expr<Ty, infer V> ? V : never
}[keyof G]

/**
 * A function's language or volatility as a JavaScript caller gave it: one of the surface's values (`g.sql`,
 * `g.immutable`, ...), or refused GZ0102 naming the function, the argument and what was given (a bare "sql" or
 * "volatile" from an untyped caller), never written as a word the description does not hold.
 */
const givenWord = (
	span: SourceSpan,
	fn: string,
	argument: string,
	forms: string,
	given: unknown,
	memberName: string,
	words: ReadonlyArray<string>
): ReadonlyArray<Refusal> => {
	const word: unknown =
		typeof given === "object" && given !== null ? Reflect.get(given, memberName) : undefined
	return refusedWhen(
		!words.some((w) => w === word),
		"GZ0102",
		span,
		`function ${fn}'s ${argument} is ${typeof given === "string" ? `the text "${given}"` : `no ${argument}`}: write ${forms}`
	)
}

const fnDecl = (
	span: SourceSpan,
	name: string,
	args: Heading,
	refusals: ReadonlyArray<Refusal>,
	returns: Lowering<(l: Lower) => D.Fn["returns"]>,
	language: Language,
	volatility: Volatility,
	body: string
): Member =>
	member(
		"function",
		name,
		span,
		[
			...headingRefusals(args, span, `function ${name}'s arguments`),
			...refusals,
			...givenWord(span, name, "language", "g.sql or g.plpgsql", language, "language", languages),
			...givenWord(
				span,
				name,
				"volatility",
				"g.immutable, g.stable or g.volatile",
				volatility,
				"volatility",
				volatilities
			)
		],
		thenLower(returns, (l, r) => ({
			kind: "function",
			node: l.spanned(
				{
					name,
					args: Object.entries(args).map(([a, t]) => ({ name: a, type: t.type(l) })),
					returns: r(l),
					language: language.language,
					volatility: volatility.volatility,
					body
				},
				span
			)
		}))
	)

/** A PostgreSQL function returning one value: its arguments, result type, language, volatility and body. */
export const fn = <const N extends string, const A extends Heading, T extends Ty>(
	name: N,
	args: A,
	returns: FieldType<T>,
	language: Language,
	volatility: Volatility,
	body: string
): ScalarFn<A, T> => {
	const span = here()
	const decl = fnDecl(
		span,
		name,
		args,
		returns.refusals,
		{ kind: "lowers", lower: () => (l) => ({ kind: "scalar", type: returns.type(l) }) },
		language,
		volatility,
		body
	)
	return {
		...decl,
		name,
		call: (given) => {
			const terms: ReadonlyArray<Expr<Ty, string>> = Object.values(given)
			return readingAs(
				expr(
					returns.ty,
					(l) => ({ kind: "call", function: l.ref(decl), args: argumentsOf(args, given, l) }),
					terms,
					[],
					callRefusals(name, args, given, here())
				)
			)
		}
	}
}

/** A PostgreSQL function returning tuples of `returns`, at most `rows` (at least 1) per call. */
export const relationFn = <
	const N extends string,
	const A extends StoredHeading,
	const H extends StoredHeading
>(
	name: N,
	args: A,
	returns: H,
	rows: number,
	language: Language,
	volatility: Volatility,
	body: string
): RelationFn<A, H> => {
	const span = here()
	const h = headingOf(returns, span, `function ${name}'s result`)
	const decl = fnDecl(
		span,
		name,
		args,
		[
			...h.refusals,
			...refusedWhen(
				!Number.isSafeInteger(rows) || rows < 1,
				"GZ0103",
				span,
				`function ${name}'s row bound is no whole number of at least 1`
			)
		],
		h.entries.kind === "nonEmpty"
			? ((items: HeadingOf) => ({
					kind: "lowers" as const,
					lower: () => (l: Lower) => ({
						kind: "relation" as const,
						heading: attributesOf(items, l),
						rows
					})
				}))(h.entries.items)
			: { kind: "refused" },
		language,
		volatility,
		body
	)
	return {
		...decl,
		name,
		call: (given) => {
			const terms: ReadonlyArray<Expr<Ty, string>> = Object.values(given)
			return {
				relations: [],
				heading: returns,
				reads: allReadingAs(terms),
				origins: [],
				refusals: [...terms.flatMap((t) => t.refusals), ...callRefusals(name, args, given, here())],
				source: (l) => ({ kind: "call", function: l.ref(decl), args: argumentsOf(args, given, l) })
			}
		}
	}
}

/** Where a claims record's facts come from. */
export interface ClaimsSource {
	readonly claimsSource: D.ClaimsSource
}
export const fromToken: ClaimsSource = { claimsSource: { kind: "token", at: { kind: "payload" } } }
export const fromTokenClaim = (claim: string): ClaimsSource => ({
	claimsSource: { kind: "token", at: { kind: "claim", claim } }
})
export const attested: ClaimsSource = { claimsSource: { kind: "attested" } }

/**
 * A principal's typed claims: one tuple, each attribute read as a term (`Session.claim.sub`), and its arms by name (a
 * sum's, `A`; a product has none), which `g.holdsArm` names one of.
 */
export interface Claims<C extends Heading, A extends string> extends Member {
	readonly name: string
	readonly claim: { readonly [K in keyof C]: Expr<C[K]["ty"], never> }
	readonly arms: { readonly [K in A]: K }
}

type ArmsUnion<U> = (U extends unknown ? (u: U) => void : never) extends (i: infer I) => void
	? I
	: never

/**
 * A claims sum's arms, in their decode order: each arm's name and the attributes it carries. A token's claims are the
 * first arm whose every attribute decodes, decided once per call; an attribute of some arms only is read only as one
 * side of an `=` conjunct, false outside its arms.
 */
export interface Arms<A extends Readonly<Record<string, Heading>>> {
	readonly arms: A
}

/** `g.arms({ Verified: { sub: UserId, email: Email }, Unverified: { sub: UserId } })`, for `g.claims`. */
export const arms = <const A extends Readonly<Record<string, Heading>>>(of: A): Arms<A> => ({
	arms: of
})

/** The heading a claims declaration reads: its attributes, or the union of its arms' (each attribute at one type). */
export type ClaimsHeading<C> = C extends Arms<infer A> ? ArmsUnion<A[keyof A]> & Heading : C

/** The names of the arms a claims declaration holds: a sum's, or none of a product's. */
export type ArmNames<C> = C extends Arms<infer A> ? keyof A & string : never

const isArms = (
	c: Heading | Arms<Readonly<Record<string, Heading>>>
): c is Arms<Readonly<Record<string, Heading>>> =>
	"arms" in c && typeof c.arms === "object" && !("ty" in c.arms)

/** `g.claims("Session", { sub: UserId }, g.fromToken)`, or of `g.arms({...})`. */
export const claims = <
	const N extends string,
	const C extends Heading | Arms<Readonly<Record<string, Heading>>>
>(
	name: N,
	of: C,
	source: ClaimsSource
): Claims<ClaimsHeading<C>, ArmNames<C>> => {
	const span = here()
	const armList: ReadonlyArray<readonly [string, Heading]> = isArms(of)
		? Object.entries(of.arms)
		: []
	const union: Record<string, Heading[string]> = {}
	const clashes: Array<string> = []
	for (const [, h] of armList) {
		for (const [a, t] of Object.entries(h)) {
			const seen = union[a]
			if (seen === undefined) {
				union[a] = t
			} else if (seen !== t && JSON.stringify(seen) !== JSON.stringify(t)) {
				clashes.push(a)
			}
		}
	}
	const attributes: Heading = isArms(of) ? union : of
	const h = headingOf(attributes, span, `claims ${name}`)
	const armRefusals = [
		...refusedWhen(
			isArms(of) && armList.length === 0,
			"GZ0101",
			span,
			`claims ${name} needs at least one arm`
		),
		...armList.flatMap(([arm, ah]) =>
			refusedWhen(
				Object.keys(ah).length === 0,
				"GZ0101",
				span,
				`arm ${arm} of claims ${name} needs at least one attribute`
			)
		),
		...[...new Set(clashes)].flatMap((a) =>
			refusedWhen(true, "GZ0102", span, `claims ${name} names ${a} at two types in its arms`)
		)
	]
	const shape:
		| { readonly kind: "shaped"; readonly shape: D.ClaimsShape }
		| { readonly kind: "armless" } = (():
		| {
				readonly kind: "shaped"
				readonly shape: D.ClaimsShape
		  }
		| { readonly kind: "armless" } => {
		if (!isArms(of)) {
			return { kind: "shaped", shape: { kind: "product" } }
		}
		const lowered = armList.flatMap(([arm, ah]) => {
			const [first, ...rest] = Object.keys(ah).sort(compareCodePoints)
			return first === undefined ? [] : [{ name: arm, attributes: [first, ...rest] as const }]
		})
		const [a0, ...more] = lowered
		return a0 === undefined
			? { kind: "armless" }
			: { kind: "shaped", shape: { kind: "sum", arms: [a0, ...more] } }
	})()
	const decl = member(
		"claims",
		name,
		span,
		[...h.refusals, ...armRefusals],
		h.entries.kind === "nonEmpty" && shape.kind === "shaped"
			? ((items: HeadingOf, sh: D.ClaimsShape) =>
					lowers((l) => ({
						kind: "claims",
						node: l.spanned(
							{ name, attributes: attributesOf(items, l), shape: sh, source: source.claimsSource },
							span
						)
					})))(h.entries.items, shape.shape)
			: refusedLowering
	)
	return {
		...decl,
		name,
		arms: recordOf(armList.map(([arm]) => [arm, arm] as const)),
		claim: recordOf(
			Object.entries(attributes).map(
				([attribute, t]) =>
					[
						attribute,
						expr(t.ty, (l) => ({ kind: "claim", claims: l.ref(decl), attribute }), [], [], [])
					] as const
			)
		)
	}
}

/** An integrity constraint: a member, which an update program may name as an expected outcome. */
export interface Constraint extends Member {
	readonly name: string
}

const constraintValue = (
	name: string,
	disclosure: Disclosure,
	span: SourceSpan,
	refusals: ReadonlyArray<Refusal>,
	rule: Lowering<(l: Lower) => D.ConstraintRule>
): Constraint => ({
	name,
	...member(
		"constraint",
		name,
		span,
		refusals,
		thenLower(rule, (l, r) => ({
			kind: "constraint",
			node: l.spanned({ name, disclosure: disclosure.disclosure, rule: r(l) }, span)
		}))
	)
})

const always = (
	rule: (l: Lower) => D.ConstraintRule
): Lowering<(l: Lower) => D.ConstraintRule> => ({
	kind: "lowers",
	lower: () => rule
})

/** A side's term other than an attribute: a natural attribute's predecessor, or a range attribute read for overlap. */
export interface ShiftedTerm<T extends Ty> {
	readonly shift: "pred" | "overlap"
	readonly field: Field<Ty, string>
	readonly ty: T
}

/** Types supporting `g.pred` and caller-written `g.denseSequence`: `natural`, any refinement over `natural`, or a checked refinement over `int2`/`int4`/`int8` (non-negativity verified by the compiler). */
type PredTy =
	| Prim<"natural">
	| Refined<Prim<"natural">>
	| (Refined<Prim<"int2" | "int4" | "int8">> & { readonly checked: true })

/** `g.pred(r.at)`: a natural attribute's (or checked non-negative integer refinement's) value less one, defined only above zero. */
export const pred = <T extends PredTy, K extends string>(field: Field<T, K>): ShiftedTerm<T> => ({
	shift: "pred",
	field,
	ty: field.ty
})

/**
 * The final range of a temporal key or inclusion dependency. A key requires disjoint ranges within
 * each equality group. An inclusion requires matching parent ranges to cover the entire child range.
 */
export const overlap = <T extends Ty, K extends string>(
	field: Field<readonly ["range", T], K>
): ShiftedTerm<readonly ["range", T]> => ({ shift: "overlap", field, ty: field.ty })

export type SideTerm = Field<Ty, string> | ShiftedTerm<Ty> | SumFieldTerm<Ty>

/** The tags of a side's terms, in order. */
export type TagsOfTerms<Ts> = {
	readonly [I in keyof Ts]: Ts[I] extends { readonly ty: infer T } ? T : never
}

/** A relation's tuples meeting a selection: what a side reads. */
export interface Selected<H extends Heading> {
	readonly relation: Relation<string, H, Mode>
	readonly where: ReadonlyArray<Expr<Bool, never>>
}

/** A family narrowed to the members meeting a row-local predicate, for filtered `g.fold`. */
export interface SelectedFamily<HM extends Heading, HO extends Heading> {
	readonly family: Family<HM, HO>
	readonly where: ReadonlyArray<Expr<Bool, never>>
}

/** `g.select(R, (row) => pred)` or `g.select(family, (member) => pred)`: tuples meeting a row-local predicate (σ). */
export const select = <H extends Heading, Out>(
	target: { readonly narrow: (predicate: (row: Row<H>) => Expr<Bool, never>) => Out },
	predicate: (row: Row<H>) => Expr<Bool, never>
): Out => target.narrow(predicate)

/**
 * One side of a key or inclusion dependency: a relation (or its selected tuples) and its terms, in order. `Tys` are
 * the terms' tags, so an inclusion's two sides agree term by term in tsc.
 */
export interface Side<H extends Heading, Tys extends ReadonlyArray<Ty>> {
	readonly relation: Relation<string, H, Mode>
	readonly tys: Tys
	readonly refusals: ReadonlyArray<Refusal>
	readonly lower: Lowering<(l: Lower) => D.Side>
}

/** `g.on(R, (r) => [r.a, g.pred(r.at)])`, or `g.on(g.select(R, ...), ...)`: a side. */
export const on = <H extends Heading, const Ts extends readonly [SideTerm, ...Array<SideTerm>]>(
	of: Relation<string, H, Mode> | Selected<H>,
	terms: (row: Row<H>) => Ts
): Side<H, TagsOfTerms<Ts>> => {
	const span = here()
	const selected: Selected<H> = "where" in of ? of : { relation: of, where: [] }
	const r = selected.relation
	const ts = terms(r.row)
	const fields = ts.map((t) => ("shift" in t ? t.field : "sumField" in t ? t.cell : t))
	const termKeys = ts.flatMap((t) => {
		const f = "shift" in t ? t.field : "sumField" in t ? t.cell : t
		if (!isFieldOf(r.row, f)) {
			return []
		}
		return ["sumField" in t ? `${t.cell.attribute}.${t.tag}.${t.field}` : f.attribute]
	})
	const sideRefusals: ReadonlyArray<Refusal> = [
		...fields.flatMap((f) =>
			refusedWhen(!isFieldOf(r.row, f), "GZ0103", span, `a side of ${r.name} names ${strayName(f)}`)
		),
		...refusedWhen(
			new Set(termKeys).size !== termKeys.length,
			"GZ0104",
			span,
			`a side of ${r.name} names an attribute twice`
		)
	]
	const [first, ...rest] = ts
	const term = (t: SideTerm): D.Term =>
		"shift" in t
			? { kind: t.shift, attribute: t.field.attribute }
			: "sumField" in t
				? { kind: "sumField", attribute: t.cell.attribute, field: t.field, tag: t.tag }
				: { kind: "attribute", attribute: t.attribute }
	return {
		relation: r,
		tys: recordAs(ts.map((t) => t.ty)),
		refusals: [
			...ts.flatMap((t) => ("sumField" in t ? t.refusals : [])),
			...sideRefusals,
			...selected.where.flatMap((w) => [
				...w.refusals,
				...foreignFields(w, r.row, span, `the selection of ${r.name}`)
			]),
			...foreignOrigins(selected.where, [], span, `the selection of ${r.name}`)
		],
		lower: {
			kind: "lowers",
			lower: () => (l) => ({
				relation: l.ref(r),
				terms: [term(first), ...rest.map(term)],
				where: selected.where.map((w) => w.expr(l))
			})
		}
	}
}

type AnySide = Side<Heading, ReadonlyArray<Ty>>

const sideLower = (side: AnySide): Lowering<(l: Lower) => D.Side> =>
	side.refusals.length > 0 ? { kind: "refused" } : side.lower

/** `g.key("itemTitle", g.hidden, g.on(Item, (i) => [i.title]))`: a key beyond its relation's. */
export const key = (name: string, disclosure: Disclosure, side: AnySide): Constraint =>
	constraintValue(
		name,
		disclosure,
		here(),
		side.refusals,
		thenLower(sideLower(side), (_, s) => (l: Lower): D.ConstraintRule => ({
			kind: "key",
			side: s(l)
		}))
	)

/** An inclusion dependency: every tuple of `from`'s terms is one of `to`'s, term by term of one type. */
export const inclusion = <
	HF extends Heading,
	HT extends Heading,
	const Tys extends ReadonlyArray<Ty>
>(
	name: string,
	disclosure: Disclosure,
	from: Side<HF, Tys>,
	to: Side<HT, NoInfer<Tys>>
): Constraint => {
	const f = sideLower(from)
	const t = sideLower(to)
	return constraintValue(
		name,
		disclosure,
		here(),
		[...from.refusals, ...to.refusals],
		f.kind === "lowers" && t.kind === "lowers"
			? ((ff: (l: Lower) => (l: Lower) => D.Side, tt: (l: Lower) => (l: Lower) => D.Side) => ({
					kind: "lowers" as const,
					lower: (l: Lower) => (): D.ConstraintRule => ({
						kind: "inclusion",
						from: ff(l)(l),
						to: tt(l)(l)
					})
				}))(f.lower, t.lower)
			: { kind: "refused" }
	)
}

/** A tuple constraint: every tuple of `relation` meets `predicate` over its own row. */
export const tupleConstraint = <H extends Heading>(
	name: string,
	disclosure: Disclosure,
	target: Relation<string, H, Mode>,
	predicate: (row: Row<H>) => Expr<Bool, never>
): Constraint => {
	const span = here()
	const p = predicate(target.row)
	return constraintValue(
		name,
		disclosure,
		span,
		[
			...p.refusals,
			...foreignFields(p, target.row, span, `tuple constraint ${name}`),
			...foreignOrigins([p], [], span, `tuple constraint ${name}`)
		],
		always((l) => ({ kind: "tuple", relation: l.ref(target), predicate: p.expr(l) }))
	)
}

/** A denial constraint: rules whose union of tuples, its violations, must be empty. `.rule` adds another arm. */
export interface Denial<Tags extends object> extends Constraint {
	readonly rule: (body: MemberRule<NoInfer<Tags>>) => Denial<Tags>
}

const denialValue = <Tags extends object>(
	name: string,
	disclosure: Disclosure,
	span: SourceSpan,
	denialArms: D.NonEmpty<Projected<Tags>>
): Denial<Tags> => {
	const base = constraintValue(
		name,
		disclosure,
		span,
		denialArms.flatMap((a) => a.refusals),
		thenLower(armsLowering(denialArms), (_, rules) => (): D.ConstraintRule => ({
			kind: "denial",
			violations: { kind: "rules", arms: rules }
		}))
	)
	return {
		...base,
		rule: (body) =>
			denialValue(name, disclosure, span, [...denialArms, runRule(noParams.scope, body)])
	}
}

/** A denial constraint: a rule (and with `.rule(...)`, further arms) whose tuples, its violations, are none. */
export const denialConstraint = <Tags extends object>(
	name: string,
	disclosure: Disclosure,
	violations: MemberRule<Tags>
): Denial<Tags> => denialValue(name, disclosure, here(), [runRule(noParams.scope, violations)])

/** A first-writer-wins key: of two writes inserting one key, the first stands and the second is answered with it. */
export const firstWriterWinsKey = (
	name: string,
	disclosure: Disclosure,
	target: Relation<string, Heading, "insertOnly" | "mutable">
): Constraint =>
	constraintValue(
		name,
		disclosure,
		here(),
		[],
		always((l) => ({ kind: "firstWriterWinsKey", relation: l.ref(target) }))
	)

/**
 * `g.erasableLink("clerkAccountLink", StudentUnit, ClerkAccount, (a) => [a.studentId])`: admits a base relation
 * outside the erasable lock group `group` (such as a `g.scopeThrough` mapping table keyed by another identity) into
 * `group`'s generated erase program. Its attributes `columns` match `group`'s key in order and type; `erase<group>`
 * deletes every matching row via a covering B-tree index under `LockOrder` before deleting `group`'s parent rows.
 */
export const erasableLink = <H extends Heading>(
	name: string,
	group: LockGroup,
	target: Relation<string, H, "insertOnly" | "mutable">,
	columns: (row: Row<H>) => D.NonEmpty<Field<Ty, keyof H & string>>
): Constraint => {
	const span = here()
	const fs = columns(target.row)
	const named = attributesNamed(target.row, fs, span, `erasable link ${name}`)
	const cols = nonEmptyOf(named.attributes)
	return constraintValue(
		name,
		hidden,
		span,
		[
			...named.refusals,
			...refusedWhen(
				cols.kind === "empty",
				"GZ0101",
				span,
				`erasable link ${name} names no attribute`
			)
		],
		cols.kind === "nonEmpty"
			? ((items: D.NonEmpty<string>) =>
					always((l) => ({
						kind: "erasableLink",
						lockGroup: l.ref(group),
						relation: l.ref(target),
						columns: items
					})))(cols.items)
			: { kind: "refused" }
	)
}

/**
 * `g.eraseGuard("studentExemptionActive", g.disclosed, StudentUnit, g.on(StudentExemption, (e) => [e.studentId]))`:
 * declares a pre-delete guard on the erasable lock group `group`. Its `blocker` side names a base or derived relation
 * (optionally narrowed with `g.select(R, pred)`) and the attributes matching `group`'s key in order and type. Before
 * any DELETE runs, `erase<group>` checks `blocker` under its lock statement; if any matching row exists for the erased
 * key, the call refuses with this named constraint (`23514`) and rolls back cleanly.
 */
export const eraseGuard = (
	name: string,
	disclosure: Disclosure,
	group: LockGroup,
	blocker: AnySide
): Constraint =>
	constraintValue(
		name,
		disclosure,
		here(),
		blocker.refusals,
		thenLower(sideLower(blocker), (_, b) => (l: Lower): D.ConstraintRule => ({
			kind: "eraseGuard",
			lockGroup: l.ref(group),
			blocker: b(l)
		}))
	)

/** How a migration that adds positions numbers the tuples it finds in each group: none may share one, or by an attribute. */
export interface PositionOrder {
	readonly order: D.PositionOrder
	readonly fields: ReadonlyArray<Field<Ty, string>>
}
export const unordered: PositionOrder = { order: { kind: "unordered" }, fields: [] }
/** `g.by(r.when)`: by an attribute of the relation whose positions the constraint owns. */
export const by = (field: Field<Ty, string>): PositionOrder => ({
	order: { kind: "by", attribute: field.attribute },
	fields: [field]
})

/**
 * How a dense sequence's, a sequence's or a hierarchy's positions are written: by the caller (`g.callerWritten`, the
 * constraint checks them), or as the `g.position` attribute the constraint owns (`g.positionWritten(order)`).
 */
export interface SequenceWriting {
	readonly writing: D.SequenceWriting
	readonly fields: ReadonlyArray<Field<Ty, string>>
}
export const callerWritten: SequenceWriting = { writing: { kind: "caller" }, fields: [] }
export const positionWritten = (order: PositionOrder): SequenceWriting => ({
	writing: { kind: "position", order: order.order },
	fields: order.fields
})

/** The refusals of a sequence writing's order naming an attribute of a relation other than `row`'s. */
const writingRefusals = (
	w: SequenceWriting,
	row: object,
	span: SourceSpan,
	what: string
): ReadonlyArray<Refusal> => attributesNamed(row, w.fields, span, what).refusals

/**
 * A dense sequence: an attribute numbering its relation's tuples 0, 1, 2, ... with no gap, a natural or a checked
 * non-negative integer refinement (its domain kept: metis's publication numbers are their own type).
 */
export const denseSequence = <H extends Heading>(
	name: string,
	disclosure: Disclosure,
	target: Relation<string, H, "insertOnly" | "mutable">,
	attribute: (row: Row<H>) => Field<PredTy, keyof H & string>,
	writing: (row: Row<H>) => SequenceWriting
): Constraint => {
	const span = here()
	const f = attribute(target.row)
	const w = writing(target.row)
	return constraintValue(
		name,
		disclosure,
		span,
		[
			...attributesNamed(target.row, [f], span, `dense sequence ${name}`).refusals,
			...writingRefusals(w, target.row, span, `dense sequence ${name}'s order`)
		],
		always((l) => ({
			kind: "denseSequence",
			relation: l.ref(target),
			attribute: f.attribute,
			writing: w.writing
		}))
	)
}

/** A sequence's or a counted family's owner: its relation and the accumulated count of its members. */
export interface Slots<HO extends Heading> {
	readonly owner: Relation<string, HO, Mode>
	readonly refusals: ReadonlyArray<Refusal>
	readonly slots: (l: Lower) => D.Slots
}

/** The closed monoids a fold combines by: count adds one per member, sum its value, max keeps the greater. */
export const Monoid: { readonly [M in D.Monoid]: M } = { count: "count", sum: "sum", max: "max" }

/** An attribute accumulated by monoid `M`: what an attribute `g.accumulated(type, M)` is. */
export interface Accumulated<M extends D.Monoid> {
	readonly writeKind: "accumulated"
	readonly monoid: M
}

/** The attributes of H accumulated by monoid M. */
export type AccumulatedKeys<H extends Heading, M extends D.Monoid> = {
	[K in keyof H]: H[K] extends Accumulated<M> ? K : never
}[keyof H] &
	string

/** `g.slots(Bag, (b) => b.n)`: the owner and its count, an attribute `g.accumulated(g.natural, g.Monoid.count)`. */
export const slots = <HO extends Heading>(
	owner: Relation<string, HO, Mode>,
	count: (row: Row<HO>) => Field<readonly ["prim", "natural"], AccumulatedKeys<HO, "count">>
): Slots<HO> => {
	const span = here()
	const f = count(owner.row)
	return {
		owner,
		refusals: attributesNamed(owner.row, [f], span, `the slots of ${owner.name}`).refusals,
		slots: (l) => ({ owner: l.ref(owner), count: f.attribute })
	}
}

/**
 * A family: a sequence or a counted family, typed by its member's heading HM and its owner's HO, which a fold reads:
 * the member's group (its side's terms but a sequence's position), paired with the owner's key.
 */
export interface Family<HM extends Heading, HO extends Heading> extends Constraint {
	readonly members: Relation<string, HM, Mode>
	readonly owner: Relation<string, HO, Mode>
	readonly group: Lowering<(l: Lower) => D.NonEmpty<D.Term>>
	readonly narrow: (predicate: (member: Row<HM>) => Expr<Bool, never>) => SelectedFamily<HM, HO>
}

const familyOf = <HM extends Heading, HO extends Heading>(
	constraint: Constraint,
	memberSide: Side<HM, ReadonlyArray<Ty>>,
	of: Slots<HO>,
	group: (terms: D.NonEmpty<D.Term>) => D.NonEmpty<D.Term>
): Family<HM, HO> => {
	const self: Family<HM, HO> = {
		...constraint,
		members: memberSide.relation,
		owner: of.owner,
		group: thenLower(memberSide.lower, (_, m) => (l: Lower) => group(m(l).terms)),
		narrow: (predicate) => ({ family: self, where: [predicate(memberSide.relation.row)] })
	}
	return self
}

/** A side's terms but its last, a sequence's position: at least its group's one term, which the checker requires. */
const groupOfPositioned = (terms: D.NonEmpty<D.Term>): D.NonEmpty<D.Term> => {
	const [first, ...rest] = terms.slice(0, -1)
	return first === undefined ? terms : [first, ...rest]
}

/** A sequence: each owner's members at positions 0 ... n-1, n its count. */
export const sequence = <H extends Heading, HO extends Heading>(
	name: string,
	disclosure: Disclosure,
	memberSide: Side<H, ReadonlyArray<Ty>>,
	of: Slots<HO>,
	writing: (row: Row<H>) => SequenceWriting
): Family<H, HO> => {
	const span = here()
	const w = writing(memberSide.relation.row)
	return familyOf(
		constraintValue(
			name,
			disclosure,
			span,
			[
				...memberSide.refusals,
				...of.refusals,
				...writingRefusals(w, memberSide.relation.row, span, `sequence ${name}'s order`)
			],
			thenLower(sideLower(memberSide), (_, m) => (l: Lower): D.ConstraintRule => ({
				kind: "sequence",
				member: m(l),
				slots: of.slots(l),
				writing: w.writing
			}))
		),
		memberSide,
		of,
		groupOfPositioned
	)
}

/**
 * A counted family: each owner's members, unordered, its count their number, kept by the programs that insert and
 * delete them. `member`'s terms are the group, paired in order with the owner's key; `of` names the owner and its
 * count.
 */
export const counted = <H extends Heading, HO extends Heading>(
	name: string,
	disclosure: Disclosure,
	memberSide: Side<H, ReadonlyArray<Ty>>,
	of: Slots<HO>
): Family<H, HO> =>
	familyOf(
		constraintValue(
			name,
			disclosure,
			here(),
			[...memberSide.refusals, ...of.refusals],
			thenLower(sideLower(memberSide), (_, m) => (l: Lower): D.ConstraintRule => ({
				kind: "counted",
				member: m(l),
				slots: of.slots(l)
			}))
		),
		memberSide,
		of,
		(terms) => terms
	)

/** The integer types a fold's plane may be. */
export type Plane = readonly ["prim", "int2" | "int4" | "int8" | "natural"]

/** A member's running pair: the fold before and after it, or none. */
export type Running<HM extends Heading, M extends D.Monoid, T extends Ty> =
	| { readonly running: "none"; readonly pair: readonly [] }
	| {
			readonly running: "pair"
			readonly pair: readonly [Field<T, AccumulatedKeys<HM, M>>, Field<T, AccumulatedKeys<HM, M>>]
	  }

/** No running pair. */
export const notRunning: { readonly running: "none"; readonly pair: readonly [] } = {
	running: "none",
	pair: []
}

/** `g.running(m.before, m.after)`: each member's fold before and after it. */
export const running = <T extends Ty, K extends string>(
	before: Field<T, K>,
	after: Field<T, K>
): { readonly running: "pair"; readonly pair: readonly [Field<T, K>, Field<T, K>] } => ({
	running: "pair",
	pair: [before, after]
})

/** A count's step: each member counted, with its running pair or none (`g.countStep(g.notRunning)`). */
export interface CountStep<P> {
	readonly step: "count"
	readonly running: P
}

/** A sum's or a max's step: each member's value, an integer attribute, with its running pair or none. */
export interface ValueStep<V, P> {
	readonly step: "value"
	readonly value: V
	readonly running: P
}

export const countStep = <P>(state: P): CountStep<P> => ({ step: "count", running: state })

export const valueStep = <V, P>(value: V, state: P): ValueStep<V, P> => ({
	step: "value",
	value,
	running: state
})

/** A plane type `T`, or a refinement chain over `T` (fuel-bounded like Idris `stepPlaneType`). */
type OverPlane<
	T extends Ty,
	Fuel extends ReadonlyArray<unknown> = [0, 0, 0, 0, 0, 0, 0, 0]
> = Fuel extends readonly [unknown, ...infer Rest]
	? T | readonly ["refinement", string, OverPlane<T, Rest>]
	: T

/** The base type of a refinement chain, or the type itself. */
type UnwrapRefined<
	T extends Ty,
	Fuel extends ReadonlyArray<unknown> = [0, 0, 0, 0, 0, 0, 0, 0]
> = Fuel extends readonly [unknown, ...infer Rest]
	? T extends readonly ["refinement", string, infer B extends Ty]
		? UnwrapRefined<B, Rest>
		: T
	: T

/** What a fold's step states of each member: a count, its running pair alone; a sum or a max, its value (attribute or sum-arm field, or a refinement directly or transitively over the plane) too. */
export type StepOf<M extends D.Monoid, HM extends Heading, T extends Ty> = M extends "count"
	? CountStep<Running<HM, M, readonly ["prim", "natural"]>>
	: ValueStep<Field<T, keyof HM & string> | SumFieldTerm<T>, Running<HM, M, UnwrapRefined<T>>>

/** The fold's plane: a count's natural, else its value's unwrapped plane type. */
type PlaneOf<M extends D.Monoid, T extends Ty> = M extends "count"
	? readonly ["prim", "natural"]
	: UnwrapRefined<T>

/**
 * `g.fold("lineTotal", g.hidden, lines, g.Monoid.sum, (l) => g.valueStep(l.w, g.running(l.before, l.after)),
 * (b) => b.total)`: the members of `family` (or `g.select(family, pred)`) combined by `monoid` in slot order, each
 * owner's result in its end, an attribute accumulated by the same monoid; the running pair, where stated, too. Its
 * sides lead with the family's group and its owner's key, read off the family.
 */
export const fold = <
	HM extends Heading,
	HO extends Heading,
	const M extends D.Monoid,
	T extends OverPlane<Plane>
>(
	name: string,
	disclosure: Disclosure,
	of: Family<HM, HO> | SelectedFamily<HM, HO>,
	monoid: M,
	step: (member: Row<HM>) => StepOf<M, HM, T>,
	end: (owner: Row<HO>) => Field<PlaneOf<M, T>, AccumulatedKeys<HO, M>>
): Constraint => {
	const span = here()
	const selected: SelectedFamily<HM, HO> = "family" in of ? of : { family: of, where: [] }
	const family = selected.family
	const s = step(family.members.row)
	const e = end(family.owner.row)
	const valueRef = s.step === "value" ? s.value : undefined
	const valueFields: ReadonlyArray<Field<Ty, string>> =
		valueRef === undefined ? [] : ["sumField" in valueRef ? valueRef.cell : valueRef]
	const stepFields: ReadonlyArray<Field<Ty, string>> = [...valueFields, ...s.running.pair]
	const attribute = (f: Field<Ty, string>): D.Term => ({
		kind: "attribute",
		attribute: f.attribute
	})
	const valueTerms: ReadonlyArray<D.Term> =
		valueRef === undefined
			? []
			: [
					"sumField" in valueRef
						? {
								kind: "sumField",
								attribute: valueRef.cell.attribute,
								field: valueRef.field,
								tag: valueRef.tag
							}
						: attribute(valueRef)
				]
	const ownerKey = family.owner.key.map((a): D.Term => ({ kind: "attribute", attribute: a }))
	const [k0, ...ks] = ownerKey
	return constraintValue(
		name,
		disclosure,
		span,
		[
			...(valueRef !== undefined && "sumField" in valueRef ? valueRef.refusals : []),
			...attributesNamed(family.members.row, stepFields, span, `fold ${name}'s step`).refusals,
			...attributesNamed(family.owner.row, [e], span, `fold ${name}'s end`).refusals,
			...selected.where.flatMap((w) => [
				...w.refusals,
				...foreignFields(w, family.members.row, span, `fold ${name}'s selection`)
			]),
			...foreignOrigins(selected.where, [], span, `fold ${name}'s selection`)
		],
		thenLower(family.group, (_, group) => (l: Lower): D.ConstraintRule => {
			const [g0, ...gs] = group(l)
			return {
				kind: "fold",
				family: l.ref(family),
				monoid,
				step: {
					relation: l.ref(family.members),
					terms: [g0, ...gs, ...valueTerms, ...s.running.pair.map(attribute)],
					where: selected.where.map((w) => w.expr(l))
				},
				end: {
					relation: l.ref(family.owner),
					terms: k0 === undefined ? [attribute(e)] : [k0, ...ks, attribute(e)],
					where: []
				}
			}
		})
	)
}

/**
 * A hierarchy: a rooted, ordered, acyclic tree whose members are `member`'s tuples, each owner's children at 0 ... n-1,
 * partitioned by `root`, attributes of the member's relation (`(n) => [n.package, n.path]`).
 */
export const hierarchy = <H extends Heading>(
	name: string,
	disclosure: Disclosure,
	memberSide: Side<H, ReadonlyArray<Ty>>,
	of: Slots<Heading>,
	root: KeyOf<H>,
	writing: (row: Row<H>) => SequenceWriting
): Constraint => {
	const span = here()
	const row = memberSide.relation.row
	const r = attributesNamed(row, root(rowProbe(row)), span, `hierarchy ${name}'s root`)
	const w = writing(row)
	const rs = nonEmptyOf(r.attributes)
	return constraintValue(
		name,
		disclosure,
		span,
		[
			...memberSide.refusals,
			...of.refusals,
			...r.refusals,
			...writingRefusals(w, row, span, `hierarchy ${name}'s order`)
		],
		rs.kind === "nonEmpty"
			? thenLower(sideLower(memberSide), (_, m) => (l: Lower): D.ConstraintRule => ({
					kind: "hierarchy",
					member: m(l),
					slots: of.slots(l),
					root: rs.items,
					writing: w.writing
				}))
			: { kind: "refused" }
	)
}

/** A relation of a layer's list, its name typed. */
export type AnyRelation = Relation<string, Heading, Mode>

/** The relation names a list of relations declares. */
export type NamesOf<Rs extends ReadonlyArray<AnyRelation>> = Rs[number]["name"]

/**
 * A schema layer: a declaration of its own, its info (name, bases, span, members: its relations and statements)
 * and the names of the relations it and every base hold, which type the rules that read it.
 */
export type Layer<N extends string> = ReadLayer<N>

/** Relations by name: each under its own name, at its type. */
export type RelationsByName<R extends AnyRelation> = { readonly [X in R as X["name"]]: X }

/**
 * A layer as its relations: each relation it and its bases hold, under its name, at its type (`Qti.relations.Item`,
 * what `CallerRows` reads). A factory generic over a layer bounds it by the record it requires
 * (`L extends g.Layer<string> & g.HoldsRelations<{ readonly Package: typeof Package }>`).
 */
export interface HoldsRelations<M extends Readonly<Record<string, AnyRelation>>> {
	readonly relations: M
}

/** The relations a layer holds, as their union: `never` for a layer that holds none. */
export type RelationsOf<L> = L extends HoldsRelations<infer M> ? M[keyof M] : never

/** A defined schema layer with its typed relations and immutable `.pgSchema(name)` physical schema selector. */
export interface DefinedLayer<N extends string, M extends Readonly<Record<string, AnyRelation>>>
	extends Layer<N>, HoldsRelations<M> {
	/**
	 * Places this logical layer's PostgreSQL objects (tables, domains, enums, sums, indexes, constraints, policies)
	 * in the shared PostgreSQL schema `schemaName` instead of a PostgreSQL schema named after the layer.
	 */
	readonly pgSchema: (schemaName: string) => DefinedLayer<N, M>
}

const ownPgSchema: PgSchemaTarget = { kind: "own" }

const layerValue = <N extends string, R extends AnyRelation>(
	name: string,
	bases: ReadonlyArray<Layer<string> & HoldsRelations<Readonly<Record<string, R>>>>,
	relations: ReadonlyArray<R>,
	statements: ReadonlyArray<Member>,
	relationNames: ReadonlyArray<N>,
	span: SourceSpan,
	pgSchema: PgSchemaTarget,
	refusals: ReadonlyArray<Refusal>
): DefinedLayer<N, RelationsByName<R>> => {
	const info: SchemaInfo = {
		name,
		pgSchema,
		bases: bases.map((b) => b.info),
		span,
		members: [...relations, ...statements]
	}
	return {
		info,
		relationNames,
		relations: recordAs<RelationsByName<R>>(
			Object.fromEntries(
				[...bases.flatMap((b) => Object.values(b.relations)), ...relations].map((r) => [r.name, r])
			)
		),
		decl: declInfo("schema", { kind: "layer", info }, name, span, refusals, refusedLowering),
		pgSchema: (schemaName) => {
			const call = here()
			const valid = typeof schemaName === "string" && schemaName.length > 0
			return layerValue(
				name,
				bases,
				relations,
				statements,
				relationNames,
				span,
				valid ? { kind: "shared", pgSchema: schemaName, span: call } : ownPgSchema,
				[
					...refusals,
					...refusedWhen(
						!valid,
						"GZ0102",
						call,
						`schema ${name}'s pgSchema must be a non-empty PostgreSQL schema name`
					)
				]
			)
		}
	}
}

/** `g.schema("Published", [PublishedForm, ...], [g.inclusion(...), ...])`: a root layer, its relations and statements. */
export const schema = <const Rs extends ReadonlyArray<AnyRelation>>(
	name: string,
	relations: Rs,
	statements: ReadonlyArray<Member>
): DefinedLayer<NamesOf<Rs>, RelationsByName<Rs[number]>> =>
	layerValue<NamesOf<Rs>, Rs[number]>(
		name,
		[],
		relations,
		statements,
		relations.map((r): NamesOf<Rs> => r.name),
		here(),
		ownPgSchema,
		[]
	)

/** A layer over `bases` (at least one): its rules read its own relations and every base's. */
export const layer = <
	const Bs extends readonly [
		Layer<string> & HoldsRelations<Readonly<Record<string, AnyRelation>>>,
		...Array<Layer<string> & HoldsRelations<Readonly<Record<string, AnyRelation>>>>
	],
	const Rs extends ReadonlyArray<AnyRelation>
>(
	name: string,
	bases: Bs,
	relations: Rs,
	statements: ReadonlyArray<Member>
): DefinedLayer<
	NamesOf<Rs> | Bs[number]["relationNames"][number],
	RelationsByName<Rs[number] | RelationsOf<Bs[number]>>
> =>
	layerValue<
		NamesOf<Rs> | Bs[number]["relationNames"][number],
		Rs[number] | RelationsOf<Bs[number]>
	>(
		name,
		bases,
		relations,
		statements,
		[
			...relations.map((r): NamesOf<Rs> => r.name),
			...bases.flatMap((b): ReadonlyArray<Bs[number]["relationNames"][number]> => b.relationNames)
		],
		here(),
		ownPgSchema,
		[]
	)

/** A record of entries whose keys and values its type states (claim.ts recordAs). */
const recordOf = <R>(entries: ReadonlyArray<readonly [string, unknown]>): R =>
	recordAs(Object.fromEntries(entries))
