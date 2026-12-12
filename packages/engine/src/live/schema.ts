/**
 * A served file's JSON Schemas, as every document grizzle writes of it states them: each scalar type's schema refined by
 * what its type states beyond its carrier, each leaf's of its types, built once a document (LeafSchemas), and the
 * sharing that writes each repeated Schema Object once, as a definition named by its digest and referenced from every
 * place it stood (shareSchemas). A document names where its definitions stand by its pointer (DefinitionPointer): a
 * login's OpenAPI document's components, an MCP catalogue's `$defs`. Pure and runtime-free: it reads the served file's
 * leaves and the wire's scalar table alone.
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import type { WellFormedText } from "@bjornpagen/grizzle-text/decode"
import { parsePattern } from "@bjornpagen/grizzle-text/regex/parse"
import { toEcma } from "@bjornpagen/grizzle-text/regex/print"
import { jsonText } from "@bjornpagen/grizzle-text/utf8"
import { canonicalEquals, type Json, writeCanonicalJson } from "#compiler/core/canonical.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { isList } from "#compiler/core/record.ts"
import { sha256Base32 } from "#compiler/core/sha256.ts"
import {
	asJson,
	type Parts,
	referenceKey,
	type SharingFormat,
	shareRepeated
} from "#compiler/core/share.ts"
import { octetsOf, regexRefOf, type ScalarType } from "#compiler/ir/scalar.ts"
import { type ServedLeaf, wireScalarOf } from "#compiler/live/member.ts"
import type { SchemaReference } from "#compiler/live/shape.ts"
import { type SchemaGap, scalarSchema, type WireSchema, withGaps } from "#compiler/live/wire.ts"

/**
 * The schema of a scalar type: its carrier's spelling (live/wire.ts), with each pattern of a refined text as an
 * ECMA-262 `pattern` printed from the pattern's IR (text regex/print.ts toEcma), and the laws no keyword states listed as
 * its gaps beside its carrier's own (withGaps adds them): a domain's predicate, a byte bound (beside `maxLength`, which
 * every value within it meets, a code point taking at least a byte), and a pattern no IR prints.
 */
const typeSchema = (type: ScalarType, carrierOf: (type: ScalarType) => WireSchema): WireSchema => {
	const carrier = carrierOf(type)
	const gaps: Array<SchemaGap> = type.domain === undefined ? [] : ["domain"]
	const refinements: Array<WireSchema> = []
	const text = regexRefOf(type)
	if (text !== undefined) {
		for (const pattern of text.patterns) {
			const node = parsePattern(pattern.source, pattern.flags)
			if (node.ok && node.value.kind !== "never") {
				refinements.push({ pattern: toEcma(node.value) })
			} else {
				gaps.push("pattern")
			}
		}
		const octets = octetsOf(text.check)
		if (octets !== undefined) {
			refinements.push({ maxLength: octets })
			gaps.push("octets")
		}
	}
	return withGaps(refinements.length === 0 ? carrier : { ...carrier, allOf: refinements }, gaps)
}

/**
 * The schema of a leaf: its one type's, or one of its types' where its column holds values of several, each type's
 * carrier's schema `carrierOf`'s.
 */
const leafSchema = (leaf: ServedLeaf, carrierOf: (type: ScalarType) => WireSchema): WireSchema => {
	const schemas = mapNonEmpty(leaf.types, (type) => typeSchema(type, carrierOf))
	const [first, ...rest] = schemas
	const distinct = rest.filter(
		(schema, at) => !schemas.slice(0, at + 1).some((s) => canonicalEquals(s, schema))
	)
	return distinct.length === 0 ? first : { anyOf: [first, ...distinct] }
}

/**
 * The schemas of one document's leaves (leafSchema), each leaf's built once, and each carrier's schema once for its
 * spec's JSON text, which a spec is a function of (live/wire.ts WireScalar, pure JSON data): a document states a
 * scalar's schema at every field of its type, and each built its spelling's language and printed its pattern again
 * (metis's suite installation: 9 s of its served files' 50). Equal schemas are then one value, which the document's
 * sharing reads once (core/share.ts).
 */
export class LeafSchemas {
	readonly #carriers = new Map<string, WireSchema>()
	readonly #leaves = new Map<ServedLeaf, WireSchema>()

	/** The root schema of the document's installation, which its domains' identities name. */
	readonly #schema: string

	constructor(schema: string) {
		this.#schema = schema
	}

	/** A leaf's schema, built once for the document. */
	readonly of = (leaf: ServedLeaf): WireSchema =>
		this.#leaves.getOrInsertComputed(leaf, (l) => leafSchema(l, this.#carrierOf))

	/** A type's carrier's schema, built once for its spec. */
	readonly #carrierOf = (type: ScalarType): WireSchema => {
		const spec = wireScalarOf(type, this.#schema)
		return this.#carriers.getOrInsertComputed(jsonText(spec), () => scalarSchema(spec))
	}
}

/** A JSON value's canonical text, which every value a document's builders make has. */
export const canonicalText = (json: Json): WellFormedText => {
	const text = writeCanonicalJson(json)
	if (!text.ok) {
		defect(`a document's value with a canonical text: ${text.error.message}`)
	}
	return text.value
}

/**
 * Where a document's definitions stand, before a definition's name: a JSON Pointer fragment to the object that holds
 * them by name, `#/components/schemas/` in an OpenAPI document, `#/$defs/` in an MCP catalogue.
 */
export type DefinitionPointer = `#/${string}/`

/**
 * The reference to the definition named `name` under `pointer`. Every name a document defines is a declared name or a
 * digest's (sharedName), neither holding `~` or `/`, so the name stands in the pointer as it is.
 */
export const pointerReference =
	(pointer: DefinitionPointer): SchemaReference =>
	(name) => ({ [referenceKey]: `${pointer}${name}` })

/** A Schema Object's member as a document's sharing reads it: its slots, by its keyword (schemaMembers). */
type SchemaMember =
	| { readonly key: string; readonly kind: "properties"; readonly names: ReadonlyArray<string> }
	| { readonly key: string; readonly kind: "list"; readonly length: number }
	| { readonly key: string; readonly kind: "one" }
	| { readonly key: string; readonly kind: "frame"; readonly value: Json }

/** The keywords whose value is one schema, a slot. */
const oneSchemaKeywords: ReadonlySet<string> = new Set([
	"additionalProperties",
	"contentSchema",
	"items",
	"not"
])

/** The keywords whose value is a list of schemas, each a slot. */
const schemaListKeywords: ReadonlySet<string> = new Set(["allOf", "anyOf", "oneOf", "prefixItems"])

/** The keyword whose value names a schema for each property, each a slot. */
const propertiesKeyword = "properties"

/**
 * A Schema Object's members in code-unit order, each read by its keyword: a schema of each property, a list of schemas,
 * one schema, or a value of the schema's own, its frame's.
 */
const schemaMembers = (schema: { readonly [key: string]: Json }): ReadonlyArray<SchemaMember> =>
	Object.keys(schema)
		.toSorted(compareStrings)
		.map((key): SchemaMember => {
			const value = defined(schema[key], `a schema's member ${key}`)
			if (key === propertiesKeyword && typeof value === "object" && !isList(value)) {
				return { key, kind: "properties", names: Object.keys(value).toSorted(compareStrings) }
			}
			if (schemaListKeywords.has(key) && isList(value)) {
				return { key, kind: "list", length: value.length }
			}
			return oneSchemaKeywords.has(key) ? { key, kind: "one" } : { key, kind: "frame", value }
		})

/** The schemas a Schema Object's member holds in its slots (schemaMembers): none for one of its frame. */
const memberSlots = (
	schema: { readonly [key: string]: Json },
	member: SchemaMember
): ReadonlyArray<Json> => {
	const value = defined(schema[member.key], `a schema's member ${member.key}`)
	switch (member.kind) {
		case "properties":
			return typeof value === "object" && !isList(value)
				? member.names.map((name) => defined(value[name], `a schema of the property ${name}`))
				: []
		case "list":
			return isList(value) ? value : []
		case "one":
			return [value]
		case "frame":
			return []
	}
}

/** What a Schema Object's member adds to its frame: its keyword, and its names, its count or its value. */
const memberFrame = (member: SchemaMember): Json => {
	switch (member.kind) {
		case "properties":
			return [member.key, member.names]
		case "list":
			return [member.key, member.length]
		case "one":
			return [member.key]
		case "frame":
			return [member.key, member.value]
	}
}

/** A Schema Object's member rebuilt with the schemas `take` gives its slots, in their order. */
const memberRebuilt = (member: SchemaMember, take: () => Json): readonly [string, Json] => {
	switch (member.kind) {
		case "properties":
			return [member.key, Object.fromEntries(member.names.map((name) => [name, take()]))]
		case "list":
			return [member.key, Array.from({ length: member.length }, take)]
		case "one":
			return [member.key, take()]
		case "frame":
			return [member.key, member.value]
	}
}

/** The name of the definition a shared schema is: `shared.` and its canonical text's SHA-256 in base32. */
const sharedName = (schema: Json): string => `shared.${sha256Base32(canonicalText(schema))}`

/**
 * A document's Schema Objects as its sharing reads them (core/share.ts): each object a schema stands at, its slots the
 * schemas it holds (each property's, a list's members, one schema's), its frame every other member, as its canonical
 * text; a shared schema is the definition of its digest's name (sharedName), referenced by `reference`.
 */
const schemaSharing = (reference: SchemaReference): SharingFormat<Json> => ({
	parts: (node): Parts<Json> | undefined => {
		if (typeof node !== "object" || isList(node)) {
			return undefined
		}
		const members = schemaMembers(node)
		return {
			frame: canonicalText(members.map(memberFrame)),
			slots: members.flatMap((member) => memberSlots(node, member))
		}
	},
	rebuild: (node, slots) => {
		if (typeof node !== "object" || isList(node)) {
			return node
		}
		let next = 0
		const take = (): Json => {
			const slot = defined(slots[next], "a schema for each slot")
			next += 1
			return slot
		}
		return Object.fromEntries(schemaMembers(node).map((member) => memberRebuilt(member, take)))
	},
	leaf: asJson,
	reference: (node) => reference(sharedName(node))
})

/**
 * A document's schemas as its sharing wrote them (shareSchemas): its roots, each as it now stands, and its definitions
 * by name, the named ones and each shared schema's under its digest's name.
 */
export interface SharedSchemas {
	readonly roots: ReadonlyArray<Json>
	readonly definitions: { readonly [name: string]: Json }
}

/**
 * The schemas of a document, its named definitions `named` and its other roots `roots`, with every schema repeated
 * across them, and longer than a reference to it, written once as the definition of its digest's name and referenced
 * by `reference` from every place it stood (core/share.ts shareRepeated). A name two definitions take is a defect of
 * the document's naming.
 */
export const shareSchemas = (
	named: ReadonlyArray<readonly [string, WireSchema]>,
	roots: ReadonlyArray<WireSchema>,
	reference: SchemaReference
): SharedSchemas => {
	const shared = shareRepeated(
		[...named.map(([, schema]) => schema), ...roots],
		schemaSharing(reference)
	)
	const rootAt = (at: number): Json => defined(shared.roots[at], "a root for each value shared")
	const definitions = new Map<string, Json>()
	const define = (name: string, schema: Json): void => {
		if (definitions.has(name)) {
			defect(`one definition named ${name}`)
		}
		definitions.set(name, schema)
	}
	named.forEach(([name], at) => define(name, rootAt(at)))
	for (const entry of shared.table) {
		define(sharedName(entry.node), entry.node)
	}
	return {
		roots: roots.map((_, at) => rootAt(named.length + at)),
		definitions: Object.fromEntries(definitions)
	}
}
