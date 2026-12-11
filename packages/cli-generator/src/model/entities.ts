import { regex } from "arkregex"
import { Array as Arr, Option, Predicate } from "effect"
import type {
	CookieName,
	DocumentUri,
	HeaderName,
	MediaRange,
	MediaType,
	MethodToken,
	PathTemplate,
	SafeText,
	ServerTemplate,
	WireName
} from "#model/brands.ts"
import { stripUnsafeText } from "#model/brands.ts"
import type { JsonObject } from "#model/json-tree.ts"
import type { NonStandardChoice } from "#model/non-standard.ts"
import type { JsonPointer } from "#model/pointer.ts"
import type { SpecLine } from "#model/spec-section.ts"

/**
 * An inventory row id such as `PRM-27`: an uppercase prefix that may hold digits, a hyphen, a number. Every row the
 * generator records is a literal of its own code, which this type checks where it is written.
 */
export type RowId = `${Uppercase<string>}-${number}`

const rowIdPattern = regex("^[A-Z][A-Z0-9]*-[0-9]+$", "u")

/** Whether text is a row id: the one reading of a row out of text, such as a diagnostic code's prefix. */
export const isRowId = (text: string): text is RowId => rowIdPattern.test(text)

/**
 * A node of the document set by its canonical identity: a document of the set and the RFC 6901 pointer of the node
 * there (design 3.3). Every `$ref` target and use site is named this way, never by the reference text, and an entity's
 * origin is its use site's.
 */
export type Origin = Readonly<{ document: DocumentUri; pointer: JsonPointer }>

/** Help text for an element: the document states its description, its summary, both or neither. */
export type Docs =
	| Readonly<{ _tag: "Undocumented" }>
	| Readonly<{ _tag: "Described"; description: SafeText }>
	| Readonly<{ _tag: "Summarized"; summary: SafeText }>
	| Readonly<{ _tag: "DescribedAndSummarized"; description: SafeText; summary: SafeText }>

/** An element's prose: its description, then its summary, each where the document states it. */
export const docsProse = (docs: Docs): ReadonlyArray<SafeText> => {
	switch (docs._tag) {
		case "Undocumented":
			return []
		case "Described":
			return [docs.description]
		case "Summarized":
			return [docs.summary]
		case "DescribedAndSummarized":
			return [docs.description, docs.summary]
	}
}

/** One key of help text an object states, and its text, made safe. */
type Statement = Readonly<{ key: "description" | "summary"; text: SafeText }>

const docsKeys = ["description", "summary"] as const

/** The help text of an element the document gives none. */
export const undocumented: Docs = { _tag: "Undocumented" }

/** The keys `docs` states, description first. */
const statementsOf = (docs: Docs): ReadonlyArray<Statement> => {
	switch (docs._tag) {
		case "Undocumented":
			return []
		case "Described":
			return [{ key: "description", text: docs.description }]
		case "Summarized":
			return [{ key: "summary", text: docs.summary }]
		case "DescribedAndSummarized":
			return [
				{ key: "description", text: docs.description },
				{ key: "summary", text: docs.summary }
			]
	}
}

/** The text `docs` states under `key`, if it states one. */
const textOf = (docs: Docs, key: Statement["key"]): Option.Option<SafeText> =>
	Option.map(
		Arr.findFirst(statementsOf(docs), (statement) => statement.key === key),
		(statement) => statement.text
	)

/** `docs` with `statement` stated, over what it stated under the same key. */
const stating = (docs: Docs, statement: Statement): Docs => {
	const said = (key: Statement["key"]) =>
		statement.key === key ? Option.some(statement.text) : textOf(docs, key)

	return Option.match(said("description"), {
		onNone: () =>
			Option.match(said("summary"), {
				onNone: () => undocumented,
				onSome: (summary): Docs => ({ _tag: "Summarized", summary })
			}),
		onSome: (description) =>
			Option.match(said("summary"), {
				onNone: (): Docs => ({ _tag: "Described", description }),
				onSome: (summary): Docs => ({ _tag: "DescribedAndSummarized", description, summary })
			})
	})
}

/** The help text an object gives: each of `description` and `summary` it holds as a string, made safe. */
export const docsAt = (object: Readonly<Record<string, unknown>>): Docs =>
	Arr.reduce(
		Arr.flatMap(docsKeys, (key): ReadonlyArray<Statement> => {
			const text = object[key]

			return Predicate.isString(text) ? [{ key, text: stripUnsafeText(text) }] : []
		}),
		undocumented,
		stating
	)

/** A use site's help text over its target's: each key the use site states, else the target's. */
export const nearer = (near: Docs, far: Docs): Docs => Arr.reduce(statementsOf(near), far, stating)

/** A reference into the one `SchemaStore` by its `$defs` key. */
type SchemaRef = Readonly<{ key: string }>

/** The schema an alternative's codec reads, by its store key, or none: its value is not checked. */
export type SchemaSlot =
	| Readonly<{ _tag: "Schema"; key: string }>
	| Readonly<{ _tag: "Schemaless" }>

/** An alternative whose codec reads no schema. */
export const schemaless: SchemaSlot = { _tag: "Schemaless" }

/** The store keys a slot names: its schema's, or none. */
export const slotKeys = (slot: SchemaSlot): ReadonlyArray<string> =>
	slot._tag === "Schema" ? [slot.key] : []

type Rows = ReadonlyArray<RowId>

/** The eight serialization styles a Parameter, Header or Encoding Object may declare. */
export const styleNames = [
	"cookie",
	"deepObject",
	"form",
	"label",
	"matrix",
	"pipeDelimited",
	"simple",
	"spaceDelimited"
] as const

/** One of the {@link styleNames}. */
export type StyleName = (typeof styleNames)[number]

/**
 * The non-standard serializations the author config turned on for one entry (design 6.1, D-OQ1 (b)), by switch:
 * `deepObjectBrackets` sends a `deepObject` value's nested members in the bracket convention; `deepObjectScalars`
 * sends a scalar `deepObject` value as `name=value`. Each is true only where the author config turns it on and the
 * entry needs it, never defaulted or inferred; false is strict.
 */
export type NonStandard = Readonly<Record<NonStandardChoice, boolean>>

/** The switches of an entry sent as the specification defines it. */
export const strict: NonStandard = { deepObjectBrackets: false, deepObjectScalars: false }

/**
 * A response Header Object by name, with its `required` and `deprecated` marks (HDR-03, HDR-04); absent in the
 * document, each is false.
 */
type ResponseHeader = Readonly<{ deprecated: boolean; name: HeaderName; required: boolean }>

/**
 * A parameter written in `style` form. `objectValued` says the schema, through `$ref`, admits only objects (design
 * 6.1): the operator gives the value as JSON, which the runtime expands by its style.
 */
export type StyleSerialization = Readonly<{
	allowReserved: boolean
	explode: boolean
	kind: "style"
	nonStandard: NonStandard
	objectValued: boolean
	origin: Origin
	rows: Rows
	style: StyleName
}>

/**
 * A parameter written in `content` form. `encoding` holds the rules of a 3.2 `querystring` parameter's
 * form-urlencoded content, one per declared property in document order, decided as a form body alternative's are
 * (design 6.1, 6.3); it is empty for any other content.
 */
export type ContentSerialization = Readonly<{
	encoding: ReadonlyArray<EncodingRule>
	kind: "content"
	mediaType: MediaType
	origin: Origin
	rows: Rows
	schema: SchemaRef
}>

/** How a parameter value reaches the wire: by style or by content. */
export type Serialization = StyleSerialization | ContentSerialization

/**
 * A part header of an Encoding Object: a Header Object by name, typed and serialized as a header parameter is
 * (HDR-01, ENC-03), with its `required` and `deprecated` marks and `sensitive`, whether the Header Object or its
 * schema carries `x-sensitive: true`.
 */
type PartHeader = Readonly<{
	deprecated: boolean
	name: HeaderName
	required: boolean
	schema: SchemaRef
	sensitive: boolean
	serialization: Serialization
}>

/** What an encoding rule applies to: a property by name, or a position of an array body. */
type EncodingTarget =
	| Readonly<{ kind: "property"; name: WireName }>
	| Readonly<{ index: number; kind: "position" }>

/**
 * The style keys of an entry sent by its style, each the value the Encoding Object gives, else its default: `form`,
 * exploded for `form`, not reserved.
 */
export type PartStyle = Readonly<{ allowReserved: boolean; explode: boolean; style: StyleName }>

/** The style of an Encoding Object that states no style key. */
export const formStyle: PartStyle = { allowReserved: false, explode: true, style: "form" }

/**
 * How an entry's value is sent (ENC-12, ENC-13): by its type, its `contentType` or the table's, or by the style keys its
 * Encoding Object states, which apply to a form-urlencoded entry alone.
 */
export type PartSending =
	| Readonly<{ _tag: "ByType" }>
	| Readonly<{ _tag: "ByStyle"; style: PartStyle }>

/** An entry sent by its type. */
export const byType: PartSending = { _tag: "ByType" }

/**
 * The positions of an array body after its `prefixEncoding`: each by its default part rule, as an Encoding Object
 * with no `itemEncoding` leaves them, or each by the `itemEncoding`'s rule, `R` the stage the rule is read to
 * (normalize reads an Encoding Object, then a part, then a rule).
 */
export type LaterPositions<R = EncodingRule> =
	| Readonly<{ _tag: "DefaultRule" }>
	| Readonly<{ _tag: "ItemRule"; rule: R }>

/** Later positions each by its default part rule. */
export const defaultRule: LaterPositions<never> = { _tag: "DefaultRule" }

/** A rule of a part's one nested level (design 6.3, HT:B16). */
type NestedEncodingRule = Readonly<{
	contentType: ReadonlyArray<MediaRange>
	headers: ReadonlyArray<PartHeader>
	target: EncodingTarget
}>

/** A part's transfer encoding: base64, the one the runtime supports, or none, the part sent as is. */
export type ContentEncoding = "base64" | "identity"

/**
 * Whether a part nests (design 6.3, HT:B16): `Flat`; `Nests`, its one nested level's rules, by name and by position,
 * every later nested position by its default part rule; or `NestsWithItems`, those rules and the nested
 * `itemEncoding`'s, the rule of every nested position after the nested `prefixEncoding` (ENC-09).
 */
export type Nesting =
	| Readonly<{ _tag: "Flat" }>
	| Readonly<{ _tag: "Nests"; rules: ReadonlyArray<NestedEncodingRule> }>
	| Readonly<{
			_tag: "NestsWithItems"
			item: NestedEncodingRule
			rules: ReadonlyArray<NestedEncodingRule>
	  }>

/** A part that nests nothing. */
export const unnested: Nesting = { _tag: "Flat" }

/** The nested rules of a part, by name and by position; none when it does not nest. */
export const nestedRulesOf = (
	rule: Readonly<{ nesting: Nesting }>
): ReadonlyArray<NestedEncodingRule> => (rule.nesting._tag === "Flat" ? [] : rule.nesting.rules)

/** The nested item rule of a part, if it nests one. */
export const nestedItemOf = (
	rule: Readonly<{ nesting: Nesting }>
): Option.Option<NestedEncodingRule> =>
	rule.nesting._tag === "NestsWithItems" ? Option.some(rule.nesting.item) : Option.none()

/**
 * A per-property or per-position encoding rule of a media alternative (design 2.2). `contentEncoding` is the part's
 * transfer encoding, base64 from 3.0 `format: byte` (ENC-38) or 3.1+ `contentEncoding` (ENC-37), else identity.
 * `nesting` says whether the part nests and holds its nested level's rules. `sending` is `ByStyle` for a
 * form-urlencoded entry whose Encoding Object states a style key, its style always a query style (normalize refuses
 * any other); every other entry, and every multipart part, is sent `ByType`, a part sent by its style sending its pairs
 * under the `text/plain` its `contentType` names (ENC-40).
 */
export type EncodingRule = Readonly<{
	contentEncoding: ContentEncoding
	contentType: ReadonlyArray<MediaRange>
	headers: ReadonlyArray<PartHeader>
	nesting: Nesting
	nonStandard: NonStandard
	origin: Origin
	rows: Rows
	sending: PartSending
	target: EncodingTarget
}>

/** What a branch's `$ref` chain ends at: an entry component by name, or a schema of no component. */
type BranchTarget = Readonly<{ _tag: "Component"; name: string }> | Readonly<{ _tag: "Anonymous" }>

/**
 * One branch of a discriminated body: its composition `index`, what its `$ref` chain ends at, and the discriminator
 * values that select it, in mapping order.
 */
type DiscriminatorBranch = Readonly<{
	index: number
	labels: ReadonlyArray<string>
	target: BranchTarget
}>

/**
 * The discriminator of a request body alternative's root schema, a hint that never changes validation (design D-OQ9,
 * DSC-06): `Undiscriminated`, no usable discriminator selects a branch, or the composition its branches come from,
 * `AllOf`, `AnyOf` or `OneOf`, with its branches and the property whose value selects one. For `AllOf`, the branches
 * are the entry components whose own `allOf` references the schema (DSC-11).
 */
export type DiscriminatorHint =
	| Readonly<{ _tag: "Undiscriminated" }>
	| Readonly<{
			_tag: "AllOf" | "AnyOf" | "OneOf"
			branches: Arr.NonEmptyReadonlyArray<DiscriminatorBranch>
			propertyName: string
	  }>

/** A discriminated alternative's hint: every arm but `Undiscriminated`. */
export type Discriminated = Exclude<DiscriminatorHint, Readonly<{ _tag: "Undiscriminated" }>>

/** The composition keyword a discriminated alternative's branches come from, as the document writes it. */
export const compositionKeyword = (hint: Discriminated): "allOf" | "anyOf" | "oneOf" => {
	switch (hint._tag) {
		case "AllOf":
			return "allOf"
		case "AnyOf":
			return "anyOf"
		case "OneOf":
			return "oneOf"
	}
}

/** An alternative no usable discriminator selects a branch of. */
export const undiscriminated: DiscriminatorHint = { _tag: "Undiscriminated" }

/**
 * How JSON event data reads: `json`, one JSON text, printed compacted; or `{ json }`, one JSON text its
 * `contentSchema` checks before it prints, the schema named by its store key, so the CLI fails on data the schema
 * refuses rather than printing it.
 */
type JsonData = "json" | Readonly<{ json: string }>

/** How an event's data reads: `text`, printed as a JSON string, for data whose `contentMediaType` is not JSON; else JSON. */
export type EventData = "text" | JsonData

/**
 * Where a failure event's JSON data says that retrying is safe: the JSON Pointer into the data and the scalar it holds
 * there when it is.
 */
export type RetryWhen = Readonly<{ equals: string | number | boolean; pointer: JsonPointer }>

/**
 * One event type of an SSE response's item union (`x-stream`, design of the event lifecycle): its name, how its data
 * prints and its role. An `item` is printed and the stream goes on; `ready` ends the initial state, the default stop;
 * a `ready` with a `next` is followed by that one event alone, so the stream has no live part to follow; `end` ends
 * the stream; `error` ends it with a failure, retried only when its JSON data holds `retryWhen`'s value.
 */
export type StreamEvent =
	| Readonly<{ _tag: "Item"; data: EventData; name: string }>
	| Readonly<{ _tag: "End"; data: EventData; name: string }>
	| Readonly<{ _tag: "Error"; data: EventData; name: string }>
	| Readonly<{ _tag: "RetriedError"; data: JsonData; name: string; retryWhen: RetryWhen }>
	| Readonly<{ _tag: "Ready"; data: EventData; name: string }>
	| Readonly<{ _tag: "ReadyThen"; data: EventData; name: string; next: string }>

/** The role the runtime reads an event's row by: an item, the stream's end, a failure, or the initial state's end. */
export const streamRoleOf = (event: StreamEvent): "end" | "error" | "item" | "ready" => {
	switch (event._tag) {
		case "Item":
			return "item"
		case "End":
			return "end"
		case "Error":
		case "RetriedError":
			return "error"
		case "Ready":
		case "ReadyThen":
			return "ready"
	}
}

/**
 * What an event of a type the contract does not name is: a violation of a `Closed` contract, whose union names every
 * event it admits, or an item of an `Open` one, its data printed as `data` says.
 */
type EventOtherwise =
	| Readonly<{ _tag: "Closed" }>
	| Readonly<{ _tag: "Open"; data: "json" | "text" }>

/**
 * The event contract of a `text/event-stream` response alternative, read from its `itemSchema`: each event type its
 * union names, each name once, and what an event of any other type is.
 */
export type EventContract = Readonly<{
	events: ReadonlyArray<StreamEvent>
	otherwise: EventOtherwise
}>

/** Whether an alternative reads its events by a contract: `Contracted`, or `Uncontracted`, its events printed whole. */
type EventReading =
	| Readonly<{ _tag: "Uncontracted" }>
	| Readonly<{ _tag: "Contracted"; contract: EventContract }>

/** An alternative whose events no contract reads. */
export const uncontracted: EventReading = { _tag: "Uncontracted" }

/** How a media alternative's bytes are read and written, derived from its media type. */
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

/**
 * One media type a body or response offers; `codec` is derived from the media type. `discriminator` is hinted and
 * `refusedFields` nonempty on a request body alternative only; `events` contracted on a `text/event-stream` response
 * alternative whose `itemSchema` names events or JSON data only. `refusedFields` names the alternative's properties
 * refused at `field` scope, in property order (design 8.5). `later` is the rule of every position after
 * `prefixEncoding`, where one is given.
 */
export type MediaAlternative = Readonly<{
	codec: Codec
	discriminator: DiscriminatorHint
	encoding: ReadonlyArray<EncodingRule>
	events: EventReading
	later: LaterPositions
	itemSchema: SchemaSlot
	mediaType: MediaType | MediaRange
	origin: Origin
	prefixEncoding: ReadonlyArray<EncodingRule>
	refusedFields: ReadonlyArray<WireName>
	rows: Rows
	schema: SchemaSlot
}>

/** A request body; alternatives keep document order. */
export type Body = Readonly<{
	alternatives: ReadonlyArray<MediaAlternative>
	docs: Docs
	origin: Origin
	rows: Rows
}>

/**
 * An operation parameter after path-item merge. `sensitive` says whether the Parameter Object or its schema carries
 * `x-sensitive: true`; output redacts such a header's value (`format: password` is read from its schema, not here).
 */
export type Parameter = Readonly<{
	deprecated: boolean
	docs: Docs
	location: "cookie" | "header" | "path" | "query" | "querystring"
	origin: Origin
	required: boolean
	rows: Rows
	schema: SchemaRef
	sensitive: boolean
	serialization: Serialization
	wireName: WireName
}>

/** A status class by its digit: `1XX` to `5XX`. */
export type StatusClass = 1 | 2 | 3 | 4 | 5

/**
 * The key of a response: a status code (100 to 599), a status class (`2XX` as 2), or `default`.
 */
type ResponseKey =
	| Readonly<{ _tag: "Code"; code: number }>
	| Readonly<{ _tag: "Range"; range: StatusClass }>
	| Readonly<{ _tag: "Default" }>

/** A response key as the document writes it: the code, `<class>XX`, or `default`. */
export const responseKeyText = (key: ResponseKey): string => {
	switch (key._tag) {
		case "Code":
			return String(key.code)
		case "Range":
			return `${key.range}XX`
		case "Default":
			return "default"
	}
}

/** One status code, status range or `default` response. */
export type ResponseCase = Readonly<{
	alternatives: ReadonlyArray<MediaAlternative>
	docs: Docs
	headers: ReadonlyArray<ResponseHeader>
	key: ResponseKey
	origin: Origin
	rows: Rows
}>

/** A server, at root, path item or operation level; `accepted` comes only from the author config. */
export type Server = Readonly<{
	accepted: boolean
	level: "operation" | "pathItem" | "root"
	label: ServerLabel
	origin: Origin
	origins: ReadonlyArray<DocumentUri>
	rows: Rows
	template: ServerTemplate
	variables: ReadonlyArray<ServerVariable>
}>

/** What labels a server for the operator: the 3.2 `name` the document gives it, or else its URL template. */
export type ServerLabel =
	| Readonly<{ _tag: "Named"; name: SafeText }>
	| Readonly<{ _tag: "Template" }>

/** A server variable: `Open`, any value, or `Enumerated`, one of the values its `enum` lists; `default` either way. */
export type ServerVariable =
	| Readonly<{ _tag: "Open"; default: string; name: string }>
	| Readonly<{ _tag: "Enumerated"; default: string; name: string; values: ReadonlyArray<string> }>

/** The URL members of an OAuth Flow Object help shows, in the fixed order it shows them. */
export const flowUrlFields = [
	"authorizationUrl",
	"deviceAuthorizationUrl",
	"tokenUrl",
	"refreshUrl"
] as const

/**
 * One OAuth flow as help text: its kind, the URLs the spec gives it, by member in `flowUrlFields` order, and its scopes
 * by name. No URL here ever becomes a request target (design 9 I3).
 */
type OAuthFlow = Readonly<{
	kind: (typeof oauthFlowKinds)[number]
	scopes: ReadonlyArray<Readonly<{ description: SafeText; name: SafeText }>>
	urls: ReadonlyArray<Readonly<{ field: (typeof flowUrlFields)[number]; url: SafeText }>>
}>

/** Every OAuth flow kind in one fixed order, so a scheme's flows never print in the spec's key order. */
export const oauthFlowKinds = [
	"authorizationCode",
	"clientCredentials",
	"deviceAuthorization",
	"implicit",
	"password"
] as const

/** The flows an `oauth2` scheme declares, each kind once, in `oauthFlowKinds` order, recorded for help only. */
type OAuthFlows = ReadonlyArray<OAuthFlow>

/**
 * Where an `oauth2` scheme's authorization server is described: by its flows alone, or also by the 3.2
 * `oauth2MetadataUrl` it publishes (RFC 8414), shown in help and never fetched (design 9 I3).
 */
export type OAuthMetadata =
	| Readonly<{ _tag: "FlowsOnly" }>
	| Readonly<{ _tag: "Published"; url: SafeText }>

/** What a security scheme is: the credential it sends and where it sends it. */
type SchemeKind =
	| Readonly<{ in: "cookie"; name: CookieName; type: "apiKey" }>
	| Readonly<{ in: "header"; name: HeaderName; type: "apiKey" }>
	| Readonly<{ in: "query"; name: WireName; type: "apiKey" }>
	| Readonly<{ scheme: "basic" | "bearer"; type: "http" }>
	| Readonly<{
			flows: OAuthFlows
			metadata: OAuthMetadata
			type: "oauth2Token"
	  }>
	| Readonly<{ openIdConnectUrl: SafeText; type: "oidcToken" }>
	| Readonly<{ type: "mutualTls" }>

/** The kind of a scheme the operator gives a token for: every kind but mutual TLS, whose credential is a certificate. */
export type TokenSchemeKind = Exclude<SchemeKind, Readonly<{ type: "mutualTls" }>>

/** Where the operator's credential for a scheme can come from. */
type CredentialSource = "env" | "file" | "prompt"

/** A declared security scheme; flows and discovery URLs are recorded for help only. */
export type SecurityScheme = Readonly<{
	credentialSources: ReadonlyArray<CredentialSource>
	deprecated: boolean
	kind: SchemeKind
	name: string
	origin: Origin
	rows: Rows
	/** Where the scheme came from; an author-supplied one must not reach help or the report unmarked. */
	source: "spec" | "author-supplied"
}>

/** Alternatives are OR in document order; each alternative's uses are AND. */
export type SecurityPolicy = Readonly<{
	alternatives: ReadonlyArray<
		Readonly<{ uses: ReadonlyArray<Readonly<{ scheme: string; scopes: ReadonlyArray<string> }>> }>
	>
	declared: boolean
	origin: Origin
	rows: Rows
}>

/** The one schema store: each stored draft 2020-12 definition by its `$defs` key. */
type SchemaStore = Readonly<{
	defs: JsonObject
	origin: Origin
	rows: Rows
}>

/** An element that is read and counted but never affects requests. */
export type Informational = Readonly<{ origin: Origin; reason: SafeText; row: RowId }>

/** The extension that states a naming key (design 4.4): Forge's or Fern's. */
type NamingSource = "x-fern" | "x-forge"

/**
 * One usable naming key of an operation or alias (design 4.4), as `keysOf` reads them: a group as its segments, top
 * level first, or a method name, both unfolded, with the extension that states it. `pointer` is the object that holds
 * the key, so the key's own pointer is `pointer` plus the key's name.
 */
export type NamingKey =
	| Readonly<{
			_tag: "Group"
			group: Arr.NonEmptyReadonlyArray<string>
			pointer: JsonPointer
			source: NamingSource
	  }>
	| Readonly<{ _tag: "Method"; method: string; pointer: JsonPointer; source: NamingSource }>

/** The first group key of `keys`, Forge's before Fern's, if they hold one. */
export const firstGroup = (
	keys: ReadonlyArray<NamingKey>
): Option.Option<Extract<NamingKey, Readonly<{ _tag: "Group" }>>> =>
	Arr.findFirst(
		keys,
		(key): key is Extract<NamingKey, Readonly<{ _tag: "Group" }>> => key._tag === "Group"
	)

/** The first method key of `keys`, Forge's before Fern's, if they hold one. */
export const firstMethod = (
	keys: ReadonlyArray<NamingKey>
): Option.Option<Extract<NamingKey, Readonly<{ _tag: "Method" }>>> =>
	Arr.findFirst(
		keys,
		(key): key is Extract<NamingKey, Readonly<{ _tag: "Method" }>> => key._tag === "Method"
	)

/** What names an alias's command: the first method key of its own, else its own `operationId`. */
export type AliasName =
	| Readonly<{ _tag: "Method"; method: string; source: NamingSource }>
	| Readonly<{ _tag: "OperationId"; operationId: string }>

/**
 * One usable entry of `x-forge-aliases`: its own naming keys, never the operation's, Forge's before Fern's, what names
 * its command, and its index in the array.
 */
export type NamingAlias = Readonly<{
	index: number
	keys: ReadonlyArray<NamingKey>
	name: AliasName
}>

/**
 * The naming extensions an operation carries (design 4.4, D-NAME4), as `namingOf` reads them: its own naming keys,
 * Forge's before Fern's, name its primary command, and each alias names one more command for it; both are empty when
 * it carries no usable naming extension.
 */
export type Naming = Readonly<{
	aliases: ReadonlyArray<NamingAlias>
	keys: ReadonlyArray<NamingKey>
}>

/** The naming of an operation that carries no usable naming extension. */
export const unnamed: Naming = { aliases: [], keys: [] }

/** What labels an operation: its `operationId`, or else its route, its method and path. */
export type OperationName =
	| Readonly<{ _tag: "OperationId"; operationId: string }>
	| Readonly<{ _tag: "Route" }>

/**
 * An operation's request body: `NoBody`, it reads none; `OptionalBody`, a body the operator may leave out; or
 * `RequiredBody`, a body its Request Body Object marks `required`.
 */
export type RequestBody =
	| Readonly<{ _tag: "NoBody" }>
	| Readonly<{ _tag: "OptionalBody"; body: Body }>
	| Readonly<{ _tag: "RequiredBody"; body: Body }>

/** An operation that reads no request body. */
export const noBody: RequestBody = { _tag: "NoBody" }

/** The media alternatives of an operation's request body; none when it reads no body. */
export const bodyAlternatives = (
	operation: Readonly<{ body: RequestBody }>
): ReadonlyArray<MediaAlternative> =>
	operation.body._tag === "NoBody" ? [] : operation.body.body.alternatives

/** One operation, keyed by method token and path template. */
export type Operation = Readonly<{
	body: RequestBody
	deprecated: boolean
	docs: Docs
	key: Readonly<{ method: MethodToken; path: PathTemplate }>
	name: OperationName
	naming: Naming
	origin: Origin
	parameters: ReadonlyArray<Parameter>
	responses: ReadonlyArray<ResponseCase>
	rows: Rows
	security: SecurityPolicy
	servers: ReadonlyArray<Server>
	tags: ReadonlyArray<SafeText>
}>

/** A 3.2 `parent` link of a Tag Object: the tag and the tag it nests under. A tag of no link sits at the top level. */
export type TagParent = Readonly<{ parent: string; tag: string }>

/** The normalized model of one API document set. */
export type Api = Readonly<{
	documents: ReadonlyArray<DocumentUri>
	entry: DocumentUri
	informational: ReadonlyArray<Informational>
	line: SpecLine
	openapi: string
	operations: ReadonlyArray<Operation>
	origin: Origin
	rows: Rows
	schemas: SchemaStore
	securitySchemes: ReadonlyArray<SecurityScheme>
	servers: ReadonlyArray<Server>
	/** The 3.2 `parent` links of the declared tags, in declaration order. */
	tagParents: ReadonlyArray<TagParent>
	/** The names of the root's Tag Objects, in declaration order. */
	tags: ReadonlyArray<string>
	/** The names of the document's webhooks, in document order: informational, never a command (DOC-08). */
	webhooks: ReadonlyArray<string>
}>
