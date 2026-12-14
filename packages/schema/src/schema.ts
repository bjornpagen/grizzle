/**
 * The schema token and its constructors: `g.schema("Qti")` is a pure value naming a schema layer, and every
 * declaration of that layer is made by one of its methods, carrying the layer's name as its `schema`, typed `S`, so a
 * reference across schemas is a tsc error. Each constructor returns a plain value holding its refusals and, where it
 * holds none, its lowering (value.ts DeclInfo); the exported ones are the schema module's declarations (desc-of.ts).
 */

import type * as D from "#schema/desc.ts"
import { installationKeyRule, isInstallationKey } from "#schema/installation.ts"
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
import type { SourceSpan } from "#schema/span.ts"
import {
	attributesOf,
	type Bool,
	type Decl,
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
	leaf,
	type Literals,
	type Lower,
	type Lowered,
	type Lowering,
	nonEmptyOf,
	paramColumnsOf,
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

/** A claims declaration's source as its builder takes it: a membership's roles may be empty until the declaration refuses it. */
export type ClaimsSourceOf =
	| Exclude<D.ClaimsSource, { readonly kind: "membership" }>
	| {
			readonly kind: "membership"
			readonly organization: string
			readonly roles: ReadonlyArray<D.MembershipRole>
	  }

/** One value of an enumerated type as an attribute's type, carrying its values. */
export interface EnumField<S extends string, N extends string> extends FieldType<
	readonly ["enum", S, N]
> {
	readonly values: ReadonlyArray<string>
}

const isEnumField = (t: FieldType<Ty>): t is EnumField<string, string> => "values" in t

/**
 * A claims declaration's source, checked: a membership maps at least one role, its declaration holds one attribute
 * typed by an enumeration, and every role maps to one of its values.
 */
const claimsSourceChecked = (
	n: string,
	attributes: Heading,
	source: ClaimsSourceOf,
	span: SourceSpan
): {
	readonly refusals: ReadonlyArray<Refusal>
	readonly source:
		| { readonly kind: "checked"; readonly source: D.ClaimsSource }
		| { readonly kind: "refused" }
} => {
	if (source.kind !== "membership") {
		return { refusals: [], source: { kind: "checked", source } }
	}
	const roles = nonEmptyOf(source.roles)
	const typed = Object.values(attributes)
	const enumerated = typed.length === 1 ? typed.filter(isEnumField) : []
	const values = enumerated.flatMap((t) => t.values)
	return {
		refusals: [
			...refusedWhen(
				roles.kind === "empty",
				"GZ0101",
				span,
				`claims ${n} read from a membership map no role`
			),
			...refusedWhen(
				enumerated.length !== 1,
				"GZ0103",
				span,
				`claims ${n} read from a membership hold one attribute, typed by an enumeration`
			),
			...source.roles.flatMap((r) =>
				refusedWhen(
					enumerated.length === 1 && !values.includes(r.value),
					"GZ0103",
					span,
					`claims ${n} map ${JSON.stringify(r.key)} to ${JSON.stringify(r.value)}, no value of the attribute's enumeration`
				)
			)
		],
		source:
			roles.kind === "nonEmpty"
				? {
						kind: "checked",
						source: { kind: "membership", organization: source.organization, roles: roles.items }
					}
				: { kind: "refused" }
	}
}

export interface Enumeration<S extends string, N extends string> extends Decl {
	readonly name: N
	readonly values: ReadonlyArray<string>
	/** One value of the enumerated type, as an attribute's type. */
	readonly one: EnumField<S, N>
	/** A set of its values, as an attribute's type. */
	readonly set: FieldType<readonly ["set", S, N]>
}

export interface Sum<S extends string, N extends string>
	extends FieldType<readonly ["sum", S, N]>, Decl {
	readonly name: N
}

/** A declared lock group of schema layer `S`, a base relation's lock under it (`relation` and `mutable`). */
export interface LockGroup<S extends string> extends Decl {
	readonly kind: "group"
	readonly name: string
	readonly schema: S
}

/** No lock group: the base relation is locked whole. */
export interface NoLockGroup {
	readonly kind: "none"
}

/** No lock group, `g.noLockGroup`: the relation is locked whole. */
export const noLockGroup: NoLockGroup = { kind: "none" }

/** A base relation's lock: a lock group of its layer (its key leads with the group's key), or none. */
export type LockGroupChoice<S extends string> = LockGroup<S> | NoLockGroup

export interface Claims<S extends string, C extends Heading> extends ClaimsOf<S, C> {
	readonly source: ClaimsSourceOf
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
	/** A declared key or inclusion constraint, or a relation, whose primary key is meant. */
	readonly target: Constraint<S> | Relation<S, Heading, WriteMode>
	readonly arm: string
}

/** A gate: a named nullary predicate over the caller's claims, which a principal's grant of a program may require. */
export interface Gate<S extends string> extends Decl {
	readonly name: string
	readonly schema: S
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

export interface SchemaToken<S extends string> extends Decl {
	readonly name: S
	readonly info: SchemaInfo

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

	/**
	 * An insert-only base relation, under the lock `group` (`g.noLockGroup`, locked whole, or a lock group of this layer,
	 * which the checker holds the relation's key leads with).
	 */
	readonly relation: <H extends Heading>(
		group: LockGroupChoice<S>,
		name: string,
		attributes: H,
		key: ReadonlyArray<keyof H & string>
	) => Relation<S, H, "insertOnly">
	/** A mutable base relation, under the lock `group`, as `relation`'s. */
	readonly mutable: <H extends Heading>(
		group: LockGroupChoice<S>,
		name: string,
		attributes: H,
		key: ReadonlyArray<keyof H & string>
	) => Relation<S, H, "mutable">
	readonly derived: <H extends Heading>(
		name: string,
		heading: H,
		key: ReadonlyArray<keyof H & string>,
		body: (d: RuleBuilder<S>) => Projection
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
	readonly key: (name: string, disclosure: Disclosure, columns: Columns<S>) => Constraint<S>
	readonly inclusion: (
		name: string,
		disclosure: Disclosure,
		from: Columns<S>,
		to: Columns<S>
	) => Constraint<S>
	readonly tupleConstraint: <H extends Heading>(
		name: string,
		disclosure: Disclosure,
		r: Relation<S, H, WriteMode>,
		predicate: (row: Row<H>) => Expr<Bool>
	) => Constraint<S>
	readonly denial: (
		name: string,
		disclosure: Disclosure,
		violations: (q: RuleBuilder<S>) => Projection
	) => Constraint<S>
	readonly firstWriterWinsKey: <H extends Heading>(
		name: string,
		disclosure: Disclosure,
		r: Relation<S, H, "insertOnly" | "mutable">
	) => Constraint<S>
	readonly denseSequence: <H extends Heading>(
		name: string,
		disclosure: Disclosure,
		r: Relation<S, H, "insertOnly" | "mutable">,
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
		source: ClaimsSourceOf
	) => Claims<S, C>

	readonly query: (name: string, body: (q: RuleBuilder<S>) => Projection) => Program<S>
	readonly queryOne: (name: string, body: (q: RuleBuilder<S>) => Projection) => Program<S>
	readonly updateProgram: (
		name: string,
		mode: "call" | "load",
		body: (u: UpdateBuilder<S>) => ReadonlyArray<Change<S> | ReadBack<S>>,
		expected: ReadonlyArray<ExpectedOutcome<S>>
	) => Program<S>

	readonly principal: (
		name: string,
		claims: ReadonlyArray<Claims<S, Heading>>,
		reads: ReadonlyArray<Program<S> | Readable<S, Heading>>,
		updates: ReadonlyArray<Program<S>>,
		releases: ReadonlyArray<{
			readonly relation: Readable<S, Heading>
			readonly kind: "guarded" | "interactive"
		}>,
		hiddenReads: ReadonlyArray<Readable<S, Heading>>,
		gates: ReadonlyArray<{ readonly program: Program<S>; readonly gate: Gate<S> }>
	) => Principal<S>
	/**
	 * A gate: a nullary predicate over the caller's claims (claim leaves alone; semijoins and antijoins only over
	 * insert-only and constant relations, which the checker holds), named for a principal's grants to require.
	 */
	readonly gate: (name: string, predicate: (p: Lookups<S>) => Expr<Bool>) => Gate<S>
	readonly readPolicy: <H extends Heading>(
		principal: Principal<S>,
		r: Relation<S, H, WriteMode>,
		attributes: ReadonlyArray<keyof H & string>,
		using: PolicyTuples<S, H>
	) => Constraint<S>
	readonly insertPolicy: <H extends Heading>(
		principal: Principal<S>,
		r: Relation<S, H, WriteMode>,
		check: PolicyTuples<S, H>
	) => Constraint<S>
	readonly updatePolicy: <H extends Heading>(
		principal: Principal<S>,
		r: Relation<S, H, WriteMode>,
		attributes: ReadonlyArray<keyof H & string>,
		using: PolicyTuples<S, H>,
		check: PolicyTuples<S, H>
	) => Constraint<S>
	readonly deletePolicy: <H extends Heading>(
		principal: Principal<S>,
		r: Relation<S, H, WriteMode>,
		using: PolicyTuples<S, H>
	) => Constraint<S>
	readonly loginRole: (
		name: string,
		principals: ReadonlyArray<Principal<S>>,
		connections: number,
		slaMillis: number
	) => LoginRole<S>

	/**
	 * An MCP endpoint: `resource` is the protected resource its grants are issued for, `{ uri, scopes }`: an https URI
	 * (else GZ0103), and at least one scope (GZ0101), each once (GZ0104), never `offline_access` (GZ0103).
	 */
	readonly mcp: (
		name: string,
		title: string,
		loginRole: LoginRole<S>,
		principal: Principal<S>,
		resource: { readonly uri: string; readonly scopes: ReadonlyArray<string> },
		description: string,
		apps: "reads" | "readsAndWrites",
		tools: ReadonlyArray<Tool<S>>,
		resources: ReadonlyArray<D.McpResource>
	) => Endpoint<S>
	readonly http: (
		name: string,
		loginRole: LoginRole<S>,
		principal: Principal<S>,
		routes: ReadonlyArray<Route<S>>
	) => Endpoint<S>

	/**
	 * An owner query: `relation`, a relation of this layer, exported under `name` to the consumers of other installations
	 * that may import it (at least one, each once).
	 */
	readonly export: <H extends Heading>(
		relation: Relation<S, H, WriteMode>,
		release: { readonly name: string; readonly roles: ReadonlyArray<D.ConsumerRole> }
	) => Decl
	/**
	 * A read of another installation's owner query `exportName`, named `name` here, which rules read as an atom like a
	 * relation. `heading` types the atom's attributes and is written to the description, where the checker holds it equal
	 * to the exporter's recorded interface. An import is a Readable, never a Relation, so no change writes it. `heading`
	 * restates the exporter's fact (a known duplication); its successor is `grizzle generate` emitting the import's type
	 * from the exporter's recorded interface, so an author writes only the installation and the export.
	 */
	readonly import: <H extends Heading>(
		installation: string,
		exportName: string,
		read: { readonly name: string; readonly heading: H }
	) => Readable<S, H>
}

/** The refusals of an installation's name: an installation is named by its declared key (installation.ts). */
const installationRefusals = (installation: string, span: SourceSpan): ReadonlyArray<Refusal> =>
	refusedWhen(
		!isInstallationKey(installation),
		"GZ0103",
		span,
		`${JSON.stringify(installation)} is no installation key: ${installationKeyRule}`
	)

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

const builtSchema = <S extends string>(name: S, info: SchemaInfo): SchemaToken<S> => {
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
	const lockOf = (l: Lower, group: LockGroupChoice<S>): D.RelationLockGroup =>
		group.kind === "none" ? { kind: "none" } : { kind: "group", name: l.ref(group) }
	const baseOf = (
		l: Lower,
		entries: HeadingOf,
		writeMode: D.WriteMode,
		group: LockGroupChoice<S>
	): D.Definition => {
		const [[first, firstSpec], ...rest] = entries
		const attribute = (n: string, spec: FieldType<Ty>): D.BaseAttribute => ({
			name: n,
			type: spec.type(l),
			writing: writingOf(spec, l)
		})
		return {
			kind: "base",
			writeMode,
			lockGroup: lockOf(l, group),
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
		principal: Principal<S>,
		r: Readable<S, Heading>,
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
		body: (q: RuleBuilder<S>) => Projection
	): Program<S> => {
		const params = paramsOf("parameters")
		const e = ruleExpr<S>(span, params, body)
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
	const self: SchemaToken<S> = {
		name,
		info,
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

		relation: (group, n, attributes, key) =>
			relationValue(here(), n, attributes, key, "insertOnly", [], {
				kind: "lowers",
				lower: (l) => (entries) => baseOf(l, entries, { kind: "insertOnly" }, group)
			}),
		mutable: (group, n, attributes, key) =>
			relationValue(here(), n, attributes, key, "mutable", [], {
				kind: "lowers",
				lower: (l) => (entries) => baseOf(l, entries, { kind: "mutable" }, group)
			}),
		derived: (n, heading, key, body) => {
			const span = here()
			const params = paramsOf("none")
			const e = ruleExpr<S>(span, params, body)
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
				kind: "group",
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
			const e = ruleExpr<S>(span, params, violations)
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
			const checked = claimsSourceChecked(n, attributes, source, span)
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
					[...h.refusals, ...checked.refusals],
					h.entries.kind === "nonEmpty" && checked.source.kind === "checked"
						? ((items: HeadingOf, src: D.ClaimsSource) =>
								lowers((l) => ({
									kind: "claims",
									node: l.spanned(
										{ name: n, attributes: attributesOf(items, l), source: src },
										span
									)
								})))(h.entries.items, checked.source.source)
						: refusedLowering
				)
			}
		},

		query: (n, body) => queryValue(here(), n, "many", body),
		queryOne: (n, body) => queryValue(here(), n, "one", body),
		updateProgram: (n, mode, body, expected) => {
			const span = here()
			const params = paramsOf("parameters")
			const items = body(updateBuilder<S>(name, params))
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
											(o.target.decl.kind === e.target.decl.kind &&
												o.target.decl.schema.name === e.target.decl.schema.name &&
												o.target.decl.name === e.target.decl.name))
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
												target:
													e.target.decl.kind === "relation"
														? { kind: "primaryKey" as const, relation: l.ref(e.target) }
														: { kind: "constraint" as const, name: l.ref(e.target) },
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

		gate: (n, predicate) => {
			const span = here()
			const p = predicate(lookupsOf<S>())
			return {
				name: n,
				schema: name,
				decl: declInfo(
					"gate",
					info,
					n,
					span,
					p.refusals,
					lowers((l) => ({
						kind: "gate",
						node: l.spanned({ name: n, predicate: p.expr(l) }, span)
					}))
				)
			}
		},
		principal: (n, claims, reads, updates, releases, hiddenReads, gates) => {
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
								hiddenReads: hiddenReads.map((r) => l.ref(r)),
								gates: gates.map((g) => ({ program: l.ref(g.program), gate: l.ref(g.gate) }))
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
		mcp: (n, title, loginRole, principal, resource, description, apps, tools, resources) => {
			const span = here()
			const ts = nonEmptyOf(tools)
			const scopes = nonEmptyOf(resource.scopes)
			const resourceRefusals = [
				...refusedWhen(
					!URL.canParse(resource.uri) || !resource.uri.startsWith("https://"),
					"GZ0103",
					span,
					`MCP endpoint ${n}'s resource ${JSON.stringify(resource.uri)} is no https URI`
				),
				...refusedWhen(
					scopes.kind === "empty",
					"GZ0101",
					span,
					`MCP endpoint ${n}'s resource needs at least one scope`
				),
				...resource.scopes.flatMap((scope, i) => [
					...refusedWhen(
						scope === "offline_access",
						"GZ0103",
						span,
						`MCP endpoint ${n}'s resource asks offline_access: a grant to an endpoint is no refresh grant`
					),
					...refusedWhen(
						resource.scopes.some((o, j) => j < i && o === scope),
						"GZ0104",
						span,
						`MCP endpoint ${n}'s resource lists the scope ${JSON.stringify(scope)} twice`
					)
				])
			]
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
						...resourceRefusals,
						...confirmRefusals
					],
					ts.kind === "nonEmpty" && scopes.kind === "nonEmpty"
						? lowers((l) => {
								const tool = (t: Tool<S>): D.Tool => ({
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
											resource: { uri: resource.uri, scopes: scopes.items },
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
		export: (relation, { name: n, roles }) => {
			const span = here()
			const listed = nonEmptyOf(roles)
			return {
				decl: declInfo(
					"export",
					info,
					n,
					span,
					[
						...refusedWhen(
							listed.kind === "empty",
							"GZ0101",
							span,
							`export ${n} names no consumer role`
						),
						...roles.flatMap((r, i) =>
							refusedWhen(
								roles.some(
									(o, j) =>
										j < i && o.installation === r.installation && o.principal === r.principal
								),
								"GZ0104",
								span,
								`export ${n} names ${r.installation}.${r.principal} twice`
							)
						),
						...roles.flatMap((r) => installationRefusals(r.installation, span)),
						...refusedWhen(
							relation.decl.schema !== info,
							"GZ0103",
							span,
							`export ${n} exports ${relation.name}, a relation of another layer`
						)
					],
					listed.kind === "nonEmpty"
						? ((items: D.NonEmpty<D.ConsumerRole>) =>
								lowers((l) => ({
									kind: "export",
									node: l.spanned({ name: n, relation: l.ref(relation), roles: items }, span)
								})))(listed.items)
						: refusedLowering
				)
			}
		},
		import: (installation, exportName, { name: n, heading }) => {
			const span = here()
			const h = headingOf(heading, span, `import ${n}`)
			return {
				name: n,
				heading,
				schema: name,
				decl: declInfo(
					"import",
					info,
					n,
					span,
					[...h.refusals, ...installationRefusals(installation, span)],
					h.entries.kind === "nonEmpty"
						? ((items: HeadingOf) =>
								lowers((l) => ({
									kind: "import",
									node: l.spanned(
										{
											name: n,
											installation,
											export: exportName,
											heading: attributesOf(items, l)
										},
										span
									)
								})))(h.entries.items)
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
								const route = (r: Route<S>): D.Route => ({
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
	const ty: readonly ["refinement", S, N] = ["refinement", schemaName, name]
	return {
		name,
		decl,
		refusals: [],
		ty,
		type: (l) => ({ kind: "refinement", name: l.ref(ref) }),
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
			values,
			refusals: [],
			type: (l) => ({ kind: "enum", name: l.ref(ref), only: { kind: "every" } })
		},
		set: {
			ty: ["set", schemaName, name],
			refusals: [],
			type: (l) => ({ kind: "set", enumeration: l.ref(ref) })
		}
	}
}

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
					const h = paramColumnsOf(heading, here(), `the relation parameter ${n}`)
					if (h.columns.kind === "nonEmpty") {
						const lower = h.columns.lower
						params.add(n, (l) => ({ kind: "relation", heading: lower(l) }), here())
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
		}
	}
}

/** A root schema layer named `name`. */
export const schema = <const S extends string>(name: S): SchemaToken<S> =>
	builtSchema(name, { name, bases: [], span: here() })

/** A schema layer named `name` over `bases`, at least one. */
export const layer = <const S extends string>(
	name: S,
	first: SchemaToken<string>,
	...rest: ReadonlyArray<SchemaToken<string>>
): SchemaToken<S> =>
	builtSchema(name, { name, bases: [first.info, ...rest.map((b) => b.info)], span: here() })
