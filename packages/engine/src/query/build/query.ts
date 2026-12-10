import { sameMembers } from "@bjornpagen/grizzle-text/base/array"
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { builder as publicBuilder } from "#compiler/core/builder.ts"
import { decoderOf, headingsOf, oneOf, type RowDecoder } from "#compiler/core/decoder.ts"
import { parseNameCharacters } from "#compiler/core/identity.ts"
import { captureLoc, childLoc } from "#compiler/core/loc.ts"
import { type Built, builtMark, unstatedMark } from "#compiler/core/phantom.ts"
import { deepFreeze, hasProperties, isList, isPlainRecord } from "#compiler/core/record.ts"
import {
	type FieldDesc,
	type OrderDesc,
	type QueryDesc,
	type QueryStageDesc,
	queryParamNames,
	renameQueryParams,
	type TakeDesc
} from "#compiler/ir/desc.ts"
import type { BuilderScope, OpenBound, OpenExpr, OpenRows, VarScope } from "#compiler/ir/open.ts"

import {
	admittedAttachment,
	attachedDecoders,
	parentVars,
	runAttach
} from "#compiler/query/build/attach.ts"

import {
	fieldsHeading,
	type Heading,
	headingField,
	schemaInfo,
	unionHeading,
	withAttachment
} from "#compiler/query/build/heading.ts"
import { hostArguments } from "#compiler/query/build/host.ts"
import { type RuleRun, type RuleValue, runRule } from "#compiler/query/build/rule.ts"
import { isCallback, mintSite, plainArm, type SchemaInfo } from "#compiler/query/build/scope.ts"

import {
	type AttachedChild,
	type DescribedOnly,
	described,
	headingOf,
	isOrdered,
	isRowsValue,
	publicDesc,
	type QueryCarriers,
	type QueryState,
	queryState,
	refusedRows,
	registeredSource,
	registerQuery,
	registerSource,
	rowsSource,
	type SourceInfo,
	sourceInfo
} from "#compiler/query/build/state.ts"

import {
	fieldTerm,
	headValueOf,
	type UntypedTerm,
	untypedTerm
} from "#compiler/query/build/terms.ts"
import { predicateExpr, termExpr } from "#compiler/scalar/compute/term.ts"
import type { ScalarEnv, SqlTag } from "#compiler/scalar/registry.ts"
import { highestLevel, type Level, levelOf } from "#compiler/schema/level.ts"
import { untypedLiteral } from "#compiler/schema/literal.ts"
import {
	builderRefusal,
	describedDesc,
	malformed,
	ownedKind,
	requireName
} from "#compiler/schema/protocol.ts"

import {
	mint,
	record,
	rowsRecord,
	sameHeadingRecord,
	emptyHeading,
	carrierUnion as unionCarriers
} from "#compiler/schema/record.ts"
import type { Carrier, Carriers, Term } from "#compiler/types/core/phantom.ts"
import type { Evidence } from "#compiler/types/evidence/evidence.ts"
import type { FieldBase } from "#compiler/types/fields/field.ts"
import type {
	BoundSource,
	Decoders,
	NoAttachments,
	Ordered,
	Query,
	QueryBuilder,
	QueryConstructor,
	ReadsCarriers,
	ReadsChildren,
	ReadsQuery,
	RowsOfConstructor,
	SelfSource,
	UnionArms,
	VConstructor
} from "#compiler/types/query/query.ts"
import type { Rule } from "#compiler/types/query/rule.ts"

/**
 * The values are built under their public types (types/query): queryOf, orderedOf and builderOf
 * below implement Query, Ordered and QueryBuilder, each method under its contextual signature, and every value holds
 * the brand (core/phantom.ts) and its heading of carriers. The heading as a host type, evidence, parameters and schema
 * those types carry are phantoms no runtime value holds, so a value built from a state has the type the method that
 * built it gives it.
 *
 * What a JavaScript caller sees: a value of any query, ordered query or builder, each method taking what such a caller
 * may pass. It is a view of the typed values, never a second builder: every typed value is one, since
 * its methods are declared with method syntax, and queryOver and the predicates below deliver the typed
 * values themselves under it. The internal tests and packages that drive the builder over values known only at run
 * time read them through it.
 */
export interface QueryValue extends Built, Decoders<unknown, unknown> {
	readonly heading: Carriers
	rule(rule: unknown): QueryValue
	attach(name: unknown, child: unknown, delivery: unknown): QueryValue
	named(name: unknown): QueryValue
	bind(bindings: unknown): Built
	orderBy(...order: ReadonlyArray<unknown>): OrderedValue
	approximateNearest(spec: unknown): QueryValue
}

export interface OrderedValue extends Built, Decoders<unknown, unknown> {
	take(k: unknown): QueryValue
}

interface QueryBuilderValue {
	rule(rule: unknown): QueryValue
	recursive(name: unknown, spec: unknown): QueryValue
}

/** The runtime member a query value has beside its public ones: the schema value it was built over. */
interface SchemaMember {
	readonly schema: unknown
}

/**
 * One heading group of a query's records: the arms that deliver one heading, the keys of its decoders' records, which
 * reach the reader through one statement whose rows no binding tells apart. A group of plain arms (no attachment, every
 * head term carrying its column) decodes as one record over the union of their carriers, each cell read by the type
 * the checker gives its column in every arm (schema/record.ts sameHeadingRecord, core/decoder.ts unionColumn). Any
 * other group (an attached query or arm) decodes by its own decoders. No two groups of a query share a heading
 * (unionRecords), so oneOf binds every layout to the one group whose heading it delivers.
 */
type HeadingGroup<Head, IHead> =
	| {
			readonly kind: "carried"
			readonly carriers: Carriers
			readonly decoders: Decoders<Head, IHead>
	  }
	| { readonly kind: "decoded"; readonly decoders: Decoders<Head, IHead> }
type HeadingGroups<Head, IHead> = NonEmptyReadonlyArray<HeadingGroup<Head, IHead>>

/**
 * What a query's records decode by: its heading groups, or `described` when an arm or source of it is described. Such
 * a query delivers no records, whatever its other arms decode: a described arm's rows would otherwise be read by the
 * decoders of a group whose heading their layout delivers (oneOf binds by keys alone).
 */
type QueryRecords<Head, IHead> =
	| { readonly kind: "grouped"; readonly groups: HeadingGroups<Head, IHead> }
	| DescribedOnly

const grouped = <Head, IHead>(groups: HeadingGroups<Head, IHead>): QueryRecords<Head, IHead> => ({
	kind: "grouped",
	groups
})

/**
 * A query's decoders: its groups' decoders combined by oneOf, which picks a layout's group by its keys; a described
 * query's refuse every layout (state.ts refusedRows).
 */
const decodersOf = <Head, IHead>(records: QueryRecords<Head, IHead>): Decoders<Head, IHead> => {
	if (records.kind === "described") {
		return { rows: refusedRows(), immediate: refusedRows() }
	}
	const [first, ...rest] = records.groups
	return rest.reduce<Decoders<Head, IHead>>(
		(d, g) => ({
			rows: oneOf(d.rows, g.decoders.rows),
			immediate: oneOf(d.immediate, g.decoders.immediate)
		}),
		first.decoders
	)
}

/**
 * One arm's heading group: carried when the arm is plain, decoded by its own decoders when it attaches; a described arm
 * is `described`, which makes every union holding it described (unionRecords).
 */
const armGroup = <Head, IHead>(
	arm: RuleRun<Decoders<Head, IHead>>
): HeadingGroup<Head, IHead> | DescribedOnly => {
	const { carriers, rule } = arm.state
	if (carriers.kind === "described") {
		return described
	}
	if (rule.attach.length > 0) {
		return { kind: "decoded", decoders: arm.finished }
	}
	return { kind: "carried", carriers: carriers.carriers, decoders: arm.finished }
}

/** Whether two groups' decoders share a heading: a key set both deliver records of, in rows or in an immediate read. */
const sharesHeading = (a: Decoders<unknown, unknown>, b: Decoders<unknown, unknown>): boolean => {
	const shared = (x: RowDecoder<unknown>, y: RowDecoder<unknown>): boolean =>
		headingsOf(x).some((h) => headingsOf(y).some((k) => sameMembers(h, k)))
	return shared(a.rows, b.rows) || shared(a.immediate, b.immediate)
}

/**
 * The records of a union, a group per heading: an arm whose heading no group delivers is a group of its own, and a
 * carried arm joins the carried group of its heading, as one record over both groups' carriers. An arm of a heading
 * another group delivers, where either attaches, is refused: their rows reach the reader through one statement and no
 * record could tell them apart. A described side makes the union described.
 */
const unionRecords = <H1, I1, H2, I2>(
	records: QueryRecords<H1, I1>,
	arm: HeadingGroup<H2, I2> | DescribedOnly
): QueryRecords<H1 | H2, I1 | I2> => {
	if (records.kind === "described" || arm.kind === "described") {
		return described
	}
	const at = records.groups.findIndex((g) => sharesHeading(g.decoders, arm.decoders))
	if (at < 0) {
		return grouped<H1 | H2, I1 | I2>([...records.groups, arm])
	}
	return grouped(
		mapNonEmpty(records.groups, (g, i): HeadingGroup<H1 | H2, I1 | I2> => {
			if (i !== at) {
				return g
			}
			if (g.kind !== "carried" || arm.kind !== "carried") {
				throw malformed(
					"union",
					"an arm whose heading no other arm delivers, unless both are plain arms: arms of one heading reach the reader through one statement, and only plain arms decode as one record"
				)
			}
			const carriers = unionCarriers(g.carriers, arm.carriers)
			return {
				kind: "carried",
				carriers,
				decoders: {
					rows: sameHeadingRecord<H1, H2>(carriers),
					immediate: sameHeadingRecord<I1, I2>(carriers)
				}
			}
		})
	)
}

/**
 * The state of a stage the builder made: its Description, the stage around the parts the builder checked as it took
 * them (see query below), frozen as a decoded Description is, the attachment children whose parent variables its
 * top-level rules spell, and the attachments its records carry.
 */
const makeState = <C extends Carriers>(
	schema: SchemaInfo,
	stage: QueryStageDesc,
	pending: ReadonlySet<BuilderScope>,
	heading: Heading,
	carriers: QueryCarriers<C>,
	attached: ReadonlyArray<AttachedChild>
): QueryState<C> => {
	const desc: QueryDesc = deepFreeze({ stage })
	return { desc, heading, carriers, schema, pending, attached }
}

/** The attachment children either side's top-level rules spell parent variables of. */
const bothPending = (
	a: ReadonlySet<BuilderScope>,
	b: ReadonlySet<BuilderScope>
): ReadonlySet<BuilderScope> => new Set([...a, ...b])

const defineDesc = <T extends object>(value: T, state: QueryState, label: string): T => {
	Object.defineProperty(value, "desc", {
		get: () => publicDesc(state, label),
		enumerable: false,
		configurable: false
	})
	return Object.freeze(registerQuery(value, state, () => publicDesc(state, label)))
}

/**
 * A query value over a state and its records, implementing Query<S, Head, Ev, P, IHead, Hc, Cx, Arms, At, Rl>; each
 * combinator's result type is the one its signature names, its heading of carriers the state's (headingOf), and its
 * records the ones it builds. The contexts it reads, Cx, its arms, Arms, its attachments, At, and the relations it
 * reads, Rl, are phantoms; the state holds the attachments' runtime twin.
 */
export const queryOf = <
	S,
	Head,
	Ev extends Evidence,
	P,
	IHead,
	Hc extends Carriers,
	Cx,
	Arms extends UnionArms,
	At,
	Rl
>(
	state: QueryState<Hc>,
	records: QueryRecords<Head, IHead>
): Query<S, Head, Ev, P, IHead, Hc, Cx, Arms, At, Rl> => {
	const { schema, heading, pending, attached } = state
	const carriers = headingOf(state.carriers)
	const decoders = decodersOf(records)
	const stage = state.desc.stage
	const next = <
		S2,
		H2,
		E2 extends Evidence,
		P2,
		I2,
		C2 extends Carriers,
		X2,
		A2 extends UnionArms,
		At2,
		Rl2
	>(
		s: QueryStageDesc,
		p: ReadonlySet<BuilderScope>,
		h: Heading,
		c: QueryCarriers<C2>,
		r: QueryRecords<H2, I2>,
		a: ReadonlyArray<AttachedChild>
	): Query<S2, H2, E2, P2, I2, C2, X2, A2, At2, Rl2> => queryOf(makeState(schema, s, p, h, c, a), r)
	const value: Query<S, Head, Ev, P, IHead, Hc, Cx, Arms, At, Rl> & SchemaMember = {
		...builtMark,
		schema: schema.over.value,
		heading: carriers,
		rows: decoders.rows,
		immediate: decoders.immediate,
		/**
		 * An additional arm: appended to the builder's rules, otherwise a union beside this query. Its heading of
		 * carriers is the arms', and its records decode by heading group (unionRecords).
		 * It is typed unless both sides are described: a described side's heading carries no key, so the other side's
		 * carriers are the union's for its keys.
		 */
		rule: (rule) => {
			const label = "Query.rule"
			hostArguments(label, [rule])
			const loc = captureLoc(label, [])
			const arm = runRule(schema, rule, "rule", plainArm)
			const h = unionHeading([heading, arm.state.heading])
			const c = unionCarriers(carriers, arm.finished.heading)
			const qc: QueryCarriers<typeof c> =
				state.carriers.kind === "described" && arm.state.carriers.kind === "described"
					? described
					: { kind: "typed", carriers: c }
			const r = unionRecords(records, armGroup(arm))
			const p = bothPending(pending, arm.state.pending)
			if (stage.kind === "rules" || stage.kind === "union") {
				return next({ ...stage, arms: [...stage.arms, arm.state.rule] }, p, h, qc, r, attached)
			}
			return next(
				{ kind: "union", input: stage, arms: [arm.state.rule], loc },
				p,
				h,
				qc,
				r,
				attached
			)
		},
		/**
		 * The parent variables are minted over the query's carriers, and the decoders are built from the stated
		 * delivery (attach.ts attachedDecoders).
		 */
		attach: (name, child, delivery) => {
			const admitted = admittedAttachment("Query", name, child, delivery, heading)
			const run = runAttach(
				admitted.name,
				(scope) => child(parentVars(scope, heading, carriers)),
				admitted.label,
				state.schema.over
			)
			return next(
				{ kind: "attach", input: stage, attach: run.desc },
				pending,
				withAttachment(heading, admitted.name),
				state.carriers,
				records.kind === "described"
					? records
					: grouped([
							{
								kind: "decoded",
								decoders: attachedDecoders(decoders, name, run.child, delivery)
							}
						]),
				[...attached, { name: admitted.name, delivery: admitted.delivery, child: run.state }]
			)
		},
		named: (name) => {
			hostArguments("Query.named", [name])
			const n = requireName(name, "Query.named", "a diagnostic name")
			return next(
				{ kind: "named", input: stage, name: n, loc: captureLoc("Query.named", [n]) },
				pending,
				heading,
				state.carriers,
				records,
				attached
			)
		},
		bind: (bindings) => {
			hostArguments("Query.bind", [bindings])
			return bindQuery(state, bindings)
		},
		orderBy: (...order) => {
			hostArguments("Query.orderBy", order)
			return orderedOf(
				makeState(
					schema,
					orderStage(stage, heading, order),
					pending,
					heading,
					state.carriers,
					attached
				),
				records
			)
		},
		/**
		 * A sealed candidate source over the cosineDistance output `by`; that `by` names one is the
		 * checker's.
		 */
		approximateNearest: (spec) => {
			hostArguments("Query.approximateNearest", [spec])
			return next(
				approximateStage(stage, heading, spec),
				pending,
				heading,
				state.carriers,
				records,
				attached
			)
		}
	}
	return defineDesc(value, state, "query")
}

const approximateStage = (
	stage: QueryStageDesc,
	heading: Heading,
	spec: unknown
): QueryStageDesc => {
	const label = "Query.approximateNearest"
	if (!isPlainRecord(spec) || Object.keys(spec).some((k) => k !== "by" && k !== "take")) {
		throw malformed(
			label,
			"a spec { by, take }: the distance column and the requested result bound"
		)
	}
	const by = requireName(spec["by"], label, "by, the distance column")
	if (!heading.fields.has(by)) {
		throw malformed(
			label,
			`by naming a column of the query's heading; ${JSON.stringify(by)} is not one`
		)
	}
	return {
		kind: "approx",
		input: stage,
		by,
		take: takeOf(spec["take"], label),
		loc: captureLoc(label, [by])
	}
}

const positiveInteger = (value: unknown, label: string, what: string): number => {
	if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) {
		throw malformed(label, `${what}: a positive integer`)
	}
	return value
}

/**
 * orderBy: fields of the final heading, each ascending or descending, each at most once. Over a union
 * the checker requires each to be common to every arm, the discriminant completing ties.
 */
const orderStage = (
	stage: QueryStageDesc,
	heading: Heading,
	order: ReadonlyArray<unknown>
): QueryStageDesc => {
	const label = "Query.orderBy"
	if (order.length === 0) {
		throw malformed(
			label,
			"at least one [field, direction] pair: the compiler completes the order with a key"
		)
	}
	const out: Array<OrderDesc> = []
	const seen = new Set<string>()
	for (const pair of order) {
		if (!isList(pair) || pair.length !== 2) {
			throw malformed(label, `[field, "asc" | "desc"] pairs, such as ["budget", "desc"]`)
		}
		const [column, dir] = pair
		const name = requireName(column, label, "an order field")
		if (!heading.fields.has(name)) {
			throw malformed(label, `fields of the result heading; ${JSON.stringify(name)} is not one`)
		}
		if (dir !== "asc" && dir !== "desc") {
			throw malformed(label, `a direction "asc" or "desc" for ${name}`)
		}
		if (seen.has(name)) {
			throw malformed(label, `each field at most once; ${name} repeats`)
		}
		seen.add(name)
		out.push({ column: name, dir })
	}
	return { kind: "order", input: stage, order: out, loc: captureLoc(label, []) }
}

/**
 * The query `built` delivering its rows through `decoders`, a decoder of the records another query delivers whose rows
 * `built`'s rule finds again, key for key and type for type (program/records.ts recordsQuery, the read of a query's
 * records through that query's own decoder): its state is `built`'s, and its phantoms are its caller's statement, as
 * queryOf's are. A layout `decoders` cannot bind is the binding's CompileError, once per compiled program, as any
 * decoder's is.
 */
export const decodedBy = <
	S,
	Head,
	Ev extends Evidence,
	P,
	IHead,
	Cx,
	Arms extends UnionArms,
	At = NoAttachments,
	Rl = never
>(
	built: unknown,
	decoders: Decoders<Head, IHead>
): Query<S, Head, Ev, P, IHead, Carriers, Cx, Arms, At, Rl> =>
	queryOf(
		defined(queryState(built), "a query the builder made"),
		grouped([{ kind: "decoded", decoders }])
	)

/**
 * An ordered value over a state and its records, implementing Ordered<S, Head, Ev, P, IHead, Hc, Cx, Arms, At, Rl>.
 */
export const orderedOf = <
	S,
	Head,
	Ev extends Evidence,
	P,
	IHead,
	Hc extends Carriers,
	Cx,
	Arms extends UnionArms,
	At,
	Rl
>(
	state: QueryState<Hc>,
	records: QueryRecords<Head, IHead>
): Ordered<S, Head, Ev, P, IHead, Hc, Cx, Arms, At, Rl> => {
	const stage = state.desc.stage
	const decoders = decodersOf(records)
	const value: Ordered<S, Head, Ev, P, IHead, Hc, Cx, Arms, At, Rl> & SchemaMember = {
		...builtMark,
		schema: state.schema.over.value,
		heading: headingOf(state.carriers),
		rows: decoders.rows,
		immediate: decoders.immediate,
		/** The first k under the completed total order, a set again. */
		take: (k) => {
			hostArguments("Ordered.take", [k])
			return queryOf(
				makeState(
					state.schema,
					{
						kind: "take",
						input: stage,
						take: takeOf(k, "Ordered.take"),
						loc: captureLoc("Ordered.take", [])
					},
					state.pending,
					state.heading,
					state.carriers,
					state.attached
				),
				records
			)
		}
	}
	return defineDesc(value, state, "ordered query")
}

/** A take's bound, Ordered.take's k and approximateNearest's take: a positive literal, or an integer parameter's name. */
const takeOf = (k: unknown, label: string): TakeDesc =>
	typeof k === "string"
		? { kind: "param", name: requireName(k, label, "an integer parameter name") }
		: {
				kind: "literal",
				k: positiveInteger(k, label, "a take bound, a positive literal or a parameter name")
			}

/**
 * Query.bind: each required input of the imported query bound to a term, an outer parameter or a literal, and each
 * relation parameter to a relation-valued term (boundRelation): a relation parameter of the importing rule, or the rows
 * of a query or a bound query. The bound import is written over the highest of the query's level and the levels of the
 * queries whose rows it binds (schema/level.ts highestLevel), so a rule matches it where it may match each of them.
 */
const bindQuery = <S, Head, SP, Hc extends Carriers, Cx, Ev, Rd, Rl>(
	state: QueryState<Hc>,
	bindings: unknown
): BoundSource<S, Head, SP, Hc, Cx, Ev, Rd, Rl> => {
	const label = "Query.bind"
	if (!isPlainRecord(bindings)) {
		throw malformed(
			label,
			"bindings: a record from the query's parameter names to terms, parameters or literals"
		)
	}
	const out: Record<string, OpenBound> = {}
	const levels: [Level, ...Array<Level>] = [state.schema.over]
	for (const [name, value] of Object.entries(bindings)) {
		requireName(name, label, "a parameter name")
		if (value === undefined) {
			throw malformed(label, `a binding for ${name}`)
		}
		const expr = termExpr(value)
		if (expr !== undefined) {
			out[name] = expr
		} else if (predicateExpr(value) !== undefined || headValueOf(value) !== undefined) {
			throw malformed(
				label,
				`a term, a parameter or a literal for ${name}, not a predicate or head term`
			)
		} else {
			const relation = boundRelation(value, `${label} ${name}`, state.schema.env)
			if (relation?.kind === "rows" && relation.info.scope.kind === "written") {
				levels.push(relation.info.scope.over)
			}
			out[name] = relation?.term ?? {
				kind: "literal",
				value: untypedLiteral(value, `${label} ${name}`)
			}
		}
	}
	const over = highestLevel(levels)
	if (over === undefined) {
		throw builderRefusal(
			label,
			"a relation parameter binds a query over a level of the schema it is bound in, or over a schema that schema is a level of"
		)
	}
	const desc = publicDesc(state, label)
	const carriers = headingOf(state.carriers)
	return registerSource({
		desc: { kind: "query", query: desc, bind: out },
		heading: state.heading,
		carriers,
		scope: { kind: "written", over },
		label: "bound query"
	})
}

/**
 * A relation-valued term a relation parameter is bound to: a relation parameter of the importing rule, by name, or the
 * rows of a query or a bound query (state.ts rowsSource), with its source info, whose level the bound import reads;
 * undefined for a value that is no source, which binds a scalar parameter as a literal.
 */
const boundRelation = (
	value: unknown,
	label: string,
	env: ScalarEnv
):
	| { readonly kind: "param"; readonly term: OpenBound }
	| { readonly kind: "rows"; readonly term: OpenRows; readonly info: SourceInfo }
	| undefined => {
	const registered = registeredSource(value)
	if (registered?.desc.kind === "param" || registered?.desc.kind === "paramOf") {
		return { kind: "param", term: { kind: "relationParam", name: registered.desc.name } }
	}
	if (isRowsValue(value)) {
		const { info, rows } = rowsSource(value, label, env)
		return { kind: "rows", term: rows, info }
	}
	const isRelation =
		typeof value === "object" &&
		value !== null &&
		(ownedKind(value) !== undefined || (hasProperties(value) && value["kind"] === "relation"))
	if (registered !== undefined || isRelation) {
		throw builderRefusal(
			label,
			"a relation parameter binds a relation-valued term: a relation parameter of the importing rule, r.relation(name, heading), or a query or a bound query"
		)
	}
	return undefined
}

/**
 * The schema query(S) is over: a schema value schema(...) or schema.extend(...) built, or a role value role(...)
 * built, refusing anything else and a JavaScript caller's extra argument.
 */
const querySchema = (schema: unknown, extra: ReadonlyArray<unknown>): SchemaInfo => {
	hostArguments("query", [schema, ...extra])
	if (extra.length > 0) {
		throw malformed("query", "query(schema): one argument")
	}
	const level = levelOf(schema)
	if (level === undefined) {
		throw malformed(
			"query",
			"a schema built by schema(...) or schema.extend(...), a fragment built by fragment(...), or a role built by role(...)"
		)
	}
	return schemaInfo(level)
}

/**
 * query(S), v, and the query values.
 *
 * A query value is the chain of combinators that built it, recorded as a QueryDesc whose stages are in application
 * order (ir/desc.ts QueryStageDesc), so a Description rebuilds the same query:
 *
 * - query(S).rule(a).rule(b) is one rules stage with arms a and b; query(S).recursive(name, { row, base, rec }) is a
 *   recursive stage;
 * - Query.rule on any other query is a union stage: its arms beside that query's rows, whatever their heading, a
 *   heterogeneous union the checker requires a discriminant for; consecutive rule calls append arms. Its records decode
 *   by heading group (HeadingGroup): plain arms of one heading as one record over their carriers, so each constant arm
 *   reads its own literal, an attached arm of one heading no other arm delivers, and the groups by oneOf;
 * - attach, named and approximateNearest are their own stages; orderBy makes an Ordered, whose only combinator is
 *   take, which makes a Query again. take(k) is a positive literal or the name of an integer
 *   parameter.
 *
 * `bind` closes an imported query's parameters with terms, outer parameters or literals, hygienically: each binding is
 * recorded on the match source that imports it. A relation parameter of the imported query is bound to a
 * relation-valued term (boundRelation): a relation parameter of the importing rule, or the rows of a query or a bound
 * query, the bound import then over the higher of the two levels. Every stage is built from parts the builder checked as it
 * took them, so a value the builder makes always holds an owned, valid Description, frozen, exposed as its
 * non-enumerable `desc` for the packages that compile, store or describe it:
 *
 * - a stage applies only where its combinator exists: rule, attach, named, orderBy and approximateNearest on a Query,
 *   take on an Ordered, so no stage but take reads an Ordered and take reads only one; Query.rule appends to a rules or
 *   union stage and unions any other, so no union reads a rules stage, and a rules stage holds its first arm;
 * - each argument is checked where it is taken: orderBy's fields of the heading, each once, with a direction (orderStage),
 *   take's positive literal or parameter name (takeOf), approximateNearest's distance column and positive bound
 *   (approximateStage), named's and recursive's names and row fields (requireName), recursive's nonempty row and arms,
 *   bind's parameter names and terms (bindQuery), an attachment's name, which no field or earlier attachment holds
 *   (attach.ts attachmentName);
 * - a rule is finished by rule.ts: each variable spelled once (finishRule), each answer column named (r.find), each
 *   match over a source the builder registered or a relation value, a Query and never an Ordered (state.ts sourceInfo),
 *   bound over its heading's fields (bindingsDesc), each interior minted its own id, and every term built by terms.ts,
 *   its literals admitted (schema/literal.ts untypedLiteral, scalar/registry.ts literalDescFor) and its connectives
 *   with their unit (ir/desc.ts connectiveExpr);
 * - every located node carries the location captured where its combinator was called (captureLoc).
 *
 * query(S), the public builder: QueryBuilder<S> over the schema.
 */
export const query: QueryConstructor = publicBuilder<QueryConstructor>(
	"query",
	[1, 1],
	(schema, ...extra: ReadonlyArray<unknown>) => builderOf(querySchema(schema, extra))
)

/** query(S) for a JavaScript caller, whose schema is known only at run time: the same builder, under the view. */
export const queryOver = (schema: unknown, ...extra: ReadonlyArray<unknown>): QueryBuilderValue =>
	builderOf(querySchema(schema, extra))

/**
 * rowsOf(schema, relations) (types/query RowsOfConstructor): each relation of the record under its key, as the query
 * of every fact of it over `schema`, the one rule `r.match(R, row).find(row)` over its variables in the scope `row`,
 * built here through the rule builder as a caller writes it, so its Description, SQL and records are that rule's. Every
 * value of the record is a relation relation(...) built; the query's own compilation admits the relation at its
 * schema's levels, as it admits a match's.
 */
export const rowsOf: RowsOfConstructor = publicBuilder<RowsOfConstructor>(
	"rowsOf",
	[2, 2],
	(schema, relations, ...extra: ReadonlyArray<unknown>) => {
		const label = "rowsOf"
		hostArguments(label, [schema, relations, ...extra])
		if (extra.length > 0) {
			throw malformed(label, "rowsOf(schema, relations): two arguments")
		}
		if (!isPlainRecord(relations)) {
			throw malformed(label, "a record of relations, each under its name: rowsOf(S, { R })")
		}
		const builder = queryOver(schema)
		return rowsRecord(
			Object.entries(relations).map(([name, relation]) => {
				if (ownedKind(relation) !== "relation") {
					throw malformed(`${label} ${name}`, "a relation relation(...) built")
				}
				return [
					name,
					builder.rule((r: RuleValue) => {
						const { match } = r
						const row = varsOver(relation, "row")
						return match(relation, row).find(row)
					})
				] as const
			})
		)
	}
)

/** The builder over a schema, implementing QueryBuilder<S>. */
const builderOf = <S>(info: SchemaInfo): QueryBuilder<S> => {
	const builder: QueryBuilder<S> = {
		...unstatedMark,
		/** A query of one arm: its carriers, heading group and decoders the arm's. */
		rule: (rule) => {
			hostArguments("query.rule", [rule])
			const loc = captureLoc("query.rule", [])
			const arm = runRule(info, rule, "rule", plainArm)
			const group = armGroup(arm)
			return queryOf(
				makeState(
					info,
					{ kind: "rules", arms: [arm.state.rule], loc },
					arm.state.pending,
					arm.state.heading,
					group.kind === "described"
						? described
						: { kind: "typed", carriers: arm.finished.heading },
					arm.state.attached
				),
				group.kind === "described" ? described : grouped([group])
			)
		},
		/**
		 * The definition's facts are records of its row (schema/record.ts record), under either reading; recursive has
		 * admitted the row, a record of descriptors, which is its one carried heading group.
		 */
		recursive: (name, spec) => {
			hostArguments("query.recursive", [name, spec])
			const state = recursive(info, name, spec)
			const rows = record(spec.row)
			return queryOf(
				state,
				grouped([{ kind: "carried", carriers: spec.row, decoders: { rows, immediate: rows } }])
			)
		},
		reads: (reads) => readsOf(info, reads)
	}
	return Object.freeze(builder)
}

/**
 * query(S).reads(record): a record of named queries as one query of one row, the representation of several reads in
 * one snapshot. The row is the unit rule's, `r.find({})`, a rule that matches nothing and so holds exactly one row of no
 * columns, and each query is attached to it under its name as an array (Query.attach), its parameters renamed into the
 * name's namespace (namespaced). An attachment under a parent of no columns reads none of its parent, and needs none
 * (check/checker.ts #attach), so no new node, stage or lowering stands behind it: the query is one statement, whatever
 * its queries are, and its queries read the one snapshot of that statement under any isolation. Its records decode
 * as the attachments' do, under the type ReadsQuery states of them (core/decoder.ts decoderOf). A record that is no plain
 * object, or holds a value that is no query or ordered query, throws CompileError MalformedDescription.
 */
const readsOf = <S, R extends ReadsChildren>(info: SchemaInfo, reads: R): ReadsQuery<S, R> => {
	const label = "query.reads"
	hostArguments(label, [reads])
	if (!isPlainRecord(reads)) {
		throw malformed(label, "a record of named queries, each a query or an ordered query")
	}
	const view: QueryBuilderValue = builderOf(info)
	const unit = view.rule((r: RuleValue) => r.find({}))
	const attached = Object.keys(reads).reduce<QueryValue>(
		(parent, name) => parent.attach(name, () => namespaced(reads[name], name, label), "array"),
		unit
	)
	const state = defined(queryState(attached), "an attached query has its builder state")
	return queryOf(
		makeState(
			info,
			state.desc.stage,
			state.pending,
			state.heading,
			{ kind: "typed", carriers: emptyHeading<ReadsCarriers<R>>() },
			state.attached
		),
		grouped([
			{
				kind: "decoded",
				decoders: {
					rows: decoderOf(attached.rows.form),
					immediate: decoderOf(attached.immediate.form)
				}
			}
		])
	)
}

/**
 * The query `child` under the name `name` of a record of reads: the same query, each of its own parameters `p` renamed
 * `${name}.${p}` (ir/desc.ts renameQueryParams), so two reads of one record never share a parameter by sharing its
 * name, and its records decoded by its own decoders.
 */
const namespaced = (child: unknown, name: string, label: string): QueryValue | OrderedValue => {
	const state = queryState(child)
	if (state === undefined || !(isQueryValue(child) || isOrderedValue(child))) {
		throw malformed(label, `${name}: a query or an ordered query built with query(S)`)
	}
	const desc = publicDesc(state, label)
	const renamed = renameQueryParams(
		desc,
		new Map([...queryParamNames(desc)].map((p) => [p, `${name}.${p}`] as const))
	)
	const named = makeState(
		state.schema,
		renamed.stage,
		state.pending,
		state.heading,
		state.carriers,
		state.attached
	)
	const records = grouped([
		{ kind: "decoded", decoders: { rows: child.rows, immediate: child.immediate } }
	])
	return isOrdered(named) ? orderedOf(named, records) : queryOf(named, records)
}

/**
 * query(S).recursive(name, { row, base, rec }): an explicit state row, base arms, and recursive arms
 * that receive the definition's self, a source matched only in them. The row is the definition's heading of carriers.
 */
const recursive = <S, const Row extends Record<string, FieldBase>>(
	info: SchemaInfo,
	name: unknown,
	spec: {
		readonly row: Row
		readonly base: ReadonlyArray<(r: Rule<S>) => unknown>
		readonly rec: ReadonlyArray<(r: Rule<S>, self: SelfSource<Row>) => unknown>
	}
): QueryState<Row> => {
	const n = requireName(name, "query.recursive", "a recursive relation name")
	const label = `recursive ${n}`
	const loc = captureLoc(label, [n])
	if (
		!isPlainRecord(spec) ||
		Object.keys(spec).some((k) => k !== "row" && k !== "base" && k !== "rec")
	) {
		throw malformed(label, "a spec { row, base, rec }")
	}
	const { row, base, rec } = spec
	if (!isPlainRecord(row) || Object.keys(row).length === 0) {
		throw malformed(
			label,
			"a row: a nonempty record of field descriptors, the recursive state signature"
		)
	}
	const rowDescs: Record<string, FieldDesc> = {}
	for (const [field, descriptor] of Object.entries(row)) {
		requireName(field, label, "a row field name")
		rowDescs[field] = describedDesc(descriptor, `${label} row ${field}`)
	}
	const arms = <A>(value: ReadonlyArray<A>, what: string): NonEmptyReadonlyArray<A> => {
		if (!isList(value) || !isNonEmpty(value)) {
			throw malformed(label, `${what}: a nonempty list of rule callbacks`)
		}
		return value
	}
	const baseArms = arms(base, "base")
	const recArms = arms(rec, "rec")
	const rowHeading = fieldsHeading(rowDescs, row, info.env)
	const token = {}
	const self: SelfSource<Row> = registerSource({
		desc: { kind: "self" },
		heading: rowHeading,
		carriers: row,
		scope: { kind: "self", token },
		label: `self ${n}`
	})
	const baseRuns = mapNonEmpty(
		baseArms,
		(arm) => runRule(info, arm, `${label} base`, plainArm).state
	)
	const recRuns = mapNonEmpty(recArms, (arm) => {
		if (!isCallback(arm)) {
			throw malformed(`${label} rec`, "a rule callback, (r, self) => r.match(...).find({ ... })")
		}
		return runRule(info, (r: Rule<S>) => arm(r, self), `${label} rec`, { kind: "recursive", token })
			.state
	})
	return makeState(
		info,
		{
			kind: "recursive",
			recursive: {
				name: n,
				row: rowDescs,
				base: mapNonEmpty(baseRuns, (run) => run.rule),
				rec: mapNonEmpty(recRuns, (run) => run.rule)
			},
			loc
		},
		new Set([...baseRuns, ...recRuns].flatMap((run) => [...run.pending])),
		rowHeading,
		{ kind: "typed", carriers: row },
		[]
	)
}

/**
 * What v reads of a source, of the scope name it was given and of the rule it is called in: the source's heading and
 * carriers, and each fresh variable's expression, in the one scope the call makes. The name keeps the declared-name
 * rule's characters (core/identity.ts parseNameCharacters), which its type states (ScopeName), so only a JavaScript
 * caller meets this check, and spells the scope's variables, `<name>.<field>` (rule.ts finishRule), never a SQL
 * identifier. A variable over a relation, closed or derived relation carries that relation and field as its
 * origin. Its fields are typed under the schema of the innermost running rule callback, so v outside every rule
 * callback is refused: no schema would type it. Inside an attachment child but outside its rules, a variable belongs to
 * no rule yet (its owner is "adopted"), and the child's rules adopt it.
 */
const variablesOf = (
	source: unknown,
	name: unknown,
	extra: ReadonlyArray<unknown>
): { readonly info: SourceInfo; readonly expr: (field: string) => OpenExpr } => {
	hostArguments("v", [source, name, ...extra])
	if (extra.length > 0) {
		throw malformed("v", "v(source, name): two arguments")
	}
	if (typeof name !== "string") {
		throw malformed(
			"v",
			"v(source, name): a scope name, the string that names the variables' scope"
		)
	}
	const characters = parseNameCharacters(name)
	if (!characters.ok) {
		throw malformed("v", `the scope name ${JSON.stringify(name)} as ${characters.error}`)
	}
	const site = mintSite()
	if (site === undefined) {
		throw malformed(
			"v",
			"v(source, name) inside a rule callback, whose schema types the variables; outside every callback no schema does"
		)
	}
	const info = sourceInfo(source, "v", site.schema.env)
	const loc = captureLoc(`v(${info.label}, ${JSON.stringify(name)})`, [])
	const scope: VarScope = { name, loc }
	const origin = info.origin
	return {
		info,
		expr: (field) => ({
			kind: "var",
			var: {
				build: site.build,
				owner: site.owner,
				scope,
				field,
				origin: origin.kind === "relation" ? { relation: origin.relation, field } : undefined,
				loc: childLoc(loc, field)
			}
		})
	}
}

/**
 * v(source, name) for a JavaScript caller, the admission core of v: fresh variables over the source's heading in the
 * scope `name`, one per scalar field, each a branded term, carried by the field's carrier, or untyped where the source
 * carries none (a described query, state.ts QueryCarriers, whose carriers are the empty heading).
 */
export const varsOver = (
	source: unknown,
	name: unknown,
	...extra: ReadonlyArray<unknown>
): Readonly<Record<string, UntypedTerm>> => {
	const { info, expr } = variablesOf(source, name, extra)
	const out: Record<string, UntypedTerm> = {}
	for (const [field, typing] of info.heading.fields) {
		const carrier = Object.hasOwn(info.carriers, field) ? info.carriers[field] : undefined
		out[field] =
			carrier === undefined ? untypedTerm(expr(field)) : fieldTerm(expr(field), typing, carrier)
	}
	return Object.freeze(out)
}

/**
 * v(source, name), the public builder: the variables minted over the source's heading of carriers in the scope `name`
 * (schema/record.ts mint), each a term of its carrier's host and SQL type with its origin (VarsOf).
 */
export const v: VConstructor = publicBuilder<VConstructor>(
	"v",
	[2, 2],
	(source, name, ...extra: ReadonlyArray<unknown>) => {
		const { info, expr } = variablesOf(source, name, extra)
		return mint(
			source.heading,
			<A, S extends SqlTag>(carrier: Carrier<A, S>, field: string): Term<A, unknown, unknown, S> =>
				fieldTerm(expr(field), headingField(info.heading, field, `v(${info.label})`), carrier)
		)
	}
)

export const isQueryValue = (value: unknown): value is QueryValue => {
	const state = queryState(value)
	return state !== undefined && !isOrdered(state)
}

export const isOrderedValue = (value: unknown): value is OrderedValue => {
	const state = queryState(value)
	return state !== undefined && isOrdered(state)
}

/**
 * The Description of a query or ordered value the builder made, refused while it still holds a pending parent
 * variable; none for any other value.
 */
export const queryValueDesc = (value: unknown): QueryDesc | undefined => {
	const state = queryState(value)
	return state === undefined ? undefined : publicDesc(state, "query")
}
