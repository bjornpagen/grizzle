import type { Json } from "@bjornpagen/grizzle-text/utf8"
import {
	Array as Arr,
	Effect,
	Option,
	pipe,
	Record,
	Result,
	String as Str,
	UndefinedOr
} from "effect"
import { listAt, operationsOf, pathItems } from "#check/path-items.ts"
import type { AuthorConfig } from "#model/author-config.ts"
import { isCookieName, isHeaderName, isWireName, stripUnsafeText } from "#model/brands.ts"
import type { DocumentUri } from "#model/brands.ts"
import {
	advised,
	documentScope,
	elementScope,
	makeDiagnostic,
	plainAdvice
} from "#model/diagnostic.ts"
import type { Advice, Diagnostic, DiagnosticScope } from "#model/diagnostic.ts"
import { flowUrlFields, oauthFlowKinds } from "#model/entities.ts"
import type { OAuthMetadata, RowId, SecurityPolicy, SecurityScheme } from "#model/entities.ts"
import { isArray, isObject } from "#model/json-tree.ts"
import { childPointer, formatPointer, parsePointerResult, rootPointer } from "#model/pointer.ts"
import type { JsonPointer } from "#model/pointer.ts"
import { specSectionUrl } from "#model/spec-section.ts"
import type { SpecLine } from "#model/spec-section.ts"
import { follow, nodeOption } from "#normalize/document-set.ts"
import { keyOf } from "#resolve/canonical.ts"
import type { CanonicalKey } from "#resolve/canonical.ts"
import type { Resolution } from "#resolve/index.ts"
import { securitySchemeKey } from "#resolve/index.ts"
import * as Read from "#runtime/read.ts"

/**
 * The declared schemes of a document. `unusable` holds the schemes that were declared or added but refused, by name
 * with their origin, so an alternative naming one is refused with it rather than treated as undeclared; an added one
 * only the author requirement reaches, so a spec requirement naming it stays undeclared (AS-1). `checkRefused`
 * holds the pointers of the requirement names check refused as unresolved.
 */
export interface SchemeNormalization {
	/**
	 * Each 3.2 requirement name that reaches a scheme as a URI, to the name of the scheme it reaches
	 * (`reachedSchemes`).
	 */
	readonly byUri: ReadonlyMap<string, string>
	readonly checkRefused: ReadonlySet<string>
	readonly diagnostics: readonly Diagnostic[]
	readonly schemes: readonly SecurityScheme[]
	/**
	 * The author-supplied requirement (D-OQ3 (b)), carried here so every policy built from these
	 * schemes applies it where the spec declares no security.
	 */
	readonly supplied:
		| Readonly<{ _tag: "Supplied"; document: DocumentUri; requirement: readonly Requirement[] }>
		| Readonly<{ _tag: "Unsupplied" }>
	readonly unusable: ReadonlyMap<string, UnusableScheme>
}

/**
 * A declared or added scheme that was refused, by where it stands: a spec component, or an author config's
 * `security.add.schemes` entry. A requirement naming it is refused with that site related (SEC-02).
 */
interface UnusableScheme {
	readonly origin: Readonly<{ document: DocumentUri; pointer: JsonPointer }>
	readonly source: "author-supplied" | "spec"
}

/**
 * An effective policy. `listed` is the number of alternatives the effective list held before any
 * were refused; a caller raises an operation only when `listed > 0` and none remain.
 */
interface PolicyNormalization {
	readonly diagnostics: readonly Diagnostic[]
	readonly listed: number
	readonly policy: SecurityPolicy
}

/** A rule's finding at a pointer, before it is placed in the document that holds what it judges. */
interface RuleFinding {
	readonly advice: Advice
	readonly anchor: string
	readonly code: string
	readonly element: string
	readonly message: string
	readonly pointer: string
	/** Each related site, in the document it points into; none when it concerns no other place. */
	readonly related: readonly {
		readonly document: DocumentUri
		readonly pointer: string
	}[]
}

/**
 * A finding placed in the document it points into (the entry, another of its set, or the author config), and what it
 * refuses: the element it points at, or the whole document.
 */
interface Finding extends RuleFinding {
	readonly document: DocumentUri
	readonly scope: DiagnosticScope
}

/** What modelling one scheme gave: the scheme and its findings, or the findings alone where none is modelled. */
type Built<F = Finding> =
	| Readonly<{ _tag: "Modelled"; findings: readonly F[]; scheme: SecurityScheme }>
	| Readonly<{ _tag: "Unmodelled"; findings: readonly F[] }>

/** Whether a scheme of the list is modelled; none at an index past its end. */
const modelled = (built: ReadonlyArray<Built>, index: number): boolean =>
	built[index]?._tag === "Modelled"

/**
 * The text members of a Security Scheme Object that normalize reads.
 */
type SchemeText = "in" | "name" | "oauth2MetadataUrl" | "openIdConnectUrl" | "scheme"

const schemeTexts: ReadonlyArray<SchemeText> = [
	"in",
	"name",
	"oauth2MetadataUrl",
	"openIdConnectUrl",
	"scheme"
]

/**
 * The members of a Security Scheme Object that normalize reads: its `type`; whether it is deprecated, false where it
 * says nothing, as the specification defaults it; its `flows`, none where it states none; and the text members it
 * states, each under its member name, a member it leaves out not among them.
 */
interface SchemeFields {
	readonly deprecated: boolean
	readonly flows: Read.Members
	readonly texts: ReadonlyMap<SchemeText, string>
	readonly type: string
}

/**
 * The text members `names` that `node` states, each under its member name; refused when one holds no string.
 */
const statedTexts = <K extends string>(
	node: Read.Members,
	names: ReadonlyArray<K>
): Result.Result<ReadonlyMap<K, string>, Read.ReadIssues> =>
	Result.map(
		Result.all(
			Arr.map(names, (name) =>
				Result.map(
					Read.optionalMember(node, name, Read.string),
					Option.map((text) => [name, text] as const)
				)
			)
		),
		(texts) => new Map(Arr.getSomes(texts))
	)

/**
 * A Security Scheme Object's members: refused when the node is no object, has no string `type` or holds a member of
 * another type than its own.
 */
const schemeFields: Read.Reader<SchemeFields> = Read.object(
	(node) => ({
		deprecated: Result.map(
			Read.optionalMember(node, "deprecated", Read.boolean),
			Option.getOrElse(() => false)
		),
		flows: Result.map(
			Read.optionalMember(node, "flows", Read.members),
			Option.getOrElse((): Read.Members => ({}))
		),
		texts: statedTexts(node, schemeTexts),
		type: Read.member(node, "type", Read.string)
	}),
	Read.anything
)

/**
 * An author-supplied scheme, which the author config has read already, as the members normalize reads. The config
 * admits no discovery URL, so it states none.
 */
const addedFields = (
	added: NonNullable<NonNullable<AuthorConfig["security"]>["add"]>["schemes"][string]
): SchemeFields => ({
	deprecated: added.deprecated ?? false,
	flows: added.flows ?? {},
	texts: new Map(
		Arr.flatMap(
			[
				["in", added.in],
				["name", added.name],
				["scheme", added.scheme]
			] as const,
			([name, text]) => (text === undefined ? [] : [[name, text] as const])
		)
	),
	type: added.type
})

/**
 * The URL members of an OAuth Flow Object that a help line reads.
 */
type FlowUrl = "authorizationUrl" | "deviceAuthorizationUrl" | "refreshUrl" | "tokenUrl"

/**
 * The URL members a flow of `kind` reads: `deviceAuthorizationUrl` belongs to the 3.2 `deviceAuthorization` flow and
 * is read only there.
 */
const flowUrls = (kind: FlowKind): ReadonlyArray<FlowUrl> => [
	"authorizationUrl",
	...(kind === "deviceAuthorization" ? (["deviceAuthorizationUrl"] as const) : []),
	"refreshUrl",
	"tokenUrl"
]

/**
 * A Security Requirement Object: each scheme name with its scopes.
 */
type Requirement = Readonly<Record<string, ReadonlyArray<string>>>

const requirementObject: Read.Reader<Requirement> = Read.record(
	Read.string,
	Read.array(Read.string)
)

/**
 * The OAuth flows normalize knows, each with the inventory row and specification anchor of its token acquisition and
 * whether that acquisition is refused for good.
 */
const flowRules = {
	authorizationCode: { anchor: "oauth-flows-authorization-code", permanent: false, row: "OAF-05" },
	clientCredentials: { anchor: "oauth-flows-client-credentials", permanent: false, row: "OAF-04" },
	deviceAuthorization: {
		anchor: "oauth-flows-device-authorization",
		permanent: false,
		row: "OAF-06"
	},
	implicit: { anchor: "oauth-flows-implicit", permanent: true, row: "OAF-02" },
	password: { anchor: "oauth-flows-password", permanent: true, row: "OAF-03" }
} as const

type FlowKind = keyof typeof flowRules

/**
 * Whether a flow name is one normalize knows.
 */
const isFlowKind = (name: string): name is FlowKind => Record.has<string, unknown>(flowRules, name)

const acquisitionHint = (permanent: boolean): string =>
	permanent
		? "This flow is permanently refused. Supply an access token obtained elsewhere."
		: "The generated CLI does not acquire tokens. Supply an access token obtained elsewhere."

const toDiagnostic = (resolution: Resolution, finding: Finding): Effect.Effect<Diagnostic> => {
	const { openapi } = resolution

	return makeDiagnostic({
		advice: finding.advice,
		code: finding.code,
		document: finding.document,
		element: finding.element,
		message: finding.message,
		openapi,
		pointer: finding.pointer,
		related: finding.related,
		scope: finding.scope,
		severity: "refusal",
		specSection: specSectionUrl(resolution.line, finding.anchor)
	})
}

const invalidScheme = (pointer: string): Built<RuleFinding> => ({
	_tag: "Unmodelled",
	findings: [
		{
			advice: plainAdvice,
			anchor: "security-scheme-type",
			code: "SSC-02/invalid-scheme",
			element: "Security Scheme Object",
			message: "The security scheme is malformed.",
			pointer,
			related: []
		}
	]
})

const acquisitionFindings = (fields: SchemeFields, pointer: string): readonly RuleFinding[] => {
	if (fields.type === "openIdConnect") {
		return [
			{
				anchor: "security-scheme-open-id-connect-url",
				code: "SSC-19/token-acquisition",
				element: "Security Scheme Object",
				advice: advised(acquisitionHint(false)),
				message: "Token acquisition through OpenID Connect is refused.",
				pointer,
				related: []
			}
		]
	}

	if (fields.type !== "oauth2") {
		return []
	}

	return Arr.map(Arr.filter(Record.keys(fields.flows), isFlowKind), (flow): RuleFinding => {
		const rule = flowRules[flow]

		return {
			anchor: rule.anchor,
			code: `${rule.row}/token-acquisition`,
			element: "OAuth Flow Object",
			advice: advised(acquisitionHint(rule.permanent)),
			message: "Token acquisition through this OAuth flow is refused.",
			pointer: childPointer(childPointer(pointer, "flows"), flow),
			related: []
		}
	})
}

type SchemeKind = SecurityScheme["kind"]

type OAuthFlows = Extract<SchemeKind, { readonly type: "oauth2Token" }>["flows"]

type OAuthFlow = OAuthFlows[number]

/**
 * One flow of `kind`'s help-only data, sanitized: the URLs it states that the flow reads (`flowUrls`), each under its
 * member name, and its scopes, none where it states none; refused when the node is no object or holds a member of
 * another type than its own.
 */
const flowHelp = (kind: FlowKind): Read.Reader<OAuthFlow> => {
	const urls = flowUrls(kind)

	return (value) =>
		Result.map(
			Read.object(
				(node) => ({
					scopes: Result.map(
						Read.optionalMember(node, "scopes", Read.record(Read.string, Read.string)),
						Option.getOrElse((): Readonly<Record<string, string>> => ({}))
					),
					urls: statedTexts(node, urls)
				}),
				Read.anything
			)(value),
			(read): OAuthFlow => ({
				kind,
				scopes: Arr.map(Record.toEntries(read.scopes), ([name, description]) => ({
					description: stripUnsafeText(description),
					name: stripUnsafeText(name)
				})),
				urls: Arr.flatMap(flowUrlFields, (field) => {
					const url = read.urls.get(field)

					return url === undefined ? [] : [{ field, url: stripUnsafeText(url) }]
				})
			})
		)
}

/**
 * The help-only flows of an `oauth2` node by flow kind, in the order of `flowRules`, or none when a known flow is
 * malformed. Unknown flow names carry nothing a help line needs and are skipped.
 */
const flowsOf = (flows: Read.Members): Option.Option<OAuthFlows> =>
	Option.all(
		Arr.flatMap(oauthFlowKinds, (kind) =>
			Record.get(flows, kind).pipe(
				Option.map((json) => Result.getSuccess(flowHelp(kind)(json))),
				Option.toArray
			)
		)
	)

/**
 * A scheme node modelled: its kind and the inventory row of that kind.
 */
interface Modelled {
	readonly kind: SchemeKind
	readonly row: RowId
}

/**
 * What a scheme node models as: its kind, or the findings that refuse it.
 */
type Modelling = Result.Result<Modelled, readonly RuleFinding[]>

/**
 * The refusal of a scheme node that is not a scheme normalize can model.
 */
const malformed = (pointer: string): Modelling => Result.fail(invalidScheme(pointer).findings)

/**
 * The `apiKey` locations normalize sends, each modelling a scheme's name there: a cookie or header name must be a
 * token, refused with its own finding when it is not, and a query name a wire name.
 */
const apiKeyLocations = {
	cookie: (name: string, pointer: string): Modelling =>
		isCookieName(name)
			? Result.succeed({ kind: { in: "cookie", name, type: "apiKey" }, row: "SSC-14" })
			: Result.fail([
					{
						anchor: "security-scheme-name",
						code: "SSC-14/invalid-cookie-name",
						element: "Security Scheme Object",
						advice: advised(
							'A cookie name must be an RFC 6265 token: no space, control, or any of ()<>@,;:\\"/[]?={}.'
						),
						message: "The cookie apiKey name is not a valid cookie name.",
						pointer,
						related: []
					}
				]),
	header: (name: string, pointer: string): Modelling =>
		isHeaderName(name)
			? Result.succeed({ kind: { in: "header", name, type: "apiKey" }, row: "SSC-12" })
			: Result.fail([
					{
						anchor: "security-scheme-name",
						code: "SSC-12/invalid-header-name",
						element: "Security Scheme Object",
						advice: advised(
							'A header name must be an RFC 9110 token: no space, control, non-ASCII, or any of ()<>@,;:\\"/[]?={}.'
						),
						message: "The header apiKey name is not a valid header name.",
						pointer,
						related: []
					}
				]),
	query: (name: string, pointer: string): Modelling =>
		isWireName(name)
			? Result.succeed({ kind: { in: "query", name, type: "apiKey" }, row: "SSC-13" })
			: malformed(pointer)
} as const

type ApiKeyLocation = keyof typeof apiKeyLocations

const isApiKeyLocation = (location: string): location is ApiKeyLocation =>
	Record.has<string, unknown>(apiKeyLocations, location)

/**
 * The `http` schemes normalize sends, case-insensitively, each with its inventory row.
 */
const httpRows = { basic: "SSC-15", bearer: "SSC-16" } as const

type HttpScheme = keyof typeof httpRows

const isHttpScheme = (scheme: string): scheme is HttpScheme =>
	Record.has<string, unknown>(httpRows, scheme)

/**
 * An `http` scheme: basic or bearer; any other is refused as unsupported.
 */
const httpOf = (fields: SchemeFields, pointer: string): Modelling =>
	Option.fromUndefinedOr(fields.texts.get("scheme")).pipe(
		Option.map(Str.toLowerCase),
		Option.filter(isHttpScheme),
		Option.match({
			onNone: () =>
				Result.fail([
					{
						anchor: "security-scheme-scheme",
						code: "SSC-17/unsupported-scheme",
						element: "Security Scheme Object",
						advice: advised("Only the basic and bearer http schemes are supported."),
						message: "The http authentication scheme is not supported.",
						pointer,
						related: []
					}
				]),
			onSome: (scheme) => Result.succeed({ kind: { scheme, type: "http" }, row: httpRows[scheme] })
		})
	)

/**
 * The modelled kind and inventory row of a scheme node, or the findings that refuse it: malformed when the type is
 * unknown, an `apiKey` has no name or another location, an `oauth2` flow is malformed or an `openIdConnect` scheme has
 * no discovery URL. `oauth2MetadataUrl` is a 3.2 field and is recorded only on 3.2.
 */
const kindOf = (fields: SchemeFields, line: SpecLine, pointer: string): Modelling => {
	if (fields.type === "apiKey") {
		return Option.match(
			Option.all({
				location: Option.filter(Option.fromUndefinedOr(fields.texts.get("in")), isApiKeyLocation),
				name: Option.fromUndefinedOr(fields.texts.get("name"))
			}),
			{
				onNone: () => malformed(pointer),
				onSome: ({ location, name }) => apiKeyLocations[location](name, pointer)
			}
		)
	}

	if (fields.type === "http") {
		return httpOf(fields, pointer)
	}

	if (fields.type === "mutualTLS") {
		return Result.succeed({ kind: { type: "mutualTls" }, row: "SSC-20" })
	}

	if (fields.type === "oauth2") {
		const metadata = Option.fromUndefinedOr(fields.texts.get("oauth2MetadataUrl")).pipe(
			Option.filter(() => line === "3.2"),
			Option.match({
				onNone: (): OAuthMetadata => ({ _tag: "FlowsOnly" }),
				onSome: (url): OAuthMetadata => ({ _tag: "Published", url: stripUnsafeText(url) })
			})
		)

		return flowsOf(fields.flows).pipe(
			Option.match({
				onNone: () => malformed(pointer),
				onSome: (flows) =>
					Result.succeed({ kind: { flows, metadata, type: "oauth2Token" }, row: "SSC-18" })
			})
		)
	}

	return Option.fromUndefinedOr(fields.texts.get("openIdConnectUrl")).pipe(
		Option.filter(() => fields.type === "openIdConnect"),
		Option.match({
			onNone: () => malformed(pointer),
			onSome: (url) =>
				Result.succeed({
					kind: { openIdConnectUrl: stripUnsafeText(url), type: "oidcToken" },
					row: "SSC-19"
				})
		})
	)
}

/**
 * Where a scheme is declared: its pointer, the document that holds it, the OAS line of the spec it
 * serves and whether the spec or the author config declares it. A finding about an author-supplied
 * scheme points into the config.
 */
interface Site {
	readonly document: DocumentUri
	readonly line: SpecLine
	readonly pointer: JsonPointer
	readonly source: SecurityScheme["source"]
}

/**
 * A scheme modelled from its node's members; a scheme with an empty name is malformed.
 */
const modelFields = (name: string, site: Site, node: SchemeFields): Built<RuleFinding> => {
	const { pointer } = site

	return Result.match(kindOf(node, site.line, pointer), {
		onFailure: (findings): Built<RuleFinding> => ({ _tag: "Unmodelled", findings }),
		onSuccess: (read) =>
			Str.isEmpty(name)
				? invalidScheme(pointer)
				: {
						_tag: "Modelled",
						findings: acquisitionFindings(node, pointer),
						scheme: {
							credentialSources: node.type === "mutualTLS" ? ["env"] : ["file", "env", "prompt"],
							deprecated: node.deprecated,
							kind: read.kind,
							name,
							origin: { document: site.document, pointer },
							rows: ["SSC-01", read.row],
							source: site.source
						}
					}
	})
}

/** A scheme's findings, placed in the document that holds the scheme. */
const inDocument = (document: DocumentUri, built: Built<RuleFinding>): Built => ({
	...built,
	findings: Arr.map(built.findings, (finding): Finding => ({
		...finding,
		document,
		scope: elementScope
	}))
})

/**
 * Models one scheme node. An author-supplied scheme, or one in another document of the set, is
 * judged by the same rules as one the entry declares; only the document its findings and origin
 * name differs.
 */
const modelScheme = (name: string, site: Site, fields: SchemeFields): Built =>
	inDocument(site.document, modelFields(name, site, fields))

/** The spec scheme `name` at `pointer` of `document`, after its `$ref` chain. */
const buildScheme = (
	resolution: Resolution,
	name: string,
	document: DocumentUri,
	pointer: JsonPointer
): Built => {
	const target = follow(resolution, { document, pointer })
	const read = Option.flatMap(nodeOption(resolution, target), (json) =>
		Result.getSuccess(schemeFields(json))
	)

	return Option.match(read, {
		onNone: () => inDocument(document, invalidScheme(pointer)),
		onSome: (fields) =>
			modelScheme(name, { document, line: resolution.line, pointer, source: "spec" }, fields)
	})
}

/**
 * A scheme a 3.2 requirement name reaches as a URI outside the entry's components (SEC-10): where
 * it stands in the set and the name it is modelled under.
 */
interface Reached {
	readonly document: DocumentUri
	readonly name: string
	readonly pointer: JsonPointer
}

/** The `<name>` of a key at `/components/securitySchemes/<name>` of its document. */
const componentToken = (key: CanonicalKey): string | undefined => {
	const tokens = Result.getOrUndefined(parsePointerResult(key.pointer))

	return tokens?.length === 3 && tokens[0] === "components" && tokens[1] === "securitySchemes"
		? tokens[2]
		: undefined
}

/**
 * The requirement names of the root list, each operation's list and the author config's
 * requirement, in that order.
 */
const requirementNames = (
	resolution: Resolution,
	author: AuthorConfigSource
): readonly string[] => {
	const namesOf = (owner: Json): readonly string[] =>
		Arr.flatMap(Arr.filter(listAt(owner, "security"), isObject), Record.keys)
	const operations = Arr.flatMap(pathItems(resolution), (item) => operationsOf(resolution, item))

	return [
		...namesOf(resolution.value),
		...Arr.flatMap(operations, (operation) => namesOf(operation.node)),
		...Arr.flatMap(author.config.security?.add?.requirement ?? [], Record.keys)
	]
}

/**
 * How the requirement names that reach a scheme as 3.2 URIs (`securitySchemeKey`) are read: `byUri`
 * maps each to the name of the scheme it reaches, and `reached` lists the schemes outside the
 * entry's components, modelled after the declared ones, each once, in the order the names first
 * reach it. An entry component is named by its component name, which off 3.2 is the only scheme a
 * name reaches. Any other scheme takes its own component name when it stands at
 * `/components/securitySchemes/<name>` of its document and no scheme is declared or added under it,
 * no requirement writes it and no earlier scheme took it; else the URI as first written, which no
 * declared scheme's name can be (SEC-10/uri-like-name).
 */
const reachedSchemes = (
	resolution: Resolution,
	taken: ReadonlySet<string>,
	written: readonly string[]
): { readonly byUri: ReadonlyMap<string, string>; readonly reached: readonly Reached[] } => {
	const used = new Set([...taken, ...written])
	const byKey = new Map<string, Reached>()
	const byUri = new Map<string, string>()
	for (const name of written) {
		const key = securitySchemeKey(resolution, name)
		const tokens = Option.flatMap(key, (found) =>
			Result.getSuccess(parsePointerResult(found.pointer))
		)
		if (taken.has(name) || Option.isNone(key) || Option.isNone(tokens)) {
			continue
		}

		const own = componentToken(key.value)
		if (key.value.document === resolution.document && own !== undefined) {
			byUri.set(name, own)
			continue
		}

		const chosen =
			byKey.get(keyOf(key.value))?.name ?? (own !== undefined && !used.has(own) ? own : name)
		used.add(chosen)
		byKey.set(keyOf(key.value), {
			document: key.value.document,
			name: chosen,
			pointer: formatPointer(tokens.value)
		})
		byUri.set(name, chosen)
	}

	return { byUri, reached: Arr.fromIterable(byKey.values()) }
}

/**
 * What author-supplied security needs: the author config and the document it was read from
 * (D-OQ3 (b)).
 */
interface AuthorConfigSource {
	readonly config: AuthorConfig
	readonly configDocument: DocumentUri
}

const addRequirementPointer = formatPointer(["security", "add", "requirement"])

const collision = (author: AuthorConfigSource, name: string): Finding => ({
	anchor: "security-scheme-object",
	code: "CFG-1/scheme-name-collision",
	document: author.configDocument,
	element: "Author config",
	advice: advised(
		"Rename the added scheme; the spec already declares a security scheme with this name."
	),
	message: "An added security scheme has the name of a declared one.",
	pointer: formatPointer(["security", "add", "schemes", name]),
	related: [],
	scope: documentScope
})

interface Added {
	readonly built: readonly Built[]
	readonly names: readonly string[]
}

/**
 * The schemes `security.add` contributes, in config order. A collision with a declared name is a
 * document-scope refusal and the added scheme is dropped.
 */
const addedSchemes = (
	declared: ReadonlySet<string>,
	author: AuthorConfigSource,
	line: SpecLine
): Added => {
	const entries = Record.toEntries(author.config.security?.add?.schemes ?? {})
	const built = Arr.map(entries, ([name, node]): Built =>
		declared.has(name)
			? { _tag: "Unmodelled", findings: [collision(author, name)] }
			: modelScheme(
					name,
					{
						document: author.configDocument,
						line,
						pointer: formatPointer(["security", "add", "schemes", name]),
						source: "author-supplied"
					},
					addedFields(node)
				)
	)

	return { built, names: Arr.map(entries, ([name]) => name) }
}

/**
 * The codes check raises at a requirement name that reaches no scheme (src/check/grammar.ts).
 */
const unresolvedCodes: ReadonlySet<string> = new Set([
	"SEC-09/unresolved-scheme",
	"SEC-10/unresolved-scheme"
])

/**
 * Normalizes `components.securitySchemes` into scheme entities (design 6.5). A scheme that cannot
 * be modelled is refused at element scope and listed in `unusable`. An `oauth2` or `openIdConnect`
 * scheme stays usable through an operator-supplied token, with its flows, scopes and discovery URL
 * recorded for help only; its token acquisition is refused at element scope (D-SEC1), and a scheme
 * whose every flow is refused stays usable (design 10.4). With
 * `author`, the schemes of `security.add` follow the declared ones, marked `author-supplied`; a
 * name that is also declared is refused at document scope and the declared scheme stays. On 3.2
 * a scheme a requirement names as a URI outside the entry's components, in another document of
 * the set among them, is modelled after the declared ones (`reachedSchemes`). `checkFindings` are
 * the spec-text check findings of the run; a requirement name they refuse as
 * unresolved gets no second diagnostic from `normalizeSecurityPolicy`.
 */
export const normalizeSecuritySchemes = Effect.fnUntraced(function* normalizeSecuritySchemes(
	resolution: Resolution,
	author: AuthorConfigSource,
	checkFindings: readonly Diagnostic[]
): Effect.fn.Return<SchemeNormalization> {
	const schemes = { document: resolution.document, pointer: "/components/securitySchemes" }
	const names = nodeOption(resolution, schemes).pipe(
		Option.filter(isObject),
		Option.match({ onNone: (): string[] => [], onSome: (map) => Record.keys(map) })
	)
	const refused = new Set<string>(
		Arr.map(
			Arr.filter(
				resolution.diagnostics,
				(diagnostic) => diagnostic.code === "SEC-10/uri-like-name"
			),
			(diagnostic) => diagnostic.pointer
		)
	)
	const built = Arr.map(names, (name): Built => {
		const pointer = formatPointer(["components", "securitySchemes", name])

		return refused.has(pointer)
			? { _tag: "Unmodelled", findings: [] }
			: buildScheme(resolution, name, resolution.document, pointer)
	})
	const uris = reachedSchemes(
		resolution,
		new Set([...names, ...Record.keys(author.config.security?.add?.schemes ?? {})]),
		requirementNames(resolution, author)
	)
	const reached = Arr.map(uris.reached, (scheme) =>
		buildScheme(resolution, scheme.name, scheme.document, scheme.pointer)
	)
	const extra = addedSchemes(new Set(names), author, resolution.line)
	const all = [...built, ...reached, ...extra.built]
	const diagnostics = yield* Effect.forEach(
		Arr.flatMap(all, (one) => one.findings),
		(finding) => toDiagnostic(resolution, finding)
	)

	const requirement = author.config.security?.add?.requirement
	const supplied: SchemeNormalization["supplied"] =
		requirement === undefined
			? { _tag: "Unsupplied" }
			: { _tag: "Supplied", document: author.configDocument, requirement }

	return {
		byUri: uris.byUri,
		checkRefused: new Set(
			Arr.map(
				Arr.filter(
					checkFindings,
					(finding) => finding.document === resolution.document && unresolvedCodes.has(finding.code)
				),
				(finding) => finding.pointer
			)
		),
		diagnostics,
		schemes: Arr.flatMap(all, (one) => (one._tag === "Modelled" ? [one.scheme] : [])),
		supplied,
		unusable: new Map([
			...Arr.flatMap(names, (name, index): readonly (readonly [string, UnusableScheme])[] =>
				!modelled(built, index)
					? [
							[
								name,
								{
									origin: {
										document: resolution.document,
										pointer: formatPointer(["components", "securitySchemes", name])
									},
									source: "spec"
								}
							]
						]
					: []
			),
			...Arr.flatMap(
				uris.reached,
				(scheme, index): readonly (readonly [string, UnusableScheme])[] =>
					!modelled(reached, index)
						? [
								[
									scheme.name,
									{
										origin: { document: scheme.document, pointer: scheme.pointer },
										source: "spec"
									}
								]
							]
						: []
			),
			...Arr.flatMap(extra.names, (name, index): readonly (readonly [string, UnusableScheme])[] =>
				!names.includes(name) && !modelled(extra.built, index)
					? [
							[
								name,
								{
									origin: {
										document: author.configDocument,
										pointer: formatPointer(["security", "add", "schemes", name])
									},
									source: "author-supplied"
								}
							]
						]
					: []
			)
		])
	}
})

interface Scope {
	readonly declared: ReadonlyMap<string, SecurityScheme>
	readonly unusable: ReadonlyMap<string, UnusableScheme>
}

/**
 * The author requirement reaches every scheme; a spec requirement reaches only the spec's (AS-1).
 */
interface Lookup {
	readonly author: Scope
	readonly spec: Scope
}

/**
 * Built once per policy, so a requirement entry costs one map probe.
 */
const lookupOf = (schemes: SchemeNormalization): Lookup => ({
	author: {
		declared: new Map(Arr.map(schemes.schemes, (scheme) => [scheme.name, scheme])),
		unusable: schemes.unusable
	},
	spec: {
		declared: new Map(
			Arr.map(
				Arr.filter(schemes.schemes, (scheme) => scheme.source === "spec"),
				(scheme) => [scheme.name, scheme]
			)
		),
		unusable: new Map(
			Arr.filter([...schemes.unusable], ([, unusable]) => unusable.source === "spec")
		)
	}
})

interface Source {
	readonly pointer: JsonPointer
	readonly rows: ReadonlyArray<RowId>
}

/**
 * Whose security policy is normalized: the document root's, or an operation's, by the reference tokens of the
 * operation object.
 */
type PolicyOwner =
	| { readonly kind: "root" }
	| { readonly kind: "operation"; readonly tokens: ReadonlyArray<string> }

const rootList: Source = { pointer: formatPointer(["security"]), rows: ["SEC-01", "SEC-03"] }

/**
 * The lists an owner's policy reads, nearest first: an operation's own `security`, then the root's; the root's alone.
 */
const listsOf = (owner: PolicyOwner): readonly Source[] => {
	switch (owner.kind) {
		case "root":
			return [rootList]
		case "operation":
			return [
				{ pointer: formatPointer([...owner.tokens, "security"]), rows: ["SEC-01", "SEC-04"] },
				rootList
			]
	}
}

/**
 * Where an owner's undeclared policy points: the document root, or the operation object.
 */
const ownerPointer = (owner: PolicyOwner): JsonPointer => {
	switch (owner.kind) {
		case "root":
			return rootPointer
		case "operation":
			return formatPointer(owner.tokens)
	}
}

/**
 * Operation `security` replaces the root list; with neither the policy is undeclared (design 6.5). Each listed
 * alternative is its Security Requirement Object as read, or the issues that refuse it as malformed.
 */
const effectiveList = (
	resolution: Resolution,
	owner: PolicyOwner
):
	| {
			readonly list: readonly Result.Result<Requirement, Read.ReadIssues>[]
			readonly source: Source
	  }
	| undefined => {
	for (const source of listsOf(owner)) {
		const list = nodeOption(resolution, {
			document: resolution.document,
			pointer: source.pointer
		}).pipe(Option.filter(isArray))
		if (Option.isSome(list)) {
			return {
				list: Arr.map(list.value, requirementObject),
				source
			}
		}
	}

	return undefined
}

/** A requirement judged: an alternative of its uses, or refused, with its findings either way. */
type Judged =
	| Readonly<{
			_tag: "Alternative"
			findings: readonly RuleFinding[]
			uses: readonly { readonly scheme: string; readonly scopes: readonly string[] }[]
	  }>
	| Readonly<{ _tag: "Refused"; findings: readonly RuleFinding[] }>

interface Named {
	readonly checkRefused: ReadonlySet<string>
	readonly name: string
	readonly pointer: string
	readonly resolved: string
	/**
	 * The entries come from the author config, which check never reads.
	 */
	readonly supplied: boolean
	readonly unusable: ReadonlyMap<string, UnusableScheme>
}

/**
 * The refusal of a requirement name that names no usable scheme, or None when check already raised
 * the one diagnostic for it; either way its alternative is dropped.
 */
const nameRefusal = (resolution: Resolution, named: Named): Option.Option<RuleFinding> => {
	const { name, resolved } = named
	const pointer = childPointer(named.pointer, name)
	const unusable = named.unusable.get(resolved)
	if (unusable !== undefined) {
		return Option.some({
			advice: plainAdvice,
			anchor: "security-requirements-name",
			code: "SEC-02/unusable-scheme",
			element: "Security Requirement Object",
			message: "The requirement names a security scheme that is refused.",
			pointer,
			related: [unusable.origin]
		})
	}

	if (!named.supplied && named.checkRefused.has(pointer)) {
		return Option.none()
	}

	return Option.some({
		advice: plainAdvice,
		anchor: "security-requirements-name",
		code: `${resolution.line === "3.2" ? "SEC-10" : "SEC-09"}/undeclared-scheme`,
		element: "Security Requirement Object",
		message: "The requirement names a security scheme that is not declared.",
		pointer,
		related: []
	})
}

/**
 * Whether a scheme writes the one `Authorization` header (design 6.5 Conflicting Authorization
 * schemes): http basic or bearer, oauth2, openIdConnect, or an apiKey header named Authorization.
 */
const setsAuthorization = ({ kind }: SecurityScheme): boolean => {
	if (kind.type === "apiKey") {
		return kind.in === "header" && Str.toLowerCase(kind.name) === "authorization"
	}

	return kind.type === "http" || kind.type === "oauth2Token" || kind.type === "oidcToken"
}

/**
 * The refusal of an alternative whose schemes write the `Authorization` header more than once, so
 * that every scheme cannot be satisfied (SEC-05); undefined when at most one writes it.
 */
const conflictRefusal = (
	schemes: ReadonlyMap<string, SecurityScheme>,
	pointer: string
): RuleFinding | undefined => {
	const writers = Arr.filter([...schemes.values()], setsAuthorization)

	return writers.length < 2
		? undefined
		: {
				anchor: "security-requirement-object",
				code: "SEC-01/conflicting-authorization",
				element: "Security Requirement Object",
				advice: advised(
					"Each of these schemes sets the Authorization header, so one request cannot carry both. Use another alternative."
				),
				message: "The alternative requires two schemes that both set the Authorization header.",
				pointer,
				related: Arr.map(writers, (scheme) => ({
					document: scheme.origin.document,
					pointer: scheme.origin.pointer
				}))
			}
}

/**
 * `supplied`: the entries come from the author config, so they alone reach the added schemes and
 * normalize reports their undeclared names itself.
 */
const judge = (
	resolution: Resolution,
	schemes: SchemeNormalization,
	lookup: Lookup,
	entries: readonly (readonly [string, readonly string[]])[],
	pointer: string,
	supplied: boolean
): Judged => {
	const findings: RuleFinding[] = []
	let refused = false
	const { declared: byName, unusable } = supplied ? lookup.author : lookup.spec
	const used: { readonly scheme: string; readonly scopes: readonly string[] }[] = []
	const reached = new Map<string, SecurityScheme>()
	for (const [name, scopes] of entries) {
		const exact = byName.has(name) || unusable.has(name)
		const resolved = exact ? name : (schemes.byUri.get(name) ?? name)
		const declared = byName.get(resolved)
		if (declared !== undefined) {
			used.push({ scheme: resolved, scopes })
			reached.set(resolved, declared)
		}

		if (declared === undefined) {
			const refusal = nameRefusal(resolution, {
				checkRefused: schemes.checkRefused,
				name,
				pointer,
				resolved,
				supplied,
				unusable
			})
			if (Option.isNone(refusal)) {
				refused = true
			} else {
				findings.push(refusal.value)
			}
		}
	}

	const conflict = conflictRefusal(reached, pointer)
	if (conflict !== undefined) {
		findings.push(conflict)
	}

	return findings.length > 0 || refused
		? { _tag: "Refused", findings }
		: { _tag: "Alternative", findings, uses: used }
}

/**
 * Normalizes the effective security policy of its owner, an operation or the root (design 6.5). An alternative that
 * names an undeclared or refused scheme, or two schemes that each set the `Authorization` header
 * (`SEC-01/conflicting-authorization`), is removed whole with element-scope refusals and never
 * dropped silently. A `mutualTLS` scheme is usable like any other (design 6.5, D-SEC3). A spec name
 * check already refused as unresolved keeps that one diagnostic and gets no second here. Raising an
 * operation with no alternative left is the caller's job (`listed`).
 */
export const normalizeSecurityPolicy = Effect.fnUntraced(function* normalizeSecurityPolicy(
	resolution: Resolution,
	schemes: SchemeNormalization,
	owner: PolicyOwner
): Effect.fn.Return<PolicyNormalization> {
	const spec = effectiveList(resolution, owner)
	const lookup = lookupOf(schemes)
	/**
	 * `security.add` applies as if declared, only where the spec declares no security (D-OQ10).
	 */
	const supplied =
		spec === undefined && schemes.supplied._tag === "Supplied"
			? {
					document: schemes.supplied.document,
					list: Arr.map(
						schemes.supplied.requirement,
						(requirement): Result.Result<Requirement, Read.ReadIssues> =>
							Result.succeed(requirement)
					),
					source: {
						pointer: addRequirementPointer,
						rows: ["CFG-1", "SEC-01", "SEC-08"]
					} satisfies Source
				}
			: undefined
	const effective =
		supplied ??
		pipe(
			spec,
			UndefinedOr.map((declared) => ({ ...declared, document: resolution.document }))
		)
	const source: Source = effective?.source ?? {
		pointer: ownerPointer(owner),
		rows: ["SEC-08"]
	}
	const judged = Arr.map(effective?.list ?? [], (requirement, index) => {
		const pointer = childPointer(source.pointer, String(index))

		return Result.match(requirement, {
			onFailure: (): Judged => ({
				_tag: "Refused",
				findings: [
					{
						advice: plainAdvice,
						anchor: "security-requirement-object",
						code: "SEC-01/invalid-requirement",
						element: "Security Requirement Object",
						message: "The security requirement is malformed.",
						pointer,
						related: []
					}
				]
			}),
			onSuccess: (read) =>
				judge(resolution, schemes, lookup, Record.toEntries(read), pointer, supplied !== undefined)
		})
	})
	const diagnostics = yield* Effect.forEach(
		Arr.flatMap(judged, (one) => one.findings),
		(finding) =>
			toDiagnostic(resolution, {
				...finding,
				document: supplied === undefined ? resolution.document : supplied.document,
				scope: elementScope
			})
	)
	const policy: SecurityPolicy = {
		alternatives: Arr.getSomes(
			Arr.map(judged, (one) =>
				one._tag === "Alternative" ? Option.some({ uses: one.uses }) : Option.none()
			)
		),
		declared: effective !== undefined,
		origin: { document: effective?.document ?? resolution.document, pointer: source.pointer },
		rows: source.rows
	}

	return { diagnostics, listed: judged.length, policy }
})
