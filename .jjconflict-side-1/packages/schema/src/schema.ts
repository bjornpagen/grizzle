/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * The schema token and its constructors: `g.schema("Qti")` is a pure value naming a schema layer, and every
 * declaration of that layer is made by one of its methods, carrying the layer's name as its `schema`, typed `S`, so a
 * reference across schemas is a tsc error. Each constructor returns a plain value holding its refusals and, where it
 * holds none, its lowering (value.ts DeclInfo); the exported ones are the schema module's declarations (desc-of.ts).
 */

import type * as D from "#schema/desc.ts"
import {
	type CallableOf,
	type ClaimsOf,
	type ExprOf,
	paramsOf,
	type Projection,
	type Readable,
	type RuleBuilder,
	ruleExpr,
	type Lookups,
	lookupsOf
} from "#schema/query.ts"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
import type { Prim, Refined } from "#schema/index.ts"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import type { Prim, Refined } from "#schema/index.ts"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import type { Prim, Refined } from "#schema/index.ts"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { languages, volatilities } from "#schema/desc.ts"
import { armsLowering, noParams, type ReadLayer, type RuleBody, runRule } from "#schema/query.ts"
import {
	type HeadShape,
	projectionHeading,
	type ProjectedHeading,
	type Joins,
	joinsOf,
	type Projected,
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
	attributesOf,
	type Bool,
	type Decl,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	type DeclInfo,
	type DeclKindOf,
	type Expr,
	type FieldType,
	type Free,
	type Heading,
	type HeadingOf,
	headingOf,
	here,
	isBaseField,
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
	leaf,
	type Literals,
	type Lower,
	type Lowered,
	type Lowering,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	nonEmptyOf,
	type Refusal,
	refusedWhen,
	type Row,
	rowOfHeading,
	thenLower,
	type SchemaInfo,
	type Ty,
	type Valued,
	valued,
	writingOf
} from "#schema/value.ts"

const refusedLowering: Lowering<Lowered> = { kind: "refused" }

const lowers = (lower: (l: Lower) => Lowered): Lowering<Lowered> => ({ kind: "lowers", lower })

/** A declaration: it lowers only where it holds no refusal. */
const declInfo = (
	kind: DeclKindOf,
	schema: SchemaInfo,
	name: string,
	span: SourceSpan,
	refusals: ReadonlyArray<Refusal>,
	lowering: Lowering<Lowered>
): DeclInfo => ({
	kind,
	schema,
	name,
	span,
	refusals,
	lowering: refusals.length > 0 ? refusedLowering : lowering
})

const keyRefusals = (
	heading: Heading,
	key: ReadonlyArray<string>,
	span: SourceSpan
): ReadonlyArray<Refusal> => [
	...key.flatMap((k) =>
		refusedWhen(
			!Object.hasOwn(heading, k),
			"GZ0103",
			span,
			`key attribute ${JSON.stringify(k)} is no attribute of the relation`
		)
	),
	...refusedWhen(
		new Set(key).size !== key.length,
		"GZ0104",
		span,
		"a key names an attribute twice"
	),
	...refusedWhen(key.length === 0, "GZ0101", span, "a key needs at least one attribute")
]

export type WriteMode = "insertOnly" | "mutable" | "derived"

/** Whether a write refused by a constraint may disclose that a tuple its caller cannot read exists. */
export type Disclosure = "hidden" | "disclosed"

export interface Relation<
	S extends string,
	H extends Heading,
	M extends WriteMode
> extends Readable<S, H> {
	readonly mode: M
	readonly key: ReadonlyArray<keyof H & string>
}

export interface Refinement<S extends string, N extends string, V>
	extends FieldType<readonly ["refinement", S, N]>, Decl {
	readonly name: N
	/** The literal of `value`, of the refinement type: `V` is its base's literal type (a pattern's inferred text type). */
	readonly of: (value: V) => Valued<readonly ["refinement", S, N]>
}

export interface Enumeration<S extends string, N extends string> extends Decl {
	readonly name: N
	readonly values: ReadonlyArray<string>
	/** One value of the enumerated type, as an attribute's type. */
	readonly one: FieldType<readonly ["enum", S, N]>
	/** A set of its values, as an attribute's type. */
	readonly set: FieldType<readonly ["set", S, N]>
}

export interface Sum<S extends string, N extends string>
	extends FieldType<readonly ["sum", S, N]>, Decl {
	readonly name: N
}

export interface LockGroup<S extends string> extends Decl {
	readonly name: string
	readonly schema: S
}

export interface Claims<S extends string, C extends Heading> extends ClaimsOf<S, C> {
	readonly source: D.ClaimsSource
}

export interface Program<S extends string> extends Decl {
	readonly name: string
	readonly schema: S
}

export interface Principal<S extends string> extends Decl {
	readonly name: string
	readonly schema: S
}

export interface LoginRole<S extends string> extends Decl {
	readonly name: string
	readonly schema: S
}

export interface Constraint<S extends string> extends Decl {
	readonly schema: S
}

/** A key or inclusion constraint a program's changes may raise, answered as the named success arm, not refused. */
export interface ExpectedOutcome<S extends string> {
	readonly constraint: Constraint<S>
	readonly arm: string
}

/** A relation's attributes, for a key or inclusion dependency: the relation and its attributes, in order. */
export interface Columns<S extends string> {
	readonly relation: Readable<S, Heading>
	readonly attributes: ReadonlyArray<string>
	readonly refusals: ReadonlyArray<Refusal>
}

/** A change of an update program, or a read-back: its refusals, and how it lowers where it holds none. */
export interface Change<S extends string> {
	readonly schema: S
	readonly change: Lowering<D.Change>
	readonly refusals: ReadonlyArray<Refusal>
}

export interface ReadBack<S extends string> {
	readonly schema: S
	readonly readBack: ExprOf
	readonly name: string
	readonly span: SourceSpan
}

export interface ChangeTuples<S extends string, H extends Heading> {
	/** Tuples the caller passes as the relation parameter `name`: the relation's caller-written attributes (its key's, to delete). */
	readonly fromInput: (name: string) => GuardedChange<S, H>
	/** Tuples of a rule. */
	readonly fromQuery: (body: (q: RuleBuilder<S>) => Projection) => GuardedChange<S, H>
}

export interface GuardedChange<S extends string, H extends Heading> extends Change<S> {
	/** A guard over each tuple written: the call is refused unless it holds. Chained, each a conjunct. */
	readonly where: (guard: (row: Row<H>, u: Lookups<S>) => Expr<Bool>) => GuardedChange<S, H>
}

export interface UpdateBuilder<S extends string> extends Lookups<S> {
	readonly insert: <H extends Heading>(
		r: Relation<S, H, "insertOnly" | "mutable">
	) => ChangeTuples<S, H>
	readonly put: <H extends Heading>(
		r: Relation<S, H, "insertOnly" | "mutable">
	) => ChangeTuples<S, H>
	readonly update: <H extends Heading>(r: Relation<S, H, "mutable">) => ChangeTuples<S, H>
	readonly delete: <H extends Heading>(r: Relation<S, H, "mutable">) => ChangeTuples<S, H>
	readonly param: <T extends Ty>(name: string, type: FieldType<T>) => Expr<T>
	readonly readBack: (name: string, body: (q: RuleBuilder<S>) => Projection) => ReadBack<S>
}

/** A policy's tuples: every tuple, or those meeting a predicate over the tuple and the principal's claims. */
export type PolicyTuples<S extends string, H extends Heading> =
	| { readonly kind: "all" }
	| { readonly kind: "where"; readonly predicate: (row: Row<H>, p: Lookups<S>) => Expr<Bool> }

export interface Tool<S extends string> {
	readonly program: Program<S>
	readonly title: string
	readonly confirm: D.Confirm
	readonly ui: D.Tool["ui"]
}

export interface Route<S extends string> {
	readonly method: "GET" | "POST"
	readonly path: string
	readonly program: Program<S>
}

export interface Endpoint<S extends string> extends Decl {
	readonly name: string
	readonly schema: S
}

export interface SchemaToken<S extends string, R extends string> extends Decl {
	readonly name: S
	readonly info: SchemaInfo
	/** The layers whose declarations its builders read: itself and every layer below it, by name. */
	readonly readable: ReadonlyArray<R>

	readonly refinement: <const N extends string, V>(
		name: N,
		base: FieldType<Ty> & Literals<V>
	) => Refinement<S, N, V>
	readonly checkedRefinement: <const N extends string, V>(
		name: N,
		base: FieldType<Ty> & Literals<V>,
		check: (value: Expr<Free>) => Expr<Bool>
	) => Refinement<S, N, V>
	readonly enumeration: <const N extends string>(
		name: N,
		values: ReadonlyArray<string>
	) => Enumeration<S, N>
	readonly unorderedEnumeration: <const N extends string>(
		name: N,
		values: ReadonlyArray<string>
	) => Enumeration<S, N>
	readonly sum: <const N extends string>(
		name: N,
		arms: Readonly<Record<string, Heading>>
	) => Sum<S, N>

	readonly relation: <H extends Heading>(
		name: string,
		attributes: H,
		key: ReadonlyArray<keyof H & string>
	) => Relation<S, H, "insertOnly">
	readonly mutable: <H extends Heading>(
		group: LockGroup<R>,
		name: string,
		attributes: H,
		key: ReadonlyArray<keyof H & string>
	) => Relation<S, H, "mutable">
	readonly derived: <H extends Heading>(
		name: string,
		heading: H,
		key: ReadonlyArray<keyof H & string>,
		body: (d: RuleBuilder<R>) => Projection
	) => Relation<S, H, "derived">
	readonly constant: <H extends Heading>(
		name: string,
		heading: H,
		key: ReadonlyArray<keyof H & string>,
		tuples: ReadonlyArray<{ readonly [K in keyof H]: Valued<Ty> }>
	) => Relation<S, H, "derived">

	readonly lockGroup: (
		name: string,
		key: Heading,
		firstInsert: "writeOnce" | "any",
		locking: "keyed" | "bulk"
	) => LockGroup<S>
	readonly key: (name: string, disclosure: Disclosure, columns: Columns<R>) => Constraint<S>
	readonly inclusion: (
		name: string,
		disclosure: Disclosure,
		from: Columns<R>,
		to: Columns<R>
	) => Constraint<S>
	readonly tupleConstraint: <H extends Heading>(
		name: string,
		disclosure: Disclosure,
		r: Relation<R, H, WriteMode>,
		predicate: (row: Row<H>) => Expr<Bool>
	) => Constraint<S>
	readonly denial: (
		name: string,
		disclosure: Disclosure,
		violations: (q: RuleBuilder<R>) => Projection
	) => Constraint<S>
	readonly firstWriterWinsKey: <H extends Heading>(
		name: string,
		disclosure: Disclosure,
		r: Relation<R, H, "insertOnly" | "mutable">
	) => Constraint<S>
	readonly denseSequence: <H extends Heading>(
		name: string,
		disclosure: Disclosure,
		r: Relation<R, H, "insertOnly" | "mutable">,
		attribute: keyof H & string
	) => Constraint<S>

	readonly fn: (
		name: string,
		args: Heading,
		returns: D.Fn["returns"],
		language: D.Fn["language"],
		volatility: D.Fn["volatility"],
		body: string
	) => Program<S>
	readonly relationFn: <A extends Heading, H extends Heading>(
		name: string,
		args: A,
		returns: H,
		rows: number,
		language: D.Fn["language"],
		volatility: D.Fn["volatility"],
		body: string
	) => CallableOf<S, A, H>
	readonly claims: <C extends Heading>(
		name: string,
		attributes: C,
		source: D.ClaimsSource
	) => Claims<S, C>

	readonly query: (name: string, body: (q: RuleBuilder<R>) => Projection) => Program<S>
	readonly queryOne: (name: string, body: (q: RuleBuilder<R>) => Projection) => Program<S>
	readonly updateProgram: (
		name: string,
		mode: "call" | "load",
		body: (u: UpdateBuilder<R>) => ReadonlyArray<Change<R> | ReadBack<R>>,
		expected: ReadonlyArray<ExpectedOutcome<R>>
	) => Program<S>

	readonly principal: (
		name: string,
		claims: ReadonlyArray<Claims<R, Heading>>,
		reads: ReadonlyArray<Program<R> | Readable<R, Heading>>,
		updates: ReadonlyArray<Program<R>>,
		releases: ReadonlyArray<{
			readonly relation: Readable<R, Heading>
			readonly kind: "guarded" | "interactive"
		}>,
		hiddenReads: ReadonlyArray<Readable<R, Heading>>
	) => Principal<S>
	readonly readPolicy: <H extends Heading>(
		principal: Principal<R>,
		r: Relation<R, H, WriteMode>,
		attributes: ReadonlyArray<keyof H & string>,
		using: PolicyTuples<R, H>
	) => Constraint<S>
	readonly insertPolicy: <H extends Heading>(
		principal: Principal<R>,
		r: Relation<R, H, WriteMode>,
		check: PolicyTuples<R, H>
	) => Constraint<S>
	readonly updatePolicy: <H extends Heading>(
		principal: Principal<R>,
		r: Relation<R, H, WriteMode>,
		attributes: ReadonlyArray<keyof H & string>,
		using: PolicyTuples<R, H>,
		check: PolicyTuples<R, H>
	) => Constraint<S>
	readonly deletePolicy: <H extends Heading>(
		principal: Principal<R>,
		r: Relation<R, H, WriteMode>,
		using: PolicyTuples<R, H>
	) => Constraint<S>
	readonly loginRole: (
		name: string,
		principals: ReadonlyArray<Principal<R>>,
		connections: number,
		slaMillis: number
	) => LoginRole<S>

	readonly mcp: (
		name: string,
		title: string,
		loginRole: LoginRole<R>,
		principal: Principal<R>,
		description: string,
		apps: "reads" | "readsAndWrites",
		tools: ReadonlyArray<Tool<R>>,
		resources: ReadonlyArray<D.McpResource>
	) => Endpoint<S>
	readonly http: (
		name: string,
		loginRole: LoginRole<R>,
		principal: Principal<R>,
		routes: ReadonlyArray<Route<R>>
	) => Endpoint<S>
}

const sideOf = (c: Columns<string>, l: Lower, attributes: D.NonEmpty<string>): D.Side => {
	const [first, ...rest] = attributes
	return {
		relation: l.ref(c.relation),
		terms: [
			{ kind: "attribute", attribute: first },
			...rest.map((attribute) => ({ kind: "attribute" as const, attribute }))
		],
		where: []
	}
}

const fieldRow = <H extends Heading>(heading: H): Row<H> =>
	rowOfHeading(heading, (attribute) => ({ kind: "field", attribute }))

const builtSchema = <S extends R, R extends string>(
	name: S,
	info: SchemaInfo,
	readable: ReadonlyArray<R>
): SchemaToken<S, R> => {
	const relationValue = <H extends Heading, M extends WriteMode>(
		span: SourceSpan,
		n: string,
		heading: H,
		key: ReadonlyArray<keyof H & string>,
		mode: M,
		refusals: ReadonlyArray<Refusal>,
		definition: Lowering<(entries: HeadingOf) => D.Definition>
	): Relation<S, H, M> => {
		const h = headingOf(heading, span, `relation ${n}`)
		const k = nonEmptyOf(key)
		return {
			name: n,
			heading,
			key,
			mode,
			schema: name,
			decl: declInfo(
				"relation",
				info,
				n,
				span,
				[...h.refusals, ...keyRefusals(heading, key, span), ...refusals],
				h.entries.kind === "nonEmpty" && k.kind === "nonEmpty"
					? relationLowering(span, n, k.items, h.entries.items, definition)
					: refusedLowering
			)
		}
	}
	const baseOf = (l: Lower, entries: HeadingOf, writeMode: D.WriteMode): D.Definition => {
		const [[first, firstSpec], ...rest] = entries
		const attribute = (n: string, spec: FieldType<Ty>): D.BaseAttribute => ({
			name: n,
			type: spec.type(l),
			writing: writingOf(spec, l)
		})
		return {
			kind: "base",
			writeMode,
			attributes: [attribute(first, firstSpec), ...rest.map(([n, s]) => attribute(n, s))]
		}
	}
	const constraintValue = (
		cname: string,
		disclosure: Disclosure,
		span: SourceSpan,
		refusals: ReadonlyArray<Refusal>,
		lowering: Lowering<(l: Lower) => D.ConstraintRule>
	): Constraint<S> => ({
		schema: name,
		decl: declInfo(
			"constraint",
			info,
			cname,
			span,
			refusals,
			thenLower(lowering, (l, rule) => ({
				kind: "constraint",
				node: l.spanned({ name: cname, disclosure, rule: rule(l) }, span)
			}))
		)
	})
	const policyValue = (
		principal: Principal<R>,
		r: Readable<R, Heading>,
		span: SourceSpan,
		refusals: ReadonlyArray<Refusal>,
		rule: Lowering<(l: Lower) => D.PolicyRule>
	): Constraint<S> => ({
		schema: name,
		decl: declInfo(
			"policy",
			info,
			"",
			span,
			refusals,
			thenLower(rule, (l, ruleOf) => ({
				kind: "policy",
				node: l.spanned({ principal: l.ref(principal), relation: l.ref(r), rule: ruleOf(l) }, span)
			}))
		)
	})
	const always = (
		node: (l: Lower) => D.ConstraintRule
	): Lowering<(l: Lower) => D.ConstraintRule> => ({
		kind: "lowers",
		lower: () => node
	})
	const queryValue = (
		span: SourceSpan,
		n: string,
		cardinality: "many" | "one",
		body: (q: RuleBuilder<R>) => Projection
	): Program<S> => {
		const params = paramsOf("parameters")
		const e = ruleExpr<R>(span, params, body)
		return {
			name: n,
			schema: name,
			decl: declInfo(
				"query",
				info,
				n,
				span,
				[...e.refusals, ...params.refusals()],
				thenLower(e.lowering, (l, lowered) => ({
					kind: "query",
					node: l.spanned({ name: n, cardinality, params: params.lower(l), body: lowered }, span)
				}))
			)
		}
	}
	const self: SchemaToken<S, R> = {
		name,
		info,
		readable,
		decl: declInfo("schema", info, info.name, info.span, [], refusedLowering),

		refinement: (n, base) => refinementValue(name, info, here(), n, base, { kind: "none" }),
		checkedRefinement: (n, base, check) =>
			refinementValue(name, info, here(), n, base, {
				kind: "check",
				predicate: check(leaf(["free"], { kind: "value" }))
			}),
		enumeration: (n, values) =>
			enumerationValue<S, typeof n>(name, info, here(), n, values, "ordered"),
		unorderedEnumeration: (n, values) =>
			enumerationValue<S, typeof n>(name, info, here(), n, values, "unordered"),
		sum: (n, arms) => {
			const span = here()
			const entries = nonEmptyOf(Object.entries(arms))
			const decl = declInfo(
				"sum",
				info,
				n,
				span,
				[
					...Object.values(arms).flatMap((fields) =>
						Object.values(fields).flatMap((t) => t.refusals)
					),
					...refusedWhen(
						entries.kind === "empty",
						"GZ0101",
						span,
						`sum type ${n} needs at least one arm`
					)
				],
				entries.kind === "nonEmpty"
					? lowers((l) => {
							const arm = ([tag, fields]: readonly [string, Heading]): D.SumArm => ({
								tag,
								attributes: Object.entries(fields).map(([a, t]) => ({ name: a, type: t.type(l) })),
								check: { kind: "none" }
							})
							const [first, ...rest] = entries.items
							return {
								kind: "sum",
								node: l.spanned({ name: n, arms: [arm(first), ...rest.map(arm)] }, span)
							}
						})
					: refusedLowering
			)
			const ref: Decl = { decl }
			return {
				name: n,
				decl,
				refusals: [],
				ty: ["sum", name, n],
				type: (l) => ({ kind: "sum", name: l.ref(ref) })
			}
		},

		relation: (n, attributes, key) =>
			relationValue(here(), n, attributes, key, "insertOnly", [], {
				kind: "lowers",
				lower: (l) => (entries) => baseOf(l, entries, { kind: "insertOnly" })
			}),
		mutable: (group, n, attributes, key) =>
			relationValue(here(), n, attributes, key, "mutable", [], {
				kind: "lowers",
				lower: (l) => (entries) => baseOf(l, entries, { kind: "mutable", lockGroup: l.ref(group) })
			}),
		derived: (n, heading, key, body) => {
			const span = here()
			const params = paramsOf("none")
			const e = ruleExpr<R>(span, params, body)
			return relationValue(
				span,
				n,
				heading,
				key,
				"derived",
				[...e.refusals, ...params.refusals()],
				thenLower(e.lowering, (l, lowered) => (entries: HeadingOf) => ({
					kind: "derived",
					heading: attributesOf(entries, l),
					body: lowered
				}))
			)
		},
		constant: (n, heading, key, tuples) => {
			const span = here()
			const attributes = Object.keys(heading)
			const cells = tuples.map((t) => attributes.map((a) => t[a]))
			return relationValue(
				span,
				n,
				heading,
				key,
				"derived",
				[
					...cells.flatMap((row) => row.flatMap((c) => (c === undefined ? [] : c.refusals))),
					...refusedWhen(
						cells.some((row) => row.includes(undefined)),
						"GZ0103",
						span,
						`a tuple of ${n} lacks a value of an attribute`
					)
				],
				{
					kind: "lowers",
					lower: (l) => (entries) => ({
						kind: "derived",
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
						)
					})
				}
			)
		},

		lockGroup: (n, key, firstInsert, locking) => {
			const span = here()
			const h = headingOf(key, span, `lock group ${n}'s key`)
			return {
				name: n,
				schema: name,
				decl: declInfo(
					"lockGroup",
					info,
					n,
					span,
					h.refusals,
					h.entries.kind === "nonEmpty"
						? ((items: HeadingOf) =>
								lowers((l) => ({
									kind: "lockGroup",
									node: l.spanned(
										{ name: n, key: attributesOf(items, l), firstInsert, locking },
										span
									)
								})))(h.entries.items)
						: refusedLowering
				)
			}
		},
		key: (cname, disclosure, columns) => {
			const span = here()
			const side = sideLowering(columns, span)
			return constraintValue(
				cname,
				disclosure,
				span,
				side.refusals,
				thenLower(side.lowering, (_, s) => (l: Lower): D.ConstraintRule => ({
					kind: "key",
					side: s(l)
				}))
			)
		},
		inclusion: (cname, disclosure, from, to) => {
			const span = here()
			const f = sideLowering(from, span)
			const t = sideLowering(to, span)
			return constraintValue(
				cname,
				disclosure,
				span,
				[
					...f.refusals,
					...t.refusals,
					...refusedWhen(
						from.attributes.length !== to.attributes.length,
						"GZ0102",
						span,
						"an inclusion dependency's sides have one arity"
					)
				],
				f.lowering.kind === "lowers" && t.lowering.kind === "lowers"
					? pairLowering(f.lowering.lower, t.lowering.lower)
					: { kind: "refused" }
			)
		},
		tupleConstraint: (n, disclosure, r, predicate) => {
			const p = predicate(fieldRow(r.heading))
			return constraintValue(
				n,
				disclosure,
				here(),
				p.refusals,
				always((l) => ({ kind: "tuple", relation: l.ref(r), predicate: p.expr(l) }))
			)
		},
		denial: (n, disclosure, violations) => {
			const span = here()
			const params = paramsOf("none")
			const e = ruleExpr<R>(span, params, violations)
			return constraintValue(
				n,
				disclosure,
				span,
				[...e.refusals, ...params.refusals()],
				thenLower(e.lowering, (_, lowered) => (): D.ConstraintRule => ({
					kind: "denial",
					violations: lowered
				}))
			)
		},
		firstWriterWinsKey: (n, disclosure, r) =>
			constraintValue(
				n,
				disclosure,
				here(),
				[],
				always((l) => ({ kind: "firstWriterWinsKey", relation: l.ref(r) }))
			),
		denseSequence: (n, disclosure, r, attribute) => {
			const span = here()
			return constraintValue(
				n,
				disclosure,
				span,
				refusedWhen(
					!Object.hasOwn(r.heading, attribute),
					"GZ0103",
					span,
					`no attribute ${JSON.stringify(attribute)}`
				),
				always((l) => ({ kind: "denseSequence", relation: l.ref(r), attribute }))
			)
		},

		fn: (n, args, returns, language, volatility, body) => {
			const span = here()
			return {
				name: n,
				schema: name,
				decl: declInfo(
					"function",
					info,
					n,
					span,
					Object.values(args).flatMap((t) => t.refusals),
					lowers((l) => ({
						kind: "function",
						node: l.spanned(
							{
								name: n,
								args: Object.entries(args).map(([a, t]) => ({ name: a, type: t.type(l) })),
								returns,
								language,
								volatility,
								body
							},
							span
						)
					}))
				)
			}
		},
		relationFn: (n, args, returns, rows, language, volatility, body) => {
			const span = here()
			const h = headingOf(returns, span, `function ${n}'s result`)
			const refusals = [
				...Object.values(args).flatMap((t) => t.refusals),
				...h.refusals,
				...refusedWhen(
					!Number.isSafeInteger(rows) || rows < 1,
					"GZ0103",
					span,
					`function ${n}'s row bound is no whole number of at least 1`
				)
			]
			return {
				name: n,
				args,
				heading: returns,
				schema: name,
				decl: declInfo(
					"function",
					info,
					n,
					span,
					refusals,
					h.entries.kind === "nonEmpty"
						? ((items: HeadingOf) =>
								lowers((l) => ({
									kind: "function",
									node: l.spanned(
										{
											name: n,
											args: Object.entries(args).map(([a, t]) => ({ name: a, type: t.type(l) })),
											returns: { kind: "relation", heading: attributesOf(items, l), rows },
											language,
											volatility,
											body
										},
										span
									)
								})))(h.entries.items)
						: refusedLowering
				)
			}
		},
		claims: (n, attributes, source) => {
			const span = here()
			const h = headingOf(attributes, span, `claims ${n}`)
			return {
				name: n,
				attributes,
				source,
				schema: name,
				decl: declInfo(
					"claims",
					info,
					n,
					span,
					h.refusals,
					h.entries.kind === "nonEmpty"
						? ((items: HeadingOf) =>
								lowers((l) => ({
									kind: "claims",
									node: l.spanned({ name: n, attributes: attributesOf(items, l), source }, span)
								})))(h.entries.items)
						: refusedLowering
				)
			}
		},

		query: (n, body) => queryValue(here(), n, "many", body),
		queryOne: (n, body) => queryValue(here(), n, "one", body),
		updateProgram: (n, mode, body, expected) => {
			const span = here()
			const params = paramsOf("parameters")
			const items = body(updateBuilder<R>(name, params))
			const changes = items.filter(isChange)
			const lowerable = nonEmptyOf(
				changes.flatMap((c) => (c.change.kind === "lowers" ? [c.change.lower] : []))
			)
			const reads = items.filter(isReadBack)
			return {
				name: n,
				schema: name,
				decl: declInfo(
					"updateProgram",
					info,
					n,
					span,
					[
						...items.flatMap((i) => (isChange(i) ? i.refusals : i.readBack.refusals)),
						...params.refusals(),
						...refusedWhen(
							changes.length === 0,
							"GZ0101",
							span,
							`update program ${n} needs at least one change`
						),
						...expected.flatMap((e, i) =>
							refusedWhen(
								expected.some(
									(o, j) =>
										j < i &&
										(o.arm === e.arm ||
											(o.constraint.decl.schema.name === e.constraint.decl.schema.name &&
												o.constraint.decl.name === e.constraint.decl.name))
								),
								"GZ0104",
								span,
								`update program ${n} names the arm ${JSON.stringify(e.arm)} or its constraint twice`
							)
						)
					],
					lowerable.kind === "nonEmpty"
						? lowers((l) => {
								const [first, ...rest] = lowerable.items
								return {
									kind: "updateProgram",
									node: l.spanned(
										{
											name: n,
											mode,
											params: params.lower(l),
											changes: [first(l), ...rest.map((c) => c(l))],
											reads: reads.flatMap((r) =>
												r.readBack.lowering.kind === "lowers"
													? [
															l.spanned(
																{ name: r.name, body: r.readBack.lowering.lower(l) },
																r.span
															)
														]
													: []
											),
											expected: expected.map((e) => ({
												constraint: l.ref(e.constraint),
												arm: e.arm
											}))
										},
										span
									)
								}
							})
						: refusedLowering
				)
			}
		},

		principal: (n, claims, reads, updates, releases, hiddenReads) => {
			const span = here()
			return {
				name: n,
				schema: name,
				decl: declInfo(
					"principal",
					info,
					n,
					span,
					[],
					lowers((l) => ({
						kind: "principal",
						node: l.spanned(
							{
								name: n,
								claims: claims.map((c) => l.ref(c)),
								reads: reads.map((r) => l.ref(r)),
								updates: updates.map((u) => l.ref(u)),
								releases: releases.map((r) => ({ relation: l.ref(r.relation), kind: r.kind })),
								hiddenReads: hiddenReads.map((r) => l.ref(r))
							},
							span
						)
					}))
				)
			}
		},
		readPolicy: (principal, r, attributes, using) => {
			const span = here()
			const u = tuplesOf(r, using)
			const as = nonEmptyOf(attributes)
			return policyValue(
				principal,
				r,
				span,
				[
					...u.refusals,
					...refusedWhen(
						as.kind === "empty",
						"GZ0101",
						span,
						"a read policy names at least one attribute"
					),
					...attributes.flatMap((a) =>
						refusedWhen(
							!Object.hasOwn(r.heading, a),
							"GZ0103",
							span,
							`no attribute ${JSON.stringify(a)} to read`
						)
					)
				],
				as.kind === "nonEmpty"
					? ((items: D.NonEmpty<string>) => ({
							kind: "lowers" as const,
							lower: () => (l: Lower) => ({
								kind: "read" as const,
								attributes: items,
								using: u.lower(l)
							})
						}))(as.items)
					: { kind: "refused" }
			)
		},
		insertPolicy: (principal, r, check) => {
			const c = tuplesOf(r, check)
			return policyValue(principal, r, here(), c.refusals, {
				kind: "lowers",
				lower: () => (l) => ({ kind: "insert", check: c.lower(l) })
			})
		},
		updatePolicy: (principal, r, attributes, using, check) => {
			const span = here()
			const u = tuplesOf(r, using)
			const c = tuplesOf(r, check)
			const as = nonEmptyOf(attributes)
			return policyValue(
				principal,
				r,
				span,
				[
					...u.refusals,
					...c.refusals,
					...refusedWhen(
						as.kind === "empty",
						"GZ0101",
						span,
						"an update policy names at least one attribute"
					),
					...attributes.flatMap((a) =>
						refusedWhen(
							!Object.hasOwn(r.heading, a),
							"GZ0103",
							span,
							`no attribute ${JSON.stringify(a)} to update`
						)
					)
				],
				as.kind === "nonEmpty"
					? ((items: D.NonEmpty<string>) => ({
							kind: "lowers" as const,
							lower: () => (l: Lower) => ({
								kind: "update" as const,
								attributes: items,
								using: u.lower(l),
								check: c.lower(l)
							})
						}))(as.items)
					: { kind: "refused" }
			)
		},
		deletePolicy: (principal, r, using) => {
			const u = tuplesOf(r, using)
			return policyValue(principal, r, here(), u.refusals, {
				kind: "lowers",
				lower: () => (l) => ({ kind: "delete", using: u.lower(l) })
			})
		},
		loginRole: (n, principals, connections, slaMillis) => {
			const span = here()
			const ps = nonEmptyOf(principals)
			return {
				name: n,
				schema: name,
				decl: declInfo(
					"loginRole",
					info,
					n,
					span,
					[
						...refusedWhen(
							ps.kind === "empty",
							"GZ0101",
							span,
							`login role ${n} needs at least one principal`
						),
						...refusedWhen(
							!Number.isSafeInteger(connections) || connections < 1,
							"GZ0102",
							span,
							"a login role holds at least one connection"
						),
						...refusedWhen(
							!Number.isSafeInteger(slaMillis) || slaMillis < 1,
							"GZ0102",
							span,
							"a login role's deadline is at least one millisecond"
						)
					],
					ps.kind === "nonEmpty"
						? lowers((l) => {
								const [first, ...rest] = ps.items
								return {
									kind: "loginRole",
									node: l.spanned(
										{
											name: n,
											principals: [l.ref(first), ...rest.map((p) => l.ref(p))],
											connections,
											slaMillis
										},
										span
									)
								}
							})
						: refusedLowering
				)
			}
		},
		mcp: (n, title, loginRole, principal, description, apps, tools, resources) => {
			const span = here()
			const ts = nonEmptyOf(tools)
			const confirmRefusals = tools.flatMap((t) => {
				const fields = t.confirm.kind === "elicit" ? t.confirm.fields : []
				return [
					...refusedWhen(
						t.confirm.kind === "elicit" && t.program.decl.kind !== "updateProgram",
						"GZ0103",
						span,
						`tool ${t.title} confirms a call that only reads: a write's calls alone are confirmed`
					),
					...fields.flatMap((f, i) => [
						...refusedWhen(
							fields.some((o, j) => j < i && o.name === f.name),
							"GZ0104",
							span,
							`tool ${t.title}'s confirmation asks ${JSON.stringify(f.name)} twice`
						),
						...(f.kind === "choice"
							? f.options.flatMap((o, i2) =>
									refusedWhen(
										f.options.some((p, j) => j < i2 && p.value === o.value),
										"GZ0104",
										span,
										`choice ${JSON.stringify(f.name)} offers ${JSON.stringify(o.value)} twice`
									)
								)
							: [])
					])
				]
			})
			return {
				name: n,
				schema: name,
				decl: declInfo(
					"endpoint",
					info,
					n,
					span,
					[
						...refusedWhen(
							ts.kind === "empty",
							"GZ0101",
							span,
							`MCP endpoint ${n} needs at least one tool`
						),
						...confirmRefusals
					],
					ts.kind === "nonEmpty"
						? lowers((l) => {
								const tool = (t: Tool<R>): D.Tool => ({
									program: l.ref(t.program),
									title: t.title,
									confirm: t.confirm,
									ui: t.ui
								})
								const [first, ...rest] = ts.items
								return {
									kind: "endpoint",
									node: l.spanned(
										{
											kind: "mcp",
											name: n,
											title,
											loginRole: l.ref(loginRole),
											principal: l.ref(principal),
											description,
											apps,
											tools: [tool(first), ...rest.map(tool)],
											resources
										},
										span
									)
								}
							})
						: refusedLowering
				)
			}
		},
		http: (n, loginRole, principal, routes) => {
			const span = here()
			const rs = nonEmptyOf(routes)
			return {
				name: n,
				schema: name,
				decl: declInfo(
					"endpoint",
					info,
					n,
					span,
					refusedWhen(
						rs.kind === "empty",
						"GZ0101",
						span,
						`HTTP endpoint ${n} needs at least one route`
					),
					rs.kind === "nonEmpty"
						? lowers((l) => {
								const route = (r: Route<R>): D.Route => ({
									method: r.method,
									path: r.path,
									program: l.ref(r.program)
								})
								const [first, ...rest] = rs.items
								return {
									kind: "endpoint",
									node: l.spanned(
										{
											kind: "http",
											name: n,
											loginRole: l.ref(loginRole),
											principal: l.ref(principal),
											routes: [route(first), ...rest.map(route)]
										},
										span
									)
								}
							})
						: refusedLowering
				)
			}
		}
	}
	return self
}

/** A policy rule's tuples: every tuple, or those a predicate over the tuple and the principal's claims admits. */
const tuplesOf = <S extends string, H extends Heading>(
	r: Readable<S, H>,
	tuples: PolicyTuples<S, H>
): { readonly refusals: ReadonlyArray<Refusal>; readonly lower: (l: Lower) => D.PolicyTuples } => {
	if (tuples.kind === "all") {
		return { refusals: [], lower: () => ({ kind: "all" }) }
	}
	const predicate = tuples.predicate(fieldRow(r.heading), lookupsOf<S>())
	return {
		refusals: predicate.refusals,
		lower: (l) => ({ kind: "where", predicate: predicate.expr(l) })
	}
}

/** A relation lowered with its key and heading, which its builder found non-empty. */
const relationLowering = (
	span: SourceSpan,
	name: string,
	key: D.NonEmpty<string>,
	entries: HeadingOf,
	definition: Lowering<(entries: HeadingOf) => D.Definition>
): Lowering<Lowered> =>
	thenLower(definition, (l, define) => ({
		kind: "relation",
		node: l.spanned({ name, key, definition: define(entries) }, span)
	}))

/** A side's lowering from its columns, or its refusals where it names no attribute. */
const sideLowering = (
	c: Columns<string>,
	span: SourceSpan
): {
	readonly refusals: ReadonlyArray<Refusal>
	readonly lowering: Lowering<(l: Lower) => D.Side>
} => {
	const attributes = nonEmptyOf(c.attributes)
	return {
		refusals: [
			...c.refusals,
			...refusedWhen(
				attributes.kind === "empty",
				"GZ0101",
				span,
				"a side needs at least one attribute"
			)
		],
		lowering:
			attributes.kind === "nonEmpty"
				? ((items: D.NonEmpty<string>) => ({
						kind: "lowers" as const,
						lower: () => (l: Lower) => sideOf(c, l, items)
					}))(attributes.items)
				: { kind: "refused" }
	}
}

const pairLowering = (
	from: (l: Lower) => (l: Lower) => D.Side,
	to: (l: Lower) => (l: Lower) => D.Side
): Lowering<(l: Lower) => D.ConstraintRule> => ({
	kind: "lowers",
	lower: (l) => () => ({ kind: "inclusion", from: from(l)(l), to: to(l)(l) })
})

const refinementValue = <S extends string, N extends string, V>(
	schemaName: S,
	info: SchemaInfo,
	span: SourceSpan,
	name: N,
	base: FieldType<Ty> & Literals<V>,
	check: { readonly kind: "none" } | { readonly kind: "check"; readonly predicate: Expr<Bool> }
): Refinement<S, N, V> => {
	const decl = declInfo(
		"refinement",
		info,
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	lowers,
	type Member,
	type Order,
	memberLocus,
	nonEmptyOf,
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

// ---------------------------------------------------------------------------------------------------------------
// Option values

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

// ---------------------------------------------------------------------------------------------------------------
// Named types

export interface Refinement<N extends string, B extends Ty, V>
	extends FieldType<readonly ["refinement", N, B]>, Decl {
	readonly name: N
	/** The literal of `value`, of the refinement type: `V` is its base's literal type (a pattern's inferred text type). */
	readonly of: (value: V) => Valued<readonly ["refinement", N, B]>
}

export interface Enumeration<N extends string, Vs extends string, O extends Order> extends Decl {
	readonly name: N
	/** Each value of the enumerated type, by its name: `Kind.value.element`. */
	readonly value: { readonly [V in Vs]: Valued<readonly ["enum", N, O]> }
	/** Its values' names in declared order (v1's `handles`), as the host holds them: `Kind.values.includes(text)`. */
	readonly values: readonly [Vs, ...Array<Vs>]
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
	/** A set of its values, as an attribute's type. */
	readonly set: FieldType<readonly ["set", N]>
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
}

const refinementOf = <const N extends string, B extends Ty, V, W extends object>(
	span: SourceSpan,
	name: N,
	base: FieldType<B> & Literals<B, V> & W,
	check:
		| { readonly kind: "none" }
		| { readonly kind: "check"; readonly predicate: Expr<Bool, never> }
): Refinement<N, B, V> & WithinOf<W> => {
	const decl = declInfo(
		"refinement",
		typeLocus,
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	const ty: readonly ["refinement", S, N] = ["refinement", schemaName, name]
	return {
=======
	const ty: readonly ["refinement", N, B] = ["refinement", name, base.ty]
	const refined: Refinement<N, B, V> = {
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	const ty: readonly ["refinement", N, B] = ["refinement", name, base.ty]
	const refined: Refinement<N, B, V> = {
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	const ty: readonly ["refinement", N, B] = ["refinement", name, base.ty]
	const refined: Refinement<N, B, V> = {
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	const ty: readonly ["refinement", N, B] = ["refinement", name, base.ty]
	const refined: Refinement<N, B, V> = {
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		name,
		decl,
		refusals: [],
		ty,
		type: (l) => ({ kind: "refinement", name: l.ref(ref) }),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		of: (value) => {
			const inner = base.of(value)
			return valued(ty, inner.value, inner.refusals)
		}
	}
}

const enumerationValue = <S extends string, N extends string>(
	schemaName: S,
	info: SchemaInfo,
	span: SourceSpan,
	name: N,
	values: ReadonlyArray<string>,
	order: "ordered" | "unordered"
): Enumeration<S, N> => {
	const vs = nonEmptyOf(values)
	const decl = declInfo(
		"enumeration",
		info,
		name,
		span,
		[
			...refusedWhen(
				vs.kind === "empty",
				"GZ0101",
				span,
				`enumerated type ${name} needs at least one value`
			),
			...refusedWhen(
				new Set(values).size !== values.length,
				"GZ0104",
				span,
				`enumerated type ${name} names a value twice`
			)
		],
		vs.kind === "nonEmpty"
			? lowers((l) => ({
					kind: "enumeration",
					node: l.spanned({ name, values: { kind: order, values: vs.items } }, span)
				}))
			: refusedLowering
	)
	const ref: Decl = { decl }
	return {
		name,
		values,
		decl,
		one: {
			ty: ["enum", schemaName, name],
			refusals: [],
			type: (l) => ({ kind: "enum", name: l.ref(ref), only: { kind: "every" } })
		},
		set: {
			ty: ["set", schemaName, name],
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		// A literal of the refinement is typed by the refinement itself, never by its base, wherever it stands (a cond's
		// arm beside a cast to the refinement, a head constant), so it cannot decay to its base's type.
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
): Refinement<N, B, V> & WithinOf<W> => refinementOf(here(), name, base, { kind: "none" })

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
): Refinement<N, B, V> & WithinOf<W> =>
	refinementOf(here(), name, base, {
		kind: "check",
		predicate: check(leaf(base.ty, { kind: "value" }))
	})

const enumerationOf = <const N extends string, const Vs extends string, O extends Order>(
	span: SourceSpan,
	name: N,
	values: readonly [Vs, ...Array<Vs>],
	order: O
): Enumeration<N, Vs, O> => {
	const [first, ...rest] = values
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
							? { kind: "ordered", values: [first, ...rest] }
							: { kind: "unordered", values: [first, ...rest] }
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
		kept: ReadonlyArray<Vs>,
		span: SourceSpan
	): FieldType<readonly ["enum", N, O]> & Literals<readonly ["enum", N, O], Vs> => {
		const [first, ...rest] = kept
		return {
			ty,
			refusals: [
				...refusedWhen(
					named.some((v) => !values.some((w) => w === v)),
					"GZ0102",
					span,
					`${name}.${form} names a value of no value of ${name}`
				),
				...refusedWhen(
					new Set(named).size !== named.length,
					"GZ0104",
					span,
					`${name}.${form} names a value twice`
				),
				...refusedWhen(
					first === undefined,
					"GZ0102",
					span,
					`${name}.except leaves no value of ${name}`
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
			ty: ["set", name],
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
			refusals: [],
			type: (l) => ({ kind: "set", enumeration: l.ref(ref) })
		}
	}
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
const isChange = <S extends string>(item: Change<S> | ReadBack<S>): item is Change<S> =>
	"change" in item
const isReadBack = <S extends string>(item: Change<S> | ReadBack<S>): item is ReadBack<S> =>
	"readBack" in item

const callerAttributes = <H extends Heading>(
	r: Relation<string, H, WriteMode>,
	op: D.ChangeOp
): Heading =>
	Object.fromEntries(
		Object.entries(r.heading).filter(([a, spec]) =>
			op === "delete" ? r.key.includes(a) : !isBaseField(spec)
		)
	)

const updateBuilder = <S extends string>(
	schemaName: S,
	params: ReturnType<typeof paramsOf>
): UpdateBuilder<S> => {
	const changeTuples =
		(op: D.ChangeOp) =>
		<H extends Heading>(r: Relation<S, H, WriteMode>): ChangeTuples<S, H> => {
			const span = here()
			const guarded = (
				tuples: Lowering<D.Tuples>,
				refusals: ReadonlyArray<Refusal>,
				guards: ReadonlyArray<Expr<Bool>>
			): GuardedChange<S, H> => ({
				schema: schemaName,
				refusals: [...refusals, ...guards.flatMap((g) => g.refusals)],
				change: thenLower(tuples, (l, t) =>
					l.spanned(
						{ op, relation: l.ref(r), tuples: t, guards: guards.map((g) => g.expr(l)) },
						span
					)
				),
				where: (guard) =>
					guarded(tuples, refusals, [
						...guards,
						guard(
							rowOfHeading(r.heading, (attribute) => ({ kind: "row", attribute })),
							lookupsOf<S>()
						)
					])
			})
			return {
				fromInput: (n) => {
					const heading = callerAttributes(r, op)
					const h = headingOf(heading, here(), `the relation parameter ${n}`)
					if (h.entries.kind === "nonEmpty") {
						const items = h.entries.items
						params.add(n, (l) => ({ kind: "relation", heading: attributesOf(items, l) }), here())
					}
					return guarded(
						{ kind: "lowers", lower: () => ({ kind: "param", name: n }) },
						h.refusals,
						[]
					)
				},
				fromQuery: (body) => {
					const e = ruleExpr<S>(here(), params, body)
					return guarded(
						thenLower(e.lowering, (_, b): D.Tuples => ({ kind: "expr", body: b })),
						e.refusals,
						[]
					)
				}
			}
		}
	return {
		...lookupsOf<S>(),
		insert: changeTuples("insert"),
		put: changeTuples("put"),
		update: changeTuples("update"),
		delete: changeTuples("delete"),
		param: (n, type) => {
			params.add(n, (l) => ({ kind: "scalar", type: type.type(l) }), here())
			return leaf(type.ty, { kind: "param", name: n })
		},
		readBack: (n, body) => {
			const span = here()
			return { schema: schemaName, name: n, span, readBack: ruleExpr<S>(span, params, body) }
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** An enumerated type whose values are ordered as listed. */
export const enumeration = <const N extends string, const Vs extends string>(
	name: N,
	values: readonly [Vs, ...Array<Vs>]
): Enumeration<N, Vs, "ordered"> => enumerationOf(here(), name, values, "ordered")

/** An enumerated type whose values have no order. */
export const unorderedEnumeration = <const N extends string, const Vs extends string>(
	name: N,
	values: readonly [Vs, ...Array<Vs>]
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
		const span = here()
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
					[{ code: "GZ0101", span, message: `cases over ${name}, a sum of no arm` }]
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
			const span = here()
			const fields = heads[tag]
			return recordAs({
				relations: [],
				heading: fields ?? {},
				reads: [cell],
				origins: cell.origins,
				refusals: [
					...cell.refusals,
					...refusedWhen(fields === undefined, "GZ0103", span, `${name} has no arm ${tag}`)
				],
				source: (l: Lower): D.Source => ({ kind: "sumArm", cell: cell.expr(l), tag })
			})
		},
		tag: recordAs(tags.value)
	}
}

// ---------------------------------------------------------------------------------------------------------------
// Members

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
	const keyed: Lowering<K> =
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
			keyed.kind === "lowers" && definition.kind === "lowers"
				? ((keyOf: (l: Lower) => K, define: (l: Lower) => (l: Lower, key: K) => D.Definition) =>
						lowers((l) => ({
							kind: "relation",
							node: l.spanned({ name, definition: define(l)(l, keyOf(l)) }, span)
						})))(keyed.lower, definition.lower)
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
type MemberRule<Tags> = RuleBody<string, Record<never, never>, Tags>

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
	const relation = relationValue<N, ProjectedHeading<Tags>, "derived", K>(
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
		...relation,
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
	// The values heading is a set: written in canonical order, each tuple's values moved with it (desc.ts `values`).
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

// ---------------------------------------------------------------------------------------------------------------
// Lock groups, functions, claims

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
	member: string,
	words: ReadonlyArray<string>
): ReadonlyArray<Refusal> => {
	const word: unknown =
		typeof given === "object" && given !== null ? Reflect.get(given, member) : undefined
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
		}
	}
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** A root schema layer named `name`. */
export const schema = <const S extends string>(name: S): SchemaToken<S, S> =>
	builtSchema(name, { name, bases: [], span: here() }, [name])

/** What a layer reads of a base: its description and the layers its declarations come from. */
export interface Base<R extends string> {
	readonly info: SchemaInfo
	readonly readable: ReadonlyArray<R>
}

/**
 * A schema layer named `name` over `bases`, at least one. Its declarations are its own (tagged `name`); its builders
 * read its own and every base's, so a layer over several bases reads each, and a base's declaration never takes a
 * layer's tag.
 */
export const layer = <
	const S extends string,
	const Bs extends readonly [Base<string>, ...Array<Base<string>>]
>(
	name: S,
	...bases: Bs
): SchemaToken<S, S | Bs[number]["readable"][number]> =>
	builtSchema(name, { name, bases: bases.map((b) => b.info), span: here() }, [
		name,
		...bases.flatMap((b): ReadonlyArray<Bs[number]["readable"][number]> => b.readable)
	])
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
			if (seen === undefined) union[a] = t
			else if (seen !== t && JSON.stringify(seen) !== JSON.stringify(t)) clashes.push(a)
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
		if (!isArms(of)) return { kind: "shaped", shape: { kind: "product" } }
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

// ---------------------------------------------------------------------------------------------------------------
// Constraints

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

/** `g.pred(r.at)`: a natural attribute's value less one, defined only above zero. */
export const pred = <K extends string>(
	field: Field<readonly ["prim", "natural"], K>
): ShiftedTerm<readonly ["prim", "natural"]> => ({ shift: "pred", field, ty: field.ty })

/** `g.overlap(r.during)`: a range attribute, two tuples meeting where their ranges overlap. */
export const overlap = <T extends Ty, K extends string>(
	field: Field<readonly ["range", T], K>
): ShiftedTerm<readonly ["range", T]> => ({ shift: "overlap", field, ty: field.ty })

export type SideTerm = Field<Ty, string> | ShiftedTerm<Ty>

/** The tags of a side's terms, in order. */
export type TagsOfTerms<Ts> = {
	readonly [I in keyof Ts]: Ts[I] extends { readonly ty: infer T } ? T : never
}

/** A relation's tuples meeting a selection: what a side reads. */
export interface Selected<H extends Heading> {
	readonly relation: Relation<string, H, Mode>
	readonly where: ReadonlyArray<Expr<Bool, never>>
}

/** `g.select(R, (row) => pred)`: the tuples of R meeting a predicate over its own row (σ). */
export const select = <H extends Heading>(
	relation: Relation<string, H, Mode>,
	predicate: (row: Row<H>) => Expr<Bool, never>
): Selected<H> => ({ relation, where: [predicate(relation.row)] })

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
	const fields = ts.map((t) => ("shift" in t ? t.field : t))
	const named = attributesNamed(r.row, fields, span, `a side of ${r.name}`)
	const [first, ...rest] = ts
	const term = (t: SideTerm): D.Term =>
		"shift" in t
			? { kind: t.shift, attribute: t.field.attribute }
			: { kind: "attribute", attribute: t.attribute }
	return {
		relation: r,
		tys: recordAs(ts.map((t) => t.ty)),
		refusals: [
			...named.refusals,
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
	relation: Relation<string, H, Mode>,
	predicate: (row: Row<H>) => Expr<Bool, never>
): Constraint => {
	const span = here()
	const p = predicate(relation.row)
	return constraintValue(
		name,
		disclosure,
		span,
		[
			...p.refusals,
			...foreignFields(p, relation.row, span, `tuple constraint ${name}`),
			...foreignOrigins([p], [], span, `tuple constraint ${name}`)
		],
		always((l) => ({ kind: "tuple", relation: l.ref(relation), predicate: p.expr(l) }))
	)
}

/** A denial constraint: a rule whose tuples, its violations, are none. */
export const denialConstraint = <Tags extends object>(
	name: string,
	disclosure: Disclosure,
	violations: MemberRule<Tags>
): Constraint => {
	const span = here()
	const body = runRule(noParams.scope, violations)
	return constraintValue(
		name,
		disclosure,
		span,
		body.refusals,
		thenLower(body.rule, (_, rule) => (): D.ConstraintRule => ({
			kind: "denial",
			violations: { kind: "rules", arms: [rule] }
		}))
	)
}

/** A first-writer-wins key: of two writes inserting one key, the first stands and the second is answered with it. */
export const firstWriterWinsKey = (
	name: string,
	disclosure: Disclosure,
	relation: Relation<string, Heading, "insertOnly" | "mutable">
): Constraint =>
	constraintValue(
		name,
		disclosure,
		here(),
		[],
		always((l) => ({ kind: "firstWriterWinsKey", relation: l.ref(relation) }))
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
/** A dense sequence: a natural attribute numbering its relation's tuples 0, 1, 2, ... with no gap. */
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * A dense sequence: an attribute numbering its relation's tuples 0, 1, 2, ... with no gap, a natural or a refinement
 * over one (its domain kept: metis's publication numbers are their own type).
 */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export const denseSequence = <H extends Heading>(
	name: string,
	disclosure: Disclosure,
	relation: Relation<string, H, "insertOnly" | "mutable">,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	attribute: (row: Row<H>) => Field<readonly ["prim", "natural"], keyof H & string>,
=======
	attribute: (row: Row<H>) => Field<Prim<"natural"> | Refined<Prim<"natural">>, keyof H & string>,
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	attribute: (row: Row<H>) => Field<Prim<"natural"> | Refined<Prim<"natural">>, keyof H & string>,
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	attribute: (row: Row<H>) => Field<Prim<"natural"> | Refined<Prim<"natural">>, keyof H & string>,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	writing: (row: Row<H>) => SequenceWriting
): Constraint => {
	const span = here()
	const f = attribute(relation.row)
	const w = writing(relation.row)
	return constraintValue(
		name,
		disclosure,
		span,
		[
			...attributesNamed(relation.row, [f], span, `dense sequence ${name}`).refusals,
			...writingRefusals(w, relation.row, span, `dense sequence ${name}'s order`)
		],
		always((l) => ({
			kind: "denseSequence",
			relation: l.ref(relation),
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
}

const familyOf = <HM extends Heading, HO extends Heading>(
	constraint: Constraint,
	member: Side<HM, ReadonlyArray<Ty>>,
	of: Slots<HO>,
	group: (terms: D.NonEmpty<D.Term>) => D.NonEmpty<D.Term>
): Family<HM, HO> => ({
	...constraint,
	members: member.relation,
	owner: of.owner,
	group: thenLower(member.lower, (_, m) => (l: Lower) => group(m(l).terms))
})

/** A side's terms but its last, a sequence's position: at least its group's one term, which the checker requires. */
const groupOfPositioned = (terms: D.NonEmpty<D.Term>): D.NonEmpty<D.Term> => {
	const [first, ...rest] = terms.slice(0, -1)
	return first === undefined ? terms : [first, ...rest]
}

/** A sequence: each owner's members at positions 0 ... n-1, n its count. */
export const sequence = <H extends Heading, HO extends Heading>(
	name: string,
	disclosure: Disclosure,
	member: Side<H, ReadonlyArray<Ty>>,
	of: Slots<HO>,
	writing: (row: Row<H>) => SequenceWriting
): Family<H, HO> => {
	const span = here()
	const w = writing(member.relation.row)
	return familyOf(
		constraintValue(
			name,
			disclosure,
			span,
			[
				...member.refusals,
				...of.refusals,
				...writingRefusals(w, member.relation.row, span, `sequence ${name}'s order`)
			],
			thenLower(sideLower(member), (_, m) => (l: Lower): D.ConstraintRule => ({
				kind: "sequence",
				member: m(l),
				slots: of.slots(l),
				writing: w.writing
			}))
		),
		member,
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
	member: Side<H, ReadonlyArray<Ty>>,
	of: Slots<HO>
): Family<H, HO> =>
	familyOf(
		constraintValue(
			name,
			disclosure,
			here(),
			[...member.refusals, ...of.refusals],
			thenLower(sideLower(member), (_, m) => (l: Lower): D.ConstraintRule => ({
				kind: "counted",
				member: m(l),
				slots: of.slots(l)
			}))
		),
		member,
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

export const countStep = <P>(running: P): CountStep<P> => ({ step: "count", running })

export const valueStep = <V, P>(value: V, running: P): ValueStep<V, P> => ({
	step: "value",
	value,
	running
})

/** What a fold's step states of each member: a count, its running pair alone; a sum or a max, its value too. */
export type StepOf<M extends D.Monoid, HM extends Heading, T extends Ty> = M extends "count"
	? CountStep<Running<HM, M, readonly ["prim", "natural"]>>
	: ValueStep<Field<T, keyof HM & string>, Running<HM, M, T>>

/** The fold's plane: a count's natural, else its value's type. */
type PlaneOf<M extends D.Monoid, T extends Ty> = M extends "count"
	? readonly ["prim", "natural"]
	: T

/**
 * `g.fold("lineTotal", g.hidden, lines, g.Monoid.sum, (l) => g.valueStep(l.w, g.running(l.before, l.after)),
 * (b) => b.total)`: the members of `family` combined by `monoid` in slot order, each owner's result in its end, an
 * attribute accumulated by the same monoid; the running pair, where stated, too. Its sides lead with the family's group
 * and its owner's key, read off the family.
 */
export const fold = <
	HM extends Heading,
	HO extends Heading,
	const M extends D.Monoid,
	T extends Plane
>(
	name: string,
	disclosure: Disclosure,
	family: Family<HM, HO>,
	monoid: M,
	step: (member: Row<HM>) => StepOf<M, HM, T>,
	end: (owner: Row<HO>) => Field<PlaneOf<M, T>, AccumulatedKeys<HO, M>>
): Constraint => {
	const span = here()
	const s = step(family.members.row)
	const e = end(family.owner.row)
	const stepFields: ReadonlyArray<Field<Ty, string>> = [
		...(s.step === "value" ? [s.value] : []),
		...s.running.pair
	]
	const attribute = (f: Field<Ty, string>): D.Term => ({
		kind: "attribute",
		attribute: f.attribute
	})
	const key = family.owner.key.map((a): D.Term => ({ kind: "attribute", attribute: a }))
	const [k0, ...ks] = key
	return constraintValue(
		name,
		disclosure,
		span,
		[
			...attributesNamed(family.members.row, stepFields, span, `fold ${name}'s step`).refusals,
			...attributesNamed(family.owner.row, [e], span, `fold ${name}'s end`).refusals
		],
		thenLower(family.group, (_, group) => (l: Lower): D.ConstraintRule => {
			const [g0, ...gs] = group(l)
			return {
				kind: "fold",
				family: family.name,
				monoid,
				step: {
					relation: l.ref(family.members),
					terms: [g0, ...gs, ...stepFields.map(attribute)],
					where: []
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
	member: Side<H, ReadonlyArray<Ty>>,
	of: Slots<Heading>,
	root: KeyOf<H>,
	writing: (row: Row<H>) => SequenceWriting
): Constraint => {
	const span = here()
	const row = member.relation.row
	const r = attributesNamed(row, root(rowProbe(row)), span, `hierarchy ${name}'s root`)
	const w = writing(row)
	const rs = nonEmptyOf(r.attributes)
	return constraintValue(
		name,
		disclosure,
		span,
		[
			...member.refusals,
			...of.refusals,
			...r.refusals,
			...writingRefusals(w, row, span, `hierarchy ${name}'s order`)
		],
		rs.kind === "nonEmpty"
			? thenLower(sideLower(member), (_, m) => (l: Lower): D.ConstraintRule => ({
					kind: "hierarchy",
					member: m(l),
					slots: of.slots(l),
					root: rs.items,
					writing: w.writing
				}))
			: { kind: "refused" }
	)
}

// ---------------------------------------------------------------------------------------------------------------
// Layers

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

const layerValue = <N extends string, R extends AnyRelation>(
	name: string,
	bases: ReadonlyArray<Layer<string> & HoldsRelations<Readonly<Record<string, R>>>>,
	relations: ReadonlyArray<R>,
	statements: ReadonlyArray<Member>,
	relationNames: ReadonlyArray<N>
): Layer<N> & HoldsRelations<RelationsByName<R>> => {
	const span = here()
	const info: SchemaInfo = {
		name,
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
		decl: declInfo("schema", { kind: "layer", info }, name, span, [], refusedLowering)
	}
}

/** `g.schema("Published", [PublishedForm, ...], [g.inclusion(...), ...])`: a root layer, its relations and statements. */
export const schema = <const Rs extends ReadonlyArray<AnyRelation>>(
	name: string,
	relations: Rs,
	statements: ReadonlyArray<Member>
): Layer<NamesOf<Rs>> & HoldsRelations<RelationsByName<Rs[number]>> =>
	layerValue<NamesOf<Rs>, Rs[number]>(
		name,
		[],
		relations,
		statements,
		relations.map((r): NamesOf<Rs> => r.name)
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
): Layer<NamesOf<Rs> | Bs[number]["relationNames"][number]> &
	HoldsRelations<RelationsByName<Rs[number] | RelationsOf<Bs[number]>>> =>
	layerValue<
		NamesOf<Rs> | Bs[number]["relationNames"][number],
		Rs[number] | RelationsOf<Bs[number]>
	>(name, bases, relations, statements, [
		...relations.map((r): NamesOf<Rs> => r.name),
		...bases.flatMap((b): ReadonlyArray<Bs[number]["relationNames"][number]> => b.relationNames)
	])

// ---------------------------------------------------------------------------------------------------------------
// Helpers

/** A record of entries whose keys and values its type states (claim.ts recordAs). */
const recordOf = <R>(entries: ReadonlyArray<readonly [string, unknown]>): R =>
	recordAs(Object.fromEntries(entries))

export type { HeadShape, Joins, TagsOf }
export { joinsOf }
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
