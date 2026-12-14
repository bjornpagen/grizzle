import { isNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import {
	codeColumn,
	type DecoderForm,
	type Delivery,
	decoderOf,
	type RowDecoder
} from "#compiler/core/decoder.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { builtMark, type Made, unstatedMark } from "#compiler/core/phantom.ts"
import { hasProperties, isPlainRecord } from "#compiler/core/record.ts"
import type { FieldDesc, QueryDesc, QueryStageDesc, RelationDesc } from "#compiler/ir/desc.ts"
import type { BuilderScope, OpenRows, OpenSource } from "#compiler/ir/open.ts"
import {
	carriersHeading,
	headingCarriers,
	descriptionField,
	descriptorHeading,
	type Heading,
	type HeadingField,
	heading,
	typedField,
	unionHeading,
	withAttachment
} from "#compiler/query/build/heading.ts"

import {
	noOrigin,
	type RuleContext,
	relationOrigin,
	type SchemaInfo,
	type SourceOrigin
} from "#compiler/query/build/scope.ts"
import { untyped } from "#compiler/scalar/compute/term.ts"
import { describeFieldOrThrow, type ScalarEnv } from "#compiler/scalar/registry.ts"
import { highestLevel, type Level, refuseCrossing } from "#compiler/schema/level.ts"
import {
	builderLoc,
	describedDesc as fieldDesc,
	type HeadingTyping,
	malformed,
	type OwnedKind,
	ownedKind,
	ownQuery,
	queryDescOf
} from "#compiler/schema/protocol.ts"
import { carriersRecord } from "#compiler/schema/record.ts"
import { derivedDraftOf, relationDescOf, relationOrClosed } from "#compiler/schema/relation.ts"
import { contextDescOf, worldDraftOf } from "#compiler/schema/world.ts"
import type { Carriers, Headed } from "#compiler/types/core/phantom.ts"

/**
 * A described arm or query's records: some head term or source of it has no column (a source rebuilt from its
 * Description alone, heading.ts describedHeading), so its rows have no columns to decode them by.
 */
export interface DescribedOnly {
	readonly kind: "described"
}
export const described: DescribedOnly = Object.freeze({ kind: "described" })

/** Whether a query is an Ordered (orderBy without take) rather than a Query: its last stage orders. */
export const isOrdered = (state: QueryState): boolean => state.desc.stage.kind === "order"

/**
 * What the builder keeps beside each value it makes: a query's or ordered query's Description and heading, and what a
 * source contributes to a match.
 *
 * A heading's fields carry their columns and SQL types where they have them (heading.ts HeadingField), which v mints
 * its variables over and an attachment its parent variables: a relation's descriptors, a roster's id handle column, a
 * query's head, a relation parameter's fields. A field of a query rebuilt from its Description alone has none, and its
 * variables are untyped terms. The typed record of carriers a value exposes as its `heading` is read from its heading
 * (heading.ts headingCarriers).
 *
 * Query values, ordered values, bound imports, relation parameters, interior stages and a recursive relation's `self`
 * are frozen values whose builder state lives in the WeakMaps here, so the builder trusts exactly the values it made.
 * A WeakMap holds nothing alive and is never enumerated, so it is no cache. Stored, closed and derived relations are
 * the schema package's values and are read through its protocol (schema/relation.ts); so are contexts and a role's world
 * relations (schema/world.ts).
 */
export interface QueryState {
	readonly desc: QueryDesc
	readonly heading: Heading
	readonly schema: SchemaInfo
	/**
	 * The attachments its records carry, in the order they were attached; a union's, the query's it was built on, as its
	 * type states them (types/query/query.ts Query.rule): an arm that attaches makes a union of several headings, whose
	 * records are stored nowhere.
	 */
	readonly attached: ReadonlyArray<AttachedChild>
	/**
	 * The attachment children whose parent variables this query's top-level rules spell: such a query is part of an
	 * attachment child still being built, which checks they are its own when it returns, and is no Description of its
	 * own yet.
	 */
	readonly pending: ReadonlySet<BuilderScope>
}

/**
 * An attachment as the builder keeps it beside the value it attaches to, the runtime twin of the type's `attached`
 * phantom (types/query Attachment): its name, the delivery its author stated, and its child's state, the heading
 * and attachments of the query or ordered query the child callback returned, which the relations holding the
 * records read (schema/records.ts).
 */
export interface AttachedChild {
	readonly name: string
	readonly delivery: Delivery
	readonly child: QueryState
}

const queries = new WeakMap<object, QueryState>()

/**
 * Registers a query value the builder made: its state, here, and in the owned registry (schema/protocol.ts ownQuery) the
 * schema or role it is over, its Description, read where it is asked for, and its heading as the builder typed it.
 */
export const registerQuery = <T extends object>(
	value: T,
	state: QueryState,
	desc: () => QueryDesc
): T => {
	queries.set(value, state)
	ownQuery(value, desc, {
		schema: state.schema.over.value,
		heading: new Map(
			[...state.heading.anyArm].map(([name, field]) => [name, headingTyping(field)] as const)
		)
	})
	return value
}

/**
 * A heading field as the builder typed it: its ScalarType and carrier where it is a column of a type the builder knows,
 * and nothing otherwise (schema/protocol.ts HeadingTyping).
 */
export const headingTyping = (field: HeadingField): HeadingTyping =>
	field.kind === "typed"
		? { kind: "typed", scalar: field.type, carrier: field.carrier }
		: { kind: "untyped" }

export const queryState = (value: unknown): QueryState | undefined =>
	hasProperties(value) ? queries.get(value) : undefined

/**
 * The decoder of a query that has no columns to decode its rows with: a query rebuilt from its Description alone, or
 * one whose head holds a term the builder could not type (a variable of such a query). It delivers no records, and a
 * program that binds it is refused. Such a query is described, checked and lowered, never read.
 */
export const refusedRows = <A>(): RowDecoder<A> => decoderOf(refusedForm)

const refusedForm: DecoderForm = Object.freeze({ kind: "refused" })

/**
 * Refuses a query or rule that spells the parent variables of a pending attachment child where they are not visible: a
 * parent variable is visible only to the top-level rules of its attachment's own child, and a query or rule that spells
 * one is no complete relational stage to import as a query or an interior stage, store or describe.
 */
export const nonePending = (pending: ReadonlySet<BuilderScope>, label: string): void => {
	if (pending.size > 0) {
		throw malformed(
			label,
			"a parent variable used only in the rules of its attachment's own child: an imported query, an interior stage or a nested attachment receives it through Q.bind or its own parent variables"
		)
	}
}

/** The Description of a query value, refused while it spells the parent variables of a pending attachment child. */
export const publicDesc = (state: QueryState, label: string): QueryDesc => {
	nonePending(state.pending, label)
	return state.desc
}

/**
 * The heading a Description states without a schema: head field names, attachment names and recursive rows, typed
 * only where a field descriptor says so.
 */
export const stageHeading = (stage: QueryStageDesc, env: ScalarEnv): Heading => {
	switch (stage.kind) {
		case "rules":
		case "union": {
			const arms = stage.arms.map((arm) =>
				heading(
					Object.keys(arm.head).map((name) => [name, descriptionField(untyped)] as const),
					arm.attach.map((a) => a.name)
				)
			)
			return unionHeading(stage.kind === "union" ? [stageHeading(stage.input, env), ...arms] : arms)
		}
		case "recursive":
			return descriptorHeading(Object.entries(stage.recursive.row), {}, env, stage.recursive.name)
		case "attach":
			return withAttachment(stageHeading(stage.input, env), stage.attach.name)
		case "named":
		case "order":
		case "take":
		case "approx":
			return stageHeading(stage.input, env)
	}
}

/**
 * Where a source may be matched: anywhere; only in the rule whose interior stage it is; only in a recursive arm of its
 * own definition; a query or a bound import of one, in a rule over a level above the level it is written over; or a
 * derived relation, in a rule over a schema that declares it, the derived relation `name` of the definition `query`,
 * whatever the installation infers of its storage.
 */
type SourceScope =
	| { readonly kind: "anywhere" }
	| { readonly kind: "relation"; readonly desc: RelationDesc }
	| { readonly kind: "interior"; readonly ctx: RuleContext }
	| { readonly kind: "self"; readonly token: object }
	| { readonly kind: "written"; readonly over: Level }
	| { readonly kind: "declared"; readonly name: string; readonly query: QueryDesc }

const anywhere: SourceScope = Object.freeze({ kind: "anywhere" })

export interface SourceInfo {
	readonly desc: OpenSource
	readonly heading: Heading
	/** The relation variables over this source come from. */
	readonly origin: SourceOrigin
	/** Where the source may be matched (SourceScope). */
	readonly scope: SourceScope
	readonly label: string
}

const sources = new WeakMap<object, SourceInfo>()

export const registeredSource = (value: unknown): SourceInfo | undefined =>
	hasProperties(value) ? sources.get(value) : undefined

/**
 * A source value a rule matches, registered with what the builder knows of it (SourceInfo): its value's heading is its
 * heading's typed record of carriers, at the type its caller states (heading.ts headingCarriers), and its variables come
 * from no relation (noOrigin).
 */
export const registerSource = <C extends Carriers>(
	info: Pick<SourceInfo, "desc" | "heading" | "scope" | "label">
): Made & Headed<C> => {
	const value = Object.freeze({
		...builtMark,
		heading: carriersRecord<C>(headingCarriers(info.heading))
	})
	sources.set(value, {
		desc: info.desc,
		heading: info.heading,
		origin: noOrigin,
		scope: info.scope,
		label: info.label
	})
	return value
}

/**
 * A source value made outside this package, for a source kind whose builder lives elsewhere: a read-back's delta
 * sources are made by the ChangeSet package from the written relation's heading.
 */
export const sourceValue = <C extends Carriers>(
	desc: OpenSource,
	sourceHeading: Heading,
	label: string
): Made & Headed<C> =>
	registerSource<C>({
		desc,
		heading: sourceHeading,
		scope: anywhere,
		label
	})

/** Whether a value is a query or a bound query, whose rows a call's rows argument or a relation parameter's binding
 * reads (rowsSource). */
export const isRowsValue = (value: unknown): boolean =>
	registeredSource(value)?.desc.kind === "query" || queryState(value) !== undefined

/**
 * The rows of a query, read where a relation is taken, a call's rows argument or a relation parameter's binding: a
 * query or a bound query, its query and its bind map (RowsDesc), and where a source that reads them may be matched,
 * its source info's scope.
 */
export const rowsSource = (
	value: unknown,
	label: string,
	env: ScalarEnv
): { readonly info: SourceInfo; readonly rows: OpenRows } => {
	const info = sourceInfo(value, label, env)
	if (info.desc.kind !== "query") {
		throw malformed(label, "rows: a query or a bound query, Q.bind({ ... })")
	}
	return { info, rows: { kind: "rows", query: info.desc.query, bind: info.desc.bind } }
}

/**
 * The rows of a declared function's call as a source (query/build/call.ts): `desc`, its heading the function's result
 * heading's, matched where its rows arguments may be, each a query or a bound query (`rows`): over the
 * highest of the levels they are written over (schema/level.ts highestLevel), every one a level of it, however many
 * query(S) built them over one S; or anywhere where it takes none. Rows arguments over levels none of which holds every
 * other are refused.
 */
export const callSourceValue = <C extends Carriers>(
	desc: OpenSource,
	sourceHeading: Heading,
	rows: ReadonlyArray<SourceInfo>,
	label: string
): Made & Headed<C> =>
	registerSource<C>({
		desc,
		heading: sourceHeading,
		scope: callScopeOf(rows, label),
		label
	})

/**
 * Where a call of rows arguments `rows` may be matched (callScope), refused where their levels have no highest: what
 * Fn.rows and Fn.row check of their arguments where they build the call (query/build/call.ts sourceArgs), whatever the
 * row's fields, and each source of the call is matched over.
 */
export const callScopeOf = (rows: ReadonlyArray<SourceInfo>, label: string): SourceScope =>
	callScope(
		rows.flatMap((r) => (r.scope.kind === "written" ? [r.scope.over] : [])),
		label
	)

/** Where a call whose rows arguments are written over `levels` may be matched: over the highest, or anywhere for none. */
const callScope = (levels: ReadonlyArray<Level>, label: string): SourceScope => {
	if (!isNonEmpty(levels)) {
		return anywhere
	}
	const over = highestLevel(levels)
	if (over === undefined) {
		refuseCrossing(levels, builderLoc(label, []), "rows")
		throw malformed(
			label,
			"rows arguments over levels of one schema, each a level of the highest of them"
		)
	}
	return { kind: "written", over }
}

/** The field descriptors a context value holds. */
const descriptorsOf = (
	value: Readonly<Record<string, unknown>>
): Readonly<Record<string, unknown>> => (hasProperties(value["fields"]) ? value["fields"] : {})

/**
 * The heading of a relation, roster or closed relation value: each field a column of its descriptor's type and carrier
 * (heading.ts descriptorHeading), and a roster's id the code column of the roster itself, read through the
 * installation's names for its codes, typed by its descriptor.
 */
export const relationHeading = (value: unknown, env: ScalarEnv, label: string): Heading => {
	const named = relationOrClosed(value, label)
	switch (named.kind) {
		case "relation":
		case "closedRelation":
			return descriptorHeading(Object.entries(named.fields), named.descriptors, env, label)
		case "closed":
			return heading(
				[
					[
						"id",
						typedField(
							describeFieldOrThrow(named.descriptors["id"], SourceLoc(`${label} id`, [])).scalar,
							Object.freeze({
								...unstatedMark,
								column: codeColumn(named.roster.closed, named.roster.handles),
								sql: "code"
							})
						)
					]
				],
				[]
			)
	}
}

/**
 * What a derived or world relation's variables are typed by: its definition's heading, which the builder knows when the
 * definition is a query value it made.
 */
const derivedHeading = (
	value: Readonly<Record<string, unknown>>,
	env: ScalarEnv,
	label: string
): Heading => {
	const definition = queryState(value["definition"])
	if (definition !== undefined) {
		return definition.heading
	}
	return stageHeading(queryDescOf(value["definition"], label).stage, env)
}

/**
 * What a relation-like source is: an owned value's kind, or the kind a JavaScript caller's look-alike record states,
 * which schema/relation.ts relationDescOf re-admits through relation(...), closed.ordered(...) or closed.unordered(...).
 */
const relationKindOf = (value: Readonly<Record<string, unknown>>): OwnedKind | undefined => {
	const owned = ownedKind(value)
	if (owned !== undefined) {
		return owned
	}
	const spelled = value["kind"]
	return spelled === "relation" || spelled === "closed" || spelled === "closedRelation"
		? spelled
		: undefined
}

/** Whether a relation-like source is an ordinary relation, a roster or a closed relation (relationKindOf). */
const isOrdinaryOrClosed = (value: Readonly<Record<string, unknown>>): boolean => {
	const kind = relationKindOf(value)
	return kind === "relation" || kind === "closed" || kind === "closedRelation"
}

/**
 * What a rule reads of `value` it matches or negates: a registered source's own; a query's, written over its schema; a
 * derived relation, a world entry or a stored relation, by its name, a derived relation whether or not the installation
 * stores it (the checker reads it as a relation, the lowering a live one through its definition, ir/derived.ts).
 */
export const sourceInfo = (value: unknown, label: string, env: ScalarEnv): SourceInfo => {
	if (!hasProperties(value)) {
		throw malformed(label, "a source: a relation, a query, a bound query or a relation parameter")
	}
	const registered = sources.get(value)
	if (registered !== undefined) {
		return registered
	}
	const query = queryState(value)
	if (query !== undefined) {
		if (isOrdered(query)) {
			throw malformed(
				label,
				"a Query, not an Ordered: take(k) closes an ordered query back into a set that can be matched"
			)
		}
		const stage = query.desc.stage
		return {
			desc: { kind: "query", query: publicDesc(query, label), bind: {} },
			heading: query.heading,
			origin: noOrigin,
			scope: { kind: "written", over: query.schema.over },
			/** A named query is labelled by its diagnostic name. */
			label: stage.kind === "named" ? stage.name : "query"
		}
	}
	const derived = derivedDraftOf(value)
	if (derived !== undefined) {
		return {
			desc: { kind: "relation", name: derived.name },
			heading: derivedHeading(value, env, label),
			origin: relationOrigin(derived.name),
			scope: { kind: "declared", name: derived.name, query: derived.query },
			label: derived.name
		}
	}
	const world = worldDraftOf(value)
	if (world !== undefined) {
		return {
			desc: { kind: "relation", name: world.name },
			heading: derivedHeading(value, env, label),
			origin: relationOrigin(world.name),
			scope: anywhere,
			label: world.name
		}
	}
	const context = contextDescOf(value)
	if (context !== undefined) {
		return {
			desc: { kind: "context", context },
			heading: descriptorHeading(Object.entries(context.fields), descriptorsOf(value), env, label),
			origin: relationOrigin(context.name),
			scope: anywhere,
			label: context.name
		}
	}
	if (isOrdinaryOrClosed(value)) {
		const relation = relationDescOf(value, label)
		const name = relation.name
		return {
			desc: { kind: "relation", name },
			heading: relationHeading(value, env, label),
			origin: relationOrigin(name),
			scope: { kind: "relation", desc: relation },
			label: name
		}
	}
	throw malformed(
		label,
		"a source: a relation, closed, derived or world relation, a context, a query, a bound query, a relation parameter, an interior stage or self"
	)
}

/**
 * A relation-valued parameter: a heading of at least one field descriptor, as a relation has (a relation's own heading
 * is `R.fields`). Its value holds its heading of carriers, the fields' descriptors.
 */
export const relationParam = <C extends Carriers>(
	name: string,
	headingArg: C,
	env: ScalarEnv,
	label: string
): Made & { readonly heading: C } => {
	const carriers: Carriers = headingArg
	if (!isPlainRecord(carriers)) {
		throw malformed(label, "a heading: a record of field descriptors")
	}
	const fields = Object.entries(carriers)
	if (fields.length === 0) {
		throw malformed(
			label,
			"a heading of at least one field: a relation parameter is a list of rows, matched like a table"
		)
	}
	const descs: Record<string, FieldDesc> = {}
	for (const [field, descriptor] of fields) {
		descs[field] = fieldDesc(descriptor, `${label} ${field}`)
	}
	return registerSource<C>({
		desc: { kind: "param", name, heading: descs },
		heading: carriersHeading(Object.entries(descs), carriers, env),
		scope: anywhere,
		label: `parameter ${name}`
	})
}
