import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { Array as Arr, Data, Option, Predicate, Record, Result } from "effect"
import { isArray, isObject } from "#model/json-tree.ts"
import type { JsonObject } from "#model/json-tree.ts"

/**
 * What `const` or `enum` holds an instance to: the values it lists (`const`'s one value), or, where the object
 * states neither, no value constraint.
 */
export type Constraint =
	| { readonly _tag: "Constrained"; readonly values: ReadonlyArray<Json> }
	| { readonly _tag: "Unconstrained" }

const unconstrained: Constraint = { _tag: "Unconstrained" }

/**
 * The keywords a schema walk reads of one Schema Object, each keyword absent read as what its absence means in JSON
 * Schema. Schema validation (the dialect's meta-schema) admits no other shape, so a keyword of another shape makes the
 * node `Unreadable`, never a node read as declaring less than it does.
 *
 * - `additionalProperties`: a schema its other members are held to, `true` or no keyword (every other member
 *   allowed), or `false` (none allowed).
 * - `allOf`, `prefixItems`, `required`: the list, empty where the keyword is absent.
 * - `anyOf`, `oneOf`: the branches, none where the keyword is absent or no array.
 * - `const`, `enum`: the values each lists (`Constraint`).
 * - `contentEncoding`: the encoding a string's content is sent in, or its text as it is.
 * - `format`: the format named, or none.
 * - `items`: the schema every item is held to, or no `items` keyword, so every item is admitted.
 * - `nullable`, `readOnly`: whether the keyword is `true`.
 * - `properties`: the named members' schemas the object declares (an object shape, even of no member), or no
 *   `properties` keyword, so the object declares no shape.
 * - `ref`: the `$ref` the object is, or an inline schema.
 * - `type`: the type names declared (one or more), or no `type`, so every type is admitted.
 * - `unfollowed`: whether it holds a keyword that can make a property required on a path a walk over `$ref` and
 *   `allOf` does not follow (`anyOf`, `oneOf`, `if`, `not`, `dependentRequired`, `dependentSchemas`), whatever its
 *   value; `then` and `else` apply only under `if`.
 */
interface SchemaKeywords {
	readonly additionalProperties:
		| { readonly _tag: "Schema" }
		| { readonly _tag: "Allowed" }
		| { readonly _tag: "Forbidden" }
	readonly allOf: ReadonlyArray<Json>
	readonly anyOf: ReadonlyArray<Json>
	readonly const: Constraint
	readonly contentEncoding:
		| { readonly _tag: "Encoded"; readonly encoding: string }
		| { readonly _tag: "Text" }
	readonly enum: Constraint
	readonly format:
		| { readonly _tag: "Formatted"; readonly name: string }
		| { readonly _tag: "Unformatted" }
	readonly items:
		| { readonly _tag: "ItemSchema"; readonly schema: Json }
		| { readonly _tag: "AnyItem" }
	readonly nullable: boolean
	readonly oneOf: ReadonlyArray<Json>
	readonly prefixItems: ReadonlyArray<Json>
	readonly properties:
		| { readonly _tag: "Shaped"; readonly members: JsonObject }
		| { readonly _tag: "Unshaped" }
	readonly readOnly: boolean
	readonly ref: { readonly _tag: "Reference"; readonly uri: string } | { readonly _tag: "Inline" }
	readonly required: ReadonlyArray<string>
	readonly type:
		| { readonly _tag: "Typed"; readonly names: Arr.NonEmptyReadonlyArray<string> }
		| { readonly _tag: "AnyType" }
	readonly unfollowed: boolean
}

type Parse<A> = (value: Json) => Option.Option<A>

const text: Parse<string> = Option.liftPredicate(Predicate.isString)

const list: Parse<ReadonlyArray<Json>> = Option.liftPredicate(isArray)

const texts: Parse<ReadonlyArray<string>> = Option.liftPredicate(
	(value: Json): value is ReadonlyArray<string> =>
		isArray(value) && Arr.every(value, Predicate.isString)
)

const object: Parse<JsonObject> = Option.liftPredicate(isObject)

const isTrue = (value: Json): Option.Option<boolean> => Option.some(value === true)

const typeKeyword: Parse<SchemaKeywords["type"]> = (value) =>
	Option.orElse(text(value).pipe(Option.map(Arr.of)), () =>
		Option.filter(texts(value), Arr.isReadonlyArrayNonEmpty)
	).pipe(Option.map((names) => ({ _tag: "Typed", names })))

/** The keywords whose presence `unfollowed` records. */
const unfollowedKeywords = [
	"anyOf",
	"dependentRequired",
	"dependentSchemas",
	"if",
	"not",
	"oneOf"
] as const

/**
 * The member `name` of `node` read by `parse`, `absent` where the node has no such member; none when it has another
 * shape.
 */
const keyword = <A>(node: JsonObject, name: string, absent: A, parse: Parse<A>): Option.Option<A> =>
	Option.match(Record.get(node, name), {
		onNone: () => Option.some(absent),
		onSome: parse
	})

/**
 * What `true` declares: nothing.
 */
const noKeywords: SchemaKeywords = {
	additionalProperties: { _tag: "Allowed" },
	allOf: [],
	anyOf: [],
	const: unconstrained,
	contentEncoding: { _tag: "Text" },
	enum: unconstrained,
	format: { _tag: "Unformatted" },
	items: { _tag: "AnyItem" },
	nullable: false,
	oneOf: [],
	prefixItems: [],
	properties: { _tag: "Unshaped" },
	readOnly: false,
	ref: { _tag: "Inline" },
	required: [],
	type: { _tag: "AnyType" },
	unfollowed: false
}

const keywordsOf = (node: JsonObject): Option.Option<SchemaKeywords> =>
	Option.all({
		additionalProperties: keyword(
			node,
			"additionalProperties",
			noKeywords.additionalProperties,
			(value): Option.Option<SchemaKeywords["additionalProperties"]> =>
				Option.some(
					Predicate.isObject(value)
						? { _tag: "Schema" }
						: value === false
							? { _tag: "Forbidden" }
							: { _tag: "Allowed" }
				)
		),
		allOf: keyword(node, "allOf", noKeywords.allOf, list),
		anyOf: keyword(
			node,
			"anyOf",
			noKeywords.anyOf,
			(value): Option.Option<SchemaKeywords["anyOf"]> => Option.some(isArray(value) ? value : [])
		),
		const: keyword(
			node,
			"const",
			noKeywords.const,
			(value): Option.Option<SchemaKeywords["const"]> =>
				Option.some({ _tag: "Constrained", values: [value] })
		),
		contentEncoding: keyword(
			node,
			"contentEncoding",
			noKeywords.contentEncoding,
			(value): Option.Option<SchemaKeywords["contentEncoding"]> =>
				Option.map(text(value), (encoding) => ({ _tag: "Encoded", encoding }))
		),
		enum: keyword(node, "enum", noKeywords.enum, (value): Option.Option<SchemaKeywords["enum"]> =>
			Option.map(list(value), (values) => ({ _tag: "Constrained", values }))
		),
		format: keyword(
			node,
			"format",
			noKeywords.format,
			(value): Option.Option<SchemaKeywords["format"]> =>
				Option.map(text(value), (name) => ({ _tag: "Formatted", name }))
		),
		items: keyword(
			node,
			"items",
			noKeywords.items,
			(schema): Option.Option<SchemaKeywords["items"]> =>
				Option.some({ _tag: "ItemSchema", schema })
		),
		nullable: keyword(node, "nullable", noKeywords.nullable, isTrue),
		oneOf: keyword(
			node,
			"oneOf",
			noKeywords.oneOf,
			(value): Option.Option<SchemaKeywords["oneOf"]> => Option.some(isArray(value) ? value : [])
		),
		prefixItems: keyword(node, "prefixItems", noKeywords.prefixItems, list),
		properties: keyword(
			node,
			"properties",
			noKeywords.properties,
			(value): Option.Option<SchemaKeywords["properties"]> =>
				Option.map(object(value), (members) => ({ _tag: "Shaped", members }))
		),
		readOnly: keyword(node, "readOnly", noKeywords.readOnly, isTrue),
		ref: keyword(node, "$ref", noKeywords.ref, (value): Option.Option<SchemaKeywords["ref"]> =>
			Option.map(text(value), (uri) => ({ _tag: "Reference", uri }))
		),
		required: keyword(node, "required", noKeywords.required, texts),
		type: keyword(node, "type", noKeywords.type, typeKeyword),
		unfollowed: Option.some(Arr.some(unfollowedKeywords, (name) => Record.has(node, name)))
	})

/** The values a `const` or `enum` lists, none where it constrains none. */
export const constrainedValues = (constraint: Constraint): Option.Option<ReadonlyArray<Json>> =>
	constraint._tag === "Constrained" ? Option.some(constraint.values) : Option.none()

/** The format an object's `format` names, none where it names none. */
export const formatOf = ({ format }: SchemaKeywords): Option.Option<string> =>
	format._tag === "Formatted" ? Option.some(format.name) : Option.none()

/** The schema an object's `items` holds every item to, none where it has no `items` and admits every item. */
export const itemSchemaOf = ({ items }: SchemaKeywords): Option.Option<Json> =>
	items._tag === "ItemSchema" ? Option.some(items.schema) : Option.none()

/** The named members' schemas an object's `properties` declares, none where it declares no shape. */
export const propertySchemas = ({ properties }: SchemaKeywords): JsonObject =>
	properties._tag === "Shaped" ? properties.members : {}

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
 * The first keyword `read` finds among a walk's objects, in walk order, with the place that declares it; none where
 * no object declares it.
 */
export const firstLocated = <K, T>(
	nodes: ReadonlyArray<Located<K>>,
	read: (keywords: SchemaKeywords) => Option.Option<T>
): Option.Option<{ readonly at: K; readonly value: T }> =>
	Arr.findFirst(nodes, (located) =>
		Option.map(read(located.keywords), (value) => ({ at: located.at, value }))
	)

/**
 * The type names a walk's objects declare (`FlattenedSchema.types`).
 */
const typesOf = <K>(
	graph: SchemaGraph<K>,
	nodes: ReadonlyArray<Located<K>>
): ReadonlyArray<string> => {
	const names: ReadonlyArray<string> = Option.match(
		firstLocated(nodes, ({ type }) =>
			type._tag === "Typed" ? Option.some(type.names) : Option.none()
		),
		{ onNone: () => [], onSome: ({ value }) => value }
	)
	const nullable =
		graph.nullable &&
		names.length > 0 &&
		!Arr.contains(names, "null") &&
		Arr.some(nodes, ({ keywords }) => keywords.nullable)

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
			keywords.ref._tag === "Inline" ? Option.some([]) : Option.map(graph.ref(frame.at), Arr.of)
		if (Option.isNone(targets)) {
			stops.push(Stop.Unread({ at: frame.at }))
		}

		const own = keywords.ref._tag === "Inline" || graph.siblings
		if (own) {
			nodes.push({ at: frame.at, keywords })
		}

		const members = own
			? Arr.map(keywords.allOf, (_, index) => graph.child(frame.at, "allOf", String(index)))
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
