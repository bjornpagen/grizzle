/**
 * Programs and access: what names the layer it reads as its argument, and belongs to it (value.ts Locus
 * `reads`). Queries (`g.query("recordedForm", Published)`), update programs, principals and their policies, login roles,
 * psql logins, watches and endpoints. Every option is a value (`g.call`, `g.GET`, `g.guarded`), never a string.
 */

import { utf8Text } from "@bjornpagen/grizzle-text/decode"
import { allReadingAs, recordAs } from "#schema/claim.ts"
import type * as D from "#schema/desc.ts"
import {
	type Finish,
	type GuardBody,
	type Nested,
	noParams,
	type ParamSpec,
	type Params,
	type ParamsOf,
	type ReadScope,
	paramsOf,
	type AnyServed,
	type RuleArms,
	binders,
	type OverBody,
	type OverRead,
	overRead,
	type Served,
	type ServedRows,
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
	runGuard,
	runRule,
	servedGiven
} from "#schema/query.ts"
import {
	type CompiledGuard,
	type HeadShape,
	type Joins,
	joinsOf,
	type Projected,
	type ProjectedHeading,
	projectionHeading,
	type Source
} from "#schema/rule.ts"
import type {
	AnyRelation,
	Claims,
	Constraint,
	RelationsOf,
	Refinement,
	Relation,
	TagTy,
	Target
} from "#schema/schema.ts"
import { shapes } from "#schema/shape.ts"
import type { SourceSpan } from "#schema/span.ts"
import {
	appendAll,
	attributesOf,
	type BaseField,
	type Bool,
	type Decl,
	type DeclInfo,
	declInfo,
	type DeclKindOf,
	type Expr,
	type Field,
	type FieldType,
	hasLiteral,
	type Heading,
	headingOf,
	type HeadingOf,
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
	addedOrigin,
	foreignOrigins,
	foreignFields,
	givenKind,
	givenTerm,
	isTerm,
	type Row,
	rowOfHeading,
	type SchemaInfo,
	sourceOfRows,
	thenLower,
	type TransactionClock,
	type Ty,
	type Valued,
	type WriteKind
} from "#schema/value.ts"
import { canonical, compareCodePoints } from "#schema/wire.ts"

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
const emptyParams = {}
export type NoParams = typeof emptyParams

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

/** Whether a caller's value is a relation parameter's rows (a program's own, bound through), not a term. */
const isRows = (v: unknown): v is RelationParam<Heading> =>
	typeof v === "object" &&
	v !== null &&
	typeof Reflect.get(v, "source") === "function" &&
	!isTerm(v)

/** A column's tag as text: two headings agree where each names the same attributes at the same tags. */
const tagsText = (h: Heading): string =>
	JSON.stringify(
		Object.entries(h)
			.map(([a, t]) => [a, t.ty] as const)
			.toSorted(([a], [b]) => compareCodePoints(a, b))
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

/** Each of a union's members, intersected: the parameters of every served query a reader declares as its own. */
type Intersected<U> = (U extends unknown ? (u: U) => void : never) extends (i: infer I) => void
	? I
	: never

/** The parameters of a reader over served queries: each served query's, and its own. */
export type OverParams<Ss extends ReadonlyArray<AnyServed>, Own extends ParamSpecs> = Intersected<
	Ss[number]["params"]
> &
	Own

/**
 * A reader's first rule over served queries: given the rule with its joins, its own parameters and each served query's
 * rows (bound at the reader's parameters of the same names), its projection.
 */
export interface QueryOver<N extends string, P extends ParamSpecs, Own extends ParamSpecs, Rows> {
	/** Its first rule; every further arm of its union reads the same served rows (`.rule` of the result). */
	readonly rule: <Tags extends object>(
		body: OverBody<N, Own, Rows, Tags>
	) => RuleArms<N, P, Tags, QueryProgram<P> & Bindable<P, Tags>, OverBody<N, Own, Rows, Tags>>
}

/**
 * A query bound with every one of its parameters to its reader's parameter of the same name, refused GZ0103: that is
 * `.over`'s binding, the one way to write it; a partial or renamed binding is `.bind`'s.
 */
const identityRefusals = (
	name: string,
	specs: ParamSpecs,
	given: object,
	at: SourceSpan
): ReadonlyArray<Refusal> => {
	const names = Object.keys(specs)
	const identity =
		names.length > 0 &&
		names.every((n) => {
			const v: unknown = Reflect.get(given, n)
			return typeof v === "object" && v !== null && Reflect.get(v, "param") === n
		})
	return refusedWhen(
		identity,
		"GZ0103",
		at,
		`query ${name} is bound at its reader's parameters of the same names: read it with .over([${name}], own)`
	)
}

/** A reader's parameters over served queries, its own as its body reads them, and each served query's rows. */
interface OverOf<P, Own extends ParamSpecs, Rows> {
	readonly specs: P
	readonly params: Params<P>
	readonly own: ParamsOf<Own>
	readonly rows: Rows
}

/** A lowering of a parameter's type alone: its references by name, nothing else a type reads. */
const typeLower = (expanding: ReadonlySet<object>): Lower => ({
	ref: (decl) =>
		expanding.has(decl.decl) || decl.decl.lowering.kind === "refused"
			? `${decl.decl.kind} ${decl.decl.name}`
			: `${decl.decl.kind} ${decl.decl.name} ${JSON.stringify(
					decl.decl.lowering.lower(typeLower(new Set([...expanding, decl.decl])))
				)}`,
	foreign: () => ({ root: "", layer: "" }),
	recipients: () => [{ installation: "", principal: "" }],
	spanned: (node) => node,
	rows: (name) => ({ kind: "param", name }),
	fresh: (base) => base
})

/**
 * A parameter's declaration as its description writes it (its type, a relation parameter's heading): two of one key
 * are one parameter's, wherever two declare one name (a reader over served queries, transitions composed).
 */
const specKey = (spec: ParamSpec): string =>
	"relationParam" in spec
		? JSON.stringify(
				Object.entries(spec.relationParam)
					.map(([a, t]) => [a, t.type(typeLower(new Set()))] as const)
					.toSorted(([a], [b]) => compareCodePoints(a, b))
			)
		: JSON.stringify(spec.type(typeLower(new Set())))

/**
 * The one binding of served queries at their reader's parameters (a query's `.over`, a transition's): the reader's
 * parameters each served query's and its own (a name several declare at one type one parameter, at two refused GZ0103 at
 * `at`, naming both, each declaration's refusals kept), and each
 * served query bound at the reader's parameters of the same names.
 */
const overOf = <
	Ss extends ReadonlyArray<AnyServed>,
	Ts extends ReadonlyArray<object>,
	Own extends ParamSpecs
>(
	served: Ss,
	own: Own,
	span: SourceSpan,
	at: SourceSpan,
	site: string
): OverOf<OverParams<Ss, Own>, Own, ServedRows<Ts>> => {
	const given = servedGiven<Ts>(served, at, site)
	/** the reader's own parameters as its JavaScript caller gave them: a record, or none, refused GZ0102 at the read */
	const ownGiven: unknown = own
	const owned: ParamSpecs = typeof ownGiven === "object" && ownGiven !== null ? own : {}
	const unowned = refusedWhen(
		owned !== ownGiven,
		"GZ0102",
		at,
		`${site}'s own parameters are ${givenKind(ownGiven)}, no record: write .over([q], {}) or .over([q], { n: g.int8 })`
	)
	const declared = [
		...given.queries.map((q): readonly [string, ParamSpecs] => [`query ${q.name}`, q.params]),
		["the reader", owned] as const
	]
	const names = declared.flatMap(([who, ps]) =>
		Object.entries(ps).map(([n, spec]) => [n, who, specKey(spec)] as const)
	)
	/** A name two declare at one type is one parameter, bound once; at two types it is refused, naming both. */
	const twice = names.flatMap(([n, who, key], i) => {
		const first = names.findIndex(([m]) => m === n)
		const [, before, firstKey] = names[first] ?? [n, who, key]
		return first < i && key !== firstKey
			? [
					{
						code: "GZ0103",
						span: at,
						message: `${site}'s parameter ${n} is ${before}'s and ${who}'s at two types: declare it at one`
					}
				]
			: []
	})
	const specs = recordAs<OverParams<Ss, Own>>(
		Object.fromEntries([
			...given.queries.flatMap((q) => Object.entries(q.params)),
			...Object.entries(owned)
		])
	)
	const made = paramsOf(specs, span)
	/** every declaration's refusals, the coalesced ones' too (the merged record keeps one spec of each name) */
	const coalesced = declared.flatMap(([, ps]) =>
		Object.entries(ps).flatMap(([n, spec]) => (Reflect.get(specs, n) === spec ? [] : spec.refusals))
	)
	const terms: Readonly<Record<string, unknown>> = made.scope.terms
	const rows = given.rows(terms)
	return {
		specs,
		params: {
			...made,
			refusals: [...made.refusals, ...coalesced, ...twice, ...given.refusals, ...unowned]
		},
		own: recordAs<ParamsOf<Own>>(made.scope.terms),
		rows
	}
}

/** A query's start past its gates: its parameters, then its rules; or its rules, with no parameters. */
export interface QueryGated<N extends string> extends QueryBody<N, NoParams> {
	readonly params: <const P extends ParamSpecs>(params: P) => QueryBody<N, P>
	/**
	 * `g.query("catInputs", Delivery).over([source.sittings], { extra: g.int8 }).rule((r, p, [sittings]) => ...)`: a
	 * read over served queries, generic over them as a factory is: its parameters are each served query's and its own
	 * (a name several declare at one type one parameter, at two refused GZ0103 naming both), and every arm of its union
	 * reads its own parameters and each served query's rows bound at the reader's parameters of the same names, so no
	 * caller spreads, binds or names a served query's parameters.
	 */
	readonly over: <
		const Ss extends readonly [AnyServed, ...Array<AnyServed>],
		const Ts extends readonly [object, ...Array<object>],
		const Own extends ParamSpecs
	>(
		served: Ss & { readonly [I in keyof Ts]: Served<ParamSpecs, Ts[I]> },
		own: Own
	) => QueryOver<N, OverParams<Ss, Own>, Own, ServedRows<Ts>>
}

/**
 * A program's gate: a condition over the caller's claims, literals and the transaction's clock alone (no row, no
 * parameter: an `Expr<Bool, TransactionClock>` binds no other variable, so tsc refuses a term reading one), which the
 * call meets before its statements run; a call failing any gate is refused NotPermitted (GZ004), never answered with
 * fewer rows. A principal serving a gated program holds every claims declaration its gates read (else GZ0713).
 */
export type Gate = Expr<Bool, TransactionClock>

/**
 * A query's start past its declared scans: its gates (`.gated(holdsAdmin, ...)`, each a call must meet), then its
 * parameters and rules; or those, gated by none.
 */
export interface QueryScanned<N extends string> extends QueryGated<N> {
	readonly gated: (first: Gate, ...rest: ReadonlyArray<Gate>) => QueryGated<N>
}

/**
 * A query's start: the relations it reads whole (`scans`), then its parameters and rules; or those, scanning
 * none. A read binding no column of a relation (no key, no index prefix) reads every row; a query does so only of a
 * relation it declares here, which states that cost (Next refuses any other as GZ0307).
 */
export interface QueryStart<N extends string> extends QueryScanned<N> {
	readonly scans: (first: AnyRelation, ...rest: ReadonlyArray<AnyRelation>) => QueryScanned<N>
}

const queryStart = <N extends string>(
	name: string,
	layer: ReadLayer<N>,
	cardinality: D.Query["cardinality"]
): QueryStart<N> => {
	const span = here()
	const scanned = (scans: ReadonlyArray<AnyRelation>): QueryScanned<N> => ({
		...queryScanned(name, layer, cardinality, span, scans, []),
		gated: (first, ...rest) => queryScanned(name, layer, cardinality, span, scans, [first, ...rest])
	})
	return { ...scanned([]), scans: (first, ...rest) => scanned([first, ...rest]) }
}

const queryScanned = <N extends string>(
	name: string,
	layer: ReadLayer<N>,
	cardinality: D.Query["cardinality"],
	span: SourceSpan,
	scans: ReadonlyArray<AnyRelation>,
	gates: ReadonlyArray<Gate>
): QueryGated<N> => {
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
					[...params.refusals, ...e.refusals, ...gates.flatMap((g) => g.refusals)],
					thenLower(e.body, (l, body) => ({
						kind: "query",
						node: l.spanned(
							{
								name,
								cardinality,
								params: params.lower(l),
								body,
								gates: gates.map((g) => g.expr(l)),
								scans: scans.map((r) => l.ref(r)),
								premise: { kind: "none" }
							},
							span
						)
					}))
				),
				bind: (given) => {
					const at = here()
					const bound = boundAt(given, at)
					return {
						...bound,
						refusals: [...bound.refusals, ...identityRefusals(name, specs, given, at)]
					}
				}
			}
			/** The query bound at `given`, as `.bind` reads it and `.over` binds it at its reader's parameters. */
			const boundAt = (
				given: Readonly<Record<string, unknown>>,
				at: SourceSpan
			): Source<never, ProjectedHeading<Tags>, never> => {
				const entries: ReadonlyArray<readonly [string, unknown]> = Object.entries(given)
				const scalars = entries.flatMap(([p, v]) => (isTerm(v) ? [[p, v] as const] : []))
				const rows = entries.flatMap(([p, v]) => (isRows(v) ? [[p, v] as const] : []))
				/** A JavaScript caller's value that is neither (a host literal, a cell): refused where it is bound. */
				const strays = entries.flatMap(([p, v]) =>
					isTerm(v) || isRows(v)
						? []
						: givenTerm(v, at, `parameter ${p} of the bound query ${name}`).refusals
				)
				const terms = scalars.map(([, t]) => t)
				const heading = projectionHeading(first)
				return {
					relations: [],
					heading,
					reads: allReadingAs(terms),
					origins: [...terms.flatMap((t) => t.origins), ...rows.flatMap(([, r]) => r.origins)],
					refusals: [
						...strays,
						...terms.flatMap((t) => t.refusals),
						...Object.entries(specs).flatMap(([p, spec]) => {
							const v: unknown = given[p]
							return v === undefined
								? [
										{
											code: "GZ0103",
											span: at,
											message: `the bound query ${name} lacks its parameter ${p}`
										}
									]
								: isTerm(v) || isRows(v)
									? bindRefusals(name, p, spec, v, at)
									: []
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
						rows: rows.flatMap(([p, r]) => wholeRows(p, r.source(l), r.heading))
					})
				}
			}
			binders.set(program.decl, boundAt)
			return program
		}
	const start = <P extends ParamSpecs>(specs: P, params: Params<P>): QueryBody<N, P> => ({
		rule: (body) => {
			const first = runRule(params.scope, body)
			return rulesOf(
				params.scope,
				`query ${name}`,
				first,
				finishing(specs, params, first),
				(b: typeof body) => runRule(params.scope, b)
			)
		},
		recursiveRule: (arms) =>
			recursiveOf(params.scope, arms, (first) => finishing(specs, params, first))
	})
	const none: NoParams = {}
	const over: QueryGated<N>["over"] = <
		const Ss extends readonly [AnyServed, ...Array<AnyServed>],
		const Ts extends readonly [object, ...Array<object>],
		const Own extends ParamSpecs
	>(
		served: Ss,
		own: Own
	): QueryOver<N, OverParams<Ss, Own>, Own, ServedRows<Ts>> => {
		const o = overOf<Ss, Ts, Own>(served, own, span, here(), `query ${name}`)
		return {
			rule: (body) => {
				const run = (b: typeof body) => runRule(o.params.scope, (r) => b(r, o.own, o.rows))
				const first = run(body)
				return rulesOf(
					o.params.scope,
					`query ${name}`,
					first,
					finishing(o.specs, o.params, first),
					run
				)
			}
		}
	}
	return {
		params: (p) => start(p, paramsOf(p, span)),
		over,
		...start(none, noParams)
	}
}

/** `g.query("itemsByStandard", Qti)`: a read of many tuples over `layer`. */
export const query = <N extends string>(name: string, layer: ReadLayer<N>): QueryStart<N> =>
	queryStart(name, layer, "many")

/** A read of at least one tuple, proved where it is compiled (desc.ts Cardinality), else refused. */
export const queryNonEmpty = <N extends string>(name: string, layer: ReadLayer<N>): QueryStart<N> =>
	queryStart(name, layer, "nonEmpty")

/** A read of exactly one tuple, proved where it is compiled (desc.ts Cardinality), else refused. */
export const queryOne = <N extends string>(name: string, layer: ReadLayer<N>): QueryStart<N> =>
	queryStart(name, layer, "one")

/**
 * What each stage of a snapshot body's read holds: its cardinality (every tuple, or exactly one) and the relations it
 * declares it reads whole (`q.scans(R)`, as a query declares them).
 */
export interface BodyCardinality {
	readonly bodyCardinality: D.SnapshotBody["cardinality"]
	readonly bodyScans: ReadonlyArray<AnyRelation>
}

/** A body of a snapshot: its read, holding its cardinality. */
export type SnapshotBody<Tags extends object> = RelExpr<Tags> & BodyCardinality

/** A read of a body: its first rule, or a recursive rule, each stage holding the body's cardinality. */
export interface BodyRead<N extends string, P> {
	readonly rule: <Tags extends object>(
		body: RuleBody<N, P, Tags>
	) => Rules<N, P, Tags, BodyCardinality>
	/** The body over served queries, bound at the snapshot's parameters of the same names. */
	readonly over: OverRead<N, P, BodyCardinality>
	readonly recursiveRule: <Tags extends object>(
		arms: RecursiveArms<N, P, Tags>
	) => Nested<N, P, Tags, BodyCardinality>
}

/**
 * What a snapshot's bodies are read with: `q.rule(...)` a body of many tuples, `q.one.rule(...)` one of exactly one,
 * `q.scans(R).rule(...)` a body declaring the relations it reads whole (each a read of every row it states it pays).
 */
export interface SnapshotReads<N extends string, P> extends BodyRead<N, P> {
	readonly one: BodyRead<N, P>
	readonly scans: (first: AnyRelation, ...rest: ReadonlyArray<AnyRelation>) => SnapshotReads<N, P>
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

/** A read of a body in `scope`, each stage holding `cardinality` and the body's declared `scans`. */
const bodyRead = <N extends string, P>(
	scope: ReadScope<P>,
	cardinality: D.SnapshotBody["cardinality"],
	scans: ReadonlyArray<AnyRelation>
): BodyRead<N, P> => {
	const held: BodyCardinality = { bodyCardinality: cardinality, bodyScans: scans }
	return {
		rule: (body) =>
			rulesOf(
				scope,
				"a snapshot's body",
				runRule(scope, body),
				() => held,
				(b: typeof body) => runRule(scope, b)
			),
		over: overRead<N, P, BodyCardinality>(scope, "a snapshot's body", () => held),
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
			const readsOf = (scans: ReadonlyArray<AnyRelation>): SnapshotReads<N, P> => ({
				...bodyRead<N, P>(params.scope, "many", scans),
				one: bodyRead<N, P>(params.scope, "one", scans),
				scans: (first, ...rest) => readsOf([first, ...rest])
			})
			const made = make(readsOf([]), params.scope.terms)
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
								thenLower(e.body, (l, read): D.SnapshotBody => ({
									name: body,
									cardinality: e.bodyCardinality,
									body: read,
									scans: e.bodyScans.map((r) => l.ref(r))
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

/** How an update program is called: once per call, or its relation parameters loaded by COPY then applied in one call. */
export interface ProgramMode {
	readonly mode: D.UpdateProgram["mode"]
}
export const call: ProgramMode = { mode: "call" }
export const load: ProgramMode = { mode: "load" }

type GuardedLowering<T> = Lowering<(outerGuards: ReadonlyArray<CompiledGuard>) => T>

/**
 * Combines selection conjuncts from distinct guard/rule groups: keeps every conjunct within each group (so duplicate
 * conjuncts written inside one guard or one rule are still refused by canonical), and omits a later group's conjunct
 * when an earlier group already stated that exact expression.
 */
const mergeSelections = (groups: ReadonlyArray<ReadonlyArray<D.Expr>>): ReadonlyArray<D.Expr> => {
	const seen = new Set<string>()
	const out: Array<D.Expr> = []
	for (const group of groups) {
		const added: Array<string> = []
		for (const expr of group) {
			const w = canonical(shapes.expr, expr, "$")
			const key = w.kind === "text" ? w.text : ""
			if (key.length > 0 && seen.has(key)) {
				continue
			}
			out.push(expr)
			if (key.length > 0) {
				added.push(key)
			}
		}
		for (const k of added) {
			seen.add(k)
		}
	}
	return out
}

/** Lowers every active transition guard in order, assigning consecutive atom indices starting from 0. */
const lowerGuards = (
	guards: ReadonlyArray<CompiledGuard>,
	l: Lower
): {
	readonly atoms: ReadonlyArray<D.Atom>
	readonly selectionGroups: ReadonlyArray<ReadonlyArray<D.Expr>>
	readonly atomCount: number
} => {
	const atoms: Array<D.Atom> = []
	const selectionGroups: Array<ReadonlyArray<D.Expr>> = []
	let offset = 0
	for (const g of guards) {
		if (g.lowering.kind !== "lowers") {
			continue
		}
		const part = g.lowering.lower(l)(offset)
		appendAll(atoms, part.atoms)
		selectionGroups.push(part.selection)
		offset += g.atomCount
	}
	return { atoms, selectionGroups, atomCount: offset }
}

/** A change of an update program: its refusals, and its lowering where it holds none. */
export interface Change {
	readonly change: GuardedLowering<D.Change>
	readonly refusals: ReadonlyArray<Refusal>
	/** The refusals it holds once a guard is conjoined onto it (`unstopped`): none while no guard is. */
	readonly underGuard: ReadonlyArray<Refusal>
}

/**
 * The one judgment of what a guard can stop, `u.guard`'s and `t.guard`'s: a guard is conjoined onto a change's rule,
 * so it stops the change by leaving the rule no tuple. A rule whose head holds no term and only counts and sums is one
 * group that yields its tuple even over no tuple (zeros), which the guard cannot stop: refused GZ0101 at the change. A
 * head holding a term groups by it (no tuple, no group), and one holding a mean, a min or a max has no value, so no
 * tuple, over none: both are stopped.
 */
const unstopped = (
	head: HeadShape,
	op: D.ChangeOp,
	relation: string,
	span: SourceSpan
): ReadonlyArray<Refusal> => {
	const values = Object.values(head)
	return refusedWhen(
		values.length > 0 && values.every((v) => "head" in v && v.overNone === "valued"),
		"GZ0101",
		span,
		`a guarded ${op} of ${relation} needs at least one grouping term: its rule projects only counts and sums, one tuple even over no tuple, which no guard stops; project a term beside them, or read them through a relation parameter bound to a query (t.bind)`
	)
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
export type Tuples<N extends string, P, H extends Heading> =
	| RelationParam<Heading>
	| RuleBody<N, P, object>
	| LiteralTuples<H>

/** A literal tuple of a relation of heading H: a value of each attribute its caller writes, a term or a host literal. */
export type LiteralTuple<H extends Heading> = {
	readonly [K in keyof CallerHeading<H>]:
		| Valued<CallerHeading<H>[K]["ty"]>
		| HostLiteral<CallerHeading<H>[K]>
}

type HostLiteral<F> = F extends { readonly of: (value: infer V) => unknown } ? V : never

/** A tag unwrapped past one refinement layer to its base tag (non-recursive so wide `Ty` stays finite). */
type Unrefined<T extends Ty> = T extends readonly ["refinement", string, infer B extends Ty] ? B : T

/**
 * The runtime wire value of a non-sum attribute `F` whose unwrapped tag is `T` (matching generated `.schema.g.d.ts`
 * and `packages/run`): `int2`, `int4`, `float4`, `float8` and `date` (epoch days) are `number`; `timestamp` (epoch
 * microseconds) is `bigint`; `bytea` is `Uint8Array`; every other wire type (`bool`, `int8`, `natural`, `numeric`
 * `Decimal`, `integral` `bigint`, `sha256` `Sha256`, `text`/pattern, `uuid`, `inet`, `cidr`, `money`, enumerations)
 * matches `HostLiteral<F>`.
 */
type WireValue<T extends Ty, F> =
	T extends Prim<"int2" | "int4" | "float4" | "float8" | "date">
		? number
		: T extends Prim<"timestamp">
			? bigint
			: T extends Prim<"bytea">
				? Uint8Array
				: HostLiteral<F>

/** A host wire value of an attribute of type F: a sum's tagged union (SumValueOf), or any other type's wire value. */
type HostValue<F> =
	F extends SumOf<infer A>
		? ArmsValue<A>
		: F extends FieldType<infer T>
			? WireValue<Unrefined<Unrefined<T>>, F>
			: never

/** A sum by its arms (its tag and arms alone: a sum's methods are generic, so it is matched by these members). */
type SumOf<A> = { readonly ty: readonly ["sum", string, TagTy]; readonly arms: A }

/** One of `A`'s arms as the host holds it: its tag under `tag`, each of its attributes' host values under its name. */
type ArmsValue<A> = {
	readonly [K in keyof A & string]: { readonly tag: K } & {
		readonly [F in keyof A[K]]: HostValue<A[K][F]>
	}
}[keyof A & string]

/**
 * `g.SumValueOf<typeof QtiValue>`: a value of a sum as the host holds it (v1's VariantValueOf), a tagged union: one arm's
 * tag under `tag`, and that arm's attributes' host values (`{ tag: "pair", least: "A", greatest: "B" }`).
 */
export type SumValueOf<S> = S extends SumOf<infer A> ? ArmsValue<A> : never

/**
 * `g.CallerRow<typeof Product>`: one row its caller writes to a relation, as the host holds it on the wire (matching
 * generated `.schema.g.d.ts` and `packages/run`): the host wire value of each attribute the caller writes (every
 * attribute but those the database writes).
 */
export type CallerRow<R> =
	R extends Relation<string, infer H, Writable>
		? { readonly [K in keyof CallerHeading<H>]: HostValue<CallerHeading<H>[K]> }
		: never

/** `g.CallerRows<typeof Qti>`: each relation a layer (and its bases) holds that its caller writes, by name, its CallerRow. */
export type CallerRows<L> = {
	readonly [
		Q in RelationsOf<L> as Q extends Relation<string, Heading, Writable> ? Q["name"] : never
	]: CallerRow<Q>
}

/** A change's literal tuples (`g.tuples(R, [...])`): at least one, written as the description's `values` or as guarded rules. */
export interface LiteralTuples<H extends Heading> {
	readonly literalTuples: H
	readonly refusals: ReadonlyArray<Refusal>
	readonly body: Lowering<D.RelationExpr>
	readonly guarded: GuardedLowering<D.RelationExpr>
}

/**
 * `u.insert(Grade, g.tuples(Grade, [{ level: "a", points: 4n }, { level: "b", points: 3n }]))`: tuples a program
 * states itself, each a value of every attribute its relation's caller writes (a term or the attribute type's host
 * literal), at least one (none, as a JavaScript caller may give, is refused GZ0102); a relation parameter is the
 * caller's tuples, a rule's the database's.
 */
export const tuples = <H extends Heading>(
	relation: Target<string, H, Writable>,
	rows: readonly [LiteralTuple<H>, ...ReadonlyArray<LiteralTuple<H>>]
): LiteralTuples<H> => {
	const span = here()
	const written = Object.entries(relation.heading)
		.filter(([, spec]) => !isBaseField(spec))
		.toSorted(([a], [b]) => compareCodePoints(a, b))
	const heading = Object.fromEntries(written)
	const pairs = rows.map((row) =>
		written.map(([a, spec]): readonly [string, Valued<Ty>] => {
			const v: unknown = Reflect.get(row, a)
			return [a, isValued(v) ? v : literalOf(spec, v, span, a)]
		})
	)
	const h = headingOf(heading, span, `the tuples of ${relation.name}`)
	const rowList = nonEmptyOf(pairs)
	const refusals = [
		...h.refusals,
		...refusedWhen(
			rowList.kind === "empty",
			"GZ0102",
			span,
			`the tuples of ${relation.name} need at least one tuple: g.tuples was given none`
		),
		...pairs.flatMap((row) => row.flatMap(([, c]) => c.refusals))
	]
	return {
		literalTuples: relation.heading,
		refusals,
		body:
			h.entries.kind === "nonEmpty"
				? ((entries: HeadingOf) => ({
						kind: "lowers" as const,
						lower: (l: Lower): D.RelationExpr =>
							l.spanned(
								{
									kind: "values",
									heading: attributesOf(entries, l),
									tuples: pairs.map((row) => row.map(([, c]) => c.value(l)))
								},
								span
							)
					}))(h.entries.items)
				: { kind: "refused" },
		guarded:
			h.entries.kind === "nonEmpty" && rowList.kind === "nonEmpty"
				? ((items) => ({
						kind: "lowers" as const,
						lower:
							(l: Lower) =>
							(guards: ReadonlyArray<CompiledGuard>): D.RelationExpr => {
								const armOf = (row: ReadonlyArray<readonly [string, Valued<Ty>]>): D.Rule => {
									const lowered = lowerGuards(guards, l)
									const cells = nonEmptyOf(row)
									const proj = ([name, c]: readonly [string, Valued<Ty>]): D.Projected => ({
										name,
										head: { kind: "term", value: c.expr(l) }
									})
									const projection: D.NonEmpty<D.Projected> =
										cells.kind === "nonEmpty"
											? [proj(cells.items[0]), ...cells.items.slice(1).map(proj)]
											: [
													{
														name: "",
														head: {
															kind: "term",
															value: { kind: "literal", value: { kind: "text", text: "" } }
														}
													}
												]
									return l.spanned(
										{
											atoms: lowered.atoms,
											selection: mergeSelections(lowered.selectionGroups),
											projection
										},
										span
									)
								}
								const [firstRow, ...restRows] = items
								return { kind: "rules", arms: [armOf(firstRow), ...restRows.map(armOf)] }
							}
					}))(rowList.items)
				: { kind: "refused" }
	}
}

const isValued = (v: unknown): v is Valued<Ty> =>
	typeof v === "object" && v !== null && "value" in v && "expr" in v

/** A host value as its attribute type's literal, or refused where the type has none. */
const literalOf = (
	spec: FieldType<Ty>,
	value: unknown,
	span: SourceSpan,
	attribute: string
): Valued<Ty> => {
	if (hasLiteral(spec)) {
		const made: unknown = spec.of(value)
		if (isValued(made)) {
			return made
		}
	}
	return {
		ty: ["prim", "text"],
		type: () => ({ kind: "text", patterns: [], bytes: { kind: "unbounded" } }),
		value: () => ({ kind: "text", text: "" }),
		expr: () => ({ kind: "literal", value: { kind: "text", text: "" } }),
		vars: [],
		origins: [],
		fields: [],
		refusals: [
			{
				code: "GZ0102",
				span,
				message: `attribute ${attribute} takes no host literal: write a value of its type`
			}
		]
	}
}

type Writable = "insertOnly" | "mutable"

/** The changes and read-backs an update program's body states. */
export interface Update<N extends string, P> {
	/**
	 * `const g = u.guard((r) => r.atom(Standing, ...).select(r.antijoin(Frozen, ...)))`: returns a guarded `Update`
	 * handle whose every change (`insert`, `insertEach`, `put`, `update`, `delete`) conjoins the guard's atoms and
	 * selections ahead of its rule body (lifting relation-parameter and literal-tuple changes into guarded rules).
	 * Guards compose (`u.guard(a).guard(b)`) without mutating `u`; `readBack` stays unguarded.
	 * What a guard guarantees: where it holds no tuple, the change writes none. A change whose rule projects only
	 * counts and sums and no grouping term would write its one tuple of zeros all the same, so it is refused GZ0101
	 * (`unstopped`): project a term beside them, or read them through a relation parameter bound to a query (`t.bind`).
	 */
	readonly guard: <B extends string, R extends string>(guard: GuardBody<N, P, B, R>) => Update<N, P>
	readonly insert: <H extends Heading>(
		r: Target<N, H, Writable>,
		tuples: Tuples<N, P, H>
	) => GuardedChange<N, H>
	/**
	 * `...u.insertEach(relations, p)`: an insert of each relation from its own relation parameter of
	 * `g.tuplesOfEach(relations)`, by its name, so a transition generic over its relations reads none by name.
	 */
	readonly insertEach: <const Rs extends ReadonlyArray<Target<N, Heading, Writable>>>(
		relations: Rs,
		rows: ParamsOf<TuplesOfEach<Rs>>
	) => ReadonlyArray<GuardedChange<N, Heading>>
	readonly put: <H extends Heading>(
		r: Target<N, H, Writable>,
		tuples: Tuples<N, P, H>
	) => GuardedChange<N, H>
	readonly update: <H extends Heading>(
		r: Target<N, H, "mutable">,
		tuples: Tuples<N, P, H>
	) => GuardedChange<N, H>
	readonly delete: <H extends Heading>(
		r: Target<N, H, "mutable">,
		tuples: Tuples<N, P, H>
	) => GuardedChange<N, H>
	readonly readBack: (name: string, read: (q: Read<N, P>) => RelExpr<object>) => ReadBack
}

/** A heading's attributes its caller writes: every attribute but those written otherwise (a stamp, computed, ...). */
export type CallerHeading<H extends Heading> = {
	readonly [K in keyof H as H[K] extends BaseField<Ty, WriteKind> ? never : K]: H[K]
}

/**
 * Whether a caller's value is a target this surface made, a relation of a layer or a root's request relation: a
 * source with its heading, its mode and its target, as opposed to anything a JavaScript caller passes where one goes
 * (a member its root lacks, a query, a cell).
 */
const isTarget = (v: unknown): v is object =>
	typeof v === "object" &&
	v !== null &&
	typeof Reflect.get(v, "heading") === "object" &&
	Reflect.get(v, "heading") !== null &&
	typeof Reflect.get(v, "mode") === "string" &&
	typeof Reflect.get(v, "source") === "function" &&
	typeof Reflect.get(v, "target") === "function"

/** Whether a caller's value is a target with its key: a relation of a layer, whose keys a delete names. */
const isKeyed = (v: unknown): boolean => isTarget(v) && Array.isArray(Reflect.get(v, "key"))

/**
 * A relation parameter over `r`'s heading, or, where `r` is not what `held` admits, one of no attribute refused GZ0102
 * where `site` was called, naming what was given: never a TypeError on a member the value lacks.
 */
const relationGiven = <H extends Heading>(
	r: unknown,
	held: (v: unknown) => boolean,
	site: string,
	param: () => RelationParamType<H>
): RelationParamType<H> =>
	held(r)
		? param()
		: {
				...relationParam(recordAs<H>({})),
				refusals: [
					{
						code: "GZ0102",
						span: here(),
						message: `${site} takes a relation, and was given ${r === null ? "null" : isTarget(r) ? "a relation of no key (a root's request relation)" : typeof r === "object" ? "an object that is no relation" : typeof r}: write a relation of a layer`
					}
				]
			}

/**
 * `g.tuplesOf(Product)`: a relation parameter of the tuples an insert, put or update writes to `r`, its heading the
 * attributes `r`'s caller writes.
 */
export const tuplesOf = <H extends Heading>(
	r: Target<string, H, Writable>
): RelationParamType<CallerHeading<H>> =>
	relationGiven(r, isTarget, "g.tuplesOf", () =>
		relationParam(
			recordAs<CallerHeading<H>>(
				Object.fromEntries(Object.entries(r.heading).filter(([, spec]) => !isBaseField(spec)))
			)
		)
	)

/** Each relation's caller tuples as a relation parameter, under the relation's name (`g.tuplesOfEach`). */
export type TuplesOfEach<Rs extends ReadonlyArray<Target<string, Heading, Writable>>> = {
	readonly [R in Rs[number] as R["name"]]: RelationParamType<CallerHeading<R["heading"]>>
}

/**
 * `g.transition(L).params(g.tuplesOfEach([Package, Item])).changes((u, p) => [...u.insertEach([Package, Item], p)])`:
 * each relation's caller tuples as a relation parameter under the relation's name, its `g.tuplesOf`.
 */
export const tuplesOfEach = <const Rs extends ReadonlyArray<Target<string, Heading, Writable>>>(
	relations: Rs
): TuplesOfEach<Rs> => recordAs(Object.fromEntries(relations.map((r) => [r.name, tuplesOf(r)])))

/** `g.keysOf(Product)`: a relation parameter of the keys a delete removes from `r`. */
export const keysOf = <H extends Heading>(
	r: Relation<string, H, "mutable">
): RelationParamType<Pick<H, (typeof r.key)[number]>> =>
	relationGiven(r, isKeyed, "g.keysOf", () =>
		relationParam(
			recordAs<Pick<H, (typeof r.key)[number]>>(
				Object.fromEntries(Object.entries(r.heading).filter(([a]) => r.key.some((k) => k === a)))
			)
		)
	)

/** An HTTP 4xx refusal status for an expected schema constraint (`g.expectedRefusal`). */
export type ExpectedRefusalStatus = 403 | 404 | 409 | 412 | 422

/** An HTTP status an expected schema constraint answers on an endpoint (`200` or a 4xx refusal status). */
export type ExpectedStatus = 200 | ExpectedRefusalStatus

const expectedStatusWord = (status: ExpectedStatus): D.ExpectedStatus => {
	switch (status) {
		case 200:
			return "200"
		case 403:
			return "403"
		case 404:
			return "404"
		case 409:
			return "409"
		case 412:
			return "412"
		case 422:
			return "422"
	}
}

/** A declared schema constraint a program's changes may raise, answered as the named arm with its HTTP status. */
export interface ExpectedOutcome {
	readonly constraint: Constraint
	readonly arm: string
	readonly status: ExpectedStatus
}

/** `g.expected(alignedItem, "unknownItem")`: answers `{ tag: "unknownItem" }` with HTTP 200. */
export const expected = (constraint: Constraint, arm: string): ExpectedOutcome => ({
	constraint,
	arm,
	status: 200
})

/**
 * `g.expectedRefusal(staleDraft, "staleDraft", 412)`: answers `{ tag: "staleDraft" }` in `R.write`, and on an HTTP
 * endpoint answers `status` (`403 | 404 | 409 | 412 | 422`) with `{ _tag: "ExpectedRefusal", code: arm, constraint }`.
 */
export const expectedRefusal = (
	constraint: Constraint,
	arm: string,
	status: ExpectedRefusalStatus
): ExpectedOutcome => ({
	constraint,
	arm,
	status
})

export type ProgramBody<N extends string, P> = (
	u: Update<N, P>,
	p: ParamsOf<P>
) => ReadonlyArray<Change | ReadBack>

const isChange = (item: Change | ReadBack): item is Change => "change" in item

const updateOf = <N extends string, P>(
	stratum: ReadScope<P>,
	localGuards: ReadonlyArray<CompiledGuard>
): Update<N, P> => {
	const scope: ReadScope<P> = { terms: stratum.terms, allowed: [...stratum.allowed, addedOrigin] }
	const localRefusals = localGuards.flatMap((g) => g.refusals)
	const localOk = localGuards.every((g) => g.lowering.kind === "lowers")
	const changeOf =
		(op: D.ChangeOp) =>
		<H extends Heading>(
			r: Target<N, H, Writable>,
			changes: Tuples<N, P, H>
		): GuardedChange<N, H> => {
			const span = here()
			const tuplesFor = (): {
				readonly refusals: ReadonlyArray<Refusal>
				readonly underGuard: ReadonlyArray<Refusal>
				readonly tuples: GuardedLowering<D.Tuples>
			} => {
				if ("literalTuples" in changes) {
					const body = changes.body
					const guarded = changes.guarded
					return {
						refusals: [...localRefusals, ...changes.refusals],
						underGuard: [],
						tuples:
							localOk && body.kind === "lowers" && guarded.kind === "lowers"
								? {
										kind: "lowers",
										lower: (l) => (outerGuards) => {
											const all = [...outerGuards, ...localGuards]
											return all.length === 0
												? { kind: "expr", body: body.lower(l) }
												: { kind: "expr", body: guarded.lower(l)(all) }
										}
									}
								: { kind: "refused" }
					}
				}
				if ("param" in changes) {
					const attrs = nonEmptyOf(Object.keys(changes.heading).toSorted(compareCodePoints))
					return {
						refusals: [
							...localRefusals,
							...foreignOrigins([changes], scope.allowed, span, `a change of ${r.name}`)
						],
						underGuard: [],
						tuples:
							localOk && attrs.kind === "nonEmpty"
								? {
										kind: "lowers",
										lower: (l) => (outerGuards) => {
											const all = [...outerGuards, ...localGuards]
											if (all.length === 0) {
												return l.rows(changes.param)
											}
											const lowered = lowerGuards(all, l)
											const rowAtom: D.Atom = l.spanned(
												{ source: sourceOfRows(l.rows(changes.param)), bindings: [] },
												span
											)
											const projected = (attribute: string): D.Projected => ({
												name: attribute,
												head: {
													kind: "term",
													value: { kind: "attribute", atom: lowered.atomCount, attribute }
												}
											})
											const [firstAttr, ...restAttrs] = attrs.items
											const rule: D.Rule = l.spanned(
												{
													atoms: [...lowered.atoms, rowAtom],
													selection: mergeSelections(lowered.selectionGroups),
													projection: [projected(firstAttr), ...restAttrs.map(projected)]
												},
												span
											)
											return { kind: "expr", body: { kind: "rules", arms: [rule] } }
										}
									}
								: { kind: "refused" }
					}
				}
				const p = runRule(scope, changes)
				const held = unstopped(p.head, op, r.name, span)
				return {
					refusals: [...localRefusals, ...p.refusals, ...(localGuards.length > 0 ? held : [])],
					underGuard: localGuards.length > 0 ? [] : held,
					tuples:
						localOk && p.rule.kind === "lowers" && p.ruleAt.kind === "lowers"
							? ((plainRule, offsetRule) => ({
									kind: "lowers" as const,
									lower:
										(l: Lower) =>
										(outerGuards: ReadonlyArray<CompiledGuard>): D.Tuples => {
											const all = [...outerGuards, ...localGuards]
											if (all.length === 0) {
												return { kind: "expr", body: { kind: "rules", arms: [plainRule(l)] } }
											}
											const lowered = lowerGuards(all, l)
											const bodyRule = offsetRule(l)(lowered.atomCount)
											const rule: D.Rule = l.spanned(
												{
													atoms: [...lowered.atoms, ...bodyRule.atoms],
													selection: mergeSelections([
														...lowered.selectionGroups,
														bodyRule.selection
													]),
													projection: bodyRule.projection
												},
												p.span
											)
											return { kind: "expr", body: { kind: "rules", arms: [rule] } }
										}
								}))(p.rule.lower, p.ruleAt.lower)
							: { kind: "refused" }
				}
			}
			const t = tuplesFor()
			const row = rowOfHeading(r.heading, (attribute) => ({ kind: "row", attribute }))
			const guarded = (
				guards: ReadonlyArray<Expr<Bool, TransactionClock>>,
				guardRefusals: ReadonlyArray<Refusal>
			): GuardedChange<N, H> => ({
				refusals: [...t.refusals, ...guards.flatMap((g) => g.refusals), ...guardRefusals],
				underGuard: t.underGuard,
				change: thenLower(
					t.tuples,
					(l, tuplesAt) => (outerGuards) =>
						l.spanned(
							{
								op,
								target: r.target(l),
								branches: [{ tuples: tuplesAt(outerGuards), guards: guards.map((g) => g.expr(l)) }]
							},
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
	const insert = changeOf("insert")
	return {
		guard: (guard) => updateOf<N, P>(stratum, [...localGuards, runGuard(scope, guard)]),
		insert,
		insertEach: (relations, rows) => {
			const byName = recordAs<Readonly<Record<string, RelationParam<Heading>>>>(rows)
			return relations.flatMap((r) => {
				const providedRows = byName[r.name]
				return providedRows === undefined ? [] : [insert(r, providedRows)]
			})
		},
		put: changeOf("put"),
		update: changeOf("update"),
		delete: changeOf("delete"),
		readBack: (name, read) => ({ name, span: here(), readBack: read(readOf<N, P>(scope)) })
	}
}

/** A stratum as a transition lowers it: its lets in order, then its changes (each of one branch until a program merges them). */
interface LoweredStratum {
	readonly lets: ReadonlyArray<D.Let>
	readonly changes: D.NonEmpty<D.Change>
}

/** A transition lowered: its strata in order, and its read-backs. */
interface LoweredTransition {
	readonly strata: D.NonEmpty<LoweredStratum>
	readonly reads: ReadonlyArray<D.ReadBack>
}

/**
 * A transition over the layers whose relations `N` names, of the free parameters `P`: strata of changes, each stratum
 * a transition from the state the one before it left, its changes reading that state and never each other's writes,
 * and read-backs over the state after the last. `g.transition(L).params({...}).changes((u, p) => [...])` is one
 * stratum; `g.parallel` runs transitions side by side, stratum by stratum; `g.sequential` runs them one after another;
 * `t.bind({ r: q })` binds the relation parameter `r` to the query `q`, read once where `t` starts; `t.guard((r, p) => ...)`
 * conjoins a relational guard onto every change across every stratum of `t`. An update program is a transition, named
 * and served (`g.updateProgram`).
 */
export interface Transition<N extends string, P extends ParamSpecs> {
	/** The layers its relations belong to, so a program over a layer reaching none of them is refused by tsc. */
	readonly layers: ReadonlyArray<ReadLayer<N>>
	readonly params: P
	readonly refusals: ReadonlyArray<Refusal>
	/** The refusals its changes hold once a guard is conjoined onto them (Change's `underGuard`). */
	readonly underGuard: ReadonlyArray<Refusal>
	readonly lowering: GuardedLowering<LoweredTransition>
	/**
	 * `t.bind({ sittings: ownOpenSitting })`: each relation parameter named bound to a query of its heading, read once
	 * before `t`'s first stratum, after every stratum before `t` (a let); the query's own parameters become `t`'s, a
	 * parameter of one name one parameter.
	 */
	readonly bind: <const B extends Binds<P, B>>(
		bindings: B & NonEmptyBinds<B>
	) => Transition<N, Rebound<P, B>>
	/**
	 * `t.guard((r, p) => r.atom(Standing, ...).select(r.antijoin(Frozen, ...)))`: conjoins the guard's atoms and
	 * selections ahead of every change in every stratum of `t` (leaving read-backs unguarded). Guards compose
	 * (`t.guard(a).guard(b)`) and apply across `g.sequential`, `g.parallel` and `t.bind`. Its guarantee and the one
	 * change it refuses are `u.guard`'s: where the guard holds no tuple, no change of `t` writes any.
	 */
	readonly guard: <B extends string, R extends string>(
		guard: GuardBody<N, P, B, R>
	) => Transition<N, P>
}

/** Any transition, whatever its layers and parameters. */
export type AnyTransition = Transition<string, ParamSpecs>

type RelationKeys<P> = {
	[K in keyof P]: P[K] extends RelationParamType<Heading> ? K : never
}[keyof P]

/** A relation parameter's heading as a query's projection states it: each attribute's type tag. */
type TagsOfHeading<H> = {
	readonly [A in keyof H]: H[A] extends FieldType<infer T> ? T : never
}

/** A query a relation parameter of heading H may be bound to: of H's heading, of any parameters of its own. */
type QueryOfHeading<H> = QueryProgram<ParamSpecs> & Bindable<never, TagsOfHeading<H>>

/** What `bind` takes: under each relation parameter of P it names, a query of its heading; a scalar parameter or a name of none is never. */
type Binds<P, B> = {
	readonly [K in keyof B]: K extends RelationKeys<P>
		? P[K] extends RelationParamType<infer H>
			? QueryOfHeading<H>
			: never
		: never
}

type NonEmptyBinds<B> = [keyof B] extends [never]
	? { readonly "bind names at least one relation parameter": never }
	: unknown

type UnionToIntersection<U> = (U extends unknown ? (u: U) => void : never) extends (
	i: infer I
) => void
	? I
	: never

/** The parameters of the queries a `bind` reads, one record. */
type QueryParams<B> = UnionToIntersection<
	{ [K in keyof B]: B[K] extends Program<infer Q> ? Q : never }[keyof B]
>

/** P less the parameters `bind` closed, with the bound queries' own. */
type Rebound<P, B> =
	Flat<Omit<P, keyof B> & QueryParams<B>> extends infer X extends ParamSpecs ? X : never

type Flat<T> = { readonly [K in keyof T]: T[K] }

type ParamsOfAll<Ts extends ReadonlyArray<AnyTransition>> =
	Flat<UnionToIntersection<Ts[number]["params"]>> extends infer X extends ParamSpecs ? X : never
type LayersOfAll<Ts extends ReadonlyArray<AnyTransition>> =
	Ts[number] extends Transition<infer N, ParamSpecs> ? N : never

/** Two parameters of one name are one: of one type, or of one relation heading's tags. */
type SameSpec<A, B> = [A, B] extends [RelationParamType<infer HA>, RelationParamType<infer HB>]
	? [TagsOfHeading<HA>, TagsOfHeading<HB>] extends [TagsOfHeading<HB>, TagsOfHeading<HA>]
		? true
		: false
	: [A, B] extends [FieldType<infer TA>, FieldType<infer TB>]
		? [TA, TB] extends [TB, TA]
			? true
			: false
		: false

type Conflicts<Ts extends ReadonlyArray<AnyTransition>> = {
	[I in keyof Ts]: {
		[J in keyof Ts]: {
			[K in keyof Ts[I]["params"] & keyof Ts[J]["params"]]: SameSpec<
				Ts[I]["params"][K],
				Ts[J]["params"][K]
			> extends true
				? never
				: K
		}[keyof Ts[I]["params"] & keyof Ts[J]["params"]]
	}[number]
}[number]

/** Transitions composed: a parameter of one name in two of them is of one type in both. */
type Compatible<Ts extends ReadonlyArray<AnyTransition>> = [Conflicts<Ts>] extends [never]
	? unknown
	: { readonly "a parameter of two types": Conflicts<Ts> }

type Transitions = readonly [AnyTransition, AnyTransition, ...ReadonlyArray<AnyTransition>]

/** The parameters of transitions composed, one record, a name of two specs refused. */
const mergedParams = (
	parts: ReadonlyArray<{ readonly params: ParamSpecs }>,
	span: SourceSpan
): { readonly params: ParamSpecs; readonly refusals: ReadonlyArray<Refusal> } => {
	const params: Record<string, ParamSpec> = {}
	const refusals: Array<Refusal> = []
	for (const part of parts) {
		for (const [name, spec] of Object.entries(part.params)) {
			const held = params[name]
			if (held === undefined) {
				params[name] = spec
			} else if (specKey(held) !== specKey(spec)) {
				refusals.push({
					code: "GZ0104",
					span,
					message: `the parameter ${name} is of two types in the transitions composed`
				})
			}
		}
	}
	return { params, refusals }
}

/** The lowerings of a non-empty list of parts, all of them, or refused where any is. */
const allLowered = <T>(xs: D.NonEmpty<Lowering<T>>): Lowering<D.NonEmpty<T>> => {
	const [first, ...rest] = xs
	if (first.kind !== "lowers" || !rest.every((x) => x.kind === "lowers")) {
		return { kind: "refused" }
	}
	return {
		kind: "lowers",
		lower: (l) => [first.lower(l), ...rest.map((x) => x.lower(l))]
	}
}

const transitionOf = <N extends string, P extends ParamSpecs>(
	layers: ReadonlyArray<ReadLayer<N>>,
	params: P,
	refusals: ReadonlyArray<Refusal>,
	underGuard: ReadonlyArray<Refusal>,
	lowering: GuardedLowering<LoweredTransition>
): Transition<N, P> => ({
	layers,
	params,
	refusals,
	underGuard,
	lowering,
	bind: (bindings) =>
		recordAs(bindOf(transitionOf(layers, params, refusals, underGuard, lowering), bindings)),
	guard: (guard) =>
		guardTransitionOf(transitionOf(layers, params, refusals, underGuard, lowering), guard)
})

const guardTransitionOf = <
	N extends string,
	P extends ParamSpecs,
	B extends string,
	R extends string
>(
	t: Transition<N, P>,
	body: GuardBody<N, P, B, R>
): Transition<N, P> => {
	const span = here()
	const params = paramsOf(t.params, span)
	const scope: ReadScope<P> = {
		terms: params.scope.terms,
		allowed: [...params.scope.allowed, addedOrigin]
	}
	const compiled = runGuard(scope, body)
	const inner = t.lowering
	const lowering: GuardedLowering<LoweredTransition> =
		inner.kind === "lowers" && compiled.lowering.kind === "lowers"
			? {
					kind: "lowers",
					lower: (l) => (outerGuards) => inner.lower(l)([compiled, ...outerGuards])
				}
			: { kind: "refused" }
	return transitionOf(
		t.layers,
		t.params,
		[...t.refusals, ...params.refusals, ...compiled.refusals, ...t.underGuard],
		[],
		lowering
	)
}

/**
 * The identity rule over a query read with its own parameters, every attribute of its projection: a let's body. Its
 * arguments are the query's parameter scope (paramsOf), every parameter, scalar or relation, read as itself, so the
 * bind sees each one the query declares and none can be dropped.
 */
const queryRows = (q: AnyQueryProgram & Bindable<never, object>): Projected<object> => {
	const at = here()
	const params = paramsOf(q.params, at)
	const bind = binders.get(q.decl)
	const source =
		bind === undefined
			? recordAs<Source<never, Heading, never>>(q.bind(recordAs<never>(params.scope.terms)))
			: bind(params.scope.terms, at)
	return runRule(params.scope, (r) => {
		const { rows: vars } = r.vars({ rows: source })
		return r.atom(source, recordAs<never>(vars)).project(recordAs<never>(vars))
	})
}

/** A binding as a let lowers it: a query's rows. */
interface LetBinding {
	readonly param: string
	readonly params: ParamSpecs
	readonly refusals: ReadonlyArray<Refusal>
	readonly body: Lowering<D.RelationExpr>
}

const boundOf = (param: string, q: AnyQueryProgram & Bindable<never, object>): LetBinding => {
	const rows = queryRows(q)
	return {
		param,
		params: q.params,
		refusals: rows.refusals,
		body: thenLower(rows.rule, (_, rule): D.RelationExpr => ({ kind: "rules", arms: [rule] }))
	}
}

/**
 * A bound query's relation parameter `name` bound to the reading program's relation parameter read as `source`: the
 * one-atom rule over it projecting its whole heading. A heading of no attribute binds nothing: its declaration is
 * refused (query.ts headingOf).
 */
const wholeRows = (
	name: string,
	source: D.Source,
	heading: Heading
): ReadonlyArray<D.RowsArgument> => {
	const attributes = nonEmptyOf(Object.keys(heading).toSorted())
	const projected = (attribute: string): D.Projected => ({
		name: attribute,
		head: { kind: "term", value: { kind: "attribute", atom: 0, attribute } }
	})
	return attributes.kind === "nonEmpty"
		? [
				{
					name,
					value: {
						kind: "rules",
						arms: [
							{
								atoms: [{ source, bindings: [] }],
								selection: [],
								projection: [
									projected(attributes.items[0]),
									...attributes.items.slice(1).map(projected)
								]
							}
						]
					}
				}
			]
		: []
}

const bindOf = <N extends string, P extends ParamSpecs, B extends object>(
	t: Transition<N, P>,
	bindings: B
): Transition<N, Rebound<P, B>> => {
	const span = here()
	const bound = Object.entries(
		recordAs<Readonly<Record<string, AnyQueryProgram & Bindable<never, object>>>>(bindings)
	)
	const bodies = bound.map(([name, v]) => boundOf(name, v))
	const kept = Object.fromEntries(
		Object.entries(t.params).filter(([name]) => !Object.hasOwn(bindings, name))
	)
	const merged = mergedParams(
		[{ params: kept }, ...bodies.map((b) => ({ params: b.params }))],
		span
	)
	const lets = bodies.flatMap((b) =>
		b.body.kind === "lowers" ? [{ param: b.param, body: b.body.lower }] : []
	)
	const inner = t.lowering
	const lowering: GuardedLowering<LoweredTransition> =
		inner.kind === "lowers" && lets.length === bodies.length
			? {
					kind: "lowers",
					lower: (l) => (outerGuards) => {
						const named = lets.map((x) => ({
							param: x.param,
							name: l.fresh(x.param),
							body: x.body
						}))
						const under: Lower = {
							...l,
							rows: (name) => {
								const found = named.find((x) => x.param === name)
								return found === undefined ? l.rows(name) : { kind: "let", name: found.name }
							}
						}
						const outerBound = outerGuards.map((g): CompiledGuard => ({
							refusals: g.refusals,
							atomCount: g.atomCount,
							lowering:
								g.lowering.kind === "lowers"
									? ((fn) => ({ kind: "lowers" as const, lower: () => fn(l) }))(g.lowering.lower)
									: { kind: "refused" }
						}))
						const lowered = inner.lower(under)(outerBound)
						const [first, ...rest] = lowered.strata
						return {
							strata: [
								{
									lets: [
										...named.map((x) => l.spanned({ name: x.name, body: x.body(l) }, span)),
										...first.lets
									],
									changes: first.changes
								},
								...rest
							],
							reads: lowered.reads
						}
					}
				}
			: { kind: "refused" }
	return transitionOf(
		t.layers,
		recordAs<Rebound<P, B>>(merged.params),
		[
			...t.refusals,
			...merged.refusals,
			...bodies.flatMap((b) => b.refusals),
			...bound.flatMap(([name]) => {
				const spec = t.params[name]
				return refusedWhen(
					spec === undefined || !("relationParam" in spec),
					"GZ0103",
					span,
					`bind names ${name}, no relation parameter of the transition`
				)
			})
		],
		t.underGuard,
		lowering
	)
}

/** A transition's start: its parameters, then its changes; or its changes, with no parameters. */
export interface TransitionStart<N extends string> {
	readonly params: <const P extends ParamSpecs>(
		params: P
	) => { readonly changes: (body: ProgramBody<N, P>) => Transition<N, P> }
	/**
	 * `g.transition(L).over([sittings], { rows: g.tuplesOf(R) }).changes((u, p, [sittings]) => [...])`: a transition
	 * over served queries, as a query's `.over`: its parameters each served query's and its own, its body its own
	 * parameters and each served query's rows bound at its parameters of the same names.
	 */
	readonly over: <
		const Ss extends readonly [AnyServed, ...Array<AnyServed>],
		const Ts extends readonly [object, ...Array<object>],
		const Own extends ParamSpecs
	>(
		served: Ss & { readonly [I in keyof Ts]: Served<ParamSpecs, Ts[I]> },
		own: Own
	) => {
		readonly changes: (
			body: (
				u: Update<N, OverParams<Ss, Own>>,
				p: ParamsOf<Own>,
				rows: ServedRows<Ts>
			) => ReadonlyArray<Change | ReadBack>
		) => Transition<N, OverParams<Ss, Own>>
	}
	readonly changes: (body: ProgramBody<N, NoParams>) => Transition<N, NoParams>
}

/**
 * `g.transition(Qti).params({ tuples: g.tuplesOf(Alignment) }).changes((u, p) => [u.insert(Alignment, p.tuples)])`:
 * one stratum of changes over `layer`, and its read-backs.
 */
export const transition = <N extends string>(layer: ReadLayer<N>): TransitionStart<N> => {
	const span = here()
	const stratum =
		<P extends ParamSpecs>(specs: P, params: Params<P>) =>
		(body: ProgramBody<N, P>): Transition<N, P> => {
			const items = body(updateOf<N, P>(params.scope, []), params.scope.terms)
			const changes = items.filter(isChange)
			const readBacks = items.filter((i): i is ReadBack => !isChange(i))
			const changesLowered = nonEmptyOf(
				changes.flatMap((c) => (c.change.kind === "lowers" ? [c.change.lower] : []))
			)
			const readsLowered = readBacks.flatMap((r) =>
				r.readBack.body.kind === "lowers"
					? [{ name: r.name, span: r.span, lower: r.readBack.body.lower }]
					: []
			)
			return transitionOf(
				[layer],
				specs,
				[
					...items.flatMap((i) => (isChange(i) ? i.refusals : i.readBack.refusals)),
					...params.refusals,
					...refusedWhen(
						changes.length === 0,
						"GZ0101",
						span,
						"a transition needs at least one change"
					)
				],
				changes.flatMap((c) => c.underGuard),
				changesLowered.kind === "nonEmpty"
					? {
							kind: "lowers",
							lower: (l) => (outerGuards) => {
								const [first, ...rest] = changesLowered.items
								return {
									strata: [
										{
											lets: [],
											changes: [first(l)(outerGuards), ...rest.map((c) => c(l)(outerGuards))]
										}
									],
									reads: readsLowered.map((r) =>
										l.spanned({ name: r.name, body: r.lower(l) }, r.span)
									)
								}
							}
						}
					: { kind: "refused" }
			)
		}
	const none: NoParams = {}
	const over: TransitionStart<N>["over"] = <
		const Ss extends readonly [AnyServed, ...Array<AnyServed>],
		const Ts extends readonly [object, ...Array<object>],
		const Own extends ParamSpecs
	>(
		served: Ss,
		own: Own
	) => {
		const o = overOf<Ss, Ts, Own>(served, own, span, here(), "the transition")
		return {
			changes: (
				body: (
					u: Update<N, OverParams<Ss, Own>>,
					p: ParamsOf<Own>,
					rows: ServedRows<Ts>
				) => ReadonlyArray<Change | ReadBack>
			) => stratum(o.specs, o.params)((u) => body(u, o.own, o.rows))
		}
	}
	return {
		params: (p) => ({ changes: stratum(p, paramsOf(p, span)) }),
		over,
		changes: stratum(none, noParams)
	}
}

/** Transitions composed by `combine` over their lowerings, their parameters merged. */
const composed = <const Ts extends Transitions>(
	form: "parallel" | "sequential",
	parts: Ts,
	combine: (lowered: D.NonEmpty<LoweredTransition>) => LoweredTransition
): Transition<LayersOfAll<Ts>, ParamsOfAll<Ts>> => {
	const span = here()
	const listed = nonEmptyOf(parts)
	if (listed.kind === "empty") {
		return transitionOf(
			[],
			recordAs<ParamsOfAll<Ts>>({}),
			refusedWhen(true, "GZ0101", span, `g.${form} needs at least one transition`),
			[],
			{ kind: "refused" }
		)
	}
	const [first, ...rest] = listed.items
	const merged = mergedParams(parts, span)
	const lowerings = allLowered([first.lowering, ...rest.map((p) => p.lowering)])
	return transitionOf(
		parts.flatMap((p): ReadonlyArray<ReadLayer<LayersOfAll<Ts>>> => recordAs(p.layers)),
		recordAs<ParamsOfAll<Ts>>(merged.params),
		[...parts.flatMap((p) => p.refusals), ...merged.refusals],
		parts.flatMap((p) => p.underGuard),
		thenLower(lowerings, (_, ls) => (outerGuards) => {
			const [f, ...r] = ls
			return combine([f(outerGuards), ...r.map((fn) => fn(outerGuards))])
		})
	)
}

/**
 * `g.parallel(a, b, ...)`, their parallel composition: the transitions side by side, stratum by stratum: the k-th stratum of the union holds the
 * k-th of each (its lets, then its changes), a transition of fewer strata adding none to the later ones. Two changes
 * of one operation on one relation in one stratum are one, of both's branches.
 */
export const parallel = <const Ts extends Transitions>(
	...parts: Ts & Compatible<Ts>
): Transition<LayersOfAll<Ts>, ParamsOfAll<Ts>> =>
	composed("parallel", parts, (ls) => {
		const height = ls.reduce((max, layer) => Math.max(max, layer.strata.length), 0)
		const strata = Array.from({ length: height }, (_, k) =>
			ls.flatMap((x) => {
				const s = x.strata[k]
				return s === undefined ? [] : [s]
			})
		)
		const [first, ...rest] = strata.map((ss): LoweredStratum => {
			const [c, ...cs] = ss.flatMap((s) => s.changes)
			return {
				lets: ss.flatMap((s) => s.lets),
				changes: c === undefined ? ls[0].strata[0].changes : [c, ...cs]
			}
		})
		return {
			strata: [first ?? ls[0].strata[0], ...rest],
			reads: ls.flatMap((x) => x.reads)
		}
	})

/**
 * `g.sequential(a, b, ...)`, their sequential composition: the transitions one after another: every stratum of `a`, then every stratum of `b`, each
 * reading the state the one before it left; their read-backs read the state after the last.
 */
export const sequential = <const Ts extends Transitions>(
	...parts: Ts & Compatible<Ts>
): Transition<LayersOfAll<Ts>, ParamsOfAll<Ts>> =>
	composed("sequential", parts, (ls) => {
		const [first, ...rest] = ls.flatMap((x) => x.strata)
		return { strata: [first ?? ls[0].strata[0], ...rest], reads: ls.flatMap((x) => x.reads) }
	})

/** Whether two changes write one target: one relation, one root's requests, or one sequence field's of one root. */
const sameTarget = (a: D.Change["target"], b: D.Change["target"]): boolean => {
	switch (a.kind) {
		case "relation":
			return b.kind === "relation" && b.name === a.name
		case "request":
			return b.kind === "request" && b.root === a.root
		case "requestSequence":
			return b.kind === "requestSequence" && b.root === a.root && b.field === a.field
	}
}

/**
 * A lowered stratum's changes as the program states them: the changes of one operation on one target one change, of
 * every branch they hold.
 */
const mergedChanges = (changes: D.NonEmpty<D.Change>): D.NonEmpty<D.Change> => {
	const merged: Array<D.Change> = []
	for (const c of changes) {
		const i = merged.findIndex((m) => m.op === c.op && sameTarget(m.target, c.target))
		const held = merged[i]
		if (held === undefined) {
			merged.push(c)
		} else {
			merged[i] = { ...held, branches: [...held.branches, ...c.branches] }
		}
	}
	const [first, ...rest] = merged
	return first === undefined ? changes : [first, ...rest]
}

const refusalStatusWord = (status: ExpectedRefusalStatus): D.RefusalStatus => {
	switch (status) {
		case 403:
			return "403"
		case 404:
			return "404"
		case 409:
			return "409"
		case 412:
			return "412"
		case 422:
			return "422"
	}
}

/** One arm of an update program's outcome: its name, its body, and its form (committed, refused, or unchanged). */
export interface OutcomeArm {
	readonly arm: string
	readonly body: RelExpr<object>
	readonly form: D.OutcomeArmKind
	readonly span: SourceSpan
}

/** `g.outcomeArm("bound", q.rule(...))`: a committed outcome arm read in the call's final state. */
export const outcomeArm = (arm: string, body: RelExpr<object>): OutcomeArm => ({
	arm,
	body,
	form: { kind: "committed" },
	span: here()
})

/**
 * `g.refuseWhen("ownRequest", 403, q.rule(...))`: a pre-state refused arm that rolls back and answers `status`
 * (`403 | 404 | 409 | 412 | 422`) when its body yields a tuple before the program's first change.
 */
export const refuseWhen = (
	arm: string,
	status: ExpectedRefusalStatus,
	body: RelExpr<object>
): OutcomeArm => ({
	arm,
	body,
	form: { kind: "refused", polarity: "present", status: refusalStatusWord(status) },
	span: here()
})

/**
 * `g.refuseUnless("notOwner", 403, q.rule(...))`: a pre-state refused arm that rolls back and answers `status`
 * (`403 | 404 | 409 | 412 | 422`) when its body yields no tuple before the program's first change.
 */
export const refuseUnless = (
	arm: string,
	status: ExpectedRefusalStatus,
	body: RelExpr<object>
): OutcomeArm => ({
	arm,
	body,
	form: { kind: "refused", polarity: "absent", status: refusalStatusWord(status) },
	span: here()
})

/**
 * `g.unchangedWhen("alreadyApproved", q.rule(...))`: a pre-state unchanged arm that rolls back and answers HTTP 200
 * `{ tag: arm }` when its body yields a tuple before the program's first change.
 */
export const unchangedWhen = (arm: string, body: RelExpr<object>): OutcomeArm => ({
	arm,
	body,
	form: { kind: "unchanged", polarity: "present" },
	span: here()
})

/**
 * `g.unchangedUnless("noUnread", q.rule(...))`: a pre-state unchanged arm that rolls back and answers HTTP 200
 * `{ tag: arm }` when its body yields no tuple before the program's first change.
 */
export const unchangedUnless = (arm: string, body: RelExpr<object>): OutcomeArm => ({
	arm,
	body,
	form: { kind: "unchanged", polarity: "absent" },
	span: here()
})

/**
 * `g.updateProgram("align", Qti, g.call, t, [], [holdsEditor], (q) => [g.outcomeArm("bound", q.rule(...)), ...])`: the
 * transition `t`, served as the update program `name` over `layer`, its parameters `t`'s; a transition over a layer
 * `layer` does not reach does not type-check. Its gates (`[]` for none) are conditions every call meets before its
 * statements run, else it is refused NotPermitted (Gate). Its outcome is the first arm whose body yields a tuple in the call's final state, each
 * read over the program's parameters, the last arm's total (the engine checks both); none (`() => []`) for a program
 * whose result is its commit and read-backs alone.
 */
export const updateProgram = <N extends string, P extends ParamSpecs>(
	name: string,
	layer: ReadLayer<N>,
	mode: ProgramMode,
	body: Transition<NoInfer<N>, P>,
	outcomes: ReadonlyArray<ExpectedOutcome>,
	gates: ReadonlyArray<Gate>,
	outcome: (read: Read<N, P>) => ReadonlyArray<OutcomeArm>
): Program<P> => {
	const span = here()
	const params = paramsOf(body.params, span)
	const arms = outcome(readOf<N, P>(params.scope))
	const armsLowered = arms.flatMap((a) =>
		a.body.body.kind === "lowers"
			? [{ arm: a.arm, form: a.form, span: a.span, lower: a.body.body.lower }]
			: []
	)
	const lowering = body.lowering
	return {
		name,
		layer: layer.info,
		params: body.params,
		decl: reads(
			"updateProgram",
			layer.info,
			name,
			span,
			[
				...body.refusals,
				...params.refusals,
				...gates.flatMap((g) => g.refusals),
				...arms.flatMap((a) => a.body.refusals),
				...arms.flatMap((a, i) =>
					refusedWhen(
						arms.some((o, j) => j < i && o.arm === a.arm) || outcomes.some((e) => e.arm === a.arm),
						"GZ0104",
						a.span,
						`update program ${name} names the outcome arm ${JSON.stringify(a.arm)} twice`
					)
				),
				...outcomes.flatMap((e, i) =>
					refusedWhen(
						outcomes.some((o, j) => j < i && (o.arm === e.arm || o.constraint === e.constraint)),
						"GZ0104",
						span,
						`update program ${name} names the arm ${JSON.stringify(e.arm)} or its constraint twice`
					)
				)
			],
			lowering.kind === "lowers" && armsLowered.length === arms.length
				? lowers((l) => {
						const lowered = lowering.lower(l)([])
						const [first, ...rest] = lowered.strata
						const stratumOf = (s: LoweredStratum): D.Stratum => ({
							lets: s.lets,
							changes: mergedChanges(s.changes)
						})
						return {
							kind: "updateProgram",
							node: l.spanned(
								{
									name,
									mode: mode.mode,
									params: params.lower(l),
									strata: [stratumOf(first), ...rest.map(stratumOf)],
									reads: lowered.reads,
									expected: outcomes.map((e) => ({
										constraint: l.ref(e.constraint),
										arm: e.arm,
										status: expectedStatusWord(e.status)
									})),
									gates: gates.map((g) => g.expr(l)),
									outcome: armsLowered.map((a) =>
										l.spanned({ arm: a.arm, body: a.lower(l), form: a.form }, a.span)
									)
								},
								span
							)
						}
					})
				: refusedLowering
		)
	}
}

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

/**
 * A root's request: the root itself, whose one declaring flow's generated request program a principal listing it among
 * its updates may call. The checked schema resolves the root to its flow; nothing here names the program.
 */
export interface RequestOf {
	readonly request: true
	readonly root: { readonly name: string }
}

const isRequest = (u: AnyProgram | RequestOf): u is RequestOf => "request" in u

/**
 * What a policy states: every tuple, those meeting a predicate over the tuple, its joins and the claims, or a write
 * admission, a predicate over the tuple and the claims that must hold of a standing tuple for any write to run.
 */
export type PolicyTuples<H extends Heading> =
	| { readonly kind: "admitsWrites"; readonly predicate: (row: Row<H>) => Expr<Bool, never> }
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

/**
 * `g.policy(Staff, g.admitsWrites((s) => g.and(g.eq(s.id, Session.claim.staff), s.active)))`: every write of the
 * principal is refused with `NotPermitted`, before its lock and any statement, unless `Staff` holds that tuple. The
 * predicate is a conjunction of claim and constant equalities covering the relation's primary key. It reaches no tuple of
 * the relation, and stands beside the principal's policy over it.
 */
export const admitsWrites = <P>(
	predicate: P
): { readonly kind: "admitsWrites"; readonly predicate: P } => ({
	kind: "admitsWrites",
	predicate
})

/**
 * A policy: the rows of one relation its principal reaches, every tuple or those meeting a predicate. It states rows
 * alone: the operations and attributes the principal's roles hold are derived from the programs its logins serve. Held
 * by its principal (`g.principal`'s policies), never declared alone.
 */
export interface Policy {
	readonly relation: AnyRelation
	readonly span: SourceSpan
	readonly refusals: ReadonlyArray<Refusal>
	readonly rows: (l: Lower) => D.PolicyTuples
}

/** `g.policy(Item, g.allTuples)`, in its principal's policies. */
export const policy = <H extends Heading>(
	r: Relation<string, H, "insertOnly" | "mutable" | "derived">,
	rows: PolicyTuples<H>
): Policy => {
	const span = here()
	if (rows.kind === "all") {
		return { relation: r, span, refusals: [], rows: () => ({ kind: "all" }) }
	}
	const predicate = rows.predicate(r.row, joinsOf())
	return {
		relation: r,
		span,
		refusals: [
			...predicate.refusals,
			...foreignFields(predicate, r.row, span, `a policy over ${r.name}`),
			...foreignOrigins([predicate], [], span, `a policy over ${r.name}`)
		],
		rows: (l) => ({ kind: rows.kind, predicate: predicate.expr(l) })
	}
}

/**
 * A scope rule of a principal: every base relation with an attribute of `refinement` that the principal's programs
 * touch is reached only in its rows whose every such attribute equals the claim (or the value a mapping gives for it).
 * Held by its principal (`g.principal`'s scopes).
 */
export interface Scope {
	readonly span: SourceSpan
	readonly refusals: ReadonlyArray<Refusal>
	readonly scope: (l: Lower) => D.Scope
}

/** `g.scope(PersonId, Session, "sub")`: every attribute of refinement PersonId equals the claim `Session.sub`. */
export const scope = <C extends Heading>(
	refinement: Refinement<string, Ty, never>,
	claims: Claims<C, string>,
	attribute: keyof C & string
): Scope => ({
	span: here(),
	refusals: [],
	scope: (l) => ({
		refinement: l.ref(refinement),
		claims: l.ref(claims),
		attribute,
		through: { kind: "claim" }
	})
})

/**
 * `g.scopeThrough(TimebackUser, Session, "sub", ClerkAccount, (a) => [a.clerk, a.person])`: every attribute of refinement
 * TimebackUser equals the `person` of the one ClerkAccount row whose `clerk`, its key, equals the claim `Session.sub`.
 */
export const scopeThrough = <C extends Heading, H extends Heading>(
	refinement: Refinement<string, Ty, never>,
	claims: Claims<C, string>,
	attribute: keyof C & string,
	mapping: Relation<string, H, "insertOnly" | "mutable">,
	columns: (row: Row<H>) => readonly [Field<Ty, keyof H & string>, Field<Ty, keyof H & string>]
): Scope => {
	const span = here()
	const [source, target] = columns(mapping.row)
	return {
		span,
		refusals: [source, target].flatMap((f) =>
			refusedWhen(
				!Object.values(mapping.row).includes(f),
				"GZ0103",
				span,
				`a scope through ${mapping.name} names ${f.attribute}, an attribute of another relation`
			)
		),
		scope: (l) => ({
			refinement: l.ref(refinement),
			claims: l.ref(claims),
			attribute,
			through: {
				kind: "mapping",
				relation: l.ref(mapping),
				source: source.attribute,
				target: target.attribute
			}
		})
	}
}

/**
 * `g.principal("author", Qti, [Session], [itemsByStandard], [align], [], [], [g.policy(Item, g.allTuples)], [], [])`: its
 * policies and scope rules state the rows it reaches; `opens` the layers whose relations its programs touch and no rule
 * covers, reached at every tuple. Any other touched relation is refused at the program.
 */
export const principal = (
	name: string,
	layer: ReadLayer<string>,
	claims: ReadonlyArray<Claims<Heading, string>>,
	readable: ReadonlyArray<AnyProgram | AnyRelation>,
	updates: ReadonlyArray<AnyProgram | RequestOf>,
	releases: ReadonlyArray<Release>,
	hiddenReads: ReadonlyArray<AnyRelation>,
	policies: ReadonlyArray<Policy>,
	scopes: ReadonlyArray<Scope>,
	opens: ReadonlyArray<ReadLayer<string>>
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
			[...policies.flatMap((p) => p.refusals), ...scopes.flatMap((s) => s.refusals)],
			lowers((l) => ({
				kind: "principal",
				node: l.spanned(
					{
						name,
						claims: claims.map((c) => l.ref(c)),
						reads: readable.map((r) => l.ref(r)),
						updates: updates.flatMap((u) => (isRequest(u) ? [] : [l.ref(u)])),
						requests: [...new Set(updates.flatMap((u) => (isRequest(u) ? [u.root.name] : [])))],
						releases: releases.map((r) => ({ relation: l.ref(r.relation), kind: r.kind })),
						hiddenReads: hiddenReads.map((r) => l.ref(r)),
						scopes: scopes.map((s) => l.spanned(s.scope(l), s.span)),
						opens: opens.map((o) => o.info.name)
					},
					span
				),
				policies: policies.map((p) =>
					l.spanned({ principal: name, relation: l.ref(p.relation), rows: p.rows(l) }, p.span)
				)
			}))
		)
	}
}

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
 * Maximum `statement_timeout` PostgreSQL accepts in milliseconds (`INT_MAX` in `guc_parameters.dat`).
 *
 * @limitKind published
 * @owner PostgreSQL 19 (src/backend/utils/misc/guc_parameters.dat statement_timeout)
 * @unit milliseconds
 * @scope one PostgreSQL statement_timeout GUC value
 * @source PostgreSQL 19.0 src/backend/utils/misc/guc_parameters.dat: statement_timeout type int, GUC_UNIT_MS, max INT_MAX (2147483647)
 */
const pgMaxStatementTimeoutMillis = 2_147_483_647

/**
 * A psql login: a login for a person at a psql prompt (or an MCP endpoint's SQL tool), reading as each of its
 * principals (at least one) reads, opening at most `connections` sessions at once, and enforcing
 * `statementTimeoutMillis` on each session via `ALTER ROLE ... SET statement_timeout`.
 */
export const psqlLogin = (
	name: string,
	layer: ReadLayer<string>,
	principals: readonly [Principal, ...Array<Principal>],
	connections: number,
	statementTimeoutMillis: number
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
			[
				...refusedWhen(
					!Number.isSafeInteger(connections) || connections < 1,
					"GZ0102",
					span,
					"a psql login holds at least one connection"
				),
				...refusedWhen(
					!Number.isSafeInteger(statementTimeoutMillis) ||
						statementTimeoutMillis < 1 ||
						statementTimeoutMillis > pgMaxStatementTimeoutMillis,
					"GZ0102",
					span,
					`a psql login's statementTimeoutMillis is a positive integer of at most ${String(pgMaxStatementTimeoutMillis)} milliseconds`
				)
			],
			lowers((l) => ({
				kind: "psqlLogin",
				node: l.spanned(
					{
						name,
						principals: [l.ref(first), ...rest.map((p) => l.ref(p))],
						connections,
						statementTimeoutMillis
					},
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
export const watch = (name: string, watched: AnyQueryProgram, freshnessMillis: number): Watch => {
	const span = here()
	return {
		name,
		decl: reads(
			"watch",
			watched.layer,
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
				node: l.spanned({ name, query: l.ref(watched), freshnessMillis }, span)
			}))
		)
	}
}

/** The closed vocabulary of asymptotic growth ceilings for `g.actionBudget`. */
export const MaxGrowth: { readonly [G in D.MaxGrowth]: G } = {
	const: "const",
	log: "log",
	outputSeek: "outputSeek",
	linear: "linear",
	logLinear: "logLinear",
	superLinear: "superLinear"
}

/** The closed vocabulary of advisory lock-scope ceilings for `g.actionBudget`. */
export const LockScope: { readonly [S in D.LockScope]: S } = {
	keyedOnly: "keyedOnly",
	allowWholeRelation: "allowWholeRelation"
}

/** The static cost and lock-scope limits of an action budget (`g.actionBudget`), all required. */
export interface ActionBudgetLimits {
	readonly maxTrips: number
	readonly maxIndexSeeks: number
	readonly maxHeapFetches: number
	readonly maxGrowth: D.MaxGrowth
	readonly maxUnboundedPasses: number
	readonly maxMaterializations: number
	readonly maxStatements: number
	readonly lockScope: D.LockScope
}

/** An action budget law (`g.actionBudget`): exported from a schema module alongside the program it bounds. */
export interface ActionBudget extends Decl {
	readonly name: string
}

const budgetCountRefusal = (
	name: string,
	field: string,
	value: number,
	span: SourceSpan
): ReadonlyArray<Refusal> =>
	refusedWhen(
		!Number.isSafeInteger(value) || value < 0,
		"GZ0102",
		span,
		`action budget ${name}'s ${field} is a non-negative safe integer`
	)

/**
 * `g.actionBudget("hotPath", getStudent, { maxTrips: 1, maxIndexSeeks: 1, maxHeapFetches: 1, maxGrowth: "log",
 * maxUnboundedPasses: 0, maxMaterializations: 0, maxStatements: 1, lockScope: "keyedOnly" })`:
 * declares a compile-time cost and lock-scope law over a named `Query`, `Snapshot`, or `UpdateProgram`.
 * Refuses compilation with `GZ0311` (`ActionBudgetExceeded`) when any limit is exceeded or when `lockScope` is
 * `"keyedOnly"` and `RobustPlan` assigns a whole-table `RelationLock`.
 */
export const actionBudget = (
	name: string,
	program: AnyProgram,
	limits: ActionBudgetLimits
): ActionBudget => {
	const span = here()
	return {
		name,
		decl: reads(
			"constraint",
			program.layer,
			name,
			span,
			[
				...budgetCountRefusal(name, "maxTrips", limits.maxTrips, span),
				...budgetCountRefusal(name, "maxIndexSeeks", limits.maxIndexSeeks, span),
				...budgetCountRefusal(name, "maxHeapFetches", limits.maxHeapFetches, span),
				...budgetCountRefusal(name, "maxUnboundedPasses", limits.maxUnboundedPasses, span),
				...budgetCountRefusal(name, "maxMaterializations", limits.maxMaterializations, span),
				...budgetCountRefusal(name, "maxStatements", limits.maxStatements, span)
			],
			lowers((l) => ({
				kind: "constraint",
				node: l.spanned(
					{
						name,
						disclosure: "hidden",
						rule: {
							kind: "actionBudget",
							lockScope: limits.lockScope,
							maxGrowth: limits.maxGrowth,
							maxHeapFetches: limits.maxHeapFetches,
							maxIndexSeeks: limits.maxIndexSeeks,
							maxMaterializations: limits.maxMaterializations,
							maxStatements: limits.maxStatements,
							maxTrips: limits.maxTrips,
							maxUnboundedPasses: limits.maxUnboundedPasses,
							program: l.ref(program)
						}
					},
					span
				)
			}))
		)
	}
}

/** What a root isolation law (`g.noForeignRoot`) targets: one program, or every program served by a principal. */
export type ForeignRootTarget =
	| { readonly kind: "program"; readonly program: AnyProgram }
	| { readonly kind: "principal"; readonly principal: Principal }

/** Targets a single `Query`, `Snapshot`, or `UpdateProgram` in `g.noForeignRoot`. */
export const forProgram = (program: AnyProgram): ForeignRootTarget => ({
	kind: "program",
	program
})

/** Targets every program served by `actor` in `g.noForeignRoot`. */
export const forPrincipal = (actor: Principal): ForeignRootTarget => ({
	kind: "principal",
	principal: actor
})

/** A root isolation law (`g.noForeignRoot`): exported from a schema module alongside the program or principal it isolates. */
export interface NoForeignRoot extends Decl {
	readonly name: string
}

/**
 * `g.noForeignRoot("localHotPath", g.forProgram(getStudent))` or
 * `g.noForeignRoot("studentIsolation", g.forPrincipal(student))`:
 * forbids any direct or transitive reach into any `g.import` foreign-root relation from the target program or
 * principal (direct reads, nested children, derived relations, lets, guards, read-backs, outcome arms, outgoing
 * cross-root foreign keys, commit-time law probes, and triggered stored-derived maintenance).
 * Refuses compilation with `GZ1112` (`ForeignRootRead`) naming the rule, target, imported relation, publisher root,
 * and reach path.
 */
export const noForeignRoot = (name: string, target: ForeignRootTarget): NoForeignRoot => {
	const span = here()
	const layer = target.kind === "program" ? target.program.layer : target.principal.layer
	return {
		name,
		decl: reads(
			"constraint",
			layer,
			name,
			span,
			[],
			lowers((l) => ({
				kind: "constraint",
				node: l.spanned(
					{
						name,
						disclosure: "hidden",
						rule: {
							kind: "noForeignRoot",
							target:
								target.kind === "program"
									? { kind: "program", program: l.ref(target.program) }
									: { kind: "principal", principal: l.ref(target.principal) }
						}
					},
					span
				)
			}))
		)
	}
}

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

/** A deploy-time setting bound at mount to an origin, named by its identifier (`g.cspSetting("mediaOrigin")`). */
export interface CspSetting {
	readonly cspSetting: string
}

/** `g.cspSetting("mediaOrigin")`: a CSP origin bound by the mount's settings at deploy. */
export const cspSetting = (name: string): CspSetting => ({ cspSetting: name })

/** One entry of an app's CSP list: an origin URL literal or a deploy-time setting (`g.cspSetting`). */
export type CspEntry = string | CspSetting

/** An app's CSP lists as authored: each list accepts literal origins and deploy-time settings (`g.cspSetting`). */
export interface CspSources {
	readonly connect: ReadonlyArray<CspEntry>
	readonly resource: ReadonlyArray<CspEntry>
	readonly frame: ReadonlyArray<CspEntry>
	readonly baseUri: ReadonlyArray<CspEntry>
}

const splitCsp = (
	entries: ReadonlyArray<CspEntry>
): { readonly origins: ReadonlyArray<string>; readonly settings: ReadonlyArray<string> } => ({
	origins: entries.flatMap((entry) => (typeof entry === "string" ? [entry] : [])),
	settings: entries.flatMap((entry) => (typeof entry === "string" ? [] : [entry.cspSetting]))
})

/**
 * An MCP App view (SEP-1865): its name, its HTML document (its bytes as its build wrote them, in the description as their
 * one base64 spelling), its content security policy and its border, and its refusals.
 */
export interface AppResource {
	readonly app: Extract<D.McpResource, { readonly kind: "app" }>
	readonly refusals: ReadonlyArray<Refusal>
}

/**
 * `g.appResource("align", html, { connect: [], resource: [], frame: [], baseUri: [] }, g.prefersBorder)`: `html` is the
 * built document's bytes (a bundler's output file as read, never a string, so nothing normalizes it); bytes that are
 * not well-formed UTF-8 are refused GZ0102 at this call, since the edge serves the document as text.
 */
export const appResource = (
	name: string,
	html: Uint8Array,
	csp: CspSources,
	border: Border
): AppResource => {
	const connect = splitCsp(csp.connect)
	const resource = splitCsp(csp.resource)
	const frame = splitCsp(csp.frame)
	const baseUri = splitCsp(csp.baseUri)
	return {
		app: {
			kind: "app",
			name,
			html: html.toBase64(),
			csp: {
				connect: connect.origins,
				connectSettings: connect.settings,
				resource: resource.origins,
				resourceSettings: resource.settings,
				frame: frame.origins,
				frameSettings: frame.settings,
				baseUri: baseUri.origins,
				baseUriSettings: baseUri.settings
			},
			border: border.border
		},
		refusals: refusedWhen(
			utf8Text(html) === undefined,
			"GZ0102",
			here(),
			`app ${JSON.stringify(name)}'s document is not well-formed UTF-8`
		)
	}
}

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
 * Either `tools` or `sqlTools` must be non-empty (a SQL-only door passes `[]` for `tools` and at least one SQL tool).
 */
export const mcp = <const Ts extends ReadonlyArray<Tool>>(
	name: string,
	layer: ReadLayer<string>,
	title: string,
	description: string,
	apps: Apps,
	tools: Ts,
	sqlTools: Ts extends readonly [Tool, ...ReadonlyArray<Tool>]
		? ReadonlyArray<SqlTool>
		: readonly [SqlTool, ...Array<SqlTool>],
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
	const wordings: ReadonlyArray<readonly [string, string]> = [
		["title", title],
		["description", description],
		...tools.flatMap((t): ReadonlyArray<readonly [string, string]> => [
			[`tool ${JSON.stringify(t.title)}'s title`, t.title],
			...(t.confirm.kind === "elicit"
				? [
						[`tool ${JSON.stringify(t.title)}'s confirmation message`, t.confirm.message] as const,
						...t.confirm.fields.flatMap((f): ReadonlyArray<readonly [string, string]> => [
							[`field ${JSON.stringify(f.name)}'s title`, f.title],
							[`field ${JSON.stringify(f.name)}'s description`, f.description],
							...(f.kind === "choice"
								? f.options.map(
										(o) => [`option ${JSON.stringify(o.value)}'s title`, o.title] as const
									)
								: [])
						])
					]
				: [])
		])
	]
	const wordingRefusals = wordings.flatMap(([what, text]) =>
		refusedWhen(
			text === "",
			"GZ0102",
			span,
			`endpoint ${name}'s ${what} is empty: wording a person reads states something`
		)
	)
	const emptyRefusals = refusedWhen(
		tools.length === 0 && sqlTools.length === 0,
		"GZ0102",
		span,
		`endpoint ${name} holds at least one tool or SQL tool`
	)
	return {
		name,
		decl: reads(
			"endpoint",
			layer.info,
			name,
			span,
			[
				...emptyRefusals,
				...nameRefusals,
				...budgetRefusals,
				...confirmRefusals,
				...wordingRefusals,
				...distinctViews.flatMap((v) => v.refusals)
			],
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
							tools: tools.map(toolOf),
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
export const PUT: Method<"PUT"> = { method: "PUT" }
export const PATCH: Method<"PATCH"> = { method: "PATCH" }
export const DELETE: Method<"DELETE"> = { method: "DELETE" }

/** The numeric HTTP success status codes a route may declare. */
export type SuccessStatusCode = 200 | 201 | 202 | 204

const statusToDesc = (code: SuccessStatusCode): D.SuccessStatus => {
	switch (code) {
		case 200:
			return "200"
		case 201:
			return "201"
		case 202:
			return "202"
		case 204:
			return "204"
	}
}

/** The types a path segment's text can state: a primitive but a search document, a refinement, an enumeration value. */
type Prim<K extends string> = readonly ["prim", K]

type PathTy =
	| readonly ["prim", string]
	| readonly ["refinement", string, Ty]
	| readonly ["enum", string, "ordered" | "unordered"]

/** A scalar parameter of a route's program as a path or query segment handle, its text binding it. */
export interface PathParam<K extends string, T extends Ty> {
	readonly pathParam: K
	readonly ty: T
}

/** A segment of a path: its literal text, or a parameter of the route's program. */
export type Segment = string | PathParam<string, Ty>

/** A program's scalar parameters of a path type, as handles: what a route's path or query binds. */
export type PathParams<P extends ParamSpecs> = {
	readonly [K in keyof P & string as PathKey<K, P[K]>]: P[K] extends FieldType<infer T>
		? PathParam<K, T>
		: never
}

/** `K` where its spec is a field type of a path type, none otherwise. */
type PathKey<K extends string, Spec> =
	Spec extends FieldType<infer T> ? (T extends PathTy ? K : never) : never

/** Non-path parameters of a program (such as relation or search parameters), which GET can never bind. */
type NonPathParamKeys<P extends ParamSpecs> = Exclude<
	keyof P & string,
	keyof PathParams<P> & string
>

type Bound<S> =
	S extends ReadonlyArray<infer X> ? (X extends PathParam<infer K, Ty> ? K : never) : never

type TwiceIn<S> = S extends readonly [infer X, ...infer Rest]
	? X extends PathParam<infer K, Ty>
		? K extends Bound<Rest>
			? K | TwiceIn<Rest>
			: TwiceIn<Rest>
		: TwiceIn<Rest>
	: never

/** A GET cannot serve a program with a relation or search parameter, which neither path nor query can bind. */
type GetUnbindable<M, P extends ParamSpecs> = M extends "GET" ? NonPathParamKeys<P> : never

/**
 * What a path must also be: nothing more where it binds each parameter at most once and, for a GET, the program has no
 * non-path parameter (relation or search); otherwise a member naming what it misses, so tsc refuses it.
 */
export type PathCheck<M, P extends ParamSpecs, S> = [TwiceIn<S> | GetUnbindable<M, P>] extends [
	never
]
	? unknown
	: {
			readonly "a route binds each scalar parameter at most once": TwiceIn<S> | GetUnbindable<M, P>
		}

/** One URL query parameter bound to a scalar parameter of a route's program. */
export interface RouteQueryParam<Name extends string, Param extends string> {
	readonly routeQueryParam: true
	readonly name: Name
	readonly param: Param
	readonly handle: PathParam<Param, Ty>
	readonly presence: D.QueryPresence
}

/** `g.queryParam(p.q)`: a required URL query parameter whose URL key matches the parameter's name. */
export const queryParam = <K extends string, T extends Ty>(
	param: PathParam<K, T>
): RouteQueryParam<K, K> => ({
	routeQueryParam: true,
	name: param.pathParam,
	param: param.pathParam,
	handle: param,
	presence: { kind: "required" }
})

/** `g.queryParamAs("q", p.queryText)`: a required URL query parameter under URL key `name`. */
export const queryParamAs = <const N extends string, K extends string, T extends Ty>(
	name: N,
	param: PathParam<K, T>
): RouteQueryParam<N, K> => ({
	routeQueryParam: true,
	name,
	param: param.pathParam,
	handle: param,
	presence: { kind: "required" }
})

/** `g.queryDefault(p.cursor, "")`: a URL query parameter whose declared default text applies when absent from the URL. */
export const queryDefault = <K extends string, T extends Ty>(
	param: PathParam<K, T>,
	value: string
): RouteQueryParam<K, K> => ({
	routeQueryParam: true,
	name: param.pathParam,
	param: param.pathParam,
	handle: param,
	presence: { kind: "defaulted", value }
})

/** `g.queryDefaultAs("c", p.cursor, "")`: a defaulted URL query parameter under URL key `name`. */
export const queryDefaultAs = <const N extends string, K extends string, T extends Ty>(
	name: N,
	param: PathParam<K, T>,
	value: string
): RouteQueryParam<N, K> => ({
	routeQueryParam: true,
	name,
	param: param.pathParam,
	handle: param,
	presence: { kind: "defaulted", value }
})

type QueryBound<Qs> =
	Qs extends ReadonlyArray<infer Q>
		? Q extends RouteQueryParam<string, infer K>
			? K
			: never
		: never

type QueryNames<Qs> =
	Qs extends ReadonlyArray<infer Q>
		? Q extends RouteQueryParam<infer N, string>
			? N
			: never
		: never

type QueryParamTwice<Qs> = Qs extends readonly [infer Q, ...infer Rest]
	? Q extends RouteQueryParam<string, infer K>
		? K extends QueryBound<Rest>
			? K | QueryParamTwice<Rest>
			: QueryParamTwice<Rest>
		: QueryParamTwice<Rest>
	: never

type QueryNameTwice<Qs> = Qs extends readonly [infer Q, ...infer Rest]
	? Q extends RouteQueryParam<infer N, string>
		? N extends QueryNames<Rest>
			? N | QueryNameTwice<Rest>
			: QueryNameTwice<Rest>
		: QueryNameTwice<Rest>
	: never

/** Checks that `.query(...)` binds no parameter twice and declares no URL query key twice. */
export type QueryCheck<AlreadyBound extends string, AlreadyNames extends string, Qs> = [
	| (QueryBound<Qs> & AlreadyBound)
	| QueryParamTwice<Qs>
	| (QueryNames<Qs> & AlreadyNames)
	| QueryNameTwice<Qs>
] extends [never]
	? unknown
	: {
			readonly "each query parameter name and bound parameter is distinct":
				| (QueryBound<Qs> & AlreadyBound)
				| QueryParamTwice<Qs>
				| (QueryNames<Qs> & AlreadyNames)
				| QueryNameTwice<Qs>
		}

/** A static declarative HTTP cache policy (`noStore`, `noCache`, `privateMaxAge`, or `immutable`). */
export interface CacheNoStore {
	readonly routeCache: { readonly kind: "noStore" }
	readonly refusals: ReadonlyArray<Refusal>
}

export interface StaticRouteCache {
	readonly routeCache:
		| { readonly kind: "noStore" }
		| { readonly kind: "noCache" }
		| { readonly kind: "privateMaxAge"; readonly seconds: number }
		| { readonly kind: "immutable" }
	readonly refusals: ReadonlyArray<Refusal>
}

/** `Cache-Control: private, no-store` (default for write routes). */
export const cacheNoStore: CacheNoStore = { routeCache: { kind: "noStore" }, refusals: [] }

/** `Cache-Control: private, no-cache` with `Vary: authorization` (default for GET routes). */
export const cacheNoCache: StaticRouteCache = { routeCache: { kind: "noCache" }, refusals: [] }

/** `Cache-Control: private, max-age=<seconds>` with `Vary: authorization` (GET routes only). */
export const cachePrivateMaxAge = (seconds: number): StaticRouteCache => ({
	routeCache: { kind: "privateMaxAge", seconds },
	refusals: refusedWhen(
		!Number.isSafeInteger(seconds) || seconds < 1,
		"GZ0102",
		here(),
		"cachePrivateMaxAge seconds is a positive safe integer"
	)
})

/** `Cache-Control: private, max-age=31536000, immutable` with `Vary: authorization` (GET routes only). */
export const cacheImmutable: StaticRouteCache = { routeCache: { kind: "immutable" }, refusals: [] }

/** Where a 1-RTT conditional GET validator reads its stamp and matched boolean fields. */
export interface ValidatorSpec {
	readonly target: D.ValidatorTarget
	readonly stampField: string
	readonly matchedField: string
	readonly refusals: ReadonlyArray<Refusal>
}

/** `g.bodyValidator("validator", "stamp", "matched")`: reads stamp and matched fields from a named `One` snapshot body. */
export const bodyValidator = (
	body: string,
	stampField: string,
	matchedField: string
): ValidatorSpec => {
	const span = here()
	return {
		target: { kind: "body", body },
		stampField,
		matchedField,
		refusals: [
			...refusedWhen(body === "", "GZ0102", span, "validator body name is non-empty"),
			...refusedWhen(stampField === "", "GZ0102", span, "validator stampField name is non-empty"),
			...refusedWhen(
				matchedField === "",
				"GZ0102",
				span,
				"validator matchedField name is non-empty"
			)
		]
	}
}

/** `g.rowValidator("stamp", "matched")`: reads stamp and matched fields from a `One` query's row. */
export const rowValidator = (stampField: string, matchedField: string): ValidatorSpec => {
	const span = here()
	return {
		target: { kind: "row" },
		stampField,
		matchedField,
		refusals: [
			...refusedWhen(stampField === "", "GZ0102", span, "validator stampField name is non-empty"),
			...refusedWhen(
				matchedField === "",
				"GZ0102",
				span,
				"validator matchedField name is non-empty"
			)
		]
	}
}

/** Ensures a header-bound parameter is not already bound in path, query, or another header. */
export type HeaderParamCheck<AlreadyBound extends string, K extends string> = [
	K & AlreadyBound
] extends [never]
	? unknown
	: { readonly "parameter is already bound on this route": K & AlreadyBound }

/** The description fields shared by complete and in-progress HTTP routes. */
export interface RouteBase {
	readonly method: D.Route["method"]
	readonly path: D.NonEmpty<D.PathSegment>
	readonly routeQuery: ReadonlyArray<D.QueryParam>
	readonly routeStatus: D.SuccessStatus
	readonly routeCache: D.RouteCache
	readonly routeIfMatch: D.IfMatch
	readonly program: AnyProgram
	readonly refusals: ReadonlyArray<Refusal>
}

/** A complete HTTP route ready for `g.http(...)`: a GET has every parameter of its program bound. */
export interface Route extends RouteBase {
	readonly routeComplete: true
}

/** Fluent immutable modifiers on a route: `.query(...)`, `.status(...)`, `.cache(...)`, `.validator(...)`, `.ifMatch(...)`. */
export interface RouteMethods<
	M extends D.Route["method"],
	P extends ParamSpecs,
	BoundKeys extends string,
	QNames extends string
> {
	readonly query: <const Qs extends ReadonlyArray<RouteQueryParam<string, string>>>(
		params: (p: PathParams<P>) => Qs & QueryCheck<BoundKeys, QNames, Qs>
	) => BuiltRoute<M, P, BoundKeys | QueryBound<Qs>, QNames | QueryNames<Qs>>
	readonly status: (
		code: M extends "GET" ? 200 : SuccessStatusCode
	) => BuiltRoute<M, P, BoundKeys, QNames>
	readonly cache: (
		policy: M extends "GET" ? StaticRouteCache : CacheNoStore
	) => BuiltRoute<M, P, BoundKeys, QNames>
	readonly validator: M extends "GET"
		? <K extends string, T extends Ty>(
				param: (p: PathParams<P>) => PathParam<K, T> & HeaderParamCheck<BoundKeys, K>,
				spec: ValidatorSpec
			) => BuiltRoute<M, P, BoundKeys | K, QNames>
		: (never: {
				readonly "validator is allowed on GET routes alone": M
			}) => BuiltRoute<M, P, BoundKeys, QNames>
	readonly ifMatch: M extends "GET"
		? (never: {
				readonly "ifMatch is allowed on write methods alone": M
			}) => BuiltRoute<M, P, BoundKeys, QNames>
		: <K extends string, T extends Ty>(
				param: (p: PathParams<P>) => PathParam<K, T> & HeaderParamCheck<BoundKeys, K>
			) => BuiltRoute<M, P, BoundKeys | K, QNames>
}

/** A route built by `g.route(...)` and its fluent modifiers: assignable to `Route` once every GET parameter is bound. */
export type BuiltRoute<
	M extends D.Route["method"],
	P extends ParamSpecs,
	BoundKeys extends string,
	QNames extends string
> = RouteMethods<M, P, BoundKeys, QNames> &
	(M extends "GET"
		? [Exclude<keyof P & string, BoundKeys>] extends [never]
			? Route
			: RouteBase & {
					readonly "a GET binds every parameter once": Exclude<keyof P & string, BoundKeys>
				}
		: Route)

const segmentOf = (s: Segment): D.PathSegment =>
	typeof s === "string" ? { kind: "literal", text: s } : { kind: "param", name: s.pathParam }

interface RouteDraft<M extends D.Route["method"], P extends ParamSpecs> {
	readonly span: SourceSpan
	readonly method: M
	readonly program: Program<P>
	readonly handles: ReadonlyArray<readonly [string, PathParam<string, Ty>]>
	readonly path: D.NonEmpty<D.PathSegment>
	readonly pathBound: ReadonlyArray<string>
	readonly query: ReadonlyArray<D.QueryParam>
	readonly status: D.SuccessStatus
	readonly cache: D.RouteCache
	readonly ifMatch: D.IfMatch
	readonly baseRefusals: ReadonlyArray<Refusal>
}

const routeRefusalsOf = <M extends D.Route["method"], P extends ParamSpecs>(
	draft: RouteDraft<M, P>
): ReadonlyArray<Refusal> => {
	const headerBound: ReadonlyArray<string> = [
		...(draft.cache.kind === "validator" ? [draft.cache.ifNoneMatchParam] : []),
		...(draft.ifMatch.kind === "param" ? [draft.ifMatch.name] : [])
	]
	const allBound = [...draft.pathBound, ...draft.query.map((q) => q.param), ...headerBound]
	const names = Object.keys(draft.program.params)
	return [
		...draft.baseRefusals,
		...draft.query.flatMap((q, i) => [
			...refusedWhen(
				q.name === "",
				"GZ0102",
				draft.span,
				"a query parameter's URL name is non-empty"
			),
			...refusedWhen(
				draft.query.some((o, j) => j < i && o.name === q.name),
				"GZ0104",
				draft.span,
				`a route binds query parameter ${JSON.stringify(q.name)} twice`
			)
		]),
		...allBound.flatMap((b, i) =>
			refusedWhen(
				allBound.indexOf(b) < i,
				"GZ0104",
				draft.span,
				`a route binds parameter ${b} twice`
			)
		),
		...(draft.method === "GET"
			? [
					...names.flatMap((n) =>
						refusedWhen(
							!allBound.includes(n),
							"GZ0103",
							draft.span,
							`a GET route leaves parameter ${n} of its program unbound`
						)
					),
					...refusedWhen(
						draft.status !== "200",
						"GZ0103",
						draft.span,
						`a GET route answers HTTP 200, not ${draft.status}`
					),
					...refusedWhen(
						draft.ifMatch.kind === "param",
						"GZ0103",
						draft.span,
						"a GET route cannot bind If-Match"
					)
				]
			: refusedWhen(
					draft.cache.kind !== "noStore",
					"GZ0103",
					draft.span,
					`a ${draft.method} route allows only cacheNoStore`
				))
	]
}

const makeBuiltRoute = <
	M extends D.Route["method"],
	P extends ParamSpecs,
	BoundKeys extends string,
	QNames extends string
>(
	draft: RouteDraft<M, P>
): BuiltRoute<M, P, BoundKeys, QNames> => {
	const handleValues: ReadonlyArray<unknown> = draft.handles.map(([, h]) => h)
	const validatorFn = <K extends string, T extends Ty>(
		param: (p: PathParams<P>) => PathParam<K, T> & HeaderParamCheck<BoundKeys, K>,
		spec: ValidatorSpec
	): BuiltRoute<M, P, BoundKeys | K, QNames> => {
		const chosen = param(recordAs(Object.fromEntries(draft.handles)))
		const foreign = refusedWhen(
			!handleValues.includes(chosen),
			"GZ0103",
			draft.span,
			`validator parameter ${chosen.pathParam} is no parameter of the route's program`
		)
		return makeBuiltRoute({
			...draft,
			cache: {
				kind: "validator",
				ifNoneMatchParam: chosen.pathParam,
				target: spec.target,
				stampField: spec.stampField,
				matchedField: spec.matchedField
			},
			baseRefusals: [...draft.baseRefusals, ...foreign, ...spec.refusals]
		})
	}
	const ifMatchFn = <K extends string, T extends Ty>(
		param: (p: PathParams<P>) => PathParam<K, T> & HeaderParamCheck<BoundKeys, K>
	): BuiltRoute<M, P, BoundKeys | K, QNames> => {
		const chosen = param(recordAs(Object.fromEntries(draft.handles)))
		const foreign = refusedWhen(
			!handleValues.includes(chosen),
			"GZ0103",
			draft.span,
			`If-Match parameter ${chosen.pathParam} is no parameter of the route's program`
		)
		return makeBuiltRoute({
			...draft,
			ifMatch: { kind: "param", name: chosen.pathParam },
			baseRefusals: [...draft.baseRefusals, ...foreign]
		})
	}
	const built: Route & RouteMethods<M, P, BoundKeys, QNames> = {
		routeComplete: true,
		method: draft.method,
		path: draft.path,
		routeQuery: draft.query,
		routeStatus: draft.status,
		routeCache: draft.cache,
		routeIfMatch: draft.ifMatch,
		program: draft.program,
		refusals: routeRefusalsOf(draft),
		query: (make) => {
			const added = make(recordAs(Object.fromEntries(draft.handles)))
			const foreignRefusals = added.flatMap((q) =>
				refusedWhen(
					!handleValues.includes(q.handle),
					"GZ0103",
					draft.span,
					`query parameter ${q.param} is no parameter of the route's program`
				)
			)
			const nextQuery: ReadonlyArray<D.QueryParam> = [
				...draft.query,
				...added.map((q) => ({ name: q.name, param: q.param, presence: q.presence }))
			]
			return makeBuiltRoute({
				...draft,
				query: nextQuery,
				baseRefusals: [...draft.baseRefusals, ...foreignRefusals]
			})
		},
		status: (code) =>
			makeBuiltRoute({
				...draft,
				status: statusToDesc(code)
			}),
		cache: (caching) =>
			makeBuiltRoute({
				...draft,
				cache: caching.routeCache,
				baseRefusals: [...draft.baseRefusals, ...caching.refusals]
			}),
		validator: recordAs(validatorFn),
		ifMatch: recordAs(ifMatchFn)
	}
	return recordAs(built)
}

/**
 * `g.route(g.GET, orderById, (p) => ["orders", p.order])`: a path of literal texts (none empty, none holding `/`) and
 * scalar parameters of the program. Chain `.query(...)`, `.status(201 | 202 | 204)`, `.cache(...)`, `.validator(...)`,
 * and `.ifMatch(...)` to declare query parameters, status codes, caching, and conditional headers.
 */
export const route = <
	M extends D.Route["method"],
	P extends ParamSpecs,
	const S extends readonly [Segment, ...Array<Segment>]
>(
	method: Method<M>,
	program: Program<P>,
	path: (params: PathParams<P>) => S & PathCheck<M, P, S>
): BuiltRoute<M, P, Bound<S>, never> => {
	const span = here()
	const handles: ReadonlyArray<readonly [string, PathParam<string, Ty>]> = Object.entries(
		program.params
	).flatMap(([name, spec]) =>
		"ty" in spec ? [[name, { pathParam: name, ty: spec.ty }] as const] : []
	)
	const handleValues: ReadonlyArray<unknown> = handles.map(([, h]) => h)
	const [first, ...rest] = path(recordAs(Object.fromEntries(handles)))
	const segments = [first, ...rest]
	const pathBound = segments.flatMap((s) => (typeof s === "string" ? [] : [s.pathParam]))
	const baseRefusals = segments.flatMap((s) =>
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
	)
	return makeBuiltRoute<M, P, Bound<S>, never>({
		span,
		method: method.method,
		program,
		handles,
		path: [segmentOf(first), ...rest.map(segmentOf)],
		pathBound,
		query: [],
		status: "200",
		cache: method.method === "GET" ? { kind: "noCache" } : { kind: "noStore" },
		ifMatch: { kind: "none" },
		baseRefusals
	})
}

/** `g.http("api", Shop, Web, Buyer, [g.route(g.GET, myOrders, () => ["orders"])])`. */
export const http = (
	name: string,
	layer: ReadLayer<string>,
	login: LoginRole,
	actor: Principal,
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
					cache: r.routeCache,
					ifMatch: r.routeIfMatch,
					method: r.method,
					path: r.path,
					program: l.ref(r.program),
					query: r.routeQuery,
					status: r.routeStatus
				})
				return {
					kind: "endpoint",
					node: l.spanned(
						{
							kind: "http",
							name,
							loginRole: l.ref(login),
							principal: l.ref(actor),
							routes: [routeOf(first), ...rest.map(routeOf)]
						},
						span
					)
				}
			})
		)
	}
}

export type { Read, Rules }
