/** What the properties of help-text.test.ts read: its spaces, models and helpers. */

import { jsonText, type Json } from "@bjornpagen/grizzle-text/utf8"
import {
	array,
	boolean,
	characterOf,
	element,
	type Gen,
	int,
	map,
	oneOf,
	option,
	string,
	subarray,
	uniqueArray,
	weighted
} from "@bjornpagen/testing/gen"
import { regex } from "arkregex"
import {
	Array as Arr,
	Option,
	JsonPointer as Pointers,
	Predicate,
	Record,
	String as Str
} from "effect"
import { operationHelp } from "#emit/help.ts"
import type {
	HelpBodyField,
	HelpCertificate,
	HelpCredential,
	HelpFlag,
	HelpFlagSource,
	HelpInput,
	LaterParts
} from "#emit/help.ts"
import {
	fixedDocumentUri,
	isHeaderName,
	isMediaType,
	isMethodToken,
	isPathTemplate,
	isWireName,
	type SafeText,
	stripUnsafeText
} from "#model/brands.ts"
import {
	concerns,
	documentScope,
	elementScope,
	operationOfScope,
	plainAdvice,
	scopeName,
	subjectName
} from "#model/diagnostic.ts"
import type { Diagnostic, DiagnosticScope } from "#model/diagnostic.ts"
import type {
	Body,
	EncodingRule,
	OAuthMetadata,
	OperationName,
	MediaAlternative,
	NonStandard,
	Operation,
	Parameter,
	RequestBody,
	ResponseCase,
	RowId,
	SecurityPolicy,
	SecurityScheme,
	StyleSerialization
} from "#model/entities.ts"
import { noBody, bodyAlternatives, unnamed, unnested, byType } from "#model/entities.ts"
import { isJsonPointer } from "#model/pointer.ts"
import { plainAlternative } from "#test/support/alternative.ts"
import { branded } from "#test/support/brands.ts"
import { routedOperation } from "#test/support/diagnostic.ts"
import { statedDescription, docsFrom, statedSummary } from "#test/support/docs.ts"

const document = fixedDocumentUri("file:///help/openapi.json")

const origin = { document, pointer: branded(isJsonPointer, "/paths") } as const

/** Characters help must keep out of a terminal line, beside plain, wide and separator characters. */
const HOSTILE: ReadonlyArray<string> = [
	"\n",
	"\t",
	"\u0007",
	"\u001b",
	"\u007f",
	"\u200e",
	"\u202e",
	"\u2028",
	"\u2029",
	"\ud800"
]

const TEXT_CHARS: Arr.NonEmptyReadonlyArray<string> = [
	"a",
	"Z",
	" ",
	"é",
	"中",
	"-",
	".",
	...HOSTILE
]

/** Text a spec may hold: plain, wide, and hostile. */
const textGen: Gen<string> = string(characterOf(TEXT_CHARS), { min: 1, max: 8 })

/** Text the model already holds as safe: sanitized at normalization, LF and TAB kept. */
const safeText: Gen<SafeText> = map(textGen, stripUnsafeText)

const WIRE_CHARS: Arr.NonEmptyReadonlyArray<string> = [
	"a",
	"Z",
	" ",
	"é",
	"中",
	"-",
	".",
	"\u200e",
	"\u202e",
	"\u2028"
]

/** A wire name: no control or lone surrogate, as the model admits, but format characters and separators kept. */
const wireName: Gen<string> = string(characterOf(WIRE_CHARS), { min: 1, max: 6 })

const FLAG_NAMES: Arr.NonEmptyReadonlyArray<string> = [
	"name",
	"limit",
	"if-match",
	"address.city",
	"file",
	"file-content-type",
	"file-x-trace",
	"x-trace",
	"part",
	"id"
]

const SCHEME_NAMES: Arr.NonEmptyReadonlyArray<string> = [
	"bearerAuth",
	"apiKey",
	"oauth",
	"oidc",
	"mtls",
	"basic"
]

/** The OAuth flow kinds, in the order help lists them. */
const FLOW_KINDS = [
	"authorizationCode",
	"clientCredentials",
	"deviceAuthorization",
	"implicit",
	"password"
] as const

type SchemeKind = SecurityScheme["kind"]

const schemeKindGen: Gen<SchemeKind> = oneOf<SchemeKind>([
	(s) => ({
		in: "header",
		name: branded(isHeaderName, s.draw(element(["X-API-Key", "Token"]))),
		type: "apiKey"
	}),
	(s) => ({ in: "query", name: branded(isWireName, s.draw(wireName)), type: "apiKey" }),
	(s) => ({ scheme: s.draw(element<"basic" | "bearer">(["basic", "bearer"])), type: "http" }),
	(s) => ({
		flows: Arr.map(s.draw(subarray(FLOW_KINDS)), (kind) => {
			const urls = Arr.map(
				s.draw(subarray(["authorizationUrl", "tokenUrl", "refreshUrl"] as const)),
				(field) => ({ field, url: s.draw(safeText) })
			)

			return {
				kind,
				scopes: s.draw(
					array((t) => ({ description: t.draw(safeText), name: t.draw(safeText) }), {
						min: 0,
						max: 2
					})
				),
				urls
			}
		}),
		metadata: Option.match(s.draw(option(safeText)), {
			onNone: (): OAuthMetadata => ({ _tag: "FlowsOnly" }),
			onSome: (url): OAuthMetadata => ({ _tag: "Published", url })
		}),
		type: "oauth2Token"
	}),
	(s) => ({ openIdConnectUrl: s.draw(safeText), type: "oidcToken" }),
	() => ({ type: "mutualTls" })
])

const schemesGen: Gen<ReadonlyArray<SecurityScheme>> = uniqueArray(
	element(SCHEME_NAMES),
	(name) =>
		(s): SecurityScheme => ({
			credentialSources: s.draw(subarray(["file", "env", "prompt"])),
			deprecated: s.draw(boolean),
			kind: s.draw(schemeKindGen),
			name,
			origin,
			rows: [],
			source: s.draw(element<"spec" | "author-supplied">(["spec", "author-supplied"]))
		}),
	{ min: 0, max: 4 }
)

const PROPERTIES: Arr.NonEmptyReadonlyArray<string> = ["name", "address", "file", "tags", "a~1b"]

const STYLES: Arr.NonEmptyReadonlyArray<StyleSerialization["style"]> = [
	"form",
	"simple",
	"deepObject",
	"label"
]

/** The switches the author config leaves on a serialization or an Encoding rule. */
const marksGen: Gen<Readonly<{ nonStandard: NonStandard }>> = (s) => {
	const deepObjectBrackets = s.draw(
		weighted([
			[3, () => false],
			[1, () => true]
		])
	)
	const deepObjectScalars = s.draw(
		weighted([
			[3, () => false],
			[1, () => true]
		])
	)

	return { nonStandard: { deepObjectBrackets, deepObjectScalars } }
}

const parameterGen =
	(location: Parameter["location"]): Gen<Parameter> =>
	(s) => ({
		deprecated: s.draw(boolean),
		docs: { _tag: "Undocumented" },
		location,
		origin,
		required: location === "path" || s.draw(boolean),
		rows: [],
		schema: { key: "s" },
		sensitive: false,
		serialization: {
			allowReserved: false,
			explode: s.draw(boolean),
			kind: "style",
			objectValued: s.draw(boolean),
			origin,
			rows: [],
			style: s.draw(element(STYLES)),
			...s.draw(marksGen)
		},
		wireName: branded(isWireName, s.draw(wireName))
	})

const jsonValue: Gen<Json> = oneOf<Json>([
	map(textGen, (value) => value),
	int(-5, 50),
	boolean,
	() => null
])

const MEDIA_TYPES: Arr.NonEmptyReadonlyArray<string> = [
	"application/json",
	"application/x-www-form-urlencoded",
	"multipart/form-data",
	"image/png",
	"text/plain"
]

const sourceGen: Gen<HelpFlagSource> = weighted<HelpFlagSource>([
	[
		4,
		(s) => {
			const location = s.draw(
				element<Parameter["location"]>(["path", "query", "header", "cookie", "querystring"])
			)
			return {
				_tag: "Parameter",
				negatable: location !== "path" && s.draw(boolean),
				parameter: s.draw(parameterGen(location))
			}
		}
	],
	[
		4,
		(s) => ({
			_tag: "Body",
			pointer: `/${s.draw(element(PROPERTIES))}${s.draw(element(["", "/city", "/0"]))}`,
			field: Option.getOrElse(
				s.draw(
					option((t): HelpBodyField => ({
						defaults: Option.toArray(t.draw(option(jsonValue))),
						deprecated: t.draw(boolean),
						enums: t.draw(
							weighted<ReadonlyArray<ReadonlyArray<Json>>>([
								[2, () => []],
								[1, map(array(jsonValue, { min: 1, max: 3 }), (values) => [values])]
							])
						),
						readOnly: t.draw(boolean)
					}))
				),
				(): HelpBodyField => ({ defaults: [], deprecated: false, enums: [], readOnly: false })
			)
		})
	],
	[
		1,
		(s) => ({
			_tag: "PartOption",
			part: `/${s.draw(element(PROPERTIES))}`,
			option: {
				choices: s.draw(array(element(MEDIA_TYPES), { min: 1, max: 3 })),
				kind: "content-type"
			}
		})
	],
	[
		1,
		(s) => ({
			_tag: "PartOption",
			part: `/${s.draw(element(PROPERTIES))}`,
			option: {
				deprecated: s.draw(boolean),
				kind: "header",
				name: s.draw(element(["X-Trace", "X-Checksum"])),
				partFlag: s.draw(element(FLAG_NAMES)),
				required: s.draw(boolean)
			}
		})
	],
	[
		1,
		(s) => ({
			_tag: "Parts",
			prefix: s.draw(array(element(MEDIA_TYPES), { min: 0, max: 2 })),
			item: Option.match(s.draw(option(element(MEDIA_TYPES))), {
				onNone: (): LaterParts => ({ kind: "closed" }),
				onSome: (contentType): LaterParts => ({ contentType, kind: "repeated" })
			})
		})
	]
])

const flagsGen: Gen<ReadonlyArray<HelpFlag>> = uniqueArray(
	element(FLAG_NAMES),
	(name) => map(sourceGen, (source): HelpFlag => ({ name, source })),
	{ min: 0, max: 6 }
)

const alternativeGen =
	(codec: MediaAlternative["codec"]) =>
	(mediaType: string): Gen<MediaAlternative> =>
	(s) => ({
		...plainAlternative,
		codec,
		encoding: Arr.map(s.draw(subarray(PROPERTIES)), (name): EncodingRule => ({
			contentType: [],
			headers: [],
			origin,
			rows: [],
			sending: byType,
			contentEncoding: "identity",
			nesting: unnested,
			target: { kind: "property", name: branded(isWireName, name) },
			...s.draw(marksGen)
		})),
		mediaType: branded(isMediaType, mediaType),
		origin,
		prefixEncoding: [],
		rows: [],
		...Option.match(
			s.draw(
				option((t) => ({
					branches: t.draw(
						array(
							(u) => ({
								index: u.draw(int(0, 3)),
								labels: u.draw(array(textGen, { min: 0, max: 2 })),
								target: Option.match(u.draw(option(textGen)), {
									onNone: () => ({ _tag: "Anonymous" as const }),
									onSome: (name) => ({ _tag: "Component" as const, name })
								})
							}),
							{ min: 1, max: 3 }
						)
					),
					_tag: t.draw(element<"AllOf" | "AnyOf" | "OneOf">(["AllOf", "AnyOf", "OneOf"])),
					propertyName: t.draw(textGen)
				}))
			),
			{
				onNone: () => ({}),
				onSome: (hint) =>
					codec === "json" && Arr.isReadonlyArrayNonEmpty(hint.branches)
						? { discriminator: { ...hint, branches: hint.branches } }
						: {}
			}
		)
	})

const bodyGen: Gen<Body> = (s) => ({
	alternatives: s.draw(
		uniqueArray(element(MEDIA_TYPES), alternativeGen("json"), { min: 0, max: 3 })
	),
	docs: { _tag: "Undocumented" },
	origin,
	rows: []
})

const responseKeyGen: Gen<ResponseCase["key"]> = oneOf<ResponseCase["key"]>([
	map(element([200, 201, 204, 401, 404, 500]), (code): ResponseCase["key"] => ({
		_tag: "Code",
		code
	})),
	map(element([1, 2, 3, 4, 5] as const), (range): ResponseCase["key"] => ({
		_tag: "Range",
		range
	})),
	() => ({ _tag: "Default" })
])

const responseGen: Gen<ResponseCase> = (s) => ({
	alternatives: s.draw(
		uniqueArray(element(MEDIA_TYPES), alternativeGen("json"), { min: 0, max: 2 })
	),
	docs: { _tag: "Undocumented" },
	headers: s.draw(
		uniqueArray(
			element(["X-Request-ID", "ETag", "Retry-After"]),
			(name) => (t) => ({
				deprecated: t.draw(boolean),
				name: branded(isHeaderName, name),
				required: t.draw(boolean)
			}),
			{ min: 0, max: 2 }
		)
	),
	key: s.draw(responseKeyGen),
	origin,
	rows: []
})

const securityGen =
	(schemes: ReadonlyArray<SecurityScheme>): Gen<SecurityPolicy> =>
	(s) => ({
		alternatives: s.draw(
			array(
				(t) => ({
					uses: t.draw(
						uniqueArray(
							weighted([
								[
									4,
									element(
										Arr.isReadonlyArrayNonEmpty(schemes)
											? Arr.map(schemes, (scheme) => scheme.name)
											: SCHEME_NAMES
									)
								],
								[1, element(["undeclared"])]
							]),
							(scheme) => (u) => ({ scheme, scopes: u.draw(array(textGen, { min: 0, max: 2 })) }),
							{ min: 0, max: 2 }
						)
					)
				}),
				{ min: 0, max: 3 }
			)
		),
		declared: s.draw(boolean),
		origin,
		rows: []
	})

const METHODS: Arr.NonEmptyReadonlyArray<string> = ["GET", "POST", "PATCH", "DELETE", "QUERY"]

const PATHS: Arr.NonEmptyReadonlyArray<string> = ["/users/{id}", "/pets", "/a/{b}/c"]

/** How many code points past its start a long description draws, longer than any one help line. */
const LONG_PROSE = 2100

/**
 * An operation's docs as normalization holds them: sanitized and whole, a long description included.
 */
const docsGen: Gen<Operation["docs"]> = (s) => {
	const long = s.draw(
		weighted([
			[6, () => false],
			[1, () => true]
		])
	)
	const prose = long
		? map(textGen, (start) => stripUnsafeText(`${start}${Str.repeat(LONG_PROSE)("x")}`))
		: safeText
	const description = s.draw(option(prose))

	return docsFrom(description, s.draw(option(safeText)))
}

const ROWS: Arr.NonEmptyReadonlyArray<RowId> = ["PRM-1", "ENC-3", "SCH-29"]

/** A diagnostic of this operation or another, a refusal or a notice, at any scope. */
const diagnosticGen =
	(key: Operation["key"]): Gen<Diagnostic> =>
	(s) => {
		const row = s.draw(element(ROWS))
		const other = s.draw(
			weighted([
				[3, () => false],
				[1, () => true]
			])
		)
		const operation = routedOperation(key.method, other ? "/elsewhere" : key.path)
		const scopes: Arr.NonEmptyReadonlyArray<DiagnosticScope> = [
			{ _tag: "operationElement", operation },
			{ _tag: "wireElement", operation, wire: s.draw(textGen) },
			{ _tag: "field", operation, wire: s.draw(textGen) },
			{ _tag: "operation", operation },
			documentScope,
			elementScope
		]

		return {
			advice: plainAdvice,
			code: `${row}/refused`,
			document,
			element: s.draw(textGen),
			message: s.draw(textGen),
			openapi: "3.1.0",
			pointer: branded(isJsonPointer, "/paths"),
			related: [],
			row,
			scope: s.draw(element(scopes)),
			severity: s.draw(element<Diagnostic["severity"]>(["refusal", "notice"])),
			specSection: fixedDocumentUri("https://spec.openapis.org/oas/v3.1.0")
		}
	}

export const helpInputGen: Gen<HelpInput> = (s) => {
	const schemes = s.draw(schemesGen)
	const key = {
		method: branded(isMethodToken, s.draw(element(METHODS))),
		path: branded(isPathTemplate, s.draw(element(PATHS)))
	}
	const tokenSchemes = Arr.filter(schemes, (scheme) => scheme.kind.type !== "mutualTls")
	const mtlsSchemes = Arr.filter(schemes, (scheme) => scheme.kind.type === "mutualTls")
	const credentials: ReadonlyArray<HelpCredential> = Arr.map(
		s.draw(subarray(tokenSchemes)),
		(scheme, index) => ({
			env: `ENV_${index}`,
			flag: `${scheme.name}-file`,
			scheme: scheme.name
		})
	)
	const certificates: ReadonlyArray<HelpCertificate> = Arr.map(
		s.draw(subarray(mtlsSchemes)),
		(scheme, index) => ({
			caEnv: `CA_${index}`,
			certEnv: `CERT_${index}`,
			keyEnv: `KEY_${index}`,
			scheme: scheme.name
		})
	)
	return {
		certificates,
		credentials,
		diagnostics: s.draw(array(diagnosticGen(key), { min: 0, max: 4 })),
		flags: s.draw(flagsGen),
		operation: {
			deprecated: s.draw(boolean),
			docs: s.draw(docsGen),
			key,
			origin,
			parameters: [],
			responses: s.draw(array(responseGen, { min: 0, max: 3 })),
			rows: [],
			security: s.draw(securityGen(schemes)),
			servers: [],
			tags: [],
			body: Option.match(s.draw(option(bodyGen)), {
				onNone: () => noBody,
				onSome: (body): RequestBody =>
					s.draw(boolean) ? { _tag: "RequiredBody", body } : { _tag: "OptionalBody", body }
			}),
			naming: unnamed,
			name: Option.match(s.draw(option(textGen)), {
				onNone: (): OperationName => ({ _tag: "Route" }),
				onSome: (operationId): OperationName => ({ _tag: "OperationId", operationId })
			})
		},
		schemes
	}
}

const lineBreaks = regex("[\\n\\t]+", "gu")

/** A single-line field as help's contract states it: sanitized, each run of LF and TAB folded to one space. */
const line = (value: string): string => Str.replaceAll(lineBreaks, " ")(stripUnsafeText(value))

const unsafe = regex("[\\p{Cc}\\p{Cf}\\p{Zl}\\p{Zp}\\p{Cs}]", "u")

const isOneSafeLine = (value: string): boolean => !unsafe.test(value)

const propertyOf = (pointer: string): string =>
	Arr.get(Str.split("/")(pointer), 1).pipe(
		Option.getOrElse(() => ""),
		Pointers.unescapeToken
	)

type Choice = "deepObjectBrackets" | "deepObjectScalars"

const CHOICES: ReadonlyArray<Choice> = ["deepObjectBrackets", "deepObjectScalars"]

const marksOf = (marked: Readonly<{ nonStandard: NonStandard }>): ReadonlyArray<Choice> =>
	Arr.filter(CHOICES, (choice) => marked.nonStandard[choice])

/** The switches design 6.1 says marked the element a flag writes: its parameter's, or the form rules of its body
 * property. */
const choicesOf = (operation: Operation, flag: HelpFlag): ReadonlyArray<Choice> => {
	const { source } = flag
	if (source._tag === "Parameter") {
		return source.parameter.serialization.kind === "style"
			? marksOf(source.parameter.serialization)
			: []
	}
	if (source._tag !== "Body") {
		return []
	}
	const name = propertyOf(source.pointer)
	const rules = Arr.flatMap(bodyAlternatives(operation), (alternative) =>
		Arr.filter(
			alternative.encoding,
			(rule) => rule.target.kind === "property" && rule.target.name === name
		)
	)
	return Arr.filter(CHOICES, (choice) =>
		Arr.some(rules, (rule) => Arr.contains(marksOf(rule), choice))
	)
}

/** Whether a code point is white space, as JavaScript's `\\s` reads it. */
const isSpace = (character: string): boolean => Str.isEmpty(Str.trim(character))

/** Text with every run of LF and TAB one space, read a code point at a time. */
const folded = (text: string): string =>
	Arr.reduce(Array.from(text), { text: "", inRun: false }, (state, character) => {
		const breaking = character === "\n" || character === "\t"
		const added = breaking ? (state.inRun ? "" : " ") : character
		return { text: `${state.text}${added}`, inRun: breaking }
	}).text

/** The spec's help, read apart from the code: the description, or, where there is none, the summary, sanitized. */
export const helpOf = (docs: HelpInput["operation"]["docs"]): SafeText =>
	stripUnsafeText(
		statedDescription(docs).pipe(
			Option.orElse(() => statedSummary(docs)),
			Option.getOrElse(() => "")
		)
	)

/**
 * The spec's table line, read apart from the code: the summary, or, where there is none, the description's first
 * line, trimmed, up to and including the first `.`, `!` or `?` that ends the line or has a space after it; then
 * sanitized and folded onto one line.
 */
export const tableLineOf = (docs: HelpInput["operation"]["docs"]): string => {
	const [first] = statedDescription(docs).pipe(
		Option.getOrElse(() => ""),
		Str.trim,
		Str.split("\n")
	)
	const characters = Array.from(first)
	const end = Arr.findFirstIndex(
		characters,
		(character, at) =>
			Str.includes(character)(".!?") &&
			(at + 1 === characters.length || isSpace(characters[at + 1] ?? ""))
	)
	const sentence = Option.match(end, {
		onNone: () => first,
		onSome: (at) => Arr.join(Arr.take(characters, at + 1), "")
	})

	return statedSummary(docs).pipe(
		Option.getOrElse(() => sentence),
		stripUnsafeText,
		folded
	)
}

export const isArgument = (flag: HelpFlag): boolean =>
	flag.source._tag === "Parameter" && flag.source.parameter.location === "path"

const isDeprecated = (source: HelpFlagSource): boolean => {
	switch (source._tag) {
		case "Parameter":
			return source.parameter.deprecated
		case "Body":
			return source.field.deprecated
		case "PartOption":
			return source.option.kind === "header" && source.option.deprecated
		case "Parts":
			return false
	}
}

/** Where a flag's value lands, as its note must begin. */
const locationOf = (flag: HelpFlag): string => {
	const { source } = flag
	switch (source._tag) {
		case "Parameter":
			return `${source.parameter.location} ${line(source.parameter.wireName)}`
		case "Body":
			return `body ${line(source.pointer)}`
		case "PartOption":
			return source.option.kind === "header"
				? `header ${line(source.option.name)} of multipart part ${line(propertyOf(source.part))}`
				: `content type of multipart part ${line(propertyOf(source.part))}`
		case "Parts":
			return Arr.isReadonlyArrayNonEmpty(source.prefix)
				? `part 1: ${line(Arr.headNonEmpty(source.prefix))}`
				: source.item.kind === "closed"
					? ""
					: `parts 1+: ${line(source.item.contentType)}`
	}
}

const valueText = (value: Json): string => line(Predicate.isString(value) ? value : jsonText(value))

/** Every fact a flag's note must state and none it must not. */
const noteFindings = (
	operation: Operation,
	flag: HelpFlag,
	note: string
): ReadonlyArray<string> => {
	const { source } = flag
	const field = source._tag === "Body" ? Option.some(source.field) : Option.none()
	const choices = choicesOf(operation, flag)
	const at = `--${flag.name}`
	return [
		...(Str.startsWith(locationOf(flag))(note) ? [] : [`${at}: does not start with its location`]),
		...(isOneSafeLine(note) ? [] : [`${at}: not one safe line`]),
		...(source._tag === "Parameter" &&
		source.negatable &&
		!Str.includes(`--no-${flag.name} sends false`)(note)
			? [`${at}: a negatable flag without its --no- form`]
			: []),
		...Arr.flatMap(CHOICES, (choice) =>
			Arr.contains(choices, choice) === Str.includes(`nonStandard.${choice}`)(note)
				? []
				: [`${at}: the ${choice} note`]
		),
		...(Str.endsWith("deprecated")(note) === isDeprecated(source)
			? []
			: [`${at}: the deprecated mark`]),
		...Option.match(field, {
			onNone: () => [],
			onSome: (value) => [
				...(Arr.isReadonlyArrayEmpty(value.enums) === !Str.includes("choices: ")(note)
					? []
					: [`${at}: the choices`]),
				...Arr.flatMap(
					Option.getOrElse(Arr.head(value.enums), () => []),
					(choice) => (Str.includes(valueText(choice))(note) ? [] : [`${at}: a choice`])
				),
				...Option.match(Arr.head(value.defaults), {
					onNone: () =>
						Str.includes("default: ")(note) ? [`${at}: a default it has none of`] : [],
					onSome: (fallback) =>
						Str.includes(`default: ${valueText(fallback)}`)(note) ? [] : [`${at}: its default`]
				}),
				...(value.readOnly === Str.includes("; read-only")(note)
					? []
					: [`${at}: the read-only mark`])
			]
		}),
		...(source._tag === "PartOption" &&
		source.option.kind === "header" &&
		source.option.required &&
		!Str.includes(`required when --${source.option.partFlag} is given`)(note)
			? [`${at}: a required part header without its part`]
			: []),
		...(source._tag === "PartOption" &&
		source.option.kind === "content-type" &&
		!Str.includes("choices: ")(note)
			? [`${at}: a content type option without its choices`]
			: [])
	]
}

const isRefusedHere =
	(operation: Operation) =>
	(diagnostic: Diagnostic): boolean =>
		diagnostic.severity === "refusal" &&
		(scopeName(diagnostic.scope) === "element" || scopeName(diagnostic.scope) === "field") &&
		concerns(diagnostic.scope, operation.key)

const responseKeyText = (key: ResponseCase["key"]): string =>
	key._tag === "Default" ? "default" : key._tag === "Code" ? String(key.code) : `${key.range}XX`

/** The sections help must hold, in order, from the model's facts. */
export const sectionsOf = (input: HelpInput): ReadonlyArray<string> => {
	const { operation } = input
	return [
		"REQUEST",
		...(Arr.some(
			bodyAlternatives(operation),
			(alternative) => alternative.discriminator._tag !== "Undiscriminated"
		)
			? ["VARIANTS"]
			: []),
		"AUTH",
		...(operation.deprecated ? ["DEPRECATED"] : []),
		"RESPONSES",
		...(Arr.some(operation.responses, (response) => Arr.isReadonlyArrayNonEmpty(response.headers))
			? ["RESPONSE HEADERS"]
			: []),
		...(Arr.some(input.flags, (flag) => Arr.isReadonlyArrayNonEmpty(choicesOf(operation, flag)))
			? ["NON-STANDARD"]
			: []),
		...(Arr.some(input.diagnostics, isRefusedHere(operation)) ? ["REFUSED"] : [])
	]
}

const kindNote = (kind: SchemeKind): string => {
	switch (kind.type) {
		case "apiKey":
			return `apiKey ${kind.in} ${line(kind.name)}`
		case "http":
			return `http ${kind.scheme}`
		case "oauth2Token":
			return "oauth2 token"
		case "oidcToken":
			return "oidc token"
		case "mutualTls":
			return "mutualTls"
	}
}

/** Every fact one use of a scheme must state on the AUTH line. */
const useFindings = (
	input: HelpInput,
	use: Readonly<{ scheme: string; scopes: ReadonlyArray<string> }>,
	text: string
): ReadonlyArray<string> => {
	const scheme = Arr.findFirst(input.schemes, (declared) => declared.name === use.scheme)
	const credential = Arr.findFirst(input.credentials, (entry) => entry.scheme === use.scheme)
	const certificate = Arr.findFirst(input.certificates, (entry) => entry.scheme === use.scheme)
	const at = `AUTH ${use.scheme}`
	return [
		...(Str.startsWith(line(use.scheme))(text) ? [] : [`${at}: does not start with the scheme`]),
		...Option.match(scheme, {
			onNone: () => [],
			onSome: (declared) => {
				const marks = [
					...(declared.source === "author-supplied" ? ["author-supplied"] : []),
					...(declared.deprecated ? ["deprecated"] : [])
				]
				const token = declared.kind.type === "oauth2Token" || declared.kind.type === "oidcToken"
				return [
					...(Str.includes(`(${kindNote(declared.kind)})`)(text) ? [] : [`${at}: its kind`]),
					...(Str.includes(`[${Arr.join(marks, ", ")}]`)(text) ===
					Arr.isReadonlyArrayNonEmpty(marks)
						? []
						: [`${at}: its markers`]),
					...(Str.includes("token acquisition is not supported")(text) === token
						? []
						: [`${at}: the acquisition note`]),
					...(declared.kind.type === "oauth2Token"
						? flowFindings(declared.kind.flows, text, at)
						: []),
					...(Arr.isReadonlyArrayNonEmpty(use.scopes)
						? Str.includes(
								`${token ? "required scopes" : "roles"} ${Arr.join(Arr.map(use.scopes, line), ", ")} (never sent)`
							)(text)
							? []
							: [`${at}: its scopes`]
						: Str.includes("(never sent)")(text)
							? [`${at}: a scopes note with no scopes`]
							: []),
					...(Option.isSome(credential) &&
					Str.includes("TTY prompt")(text) !== Arr.contains(declared.credentialSources, "prompt")
						? [`${at}: the TTY prompt`]
						: [])
				]
			}
		}),
		...Option.match(credential, {
			onNone: () => [],
			onSome: (entry) =>
				Str.includes(`--${line(entry.flag)} <path|->, env ${line(entry.env)}`)(text)
					? []
					: [`${at}: its credential sources`]
		}),
		...Option.match(certificate, {
			onNone: () => [],
			onSome: (entry) =>
				Str.includes(`env ${entry.certEnv}, ${entry.keyEnv}, ${entry.caEnv}`)(text)
					? []
					: [`${at}: its certificate environment`]
		})
	]
}

type OAuthKind = Extract<SchemeKind, { type: "oauth2Token" }>

/** Each flow an oauth2 scheme declares that its AUTH text does not name. */
const flowFindings = (flows: OAuthKind["flows"], text: string, at: string): ReadonlyArray<string> =>
	Arr.flatMap(flows, ({ kind }) =>
		Str.includes(`${kind} flow`)(text) ? [] : [`${at}: its ${kind} flow`]
	)

const authFindings = (input: HelpInput, text: string): ReadonlyArray<string> => {
	const { alternatives, declared } = input.operation.security
	if (!Arr.isReadonlyArrayNonEmpty(alternatives)) {
		return text === (declared ? "no authentication" : "no authentication documented")
			? []
			: ["AUTH: absent or empty security"]
	}
	const parts = Str.split(" or ")(text)
	return parts.length === alternatives.length
		? Arr.flatMap(Arr.zip(alternatives, parts), ([alternative, part]) => {
				if (!Arr.isReadonlyArrayNonEmpty(alternative.uses)) {
					return part === "no authentication" ? [] : ["AUTH: an anonymous alternative"]
				}
				const uses = Str.split(" and ")(part)
				return uses.length === alternative.uses.length
					? Arr.flatMap(Arr.zip(alternative.uses, uses), ([use, useText]) =>
							useFindings(input, use, useText)
						)
					: ["AUTH: an alternative's schemes"]
			})
		: ["AUTH: the alternatives"]
}

const requestFindings = (operation: Operation, text: string): ReadonlyArray<string> => [
	...(Str.startsWith(`${operation.key.method} ${line(operation.key.path)}`)(text)
		? []
		: ["REQUEST: the method and path"]),
	...(Str.includes(", body")(text) === (operation.body._tag !== "NoBody")
		? []
		: ["REQUEST: the body"]),
	...(Str.includes("(required)")(text) === (operation.body._tag === "RequiredBody")
		? []
		: ["REQUEST: the required mark"]),
	...Arr.flatMap(bodyAlternatives(operation), (alternative) =>
		Str.includes(alternative.mediaType)(text) ? [] : ["REQUEST: a body media type"]
	),
	...(operation.name._tag === "Route" ||
	Str.includes(`operationId ${line(operation.name.operationId)}`)(text)
		? []
		: ["REQUEST: the operation id"])
]

const responsesFindings = (operation: Operation, text: string): ReadonlyArray<string> => {
	const tail = ". Non-2xx exits 1 (401/403 exit 3)"
	const cases = Str.split("; ")(Str.slice(0, -tail.length)(text))
	return [
		...(Str.endsWith(tail)(text) ? [] : ["RESPONSES: the exit note"]),
		...(cases.length === Math.max(1, operation.responses.length) &&
		Arr.every(Arr.zip(operation.responses, cases), ([response, entry]) =>
			Str.startsWith(responseKeyText(response.key))(entry)
		)
			? []
			: ["RESPONSES: the cases"])
	]
}

const refusedFindings = (input: HelpInput, text: string): ReadonlyArray<string> => {
	const refused = Arr.filter(input.diagnostics, isRefusedHere(input.operation))
	const entries = Str.split("; ")(text)
	return entries.length === refused.length &&
		Arr.every(
			Arr.zip(refused, entries),
			([diagnostic, entry]) =>
				entry === `${line(subjectName(diagnostic))}: ${line(diagnostic.message)}`
		)
		? []
		: ["REFUSED: the refusals"]
}

/** Every way the help of an input breaks its contract, by section and flag. */
export const helpFindings = (
	input: HelpInput,
	help: ReturnType<typeof operationHelp>
): ReadonlyArray<string> => {
	const { operation } = input
	const sections = Record.fromEntries(help.sections)
	const notes = { ...help.arguments, ...help.flags }
	const section = (name: string) => Option.getOrElse(Record.get(sections, name), () => "")
	return [
		...Arr.flatMap(help.sections, ([name, value]) =>
			isOneSafeLine(value) ? [] : [`${name}: not one safe line`]
		),
		...Arr.flatMap(input.flags, (flag) =>
			Option.match(Record.get(notes, flag.name), {
				onNone: () => [`--${flag.name}: no note`],
				onSome: (note) => noteFindings(operation, flag, note)
			})
		),
		...requestFindings(operation, section("REQUEST")),
		...authFindings(input, section("AUTH")),
		...responsesFindings(operation, section("RESPONSES")),
		...(Arr.contains(sectionsOf(input), "REFUSED")
			? refusedFindings(input, section("REFUSED"))
			: [])
	]
}

export type Feature =
	| "a description"
	| "a summary alone"
	| "no prose"
	| "a long description"
	| "a path argument"
	| "a negatable flag"
	| "a body field with choices"
	| "a body field with a default"
	| "a read-only body field"
	| "a deprecated flag"
	| "a part content type option"
	| "a required part header"
	| "positional parts"
	| "a discriminated body"
	| "a deprecated operation"
	| "an explicit empty security"
	| "absent security"
	| "an anonymous alternative"
	| "two schemes in one alternative"
	| "an author-supplied scheme"
	| "a deprecated scheme"
	| "an oauth2 scheme"
	| "an openIdConnect scheme"
	| "a mutualTLS certificate"
	| "a credential with a prompt"
	| "required scopes"
	| "roles"
	| "an undeclared scheme"
	| "a response header"
	| "a bracket-marked flag"
	| "a scalar-marked flag"
	| "a refused element"
	| "a refused field"
	| "another operation's refusal"
	| "hostile text"

const when = (holds: boolean, feature: Feature): ReadonlyArray<Feature> => (holds ? [feature] : [])

const hostile = regex("[\\p{Cc}\\p{Cf}\\p{Zl}\\p{Zp}\\p{Cs}]", "u")

export const featuresOf = (input: HelpInput): ReadonlyArray<Feature> => {
	const { operation } = input
	const sources = Arr.map(input.flags, (flag) => flag.source)
	const fields = Arr.flatMap(sources, (source) => (source._tag === "Body" ? [source.field] : []))
	const uses = Arr.flatMap(operation.security.alternatives, (alternative) => alternative.uses)
	const declared = (name: string) => Arr.findFirst(input.schemes, (scheme) => scheme.name === name)
	const usedSchemes = Arr.getSomes(Arr.map(uses, (use) => declared(use.scheme)))
	const refusals = Arr.filter(input.diagnostics, (diagnostic) => diagnostic.severity === "refusal")
	return [
		...when(Option.isSome(statedDescription(operation.docs)), "a description"),
		...when(operation.docs._tag === "Summarized", "a summary alone"),
		...when(operation.docs._tag === "Undocumented", "no prose"),
		...when(
			Option.exists(
				statedDescription(operation.docs),
				(one) => Arr.fromIterable(one).length >= LONG_PROSE
			),
			"a long description"
		),
		...when(Arr.some(input.flags, isArgument), "a path argument"),
		...when(
			Arr.some(sources, (source) => source._tag === "Parameter" && source.negatable),
			"a negatable flag"
		),
		...when(
			Arr.some(fields, (field) => Arr.isReadonlyArrayNonEmpty(field.enums)),
			"a body field with choices"
		),
		...when(
			Arr.some(fields, (field) => Arr.isReadonlyArrayNonEmpty(field.defaults)),
			"a body field with a default"
		),
		...when(
			Arr.some(fields, (field) => field.readOnly),
			"a read-only body field"
		),
		...when(Arr.some(sources, isDeprecated), "a deprecated flag"),
		...when(
			Arr.some(
				sources,
				(source) => source._tag === "PartOption" && source.option.kind === "content-type"
			),
			"a part content type option"
		),
		...when(
			Arr.some(
				sources,
				(source) =>
					source._tag === "PartOption" && source.option.kind === "header" && source.option.required
			),
			"a required part header"
		),
		...when(
			Arr.some(sources, (source) => source._tag === "Parts"),
			"positional parts"
		),
		...when(Arr.contains(sectionsOf(input), "VARIANTS"), "a discriminated body"),
		...when(operation.deprecated, "a deprecated operation"),
		...when(
			!Arr.isReadonlyArrayNonEmpty(operation.security.alternatives) && operation.security.declared,
			"an explicit empty security"
		),
		...when(
			!Arr.isReadonlyArrayNonEmpty(operation.security.alternatives) && !operation.security.declared,
			"absent security"
		),
		...when(
			Arr.some(
				operation.security.alternatives,
				(alternative) => !Arr.isReadonlyArrayNonEmpty(alternative.uses)
			),
			"an anonymous alternative"
		),
		...when(
			Arr.some(operation.security.alternatives, (alternative) => alternative.uses.length > 1),
			"two schemes in one alternative"
		),
		...when(
			Arr.some(usedSchemes, (scheme) => scheme.source === "author-supplied"),
			"an author-supplied scheme"
		),
		...when(
			Arr.some(usedSchemes, (scheme) => scheme.deprecated),
			"a deprecated scheme"
		),
		...when(
			Arr.some(usedSchemes, (scheme) => scheme.kind.type === "oauth2Token"),
			"an oauth2 scheme"
		),
		...when(
			Arr.some(usedSchemes, (scheme) => scheme.kind.type === "oidcToken"),
			"an openIdConnect scheme"
		),
		...when(
			Arr.some(uses, (use) =>
				Arr.some(input.certificates, (certificate) => certificate.scheme === use.scheme)
			),
			"a mutualTLS certificate"
		),
		...when(
			Arr.some(
				usedSchemes,
				(scheme) =>
					Arr.contains(scheme.credentialSources, "prompt") &&
					Arr.some(input.credentials, (credential) => credential.scheme === scheme.name)
			),
			"a credential with a prompt"
		),
		...when(
			Arr.some(
				uses,
				(use) =>
					Arr.isReadonlyArrayNonEmpty(use.scopes) &&
					Option.exists(
						declared(use.scheme),
						(scheme) => scheme.kind.type === "oauth2Token" || scheme.kind.type === "oidcToken"
					)
			),
			"required scopes"
		),
		...when(
			Arr.some(
				uses,
				(use) =>
					Arr.isReadonlyArrayNonEmpty(use.scopes) &&
					Option.exists(
						declared(use.scheme),
						(scheme) => scheme.kind.type !== "oauth2Token" && scheme.kind.type !== "oidcToken"
					)
			),
			"roles"
		),
		...when(
			Arr.some(uses, (use) => Option.isNone(declared(use.scheme))),
			"an undeclared scheme"
		),
		...when(Arr.contains(sectionsOf(input), "RESPONSE HEADERS"), "a response header"),
		...when(
			Arr.some(input.flags, (flag) =>
				Arr.contains(choicesOf(operation, flag), "deepObjectBrackets")
			),
			"a bracket-marked flag"
		),
		...when(
			Arr.some(input.flags, (flag) =>
				Arr.contains(choicesOf(operation, flag), "deepObjectScalars")
			),
			"a scalar-marked flag"
		),
		...when(
			Arr.some(
				input.diagnostics,
				(diagnostic) =>
					isRefusedHere(operation)(diagnostic) && scopeName(diagnostic.scope) === "element"
			),
			"a refused element"
		),
		...when(
			Arr.some(
				input.diagnostics,
				(diagnostic) =>
					isRefusedHere(operation)(diagnostic) && scopeName(diagnostic.scope) === "field"
			),
			"a refused field"
		),
		...when(
			Arr.some(
				refusals,
				(diagnostic) =>
					!Option.exists(
						operationOfScope(diagnostic.scope),
						({ path }) => path === operation.key.path
					)
			),
			"another operation's refusal"
		),
		...when(
			Arr.some(
				input.flags,
				(flag) => flag.source._tag === "Parameter" && hostile.test(flag.source.parameter.wireName)
			) ||
				(operation.name._tag === "OperationId" && hostile.test(operation.name.operationId)),
			"hostile text"
		)
	]
}
