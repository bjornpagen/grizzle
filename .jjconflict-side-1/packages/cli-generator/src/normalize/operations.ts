import type { Json } from "@bjornpagen/grizzle-text/utf8"
import {
	Array as Arr,
	Effect,
	Equal,
	HashSet,
	Option,
	Order,
	Record,
	Result,
	String as Str
} from "effect"
import type { Types } from "effect"
import { itemMember, operationsOf, pathItems } from "#check/path-items.ts"
import type { PathItem as ItemReading } from "#check/path-items.ts"
import type { AuthorConfig } from "#model/author-config.ts"
import { isMethodToken, isNonEmptyText, isPathTemplate, stripUnsafeText } from "#model/brands.ts"
import type { MethodToken, PathTemplate, SafeText } from "#model/brands.ts"
import {
	advised,
	concerns,
	isRefusal,
	makeDiagnostic,
	operationOfScope,
	plainAdvice,
	pointerOrder
} from "#model/diagnostic.ts"
import type { Advice, Diagnostic, DiagnosticOperation, DiagnosticScope } from "#model/diagnostic.ts"
import type {
	ContentSerialization,
	Docs,
	Naming,
	AliasName,
	NamingAlias,
	NamingKey,
	NonStandard,
	Operation,
	OperationName,
	Parameter,
	RequestBody,
	RowId
} from "#model/entities.ts"
import { docsAt, firstGroup, firstMethod, noBody, unnamed } from "#model/entities.ts"
import { isArray, isObject, stringMember } from "#model/json-tree.ts"
import type { JsonObject } from "#model/json-tree.ts"
import { childPointer, formatPointer } from "#model/pointer.ts"
import type { JsonPointer } from "#model/pointer.ts"
import { specSectionUrl } from "#model/spec-section.ts"
import {
	BodyOutcome,
	FormContentOutcome,
	formContentRules,
	hintDiscriminators,
	normalizeBody
} from "#normalize/bodies.ts"
import type { BodyNotReadable, BodySite } from "#normalize/bodies.ts"
import { follow, nodeOption } from "#normalize/document-set.ts"
import {
	authorChoiceCodes,
	normalizeParameter,
	operationOwner,
	ParameterOutcome,
	pathItemOwner
} from "#normalize/parameters.ts"
import type { ParameterNotReadable, ParameterSite } from "#normalize/parameters.ts"
import { normalizeResponses } from "#normalize/responses.ts"
import { normalizeSecurityPolicy } from "#normalize/security.ts"
import type { SchemeNormalization } from "#normalize/security.ts"
import { effectiveServers, ServersOutcome } from "#normalize/servers.ts"
import type { DeclaredServers, ServersContext } from "#normalize/servers.ts"
import type { Resolution } from "#resolve/index.ts"
import * as Read from "#runtime/read.ts"

/** The author config's non-standard switches, each off where the config leaves it out (design 6.1, D-OQ1). */
const switchesOf = (config: AuthorConfig): NonStandard => ({
	deepObjectBrackets: config.nonStandard?.deepObjectBrackets === true,
	deepObjectScalars: config.nonStandard?.deepObjectScalars === true
})

/**
 * The operations of the entry document and the diagnostics found assembling them. An operation
 * that an operation-scope refusal removed is absent from `operations` and named in `diagnostics`.
 */
interface OperationAssembly {
	readonly diagnostics: readonly Diagnostic[]
	readonly operations: readonly Operation[]
}

/**
 * Assembly fails only where a stage below it does: a site validation or resolution should have
 * stopped.
 */
export type OperationsError = BodyNotReadable | ParameterNotReadable

type Level = "operation" | "pathItem"

interface Rule {
	readonly anchor: string
	readonly element: string
	readonly advice: Advice
	readonly message: string
	readonly scope: "element" | "operation"
	readonly severity: "notice" | "refusal"
}

const rules = {
	"EXT-01/alias-unnamed": {
		advice: plainAdvice,
		anchor: "specification-extensions",
		element: "Naming extension",
		message: "The alias has no usable group and method name, so it names no command.",
		scope: "element",
		severity: "notice"
	},
	"EXT-01/naming-invalid": {
		anchor: "specification-extensions",
		element: "Naming extension",
		advice: advised(
			"Give a group as a dotted string or an array of names, and a method as one string."
		),
		message: "The naming extension value is not a shape this generator reads, so it is ignored.",
		scope: "element",
		severity: "notice"
	},
	"OPR-08/required-parameter-refused": {
		anchor: "operation-parameters",
		element: "Operation parameters",
		advice: advised("Make the parameter optional, or change it to one this generator implements."),
		message: "A required parameter is refused, so the operation cannot be called.",
		scope: "operation",
		severity: "refusal"
	},
	"OPR-09/required-body-refused": {
		anchor: "operation-request-body",
		element: "Operation request body",
		advice: advised("Make the body optional, or offer a media type this generator implements."),
		message: "The required request body has no media type that can be sent.",
		scope: "operation",
		severity: "refusal"
	},
	"OPR-10/body-ignored": {
		advice: plainAdvice,
		anchor: "operation-request-body",
		element: "Request body",
		message: "OpenAPI 3.0 says a request body on this method SHALL be ignored, so no body is sent.",
		scope: "element",
		severity: "notice"
	},
	"SEC-06/no-satisfiable-alternative": {
		anchor: "operation-security",
		element: "Operation security",
		advice: advised(
			"Declare an alternative this generator implements, or `{}` to allow no credential."
		),
		message: "Every declared security alternative is refused, so the operation cannot be called.",
		scope: "operation",
		severity: "refusal"
	}
} as const satisfies Record<string, Rule>

type Code = keyof typeof rules

/**
 * The document root's `servers`, none when the root is no object or has none.
 */
const rootServersOf = (value: Json): Option.Option<Json> =>
	isObject(value) ? Record.get(value, "servers") : Option.none()

/**
 * A path item as assembly reads it: its reading (check/path-items.ts, the members beside a `$ref` among them, its
 * `servers` read from it where an operation's servers are chosen), and its `parameters` with the pointer of the object
 * that holds them, none at the path item's own pointer where it declares none.
 */
interface PathItem {
	readonly item: ItemReading
	readonly parameters: Readonly<{ list: ReadonlyArray<unknown>; owner: string }>
}

/**
 * The path item of a reading, or none when it holds `additionalOperations` that is no object or `parameters` that is
 * no array.
 */
const pathItemOf = (item: ItemReading): Option.Option<PathItem> => {
	const additional = itemMember(item, "additionalOperations")
	const parameters = Option.match(itemMember(item, "parameters"), {
		onNone: (): Option.Option<PathItem["parameters"]> =>
			Option.some({ list: [], owner: item.pointer }),
		onSome: ({ owner, value }) =>
			Read.array(Read.anything)(value).pipe(
				Result.getSuccess,
				Option.map((list) => ({ list, owner: formatPointer(owner) }))
			)
	})

	return Option.exists(additional, ({ value }) => !isObject(value))
		? Option.none()
		: Option.map(parameters, (read): PathItem => ({ item, parameters: read }))
}

/**
 * The members of an Operation Object that assembly reads: whether it is deprecated, false where it says nothing, as
 * the specification defaults it; its prose; and its own `parameters` and `tags`, none where it states none. Which of
 * them it states (its rows), its `operationId`, its `requestBody` and its `servers` are read from the object itself
 * where they apply.
 */
interface OperationFields {
	readonly deprecated: boolean
	readonly docs: Docs
	readonly parameters: ReadonlyArray<unknown>
	readonly tags: ReadonlyArray<SafeText>
}

/**
 * An Operation Object's members, or none when one of them is of another type than its own.
 */
const operationFieldsOf = (node: JsonObject): Option.Option<OperationFields> =>
	Read.struct(
		node,
		{
			deprecated: Read.optionalMember(node, "deprecated", Read.boolean),
			description: Read.optionalMember(node, "description", Read.string),
			operationId: Read.optionalMember(node, "operationId", Read.string),
			parameters: Read.optionalMember(node, "parameters", Read.array(Read.anything)),
			summary: Read.optionalMember(node, "summary", Read.string),
			tags: Read.optionalMember(node, "tags", Read.array(Read.string))
		},
		Read.anything
	).pipe(
		Result.getSuccess,
		Option.map((read): OperationFields => ({
			deprecated: Option.getOrElse(read.deprecated, () => false),
			docs: docsAt(node),
			parameters: Option.getOrElse(read.parameters, (): ReadonlyArray<unknown> => []),
			tags: Option.match(read.tags, {
				onNone: () => [],
				onSome: (tags) => Arr.map(tags, stripUnsafeText)
			})
		}))
	)

/**
 * A Parameter Object's identity members, `in` and `name`.
 */
const parameterIdentity: Read.Reader<{ readonly in: string; readonly name: string }> = Read.object(
	(node) => ({
		in: Read.member(node, "in", Read.string),
		name: Read.member(node, "name", Read.string)
	}),
	Read.anything
)

const methodRows: ReadonlyMap<string, RowId> = new Map([
	["DELETE", "PTH-17"],
	["GET", "PTH-14"],
	["HEAD", "PTH-19"],
	["OPTIONS", "PTH-18"],
	["PATCH", "PTH-20"],
	["POST", "PTH-16"],
	["PUT", "PTH-15"],
	["QUERY", "PTH-22"],
	["TRACE", "PTH-21"]
])

/**
 * Methods whose request body 3.0 says consumers ignore and 3.1+ leaves undecided (OPR-10, OPR-11).
 */
const bodylessMethods: ReadonlySet<string> = new Set(["GET", "HEAD", "DELETE", "OPTIONS", "TRACE"])

/**
 * An operation as assembly reads it. `pointer` and `tokens` are where its object stands: for a member of its path item's
 * target, the end of the reference chain, which every use of a shared path item reads alike, and for one written
 * beside the path item's `$ref`, its use site; `site` is its use site under `/paths` (the path key, then its method or
 * `additionalOperations` entry), unique to it, which is its origin and where its own refusals stand.
 */
interface RawOperation {
	readonly additional: boolean
	readonly fields: OperationFields
	readonly item: PathItem
	readonly method: MethodToken
	readonly node: JsonObject
	readonly path: PathTemplate
	readonly pointer: JsonPointer
	readonly site: JsonPointer
	readonly tokens: ReadonlyArray<string>
}

const operationsOfItem = (
	resolution: Resolution,
	path: PathTemplate,
	item: PathItem
): readonly Omit<RawOperation, "site">[] =>
	Arr.flatMap(
		operationsOf(resolution, item.item),
		(operation): readonly Omit<RawOperation, "site">[] => {
			const fields = operationFieldsOf(operation.node)
			const method = Option.liftPredicate(operation.method, isMethodToken)

			return Option.isSome(fields) && Option.isSome(method)
				? [
						{
							additional: operation.additional,
							fields: fields.value,
							item,
							method: method.value,
							node: operation.node,
							path,
							pointer: formatPointer(operation.tokens),
							tokens: operation.tokens
						}
					]
				: []
		}
	)

/**
 * An operation's use site under `/paths`: the path key, then the method or its
 * `additionalOperations` entry. Unlike `pointer`, it is unique when path items share a target.
 */
const useSite = (key: string, raw: Omit<RawOperation, "site">): JsonPointer =>
	formatPointer(
		raw.additional
			? ["paths", key, "additionalOperations", raw.method]
			: ["paths", key, Str.toLowerCase(raw.method)]
	)

/**
 * The entry document's operations in canonical order (design 3.7): every operation sits in the
 * entry document, so the order is its use-site pointer token by token. Member order of `paths`,
 * a path item and `additionalOperations` is not semantic and never reaches a later stage.
 */
const rawOperations = (resolution: Resolution): readonly RawOperation[] => {
	const sited = Arr.flatMap(pathItems(resolution), (reading) => {
		const path = Option.liftPredicate(reading.key, isPathTemplate)
		const item = pathItemOf(reading)
		if (Option.isNone(path) || Option.isNone(item)) {
			return []
		}

		return Arr.map(operationsOfItem(resolution, path.value, item.value), (raw): RawOperation => ({
			...raw,
			site: useSite(reading.key, raw)
		}))
	})

	return Arr.sort(
		sited,
		Order.mapInput(pointerOrder, (raw: RawOperation) => raw.site)
	)
}

/**
 * A parameter's identity: its `in` and name (a header name lowercased), or, for an entry that
 * cannot be read, its own pointer. Compared structurally with `Equal.equals`.
 */
type ParameterKey = { readonly in: string; readonly name: string } | { readonly unreadable: string }

interface ParameterEntry {
	readonly key: ParameterKey
	readonly level: Level
	readonly pointer: string
}

/**
 * A parameter's identity, read from the document of the set its reference chain ends in.
 */
const parameterKey = (resolution: Resolution, pointer: string): ParameterKey => {
	const target = follow(resolution, { document: resolution.document, pointer })
	const identity = nodeOption(resolution, target).pipe(
		Option.flatMap((node) => Result.getSuccess(parameterIdentity(node)))
	)

	return Option.match(identity, {
		onNone: () => ({ unreadable: pointer }),
		onSome: (found) => ({
			in: found.in,
			name: found.in === "header" ? Str.toLowerCase(found.name) : found.name
		})
	})
}

/**
 * The entries of an owner's `parameters`, none when it declares none.
 */
const entriesOf = (
	resolution: Resolution,
	owner: string,
	list: ReadonlyArray<unknown>,
	level: Level
): readonly ParameterEntry[] =>
	Arr.map(list, (_entry, index) => {
		const pointer = childPointer(childPointer(owner, "parameters"), String(index))

		return { key: parameterKey(resolution, pointer), level, pointer }
	})

interface Merged {
	readonly entries: readonly ParameterEntry[]
	readonly overridden: boolean
}

/**
 * Path item entries in document order, an operation entry with the same key replacing its path
 * item entry in place, and the operation's other entries after them (design 2.2, SR:G3).
 */
const mergeEntries = (
	itemEntries: readonly ParameterEntry[],
	operationEntries: readonly ParameterEntry[]
): Merged =>
	Arr.reduce(
		operationEntries,
		{ entries: itemEntries, overridden: false },
		(merged: Merged, entry): Merged =>
			Option.match(
				Arr.findFirstIndex(merged.entries, (existing) => Equal.equals(existing.key, entry.key)),
				{
					onNone: () => ({
						entries: Arr.append(merged.entries, entry),
						overridden: merged.overridden
					}),
					onSome: (index) => ({
						entries: Arr.map(merged.entries, (each, at) => (at === index ? entry : each)),
						overridden:
							merged.overridden ||
							Option.exists(
								Arr.get(merged.entries, index),
								(existing) => existing.level === "pathItem"
							)
					})
				}
			)
	)

interface Assembled {
	readonly diagnostics: readonly Diagnostic[]
	readonly parameters: readonly Parameter[]
	readonly refusedRequired: readonly string[]
}

interface Shared {
	readonly cache: Map<string, ParameterOutcome>
	readonly checkFindings: readonly Diagnostic[]
	readonly context: ServersContext
	readonly resolution: Resolution
	readonly schemes: SchemeNormalization
}

const operationInfo = (raw: RawOperation): DiagnosticOperation => {
	const operationId = stringMember(raw.node, "operationId")

	return operationId === undefined
		? { _tag: "routed", method: raw.method, path: raw.path }
		: { _tag: "named", method: raw.method, operationId, path: raw.path }
}

/** A rule's scope at the operation a finding sits in. */
const scopeAt = (scope: Rule["scope"], operation: DiagnosticOperation): DiagnosticScope => {
	switch (scope) {
		case "element":
			return { _tag: "operationElement", operation }
		case "operation":
			return { _tag: "operation", operation }
	}
}

/**
 * A 3.2 `querystring` parameter's form content takes Encoding Objects as for bodies (design 6.1):
 * the body form rules decide them, and the parameter carries the rules, or is refused with their
 * diagnostics when they refuse the content, as a form body alternative would be dropped.
 */
const withFormRules = Effect.fnUntraced(function* withFormRules(
	shared: Shared,
	site: ParameterSite,
	outcome: ParameterOutcome
): Effect.fn.Return<ParameterOutcome, BodyNotReadable> {
	if (
		!ParameterOutcome.$is("Implemented")(outcome) ||
		outcome.parameter.location !== "querystring"
	) {
		return outcome
	}

	const { parameter } = outcome
	const { serialization } = parameter
	if (serialization.kind !== "content") {
		return outcome
	}

	const bodySite: Types.Mutable<BodySite> = { ...site }
	const decided = yield* formContentRules(shared.resolution, bodySite, serialization.mediaType)
	const diagnostics = [...outcome.diagnostics, ...decided.diagnostics]
	if (FormContentOutcome.$is("Refused")(decided)) {
		return ParameterOutcome.Refused({ diagnostics, required: parameter.required })
	}

	const filled: ContentSerialization = { ...serialization, encoding: decided.encoding }

	return ParameterOutcome.Implemented({
		diagnostics,
		parameter: { ...parameter, serialization: filled }
	})
})

/**
 * One merged entry's outcome. A path item parameter is the item's element, not one operation's, so it is read once,
 * through the shared cache by its pointer; an operation's own parameter names its operation, so it is read for each
 * operation, even where operations share their object through a path item `$ref`.
 */
const parameterOutcome = Effect.fnUntraced(function* parameterOutcome(
	shared: Shared,
	raw: RawOperation,
	entry: ParameterEntry
): Effect.fn.Return<ParameterOutcome, BodyNotReadable | ParameterNotReadable> {
	const nonStandard = switchesOf(shared.context.config)
	const { openapi } = shared.context
	const read = (site: ParameterSite) =>
		Effect.flatMap(normalizeParameter(shared.resolution, site), (normalized) =>
			withFormRules(shared, site, normalized)
		)
	if (entry.level === "operation") {
		return yield* read({
			nonStandard,
			openapi,
			owner: operationOwner(operationInfo(raw)),
			pointer: entry.pointer
		})
	}

	const cached = shared.cache.get(entry.pointer)
	if (cached !== undefined) {
		return cached
	}

	const outcome = yield* read({
		nonStandard,
		openapi,
		owner: pathItemOwner,
		pointer: entry.pointer
	})
	shared.cache.set(entry.pointer, outcome)

	return outcome
})

const assembleParameters = Effect.fnUntraced(function* assembleParameters(
	shared: Shared,
	raw: RawOperation,
	merged: Merged
): Effect.fn.Return<Assembled, BodyNotReadable | ParameterNotReadable> {
	const outcomes = yield* Effect.forEach(merged.entries, (entry) =>
		parameterOutcome(shared, raw, entry)
	)
	const read = Arr.zip(merged.entries, outcomes)

	return {
		diagnostics: Arr.flatMap(outcomes, (outcome) => outcome.diagnostics),
		parameters: Arr.flatMap(outcomes, (outcome) =>
			ParameterOutcome.$is("Implemented")(outcome) ? [outcome.parameter] : []
		),
		refusedRequired: Arr.flatMap(read, ([entry, outcome]) =>
			ParameterOutcome.$is("Refused")(outcome) && outcome.required ? [entry.pointer] : []
		)
	}
})

/**
 * An operation's body as assembled: sent, or unsent, where it declares none, 3.0 ignores it on a bodyless method or it
 * is refused, required or not.
 */
type BodyResult =
	| {
			readonly kind: "sent"
			readonly body: Exclude<RequestBody, Readonly<{ _tag: "NoBody" }>>
			readonly diagnostics: readonly Diagnostic[]
	  }
	| {
			readonly kind: "unsent"
			readonly diagnostics: readonly Diagnostic[]
			readonly refusedRequired: boolean
	  }

/**
 * A site a diagnostic relates to: its document and pointer. The author config's requirement is related to in the
 * config document, every other site in the entry.
 */
interface RelatedSite {
	readonly document: string
	readonly pointer: string
}

const diagnose = (
	shared: Shared,
	code: Code,
	site: { readonly operation: DiagnosticOperation; readonly pointer: string },
	related: readonly RelatedSite[]
): Effect.Effect<Diagnostic> => {
	const rule: Rule = rules[code]

	return makeDiagnostic({
		advice: rule.advice,
		code,
		document: shared.resolution.document,
		element: rule.element,
		message: rule.message,
		openapi: shared.context.openapi,
		pointer: site.pointer,
		related,
		scope: scopeAt(rule.scope, site.operation),
		severity: rule.severity,
		specSection: specSectionUrl(shared.resolution.line, rule.anchor)
	})
}

const assembleBody = Effect.fnUntraced(function* assembleBody(
	shared: Shared,
	raw: RawOperation
): Effect.fn.Return<BodyResult, BodyNotReadable> {
	if (!Record.has(raw.node, "requestBody")) {
		return { diagnostics: [], kind: "unsent", refusedRequired: false }
	}

	const pointer = childPointer(raw.pointer, "requestBody")
	const operation = operationInfo(raw)
	if (bodylessMethods.has(raw.method) && shared.resolution.line === "3.0") {
		const ignored = yield* diagnose(shared, "OPR-10/body-ignored", { operation, pointer }, [])

		return { diagnostics: [ignored], kind: "unsent", refusedRequired: false }
	}

	/**
	 * The author config's bracket switch reaches the body as it reaches the parameters.
	 */
	const site: Types.Mutable<BodySite> = {
		nonStandard: switchesOf(shared.context.config),
		openapi: shared.context.openapi,
		owner: operationOwner(operation),
		pointer
	}

	const outcome = yield* normalizeBody(shared.resolution, site)
	if (BodyOutcome.$is("Refused")(outcome)) {
		return { diagnostics: outcome.diagnostics, kind: "unsent", refusedRequired: outcome.required }
	}

	const hinted = hintDiscriminators(shared.resolution, outcome.body, shared.checkFindings)

	return {
		body: outcome.required
			? { _tag: "RequiredBody", body: hinted }
			: { _tag: "OptionalBody", body: hinted },
		diagnostics: outcome.diagnostics,
		kind: "sent"
	}
})

/**
 * The `servers` the levels of an operation declare, nearest first: the operation's own, its path item's and the
 * document root's, each with the reference tokens of where it stands.
 */
const declaredServers = (shared: Shared, raw: RawOperation): ReadonlyArray<DeclaredServers> =>
	Arr.getSomes([
		Option.map(Record.get(raw.node, "servers"), (value): DeclaredServers => ({
			level: "operation",
			tokens: [...raw.tokens, "servers"],
			value
		})),
		Option.map(itemMember(raw.item.item, "servers"), ({ owner, value }): DeclaredServers => ({
			level: "pathItem",
			tokens: [...owner, "servers"],
			value
		})),
		Option.map(rootServersOf(shared.resolution.value), (value): DeclaredServers => ({
			level: "root",
			tokens: ["servers"],
			value
		}))
	])

const effectiveServersOf = (shared: Shared, raw: RawOperation): ServersOutcome =>
	effectiveServers(declaredServers(shared, raw), shared.context, operationInfo(raw))

/**
 * A row an operation records only when what it stands for is there.
 */
const rowWhen = (present: boolean, row: RowId): ReadonlyArray<RowId> => (present ? [row] : [])

const rowsOf = (
	shared: Shared,
	raw: RawOperation,
	merged: Merged,
	body: BodyResult,
	declared: boolean
): ReadonlyArray<RowId> => {
	const sent = body.kind === "sent"
	const keptBody = sent && bodylessMethods.has(raw.method)
	const rows: ReadonlyArray<RowId> = [
		"OPR-01",
		"OPR-12",
		raw.additional ? "PTH-23" : (methodRows.get(raw.method) ?? "PTH-23"),
		...rowWhen(Record.has(raw.node, "operationId"), "OPR-06"),
		...rowWhen(Record.has(raw.node, "deprecated"), "OPR-14"),
		...rowWhen(Record.has(raw.node, "parameters"), "OPR-08"),
		...rowWhen(
			Arr.some(merged.entries, (entry) => entry.level === "pathItem"),
			"PTH-26"
		),
		...rowWhen(merged.overridden, "PTH-27"),
		...rowWhen(sent, "OPR-09"),
		...rowWhen(keptBody && shared.resolution.line !== "3.0", "OPR-11"),
		...rowWhen(declared, "OPR-15")
	]

	return Arr.sort(Arr.dedupe(rows), Order.String)
}

type NamingCode = "EXT-01/alias-unnamed" | "EXT-01/naming-invalid"

interface NamingNotice {
	readonly code: NamingCode
	readonly pointer: string
}

/**
 * What a holder's naming keys read as, beside the notices their unusable values raised: a name, or nothing usable.
 */
type NamingRead<A> =
	| { readonly kind: "named"; readonly notices: readonly NamingNotice[]; readonly value: A }
	| { readonly kind: "unnamed"; readonly notices: readonly NamingNotice[] }

/** The names of the reads that name something, in order. */
const namesOf = <A>(reads: ReadonlyArray<NamingRead<A>>): ReadonlyArray<A> =>
	Arr.flatMap(reads, (read) => (read.kind === "named" ? [read.value] : []))

/**
 * The keys each source names a group and a method by (design 4.4 Naming extensions), Forge's first.
 */
const namingKeys = [
	{ group: "x-forge-group-name", method: "x-forge-method-name", source: "x-forge" },
	{ group: "x-fern-sdk-group-name", method: "x-fern-sdk-method-name", source: "x-fern" }
] as const

const aliasesKey = "x-forge-aliases"

/**
 * A dotted group, split at `.`.
 */
const dottedGroup: Read.Reader<ReadonlyArray<string>> = (value) =>
	Result.map(Read.string(value), (text) => Str.split(text, "."))

/**
 * A group is a dotted string, split at `.`, or an array whose elements are kept whole; no segment
 * may be empty. Any other shape is unusable.
 */
const groupSegments: Read.Reader<Arr.NonEmptyReadonlyArray<string>> = Read.refine(
	Read.union([dottedGroup, Read.array(Read.string)]),
	(segments): segments is Arr.NonEmptyReadonlyArray<string> =>
		Arr.isReadonlyArrayNonEmpty(segments) && Arr.every(segments, (segment) => segment !== ""),
	"a group of non-empty segments"
)

const methodName: Read.Reader<string> = Read.refine(
	Read.string,
	isNonEmptyText,
	"a non-empty string"
)

const invalid = (pointer: string): NamingNotice => ({ code: "EXT-01/naming-invalid", pointer })

/** The usable naming keys of the object at `pointer`, beside the notices of the keys it holds with unusable values. */
interface KeysRead {
	readonly keys: ReadonlyArray<NamingKey>
	readonly notices: readonly NamingNotice[]
}

/**
 * The naming keys of the object at `pointer`, Forge's before Fern's; a present key with an unusable value is dropped
 * with a notice at that key.
 */
const keysOf = (holder: JsonObject, pointer: JsonPointer): KeysRead => {
	const reads = Arr.flatMap(namingKeys, ({ group, method, source }) => [
		Option.map(Record.get(holder, group), (value) =>
			Result.match(groupSegments(value), {
				onFailure: (): KeysRead => ({ keys: [], notices: [invalid(childPointer(pointer, group))] }),
				onSuccess: (segments): KeysRead => ({
					keys: [{ _tag: "Group", group: segments, pointer, source }],
					notices: []
				})
			})
		),
		Option.map(Record.get(holder, method), (value) =>
			Result.match(methodName(value), {
				onFailure: (): KeysRead => ({
					keys: [],
					notices: [invalid(childPointer(pointer, method))]
				}),
				onSuccess: (name): KeysRead => ({
					keys: [{ _tag: "Method", method: name, pointer, source }],
					notices: []
				})
			})
		)
	])
	const read = Arr.flatMap(reads, Option.toArray)

	return {
		keys: Arr.flatMap(read, (one) => one.keys),
		notices: Arr.flatMap(read, (one) => one.notices)
	}
}

/**
 * An alias names a command by its own keys only: it is usable when its keys give both a group and a method, or else
 * when it has its own `operationId`. It never takes the operation's `operationId`. An `x-forge-aliases` inside it is
 * not read.
 */
const aliasOf = (element: Json, pointer: JsonPointer, index: number): NamingRead<NamingAlias> => {
	if (!isObject(element)) {
		return { kind: "unnamed", notices: [invalid(pointer)] }
	}

	const { keys, notices: keyNotices } = keysOf(element, pointer)
	const rawId = Record.get(element, "operationId")
	const operationId = Option.flatMap(rawId, (value) => Result.getSuccess(methodName(value)))
	const notices = [
		...keyNotices,
		...(Option.isSome(rawId) && Option.isNone(operationId)
			? [invalid(childPointer(pointer, "operationId"))]
			: [])
	]
	const name = Option.match(firstMethod(keys), {
		onNone: () =>
			Option.map(operationId, (id): AliasName => ({ _tag: "OperationId", operationId: id })),
		onSome: (key) =>
			Option.isSome(firstGroup(keys)) || Option.isSome(operationId)
				? Option.some<AliasName>({ _tag: "Method", method: key.method, source: key.source })
				: Option.none()
	})

	return Option.match(name, {
		onNone: (): NamingRead<NamingAlias> => ({
			kind: "unnamed",
			notices: [...notices, { code: "EXT-01/alias-unnamed", pointer }]
		}),
		onSome: (aliasName): NamingRead<NamingAlias> => ({
			kind: "named",
			notices,
			value: { index, keys, name: aliasName }
		})
	})
}

/**
 * `x-forge-aliases` of the object whose reference tokens are `tokens` must be an array holding at least one usable
 * alias; otherwise it is treated as absent with one notice at the array.
 */
const aliasesOf = (
	holder: JsonObject,
	tokens: ReadonlyArray<string>
): NamingRead<Arr.NonEmptyReadonlyArray<NamingAlias>> =>
	Option.match(Record.get(holder, aliasesKey), {
		onNone: (): NamingRead<Arr.NonEmptyReadonlyArray<NamingAlias>> => ({
			kind: "unnamed",
			notices: []
		}),
		onSome: (value): NamingRead<Arr.NonEmptyReadonlyArray<NamingAlias>> => {
			const arrayPointer = formatPointer([...tokens, aliasesKey])
			const read = isArray(value)
				? Arr.map(value, (element, index) =>
						aliasOf(element, formatPointer([...tokens, aliasesKey, String(index)]), index)
					)
				: []
			const notices = Arr.flatMap(read, (one) => one.notices)
			const aliases = namesOf(read)

			return Arr.isReadonlyArrayNonEmpty(aliases)
				? { kind: "named", notices, value: aliases }
				: { kind: "unnamed", notices: [invalid(arrayPointer), ...notices] }
		}
	})

/**
 * The naming extensions of an Operation Object (design 4.4, D-NAME4). Only the five naming keys
 * are read; every extension stays recorded as EXT-01 by `collectInformational`.
 */
const namingOf = (raw: RawOperation): NamingRead<Naming> => {
	const own = keysOf(raw.node, raw.pointer)
	const aliases = aliasesOf(raw.node, raw.tokens)
	const notices = [...own.notices, ...aliases.notices]
	if (aliases.kind === "unnamed" && own.keys.length === 0) {
		return { kind: "unnamed", notices }
	}

	return {
		kind: "named",
		notices,
		value: { aliases: aliases.kind === "named" ? aliases.value : [], keys: own.keys }
	}
}

/**
 * One operation as assembled: kept, or omitted beside the refusals that omit it.
 */
type Assembly =
	| {
			readonly kind: "kept"
			readonly diagnostics: readonly Diagnostic[]
			readonly operation: Operation
	  }
	| { readonly kind: "omitted"; readonly diagnostics: readonly Diagnostic[] }

/**
 * An operation refused whole sends nothing, so none of its elements is sent in the bracket
 * convention or as a scalar pair: their notices go with it (design 8.5 rule 7, option A), as a
 * refused form alternative's do in the body assembly. `nonStandard` reads generated operations only.
 */
const withoutAuthorChoiceNotices = (diagnostics: readonly Diagnostic[]): readonly Diagnostic[] =>
	Arr.filter(diagnostics, (diagnostic) => !authorChoiceCodes.has(diagnostic.code))

const assembleOne = Effect.fnUntraced(function* assembleOne(
	shared: Shared,
	raw: RawOperation
): Effect.fn.Return<Assembly, OperationsError> {
	const { resolution } = shared
	const merged = mergeEntries(
		entriesOf(resolution, raw.item.parameters.owner, raw.item.parameters.list, "pathItem"),
		entriesOf(resolution, raw.pointer, raw.fields.parameters, "operation")
	)
	const parameters = yield* assembleParameters(shared, raw, merged)
	const body = yield* assembleBody(shared, raw)
	const responses = yield* normalizeResponses(
		resolution,
		childPointer(raw.pointer, "responses"),
		operationInfo(raw)
	)
	const policy = yield* normalizeSecurityPolicy(resolution, shared.schemes, {
		kind: "operation",
		tokens: raw.tokens
	})
	const servers = effectiveServersOf(shared, raw)
	const site = { operation: operationInfo(raw), pointer: raw.site }
	const naming = namingOf(raw)
	const namingNotices = yield* Effect.forEach(naming.notices, (found) =>
		diagnose(shared, found.code, { operation: site.operation, pointer: found.pointer }, [])
	)
	const raises = [
		...(parameters.refusedRequired.length === 0
			? []
			: [
					yield* diagnose(
						shared,
						"OPR-08/required-parameter-refused",
						site,
						Arr.map(parameters.refusedRequired, (pointer) => ({
							document: resolution.document,
							pointer
						}))
					)
				]),
		...(body.kind === "unsent" && body.refusedRequired
			? [
					yield* diagnose(shared, "OPR-09/required-body-refused", site, [
						{ document: resolution.document, pointer: childPointer(raw.pointer, "requestBody") }
					])
				]
			: []),
		...(policy.listed > 0 && policy.policy.alternatives.length === 0
			? [yield* diagnose(shared, "SEC-06/no-satisfiable-alternative", site, [policy.policy.origin])]
			: [])
	]
	const diagnostics = [
		...parameters.diagnostics,
		...body.diagnostics,
		...responses.diagnostics,
		...policy.diagnostics,
		...servers.diagnostics,
		...namingNotices,
		...raises
	]
	if (
		raises.length > 0 ||
		ServersOutcome.$is("Refused")(servers) ||
		Arr.some(responses.diagnostics, (diagnostic) => diagnostic.scope._tag === "operation")
	) {
		return { diagnostics: withoutAuthorChoiceNotices(diagnostics), kind: "omitted" }
	}

	const operationId = Option.filter(
		Option.fromUndefinedOr(stringMember(raw.node, "operationId")),
		isNonEmptyText
	)
	const operation: Operation = {
		body: body.kind === "sent" ? body.body : noBody,
		deprecated: raw.fields.deprecated,
		docs: raw.fields.docs,
		key: { method: raw.method, path: raw.path },
		name: Option.match(operationId, {
			onNone: (): OperationName => ({ _tag: "Route" }),
			onSome: (id): OperationName => ({ _tag: "OperationId", operationId: id })
		}),
		naming: naming.kind === "named" ? naming.value : unnamed,
		origin: { document: resolution.document, pointer: raw.site },
		parameters: parameters.parameters,
		responses: responses.responses,
		rows: rowsOf(shared, raw, merged, body, policy.policy.declared),
		security: policy.policy,
		servers: servers.servers,
		tags: raw.fields.tags
	}

	return { diagnostics, kind: "kept", operation }
})

/**
 * A diagnostic's identity for `distinctDiagnostics`: a fresh array, hashed and compared element by
 * element.
 */
const identityKey = (diagnostic: Diagnostic) => [
	diagnostic.code,
	diagnostic.document,
	diagnostic.pointer,
	Option.match(operationOfScope(diagnostic.scope), {
		onNone: () => [],
		onSome: ({ method, path }) => [method, path]
	}),
	Arr.map(diagnostic.related, (site) => [site.document, site.pointer])
]

/**
 * Drops repeated diagnostics (same code, document, pointer, operation and related sites), keeping
 * the first of each in order. Root servers, root security and path item parameters are read once
 * per operation that inherits them, and report once. Each identity is looked up in a hash set of
 * those already kept, so a document with thousands of diagnostics costs one pass, not a comparison
 * of every pair.
 */
export const distinctDiagnostics = (diagnostics: readonly Diagnostic[]): readonly Diagnostic[] => {
	const kept: Diagnostic[] = []
	let seen = HashSet.empty<ReturnType<typeof identityKey>>()
	for (const diagnostic of diagnostics) {
		const identity = identityKey(diagnostic)
		if (!HashSet.has(seen, identity)) {
			seen = HashSet.add(seen, identity)
			kept.push(diagnostic)
		}
	}

	return kept
}

/**
 * Assembles the operations of the entry document in canonical order (design 2.2, 2.4, 3.7, 6.3).
 * Each keeps its method token and path template, the path item's parameters merged with its own
 * (override by name and `in`, a header name case-insensitively), and the effective servers and
 * security. A body on GET, HEAD, DELETE, OPTIONS or TRACE follows the line: 3.0 ignores it with a
 * notice (OPR-10), 3.1 and later send it on every method, since undici sends a body on any method (OPR-11,
 * packages/cli-generator/docs/project.md). An operation is removed with an operation-scope refusal when a required parameter
 * or a required body is refused, or when every listed security alternative is refused (`[]` and a
 * remaining `{}` alternative are not), and an operation the spec-text check stage refused at operation scope is left
 * out. A site the earlier stages should have stopped fails as in the stage that reads it. `checkFindings` are the
 * spec-text check findings of the run: they remove the operations they refuse, and a body discriminator they refuse
 * gets no hint.
 */
export const assembleOperations = Effect.fnUntraced(function* assembleOperations(
	resolution: Resolution,
	schemes: SchemeNormalization,
	context: ServersContext,
	checkFindings: readonly Diagnostic[]
): Effect.fn.Return<OperationAssembly, OperationsError> {
	const shared: Shared = {
		cache: new Map(),
		checkFindings,
		context,
		resolution,
		schemes
	}
	const assembled = yield* Effect.forEach(rawOperations(resolution), (raw) =>
		assembleOne(shared, raw)
	)
	const named = Arr.filter(
		checkFindings,
		(diagnostic) => isRefusal(diagnostic) && diagnostic.scope._tag === "operation"
	)
	const refusedByCheck = (operation: Operation): boolean =>
		Arr.some(named, (diagnostic) => concerns(diagnostic.scope, operation.key))

	return {
		diagnostics: distinctDiagnostics(Arr.flatMap(assembled, (one) => one.diagnostics)),
		operations: Arr.filter(
			Arr.flatMap(assembled, (one) => (one.kind === "kept" ? [one.operation] : [])),
			(operation) => !refusedByCheck(operation)
		)
	}
})
