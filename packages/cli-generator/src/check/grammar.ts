import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { regex } from "arkregex"
import { Array as Arr, Effect, Option, Predicate, Record, Result, String as Str } from "effect"
import {
	componentEntries,
	entriesAt,
	entriesOf,
	expressionsOf,
	listAt,
	listOf,
	itemMember,
	locate,
	operationsOf,
	ownMember,
	pathItems,
	rootMember,
	toDiagnostic,
	findingAt,
	withinOperation
} from "#check/path-items.ts"
import type { CheckFinding, Member, ItemOperation, Place, CheckRule } from "#check/path-items.ts"
import { isHeaderName, isMediaRange } from "#model/brands.ts"
import type { DocumentUri } from "#model/brands.ts"
import { advised } from "#model/diagnostic.ts"
import type { Diagnostic } from "#model/diagnostic.ts"
import type { Origin } from "#model/entities.ts"
import { isObject, isArray, nodeAt, stringMember } from "#model/json-tree.ts"
import type { JsonObject } from "#model/json-tree.ts"
import { methodMembers } from "#model/path-item.ts"
import { childPointer, formatPointer, rootPointer } from "#model/pointer.ts"
import type { JsonPointer } from "#model/pointer.ts"
import { keyOf } from "#resolve/canonical.ts"

import { allOfReferrers, mappingTarget, securitySchemeKey } from "#resolve/index.ts"
import type { Resolution } from "#resolve/index.ts"

const rules = {
	"DSC-03/unresolved-target": {
		advice: advised(
			"Map to a component schema name or to a reference to a schema in the document."
		),
		anchor: "discriminator-mapping",
		element: "Discriminator mapping",
		message:
			"A discriminator mapping value does not resolve to a schema. The discriminator is not used.",
		scope: "element",
		severity: "refusal"
	},
	"DSC-04/unresolved-target": {
		advice: advised(
			"Point defaultMapping at a component schema name or a reference to a schema in the document."
		),
		anchor: "discriminator-default-mapping",
		element: "Discriminator defaultMapping",
		message:
			"The discriminator defaultMapping does not resolve to a schema. The discriminator is not used.",
		scope: "element",
		severity: "refusal"
	},
	"DSC-05/no-composition": {
		advice: advised(
			"Put the discriminator beside oneOf or anyOf, or on a base schema that allOf children reference."
		),
		anchor: "discriminator-object",
		element: "Discriminator",
		message:
			"A discriminator is legal only with oneOf, anyOf or allOf, and this schema uses none. The discriminator is not used.",
		scope: "element",
		severity: "refusal"
	},
	"DSC-09/property-not-required": {
		advice: advised("List the property in required, on the schema or on every branch."),
		anchor: "discriminator-object",
		element: "Discriminator propertyName",
		message: "The discriminating property is not required. The discriminator is not used.",
		scope: "element",
		severity: "refusal"
	},
	"DSC-10/missing-default-mapping": {
		advice: advised("Require the property or add a defaultMapping."),
		anchor: "discriminator-default-mapping",
		element: "Discriminator",
		message:
			"An optional discriminating property needs a defaultMapping. The discriminator is not used.",
		scope: "element",
		severity: "refusal"
	},
	"HDR-01/invalid-header-name": {
		advice: advised("Name the header with an RFC 9110 token."),
		anchor: "header-object",
		element: "Encoding header name",
		message: "An encoding header name is not an RFC 9110 token.",
		scope: "element",
		severity: "refusal"
	},
	"HDR-13/parameter-only-field": {
		advice: advised("Remove allowEmptyValue and allowReserved from the Header Object."),
		anchor: "header-object",
		element: "Header Object field",
		message: "A Header Object uses allowEmptyValue or allowReserved, which the text forbids.",
		scope: "document",
		severity: "refusal"
	},
	"MED-24/invalid-media-type": {
		advice: advised("Use a media type or range such as application/json, text/* or */*."),
		anchor: "media-types",
		element: "Media type key",
		message: "A content key is not an RFC 9110 media type or range.",
		scope: "element",
		severity: "refusal"
	},
	"PRM-20/invalid-header-name": {
		advice: advised("Name the header with an RFC 9110 token."),
		anchor: "parameter-locations",
		element: "Header parameter name",
		message: "A header parameter name is not an RFC 9110 token.",
		scope: "element",
		severity: "refusal"
	},
	"RSP-09/invalid-header-name": {
		advice: advised("Name the header with an RFC 9110 token."),
		anchor: "response-headers",
		element: "Response header name",
		message: "A response header name is not an RFC 9110 token.",
		scope: "element",
		severity: "refusal"
	},
	"RSS-04/no-response-code": {
		advice: advised("Add a status code, a status range or default."),
		anchor: "responses-object",
		element: "Responses Object",
		message: "A Responses Object has only x- keys, so it holds no response code.",
		scope: "document",
		severity: "refusal"
	},
	"RSS-10/invalid-status": {
		advice: advised("Use a status code from 100 to 599, a range from 1XX to 5XX, or default."),
		anchor: "responses-code",
		element: "Response status key",
		message: "A responses key is not a status code in 100 to 599, a range 1XX to 5XX, or default.",
		scope: "element",
		severity: "refusal"
	},
	"S30-09/not-unicode-compilable": {
		advice: advised("Escape the pattern for Unicode mode, or accept that the server validates it."),
		anchor: "json-schema-keywords",
		element: "Schema pattern",
		message: "The pattern does not compile in Unicode mode; the value is sent unvalidated.",
		scope: "element",
		severity: "notice"
	},
	"S30-22/array-without-items": {
		advice: advised("Add items with the schema of the array elements."),
		anchor: "json-schema-keywords",
		element: "Schema items",
		message: "A 3.0 schema of type array has no items.",
		scope: "element",
		severity: "refusal"
	},
	"S30-30/read-and-write-only": {
		advice: advised("Set at most one of readOnly and writeOnly to true."),
		anchor: "schema-read-only",
		element: "Schema readOnly and writeOnly",
		message: "A schema sets readOnly and writeOnly to true together.",
		scope: "element",
		severity: "refusal"
	},
	"SCH-37/not-unicode-compilable": {
		advice: advised("Escape the pattern for Unicode mode, or accept that the server validates it."),
		anchor: "json-schema-keywords",
		element: "Schema pattern",
		message: "The pattern does not compile in Unicode mode; the value is sent unvalidated.",
		scope: "element",
		severity: "notice"
	},
	"SEC-09/unresolved-scheme": {
		advice: advised("Declare the scheme under components.securitySchemes or fix the name."),
		anchor: "security-requirements-name",
		element: "Security requirement name",
		message: "A security requirement names a scheme that is not declared.",
		scope: "element",
		severity: "refusal"
	},
	"SEC-10/unresolved-scheme": {
		advice: advised(
			"Name a component scheme, or a URI that identifies a Security Scheme in the document."
		),
		anchor: "security-requirements-name",
		element: "Security requirement name",
		message:
			"A security requirement names neither a component scheme nor a Security Scheme URI in the document.",
		scope: "element",
		severity: "refusal"
	},
	"SEC-12/non-empty-scopes": {
		advice: advised("Use an empty array for schemes other than oauth2 and openIdConnect."),
		anchor: "security-requirements-name",
		element: "Security requirement scopes",
		message: "A 3.0 security requirement lists values for a scheme that takes none.",
		scope: "element",
		severity: "refusal"
	},
	"SRV-04/duplicate-name": {
		advice: advised("Give each server in a list its own name."),
		anchor: "server-name",
		element: "Server name",
		message: "A server name is used by an earlier server in the same list.",
		scope: "operation",
		severity: "refusal"
	},
	"SRV-12/default-not-in-enum": {
		advice: advised("Add the default to the enum, or change the default."),
		anchor: "server-variable-default",
		element: "Server variable default",
		message: "A server variable default is not one of its enum values.",
		scope: "operation",
		severity: "refusal"
	},
	"SRV-18/query-or-fragment": {
		advice: advised("Remove the query or fragment from the server URL."),
		anchor: "server-url",
		element: "Server url",
		message: "A server URL contains a query or a fragment.",
		scope: "operation",
		severity: "refusal"
	},
	"SRV-19/repeated-variable": {
		advice: advised("Use each server variable once in the URL."),
		anchor: "server-variable-object",
		element: "Server url",
		message: "A server variable appears more than once in the server URL.",
		scope: "operation",
		severity: "refusal"
	}
} as const satisfies Record.ReadonlyRecord<string, CheckRule>

type Code = keyof typeof rules

type Finding = CheckFinding<Code>

const statusKey = regex("^(?:[1-5][0-9]{2}|[1-5]XX|default)$", "u")

const queryOrFragment = regex("[?#]", "u")

const schemaMembers: readonly string[] = [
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
]

const schemaLists: readonly string[] = ["allOf", "anyOf", "oneOf", "prefixItems"]

const schemaMaps: readonly string[] = [
	"$defs",
	"definitions",
	"dependentSchemas",
	"patternProperties",
	"properties"
]

const compositions: readonly string[] = ["allOf", "anyOf", "oneOf"]

const parameterOnlyFields: readonly string[] = ["allowEmptyValue", "allowReserved"]

const isReference = (node: JsonObject): boolean =>
	Option.exists(Record.get(node, "$ref"), Predicate.isString)

/**
 * Whether the value is an object other than a Reference Object.
 */
const isOwnObject = (value: Json): value is JsonObject => isObject(value) && !isReference(value)

/**
 * A walk of one node of a document at its pointer: the findings of it and of what it holds.
 */
type Walk = (
	resolution: Resolution,
	search: Search,
	node: Json,
	pointer: JsonPointer
) => readonly Finding[]

/**
 * The findings `walk` reports for the member `name` of `object`, at its pointer under `pointer`; none where the
 * object has no such member.
 */
const inMember = (
	resolution: Resolution,
	search: Search,
	object: JsonObject,
	name: string,
	pointer: JsonPointer,
	walk: Walk
): readonly Finding[] =>
	Option.match(Record.get(object, name), {
		onNone: () => [],
		onSome: (node) => walk(resolution, search, node, childPointer(pointer, name))
	})

/**
 * Whether the member `name` of an object is `true`.
 */
const isTrue = (node: JsonObject, name: string): boolean =>
	Option.exists(Record.get(node, name), (value) => value === true)

const compilesWithU = (source: string): boolean =>
	Result.isSuccess(Result.try(() => regex.as(source, "u")))

const at = (code: Code, pointer: JsonPointer): Finding => findingAt(rules, code, pointer)

/**
 * The node at `key`, read from its own document of the set.
 */
const nodeOfKey = (resolution: Resolution, key: Origin): Option.Option<Json> =>
	Option.flatMap(Option.fromUndefinedOr(resolution.documents.get(key.document)), (document) =>
		nodeAt(document, key.pointer)
	)

/**
 * A discriminator mapping value of a schema in the document `within`: a component schema name
 * first, else a reference resolved against `within`'s base into any document of the set
 * (`mappingTarget`); either way the target must be a Schema Object.
 */
const mappingResolves = (resolution: Resolution, within: DocumentUri, value: string): boolean =>
	Option.exists(mappingTarget(resolution, within, value), (key) =>
		Option.exists(nodeOfKey(resolution, key), isObject)
	)

/**
 * One checkGrammar call's walk through allOf, oneOf and anyOf: answers already settled, and the
 * schemas being walked (by depth). Reuse across members is a DAG, so each (schema, name) pair is
 * settled once; a pair already being walked is a cycle, and counts as no, so no path repeats a
 * pair and every walk ends.
 */
interface Search {
	readonly active: Map<string, number>
	readonly memo: Map<string, boolean>
}

const startSearch = (): Search => ({ active: new Map(), memo: new Map() })

interface Answer {
	readonly found: boolean
	/**
	 * The shallowest schema still being walked that this answer assumed to be no; unsettled below it.
	 */
	readonly low: number
}

const settled = (found: boolean): Answer => ({ found, low: Number.POSITIVE_INFINITY })

/**
 * Whether the schema at `place` requires `name`: directly, through its own `$ref` or allOf, or in
 * every oneOf/anyOf branch. References are followed, a schema that is only a `$ref` (a component
 * aliasing another) among them, since its target's assertions are its own; a schema already on the
 * path counts as no. A no that leaned on such a schema is kept only once that schema is settled.
 */
const requiresAt = (
	resolution: Resolution,
	search: Search,
	place: Place,
	name: string,
	depth: number
): Answer => {
	const key = `${place.document}#${place.pointer}\u0000${name}`
	const known = search.memo.get(key)
	const walking = search.active.get(key)

	if (known !== undefined) {
		return settled(known)
	}

	if (walking !== undefined) {
		return { found: false, low: walking }
	}

	search.active.set(key, depth)

	const members = (keyword: string): readonly Place[] =>
		Arr.flatMap(listAt(place.node, keyword), (member, index) =>
			Option.toArray(
				locate(
					resolution,
					{
						document: place.document,
						pointer: childPointer(childPointer(place.pointer, keyword), `${index}`)
					},
					member
				)
			)
		)
	const within = (member: Place): Answer => requiresAt(resolution, search, member, name, depth + 1)
	const referenced = (
		stringMember(place.node, "$ref") === undefined
			? Option.none()
			: locate(resolution, { document: place.document, pointer: place.pointer }, place.node)
	).pipe(
		Option.filter(
			(target) => target.document !== place.document || target.pointer !== place.pointer
		),
		Option.toArray
	)
	const answer = ((): Answer => {
		if (Arr.contains<Json>(listAt(place.node, "required"), name)) {
			return settled(true)
		}

		let low = Number.POSITIVE_INFINITY

		for (const member of [...referenced, ...members("allOf")]) {
			const inner = within(member)

			if (inner.found) {
				return settled(true)
			}

			low = Math.min(low, inner.low)
		}

		const alternatives = [...members("oneOf"), ...members("anyOf")]

		if (Arr.isReadonlyArrayEmpty(alternatives)) {
			return { found: false, low }
		}

		for (const member of alternatives) {
			const inner = within(member)

			if (!inner.found) {
				return { found: false, low: Math.min(low, inner.low) }
			}
		}

		return settled(true)
	})()

	search.active.delete(key)

	if (answer.found || answer.low >= depth) {
		search.memo.set(key, answer.found)

		return settled(answer.found)
	}

	return answer
}

const requires = (resolution: Resolution, search: Search, place: Place, name: string): boolean =>
	requiresAt(resolution, search, place, name, 0).found

const composes = (node: JsonObject): boolean =>
	Arr.some(compositions, (keyword) => Arr.isReadonlyArrayNonEmpty(listAt(node, keyword)))

/**
 * The discriminator findings of the schema at `place`. An allOf base is legal too: the
 * discriminator sits on the base and the children reference it (DSC-11).
 */
const discriminatorFindings = (
	resolution: Resolution,
	search: Search,
	place: Place,
	discriminator: JsonObject
): readonly Finding[] => {
	const base = childPointer(place.pointer, "discriminator")
	const self = keyOf({ document: place.document, pointer: place.pointer })
	if (!composes(place.node) && !allOfReferrers(resolution).has(self)) {
		return [at("DSC-05/no-composition", base)]
	}

	const name = stringMember(discriminator, "propertyName")
	const required = name !== undefined && requires(resolution, search, place, name)
	const defaultMapping = stringMember(discriminator, "defaultMapping")
	const property =
		name === undefined || required || resolution.line === "3.2"
			? []
			: [at("DSC-09/property-not-required", childPointer(base, "propertyName"))]
	const optional =
		name === undefined || required || resolution.line !== "3.2" || defaultMapping !== undefined
			? []
			: [at("DSC-10/missing-default-mapping", base)]
	const mapped = Arr.flatMap(entriesAt(discriminator, "mapping"), ([key, value]) =>
		Predicate.isString(value) && !mappingResolves(resolution, place.document, value)
			? [at("DSC-03/unresolved-target", childPointer(childPointer(base, "mapping"), key))]
			: []
	)
	const fallback =
		resolution.line === "3.2" &&
		defaultMapping !== undefined &&
		!mappingResolves(resolution, place.document, defaultMapping)
			? [at("DSC-04/unresolved-target", childPointer(base, "defaultMapping"))]
			: []

	return [...property, ...optional, ...mapped, ...fallback]
}

const ownSchemaFindings = (
	resolution: Resolution,
	search: Search,
	place: Place
): readonly Finding[] => {
	const { node, pointer } = place
	const pattern = stringMember(node, "pattern")
	const legacy = resolution.line === "3.0"
	const patternCode = legacy ? "S30-09/not-unicode-compilable" : "SCH-37/not-unicode-compilable"

	return [
		...(pattern === undefined || compilesWithU(pattern)
			? []
			: [at(patternCode, childPointer(pointer, "pattern"))]),
		...(legacy && stringMember(node, "type") === "array" && !Record.has(node, "items")
			? [at("S30-22/array-without-items", childPointer(pointer, "items"))]
			: []),
		...(legacy && isTrue(node, "readOnly") && isTrue(node, "writeOnly")
			? [at("S30-30/read-and-write-only", pointer)]
			: []),
		...Record.get(node, "discriminator").pipe(
			Option.filter(isObject),
			Option.match({
				onNone: () => [],
				onSome: (discriminator) => discriminatorFindings(resolution, search, place, discriminator)
			})
		)
	]
}

/**
 * The findings of a Schema Object and the schemas inside it. A 3.0 Reference Object ignores its
 * siblings (design 3.3); later lines keep them as keywords.
 */
const schemaFindings: Walk = (resolution, search, node, pointer) => {
	if (!isObject(node) || (resolution.line === "3.0" && isReference(node))) {
		return []
	}

	return [
		...ownSchemaFindings(resolution, search, { document: resolution.document, node, pointer }),
		...Arr.flatMap(schemaMembers, (keyword) =>
			inMember(resolution, search, node, keyword, pointer, schemaFindings)
		),
		...Arr.flatMap(schemaLists, (keyword) =>
			Arr.flatMap(listAt(node, keyword), (member, index) =>
				schemaFindings(
					resolution,
					search,
					member,
					childPointer(childPointer(pointer, keyword), `${index}`)
				)
			)
		),
		...Arr.flatMap(schemaMaps, (keyword) =>
			Arr.flatMap(entriesAt(node, keyword), ([name, member]) =>
				schemaFindings(
					resolution,
					search,
					member,
					childPointer(childPointer(pointer, keyword), name)
				)
			)
		)
	]
}

/**
 * The discriminator findings of the schemas outside the entry that the resolver walked
 * (`discriminators`), each in its own document of the set; the entry's are read by position.
 */
const memberDiscriminatorFindings = (
	resolution: Resolution,
	search: Search
): ReadonlyArray<Readonly<{ document: Origin["document"]; findings: readonly Finding[] }>> =>
	Arr.flatMap(resolution.discriminators, (key) =>
		nodeOfKey(resolution, key).pipe(
			Option.filter(isObject),
			Option.flatMap((node) =>
				Record.get(node, "discriminator").pipe(
					Option.filter(isObject),
					Option.map((discriminator) => [
						{
							document: key.document,
							findings: discriminatorFindings(
								resolution,
								search,
								{ document: key.document, node, pointer: key.pointer },
								discriminator
							)
						}
					])
				)
			),
			Option.getOrElse(() => [])
		)
	)

type HeaderCode = "HDR-01/invalid-header-name" | "RSP-09/invalid-header-name"

/**
 * The 3.1 and 3.2 schemas reject both fields on a Header Object; the 3.0 schema permits them.
 */
const headerFieldFindings = (
	resolution: Resolution,
	node: Json,
	pointer: JsonPointer
): readonly Finding[] =>
	resolution.line === "3.0" && isOwnObject(node)
		? Arr.map(
				Arr.filter(parameterOnlyFields, (field) => Record.has(node, field)),
				(field) => at("HDR-13/parameter-only-field", childPointer(pointer, field))
			)
		: []

/**
 * Header, Content, Media Type and Encoding objects refer to each other, so they share one record.
 */
interface Media {
	readonly encoding: Walk
	readonly content: Walk
	readonly header: Walk
	readonly headers: (
		resolution: Resolution,
		search: Search,
		headers: Json,
		pointer: JsonPointer,
		code: HeaderCode
	) => readonly Finding[]
	readonly mediaType: Walk
}

/** An Encoding Object's `headers`, whose names are refused as HDR-01. */
const encodingHeaders: Walk = (resolution, search, headers, pointer) =>
	media.headers(resolution, search, headers, pointer, "HDR-01/invalid-header-name")

/** A Response Object's `headers`, whose names are refused as RSP-09. */
const responseHeaders: Walk = (resolution, search, headers, pointer) =>
	media.headers(resolution, search, headers, pointer, "RSP-09/invalid-header-name")

/** A Header Object of the components: its parameter-only fields, then what it holds. */
const componentHeaderFindings: Walk = (resolution, search, node, pointer) => [
	...headerFieldFindings(resolution, node, pointer),
	...media.header(resolution, search, node, pointer)
]

const media: Media = {
	content: (resolution, search, content, pointer) =>
		Arr.flatMap(entriesOf(content), ([name, mediaType]) => [
			...(isMediaRange(name) ? [] : [at("MED-24/invalid-media-type", childPointer(pointer, name))]),
			...media.mediaType(resolution, search, mediaType, childPointer(pointer, name))
		]),
	encoding: (resolution, search, node, pointer) =>
		isOwnObject(node)
			? inMember(resolution, search, node, "headers", pointer, encodingHeaders)
			: [],
	header: (resolution, search, node, pointer) =>
		isOwnObject(node)
			? [
					...inMember(resolution, search, node, "schema", pointer, schemaFindings),
					...inMember(resolution, search, node, "content", pointer, media.content)
				]
			: [],
	headers: (resolution, search, headers, pointer, code) =>
		Arr.flatMap(entriesOf(headers), ([name, header]) => [
			...(isHeaderName(name) ? [] : [at(code, childPointer(pointer, name))]),
			...headerFieldFindings(resolution, header, childPointer(pointer, name)),
			...media.header(resolution, search, header, childPointer(pointer, name))
		]),
	mediaType: (resolution, search, node, pointer) =>
		isOwnObject(node)
			? [
					...inMember(resolution, search, node, "schema", pointer, schemaFindings),
					...inMember(resolution, search, node, "itemSchema", pointer, schemaFindings),
					...Arr.flatMap(entriesAt(node, "encoding"), ([name, encoding]) =>
						media.encoding(
							resolution,
							search,
							encoding,
							childPointer(childPointer(pointer, "encoding"), name)
						)
					),
					...inMember(resolution, search, node, "itemEncoding", pointer, media.encoding),
					...Arr.flatMap(listAt(node, "prefixEncoding"), (encoding, index) =>
						media.encoding(
							resolution,
							search,
							encoding,
							childPointer(childPointer(pointer, "prefixEncoding"), `${index}`)
						)
					)
				]
			: []
}

const parameterFindings: Walk = (resolution, search, node, pointer) => {
	if (!isOwnObject(node)) {
		return []
	}

	const name = stringMember(node, "name")
	const badName =
		stringMember(node, "in") === "header" && name !== undefined && !isHeaderName(name)
			? [at("PRM-20/invalid-header-name", childPointer(pointer, "name"))]
			: []

	return [...badName, ...media.header(resolution, search, node, pointer)]
}

const parameterListFindings: Walk = (resolution, search, list, pointer) =>
	Arr.flatMap(listOf(list), (parameter, index) =>
		parameterFindings(resolution, search, parameter, childPointer(pointer, `${index}`))
	)

const responseFindings: Walk = (resolution, search, node, pointer) =>
	isOwnObject(node)
		? [
				...inMember(resolution, search, node, "headers", pointer, responseHeaders),
				...inMember(resolution, search, node, "content", pointer, media.content)
			]
		: []

/**
 * The 3.1 and 3.2 schemas refuse a Responses Object of `x-` keys alone; the 3.0 schema counts an
 * `x-` key toward its one required member (D-OC3).
 */
const extensionsOnly = (resolution: Resolution, responses: Json): boolean => {
	const keys = Arr.map(entriesOf(responses), ([code]) => code)

	return (
		resolution.line === "3.0" &&
		Arr.isReadonlyArrayNonEmpty(keys) &&
		Arr.every(keys, (code) => Str.startsWith("x-")(code))
	)
}

const responsesFindings: Walk = (resolution, search, responses, pointer) => [
	...(extensionsOnly(resolution, responses) ? [at("RSS-04/no-response-code", pointer)] : []),
	...Arr.flatMap(entriesOf(responses), ([code, response]) =>
		Str.startsWith("x-")(code)
			? []
			: [
					...(statusKey.test(code)
						? []
						: [at("RSS-10/invalid-status", childPointer(pointer, code))]),
					...responseFindings(resolution, search, response, childPointer(pointer, code))
				]
	)
]

const requestBodyFindings: Walk = (resolution, search, node, pointer) =>
	isOwnObject(node) ? inMember(resolution, search, node, "content", pointer, media.content) : []

/**
 * Path Item, Operation and Callback objects refer to each other through callbacks.
 */
interface Items {
	readonly callback: Walk
	readonly operation: Walk
	readonly pathItem: Walk
}

/**
 * An operation member a path item holds: its pointer and its value.
 */
interface OperationMember {
	readonly node: Json
	readonly pointer: JsonPointer
}

const items: Items = {
	callback: (resolution, search, node, pointer) =>
		isOwnObject(node)
			? Arr.flatMap(Record.toEntries(node), ([key, item]) =>
					Str.startsWith("x-")(key)
						? []
						: items.pathItem(resolution, search, item, childPointer(pointer, key))
				)
			: [],
	operation: (resolution, search, node, pointer) =>
		isObject(node)
			? [
					...inMember(resolution, search, node, "parameters", pointer, parameterListFindings),
					...inMember(resolution, search, node, "requestBody", pointer, requestBodyFindings),
					...inMember(resolution, search, node, "responses", pointer, responsesFindings),
					...Arr.flatMap(entriesAt(node, "callbacks"), ([name, callback]) =>
						items.callback(
							resolution,
							search,
							callback,
							childPointer(childPointer(pointer, "callbacks"), name)
						)
					)
				]
			: [],
	pathItem: (resolution, search, node, pointer) => {
		if (!isOwnObject(node)) {
			return []
		}

		const fixed = Arr.flatMap(methodMembers(resolution.line), (method) =>
			Record.get(node, method).pipe(
				Option.map((operation): OperationMember => ({
					node: operation,
					pointer: childPointer(pointer, method)
				})),
				Option.toArray
			)
		)
		const extra =
			resolution.line === "3.2"
				? Arr.map(
						entriesAt(node, "additionalOperations"),
						([name, operation]): OperationMember => ({
							node: operation,
							pointer: childPointer(childPointer(pointer, "additionalOperations"), name)
						})
					)
				: []

		return [
			...inMember(resolution, search, node, "parameters", pointer, parameterListFindings),
			...Arr.flatMap([...fixed, ...extra], (member) =>
				items.operation(resolution, search, member.node, member.pointer)
			)
		]
	}
}

const componentFindings = (resolution: Resolution, search: Search): readonly Finding[] => {
	const each = (section: string, walk: Walk): readonly Finding[] =>
		Arr.flatMap(componentEntries(resolution, section), ([name, member]) =>
			walk(resolution, search, member, childPointer(formatPointer(["components", section]), name))
		)

	return [
		...each("schemas", schemaFindings),
		...each("responses", responseFindings),
		...each("parameters", parameterFindings),
		...each("requestBodies", requestBodyFindings),
		...each("headers", componentHeaderFindings),
		...each("pathItems", items.pathItem),
		...each("callbacks", items.callback),
		...each("mediaTypes", media.mediaType)
	]
}

const elementFindings = (resolution: Resolution, search: Search): readonly Finding[] => {
	const under = (member: string): readonly Finding[] =>
		Arr.flatMap(entriesAt(resolution.value, member), ([key, item]) =>
			items.pathItem(resolution, search, item, childPointer(childPointer(rootPointer, member), key))
		)

	return [
		...under("paths"),
		...(resolution.line === "3.0" ? [] : under("webhooks")),
		...componentFindings(resolution, search)
	]
}

const serverFindings = (
	resolution: Resolution,
	server: Json,
	pointer: JsonPointer
): readonly Finding[] => {
	if (!isObject(server)) {
		return []
	}

	const url = stringMember(server, "url")
	const names = url === undefined ? [] : expressionsOf(url)
	const repeated = Arr.dedupe(names).length !== names.length
	const defaultSeverity: CheckRule["severity"] = resolution.line === "3.0" ? "notice" : "refusal"
	const variables = Arr.flatMap(
		entriesAt(server, "variables"),
		([name, variable]): readonly Finding[] => {
			const fallback = isObject(variable) ? stringMember(variable, "default") : undefined
			const members = listAt(variable, "enum")

			return fallback !== undefined &&
				Arr.isReadonlyArrayNonEmpty(members) &&
				!Arr.contains(members, fallback)
				? [
						{
							...at(
								"SRV-12/default-not-in-enum",
								childPointer(childPointer(pointer, "variables"), name)
							),
							severity: defaultSeverity
						}
					]
				: []
		}
	)

	return [
		...(url !== undefined && queryOrFragment.test(url)
			? [at("SRV-18/query-or-fragment", childPointer(pointer, "url"))]
			: []),
		...(repeated ? [at("SRV-19/repeated-variable", childPointer(pointer, "url"))] : []),
		...variables
	]
}

/**
 * A `servers` list and the pointer of the object that holds it.
 */
interface ServerList {
	readonly owner: JsonPointer
	readonly servers: readonly Json[]
}

const ownServers = ({ owner, value }: Member): Option.Option<ServerList> =>
	isArray(value) ? Option.some({ owner: formatPointer(owner), servers: value }) : Option.none()

/**
 * Operation servers replace the path item's, which replace the root's (SRV-15).
 */
const serversOf = (resolution: Resolution, operation: ItemOperation): ServerList =>
	Option.flatMap(ownMember(operation.node, operation.tokens, "servers"), ownServers).pipe(
		Option.orElse(() => Option.flatMap(itemMember(operation.item, "servers"), ownServers)),
		Option.getOrElse(() => ({ owner: rootPointer, servers: listAt(resolution.value, "servers") }))
	)

/**
 * One server of an effective list, with its pointer.
 */
interface ServerAt {
	readonly pointer: JsonPointer
	readonly server: Json
}

const effectiveServers = (
	resolution: Resolution,
	operation: ItemOperation
): readonly ServerAt[] => {
	const { owner, servers } = serversOf(resolution, operation)

	return Arr.map(servers, (server, index): ServerAt => ({
		pointer: childPointer(childPointer(owner, "servers"), `${index}`),
		server
	}))
}

/**
 * A 3.2 server name is unique within its list (D-OC3); no schema enforces it.
 */
const duplicateNameFindings = (
	resolution: Resolution,
	servers: readonly ServerAt[]
): readonly Finding[] => {
	if (resolution.line !== "3.2") {
		return []
	}

	const seen = new Set<string>()

	return Arr.flatMap(servers, ({ pointer, server }) => {
		const name = isObject(server) ? stringMember(server, "name") : undefined
		if (name === undefined) {
			return []
		}

		if (seen.has(name)) {
			return [at("SRV-04/duplicate-name", childPointer(pointer, "name"))]
		}

		seen.add(name)

		return []
	})
}

const operationServerFindings = (
	resolution: Resolution,
	operation: ItemOperation
): readonly Finding[] => {
	const servers = effectiveServers(resolution, operation)

	return Arr.map(
		[
			...Arr.flatMap(servers, ({ pointer, server }) => serverFindings(resolution, server, pointer)),
			...duplicateNameFindings(resolution, servers)
		],
		(finding) => withinOperation(finding, operation)
	)
}

const schemeNode = (resolution: Resolution, name: string): Option.Option<JsonObject> =>
	Option.flatMap(securitySchemeKey(resolution, name), (key) =>
		Option.flatMap(nodeOfKey(resolution, key), (node) =>
			Option.map(locate(resolution, key, node), (place) => place.node)
		)
	)

interface Requirement {
	readonly scopes: readonly Finding[]
	readonly unresolved: readonly Finding[]
}

/**
 * SEC-12 holds in 3.0 only: a scheme that takes no scopes must list none.
 */
const scopesFinding = (
	resolution: Resolution,
	scheme: JsonObject,
	scopes: Json,
	pointer: JsonPointer
): readonly Finding[] => {
	const kind = stringMember(scheme, "type")
	const takesScopes = kind === "oauth2" || kind === "openIdConnect"

	return resolution.line === "3.0" && !takesScopes && Arr.isReadonlyArrayNonEmpty(listOf(scopes))
		? [at("SEC-12/non-empty-scopes", pointer)]
		: []
}

const requirementFindings = (
	resolution: Resolution,
	alternative: Json,
	pointer: JsonPointer
): Requirement => {
	const code = resolution.line === "3.2" ? "SEC-10/unresolved-scheme" : "SEC-09/unresolved-scheme"
	const names = Arr.map(entriesOf(alternative), ([name, scopes]): Requirement => {
		const place = childPointer(pointer, name)
		return Option.match(schemeNode(resolution, name), {
			onNone: () => ({ scopes: [], unresolved: [at(code, place)] }),
			onSome: (scheme) => ({
				scopes: scopesFinding(resolution, scheme, scopes, place),
				unresolved: []
			})
		})
	})

	return {
		scopes: Arr.flatMap(names, (entry) => entry.scopes),
		unresolved: Arr.flatMap(names, (entry) => entry.unresolved)
	}
}

/**
 * The findings of one security requirement list. `exhausted`: every alternative names a scheme
 * that does not resolve, so none remains usable.
 */
interface SecurityList {
	readonly exhausted: boolean
	readonly scopes: readonly Finding[]
	readonly unresolved: readonly Finding[]
}

const securityList = (
	resolution: Resolution,
	list: readonly Json[],
	pointer: JsonPointer
): SecurityList => {
	const requirements = Arr.map(list, (alternative, index) =>
		requirementFindings(resolution, alternative, childPointer(pointer, `${index}`))
	)

	return {
		exhausted:
			Arr.isReadonlyArrayNonEmpty(requirements) &&
			Arr.every(requirements, (requirement) => Arr.isReadonlyArrayNonEmpty(requirement.unresolved)),
		scopes: Arr.flatMap(requirements, (requirement) => requirement.scopes),
		unresolved: Arr.flatMap(requirements, (requirement) => requirement.unresolved)
	}
}

const operationScoped = (
	findings: readonly Finding[],
	operation: ItemOperation
): readonly Finding[] =>
	Arr.map(findings, (finding): Finding => ({
		...withinOperation(finding, operation),
		scope: "operation"
	}))

const securityOf = (node: JsonObject): Option.Option<readonly Json[]> =>
	Option.filter(Record.get(node, "security"), isArray)

const ownSecurity = (resolution: Resolution, operation: ItemOperation): readonly Finding[] =>
	Option.match(securityOf(operation.node), {
		onNone: () => [],
		onSome: (list) => {
			const found = securityList(resolution, list, childPointer(operation.pointer, "security"))

			return [
				...(found.exhausted ? operationScoped(found.unresolved, operation) : found.unresolved),
				...found.scopes
			]
		}
	})

/**
 * A root list that leaves an operation no alternative is that operation's refusal.
 */
const rootSecurity = (
	resolution: Resolution,
	operations: readonly ItemOperation[]
): readonly Finding[] =>
	rootMember(resolution, "security").pipe(
		Option.filter(isArray),
		Option.match({
			onNone: () => [],
			onSome: (list) => {
				const found = securityList(resolution, list, formatPointer(["security"]))
				const inheriting = Arr.filter(operations, (operation) =>
					Option.isNone(securityOf(operation.node))
				)
				const unresolved =
					found.exhausted && Arr.isReadonlyArrayNonEmpty(inheriting)
						? Arr.flatMap(inheriting, (operation) => operationScoped(found.unresolved, operation))
						: found.unresolved

				return [...unresolved, ...found.scopes]
			}
		})
	)

const securityFindings = (
	resolution: Resolution,
	operations: readonly ItemOperation[]
): readonly Finding[] => [
	...rootSecurity(resolution, operations),
	...Arr.flatMap(operations, (operation) => ownSecurity(resolution, operation))
]

const operationFindingsOf = (resolution: Resolution): readonly Finding[] => {
	const operations = Arr.flatMap(pathItems(resolution), (item) => operationsOf(resolution, item))

	return [
		...Arr.flatMap(operations, (operation) => operationServerFindings(resolution, operation)),
		...securityFindings(resolution, operations)
	]
}

/**
 * The spec-text checks on values and grammars (design 3.4 rows 10 to 17): server variables, URLs
 * and 3.2 names, security requirement names, media type keys, header-name tokens, discriminators,
 * status keys and patterns, and the 3.0 rows the 3.0 schema leaves open: `items`, `readOnly` and
 * `writeOnly`, a Responses Object of `x-` keys alone and Header `allowEmptyValue` or
 * `allowReserved`. Pure over the resolved document; findings are refusals except the 3.0 server
 * default and the pattern notices.
 */
export const checkGrammar = Effect.fnUntraced(function* checkGrammar(
	resolution: Resolution
): Effect.fn.Return<readonly Diagnostic[]> {
	const search = startSearch()
	const findings = [...elementFindings(resolution, search), ...operationFindingsOf(resolution)]
	const entry = yield* Effect.forEach(findings, (finding) =>
		toDiagnostic(resolution, resolution.document, rules[finding.code], finding)
	)
	const members = yield* Effect.forEach(
		memberDiscriminatorFindings(resolution, search),
		({ document, findings: held }) =>
			Effect.forEach(held, (finding) =>
				toDiagnostic(resolution, document, rules[finding.code], finding)
			)
	)

	return [...entry, ...Arr.flatten(members)]
})
