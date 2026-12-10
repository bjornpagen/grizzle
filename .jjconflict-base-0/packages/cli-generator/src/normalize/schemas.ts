import type { Json } from "@bjornpagen/grizzle-text/utf8"
import {
	Array as Arr,
	Data,
	Effect,
	Graph,
	HashSet,
	JsonSchema,
	Option,
	Order,
	pipe,
	Predicate,
	Record,
	Result,
	UndefinedOr
} from "effect"
import { admitsEverything } from "#model/annotation.ts"
import type { DocumentUri } from "#model/brands.ts"
import { defsKeyOf, defsRef } from "#model/defs-ref.ts"
import { elementScope, makeDiagnostic, plainAdvice, sortDiagnostics } from "#model/diagnostic.ts"
import type { Diagnostic, DiagnosticInput } from "#model/diagnostic.ts"
import { isSpecificationExtension } from "#model/extension.ts"
import { isArray, isJson, isObject, stringMember } from "#model/json-tree.ts"
import type { JsonObject } from "#model/json-tree.ts"
import { methodMembers } from "#model/path-item.ts"
import { evaluatePointerResult, formatPointer, parsePointerResult } from "#model/pointer.ts"
import { specSectionUrl } from "#model/spec-section.ts"
import type { SpecLine } from "#model/spec-section.ts"
import { nodeIn, nodeOption, referenceIn } from "#normalize/document-set.ts"
import { defsKey, keyOf } from "#resolve/canonical.ts"
import type { CanonicalKey } from "#resolve/canonical.ts"
import type { ReferenceKind, Resolution } from "#resolve/index.ts"
import { isJsonFamily } from "#runtime-src/runtime/sequential.ts"

/**
 * A schema diagnostic's code: its inventory row and its rule, printed `<row>/<rule>`. A keyword the copy does not
 * assert (`not-asserted`) names that keyword, which the diagnostic's element names; every other rule is one key of
 * `rules`, whose element is its own.
 */
type SchemaCode =
	| { readonly row: string; readonly rule: keyof typeof rules }
	| { readonly keyword: string; readonly row: string; readonly rule: "not-asserted" }

/**
 * How an edit is reported: under its code, or not at all. Only one edit is silent: 3.0.4 says `required` takes effect
 * on the response only, so dropping a read-only name from a request's `required` changes nothing the author wrote for
 * a request (D-SCH2).
 */
type EditReport =
	| ({ readonly _tag: "Reported" } & SchemaCode)
	| { readonly _tag: "Silent"; readonly cause: "response-only" }

/**
 * One change from the stored document to its validation copy. `path` is relative to the definition
 * under `key`: the removed keyword, the dropped `enum` member, or the retyped or replaced node.
 * Every edit carries how it is reported.
 */
export interface SchemaEdit {
	readonly action: "drop-member" | "remove" | "replace" | "retype"
	readonly key: string
	readonly path: readonly string[]
	readonly report: EditReport
}

const reported = (row: string, rule: keyof typeof rules): EditReport => ({
	_tag: "Reported",
	row,
	rule
})

const notAsserted = (row: string, keyword: string): EditReport => ({
	_tag: "Reported",
	keyword,
	row,
	rule: "not-asserted"
})

const codeText = (code: SchemaCode): string => `${code.row}/${code.rule}`

/**
 * Whether an edit removed a 3.0 `default` that does not conform to its schema's type (S30-27, D-OC3): help shows such
 * a default as refused.
 */
export const removesNonconformingDefault = (edit: SchemaEdit): boolean =>
	edit.report._tag === "Reported" && edit.report.rule === "nonconforming-default"

/**
 * The validation copy of design 3.5 and the edits that derive it from the stored document (X10).
 */
export interface ValidationCopy {
	readonly definitions: ReadonlyMap<string, Json>
	readonly edits: readonly SchemaEdit[]
}

/**
 * The schema store of one document set, the draft 2020-12 definitions under their `$defs` keys, its validation copy
 * and the diagnostics the copy records.
 */
interface SchemaNormalization {
	readonly definitions: ReadonlyMap<string, Json>
	readonly diagnostics: readonly Diagnostic[]
	readonly line: SpecLine
	readonly validation: ValidationCopy
}

/**
 * Effect's conversion of an OpenAPI Schema Object to draft 2020-12 failed, or answered no JSON: a defect of the
 * conversion (design 3.5), never a property of the document.
 */
export class SchemaImportDefect extends Data.TaggedError("SchemaImportDefect")<{
	readonly key: string
	readonly message: string
}> {}

const member = (node: JsonObject, key: string): Option.Option<Json> => Record.get(node, key)

const strings = (value: Json): readonly string[] =>
	isArray(value) ? Arr.filter(value, Predicate.isString) : []

const byString = Order.String

const sortedKeys = (map: ReadonlyMap<string, unknown>): readonly string[] =>
	Arr.sort([...map.keys()], byString)

const tokensOf = (pointer: string): readonly string[] | undefined =>
	Result.getOrUndefined(parsePointerResult(pointer))

const childAt = (node: Json, token: string): Option.Option<Json> => {
	if (isObject(node)) {
		return member(node, token)
	}

	return isArray(node) ? Option.fromUndefinedOr(node[Number(token)]) : Option.none()
}

/**
 * Subschema positions per line, as the resolver walks them (3.0 Schema Object; 2020-12 applicators).
 */
interface Positions {
	readonly list: ReadonlySet<string>
	readonly map: ReadonlySet<string>
	readonly one: ReadonlySet<string>
}

const positions30: Positions = {
	list: new Set(["allOf", "anyOf", "oneOf"]),
	map: new Set(["properties"]),
	one: new Set(["additionalProperties", "items", "not"])
}

const positions2020: Positions = {
	list: new Set(["allOf", "anyOf", "oneOf", "prefixItems"]),
	map: new Set(["$defs", "definitions", "dependentSchemas", "patternProperties", "properties"]),
	one: new Set([
		"additionalProperties",
		"contains",
		"contentSchema",
		"else",
		"if",
		"items",
		"not",
		"propertyNames",
		"then",
		"unevaluatedItems",
		"unevaluatedProperties"
	])
}

/**
 * Positions the copies descend into. Nested `$defs` stay out: every referenced member is lifted
 * under its own key.
 */
const copyPositions: Positions = {
	list: positions2020.list,
	map: new Set(["dependentSchemas", "patternProperties", "properties"]),
	one: positions2020.one
}

/**
 * In-place applicators: a cycle of references through only these never descends into the instance.
 */
const inPlace: Positions = {
	list: new Set(["allOf", "anyOf", "oneOf"]),
	map: new Set(["dependentSchemas"]),
	one: new Set(["else", "if", "not", "then"])
}

type Visit = (node: JsonObject, path: readonly string[]) => JsonObject

/**
 * Rebuilds a schema node: `visit` rewrites the node itself, then its subschemas are transformed.
 * Objects are rebuilt with `Record.map`, so a `__proto__` member stays an own key. A JSON value is
 * a finite tree, and `$ref` is a string it never follows, so the walk ends.
 */
const transformSchema = (
	node: Json,
	path: readonly string[],
	where: Positions,
	visit: Visit
): Json => {
	if (!isObject(node)) {
		return node
	}

	const child = (value: Json, tokens: readonly string[]): Json =>
		transformSchema(value, [...path, ...tokens], where, visit)

	return Record.map(visit(node, path), (value, key): Json => {
		if (where.one.has(key)) {
			return child(value, [key])
		}

		if (where.list.has(key) && isArray(value)) {
			return Arr.map(value, (item, index) => child(item, [key, String(index)]))
		}

		if (where.map.has(key) && isObject(value)) {
			return Record.map(value, (item, name) => child(item, [key, name]))
		}

		return value
	})
}

const forEachSchema = (
	node: Json,
	where: Positions,
	visit: (node: JsonObject, path: readonly string[]) => void,
	start: readonly string[]
): void => {
	transformSchema(node, start, where, (current, path) => {
		visit(current, path)

		return current
	})
}

type Kind =
	| "callback"
	| "components"
	| "encoding"
	| "header"
	| "mediaType"
	| "operation"
	| "pathItem"
	| "requestBody"
	| "response"
	| "root"

type Arity = "list" | "map" | "one"

type Field = readonly [name: string, kind: Kind | "schema", arity: Arity]

const methods: readonly string[] = Arr.sort(methodMembers("3.2"), Order.String)

const content: Field = ["content", "mediaType", "map"]

const encodings: readonly Field[] = [
	["encoding", "encoding", "map"],
	["itemEncoding", "encoding", "one"],
	["prefixEncoding", "encoding", "list"]
]

const layoutFields: ReadonlyMap<Kind, readonly Field[]> = new Map<Kind, readonly Field[]>([
	["callback", []],
	[
		"components",
		[
			["callbacks", "callback", "map"],
			["headers", "header", "map"],
			["mediaTypes", "mediaType", "map"],
			["parameters", "header", "map"],
			["pathItems", "pathItem", "map"],
			["requestBodies", "requestBody", "map"],
			["responses", "response", "map"],
			["schemas", "schema", "map"]
		]
	],
	["encoding", [["headers", "header", "map"], ...encodings]],
	["header", [["schema", "schema", "one"], content]],
	["mediaType", [["itemSchema", "schema", "one"], ["schema", "schema", "one"], ...encodings]],
	[
		"operation",
		[
			["callbacks", "callback", "map"],
			["parameters", "header", "list"],
			["requestBody", "requestBody", "one"],
			["responses", "response", "map"]
		]
	],
	[
		"pathItem",
		[
			["additionalOperations", "operation", "map"],
			["parameters", "header", "list"],
			...Arr.map(methods, (method): Field => [method, "operation", "one"])
		]
	],
	["requestBody", [content]],
	["response", [["headers", "header", "map"], content]],
	[
		"root",
		[
			["components", "components", "one"],
			["paths", "pathItem", "map"],
			["webhooks", "pathItem", "map"]
		]
	]
])

interface Layout {
	readonly roots: string[]
	readonly structural: Set<string>
}

const childPointer = (pointer: string, ...tokens: readonly string[]): string =>
	`${pointer}${formatPointer(tokens)}`

/**
 * Walks the OpenAPI objects that hold schemas. Every object and container on the way is recorded as
 * structural (not a schema), and every Schema Object position as a root.
 */
const walkLayout = (layout: Layout, kind: Kind | "schema", node: Json, pointer: string): void => {
	if (kind === "schema") {
		layout.roots.push(pointer)

		return
	}

	if (!isObject(node)) {
		return
	}

	layout.structural.add(pointer)
	if (kind === "callback") {
		for (const [expression, item] of Record.toEntries(node)) {
			walkLayout(layout, "pathItem", item, childPointer(pointer, expression))
		}

		return
	}

	for (const [name, child, arity] of layoutFields.get(kind) ?? []) {
		const found = member(node, name)
		if (Option.isNone(found)) {
			continue
		}

		const value = found.value
		const location = childPointer(pointer, name)
		if (arity === "one") {
			walkLayout(layout, child, value, location)
		} else if (arity === "list" && isArray(value)) {
			layout.structural.add(location)
			for (const [index, item] of value.entries()) {
				walkLayout(layout, child, item, childPointer(location, String(index)))
			}
		} else if (arity === "map" && isObject(value)) {
			layout.structural.add(location)
			for (const [entry, item] of Record.toEntries(value)) {
				walkLayout(layout, child, item, childPointer(location, entry))
			}
		}
	}
}

const layoutOf = (value: Json): Layout => {
	const layout: Layout = { roots: [], structural: new Set() }
	walkLayout(layout, "root", value, "")

	return layout
}

/**
 * The layout kind each non-schema reference target starts a walk at.
 */
const targetKinds: Readonly<Partial<Record<ReferenceKind, Kind>>> = {
	callback: "callback",
	header: "header",
	mediaType: "mediaType",
	parameter: "header",
	pathItem: "pathItem",
	requestBody: "requestBody",
	response: "response"
}

/**
 * The layout of each other document of the set, walked from the objects references reach there,
 * so only the schema roots a reference brings into the entry's operations are stored.
 */
const memberLayouts = (resolution: Resolution): ReadonlyMap<DocumentUri, Layout> => {
	const layouts = new Map<DocumentUri, Layout>()
	for (const { kind, target } of resolution.references.values()) {
		const start = targetKinds[kind]
		const value = resolution.documents.get(target.document)
		if (target.document === resolution.document || start === undefined || value === undefined) {
			continue
		}

		const layout = layouts.getOrInsertComputed(target.document, () => ({
			roots: [],
			structural: new Set()
		}))
		const node = Result.getSuccess(evaluatePointerResult(value, target.pointer))
		if (Option.isSome(node)) {
			walkLayout(layout, start, node.value, target.pointer)
		}
	}

	return layouts
}

const messageOf = (cause: unknown): string =>
	Predicate.hasProperty(cause, "message") && Predicate.isString(cause.message)
		? cause.message
		: "The importer failed without a message."

/**
 * Rewrites every schema `$ref` to `#/$defs/<key>` from the resolution, before conversion, and
 * drops every `$id`. The resolver has already resolved each reference against the base URI its
 * `$id`s set, so once every `$ref` names a stored key no reference reads a base URI, and an
 * embedded resource is flattened into the store's `$defs`, where every reader of the store finds it.
 */
const rewriteReferences = (resolution: Resolution, node: Json, at: CanonicalKey): Json => {
	const where = resolution.line === "3.0" ? positions30 : positions2020
	const tokens = tokensOf(at.pointer)
	if (tokens === undefined) {
		return node
	}

	return transformSchema(node, tokens, where, (current, path) => {
		const site = { document: at.document, pointer: formatPointer(path) }
		const flattened = Record.filter(current, (_, key) => key !== "$id")
		const reference =
			stringMember(current, "$ref") === undefined
				? undefined
				: resolution.references.get(keyOf(site))
		if (reference === undefined) {
			return flattened
		}

		if (reference.kind !== "schema" || reference.lift === "documentRoot") {
			return Record.filter(flattened, (_, key) => key !== "$ref")
		}

		const ref = defsRef(reference.defsKey)

		return Record.map(flattened, (value, key): Json => (key === "$ref" ? ref : value))
	})
}

/**
 * Effect's conversion of an OpenAPI Schema Object to draft 2020-12, as the value it answers, which `convert` reads back
 * as JSON: its type admits members no JSON holds.
 */
const fromOpenApi = (line: SpecLine, node: JsonObject): unknown =>
	line === "3.0"
		? JsonSchema.fromSchemaOpenApi3_0(node).schema
		: JsonSchema.fromSchemaOpenApi3_1(node).schema

const convert = (
	line: SpecLine,
	key: string,
	node: Json
): Effect.Effect<Json, SchemaImportDefect> => {
	if (Predicate.isBoolean(node)) {
		return Effect.succeed(node ? {} : { not: {} })
	}

	if (!isObject(node)) {
		return Effect.fail(new SchemaImportDefect({ key, message: "The schema is not an object." }))
	}

	return Effect.try({
		catch: (cause) => new SchemaImportDefect({ key, message: messageOf(cause) }),
		try: () => fromOpenApi(line, node)
	}).pipe(
		Effect.filterOrFail(
			isJson,
			() => new SchemaImportDefect({ key, message: "The conversion is not JSON." })
		)
	)
}

const typesOf = (node: JsonObject): readonly string[] =>
	Option.match(member(node, "type"), {
		onNone: () => [],
		onSome: (type) => (Predicate.isString(type) ? [type] : strings(type))
	})

/**
 * Whether a schema carries a JSON text checked by a schema of its own: its `contentMediaType` is JSON and its
 * `contentSchema` a Schema Object. A boolean `contentSchema` is no schema the runtime checks against, so the text reads
 * as JSON no schema checks. The one predicate the store's roots (`jsonContentSites`) and an SSE event's data
 * (event-stream.ts dataOf) read, so every key an event names is stored.
 */
export const holdsJsonContentSchema = (node: JsonObject): boolean => {
	const media = stringMember(node, "contentMediaType")

	return (
		media !== undefined &&
		isJsonFamily(media) &&
		Option.exists(Record.get(node, "contentSchema"), isObject)
	)
}

/**
 * The `contentSchema` sites inside the schema at `at` that `holdsJsonContentSchema`: each the schema of a JSON text
 * the schema carries as a string, such as an SSE event's data, which the runtime checks that text against. sitesOf
 * decides which of them are roots of the store.
 */
const jsonContentSites = (node: Json, at: CanonicalKey): ReadonlyArray<CanonicalKey> => {
	const found: Array<CanonicalKey> = []
	const start = Result.getOrElse(parsePointerResult(at.pointer), (): readonly string[] => [])
	forEachSchema(
		node,
		copyPositions,
		(current, path) => {
			if (holdsJsonContentSchema(current)) {
				found.push({ document: at.document, pointer: formatPointer([...path, "contentSchema"]) })
			}
		},
		start
	)

	return found
}

/**
 * The source of every stored key: Schema Object roots under `defsKey` of their use site, in the
 * entry and in the objects references reach in other documents; schema `$ref` targets in any
 * document under the resolver's key unless the target is not a schema; and every JSON
 * `contentSchema` inside a stored schema (`jsonContentSites`) whose key is its own use site's
 * (`schemaKeyAt`), the key an SSE event's row names its data schema by: an inline one, or a 3.1
 * or later `$ref` with an asserting sibling. A bare `$ref` is its target's key, which the targets
 * above already store.
 */
const sitesOf = (resolution: Resolution): ReadonlyMap<string, CanonicalKey> => {
	const entry: DocumentUri = resolution.document
	const layout = layoutOf(resolution.value)
	const members = memberLayouts(resolution)
	const roots = [
		...Arr.map(layout.roots, (pointer): CanonicalKey => ({ document: entry, pointer })),
		...Arr.flatMap([...members], ([document, found]) =>
			Arr.map(found.roots, (pointer): CanonicalKey => ({ document, pointer }))
		)
	]
	const sites = new Map(
		Arr.map(roots, (root): [string, CanonicalKey] => [defsKey(entry, root), root])
	)
	for (const reference of resolution.references.values()) {
		const { target } = reference
		const structural =
			target.document === entry ? layout.structural : members.get(target.document)?.structural
		if (
			reference.kind === "schema" &&
			reference.lift === "defs" &&
			structural?.has(target.pointer) !== true
		) {
			sites.set(reference.defsKey, target)
		}
	}
	for (const at of Arr.fromIterable(sites.values())) {
		const node = nodeOption(resolution, at)
		if (Option.isSome(node)) {
			for (const site of jsonContentSites(node.value, at)) {
				const key = defsKey(entry, site)
				if (schemaKeyAt(resolution, site) === key) {
					sites.set(key, site)
				}
			}
		}
	}

	return sites
}

const storeFrom = (
	resolution: Resolution,
	sites: ReadonlyMap<string, CanonicalKey>
): Effect.Effect<ReadonlyMap<string, Json>, SchemaImportDefect> =>
	Effect.forEach(sortedKeys(sites), (key) => {
		const at = sites.get(key) ?? { document: resolution.document, pointer: "" }

		return Effect.option(nodeIn(resolution, at)).pipe(
			Effect.map(Option.getOrElse((): Json => ({}))),
			Effect.flatMap((node) =>
				convert(resolution.line, key, rewriteReferences(resolution, node, at))
			),
			Effect.map((converted): [string, Json] => [key, converted])
		)
	}).pipe(Effect.map((entries): ReadonlyMap<string, Json> => new Map(entries)))

/**
 * Keywords beside a `$ref` that assert nothing: annotations, extensions and location keywords.
 */
const nonAsserting: ReadonlySet<string> = new Set([
	"$anchor",
	"$comment",
	"$defs",
	"$id",
	"$schema",
	"default",
	"definitions",
	"deprecated",
	"description",
	"example",
	"examples",
	"nullable",
	"readOnly",
	"title",
	"writeOnly"
])

const asserts = (keyword: string): boolean =>
	keyword !== "$ref" && !nonAsserting.has(keyword) && !isSpecificationExtension(keyword)

/**
 * The store key of the schema at a use site (design 2.2 key rule, SCH-03). A `$ref` names its
 * target's key, so the target's export is shared, unless a 3.1 or later `$ref` carries a keyword
 * beside it that asserts, such as `maximum`: then the use site's own key, whose stored definition
 * keeps both. A 3.0 `$ref` ignores its siblings. A site without a `$ref` is its own key.
 */
export const schemaKeyAt = (resolution: Resolution, site: CanonicalKey): string => {
	const own = defsKey(resolution.document, site)
	const reference = referenceIn(resolution, site)
	if (reference?.kind !== "schema" || reference.lift === "documentRoot") {
		return own
	}

	const asserting =
		resolution.line !== "3.0" &&
		Option.exists(
			nodeOption(resolution, site),
			(node) => isObject(node) && Arr.some(Record.keys(node), asserts)
		)

	return asserting ? own : reference.defsKey
}

/**
 * Inventory rows per keyword, for 3.0 and for 3.1 and 3.2.
 */
const keywordRows: ReadonlyMap<string, readonly [row30: string, row31: string]> = new Map<
	string,
	readonly [row30: string, row31: string]
>([
	["const", ["SCH-28", "SCH-28"]],
	["contains", ["SCH-12", "SCH-12"]],
	["contentSchema", ["SCH-57", "SCH-57"]],
	["dependentRequired", ["SCH-46", "SCH-46"]],
	["dependentSchemas", ["SCH-16", "SCH-16"]],
	["else", ["SCH-20", "SCH-20"]],
	["enum", ["S30-16", "SCH-29"]],
	["format", ["S30-26", "SCH-54"]],
	["if", ["SCH-18", "SCH-18"]],
	["maxContains", ["SCH-41", "SCH-41"]],
	["minContains", ["SCH-42", "SCH-42"]],
	["not", ["S30-21", "SCH-24"]],
	["pattern", ["S30-09", "SCH-37"]],
	["patternProperties", ["SCH-15", "SCH-15"]],
	["then", ["SCH-19", "SCH-19"]],
	["unevaluatedItems", ["SCH-25", "SCH-25"]],
	["unevaluatedProperties", ["SCH-26", "SCH-26"]]
])

const rowOf = (line: SpecLine, keyword: string): string => {
	const [row30, row31] = keywordRows.get(keyword) ?? ["SCO-01", "SCO-01"]

	return line === "3.0" ? row30 : row31
}

/**
 * Server-validated keywords, removed wherever they occur (D-AD12).
 */
const serverValidated: ReadonlySet<string> = new Set([
	"contains",
	"contentSchema",
	"dependentRequired",
	"dependentSchemas",
	"else",
	"if",
	"maxContains",
	"minContains",
	"pattern",
	"patternProperties",
	"then",
	"unevaluatedItems",
	"unevaluatedProperties"
])

/**
 * The dynamic and recursive keywords (D-AD12): refused wherever a schema holds them, and a body
 * schema that applies one is refused with it (SCH-05, 06, 65, 66).
 */
const dynamicKeywords: ReadonlyMap<string, SchemaCode> = new Map([
	["$dynamicAnchor", { row: "SCH-06", rule: "dynamic-anchor" }],
	["$dynamicRef", { row: "SCH-05", rule: "dynamic-ref" }],
	["$recursiveAnchor", { row: "SCH-65", rule: "recursive-anchor" }],
	["$recursiveRef", { row: "SCH-66", rule: "recursive-ref" }]
])

/**
 * Keywords of other dialects that 3.1 and 3.2 refuse at element scope (SCH-07, SCH-64); a 3.0
 * schema does not read them.
 */
const otherDialect: ReadonlyMap<string, SchemaCode> = new Map([
	["$vocabulary", { row: "SCH-07", rule: "vocabulary" }],
	["dependencies", { row: "SCH-64", rule: "dependencies" }]
])

/**
 * The refusal code of a refused keyword (D-AD12), or `undefined`.
 */
const refusedCode = (line: SpecLine, keyword: string): SchemaCode | undefined =>
	dynamicKeywords.get(keyword) ?? (line === "3.0" ? undefined : otherDialect.get(keyword))

/**
 * Every refused keyword in a stored schema's source, nested `$defs` and `definitions` members
 * included, so whether a member is referenced does not change the refusal: one rule wherever the
 * keyword sits. The copy removes the ones it stores; these are reported at their schema.
 */
const refusedInSource = (
	resolution: Resolution,
	sites: ReadonlyMap<string, CanonicalKey>
): readonly (readonly [code: SchemaCode, at: CanonicalKey])[] => {
	const where = resolution.line === "3.0" ? positions30 : positions2020
	const found: [SchemaCode, CanonicalKey][] = []
	for (const key of sortedKeys(sites)) {
		const site = sites.get(key) ?? { document: resolution.document, pointer: "" }
		const tokens = tokensOf(site.pointer)
		const node = Option.getOrUndefined(nodeOption(resolution, site))
		if (tokens === undefined || node === undefined) {
			continue
		}

		const visit = (current: JsonObject, path: readonly string[]): void => {
			for (const keyword of Record.keys(current)) {
				const code = refusedCode(resolution.line, keyword)
				if (code !== undefined) {
					found.push([code, { document: site.document, pointer: formatPointer(path) }])
				}
			}
		}
		forEachSchema(node, where, visit, tokens)
	}

	return found
}

interface DynamicScan {
	readonly found: boolean
	readonly targets: readonly CanonicalKey[]
}

/**
 * Whether the schema at `at` holds a dynamic or recursive keyword in place (subschemas included,
 * nested `$defs` not), with the targets of its `$ref`s in visit order.
 */
const holdsDynamicKeyword = (resolution: Resolution, at: CanonicalKey): DynamicScan => {
	const tokens = tokensOf(at.pointer)
	const node = Option.getOrUndefined(nodeOption(resolution, at))
	if (tokens === undefined || node === undefined) {
		return { found: false, targets: [] }
	}

	const where = resolution.line === "3.0" ? positions30 : copyPositions
	const targets: CanonicalKey[] = []
	let found = false
	forEachSchema(
		node,
		where,
		(current, path) => {
			found ||= Arr.some(Record.keys(current), (keyword) => dynamicKeywords.has(keyword))

			const pointer = formatPointer(path)
			const reference =
				stringMember(current, "$ref") === undefined
					? undefined
					: referenceIn(resolution, { document: at.document, pointer })
			if (reference !== undefined) {
				targets.push(reference.target)
			}
		},
		tokens
	)

	return { found, targets }
}

/**
 * Whether the schema at `site` applies a dynamic or recursive keyword (SCH-05, 06, 65, 66):
 * itself, through a subschema, or through a `$ref` chain, across the document set. A nested
 * `$defs` member applies only through a reference. A body schema that does cannot be checked, so
 * it is refused like any other refused body schema, and a required one raises to operation scope.
 */
export const appliesDynamicKeyword = (resolution: Resolution, site: CanonicalKey): boolean => {
	const seen = new Set<string>()
	const pending = [site]
	for (let at = pending.pop(); at !== undefined; at = pending.pop()) {
		if (seen.has(keyOf(at))) {
			continue
		}

		seen.add(keyOf(at))

		const scan = holdsDynamicKeyword(resolution, at)
		if (scan.found) {
			return true
		}

		for (const target of scan.targets) {
			pending.push(target)
		}
	}

	return false
}

const annotationKeys: ReadonlySet<string> = new Set([
	"$comment",
	"deprecated",
	"description",
	"examples",
	"title"
])

const isStructured = (value: Json): boolean => isArray(value) || isObject(value)

const inTypes = (types: readonly string[], value: Json): boolean => {
	if (value === null) {
		return types.includes("null")
	}

	if (Predicate.isNumber(value)) {
		return types.includes("number") || (types.includes("integer") && Number.isInteger(value))
	}

	return (
		(Predicate.isString(value) && types.includes("string")) ||
		(Predicate.isBoolean(value) && types.includes("boolean"))
	)
}

const isAnnotationOnly = (branch: JsonObject): boolean =>
	Arr.every(
		Record.keys(branch),
		(key) => key === "const" || annotationKeys.has(key) || isSpecificationExtension(key)
	)

/**
 * The values of a `oneOf`/`anyOf` whose branches are all primitive `const` values with annotations
 * only (the S7 rule).
 */
const constValues = (branches: Json): Option.Option<readonly Json[]> => {
	if (!isArray(branches) || branches.length === 0) {
		return Option.none()
	}

	const values: Json[] = []
	for (const branch of branches) {
		if (!isObject(branch) || !isAnnotationOnly(branch)) {
			return Option.none()
		}

		const value = member(branch, "const")
		if (Option.isNone(value) || isStructured(value.value)) {
			return Option.none()
		}

		values.push(value.value)
	}

	return Option.some(values)
}

const outsideSafeRange = (node: JsonObject): boolean =>
	Arr.some(["exclusiveMaximum", "exclusiveMinimum", "maximum", "minimum"], (keyword) =>
		Option.exists(
			member(node, keyword),
			(bound) => Predicate.isNumber(bound) && Math.abs(bound) > Number.MAX_SAFE_INTEGER
		)
	)

const isInt64 = (node: JsonObject): boolean =>
	typesOf(node).includes("integer") &&
	(stringMember(node, "format") === "int64" || outsideSafeRange(node))

interface Recorder {
	readonly definitions: ReadonlyMap<string, Json>
	readonly edits: SchemaEdit[]
	readonly key: string
	readonly line: SpecLine
}

const record = (
	recorder: Recorder,
	action: SchemaEdit["action"],
	report: EditReport,
	path: readonly string[]
): void => {
	recorder.edits.push({ action, key: recorder.key, path, report })
}

/**
 * The members a node's `enum` keeps. An object or array member removes the keyword
 * (server-validated); a primitive member outside the declared type is dropped (SM-R16), and an
 * `enum` left empty is removed.
 */
const filterEnum = (
	recorder: Recorder,
	node: JsonObject,
	path: readonly string[]
): Option.Option<readonly Json[]> => {
	const found = member(node, "enum")
	const enumPath = [...path, "enum"]
	const types = typesOf(node)
	if (Option.isNone(found) || !isArray(found.value)) {
		return Option.none()
	}

	const members = found.value
	if (Arr.some(members, isStructured)) {
		record(recorder, "remove", notAsserted(rowOf(recorder.line, "enum"), "enum"), enumPath)

		return Option.none()
	}

	const kept = Arr.filter(members, (value, index) => {
		const inside = types.length === 0 || inTypes(types, value)
		if (!inside) {
			record(recorder, "drop-member", reported(rowOf(recorder.line, "enum"), "outside-type"), [
				...enumPath,
				String(index)
			])
		}

		return inside
	})

	return Arr.isReadonlyArrayNonEmpty(kept) ? Option.some(kept) : Option.none()
}

const isReadOnlyNode = (node: JsonObject): boolean =>
	Option.exists(member(node, "readOnly"), (value) => value === true)

/**
 * Whether a property schema is `readOnly: true`, itself or as the target of its `$ref`.
 */
const isReadOnly = (definitions: ReadonlyMap<string, Json>, schema: Json): boolean => {
	if (!isObject(schema)) {
		return false
	}

	const key = Option.fromUndefinedOr(pipe(stringMember(schema, "$ref"), UndefinedOr.map(defsKeyOf)))
	const target = Option.flatMap(key, (name) => Option.fromUndefinedOr(definitions.get(name)))

	return (
		isReadOnlyNode(schema) ||
		Option.exists(target, (node) => isObject(node) && isReadOnlyNode(node))
	)
}

/**
 * The names a node's `required` keeps on a request. A read-only property is not required there
 * (D-SCH2): 3.0.4 says `required` takes effect on the response only, so it is dropped silently; in 3.1 and 3.2 the server decides (server-validated tier), so each drop is a
 * SCH-45 notice. `required` in one `allOf` branch naming a read-only property declared in another
 * is not seen here and stays asserted.
 */
const filterRequired = (
	recorder: Recorder,
	node: JsonObject,
	path: readonly string[],
	names: Json
): Option.Option<Json> => {
	const properties = member(node, "properties")
	if (!isArray(names) || Option.isNone(properties) || !isObject(properties.value)) {
		return Option.some(names)
	}

	const declared = properties.value
	const report: EditReport =
		recorder.line === "3.0"
			? { _tag: "Silent", cause: "response-only" }
			: reported("SCH-45", "read-only-required")
	const kept = Arr.filter(names, (name, index) => {
		const readOnly =
			Predicate.isString(name) &&
			Option.exists(member(declared, name), (schema) => isReadOnly(recorder.definitions, schema))
		if (readOnly) {
			record(recorder, "drop-member", report, [...path, "required", String(index)])
		}

		return !readOnly
	})

	return Arr.isReadonlyArrayNonEmpty(kept) ? Option.some(kept) : Option.none()
}

/**
 * Whether a value is an instance of one of the declared types; no declared type admits any value.
 */
const conformsTo = (types: readonly string[], value: Json): boolean => {
	if (types.length === 0) {
		return true
	}

	if (isArray(value)) {
		return types.includes("array")
	}

	return isObject(value) ? types.includes("object") : inTypes(types, value)
}

/**
 * The `format` values the generator reads, by line: 3.0's `binary` and `byte` say how a string's bytes travel
 * (bodies.ts reads them, and names/flatten.ts); 3.1 and later say it by `contentEncoding` and `contentMediaType`, so
 * there every format, `binary` and `byte` among them, is one the copy does not assert (SCH-54), as on 3.0 every other.
 */
const readFormats: Readonly<Record<SpecLine, ReadonlySet<string>>> = {
	"3.0": new Set(["binary", "byte"]),
	"3.1": new Set(),
	"3.2": new Set()
}

/**
 * How a keyword the validation copy removes is reported, or `undefined` when the keyword stays. A 3.0
 * `default` MUST conform to the schema's type (S30-27, D-OC3); one that does not is refused at
 * element scope. In 3.1 and 3.2 `default` is an annotation (SCH-49) and stays.
 */
const removalCode = (
	line: SpecLine,
	node: JsonObject,
	keyword: string,
	value: Json
): EditReport | undefined => {
	if (keyword === "default" && line === "3.0" && !conformsTo(typesOf(node), value)) {
		return reported("S30-27", "nonconforming-default")
	}

	const refused = refusedCode(line, keyword)
	const unasserted =
		serverValidated.has(keyword) ||
		(keyword === "format" && !(Predicate.isString(value) && readFormats[line].has(value))) ||
		(keyword === "not" && !admitsEverything(value)) ||
		(keyword === "const" && isStructured(value))
	if (refused !== undefined) {
		return { _tag: "Reported", ...refused }
	}

	if (unasserted) {
		return notAsserted(rowOf(line, keyword), keyword)
	}

	return keyword === "nullable" && line !== "3.0"
		? reported("SCH-62", "nullable-no-effect")
		: undefined
}

const retype = (value: Json): Json => {
	if (Predicate.isString(value)) {
		return "number"
	}

	return [...new Set(Arr.map(strings(value), (type) => (type === "integer" ? "number" : type)))]
}

/**
 * An `additionalProperties` that rejects or types some keys. Beside `patternProperties` it cannot
 * stay: which keys it governs depends on the patterns, which are not asserted (SCH-15), so the
 * object is left open.
 */
const constrainsKeys = (value: Json): boolean => !admitsEverything(value)

const filterNode =
	(recorder: Recorder): Visit =>
	(node, path) => {
		const int64 = isInt64(node)
		let enumValues = filterEnum(recorder, node, path)
		const rewritten = new Set<string>()
		for (const keyword of ["oneOf", "anyOf"]) {
			const values = Option.flatMap(member(node, keyword), constValues)
			if (Option.isSome(values)) {
				rewritten.add(keyword)
				enumValues = enumValues.pipe(
					Option.match({
						onNone: () => values.value,
						onSome: (current) =>
							Arr.filter(current, (item) => Arr.some(values.value, (value) => value === item))
					}),
					Option.some
				)
			}
		}

		if (int64) {
			record(recorder, "retype", reported("FMT-02", "int64-range"), path)
		}

		const patterned = Option.isSome(member(node, "patternProperties"))
		const kept: [string, Json][] = []
		for (const [keyword, value] of Record.toEntries(node)) {
			const code = removalCode(recorder.line, node, keyword, value)
			if (code !== undefined) {
				record(recorder, "remove", code, [...path, keyword])
			} else if (keyword === "additionalProperties" && patterned && constrainsKeys(value)) {
				record(
					recorder,
					"remove",
					notAsserted(rowOf(recorder.line, "patternProperties"), keyword),
					[...path, keyword]
				)
			} else if (keyword === "type" && int64) {
				kept.push([keyword, retype(value)])
			} else if (keyword === "required") {
				const required = filterRequired(recorder, node, path, value)
				if (Option.isSome(required)) {
					kept.push([keyword, required.value])
				}
			} else if (keyword !== "enum" && !rewritten.has(keyword)) {
				kept.push([keyword, value])
			}
		}

		if (Option.isSome(enumValues)) {
			kept.push(["enum", enumValues.value])
		}

		return Record.fromEntries(kept)
	}

interface Edge {
	readonly from: string
	readonly path: readonly string[]
	readonly to: string
}

const edgesOf = (definitions: ReadonlyMap<string, Json>): readonly Edge[] => {
	const edges: Edge[] = []
	for (const key of sortedKeys(definitions)) {
		forEachSchema(
			definitions.get(key) ?? {},
			inPlace,
			(node, path) => {
				const ref = stringMember(node, "$ref")
				const to = pipe(ref, UndefinedOr.map(defsKeyOf))
				if (to !== undefined && definitions.has(to)) {
					edges.push({ from: key, path, to })
				}
			},
			[]
		)
	}

	return edges
}

const replaceAt = (node: Json, path: readonly string[]): Json => {
	const [token, ...rest] = path
	if (token === undefined) {
		return {}
	}

	if (isArray(node)) {
		return Arr.map(node, (item, index) => (String(index) === token ? replaceAt(item, rest) : item))
	}

	if (!isObject(node)) {
		return node
	}

	return Record.map(node, (value, key) => (key === token ? replaceAt(value, rest) : value))
}

/**
 * A copy of the definitions with the edits that made it, in the order they were made.
 */
interface EditedCopy {
	readonly definitions: ReadonlyMap<string, Json>
	readonly edits: readonly SchemaEdit[]
}

/**
 * Refuses every reference site on a cycle that returns to a schema without descending into the
 * instance (D-AD12 refused tier, DOC-23/alias-cycle): each such site becomes `{}`, the schema that
 * admits any value, in the store and so in every copy of it.
 */
const breakAliasCycles = (initial: ReadonlyMap<string, Json>): EditedCopy => {
	const edges = edgesOf(initial)
	/**
	 * The strongly connected components of the in-place reference graph. Graph's search keeps an
	 * explicit stack, so a long reference chain cannot exhaust the call stack.
	 */
	const nodes = new Map<string, Graph.NodeIndex>()
	const graph = Graph.directed<string, Edge>((mutable) => {
		for (const key of sortedKeys(initial)) {
			nodes.set(key, Graph.addNode(mutable, key))
		}
		for (const edge of edges) {
			const from = nodes.get(edge.from)
			const to = nodes.get(edge.to)
			if (from !== undefined && to !== undefined) {
				Graph.addEdge(mutable, from, to, edge)
			}
		}
	})
	const component = new Map<string, number>()
	for (const [id, members] of Graph.stronglyConnectedComponents(graph).entries()) {
		for (const node of members) {
			const key = Graph.getNode(graph, node)
			if (Option.isSome(key)) {
				component.set(key.value, id)
			}
		}
	}

	const sizes = new Map<number, number>()
	for (const id of component.values()) {
		sizes.set(id, (sizes.get(id) ?? 0) + 1)
	}

	const definitions = new Map(initial)
	const edits: SchemaEdit[] = []
	for (const edge of edges) {
		const id = component.get(edge.from)
		const cyclic =
			id !== undefined &&
			id === component.get(edge.to) &&
			(edge.from === edge.to || (sizes.get(id) ?? 0) > 1)
		if (cyclic) {
			edits.push({
				action: "replace",
				key: edge.from,
				path: edge.path,
				report: reported("DOC-23", "alias-cycle")
			})
			definitions.set(edge.from, replaceAt(definitions.get(edge.from) ?? {}, edge.path))
		}
	}

	return { definitions, edits }
}

/**
 * Refuses every `$ref` of the copy that names no definition of it (REF-02 in 3.0, SCH-03 after: a non-schema target):
 * one the resolver keyed to a place the store holds no schema for, such as an OpenAPI object a schema's `$ref` reaches.
 * The schema that holds it becomes `{}`, which admits any value, so every reference of the copy names a definition the
 * copy holds, as the domain module's readers need.
 */
const withoutDanglingReferences = (
	line: SpecLine,
	initial: ReadonlyMap<string, Json>
): EditedCopy => {
	const report = reported(line === "3.0" ? "REF-02" : "SCH-03", "non-schema-target")
	const edits: SchemaEdit[] = []
	const definitions = new Map(
		Arr.map(sortedKeys(initial), (key): [string, Json] => [
			key,
			transformSchema(initial.get(key) ?? {}, [], copyPositions, (node, path) => {
				const ref = stringMember(node, "$ref")
				const target = pipe(ref, UndefinedOr.map(defsKeyOf))
				if (ref === undefined || (target !== undefined && initial.has(target))) {
					return node
				}

				edits.push({ action: "replace", key, path, report })

				return {}
			})
		])
	)

	return { definitions, edits }
}

/**
 * Derives the validation copy from stored definitions (design 3.5 "Import copies", D-AD12): the
 * server-validated keywords are removed with a notice per occurrence; refused keywords are removed
 * with a refusal; an all-constant `oneOf` or `anyOf` becomes one `enum` with no notice; `enum`
 * members outside the declared type are dropped with a notice (SM-R16); a 3.0 `nullable` in 3.1 or
 * 3.2 is removed with a notice and no effect; an out-of-safe-range integer is asserted as a number
 * (int64 notice); `patternProperties` is removed with a notice, with an `additionalProperties`
 * beside it that rejects or types keys (SCH-15); a name in `required` whose property is read-only
 * is dropped (SCH-45: a notice in 3.1 and 3.2, none in 3.0); a 3.0 `default` outside the schema's
 * type is removed with a refusal (S30-27); then each schema holding a `$ref` that names no
 * definition of the copy becomes `{}` (`withoutDanglingReferences`). A pure alias cycle never reaches
 * it: the store has refused it already (`normalizeSchemas`). The copy is the stored document minus
 * `edits` (X10); it is recomputed, never edited.
 */
const validationCopy = (line: SpecLine, definitions: ReadonlyMap<string, Json>): ValidationCopy => {
	const edits: SchemaEdit[] = []
	const filtered = new Map(
		Arr.map(sortedKeys(definitions), (key): [string, Json] => {
			const visit = filterNode({ definitions, edits, key, line })

			return [key, transformSchema(definitions.get(key) ?? {}, [], copyPositions, visit)]
		})
	)
	const referenced = withoutDanglingReferences(line, filtered)

	return {
		definitions: referenced.definitions,
		edits: [...edits, ...referenced.edits]
	}
}

interface Rule {
	readonly anchor: string
	readonly element: string
	readonly message: string
	readonly severity: "notice" | "refusal"
}

const keywordsSection = "json-schema-keywords"

/**
 * The rule of a keyword the copy does not assert (`not-asserted`): its element names the keyword.
 */
const notAssertedRule = {
	anchor: keywordsSection,
	message: "The schema is not asserted here client-side; the value is sent unvalidated.",
	severity: "notice"
} as const

const rules = {
	"alias-cycle": {
		anchor: "handling-reference-cycles",
		element: "Schema reference cycle",
		message:
			"A cycle of schema references returns to a schema without descending into the instance.",
		severity: "refusal"
	},
	dependencies: {
		anchor: keywordsSection,
		element: "Schema dependencies",
		message:
			"dependencies is not a keyword of the OpenAPI dialect; use dependentRequired or dependentSchemas.",
		severity: "refusal"
	},
	"dynamic-anchor": {
		anchor: keywordsSection,
		element: "Schema $dynamicAnchor",
		message: "$dynamicAnchor is not supported.",
		severity: "refusal"
	},
	"dynamic-ref": {
		anchor: keywordsSection,
		element: "Schema $dynamicRef",
		message: "$dynamicRef is not supported.",
		severity: "refusal"
	},
	"int64-range": {
		anchor: "data-type-format",
		element: "Schema integer range",
		message: "int64 range is not asserted client-side.",
		severity: "notice"
	},
	"non-schema-target": {
		anchor: keywordsSection,
		element: "Schema $ref target",
		message: "The $ref target is the document root or another object that is not a schema.",
		severity: "refusal"
	},
	"nonconforming-default": {
		anchor: keywordsSection,
		element: "Schema default",
		message: "The default does not conform to the schema type; it is never sent.",
		severity: "refusal"
	},
	"nullable-no-effect": {
		anchor: keywordsSection,
		element: "Schema nullable",
		message: 'nullable has no effect in OpenAPI 3.1 and later; use type: [..., "null"].',
		severity: "notice"
	},
	"outside-type": {
		anchor: keywordsSection,
		element: "Schema enum member",
		message: "An enum member outside the declared type is dropped.",
		severity: "notice"
	},
	"read-only-required": {
		anchor: "validating-readonly-and-writeonly",
		element: "Schema required",
		message:
			"A required read-only property is not asserted client-side on a request; the server decides.",
		severity: "notice"
	},
	"recursive-anchor": {
		anchor: keywordsSection,
		element: "Schema $recursiveAnchor",
		message: "$recursiveAnchor is not supported.",
		severity: "refusal"
	},
	"recursive-ref": {
		anchor: keywordsSection,
		element: "Schema $recursiveRef",
		message: "$recursiveRef is not supported.",
		severity: "refusal"
	},
	vocabulary: {
		anchor: keywordsSection,
		element: "Schema $vocabulary",
		message: "$vocabulary is not supported; schemas must use the OpenAPI dialect.",
		severity: "refusal"
	}
} as const satisfies Record<string, Rule>

/**
 * The rule a code is reported under: its own, or a not-asserted keyword's, whose element names the keyword.
 */
const ruleOf = (code: SchemaCode): Rule =>
	code.rule === "not-asserted"
		? { ...notAssertedRule, element: `Schema ${code.keyword}` }
		: rules[code.rule]

/**
 * The deepest existing node of the source document on the edit's path, as an RFC 6901 pointer.
 */
const sourcePointer = (value: Json, base: string, path: readonly string[]): string => {
	const tokens = tokensOf(base)
	if (tokens === undefined) {
		return ""
	}

	let current = Result.getSuccess(evaluatePointerResult(value, base))
	let consumed = 0
	for (const token of path) {
		current = Option.flatMap(current, (node) => childAt(node, token))
		if (Option.isNone(current)) {
			break
		}

		consumed += 1
	}

	return formatPointer([...tokens, ...path.slice(0, consumed)])
}

/**
 * A refusal of a removed keyword is reported at its schema, as the resolver reports `$dynamicRef`;
 * a name dropped from `required` at the `required` keyword, once per schema.
 */
const reportedPath = (edit: SchemaEdit, rule: Rule): readonly string[] => {
	const removedRefusal = rule.severity === "refusal" && edit.action === "remove"
	const droppedRequired = edit.action === "drop-member" && edit.path.at(-2) === "required"

	return removedRefusal || droppedRequired ? edit.path.slice(0, -1) : edit.path
}

const diagnosticsOf = (
	resolution: Resolution,
	sites: ReadonlyMap<string, CanonicalKey>,
	edits: readonly SchemaEdit[],
	refused: readonly (readonly [code: SchemaCode, at: CanonicalKey])[]
): Effect.Effect<readonly Diagnostic[]> => {
	const { openapi } = resolution
	/**
	 * A diagnostic's identity for deduplication: its code at its document and pointer.
	 */
	let seen = HashSet.fromIterable<readonly [code: string, document: string, pointer: string]>(
		Arr.map(resolution.diagnostics, (diagnostic) => [
			diagnostic.code,
			diagnostic.document,
			diagnostic.pointer
		])
	)
	const records: DiagnosticInput[] = []
	const report = (code: SchemaCode, at: CanonicalKey): void => {
		const text = codeText(code)
		const rule = ruleOf(code)
		const identity = [text, at.document, at.pointer] as const
		if (!HashSet.has(seen, identity)) {
			seen = HashSet.add(seen, identity)

			records.push({
				advice: plainAdvice,
				code: text,
				document: at.document,
				element: rule.element,
				message: rule.message,
				openapi,
				pointer: at.pointer,
				related: [],
				scope: elementScope,
				severity: rule.severity,
				specSection: specSectionUrl(resolution.line, rule.anchor)
			})
		}
	}
	for (const edit of edits) {
		if (edit.report._tag === "Silent") {
			continue
		}

		const site = sites.get(edit.key) ?? { document: resolution.document, pointer: "" }
		const value = resolution.documents.get(site.document) ?? null
		const pointer = sourcePointer(value, site.pointer, reportedPath(edit, ruleOf(edit.report)))
		report(edit.report, { document: site.document, pointer })
	}

	for (const [code, at] of refused) {
		report(code, at)
	}

	for (const reference of resolution.references.values()) {
		if (reference.kind === "schema" && reference.lift === "documentRoot") {
			report(
				{ row: resolution.line === "3.0" ? "REF-02" : "SCH-03", rule: "non-schema-target" },
				reference.site
			)
		}
	}

	return pipe(
		records,
		Effect.forEach(makeDiagnostic),
		Effect.map((diagnostics) => sortDiagnostics([...resolution.documents.keys()], diagnostics))
	)
}

/**
 * Normalizes the schemas of a resolved document set (design 3.5, unit NZ-4): the store, the validation
 * copy, one diagnostic per distinct edit at its source use site, and a refusal for each refused keyword
 * in a stored schema's source, nested `$defs` members included. A refusal the resolver already
 * reported is not repeated. A pure alias cycle is refused in the store itself, each
 * of its reference sites `{}` (`breakAliasCycles`), so the store and the validation copy derived
 * from it read the cycle one way, and no later stage meets a reference that never reaches a schema.
 */
export const normalizeSchemas = Effect.fnUntraced(function* normalizeSchemas(
	resolution: Resolution
): Effect.fn.Return<SchemaNormalization, SchemaImportDefect> {
	const sites = sitesOf(resolution)
	const converted = yield* storeFrom(resolution, sites)
	const acyclic = breakAliasCycles(converted)
	const refused = refusedInSource(resolution, sites)
	const validation = validationCopy(resolution.line, acyclic.definitions)
	const diagnostics = yield* diagnosticsOf(
		resolution,
		sites,
		[...acyclic.edits, ...validation.edits],
		refused
	)

	return { definitions: acyclic.definitions, diagnostics, line: resolution.line, validation }
})

const annotationsDropped: ReadonlySet<string> = new Set(["default", "example", "examples"])

const forCodeGeneration: Visit = (node) =>
	Record.map(
		Record.filter(node, (_, keyword) => !annotationsDropped.has(keyword)),
		(value, keyword): Json => {
			if (keyword !== "properties" || !isObject(value)) {
				return value
			}

			return Record.fromEntries(
				Arr.sort(
					Record.toEntries(value),
					Order.mapInput(byString, ([name]: readonly [string, Json]) => name)
				)
			)
		}
	)

const referencedKeys = (node: Json): readonly string[] => {
	const keys: string[] = []
	forEachSchema(
		node,
		copyPositions,
		(current) => {
			const ref = stringMember(current, "$ref")
			const key = pipe(ref, UndefinedOr.map(defsKeyOf))
			if (key !== undefined) {
				keys.push(key)
			}
		},
		[]
	)

	return keys
}

/**
 * The code-generation copy (design 3.5): the validation copy restricted to `roots` and every
 * definition they reference, with `examples`, `example` and `default` removed and the keys of every
 * `properties` object sorted. A root that is not a stored key is skipped.
 */
export const codeGenerationCopy = (
	validation: ReadonlyMap<string, Json>,
	roots: readonly string[]
): ReadonlyMap<string, Json> => {
	const reached = new Set<string>()
	const pending = Arr.filter(roots, (root) => validation.has(root))
	let key = pending.pop()
	while (key !== undefined) {
		if (!reached.has(key)) {
			reached.add(key)

			for (const ref of referencedKeys(validation.get(key) ?? {})) {
				if (validation.has(ref) && !reached.has(ref)) {
					pending.push(ref)
				}
			}
		}

		key = pending.pop()
	}

	return new Map(
		Arr.map(Arr.sort([...reached], byString), (name): [string, Json] => [
			name,
			transformSchema(validation.get(name) ?? {}, [], copyPositions, forCodeGeneration)
		])
	)
}
