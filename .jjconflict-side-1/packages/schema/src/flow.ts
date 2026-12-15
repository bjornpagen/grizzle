/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * den's flow constructors (`@bjornpagen/den/flow` re-exports them): tasks, task groups, roots, the edges between them,
 * resources and pause handles, as plain values in a schema layer's description. Spawns and their
 * inputs are a small total projection language over the payloads: each spawned input attribute a term over the
 * spawning context's `input` and a finished task's `output` (and a sequence's `element`), never an arbitrary function.
 * Every member is stated: no default stands for an absent one.
 */

import type * as D from "#schema/desc.ts"
import type { Principal, Program, SchemaToken } from "#schema/schema.ts"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * den's flow constructors (`@bjornpagen/grizzle-schema/flow`, their one import): tasks, task groups, roots, the edges
 * between them, resources and pause handles, as plain values in a schema layer's description. A payload is a record
 * of typed attribute declarations, and every context (a start, an edge, an `each` element, a `byArm` arm, a task's reads,
 * awaits and due, a root's exclusivity key) is a callback given its attributes as typed handles, so a projection
 * names what it reads by value, typed by its declaration: no attribute, kind, program or flow is named by a string.
 * Den's projection language is what the handles allow: an input attribute, an output attribute (an edge's context
 * alone), a sequence's element or an element attribute (inside `each`), an attribute of the matched arm (inside
 * `byArm`, over a tagged output), a typed literal, or a catalogue term over these. Each context's handles are stamped
 * with that context, so a handle carried out of its callback into another context is refused (GZ0103). Every member
 * is stated: no default stands for an absent one.
 */

import type * as D from "#schema/desc.ts"
import * as g from "#schema/index.ts"
import type {
	AnyQueryProgram,
	ParamSpecs,
	Principal,
	Program,
	QueryProgram,
	RequestOf,
	SnapshotBodies,
	SnapshotProgram
} from "#schema/program.ts"
import type { ReadLayer, RelationParamType } from "#schema/query.ts"
import type { Target } from "#schema/schema.ts"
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
	type Decl,
	type Expr,
	type FieldType,
	type Free,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	freeLeaf,
	here,
	type Lower,
	nonEmptyOf,
	type Refusal,
	refusedWhen,
	type Ty
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	foreignOrigins,
	freeLeaf,
	type Heading,
	here,
	type Lower,
	leaf,
	nonEmptyOf,
	type Refusal,
	refusedWhen,
	type Ty,
	type Valued,
	valued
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
} from "#schema/value.ts"

/** A part of a flow: its refusals, and its lowering, which the flow runs only where no part holds a refusal. */
export interface Part<N> {
	readonly refusals: ReadonlyArray<Refusal>
	readonly lower: (l: Lower) => N
}

const part = <N>(refusals: ReadonlyArray<Refusal>, lower: (l: Lower) => N): Part<N> => ({
	refusals,
	lower
})

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
const all = <N>(parts: ReadonlyArray<Part<N>>): ReadonlyArray<Refusal> =>
	parts.flatMap((p) => p.refusals)

/** A den attribute's type: a field type of the schema, or a literal union of values (den derives its enumeration). */
export type FlowTypeOf = FieldType<Ty> | { readonly values: ReadonlyArray<string> }

const flowType = (t: FlowTypeOf, span: SourceSpan, what: string): Part<D.FlowType> => {
	if ("values" in t) {
		const vs = nonEmptyOf(t.values)
		if (vs.kind === "empty") {
			return part(refusedWhen(true, "GZ0101", span, `${what} needs at least one value`), () => ({
				kind: "values",
				values: ["refused"]
			}))
		}
		const values = vs.items
		return part([], () => ({ kind: "values", values }))
	}
	return part(t.refusals, (l) => ({ kind: "type", type: t.type(l) }))
}

/** A literal union of values, as a den attribute's type. */
export const values = (
	first: string,
	...rest: ReadonlyArray<string>
): { readonly values: ReadonlyArray<string> } => ({
	values: [first, ...rest]
})

const flowAttributes = (
	attributes: Readonly<Record<string, FlowTypeOf>>,
	span: SourceSpan
): ReadonlyArray<Part<D.FlowAttribute>> =>
	Object.entries(attributes).map(([name, t]) => {
		const ft = flowType(t, span, name)
		return part(ft.refusals, (l) => ({ name, type: ft.lower(l) }))
	})

/** A payload attribute, by the name the payload gives it. */
export type PayloadAttributeOf = (name: string, span: SourceSpan) => Part<D.PayloadAttribute>

/** A flat attribute. */
export const flat =
	(t: FlowTypeOf): PayloadAttributeOf =>
	(name, span) => {
		const ft = flowType(t, span, name)
		return part(ft.refusals, (l) => ({ kind: "flat", name, type: ft.lower(l) }))
	}

/** An ordered sequence of values. */
export const sequenceOf =
	(t: FlowTypeOf): PayloadAttributeOf =>
	(name, span) => {
		const ft = flowType(t, span, name)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
const all = (
	parts: ReadonlyArray<{ readonly refusals: ReadonlyArray<Refusal> }>
): ReadonlyArray<Refusal> => parts.flatMap((p) => p.refusals)

/** A part read in a context: the callbacks its terms read handles of, which the declaration holding it checks are its own. */
export interface Reading<N> extends Part<N> {
	readonly reads: ReadonlyArray<object>
}

const reading = <N>(
	reads: ReadonlyArray<object>,
	refusals: ReadonlyArray<Refusal>,
	lower: (l: Lower) => N
): Reading<N> => ({ reads, refusals, lower })

/** The refusals of `readings` reading a context other than `own` (a handle carried out of its callback). */
const ownReads = (
	readings: ReadonlyArray<{ readonly reads: ReadonlyArray<object> }>,
	own: ReadonlyArray<object>,
	span: SourceSpan,
	what: string
): ReadonlyArray<Refusal> =>
	foreignOrigins(
		readings.map((r) => ({ origins: r.reads })),
		own,
		span,
		what
	)

// ---------------------------------------------------------------------------------------------------------------
// Attribute types

/** A literal union of values, which den turns into an enumeration: its tag holds the values, so each union is its own type. */
export interface Values<Vs extends D.NonEmpty<string>> {
	readonly ty: ValuesTy<Vs>
	readonly values: Vs
	/** A literal of one of its values. */
	readonly of: (value: Vs[number]) => Valued<ValuesTy<Vs>>
}

type Joined<Vs extends ReadonlyArray<string>> = Vs extends readonly [
	infer A extends string,
	...infer R extends ReadonlyArray<string>
]
	? R extends readonly []
		? A
		: `${A}|${Joined<R>}`
	: string

/** A values union's tag: an unordered enumeration named by its values. */
export type ValuesTy<Vs extends D.NonEmpty<string>> = readonly [
	"enum",
	`values ${Joined<Vs>}`,
	"unordered"
]

/** A values union's value is stored as its text. */
const anyText: D.Type = { kind: "text", patterns: [], bytes: { kind: "unbounded" } }

/** `den.values("fast", "slow")`: a den attribute's type that is one of these values. */
export const values = <const Vs extends D.NonEmpty<string>>(...vs: Vs): Values<Vs> => {
	const ty: ValuesTy<Vs> = ["enum", `values ${vs.join("|")}` as `values ${Joined<Vs>}`, "unordered"]
	return {
		ty,
		values: vs,
		of: (value) => valued({ ty, type: () => anyText }, () => ({ kind: "text", text: value }), [])
	}
}

/**
 * A den attribute's type: a field type of the schema, or a values union, read by its tag and its values (a values
 * union's literal maker takes only its own values, so no wider `Values` type holds every union).
 */
export type FlowTypeOf = FieldType<Ty> | { readonly ty: Ty; readonly values: D.NonEmpty<string> }

/** An attribute type's tag. */
export type TyOf<F extends FlowTypeOf> = F["ty"]

const flowType = (t: FlowTypeOf): Part<D.FlowType> =>
	"values" in t
		? part([], () => ({ kind: "values", values: t.values }))
		: part(t.refusals, (l) => ({ kind: "type", type: t.type(l) }))

/** A record of den attributes, each its type. */
export type Attributes = Readonly<Record<string, FlowTypeOf>>

const flowAttributes = (attributes: Attributes): ReadonlyArray<Part<D.FlowAttribute>> =>
	Object.entries(attributes).map(([name, t]) => {
		const ft = flowType(t)
		return part(ft.refusals, (l) => ({ name, type: ft.lower(l) }))
	})

// ---------------------------------------------------------------------------------------------------------------
// Payloads

/** How a payload attribute lowers, given the name its payload gives it. */
type AttributeLowering = (name: string, span: SourceSpan) => Part<D.PayloadAttribute>

/** A flat attribute of the den type `F`. */
export interface Flat<F extends FlowTypeOf> {
	readonly kind: "flat"
	readonly ty: TyOf<F>
	/** Its declared type, a root's request relation's attribute (FieldOf). */
	readonly declared: F
	readonly lowering: AttributeLowering
}

/** An ordered sequence of values of the den type `F`. */
export interface SequenceOf<F extends FlowTypeOf> {
	readonly kind: "sequence"
	readonly ty: TyOf<F>
	/** Its elements' declared type, a request sequence's `value` (FieldOf). */
	readonly declared: F
	readonly lowering: AttributeLowering
}

/** An ordered sequence of tuples of attributes `A`. */
export interface SequenceOfTuples<A extends Attributes> {
	readonly kind: "tuples"
	readonly attributes: A
	readonly lowering: AttributeLowering
}

/** A tagged attribute: one of its arms, each a tag and its attributes. */
export interface Tagged<Arms extends Readonly<Record<string, Attributes>>> {
	readonly kind: "tagged"
	readonly arms: Arms
	readonly lowering: AttributeLowering
}

/** A payload attribute's declaration. */
export type AttributeSpec =
	| Flat<FlowTypeOf>
	| SequenceOf<FlowTypeOf>
	| SequenceOfTuples<Attributes>
	| Tagged<Readonly<Record<string, Attributes>>>

/** A payload's attributes, by name. */
export type Specs = Readonly<Record<string, AttributeSpec>>

/** A flat attribute. */
export const flat = <F extends FlowTypeOf>(t: F): Flat<F> => ({
	kind: "flat",
	ty: t.ty,
	declared: t,
	lowering: (name) => {
		const ft = flowType(t)
		return part(ft.refusals, (l) => ({ kind: "flat", name, type: ft.lower(l) }))
	}
})

/** An ordered sequence of values. */
export const sequenceOf = <F extends FlowTypeOf>(t: F): SequenceOf<F> => ({
	kind: "sequence",
	ty: t.ty,
	declared: t,
	lowering: (name) => {
		const ft = flowType(t)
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
		return part(ft.refusals, (l) => ({
			kind: "sequence",
			name,
			element: { kind: "value", type: ft.lower(l) }
		}))
	}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

/** An ordered sequence of tuples. */
export const sequenceOfTuples =
	(attributes: Readonly<Record<string, FlowTypeOf>>): PayloadAttributeOf =>
	(name, span) => {
		const as = nonEmptyOf(flowAttributes(attributes, span))
		if (as.kind === "empty") {
			return part(
				refusedWhen(true, "GZ0101", span, `${name}'s tuples need at least one attribute`),
				() => ({
					kind: "flat",
					name,
					type: { kind: "values", values: ["refused"] }
				})
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
})

const refusedAttribute = (name: string): D.PayloadAttribute => ({
	kind: "flat",
	name,
	type: { kind: "values", values: ["refused"] }
})

/** An ordered sequence of tuples. */
export const sequenceOfTuples = <const A extends Attributes>(
	attributes: A
): SequenceOfTuples<A> => ({
	kind: "tuples",
	attributes,
	lowering: (name, span) => {
		const as = nonEmptyOf(flowAttributes(attributes))
		if (as.kind === "empty") {
			return part(
				refusedWhen(true, "GZ0101", span, `${name}'s tuples need at least one attribute`),
				() => refusedAttribute(name)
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
			)
		}
		const [first, ...rest] = as.items
		return part(all(as.items), (l) => ({
			kind: "sequence",
			name,
			element: { kind: "tuple", attributes: [first.lower(l), ...rest.map((a) => a.lower(l))] }
		}))
	}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

/** A tagged attribute: one of its arms, each a tag and its attributes, in tag order. */
export const tagged =
	(arms: Readonly<Record<string, Readonly<Record<string, FlowTypeOf>>>>): PayloadAttributeOf =>
	(name, span) => {
		const entries = nonEmptyOf(
			Object.entries(arms).map(([tag, attributes]) => ({
				tag,
				attributes: flowAttributes(attributes, span)
			}))
		)
		if (entries.kind === "empty") {
			return part(refusedWhen(true, "GZ0101", span, `${name} needs at least one arm`), () => ({
				kind: "flat",
				name,
				type: { kind: "values", values: ["refused"] }
			}))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
})

/** A tagged attribute: one of its arms, each a tag and its attributes, in tag order. */
export const tagged = <const Arms extends Readonly<Record<string, Attributes>>>(
	arms: Arms
): Tagged<Arms> => ({
	kind: "tagged",
	arms,
	lowering: (name, span) => {
		const entries = nonEmptyOf(
			Object.entries(arms).map(([tag, attributes]) => ({
				tag,
				attributes: flowAttributes(attributes)
			}))
		)
		if (entries.kind === "empty") {
			return part(refusedWhen(true, "GZ0101", span, `${name} needs at least one arm`), () =>
				refusedAttribute(name)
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
		const [first, ...rest] = entries.items
		const arm = (
			a: { readonly tag: string; readonly attributes: ReadonlyArray<Part<D.FlowAttribute>> },
			l: Lower
		) => ({ tag: a.tag, attributes: a.attributes.map((x) => x.lower(l)) })
		return part(
			entries.items.flatMap((a) => all(a.attributes)),
			(l) => ({ kind: "tagged", name, arms: [arm(first, l), ...rest.map((a) => arm(a, l))] })
		)
	}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

/** A payload: its attributes by name. */
export interface PayloadOf extends Part<D.Payload> {
	readonly names: ReadonlyArray<string>
}

export const payload = (attributes: Readonly<Record<string, PayloadAttributeOf>>): PayloadOf => {
	const span = here()
	const parts = Object.entries(attributes).map(([name, a]) => a(name, span))
	return {
		names: Object.keys(attributes),
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
})

/** A payload: its attributes, each by the name its record gives it. */
export interface Payload<A extends Specs> extends Part<D.Payload> {
	readonly attributes: A
}

export const payload = <const A extends Specs>(attributes: A): Payload<A> => {
	const span = here()
	const parts = Object.entries(attributes).map(([name, a]) => a.lowering(name, span))
	return {
		attributes,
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
		refusals: all(parts),
		lower: (l) => ({ attributes: parts.map((p) => p.lower(l)) })
	}
}

/** The empty payload. */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export const nothing: PayloadOf = { names: [], refusals: [], lower: () => ({ attributes: [] }) }

export type ErrorOf = Part<D.ErrorPayload>
export const never: ErrorOf = part([], () => ({ kind: "never" }))
export const errors = (p: PayloadOf): ErrorOf =>
	part(p.refusals, (l) => ({ kind: "payload", payload: p.lower(l) }))

export const untilSettled: D.Again = { kind: "untilSettled" }
export const once: D.Again = { kind: "once" }

export const dueWhenSpawned: D.Due = { kind: "spawned" }
export const dueAfter = (millis: number): D.Due => ({ kind: "after", millis })
export const dueAt = (attribute: string): D.Due => ({ kind: "at", attribute })

export type CommitOf = Part<D.Commit>
export const commitsNothing: CommitOf = part([], () => ({ kind: "nothing" }))
export const commitsThrough = <S extends string>(
	updateProgram: Program<S>,
	clock: ReadonlyArray<D.ClockEntry>
): CommitOf => part([], (l) => ({ kind: "through", updateProgram: l.ref(updateProgram), clock }))

/** A context's payload attributes and, in an `each` spawn, its sequence element, as terms the engine types. */
export interface Context {
	readonly input: (attribute: string) => Expr<Free>
	readonly output: (attribute: string) => Expr<Free>
	readonly element: Expr<Free>
	readonly elementAttribute: (attribute: string) => Expr<Free>
}

const context: Context = {
	input: (attribute) => freeLeaf({ kind: "input", attribute }),
	output: (attribute) => freeLeaf({ kind: "output", attribute }),
	element: freeLeaf({ kind: "element" }),
	elementAttribute: (attribute) => freeLeaf({ kind: "elementAttribute", attribute })
}

type Arguments = Readonly<Record<string, Expr<Ty>>>

const argumentsOf = (args: Arguments): Part<ReadonlyArray<D.Argument>> =>
	part(
		Object.values(args).flatMap((v) => v.refusals),
		(l) => Object.entries(args).map(([name, v]) => ({ name, value: v.expr(l) }))
	)

/** A declared read of a task: a query, its parameters bound from the task's input. */
export const read = <S extends string>(
	name: string,
	query: Program<S>,
	bind: (c: Context) => Arguments
): Part<D.FlowRead> => {
	const args = argumentsOf(bind(context))
	return part(args.refusals, (l) => ({ name, query: l.ref(query), bind: args.lower(l) }))
}

/** A fact a task awaits: a relation's tuple at a key bound from the task's input. */
export const awaits = (relation: Decl, key: (c: Context) => Arguments): Part<D.Await> => {
	const span = here()
	const args = Object.entries(key(context))
	const ne = nonEmptyOf(args)
	if (ne.kind === "empty") {
		return part(
			refusedWhen(true, "GZ0101", span, "an await binds at least one key attribute"),
			() => ({
				relation: "refused",
				key: [{ attribute: "refused", value: { kind: "value" } }]
			})
		)
	}
	const [[firstName, firstValue], ...rest] = ne.items
	return part(
		args.flatMap(([, v]) => v.refusals),
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export const nothing: Payload<Record<never, never>> = {
	attributes: {},
	refusals: [],
	lower: () => ({ attributes: [] })
}

export type ErrorOf = Part<D.ErrorPayload>
export const never: ErrorOf = part([], () => ({ kind: "never" }))
export const errors = <A extends Specs>(p: Payload<A>): ErrorOf =>
	part(p.refusals, (l) => ({ kind: "payload", payload: p.lower(l) }))

// ---------------------------------------------------------------------------------------------------------------
// Handles

/** Where a handle reads: a context's input or output, a sequence's element, or the matched arm. */
export type Side = "input" | "output"
export type Origin = Side | "element" | "arm"

/** A flat attribute as a term: its tag, the attribute it names, and the side it reads. */
export interface Attr<T extends Ty, K extends string, O extends Origin> extends Expr<T, never> {
	readonly attribute: K
	readonly origin: O
}

/**
 * A sequence or tagged attribute as a whole: what `each` and `byArm` range over, and an argument binding a spawned
 * kind's attribute of the same declaration. A term the engine types (it is no scalar), so no catalogue function takes it.
 */
export interface Whole<S extends AttributeSpec, K extends string, O extends Side> extends Expr<
	Free,
	never
> {
	readonly spec: S
	readonly attribute: K
	readonly origin: O
	/** Holds `S` invariant: a whole binds only an attribute of its own declaration, no wider tuple or tagged one. */
	readonly exactly: (spec: S) => S
}

/** The handle of an attribute declared `S`, named `K`, read on side `O`. */
export type HandleOf<S extends AttributeSpec, K extends string, O extends Side> =
	S extends Flat<infer F extends FlowTypeOf> ? Attr<TyOf<F>, K, O> : Whole<S, K, O>

/** A payload's handles on one side. */
export type Handles<A extends Specs, O extends Side> = {
	readonly [K in keyof A & string]: HandleOf<A[K], K, O>
}

/** Attributes' handles, each a flat term read at `O` (a tuple element's, an arm's, a derived root key's). */
export type Leaves<A extends Attributes, O extends Origin> = {
	readonly [K in keyof A & string]: Attr<TyOf<A[K]>, K, O>
}

const attrOf = <O extends Origin>(
	ty: Ty,
	node: D.Expr,
	attribute: string,
	origin: O,
	context: object
): Attr<Ty, string, O> => ({ ...leaf(ty, node), origins: [context], attribute, origin })

const handlesOf = <A extends Specs, O extends Side>(
	attributes: A,
	origin: O,
	context: object
): Handles<A, O> =>
	recordOf(
		Object.entries(attributes).map(([attribute, spec]) => {
			const node: D.Expr = { kind: origin, attribute }
			return [
				attribute,
				spec.kind === "flat"
					? attrOf(spec.ty, node, attribute, origin, context)
					: {
							...freeLeaf(node),
							origins: [context],
							spec,
							attribute,
							origin,
							exactly: (s: AttributeSpec) => s
						}
			]
		})
	)

const leavesOf = <A extends Attributes, O extends "input" | "element" | "arm">(
	attributes: A,
	origin: O,
	node: (attribute: string) => D.Expr,
	context: object
): Leaves<A, O> =>
	recordOf(
		Object.entries(attributes).map(([attribute, t]) => [
			attribute,
			attrOf(t.ty, node(attribute), attribute, origin, context)
		])
	)

/**
 * A record built from its entries, as the mapped type its caller states (the one site the handle maps' keys,
 * built from the declaration's own keys, are asserted to be the mapped type's).
 */
const recordOf = <R>(entries: ReadonlyArray<readonly [string, unknown]>): R => {
	const record: unknown = Object.fromEntries(entries)
	return record as R
}

// ---------------------------------------------------------------------------------------------------------------
// Arguments

/** The argument binding an attribute declared `S`: a term of its type, or a whole attribute of the same declaration. */
export type ArgOf<S extends AttributeSpec> =
	S extends Flat<infer F extends FlowTypeOf> ? Expr<TyOf<F>, never> : Whole<S, string, Side>

/**
 * Every attribute of a payload, bound. The empty payload's is the record of no member (TypeScript checks no excess
 * member against `{}`, so a stray argument of a kind with no input would otherwise type).
 */
export type Args<A extends Specs> = [keyof A] extends [never]
	? Readonly<Record<string, never>>
	: { readonly [K in keyof A & string]: ArgOf<A[K]> }

const argumentsOf = (
	args: Readonly<Record<string, Expr<Ty, never>>>,
	span: SourceSpan,
	what: string
): Reading<ReadonlyArray<D.Argument>> => {
	const terms = Object.values(args)
	return reading(
		terms.flatMap((t) => t.origins),
		[
			...all(terms),
			...refusedWhen(
				terms.some((t) => t.fields.length > 0),
				"GZ0103",
				span,
				`${what} reads a relation's attribute; a flow reads only its payloads`
			)
		],
		(l) => Object.entries(args).map(([name, v]) => ({ name, value: v.expr(l) }))
	)
}

const without = (reads: ReadonlyArray<object>, own: object): ReadonlyArray<object> =>
	reads.filter((c) => c !== own)

// ---------------------------------------------------------------------------------------------------------------
// Task members read from the input

export const untilSettled: D.Again = { kind: "untilSettled" }
export const once: D.Again = { kind: "once" }

type Timestamp = readonly ["prim", "timestamp"]

export type DueOf = Reading<D.Due>
export const dueWhenSpawned: DueOf = reading([], [], () => ({ kind: "spawned" }))
export const dueAfter = (millis: number): DueOf => {
	const span = here()
	return reading(
		[],
		refusedWhen(
			!Number.isSafeInteger(millis) || millis < 0,
			"GZ0102",
			span,
			"a task is due a whole number of milliseconds after it is spawned, at least 0"
		),
		() => ({ kind: "after", millis })
	)
}
/** Due at a flat timestamp attribute of the task's input. */
export const dueAt = (at: Attr<Timestamp, string, "input">): DueOf =>
	reading(at.origins, [], () => ({ kind: "at", attribute: at.attribute }))

/** Each attribute's type of a heading. */
type TysOfHeading<H extends Heading> = { readonly [K in keyof H]: H[K]["ty"] }

/** Each attribute's type of a row of terms. */
type TysOfRow<R> = { readonly [K in keyof R]: R[K] extends Expr<infer T, never> ? T : never }

/**
 * A read's relation parameter bound to rows: one row per element of a sequence attribute of the task's input, each
 * attribute a term over the element. `row` is invariant in `Tys`, so a parameter takes rows of exactly its heading's
 * attributes, each of its type: one missing, one more, or one of another type does not typecheck.
 */
export interface RowsOf<Tys> {
	readonly row: (tys: Tys) => Tys
	readonly rows: Reading<{ readonly sequence: string; readonly tuple: D.NonEmpty<D.Argument> }>
}

/** The rows of a sequence attribute of the task's input, each its element mapped by `row` to a tuple of terms. */
export const rowsOf = <
	S extends SequenceOf<FlowTypeOf> | SequenceOfTuples<Attributes>,
	const R extends Readonly<Record<string, Expr<Ty, never>>>
>(
	sequence: Whole<S, string, "input">,
	row: (element: ElementOf<S>) => R
): RowsOf<TysOfRow<R>> => {
	const span = here()
	const own = {}
	const spec: SequenceOf<FlowTypeOf> | SequenceOfTuples<Attributes> = sequence.spec
	const element: unknown =
		spec.kind === "sequence"
			? attrOf(spec.ty, { kind: "element" }, "element", "element", own)
			: leavesOf(
					spec.attributes,
					"element",
					(attribute) => ({ kind: "elementAttribute", attribute }),
					own
				)
	const tuple = row(element as ElementOf<S>)
	const args = argumentsOf(tuple, span, `the rows of ${sequence.attribute}`)
	return {
		row: (tys) => tys,
		rows: reading(
			[...sequence.origins, ...without(args.reads, own)],
			[
				...args.refusals,
				...refusedWhen(
					Object.keys(tuple).length === 0,
					"GZ0101",
					span,
					"a row binds at least one attribute"
				)
			],
			(l) => {
				const [first, ...rest] = args.lower(l)
				return {
					sequence: sequence.attribute,
					tuple:
						first === undefined ? [{ name: "refused", value: { kind: "value" } }] : [first, ...rest]
				}
			}
		)
	}
}

/**
 * The bindings of a read's query: a term of each scalar parameter's type, and for each relation parameter rows of
 * exactly its heading (`rowsOf`).
 */
export type ReadArgs<P extends ParamSpecs> = {
	readonly [K in keyof P & string]: P[K] extends RelationParamType<infer H>
		? RowsOf<TysOfHeading<H>>
		: P[K] extends FieldType<infer T>
			? Expr<T, never>
			: never
}

/** Rows of any heading, as `read` lowers them: their tuples, whatever the parameter. */
type AnyRows = Pick<RowsOf<never>, "rows">

const isRows = (v: Expr<Ty, never> | AnyRows): v is AnyRows => "rows" in v

/**
 * A declared read of a task: a query or a snapshot (den reads a snapshot's every body at one snapshot of the task's call),
 * each of its parameters bound from the task's input.
 */
export const read = <P extends ParamSpecs, B extends SnapshotBodies>(
	name: string,
	query: QueryProgram<P> | SnapshotProgram<P, B>,
	bind: ReadArgs<P>
): Reading<D.FlowRead> => {
	// ReadArgs<P> maps each parameter to a term or rows, which TypeScript cannot read back from the deferred mapped type.
	const entries = Object.entries(bind as Readonly<Record<string, Expr<Ty, never> | AnyRows>>)
	const scalars = Object.fromEntries(
		entries.flatMap(([k, v]) => (isRows(v) ? [] : [[k, v] as const]))
	)
	const rows = entries.flatMap(([k, v]) => (isRows(v) ? [[k, v.rows] as const] : []))
	const args = argumentsOf(scalars, here(), `read ${name}`)
	return reading(
		[...args.reads, ...rows.flatMap(([, r]) => r.reads)],
		[...args.refusals, ...rows.flatMap(([, r]) => r.refusals)],
		(l) => ({
			name,
			query: l.ref(query),
			bind: args.lower(l),
			rows: rows.map(([param, r]) => ({ param, ...r.lower(l) }))
		})
	)
}
/** The flat input attributes binding a relation's key attributes, each of the key attribute's type. */
export type KeyBinding<H extends Heading, M> = {
	readonly [K in keyof M]: K extends keyof H ? Attr<H[K]["ty"], string, "input"> : never
}

/**
 * A relation's tuple at a key, each key attribute a flat attribute of the task's input: a fact a task awaits (its
 * `awaits`), or a fact its founding states (its `founded`).
 */
export const keyed = <H extends Heading, const M extends KeyBinding<H, M>>(
	relation: Decl & { readonly heading: H },
	key: M
): Reading<D.KeyedRow> => {
	const span = here()
	const entries: ReadonlyArray<readonly [string, Attr<Ty, string, "input">]> = Object.entries(key)
	const ne = nonEmptyOf(entries)
	if (ne.kind === "empty") {
		return reading(
			[],
			refusedWhen(true, "GZ0101", span, "a keyed row binds at least one key attribute"),
			() => ({ relation: "refused", key: [{ attribute: "refused", value: { kind: "value" } }] })
		)
	}
	const [[firstName, firstValue], ...rest] = ne.items
	return reading(
		entries.flatMap(([, v]) => v.origins),
		[],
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
		(l) => ({
			relation: l.ref(relation),
			key: [
				{ attribute: firstName, value: firstValue.expr(l) },
				...rest.map(([attribute, v]) => ({ attribute, value: v.expr(l) }))
			]
		})
	)
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** A resource, a pool of `seats` seats, or a pause handle: what a task uses, by name. */
export interface Usable {
	readonly name: string
}

export const resource = (name: string, seats: number): Usable & Part<D.FlowResource> => {
	const span = here()
	return {
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** A clock parameter of an update program: one of its timestamp parameters. */
export interface ClockParam<K extends string> {
	readonly param: K
}

/** An update program's timestamp parameters, by name. */
export type ClockParams<P extends ParamSpecs> = {
	readonly [K in keyof P & string as P[K] extends FieldType<Timestamp> ? K : never]: ClockParam<K>
}

/** A clock entry of the parameter named `K`, at its resolution. */
export interface ClockOf<K extends string> {
	readonly param: K
	readonly entry: D.ClockEntry
}

export const millis = <K extends string>(p: ClockParam<K>): ClockOf<K> => ({
	param: p.param,
	entry: { param: p.param, resolution: "millis" }
})
export const micros = <K extends string>(p: ClockParam<K>): ClockOf<K> => ({
	param: p.param,
	entry: { param: p.param, resolution: "micros" }
})

export type CommitOf = Part<D.Commit>
export const commitsNothing: CommitOf = part([], () => ({ kind: "nothing" }))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
/**
 * A commit through an update program of the flow's writer, its clock entries each one of the program's own timestamp
 * parameters (a parameter of another program is no key of its record).
 */
export const commitsThrough = <P extends ParamSpecs>(
	updateProgram: Program<P>,
	clock: (params: ClockParams<P>) => ReadonlyArray<ClockOf<NoInfer<keyof ClockParams<P> & string>>>
=======
/** A commit's met expected conflict ends the kind done: den's own done end, without the app's rows. */
export const conflictDone = { end: "done" } as const
/** A commit's met expected conflict fails the kind through its typed fail end, its handler naming the failure. */
export const conflictFailed = { end: "failed" } as const
/** The end a commit's expected conflict maps to. */
export type ConflictMapping = typeof conflictDone | typeof conflictFailed

/**
 * A commit through an update program of the flow's writer, its clock entries each one of the program's own timestamp
 * parameters (a parameter of another program is no key of its record), and each of the program's expected conflicts
 * (by its arm) mapped to the kind's end it means: every arm once, `{}` for a program that expects none (the checker
 * refuses an arm left out or one the program does not expect).
 */
export const commitsThrough = <P extends ParamSpecs>(
	updateProgram: Program<P>,
	clock: (params: ClockParams<P>) => ReadonlyArray<ClockOf<NoInfer<keyof ClockParams<P> & string>>>,
	conflicts: Readonly<Record<string, ConflictMapping>>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
): CommitOf => {
	const params = recordOf<ClockParams<P>>(
		Object.entries(updateProgram.params).flatMap(([param, spec]) =>
			"ty" in spec && spec.ty[0] === "prim" && spec.ty[1] === "timestamp"
				? [[param, { param }] as const]
				: []
		)
	)
	const entries = clock(params).map((c) => c.entry)
	return part([], (l) => ({
		kind: "through",
		updateProgram: l.ref(updateProgram),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
		clock: entries
=======
		clock: entries,
		conflicts: Object.entries(conflicts).map(([arm, mapping]) => ({ arm, end: mapping.end }))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	}))
}

/** A resource: a pool of seats, each held by one task at a time. */
export interface Resource extends Part<D.FlowResource> {
	readonly usable: "resource"
	readonly name: string
}

/** A pause handle: an operator's switch that holds the tasks using it. */
export interface PauseHandle {
	readonly usable: "pauseHandle"
	readonly name: string
}

/** What a task uses: a resource or a pause handle, by value. */
export type Usable = Resource | PauseHandle

export const resource = (name: string, seats: number): Resource => {
	const span = here()
	return {
		usable: "resource",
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
		...part(
			refusedWhen(
				!Number.isSafeInteger(seats) || seats < 1,
				"GZ0102",
				span,
				`resource ${name} holds at least one seat`
			),
			() => ({ name, seats })
		)
	}
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export const pauseHandle = (name: string): Usable => ({ name })

/** A spawn, of a task or task group by its name. */
export type SpawnOf = Part<D.Spawn>

/** A task or task group kind: its name, and its spawn with `input`. */
export interface Spawnable {
	readonly name: string
	readonly of: (input: Arguments) => SpawnOf
}

const spawnable =
	(name: string): ((input: Arguments) => SpawnOf) =>
	(input) => {
		const args = argumentsOf(input)
		return part(args.refusals, (l) => ({ kind: "one", target: name, input: args.lower(l) }))
	}

/** One spawn of `target` per element of the sequence attribute `sequence` of the context's input or output. */
export const each = (
	of: "input" | "output",
	sequence: string,
	target: Spawnable,
	input: (c: Context) => Arguments
): SpawnOf => {
	const args = argumentsOf(input(context))
	return part(args.refusals, (l) => ({
		kind: "each",
		of,
		sequence,
		target: target.name,
		input: args.lower(l)
	}))
}

/** The spawns of each arm of the tagged output attribute `attribute`. */
export const byArm = (
	attribute: string,
	arms: Readonly<Record<string, (c: Context) => ReadonlyArray<SpawnOf>>>
): SpawnOf => {
	const span = here()
	const entries = nonEmptyOf(Object.entries(arms).map(([tag, f]) => ({ tag, spawns: f(context) })))
	if (entries.kind === "empty") {
		return part(refusedWhen(true, "GZ0101", span, "a spawn by arm needs at least one arm"), () => ({
			kind: "one",
			target: "refused",
			input: []
		}))
	}
	const [first, ...rest] = entries.items
	const arm = (a: { readonly tag: string; readonly spawns: ReadonlyArray<SpawnOf> }, l: Lower) => ({
		tag: a.tag,
		spawns: a.spawns.map((s) => s.lower(l))
	})
	return part(
		entries.items.flatMap((a) => all(a.spawns)),
		(l) => ({ kind: "byArm", attribute, arms: [arm(first, l), ...rest.map((a) => arm(a, l))] })
	)
}

/** A task kind: every member of its declaration stated. */
export interface TaskDeclaration {
	readonly input: PayloadOf
	readonly output: PayloadOf
	readonly error: ErrorOf
	readonly reads: ReadonlyArray<Part<D.FlowRead>>
	readonly awaits: ReadonlyArray<Part<D.Await>>
	readonly uses: ReadonlyArray<Usable>
	readonly retry: D.Again
	readonly waits: D.Again
	readonly due: D.Due
	readonly commit: CommitOf
}

export interface TaskKind extends Spawnable, Part<D.Task> {}

export const task = (name: string, t: TaskDeclaration): TaskKind => {
	const span = here()
	return {
		name,
		of: spawnable(name),
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export const pauseHandle = (name: string): PauseHandle => ({ usable: "pauseHandle", name })

// ---------------------------------------------------------------------------------------------------------------
// Spawns

/** A spawn's shape: one spawn, one per element of a sequence, or the spawns of a tagged output's arm. */
export type Shape = "one" | "each" | "byArm"

/** A spawn of the kinds named `T` (each a kind's declaring literal). */
export interface Spawn<T extends string, S extends Shape> extends Reading<D.Spawn> {
	readonly targets: ReadonlyArray<T>
	readonly shape: S
}

/** One spawn of the kind named `T`, its every input attribute bound: `Kind.of(args)`. */
export interface OneSpawn<T extends string> extends Spawn<T, "one"> {
	readonly target: T
	readonly args: Reading<ReadonlyArray<D.Argument>>
}

/** A task or task group kind: its name, its payloads, and its spawn binding every input attribute. */
export interface Kind<N extends string, I extends Specs, O extends Specs> {
	readonly name: N
	readonly input: Payload<I>
	readonly output: Payload<O>
	readonly of: (input: Args<I>) => OneSpawn<N>
}

/** A kind as a finish reads it: by value, whatever its payloads. */
export interface KindRef {
	readonly name: string
	readonly input: Part<D.Payload>
}

const spawnable =
	<N extends string, I extends Specs>(name: N): ((input: Args<I>) => OneSpawn<N>) =>
	(input) => {
		const args = argumentsOf(input, here(), `a spawn of ${name}`)
		return {
			target: name,
			targets: [name],
			shape: "one",
			args,
			...reading(args.reads, args.refusals, (l) => ({
				kind: "one",
				target: name,
				input: args.lower(l)
			}))
		}
	}

/** The handle of a sequence's element: a term of a value sequence, a tuple's attributes of a tuple sequence. */
export type ElementOf<S extends AttributeSpec> =
	S extends SequenceOf<infer F extends FlowTypeOf>
		? Attr<TyOf<F>, "element", "element">
		: S extends SequenceOfTuples<infer A>
			? Leaves<A, "element">
			: never

/**
 * One spawn per element of the sequence attribute `sequence` (the context's input, or an edge's output): `spawn` is
 * the spawn of one element, its arguments read from the element and the context.
 */
export const each = <
	S extends SequenceOf<FlowTypeOf> | SequenceOfTuples<Attributes>,
	T extends string
>(
	sequence: Whole<S, string, Side>,
	spawn: (element: ElementOf<S>) => OneSpawn<T>
): Spawn<T, "each"> => {
	const own = {}
	const spec: SequenceOf<FlowTypeOf> | SequenceOfTuples<Attributes> = sequence.spec
	const element: unknown =
		spec.kind === "sequence"
			? attrOf(spec.ty, { kind: "element" }, "element", "element", own)
			: leavesOf(
					spec.attributes,
					"element",
					(attribute) => ({ kind: "elementAttribute", attribute }),
					own
				)
	const one = spawn(element as ElementOf<S>)
	return {
		targets: [one.target],
		shape: "each",
		...reading([...sequence.origins, ...without(one.reads, own)], one.refusals, (l) => ({
			kind: "each",
			of: sequence.origin,
			sequence: sequence.attribute,
			target: one.target,
			input: one.args.lower(l)
		}))
	}
}

/**
 * The spawns of each arm of a tagged output attribute: every arm stated, each its one spawns (none: `() => []`, which
 * the description omits: den spawns nothing on an arm it does not list), read from the arm's attributes and the
 * edge's context.
 */
export const byArm = <Arms extends Readonly<Record<string, Attributes>>, T extends string>(
	attribute: Whole<Tagged<Arms>, string, "output">,
	arms: {
		readonly [G in keyof Arms & string]: (arm: Leaves<Arms[G], "arm">) => ReadonlyArray<OneSpawn<T>>
	}
): Spawn<T, "byArm"> => {
	const span = here()
	const stated = new Map<string, (arm: Leaves<Attributes, "arm">) => ReadonlyArray<OneSpawn<T>>>(
		Object.entries(arms)
	)
	const made = Object.entries(attribute.spec.arms).map(([tag, attributes]) => {
		const own = {}
		const spawnsOf = stated.get(tag)
		const spawns =
			spawnsOf === undefined
				? []
				: spawnsOf(
						leavesOf(attributes, "arm", (a) => ({ kind: "elementAttribute", attribute: a }), own)
					)
		return {
			tag,
			spawns,
			reads: spawns.flatMap((s) => without(s.reads, own)),
			refusals: [
				...all(spawns),
				...refusedWhen(
					spawnsOf === undefined,
					"GZ0101",
					span,
					`a spawn by arm states no arm ${tag}`
				)
			]
		}
	})
	const targets = made.flatMap((a) => a.spawns.map((s) => s.target))
	const entries = nonEmptyOf(made.filter((a) => a.spawns.length > 0))
	if (entries.kind === "empty") {
		return {
			targets,
			shape: "byArm",
			...reading(
				[],
				refusedWhen(true, "GZ0101", span, "a spawn by arm spawns on at least one arm"),
				() => ({ kind: "one", target: "refused", input: [] })
			)
		}
	}
	const [first, ...rest] = entries.items
	const arm = (a: (typeof made)[number], l: Lower) => ({
		tag: a.tag,
		spawns: a.spawns.map((s) => s.lower(l))
	})
	return {
		targets,
		shape: "byArm",
		...reading(
			[...attribute.origins, ...made.flatMap((a) => a.reads)],
			made.flatMap((a) => a.refusals),
			(l) => ({
				kind: "byArm",
				attribute: attribute.attribute,
				arms: [arm(first, l), ...rest.map((a) => arm(a, l))]
			})
		)
	}
}

// ---------------------------------------------------------------------------------------------------------------
// Tasks and task groups

/** A task kind: every member of its declaration stated, those read from its input callbacks given its handles. */
export interface TaskDeclaration<I extends Specs, O extends Specs> {
	readonly input: Payload<I>
	readonly output: Payload<O>
	readonly error: ErrorOf
	readonly reads: (input: Handles<I, "input">) => ReadonlyArray<Reading<D.FlowRead>>
	readonly awaits: (input: Handles<I, "input">) => ReadonlyArray<Reading<D.KeyedRow>>
	/** The facts the task's founding states: each a keyed row of an app relation the request writes with the task. */
	readonly founded: (input: Handles<I, "input">) => ReadonlyArray<Reading<D.KeyedRow>>
	readonly uses: ReadonlyArray<Usable>
	readonly retry: D.Again
	readonly waits: D.Again
	readonly due: (input: Handles<I, "input">) => DueOf
	readonly commit: CommitOf
}

export interface TaskKind<N extends string, I extends Specs, O extends Specs>
	extends Kind<N, I, O>, Part<D.Task> {}

export const task = <const N extends string, I extends Specs, O extends Specs>(
	name: N,
	t: TaskDeclaration<I, O>
): TaskKind<N, I, O> => {
	const span = here()
	const own = {}
	const input = handlesOf(t.input.attributes, "input", own)
	const reads = t.reads(input)
	const awaited = t.awaits(input)
	const founded = t.founded(input)
	const due = t.due(input)
	return {
		name,
		input: t.input,
		output: t.output,
		of: spawnable<N, I>(name),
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
		...part(
			[
				...t.input.refusals,
				...t.output.refusals,
				...t.error.refusals,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				...all(t.reads),
				...all(t.awaits),
				...t.commit.refusals
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				...all(reads),
				...all(awaited),
				...all(founded),
				...due.refusals,
				...t.commit.refusals,
				...ownReads([...reads, ...awaited, ...founded, due], [own], span, `task ${name}`)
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
			],
			(l) =>
				l.spanned(
					{
						name,
						input: t.input.lower(l),
						output: t.output.lower(l),
						error: t.error.lower(l),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
						reads: t.reads.map((r) => r.lower(l)),
						awaits: t.awaits.map((a) => a.lower(l)),
						uses: t.uses.map((u) => u.name),
						retry: t.retry,
						waits: t.waits,
						due: t.due,
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
						reads: reads.map((r) => r.lower(l)),
						awaits: awaited.map((a) => a.lower(l)),
						founded: founded.map((a) => a.lower(l)),
						uses: t.uses.map((u) => u.name),
						retry: t.retry,
						waits: t.waits,
						due: due.lower(l),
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
						commit: t.commit.lower(l)
					},
					span
				)
		)
	}
}

/** How a task group or root finishes, once all its children have. */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export interface FinishDeclaration {
	readonly reads: ReadonlyArray<Spawnable>
	readonly output: PayloadOf
=======
export interface FinishDeclaration<O extends Specs> {
	readonly reads: ReadonlyArray<KindRef>
	readonly output: Payload<O>
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
export interface FinishDeclaration<O extends Specs> {
	readonly reads: ReadonlyArray<KindRef>
	readonly output: Payload<O>
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
export interface FinishDeclaration<O extends Specs> {
	readonly reads: ReadonlyArray<KindRef>
	readonly output: Payload<O>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
export interface FinishDeclaration<O extends Specs> {
	readonly reads: ReadonlyArray<KindRef>
	readonly output: Payload<O>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	readonly error: ErrorOf
	readonly uses: ReadonlyArray<Usable>
	readonly retry: D.Again
	readonly waits: D.Again
	readonly commit: CommitOf
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
const finishOf = (f: FinishDeclaration): Part<D.Finish> =>
=======
const finishOf = <O extends Specs>(f: FinishDeclaration<O>): Part<D.Finish> =>
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
const finishOf = <O extends Specs>(f: FinishDeclaration<O>): Part<D.Finish> =>
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
const finishOf = <O extends Specs>(f: FinishDeclaration<O>): Part<D.Finish> =>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
const finishOf = <O extends Specs>(f: FinishDeclaration<O>): Part<D.Finish> =>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	part([...f.output.refusals, ...f.error.refusals, ...f.commit.refusals], (l) => ({
		reads: f.reads.map((r) => r.name),
		output: f.output.lower(l),
		error: f.error.lower(l),
		uses: f.uses.map((u) => u.name),
		retry: f.retry,
		waits: f.waits,
		commit: f.commit.lower(l)
	}))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export interface GroupDeclaration {
	readonly input: PayloadOf
	readonly start: (c: Context) => ReadonlyArray<SpawnOf>
	readonly finish: FinishDeclaration
}

export interface GroupKind extends Spawnable, Part<D.TaskGroup> {}

export const group = (name: string, g: GroupDeclaration): GroupKind => {
	const span = here()
	const start = g.start(context)
	const finish = finishOf(g.finish)
	return {
		name,
		of: spawnable(name),
		...part([...g.input.refusals, ...all(start), ...finish.refusals], (l) =>
			l.spanned(
				{
					name,
					input: g.input.lower(l),
					start: start.map((s) => s.lower(l)),
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** A start's spawns: one, or one per element of an input sequence (a start has no output, so no arm). */
export type StartOf<I extends Specs> = (
	input: Handles<I, "input">
) => ReadonlyArray<Spawn<string, "one" | "each">>

const startOf = <I extends Specs>(
	payload: Payload<I>,
	start: StartOf<I>,
	span: SourceSpan,
	what: string
): Reading<ReadonlyArray<D.Spawn>> => {
	const own = {}
	const spawns = start(handlesOf(payload.attributes, "input", own))
	return reading([], [...all(spawns), ...ownReads(spawns, [own], span, what)], (l) =>
		spawns.map((s) => s.lower(l))
	)
}

export interface GroupDeclaration<I extends Specs, O extends Specs> {
	readonly input: Payload<I>
	readonly start: StartOf<I>
	readonly finish: FinishDeclaration<O>
}

export interface GroupKind<N extends string, I extends Specs, O extends Specs>
	extends Kind<N, I, O>, Part<D.TaskGroup> {}

export const group = <const N extends string, I extends Specs, O extends Specs>(
	name: N,
	gd: GroupDeclaration<I, O>
): GroupKind<N, I, O> => {
	const span = here()
	const start = startOf(gd.input, gd.start, span, `task group ${name}'s start`)
	const finish = finishOf(gd.finish)
	return {
		name,
		input: gd.input,
		output: gd.finish.output,
		of: spawnable<N, I>(name),
		...part([...gd.input.refusals, ...start.refusals, ...finish.refusals], (l) =>
			l.spanned(
				{
					name,
					input: gd.input.lower(l),
					start: start.lower(l),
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
					finish: finish.lower(l)
				},
				span
			)
		)
	}
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
// ---------------------------------------------------------------------------------------------------------------
// Roots

>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
// ---------------------------------------------------------------------------------------------------------------
// Roots

>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
// ---------------------------------------------------------------------------------------------------------------
// Roots

>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
// ---------------------------------------------------------------------------------------------------------------
// Roots

>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** A cron schedule (UTC): each field every value, or the listed ones. */
export const every: D.CronField = { kind: "every" }
export const at = (first: number, ...rest: ReadonlyArray<number>): D.CronField => ({
	kind: "at",
	values: [first, ...rest]
})

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export const schedule = (
	cron: D.Cron,
	first: string,
	...rest: ReadonlyArray<string>
): D.Trigger => ({
	kind: "schedule",
	cron,
	members: [first, ...rest]
})
export const byOperator: D.Trigger = { kind: "operator" }
export const byApp: D.Trigger = { kind: "app" }

export type SourceOf = Part<D.Root["source"]>
export const given: SourceOf = part([], () => ({ kind: "given" }))
export const derivedFrom = <S extends string>(
	key: Readonly<Record<string, FlowTypeOf>>,
	query: Program<S>
): SourceOf => {
	const span = here()
	const ks = nonEmptyOf(flowAttributes(key, span))
	if (ks.kind === "empty") {
		return part(
			refusedWhen(true, "GZ0101", span, "a derived root's key needs at least one attribute"),
			() => ({
				kind: "given"
			})
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** A scheduled root's key: the scheduled time and the schedule member. */
export interface ScheduleKey extends Attributes {
	readonly at: typeof g.timestamp
	readonly member: typeof g.str.any
}

/** A root's input given whole by its caller: its key is its input. */
export type Given = "given"

/**
 * How a root starts: its trigger and its source, together, so a scheduled root is always derived from its
 * schedule's key (at, member). `K` is its key: `given` (its input), or the derived key's attributes.
 */
export interface Entry<K extends Given | Attributes> {
	readonly key:
		| { readonly kind: "given" }
		| { readonly kind: "derived"; readonly attributes: K & Attributes }
	readonly trigger: D.Trigger
	readonly source: Part<D.Root["source"]>
}

/** A commanded root's source: given whole by its caller, or derived from a key by a query. */
export interface SourceOf<K extends Given | Attributes> {
	readonly key: Entry<K>["key"]
	readonly source: Part<D.Root["source"]>
}

export const given: SourceOf<Given> = {
	key: { kind: "given" },
	source: part([], () => ({ kind: "given" }))
}

const derivedSource = (
	key: Attributes,
	query: AnyQueryProgram,
	span: SourceSpan
): Part<D.Root["source"]> => {
	const ks = nonEmptyOf(flowAttributes(key))
	if (ks.kind === "empty") {
		return part(
			refusedWhen(true, "GZ0101", span, "a derived root's key needs at least one attribute"),
			() => ({ kind: "given" })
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
		)
	}
	const [first, ...rest] = ks.items
	return part(all(ks.items), (l) => ({
		kind: "derived",
		key: [first.lower(l), ...rest.map((k) => k.lower(l))],
		query: l.ref(query)
	}))
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export type ExclusiveOf = Part<D.Root["exclusive"]>
export const shared: ExclusiveOf = part([], () => ({ kind: "shared" }))
export const exclusiveBy = (
	key: (c: Context) => Expr<Ty>,
	contended: "skip" | "wait"
): ExclusiveOf => {
	const k = key(context)
	return part(k.refusals, (l) => ({ kind: "exclusive", key: k.expr(l), contended }))
}

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export const derivedFrom = <const K extends Attributes>(
	key: K,
	query: AnyQueryProgram
): SourceOf<K> => ({
	key: { kind: "derived", attributes: key },
	source: derivedSource(key, query, here())
})

/**
 * A root requested by a row of its request relation: its requesters are the principals whose updates hold a program
 * writing that relation (den's request program, or an app's own), which den derives and grants.
 */
export const commanded = <K extends Given | Attributes>(source: SourceOf<K>): Entry<K> => ({
	key: source.key,
	trigger: { kind: "commanded" },
	source: source.source
})

/**
 * A root den enters on a cron schedule, once per member (its members are data: the values of its key's `member`,
 * each alphanumeric), its input derived by `query` from the key (at, member).
 */
export const scheduled = (
	cron: D.Cron,
	members: D.NonEmpty<string>,
	query: AnyQueryProgram
): Entry<ScheduleKey> => {
	const key: ScheduleKey = { at: g.timestamp, member: g.str.any }
	return {
		key: { kind: "derived", attributes: key },
		trigger: { kind: "schedule", cron, members },
		source: derivedSource(key, query, here())
	}
}

/** What a root's exclusivity key reads: its input, when given; its derived key's attributes, otherwise. */
export type KeyOf<K extends Given | Attributes, I extends Specs> = K extends Given
	? Handles<I, "input">
	: K extends Attributes
		? Leaves<K, "input">
		: never

/** What a contended exclusive root does: skips, or waits. */
export interface Contended {
	readonly contended: "skip" | "wait"
}
export const skip: Contended = { contended: "skip" }
export const wait: Contended = { contended: "wait" }

export type ExclusiveOf = Reading<D.Root["exclusive"]>
export const shared: ExclusiveOf = reading([], [], () => ({ kind: "shared" }))
export const exclusiveBy = (key: Expr<Ty, never>, contended: Contended): ExclusiveOf =>
	reading(key.origins, key.refusals, (l) => ({
		kind: "exclusive",
		key: key.expr(l),
		contended: contended.contended
	}))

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
export const always: D.Root["window"] = { kind: "always" }
export const utcHours = (opens: number, closes: number): D.Root["window"] => ({
	kind: "utcHours",
	opens,
	closes
})
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export const noPrecondition: D.Root["precondition"] = { kind: "none" }
export const idle = (first: string, ...rest: ReadonlyArray<string>): D.Root["precondition"] => ({
	kind: "idle",
	flows: [first, ...rest]
})

export interface RootDeclaration {
	readonly trigger: D.Trigger
	readonly source: SourceOf
	readonly input: PayloadOf
	readonly start: (c: Context) => ReadonlyArray<SpawnOf>
	readonly finish: FinishDeclaration
	readonly exclusive: ExclusiveOf
	readonly window: D.Root["window"]
	readonly precondition: D.Root["precondition"]
}

export interface RootKind extends Part<D.Root> {
	readonly name: string
}

export const root = (name: string, r: RootDeclaration): RootKind => {
	const span = here()
	const start = r.start(context)
	const finish = finishOf(r.finish)
	return {
		name,
		...part(
			[
				...r.source.refusals,
				...r.input.refusals,
				...all(start),
				...finish.refusals,
				...r.exclusive.refusals
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/** A flow, as a precondition names it. */
export interface Flow extends Decl {
	readonly flow: true
	readonly name: string
}

export type PreconditionOf = Part<D.Root["precondition"]>
export const noPrecondition: PreconditionOf = part([], () => ({ kind: "none" }))
/**
 * Started only while these flows are idle. Each is a flow value declared before this one, so a flow cannot name itself
 * or close a cycle of preconditions.
 */
export const idle = (first: Flow, ...rest: ReadonlyArray<Flow>): PreconditionOf =>
	part([], (l) => ({ kind: "idle", flows: [l.ref(first), ...rest.map((f) => l.ref(f))] }))

export interface RootDeclaration<I extends Specs, K extends Given | Attributes, O extends Specs> {
	readonly entry: Entry<K>
	readonly input: Payload<I>
	readonly start: StartOf<I>
	readonly finish: FinishDeclaration<O>
	readonly exclusive: (key: KeyOf<K, I>) => ExclusiveOf
	readonly window: D.Root["window"]
	readonly precondition: PreconditionOf
}

/**
 * A den attribute type as a request relation's attribute: a field type is itself; a values union is stored as its text,
 * its literals its own values.
 */
export type FieldOf<F extends FlowTypeOf> =
	F extends FieldType<Ty> ? F : FieldType<TyOf<F>> & Omit<F, "values">

const fieldOf = (t: FlowTypeOf): FieldType<Ty> =>
	"values" in t ? { ...t, type: () => anyText, refusals: [] } : t

/** A request's key: the text its caller names the request by. */
type RequestKey = { readonly key: typeof g.str.any }

/** A request sequence row's place: its position, and the position before it. */
type SequencePlace = { readonly position: typeof g.natural; readonly prior: typeof g.natural }

type FlatNames<I extends Specs> = {
	[A in keyof I & string]: I[A] extends Flat<FlowTypeOf> ? A : never
}[keyof I & string]

type SequenceNames<I extends Specs> = {
	[A in keyof I & string]: I[A] extends SequenceOf<FlowTypeOf> | SequenceOfTuples<Attributes>
		? A
		: never
}[keyof I & string]

/** Each flat attribute of a payload, at its declared type. */
type FlatFields<I extends Specs> = {
	readonly [A in FlatNames<I>]: I[A] extends Flat<infer F extends FlowTypeOf> ? FieldOf<F> : never
}

/** A sequence's element as a row's attributes: a value sequence's `value`, a tuple sequence's attributes. */
type ElementFields<S> =
	S extends SequenceOf<infer F extends FlowTypeOf>
		? { readonly value: FieldOf<F> }
		: S extends SequenceOfTuples<infer A extends Attributes>
			? { readonly [X in keyof A & string]: FieldOf<A[X]> }
			: never

/** The heading a request row is written in, beside what den computes of it (its root, its kind). */
export type RequestHeading<I extends Specs, K extends Given | Attributes> = K extends Given
	? RequestKey & FlatFields<I>
	: K extends Attributes
		? { readonly [X in keyof K & string]: FieldOf<K[X]> }
		: never

/** The heading a request sequence row is written in: its request's key, its place, then its element. */
export type SequenceHeading<S> = RequestKey & SequencePlace & ElementFields<S>

/**
 * A request relation: what an update program inserts a root's requests into (`u.insert(Root.requests, p.rows)`), and
 * what a rule reads them from, its heading the request row. den declares it, never a layer: it is no member, so no
 * layer lists it, no policy or principal reads it and nothing resolves it to a layer's name; a change lowers it to its
 * target and an atom to its source, each naming its root.
 */
export type Requests<H extends Heading> = Target<never, H, "insertOnly">

/** Each sequence attribute of a given root's input, by name, its request sequence relation; a derived root's none. */
export type RequestsOf<I extends Specs, K extends Given | Attributes> = K extends Given
	? { readonly [X in SequenceNames<I>]: Requests<SequenceHeading<I[X]>> }
	: Readonly<Record<never, never>>

/** The one builder of a request relation: its heading, and the target it is written and read as. */
const requestRelation = <H extends Heading>(
	what: string,
	heading: H,
	target: Extract<D.Change["target"], { readonly kind: "request" | "requestSequence" }>
): Requests<H> => ({
	name: what,
	heading,
	mode: "insertOnly",
	relations: [],
	reads: [],
	origins: [],
	refusals: [],
	source: () => ({ ...target }),
	target: () => ({ ...target })
})

type Entries = ReadonlyArray<readonly [string, FieldType<Ty>]>

const requestKey: Entries = [["key", g.str.any]]
const sequencePlace: Entries = [
	["position", g.natural],
	["prior", g.natural]
]

/** A root's request relation, from its input's flat attributes (a given root's) or its derived key's. */
const requestsOfRoot = <I extends Specs, K extends Given | Attributes>(
	root: string,
	input: I,
	key: Entry<K>["key"]
): Requests<RequestHeading<I, K>> =>
	requestRelation(
		`root ${root}'s requests`,
		recordOf<RequestHeading<I, K>>(
			key.kind === "given"
				? [
						...Object.entries(input).flatMap(([a, s]): Entries =>
							s.kind === "flat" ? [[a, fieldOf(s.declared)]] : []
						),
						...requestKey
					]
				: Object.entries(key.attributes).map(([a, t]) => [a, fieldOf(t)])
		),
		{ kind: "request", root }
	)

/** A given root's request sequence relations, one per sequence attribute of its input; a derived root's none. */
const requestSequencesOf = <I extends Specs, K extends Given | Attributes>(
	root: string,
	input: I,
	key: Entry<K>["key"]
): RequestsOf<I, K> =>
	recordOf<RequestsOf<I, K>>(
		key.kind === "given"
			? Object.entries(input).flatMap(([field, s]) =>
					s.kind === "sequence" || s.kind === "tuples"
						? [
								[
									field,
									requestRelation(
										`root ${root}'s requests of ${field}`,
										recordOf<Heading>([...requestKey, ...sequencePlace, ...elementOf(s)]),
										{ kind: "requestSequence", root, field }
									)
								] as const
							]
						: []
				)
			: []
	)

/** A sequence's element as a request sequence row's attributes. */
const elementOf = (s: SequenceOf<FlowTypeOf> | SequenceOfTuples<Attributes>): Entries =>
	s.kind === "sequence"
		? [["value", fieldOf(s.declared)]]
		: Object.entries(s.attributes).map(([a, t]) => [a, fieldOf(t)])

export interface RootKind<
	N extends string,
	I extends Specs,
	K extends Given | Attributes
> extends Part<D.Root> {
	readonly name: N
	/**
	 * Its request, which a principal lists among its updates to call den's generated request program of the one flow
	 * declaring this root: the root itself, resolved to that flow by the checked schema.
	 */
	readonly request: RequestOf & { readonly root: RootKind<N, I, K> }
	/** Its request relation, which an app's own update program inserts its requests into. */
	readonly requests: Requests<RequestHeading<I, K>>
	/** Each sequence attribute of its input, by name, its request sequence relation (a given root's alone). */
	readonly requestsOf: RequestsOf<I, K>
}

export const root = <
	const N extends string,
	I extends Specs,
	K extends Given | Attributes,
	O extends Specs
>(
	name: N,
	r: RootDeclaration<I, K, O>
): RootKind<N, I, K> => {
	const span = here()
	const start = startOf(r.input, r.start, span, `root ${name}'s start`)
	const finish = finishOf(r.finish)
	const own = {}
	const keyHandles: unknown =
		r.entry.key.kind === "given"
			? handlesOf(r.input.attributes, "input", own)
			: leavesOf(
					r.entry.key.attributes,
					"input",
					(attribute) => ({ kind: "input", attribute }),
					own
				)
	const exclusive = r.exclusive(keyHandles as KeyOf<K, I>)
	const self: RootKind<N, I, K> = {
		name,
		request: {
			request: true,
			get root(): RootKind<N, I, K> {
				return self
			}
		},
		requests: requestsOfRoot<I, K>(name, r.input.attributes, r.entry.key),
		requestsOf: requestSequencesOf<I, K>(name, r.input.attributes, r.entry.key),
		...part(
			[
				...r.entry.source.refusals,
				...r.input.refusals,
				...start.refusals,
				...finish.refusals,
				...exclusive.refusals,
				...r.precondition.refusals,
				...ownReads([exclusive], [own], span, `root ${name}'s exclusivity key`)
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
			],
			(l) =>
				l.spanned(
					{
						name,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
						trigger: r.trigger,
						source: r.source.lower(l),
						input: r.input.lower(l),
						start: start.map((s) => s.lower(l)),
						finish: finish.lower(l),
						exclusive: r.exclusive.lower(l),
						window: r.window,
						precondition: r.precondition
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
						trigger: r.entry.trigger,
						source: r.entry.source.lower(l),
						input: r.input.lower(l),
						start: start.lower(l),
						finish: finish.lower(l),
						exclusive: exclusive.lower(l),
						window: r.window,
						precondition: r.precondition.lower(l)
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
					},
					span
				)
		)
	}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
}

/** An edge: what a finished `from` task or task group spawns. */
export const edge = (
	name: string,
	from: Spawnable,
	to: Spawnable,
	spawns: (c: Context) => ReadonlyArray<SpawnOf>
): Part<D.Edge> => {
	const span = here()
	const made = spawns(context)
	return part(all(made), (l) =>
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	return self
}

// ---------------------------------------------------------------------------------------------------------------
// Edges and flows

/** An edge: what a finished `from` task or task group spawns of `to`, from `from`'s input and output. */
export const edge = <
	F extends string,
	FI extends Specs,
	FO extends Specs,
	T extends string,
	TI extends Specs,
	TO extends Specs
>(
	name: string,
	from: Kind<F, FI, FO>,
	to: Kind<T, TI, TO>,
	spawns: (
		input: Handles<FI, "input">,
		output: Handles<FO, "output">
	) => readonly [Spawn<NoInfer<T>, Shape>, ...Array<Spawn<NoInfer<T>, Shape>>]
): Part<D.Edge> => {
	const span = here()
	const own = {}
	const made = spawns(
		handlesOf(from.input.attributes, "input", own),
		handlesOf(from.output.attributes, "output", own)
	)
	return part([...all(made), ...ownReads(made, [own], span, `edge ${name}`)], (l) =>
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
		l.spanned({ name, from: from.name, to: to.name, spawns: made.map((s) => s.lower(l)) }, span)
	)
}

/** Every member of a flow's declaration. */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export interface FlowDeclaration<S extends string> {
	readonly writer: Principal<S>
	readonly tasks: ReadonlyArray<TaskKind>
	readonly groups: ReadonlyArray<GroupKind>
	readonly roots: ReadonlyArray<RootKind>
	readonly edges: ReadonlyArray<Part<D.Edge>>
	readonly resources: ReadonlyArray<Usable & Part<D.FlowResource>>
	readonly pauseHandles: ReadonlyArray<Usable>
}

/** A flow of `schema`. */
export const flow = <S extends string, R extends string>(
	schema: SchemaToken<S, R>,
	name: string,
	f: FlowDeclaration<R>
): Decl => {
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export interface FlowDeclaration {
	readonly writer: Principal
	readonly tasks: ReadonlyArray<Part<D.Task>>
	readonly groups: ReadonlyArray<Part<D.TaskGroup>>
	readonly roots: readonly [Part<D.Root>, ...Array<Part<D.Root>>]
	readonly edges: ReadonlyArray<Part<D.Edge>>
	readonly resources: ReadonlyArray<Resource>
	readonly pauseHandles: ReadonlyArray<PauseHandle>
}

/** `den.flow("import", Qti, {...})`: a flow, belonging to the layer it reads. */
export const flow = (name: string, layer: ReadLayer<string>, f: FlowDeclaration): Flow => {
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
	const span = here()
	const refusals = [
		...all(f.tasks),
		...all(f.groups),
		...all(f.roots),
		...all(f.edges),
		...all(f.resources)
	]
	return {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		decl: {
			kind: "flow",
			schema: schema.info,
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		flow: true,
		name,
		decl: {
			kind: "flow",
			locus: { kind: "reads", layer: layer.info },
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
			refusals,
			lowering:
				refusals.length > 0
					? { kind: "refused" }
					: {
							kind: "lowers",
							lower: (l) => ({
								kind: "flow",
								node: l.spanned(
									{
										name,
										writer: l.ref(f.writer),
										tasks: f.tasks.map((t) => t.lower(l)),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
										groups: f.groups.map((g) => g.lower(l)),
=======
										groups: f.groups.map((gk) => gk.lower(l)),
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
										groups: f.groups.map((gk) => gk.lower(l)),
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
										groups: f.groups.map((gk) => gk.lower(l)),
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
										groups: f.groups.map((gk) => gk.lower(l)),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
										roots: f.roots.map((r) => r.lower(l)),
										edges: f.edges.map((e) => e.lower(l)),
										resources: f.resources.map((r) => r.lower(l)),
										pauseHandles: f.pauseHandles.map((p) => p.name)
									},
									span
								)
							})
						}
		}
	}
}
