/**
 * den's flow constructors (`@bjornpagen/den/flow` re-exports them): tasks, task groups, roots, the edges between them,
 * resources and pause handles, as plain values in a schema layer's description. Spawns and their
 * inputs are a small total projection language over the payloads: each spawned input attribute a term over the
 * spawning context's `input` and a finished task's `output` (and a sequence's `element`), never an arbitrary function.
 * Every member is stated: no default stands for an absent one.
 */

import type * as D from "#schema/desc.ts"
import type { Principal, Program } from "#schema/program.ts"
import type { ReadLayer } from "#schema/query.ts"
import type { SourceSpan } from "#schema/span.ts"
import {
	type Decl,
	type Expr,
	type FieldType,
	type Free,
	freeLeaf,
	here,
	type Lower,
	nonEmptyOf,
	type Refusal,
	refusedWhen,
	type Ty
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
		return part(ft.refusals, (l) => ({
			kind: "sequence",
			name,
			element: { kind: "value", type: ft.lower(l) }
		}))
	}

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
			)
		}
		const [first, ...rest] = as.items
		return part(all(as.items), (l) => ({
			kind: "sequence",
			name,
			element: { kind: "tuple", attributes: [first.lower(l), ...rest.map((a) => a.lower(l))] }
		}))
	}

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

/** A payload: its attributes by name. */
export interface PayloadOf extends Part<D.Payload> {
	readonly names: ReadonlyArray<string>
}

export const payload = (attributes: Readonly<Record<string, PayloadAttributeOf>>): PayloadOf => {
	const span = here()
	const parts = Object.entries(attributes).map(([name, a]) => a(name, span))
	return {
		names: Object.keys(attributes),
		refusals: all(parts),
		lower: (l) => ({ attributes: parts.map((p) => p.lower(l)) })
	}
}

/** The empty payload. */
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
export const commitsThrough = (
	updateProgram: Program,
	clock: ReadonlyArray<D.ClockEntry>
): CommitOf => part([], (l) => ({ kind: "through", updateProgram: l.ref(updateProgram), clock }))

/** A context's payload attributes and, in an `each` spawn, its sequence element, as terms the engine types. */
export interface Context {
	readonly input: (attribute: string) => Expr<Free, never>
	readonly output: (attribute: string) => Expr<Free, never>
	readonly element: Expr<Free, never>
	readonly elementAttribute: (attribute: string) => Expr<Free, never>
}

const context: Context = {
	input: (attribute) => freeLeaf({ kind: "input", attribute }),
	output: (attribute) => freeLeaf({ kind: "output", attribute }),
	element: freeLeaf({ kind: "element" }),
	elementAttribute: (attribute) => freeLeaf({ kind: "elementAttribute", attribute })
}

type Arguments = Readonly<Record<string, Expr<Ty, never>>>

const argumentsOf = (args: Arguments): Part<ReadonlyArray<D.Argument>> =>
	part(
		Object.values(args).flatMap((v) => v.refusals),
		(l) => Object.entries(args).map(([name, v]) => ({ name, value: v.expr(l) }))
	)

/** A declared read of a task: a query, its parameters bound from the task's input. */
export const read = (
	name: string,
	query: Program,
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
		(l) => ({
			relation: l.ref(relation),
			key: [
				{ attribute: firstName, value: firstValue.expr(l) },
				...rest.map(([attribute, v]) => ({ attribute, value: v.expr(l) }))
			]
		})
	)
}

/** A resource, a pool of `seats` seats, or a pause handle: what a task uses, by name. */
export interface Usable {
	readonly name: string
}

export const resource = (name: string, seats: number): Usable & Part<D.FlowResource> => {
	const span = here()
	return {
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
		...part(
			[
				...t.input.refusals,
				...t.output.refusals,
				...t.error.refusals,
				...all(t.reads),
				...all(t.awaits),
				...t.commit.refusals
			],
			(l) =>
				l.spanned(
					{
						name,
						input: t.input.lower(l),
						output: t.output.lower(l),
						error: t.error.lower(l),
						reads: t.reads.map((r) => r.lower(l)),
						awaits: t.awaits.map((a) => a.lower(l)),
						uses: t.uses.map((u) => u.name),
						retry: t.retry,
						waits: t.waits,
						due: t.due,
						commit: t.commit.lower(l)
					},
					span
				)
		)
	}
}

/** How a task group or root finishes, once all its children have. */
export interface FinishDeclaration {
	readonly reads: ReadonlyArray<Spawnable>
	readonly output: PayloadOf
	readonly error: ErrorOf
	readonly uses: ReadonlyArray<Usable>
	readonly retry: D.Again
	readonly waits: D.Again
	readonly commit: CommitOf
}

const finishOf = (f: FinishDeclaration): Part<D.Finish> =>
	part([...f.output.refusals, ...f.error.refusals, ...f.commit.refusals], (l) => ({
		reads: f.reads.map((r) => r.name),
		output: f.output.lower(l),
		error: f.error.lower(l),
		uses: f.uses.map((u) => u.name),
		retry: f.retry,
		waits: f.waits,
		commit: f.commit.lower(l)
	}))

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
					finish: finish.lower(l)
				},
				span
			)
		)
	}
}

/** A cron schedule (UTC): each field every value, or the listed ones. */
export const every: D.CronField = { kind: "every" }
export const at = (first: number, ...rest: ReadonlyArray<number>): D.CronField => ({
	kind: "at",
	values: [first, ...rest]
})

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
export const derivedFrom = (
	key: Readonly<Record<string, FlowTypeOf>>,
	query: Program
): SourceOf => {
	const span = here()
	const ks = nonEmptyOf(flowAttributes(key, span))
	if (ks.kind === "empty") {
		return part(
			refusedWhen(true, "GZ0101", span, "a derived root's key needs at least one attribute"),
			() => ({
				kind: "given"
			})
		)
	}
	const [first, ...rest] = ks.items
	return part(all(ks.items), (l) => ({
		kind: "derived",
		key: [first.lower(l), ...rest.map((k) => k.lower(l))],
		query: l.ref(query)
	}))
}

export type ExclusiveOf = Part<D.Root["exclusive"]>
export const shared: ExclusiveOf = part([], () => ({ kind: "shared" }))
export const exclusiveBy = (
	key: (c: Context) => Expr<Ty, never>,
	contended: "skip" | "wait"
): ExclusiveOf => {
	const k = key(context)
	return part(k.refusals, (l) => ({ kind: "exclusive", key: k.expr(l), contended }))
}

export const always: D.Root["window"] = { kind: "always" }
export const utcHours = (opens: number, closes: number): D.Root["window"] => ({
	kind: "utcHours",
	opens,
	closes
})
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
			],
			(l) =>
				l.spanned(
					{
						name,
						trigger: r.trigger,
						source: r.source.lower(l),
						input: r.input.lower(l),
						start: start.map((s) => s.lower(l)),
						finish: finish.lower(l),
						exclusive: r.exclusive.lower(l),
						window: r.window,
						precondition: r.precondition
					},
					span
				)
		)
	}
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
		l.spanned({ name, from: from.name, to: to.name, spawns: made.map((s) => s.lower(l)) }, span)
	)
}

/** Every member of a flow's declaration. */
export interface FlowDeclaration {
	readonly writer: Principal
	readonly tasks: ReadonlyArray<TaskKind>
	readonly groups: ReadonlyArray<GroupKind>
	readonly roots: ReadonlyArray<RootKind>
	readonly edges: ReadonlyArray<Part<D.Edge>>
	readonly resources: ReadonlyArray<Usable & Part<D.FlowResource>>
	readonly pauseHandles: ReadonlyArray<Usable>
}

/** `den.flow("import", Qti, {...})`: a flow, placed in the layer it reads. */
export const flow = (name: string, layer: ReadLayer<string>, f: FlowDeclaration): Decl => {
	const span = here()
	const refusals = [
		...all(f.tasks),
		...all(f.groups),
		...all(f.roots),
		...all(f.edges),
		...all(f.resources)
	]
	return {
		decl: {
			kind: "flow",
			placement: { kind: "reads", layer: layer.info },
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
										groups: f.groups.map((g) => g.lower(l)),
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
