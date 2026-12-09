import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { Array as Arr, Option, Order, Predicate, Record } from "effect"
import { isObject } from "#model/json-tree.ts"
import { flattenSchema } from "#model/schema-graph.ts"
import type { FlattenedSchema, Located, SchemaGraph } from "#model/schema-graph.ts"

/**
 * The graph a secret is read through: every keyword the document writes beside a `$ref`, on every line, so a
 * `format: password` is found wherever it sits (design invariant I4) and a reading fails closed.
 */
export const secretGraph = <K>(graph: SchemaGraph<K>): SchemaGraph<K> => ({
	...graph,
	siblings: true
})

/** A `default` a schema object declares, and that object's place (its graph `key`). */
interface PlacedDefault {
	readonly at: string
	readonly value: Json
}

/**
 * What a body flag's schema declares, read once from the schema objects it is the conjunction of (`flattenSchema`
 * under the graph's line rules: the schema, its `$ref` targets, with their siblings from 3.1, and its `allOf`
 * members), and, for a repeated flag, of its items (the first `items` among them). `complete` is whether both walks
 * read every one, stopping nowhere, which a repeated flag whose schema declares no `items` does not. `description` is
 * the first object's `description`, else its `title`; `defaults` every object's `default` in walk order; `enum` the
 * first, the items' after the field's; `int64` whether any of both is `format: int64` or has a bound outside the
 * safe-integer range (design 4.5); `maxLength` the tightest, a binary body's byte limit (MED-21); `mediaType` the
 * first `contentMediaType`; `deprecated` and `readOnly` whether any says so. `password` is whether any object of the
 * walk read with every keyword beside a `$ref` (`secretGraph`), the items' for a repeated flag, is `format: password`
 * (ruling DR4).
 */
export interface FieldFacts {
	readonly complete: boolean
	readonly defaults: ReadonlyArray<PlacedDefault>
	readonly deprecated: boolean
	readonly description: Option.Option<string>
	readonly enum: Option.Option<ReadonlyArray<Json>>
	readonly int64: boolean
	readonly maxLength: Option.Option<number>
	readonly mediaType: Option.Option<string>
	readonly password: boolean
	readonly readOnly: boolean
}

/**
 * What the `true` schema declares, the schema of a body whose media type declares none: nothing.
 */
export const trueFacts: FieldFacts = {
	complete: true,
	defaults: [],
	deprecated: false,
	description: Option.none(),
	enum: Option.none(),
	int64: false,
	maxLength: Option.none(),
	mediaType: Option.none(),
	password: false,
	readOnly: false
}

/** The keywords whose bound, outside the safe-integer range, makes an integer `int64` (design 4.5). */
const boundKeywords = ["exclusiveMaximum", "exclusiveMinimum", "maximum", "minimum"] as const

/** The annotations of one schema object that its `SchemaKeywords` do not hold. */
interface Annotations {
	readonly default: Option.Option<Json>
	readonly deprecated: boolean
	readonly maxLength: Option.Option<number>
	readonly mediaType: Option.Option<string>
	readonly prose: Option.Option<string>
	readonly unsafeBound: boolean
}

const annotationsOf = (node: Option.Option<Json>): Annotations => {
	const object = Option.filter(node, isObject)
	const member = (name: string): Option.Option<Json> =>
		Option.flatMap(object, (found) => Record.get(found, name))
	const text = (name: string): Option.Option<string> =>
		Option.filter(member(name), Predicate.isString)

	return {
		default: member("default"),
		deprecated: Option.contains(member("deprecated"), true),
		maxLength: member("maxLength").pipe(
			Option.filter(Predicate.isNumber),
			Option.filter((length) => Number.isSafeInteger(length) && length >= 0)
		),
		mediaType: text("contentMediaType"),
		prose: Option.orElse(text("description"), () => text("title")),
		unsafeBound: Arr.some(boundKeywords, (keyword) =>
			member(keyword).pipe(
				Option.filter(Predicate.isNumber),
				Option.exists((bound) => Math.abs(bound) > Number.MAX_SAFE_INTEGER)
			)
		)
	}
}

interface Read<K> {
	readonly annotations: Annotations
	readonly located: Located<K>
}

/**
 * The items of a repeated flag's schema: the first object's `items`, flattened, or none when the
 * schema declares no `items`, so no walk reaches them.
 */
const itemsOf = <K>(
	graph: SchemaGraph<K>,
	field: FlattenedSchema<K>
): Option.Option<FlattenedSchema<K>> =>
	Option.map(
		Arr.findFirst(field.nodes, ({ keywords }) => keywords.items !== undefined),
		({ at }) => flattenSchema(graph, graph.child(at, "items"))
	)

/** Whether a walk read every schema object it reached: it stopped at none. */
const readAll = <K>(flat: FlattenedSchema<K>): boolean => Arr.isReadonlyArrayEmpty(flat.stops)

/** The schema objects a walk reached, or none for a walk that never ran. */
const nodesOf = <K>(flat: Option.Option<FlattenedSchema<K>>): ReadonlyArray<Located<K>> =>
	Option.match(flat, { onNone: () => [], onSome: ({ nodes }) => nodes })

/** The facts of the schema at `site`, and of its items for a repeated flag. */
export const factsAt = <K>(graph: SchemaGraph<K>, site: K, repeated: boolean): FieldFacts => {
	const field = flattenSchema(graph, site)
	const items: Option.Option<FlattenedSchema<K>> = repeated
		? itemsOf(graph, field)
		: Option.some({ nodes: [], stops: [], types: [] })
	const secrets = secretGraph(graph)
	const secretField = flattenSchema(secrets, site)
	const read = (located: Located<K>): Read<K> => ({
		annotations: annotationsOf(graph.node(located.at)),
		located
	})
	const fieldReads = Arr.map(field.nodes, read)
	const reached = [...fieldReads, ...items.pipe(nodesOf, Arr.map(read))]
	const lengths = Arr.getSomes(Arr.map(fieldReads, ({ annotations }) => annotations.maxLength))

	return {
		complete: readAll(field) && Option.exists(items, readAll),
		defaults: Arr.flatMap(fieldReads, ({ annotations, located }) =>
			annotations.default.pipe(
				Option.map((value): PlacedDefault => ({
					at: graph.key(located.at),
					value
				})),
				Option.toArray
			)
		),
		deprecated: Arr.some(fieldReads, ({ annotations }) => annotations.deprecated),
		description: Arr.findFirst(fieldReads, ({ annotations }) => annotations.prose),
		enum: Arr.findFirst(reached, ({ located }) => Option.fromUndefinedOr(located.keywords.enum)),
		int64: Arr.some(
			reached,
			({ annotations, located }) => located.keywords.format === "int64" || annotations.unsafeBound
		),
		maxLength: Arr.isReadonlyArrayNonEmpty(lengths)
			? Option.some(Arr.min(lengths, Order.Number))
			: Option.none(),
		mediaType: Arr.findFirst(fieldReads, ({ annotations }) => annotations.mediaType),
		password: Arr.some(
			repeated ? nodesOf(itemsOf(secrets, secretField)) : secretField.nodes,
			({ keywords }) => keywords.format === "password"
		),
		readOnly: Arr.some(field.nodes, ({ keywords }) => keywords.readOnly === true)
	}
}
