import { regex } from "arkregex"
import {
	Array as Arr,
	Data,
	Effect,
	Match,
	Option,
	Order,
	pipe,
	Predicate,
	Record,
	Result,
	String as Str,
	UndefinedOr
} from "effect"
import {
	fixedMediaRange,
	isHeaderName,
	isMediaRange,
	isWireName,
	stripUnsafeText
} from "#model/brands.ts"
import type { HeaderName, MediaRange, WireName } from "#model/brands.ts"
import { advised, elementScope, makeDiagnostic, plainAdvice, scopeName } from "#model/diagnostic.ts"
import type { Advice, Diagnostic, DiagnosticInput, DiagnosticScope } from "#model/diagnostic.ts"
import type {
	Body,
	ContentEncoding,
	DiscriminatorHint,
	Docs,
	EncodingRule,
	LaterPositions,
	MediaAlternative,
	Nesting as RuleNesting,
	NonStandard,
	Origin,
	PartSending,
	PartStyle,
	RowId,
	SchemaSlot,
	StyleName
} from "#model/entities.ts"
import {
	byType,
	defaultRule,
	formStyle,
	schemaless,
	strict,
	uncontracted,
	undocumented,
	undiscriminated,
	unnested
} from "#model/entities.ts"
import { childPointer, isPointerWithin } from "#model/pointer.ts"
import {
	anyValue,
	constrainedValues,
	firstLocated,
	flattenSchema,
	flattenValue,
	formatOf,
	itemSchemaOf,
	propertySchemas,
	schemaAt,
	Stop
} from "#model/schema-graph.ts"
import type { Constraint, FlattenedSchema, SchemaGraph, ValueSchema } from "#model/schema-graph.ts"
import { specSectionUrl } from "#model/spec-section.ts"
import type { SpecLine } from "#model/spec-section.ts"
import { describedAt, docsOfUse, useSiteOf } from "#normalize/docs.ts"
import type { UseSite } from "#normalize/docs.ts"
import {
	childKey,
	follow,
	nodeIn,
	nodeOption,
	originOf,
	schemaGraphOf,
	settle
} from "#normalize/document-set.ts"
import { headerMarks } from "#normalize/header-object.ts"
import {
	bracketChoiceCode,
	deepObjectExplodeText,
	formStyleRefusal,
	memberOr,
	styleName,
	isNested,
	partHeader,
	PartHeaderOutcome,
	scalarChoiceCode,
	scalarCover
} from "#normalize/parameters.ts"
import type { ScalarCover, SiteOwner } from "#normalize/parameters.ts"
import { appliesDynamicKeyword, schemaKeyAt } from "#normalize/schemas.ts"
import { keyOf } from "#resolve/canonical.ts"
import type { CanonicalKey } from "#resolve/canonical.ts"
import { allOfReferrers, mappingTarget } from "#resolve/index.ts"
import type { Resolution } from "#resolve/index.ts"
import * as Read from "#runtime-src/runtime/read.ts"
import { mediaEssence } from "#runtime-src/runtime/sequential.ts"

/**
 * Where a request body is read: its use site in the entry document, what it belongs to (an operation, or a path item
 * whose `querystring` parameter's content it is), and the document's full `openapi` value. `nonStandard` carries the
 * author config's opt-in switches of the same name; absent is strict (design 6.1, D-OQ1).
 */
export interface BodySite {
	readonly nonStandard: NonStandard
	readonly openapi: string
	readonly owner: SiteOwner
	readonly pointer: string
}

/**
 * What normalizing one Request Body Object produced. `Implemented` keeps every alternative that
 * survived; `Refused` means none did, and keeps `required` so the operation assembly can raise the
 * refusal to operation scope.
 */
type BodyOutcome = Data.TaggedEnum<{
	Implemented: {
		readonly body: Body
		readonly diagnostics: readonly Diagnostic[]
		readonly required: boolean
	}
	Refused: { readonly diagnostics: readonly Diagnostic[]; readonly required: boolean }
}>

/**
 * Constructors and dispatch for {@link BodyOutcome}.
 */
export const BodyOutcome = Data.taggedEnum<BodyOutcome>()

/**
 * The site is not a Request Body Object the earlier stages could have passed: validation or
 * resolution should have stopped it.
 */
export class BodyNotReadable extends Data.TaggedError("BodyNotReadable")<{
	readonly pointer: string
	readonly reason: "media-type-not-an-object" | "not-a-request-body"
}> {}

/**
 * The members of an Encoding Object whose presence a rule reads: the style keys (ENC-04 to ENC-06, ENC-12), the
 * nested `encoding`, `prefixEncoding` and `itemEncoding` (ENC-07 to ENC-09) and `headers` (ENC-11).
 */
type EncodingKey =
	| "allowReserved"
	| "encoding"
	| "explode"
	| "headers"
	| "itemEncoding"
	| "prefixEncoding"
	| "style"

/** A part's media type: the media ranges its `contentType` declares, or the ENC-17 to ENC-26 table's type for its schema. */
type PartType = Readonly<{ _tag: "Declared"; text: string }> | Readonly<{ _tag: "ByTable" }>

interface EncodingNode {
	readonly contentType: PartType
	/** The nested `encoding` by name, empty where the object states none. */
	readonly encoding: Readonly<Record<string, EncodingNode>>
	/**
	 * Each part header by name, empty where the object states none; headersOf reads what it declares from the document.
	 */
	readonly headers: Readonly<Record<string, Read.Members>>
	readonly later: LaterPositions<EncodingNode>
	/** The nested `prefixEncoding`, empty where the object states none. */
	readonly prefixEncoding: ReadonlyArray<EncodingNode>
	/** The {@link EncodingKey}s the object states, in key order. */
	readonly stated: ReadonlyArray<EncodingKey>
	/** The style keys, each the value the object gives, else its default: `form`, exploded for `form`, not reserved. */
	readonly style: PartStyle
}

/** Whether an Encoding Object states `key`. */
const states = (
	node: Readonly<{ stated: ReadonlyArray<EncodingKey> }>,
	key: EncodingKey
): boolean => Arr.contains(node.stated, key)

/** The {@link EncodingKey}s an object holds, in key order. */
const statedKeys = (
	object: Read.Members,
	keys: ReadonlyArray<EncodingKey>
): ReadonlyArray<EncodingKey> => Arr.filter(keys, (key) => Record.has(object, key))

const encodingKeys: ReadonlyArray<EncodingKey> = [
	"allowReserved",
	"encoding",
	"explode",
	"headers",
	"itemEncoding",
	"prefixEncoding",
	"style"
]

/**
 * An Encoding Object, each member it does not name ignored. Encoding Objects nest, so the reader
 * is recursive; the rules cap the depth at one level.
 */
const encodingObject: Read.Reader<EncodingNode> = (value) =>
	Result.flatMap(Read.members(value), (object) =>
		Result.map(
			Read.struct(
				object,
				{
					allowReserved: Read.optionalMember(object, "allowReserved", Read.boolean),
					contentType: Read.optionalMember(object, "contentType", Read.string),
					encoding: Read.optionalMember(
						object,
						"encoding",
						Read.record(Read.string, encodingObject)
					),
					explode: Read.optionalMember(object, "explode", Read.boolean),
					headers: Read.optionalMember(object, "headers", Read.record(Read.string, Read.members)),
					itemEncoding: Read.optionalMember(object, "itemEncoding", encodingObject),
					prefixEncoding: Read.optionalMember(object, "prefixEncoding", Read.array(encodingObject)),
					style: Read.optionalMember(object, "style", styleName)
				},
				Read.anything
			),
			(read): EncodingNode => {
				const style = Option.getOrElse(read.style, (): StyleName => "form")

				return {
					contentType: Option.match(read.contentType, {
						onNone: (): PartType => ({ _tag: "ByTable" }),
						onSome: (text): PartType => ({ _tag: "Declared", text })
					}),
					encoding: Option.getOrElse(read.encoding, () => ({})),
					headers: Option.getOrElse(read.headers, () => ({})),
					later: Option.match(read.itemEncoding, {
						onNone: (): LaterPositions<EncodingNode> => defaultRule,
						onSome: (rule): LaterPositions<EncodingNode> => ({ _tag: "ItemRule", rule })
					}),
					prefixEncoding: Option.getOrElse(read.prefixEncoding, () => []),
					stated: statedKeys(object, encodingKeys),
					style: {
						allowReserved: Option.getOrElse(read.allowReserved, () => false),
						explode: Option.getOrElse(read.explode, () => style === "form"),
						style
					}
				}
			}
		)
	)

/**
 * The Encoding Object of a part that declares none.
 */
const noEncoding: EncodingNode = {
	contentType: { _tag: "ByTable" },
	encoding: {},
	headers: {},
	later: defaultRule,
	prefixEncoding: [],
	stated: [],
	style: formStyle
}

interface RequestBodyNode {
	readonly content: Read.Members
	readonly docs: Docs
	readonly required: boolean
}

/** A Request Body Object: its content, its description as its help text, and `required`, false where unstated. */
const requestBodyObject: Read.Reader<RequestBodyNode> = (value) =>
	Result.flatMap(Read.members(value), (object) =>
		Result.map(
			Read.struct(
				object,
				{
					content: Read.member(object, "content", Read.members),
					description: Read.optionalMember(object, "description", Read.string),
					required: Read.optionalMember(object, "required", Read.boolean)
				},
				Read.anything
			),
			(read) => ({
				content: read.content,
				docs: Option.match(read.description, { onNone: () => undocumented, onSome: describedAt }),
				required: Option.getOrElse(read.required, () => false)
			})
		)
	)

/** The members of a Media Type Object whose presence a rule reads (MED-06 to MED-08, the 3.2 positional and schemaless rules). */
type MediaKey =
	| "description"
	| "encoding"
	| "itemEncoding"
	| "itemSchema"
	| "prefixEncoding"
	| "schema"

interface MediaNode {
	/** The `encoding` by name, empty where the object states none. */
	readonly encoding: Readonly<Record<string, EncodingNode>>
	readonly later: LaterPositions<EncodingNode>
	/** The `prefixEncoding`, empty where the object states none. */
	readonly prefixEncoding: ReadonlyArray<EncodingNode>
	/** The {@link MediaKey}s the object states, in key order. */
	readonly stated: ReadonlyArray<MediaKey>
}

const mediaKeys: ReadonlyArray<MediaKey> = [
	"description",
	"encoding",
	"itemEncoding",
	"itemSchema",
	"prefixEncoding",
	"schema"
]

/** Whether a Media Type Object states `key`. */
const mediaStates = (node: MediaNode, key: MediaKey): boolean => Arr.contains(node.stated, key)

const mediaTypeObject: Read.Reader<MediaNode> = (value) =>
	Result.flatMap(Read.members(value), (object) =>
		Result.map(
			Read.struct(
				object,
				{
					description: Read.optionalMember(object, "description", Read.string),
					encoding: Read.optionalMember(
						object,
						"encoding",
						Read.record(Read.string, encodingObject)
					),
					itemEncoding: Read.optionalMember(object, "itemEncoding", encodingObject),
					itemSchema: Read.optionalMember(object, "itemSchema", Read.anything),
					prefixEncoding: Read.optionalMember(object, "prefixEncoding", Read.array(encodingObject)),
					schema: Read.optionalMember(object, "schema", Read.anything)
				},
				Read.anything
			),
			(read): MediaNode => ({
				encoding: Option.getOrElse(read.encoding, () => ({})),
				later: Option.match(read.itemEncoding, {
					onNone: (): LaterPositions<EncodingNode> => defaultRule,
					onSome: (rule): LaterPositions<EncodingNode> => ({ _tag: "ItemRule", rule })
				}),
				prefixEncoding: Option.getOrElse(read.prefixEncoding, () => []),
				stated: Arr.filter(mediaKeys, (key) => Record.has(object, key))
			})
		)
	)

const formUrlencoded = "application/x-www-form-urlencoded"

/**
 * The part types the encoding table defaults to (ENC-17 to ENC-26), `text/plain` also the type of
 * a form-pairs part (ENC-40).
 */
const octetStream = fixedMediaRange("application/octet-stream")

const textPlain = fixedMediaRange("text/plain")

const applicationJson = fixedMediaRange("application/json")

type Codec =
	| "binary"
	| "form"
	| "json"
	| "jsonseq"
	| "multipart"
	| "ndjson"
	| "sse"
	| "text"
	| "xml"

const ndjsonTypes: ReadonlySet<string> = new Set([
	"application/jsonl",
	"application/ndjson",
	"application/x-ndjson"
])

/**
 * The codec follows the media type alone (design 2.2); a media range is raw bytes until the operator
 * names a concrete type. It differs from the response codec on `text/*` and `+json-seq` by design.
 */
const codecOf = (base: string): Codec => {
	if (base === formUrlencoded) {
		return "form"
	}

	if (Str.startsWith("multipart/")(base)) {
		return "multipart"
	}

	if (base === "text/event-stream") {
		return "sse"
	}

	if (base === "application/json-seq" || Str.endsWith("+json-seq")(base)) {
		return "jsonseq"
	}

	if (ndjsonTypes.has(base)) {
		return "ndjson"
	}

	if (base === "application/json" || Str.endsWith("+json")(base)) {
		return "json"
	}

	if (base === "application/xml" || base === "text/xml" || Str.endsWith("+xml")(base)) {
		return "xml"
	}

	return Str.startsWith("text/")(base) ? "text" : "binary"
}

/**
 * What a finding says and where: `at` is the element it is reported at, and `related` the further
 * locations it names, a refusal reported away from its own keyword naming that keyword first.
 */
interface FindingText {
	readonly anchor: string
	readonly at: CanonicalKey
	readonly code: string
	readonly element: string
	readonly message: string
	readonly related: readonly CanonicalKey[]
}

/**
 * A refusal's text, with its advice: a hint that tells the author what to do instead, or none, its message the whole
 * story.
 */
interface RefusalText extends FindingText {
	readonly advice: Advice
}

/**
 * One finding of a body (design 8.1, 8.5): a notice, an author-choice notice, which a refused form
 * alternative does not keep since it sends nothing (8.4), an element-scope refusal, or a refused
 * property of a kept alternative at `field` scope, named by its `wire` name.
 */
type Finding = Data.TaggedEnum<{
	AuthorChoice: FindingText
	ElementRefusal: RefusalText
	FieldRefusal: RefusalText & { readonly wire: WireName }
	Notice: FindingText
}>

const Finding = Data.taggedEnum<Finding>()

/**
 * A refusal that tells the author what to do instead.
 */
const refusal = (
	code: string,
	anchor: string,
	element: string,
	message: string,
	at: CanonicalKey,
	hint: string
): RefusalText => ({
	advice: advised(hint),
	anchor,
	at,
	code,
	element,
	message,
	related: []
})

/**
 * A refusal whose message is the whole story.
 */
const plainRefusal = (
	code: string,
	anchor: string,
	element: string,
	message: string,
	at: CanonicalKey
): RefusalText => ({ advice: plainAdvice, anchor, at, code, element, message, related: [] })

const notice = (
	code: string,
	anchor: string,
	element: string,
	message: string,
	at: CanonicalKey
): Finding => Finding.Notice({ anchor, at, code, element, message, related: [] })

/**
 * A refusal reported at `place`: away from its own keyword, it names that keyword first in
 * `related`.
 */
const placedAt = (place: CanonicalKey, cause: RefusalText): RefusalText => ({
	...cause,
	at: place,
	related: keyOf(place) === keyOf(cause.at) ? cause.related : [cause.at, ...cause.related]
})

/**
 * A refusal that drops its whole media alternative is reported at that media type, so the report
 * names what was dropped and coverage credits it.
 */
const dropAt = (home: CanonicalKey, cause: RefusalText): Finding =>
	Finding.ElementRefusal(placedAt(home, cause))

/**
 * A refusal of an optional property whose alternative stays is refused at `field` scope, anchored
 * at the property's Encoding entry (design 8.5 rule 4), and names the property by `wire`.
 */
const fieldAt = (entry: CanonicalKey, cause: RefusalText, wire: WireName): Finding =>
	Finding.FieldRefusal({ ...placedAt(entry, cause), wire })

/**
 * One stage of a rule: kept with what it decided, or refused by `cause`; either way with the
 * findings it reported before.
 */
type Step<A> = Data.TaggedEnum<{
	Kept: { readonly findings: readonly Finding[]; readonly value: A }
	Refused: { readonly cause: RefusalText; readonly findings: readonly Finding[] }
}>

interface StepDefinition extends Data.TaggedEnum.WithGenerics<1> {
	readonly taggedEnum: Step<this["A"]>
}

const Step = Data.taggedEnum<StepDefinition>()

/**
 * A step reported after `findings`.
 */
const after = <A>(findings: readonly Finding[], step: Step<A>): Step<A> => ({
	...step,
	findings: [...findings, ...step.findings]
})

const mapStep = <A, B>(step: Step<A>, f: (value: A) => B): Step<B> =>
	Step.$is("Kept")(step) ? Step.Kept({ findings: step.findings, value: f(step.value) }) : step

/**
 * The steps of `inputs` in order, stopped at the first refusal, which refuses them all.
 */
const allSteps = <I, A>(
	inputs: readonly I[],
	run: (input: I) => Effect.Effect<Step<A>>
): Effect.Effect<Step<readonly A[]>> =>
	Effect.gen(function* () {
		const findings: Finding[] = []
		const values: A[] = []
		for (const input of inputs) {
			const step = yield* run(input)
			for (const finding of step.findings) {
				findings.push(finding)
			}

			if (Step.$is("Refused")(step)) {
				return Step.Refused({ cause: step.cause, findings })
			}

			values.push(step.value)
		}

		return Step.Kept({ findings, value: values })
	})

const sorted = (rows: ReadonlyArray<RowId>): ReadonlyArray<RowId> =>
	Arr.sort(Arr.dedupe(rows), Order.String)

/**
 * The declared properties of a schema, each name once at its first definition, in document order,
 * and its item schemas: `items` the schema later positions are held to, its own, or the `true` schema where it states
 * no `items` or `items: false` (which admits no later position, so none is read against it).
 */
interface Members {
	readonly items: ValueSchema<CanonicalKey>
	readonly prefixItems: readonly CanonicalKey[]
	readonly properties: ReadonlyMap<string, CanonicalKey>
}

/** The schema of the array position `index`: its `prefixItems` entry, else the `true` schema. */
const positionSchema = (members: Members, index: number): ValueSchema<CanonicalKey> =>
	Option.match(Arr.get(members.prefixItems, index), { onNone: () => anyValue, onSome: schemaAt })

const membersOf = (flat: FlattenedSchema<CanonicalKey>): Members => {
	const properties = new Map<string, CanonicalKey>()
	for (const { at, keywords } of flat.nodes) {
		for (const name of Record.keys(propertySchemas(keywords))) {
			if (!properties.has(name)) {
				properties.set(name, childKey(at, "properties", name))
			}
		}
	}

	const prefix = firstLocated(flat.nodes, ({ prefixItems }) =>
		Option.liftPredicate(prefixItems, Arr.isReadonlyArrayNonEmpty)
	)
	const items = firstLocated(flat.nodes, itemSchemaOf)

	return {
		items: items.pipe(
			Option.filter(({ value }) => value !== false),
			Option.match({
				onNone: (): ValueSchema<CanonicalKey> => anyValue,
				onSome: ({ at }) => schemaAt(childKey(at, "items"))
			})
		),
		prefixItems: Option.match(prefix, {
			onNone: (): readonly CanonicalKey[] => [],
			onSome: ({ at, value }) =>
				Arr.map(value, (_, index) => childKey(at, "prefixItems", String(index)))
		}),
		properties
	}
}

/**
 * The required properties of an alternative schema (design 8.5 rule 3): every `required` array of
 * the schema's flattened objects, or none known when the walk cannot be complete (a cycle, a
 * reference it cannot follow, a node that is no readable schema, the `false` schema) or meets a
 * composition it does not resolve; then every property counts as required.
 */
type Requirement =
	| { readonly kind: "every" }
	| { readonly kind: "listed"; readonly names: ReadonlySet<string> }

const requirementOf = (flat: FlattenedSchema<CanonicalKey>): Requirement =>
	Arr.isReadonlyArrayNonEmpty(flat.stops) ||
	Arr.some(flat.nodes, ({ keywords }) => keywords.unfollowed)
		? { kind: "every" }
		: {
				kind: "listed",
				names: new Set(Arr.flatMap(flat.nodes, ({ keywords }) => keywords.required))
			}

const isRequired = (requirement: Requirement, name: string): boolean => {
	switch (requirement.kind) {
		case "every":
			return true
		case "listed":
			return requirement.names.has(name)
	}
}

/**
 * How a string schema says its bytes travel, read once by its line: 3.0 says it by `format` (`binary`, or `byte`, sent
 * base64), 3.1 and later by `contentEncoding`, the place it is declared kept for its refusal; a schema that says
 * neither, on its line, is text.
 */
type StringForm =
	| { readonly _tag: "Binary" }
	| { readonly _tag: "Byte" }
	| { readonly _tag: "Encoded"; readonly at: CanonicalKey; readonly value: string }
	| { readonly _tag: "Text" }

const textForm: StringForm = { _tag: "Text" }

/**
 * What the encoding table reads of a value's schema.
 */
interface ScalarFacts {
	readonly form: StringForm
	readonly type: readonly string[]
}

/**
 * A part's facts and its items' facts (one level: an array's default is typed by its items, ENC-23), the `true`
 * schema's (`noFacts`) where it declares no `items`.
 */
interface Facts extends ScalarFacts {
	readonly items: ScalarFacts
}

const noFacts: ScalarFacts = { form: textForm, type: [] }

/**
 * The one place the line decides how a string's bytes are stated (`StringForm`).
 */
const stringFormOf = (line: SpecLine, flat: FlattenedSchema<CanonicalKey>): StringForm => {
	if (line === "3.0") {
		const format = firstLocated(flat.nodes, formatOf)

		return Option.exists(format, ({ value }) => value === "binary")
			? { _tag: "Binary" }
			: Option.exists(format, ({ value }) => value === "byte")
				? { _tag: "Byte" }
				: textForm
	}

	const declared = firstLocated(flat.nodes, ({ contentEncoding }) =>
		contentEncoding._tag === "Encoded" ? Option.some(contentEncoding.encoding) : Option.none()
	)

	return Option.match(declared, {
		onNone: () => textForm,
		onSome: ({ at, value }): StringForm => ({ _tag: "Encoded", at, value })
	})
}

const scalarFactsOf = (line: SpecLine, flat: FlattenedSchema<CanonicalKey>): ScalarFacts => ({
	form: stringFormOf(line, flat),
	type: flat.types
})

const factsOf = (
	line: SpecLine,
	graph: SchemaGraph<CanonicalKey>,
	flat: FlattenedSchema<CanonicalKey>
): Facts => {
	const items = firstLocated(flat.nodes, itemSchemaOf)

	return {
		...scalarFactsOf(line, flat),
		items: Option.match(items, {
			onNone: () => noFacts,
			onSome: ({ at }) => scalarFactsOf(line, flattenSchema(graph, childKey(at, "items")))
		})
	}
}

interface Default {
	readonly row: RowId
	readonly type: MediaRange
}

const absentDefault = (line: SpecLine): Default => ({
	row: line === "3.0" ? "ENC-26" : "ENC-17",
	type: octetStream
})

const stringDefault = (facts: ScalarFacts): Default => {
	switch (facts.form._tag) {
		case "Binary":
		case "Byte": {
			return { row: "ENC-18", type: octetStream }
		}
		case "Encoded": {
			return { row: "ENC-19", type: octetStream }
		}
		case "Text": {
			return { row: "ENC-20", type: textPlain }
		}
	}
}

const scalarDefault = (line: SpecLine, name: string, facts: ScalarFacts): Default =>
	Match.value(name).pipe(
		Match.when("string", (): Default => stringDefault(facts)),
		Match.whenOr("number", "integer", "boolean", (): Default => ({
			row: "ENC-21",
			type: textPlain
		})),
		Match.when("object", (): Default => ({ row: "ENC-22", type: applicationJson })),
		Match.when("null", (): Default => ({ row: "ENC-25", type: textPlain })),
		Match.orElse((): Default => absentDefault(line))
	)

type ArrayDefault<F extends ScalarFacts> = (line: SpecLine, facts: F) => Default

/**
 * A type list ignores `null` unless it is the only member, and a list whose members disagree is
 * treated as untyped.
 */
const defaultOfTypes = <F extends ScalarFacts>(
	line: SpecLine,
	facts: F,
	arrayDefault: ArrayDefault<F>
): Default => {
	const named = Arr.filter(facts.type, (name) => name !== "null")
	const names: readonly string[] = named.length === 0 ? facts.type : named
	const decided = Arr.dedupeWith(
		Arr.map(names, (name) =>
			name === "array" ? arrayDefault(line, facts) : scalarDefault(line, name, facts)
		),
		(left: Default, right: Default) => left.type === right.type
	)
	const [only] = decided

	return decided.length === 1 && only !== undefined ? only : absentDefault(line)
}

const nestedArrayDefault: ArrayDefault<ScalarFacts> = () => ({
	row: "ENC-23",
	type: applicationJson
})

/**
 * An array is typed by its items (ENC-23), except in 3.2, where an array is `application/json`
 * unless it is a top-level property under encoding by name, which is encoded per item (ENC-24).
 */
const arrayDefault =
	(byName: boolean): ArrayDefault<Facts> =>
	(line, facts) => {
		const items = defaultOfTypes(line, facts.items, nestedArrayDefault).type
		if (line !== "3.2") {
			return { row: "ENC-23", type: items }
		}

		return { row: "ENC-24", type: byName ? items : applicationJson }
	}

/**
 * ENC-17 to ENC-26: the default contentType of a part from the schema of its value; `byName` for a
 * top-level property, which a 3.2 array is encoded per item under (ENC-24).
 */
const defaultFor = (line: SpecLine, facts: Facts, byName: boolean): Default =>
	defaultOfTypes(line, facts, arrayDefault(byName))

type Target =
	| { readonly kind: "position"; readonly index: number }
	| { readonly kind: "property"; readonly name: WireName }

type PropertyTarget = Extract<Target, { readonly kind: "property" }>

interface PlainHeader {
	readonly deprecated: boolean
	readonly name: HeaderName
	readonly required: boolean
	readonly schema: { readonly key: string }
	readonly sensitive: boolean
	readonly serialization: Extract<PartHeaderOutcome, { readonly _tag: "Typed" }>["serialization"]
}

/**
 * A nested part's rule: typed by its style fields where its nested body is a form one (ENC-12),
 * `text/plain` for the pairs the writer sends as a top-level part's are (ENC-40), else by
 * contentType or the table.
 */
interface PlainNested {
	readonly contentType: ReadonlyArray<MediaRange>
	readonly headers: readonly PlainHeader[]
	readonly target: Target
}

interface PlainRule extends PlainNested {
	readonly contentEncoding: ContentEncoding
	readonly nesting: RuleNesting
	readonly nonStandard: NonStandard
	readonly origin: Origin
	readonly rows: ReadonlyArray<RowId>
	readonly sending: PartSending
}

/**
 * One part a rule is built for: where its rule sits (its Encoding Object, else its schema), the
 * Encoding Object it has, if any, its schema (the `true` schema where none describes it) and what the rule applies to.
 */
interface PartInput {
	readonly actual: CanonicalKey
	readonly node: EncodingNode
	readonly schema: ValueSchema<CanonicalKey>
	readonly target: Target
}

interface NamedInput extends PartInput {
	readonly target: PropertyTarget
}

/**
 * A multipart body by its media type (design 6.3): `multipart/form-data`, whose parts are named and
 * whose writer writes each part's `Content-Disposition`; `multipart/mixed`, whose 3.2 parts may be
 * positional (HT:B15); another subtype, whose parts have no names; or a range, which may be any.
 */
type MultipartKind = "formData" | "mixed" | "other" | "range"

const multipartKinds: ReadonlyMap<string, MultipartKind> = new Map<string, MultipartKind>([
	["multipart/form-data", "formData"],
	["multipart/mixed", "mixed"]
])

const multipartKindOf = (base: string): MultipartKind =>
	multipartKinds.get(base) ?? (Str.endsWith("/*")(base) ? "range" : "other")

interface Context {
	readonly graph: SchemaGraph<CanonicalKey>
	readonly line: SpecLine
	readonly resolution: Resolution
	readonly site: BodySite
	readonly useSite: UseSite
}

/**
 * A label as a message quotes it: sanitized, then written as a JSON string.
 */
const quoted = (text: string): string => pipe(text, stripUnsafeText, JSON.stringify)

const targetLabel = (target: Target): string =>
	target.kind === "property" ? target.name : `position ${target.index}`

const contentTypes = (text: string): Option.Option<ReadonlyArray<MediaRange>> => {
	const parts = Arr.map(Str.split(text, ","), (part) => Str.trim(part))

	return Arr.every(parts, isMediaRange) ? Option.some(parts) : Option.none()
}

/** The style keys of an Encoding Object, each with the row that reads its presence (ENC-04 to ENC-06). */
const styleKeyRows = [
	["style", "ENC-04"],
	["explode", "ENC-05"],
	["allowReserved", "ENC-06"]
] as const satisfies ReadonlyArray<readonly [EncodingKey, RowId]>

/** Whether an Encoding Object states a style key, so its style fields apply where its part honors them (ENC-12). */
const statesStyle = (node: EncodingNode): boolean =>
	Arr.some(styleKeyRows, ([key]) => states(node, key))

const styleRows = (node: EncodingNode): ReadonlyArray<RowId> => [
	...Arr.flatMap(styleKeyRows, ([key, row]) => (states(node, key) ? [row] : [])),
	"ENC-13"
]

/**
 * Whether a style-based `multipart/form-data` part is sent the way the multipart writer sends it
 * (ENC-40, Appendix C): `form` with `explode` gives one name and raw value per value, which is one
 * part per value, under no contentType (RFC 7578: `text/plain`). `allowReserved` has no effect on
 * multipart. Other styles and an unexploded `form` join values into one part, which the writer has
 * no input for.
 */
const sendsFormPairs = (serialization: PartStyle): boolean =>
	serialization.style === "form" && serialization.explode

const unsupportedStyle = (input: PartInput, message: string): RefusalText =>
	refusal(
		"ENC-40/unsupported-part-style",
		"appendix-c-using-rfc6570-based-serialization",
		"Encoding style, explode or allowReserved",
		message,
		input.actual,
		"Use style form with explode true, or remove the style fields"
	)

const unsupportedPartStyle = (input: PartInput): RefusalText =>
	unsupportedStyle(
		input,
		`The multipart part ${quoted(targetLabel(input.target))} uses a style that joins its values into one part, which is not supported; the part has no flag.`
	)

/**
 * ENC-40 of a nested part: the writer sends nested parts as form pairs only, so the part that nests
 * it is refused.
 */
const unsupportedNestedStyle = (input: PartInput): RefusalText =>
	unsupportedStyle(
		input,
		`The nested part ${quoted(targetLabel(input.target))} uses a style that joins its values into one, which is not supported; the part that nests it has no flag.`
	)

const styleIgnored = (actual: CanonicalKey): Finding =>
	notice(
		"ENC-12/style-ignored",
		"encoding-style",
		"Encoding style, explode or allowReserved",
		"The specification applies these fields to form-urlencoded and multipart/form-data values only, so they are ignored here.",
		actual
	)

const contentTypeIgnored = (actual: CanonicalKey): Finding =>
	notice(
		"ENC-13/content-type-ignored",
		"fixed-fields-for-rfc6570-style-serialization",
		"Encoding contentType beside style fields",
		"An explicit style, explode or allowReserved makes contentType SHALL be ignored.",
		actual
	)

const invalidContentType = (input: PartInput): RefusalText =>
	plainRefusal(
		"ENC-02/invalid-content-type",
		"encoding-content-type",
		"Encoding contentType",
		`The contentType of ${quoted(targetLabel(input.target))} is not a list of media ranges.`,
		childKey(input.actual, "contentType")
	)

/**
 * D-SCH3: an object part typed as XML would need serialization from its schema and XML Object,
 * which is refused. A scalar part typed as XML is the operator's own text, sent as given.
 */
const schemaDrivenXml = (input: PartInput): RefusalText =>
	refusal(
		"XML-01/schema-driven",
		"xml-object",
		"Multipart part contentType",
		`The multipart part ${quoted(targetLabel(input.target))} is an object typed as XML, which needs serialization from its schema and the XML Object; schema-driven XML is not supported.`,
		childKey(input.actual, "contentType"),
		"Type the part application/json, or make the whole body an XML media type sent from --body-file"
	)

const isXmlType = (range: string): boolean => codecOf(mediaEssence(range)) === "xml"

/**
 * Whether the part's schema is an object: typed `object`, or untyped with declared properties,
 * found through `$ref` and `allOf`.
 */
const isObjectPart = (flat: FlattenedSchema<CanonicalKey>, facts: Facts): boolean =>
	Arr.contains(facts.type, "object") ||
	(facts.type.length === 0 && membersOf(flat).properties.size > 0)

/**
 * A part's type as its contentType or the default table decides it.
 */
interface ContentTyping {
	readonly contentType: ReadonlyArray<MediaRange>
	readonly rows: ReadonlyArray<RowId>
}

/**
 * How a part is sent: by the style fields it gives where they apply (ENC-12, ENC-13), or by its type.
 */
type PartTyping = Data.TaggedEnum<{
	Styled: { readonly rows: ReadonlyArray<RowId>; readonly serialization: PartStyle }
	Typed: ContentTyping
}>

const PartTyping = Data.taggedEnum<PartTyping>()

/**
 * ENC-02 and the ENC-17 to ENC-26 table: the part's contentType when it gives one, else the
 * table's type for its schema.
 */
const contentTyping = (
	line: SpecLine,
	input: PartInput,
	node: EncodingNode,
	facts: Facts,
	byName: boolean
): Result.Result<ContentTyping, RefusalText> => {
	if (node.contentType._tag === "ByTable") {
		const fallback = defaultFor(line, facts, byName)

		return Result.succeed<ContentTyping>({
			contentType: [fallback.type],
			rows: ["ENC-01", fallback.row]
		})
	}

	return Option.match(contentTypes(node.contentType.text), {
		onNone: () => Result.fail(invalidContentType(input)),
		onSome: (contentType) =>
			Result.succeed<ContentTyping>({ contentType, rows: ["ENC-01", "ENC-02"] })
	})
}

/**
 * A multipart part's type: as {@link contentTyping}, and an object part typed as XML is refused
 * (XML-01).
 */
const partContentTyping = (
	line: SpecLine,
	input: PartInput,
	node: EncodingNode,
	flat: FlattenedSchema<CanonicalKey>,
	facts: Facts,
	byName: boolean
): Result.Result<ContentTyping, RefusalText> =>
	Result.flatMap(contentTyping(line, input, node, facts, byName), (typed) =>
		Arr.some(typed.contentType, isXmlType) && isObjectPart(flat, facts)
			? Result.fail(schemaDrivenXml(input))
			: Result.succeed(typed)
	)

/**
 * ENC-12, ENC-13: a part whose style fields apply is sent by them, its contentType ignored;
 * otherwise style fields are ignored and `typed` decides its type.
 */
const typingOf = (
	node: EncodingNode,
	actual: CanonicalKey,
	honorsStyle: boolean,
	typed: () => Result.Result<ContentTyping, RefusalText>
): Step<PartTyping> => {
	const given = statesStyle(node)
	if (given && honorsStyle) {
		return Step.Kept({
			findings: node.contentType._tag === "ByTable" ? [] : [contentTypeIgnored(actual)],
			value: PartTyping.Styled({ rows: ["ENC-01", ...styleRows(node)], serialization: node.style })
		})
	}

	const findings = given ? [styleIgnored(actual)] : []

	return Result.match(typed(), {
		onFailure: (cause) => Step.Refused({ cause, findings }),
		onSuccess: (typing) => Step.Kept({ findings, value: PartTyping.Typed(typing) })
	})
}

interface Headers {
	/**
	 * Whether the rule declares a header besides an ignored `Content-Type` (row ENC-03).
	 */
	readonly declares: boolean
	readonly headers: readonly PlainHeader[]
}

/**
 * Headers the multipart writer writes itself (design 6.3), by their lowercase name:
 * `Content-Transfer-Encoding` always, and `Content-Disposition`, with the part name RFC 7578
 * requires, under `multipart/form-data`.
 */
const writerOwned = (folded: string, formData: boolean): boolean =>
	folded === "content-transfer-encoding" || (formData && folded === "content-disposition")

/**
 * What the writer does with a part's headers: under `multipart/form-data` it writes
 * `Content-Disposition`, and a part it sends base64 must admit base64 in a declared
 * `Content-Transfer-Encoding` (ENC-39).
 */
interface HeaderWriting {
	readonly base64: boolean
	readonly formData: boolean
}

/**
 * ENC-03, ENC-11, ENC-39: the headers of the part `input`, in document order, each typed and
 * serialized as a header parameter (HDR-01). A `Content-Type` entry is ignored, a header the writer
 * owns gets no flag, and a bad name, a header the header parameter path cannot carry or a
 * `Content-Transfer-Encoding` that rules out the part's base64 refuses the part.
 */
const headersOf = Effect.fnUntraced(function* headersOf(
	ctx: Context,
	input: PartInput,
	node: EncodingNode,
	writing: HeaderWriting
): Effect.fn.Return<Step<Headers>> {
	const { resolution } = ctx
	const findings: Finding[] = []
	const kept: PlainHeader[] = []
	let declares = false
	for (const name of Record.keys(node.headers)) {
		const at = childKey(input.actual, "headers", name)
		const folded = Str.toLowerCase(name)
		if (folded === "content-type") {
			findings.push(
				notice(
					"ENC-11/content-type-header-ignored",
					"encoding-headers",
					"Encoding header Content-Type",
					"The specification says a Content-Type entry in headers SHALL be ignored; the part type comes from contentType.",
					at
				)
			)
			continue
		}

		declares = true
		if (!isHeaderName(name)) {
			return Step.Refused({
				cause: plainRefusal(
					"ENC-03/invalid-header-name",
					"encoding-headers",
					"Encoding header name",
					`The header name ${quoted(name)} is not an HTTP field name.`,
					at
				),
				findings
			})
		}

		const conflict =
			writing.base64 && folded === "content-transfer-encoding"
				? transferConflict(ctx, input, name)
				: Option.none()
		if (Option.isSome(conflict)) {
			return Step.Refused({ cause: conflict.value, findings })
		}

		if (writerOwned(folded, writing.formData)) {
			findings.push(
				notice(
					"ENC-03/writer-owned-header",
					"encoding-headers",
					`Encoding header ${name}`,
					`The multipart writer writes ${name} itself, so the declared header gets no flag and is not sent as declared.`,
					at
				)
			)
			continue
		}

		const origin = yield* originOf(at)
		const typed = partHeader(resolution, at, name, origin)
		if (PartHeaderOutcome.$is("Unsupported")(typed)) {
			return Step.Refused({
				cause: refusal(
					"ENC-03/unsupported-part-header",
					"encoding-headers",
					`Encoding header ${name}`,
					`The part header ${name} cannot be sent as a header parameter: ${typed.reason}`,
					at,
					"Describe the header with a schema the header parameter rules accept, or remove it"
				),
				findings
			})
		}

		const marks = yield* headerMarks(resolution, at)
		const header: PlainHeader = {
			deprecated: marks.deprecated,
			name,
			required: marks.required,
			schema: typed.schema,
			sensitive: typed.sensitive,
			serialization: typed.serialization
		}
		kept.push(header)
	}

	return Step.Kept({ findings, value: { declares, headers: kept } })
})

/**
 * ENC-41: a part or a form field goes on the wire under its property's name, so a property or
 * encoding key that is no wire name (empty, or holding a control character; validation refuses a
 * lone surrogate) names nothing the body can send, and its alternative is refused.
 */
const invalidPartName = (name: string, at: CanonicalKey): RefusalText =>
	plainRefusal(
		"ENC-41/invalid-part-name",
		"media-type-encoding",
		"Part name",
		`The part name ${quoted(name)} is empty or contains control characters or lone surrogates.`,
		at
	)

/**
 * The target of the rule of the property `name`, whose rule sits at `at`: ENC-41 when the name is
 * no wire name.
 */
const namedTarget = (name: string, at: CanonicalKey): Result.Result<PropertyTarget, RefusalText> =>
	isWireName(name)
		? Result.succeed({ kind: "property", name })
		: Result.fail(invalidPartName(name, at))

const positionalEntries = (
	node: EncodingNode,
	actual: CanonicalKey,
	members: Members
): readonly PartInput[] =>
	Arr.map(node.prefixEncoding, (child, index): PartInput => ({
		actual: childKey(actual, "prefixEncoding", String(index)),
		node: child,
		schema: positionSchema(members, index),
		target: { index, kind: "position" }
	}))

/**
 * The nested rules' parts: by name (HT:B16, ENC-07), every property of the part's schema in
 * property order, its Encoding Object or else the default table, then each encoding key that names
 * no property; by position, each `prefixEncoding` entry.
 */
const nestedEntries = (
	node: EncodingNode,
	actual: CanonicalKey,
	members: Members
): Result.Result<ReadonlyArray<PartInput>, RefusalText> => {
	const byName = node.encoding
	const properties = states(node, "encoding")
		? Arr.map(Arr.fromIterable(members.properties), ([name, schema]) => {
				const explicit = Record.get(byName, name)
				const at = Option.isNone(explicit) ? schema : childKey(actual, "encoding", name)

				return Result.map(namedTarget(name, at), (target): PartInput => ({
					actual: at,
					node: Option.getOrElse(explicit, () => noEncoding),
					schema: schemaAt(schema),
					target
				}))
			})
		: []
	const undeclared = Arr.map(
		Arr.filter(Record.toEntries(byName), ([name]) => !members.properties.has(name)),
		([name, child]) => {
			const at = childKey(actual, "encoding", name)

			return Result.map(namedTarget(name, at), (target): PartInput => ({
				actual: at,
				node: child,
				schema: anyValue,
				target
			}))
		}
	)

	return Result.map(Result.all([...properties, ...undeclared]), (named) => [
		...named,
		...positionalEntries(node, actual, members)
	])
}

/**
 * The rule of every position after a prefix (`itemEncoding`, ENC-09): those positions are ruled by `rule`, or take no
 * rule of their own.
 */

interface Nesting {
	/**
	 * The nested `itemEncoding`'s rule, after the nested positions (ENC-09).
	 */
	readonly item: LaterPositions<PlainNested>
	readonly nested: readonly PlainNested[]
	readonly rows: ReadonlyArray<RowId>
}

const nestedRows = (node: EncodingNode): ReadonlyArray<RowId> => [
	...(states(node, "encoding") ? (["ENC-07"] as const) : []),
	...(states(node, "prefixEncoding") ? (["ENC-08"] as const) : []),
	...(states(node, "itemEncoding") ? (["ENC-09"] as const) : [])
]

/**
 * Whether an Encoding Object nests: it gives a nested `encoding`, `prefixEncoding` or
 * `itemEncoding`, empty or not.
 */
const nests = (node: EncodingNode): boolean =>
	states(node, "encoding") || states(node, "prefixEncoding") || states(node, "itemEncoding")

const transferAnchor = (line: SpecLine): string =>
	line === "3.2"
		? "content-transfer-encoding-and-contentencoding"
		: "encoding-multipart-media-types"

/**
 * How a part is transferred (ENC-37, ENC-38): base64, which the writer encodes; raw, sent as is,
 * row ENC-37 when it declares an identity encoding; or refused, its declared encoding one no
 * writer sends.
 */
type Transfer = Data.TaggedEnum<{
	Base64: { readonly row: "ENC-37" | "ENC-38" }
	Raw: { readonly rows: ReadonlyArray<"ENC-37"> }
	Refused: { readonly cause: RefusalText }
}>

const Transfer = Data.taggedEnum<Transfer>()

/**
 * Transfer encodings are case-insensitive tokens (RFC 2045 6.1).
 */
const isBase64 = (value: string): boolean => Str.toLowerCase(value) === "base64"

/**
 * The identity encodings of RFC 2045 6.2: the part is not transformed.
 */
const identityEncodings: ReadonlySet<string> = new Set(["7bit", "8bit", "binary"])

const isIdentity = (value: string): boolean => identityEncodings.has(Str.toLowerCase(value))

/**
 * What one schema declares: 3.0 `format: byte` (ENC-38), 3.1+ `contentEncoding` (ENC-37). base64
 * has a writer; an identity encoding sends the part raw, as a 3.0 `format: binary` part is, with no
 * Content-Transfer-Encoding line of its own. Any other `contentEncoding` refuses the part.
 */
const declaredTransfer = (
	line: SpecLine,
	label: string,
	facts: ScalarFacts
): Option.Option<Transfer> => {
	const { form } = facts
	switch (form._tag) {
		case "Binary":
		case "Text": {
			return Option.none()
		}
		case "Byte": {
			return Option.some(Transfer.Base64({ row: "ENC-38" }))
		}
		case "Encoded": {
			return Option.some(encodedTransfer(line, label, form))
		}
	}
}

/**
 * The transfer a 3.1+ `contentEncoding` declares (ENC-37): base64, which the writer encodes; raw for an identity
 * encoding; any other refused.
 */
const encodedTransfer = (
	line: SpecLine,
	label: string,
	declared: { readonly at: CanonicalKey; readonly value: string }
): Transfer => {
	if (isBase64(declared.value)) {
		return Transfer.Base64({ row: "ENC-37" })
	}

	return isIdentity(declared.value)
		? Transfer.Raw({ rows: ["ENC-37"] })
		: Transfer.Refused({
				cause: refusal(
					"ENC-37/unsupported-content-encoding",
					transferAnchor(line),
					"Multipart part contentEncoding",
					`The contentEncoding ${quoted(declared.value)} of ${quoted(label)} is neither base64 nor an identity encoding (binary, 7bit, 8bit), the transfer encodings a part is sent with.`,
					childKey(declared.at, "contentEncoding"),
					"Use contentEncoding base64 or binary, or remove it to send the part as is"
				)
			})
}

/**
 * A part's transfer encoding, from its schema or, for a repeated part, its items; raw when neither
 * declares one.
 */
const transferOf = (line: SpecLine, label: string, facts: Facts): Transfer =>
	pipe(
		declaredTransfer(line, label, facts),
		Option.orElse(() => declaredTransfer(line, label, facts.items)),
		Option.getOrElse(() => Transfer.Raw({ rows: [] }))
	)

/**
 * One nested Encoding Object, or the table default of a nested part that has none (ENC-07 to
 * ENC-09; 3.2 alone nests), typed as a part is: its style fields apply where `styled`, its nested
 * body a form one (ENC-12), and are ignored elsewhere. A nested part has no field to hold a base64
 * transfer encoding, so it is refused rather than sent unencoded, and a part nesting a second
 * level is refused (ENC-16).
 */
const buildNestedRule = Effect.fnUntraced(function* buildNestedRule(
	ctx: Context,
	styled: boolean,
	input: PartInput
): Effect.fn.Return<Step<Result.Result<PlainNested, RefusalText>>> {
	const { node } = input
	const flat = flattenValue(ctx.graph, input.schema)
	const facts = factsOf(ctx.line, ctx.graph, flat)
	const typing = typingOf(node, input.actual, styled, () =>
		partContentTyping(ctx.line, input, node, flat, facts, false)
	)
	if (Step.$is("Refused")(typing)) {
		return typing
	}

	const { findings } = typing
	const label = targetLabel(input.target)
	const transfer = transferOf(ctx.line, label, facts)
	if (Transfer.$is("Refused")(transfer)) {
		return Step.Refused({ cause: transfer.cause, findings })
	}

	if (Transfer.$is("Base64")(transfer)) {
		return Step.Refused({
			cause: plainRefusal(
				`${transfer.row}/nested-transfer-encoding`,
				transferAnchor(ctx.line),
				"Transfer encoding of a nested part",
				`The nested part ${quoted(label)} declares a base64 transfer encoding, which a nested part cannot carry.`,
				input.actual
			),
			findings
		})
	}

	const headers = yield* headersOf(ctx, input, node, { base64: false, formData: false }).pipe(
		Effect.map((step) => after(findings, step))
	)
	if (Step.$is("Refused")(headers)) {
		return headers
	}

	if (nests(node)) {
		return Step.Refused({
			cause: plainRefusal(
				"ENC-16/nesting-too-deep",
				"nested-encoding",
				"Encoding nested more than one level",
				"Nested encoding is supported for one level only.",
				input.actual
			),
			findings: headers.findings
		})
	}

	return Step.Kept({
		findings: headers.findings,
		value: Result.mapBoth(ruleTyping(input, typing.value), {
			onFailure: () => unsupportedNestedStyle(input),
			onSuccess: ({ contentType }) => ({
				contentType,
				headers: headers.value.headers,
				target: input.target
			})
		})
	})
})

/**
 * ENC-07 to ENC-09: one nested level by name and by position, the nested `itemEncoding` the rule
 * of every position after the nested `prefixEncoding` (HT:B16).
 */
const nestingOf = Effect.fnUntraced(function* nestingOf(
	ctx: Context,
	styled: boolean,
	actual: CanonicalKey,
	node: EncodingNode,
	flat: FlattenedSchema<CanonicalKey>
): Effect.fn.Return<Step<Result.Result<Nesting, RefusalText>>> {
	const members = membersOf(flat)
	const entries = nestedEntries(node, actual, members)
	if (Result.isFailure(entries)) {
		return Step.Refused({ cause: entries.failure, findings: [] })
	}

	const nested = yield* allSteps(entries.success, (input) => buildNestedRule(ctx, styled, input))
	if (Step.$is("Refused")(nested)) {
		return nested
	}

	const noItem: Result.Result<LaterPositions<PlainNested>, RefusalText> = Result.succeed(
		defaultRule
	)
	const { later } = node
	const item =
		later._tag === "DefaultRule"
			? Step.Kept({ findings: [], value: noItem })
			: yield* Effect.map(
					buildNestedRule(ctx, styled, {
						actual: childKey(actual, "itemEncoding"),
						node: later.rule,
						schema: members.items,
						target: { index: node.prefixEncoding.length, kind: "position" }
					}),
					(step) =>
						mapStep(
							step,
							Result.map((rule): LaterPositions<PlainNested> => ({ _tag: "ItemRule", rule }))
						)
				)

	return mapStep(after(nested.findings, item), (built) =>
		Result.map(
			Result.all({ item: built, nested: Result.all(nested.value) }),
			({ item: itemRule, nested: rules }) => ({
				item: itemRule,
				nested: rules,
				rows: nestedRows(node)
			})
		)
	)
})

/**
 * A header schema's `const` or `enum` admits base64 when it constrains no value or lists base64 among its strings.
 */
const admitsBase64 = (constraint: Constraint): boolean =>
	Option.match(constrainedValues(constraint), {
		onNone: () => true,
		onSome: (values) => Arr.some(Arr.filter(values, Predicate.isString), isBase64)
	})

/**
 * ENC-39: the declared Content-Transfer-Encoding header `name` of a part sent base64 conflicts with
 * it when its schema rules base64 out: at the first schema object of its walk whose `const` or
 * `enum` admits no base64, else at the first `false` schema the walk meets.
 */
const transferConflict = (
	ctx: Context,
	input: PartInput,
	name: string
): Option.Option<RefusalText> => {
	const header = follow(ctx.resolution, childKey(input.actual, "headers", name))
	const flat = flattenSchema(ctx.graph, childKey(header, "schema"))
	const keyword = Arr.findFirst(flat.nodes, ({ at, keywords }) =>
		Option.map(
			Arr.findFirst(["const", "enum"] as const, (field) => !admitsBase64(keywords[field])),
			(field) => childKey(at, field)
		)
	)

	return pipe(
		keyword,
		Option.orElse(() =>
			Arr.findFirst(flat.stops, (stop) =>
				Stop.$is("False")(stop) ? Option.some(stop.at) : Option.none()
			)
		),
		Option.map((at) =>
			refusal(
				"ENC-39/conflicting-transfer-encoding",
				transferAnchor(ctx.line),
				"Encoding header Content-Transfer-Encoding",
				`The Content-Transfer-Encoding schema of ${quoted(targetLabel(input.target))} does not admit base64, the transfer encoding its schema declares.`,
				at,
				"Remove the header, or let its schema admit base64"
			)
		)
	)
}

/**
 * What a top-level part's typing puts on its rule.
 */
/**
 * ENC-40: a style the writer sends is sent as name and raw value pairs, one part per value, under `text/plain`, so the
 * part's rule is that type, as a typed part's is its own; any other style refuses the part alone, which no rule
 * carries.
 */
const ruleTyping = (
	input: PartInput,
	typing: PartTyping
): Result.Result<ContentTyping, RefusalText> =>
	PartTyping.$match(typing, {
		Styled: ({ rows, serialization }) =>
			sendsFormPairs(serialization)
				? Result.succeed<ContentTyping>({ contentType: [textPlain], rows: [...rows, "ENC-40"] })
				: Result.fail(unsupportedPartStyle(input)),
		Typed: (typed) => Result.succeed<ContentTyping>(typed)
	})

/**
 * A top-level part's rule, or ENC-40's refusal of a style the writer cannot send, its own or a nested part's, which
 * refuses the part alone and holds no rule.
 */
type BuiltRule = Data.TaggedEnum<{
	Usable: { readonly rule: PlainRule }
	UnsupportedStyle: { readonly cause: RefusalText }
}>

const BuiltRule = Data.taggedEnum<BuiltRule>()

/**
 * Whether style fields apply to the parts a part nests (ENC-12): its one contentType is
 * form-urlencoded or `multipart/form-data`.
 */
const nestsStyled = ([only, ...more]: ReadonlyArray<MediaRange>): boolean =>
	only !== undefined &&
	more.length === 0 &&
	(codecOf(mediaEssence(only)) === "form" || multipartKindOf(mediaEssence(only)) === "formData")

/**
 * One top-level Encoding Object of a `kind` body, or the table default of a part that has none, as
 * a rule (design 2.2): its typing, transfer encoding, headers and nested level, the first refusal
 * refusing it. Style fields apply to a form-data part on 3.1 and 3.2 (ENC-12). `nested` is present
 * whenever the part nests, so an item rule alone still marks it, and `nestedItem` holds the nested
 * `itemEncoding`'s rule (ENC-09).
 */
const buildRule = Effect.fnUntraced(function* buildRule(
	ctx: Context,
	kind: MultipartKind,
	input: PartInput
): Effect.fn.Return<Step<BuiltRule>> {
	const { node } = input
	const flat = flattenValue(ctx.graph, input.schema)
	const facts = factsOf(ctx.line, ctx.graph, flat)
	const formData = kind === "formData"
	const typing = typingOf(node, input.actual, formData && ctx.line !== "3.0", () =>
		partContentTyping(ctx.line, input, node, flat, facts, input.target.kind === "property")
	)
	if (Step.$is("Refused")(typing)) {
		return typing
	}

	const transfer = transferOf(ctx.line, targetLabel(input.target), facts)
	if (Transfer.$is("Refused")(transfer)) {
		return Step.Refused({ cause: transfer.cause, findings: typing.findings })
	}

	const base64 = Transfer.$is("Base64")(transfer)
	const headers = yield* headersOf(ctx, input, node, { base64, formData }).pipe(
		Effect.map((step) => after(typing.findings, step))
	)
	if (Step.$is("Refused")(headers)) {
		return headers
	}

	const typed = ruleTyping(input, typing.value)
	const nesting = yield* nestingOf(
		ctx,
		Result.isSuccess(typed) && nestsStyled(typed.success.contentType),
		input.actual,
		node,
		flat
	).pipe(Effect.map((step) => after(headers.findings, step)))
	if (Step.$is("Refused")(nesting)) {
		return nesting
	}

	const usable = Result.all([typed, nesting.value])
	if (Result.isFailure(usable)) {
		return Step.Kept({
			findings: nesting.findings,
			value: BuiltRule.UnsupportedStyle({ cause: usable.failure })
		})
	}

	const [content, { item, nested, rows }] = usable.success
	const rule: PlainRule = {
		contentType: content.contentType,
		headers: headers.value.headers,
		nonStandard: strict,
		origin: yield* originOf(input.actual),
		rows: sorted([
			...content.rows,
			...rows,
			...(headers.value.declares ? (["ENC-03"] as const) : []),
			...(base64 ? [transfer.row] : transfer.rows)
		]),
		sending: byType,
		target: input.target,
		contentEncoding: base64 ? "base64" : "identity",
		nesting:
			item._tag === "ItemRule"
				? { _tag: "NestsWithItems", item: item.rule, rules: nested }
				: nested.length > 0
					? { _tag: "Nests", rules: nested }
					: unnested
	}

	return Step.Kept({ findings: nesting.findings, value: BuiltRule.Usable({ rule }) })
})

/** What normalizing one media type of a body gave: its alternative, or none, and the findings either way. */
type AlternativeResult =
	| Readonly<{ _tag: "Kept"; alternative: MediaAlternative; findings: readonly Finding[] }>
	| Readonly<{ _tag: "Stopped"; findings: readonly Finding[] }>

const stopAlternative = (findings: readonly Finding[]): AlternativeResult => ({
	_tag: "Stopped",
	findings
})

/**
 * Every line reports `SCH-13`, 3.0 included: reporting `S30-24` for 3.0 would change its diagnostics.
 */
const extraFieldsRefusal = (at: CanonicalKey): Finding =>
	Finding.ElementRefusal(
		refusal(
			"SCH-13/multipart-extra-fields",
			"json-schema-keywords",
			"Multipart schema additionalProperties",
			"A schema-valued additionalProperties on a multipart body root would add parts the declared properties do not name.",
			at,
			"D-ENC1 decides extra multipart fields; until then this map is refused and the declared parts stay"
		)
	)

const encodingIgnored = (line: SpecLine, at: CanonicalKey): Finding =>
	line === "3.2"
		? notice(
				"MED-14/encoding-ignored",
				"encoding-usage-and-restrictions",
				"Media type encoding fields",
				"Encoding fields SHALL be ignored for media types other than multipart and form-urlencoded.",
				at
			)
		: notice(
				"MED-10/encoding-ignored",
				"media-type-encoding",
				"Media type encoding",
				"The encoding field applies to multipart and form-urlencoded request bodies only, so it is ignored here.",
				at
			)

/**
 * D-OC5: a Media Type description has no use in a generated CLI, so it is ignored.
 */
const descriptionIgnored = (at: CanonicalKey): Finding =>
	notice(
		"MED-09/description-ignored",
		"media-type-object",
		"Media type description",
		"The description of a media type is not used, so it is ignored here.",
		at
	)

/**
 * MED-26: a form-data body is a set of named parts, so an array of name/value objects has no part
 * flags to fill and every run would fail.
 */
const arrayFormData = (at: CanonicalKey): RefusalText =>
	refusal(
		"MED-26/array-form-data",
		"encoding-multipart-media-types",
		"Multipart form-data array body",
		"A multipart/form-data body whose schema is an array has no named parts to send, so the media type is refused.",
		at,
		"Describe the body as an object whose properties are the parts"
	)

/**
 * MED-25: a multipart type other than form-data sends unnamed ordered parts, and correlating them
 * with an object's properties by a Content-Disposition name is a MAY this generator does not offer.
 */
const unnamedParts = (line: SpecLine, at: CanonicalKey): RefusalText =>
	refusal(
		"MED-25/unnamed-parts",
		line === "3.2" ? "additional-encoding-approaches" : "encoding-multipart-media-types",
		"Multipart object body other than form-data",
		"This multipart type sends unnamed parts in order, which the object schema's named properties do not map to, so the media type is refused.",
		at,
		line === "3.2"
			? "Use multipart/form-data, or describe the parts in order with an array schema"
			: "Use multipart/form-data"
	)

interface Media {
	readonly home: CanonicalKey
	readonly node: MediaNode
}

const readMedia = (
	resolution: Resolution,
	mediaSite: CanonicalKey
): Effect.Effect<Media, BodyNotReadable> => {
	const home = follow(resolution, mediaSite)

	return nodeIn(resolution, home).pipe(
		Effect.flatMap((json) => Effect.fromResult(mediaTypeObject(json))),
		Effect.mapBoth({
			onFailure: () =>
				new BodyNotReadable({ pointer: mediaSite.pointer, reason: "media-type-not-an-object" }),
			onSuccess: (node) => ({ home, node })
		})
	)
}

/**
 * The schemas of an alternative its codec reads, each at its place: none of an XML body, which is
 * opaque, so its schema is never consulted (design 6.3, D-SCH3).
 */
interface SchemaSite {
	readonly at: CanonicalKey
	readonly field: "itemSchema" | "schema"
}

const schemaSitesOf = (codec: Codec, media: Media): ReadonlyArray<SchemaSite> =>
	codec === "xml"
		? []
		: Arr.flatMap(["schema", "itemSchema"] as const, (field): ReadonlyArray<SchemaSite> =>
				mediaStates(media.node, field) ? [{ at: childKey(media.home, field), field }] : []
			)

/** Whether the codec reads the alternative's `field`. */
const readsField = (sites: ReadonlyArray<SchemaSite>, field: SchemaSite["field"]): boolean =>
	Arr.some(sites, (site) => site.field === field)

const alternativeRows = (
	line: SpecLine,
	codec: Codec,
	node: MediaNode,
	sites: ReadonlyArray<SchemaSite>
): ReadonlyArray<RowId> => {
	const schema = readsField(sites, "schema")
	const itemSchema = readsField(sites, "itemSchema")

	return sorted([
		"MED-01",
		...(schema ? (["MED-02"] as const) : []),
		...(itemSchema ? (["MED-03"] as const) : []),
		...(mediaStates(node, "encoding") ? (["MED-06"] as const) : []),
		...(mediaStates(node, "prefixEncoding") ? (["MED-07"] as const) : []),
		...(mediaStates(node, "itemEncoding") ? (["MED-08"] as const) : []),
		...(schema || itemSchema ? [] : ([line === "3.0" ? "RQB-10" : "RQB-09"] as const)),
		...(codec === "form" ? ([line === "3.2" ? "ENC-28" : "ENC-27", "ENC-29"] as const) : [])
	])
}

/**
 * The part rules of an alternative, or its drop, every finding then placed: a refusal that drops
 * it is reported at its media type.
 */
type Parts = Data.TaggedEnum<{
	Dropped: { readonly findings: readonly Finding[] }
	Kept: {
		readonly encoding: readonly PlainRule[]
		readonly findings: readonly Finding[]
		readonly item: LaterPositions<PlainRule>
		readonly prefixEncoding: readonly PlainRule[]
		/**
		 * The properties refused at `field` scope, in property order (design 8.5).
		 */
		readonly refusedFields: ReadonlyArray<WireName>
	}
}>

const Parts = Data.taggedEnum<Parts>()

/**
 * A dropped alternative with what it reported: it sends nothing, so no entry of it is sent in the
 * bracket convention or as a scalar pair, and its author-choice notices go with it (design 8.4,
 * 8.5 rule 7).
 */
const droppedParts = (findings: readonly Finding[]): Parts =>
	Parts.Dropped({
		findings: Arr.filter(findings, (finding) => !Finding.$is("AuthorChoice")(finding))
	})

/**
 * The alternative of the media type `home` dropped by `cause`, after `findings`.
 */
const dropped = (home: CanonicalKey, findings: readonly Finding[], cause: RefusalText): Parts =>
	droppedParts([...findings, dropAt(home, cause)])

/**
 * The schema-valued additionalProperties of a multipart root, found through `$ref` and `allOf`.
 */
const extraFields = (flat: FlattenedSchema<CanonicalKey>): readonly Finding[] => {
	const found = Arr.findFirst(
		flat.nodes,
		({ keywords }) => keywords.additionalProperties._tag === "Schema"
	)

	return Option.match(found, {
		onNone: () => [],
		onSome: ({ at }) => [extraFieldsRefusal(childKey(at, "additionalProperties"))]
	})
}

/**
 * ENC-33 and MED-13: a multipart body this line cannot read at all.
 */
const partsBlocker = (line: SpecLine, media: Media): Option.Option<RefusalText> => {
	const { home, node } = media
	const positional = mediaStates(node, "prefixEncoding") || mediaStates(node, "itemEncoding")
	if (!mediaStates(node, "schema") && line !== "3.2") {
		return Option.some(
			plainRefusal(
				"ENC-33/missing-schema",
				"encoding-multipart-media-types",
				"Multipart media type without a schema",
				"A multipart body REQUIRES a schema in this OpenAPI line.",
				home
			)
		)
	}

	return line === "3.2" && mediaStates(node, "encoding") && positional
		? Option.some(
				plainRefusal(
					"MED-13/encoding-with-positional",
					"media-type-encoding",
					"Media type encoding with prefixEncoding or itemEncoding",
					"encoding MUST NOT appear with prefixEncoding or itemEncoding.",
					home
				)
			)
		: Option.none()
}

/**
 * MED-11 refuses an encoding key that names no property; MED-12 (3.2) ignores it with a notice.
 */
const unknownKeys = (
	line: SpecLine,
	media: Media,
	members: Members
): Result.Result<readonly Finding[], RefusalText> => {
	const declared = members.properties
	const findings: Finding[] = []
	for (const name of Record.keys(media.node.encoding)) {
		const actual = childKey(media.home, "encoding", name)
		if (!declared.has(name) && line !== "3.2") {
			return Result.fail(
				plainRefusal(
					"MED-11/unknown-property",
					"media-type-encoding",
					"Media type encoding key",
					`The encoding key ${quoted(name)} is not a property of the schema.`,
					actual
				)
			)
		}

		if (!declared.has(name)) {
			findings.push(
				notice(
					"MED-12/absent-property-ignored",
					"encoding-by-name",
					"Media type encoding key",
					`The encoding key ${quoted(name)} names no schema property, so it is ignored.`,
					actual
				)
			)
		}
	}

	return Result.succeed(findings)
}

/**
 * One input per declared property in document order, with its Encoding Object when it has one.
 */
const propertyInputs = (
	media: Media,
	members: Members
): Result.Result<ReadonlyArray<NamedInput>, RefusalText> => {
	const byName = media.node.encoding

	return Result.all(
		Arr.map(Arr.fromIterable(members.properties), ([name, schema]) => {
			const explicit = Record.get(byName, name)
			const actual = Option.isNone(explicit) ? schema : childKey(media.home, "encoding", name)

			return Result.map(namedTarget(name, actual), (target): NamedInput => ({
				actual,
				node: Option.getOrElse(explicit, () => noEncoding),
				schema: schemaAt(schema),
				target
			}))
		})
	)
}

/**
 * The top-level parts of a multipart body: its declared properties, then its positions, then its
 * item rule, which applies after the positions.
 */
interface PartInputs {
	readonly item: LaterPositions<PartInput>
	readonly prefix: readonly PartInput[]
	readonly properties: readonly NamedInput[]
}

/**
 * One input per declared property, then per position, then the item rule. A 3.2 positional
 * `multipart/mixed` body (HT:B15) gives every `prefixItems` position a rule, its Encoding Object or
 * else the default table, and `items` or `itemSchema` an item rule; elsewhere only the declared
 * `prefixEncoding` entries and `itemEncoding` become rules.
 */
const partInputs = (
	line: SpecLine,
	media: Media,
	members: Members,
	kind: MultipartKind
): Result.Result<PartInputs, RefusalText> => {
	const { home, node } = media
	const prefix = line === "3.2" ? node.prefixEncoding : []
	const later: LaterPositions<EncodingNode> = line === "3.2" ? node.later : defaultRule
	const positional = line === "3.2" && kind === "mixed"
	const count = positional ? Math.max(prefix.length, members.prefixItems.length) : prefix.length
	const positions = Array.from({ length: count }, (_, index): PartInput => {
		const entry = prefix[index]
		const schema = positionSchema(members, index)

		return {
			actual:
				entry === undefined && schema._tag === "At"
					? schema.at
					: childKey(home, "prefixEncoding", String(index)),
			node: entry ?? noEncoding,
			schema,
			target: { index, kind: "position" }
		}
	})
	const itemSchema = mediaStates(node, "itemSchema")
		? schemaAt(childKey(home, "itemSchema"))
		: members.items
	const defaulted = positional && itemSchema._tag === "At"

	return Result.map(propertyInputs(media, members), (properties) => ({
		item:
			later._tag === "DefaultRule" && !defaulted
				? defaultRule
				: {
						_tag: "ItemRule",
						rule: {
							actual:
								later._tag === "DefaultRule" && itemSchema._tag === "At"
									? itemSchema.at
									: childKey(home, "itemEncoding"),
							node: later._tag === "DefaultRule" ? noEncoding : later.rule,
							schema: itemSchema,
							target: { index: count, kind: "position" }
						}
					},
		prefix: positions,
		properties
	}))
}

/**
 * An array root: typed array, or item schemas with no declared properties.
 */
const isArrayBody = (flat: FlattenedSchema<CanonicalKey>, members: Members): boolean =>
	(members.properties.size === 0 &&
		(members.items._tag === "At" || members.prefixItems.length > 0)) ||
	Arr.contains(flat.types, "array")

/**
 * An object root: not an array body, and typed object or with declared properties.
 */
const isObjectBody = (flat: FlattenedSchema<CanonicalKey>, members: Members): boolean =>
	!isArrayBody(flat, members) && (members.properties.size > 0 || Arr.contains(flat.types, "object"))

/**
 * What a top-level part's rule comes to under the property rules (design 8.5 rules 2, 3 and 11):
 * accepted; refused by a cause its property can carry at `field` scope, which drops the alternative
 * when the property is required; or refused by a cause that drops the alternative whatever the
 * requirement. Either way with the findings it reported before.
 */
type PartOutcome = Data.TaggedEnum<{
	Accepted: { readonly findings: readonly Finding[]; readonly rule: PlainRule }
	Dropping: { readonly cause: RefusalText; readonly findings: readonly Finding[] }
	Refusable: {
		readonly cause: RefusalText
		readonly findings: readonly Finding[]
		readonly input: NamedInput
	}
}>

const PartOutcome = Data.taggedEnum<PartOutcome>()

const acceptedRules = (outcomes: readonly PartOutcome[]): readonly PlainRule[] =>
	Arr.flatMap(outcomes, (outcome) => (PartOutcome.$is("Accepted")(outcome) ? [outcome.rule] : []))

/**
 * An alternative's parts once settled: what they report, and the properties refused at `field`
 * scope, in part order (design 8.5).
 */
interface SettledParts {
	readonly findings: readonly Finding[]
	readonly refusedFields: ReadonlyArray<WireName>
}

/**
 * Design 8.5 rules 2, 3 and 11, once over every part of the alternative of the media type `home`:
 * a part refused by a cause no field carries, or a refused property `requirement` counts as
 * required, drops the alternative, the failure, with every part's refusal reported at `home`;
 * otherwise each refused property is refused at `field` scope and the alternative keeps the rest.
 */
const settleParts = (
	home: CanonicalKey,
	requirement: Requirement,
	outcomes: readonly PartOutcome[]
): Result.Result<SettledParts, readonly Finding[]> => {
	const drops = Arr.some(
		outcomes,
		PartOutcome.$match({
			Accepted: () => false,
			Dropping: () => true,
			Refusable: ({ input }) => isRequired(requirement, input.target.name)
		})
	)
	const findings = Arr.flatMap(
		outcomes,
		PartOutcome.$match({
			Accepted: ({ findings: before }) => before,
			Dropping: ({ cause, findings: before }) => [...before, dropAt(home, cause)],
			Refusable: ({ cause, findings: before, input }) => [
				...before,
				drops ? dropAt(home, cause) : fieldAt(input.actual, cause, input.target.name)
			]
		})
	)

	return drops
		? Result.fail(findings)
		: Result.succeed({
				findings,
				refusedFields: Arr.flatMap(outcomes, (outcome) =>
					PartOutcome.$is("Refusable")(outcome) ? [outcome.input.target.name] : []
				)
			})
}

/**
 * A multipart property's rule: ENC-40 refuses the part alone, so its property can be refused at
 * `field` scope; any other refusal drops the alternative.
 */
const propertyOutcome = (input: NamedInput, step: Step<BuiltRule>): PartOutcome =>
	Step.$is("Refused")(step)
		? PartOutcome.Dropping({ cause: step.cause, findings: step.findings })
		: BuiltRule.$match(step.value, {
				Usable: ({ rule }) => PartOutcome.Accepted({ findings: step.findings, rule }),
				UnsupportedStyle: ({ cause }) =>
					PartOutcome.Refusable({ cause, findings: step.findings, input })
			})

/**
 * A position's rule: a position has no name to refuse at `field` scope, so its ENC-40 refusal, as
 * any other refusal, drops the alternative.
 */
const positionOutcome = (step: Step<BuiltRule>): PartOutcome =>
	Step.$is("Refused")(step)
		? PartOutcome.Dropping({ cause: step.cause, findings: step.findings })
		: BuiltRule.$match(step.value, {
				Usable: ({ rule }) => PartOutcome.Accepted({ findings: step.findings, rule }),
				UnsupportedStyle: ({ cause }) => PartOutcome.Dropping({ cause, findings: step.findings })
			})

const multipartParts = Effect.fnUntraced(function* multipartParts(
	ctx: Context,
	media: Media,
	kind: MultipartKind
): Effect.fn.Return<Parts> {
	const { line } = ctx
	const { home } = media
	const blocker = partsBlocker(line, media)
	if (Option.isSome(blocker)) {
		return dropped(home, [], blocker.value)
	}

	const schema = childKey(home, "schema")
	const flat = flattenValue(
		ctx.graph,
		mediaStates(media.node, "schema") ? schemaAt(schema) : anyValue
	)
	const members = membersOf(flat)
	if (kind === "formData" && isArrayBody(flat, members)) {
		return dropped(home, [], arrayFormData(home))
	}

	if ((kind === "mixed" || kind === "other") && isObjectBody(flat, members)) {
		return dropped(home, [], unnamedParts(line, schema))
	}

	const extra = extraFields(flat)
	const keys = unknownKeys(line, media, members)
	if (Result.isFailure(keys)) {
		return dropped(home, extra, keys.failure)
	}

	const before = [...extra, ...keys.success]
	const inputs = partInputs(line, media, members, kind)
	if (Result.isFailure(inputs)) {
		return dropped(home, before, inputs.failure)
	}

	const { item, prefix, properties } = inputs.success
	const positionOf = (input: PartInput) => Effect.map(buildRule(ctx, kind, input), positionOutcome)
	const named = yield* Effect.forEach(properties, (input) =>
		Effect.map(buildRule(ctx, kind, input), (step) => propertyOutcome(input, step))
	)
	const positions = yield* Effect.forEach(prefix, positionOf)
	const items = yield* Effect.forEach(item._tag === "ItemRule" ? [item.rule] : [], positionOf)
	const settled = settleParts(home, requirementOf(flat), [...named, ...positions, ...items])
	if (Result.isFailure(settled)) {
		return droppedParts([...before, ...settled.failure])
	}

	return Parts.Kept({
		encoding: acceptedRules(named),
		findings: [...before, ...settled.success.findings],
		item: Option.match(Arr.head(acceptedRules(items)), {
			onNone: (): LaterPositions<PlainRule> => defaultRule,
			onSome: (rule): LaterPositions<PlainRule> => ({ _tag: "ItemRule", rule })
		}),
		prefixEncoding: acceptedRules(positions),
		refusedFields: settled.success.refusedFields
	})
})

const multipartOnly = (code: string, anchor: string, field: string, at: CanonicalKey): Finding =>
	notice(
		code,
		anchor,
		`Encoding ${field} under form-urlencoded`,
		`The ${field} field applies to multipart media types only, so it is ignored for form-urlencoded.`,
		at
	)

/**
 * Fields a form value has no use for, in pointer order: part headers (ENC-11) and nested encoding
 * (ENC-07 to ENC-09).
 */
const formIgnored = (node: EncodingNode, actual: CanonicalKey): readonly Finding[] =>
	Arr.flatMap(
		[
			["encoding", "ENC-07/nested-encoding-ignored", "encoding-encoding"],
			["headers", "ENC-11/headers-ignored", "encoding-headers"],
			["itemEncoding", "ENC-09/item-encoding-ignored", "encoding-item-encoding"],
			["prefixEncoding", "ENC-08/prefix-encoding-ignored", "encoding-prefix-encoding"]
		] as const,
		([key, code, anchor]) =>
			states(node, key) ? [multipartOnly(code, anchor, key, childKey(actual, key))] : []
	)

const formContentTypeRefusal = (input: PartInput, expected: string): RefusalText =>
	refusal(
		"ENC-02/form-content-type",
		"encoding-content-type",
		"Encoding contentType under form-urlencoded",
		`The contentType of ${quoted(targetLabel(input.target))} differs from ${expected}, the type a form value is sent as.`,
		childKey(input.actual, "contentType"),
		`Remove contentType, or set it to ${expected}`
	)

const compoundNested = (input: PartInput): RefusalText =>
	refusal(
		"PRM-27/compound-nested",
		"style-values",
		"Encoding style deepObject under form-urlencoded",
		`The deepObject value of ${quoted(targetLabel(input.target))} has nested objects or arrays, which the specification does not define.`,
		input.actual,
		"Set nonStandard.deepObjectBrackets in the author config to send it in the bracket convention"
	)

const bracketChoice = (input: PartInput): Finding =>
	Finding.AuthorChoice({
		anchor: "style-values",
		at: input.actual,
		code: bracketChoiceCode,
		element: "Encoding style deepObject under form-urlencoded",
		message: `The author config sends the nested deepObject value of ${quoted(targetLabel(input.target))} in the bracket convention, which the specification does not define.`,
		related: []
	})

const scalarChoice = (input: PartInput): Finding =>
	Finding.AuthorChoice({
		anchor: "style-values",
		at: input.actual,
		code: scalarChoiceCode,
		element: "Encoding style deepObject under form-urlencoded",
		message: `The author config sends a scalar deepObject value of ${quoted(targetLabel(input.target))} as name=value, which the specification does not define.`,
		related: []
	})

/**
 * The scalar switch's decision for a form deepObject entry, by the query parameter rule (design
 * 6.1 Scalar switch); `Strict` for any other style.
 */
const scalarCoverOf = (ctx: Context, input: PartInput, serialization: PartStyle): ScalarCover =>
	serialization.style !== "deepObject" || input.schema._tag === "AnyValue"
		? "strict"
		: scalarCover(ctx.resolution, input.schema.at, ctx.site.nonStandard)

/**
 * The query style table's refusal for a form property's explicit style fields (design 6.3, through
 * the parameter rule `formStyleRefusal`), placed at the Encoding entry; it drops the alternative.
 */
const styleRefusalOf = (
	ctx: Context,
	input: PartInput,
	serialization: PartStyle
): Option.Option<RefusalText> =>
	Option.map(formStyleRefusal(ctx.resolution, input.schema, serialization), (found) => ({
		advice: found.advice,
		anchor: found.anchor,
		at: input.actual,
		code: found.code,
		element: "Encoding style under form-urlencoded",
		message: found.message,
		related: []
	}))

/**
 * ENC-12 (design D-OC14): a 3.0 or 3.1 form deepObject with explode false or omitted is exploded,
 * as STY-26 is for a parameter, with that row's notice text.
 */
const deepObjectExplode = (
	line: SpecLine,
	serialization: PartStyle,
	actual: CanonicalKey
): readonly Finding[] =>
	line !== "3.2" && serialization.style === "deepObject" && !serialization.explode
		? [
				notice(
					"ENC-12/explode-no-effect",
					"encoding-explode",
					"Encoding deepObject explode",
					deepObjectExplodeText,
					actual
				)
			]
		: []

/**
 * What PRM-27 does to one form rule: nothing, refuse its alternative (strict), or mark it for the
 * bracket convention (the author config's switch, never defaulted or inferred).
 */
type DeepObjectAction = "mark" | "none" | "refuse"

const deepObjectOf = (
	ctx: Context,
	flat: FlattenedSchema<CanonicalKey>,
	serialization: PartStyle
): DeepObjectAction => {
	if (serialization.style !== "deepObject" || !isNested(ctx.graph, flat)) {
		return "none"
	}

	return ctx.site.nonStandard.deepObjectBrackets ? "mark" : "refuse"
}

/**
 * What PRM-27 does to one form rule once the scalar switch has decided: its covered branches
 * (refused when a nested branch or member union is uncovered, marked when the bracket switch covers
 * a nested one), or the strict nested test.
 */
const coveredDeepObject = (
	ctx: Context,
	flat: FlattenedSchema<CanonicalKey>,
	serialization: PartStyle,
	cover: ScalarCover
): DeepObjectAction => {
	switch (cover) {
		case "scalars": {
			return "none"
		}
		case "scalarsAndNested": {
			return "mark"
		}
		case "strict": {
			return deepObjectOf(ctx, flat, serialization)
		}
		case "uncovered": {
			return "refuse"
		}
	}
}

/**
 * A form value without style fields is sent by the default table, so an explicit contentType is
 * kept only when it names the table's type, which changes nothing on the wire.
 */
const formContentTyping = (
	line: SpecLine,
	input: PartInput,
	node: EncodingNode,
	facts: Facts
): Result.Result<ContentTyping, RefusalText> =>
	Result.flatMap(contentTyping(line, input, node, facts, true), (typed) => {
		if (node.contentType._tag === "ByTable") {
			return Result.succeed(typed)
		}

		const fallback = defaultFor(line, facts, true)
		const [given] = typed.contentType

		return typed.contentType.length !== 1 ||
			pipe(given, UndefinedOr.map(Str.toLowerCase)) !== fallback.type
			? Result.fail(formContentTypeRefusal(input, fallback.type))
			: Result.succeed({ ...typed, rows: [...typed.rows, fallback.row] })
	})

/**
 * One form property's rule. Style fields apply on every line (ENC-12; 3.0 per ENC-14); without
 * them the value is typed by {@link formContentTyping}. Style fields the query style table marks
 * not applicable refuse the alternative (STY-17 to STY-24, PRM-27), and a deepObject over a nested
 * value refuses it unless the author config opts into brackets (PRM-27).
 */
const formRule = Effect.fnUntraced(function* formRule(
	ctx: Context,
	input: NamedInput
): Effect.fn.Return<Step<PlainRule>> {
	const { node } = input
	const flat = flattenValue(ctx.graph, input.schema)
	const facts = factsOf(ctx.line, ctx.graph, flat)
	const typing = typingOf(node, input.actual, true, () =>
		formContentTyping(ctx.line, input, node, facts)
	)
	if (Step.$is("Refused")(typing)) {
		return typing
	}

	const lineRows = ctx.line === "3.0" ? (["ENC-14"] as const) : []
	const ignored = formIgnored(node, input.actual)
	if (PartTyping.$is("Typed")(typing.value)) {
		const { contentType, rows } = typing.value

		return Step.Kept({
			findings: [...typing.findings, ...ignored],
			value: {
				contentEncoding: "identity",
				contentType,
				headers: [],
				nesting: unnested,
				nonStandard: strict,
				origin: yield* originOf(input.actual),
				rows: sorted([...rows, ...lineRows]),
				sending: byType,
				target: input.target
			}
		})
	}

	/**
	 * Under the scalar switch the branch walk decides a deepObject entry the strict object test
	 * would refuse; the style table refuses nothing else for deepObject (design 6.1 Scalar switch).
	 */
	const { rows, serialization } = typing.value
	const cover = scalarCoverOf(ctx, input, serialization)
	const inapplicable =
		cover === "strict" ? styleRefusalOf(ctx, input, serialization) : Option.none()
	if (Option.isSome(inapplicable)) {
		return Step.Refused({ cause: inapplicable.value, findings: typing.findings })
	}

	const deepObject = coveredDeepObject(ctx, flat, serialization, cover)
	if (deepObject === "refuse") {
		return Step.Refused({ cause: compoundNested(input), findings: typing.findings })
	}

	const marked = deepObject === "mark"
	const covered = cover === "scalars" || cover === "scalarsAndNested"

	return Step.Kept({
		findings: [
			...typing.findings,
			...(marked ? [bracketChoice(input)] : []),
			...(covered ? [scalarChoice(input)] : []),
			...deepObjectExplode(ctx.line, serialization, input.actual),
			...ignored
		],
		value: {
			contentEncoding: "identity",
			contentType: [],
			headers: [],
			nesting: unnested,
			nonStandard: { deepObjectBrackets: marked, deepObjectScalars: covered },
			origin: yield* originOf(input.actual),
			rows: sorted([...rows, "ENC-12", ...lineRows]),
			sending: { _tag: "ByStyle", style: serialization },
			target: input.target
		}
	})
})

/**
 * Positional encoding applies to multipart only (MED-07, MED-08), so a form alternative ignores it.
 */
const formPositional = (media: Media): readonly Finding[] =>
	Arr.flatMap(
		[
			["itemEncoding", "MED-08/item-encoding-ignored", "media-type-item-encoding"],
			["prefixEncoding", "MED-07/prefix-encoding-ignored", "media-type-prefix-encoding"]
		] as const,
		([key, code, anchor]) =>
			mediaStates(media.node, key)
				? [multipartOnly(code, anchor, key, childKey(media.home, key))]
				: []
	)

/**
 * A form property's rule: every refusal of it is one its property can carry at `field` scope.
 */
const formOutcome = (input: NamedInput, step: Step<PlainRule>): PartOutcome =>
	Step.$is("Refused")(step)
		? PartOutcome.Refusable({ cause: step.cause, findings: step.findings, input })
		: PartOutcome.Accepted({ findings: step.findings, rule: step.value })

/**
 * Form-urlencoded rules: one per declared property, by name (MED-11, MED-12 as for multipart),
 * settled by the requirement `requirementIn` reads off the schema: in a request body, the schema's
 * own (design 8.5 rules 2, 3 and 11), so an optional property whose rule refuses is refused at
 * `field` scope and the alternative stays; in a `querystring` content entry, none (design 6.1), so
 * any property whose rule refuses counts as required and refuses the entry.
 */
const formParts = Effect.fnUntraced(function* formParts(
	ctx: Context,
	media: Media,
	requirementIn: (flat: FlattenedSchema<CanonicalKey>) => Requirement
): Effect.fn.Return<Parts> {
	const { home } = media
	const flat = flattenValue(
		ctx.graph,
		mediaStates(media.node, "schema") ? schemaAt(childKey(home, "schema")) : anyValue
	)
	const members = membersOf(flat)
	const keys = unknownKeys(ctx.line, media, members)
	if (Result.isFailure(keys)) {
		return dropped(home, [], keys.failure)
	}

	const before = [...keys.success, ...formPositional(media)]
	const inputs = propertyInputs(media, members)
	if (Result.isFailure(inputs)) {
		return dropped(home, before, inputs.failure)
	}

	const outcomes = yield* Effect.forEach(inputs.success, (input) =>
		Effect.map(formRule(ctx, input), (step) => formOutcome(input, step))
	)
	const settled = settleParts(home, requirementIn(flat), outcomes)
	if (Result.isFailure(settled)) {
		return droppedParts([...before, ...settled.failure])
	}

	return Parts.Kept({
		encoding: acceptedRules(outcomes),
		findings: [...before, ...settled.success.findings],
		item: defaultRule,
		prefixEncoding: [],
		refusedFields: settled.success.refusedFields
	})
})

/**
 * The Media Type Object fields that hold Encoding Objects (MED-06 to MED-08), the one list a request body's and a
 * response's media types read them by.
 */
export const encodingFields = ["encoding", "itemEncoding", "prefixEncoding"] as const

const ignoredParts = (line: SpecLine, media: Media): Parts => {
	const { home, node } = media
	const present = Arr.some(encodingFields, (field) => mediaStates(node, field))

	return Parts.Kept({
		encoding: [],
		findings: present ? [encodingIgnored(line, home)] : [],
		item: defaultRule,
		prefixEncoding: [],
		refusedFields: []
	})
}

/**
 * The part rules of an alternative: multipart and form-urlencoded read their encoding fields; any
 * other codec ignores them.
 */
const partsOf = (ctx: Context, media: Media, base: string, codec: Codec): Effect.Effect<Parts> => {
	if (codec === "multipart") {
		return multipartParts(ctx, media, multipartKindOf(base))
	}

	return codec === "form"
		? formParts(ctx, media, requirementOf)
		: Effect.succeed(ignoredParts(ctx.line, media))
}

const normalizeAlternative = Effect.fnUntraced(function* normalizeAlternative(
	ctx: Context,
	body: CanonicalKey,
	key: string
): Effect.fn.Return<AlternativeResult, BodyNotReadable> {
	const { line, resolution } = ctx
	const mediaSite = childKey(body, "content", key)
	if (!isMediaRange(key)) {
		return stopAlternative([])
	}

	const base = mediaEssence(key)
	const codec = codecOf(base)
	const media = yield* readMedia(resolution, mediaSite)
	const { home, node } = media
	const sites = schemaSitesOf(codec, media)
	if (Arr.some(sites, (site) => appliesDynamicKeyword(resolution, site.at))) {
		return stopAlternative([])
	}

	const parts = yield* partsOf(ctx, media, base, codec)
	if (Parts.$is("Dropped")(parts)) {
		return stopAlternative(parts.findings)
	}

	const slotOf = (field: SchemaSite["field"]): SchemaSlot =>
		Option.match(
			Arr.findFirst(sites, (site) => site.field === field),
			{
				onNone: () => schemaless,
				onSome: (site): SchemaSlot => ({ _tag: "Schema", key: schemaKeyAt(resolution, site.at) })
			}
		)
	const result: MediaAlternative = {
		codec,
		discriminator: undiscriminated,
		encoding: parts.encoding,
		events: uncontracted,
		later: parts.item,
		itemSchema: slotOf("itemSchema"),
		mediaType: key,
		origin: yield* originOf(home),
		prefixEncoding: parts.prefixEncoding,
		refusedFields: parts.refusedFields,
		rows: alternativeRows(line, codec, node, sites),
		schema: slotOf("schema")
	}
	const described = line === "3.2" && mediaStates(node, "description")

	return {
		_tag: "Kept",
		alternative: result,
		findings: described ? [...parts.findings, descriptionIgnored(home)] : parts.findings
	}
})

/**
 * Where `at` sits below the content entry `mediaSite` when that entry is a reference, as a 3.2
 * `components/mediaTypes` one is: the same path under the entry instead of under its target. Undefined
 * when the entry is no reference or `at` lies outside its target.
 */
const underMediaSite = (
	resolution: Resolution,
	mediaSite: CanonicalKey,
	at: CanonicalKey
): Option.Option<CanonicalKey> => {
	const home = follow(resolution, mediaSite)
	const below = isPointerWithin(home.pointer, at.pointer)
	if (keyOf(home) === keyOf(mediaSite) || at.document !== home.document || !below) {
		return Option.none()
	}

	return Option.some({
		document: mediaSite.document,
		pointer: `${mediaSite.pointer}${Str.slice(home.pointer.length)(at.pointer)}`
	})
}

/**
 * How a finding is reported: its advice, its severity, and its scope at the body's operation, a refused field's by
 * its wire name. A field stands in an operation's request body, so a path item's body site reports none.
 */
type Report = Pick<DiagnosticInput, "advice" | "scope" | "severity">

/** The scope of an element of the body at `site`: its operation's element, or one outside every operation. */
const elementAt = (site: BodySite): DiagnosticScope =>
	site.owner._tag === "PathItem"
		? elementScope
		: { _tag: "operationElement", operation: site.owner.operation }

/** The scope of a refused field of the body at `site`: its operation's, or a path item's shared content's. */
const fieldScope = (site: BodySite, wire: string): DiagnosticScope =>
	site.owner._tag === "PathItem"
		? { _tag: "sharedField", wire }
		: { _tag: "field", operation: site.owner.operation, wire }

const reportOf = (site: BodySite) =>
	Finding.$match({
		AuthorChoice: (): Report => ({
			advice: plainAdvice,
			scope: elementAt(site),
			severity: "notice"
		}),
		ElementRefusal: ({ advice }): Report => ({
			advice,
			scope: elementAt(site),
			severity: "refusal"
		}),
		FieldRefusal: ({ advice, wire }): Report => ({
			advice,
			scope: fieldScope(site, wire),
			severity: "refusal"
		}),
		Notice: (): Report => ({ advice: plainAdvice, scope: elementAt(site), severity: "notice" })
	})

/**
 * Where a body's findings stand: on the body as a whole, or under one of its content entries, `site`.
 */
type Placement = { readonly kind: "body" } | { readonly kind: "media"; readonly site: CanonicalKey }

/**
 * The use site is the operation's request body; when it is a reference, the element's own
 * location in the target is `related[0]` (design 8.1). Otherwise the element names its own
 * location, in whichever document of the set holds it. Under a content entry `mediaSite` that is a
 * reference, the use site is that entry: inline, the element sits below it with its location in the
 * target as `related[0]`; under a referenced body, the same place below the body's entry follows
 * `related[0]`, so the media key stays known.
 */
const toDiagnostics = (
	ctx: Context,
	findings: readonly Finding[],
	placement: Placement
): Effect.Effect<readonly Diagnostic[]> =>
	Effect.forEach(findings, (item) => {
		const viaEntry =
			placement.kind === "media"
				? underMediaSite(ctx.resolution, placement.site, item.at)
				: Option.none()
		const own = Option.getOrElse(viaEntry, () => item.at)
		/**
		 * Placed away from its own location, the element names it first; under a referenced body,
		 * the same place below the body's content entry follows.
		 */
		const inline = ctx.useSite._tag === "Inline"
		const moved = !inline || Option.isSome(viaEntry)
		const bodyEntry = inline ? [] : Option.toArray(viaEntry)
		const related = [...(moved ? [item.at] : []), ...bodyEntry, ...item.related]

		return makeDiagnostic({
			...reportOf(ctx.site)(item),
			code: item.code,
			document: inline ? own.document : ctx.resolution.document,
			element: item.element,
			message: item.message,
			openapi: ctx.site.openapi,
			pointer: inline ? own.pointer : ctx.site.pointer,
			related,
			specSection: specSectionUrl(ctx.line, item.anchor)
		})
	}).pipe(Effect.orDie)

const emptyContent = (line: SpecLine, at: CanonicalKey): Finding =>
	Finding.ElementRefusal(
		plainRefusal(
			"RQB-07/empty-content",
			line === "3.0" ? "request-body-object" : "request-body-content",
			"Request body content",
			"The request body declares no media type, so nothing can be sent.",
			at
		)
	)

/**
 * What a discriminator hint reads of a schema: its compositions and its Discriminator Object, whose
 * `propertyName` is never empty.
 */
interface Discriminated {
	readonly anyOf: ReadonlyArray<unknown>
	readonly discriminator: {
		readonly mapping: Readonly<Record<string, string>>
		readonly propertyName: string
	}
	readonly oneOf: ReadonlyArray<unknown>
}

const discriminatorObject: Read.Reader<Discriminated["discriminator"]> = (value) =>
	Result.flatMap(Read.members(value), (object) =>
		Read.struct(
			object,
			{
				mapping: memberOr(
					object,
					"mapping",
					Read.record(Read.string, Read.string),
					(): Readonly<Record<string, string>> => ({})
				),
				propertyName: Read.member(
					object,
					"propertyName",
					Read.check(Read.string, Str.isNonEmpty, "a non-empty string")
				)
			},
			Read.anything
		)
	)

const discriminated: Read.Reader<Discriminated> = (value) =>
	Result.flatMap(Read.members(value), (object) =>
		Read.struct(
			object,
			{
				anyOf: memberOr(
					object,
					"anyOf",
					Read.array(Read.anything),
					(): ReadonlyArray<unknown> => []
				),
				discriminator: Read.member(object, "discriminator", discriminatorObject),
				oneOf: memberOr(
					object,
					"oneOf",
					Read.array(Read.anything),
					(): ReadonlyArray<unknown> => []
				)
			},
			Read.anything
		)
	)

type Branch = Extract<DiscriminatorHint, Readonly<{ branches: unknown }>>["branches"][number]

/** The hint's tag for each composition keyword a discriminator's branches come from. */
const compositionTag = { allOf: "AllOf", anyOf: "AnyOf", oneOf: "OneOf" } as const

/**
 * Whether an element-scope refusal of check names the Discriminator Object of `root`: DSC-03,
 * 04, 05, 09 and 10 all sit at or below it, so none is listed by code.
 */
const discriminatorRefused = (findings: readonly Diagnostic[], root: CanonicalKey): boolean => {
	const at = childPointer(root.pointer, "discriminator")

	return Arr.some(
		findings,
		(finding) =>
			finding.severity === "refusal" &&
			scopeName(finding.scope) === "element" &&
			finding.document === root.document &&
			isPointerWithin(at, finding.pointer)
	)
}

/**
 * The `/allOf/<i>` step that ends a referring site's pointer.
 */
const allOfMember = regex("/allOf/\\d+$", "u")

/**
 * The entry components whose own `allOf[<i>]` references `root` directly (DSC-11), in document key
 * order.
 */
const allOfChildren = (resolution: Resolution, root: CanonicalKey): readonly CanonicalKey[] => {
	const parents = new Set(
		Arr.map(allOfReferrers(resolution).get(keyOf(root)) ?? [], (site) =>
			keyOf({ document: site.document, pointer: Str.replace(allOfMember, "")(site.pointer) })
		)
	)

	return Arr.flatMap(Arr.fromIterable(resolution.componentSchemas.values()), ({ key }) =>
		parents.has(keyOf(key)) ? [key] : []
	)
}

/**
 * A composition that lists a discriminator's branches itself, and its members.
 */
interface Listed {
	readonly keyword: "anyOf" | "oneOf"
	readonly members: ReadonlyArray<unknown>
}

/**
 * The composition that lists the branches itself: `oneOf` wins over `anyOf`; none when neither has
 * a member.
 */
const listedComposition = (node: Discriminated): Option.Option<Listed> =>
	Arr.findFirst(
		[
			{ keyword: "oneOf", members: node.oneOf },
			{ keyword: "anyOf", members: node.anyOf }
		] satisfies ReadonlyArray<Listed>,
		({ members }) => members.length > 0
	)

/**
 * The usable discriminator of the schema at `site`, after its `$ref` chain; none when check
 * refused it or no branch is found.
 */
const hintAt = (
	resolution: Resolution,
	site: CanonicalKey,
	checkFindings: readonly Diagnostic[]
): DiscriminatorHint => {
	const root = settle(resolution, site)
	const node = nodeOption(resolution, root).pipe(
		Option.flatMap((json) => Result.getSuccess(discriminated(json))),
		Option.getOrUndefined
	)
	if (node === undefined || discriminatorRefused(checkFindings, root)) {
		return undiscriminated
	}

	const listed = listedComposition(node)
	const targets = Option.match(listed, {
		onNone: () => allOfChildren(resolution, root),
		onSome: ({ keyword, members }) =>
			Arr.map(members, (_, index) => settle(resolution, childKey(root, keyword, String(index))))
	})
	const labelled = Arr.groupBy(
		Arr.flatMap(Record.toEntries(node.discriminator.mapping), ([label, value]) =>
			Option.match(mappingTarget(resolution, root.document, value), {
				onNone: () => [],
				onSome: (key) => [{ at: keyOf(settle(resolution, key)), label }]
			})
		),
		({ at }) => at
	)
	const branches = Arr.map(targets, (target, index): Branch => {
		const key = keyOf(target)
		const component = resolution.componentSchemas.get(key)?.name
		const labels = Arr.map(labelled[key] ?? [], ({ label }) => label)

		return component === undefined
			? { index, labels, target: { _tag: "Anonymous" } }
			: {
					index,
					labels: labels.length === 0 ? [component] : labels,
					target: { _tag: "Component", name: component }
				}
	})

	return Arr.isReadonlyArrayNonEmpty(branches)
		? {
				_tag: Option.match(listed, {
					onNone: () => "AllOf" as const,
					onSome: ({ keyword }) => compositionTag[keyword]
				}),
				branches,
				propertyName: node.discriminator.propertyName
			}
		: undiscriminated
}

/**
 * Adds the discriminator hint to each alternative of a request body whose root schema, after its
 * `$ref` chain, has a usable discriminator (design D-OQ9): the composition keyword, the property,
 * and the branches in composition order, each labeled by the mapping keys that target it, else by
 * its entry component name (implicit mapping); an inline branch has no label. With no `oneOf` or
 * `anyOf`, the branches are the entry components whose `allOf` references the schema (DSC-11). A
 * discriminator any element-scope refusal in `checkFindings` names gets no hint. The hint never
 * changes validation (DSC-06).
 */
export const hintDiscriminators = (
	resolution: Resolution,
	body: Body,
	checkFindings: readonly Diagnostic[]
): Body => ({
	...body,
	alternatives: Arr.map(body.alternatives, (alternative) =>
		alternative.schema._tag === "Schemaless"
			? alternative
			: {
					...alternative,
					discriminator: hintAt(resolution, childKey(alternative.origin, "schema"), checkFindings)
				}
	)
})

/**
 * Normalizes one Request Body Object into a `Body` whose alternatives are the media types that
 * survive, with element-scope refusals and notices for the rest (design 2.2, 6.3, 6.6). Codecs
 * follow the media type; encoding defaults follow the line's table; form-urlencoded and multipart
 * bodies take a rule per property; XML stays opaque; undecided constructs are refused rather than
 * dropped. A site the earlier stages should have stopped fails with `BodyNotReadable`.
 */
export const normalizeBody = Effect.fnUntraced(function* normalizeBody(
	resolution: Resolution,
	site: BodySite
): Effect.fn.Return<BodyOutcome, BodyNotReadable> {
	const use = { document: resolution.document, pointer: site.pointer }
	const useSite = useSiteOf(resolution, use)
	const target = follow(resolution, use)
	const node = yield* nodeIn(resolution, target).pipe(
		Effect.flatMap((json) => Effect.fromResult(requestBodyObject(json))),
		Effect.mapError(
			() => new BodyNotReadable({ pointer: site.pointer, reason: "not-a-request-body" })
		)
	)
	const ctx: Context = {
		graph: schemaGraphOf(resolution),
		line: resolution.line,
		resolution,
		site,
		useSite
	}
	const { required } = node
	const keys = Record.keys(node.content)
	if (keys.length === 0) {
		const empty = emptyContent(resolution.line, childKey(target, "content"))
		const diagnostics = yield* toDiagnostics(ctx, [empty], { kind: "body" })

		return BodyOutcome.Refused({ diagnostics, required })
	}

	const results = yield* Effect.forEach(keys, (key) => normalizeAlternative(ctx, target, key))
	const placed = yield* Effect.forEach(results, (result, index) =>
		toDiagnostics(ctx, result.findings, {
			kind: "media",
			site: childKey(target, "content", keys[index] ?? "")
		})
	)
	const diagnostics = placed.flat()
	const alternatives = Arr.getSomes(
		Arr.map(results, (result) =>
			result._tag === "Kept" ? Option.some(result.alternative) : Option.none()
		)
	)
	if (alternatives.length === 0) {
		return BodyOutcome.Refused({ diagnostics, required })
	}

	const body: Body = {
		alternatives,
		docs: docsOfUse(useSite, node.docs),
		origin: yield* originOf(use),
		rows: ["RQB-01", "RQB-03", "RQB-04"]
	}

	return BodyOutcome.Implemented({ body, diagnostics, required })
})

/**
 * What the form rules decided for one form-urlencoded content entry outside a request body.
 * `Implemented` holds one rule per declared property in document order; `Refused` means a rule
 * refused the entry, as it would drop a form body alternative.
 */
type FormContentOutcome = Data.TaggedEnum<{
	Implemented: {
		readonly diagnostics: readonly Diagnostic[]
		readonly encoding: readonly EncodingRule[]
	}
	Refused: { readonly diagnostics: readonly Diagnostic[] }
}>

/**
 * Constructors and dispatch for {@link FormContentOutcome}.
 */
export const FormContentOutcome = Data.taggedEnum<FormContentOutcome>()

/**
 * The form-urlencoded rules of the content entry `mediaType` of the element at `site`, decided
 * exactly as a form body alternative's are (design 6.1, 6.3), for a 3.2 `querystring` parameter
 * whose form content takes Encoding Objects "as for bodies". Content of any other media type has
 * no rules. Diagnostics are placed as a body's are, at `site` when the element is a reference.
 */
export const formContentRules = Effect.fnUntraced(function* formContentRules(
	resolution: Resolution,
	site: BodySite,
	mediaType: string
): Effect.fn.Return<FormContentOutcome, BodyNotReadable> {
	if (codecOf(mediaEssence(mediaType)) !== "form") {
		return FormContentOutcome.Implemented({ diagnostics: [], encoding: [] })
	}

	const use = { document: resolution.document, pointer: site.pointer }
	const ctx: Context = {
		graph: schemaGraphOf(resolution),
		line: resolution.line,
		resolution,
		site,
		useSite: useSiteOf(resolution, use)
	}
	const mediaSite = childKey(follow(resolution, use), "content", mediaType)
	const media = yield* readMedia(resolution, mediaSite)
	const parts = yield* formParts(ctx, media, (): Requirement => ({ kind: "every" }))
	const diagnostics = yield* toDiagnostics(ctx, parts.findings, { kind: "media", site: mediaSite })
	if (Parts.$is("Dropped")(parts)) {
		return FormContentOutcome.Refused({ diagnostics })
	}

	const encoding: ReadonlyArray<EncodingRule> = parts.encoding

	return FormContentOutcome.Implemented({ diagnostics, encoding })
})
