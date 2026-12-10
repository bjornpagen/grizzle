import {
	Array as Arr,
	Data,
	Effect,
	HashMap,
	Option,
	Order,
	Predicate,
	Record,
	Result,
	String as Str
} from "effect"
import { isCookieName, isMediaType, isWireName, stripUnsafeText } from "#model/brands.ts"
import type { MediaType, WireName } from "#model/brands.ts"
import { advised, elementScope, makeDiagnostic, plainAdvice } from "#model/diagnostic.ts"
import type { Advice, Diagnostic, DiagnosticOperation, DiagnosticScope } from "#model/diagnostic.ts"
import {
	type Docs,
	type PartStyle,
	type NonStandard,
	type Origin,
	type Parameter,
	type RowId,
	strict,
	type StyleName,
	styleNames,
	undocumented
} from "#model/entities.ts"
import { isArray } from "#model/json-tree.ts"
import { anyValue, firstLocated, flattenSchema, schemaAt } from "#model/schema-graph.ts"
import type { FlattenedSchema, SchemaGraph, ValueSchema } from "#model/schema-graph.ts"
import { specSectionUrl } from "#model/spec-section.ts"
import type { SpecLine } from "#model/spec-section.ts"
import { describedAt, docsOfUse, useSiteOf } from "#normalize/docs.ts"
import type { UseSite } from "#normalize/docs.ts"
import { childKey, follow, nodeOption, originOf, schemaGraphOf } from "#normalize/document-set.ts"
import { appliesDynamicKeyword, schemaKeyAt } from "#normalize/schemas.ts"
import { keyOf } from "#resolve/canonical.ts"
import type { CanonicalKey } from "#resolve/canonical.ts"
import type { Resolution } from "#resolve/index.ts"
import {
	anything,
	array,
	boolean,
	check,
	member,
	members,
	number,
	optionalMember,
	refine,
	string,
	struct,
	union
} from "#runtime/read.ts"
import type { Members, Reader, ReadIssues } from "#runtime/read.ts"

/**
 * What a read site belongs to: one operation, or a path item whose parameters, and their `querystring` content, every
 * operation of it shares, read once for all of them.
 */
export type SiteOwner =
	| Readonly<{ _tag: "Operation"; operation: DiagnosticOperation }>
	| Readonly<{ _tag: "PathItem" }>

/** A site of a path item's shared parameters. */
export const pathItemOwner: SiteOwner = { _tag: "PathItem" }

/** A site of `operation`'s own. */
export const operationOwner = (operation: DiagnosticOperation): SiteOwner => ({
	_tag: "Operation",
	operation
})

/**
 * Where a parameter is read: its use site in the entry document, what it belongs to, and the document's full `openapi`
 * value. `nonStandard` carries the author config's opt-in switches of the same name; absent is strict (design 6.1,
 * D-OQ1).
 */
export interface ParameterSite {
	readonly nonStandard: NonStandard
	readonly openapi: string
	readonly owner: SiteOwner
	readonly pointer: string
}

/**
 * What normalizing one Parameter Object produced. `Refused` keeps `required` so the operation
 * assembly can raise a refused required parameter to operation scope.
 */
export type ParameterOutcome = Data.TaggedEnum<{
	Implemented: { readonly diagnostics: readonly Diagnostic[]; readonly parameter: Parameter }
	Ignored: { readonly diagnostics: readonly Diagnostic[] }
	Refused: { readonly diagnostics: readonly Diagnostic[]; readonly required: boolean }
}>

/**
 * Constructors and dispatch for {@link ParameterOutcome}.
 */
export const ParameterOutcome = Data.taggedEnum<ParameterOutcome>()

/**
 * The site is not a Parameter Object the earlier stages could have passed: validation, resolution
 * or the structure checks should have stopped it.
 */
export class ParameterNotReadable extends Data.TaggedError("ParameterNotReadable")<{
	readonly pointer: string
	readonly reason:
		| "content-entry-count"
		| "line-mismatch"
		| "not-a-parameter"
		| "path-not-required"
		| "schema-xor-content"
}> {}

/**
 * Whether a value is one of the {@link styleNames}.
 */
const isStyleName = (value: unknown): value is StyleName =>
	Arr.some(styleNames, (name) => name === value)

/** A member holding one of the {@link styleNames}. */
export const styleName: Reader<StyleName> = refine(string, isStyleName, "a style name")

/**
 * A member of `object` read by `reader`, or `absent` where the object leaves it out, whose absence means the same (a
 * mark's `false`, an empty list or map); a member of another type makes the object unreadable.
 */
export const memberOr = <A>(
	object: Members,
	name: string,
	reader: Reader<A>,
	absent: () => A
): Result.Result<A, ReadIssues> =>
	Result.map(optionalMember(object, name, reader), Option.getOrElse(absent))

/**
 * The five places a Parameter Object's `in` names.
 */
const locations = ["cookie", "header", "path", "query", "querystring"] as const

type Location = (typeof locations)[number]

const isLocation = (value: unknown): value is Location =>
	Arr.some(locations, (location) => location === value)

const defaultStyle = (location: Location): StyleName =>
	location === "path" || location === "header" ? "simple" : "form"

/** The members of a Parameter or Header Object whose presence a rule reads (STY-45, PRM-02, HDR-01). */
type HeaderKey = "allowReserved" | "content" | "explode" | "schema" | "style"

const headerKeys: ReadonlyArray<HeaderKey> = [
	"allowReserved",
	"content",
	"explode",
	"schema",
	"style"
]

/**
 * A Header Object as normalization reads it (HDR-01: a Parameter Object without `name` and `in`). Only
 * `x-sensitive: true` makes it `sensitive`; any other mark is read as none, so a malformed mark never refuses.
 */
interface HeaderNode {
	readonly allowEmptyValue: boolean
	/** The `content` map, empty where the object states none. */
	readonly content: Members
	readonly deprecated: boolean
	readonly docs: Docs
	readonly required: boolean
	readonly sensitive: boolean
	/** The {@link HeaderKey}s the object states, in key order. */
	readonly stated: ReadonlyArray<HeaderKey>
	/**
	 * The style keys, each the value the object gives, else the location's default: its table style, exploded for
	 * `form` and `cookie`, not reserved.
	 */
	readonly style: PartStyle
}

/** Whether a Parameter or Header Object states `key`. */
const holds = (node: HeaderNode, key: HeaderKey): boolean => Arr.contains(node.stated, key)

/**
 * A Parameter Object as normalization reads it: a Header Object's fields, with its `name` and `in`.
 */
interface ParameterNode extends HeaderNode {
	readonly in: Location
	readonly name: string
}

/**
 * A Header Object's fields at `location`, read from its members: a field of another type makes the object
 * unreadable, and a member it does not name is not read.
 */
const headerFields = (header: Members, location: Location): Result.Result<HeaderNode, ReadIssues> =>
	Result.map(
		struct(
			header,
			{
				allowEmptyValue: memberOr(header, "allowEmptyValue", boolean, () => false),
				allowReserved: memberOr(header, "allowReserved", boolean, () => false),
				content: memberOr(header, "content", members, (): Members => ({})),
				deprecated: memberOr(header, "deprecated", boolean, () => false),
				description: optionalMember(header, "description", string),
				explode: optionalMember(header, "explode", boolean),
				required: memberOr(header, "required", boolean, () => false),
				style: memberOr(header, "style", styleName, () => defaultStyle(location)),
				"x-sensitive": optionalMember(header, "x-sensitive", anything)
			},
			anything
		),
		(read) => ({
			allowEmptyValue: read.allowEmptyValue,
			content: read.content,
			deprecated: read.deprecated,
			docs: Option.match(read.description, { onNone: () => undocumented, onSome: describedAt }),
			required: read.required,
			sensitive: Option.exists(read["x-sensitive"], (mark) => mark === true),
			stated: Arr.filter(headerKeys, (key) => Record.has(header, key)),
			style: {
				allowReserved: read.allowReserved,
				explode: Option.getOrElse(
					read.explode,
					() => read.style === "form" || read.style === "cookie"
				),
				style: read.style
			}
		})
	)

const readHeader: Reader<HeaderNode> = (value) =>
	Result.flatMap(members(value), (header) => headerFields(header, "header"))

const readParameter: Reader<ParameterNode> = (value) =>
	Result.flatMap(members(value), (parameter) =>
		Result.flatMap(
			Result.all({
				in: member(parameter, "in", refine(string, isLocation, "a parameter location")),
				name: member(parameter, "name", string)
			}),
			(named) =>
				Result.map(headerFields(parameter, named.in), (fields): ParameterNode => ({
					...fields,
					...named
				}))
		)
	)

/**
 * The node at `key` as `reader` reads it: none where the document set holds no node there, or one
 * `reader` refuses.
 */
const readAt = <A>(
	resolution: Resolution,
	key: CanonicalKey,
	reader: Reader<A>
): Option.Option<A> =>
	Option.flatMap(nodeOption(resolution, key), (node) => Result.getSuccess(reader(node)))

const ignoredHeaders: ReadonlySet<string> = new Set(["accept", "authorization", "content-type"])

/**
 * One row per legal (location, style, explode, allowReserved) of design 6.1; deepObject and the
 * cookie rows are decided by `deepObjectRow` and `decideCookie`.
 */
const styleTable: readonly (readonly [string, StyleName, boolean, boolean, RowId])[] = [
	["path", "matrix", false, false, "STY-01"],
	["path", "matrix", true, false, "STY-02"],
	["path", "label", false, false, "STY-03"],
	["path", "label", true, false, "STY-04"],
	["path", "simple", false, false, "STY-05"],
	["path", "simple", true, false, "STY-06"],
	["path", "matrix", false, true, "STY-07"],
	["path", "matrix", true, true, "STY-08"],
	["path", "label", false, true, "STY-09"],
	["path", "label", true, true, "STY-10"],
	["path", "simple", false, true, "STY-11"],
	["path", "simple", true, true, "STY-12"],
	["query", "form", true, false, "STY-13"],
	["query", "form", false, false, "STY-14"],
	["query", "form", true, true, "STY-15"],
	["query", "form", false, true, "STY-16"],
	["query", "spaceDelimited", false, false, "STY-17"],
	["query", "spaceDelimited", true, false, "STY-18"],
	["query", "spaceDelimited", false, true, "STY-19"],
	["query", "spaceDelimited", true, true, "STY-20"],
	["query", "pipeDelimited", false, false, "STY-21"],
	["query", "pipeDelimited", true, false, "STY-22"],
	["query", "pipeDelimited", false, true, "STY-23"],
	["query", "pipeDelimited", true, true, "STY-24"],
	["header", "simple", false, false, "STY-31"],
	["header", "simple", true, false, "STY-32"]
]

/**
 * The style table's row by its `[location, style, explode, allowReserved]` key; a lookup builds a
 * fresh key, compared structurally.
 */
const rowOf = HashMap.fromIterable<
	readonly [location: string, style: string, explode: boolean, allowReserved: boolean],
	RowId
>(
	Arr.map(styleTable, ([location, style, explode, allowReserved, row]) => [
		[location, style, explode, allowReserved],
		row
	])
)

/**
 * The rows whose style table says no value type fits (design 6.1; inventory "refused").
 */
const explodeNotApplicable: ReadonlySet<RowId> = new Set(["STY-18", "STY-20", "STY-22", "STY-24"])

const cookieStyles: Readonly<Record<SpecLine, readonly StyleName[]>> = {
	"3.0": ["form"],
	"3.1": ["form"],
	"3.2": ["cookie", "form"]
}

const fixedStyles: Readonly<Record<Exclude<Location, "cookie">, readonly StyleName[]>> = {
	header: ["simple"],
	path: ["label", "matrix", "simple"],
	query: ["deepObject", "form", "pipeDelimited", "spaceDelimited"],
	querystring: []
}

const stylesOf = (location: Location, line: SpecLine): readonly StyleName[] =>
	location === "cookie" ? cookieStyles[line] : fixedStyles[location]

/**
 * One diagnostic a parameter rule produces, before it is placed at a site. Form Encoding entries
 * reuse the style table's refusals through `formStyleRefusal` (design 6.3).
 */
interface Finding {
	readonly anchor: string
	readonly code: string
	readonly element: string
	readonly advice: Advice
	readonly message: string
	readonly severity: "notice" | "refusal"
}

/**
 * A refusal that tells the author what to do instead.
 */
const refusal = (
	code: string,
	anchor: string,
	element: string,
	message: string,
	hint: string
): Finding => ({ advice: advised(hint), anchor, code, element, message, severity: "refusal" })

/**
 * A refusal whose message is the whole story.
 */
const plainRefusal = (code: string, anchor: string, element: string, message: string): Finding => ({
	advice: plainAdvice,
	anchor,
	code,
	element,
	message,
	severity: "refusal"
})

const notice = (code: string, anchor: string, element: string, message: string): Finding => ({
	advice: plainAdvice,
	anchor,
	code,
	element,
	message,
	severity: "notice"
})

const cookieNames = {
	"STY-33": "Parameter in cookie, style form",
	"STY-34": "Parameter in cookie, style form, explode false",
	"STY-35": "Parameter in cookie, style form, explode false",
	"STY-36": "Parameter in cookie, style form, allowReserved true",
	"STY-37": "Parameter in cookie, style form, explode false, allowReserved true",
	"STY-38": "Parameter in cookie, style cookie",
	"STY-39": "Parameter in cookie, style cookie, explode false"
} as const

const permanentCookieRow = (style: StyleName, allowReserved: boolean) => {
	if (style === "cookie") {
		return "STY-39"
	}

	return allowReserved ? "STY-37" : "STY-35"
}

const stagedCookieRow = (style: StyleName, explode: boolean, allowReserved: boolean) => {
	if (!explode) {
		return "STY-34"
	}

	if (style === "cookie") {
		return "STY-38"
	}

	return allowReserved ? "STY-36" : "STY-33"
}

const deepObjectRow = (line: SpecLine, explode: boolean, allowReserved: boolean): RowId => {
	if (line === "3.2") {
		return allowReserved ? "STY-30" : "STY-27"
	}

	if (allowReserved) {
		return explode ? "STY-28" : "STY-29"
	}

	return explode ? "STY-25" : "STY-26"
}

interface StylePlan {
	readonly allowReserved: boolean
	readonly explode: boolean
	readonly kind: "style"
	readonly nonStandard: NonStandard
	readonly row: RowId
	readonly style: StyleName
}

interface ContentPlan {
	readonly kind: "content"
	readonly mediaType: MediaType
	readonly rows: readonly RowId[]
	readonly schemaKey: string
}

/**
 * A parameter or part header the serialization rules can send: its plan, with the notices it
 * carries. Where they cannot, they answer the refusal's finding.
 */
interface Built {
	readonly findings: readonly Finding[]
	readonly plan: ContentPlan | StylePlan
}

/**
 * A parameter the rules build: its plan and notices, under its name, which the name rules prove a
 * `WireName`.
 */
interface Named extends Built {
	readonly wireName: WireName
}

/**
 * What the rules make of one parameter: built under its name, ignored with its notices, or refused.
 */
type Decision = Data.TaggedEnum<{
	Build: Named
	Ignore: { readonly findings: readonly Finding[] }
	Refuse: { readonly finding: Finding }
}>

const Decision = Data.taggedEnum<Decision>()

/**
 * A decision the name rules reach before any serialization rule runs.
 */
type NameDecision = Exclude<Decision, { readonly _tag: "Build" }>

const cookieExplodeFalse = (style: StyleName, allowReserved: boolean): Finding => {
	const row = permanentCookieRow(style, allowReserved)

	return refusal(
		`${row}/cookie-explode-false`,
		"style-values",
		cookieNames[row],
		"A cookie parameter cannot have explode false in 3.2.",
		"refused (permanent): explode: false is invalid with in: cookie"
	)
}

const cookieFormMultiple = refusal(
	"PRM-34/cookie-form-multiple",
	"appendix-d-serializing-headers-and-cookies",
	"Parameter in cookie, style form, array or object",
	"A form cookie cannot carry an array or object, exploded or not; the specification calls it always incorrect.",
	"Use a primitive schema, or style: cookie in 3.2"
)

/**
 * STY-33, 34, 36 and 38 build; STY-35, 37 and 39 are refused for good, and so is any form cookie
 * over an array or object, whatever explode is (PRM-34, Appendix D). A 3.2 explode false form
 * cookie reports its STY row alone.
 */
const decideCookie = (
	line: SpecLine,
	plan: Omit<StylePlan, "kind" | "row">,
	multiple: boolean,
	findings: readonly Finding[]
): Result.Result<Built, Finding> => {
	const { allowReserved, explode, style } = plan
	if (!explode && line === "3.2") {
		return Result.fail(cookieExplodeFalse(style, allowReserved))
	}

	if (style === "form" && multiple) {
		return Result.fail(cookieFormMultiple)
	}

	return Result.succeed({
		findings,
		plan: { ...plan, kind: "style", row: stagedCookieRow(style, explode, allowReserved) }
	})
}

/**
 * In the entry document, official-schema validation (VAL-02 to VAL-04) refuses a style its
 * location does not define before this runs; a parameter in another document-set member, which is
 * not schema-validated, reaches this refusal.
 */
const styleLocation = refusal(
	"STY-40/style-location",
	"style-values",
	"Parameter style",
	"The style is not defined for the parameter's location in this OpenAPI line.",
	"Use a style that the parameter's location defines"
)

const allowEmptyValueIgnored = notice(
	"PRM-08/allow-empty-value-ignored",
	"parameter-allow-empty-value",
	"Parameter allowEmptyValue",
	"allowEmptyValue applies only to a query parameter with a style, so it is ignored here."
)

/**
 * What a 3.0 header notice says: `PRM-32` for a header parameter, `HDR-15` for a schema-serialized
 * response header (design D-OC9).
 */
export const headerPercentEncoding =
	"The 3.0 text implies percent-encoding of header values; 3.1 calls that a mistake, so none is applied."

const headerEncoding = notice(
	"PRM-32/header-percent-encoding",
	"appendix-d-serializing-headers-and-cookies",
	"Header parameter percent-encoding",
	headerPercentEncoding
)

const allowReservedIgnored = notice(
	"PRM-35/allow-reserved-ignored",
	"parameter-allow-reserved",
	"Parameter allowReserved",
	"allowReserved does not apply to this parameter in this OpenAPI line, so it is ignored."
)

/**
 * The STY-26 notice text for a 3.0 or 3.1 `deepObject` whose `explode` is false or omitted; form
 * Encoding rules share it (ENC-12).
 */
export const deepObjectExplodeText =
	"The 3.2 text says explode has no effect for deepObject; it is applied to this line, so the value is exploded."

const deepObjectExplode = (row: RowId): Finding =>
	notice(
		`${row}/explode-no-effect`,
		"parameter-explode",
		"Parameter deepObject explode",
		deepObjectExplodeText
	)

const compoundNested = refusal(
	"PRM-27/compound-nested",
	"style-values",
	"Parameter style deepObject",
	"deepObject is defined only for an object with scalar members; this schema is an array or has an object or array member.",
	"Flatten the parameter, or set nonStandard.deepObjectBrackets in the author config to send the bracket convention"
)

/**
 * PRM-27 (style-values): deepObject is defined only for an object; a schema that also admits a
 * value that is not an object would generate a flag the runtime refuses for every value.
 */
const nonObjectSchema = refusal(
	"PRM-27/non-object-schema",
	"style-values",
	"Parameter style deepObject",
	"deepObject is defined only for an object; this schema also admits a value that is not an object.",
	"Give the parameter an object schema, or use style: form"
)

/**
 * The code of the bracket switch's notice (design 6.1 Bracket switch), on parameters and bodies.
 */
export const bracketChoiceCode = "PRM-27/bracket-author-choice"

/**
 * The code of the scalar switch's notice (design 6.1 Scalar switch), on parameters and bodies.
 */
export const scalarChoiceCode = "PRM-27/scalar-author-choice"

/**
 * The notices of the author config's deepObject switches, which go with an element that is not
 * sent (design 8.5 rule 7).
 */
export const authorChoiceCodes: ReadonlySet<string> = new Set([bracketChoiceCode, scalarChoiceCode])

const bracketAuthorChoice = notice(
	bracketChoiceCode,
	"style-values",
	"Parameter style deepObject",
	"The author config's nonStandard.deepObjectBrackets sends this nested deepObject value in the bracket convention, which the specification does not define."
)

const scalarAuthorChoice = notice(
	scalarChoiceCode,
	"style-values",
	"Parameter style deepObject",
	"The author config's nonStandard.deepObjectScalars sends a scalar value of this deepObject parameter as name=value, which the specification does not define."
)

const cookieName = refusal(
	"PRM-02/invalid-cookie-name",
	"parameter-name",
	"Parameter in cookie name",
	"The cookie parameter name is not an RFC 6265 token.",
	"Use a name made of RFC 9110 token characters"
)

/**
 * In the entry document, official-schema validation (VAL-04) refuses these fields on a querystring
 * parameter before this runs; a parameter in another document-set member, which is not
 * schema-validated, reaches this refusal.
 */
const querystringSchemaFields = refusal(
	"STY-45/querystring-schema-fields",
	"fixed-fields-for-use-with-schema",
	"Parameter in querystring with schema fields",
	"A querystring parameter cannot use schema, style, explode or allowReserved.",
	"Describe the query string with exactly one content entry"
)

/**
 * The rows a content-based parameter's serialization rests on, by location.
 */
const contentRows = (location: Location): readonly RowId[] => {
	if (location === "querystring") {
		return ["STY-42", "STY-43"]
	}

	return location === "header" || location === "cookie" ? ["PRM-24"] : ["PRM-23"]
}

/**
 * The style table defines spaceDelimited and pipeDelimited for an array or object only.
 */
const delimitedStyles: ReadonlySet<StyleName> = new Set(["pipeDelimited", "spaceDelimited"])

const primitiveNotApplicableFinding = (row: RowId): Finding =>
	refusal(
		`${row}/primitive-not-applicable`,
		"style-values",
		"Parameter style spaceDelimited or pipeDelimited over a primitive",
		"The style table defines this style only for an array or object; this schema is a primitive.",
		"Use an array or object schema, or style: form"
	)

const explodeNotApplicableFinding = (row: RowId): Finding =>
	plainRefusal(
		`${row}/explode-not-applicable`,
		"style-values",
		"Parameter style with explode true",
		"The style table defines no value type for this style with explode true."
	)

const decideContent = (
	node: ParameterNode,
	content: Exclude<Media, { readonly kind: "style" }>
): Result.Result<Built, Finding> => {
	const { mediaType } = content
	if (!isMediaType(mediaType)) {
		return Result.fail(
			plainRefusal(
				"PRM-15/invalid-media-type",
				"parameter-content",
				"Parameter content media type",
				"The content key is not a concrete media type."
			)
		)
	}

	if (content.kind === "schemaless") {
		return Result.fail(
			plainRefusal(
				"PRM-15/missing-schema",
				"parameter-content",
				"Parameter content media type",
				"The content entry has no schema, so the value has no type."
			)
		)
	}

	return Result.succeed({
		findings: node.allowEmptyValue ? [allowEmptyValueIgnored] : [],
		plan: {
			kind: "content",
			mediaType,
			rows: contentRows(node.in),
			schemaKey: content.schemaKey
		}
	})
}

/**
 * Whether the line's text gives allowReserved a meaning for this location and style.
 */
const honorsAllowReserved = (node: ParameterNode, style: StyleName, line: SpecLine): boolean => {
	if (node.in === "query") {
		return true
	}

	return line === "3.2" && (node.in === "path" || (node.in === "cookie" && style === "form"))
}

const styleNotices = (
	node: ParameterNode,
	line: SpecLine,
	honored: boolean
): readonly Finding[] => {
	const findings: Finding[] = []
	if (node.allowEmptyValue && node.in !== "query") {
		findings.push(allowEmptyValueIgnored)
	}

	if (line === "3.0" && node.in === "header") {
		findings.push(headerEncoding)
	}

	if (node.style.allowReserved && !honored) {
		findings.push(allowReservedIgnored)
	}

	return findings
}

/**
 * What the author config's scalar switch makes of a `deepObject` schema (design 6.1 Scalar
 * switch). `strict`: the switch is off, or the schema has no scalar branch or has a branch no
 * switch covers (`null`, untyped, unresolved), so the strict rules decide (`PRM-27/non-object-
 * schema` when it admits a non-object). `uncovered`: a nested branch the bracket switch is off for,
 * or a member union neither switch defines (`PRM-27/compound-nested`). `scalars`: every branch is
 * covered and a scalar one by the scalar switch; `scalarsAndNested` when the bracket switch also
 * covers a nested one.
 */
export type ScalarCover = "scalars" | "scalarsAndNested" | "strict" | "uncovered"

/**
 * What the schema shape and the author config add to a parameter's decision: `multiple` for a
 * cookie over an array or object (PRM-34), `nested` for a `deepObject` value beyond one level
 * (PRM-27), `nonObject` for a `deepObject` schema that admits a value that is not an object
 * (PRM-27), `primitive` for a schema that declares only primitive types (STY-17, STY-21),
 * `brackets` for the author config's bracket switch and `scalars` for what its scalar switch makes
 * of a `deepObject` schema (design 6.1 Scalar switch).
 */
interface Traits {
	readonly brackets: boolean
	readonly multiple: boolean
	readonly nested: boolean
	readonly nonObject: boolean
	readonly primitive: boolean
	readonly scalars: ScalarCover
}

/**
 * The style table's applicability checks (design 6.1): explode true where no value type fits,
 * a delimited style over a primitive, and deepObject over a schema that admits non-objects
 * (PRM-27). Query parameters and form Encoding entries (design 6.3) share them.
 */
const inapplicable = (
	row: RowId,
	style: StyleName,
	traits: Pick<Traits, "nonObject" | "primitive">
): Option.Option<Finding> => {
	if (explodeNotApplicable.has(row)) {
		return Option.some(explodeNotApplicableFinding(row))
	}

	if (delimitedStyles.has(style) && traits.primitive) {
		return Option.some(primitiveNotApplicableFinding(row))
	}

	return style === "deepObject" && traits.nonObject ? Option.some(nonObjectSchema) : Option.none()
}

/**
 * Which deepObject switches send a value, or none when an uncovered nested branch refuses it
 * (PRM-27/compound-nested): under the scalar switch the branch walk decides; otherwise the strict
 * nested test, which the bracket switch marks instead of refusing.
 */
interface Marks {
	readonly nested: boolean
	readonly scalars: boolean
}

const deepObjectMarks = (
	cover: ScalarCover,
	strictNested: boolean,
	brackets: boolean
): Option.Option<Marks> => {
	switch (cover) {
		case "scalars": {
			return Option.some({ nested: false, scalars: true })
		}
		case "scalarsAndNested": {
			return brackets ? Option.some({ nested: true, scalars: true }) : Option.none()
		}
		case "strict": {
			return strictNested && !brackets
				? Option.none()
				: Option.some({ nested: strictNested, scalars: false })
		}
		case "uncovered": {
			return Option.none()
		}
	}
}

const decideStyle = (
	node: ParameterNode,
	line: SpecLine,
	traits: Traits
): Result.Result<Built, Finding> => {
	const location = node.in
	const { explode, style } = node.style
	if (!Arr.contains(stylesOf(location, line), style)) {
		return Result.fail(styleLocation)
	}

	const honored = honorsAllowReserved(node, style, line)
	const allowReserved = honored && node.style.allowReserved
	if (location === "cookie") {
		const findings = styleNotices(node, line, honored)

		return decideCookie(
			line,
			{ allowReserved, explode, nonStandard: strict, style },
			traits.multiple,
			findings
		)
	}

	const deepRow =
		style === "deepObject"
			? Option.some(deepObjectRow(line, explode, allowReserved))
			: Option.none()
	const found = Option.orElse(deepRow, () =>
		HashMap.get(rowOf, [location, style, explode, allowReserved])
	)
	if (Option.isNone(found)) {
		return Result.fail(styleLocation)
	}

	const row = found.value
	/**
	 * PRM-27: a deepObject over a schema that admits non-objects is refused, bracket switch or not,
	 * unless the scalar switch's branch walk decides it (design 6.1 Scalar switch).
	 */
	const cover: ScalarCover = Option.isNone(deepRow) ? "strict" : traits.scalars
	const blocked = inapplicable(
		row,
		style,
		cover === "strict" ? traits : { ...traits, nonObject: false }
	)
	if (Option.isSome(blocked)) {
		return Result.fail(blocked.value)
	}

	const marks = deepObjectMarks(cover, Option.isSome(deepRow) && traits.nested, traits.brackets)
	if (Option.isNone(marks)) {
		return Result.fail(compoundNested)
	}

	const plan: StylePlan = {
		allowReserved,
		explode: explode || Option.isSome(deepRow),
		kind: "style",
		nonStandard: { deepObjectBrackets: marks.value.nested, deepObjectScalars: marks.value.scalars },
		row,
		style
	}

	return Result.succeed({
		findings: [
			...styleNotices(node, line, honored),
			...(Option.isSome(deepRow) && line !== "3.2" && !node.style.explode
				? [deepObjectExplode(deepRow.value)]
				: []),
			...(marks.value.nested ? [bracketAuthorChoice] : []),
			...(marks.value.scalars ? [scalarAuthorChoice] : [])
		],
		plan
	})
}

/**
 * The name rules (PRM-02, PRM-19, PRM-21): the name, proved a `WireName`, for the serialization
 * rules to go on with, or the decision they reach.
 */
const decideName = (node: ParameterNode): Result.Result<WireName, NameDecision> => {
	const name = Str.toLowerCase(node.name)
	if (node.in === "header" && ignoredHeaders.has(name)) {
		return Result.fail(
			Decision.Ignore({
				findings: [
					notice(
						"PRM-19/ignored-header",
						"parameter-name",
						"Header parameter Accept, Content-Type or Authorization",
						"The specification says this header parameter SHALL be ignored; the generated CLI sets the header itself."
					)
				]
			})
		)
	}

	if (node.in === "header" && name === "cookie") {
		return Result.fail(
			Decision.Refuse({
				finding: refusal(
					"PRM-21/cookie-header",
					"parameter-name",
					"Header parameter Cookie",
					"A header parameter named Cookie has no defined effect.",
					"Describe cookies with a parameter in: cookie"
				)
			})
		)
	}

	const wireName = node.name
	if (!isWireName(wireName)) {
		return Result.fail(
			Decision.Refuse({
				finding: plainRefusal(
					"PRM-02/invalid-name",
					"parameter-name",
					"Parameter name",
					"The parameter name contains control characters or lone surrogates."
				)
			})
		)
	}

	return node.in === "cookie" && !isCookieName(wireName)
		? Result.fail(Decision.Refuse({ finding: cookieName }))
		: Result.succeed(wireName)
}

/**
 * How a parameter's value is serialized as its node declares it: by its style, or by its one content entry, its media
 * type with the schema key of its media type object, or with none where that object states no schema. A `querystring`
 * form entry's Encoding Objects are decided by the body form rules (design 6.1), in the operation assembly.
 */
type Media =
	| { readonly kind: "style" }
	| { readonly kind: "content"; readonly mediaType: string; readonly schemaKey: string }
	| { readonly kind: "schemaless"; readonly mediaType: string }

/**
 * STY-45: a querystring is content only.
 */
const usesSchemaFields = (node: ParameterNode): boolean =>
	Arr.some(["schema", "style", "explode", "allowReserved"] as const, (key) => holds(node, key))

/**
 * The serialization rules: a content parameter's by its one entry, any other's by its style.
 */
const serialize = (
	node: ParameterNode,
	line: SpecLine,
	media: Media,
	traits: Traits
): Result.Result<Built, Finding> =>
	media.kind === "style" ? decideStyle(node, line, traits) : decideContent(node, media)

const decide = (node: ParameterNode, line: SpecLine, media: Media, traits: Traits): Decision => {
	const named = decideName(node)
	if (Result.isFailure(named)) {
		return named.failure
	}

	if (node.in === "querystring" && usesSchemaFields(node)) {
		return Decision.Refuse({ finding: querystringSchemaFields })
	}

	return Result.match(serialize(node, line, media, traits), {
		onFailure: (finding) => Decision.Refuse({ finding }),
		onSuccess: (built) => Decision.Build({ ...built, wireName: named.success })
	})
}

/**
 * What the earlier stages guarantee; a violation means one of them let something through.
 */
const contractReason = (
	node: ParameterNode,
	line: SpecLine
): ParameterNotReadable["reason"] | undefined => {
	if (node.in === "querystring" && line !== "3.2") {
		return "line-mismatch"
	}

	/**
	 * A querystring with schema is refused as STY-45, not stopped here.
	 */
	const both = holds(node, "schema") && holds(node, "content")
	if ((!holds(node, "schema") && !holds(node, "content")) || (both && node.in !== "querystring")) {
		return "schema-xor-content"
	}

	if (holds(node, "content") && Record.keys(node.content).length !== 1) {
		return "content-entry-count"
	}

	return node.in === "path" && !node.required ? "path-not-required" : undefined
}

/**
 * A content entry's media type object, which 3.2 lets be a reference: its schema key.
 */
const mediaContent = (
	resolution: Resolution,
	mediaType: string,
	mediaSite: CanonicalKey
): Media => {
	const home = follow(resolution, mediaSite)
	const declared = Option.exists(readAt(resolution, home, members), (media) =>
		Record.has(media, "schema")
	)

	return declared
		? { kind: "content", mediaType, schemaKey: schemaKeyAt(resolution, childKey(home, "schema")) }
		: { kind: "schemaless", mediaType }
}

interface Related {
	readonly document: string
	readonly pointer: string
}

/**
 * A parameter's scope: an element by its name on the wire, of its operation or, for a path item's parameter read once
 * for every operation, of the path item; by its element alone where its name keeps no safe
 * character.
 */
const parameterScope = (site: ParameterSite, wire: string): DiagnosticScope => {
	const { owner } = site
	switch (owner._tag) {
		case "PathItem":
			return wire === "" ? elementScope : { _tag: "sharedWireElement", wire }
		case "Operation":
			return wire === ""
				? { _tag: "operationElement", operation: owner.operation }
				: { _tag: "wireElement", operation: owner.operation, wire }
	}
}

const toDiagnostics = (
	resolution: Resolution,
	site: ParameterSite,
	related: readonly Related[],
	wireName: string,
	findings: readonly Finding[]
): Effect.Effect<readonly Diagnostic[]> => {
	const scope = parameterScope(site, stripUnsafeText(wireName))

	return Effect.forEach(findings, (finding) =>
		makeDiagnostic({
			advice: finding.advice,
			code: finding.code,
			document: resolution.document,
			element: finding.element,
			message: finding.message,
			openapi: site.openapi,
			pointer: site.pointer,
			related,
			scope,
			severity: finding.severity,
			specSection: specSectionUrl(resolution.line, finding.anchor)
		})
	).pipe(Effect.orDie)
}

const sorted = (rows: readonly RowId[]): readonly RowId[] =>
	Arr.sort(Arr.dedupe(rows), Order.String)

interface Source {
	readonly node: ParameterNode
	readonly related: readonly Related[]
	readonly target: CanonicalKey
	readonly useSite: UseSite
}

const read = (
	resolution: Resolution,
	site: ParameterSite
): Result.Result<Source, ParameterNotReadable> => {
	const use = { document: resolution.document, pointer: site.pointer }
	const useSite = useSiteOf(resolution, use)
	const target = follow(resolution, use)

	return readAt(resolution, target, readParameter).pipe(
		Option.map((node) => ({
			node,
			related: useSite._tag === "Inline" ? [] : [target],
			target,
			useSite
		})),
		Result.fromOption(
			() => new ParameterNotReadable({ pointer: site.pointer, reason: "not-a-parameter" })
		)
	)
}

/**
 * The schema at `key` flattened as bodies flatten theirs (model/schema-graph.ts flattenSchema): the
 * schema objects it is the conjunction of through every `$ref` of its chain and its `allOf`, the
 * places the walk stopped at, and the type names it declares, a 3.0 `nullable: true` among them.
 */
const flatAt = (resolution: Resolution, key: CanonicalKey): FlattenedSchema<CanonicalKey> =>
	flattenSchema(schemaGraphOf(resolution), key)

/**
 * Whether a list of type names includes `array` or `object`.
 */
const compound = (types: readonly string[]): boolean =>
	Arr.some(types, (name) => name === "array" || name === "object")

/**
 * Whether a cookie's schema declares an array or object type (PRM-34).
 */
const carriesMultiple = (resolution: Resolution, source: Source): boolean =>
	source.node.in === "cookie" &&
	holds(source.node, "schema") &&
	compound(flatAt(resolution, childKey(source.target, "schema")).types)

/**
 * The property and `additionalProperties` member sites a flattened schema's objects declare, each
 * object's in that order, an `additionalProperties` only where it is a schema object.
 */
const memberSites = (flat: FlattenedSchema<CanonicalKey>): readonly CanonicalKey[] =>
	Arr.flatMap(flat.nodes, ({ at, keywords }) => [
		...Arr.map(Record.keys(keywords.properties ?? {}), (name) => childKey(at, "properties", name)),
		...(Predicate.isObject(keywords.additionalProperties)
			? [childKey(at, "additionalProperties")]
			: [])
	])

/**
 * PRM-27 (design 6.1): a deepObject value is nested when its schema is an array, or declares a
 * property or `additionalProperties` schema whose type is or includes object or array. An untyped
 * member is not nested. Query parameters and form Encoding entries share it.
 */
export const isNested = (
	graph: SchemaGraph<CanonicalKey>,
	flat: FlattenedSchema<CanonicalKey>
): boolean =>
	Arr.contains(flat.types, "array") ||
	Arr.some(memberSites(flat), (site) => compound(flattenSchema(graph, site).types))

/**
 * Whether a deepObject query parameter's schema is nested (PRM-27, `isNested`).
 */
const nestsDeeply = (resolution: Resolution, source: Source): boolean => {
	const { node, target } = source
	if (node.in !== "query" || node.style.style !== "deepObject" || !holds(node, "schema")) {
		return false
	}

	const graph = schemaGraphOf(resolution)

	return isNested(graph, flattenSchema(graph, childKey(target, "schema")))
}

/**
 * The sites of the `anyOf` subschemas, then of the `oneOf` ones, a flattened schema's objects
 * declare; an `anyOf` or `oneOf` that is no array declares none.
 */
const unionSites = (flat: FlattenedSchema<CanonicalKey>): readonly CanonicalKey[] =>
	Arr.flatMap(flat.nodes, ({ at, keywords }) =>
		Arr.flatMap(["anyOf", "oneOf"] as const, (name) => {
			const subschemas = keywords[name]

			return isArray(subschemas)
				? Arr.map(subschemas, (_, index) => childKey(at, name, String(index)))
				: []
		})
	)

/**
 * Whether a flattened schema's objects declare `properties`.
 */
const declaresProperties = (flat: FlattenedSchema<CanonicalKey>): boolean =>
	Arr.some(flat.nodes, ({ keywords }) => keywords.properties !== undefined)

/**
 * One `objectOnly` walk: each schema site is decided once (`memo`), and a site already on the
 * current path is a cycle, so the walk ends. `arrays` says whether an array counts with the objects,
 * as it does for PRM-27, whose nested test refuses it.
 */
interface ObjectWalk {
	readonly arrays: boolean
	readonly memo: Map<string, boolean>
	readonly path: Set<string>
}

const walkOf = (arrays: boolean): ObjectWalk => ({ arrays, memo: new Map(), path: new Set() })

/**
 * Whether the schema at `key` admits only objects (and arrays, when the walk counts them): a walk
 * that stopped (a cycle, a `$ref` it cannot follow, an unreadable node) fails closed; a declared
 * type list must name nothing else, `null` among them; an untyped schema is an object when it
 * declares `properties`, except that its anyOf and oneOf members, when it has any, decide with it.
 * A result reached through a cycle is false, so memoizing it is sound.
 */
const objectOnly = (resolution: Resolution, key: CanonicalKey, walk: ObjectWalk): boolean => {
	const id = keyOf(key)
	const known = walk.memo.get(id)
	if (known !== undefined) {
		return known
	}

	if (walk.path.has(id)) {
		return false
	}

	walk.path.add(id)

	const flat = flatAt(resolution, key)
	const counted = (name: string) => name === "object" || (walk.arrays && name === "array")
	const alternatives = unionSites(flat)
	const only =
		flat.stops.length === 0 &&
		(flat.types.length > 0
			? Arr.every(flat.types, counted)
			: (alternatives.length > 0 || declaresProperties(flat)) &&
				Arr.every(alternatives, (site) => objectOnly(resolution, site, walk)))

	walk.path.delete(id)
	walk.memo.set(id, only)

	return only
}

/**
 * The value traits of one schema site that the style table's applicability checks read
 * (`inapplicable`): `primitive` when it declares types and none of them is an array or object
 * (an untyped schema is not primitive), and, for a `deepObject` value only, `nonObject` when it
 * admits a value that is not an object (PRM-27). No schema has neither trait. Parameters and form
 * Encoding entries share it.
 */
const valueTraits = (
	resolution: Resolution,
	schema: ValueSchema<CanonicalKey>,
	deepObject: boolean
): Pick<Traits, "nonObject" | "primitive"> => {
	if (schema._tag === "AnyValue") {
		return { nonObject: false, primitive: false }
	}

	const { types } = flatAt(resolution, schema.at)
	const objects = deepObject ? objectOnly(resolution, schema.at, walkOf(true)) : true

	return { nonObject: !objects, primitive: types.length > 0 && !compound(types) }
}

/**
 * A parameter's own schema site, or the `true` schema for a `content` parameter, which states none of its own.
 */
const schemaOf = (source: Source): ValueSchema<CanonicalKey> =>
	holds(source.node, "schema") ? schemaAt(childKey(source.target, "schema")) : anyValue

/**
 * Whether a styled parameter's value is an object (design 6.1): its schema admits only objects, by
 * `type: object`, by `properties` with no type, or by anyOf and oneOf members that all do. Emit
 * reads it to take the value as JSON.
 */
const objectValued = (resolution: Resolution, source: Source): boolean =>
	holds(source.node, "schema") &&
	objectOnly(resolution, childKey(source.target, "schema"), walkOf(false))

/**
 * One branch of a `deepObject` schema (design 6.1 Scalar switch): an object with scalar members
 * (`flat`, the standard rule), an object with nested members or an array (`nested`, the bracket
 * switch's), a scalar (`scalar`, the scalar switch's), an object with a member whose union mixes
 * objects with other values (`mixed`, which neither switch defines), or anything else (`other`:
 * `null`, untyped, unresolved, or a cycle).
 */
type Branch = "flat" | "mixed" | "nested" | "other" | "scalar"

/**
 * One branch walk: each schema site is classified once (`memo`), and a site already on the current
 * path is a cycle, so the walk ends.
 */
interface BranchWalk {
	readonly memo: Map<string, ReadonlySet<Branch>>
	readonly path: Set<string>
}

/**
 * The `enum` or `const` values of a scalar branch: at least one, each a string, a finite number or
 * a boolean.
 */
const scalarValues = check(
	array(union([string, check(number, Number.isFinite, "a finite number"), boolean])),
	Arr.isReadonlyArrayNonEmpty,
	"at least one value"
)

const scalarTypes: ReadonlySet<string> = new Set(["boolean", "integer", "number", "string"])

/**
 * What one flattened schema declares on its own, before any member is walked: the branches it
 * settles (`kinds`), the anyOf and oneOf members whose branches it is the union of (`union`), and
 * the members of its object branch (`object`), when it has one.
 */
interface OwnBranches {
	readonly kinds: readonly Branch[]
	readonly object: ObjectBranch
	readonly union: readonly CanonicalKey[]
}

/** Whether a schema has an object branch, and its members' sites where it has. */
type ObjectBranch =
	| Readonly<{ _tag: "Object"; members: readonly CanonicalKey[] }>
	| Readonly<{ _tag: "NoObject" }>

const settled = (kinds: readonly Branch[]): OwnBranches => ({
	kinds,
	object: { _tag: "NoObject" },
	union: []
})

/**
 * The branches of a `type` list, `null` among them (`other`), the object branch's members read
 * once for `object`.
 */
const typedBranches = (flat: FlattenedSchema<CanonicalKey>): OwnBranches => {
	const { types } = flat
	const kinds: Branch[] = []
	if (types.length === 0 && !declaresProperties(flat)) {
		return settled(["other"])
	}

	for (const name of types) {
		if (name === "array") {
			kinds.push("nested")
		} else if (name !== "object") {
			kinds.push(scalarTypes.has(name) ? "scalar" : "other")
		}
	}

	const objects = types.length === 0 || Arr.contains(types, "object")

	return objects
		? { kinds, object: { _tag: "Object", members: memberSites(flat) }, union: [] }
		: settled(kinds)
}

/**
 * One flattened schema's own branches: a walk that stopped is `other`; an anyOf or oneOf beside no
 * constraint of its own is the union of its members' branches (beside `type`, `enum`, `const` or
 * `properties` it fails closed); an `enum` or `const` of strings, numbers and booleans is a scalar
 * branch; then the `type` list, or an untyped schema with `properties` (an object).
 */
const ownBranches = (flat: FlattenedSchema<CanonicalKey>): OwnBranches => {
	if (flat.stops.length > 0) {
		return settled(["other"])
	}

	const constant = firstLocated(flat.nodes, (keywords) => keywords.const)
	const listed = firstLocated(flat.nodes, (keywords) => keywords.enum)
	const alternatives = unionSites(flat)
	if (alternatives.length > 0) {
		const constrained =
			flat.types.length > 0 ||
			listed !== undefined ||
			constant !== undefined ||
			declaresProperties(flat)

		return constrained
			? settled(["other"])
			: { kinds: [], object: { _tag: "NoObject" }, union: alternatives }
	}

	const values: readonly unknown[] | undefined =
		constant === undefined ? listed?.value : [constant.value]
	if (values !== undefined) {
		return settled([Result.isSuccess(scalarValues(values)) ? "scalar" : "other"])
	}

	return typedBranches(flat)
}

/**
 * How a member of an object branch nests: its declared type is an object or array (`nested`, as
 * the strict nested test reads it), it is an anyOf or oneOf union (`union`, walked), or neither
 * (`flat`: an untyped member is scalar, as it is today).
 */
const memberNesting = (flat: FlattenedSchema<CanonicalKey>): "flat" | "nested" | "union" => {
	if (compound(flat.types)) {
		return "nested"
	}

	return Arr.isReadonlyArrayNonEmpty(unionSites(flat)) ? "union" : "flat"
}

/**
 * A member union holding objects nests (`nested`); objects beside other values is `mixed`; a
 * union with no object is a scalar member (`flat`).
 */
const unionMember = (kinds: ReadonlySet<Branch>): Branch => {
	const objects = kinds.has("flat") || kinds.has("mixed") || kinds.has("nested")
	if (kinds.has("mixed") || (objects && (kinds.has("scalar") || kinds.has("other")))) {
		return "mixed"
	}

	return objects ? "nested" : "flat"
}

/**
 * An object branch from its members' kinds: `mixed` over `nested` over `flat`.
 */
const objectBranch = (nestings: readonly Branch[]): Branch => {
	if (Arr.contains(nestings, "mixed")) {
		return "mixed"
	}

	return Arr.contains(nestings, "nested") ? "nested" : "flat"
}

/**
 * The branches the schema at `key` admits. A cycle is `other`, which refuses the entry, so
 * memoizing a result reached through one is sound.
 */
const branchesOf = (
	resolution: Resolution,
	key: CanonicalKey,
	walk: BranchWalk
): ReadonlySet<Branch> => {
	const id = keyOf(key)
	const known = walk.memo.get(id)
	if (known !== undefined) {
		return known
	}

	if (walk.path.has(id)) {
		return new Set<Branch>(["other"])
	}

	walk.path.add(id)

	const own = ownBranches(flatAt(resolution, key))
	const kinds = new Set<Branch>(own.kinds)
	for (const site of own.union) {
		for (const kind of branchesOf(resolution, site, walk)) {
			kinds.add(kind)
		}
	}

	if (own.object._tag === "Object") {
		const nestings = Arr.map(own.object.members, (site): Branch => {
			const nesting = memberNesting(flatAt(resolution, site))

			return nesting === "union" ? unionMember(branchesOf(resolution, site, walk)) : nesting
		})

		kinds.add(objectBranch(nestings))
	}

	walk.path.delete(id)
	walk.memo.set(id, kinds)

	return kinds
}

/**
 * Classifies the `deepObject` schema at `schema` branch by branch, through `$ref`, `anyOf`,
 * `oneOf`, a `type` list, `enum` and `const`, memoized, and decides it under the author config's
 * `switches`. Query parameters and form Encoding entries share it (design 6.1, 6.3).
 */
export const scalarCover = (
	resolution: Resolution,
	schema: CanonicalKey,
	switches: NonStandard
): ScalarCover => {
	if (!switches.deepObjectScalars) {
		return "strict"
	}

	const walk: BranchWalk = { memo: new Map(), path: new Set() }
	const kinds = branchesOf(resolution, schema, walk)
	if (!kinds.has("scalar") || kinds.has("other")) {
		return "strict"
	}

	const nested = kinds.has("nested")
	if (kinds.has("mixed") || (nested && !switches.deepObjectBrackets)) {
		return "uncovered"
	}

	return nested ? "scalarsAndNested" : "scalars"
}

/**
 * The scalar switch's decision for a deepObject query parameter; `Strict` for any other.
 */
const scalarsOf = (resolution: Resolution, site: ParameterSite, source: Source): ScalarCover => {
	const { node, target } = source
	if (node.in !== "query" || node.style.style !== "deepObject" || !holds(node, "schema")) {
		return "strict"
	}

	return scalarCover(resolution, childKey(target, "schema"), site.nonStandard)
}

/**
 * The query style table's refusal for one form-urlencoded Encoding entry (design 6.3: `style`,
 * `explode` and `allowReserved` apply as for query parameters), by the checks query parameters use:
 * STY-18/20/22/24 explode not applicable, STY-17/21 a delimited style over a primitive, and PRM-27
 * a deepObject over a schema that admits non-objects; and a style the query table does not hold, as a query parameter's
 * (STY-40), which official-schema validation refuses first in the entry document but not in another member of the set.
 * `given` holds the entry's style keys, the query defaults where it states none. `schema` is the property's schema site,
 * through `$ref`, or the `true` schema where none describes it. `None` means the table sends the entry as it states it.
 */
export const formStyleRefusal = (
	resolution: Resolution,
	schema: ValueSchema<CanonicalKey>,
	given: PartStyle
): Option.Option<Finding> => {
	const { allowReserved, explode, style } = given
	const found =
		style === "deepObject"
			? Option.some(deepObjectRow(resolution.line, explode, allowReserved))
			: HashMap.get(rowOf, ["query", style, explode, allowReserved])
	if (Option.isNone(found) || !Arr.contains(stylesOf("query", resolution.line), style)) {
		return Option.some(styleLocation)
	}

	return inapplicable(found.value, style, valueTraits(resolution, schema, style === "deepObject"))
}

const mediaOf = (resolution: Resolution, source: Source): Media =>
	Option.match(Arr.head(Record.keys(source.node.content)), {
		onNone: (): Media => ({ kind: "style" }),
		onSome: (mediaType) =>
			mediaContent(resolution, mediaType, childKey(source.target, "content", mediaType))
	})

const serializationOf = (
	node: ParameterNode,
	plan: ContentPlan | StylePlan,
	origin: Origin,
	objectValue: boolean
) => {
	if (plan.kind === "content") {
		return {
			encoding: [],
			kind: plan.kind,
			mediaType: plan.mediaType,
			origin,
			rows: sorted(["PRM-15", ...plan.rows]),
			schema: { key: plan.schemaKey }
		}
	}

	const honored = node.in === "query" && node.allowEmptyValue

	return {
		allowReserved: plan.allowReserved,
		explode: plan.explode,
		kind: plan.kind,
		nonStandard: plan.nonStandard,
		objectValued: objectValue,
		origin,
		rows: sorted(honored ? [plan.row, "PRM-08"] : [plan.row]),
		style: plan.style
	}
}

const parameterRows = (node: ParameterNode, plan: ContentPlan | StylePlan): readonly RowId[] => {
	if (plan.kind === "content") {
		return ["PRM-01", "PRM-15"]
	}

	return node.in === "query" && node.allowEmptyValue ? ["PRM-01", "PRM-08"] : ["PRM-01"]
}

/**
 * The schema key a plan types its value by: a content entry's, or the parameter's own schema's.
 */
const planSchemaKey = (
	resolution: Resolution,
	target: CanonicalKey,
	plan: ContentPlan | StylePlan
): string =>
	plan.kind === "content" ? plan.schemaKey : schemaKeyAt(resolution, childKey(target, "schema"))

const build = Effect.fnUntraced(function* build(
	resolution: Resolution,
	site: ParameterSite,
	source: Source,
	named: Named,
	sensitive: boolean
): Effect.fn.Return<Parameter> {
	const { node, target, useSite } = source
	const { plan, wireName } = named
	const origin = yield* originOf({ document: resolution.document, pointer: site.pointer })
	const objectValue = plan.kind === "style" && objectValued(resolution, source)

	return {
		deprecated: node.deprecated,
		docs: docsOfUse(useSite, node.docs),
		location: node.in,
		origin,
		required: node.required,
		rows: sorted(parameterRows(node, plan)),
		schema: { key: planSchemaKey(resolution, target, plan) },
		sensitive,
		serialization: serializationOf(node, plan, origin, objectValue),
		wireName
	}
})

/**
 * The schema sites a parameter carries: its `schema`, or its one content entry's `schema`.
 */
const schemaSitesOf = (resolution: Resolution, source: Source): readonly CanonicalKey[] => {
	const { node, target } = source
	if (holds(node, "schema")) {
		return [childKey(target, "schema")]
	}

	const [mediaType] = Record.keys(node.content)

	return mediaType === undefined
		? []
		: [childKey(follow(resolution, childKey(target, "content", mediaType)), "schema")]
}

/**
 * The keywords the password reading walks on one schema, each none where absent: an `allOf`,
 * `anyOf` or `oneOf` that is no array makes the schema unreadable; any `x-sensitive` reads.
 */
const markedKeywords = (value: unknown) =>
	Result.flatMap(members(value), (schema) =>
		struct(
			schema,
			{
				allOf: optionalMember(schema, "allOf", array(anything)),
				anyOf: optionalMember(schema, "anyOf", array(anything)),
				oneOf: optionalMember(schema, "oneOf", array(anything)),
				"x-sensitive": optionalMember(schema, "x-sensitive", anything)
			},
			anything
		)
	)

/**
 * Whether the schema at `key` carries `x-sensitive: true` on any node the password reading walks
 * (names `isPassword`): each node of its `$ref` chain with its sibling keywords, each `allOf`
 * member and each `anyOf` or `oneOf` branch. A node already on the walk is not read twice, so a
 * cycle ends. An unreadable node is not marked.
 */
const schemaMarked = (resolution: Resolution, key: CanonicalKey, seen: Set<string>): boolean => {
	const id = keyOf(key)
	if (seen.has(id)) {
		return false
	}

	seen.add(id)

	return Option.exists(
		readAt(resolution, key, markedKeywords),
		(node) =>
			Option.exists(node["x-sensitive"], (mark) => mark === true) ||
			Arr.some(
				[
					follow(resolution, key),
					...Arr.flatMap(["allOf", "anyOf", "oneOf"] as const, (name) =>
						node[name].pipe(
							Option.getOrElse(() => []),
							Arr.map((_, index) => childKey(key, name, String(index)))
						)
					)
				],
				(at) => schemaMarked(resolution, at, seen)
			)
	)
}

/**
 * Whether a Parameter or Header Object is sensitive: `x-sensitive: true` sits on the object itself
 * or anywhere `schemaMarked` walks its schema.
 */
const sensitiveOf = (resolution: Resolution, source: Source): boolean => {
	const seen = new Set<string>()

	return (
		source.node.sensitive ||
		Arr.some(schemaSitesOf(resolution, source), (at) => schemaMarked(resolution, at, seen))
	)
}

/**
 * Normalizes one Parameter Object into a `Parameter`, a notice-only ignore, or an element-scope
 * refusal (design 2.2, 6.1, 6.2). Defaults come from the line's text, never from a schema
 * `default`. A site the earlier stages should have stopped fails with `ParameterNotReadable`.
 */
export const normalizeParameter = Effect.fnUntraced(function* normalizeParameter(
	resolution: Resolution,
	site: ParameterSite
): Effect.fn.Return<ParameterOutcome, ParameterNotReadable> {
	const source = yield* Effect.fromResult(read(resolution, site))
	const reason = contractReason(source.node, resolution.line)
	if (reason !== undefined) {
		return yield* new ParameterNotReadable({ pointer: site.pointer, reason })
	}

	const deepObject = source.node.in === "query" && source.node.style.style === "deepObject"
	const values = valueTraits(resolution, schemaOf(source), deepObject)
	const decision = decide(source.node, resolution.line, mediaOf(resolution, source), {
		brackets: site.nonStandard.deepObjectBrackets,
		multiple: carriesMultiple(resolution, source),
		nested: nestsDeeply(resolution, source),
		nonObject: values.nonObject,
		primitive: values.primitive,
		scalars: scalarsOf(resolution, site, source)
	})
	const diagnostics = (findings: readonly Finding[]) =>
		toDiagnostics(resolution, site, source.related, source.node.name, findings)
	if (Decision.$is("Ignore")(decision)) {
		const ignored = yield* diagnostics(decision.findings)

		return ParameterOutcome.Ignored({ diagnostics: ignored })
	}

	if (Decision.$is("Refuse")(decision)) {
		const refused = yield* diagnostics([decision.finding])

		return ParameterOutcome.Refused({
			diagnostics: refused,
			required: source.node.required
		})
	}

	if (Arr.some(schemaSitesOf(resolution, source), (at) => appliesDynamicKeyword(resolution, at))) {
		return ParameterOutcome.Refused({ diagnostics: [], required: source.node.required })
	}

	const implemented = yield* diagnostics(decision.findings)
	const parameter = yield* build(
		resolution,
		site,
		source,
		decision,
		sensitiveOf(resolution, source)
	)

	return ParameterOutcome.Implemented({ diagnostics: implemented, parameter })
})

/**
 * How one encoding part header is typed and sent: as a header parameter of its name would be, or
 * `Unsupported` with the reason the header parameter path cannot carry it.
 */
export type PartHeaderOutcome = Data.TaggedEnum<{
	Typed: {
		readonly schema: { readonly key: string }
		readonly sensitive: boolean
		readonly serialization: ReturnType<typeof serializationOf>
	}
	Unsupported: { readonly reason: string }
}>

/**
 * Constructors and dispatch for {@link PartHeaderOutcome}.
 */
export const PartHeaderOutcome = Data.taggedEnum<PartHeaderOutcome>()

const unsupported = (reason: string): PartHeaderOutcome => PartHeaderOutcome.Unsupported({ reason })

/**
 * Decides an encoding part header (ENC-03, HDR-01) by the header parameter rules: the Header
 * Object at use site `site`, read where its `$ref` leads, as `in: header` under `name`. The name
 * rules of header parameters (PRM-19, PRM-21) govern the operation's own headers and do not apply
 * to a part's. A style or content the header parameter path refuses, a dynamic keyword in its
 * schema, or a Header Object with neither or both of `schema` and `content` is `Unsupported`. The
 * notices a header parameter would carry are not repeated here. `origin` is the header's pointer.
 */
export const partHeader = (
	resolution: Resolution,
	site: CanonicalKey,
	name: string,
	origin: Origin
): PartHeaderOutcome => {
	const target = follow(resolution, site)
	const decoded = readAt(resolution, target, readHeader)
	if (Option.isNone(decoded)) {
		return unsupported("The header is not a Header Object.")
	}

	const node: ParameterNode = { ...decoded.value, in: "header", name }
	if (holds(node, "schema") === holds(node, "content")) {
		return unsupported("The header needs exactly one of schema and content.")
	}

	if (holds(node, "content") && Record.keys(node.content).length !== 1) {
		return unsupported("The header's content needs exactly one media type.")
	}

	const source: Source = { node, related: [], target, useSite: useSiteOf(resolution, site) }
	const built = serialize(node, resolution.line, mediaOf(resolution, source), {
		brackets: false,
		multiple: false,
		nested: nestsDeeply(resolution, source),
		nonObject: false,
		primitive: valueTraits(resolution, schemaOf(source), false).primitive,
		scalars: "strict"
	})
	if (Result.isFailure(built)) {
		return unsupported(built.failure.message)
	}

	if (Arr.some(schemaSitesOf(resolution, source), (at) => appliesDynamicKeyword(resolution, at))) {
		return unsupported("The header's schema applies a dynamic keyword.")
	}

	const { plan } = built.success
	const objectValue = plan.kind === "style" && objectValued(resolution, source)

	return PartHeaderOutcome.Typed({
		schema: { key: planSchemaKey(resolution, target, plan) },
		sensitive: sensitiveOf(resolution, source),
		serialization: serializationOf(node, plan, origin, objectValue)
	})
}
