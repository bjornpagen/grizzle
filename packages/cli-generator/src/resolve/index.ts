import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { regex } from "arkregex"
import {
	Array as Arr,
	Data,
	Effect,
	Graph,
	Option,
	Order,
	Predicate,
	Record,
	Result,
	String as Str
} from "effect"
import type { DocumentUri } from "#model/brands.ts"
import type { Diagnostic } from "#model/diagnostic.ts"
import { makeDiagnostic } from "#model/diagnostic.ts"
import { isObject, isArray, nodeAt, stringMember } from "#model/json-tree.ts"
import type { JsonObject } from "#model/json-tree.ts"
import { methodMembers } from "#model/path-item.ts"
import {
	parseFragmentResult,
	parsePointerResult,
	formatPointer,
	childPointer
} from "#model/pointer.ts"
import { declaredOpenapi, patchVersion, specSectionUrl } from "#model/spec-section.ts"
import type { SpecLine } from "#model/spec-section.ts"
import { resolveUri, retrievalBase, splitFragment, stripFragment } from "#model/uri.ts"
import { documentBase, schemaBase } from "#resolve/base-uri.ts"
import { defsKey, keyOf } from "#resolve/canonical.ts"
import type { CanonicalKey } from "#resolve/canonical.ts"

/**
 * A document of the set other than the entry, under its retrieval URI: an OpenAPI document, whose base URIs follow the
 * line its `openapi` declares (generate.ts memberOf refuses one that names no supported line), or a fragment, with no
 * `openapi` field, read under the entry's line: its root may be the target of a reference, and it has no `$self`.
 */
export type ResolveMember =
	| Readonly<{ document: DocumentUri; kind: "openapi"; line: SpecLine; value: Json }>
	| Readonly<{ document: DocumentUri; kind: "fragment"; value: Json }>

/**
 * The entry document with the `openapi` line it declares, and the other documents of the set
 * (design 3.3); with no members the set is the entry alone.
 */
interface ResolveInput {
	readonly document: DocumentUri
	readonly line: SpecLine
	readonly members: readonly ResolveMember[]
	readonly value: Json
}

/**
 * The object a reference stands for, fixed by the position of its use site.
 */
export type ReferenceKind =
	| "callback"
	| "example"
	| "header"
	| "link"
	| "mediaType"
	| "parameter"
	| "pathItem"
	| "requestBody"
	| "response"
	| "schema"
	| "securityScheme"

/**
 * Use-site documentation overrides (3.1 and 3.2 `summary` and `description`).
 */
interface Docs {
	readonly description?: string
	readonly summary?: string
}

/**
 * A non-schema use site resolved across its chain: `target` is the chain's end and `via` the intermediate Reference
 * Objects in order; `summary` and `description` are the use-site overrides, nearest first.
 */
interface ChainReference extends Docs {
	readonly kind: Exclude<ReferenceKind, "schema">
	readonly site: CanonicalKey
	readonly target: CanonicalKey
	readonly via: readonly CanonicalKey[]
}

/**
 * A schema use site, one hop, never a chain: its target lifted under `defsKey`, or (`documentRoot`) the root of an
 * OpenAPI document, which is no schema (D-AD12), so nothing is lifted and normalization refuses the site (REF-02,
 * SCH-03). A schema site has no use-site overrides.
 */
type SchemaReference = Docs &
	Readonly<{ kind: "schema"; site: CanonicalKey; target: CanonicalKey }> &
	(Readonly<{ defsKey: string; lift: "defs" }> | Readonly<{ lift: "documentRoot" }>)

/** One resolved use site: a non-schema chain, or a schema reference. */
export type ResolvedReference = ChainReference | SchemaReference

/**
 * A resolved use site as the resolver holds it: the reference, its site, and the node its chain ends at, as places of
 * the set, so a later reader of either never looks its document up.
 */
interface Settled {
	readonly reference: ResolvedReference
	readonly site: Place
	readonly target: Located
}

/**
 * One of the entry document's component schemas: its place and its name.
 */
interface ComponentSchema {
	readonly key: CanonicalKey
	readonly name: string
}

/**
 * The resolved document set. Maps are keyed by `keyOf` of a canonical key; `defs` maps each schema
 * target to its `$defs` key. `diagnostics` holds notices and element-scope refusals; a
 * document-scope refusal fails the resolution instead. `value` is the entry document, not a copy;
 * `documents` holds every document of the set, the entry included, by retrieval URI, so a target
 * key's node is `nodeAt(documents.get(key.document), key.pointer)`; `bases` holds each one's base
 * URI, and `resources` every resource URI a document is known by (its retrieval URI and its base)
 * to that document. `allOfReferrers` maps each target to the `allOf` member use sites that
 * reference it, in reference order; `componentSchemas` holds the entry's component schemas by
 * `keyOf` of their place, in document key order.
 */
export interface Resolution {
	readonly allOfReferrers: ReadonlyMap<string, readonly CanonicalKey[]>
	/**
	 * Each Path Item under the entry's `paths` whose reference ends in another document of the set (PTH-10), as the
	 * walk met it there: Path Items are read from the entry document only.
	 */
	readonly pathItemsElsewhere: ReadonlyArray<Readonly<{ site: CanonicalKey; target: CanonicalKey }>>
	readonly bases: ReadonlyMap<DocumentUri, string>
	readonly componentSchemas: ReadonlyMap<string, ComponentSchema>
	readonly defs: ReadonlyMap<string, string>
	readonly diagnostics: readonly Diagnostic[]
	/**
	 * The schemas outside the entry that the walk reached holding a Discriminator Object, in walk order: check reads
	 * them here (DSC-03, DSC-04), the entry's by position.
	 */
	readonly discriminators: ReadonlyArray<CanonicalKey>
	readonly document: DocumentUri
	readonly documents: ReadonlyMap<DocumentUri, Json>
	/**
	 * The documents of the set read as fragments, with no `openapi` field: a fragment's root may be the object a name
	 * stands for, an OpenAPI document's root never is (D-AD12).
	 */
	readonly fragments: ReadonlySet<DocumentUri>
	readonly line: SpecLine
	/**
	 * The entry document's `openapi` text, read once here, where the document is resolved: the text it declares (a
	 * string the line was selected from, validate/dispatch.ts versionOf), or the line's patch release for an entry that
	 * declares none, which only a caller that chose the line itself hands in. Every normalize diagnostic cites it.
	 */
	readonly openapi: string
	readonly operationIds: ReadonlyMap<string, CanonicalKey>
	readonly references: ReadonlyMap<string, ResolvedReference>
	readonly resources: ReadonlyMap<string, DocumentUri>
	readonly value: Json
}

/**
 * The document set cannot be resolved; the model is not built (design 2.4).
 */
class ResolveRefusal extends Data.TaggedError("ResolveRefusal")<{
	readonly diagnostic: Diagnostic
}> {}

/**
 * How a resolve finding is reported: its scope and severity, and the text and spec section it
 * cites.
 */
interface Rule {
	readonly anchor: string
	readonly element: string
	readonly message: string
	readonly scope: "document" | "element"
	readonly severity: "notice" | "refusal"
}

const rules = {
	"DOC-19/two-object-types": {
		anchor: "structural-interoperability",
		element: "Object used as two types",
		message:
			"One object is used as two different Object types; the related pointer names its other use.",
		scope: "document",
		severity: "refusal"
	},
	"DOC-23/non-schema-cycle": {
		anchor: "handling-reference-cycles",
		element: "Reference cycle",
		message: "A chain of non-schema references returns to an object already on the chain.",
		scope: "document",
		severity: "refusal"
	},
	"REF-02/non-schema-target": {
		anchor: "reference-object",
		element: "Reference to the document root",
		message: "The reference target is the document root, which is not an object of this kind.",
		scope: "document",
		severity: "refusal"
	},
	"REF-05/sibling-ignored": {
		anchor: "reference-object",
		element: "Reference Object sibling",
		message: "Members beside $ref in a Reference Object are ignored.",
		scope: "element",
		severity: "notice"
	},
	"REF-06/sibling-ignored": {
		anchor: "reference-object",
		element: "Reference Object sibling",
		message: "Members beside $ref other than summary and description are ignored.",
		scope: "element",
		severity: "notice"
	},
	"REF-07/sibling-ignored": {
		anchor: "reference-object",
		element: "Schema $ref sibling",
		message: "Keywords beside a 3.0 schema $ref are ignored.",
		scope: "element",
		severity: "notice"
	},
	"REF-11/invalid-base": {
		anchor: "relative-references-in-api-description-uris",
		element: "Schema $id",
		message: "The $id does not resolve to a URI.",
		scope: "document",
		severity: "refusal"
	},
	"REF-12/invalid-base": {
		anchor: "establishing-the-base-uri",
		element: "Base URI",
		message: "The $self or $id value does not resolve to a URI.",
		scope: "document",
		severity: "refusal"
	},
	"REF-14/duplicate-anchor": {
		anchor: "parsing-documents",
		element: "Schema $anchor",
		message: "Two schemas declare the same $anchor in one resource.",
		scope: "document",
		severity: "refusal"
	},
	"REF-14/duplicate-id": {
		anchor: "parsing-documents",
		element: "Schema $id",
		message: "Two schemas, or a schema and a document, declare the same URI.",
		scope: "document",
		severity: "refusal"
	},
	"REF-14/pointer-crosses-id": {
		anchor: "parsing-documents",
		element: "Schema $ref",
		message:
			"The JSON Pointer enters a schema with its own $id, which is not interoperable; reference that schema by its $id.",
		scope: "element",
		severity: "notice"
	},
	"REF-15/outside-set": {
		anchor: "reference-object",
		element: "Reference to another document",
		message: "The reference names a document outside the document set; nothing is fetched.",
		scope: "document",
		severity: "refusal"
	},
	"REF-16/outside-set": {
		anchor: "reference-object",
		element: "Reference to a remote URI",
		message: "The reference names a URI outside the document set; nothing is fetched.",
		scope: "document",
		severity: "refusal"
	},
	"REF-18/unresolvable": {
		anchor: "reference-object",
		element: "Reference Object",
		message: "The reference target does not exist in the document set.",
		scope: "document",
		severity: "refusal"
	},
	"SCH-03/non-schema-target": {
		anchor: "json-schema-keywords",
		element: "Schema $ref target",
		message: "The $ref target is the document root, which is not a schema.",
		scope: "document",
		severity: "refusal"
	},
	"SCH-05/dynamic-ref": {
		anchor: "json-schema-keywords",
		element: "Schema $dynamicRef",
		message: "$dynamicRef is not supported.",
		scope: "element",
		severity: "refusal"
	},
	"SEC-10/uri-like-name": {
		anchor: "security-requirements-name",
		element: "Security Scheme component name",
		message: "A Security Scheme component name that parses as a URI is refused.",
		scope: "element",
		severity: "refusal"
	}
} as const satisfies Record.ReadonlyRecord<string, Rule>

type Code = keyof typeof rules

/**
 * 3.2 moved the DOC-19 rule to its own section; every other rule cites one anchor on each line.
 */
const anchorOn = (code: Code, line: SpecLine): string =>
	code === "DOC-19/two-object-types" && line === "3.2"
		? "conflicts-between-field-types-and-reference-contexts"
		: rules[code].anchor

/**
 * The codes whose rule has the fields of `R`.
 */
type CodeOf<R> = { [C in Code]: (typeof rules)[C] extends R ? C : never }[Code]

type NoticeCode = CodeOf<{ readonly severity: "notice" }>

type DocumentCode = CodeOf<{ readonly scope: "document" }>

/** A document of the set as a finding names it: its retrieval URI, the line it is read under and its value. */
interface Holder {
	readonly document: DocumentUri
	readonly line: SpecLine
	readonly value: Json
}

/** Where a finding stands: the document that holds it and its pointer there. */
type At = Readonly<{ member: Holder; pointer: string }>

/** A finding at its place: the document that holds it is part of it, so its diagnostic never looks one up. */
interface Finding {
	readonly at: At
	readonly code: Code
	readonly related?: CanonicalKey
}

interface Failure {
	readonly finding: Finding & { readonly code: DocumentCode }
}

const failure = (code: DocumentCode, at: At): Failure => ({ finding: { at, code } })

/**
 * A failure at `at` that also names the other place it concerns.
 */
const relatedFailure = (code: DocumentCode, at: At, related: CanonicalKey): Failure => ({
	finding: { at, code, related }
})

type Kind = ReferenceKind | "components" | "encoding" | "operation" | "paths" | "responses" | "root"

/**
 * How a field holds its children: one value, an array of values, or a map of named values.
 */
type Arity = "list" | "map" | "one"

type Field = readonly [name: string, kind: Kind, arity: Arity]

const content: readonly Field[] = [["content", "mediaType", "map"]]

const examples: readonly Field[] = [["examples", "example", "map"]]

const encodings: readonly Field[] = [
	["encoding", "encoding", "map"],
	["itemEncoding", "encoding", "one"],
	["prefixEncoding", "encoding", "list"]
]

const schema30: readonly Field[] = [
	["additionalProperties", "schema", "one"],
	["allOf", "schema", "list"],
	["anyOf", "schema", "list"],
	["items", "schema", "one"],
	["not", "schema", "one"],
	["oneOf", "schema", "list"],
	["properties", "schema", "map"]
]

/**
 * JSON Schema 2020-12 applicators that hold subschemas (3.1 and 3.2).
 */
const schema31: readonly Field[] = [
	...schema30,
	["$defs", "schema", "map"],
	["contains", "schema", "one"],
	["contentSchema", "schema", "one"],
	["definitions", "schema", "map"],
	["dependentSchemas", "schema", "map"],
	["else", "schema", "one"],
	["if", "schema", "one"],
	["patternProperties", "schema", "map"],
	["prefixItems", "schema", "list"],
	["propertyNames", "schema", "one"],
	["then", "schema", "one"],
	["unevaluatedItems", "schema", "one"],
	["unevaluatedProperties", "schema", "one"]
]

/**
 * Every non-schema object's fields on a line: a Path Item's operations are the methods its line has
 * (model/path-item.ts methodMembers), so `query` is an operation on 3.2 only.
 */
const objectFields = (
	line: SpecLine
): readonly (readonly [Exclude<Kind, "schema">, readonly Field[]])[] => [
	["callback", []],
	[
		"components",
		[
			["callbacks", "callback", "map"],
			["examples", "example", "map"],
			["headers", "header", "map"],
			["links", "link", "map"],
			["mediaTypes", "mediaType", "map"],
			["parameters", "parameter", "map"],
			["pathItems", "pathItem", "map"],
			["requestBodies", "requestBody", "map"],
			["responses", "response", "map"],
			["schemas", "schema", "map"],
			["securitySchemes", "securityScheme", "map"]
		]
	],
	["encoding", [["headers", "header", "map"], ...encodings]],
	["example", []],
	["header", [["schema", "schema", "one"], ...content, ...examples]],
	["link", []],
	[
		"mediaType",
		[["itemSchema", "schema", "one"], ["schema", "schema", "one"], ...examples, ...encodings]
	],
	[
		"operation",
		[
			["callbacks", "callback", "map"],
			["parameters", "parameter", "list"],
			["requestBody", "requestBody", "one"],
			["responses", "responses", "one"]
		]
	],
	["parameter", [["schema", "schema", "one"], ...content, ...examples]],
	[
		"pathItem",
		[
			["additionalOperations", "operation", "map"],
			["parameters", "parameter", "list"],
			...Arr.map(methodMembers(line), (method): Field => [method, "operation", "one"])
		]
	],
	["paths", []],
	["requestBody", content],
	["response", [["headers", "header", "map"], ["links", "link", "map"], ...content]],
	["responses", []],
	[
		"root",
		[
			["components", "components", "one"],
			["paths", "paths", "one"],
			["webhooks", "pathItem", "map"]
		]
	],
	["securityScheme", []]
]

const table = (fields: readonly Field[]): ReadonlyMap<string, Field> =>
	new Map(Arr.map(fields, (field) => [field[0], field]))

const grammarOf = (line: SpecLine): ReadonlyMap<Kind, ReadonlyMap<string, Field>> =>
	new Map(Arr.map(objectFields(line), ([kind, fields]) => [kind, table(fields)]))

const grammar: Record.ReadonlyRecord<SpecLine, ReadonlyMap<Kind, ReadonlyMap<string, Field>>> = {
	"3.0": grammarOf("3.0"),
	"3.1": grammarOf("3.1"),
	"3.2": grammarOf("3.2")
}

const schemaGrammar: Record.ReadonlyRecord<SpecLine, ReadonlyMap<string, Field>> = {
	"3.0": table(schema30),
	"3.1": table(schema31),
	"3.2": table(schema31)
}

/**
 * Objects whose every non-extension member is one kind of child.
 */
const memberKinds: ReadonlyMap<Kind, Kind> = new Map<Kind, Kind>([
	["callback", "pathItem"],
	["paths", "pathItem"],
	["responses", "response"]
])

const fieldOf = (line: SpecLine, kind: Kind, name: string): Field | undefined =>
	(kind === "schema" ? schemaGrammar[line] : grammar[line].get(kind))?.get(name)

const referenceKinds: ReadonlySet<Kind> = new Set<Kind>([
	"callback",
	"example",
	"header",
	"link",
	"mediaType",
	"parameter",
	"pathItem",
	"requestBody",
	"response",
	"schema",
	"securityScheme"
])

const isReferenceKind = (kind: Kind): kind is ReferenceKind => referenceKinds.has(kind)

/**
 * A reference with a scheme or an authority names a remote URI (REF-16), else a relative file (REF-15).
 */
const remoteUri = regex("^(?:[A-Za-z][A-Za-z0-9+.-]*:|//)", "u")

const uriSyntax = regex("[:/?#]", "u")

const tokensOf = (pointer: string): readonly string[] | undefined =>
	Result.getOrUndefined(parsePointerResult(pointer))

const fragmentPointer = (fragment: string): string | undefined => {
	const tokens = Result.getOrUndefined(parseFragmentResult(`#${fragment}`))

	return tokens === undefined ? undefined : formatPointer(tokens)
}

/**
 * The array branch keeps the index read: `Arr.get` floors its index (`Math.floor`, Array.ts:1921),
 * so a token "1.5" from a `$ref` pointer would reach element 1 instead of no member.
 */
const memberOf = (node: Json, token: string): Option.Option<Json> => {
	if (isArray(node)) {
		return Option.fromUndefinedOr(node[Number(token)])
	}

	return isObject(node) ? Record.get(node, token) : Option.none()
}

/**
 * Where a pointer token leads in the grammar: a node of a kind, a map or list field's container whose members are of a
 * kind, or out of the grammar (an extension, or a member no field names).
 */
type Step =
	| Readonly<{ at: "node"; kind: Kind }>
	| Readonly<{ at: "container"; kind: Kind }>
	| Readonly<{ at: "outside" }>

/**
 * The structural kind one pointer token leads to; a map or list field leads to a container first.
 */
const stepInto = (line: SpecLine, kind: Kind, token: string): Step => {
	const members = memberKinds.get(kind)
	if (members !== undefined && !Str.startsWith("x-")(token)) {
		return { at: "node", kind: members }
	}

	const field = fieldOf(line, kind, token)
	if (field === undefined) {
		return { at: "outside" }
	}

	return { at: field[2] === "one" ? "node" : "container", kind: field[1] }
}

/** The step one more token takes from `step`: into a node's field, a container's member, or nowhere past the grammar. */
const nextStep = (line: SpecLine, step: Step, token: string): Step => {
	switch (step.at) {
		case "node":
			return stepInto(line, step.kind, token)
		case "container":
			return { at: "node", kind: step.kind }
		case "outside":
			return step
	}
}

const docsFrom = (summary: string | undefined, description: string | undefined): Docs => {
	if (summary === undefined) {
		return description === undefined ? {} : { description }
	}

	return description === undefined ? { summary } : { description, summary }
}

const docsOf = (node: Json): Docs =>
	docsFrom(stringMember(node, "summary"), stringMember(node, "description"))

/**
 * Keeps the nearer override of each docs field.
 */
const nearest = (near: Docs, far: Docs): Docs =>
	docsFrom(near.summary ?? far.summary, near.description ?? far.description)

interface Edge {
	readonly site: Place
	readonly target: CanonicalKey
	readonly to: string
}

const rootKey = (document: DocumentUri): string => keyOf({ document, pointer: "" })

/**
 * The pointer of the node that holds the node at `pointer`; the root holds itself.
 */
const parentPointer = (pointer: string): string =>
	Str.slice(
		0,
		Option.getOrElse(Str.lastIndexOf("/")(pointer), () => 0)
	)(pointer)

/**
 * The nearest target in the same document that physically contains `key`, else that document's root.
 */
const ownerOf = (key: CanonicalKey, targets: ReadonlySet<string>): string => {
	let prefix = key.pointer
	while (prefix !== "") {
		prefix = parentPointer(prefix)
		const owner = keyOf({ document: key.document, pointer: prefix })
		if (targets.has(owner)) {
			return owner
		}
	}

	return rootKey(key.document)
}

/**
 * One document of the set as the resolver walks it. `openapi` is true when the root is an OpenAPI
 * Object; a member without `openapi` is a fragment, whose root a reference may target as any kind.
 */
interface Member extends Holder {
	readonly base: string
	readonly openapi: boolean
}

/**
 * A node of the set: the member that holds it and its pointer there.
 */
interface Place {
	readonly member: Member
	readonly pointer: string
}

/**
 * `via` is the place that reached the node: the reference site, or for a node reached by its position, its own place.
 */
/**
 * Where the grammar puts a node, as far as a later reader asks: a Path Item that is a member of `paths`, a schema
 * that is a member of an `allOf`, or anywhere else.
 */
type Position = "allOfMember" | "other" | "pathsMember"

interface Visit extends Place {
	readonly base: string
	readonly kind: Kind
	readonly node: Json
	readonly position: Position
	readonly via: Place
}

interface SiteFields extends Place {
	readonly base: string
	readonly node: JsonObject
	readonly position: Position
	readonly ref: string
}

/** A reference site: a schema's, resolved in one hop, or a non-schema chain's. */
type Site =
	| (SiteFields & Readonly<{ kind: "schema" }>)
	| (SiteFields & Readonly<{ kind: ChainReference["kind"] }>)

/** A site whose reference is a non-schema chain. */
type ChainSite = Extract<Site, Readonly<{ kind: ChainReference["kind"] }>>

interface Located extends Place {
	readonly node: Json
}

const visitKey = (item: Visit): string =>
	`${item.member.document}\u0000${item.kind}\u0000${item.pointer}`

/**
 * A Reference Object's siblings are fields only for a Path Item and a 3.1 or 3.2 schema.
 */
const siblingsAreFields = (line: SpecLine, kind: ReferenceKind): boolean =>
	kind === "pathItem" || (kind === "schema" && line !== "3.0")

/**
 * Pushes `items` so that they pop in their given order.
 */
const pushInOrder = (stack: Visit[], items: readonly Visit[]): void => {
	for (let index = items.length - 1; index >= 0; index -= 1) {
		const item = items[index]
		if (item !== undefined) {
			stack.push(item)
		}
	}
}

const keyAt = (place: Place): CanonicalKey => ({
	document: place.member.document,
	pointer: place.pointer
})

const samePlace = (left: Place, right: Place): boolean =>
	left.member === right.member && left.pointer === right.pointer

/**
 * Why a reference names no node: its resource is outside the set, nothing in it answers, or its target is a place whose
 * value is no object a reference stands for (nor, for a schema after 3.0, a boolean).
 */
type Missing =
	| Readonly<{ missing: "outside" }>
	| Readonly<{ missing: "unresolvable" }>
	| Readonly<{ missing: "unfit"; target: CanonicalKey }>

/** A schema site waiting on a resource, in the order it was found, and why it is unresolved so far. */
interface Waiting {
	readonly missing: Missing
	readonly order: number
	readonly site: Site
}

const byOrder = Order.mapInput(Order.Number, (entry: Waiting) => entry.order)

/**
 * A lookup's answer: the node found, or found by a pointer fragment that crosses `crosses`, the innermost schema with
 * its own $id it enters (REF-14); or why none was, for good, or waiting `on` the resource whose later $id or $anchor
 * could still answer it.
 */
type Lookup =
	| Readonly<{ found: Located; kind: "found" }>
	| Readonly<{ crosses: CanonicalKey; found: Located; kind: "crossed" }>
	| Readonly<{ kind: "missing"; missing: Missing }>
	| Readonly<{ kind: "waiting"; missing: Missing; on: string }>

/** What one reference site came to: settled, refused, or waiting on a resource with why it is unresolved so far. */
type SiteOutcome =
	| Readonly<{ kind: "settled" }>
	| Readonly<{ failure: Failure; kind: "failed" }>
	| Readonly<{ kind: "waiting"; missing: Missing; on: string }>

const settled: SiteOutcome = { kind: "settled" }

const refusedSite = (refusal: Failure): SiteOutcome => ({ failure: refusal, kind: "failed" })

const lookupFailure = (site: Site, outcome: Missing): Failure => {
	if (outcome.missing === "outside") {
		return failure(remoteUri.test(site.ref) ? "REF-16/outside-set" : "REF-15/outside-set", site)
	}

	return outcome.missing === "unresolvable"
		? failure("REF-18/unresolvable", site)
		: relatedFailure("REF-18/unresolvable", site, outcome.target)
}

/**
 * The root of an OpenAPI document is no object a reference may stand for (D-AD12).
 */
const isDocumentRoot = (found: Place): boolean => found.pointer === "" && found.member.openapi

const rootCode = (line: SpecLine): "REF-02/non-schema-target" | "SCH-03/non-schema-target" =>
	line === "3.0" ? "REF-02/non-schema-target" : "SCH-03/non-schema-target"

/**
 * The base URI a schema target inherits from the schemas around it, found by walking down from
 * its document's root. A fragment document's root is taken as a schema.
 */
const enclosingBase = (found: Place): string => {
	const { line } = found.member
	let node: Option.Option<Json> = Option.some(found.member.value)
	let state: Step = { at: "node", kind: found.member.openapi ? "root" : "schema" }
	let { base } = found.member
	for (const token of tokensOf(found.pointer) ?? []) {
		if (Option.isNone(node)) {
			break
		}

		if (state.at === "node" && state.kind === "schema") {
			const enclosing = base
			base = Option.getOrElse(schemaBase(line, enclosing, node.value), () => enclosing)
		}

		state = nextStep(line, state, token)
		node = memberOf(node.value, token)
	}

	return base
}

/**
 * The structural children of a node, in document order.
 */
const childrenOf = (place: Place, kind: Kind, node: JsonObject, base: string): Visit[] => {
	const { member, pointer } = place
	const members = memberKinds.get(kind)
	const childBase = kind === "schema" ? base : member.base
	const queued: Visit[] = []
	const enqueue = (childKind: Kind, value: Json, at: string, position: Position): void => {
		queued.push({
			base: childBase,
			kind: childKind,
			member,
			node: value,
			pointer: at,
			position,
			via: { member, pointer: at }
		})
	}

	for (const [name, value] of Record.toEntries(node)) {
		const at = childPointer(pointer, name)
		const field = fieldOf(member.line, kind, name)
		if (members !== undefined && !Str.startsWith("x-")(name)) {
			enqueue(members, value, at, kind === "paths" ? "pathsMember" : "other")
		} else if (field?.[2] === "one") {
			enqueue(field[1], value, at, "other")
		} else if (field?.[2] === "list" && isArray(value)) {
			const position = kind === "schema" && name === "allOf" ? "allOfMember" : "other"
			for (const [index, item] of value.entries()) {
				enqueue(field[1], item, childPointer(at, `${index}`), position)
			}
		} else if (field?.[2] === "map" && isObject(value)) {
			for (const [entry, item] of Record.toEntries(value)) {
				enqueue(field[1], item, childPointer(at, entry), "other")
			}
		}
	}

	return queued
}

/**
 * The resolver's working state for one run over the whole document set.
 */
class Resolver {
	/**
	 * Resources that gained an $id or $anchor since the last round.
	 */
	readonly added = new Set<string>()
	readonly all: readonly Member[]
	/** Each schema reference at an `allOf` member, by its site and target, in the order resolved. */
	readonly allOf: { readonly site: CanonicalKey; readonly target: CanonicalKey }[] = []
	/** Each Path Item of the entry's `paths` whose chain ends in another document, in the order resolved. */
	readonly elsewhere: { readonly site: CanonicalKey; readonly target: CanonicalKey }[] = []
	readonly anchors = new Map<string, Place>()
	readonly defs = new Map<string, string>()
	readonly discriminators: CanonicalKey[] = []
	/**
	 * Every resource URI a member is known by (its retrieval URI and its base) to that member.
	 */
	readonly documents = new Map<string, Member>()
	readonly entry: Member
	readonly findings: Finding[] = []
	readonly ids = new Map<string, Place>()
	/**
	 * Every node the index has read, so a node reached twice while indexing is read once.
	 */
	readonly indexed = new Set<string>()
	readonly operationIds = new Map<string, CanonicalKey>()
	/** Every resolved use site by `keyOf` of its place: the reference, and its site and target as places of the set. */
	readonly references = new Map<string, Settled>()
	/**
	 * Every schema that declares its own $id, by `keyOf` of its place.
	 */
	readonly resources = new Set<string>()
	readonly stack: Visit[] = []
	/**
	 * The first Object type each node is walked as, and the site that reached it (DOC-19).
	 */
	readonly typed = new Map<string, { readonly by: Place; readonly kind: Kind }>()
	readonly visited = new Set<string>()

	constructor(entry: Member, others: readonly Member[]) {
		this.entry = entry
		this.all = [entry, ...others]
	}

	/**
	 * Walks every queued node, collecting reference sites in walk order.
	 */
	drain(sites: Site[]): Failure | undefined {
		let next = this.stack.pop()
		while (next !== undefined) {
			const failed = this.visit(next, sites)
			if (failed !== undefined) {
				return failed
			}

			next = this.stack.pop()
		}

		return undefined
	}

	visit(item: Visit, sites: Site[]): Failure | undefined {
		const { member, node, pointer } = item
		const seen = visitKey(item)
		if (this.visited.has(seen) || !isObject(node)) {
			return undefined
		}

		this.visited.add(seen)

		const place: Place = { member, pointer }
		const conflict = this.typeOnce(item)
		if (conflict !== undefined) {
			return conflict
		}

		let { base } = item
		if (item.kind === "schema") {
			const own = Option.getOrUndefined(schemaBase(member.line, base, node))
			if (own === undefined) {
				return failure(member.line === "3.2" ? "REF-12/invalid-base" : "REF-11/invalid-base", place)
			}

			/**
			 * A node reached only by a reference into a non-schema position is indexed here.
			 */
			const indexed = this.declare(place, node, own, base)
			if (indexed !== undefined) {
				return indexed
			}

			if (member.line !== "3.0" && stringMember(node, "$dynamicRef") !== undefined) {
				this.findings.push({ at: place, code: "SCH-05/dynamic-ref" })
			}

			base = own
		}

		const ref = stringMember(node, "$ref")
		if (ref !== undefined && isReferenceKind(item.kind)) {
			sites.push({ base, kind: item.kind, member, node, pointer, position: item.position, ref })
			if (!this.walksSiblings(place, item.kind, node)) {
				return undefined
			}
		}

		this.record(place, item.kind, node)
		if (item.kind === "schema") {
			this.discriminated(place, node)
		}

		this.push(place, item.kind, node, base)

		return undefined
	}

	/**
	 * Indexes a schema's $id and $anchor; indexing one place twice is a no-op.
	 */
	declare(place: Place, node: JsonObject, own: string, enclosing: string): Failure | undefined {
		if (place.member.line === "3.0") {
			return undefined
		}

		if (own !== enclosing && stringMember(node, "$id") !== undefined) {
			const known = this.ids.get(own)
			if (this.documents.has(own) || (known !== undefined && !samePlace(known, place))) {
				return failure("REF-14/duplicate-id", place)
			}

			this.ids.set(own, place)
			this.resources.add(keyOf(keyAt(place)))
			this.added.add(own)
		}

		const anchor = stringMember(node, "$anchor")
		if (anchor !== undefined) {
			const name = `${own}#${anchor}`
			const known = this.anchors.get(name)
			if (known !== undefined && !samePlace(known, place)) {
				return failure("REF-14/duplicate-anchor", place)
			}

			this.anchors.set(name, place)
			this.added.add(own)
		}

		return undefined
	}

	/**
	 * Indexes every $id and $anchor at a schema position of every member before any reference is
	 * judged (design 3.3: resolution happens only after every supplied document is parsed). Each
	 * node is read once, however many positions reach it.
	 */
	index(): Failure | undefined {
		for (const member of this.all) {
			const stack: Visit[] = [
				{
					base: member.base,
					kind: member.openapi ? "root" : "schema",
					member,
					node: member.value,
					pointer: "",
					position: "other",
					via: { member, pointer: "" }
				}
			]
			let item = stack.pop()
			while (item !== undefined) {
				const failed = this.indexNode(item, stack)
				if (failed !== undefined) {
					return failed
				}

				item = stack.pop()
			}
		}

		this.added.clear()

		return undefined
	}

	/**
	 * Indexes one node and queues its structural children; Reference Object siblings that are not
	 * fields are skipped, as the walk skips them.
	 */
	indexNode(item: Visit, stack: Visit[]): Failure | undefined {
		const { kind, member, node } = item
		const seen = visitKey(item)
		if (!isObject(node) || this.indexed.has(seen)) {
			return undefined
		}

		this.indexed.add(seen)

		const place: Place = { member, pointer: item.pointer }
		let { base } = item
		if (kind === "schema") {
			const own = Option.getOrUndefined(schemaBase(member.line, base, node))
			if (own === undefined) {
				return failure(member.line === "3.2" ? "REF-12/invalid-base" : "REF-11/invalid-base", place)
			}

			const declared = this.declare(place, node, own, base)
			if (declared !== undefined) {
				return declared
			}

			base = own
		}

		const ref = stringMember(node, "$ref")
		if (ref !== undefined && isReferenceKind(kind) && !siblingsAreFields(member.line, kind)) {
			return undefined
		}

		pushInOrder(stack, childrenOf(place, kind, node, base))

		return undefined
	}

	/**
	 * Refuses a node walked as a second Object type (DOC-19), naming the site of each use.
	 */
	typeOnce(item: Visit): Failure | undefined {
		const at = keyOf(keyAt(item))
		const known = this.typed.get(at)
		if (known === undefined) {
			this.typed.set(at, { by: item.via, kind: item.kind })

			return undefined
		}

		return known.kind === item.kind
			? undefined
			: relatedFailure("DOC-19/two-object-types", item.via, keyAt(known.by))
	}

	/**
	 * Records the sibling notice; true when the siblings are fields to walk.
	 */
	walksSiblings(place: Place, kind: ReferenceKind, node: JsonObject): boolean {
		const { line } = place.member
		if (siblingsAreFields(line, kind)) {
			return true
		}

		const allowed = line === "3.0" ? ["$ref"] : ["$ref", "description", "summary"]
		if (Arr.some(Record.keys(node), (member) => !Arr.contains(allowed, member))) {
			let code: NoticeCode = "REF-06/sibling-ignored"
			if (line === "3.0") {
				code = kind === "schema" ? "REF-07/sibling-ignored" : "REF-05/sibling-ignored"
			}

			this.findings.push({ at: place, code })
		}

		return false
	}

	/**
	 * Implicit connections resolve from the entry document only (design 3.3), so only it is recorded.
	 */
	record(place: Place, kind: Kind, node: JsonObject): void {
		if (place.member !== this.entry) {
			return
		}

		const operationId = kind === "operation" ? stringMember(node, "operationId") : undefined
		if (operationId !== undefined && !this.operationIds.has(operationId)) {
			this.operationIds.set(operationId, keyAt(place))
		}

		const schemes = kind === "components" ? memberOf(node, "securitySchemes") : Option.none()
		if (this.entry.line !== "3.2" || Option.isNone(schemes) || !isObject(schemes.value)) {
			return
		}

		for (const name of Record.keys(schemes.value)) {
			if (uriSyntax.test(name)) {
				this.findings.push({
					at: {
						member: this.entry,
						pointer: childPointer(childPointer(place.pointer, "securitySchemes"), name)
					},
					code: "SEC-10/uri-like-name"
				})
			}
		}
	}

	/**
	 * Queues the structural children so that they pop in document order.
	 */
	push(place: Place, kind: Kind, node: JsonObject, base: string): void {
		pushInOrder(this.stack, childrenOf(place, kind, node, base))
	}

	/**
	 * Reads the Discriminator Object of the schema at `place`, if it has one: outside the entry it is
	 * recorded for check, which reads the entry's by position, and its mapping targets are queued.
	 */
	discriminated(place: Place, node: JsonObject): void {
		const discriminator = memberOf(node, "discriminator")
		if (Option.isNone(discriminator) || !isObject(discriminator.value)) {
			return
		}

		if (place.member !== this.entry) {
			this.discriminators.push(keyAt(place))
		}

		this.pushMappingTargets(place, discriminator.value)
	}

	/**
	 * Queues as a schema the node each mapping value of the Discriminator Object of the schema at
	 * `place` names, and on 3.2 its `defaultMapping`'s, so a target no `$ref` reaches, an alias in
	 * another document of the set, has its own `$ref` resolved and recorded for the hint to follow.
	 * Queued before the schema's children, the targets pop after them.
	 */
	pushMappingTargets(place: Place, discriminator: JsonObject): void {
		const { member } = place
		const at = childPointer(place.pointer, "discriminator")
		const mapping = memberOf(discriminator, "mapping").pipe(
			Option.filter(isObject),
			Option.getOrElse((): JsonObject => ({}))
		)
		const fallback =
			member.line === "3.2" ? stringMember(discriminator, "defaultMapping") : undefined
		const values = [
			...Arr.flatMap(Record.toEntries(mapping), ([label, value]) =>
				Predicate.isString(value)
					? [[childPointer(childPointer(at, "mapping"), label), value] as const]
					: []
			),
			...(fallback === undefined ? [] : [[childPointer(at, "defaultMapping"), fallback] as const])
		]
		pushInOrder(
			this.stack,
			Arr.flatMap(values, ([pointer, value]) =>
				this.mappingNode(member, value).pipe(
					Option.map((found): Visit => ({
						base: enclosingBase(found),
						kind: "schema",
						member: found.member,
						node: found.node,
						pointer: found.pointer,
						position: "other",
						via: { member, pointer }
					})),
					Option.toArray
				)
			)
		)
	}

	/**
	 * The node a mapping value of a discriminator in `member` names as `mappingTarget` reads it, when
	 * it is no entry component schema, which the entry's walk reaches by position (design 3.3): a URI
	 * reference resolved against the member's base to an object of the set, an OpenAPI document's
	 * root excepted (D-AD12).
	 */
	mappingNode(member: Member, value: string): Option.Option<Located> {
		if (Option.isSome(nodeAt(this.entry.value, formatPointer(["components", "schemas", value])))) {
			return Option.none()
		}

		const outcome = this.lookup(value, member.base, false, member.line)

		return (outcome.kind === "found" || outcome.kind === "crossed") &&
			!isDocumentRoot(outcome.found)
			? Option.some(outcome.found)
			: Option.none()
	}

	/**
	 * The node a resource URI names: a document of the set, or for a schema an $id.
	 */
	resourceRoot(resource: string, isSchema: boolean): Place | undefined {
		const member = this.documents.get(resource)
		if (member !== undefined) {
			return { member, pointer: "" }
		}

		return isSchema ? this.ids.get(resource) : undefined
	}

	/**
	 * Finds the node a reference names inside the document set, without fetching anything. `line` is
	 * the line of the document that holds the reference.
	 */
	lookup(ref: string, base: string, isSchema: boolean, line: SpecLine): Lookup {
		const [uriPart, fragmentPart] = splitFragment(ref)
		const fragment = Option.getOrElse(fragmentPart, () => "")
		const resolved = uriPart === "" ? Option.some(base) : resolveUri(uriPart, base)
		const resource = resolved.pipe(Option.map(stripFragment), Option.getOrUndefined)
		const root = resource === undefined ? undefined : this.resourceRoot(resource, isSchema)
		if (resource === undefined) {
			return { kind: "missing", missing: { missing: "outside" } }
		}

		if (root === undefined) {
			return isSchema
				? { kind: "waiting", missing: { missing: "outside" }, on: resource }
				: { kind: "missing", missing: { missing: "outside" } }
		}

		const target = this.fragmentTarget(resource, root, fragment, isSchema, line)
		const byAnchor = isSchema && line !== "3.0" && fragment !== "" && !Str.startsWith("/")(fragment)
		if (target === undefined) {
			return byAnchor
				? { kind: "waiting", missing: { missing: "unresolvable" }, on: resource }
				: { kind: "missing", missing: { missing: "unresolvable" } }
		}

		const booleanSchemas = isSchema && target.member.line !== "3.0"

		return nodeAt(target.member.value, target.pointer).pipe(
			Option.filter((node) => isObject(node) || (booleanSchemas && Predicate.isBoolean(node))),
			Option.match({
				onNone: (): Lookup => ({
					kind: "missing",
					missing: { missing: "unfit", target: keyAt(target) }
				}),
				onSome: (node) =>
					this.foundAt(root, target, node, isSchema && Str.startsWith("/")(fragment))
			})
		)
	}

	/**
	 * An empty fragment names the resource, a pointer a node in it, a plain name a schema $anchor.
	 */
	fragmentTarget(
		resource: string,
		root: Place,
		fragment: string,
		isSchema: boolean,
		line: SpecLine
	): Place | undefined {
		if (fragment === "") {
			return root
		}

		if (Str.startsWith("/")(fragment)) {
			const pointer = fragmentPointer(fragment)

			return pointer === undefined
				? undefined
				: { member: root.member, pointer: `${root.pointer}${pointer}` }
		}

		return isSchema && line !== "3.0" ? this.anchors.get(`${resource}#${fragment}`) : undefined
	}

	/**
	 * The node a lookup found, with the $id its pointer fragment crosses to reach it, if any.
	 */
	foundAt(root: Place, target: Place, node: Json, byPointer: boolean): Lookup {
		const found = { member: target.member, node, pointer: target.pointer }
		const crosses = byPointer ? this.crossedId(root, target) : undefined

		return crosses === undefined ? { found, kind: "found" } : { crosses, found, kind: "crossed" }
	}

	/**
	 * The innermost schema with its own $id strictly between a pointer's resource and its target.
	 */
	crossedId(root: Place, target: Place): CanonicalKey | undefined {
		let { pointer } = target
		while (pointer.length > root.pointer.length) {
			pointer = parentPointer(pointer)
			const key = { document: target.member.document, pointer }
			if (pointer.length > root.pointer.length && this.resources.has(keyOf(key))) {
				return key
			}
		}

		return undefined
	}

	/**
	 * Resolves one schema reference, or names the resource it waits on. A waiting site is tried again
	 * only when its resource gains an $id or $anchor, which the index and the walk each declare at most once a
	 * place, so the tries are finite. A reference to an OpenAPI document's root is no schema
	 * (D-AD12): the use site keeps a reference with no `$defs` key, nothing is lifted and the root is
	 * not walked as a schema; schema normalization refuses the site.
	 */
	schemaSite(site: Site): SiteOutcome {
		const outcome = this.lookup(site.ref, site.base, true, site.member.line)
		if (outcome.kind === "missing") {
			return refusedSite(lookupFailure(site, outcome.missing))
		}

		if (outcome.kind === "waiting") {
			return { kind: "waiting", missing: outcome.missing, on: outcome.on }
		}

		const { found } = outcome
		const siteKey = keyAt(site)
		const target = keyAt(found)
		if (outcome.kind === "crossed") {
			this.findings.push({ at: site, code: "REF-14/pointer-crosses-id", related: outcome.crosses })
		}

		if (site.position === "allOfMember") {
			this.allOf.push({ site: siteKey, target })
		}

		if (isDocumentRoot(found)) {
			this.references.set(keyOf(siteKey), {
				reference: { kind: "schema", lift: "documentRoot", site: siteKey, target },
				site,
				target: found
			})

			return settled
		}

		const key = defsKey(this.entry.document, target)
		this.defs.set(keyOf(target), key)
		this.references.set(keyOf(siteKey), {
			reference: { defsKey: key, kind: "schema", lift: "defs", site: siteKey, target },
			site,
			target: found
		})
		this.stack.push({
			base: enclosingBase(found),
			kind: "schema",
			member: found.member,
			node: found.node,
			pointer: found.pointer,
			position: "other",
			via: site
		})

		return settled
	}

	/**
	 * Follows a non-schema chain to its end, across documents. Each hop resolves against the base of
	 * the document that holds its Reference Object. The chain ends because every hop it follows is
	 * new to it: a hop already on the chain closes a cycle, refused as DOC-23, and a document set
	 * holds finitely many nodes.
	 */
	chainSite(site: ChainSite): SiteOutcome {
		const siteKey = keyAt(site)
		const onChain = new Set([keyOf(siteKey)])
		const via: CanonicalKey[] = []
		const overrides = site.member.line !== "3.0" && site.kind !== "pathItem"
		let docs = overrides ? docsOf(site.node) : {}
		let { member, ref } = site
		for (;;) {
			const outcome = this.lookup(ref, member.base, false, member.line)
			if (outcome.kind === "missing" || outcome.kind === "waiting") {
				return refusedSite(lookupFailure({ ...site, ref }, outcome.missing))
			}

			const { found } = outcome
			if (isDocumentRoot(found)) {
				return refusedSite(failure(rootCode(site.member.line), site))
			}

			const hop = keyAt(found)
			if (onChain.has(keyOf(hop))) {
				return refusedSite(relatedFailure("DOC-23/non-schema-cycle", site, hop))
			}

			if (overrides) {
				docs = nearest(docs, docsOf(found.node))
			}

			const known = this.references.get(keyOf(hop))
			const next = stringMember(found.node, "$ref")
			if (
				known !== undefined &&
				known.reference.kind !== "schema" &&
				known.reference.kind === site.kind
			) {
				this.settle(
					site,
					known.target,
					[...via, hop, ...known.reference.via],
					nearest(docs, known.reference)
				)

				return settled
			}

			if (next === undefined) {
				this.settle(site, found, via, docs)

				return settled
			}

			onChain.add(keyOf(hop))
			via.push(hop)
			ref = next
			;({ member } = found)
		}
	}

	settle(site: ChainSite, target: Located, via: readonly CanonicalKey[], docs: Docs): void {
		const siteKey = keyAt(site)
		this.references.set(keyOf(siteKey), {
			reference: { ...docs, kind: site.kind, site: siteKey, target: keyAt(target), via },
			site,
			target
		})
		if (
			site.position === "pathsMember" &&
			site.member === this.entry &&
			target.member !== this.entry
		) {
			this.elsewhere.push({ site: siteKey, target: keyAt(target) })
		}
		this.stack.push({
			base: target.member.base,
			kind: site.kind,
			member: target.member,
			node: target.node,
			pointer: target.pointer,
			position: "other",
			via: site
		})
	}

	/**
	 * Refuses a cycle that passes through the content of a non-schema target (design 3.3).
	 */
	containment(): Failure | undefined {
		const references = Arr.filter(
			Arr.fromIterable(this.references.values()),
			(entry) => entry.reference.kind !== "schema"
		)
		const targets = new Map(
			Arr.map(references, (entry): [string, Place] => [keyOf(entry.reference.target), entry.target])
		)
		const names = new Set(targets.keys())
		const referenceEdges = Arr.map(references, (entry) => ({
			edge: { site: entry.site, target: entry.reference.target, to: keyOf(entry.reference.target) },
			owner: ownerOf(entry.reference.site, names)
		}))
		/**
		 * A target also reaches every target nested inside it, so a cycle through nested content shows.
		 */
		const nestedEdges = Arr.flatMap(Arr.fromIterable(targets), ([name, target]) => {
			const key = keyAt(target)
			const owner = ownerOf(key, names)

			return key.pointer !== "" && owner !== rootKey(key.document)
				? [{ edge: { site: target, target: key, to: name }, owner }]
				: []
		})
		/**
		 * Owner keys hold `#`, never an integer-like key, so the record keeps insertion order.
		 */
		const grouped = Arr.groupBy([...referenceEdges, ...nestedEdges], ({ owner }) => owner)

		const graph = Graph.directed<string, Edge>((mutable) => {
			const nodes = new Map<string, Graph.NodeIndex>()
			const node = (name: string): Graph.NodeIndex => {
				const known = nodes.get(name)
				if (known !== undefined) {
					return known
				}

				const index = Graph.addNode(mutable, name)
				nodes.set(name, index)

				return index
			}

			for (const start of [rootKey(this.entry.document), ...names]) {
				node(start)
			}

			for (const [owner, list] of Record.toEntries(grouped)) {
				for (const { edge } of list) {
					Graph.addEdge(mutable, node(owner), node(edge.to), edge)
				}
			}
		})

		const closing = Graph.findCycle(graph).pipe(
			Option.flatMap((cycle) => Option.fromNullishOr(cycle.edges.at(-1))),
			Option.flatMap((index) => Graph.getEdge(graph, index)),
			Option.map((edge) => edge.data)
		)

		return Option.isSome(closing)
			? relatedFailure("DOC-23/non-schema-cycle", closing.value.site, closing.value.target)
			: undefined
	}

	/**
	 * Makes a member reachable by its retrieval URI and its base; two members may not share one.
	 */
	register(member: Member): Failure | undefined {
		const retrieval = retrievalBase(member.document)
		for (const resource of [retrieval, member.base]) {
			const known = this.documents.get(resource)
			if (known !== undefined && known !== member) {
				return failure("REF-14/duplicate-id", {
					member,
					pointer: resource === retrieval ? "" : "/$self"
				})
			}

			this.documents.set(resource, member)
		}

		return undefined
	}

	/**
	 * Indexes every member, then walks to a fixed point from the entry root: members are walked
	 * where references reach them. A schema reference may still wait for an $id or $anchor that only
	 * a walked reference reveals (a schema under an extension, say); a waiting site is retried only
	 * when its resource gains one, and only while the walk progresses. Once nothing new is left to
	 * walk, every waiting reference is final.
	 */
	run(): Failure | undefined {
		for (const member of this.all) {
			const failed = this.register(member)
			if (failed !== undefined) {
				return failed
			}
		}

		const indexed = this.index()
		if (indexed !== undefined) {
			return indexed
		}

		this.stack.push({
			base: this.entry.base,
			kind: "root",
			member: this.entry,
			node: this.entry.value,
			pointer: "",
			position: "other",
			via: { member: this.entry, pointer: "" }
		})

		/**
		 * Not `Arr.groupBy`: the keys come from side-effecting site outcomes evaluated in order with an
		 * early return, and the map persists across iterations, pruned by `waiting.delete`. groupBy
		 * takes a finished iterable, so it would run outcomes the failure path skips today.
		 */
		const waiting = new Map<string, Waiting[]>()
		let order = 0
		for (;;) {
			const found: Site[] = []
			const walked = this.drain(found)
			if (walked !== undefined) {
				return walked
			}

			const retried = Arr.flatMap(
				Arr.fromIterable(this.added),
				(resource) => waiting.get(resource) ?? []
			)
			for (const resource of this.added) {
				waiting.delete(resource)
			}

			this.added.clear()

			const offset = order
			order += found.length
			const pending = [
				...Arr.sort(retried, byOrder),
				...Arr.map(found, (site, index) => ({ order: offset + index, site }))
			]
			for (const entry of pending) {
				const { site } = entry
				const outcome = site.kind === "schema" ? this.schemaSite(site) : this.chainSite(site)
				switch (outcome.kind) {
					case "settled":
						break
					case "failed":
						return outcome.failure
					case "waiting":
						waiting
							.getOrInsertComputed(outcome.on, () => [])
							.push({ missing: outcome.missing, order: entry.order, site: entry.site })
				}
			}

			if (this.stack.length === 0 && this.added.size === 0) {
				return this.finalWaiting(waiting) ?? this.containment()
			}
		}
	}

	/**
	 * Refuses the earliest-found site still waiting, if any.
	 */
	finalWaiting(waiting: ReadonlyMap<string, readonly Waiting[]>): Failure | undefined {
		let first: Waiting | undefined
		for (const entries of waiting.values()) {
			for (const entry of entries) {
				if (first === undefined || entry.order < first.order) {
					first = entry
				}
			}
		}

		return first === undefined ? undefined : lookupFailure(first.site, first.missing)
	}
}

const toDiagnostic = (finding: Finding): Effect.Effect<Diagnostic> => {
	const rule = rules[finding.code]
	const { member, pointer } = finding.at

	return makeDiagnostic({
		code: finding.code,
		document: member.document,
		element: rule.element,
		message: rule.message,
		openapi: Option.getOrElse(declaredOpenapi(member.value), () => "unknown"),
		pointer,
		related: finding.related === undefined ? undefined : [finding.related],
		scope: rule.scope,
		severity: rule.severity,
		specSection: specSectionUrl(member.line, anchorOn(finding.code, member.line))
	})
}

/**
 * A document of the set with its base URI (design 3.3), or its `$self` refused as no base (REF-12); a fragment has no
 * `$self` to honour.
 */
const prepare = (
	input: Readonly<{ document: DocumentUri; value: Json }>,
	line: SpecLine,
	openapi: boolean
): Result.Result<Member, Failure> => {
	const holder: Holder = { document: input.document, line, value: input.value }
	const base = openapi
		? documentBase(line, input.document, input.value)
		: Option.some(retrievalBase(input.document))

	return Option.match(base, {
		onNone: () =>
			Result.fail(failure("REF-12/invalid-base", { member: holder, pointer: "/$self" })),
		onSome: (own) => Result.succeed({ ...holder, base: own, openapi })
	})
}

/**
 * The entry document's component schemas, by `keyOf` of their place, in document key order.
 */
const componentSchemasOf = (
	document: DocumentUri,
	value: Json
): ReadonlyMap<string, ComponentSchema> => {
	const schemas = memberOf(value, "components").pipe(
		Option.flatMap((components) => memberOf(components, "schemas")),
		Option.filter(isObject)
	)

	return new Map(
		schemas.pipe(
			Option.match({ onNone: (): readonly string[] => [], onSome: Record.keys }),
			Arr.map((name): [string, ComponentSchema] => {
				const key = { document, pointer: formatPointer(["components", "schemas", name]) }
				return [keyOf(key), { key, name }]
			})
		)
	)
}

/** Each target's `allOf` member use sites, in the order they were resolved. */
const referrersOf = (
	allOf: ReadonlyArray<Readonly<{ site: CanonicalKey; target: CanonicalKey }>>
): ReadonlyMap<string, readonly CanonicalKey[]> => {
	/**
	 * Target keys hold `#`, never an integer-like key, so the record keeps insertion order.
	 */
	const grouped = Arr.groupBy(allOf, (member) => keyOf(member.target))

	return new Map(
		Arr.map(Record.toEntries(grouped), ([key, list]): [string, readonly CanonicalKey[]] => [
			key,
			Arr.map(list, (member) => member.site)
		])
	)
}

/**
 * Resolves every reference reachable from the entry document across the document set (design
 * 3.3): canonical keys, base URIs per document and line, sibling rules, cycles, and `$defs` keys
 * for schema targets. A URI outside the set is refused, never fetched.
 */
export const resolve = Effect.fn("resolve.resolve")(function* resolve(
	input: ResolveInput
): Effect.fn.Return<Resolution, ResolveRefusal> {
	const prepared = Result.all([
		prepare(input, input.line, true),
		...Arr.map(input.members, (member) =>
			member.kind === "openapi"
				? prepare(member, member.line, true)
				: prepare(member, input.line, false)
		)
	])
	if (Result.isFailure(prepared)) {
		const diagnostic = yield* toDiagnostic(prepared.failure.finding)

		return yield* new ResolveRefusal({ diagnostic })
	}

	const [entry, ...others] = prepared.success
	const resolver = new Resolver(entry, others)
	const refused = resolver.run()
	if (refused !== undefined) {
		const diagnostic = yield* toDiagnostic(refused.finding)

		return yield* new ResolveRefusal({ diagnostic })
	}

	const diagnostics = yield* Effect.forEach(resolver.findings, toDiagnostic)
	const references = new Map(
		Arr.map(
			Arr.fromIterable(resolver.references),
			([key, settledAt]) => [key, settledAt.reference] as const
		)
	)

	return {
		allOfReferrers: referrersOf(resolver.allOf),
		bases: new Map(Arr.map(resolver.all, (member) => [member.document, member.base])),
		componentSchemas: componentSchemasOf(input.document, input.value),
		defs: resolver.defs,
		diagnostics,
		discriminators: resolver.discriminators,
		document: input.document,
		documents: new Map(Arr.map(resolver.all, (member) => [member.document, member.value])),
		fragments: new Set(
			Arr.flatMap(resolver.all, (member) => (member.openapi ? [] : [member.document]))
		),
		line: input.line,
		openapi: Option.getOrElse(declaredOpenapi(input.value), () => patchVersion[input.line]),
		operationIds: resolver.operationIds,
		pathItemsElsewhere: resolver.elsewhere,
		references,
		resources: new Map(
			Arr.map(Arr.fromIterable(resolver.documents), ([resource, member]) => [
				resource,
				member.document
			])
		),
		value: input.value
	}
})

/**
 * The resolved reference whose use site is `pointer` in the entry document.
 */
export const referenceAt = (
	resolution: Resolution,
	pointer: string
): ResolvedReference | undefined =>
	resolution.references.get(keyOf({ document: resolution.document, pointer }))

/**
 * A name read as a URI reference, resolved against the base of `within`, the document of the set
 * that holds it, and found inside the set only: its resource is a document of the set, by its
 * retrieval URI or its base, and its fragment a JSON Pointer to a node of that document. A URI with
 * no fragment, or an empty one, names the whole document, which a fragment's root may be and an
 * OpenAPI document's root is not (D-AD12).
 */
const componentByUri = (
	resolution: Resolution,
	within: DocumentUri,
	name: string
): Option.Option<CanonicalKey> =>
	Option.fromUndefinedOr(resolution.bases.get(within)).pipe(
		Option.flatMap((base) => Option.map(resolveUri(name, base), splitFragment)),
		Option.flatMap(([resource, fragment]) =>
			Option.flatMap(Option.fromUndefinedOr(resolution.resources.get(resource)), (document) =>
				fragment.pipe(
					Option.getOrElse(() => ""),
					fragmentPointer,
					Option.fromUndefinedOr,
					Option.filter((pointer) => pointer !== "" || resolution.fragments.has(document)),
					Option.flatMap((pointer) =>
						Option.fromUndefinedOr(resolution.documents.get(document)).pipe(
							Option.flatMap((value) => nodeAt(value, pointer)),
							Option.as({ document, pointer })
						)
					)
				)
			)
		)
	)

/**
 * The entry component of `section` named `name`: implicit connections by name resolve from the
 * entry document only (design 3.3).
 */
const componentNamed = (
	resolution: Resolution,
	section: "schemas" | "securitySchemes",
	name: string
): Option.Option<CanonicalKey> => {
	const pointer = formatPointer(["components", section, name])

	return Option.as(nodeAt(resolution.value, pointer), { document: resolution.document, pointer })
}

/**
 * The target of a discriminator mapping value (DSC-03, DSC-04, DSC-08): an entry component schema
 * name first (design 3.3), else a URI reference resolved against the base of `within`, the
 * document of the set that holds the discriminator, to a node of any document of the set.
 */
export const mappingTarget = (
	resolution: Resolution,
	within: DocumentUri,
	value: string
): Option.Option<CanonicalKey> =>
	Option.orElse(componentNamed(resolution, "schemas", value), () =>
		componentByUri(resolution, within, value)
	)

/**
 * The Security Scheme a requirement names: an entry component name, else on 3.2 a URI resolved
 * against the base of the document that holds the requirement to a node of any document of the set
 * (SEC-10). That document is the entry: the root list is the entry's, an operation is read only
 * under a Path Item of the entry (a Path Item elsewhere is PTH-10), and the author config's
 * requirement names the spec's schemes as the entry's own requirement would.
 */
export const securitySchemeKey = (
	resolution: Resolution,
	name: string
): Option.Option<CanonicalKey> =>
	Option.orElse(componentNamed(resolution, "securitySchemes", name), () =>
		resolution.line === "3.2"
			? componentByUri(resolution, resolution.document, name)
			: Option.none()
	)

/**
 * The `allOf` members that reference each schema, keyed by `keyOf` of the target: the use sites
 * whose pointer ends `/allOf/<i>`, in every document and component, referenced by an operation or
 * not. These are the children of the allOf discriminator pattern (DSC-05, DSC-11). Built once,
 * when the set is resolved.
 */
export const allOfReferrers = (
	resolution: Resolution
): ReadonlyMap<string, readonly CanonicalKey[]> => resolution.allOfReferrers
