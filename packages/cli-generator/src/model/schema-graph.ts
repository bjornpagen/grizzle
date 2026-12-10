import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { Array as Arr, Data, Option, Predicate, Record, Result } from "effect"
import { isArray, isObject } from "#model/json-tree.ts"
import type { JsonObject } from "#model/json-tree.ts"

/**
 * The keywords a schema walk reads of one Schema Object, each `undefined` when absent. Schema
 * validation (the dialect's meta-schema) admits no other shape, so a keyword of another shape makes
 * the node `Unreadable`, never a node read as declaring less than it does. `anyOf`, `oneOf`, `if`,
 * `not`, `dependentRequired` and `dependentSchemas` are read for their presence: a walk over `$ref`
 * and `allOf` does not decide what they require.
 */
interface SchemaKeywords {
	readonly additionalProperties: Json | undefined
	readonly allOf: ReadonlyArray<Json> | undefined
	readonly anyOf: Json | undefined
	readonly const: Json | undefined
	readonly contentEncoding: string | undefined
	readonly dependentRequired: Json | undefined
	readonly dependentSchemas: Json | undefined
	readonly enum: ReadonlyArray<Json> | undefined
	readonly format: string | undefined
	readonly if: Json | undefined
	readonly items: Json | undefined
	readonly not: Json | undefined
	readonly nullable: Json | undefined
	readonly oneOf: Json | undefined
	readonly prefixItems: ReadonlyArray<Json> | undefined
	readonly properties: JsonObject | undefined
	readonly readOnly: Json | undefined
	readonly ref: string | undefined
	readonly required: ReadonlyArray<string> | undefined
	readonly type: string | ReadonlyArray<string> | undefined
}

type Parse<A> = (value: Json) => Option.Option<A>

const anything: Parse<Json> = Option.some

const text: Parse<string> = Option.liftPredicate(Predicate.isString)

const list: Parse<ReadonlyArray<Json>> = Option.liftPredicate(isArray)

const texts: Parse<ReadonlyArray<string>> = Option.liftPredicate(
	(value: Json): value is ReadonlyArray<string> =>
		isArray(value) && Arr.every(value, Predicate.isString)
)

const object: Parse<JsonObject> = Option.liftPredicate(isObject)

const typeKeyword: Parse<string | ReadonlyArray<string>> = (value) =>
	Option.orElse(text(value), () => texts(value))

/**
 * The member `name` of `node` read by `parse`: `undefined` when absent, none when it has another
 * shape.
 */
const keyword = <A>(
	node: JsonObject,
	name: string,
	parse: Parse<A>
): Option.Option<A | undefined> =>
	Option.match(Record.get(node, name), {
		onNone: () => Option.some(undefined),
		onSome: parse
	})

const keywordsOf = (node: JsonObject): Option.Option<SchemaKeywords> =>
	Option.all({
		additionalProperties: keyword(node, "additionalProperties", anything),
		allOf: keyword(node, "allOf", list),
		anyOf: keyword(node, "anyOf", anything),
		const: keyword(node, "const", anything),
		contentEncoding: keyword(node, "contentEncoding", text),
		dependentRequired: keyword(node, "dependentRequired", anything),
		dependentSchemas: keyword(node, "dependentSchemas", anything),
		enum: keyword(node, "enum", list),
		format: keyword(node, "format", text),
		if: keyword(node, "if", anything),
		items: keyword(node, "items", anything),
		not: keyword(node, "not", anything),
		nullable: keyword(node, "nullable", anything),
		oneOf: keyword(node, "oneOf", anything),
		prefixItems: keyword(node, "prefixItems", list),
		properties: keyword(node, "properties", object),
		readOnly: keyword(node, "readOnly", anything),
		ref: keyword(node, "$ref", text),
		required: keyword(node, "required", texts),
		type: keyword(node, "type", typeKeyword)
	})

/**
 * A schema graph a walk reads: the node at a place, the place a `$ref` there names (none when the
 * graph cannot follow it), and the place below one. `key` is a place's identity. `siblings` is the
 * line's `$ref` rule: from OpenAPI 3.1 (JSON Schema 2020-12) the keywords beside a `$ref` apply with
 * its target; in 3.0 a `$ref` stands for its target alone and its siblings are ignored. `nullable` is
 * the line's `nullable` rule: in 3.0 `nullable: true` admits `null` beside the declared types; from
 * 3.1 `nullable` is no keyword and `null` is a type like any other.
 */
export interface SchemaGraph<K> {
	readonly child: (at: K, ...tokens: readonly string[]) => K
	readonly key: (at: K) => string
	readonly node: (at: K) => Option.Option<Json>
	readonly nullable: boolean
	readonly ref: (at: K) => Option.Option<K>
	readonly siblings: boolean
}

/**
 * One schema object a walk reached, and its place.
 */
export interface Located<K> {
	readonly at: K
	readonly keywords: SchemaKeywords
}

/**
 * A place where a walk stopped without reading a schema object: the `false` schema, which no
 * instance satisfies, or a place it cannot read through (a cycle, a place reached again on its own
 * path; a `$ref` it cannot follow; a node that is no readable schema).
 */
type Stop<K> = Data.TaggedEnum<{
	False: { readonly at: K }
	Unread: { readonly at: K }
}>

interface StopDefinition extends Data.TaggedEnum.WithGenerics<1> {
	readonly taggedEnum: Stop<this["A"]>
}

export const Stop = Data.taggedEnum<StopDefinition>()

/**
 * The schema objects a schema is the conjunction of, through `$ref` and `allOf`: the schema, its
 * `$ref` target, then its `allOf` members, depth first in document order, each place once, so a
 * graph that reuses members costs its size; and the places it stopped at, in the same order. A walk
 * with no stop read every one. `types` are the type names the schema declares: the first `type`
 * among its objects, and `null` beside them where the line's `nullable` rule admits it (a 3.0
 * `nullable: true` among its objects beside a declared type); none when no object declares a type.
 */
export interface FlattenedSchema<K> {
	readonly nodes: ReadonlyArray<Located<K>>
	readonly stops: ReadonlyArray<Stop<K>>
	readonly types: ReadonlyArray<string>
}

/**
 * The first keyword `read` finds among a walk's objects, in walk order, with the place that declares it.
 */
export const firstLocated = <K, T>(
	nodes: ReadonlyArray<Located<K>>,
	read: (keywords: SchemaKeywords) => T | undefined
): { readonly at: K; readonly value: T } | undefined => {
	for (const located of nodes) {
		const value = read(located.keywords)
		if (value !== undefined) {
			return { at: located.at, value }
		}
	}

	return undefined
}

/**
 * The type names a walk's objects declare (`FlattenedSchema.types`).
 */
const typesOf = <K>(
	graph: SchemaGraph<K>,
	nodes: ReadonlyArray<Located<K>>
): ReadonlyArray<string> => {
	const declared = firstLocated(nodes, (keywords) => keywords.type)?.value
	const names: ReadonlyArray<string> = declared === undefined ? [] : Arr.ensure(declared)
	const nullable =
		graph.nullable &&
		names.length > 0 &&
		!Arr.contains(names, "null") &&
		Arr.some(nodes, ({ keywords }) => keywords.nullable === true)

	return nullable ? [...names, "null"] : names
}

type Frame<K> = Data.TaggedEnum<{
	Enter: { readonly at: K }
	Exit: { readonly key: string }
}>

interface FrameDefinition extends Data.TaggedEnum.WithGenerics<1> {
	readonly taggedEnum: Frame<this["A"]>
}

const Frame = Data.taggedEnum<FrameDefinition>()

/**
 * What `true` declares: nothing.
 */
const noKeywords: SchemaKeywords = {
	additionalProperties: undefined,
	allOf: undefined,
	anyOf: undefined,
	const: undefined,
	contentEncoding: undefined,
	dependentRequired: undefined,
	dependentSchemas: undefined,
	enum: undefined,
	format: undefined,
	if: undefined,
	items: undefined,
	not: undefined,
	nullable: undefined,
	oneOf: undefined,
	prefixItems: undefined,
	properties: undefined,
	readOnly: undefined,
	ref: undefined,
	required: undefined,
	type: undefined
}

/**
 * The keywords of the schema at `at`, or the stop it is: the `false` schema, and a missing node or
 * one of no schema's shape, none of which a walk can read as declaring less.
 */
const keywordsAt = <K>(at: K, node: Json): Result.Result<SchemaKeywords, Stop<K>> => {
	if (node === true) {
		return Result.succeed(noKeywords)
	}

	if (node === false) {
		return Result.fail(Stop.False({ at }))
	}

	return object(node).pipe(
		Option.flatMap(keywordsOf),
		Result.fromOption(() => Stop.Unread({ at }))
	)
}

/**
 * The one walk of a schema's `$ref` and `allOf` graph (design 6.3): an iterative depth-first
 * search whose `Exit` frames close a place's path, so a place on the path again is a cycle and a
 * place done is read once.
 */
export const flattenSchema = <K>(graph: SchemaGraph<K>, start: K): FlattenedSchema<K> => {
	const done = new Set<string>()
	const path = new Set<string>()
	const nodes: Located<K>[] = []
	const stops: Stop<K>[] = []
	const pending: Frame<K>[] = [Frame.Enter({ at: start })]
	for (let frame = pending.pop(); frame !== undefined; frame = pending.pop()) {
		if (Frame.$is("Exit")(frame)) {
			path.delete(frame.key)
			continue
		}

		const key = graph.key(frame.at)
		if (path.has(key)) {
			stops.push(Stop.Unread({ at: frame.at }))
			continue
		}

		if (done.has(key)) {
			continue
		}

		done.add(key)

		const found = Option.match(graph.node(frame.at), {
			onNone: (): Result.Result<SchemaKeywords, Stop<K>> =>
				Result.fail(Stop.Unread({ at: frame.at })),
			onSome: (node) => keywordsAt(frame.at, node)
		})
		if (Result.isFailure(found)) {
			stops.push(found.failure)
			continue
		}

		const keywords = found.success
		/**
		 * The place the `$ref` here names: none when the graph cannot follow it, a stop at the `$ref`.
		 */
		const targets: Option.Option<ReadonlyArray<K>> =
			keywords.ref === undefined ? Option.some([]) : Option.map(graph.ref(frame.at), Arr.of)
		if (Option.isNone(targets)) {
			stops.push(Stop.Unread({ at: frame.at }))
		}

		const own = keywords.ref === undefined || graph.siblings
		if (own) {
			nodes.push({ at: frame.at, keywords })
		}

		const members = own
			? Arr.map(keywords.allOf ?? [], (_, index) => graph.child(frame.at, "allOf", String(index)))
			: []
		const next = [...Option.getOrElse(targets, () => []), ...members]
		path.add(key)
		pending.push(Frame.Exit({ key }))
		for (const at of Arr.reverse(next)) {
			pending.push(Frame.Enter({ at }))
		}
	}

	return { nodes, stops, types: typesOf(graph, nodes) }
}

/**
 * The schema a value is held to: the one at a place of the graph, or JSON Schema's `true`, which a site stating no
 * schema holds and which admits every value.
 */
export type ValueSchema<K> = { readonly _tag: "At"; readonly at: K } | { readonly _tag: "AnyValue" }

/** The `true` schema, which a site stating no schema holds. */
export const anyValue: ValueSchema<never> = { _tag: "AnyValue" }

/** The schema at `at`. */
export const schemaAt = <K>(at: K): ValueSchema<K> => ({ _tag: "At", at })

/** The walk of a value's schema (`flattenSchema`); the `true` schema's declares nothing. */
export const flattenValue = <K>(
	graph: SchemaGraph<K>,
	schema: ValueSchema<K>
): FlattenedSchema<K> =>
	schema._tag === "At" ? flattenSchema(graph, schema.at) : { nodes: [], stops: [], types: [] }
