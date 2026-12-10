import type { Json } from "@bjornpagen/grizzle-text/utf8"
import {
	Array as Arr,
	Brand,
	Data,
	Equal,
	Option,
	Order,
	Predicate,
	Record,
	Result,
	String as Str
} from "effect"
import { admitsEverything } from "#model/annotation.ts"
import { defsKeyOf, defsRef } from "#model/defs-ref.ts"
import type { MediaAlternative } from "#model/entities.ts"
import { isArray, isObject } from "#model/json-tree.ts"
import type { JsonObject } from "#model/json-tree.ts"
import { evaluateTokensResult, formatPointer } from "#model/pointer.ts"
import { firstLocated, flattenSchema } from "#model/schema-graph.ts"
import type { FlattenedSchema, SchemaGraph } from "#model/schema-graph.ts"
import type { SpecLine } from "#model/spec-section.ts"
import { factsAt, secretGraph, trueFacts } from "#names/field-facts.ts"
import type { FieldFacts } from "#names/field-facts.ts"
import type { FoldNote } from "#names/fold.ts"
import { foldKebab } from "#names/fold.ts"
import type { FieldEncoding } from "#runtime-src/runtime/input.ts"

/**
 * What a flag carries: a typed scalar, a JSON text (`--<prop> <json>`), a file path or `-` (a
 * binary multipart part, or a base64 body property or multipart part the runtime encodes from the
 * file), the whole body, or the ordered parts of a positional body (`part`, repeated, each a file
 * path or `-`).
 */
export type BodyFlagKind =
	| "body"
	| "body-file"
	| "boolean"
	| "file"
	| "integer"
	| "json"
	| "number"
	| "part"
	| "secret-file"
	| "string"

/**
 * One flag descriptor: the dotted kebab name without `--`, the RFC 6901 pointer of the wire
 * path inside the body (`""` for the whole-body flags), the kind, and whether the flag repeats.
 * A boolean is three-state (`--x`, `--no-x`, absent); a repeated flag is a scalar array.
 * `schemaPointer` is the source-document pointer of the property schema that declares the field
 * (`--describe` reports it; `""` for the whole-body flags): `/components/schemas/<name>/...` for a
 * component, the inline schema's own pointer otherwise, and for a schema in another document its
 * pointer there. `encoding` is a JSON or form base64 field's text encoding, which the runtime
 * applies to the file the flag names: some exactly for a lone `file` field of those codecs. `facts`
 * is what the field's schema declares (the body's own schema for the whole-body flags).
 */
/**
 * How a body field's value travels in its text: as it is, or text-encoded, a JSON or form base64 string's encoding
 * (`base64Encoding`), which the runtime applies to the file its flag names.
 */
export type FieldText =
	| { readonly encoding: FieldEncoding; readonly kind: "encoded" }
	| { readonly kind: "verbatim" }

const verbatim: FieldText = { kind: "verbatim" }

export interface BodyFlag {
	readonly encoding: FieldText
	readonly facts: FieldFacts
	readonly kind: BodyFlagKind
	readonly name: string
	readonly notes: readonly FoldNote[]
	readonly pointer: string
	readonly repeated: boolean
	readonly schemaPointer: string
}

/**
 * A property that has no field flag: its name folds to nothing (`EmptyFold`), or it is a multipart
 * part whose shape no part flag carries (`UnsupportedPart`: an array of objects, a map or a
 * `oneOf`/`anyOf`). Multipart bodies have no whole-body flags, so nothing else reaches it.
 */
export interface SkippedProperty {
	readonly pointer: string
	readonly reason: "EmptyFold" | "UnsupportedPart"
}

/**
 * A required body member whose schema admits exactly one value: the RFC 6901 pointer of its wire path inside the body
 * and that value. The request sends it, as it sends a constant parameter, and no flag reads it.
 */
interface BodyConstant {
	readonly pointer: string
	readonly value: Json
}

/** A field whose array items are password strings: its wire pointer and the source pointer of its schema. */
interface PasswordArray {
	readonly pointer: string
	readonly schemaPointer: string
}

interface FlattenedBody {
	readonly constants: readonly BodyConstant[]
	readonly flags: readonly BodyFlag[]
	/** The fields whose array items are password strings, which no flag sends (FMT-05), each once by its source. */
	readonly passwordArrays: readonly PasswordArray[]
	readonly skipped: readonly SkippedProperty[]
}

/** A `$ref` the body's `$defs` does not hold, or one that loops back into a definition being classified. */
class UnresolvedBodyRef extends Data.TaggedError("UnresolvedBodyRef")<{ readonly ref: string }> {}

/**
 * How deep body fields flatten into dotted flags (docs/project.md, Interface: "Body fields flatten to depth 2 as dotted
 * flags such as `--address.city`"); a deeper field is reached through `--body` or `--body-file`.
 *
 * @formatConstant the generated CLI's dotted body-field flag: at most two names, `--address.city`
 */
const maxDepth = 2

/**
 * The keyword `key` of a schema node, where the node states it. A node `decodeNode` answers has its `$ref`, `allOf`,
 * `properties` and `type`, where stated, in the shapes this module reads.
 */
const keyword = (node: JsonObject, key: string): Option.Option<Json> => Record.get(node, key)

/** A node's `$ref`, where it states one. */
const refOf = (node: JsonObject): Option.Option<string> =>
	Option.filter(keyword(node, "$ref"), Predicate.isString)

/** A node's `allOf` members, where it states them. */
const allOfOf = (node: JsonObject): Option.Option<readonly Json[]> =>
	Option.filter(keyword(node, "allOf"), isArray)

/** A node's `properties`, none where it states no object of them. */
const propertiesOf = (node: JsonObject): JsonObject =>
	keyword(node, "properties").pipe(
		Option.filter(isObject),
		Option.getOrElse(() => ({}))
	)

/** Whether a node's keyword `key` is the text `value`. */
const keywordIs = (node: JsonObject, key: string, value: string): boolean =>
	Option.contains(keyword(node, key), value)

/**
 * The types a node admits, as its `type` keyword states them: one type it names (`named`, `object` for a node with
 * `properties` and no `type`), a list of types (`listed`), or every type, where it states none (`any`).
 */
type NodeType =
	| { readonly kind: "any" }
	| { readonly kind: "listed"; readonly types: readonly string[] }
	| { readonly kind: "named"; readonly type: string }

const nodeTypeOf = (node: JsonObject): NodeType =>
	keyword(node, "type").pipe(
		Option.filter(isTypeKeyword),
		Option.match({
			onNone: (): NodeType =>
				Record.has(node, "properties") ? { kind: "named", type: "object" } : { kind: "any" },
			onSome: (type): NodeType =>
				Predicate.isString(type) ? { kind: "named", type } : { kind: "listed", types: type }
		})
	)

/** Whether a node names the one type `name`. */
const declares = (type: NodeType, name: string): boolean =>
	type.kind === "named" && type.type === name

const isTypeKeyword = (value: Json): value is string | readonly string[] =>
	Predicate.isString(value) || (Arr.isArray(value) && Arr.every(value, Predicate.isString))

/**
 * Read only the keyword shapes this module uses, one level deep: children are never walked, so
 * one visit costs the keyword count, not the subtree size. A keyword of the wrong shape makes
 * the node opaque.
 */
const decodeNode = (json: Json): Option.Option<JsonObject> => {
	if (!isObject(json)) {
		return Option.none()
	}

	const { $ref, allOf, properties, type } = json
	const wellFormed =
		($ref === undefined || Predicate.isString($ref)) &&
		(allOf === undefined || Arr.isArray(allOf)) &&
		(properties === undefined || isObject(properties)) &&
		(type === undefined || isTypeKeyword(type))

	return wellFormed ? Option.some(json) : Option.none()
}

type Scalar = "boolean" | "file" | "integer" | "number" | "string"

/** A place in the schema store: a `$defs` key and the pointer tokens below its schema. */
interface Site {
	readonly key: string
	readonly tokens: readonly string[]
}

/** The node at a store place, none where the store holds nothing there. */
const nodeAt = (defs: JsonObject, { key, tokens }: Site): Option.Option<Json> =>
	Option.flatMap(Record.get(defs, key), (root) =>
		Result.getSuccess(evaluateTokensResult(root, tokens))
	)

/**
 * A store place's identity: the RFC 6901 pointer of its node from the store's `$defs` map, its key the first token,
 * the place a validation edit's key and path name too.
 */
export const placeOf = ({ key, tokens }: Site): string => formatPointer([key, ...tokens])

/**
 * The schema store as one SchemaGraph (model/schema-graph.ts): a place is a `$defs` key and the tokens below it, and
 * a `$ref` names a key by the store's one codec (`defsKeyOf`). Every reading of a stored schema through `$ref` and
 * `allOf` (read-only, password, a parameter's value shape, a body flag's facts) walks it by `flattenSchema`, under the
 * line's `$ref` and `nullable` rules.
 */
const storeGraph = (defs: JsonObject, line: SpecLine): SchemaGraph<Site> => ({
	child: (at, ...tokens) => ({ key: at.key, tokens: [...at.tokens, ...tokens] }),
	key: placeOf,
	node: (at) => nodeAt(defs, at),
	nullable: line === "3.0",
	ref: (at) =>
		Option.flatMap(nodeAt(defs, at), (node) => {
			const ref = isObject(node) ? node["$ref"] : undefined
			const key = Predicate.isString(ref) ? defsKeyOf(ref) : undefined

			return key !== undefined && Record.has(defs, key)
				? Option.some({ key, tokens: [] })
				: Option.none()
		}),
	siblings: line !== "3.0"
})

/** The store place a key names: its schema itself. */
const storeSite = (key: string): Site => ({ key, tokens: [] })

/** The `anyOf` and `oneOf` branches of a walk's schemas, each by its place. */
const branchesOf = (graph: SchemaGraph<Site>, nodes: FlattenedSchema<Site>["nodes"]): Site[] =>
	Arr.flatMap(nodes, ({ at, keywords }) => [
		...(isArray(keywords.anyOf)
			? Arr.map(keywords.anyOf, (_, index) => graph.child(at, "anyOf", String(index)))
			: []),
		...(isArray(keywords.oneOf)
			? Arr.map(keywords.oneOf, (_, index) => graph.child(at, "oneOf", String(index)))
			: [])
	])

/**
 * Whether some schema of `site`'s walk, or of the walk of any `anyOf` or `oneOf` branch below it, reads `found`. Each
 * place is walked once, so a cycle of branches ends it.
 */
const anyBranch = (
	graph: SchemaGraph<Site>,
	site: Site,
	found: (nodes: FlattenedSchema<Site>["nodes"]) => boolean
): boolean => {
	const seen = new Set<string>()
	const pending = [site]
	for (let at = pending.pop(); at !== undefined; at = pending.pop()) {
		const key = graph.key(at)
		if (seen.has(key)) {
			continue
		}

		seen.add(key)
		const { nodes } = flattenSchema(graph, at)
		if (found(nodes)) {
			return true
		}

		for (const branch of branchesOf(graph, nodes)) {
			pending.push(branch)
		}
	}

	return false
}

/**
 * Whether the schema at `site` carries `format: password` on any schema its `$ref` and `allOf` walk reaches or in any
 * `anyOf` or `oneOf` branch (design 13.1 R4). It never descends into `properties` or `items`.
 */
const isPasswordAt = (graph: SchemaGraph<Site>, site: Site): boolean =>
	anyBranch(secretGraph(graph), site, (nodes) =>
		Arr.some(nodes, ({ keywords }) => keywords.format === "password")
	)

/** Whether the schema at `site` is an array whose `items` is a password string, on any schema or branch it reaches. */
const hasPasswordItemsAt = (graph: SchemaGraph<Site>, site: Site): boolean =>
	anyBranch(secretGraph(graph), site, (nodes) =>
		Arr.some(
			nodes,
			({ at, keywords }) =>
				keywords.items !== undefined && isPasswordAt(graph, graph.child(at, "items"))
		)
	)

/**
 * Whether the stored schema at `key` is a `format: password` schema or an array of password strings, by the readings
 * that make a body field a secret-file flag or give it none; output redacts a header whose schema it is.
 */
export const isPasswordSchema = (defs: JsonObject, line: SpecLine, key: string): boolean => {
	const graph = storeGraph(defs, line)

	return isPasswordAt(graph, storeSite(key)) || hasPasswordItemsAt(graph, storeSite(key))
}

const scalarTypes = ["boolean", "integer", "number", "string"] as const

/** A JSON Schema type a parameter value is given as one text of. */
type ScalarType = (typeof scalarTypes)[number]

/**
 * The one type a walk's declared types name beside `null` (which the line's `nullable` may add); none for a list of
 * several types or an untyped schema.
 */
const onlyTypeOf = (types: ReadonlyArray<string>): string | undefined => {
	const [only, ...more] = Arr.filter(types, (type) => type !== "null")

	return more.length === 0 ? only : undefined
}

/**
 * The scalar type a walk declares, or `untyped` where its declared types name no one scalar type (several types, a
 * structured type, or none).
 */
export type ValueType = ScalarType | "untyped"

/** The scalar type a walk's declared types name, when their one type is a scalar type; `untyped` otherwise. */
const scalarOf = (types: ReadonlyArray<string>): ValueType => {
	const only = onlyTypeOf(types)

	return Option.getOrElse(
		Arr.findFirst(scalarTypes, (type) => type === only),
		(): ValueType => "untyped"
	)
}

/**
 * What a stored parameter schema's walk declares (design 6.1): an array, with the scalar type its `items` declare (the
 * first `items` among the walk's schemas, walked in turn), or a scalar type; either is `untyped` when the walk names
 * none.
 */
type ValueShape =
	| { readonly _tag: "Array"; readonly items: ValueType }
	| { readonly _tag: "Scalar"; readonly type: ValueType }

/**
 * The shape of the stored schema at `key`, read through its `$ref` and `allOf` walk under the line's rules, so a type
 * declared in an `allOf` member, or beside a 3.1 `$ref`, is read where it sits. A schema the walk cannot read names
 * no type.
 */
export const valueShapeOf = (defs: JsonObject, line: SpecLine, key: string): ValueShape => {
	const graph = storeGraph(defs, line)
	const { nodes, types } = flattenSchema(graph, storeSite(key))
	if (onlyTypeOf(types) !== "array") {
		return { _tag: "Scalar", type: scalarOf(types) }
	}

	const items = firstLocated(nodes, (keywords) => keywords.items)

	return {
		_tag: "Array",
		items:
			items === undefined
				? "untyped"
				: scalarOf(flattenSchema(graph, graph.child(items.at, "items")).types)
	}
}
/**
 * A property schema and the site of the `properties` entry that declares it.
 */
interface Property {
	readonly schema: Json
	readonly site: Site
}

/**
 * A schema's properties in key order (UTF-16 code units), the one order every walk of `flattenBody` reads, so what it
 * gives (its constants and a constant object's value among them) is a function of the schema's members, never of the
 * order the document lists them in (design 3.7; the request merges a form body's constants by pointer too). Only
 * `membersOf` makes one.
 */
type Members = ReadonlyMap<string, Property> & Brand.Brand<"KeyOrdered">

const keyOrdered: (members: ReadonlyMap<string, Property>) => Members = Brand.nominal<Members>()

/** Entries in key order: the order `Members` holds, and the one a constant object's value is built in. */
const inKeyOrder = <A>(
	entries: Iterable<readonly [string, A]>
): ReadonlyArray<readonly [string, A]> =>
	Arr.sort(
		entries,
		Order.mapInput(Order.String, ([key]: readonly [string, A]) => key)
	)

/** The `Members` of some entries, each key once. */
const membersOf = (entries: Iterable<readonly [string, Property]>): Members =>
	keyOrdered(new Map(inKeyOrder(entries)))

type Classified =
	| {
			readonly _tag: "Object"
			readonly properties: Members
			/**
			 * The names its `required` arrays list, its own and those of its `allOf` members.
			 */
			readonly required: ReadonlySet<string>
	  }
	| { readonly _tag: "Opaque" }
	| {
			readonly _tag: "Scalar"
			/** A JSON or form base64 string's text encoding (`base64Encoding`); verbatim for any other. */
			readonly encoding: FieldText
			readonly kind: Scalar
			readonly repeated: boolean
	  }

const opaque: Classified = { _tag: "Opaque" }

const inProgress = Symbol("inProgress")

/**
 * Per-call state: each `$defs` key is classified once, and an in-progress marker makes a cycle an
 * `UnresolvedBodyRef`, so classification ends on every finite store; each `$defs` key's one value
 * is read once too, so a store whose definitions share each other costs its size.
 */
interface Ctx {
	readonly defs: JsonObject
	/** The store as the line reads it (`storeGraph`), each flag's `facts` among its readings. */
	readonly graph: SchemaGraph<Site>
	/**
	 * JSON and form bodies: a base64 string property is a `file` flag, not a `string`.
	 */
	readonly base64Fields: boolean
	/**
	 * 3.0 only: `format: byte` marks a base64 string (D-ENC). On 3.1 and 3.2 it is an annotation and
	 * only `contentEncoding` does (FMT-10).
	 */
	readonly byteIsBase64: boolean
	/**
	 * Multipart only: the parts whose Encoding rule sends them base64 encoded. Each is a `file`
	 * part: the runtime encodes the file's bytes, so typed text is never encoded in their place.
	 */
	readonly base64Parts: ReadonlySet<string>
	/**
	 * Multipart only: the parts whose Encoding rule nests by name (design 6.3, HT:B16, ENC-07). An
	 * object part among them gets one dotted part flag per nested property instead of a JSON flag.
	 */
	readonly nestedParts: ReadonlySet<string>
	/**
	 * Multipart only: the parts whose Encoding rule nests by position (HT:B16, ENC-08, ENC-09). Each
	 * is one repeated file flag, its files in order, whatever its schema (the raw posture of HT:B15).
	 */
	readonly positionalParts: ReadonlySet<string>
	/**
	 * Form only: the properties whose Encoding rule the scalar switch marks (`nonStandardScalars`,
	 * design 6.1 Scalar switch). Each is one JSON-valued field flag (4.5 Not flattened), whatever its
	 * schema, never dotted object fields or a scalar flag.
	 */
	readonly scalarFields: ReadonlySet<string>
	/**
	 * The top-level properties normalize refused at `field` scope (`refusedFields`, design 8.5),
	 * multipart parts whose style the writer cannot send (ENC-40) among them. Each gets no flag and
	 * no notice.
	 */
	readonly refusedFields: ReadonlySet<string>
	/**
	 * Multipart only: a binary or `format: password` string is a `file` part, not a `string`.
	 */
	readonly fileParts: boolean
	/**
	 * 3.0 only: a read-only property is not offered as a flag (S30-31, D-SCH2). 3.1 and 3.2 keep
	 * it (SCH-51).
	 */
	readonly readOnlyOmitted: boolean
	readonly memo: Map<string, Result.Result<Classified, UnresolvedBodyRef> | typeof inProgress>
	readonly oneValues: Map<string, Result.Result<OneValue, UnresolvedBodyRef>>
}

/** The property parts of a multipart alternative whose rule declares a transfer encoding. */
const base64PartsOf = (encoding: MediaAlternative["encoding"]): ReadonlySet<string> =>
	new Set(
		Arr.flatMap(encoding, (rule) =>
			rule.contentEncoding !== undefined && rule.target.kind === "property"
				? [rule.target.name]
				: []
		)
	)

/** The property parts of a multipart alternative whose rule nests by name (ENC-07). */
const nestedPartsOf = (encoding: MediaAlternative["encoding"]): ReadonlySet<string> =>
	new Set(
		Arr.flatMap(encoding, (rule) =>
			rule.target.kind === "property" &&
			Arr.some(rule.nested ?? [], (nested) => nested.target.kind === "property")
				? [rule.target.name]
				: []
		)
	)

/** The property parts of a multipart alternative whose rule nests by position (ENC-08, ENC-09). */
const positionalPartsOf = (encoding: MediaAlternative["encoding"]): ReadonlySet<string> =>
	new Set(
		Arr.flatMap(encoding, (rule) =>
			rule.target.kind === "property" &&
			(rule.nestedItem !== undefined ||
				Arr.some(rule.nested ?? [], (nested) => nested.target.kind === "position"))
				? [rule.target.name]
				: []
		)
	)

/** The form properties whose Encoding rule the scalar switch marks (design 6.1 Scalar switch). */
const scalarFieldsOf = (encoding: MediaAlternative["encoding"]): ReadonlySet<string> =>
	new Set(
		Arr.flatMap(encoding, (rule) =>
			rule.nonStandard.deepObjectScalars && rule.target.kind === "property"
				? [rule.target.name]
				: []
		)
	)

const newCtx = (
	defs: JsonObject,
	graph: SchemaGraph<Site>,
	codec: "form" | "json" | "multipart",
	encoding: MediaAlternative["encoding"],
	refusedFields: readonly string[],
	line: SpecLine
): Ctx => ({
	base64Fields: codec === "json" || codec === "form",
	base64Parts: codec === "multipart" ? base64PartsOf(encoding) : new Set(),
	byteIsBase64: line === "3.0",
	defs,
	fileParts: codec === "multipart",
	graph,
	memo: new Map(),
	nestedParts: codec === "multipart" ? nestedPartsOf(encoding) : new Set(),
	oneValues: new Map(),
	positionalParts: codec === "multipart" ? positionalPartsOf(encoding) : new Set(),
	readOnlyOmitted: line === "3.0",
	refusedFields: new Set(refusedFields),
	scalarFields: codec === "form" ? scalarFieldsOf(encoding) : new Set()
})

const below = (site: Site, ...tokens: readonly string[]): Site => ({
	key: site.key,
	tokens: [...site.tokens, ...tokens]
})

/** The names a schema's own `required` array lists; a keyword of another shape lists none. */
const requiredOf = (schema: JsonObject): ReadonlySet<string> =>
	new Set(
		keyword(schema, "required").pipe(
			Option.filter(isArray),
			Option.match({ onNone: () => [], onSome: (names) => Arr.filter(names, Predicate.isString) })
		)
	)

const propertiesAt = (properties: JsonObject, site: Site): Members =>
	membersOf(
		Arr.map(Record.toEntries(properties), ([key, schema]) => [
			key,
			{ schema, site: below(site, "properties", key) }
		])
	)

/**
 * The source-document pointer of a site, from the `$defs` key rule (design 2.2): a pointer key is
 * the entry document's pointer, a `<document>#<pointer>` key another document's, and any other
 * key a component under `/components/schemas`.
 */
const sourcePointer = ({ key, tokens }: Site): string => {
	const rest = formatPointer(tokens)
	if (Str.startsWith("/")(key)) {
		return `${key}${rest}`
	}

	return Option.match(Str.indexOf("#")(key), {
		onNone: () => `${formatPointer(["components", "schemas", key])}${rest}`,
		onSome: (hash) => `${Str.slice(hash + 1)(key)}${rest}`
	})
}

const scalarKinds: ReadonlySet<string> = new Set(["boolean", "integer", "number", "string"])

const isScalar = (value: string): value is Scalar => scalarKinds.has(value)

/**
 * The keywords a closed object admitting one value may carry beside its shape: annotations, which assert nothing.
 */
const annotationKeywords: ReadonlySet<string> = new Set([
	"$comment",
	"deprecated",
	"description",
	"example",
	"examples",
	"readOnly",
	"title",
	"writeOnly"
])

const identityEncodings: ReadonlySet<string> = new Set(["7bit", "8bit", "binary"])

/** A `contentEncoding` that sends the bytes as they are: `binary`, `7bit` or `8bit`, any case. */
const hasIdentityEncoding = (schema: JsonObject): boolean =>
	keyword(schema, "contentEncoding").pipe(
		Option.filter(Predicate.isString),
		Option.exists((encoding) => identityEncodings.has(Str.toLowerCase(encoding)))
	)

/**
 * A binary part (design 6.3 Binary): 3.0 `format: binary` on a string, a string whose
 * `contentEncoding` is an identity encoding (`binary`, `7bit`, `8bit`, any case), or 3.1+
 * `contentMediaType` without a `contentEncoding`, or a schema that asserts nothing (model/annotation.ts admitsEverything).
 * `format: byte`, any other `contentEncoding` and any other type are text.
 */
const isBinary = (schema: JsonObject, type: NodeType): boolean => {
	const bytesStated = keywordIs(schema, "format", "binary") || hasIdentityEncoding(schema)
	if (declares(type, "string") && bytesStated) {
		return true
	}

	if (Record.has(schema, "format") || Record.has(schema, "contentEncoding")) {
		return false
	}

	if (type.kind !== "any" && !declares(type, "string")) {
		return false
	}

	return (
		Option.exists(keyword(schema, "contentMediaType"), Predicate.isString) ||
		(type.kind === "any" && admitsEverything(schema))
	)
}

/**
 * The text encoding of a base64 string property (design 6.3 Binary): its `contentEncoding`
 * `base64` or `base64url` on every line, or `base64` for `format: byte` without a
 * `contentEncoding` where `byteIsBase64` (3.0). Other encodings, 3.1 and 3.2 `format: byte`
 * (FMT-10) and other types are text, and have none.
 */
const base64Encoding = (
	ctx: Ctx,
	schema: JsonObject,
	type: NodeType
): Option.Option<FieldEncoding> => {
	if (!declares(type, "string")) {
		return Option.none()
	}

	const contentEncoding = Option.getOrUndefined(keyword(schema, "contentEncoding"))
	if (contentEncoding === "base64" || contentEncoding === "base64url") {
		return Option.some(contentEncoding)
	}

	return ctx.byteIsBase64 && contentEncoding === undefined && keywordIs(schema, "format", "byte")
		? Option.some("base64")
		: Option.none()
}

/**
 * The `allOf` merge: every member an object, and a key two members declare equal in both, as JSON
 * (its first declaration kept).
 */
const mergeObjects = (members: readonly Classified[]): Classified => {
	const merged = new Map<string, Property>()
	const required = new Set<string>()
	for (const member of members) {
		if (member._tag !== "Object") {
			return opaque
		}

		for (const name of member.required) {
			required.add(name)
		}

		for (const [key, property] of member.properties) {
			const existing = merged.get(key)
			if (existing === undefined) {
				merged.set(key, property)
				continue
			}

			if (!Equal.equals(existing.schema, property.schema)) {
				return opaque
			}
		}
	}

	return { _tag: "Object", properties: membersOf(merged), required }
}

/**
 * The keywords whose shape `classify` reads: a type, members, items, an applicator, and the
 * encodings that make a string a file. A schema holding none of them (a `pattern`, a `maxLength`, a
 * `required`, an annotation), and referring to none that does, asserts only on values of whatever
 * shape the rest of its `allOf` gives, so it shapes no flag.
 */
const shapeKeywords: ReadonlySet<string> = new Set([
	"additionalProperties",
	"allOf",
	"anyOf",
	"contentEncoding",
	"contentMediaType",
	"format",
	"items",
	"oneOf",
	"prefixItems",
	"properties",
	"type"
])

/**
 * The schemas a node asserts in place: itself, then each target its `$ref` chain reaches in the
 * body's `$defs`. A reference the chain cannot follow, or one back to a schema already on it (a
 * cycle), ends it, and is left to `classify`, which names it; so the chain ends.
 */
const inPlace = (ctx: Ctx, json: Json): readonly Json[] => {
	const chain: Json[] = [json]
	for (let node = json; ;) {
		const ref = isObject(node) ? node["$ref"] : undefined
		const key = Predicate.isString(ref) ? defsKeyOf(ref) : undefined
		const target = key === undefined ? undefined : ctx.defs[key]
		if (target === undefined || Arr.contains(chain, target)) {
			return Predicate.isString(ref) ? [...chain, true] : chain
		}

		chain.push(target)
		node = target
	}
}

/** Whether a node, with the targets its `$ref` chain reaches, shapes a flag (`shapeKeywords`). */
const shapes = (ctx: Ctx, json: Json): boolean =>
	Arr.some(
		inPlace(ctx, json),
		(node) =>
			!isObject(node) || Arr.some(Record.keys<string, Json>(node), (key) => shapeKeywords.has(key))
	)

/**
 * The shape of an `allOf` and the schema beside it: the one scalar kind every shaped member has,
 * or their objects merged (`mergeObjects`) with the names the unshaped members require. Anything
 * else, a member mix or no shaped member at all, is opaque.
 */
const intersect = (members: readonly Classified[], required: ReadonlySet<string>): Classified => {
	const [first, ...rest] = members
	if (first === undefined) {
		return opaque
	}

	if (first._tag === "Scalar") {
		const agree = Arr.every(
			rest,
			(member) =>
				member._tag === "Scalar" && member.kind === first.kind && member.repeated === first.repeated
		)

		return agree ? first : opaque
	}

	const merged = mergeObjects(members)

	return merged._tag === "Object"
		? { ...merged, required: new Set([...merged.required, ...required]) }
		: merged
}

type RefLookup =
	| { readonly _tag: "Cached"; readonly result: Result.Result<Classified, UnresolvedBodyRef> }
	| { readonly _tag: "Fresh"; readonly name: string; readonly target: Json }

/**
 * The definition a `$ref` names: classified already, or fresh. A definition still being classified
 * is a cycle, unresolved, so each definition is classified once and `classify` ends.
 */
const lookupRef = (ctx: Ctx, ref: string): Result.Result<RefLookup, UnresolvedBodyRef> => {
	const name = defsKeyOf(ref)
	const target = name === undefined ? undefined : ctx.defs[name]
	const seen = name === undefined ? undefined : ctx.memo.get(name)
	if (name === undefined || target === undefined || seen === inProgress) {
		return Result.fail(new UnresolvedBodyRef({ ref }))
	}

	return Result.succeed(
		seen === undefined ? { _tag: "Fresh", name, target } : { _tag: "Cached", result: seen }
	)
}

/**
 * A `format: password` string (design 4.5), its type and its format read across its whole `$ref` and `allOf` walk:
 * as a multipart part it is read from a file, so the secret never enters argv.
 */
const isPasswordString = (ctx: Ctx, site: Site): boolean => {
	const { nodes, types } = flattenSchema(secretGraph(ctx.graph), site)

	return (
		Arr.contains(types, "string") &&
		Arr.some(nodes, ({ keywords }) => keywords.format === "password")
	)
}

const leaf = (ctx: Ctx, schema: JsonObject, type: NodeType): Classified => {
	if (ctx.fileParts && isBinary(schema, type)) {
		return { _tag: "Scalar", encoding: verbatim, kind: "file", repeated: false }
	}

	const encoding = ctx.base64Fields ? base64Encoding(ctx, schema, type) : Option.none()
	if (Option.isSome(encoding)) {
		return {
			_tag: "Scalar",
			encoding: { encoding: encoding.value, kind: "encoded" },
			kind: "file",
			repeated: false
		}
	}

	return type.kind === "named" && isScalar(type.type)
		? { _tag: "Scalar", encoding: verbatim, kind: type.type, repeated: false }
		: opaque
}

/** An array of base64 strings repeats a text flag; only a lone property is a file. */
const repeatedKind = (ctx: Ctx, kind: Scalar): Scalar =>
	kind === "file" && !ctx.fileParts ? "string" : kind

const classify = (
	ctx: Ctx,
	json: Json,
	site: Site
): Result.Result<Classified, UnresolvedBodyRef> => {
	const node = decodeNode(json)
	if (Option.isNone(node)) {
		return Result.succeed(opaque)
	}

	if (ctx.fileParts && isPasswordString(ctx, site)) {
		return Result.succeed({
			_tag: "Scalar",
			encoding: verbatim,
			kind: "file",
			repeated: false
		})
	}

	const schema = node.value
	const ref = refOf(schema)
	if (Option.isSome(ref)) {
		const found = lookupRef(ctx, ref.value)
		if (Result.isFailure(found)) {
			return Result.fail(found.failure)
		}

		if (found.success._tag === "Cached") {
			return found.success.result
		}

		const { name, target } = found.success
		ctx.memo.set(name, inProgress)

		const resolved = classify(ctx, target, { key: name, tokens: [] })
		ctx.memo.set(name, resolved)

		return resolved
	}

	if (Record.has(schema, "oneOf") || Record.has(schema, "anyOf")) {
		return Result.succeed(opaque)
	}

	const allOf = allOfOf(schema)
	if (Option.isSome(allOf)) {
		const own = Record.remove(schema, "allOf")
		const members = [
			{ schema: own, site },
			...Arr.map(allOf.value, (member, index) => ({
				schema: member,
				site: below(site, "allOf", String(index))
			}))
		]
		const shaped = Arr.filter(members, (member) => shapes(ctx, member.schema))
		const required = new Set(
			Arr.flatMap(members, (member) =>
				shapes(ctx, member.schema)
					? []
					: Arr.flatMap(inPlace(ctx, member.schema), (asserted) =>
							Option.match(decodeNode(asserted), {
								onNone: () => [],
								onSome: (constraint) => [...requiredOf(constraint)]
							})
						)
			)
		)

		return Result.map(
			Result.all(Arr.map(shaped, (member) => classify(ctx, member.schema, member.site))),
			(classified) => intersect(classified, required)
		)
	}

	const type = nodeTypeOf(schema)
	if (declares(type, "object")) {
		const closedOrFree = Option.match(keyword(schema, "additionalProperties"), {
			onNone: () => true,
			onSome: Predicate.isBoolean
		})

		return Result.succeed(
			closedOrFree
				? {
						_tag: "Object",
						properties: propertiesAt(propertiesOf(schema), site),
						required: requiredOf(schema)
					}
				: opaque
		)
	}

	const items = keyword(schema, "items")
	if (declares(type, "array") && Option.isSome(items)) {
		return Result.map(classify(ctx, items.value, below(site, "items")), (item) => {
			if (item._tag !== "Scalar" || item.repeated) {
				return opaque
			}

			return {
				_tag: "Scalar",
				encoding: verbatim,
				kind: repeatedKind(ctx, item.kind),
				repeated: true
			}
		})
	}

	return Result.succeed(leaf(ctx, schema, type))
}

/** Whether a property schema is `readOnly: true` on any schema its `$ref` and `allOf` walk reaches (S30-31). */
const isReadOnly = (ctx: Ctx, site: Site): boolean =>
	Arr.some(flattenSchema(ctx.graph, site).nodes, ({ keywords }) => keywords.readOnly === true)

const omitted = (ctx: Ctx, site: Site): boolean => ctx.readOnlyOmitted && isReadOnly(ctx, site)

/** The keywords that shape a closed object admitting one value. */
const closedObjectKeywords: ReadonlySet<string> = new Set([
	"additionalProperties",
	"properties",
	"required",
	"type"
])

/** What a schema admits: exactly one value, a constant, or a value that varies (any number but one). */
type OneValue = { readonly kind: "constant"; readonly value: Json } | { readonly kind: "variable" }

const variable: OneValue = { kind: "variable" }

/**
 * The one value a schema admits, when it admits exactly one, after its `$ref` chain: its `const`; the member of a
 * one-member `enum`; or a closed object (`additionalProperties: false`, nothing beside its shape but annotations) whose
 * every property is required and admits one value itself, so a closed object with no properties admits `{}` alone.
 * `path` holds the `$defs` keys whose references led here: a reference back to one of them is a value that holds itself,
 * which no finite value is, so it admits none, and the walk ends. A definition that reaches such a reference admits
 * none from wherever it is read, so each definition's answer is kept (`oneValues`) and read once.
 */
const oneValue = (
	ctx: Ctx,
	json: Json,
	path: ReadonlySet<string>
): Result.Result<OneValue, UnresolvedBodyRef> => {
	if (!isObject(json)) {
		return Result.succeed(variable)
	}

	const { $ref, const: constant, enum: members } = json
	if (Record.has<string, Json>(json, "const") && constant !== undefined) {
		return Result.succeed({ kind: "constant", value: constant })
	}

	if (members !== undefined && isArray(members)) {
		const [only] = members

		return Result.succeed(
			members.length === 1 && only !== undefined ? { kind: "constant", value: only } : variable
		)
	}

	if (Predicate.isString($ref)) {
		const name = defsKeyOf($ref)
		const target = name === undefined ? undefined : ctx.defs[name]
		if (name === undefined || target === undefined) {
			return Result.fail(new UnresolvedBodyRef({ ref: $ref }))
		}

		if (path.has(name)) {
			return Result.succeed(variable)
		}

		const known = ctx.oneValues.get(name)
		if (known !== undefined) {
			return known
		}

		const found = oneValue(ctx, target, new Set([...path, name]))
		ctx.oneValues.set(name, found)

		return found
	}

	const node = decodeNode(json)
	const shaped = Arr.every(
		Record.keys<string, Json>(json),
		(key) =>
			closedObjectKeywords.has(key) || annotationKeywords.has(key) || Str.startsWith("x-")(key)
	)
	if (
		Option.isNone(node) ||
		!shaped ||
		!keywordIs(node.value, "type", "object") ||
		!Option.contains(keyword(node.value, "additionalProperties"), false)
	) {
		return Result.succeed(variable)
	}

	const properties = inKeyOrder(Record.toEntries(propertiesOf(node.value)))
	const required = requiredOf(node.value)
	if (!Arr.every(properties, ([key]) => required.has(key))) {
		return Result.succeed(variable)
	}

	const value: Record<string, Json> = {}
	for (const [key, child] of properties) {
		const one = oneValue(ctx, child, path)
		if (Result.isFailure(one)) {
			return one
		}

		if (one.success.kind === "variable") {
			return Result.succeed(variable)
		}

		value[key] = one.success.value
	}

	return Result.succeed({ kind: "constant", value })
}

interface Walk {
	readonly constants: readonly BodyConstant[]
	readonly flags: readonly BodyFlag[]
	readonly passwordArrays: readonly PasswordArray[]
	readonly skipped: readonly SkippedProperty[]
}

/**
 * A JSON or form field's flag under design 13.1 R4, from its schema's site: a lone string or JSON field whose schema is
 * a password is read from a file or stdin (`--<name>-file`, kind `secret-file`), so the secret never enters argv; a
 * field whose array items are password strings has no flag (none) and is reached by `--body-file` (FMT-05).
 */
const fieldFlag = (ctx: Ctx, flag: BodyFlag, site: Site): Option.Option<BodyFlag> => {
	if (flag.kind !== "string" && flag.kind !== "json") {
		return Option.some(flag)
	}

	if (!flag.repeated && isPasswordAt(ctx.graph, site)) {
		return Option.some({ ...flag, kind: "secret-file", name: `${flag.name}-file` })
	}

	return hasPasswordItemsAt(ctx.graph, site) ? Option.none() : Option.some(flag)
}

const walkProperties = (
	ctx: Ctx,
	object: {
		readonly properties: Members
		readonly required: ReadonlySet<string>
	},
	at: {
		readonly depth: number
		readonly names: readonly string[]
		readonly tokens: readonly string[]
	}
): Result.Result<Walk, UnresolvedBodyRef> => {
	const constants: BodyConstant[] = []
	const flags: BodyFlag[] = []
	const passwordArrays: PasswordArray[] = []
	const skipped: SkippedProperty[] = []
	const push = (flag: BodyFlag, site: Site): void => {
		Option.match(fieldFlag(ctx, flag, site), {
			onNone: () => {
				passwordArrays.push({ pointer: flag.pointer, schemaPointer: flag.schemaPointer })
			},
			onSome: (kept) => {
				flags.push(kept)
			}
		})
	}
	for (const [key, { schema: child, site }] of object.properties) {
		if ((at.depth === 1 && ctx.refusedFields.has(key)) || omitted(ctx, site)) {
			continue
		}

		const tokens = [...at.tokens, key]
		const pointer = formatPointer(tokens)
		if (object.required.has(key)) {
			const one = oneValue(ctx, child, new Set())
			if (Result.isFailure(one)) {
				return Result.fail(one.failure)
			}

			if (one.success.kind === "constant") {
				constants.push({ pointer, value: one.success.value })
				continue
			}
		}
		const folded = foldKebab(key)
		if (Result.isFailure(folded)) {
			skipped.push({ pointer, reason: "EmptyFold" })
			continue
		}

		const names = [...at.names, folded.success.name]
		if (at.depth === 1 && ctx.scalarFields.has(key)) {
			push(
				{
					encoding: verbatim,
					facts: factsAt(ctx.graph, site, false),
					kind: "json",
					name: Arr.join(names, "."),
					notes: folded.success.notes,
					pointer,
					repeated: false,
					schemaPointer: sourcePointer(site)
				},
				site
			)
			continue
		}

		const classified = classify(ctx, child, site)
		if (Result.isFailure(classified)) {
			return Result.fail(classified.failure)
		}

		const nested = classified.success
		if (nested._tag === "Object" && at.depth < maxDepth && nested.properties.size > 0) {
			const inner = walkProperties(ctx, nested, { depth: at.depth + 1, names, tokens })
			if (Result.isFailure(inner)) {
				return Result.fail(inner.failure)
			}

			for (const constant of inner.success.constants) {
				constants.push(constant)
			}

			for (const flag of inner.success.flags) {
				flags.push({ ...flag, notes: [...folded.success.notes, ...flag.notes] })
			}

			for (const field of inner.success.passwordArrays) {
				passwordArrays.push(field)
			}

			for (const property of inner.success.skipped) {
				skipped.push(property)
			}

			continue
		}

		const repeated = nested._tag === "Scalar" && nested.repeated
		push(
			{
				encoding: nested._tag === "Scalar" ? nested.encoding : verbatim,
				facts: factsAt(ctx.graph, site, repeated),
				kind: nested._tag === "Scalar" ? nested.kind : "json",
				name: Arr.join(names, "."),
				notes: folded.success.notes,
				pointer,
				repeated,
				schemaPointer: sourcePointer(site)
			},
			site
		)
	}

	return Result.succeed({ constants, flags, passwordArrays, skipped })
}

type PartBase = Pick<BodyFlag, "name" | "notes" | "pointer">

/**
 * One part's flag by the top-level part kinds: a scalar typed (a scalar array repeated), a binary
 * or password string a file, an object one JSON flag; any other shape has none.
 */
const partFlag = (
	part: Classified,
	base: PartBase
): Pick<BodyFlag, "kind" | "name" | "notes" | "pointer" | "repeated"> | undefined => {
	if (part._tag === "Opaque") {
		return undefined
	}

	return part._tag === "Object"
		? { ...base, kind: "json", repeated: false }
		: { ...base, kind: part.kind, repeated: part.repeated }
}

/**
 * A nested part's flag kind: as a top-level part's, except that a scalar array is one JSON part and
 * an array of files has none.
 */
const nestedKind = (part: Classified): BodyFlagKind | undefined => {
	if (part._tag === "Opaque" || (part._tag === "Scalar" && part.repeated && part.kind === "file")) {
		return undefined
	}

	return part._tag === "Object" || part.repeated ? "json" : part.kind
}

/**
 * The part flags of a by-name nested part (design 6.3, HT:B16, ENC-07): one per nested property,
 * named `<part>.<property>` with the dotted body-field naming, by the top-level part kinds. A
 * nested scalar array is one JSON part (3.2 sends a nested array as `application/json`, ENC-24),
 * so it is one JSON flag; an array of files has no flag. Nested parts carry no transfer encoding:
 * normalize refuses one (ENC-37/nested-transfer-encoding). None when a required nested
 * property gets no flag: no run could send the part whole, so the part itself is unrepresentable
 * (design 8.5 at generation, the Mind's ruling on M3-MP3).
 */
const nestedFlags = (
	ctx: Ctx,
	part: {
		readonly properties: Members
		readonly required: ReadonlySet<string>
	},
	key: string,
	folded: { readonly name: string; readonly notes: readonly FoldNote[] }
): Result.Result<Option.Option<Walk>, UnresolvedBodyRef> => {
	const flags: BodyFlag[] = []
	const skipped: SkippedProperty[] = []
	for (const [member, { schema: child, site }] of part.properties) {
		if (omitted(ctx, site)) {
			continue
		}

		const pointer = formatPointer([key, member])
		const memberFolded = foldKebab(member)
		if (Result.isFailure(memberFolded)) {
			if (part.required.has(member)) {
				return Result.succeed(Option.none())
			}

			skipped.push({ pointer, reason: "EmptyFold" })
			continue
		}

		const classified = classify(ctx, child, site)
		if (Result.isFailure(classified)) {
			return Result.fail(classified.failure)
		}

		const kind = nestedKind(classified.success)
		if (kind === undefined) {
			if (part.required.has(member)) {
				return Result.succeed(Option.none())
			}

			skipped.push({ pointer, reason: "UnsupportedPart" })
			continue
		}

		flags.push({
			encoding: verbatim,
			facts: factsAt(ctx.graph, site, false),
			kind,
			name: `${folded.name}.${memberFolded.success.name}`,
			notes: [...folded.notes, ...memberFolded.success.notes],
			pointer,
			repeated: false,
			schemaPointer: sourcePointer(site)
		})
	}

	return Result.succeed(Option.some({ constants: [], flags, passwordArrays: [], skipped }))
}

/**
 * The part flags of a multipart body: each top-level property one flag, a scalar or scalar array
 * (repeated parts), a `file` part when it is binary, a `format: password` string (an array of
 * them a repeated file part) or its rule sends it base64 encoded, or a `json` flag for an object
 * part, sent as one JSON part (ENC-22); any other shape is skipped with a reason. A part normalize
 * refused at `field` scope (its style among the causes, ENC-40) gets nothing. An object part
 * whose rule nests by name gets one dotted flag per nested property (`nestedFlags`), or none when a
 * required nested property has none; a part whose rule nests by position gets one repeated file
 * flag.
 */
const walkParts = (ctx: Ctx, properties: Members): Result.Result<Walk, UnresolvedBodyRef> => {
	const flags: BodyFlag[] = []
	const skipped: SkippedProperty[] = []
	for (const [key, { schema: child, site }] of properties) {
		if (ctx.refusedFields.has(key) || omitted(ctx, site)) {
			continue
		}

		const pointer = formatPointer([key])
		const folded = foldKebab(key)
		if (Result.isFailure(folded)) {
			skipped.push({ pointer, reason: "EmptyFold" })
			continue
		}

		if (ctx.positionalParts.has(key)) {
			flags.push({
				encoding: verbatim,
				facts: factsAt(ctx.graph, site, true),
				kind: "file",
				name: folded.success.name,
				notes: folded.success.notes,
				pointer,
				repeated: true,
				schemaPointer: sourcePointer(site)
			})
			continue
		}

		const classified = classify(ctx, child, site)
		if (Result.isFailure(classified)) {
			return Result.fail(classified.failure)
		}

		const part = classified.success
		if (part._tag === "Object" && ctx.nestedParts.has(key)) {
			const inner = nestedFlags(ctx, part, key, folded.success)
			if (Result.isFailure(inner)) {
				return Result.fail(inner.failure)
			}

			if (Option.isNone(inner.success)) {
				skipped.push({ pointer, reason: "UnsupportedPart" })
				continue
			}

			for (const flag of inner.success.value.flags) {
				flags.push(flag)
			}

			for (const property of inner.success.value.skipped) {
				skipped.push(property)
			}

			continue
		}

		const flag = partFlag(part, {
			name: folded.success.name,
			notes: folded.success.notes,
			pointer
		})
		if (flag === undefined) {
			skipped.push({ pointer, reason: "UnsupportedPart" })
			continue
		}

		flags.push({
			...flag,
			encoding: verbatim,
			facts: factsAt(ctx.graph, site, flag.repeated),
			kind: ctx.base64Parts.has(key) && part._tag === "Scalar" ? "file" : flag.kind,
			schemaPointer: sourcePointer(site)
		})
	}

	return Result.succeed({ constants: [], flags, passwordArrays: [], skipped })
}

/** A whole-body flag, with the facts of the body's own schema. */
const wholeBody = (kind: "body" | "body-file" | "part", facts: FieldFacts): BodyFlag => ({
	encoding: verbatim,
	facts,
	kind,
	name: kind,
	notes: [],
	pointer: "",
	repeated: kind === "part",
	schemaPointer: ""
})

type Positional = Pick<MediaAlternative, "codec" | "mediaType"> &
	Partial<Pick<MediaAlternative, "itemEncoding" | "prefixEncoding">>

/**
 * Whether an alternative is a 3.2 positional `multipart/mixed` body (design 6.3, HT:B15): normalize
 * gave it a rule per position, so its parts are sent in order from one repeated `--part` flag.
 */
export const isPositionalBody = (alternative: Positional): boolean =>
	alternative.codec === "multipart" &&
	Str.toLowerCase(Str.trim(Arr.headNonEmpty(Str.split(";")(alternative.mediaType)))) ===
		"multipart/mixed" &&
	(alternative.itemEncoding !== undefined || (alternative.prefixEncoding ?? []).length > 0)

const flagOrder = Order.combine(
	Order.mapInput(Order.String, (flag: BodyFlag) => flag.name),
	Order.mapInput(Order.String, (flag: BodyFlag) => flag.pointer)
)

/**
 * Flatten one request media alternative into flag descriptors (design 4.5). Top-level properties
 * and one nested object level become typed flags; scalar arrays repeat; everything else the design
 * names (objects below depth 2, arrays of objects, maps, `oneOf`/`anyOf`, multi-type lists,
 * conflicting `allOf`) is one JSON-valued flag. `defs` is the schema store's `$defs` map and
 * `alternative.schema` is the root's key in it. JSON and form bodies get field flags plus `--body`
 * and `--body-file`; a binary or XML body only `--body-file`; a multipart body one flag per
 * top-level part and no whole-body flag (design 6.3, D-ENC1 a), except a positional
 * `multipart/mixed` body, whose one flag is the repeated `--part`; any other codec both whole-body
 * flags and no field flags. A multipart part reads its transfer encoding from
 * `alternative.encoding` (absent: no rules), never from its schema. Each `$defs` key is classified
 * once per call, and fields nest at most `maxDepth` names deep. On the 3.0 `line`, a property or part whose schema is
 * `readOnly: true`, directly or through one `$ref`, gets no flag and no skip notice (S30-31,
 * D-SCH2); `--body` and `--body-file` still send it as given. On 3.1 and 3.2 a read-only property
 * keeps its flag (SCH-51). `format: byte` makes a JSON or form property a base64 `file` flag on 3.0
 * only; on 3.1 and 3.2 it is a `string` flag sent as given (FMT-10). A top-level property named in
 * `alternative.refusedFields` gets no flag, no nested flag and no skip notice (design 4.5, 8.5).
 *
 * A form property whose Encoding rule carries `nonStandardScalars` is one JSON-valued flag (design
 * 6.1 Scalar switch).
 *
 * A required JSON or form property whose schema admits exactly one value (`oneValue`) is no flag but one of the body's
 * `constants`, which the request sends as it sends a constant parameter.
 */
export const flattenBody = (
	defs: JsonObject,
	alternative: Pick<MediaAlternative, "codec" | "schema"> &
		Partial<
			Pick<
				MediaAlternative,
				"encoding" | "itemEncoding" | "mediaType" | "prefixEncoding" | "refusedFields"
			>
		>,
	line: SpecLine
): Result.Result<FlattenedBody, UnresolvedBodyRef> => {
	const { codec, mediaType } = alternative
	const graph = storeGraph(defs, line)
	const key = alternative.schema?.key
	const facts = key === undefined ? trueFacts : factsAt(graph, storeSite(key), false)
	if (mediaType !== undefined && isPositionalBody({ ...alternative, mediaType })) {
		return Result.succeed({
			constants: [],
			flags: [wholeBody("part", facts)],
			passwordArrays: [],
			skipped: []
		})
	}

	if (codec === "binary") {
		return Result.succeed({
			constants: [],
			flags: [wholeBody("body-file", facts)],
			passwordArrays: [],
			skipped: []
		})
	}

	if (codec === "xml") {
		return Result.succeed({
			constants: [],
			flags: [wholeBody("body-file", facts)],
			passwordArrays: [],
			skipped: []
		})
	}

	const multipart = codec === "multipart"
	const whole = multipart ? [] : [wholeBody("body", facts), wholeBody("body-file", facts)]
	if ((codec !== "json" && codec !== "form" && !multipart) || key === undefined) {
		return Result.succeed({ constants: [], flags: whole, passwordArrays: [], skipped: [] })
	}

	const ctx = newCtx(
		defs,
		graph,
		codec,
		alternative.encoding ?? [],
		alternative.refusedFields ?? [],
		line
	)
	const root = defs[key]
	if (root === undefined) {
		return Result.fail(new UnresolvedBodyRef({ ref: defsRef(key) }))
	}

	const classified = classify(ctx, root, { key, tokens: [] })
	if (Result.isFailure(classified)) {
		return Result.fail(classified.failure)
	}

	const { success: rootClass } = classified
	const walked =
		rootClass._tag !== "Object"
			? Result.succeed<Walk>({ constants: [], flags: [], passwordArrays: [], skipped: [] })
			: multipart
				? walkParts(ctx, rootClass.properties)
				: walkProperties(ctx, rootClass, { depth: 1, names: [], tokens: [] })

	return walked.pipe(
		Result.map(({ constants, flags, passwordArrays, skipped }) => ({
			constants,
			flags: Arr.sort([...whole, ...flags], flagOrder),
			passwordArrays: Arr.dedupeWith(
				passwordArrays,
				(left, right) => left.schemaPointer === right.schemaPointer
			),
			skipped: Arr.sort(
				skipped,
				Order.mapInput(Order.String, (item: SkippedProperty) => item.pointer)
			)
		}))
	)
}
