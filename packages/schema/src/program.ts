/**
 * Programs and access: what names the layer it reads as its argument, and belongs to it (value.ts Locus
 * `reads`). Queries (`g.query("recordedForm", Published)`), update programs, principals and their policies, login roles,
 * psql logins, watches and endpoints. Every option is a value (`g.call`, `g.GET`, `g.guarded`), never a string.
 */

import { allReadingAs, recordAs } from "#schema/claim.ts"
import type * as D from "#schema/desc.ts"
import {
	type Finish,
	type Nested,
	noParams,
	type ParamSpec,
	type Params,
	type ParamsOf,
	type ReadScope,
	paramsOf,
	type Read,
	type ReadLayer,
	type RecursiveArms,
	recursiveOf,
	readOf,
	relationParam,
	type RelationParamType,
	type RelExpr,
	type RelationParam,
	type RuleBody,
	type Rules,
	rulesOf,
	runRule
} from "#schema/query.ts"
import {
	type Joins,
	joinsOf,
	type Projected,
	type ProjectedHeading,
	projectionHeading,
	type Source
} from "#schema/rule.ts"
import type { AnyRelation, Claims, Constraint, Relation } from "#schema/schema.ts"
import type { SourceSpan } from "#schema/span.ts"
import {
	type BaseField,
	type Bool,
	type Decl,
	type DeclInfo,
	declInfo,
	type DeclKindOf,
	type Expr,
	type Field,
	type FieldType,
	type Heading,
	here,
	isBaseField,
	type Lower,
	type Lowered,
	type Lowering,
	lowers,
	nonEmptyOf,
	type Refusal,
	refusedLowering,
	refusedWhen,
	foreignOrigins,
	foreignFields,
	type Row,
	rowOfHeading,
	type SchemaInfo,
	thenLower,
	type TransactionClock,
	type Ty,
	type WriteKind
} from "#schema/value.ts"

const reads = (
	kind: DeclKindOf,
	layer: SchemaInfo,
	name: string,
	span: SourceSpan,
	refusals: ReadonlyArray<Refusal>,
	lowering: Lowering<Lowered>
): DeclInfo => declInfo(kind, { kind: "reads", layer }, name, span, refusals, lowering)

/** A program's parameter declarations: each key a parameter's name, each value its type or relation heading. */
export type ParamSpecs = Readonly<Record<string, ParamSpec>>

/** No parameters. */
export type NoParams = Record<never, never>

/**
 * A program: a query or an update program, which principals, watches, endpoints and flows name. `params` is the record
 * its `.params` was given (none: `{}`), so a caller binding its parameters (a flow's read, a commit's clock) names
 * each by its key, typed by its declaration.
 */
export interface Program<P extends ParamSpecs> extends Decl {
	readonly name: string
	readonly layer: SchemaInfo
	readonly params: P
}

/** Any program, whatever its parameters: what principals, watches and endpoints take. */
export type AnyProgram = Program<ParamSpecs>

// ---------------------------------------------------------------------------------------------------------------
// Queries

/** What a query's stages hold: the query's declaration. */
export interface QueryProgram<P extends ParamSpecs> extends Program<P> {
	readonly query: true
}

/** Any query, whatever its parameters. */
export type AnyQueryProgram = QueryProgram<ParamSpecs>

/**
 * A bound query's arguments: a term of each scalar parameter's type, and for each relation parameter a relation
 * parameter of the reading program of the same heading, whose tuples the bound query reads.
 */
export type BindArgs<P extends ParamSpecs> = {
	readonly [K in keyof P]: P[K] extends RelationParamType<infer H>
		? RelationParam<H>
		: P[K] extends FieldType<infer T>
			? Expr<T, string>
			: never
}

type BindValue = Expr<Ty, string> | RelationParam<Heading>

/** A column's tag as text: two headings agree where each names the same attributes at the same tags. */
const tagsText = (h: Heading): string =>
	JSON.stringify(
		Object.entries(h)
			.map(([a, t]) => [a, t.ty] as const)
			.toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
	)

/** A bound argument of the wrong kind for its parameter, or a relation parameter of another heading. */
const bindRefusals = (
	query: string,
	param: string,
	spec: ParamSpec,
	value: BindValue,
	span: SourceSpan
): ReadonlyArray<Refusal> => {
	if ("relationParam" in spec) {
		return "source" in value
			? refusedWhen(
					tagsText(value.heading) !== tagsText(spec.relationParam),
					"GZ0103",
					span,
					`the bound query ${query}'s relation parameter ${param} is of another heading than ${value.param}`
				)
			: [
					{
						code: "GZ0103",
						span,
						message: `the bound query ${query}'s relation parameter ${param} takes a relation parameter of the reading program`
					}
				]
	}
	return "expr" in value
		? []
		: [
				{
					code: "GZ0103",
					span,
					message: `the bound query ${query}'s parameter ${param} takes a term of its type`
				}
			]
}

type ArgVars<G> = { [K in keyof G]: G[K] extends Expr<Ty, infer V> ? V : never }[keyof G]

type NoStrayArgs<G, P> = { readonly [K in Exclude<keyof G, keyof P>]: never }

/**
 * A query as a source an atom reads (`r.atom(itemsOf.bind({ standard: s.id }), { item: i.id })`): its parameters bound
 * to terms of the reading rule, its tuples the query's, of its projection's heading. The bound terms' variables are
 * read by the atom, so the rule must bind them.
 */
export interface Bindable<P extends ParamSpecs, Tags> {
	readonly bind: <const G extends BindArgs<P>>(
		args: G & NoStrayArgs<G, P>
	) => Source<never, ProjectedHeading<Tags>, ArgVars<G>>
}

/** A query's first stage over parameters P: a union of rules, or a recursive rule. */
export interface QueryBody<N extends string, P extends ParamSpecs> {
	readonly rule: <Tags extends object>(
		body: RuleBody<N, P, Tags>
	) => Rules<N, P, Tags, QueryProgram<P> & Bindable<P, Tags>>
	/** `g.query("walk", L).recursiveRule({ base: [(r) => ...], inductive: [(r, p, self) => ...] })`: its least fixpoint. */
	readonly recursiveRule: <Tags extends object>(
		arms: RecursiveArms<N, P, Tags>
	) => Nested<N, P, Tags, QueryProgram<P> & Bindable<P, Tags>>
}

/** A query's start: its parameters, then its first stage; or its first stage, with no parameters. */
export interface QueryStart<N extends string> extends QueryBody<N, NoParams> {
	readonly params: <const P extends ParamSpecs>(params: P) => QueryBody<N, P>
}

const queryStart = <N extends string>(
	name: string,
	layer: ReadLayer<N>,
	cardinality: D.Query["cardinality"]
): QueryStart<N> => {
	const span = here()
	const finishing =
		<P extends ParamSpecs, Tags>(
			specs: P,
			params: Params<P>,
			first: Projected<Tags>
		): Finish<QueryProgram<P> & Bindable<P, Tags>> =>
		(e) => {
			const program: QueryProgram<P> & Bindable<P, Tags> = {
				query: true,
				name,
				layer: layer.info,
				params: specs,
				decl: reads(
					"query",
					layer.info,
					name,
					span,
					[...params.refusals, ...e.refusals],
					thenLower(e.body, (l, body) => ({
						kind: "query",
						node: l.spanned({ name, cardinality, params: params.lower(l), body, gates: [] }, span)
					}))
				),
				bind: (given) => {
					const at = here()
					const entries: ReadonlyArray<readonly [string, BindValue]> = Object.entries(given)
					const scalars = entries.flatMap(([p, v]) => ("expr" in v ? [[p, v] as const] : []))
					const rows = entries.flatMap(([p, v]) => ("source" in v ? [[p, v] as const] : []))
					const terms = scalars.map(([, t]) => t)
					const heading = projectionHeading(first, at, `query ${name}`)
					return {
						relations: [],
						heading: heading.heading,
						reads: allReadingAs(terms),
						origins: [...terms.flatMap((t) => t.origins), ...rows.flatMap(([, r]) => r.origins)],
						refusals: [
							...terms.flatMap((t) => t.refusals),
							...heading.refusals,
							...Object.entries(specs).flatMap(([p, spec]) => {
								const v = given[p]
								return v === undefined
									? [
											{
												code: "GZ0103",
												span: at,
												message: `the bound query ${name} lacks its parameter ${p}`
											}
										]
									: bindRefusals(name, p, spec, v, at)
							}),
							...entries.flatMap(([p]) =>
								refusedWhen(
									!Object.hasOwn(specs, p),
									"GZ0103",
									at,
									`query ${name} takes no parameter ${p}`
								)
							)
						],
						source: (l) => ({
							kind: "query",
							name: l.ref(program),
							bind: scalars.map(([p, t]) => ({ name: p, value: t.expr(l) })),
							rows: rows.map(([p, r]) => ({ name: p, param: r.param }))
						})
					}
				}
			}
			return program
		}
	const start = <P extends ParamSpecs>(specs: P, params: Params<P>): QueryBody<N, P> => ({
		rule: (body) => {
			const first = runRule(params.scope, body)
			return rulesOf(params.scope, first, finishing(specs, params, first))
		},
		recursiveRule: (arms) =>
			recursiveOf(params.scope, arms, (first) => finishing(specs, params, first))
	})
	const none: NoParams = {}
	return {
		params: (p) => start(p, paramsOf(p, span)),
		...start(none, noParams)
	}
}

/** `g.query("itemsByStandard", Qti)`: a read of many tuples over `layer`. */
export const query = <N extends string>(name: string, layer: ReadLayer<N>): QueryStart<N> =>
	queryStart(name, layer, "many")

/** A read of exactly one tuple: a call finding none is refused NotFound unless the engine proves one exists. */
export const queryOne = <N extends string>(name: string, layer: ReadLayer<N>): QueryStart<N> =>
	queryStart(name, layer, "one")

// ---------------------------------------------------------------------------------------------------------------
// Snapshots

/** A snapshot body's cardinality, which each stage of its read holds: every tuple, or exactly one. */
export interface BodyCardinality {
	readonly bodyCardinality: D.SnapshotBody["cardinality"]
}

/** A body of a snapshot: its read, holding its cardinality. */
export type SnapshotBody<Tags extends object> = RelExpr<Tags> & BodyCardinality

/** A read of a body: its first rule, or a recursive rule, each stage holding the body's cardinality. */
export interface BodyRead<N extends string, P> {
	readonly rule: <Tags extends object>(
		body: RuleBody<N, P, Tags>
	) => Rules<N, P, Tags, BodyCardinality>
	readonly recursiveRule: <Tags extends object>(
		arms: RecursiveArms<N, P, Tags>
	) => Nested<N, P, Tags, BodyCardinality>
}

/** What a snapshot's bodies are read with: `q.rule(...)` a body of many tuples, `q.one.rule(...)` one of exactly one. */
export interface SnapshotReads<N extends string, P> extends BodyRead<N, P> {
	readonly one: BodyRead<N, P>
}

/** A snapshot's bodies, by name: each name the field of the snapshot's result its body answers. */
export type SnapshotBodies = Readonly<Record<string, SnapshotBody<object>>>

/** Each body's result heading, by the body's name. */
export type BodyTags<B extends SnapshotBodies> = { readonly [K in keyof B]: B[K]["tags"] }

/**
 * A snapshot's declaration: its parameters and its bodies' headings. A principal reads it as it reads a query
 * (`g.principal(..., [learnerActivity], ...)`); its call answers a record of its bodies' results, every body read at
 * one snapshot of the database.
 */
export interface SnapshotProgram<
	P extends ParamSpecs,
	B extends SnapshotBodies
> extends Program<P> {
	readonly snapshot: true
	readonly tags: BodyTags<B>
}

/** Any snapshot, whatever its parameters and bodies. */
export type AnySnapshotProgram = SnapshotProgram<ParamSpecs, SnapshotBodies>

/** A snapshot's bodies over parameters P: a record of reads, at least one, each over P. */
export interface SnapshotBodiesOf<N extends string, P extends ParamSpecs> {
	readonly bodies: <const B extends SnapshotBodies>(
		bodies: (q: SnapshotReads<N, P>, p: ParamsOf<P>) => B
	) => SnapshotProgram<P, B>
}

/** A snapshot's start: its parameters, then its bodies; or its bodies, with no parameters. */
export interface SnapshotStart<N extends string> extends SnapshotBodiesOf<N, NoParams> {
	readonly params: <const P extends ParamSpecs>(params: P) => SnapshotBodiesOf<N, P>
}

/** A read of a body in `scope`, each stage holding `cardinality`. */
const bodyRead = <N extends string, P>(
	scope: ReadScope<P>,
	cardinality: D.SnapshotBody["cardinality"]
): BodyRead<N, P> => {
	const held: BodyCardinality = { bodyCardinality: cardinality }
	return {
		rule: (body) => rulesOf(scope, runRule(scope, body), () => held),
		recursiveRule: (arms) => recursiveOf(scope, arms, () => () => held)
	}
}

/** Each item's lowering's node, or none where one is refused. */
const lowerEach = <X, A>(
	[head, ...tail]: D.NonEmpty<X>,
	lowering: (x: X) => Lowering<A>
): Lowering<D.NonEmpty<A>> =>
	tail.map(lowering).reduce<Lowering<D.NonEmpty<A>>>(
		(acc, x) =>
			acc.kind === "lowers" && x.kind === "lowers"
				? ((
						sofar: (l: Lower) => D.NonEmpty<A>,
						next: (l: Lower) => A
					): Lowering<D.NonEmpty<A>> => ({
						kind: "lowers",
						lower: (l) => {
							const [h, ...t] = sofar(l)
							return [h, ...t, next(l)]
						}
					}))(acc.lower, x.lower)
				: { kind: "refused" },
		thenLower(lowering(head), (_, a): D.NonEmpty<A> => [a])
	)

/**
 * `g.snapshot("learnerActivity", Warehouse).params({ user: User.fields.user }).bodies((q) => ({ courseDays:
 * q.rule(...), labels: q.rule(...).rule(...) }))`: named bodies over shared parameters, every body read at one snapshot
 * of the database (one READ ONLY REPEATABLE READ transaction), its call answering a record of the bodies' results,
 * each typed by its body. A body is any read a query's body is (rules, a recursive rule, nested relations, an order,
 * a take, a search); `q.one` reads exactly one tuple. Its name is in the queries' namespace.
 */
export const snapshot = <N extends string>(name: string, layer: ReadLayer<N>): SnapshotStart<N> => {
	const span = here()
	const start = <P extends ParamSpecs>(specs: P, params: Params<P>): SnapshotBodiesOf<N, P> => ({
		bodies: (make) => {
			const many = bodyRead<N, P>(params.scope, "many")
			const made = make({ ...many, one: bodyRead<N, P>(params.scope, "one") }, params.scope.terms)
			const entries: ReadonlyArray<readonly [string, SnapshotBody<object>]> = Object.entries(made)
			const listed = nonEmptyOf(entries)
			const refusals = [
				...params.refusals,
				...entries.flatMap(([, e]) => e.refusals),
				...refusedWhen(
					listed.kind === "empty",
					"GZ0102",
					span,
					`snapshot ${name} reads at least one body`
				)
			]
			const lowering: Lowering<Lowered> =
				listed.kind === "empty"
					? refusedLowering
					: thenLower(
							lowerEach(listed.items, ([body, e]) =>
								thenLower(e.body, (_, read): D.SnapshotBody => ({
									name: body,
									cardinality: e.bodyCardinality,
									body: read
								}))
							),
							(l, bodies) => ({
								kind: "snapshot",
								node: l.spanned({ name, params: params.lower(l), bodies }, span)
							})
						)
			return {
				snapshot: true,
				name,
				layer: layer.info,
				params: specs,
				tags: recordAs<BodyTags<typeof made>>(
					Object.fromEntries(entries.map(([body, e]) => [body, e.tags]))
				),
				decl: reads("snapshot", layer.info, name, span, refusals, lowering)
			}
		}
	})
	const none: NoParams = {}
	return {
		params: (p) => start(p, paramsOf(p, span)),
		...start(none, noParams)
	}
}

// ---------------------------------------------------------------------------------------------------------------
// Update programs

/** How an update program is called: once per call, or its relation parameters loaded by COPY then applied in one call. */
export interface ProgramMode {
	readonly mode: D.UpdateProgram["mode"]
}
export const call: ProgramMode = { mode: "call" }
export const load: ProgramMode = { mode: "load" }

/** A change of an update program: its refusals, and its lowering where it holds none. */
export interface Change {
	readonly change: Lowering<D.Change>
	readonly refusals: ReadonlyArray<Refusal>
}

/** A change with guards: `.where((row, j) => pred)` adds a guard over each tuple written, a conjunct. */
export interface GuardedChange<N extends string, H extends Heading> extends Change {
	readonly where: (
		guard: (row: Row<H>, joins: Joins<N>) => Expr<Bool, TransactionClock>
	) => GuardedChange<N, H>
}

/** A read-back: a read the program answers with after its changes. */
export interface ReadBack {
	readonly readBack: RelExpr<object>
	readonly name: string
	readonly span: SourceSpan
}

/** A change's tuples: a relation parameter of the program, or a rule's. */
export type Tuples<N extends string, P> = RelationParam<Heading> | RuleBody<N, P, object>

type Writable = "insertOnly" | "mutable"

/** The changes and read-backs an update program's body states. */
export interface Update<N extends string, P> {
	readonly insert: <H extends Heading>(
		r: Relation<N, H, Writable>,
		tuples: Tuples<N, P>
	) => GuardedChange<N, H>
	readonly put: <H extends Heading>(
		r: Relation<N, H, Writable>,
		tuples: Tuples<N, P>
	) => GuardedChange<N, H>
	readonly update: <H extends Heading>(
		r: Relation<N, H, "mutable">,
		tuples: Tuples<N, P>
	) => GuardedChange<N, H>
	readonly delete: <H extends Heading>(
		r: Relation<N, H, "mutable">,
		tuples: Tuples<N, P>
	) => GuardedChange<N, H>
	readonly readBack: (name: string, read: (q: Read<N, P>) => RelExpr<object>) => ReadBack
}

/** A heading's attributes its caller writes: every attribute but those written otherwise (a stamp, computed, ...). */
export type CallerHeading<H extends Heading> = {
	readonly [K in keyof H as H[K] extends BaseField<Ty, WriteKind> ? never : K]: H[K]
}

/**
 * `g.tuplesOf(Product)`: a relation parameter of the tuples an insert, put or update writes to `r`, its heading the
 * attributes `r`'s caller writes.
 */
export const tuplesOf = <H extends Heading>(
	r: Relation<string, H, Writable>
): RelationParamType<CallerHeading<H>> =>
	relationParam(
		recordAs<CallerHeading<H>>(
			Object.fromEntries(Object.entries(r.heading).filter(([, spec]) => !isBaseField(spec)))
		)
	)

/** `g.keysOf(Product)`: a relation parameter of the keys a delete removes from `r`. */
export const keysOf = <H extends Heading>(
	r: Relation<string, H, "mutable">
): RelationParamType<Pick<H, (typeof r.key)[number]>> =>
	relationParam(
		recordAs<Pick<H, (typeof r.key)[number]>>(
			Object.fromEntries(Object.entries(r.heading).filter(([a]) => r.key.some((k) => k === a)))
		)
	)

/** A key or inclusion constraint a program's changes may raise, answered as the named success arm, not refused. */
export interface ExpectedOutcome {
	readonly constraint: Constraint
	readonly arm: string
}

/** `g.expected(alignedItem, "unknownItem")`. */
export const expected = (constraint: Constraint, arm: string): ExpectedOutcome => ({
	constraint,
	arm
})

export type ProgramBody<N extends string, P> = (
	u: Update<N, P>,
	p: ParamsOf<P>
) => ReadonlyArray<Change | ReadBack>

/** An update program's start: its parameters, then its changes; or its changes, with no parameters. */
export interface UpdateStart<N extends string> {
	readonly params: <const P extends ParamSpecs>(
		params: P
	) => {
		readonly changes: (
			body: ProgramBody<N, P>,
			expected: ReadonlyArray<ExpectedOutcome>
		) => Program<P>
	}
	readonly changes: (
		body: ProgramBody<N, NoParams>,
		expected: ReadonlyArray<ExpectedOutcome>
	) => Program<NoParams>
}

const isChange = (item: Change | ReadBack): item is Change => "change" in item

const updateOf = <N extends string, P>(scope: ReadScope<P>): Update<N, P> => {
	const changeOf =
		(op: D.ChangeOp) =>
		<H extends Heading>(r: Relation<N, H, Writable>, tuples: Tuples<N, P>): GuardedChange<N, H> => {
			const span = here()
			const t: { readonly refusals: ReadonlyArray<Refusal>; readonly tuples: Lowering<D.Tuples> } =
				"param" in tuples
					? {
							refusals: foreignOrigins([tuples], scope.allowed, span, `a change of ${r.name}`),
							tuples: { kind: "lowers", lower: () => ({ kind: "param", name: tuples.param }) }
						}
					: ((p) => ({
							refusals: p.refusals,
							tuples: thenLower(p.rule, (_, rule): D.Tuples => ({
								kind: "expr",
								body: { kind: "rules", arms: [rule] }
							}))
						}))(runRule(scope, tuples))
			const row = rowOfHeading(r.heading, (attribute) => ({ kind: "row", attribute }))
			const guarded = (
				guards: ReadonlyArray<Expr<Bool, TransactionClock>>,
				guardRefusals: ReadonlyArray<Refusal>
			): GuardedChange<N, H> => ({
				refusals: [...t.refusals, ...guards.flatMap((g) => g.refusals), ...guardRefusals],
				change: thenLower(t.tuples, (l, ts) =>
					l.spanned(
						{ op, relation: l.ref(r), tuples: ts, guards: guards.map((g) => g.expr(l)) },
						span
					)
				),
				where: (guard) => {
					const g = guard(row, joinsOf<N>())
					return guarded(
						[...guards, g],
						[
							...guardRefusals,
							...foreignFields(g, row, here(), `a guard of ${r.name}`),
							...foreignOrigins([g], scope.allowed, here(), `a guard of ${r.name}`)
						]
					)
				}
			})
			return guarded([], [])
		}
	return {
		insert: changeOf("insert"),
		put: changeOf("put"),
		update: changeOf("update"),
		delete: changeOf("delete"),
		readBack: (name, read) => ({ name, span: here(), readBack: read(readOf<N, P>(scope)) })
	}
}

const updateStart = <N extends string>(
	name: string,
	layer: ReadLayer<N>,
	mode: ProgramMode
): UpdateStart<N> => {
	const span = here()
	const program =
		<P extends ParamSpecs>(specs: P, params: Params<P>) =>
		(body: ProgramBody<N, P>, expected: ReadonlyArray<ExpectedOutcome>): Program<P> => {
			const items = body(updateOf<N, P>(params.scope), params.scope.terms)
			const changes = items.filter(isChange)
			const readBacks = items.filter((i): i is ReadBack => !isChange(i))
			const lowered = nonEmptyOf(
				changes.flatMap((c) => (c.change.kind === "lowers" ? [c.change.lower] : []))
			)
			const readsLowered = readBacks.flatMap((r) =>
				r.readBack.body.kind === "lowers"
					? [{ name: r.name, span: r.span, lower: r.readBack.body.lower }]
					: []
			)
			return {
				name,
				layer: layer.info,
				params: specs,
				decl: reads(
					"updateProgram",
					layer.info,
					name,
					span,
					[
						...items.flatMap((i) => (isChange(i) ? i.refusals : i.readBack.refusals)),
						...params.refusals,
						...refusedWhen(
							changes.length === 0,
							"GZ0101",
							span,
							`update program ${name} needs at least one change`
						),
						...expected.flatMap((e, i) =>
							refusedWhen(
								expected.some(
									(o, j) => j < i && (o.arm === e.arm || o.constraint === e.constraint)
								),
								"GZ0104",
								span,
								`update program ${name} names the arm ${JSON.stringify(e.arm)} or its constraint twice`
							)
						)
					],
					lowered.kind === "nonEmpty"
						? lowers((l) => {
								const [first, ...rest] = lowered.items
								return {
									kind: "updateProgram",
									node: l.spanned(
										{
											name,
											mode: mode.mode,
											params: params.lower(l),
											changes: [first(l), ...rest.map((c) => c(l))],
											reads: readsLowered.map((r) =>
												l.spanned({ name: r.name, body: r.lower(l) }, r.span)
											),
											expected: expected.map((e) => ({
												constraint: l.ref(e.constraint),
												arm: e.arm
											})),
											gates: []
										},
										span
									)
								}
							})
						: refusedLowering
				)
			}
		}
	const none: NoParams = {}
	return {
		params: (p) => ({ changes: program(p, paramsOf(p, span)) }),
		changes: program(none, noParams)
	}
}

/** `g.updateProgram("align", Qti, g.call)`: a write over `layer`. */
export const updateProgram = <N extends string>(
	name: string,
	layer: ReadLayer<N>,
	mode: ProgramMode
): UpdateStart<N> => updateStart(name, layer, mode)

// ---------------------------------------------------------------------------------------------------------------
// Principals and policies

/** A principal: the claims its callers bring and what it may call, belonging to the layer it names. */
export interface Principal extends Decl {
	readonly name: string
	readonly layer: SchemaInfo
}

/** A derived relation a principal may read beyond its policies' views: guarded or interactive. */
export interface Release {
	readonly relation: AnyRelation
	readonly kind: D.Release["kind"]
}
export const guarded = (relation: AnyRelation): Release => ({ relation, kind: "guarded" })
export const interactive = (relation: AnyRelation): Release => ({ relation, kind: "interactive" })

/** `g.principal("author", Qti, [Session], [itemsByStandard], [align], [], [])`. */
export const principal = (
	name: string,
	layer: ReadLayer<string>,
	claims: ReadonlyArray<Claims<Heading>>,
	readable: ReadonlyArray<AnyProgram | AnyRelation>,
	updates: ReadonlyArray<AnyProgram>,
	releases: ReadonlyArray<Release>,
	hiddenReads: ReadonlyArray<AnyRelation>
): Principal => {
	const span = here()
	return {
		name,
		layer: layer.info,
		decl: reads(
			"principal",
			layer.info,
			name,
			span,
			[],
			lowers((l) => ({
				kind: "principal",
				node: l.spanned(
					{
						name,
						claims: claims.map((c) => l.ref(c)),
						reads: readable.map((r) => l.ref(r)),
						updates: updates.map((u) => l.ref(u)),
						releases: releases.map((r) => ({ relation: l.ref(r.relation), kind: r.kind })),
						hiddenReads: hiddenReads.map((r) => l.ref(r))
					},
					span
				)
			}))
		)
	}
}

/** A policy's tuples: every tuple, or those meeting a predicate over the tuple, its joins and the claims. */
export type PolicyTuples<H extends Heading> =
	| { readonly kind: "all" }
	| {
			readonly kind: "where"
			readonly predicate: (row: Row<H>, joins: Joins<string>) => Expr<Bool, never>
	  }

export const allTuples: { readonly kind: "all" } = { kind: "all" }
export const tuplesWhere = <P>(
	predicate: P
): { readonly kind: "where"; readonly predicate: P } => ({
	kind: "where",
	predicate
})

/** A policy: one principal's rule for one operation on one relation, belonging to its principal's layer. */
export interface Policy extends Decl {
	readonly policy: true
}

const policyTuplesOf = <H extends Heading>(
	r: Relation<string, H, "insertOnly" | "mutable" | "derived">,
	tuples: PolicyTuples<H>
): { readonly refusals: ReadonlyArray<Refusal>; readonly lower: (l: Lower) => D.PolicyTuples } => {
	if (tuples.kind === "all") {
		return { refusals: [], lower: () => ({ kind: "all" }) }
	}
	const predicate = tuples.predicate(r.row, joinsOf())
	return {
		refusals: [
			...predicate.refusals,
			...foreignFields(predicate, r.row, here(), `a policy over ${r.name}`),
			...foreignOrigins([predicate], [], here(), `a policy over ${r.name}`)
		],
		lower: (l) => ({ kind: "where", predicate: predicate.expr(l) })
	}
}

const policyValue = (
	principal: Principal,
	r: AnyRelation,
	span: SourceSpan,
	refusals: ReadonlyArray<Refusal>,
	rule: Lowering<(l: Lower) => D.PolicyRule>
): Policy => ({
	policy: true,
	decl: reads(
		"policy",
		principal.layer,
		"",
		span,
		refusals,
		thenLower(rule, (l, ruleOf) => ({
			kind: "policy",
			node: l.spanned({ principal: l.ref(principal), relation: l.ref(r), rule: ruleOf(l) }, span)
		}))
	)
})

/** A policy's attributes: at least one field of its relation's row. */
export type AttributesOf<H extends Heading> = (
	row: Row<H>
) => readonly [Field<Ty, keyof H & string>, ...Array<Field<Ty, keyof H & string>>]

const attributeList = <H extends Heading>(
	r: Relation<string, H, "insertOnly" | "mutable" | "derived">,
	attributes: AttributesOf<H>,
	span: SourceSpan
): { readonly refusals: ReadonlyArray<Refusal>; readonly items: D.NonEmpty<string> } => {
	const [first, ...rest] = attributes(r.row)
	const all = [first, ...rest]
	return {
		items: [first.attribute, ...rest.map((f) => f.attribute)],
		refusals: [
			...all.flatMap((f) =>
				refusedWhen(
					!Object.values(r.row).includes(f),
					"GZ0103",
					span,
					`a policy over ${r.name} names ${f.attribute}, an attribute of another relation`
				)
			),
			...refusedWhen(
				new Set(all.map((f) => f.attribute)).size !== all.length,
				"GZ0104",
				span,
				"a policy names an attribute twice"
			)
		]
	}
}

/** `g.readPolicy(Author, Item, (i) => [i.id, i.title], g.allTuples)`. */
export const readPolicy = <H extends Heading>(
	principal: Principal,
	r: Relation<string, H, "insertOnly" | "mutable" | "derived">,
	attributes: AttributesOf<H>,
	using: PolicyTuples<H>
): Policy => {
	const span = here()
	const u = policyTuplesOf(r, using)
	const as = attributeList(r, attributes, span)
	return policyValue(principal, r, span, [...u.refusals, ...as.refusals], {
		kind: "lowers",
		lower: () => (l) => ({ kind: "read", attributes: as.items, using: u.lower(l) })
	})
}

export const insertPolicy = <H extends Heading>(
	principal: Principal,
	r: Relation<string, H, "insertOnly" | "mutable">,
	check: PolicyTuples<H>
): Policy => {
	const c = policyTuplesOf(r, check)
	return policyValue(principal, r, here(), c.refusals, {
		kind: "lowers",
		lower: () => (l) => ({ kind: "insert", check: c.lower(l) })
	})
}

export const updatePolicy = <H extends Heading>(
	principal: Principal,
	r: Relation<string, H, "mutable">,
	attributes: AttributesOf<H>,
	using: PolicyTuples<H>,
	check: PolicyTuples<H>
): Policy => {
	const span = here()
	const u = policyTuplesOf(r, using)
	const c = policyTuplesOf(r, check)
	const as = attributeList(r, attributes, span)
	return policyValue(principal, r, span, [...u.refusals, ...c.refusals, ...as.refusals], {
		kind: "lowers",
		lower: () => (l) => ({
			kind: "update",
			attributes: as.items,
			using: u.lower(l),
			check: c.lower(l)
		})
	})
}

export const deletePolicy = <H extends Heading>(
	principal: Principal,
	r: Relation<string, H, "mutable">,
	using: PolicyTuples<H>
): Policy => {
	const u = policyTuplesOf(r, using)
	return policyValue(principal, r, here(), u.refusals, {
		kind: "lowers",
		lower: () => (l) => ({ kind: "delete", using: u.lower(l) })
	})
}

// ---------------------------------------------------------------------------------------------------------------
// Logins, watches

export interface LoginRole extends Decl {
	readonly name: string
}

/** A login role: the principals it serves (at least one), its most connections, and its calls' deadline. */
export const loginRole = (
	name: string,
	layer: ReadLayer<string>,
	principals: readonly [Principal, ...Array<Principal>],
	connections: number,
	slaMillis: number
): LoginRole => {
	const span = here()
	const [first, ...rest] = principals
	return {
		name,
		decl: reads(
			"loginRole",
			layer.info,
			name,
			span,
			[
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
			lowers((l) => ({
				kind: "loginRole",
				node: l.spanned(
					{
						name,
						principals: [l.ref(first), ...rest.map((p) => l.ref(p))],
						connections,
						slaMillis
					},
					span
				)
			}))
		)
	}
}

export interface PsqlLogin extends Decl {
	readonly name: string
}

/**
 * A psql login: a login for a person at a psql prompt (or an MCP endpoint's SQL tool), reading as each of its
 * principals (at least one) reads, and opening at most `connections` sessions at once.
 */
export const psqlLogin = (
	name: string,
	layer: ReadLayer<string>,
	principals: readonly [Principal, ...Array<Principal>],
	connections: number
): PsqlLogin => {
	const span = here()
	const [first, ...rest] = principals
	return {
		name,
		decl: reads(
			"psqlLogin",
			layer.info,
			name,
			span,
			refusedWhen(
				!Number.isSafeInteger(connections) || connections < 1,
				"GZ0102",
				span,
				"a psql login holds at least one connection"
			),
			lowers((l) => ({
				kind: "psqlLogin",
				node: l.spanned(
					{ name, principals: [l.ref(first), ...rest.map((p) => l.ref(p))], connections },
					span
				)
			}))
		)
	}
}

export interface Watch extends Decl {
	readonly name: string
}

/** A watch: `query`, whose readers re-read it at most every `freshnessMillis` milliseconds, belonging to its layer. */
export const watch = (name: string, query: AnyQueryProgram, freshnessMillis: number): Watch => {
	const span = here()
	return {
		name,
		decl: reads(
			"watch",
			query.layer,
			name,
			span,
			refusedWhen(
				!Number.isSafeInteger(freshnessMillis) || freshnessMillis < 1,
				"GZ0230",
				span,
				`watch ${name}'s freshness is a positive count of milliseconds`
			),
			lowers((l) => ({
				kind: "watch",
				node: l.spanned({ name, query: l.ref(query), freshnessMillis }, span)
			}))
		)
	}
}

// ---------------------------------------------------------------------------------------------------------------
// Endpoints

export interface Endpoint extends Decl {
	readonly name: string
}

/** Whether an MCP endpoint's apps may call reads alone, or writes too. */
export interface Apps {
	readonly apps: "reads" | "readsAndWrites"
}
export const appsRead: Apps = { apps: "reads" }
export const appsReadAndWrite: Apps = { apps: "readsAndWrites" }

/** Who may call a tool: the model, the endpoint's app views, or both. */
export interface Visibility {
	readonly visibility: D.Visibility
}
export const forModel: Visibility = { visibility: "model" }
export const forApp: Visibility = { visibility: "app" }
export const forModelAndApp: Visibility = { visibility: "both" }

/** Whether an app view draws its host's border around itself. */
export interface Border {
	readonly border: "prefers" | "none"
}
export const prefersBorder: Border = { border: "prefers" }
export const borderless: Border = { border: "none" }

/** An MCP text resource: its name and its text. */
export interface TextResource {
	readonly text: { readonly kind: "text"; readonly name: string; readonly text: string }
}

/** `g.textResource("guide", "...")`. */
export const textResource = (name: string, text: string): TextResource => ({
	text: { kind: "text", name, text }
})

/** An MCP App view (SEP-1865): its name, its HTML document, its content security policy and its border. */
export interface AppResource {
	readonly app: Extract<D.McpResource, { readonly kind: "app" }>
}

/** `g.appResource("align", html, { connect: [], resource: [], frame: [], baseUri: [] }, g.prefersBorder)`. */
export const appResource = (
	name: string,
	html: string,
	csp: D.Csp,
	border: Border
): AppResource => ({
	app: { kind: "app", name, html, csp, border: border.border }
})

/** What a tool shows: nothing, an app view of a resource the tool names by its value, or no view but a visibility. */
export type View =
	| { readonly kind: "none" }
	| { readonly kind: "app"; readonly resource: AppResource; readonly visibility: Visibility }
	| { readonly kind: "viewless"; readonly visibility: Visibility }

export const noView: View = { kind: "none" }
export const appView = (resource: AppResource, visibility: Visibility): View => ({
	kind: "app",
	resource,
	visibility
})
export const viewless = (visibility: Visibility): View => ({ kind: "viewless", visibility })

/** A field a confirmation form asks, every one required. */
export interface ConfirmField {
	readonly field: D.ConfirmField
}

/** A yes or no. */
export const yesNoField = (name: string, title: string, description: string): ConfirmField => ({
	field: { kind: "boolean", name, title, description }
})

/** A text. */
export const textField = (name: string, title: string, description: string): ConfirmField => ({
	field: { kind: "text", name, title, description }
})

/** One of its options, each the value it answers and its title. */
export const choiceField = (
	name: string,
	title: string,
	description: string,
	options: D.NonEmpty<D.ConfirmOption>
): ConfirmField => ({ field: { kind: "choice", name, title, description, options } })

/** Whether a person confirms each call of a tool before it runs. */
export interface Unconfirmed {
	readonly confirm: { readonly kind: "none" }
}
export interface Elicited {
	readonly confirm: Extract<D.Confirm, { readonly kind: "elicit" }>
}

/** A tool whose calls run unconfirmed. */
export const unconfirmed: Unconfirmed = { confirm: { kind: "none" } }

/**
 * A write tool whose every call a person confirms first, over MCP's form elicitation: its message and its fields. A
 * query's tool takes none (tsc refuses it: `g.tool`'s confirmation of a query is `Unconfirmed`).
 */
export const elicit = (message: string, fields: ReadonlyArray<ConfirmField>): Elicited => ({
	confirm: { kind: "elicit", message, fields: fields.map((f) => f.field) }
})

/** An MCP tool: a program and the view it shows. */
export interface Tool {
	readonly program: AnyProgram
	readonly title: string
	readonly confirm: D.Confirm
	readonly view: View
}

/** `g.tool(align, "Align an item", g.elicit(...), g.noView)`: a query's calls are never confirmed. */
export const tool = <Pr extends AnyProgram>(
	program: Pr,
	title: string,
	confirm: Pr extends AnyQueryProgram ? Unconfirmed : Unconfirmed | Elicited,
	view: View
): Tool => ({
	program,
	title,
	confirm: confirm.confirm,
	view
})

/**
 * A read-only SQL tool of an MCP endpoint (`g.sqlTool(Reviewers, 40_000, auditRead)`), named by its psql login: an
 * agent's statements, run under that login (which holds only its principals' reads), its answer cut at `budget`
 * characters of rows, after `audit` (an update program of the endpoint's principal taking one relation of one
 * text attribute, the call's statements) committed them.
 */
export interface SqlTool {
	readonly login: PsqlLogin
	readonly budget: number
	readonly audit: AnyProgram
}

export const sqlTool = (login: PsqlLogin, budget: number, audit: AnyProgram): SqlTool => ({
	login,
	budget,
	audit
})

/** A resource's name. */
const resourceName = (r: D.McpResource): string => r.name

/**
 * `g.mcp("qti", Qti, "QTI items", "...", g.appsReadAndWrite, tools, sqlTools, texts)`: its resources are its text
 * resources and the app views its tools show (each once, by value), so no tool names a view the endpoint lacks. A door
 * names no login: each tool runs on every login whose principal serves its program, the caller's claims choosing one.
 */
export const mcp = (
	name: string,
	layer: ReadLayer<string>,
	title: string,
	description: string,
	apps: Apps,
	tools: readonly [Tool, ...Array<Tool>],
	sqlTools: ReadonlyArray<SqlTool>,
	texts: ReadonlyArray<TextResource>
): Endpoint => {
	const span = here()
	const views = tools.flatMap((t) => (t.view.kind === "app" ? [t.view.resource] : []))
	const distinctViews = views.filter((v, i) => views.indexOf(v) === i)
	const resources: ReadonlyArray<D.McpResource> = [
		...texts.map((t) => t.text),
		...distinctViews.map((v) => v.app)
	]
	const names = resources.map(resourceName)
	const nameRefusals = names.flatMap((n, i) =>
		refusedWhen(
			names.indexOf(n) < i,
			"GZ0104",
			span,
			`endpoint ${name} holds two resources named ${JSON.stringify(n)}`
		)
	)
	const budgetRefusals = sqlTools.flatMap((q) => [
		...refusedWhen(
			!Number.isSafeInteger(q.budget) || q.budget < 1,
			"GZ0102",
			span,
			`SQL tool ${q.login.name}'s budget is at least one character`
		),
		...refusedWhen(
			q.audit.decl.kind !== "updateProgram",
			"GZ0805",
			span,
			`SQL tool ${q.login.name} is audited by a query: an audit is an update program`
		)
	])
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
	const [first, ...rest] = tools
	return {
		name,
		decl: reads(
			"endpoint",
			layer.info,
			name,
			span,
			[...nameRefusals, ...budgetRefusals, ...confirmRefusals],
			lowers((l) => {
				const uiOf = (v: View): D.Tool["ui"] =>
					v.kind === "none"
						? { kind: "none" }
						: v.kind === "app"
							? { kind: "app", resource: v.resource.app.name, visibility: v.visibility.visibility }
							: { kind: "viewless", visibility: v.visibility.visibility }
				const toolOf = (t: Tool): D.Tool => ({
					program: l.ref(t.program),
					title: t.title,
					confirm: t.confirm,
					ui: uiOf(t.view)
				})
				return {
					kind: "endpoint",
					node: l.spanned(
						{
							kind: "mcp",
							name,
							title,
							description,
							apps: apps.apps,
							tools: [toolOf(first), ...rest.map(toolOf)],
							sqlTools: sqlTools.map((q) => ({
								login: l.ref(q.login),
								budget: q.budget,
								audit: l.ref(q.audit)
							})),
							resources
						},
						span
					)
				}
			})
		)
	}
}

/** An HTTP method. */
export interface Method<M extends D.Route["method"]> {
	readonly method: M
}
export const GET: Method<"GET"> = { method: "GET" }
export const POST: Method<"POST"> = { method: "POST" }

/** The types a path segment's text can state: a primitive but a search document, a refinement, an enumeration value. */
type Prim<K extends string> = readonly ["prim", K]

export type PathTy =
	| readonly ["prim", string]
	| readonly ["refinement", string, Ty]
	| readonly ["enum", string, "ordered" | "unordered"]

/** A scalar parameter of a route's program as a path segment, its text binding it. */
export interface PathParam<K extends string, T extends Ty> {
	readonly pathParam: K
	readonly ty: T
}

/** A segment of a path: its literal text, or a parameter of the route's program. */
export type Segment = string | PathParam<string, Ty>

/** A program's scalar parameters of a path type, as path segments: what a route's path binds. */
export type PathParams<P extends ParamSpecs> = {
	readonly [K in keyof P & string as PathKey<K, P[K]>]: P[K] extends FieldType<infer T>
		? PathParam<K, T>
		: never
}

/** `K` where its spec is a field type of a path type, none otherwise. */
type PathKey<K extends string, Spec> =
	Spec extends FieldType<infer T>
		? T extends Prim<"search">
			? never
			: T extends PathTy
				? K
				: never
		: never

type Bound<S> =
	S extends ReadonlyArray<infer X> ? (X extends PathParam<infer K, Ty> ? K : never) : never

type TwiceIn<S> = S extends readonly [infer X, ...infer Rest]
	? X extends PathParam<infer K, Ty>
		? K extends Bound<Rest>
			? K | TwiceIn<Rest>
			: TwiceIn<Rest>
		: TwiceIn<Rest>
	: never

/** A program's parameters, every one of which a GET's path binds. */
type Unbound<M, P extends ParamSpecs, S> = M extends "GET"
	? Exclude<keyof P & string, Bound<S>>
	: never

/**
 * What a path must also be: nothing more where it binds each parameter at most once and, for a GET, every parameter of
 * its program (a GET has no body); otherwise a member naming what it misses, which no path has, so tsc refuses it.
 */
export type PathCheck<M, P extends ParamSpecs, S> = [TwiceIn<S> | Unbound<M, P, S>] extends [never]
	? unknown
	: { readonly "a GET binds every parameter once": TwiceIn<S> | Unbound<M, P, S> }

/** An HTTP route: its method, its path, and the program it calls. */
export interface Route {
	readonly method: D.Route["method"]
	readonly path: D.NonEmpty<D.PathSegment>
	readonly program: AnyProgram
	readonly refusals: ReadonlyArray<Refusal>
}

const segmentOf = (s: Segment): D.PathSegment =>
	typeof s === "string" ? { kind: "literal", text: s } : { kind: "param", name: s.pathParam }

/**
 * `g.route(g.GET, orderById, (p) => ["orders", p.order])`: a path of literal texts (none empty, none holding `/`) and
 * parameters of the program, its scalar parameters of a path type as handles.
 */
export const route = <
	M extends D.Route["method"],
	P extends ParamSpecs,
	const S extends readonly [Segment, ...Array<Segment>]
>(
	method: Method<M>,
	program: Program<P>,
	path: (params: PathParams<P>) => S & PathCheck<M, P, S>
): Route => {
	const span = here()
	const handles = Object.entries(program.params).flatMap(([name, spec]) =>
		"ty" in spec ? [[name, { pathParam: name, ty: spec.ty }] as const] : []
	)
	const handleValues: ReadonlyArray<unknown> = handles.map(([, h]) => h)
	const [first, ...rest] = path(recordAs(Object.fromEntries(handles)))
	const segments = [first, ...rest]
	const bound = segments.flatMap((s) => (typeof s === "string" ? [] : [s.pathParam]))
	const names = Object.keys(program.params)
	return {
		method: method.method,
		path: [segmentOf(first), ...rest.map(segmentOf)],
		program,
		refusals: [
			...segments.flatMap((s) =>
				typeof s === "string"
					? refusedWhen(
							s === "" || s.includes("/"),
							"GZ0102",
							span,
							`a path's literal segment ${JSON.stringify(s)} is empty or holds a /`
						)
					: refusedWhen(
							!handleValues.includes(s),
							"GZ0103",
							span,
							`path parameter ${s.pathParam} is no parameter of the route's program`
						)
			),
			...bound.flatMap((b, i) =>
				refusedWhen(bound.indexOf(b) < i, "GZ0104", span, `a path binds parameter ${b} twice`)
			),
			...(method.method === "GET"
				? names.flatMap((n) =>
						refusedWhen(
							!bound.includes(n),
							"GZ0103",
							span,
							`a GET's path leaves parameter ${n} of its program unbound`
						)
					)
				: [])
		]
	}
}

/** `g.http("api", Shop, Web, Buyer, [g.route(g.GET, myOrders, () => ["orders"])])`. */
export const http = (
	name: string,
	layer: ReadLayer<string>,
	loginRole: LoginRole,
	principal: Principal,
	routes: readonly [Route, ...Array<Route>]
): Endpoint => {
	const span = here()
	const [first, ...rest] = routes
	return {
		name,
		decl: reads(
			"endpoint",
			layer.info,
			name,
			span,
			routes.flatMap((r) => r.refusals),
			lowers((l) => {
				const routeOf = (r: Route): D.Route => ({
					method: r.method,
					path: r.path,
					program: l.ref(r.program)
				})
				return {
					kind: "endpoint",
					node: l.spanned(
						{
							kind: "http",
							name,
							loginRole: l.ref(loginRole),
							principal: l.ref(principal),
							routes: [routeOf(first), ...rest.map(routeOf)]
						},
						span
					)
				}
			})
		)
	}
}

export type { Finish, Read, Rules }
