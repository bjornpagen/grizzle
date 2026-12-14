/**
 * Programs and access: what names the layer it reads as its argument, and belongs to it (value.ts Locus
 * `reads`). Queries (`g.query("recordedForm", Published)`), update programs, principals and their policies, login roles,
 * psql logins, watches and endpoints. Every option is a value (`g.call`, `g.GET`, `g.guarded`), never a string.
 */

import { recordAs } from "#schema/claim.ts"
import type * as D from "#schema/desc.ts"
import {
	type Finish,
	noParams,
	type ParamSpec,
	type Params,
	type ParamsOf,
	type ReadScope,
	paramsOf,
	type Read,
	type ReadLayer,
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
import { type Joins, joinsOf } from "#schema/rule.ts"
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
	foreignContexts,
	foreignFields,
	type Row,
	rowOfHeading,
	type SchemaInfo,
	thenLower,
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

/** A query's start: its parameters, then its first rule; or its first rule, with no parameters. */
export interface QueryStart<N extends string> {
	readonly params: <const P extends ParamSpecs>(
		params: P
	) => {
		readonly rule: <Tags extends object>(
			body: RuleBody<N, P, Tags>
		) => Rules<N, P, Tags, QueryProgram<P>>
	}
	readonly rule: <Tags extends object>(
		body: RuleBody<N, NoParams, Tags>
	) => Rules<N, NoParams, Tags, QueryProgram<NoParams>>
}

const queryStart = <N extends string>(
	name: string,
	layer: ReadLayer<N>,
	cardinality: D.Query["cardinality"]
): QueryStart<N> => {
	const span = here()
	const finishing =
		<P extends ParamSpecs>(specs: P, params: Params<P>): Finish<QueryProgram<P>> =>
		(e) => ({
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
					node: l.spanned({ name, cardinality, params: params.lower(l), body }, span)
				}))
			)
		})
	const start = <P extends ParamSpecs>(specs: P, params: Params<P>) => ({
		rule: <Tags extends object>(body: RuleBody<N, P, Tags>) =>
			rulesOf<N, P, Tags, QueryProgram<P>>(
				params.scope,
				runRule(params.scope, body),
				finishing(specs, params)
			)
	})
	const none: NoParams = {}
	return {
		params: (p) => start(p, paramsOf(p, span)),
		rule: (body) => start(none, noParams).rule(body)
	}
}

/** `g.query("itemsByStandard", Qti)`: a read of many tuples over `layer`. */
export const query = <N extends string>(name: string, layer: ReadLayer<N>): QueryStart<N> =>
	queryStart(name, layer, "many")

/** A read of exactly one tuple: a call finding none is refused NotFound unless the engine proves one exists. */
export const queryOne = <N extends string>(name: string, layer: ReadLayer<N>): QueryStart<N> =>
	queryStart(name, layer, "one")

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
		guard: (row: Row<H>, joins: Joins<N>) => Expr<Bool, never>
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
							refusals: foreignContexts([tuples], scope.allowed, span, `a change of ${r.name}`),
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
				guards: ReadonlyArray<Expr<Bool, never>>,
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
							...foreignContexts([g], scope.allowed, here(), `a guard of ${r.name}`)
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
											}))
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
			...foreignContexts([predicate], [], here(), `a policy over ${r.name}`)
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

/** A psql login: a login for a person at a psql prompt, reading as each of its principals (at least one) reads. */
export const psqlLogin = (
	name: string,
	layer: ReadLayer<string>,
	principals: readonly [Principal, ...Array<Principal>]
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
			[],
			lowers((l) => ({
				kind: "psqlLogin",
				node: l.spanned({ name, principals: [l.ref(first), ...rest.map((p) => l.ref(p))] }, span)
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

/** An MCP tool: a program and the view it shows. */
export interface Tool {
	readonly program: AnyProgram
	readonly title: string
	readonly confirm: D.Confirm
	readonly ui: D.Tool["ui"]
}

export const tool = (
	program: AnyProgram,
	title: string,
	confirm: D.Confirm,
	ui: D.Tool["ui"]
): Tool => ({
	program,
	title,
	confirm,
	ui
})

/** A tool whose calls run unconfirmed. */
export const unconfirmed: D.Confirm = { kind: "none" }

/** A write tool whose every call a person confirms first, over MCP's form elicitation: its message and its fields. */
export const elicit = (message: string, fields: ReadonlyArray<D.ConfirmField>): D.Confirm => ({
	kind: "elicit",
	message,
	fields
})
export const noView: D.Tool["ui"] = { kind: "none" }
export const appView = (resource: string, visibility: D.Visibility): D.Tool["ui"] => ({
	kind: "app",
	resource,
	visibility
})
export const viewless = (visibility: D.Visibility): D.Tool["ui"] => ({
	kind: "viewless",
	visibility
})

/** `g.mcp("qti", Qti, "QTI items", Web, Author, "...", g.appsReadAndWrite, tools, resources)`. */
export const mcp = (
	name: string,
	layer: ReadLayer<string>,
	title: string,
	loginRole: LoginRole,
	principal: Principal,
	description: string,
	apps: Apps,
	tools: readonly [Tool, ...Array<Tool>],
	resources: ReadonlyArray<D.McpResource>
): Endpoint => {
	const span = here()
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
			confirmRefusals,
			lowers((l) => {
				const toolOf = (t: Tool): D.Tool => ({
					program: l.ref(t.program),
					title: t.title,
					confirm: t.confirm,
					ui: t.ui
				})
				return {
					kind: "endpoint",
					node: l.spanned(
						{
							kind: "mcp",
							name,
							title,
							loginRole: l.ref(loginRole),
							principal: l.ref(principal),
							description,
							apps: apps.apps,
							tools: [toolOf(first), ...rest.map(toolOf)],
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
export interface Method {
	readonly method: D.Route["method"]
}
export const GET: Method = { method: "GET" }
export const POST: Method = { method: "POST" }

/** An HTTP route: its method and path, and the program it calls. */
export interface Route {
	readonly method: Method
	readonly path: string
	readonly program: AnyProgram
}

export const route = (method: Method, path: string, program: AnyProgram): Route => ({
	method,
	path,
	program
})

/** `g.http("api", Shop, Web, Buyer, [g.route(g.GET, "/orders", myOrders)])`. */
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
			[],
			lowers((l) => {
				const routeOf = (r: Route): D.Route => ({
					method: r.method.method,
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
