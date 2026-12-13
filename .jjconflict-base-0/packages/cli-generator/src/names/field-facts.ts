import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { Array as Arr, Option, Order, Predicate, Record } from "effect"
import { isObject } from "#model/json-tree.ts"
import { constrainedValues, flattenSchema, formatOf, itemSchemaOf } from "#model/schema-graph.ts"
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
 * read every one, stopping nowhere, which a repeated flag whose schema declares no `items` does not. `prose` is every
 * object's `description`, else its `title`, in walk order, the first the flag's description; `defaults` every object's
 * `default` in walk order; `enums` every object's `enum`, the items' after the field's, the first the flag's values;
 * `int64` whether any of both is `format: int64` or has a bound outside the safe-integer range (design 4.5);
 * `maxLength` the tightest, a binary body's byte limit (MED-21), or unbounded where no object bounds it; `mediaTypes`
 * every `contentMediaType` in walk order, the first the flag's; `deprecated` and `readOnly` whether any says so.
 * `password` is whether any object of the walk read with every keyword beside a `$ref` (`secretGraph`), the items' for
 * a repeated flag, is `format: password` (ruling DR4).
 */
export interface FieldFacts {
	readonly complete: boolean
	readonly defaults: ReadonlyArray<PlacedDefault>
	readonly deprecated: boolean
	readonly enums: ReadonlyArray<ReadonlyArray<Json>>
	readonly int64: boolean
	readonly maxLength: LengthBound
	readonly mediaTypes: ReadonlyArray<string>
	readonly password: boolean
	readonly prose: ReadonlyArray<string>
	readonly readOnly: boolean
}

/** A field's length bound: the tightest `maxLength` its schema objects state, or unbounded where none states one. */
type LengthBound =
	| { readonly kind: "bounded"; readonly length: number }
	| { readonly kind: "unbounded" }

/**
 * What the `true` schema declares, the schema of a body whose media type declares none: nothing.
 */
export const trueFacts: FieldFacts = {
	complete: true,
	defaults: [],
	deprecated: false,
	enums: [],
	int64: false,
	maxLength: { kind: "unbounded" },
	mediaTypes: [],
	password: false,
	prose: [],
	readOnly: false
}

/** The keywords whose bound, outside the safe-integer range, makes an integer `int64` (design 4.5). */
const boundKeywords = ["exclusiveMaximum", "exclusiveMinimum", "maximum", "minimum"] as const

/**
 * The items of a repeated flag's schema: the first object's `items`, flattened, or none when the
 * schema declares no `items`, so no walk reaches them.
 */
const itemsOf = <K>(
	graph: SchemaGraph<K>,
	field: FlattenedSchema<K>
): Option.Option<FlattenedSchema<K>> =>
	Option.map(
		Arr.findFirst(field.nodes, ({ keywords }) => Option.isSome(itemSchemaOf(keywords))),
		({ at }) => flattenSchema(graph, graph.child(at, "items"))
	)

/** Whether a walk read every schema object it reached: it stopped at none. */
const readAll = <K>(flat: FlattenedSchema<K>): boolean => Arr.isReadonlyArrayEmpty(flat.stops)

/** The facts of the schema at `site`, and of its items for a repeated flag. */
export const factsAt = <K>(graph: SchemaGraph<K>, site: K, repeated: boolean): FieldFacts => {
	const field = flattenSchema(graph, site)
	const items: Option.Option<FlattenedSchema<K>> = repeated
		? itemsOf(graph, field)
		: Option.some({ nodes: [], stops: [], types: [] })
	const secrets = secretGraph(graph)
	const secretField = flattenSchema(secrets, site)
	const member = (located: Located<K>, name: string): Option.Option<Json> =>
		graph.node(located.at).pipe(
			Option.filter(isObject),
			Option.flatMap((object) => Record.get(object, name))
		)
	const text = (located: Located<K>, name: string): ReadonlyArray<string> =>
		member(located, name).pipe(Option.filter(Predicate.isString), Option.toArray)
	const reached = [
		...field.nodes,
		...Option.match(items, { onNone: () => [], onSome: ({ nodes }) => nodes })
	]
	const lengths = Arr.flatMap(field.nodes, (located) =>
		member(located, "maxLength").pipe(
			Option.filter(Predicate.isNumber),
			Option.filter((length) => Number.isSafeInteger(length) && length >= 0),
			Option.toArray
		)
	)
	const unsafeBound = (located: Located<K>): boolean =>
		Arr.some(boundKeywords, (keyword) =>
			member(located, keyword).pipe(
				Option.filter(Predicate.isNumber),
				Option.exists((bound) => Math.abs(bound) > Number.MAX_SAFE_INTEGER)
			)
		)

	return {
		complete: readAll(field) && Option.exists(items, readAll),
		defaults: Arr.flatMap(field.nodes, (located) =>
			member(located, "default").pipe(
				Option.map((value): PlacedDefault => ({ at: graph.key(located.at), value })),
				Option.toArray
			)
		),
		deprecated: Arr.some(field.nodes, (located) =>
			Option.contains(member(located, "deprecated"), true)
		),
		enums: Arr.flatMap(reached, ({ keywords }) => Option.toArray(constrainedValues(keywords.enum))),
		int64: Arr.some(
			reached,
			(located) => Option.contains(formatOf(located.keywords), "int64") || unsafeBound(located)
		),
		maxLength: Arr.isReadonlyArrayNonEmpty(lengths)
			? { kind: "bounded", length: Arr.min(lengths, Order.Number) }
			: { kind: "unbounded" },
		mediaTypes: Arr.flatMap(field.nodes, (located) => text(located, "contentMediaType")),
		password: Arr.some(
			repeated
				? Option.match(itemsOf(secrets, secretField), {
						onNone: (): ReadonlyArray<Located<K>> => [],
						onSome: ({ nodes }) => nodes
					})
				: secretField.nodes,
			({ keywords }) => Option.contains(formatOf(keywords), "password")
		),
		prose: Arr.flatMap(field.nodes, (located) => {
			const description = text(located, "description")

			return Arr.isReadonlyArrayNonEmpty(description) ? description : text(located, "title")
		}),
		readOnly: Arr.some(field.nodes, ({ keywords }) => keywords.readOnly)
	}
}
