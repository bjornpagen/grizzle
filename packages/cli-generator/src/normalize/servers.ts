import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { regex } from "arkregex"
import { Array as Arr, Data, Option, Order, Predicate, Record, Result, String as Str } from "effect"
import { Url } from "effect/http"
import type { AuthorConfig } from "#model/author-config.ts"
import { type DocumentUri, isDocumentUri, isSafeText, isServerTemplate } from "#model/brands.ts"
import type { SafeText } from "#model/brands.ts"
import { advised, documentScope, plainAdvice } from "#model/diagnostic.ts"
import type { Advice, Diagnostic, DiagnosticOperation } from "#model/diagnostic.ts"
import type { RowId, Server, ServerLabel, ServerVariable } from "#model/entities.ts"
import { isArray, isObject } from "#model/json-tree.ts"
import { formatPointer } from "#model/pointer.ts"
import type { JsonPointer } from "#model/pointer.ts"
import { type SpecLine, specSectionUrl } from "#model/spec-section.ts"

/**
 * The `servers` value a level declares, the level, and where the value sits, as its pointer's reference tokens, which
 * each server's origin extends.
 */
export interface DeclaredServers {
	readonly level: ServerLevel
	readonly tokens: readonly string[]
	readonly value: Json
}

/**
 * What servers normalization needs besides the spec value: the author config and the document it
 * was read from, the spec document and its full `openapi` string.
 */
export interface ServersContext {
	readonly config: AuthorConfig
	readonly configDocument: DocumentUri
	readonly document: DocumentUri
	/** The line the document is read as, whose patch release its servers' citations name (spec-section.ts). */
	readonly line: SpecLine
	readonly openapi: string
}

/**
 * Normalized servers and the diagnostics raised while producing them.
 */
interface ServersResult {
	readonly diagnostics: readonly Diagnostic[]
	readonly servers: readonly Server[]
}

/**
 * The servers an operation uses: its effective level's servers, beside the diagnostics their acceptance raised; or that
 * level refused, a value that is no list of Server Objects, an empty override, or a server with an illegal template or
 * an undeclared variable (SRV-01, SRV-16, SRV-19, SRV-11), each an operation-scope refusal naming the operation, so the
 * operation is omitted (design 2.4) and no operation is left with no server to call.
 */
export type ServersOutcome = Data.TaggedEnum<{
	Refused: { readonly diagnostics: readonly Diagnostic[] }
	Usable: ServersResult
}>

export const ServersOutcome = Data.taggedEnum<ServersOutcome>()

/**
 * The bound origin set, sorted and without duplicates, and the diagnostics raised producing it.
 */
interface BoundOrigins {
	readonly diagnostics: readonly Diagnostic[]
	readonly origins: readonly DocumentUri[]
}

type ServerLevel = Server["level"]

/**
 * A Server Variable Object as servers normalization reads it: free, taking any value, or enumerated, taking one of its
 * `enum`; either way with its default.
 */
type Variable =
	| { readonly default: string; readonly kind: "free" }
	| { readonly default: string; readonly kind: "enumerated"; readonly values: readonly string[] }

/**
 * Whether a Server Object states a `name` (3.2), which the author config may accept it by and a help line labels it
 * with.
 */
type ServerNaming = { readonly kind: "unnamed" } | { readonly kind: "named"; readonly name: string }

/**
 * A Server Object as servers normalization reads it: its url, its naming, and its variables by name, none when it
 * declares none.
 */
type RawServer = Readonly<{
	naming: ServerNaming
	url: string
	variables: Readonly<Record<string, Variable>>
}>

/** The strings of a JSON array, none when it is no array of strings. */
const stringsOf = (value: Json): Option.Option<readonly string[]> =>
	isArray(value) && Arr.every(value, Predicate.isString) ? Option.some(value) : Option.none()

/** A Server Variable Object: a string `default`, and an `enum` of strings when it has one; none when it is not. */
const variableOf = (value: Json): Option.Option<Variable> => {
	if (!isObject(value)) {
		return Option.none()
	}

	const members = Record.get(value, "enum")

	return Record.get(value, "default").pipe(
		Option.filter(Predicate.isString),
		Option.flatMap((fallback) =>
			Option.isNone(members)
				? Option.some<Variable>({ default: fallback, kind: "free" })
				: Option.map(stringsOf(members.value), (values): Variable => ({
						default: fallback,
						kind: "enumerated",
						values
					}))
		)
	)
}

/**
 * A Server Object: a string `url`, a string `name` when it has one, and `variables`, when it has them, an object of
 * Server Variable Objects; none when any of these is not what it reads.
 */
const rawServerOf = (entry: Json): Option.Option<RawServer> => {
	if (!isObject(entry)) {
		return Option.none()
	}

	const name = Record.get(entry, "name")
	const declared = Record.get(entry, "variables")
	const variables = Option.isNone(declared)
		? Option.some({})
		: Option.flatMap(Option.liftPredicate(declared.value, isObject), (object) =>
				Option.all(Record.map(object, variableOf))
			)

	return Record.get(entry, "url").pipe(
		Option.filter(Predicate.isString),
		Option.flatMap((url) =>
			Option.isSome(name) && !Predicate.isString(name.value)
				? Option.none()
				: Option.map(variables, (read): RawServer => ({
						naming: name.pipe(
							Option.filter(Predicate.isString),
							Option.match({
								onNone: (): ServerNaming => ({ kind: "unnamed" }),
								onSome: (text): ServerNaming => ({ kind: "named", name: text })
							})
						),
						url,
						variables: read
					}))
		)
	)
}

interface Refusal {
	readonly code: string
	readonly element: string
	readonly advice: Advice
	readonly message: string
	readonly row: RowId
}

/**
 * A refusal of servers normalization under its inventory row: its code is the row, a slash and the reason, so a code
 * always names its row.
 */
const refusal = (row: RowId, reason: string, fields: Omit<Refusal, "code" | "row">): Refusal => ({
	code: `${row}/${reason}`,
	row,
	...fields
})

/**
 * The refusals of a Server Object or a servers list that refuse the level holding it, by reason (SRV-01, SRV-11,
 * SRV-16, SRV-19): each refuses every operation that uses the level, so each is reported once per such operation, at
 * operation scope naming it (effectiveServers), and a level no operation uses refuses nothing.
 */
const levelRefusals = {
	invalidServer: refusal("SRV-01", "invalid-server", {
		element: "Server",
		advice: advised("Write servers as a list of objects with a url string."),
		message: "A servers value is not a list of Server Objects."
	}),
	undeclaredVariable: refusal("SRV-11", "undeclared-variable", {
		element: "Server",
		advice: advised("Declare the variable under variables, or remove it from the url."),
		message: "A server URL uses a variable that the server does not declare."
	}),
	emptyOverride: refusal("SRV-16", "empty-override", {
		element: "Servers",
		advice: advised("Remove the empty servers list, or list the servers this level uses."),
		message: "An empty servers list at the path item or operation has no defined meaning."
	}),
	invalidTemplate: refusal("SRV-19", "invalid-template", {
		advice: plainAdvice,
		element: "Server",
		message: "A server url is not a valid server URL template."
	})
} as const

/** The refusals of an accepted server or origin of the author config, by reason: each refuses the document. */
const refusals = {
	insecureScheme: refusal("SRV-02", "insecure-scheme", {
		element: "Accepted server",
		advice: advised("Use https, or set allowInsecure in the author config for a local fixture."),
		message: "An accepted default must use https."
	}),
	notAnOrigin: refusal("SRV-02", "not-an-origin", {
		element: "Accepted origin",
		advice: advised("List the scheme and authority only, such as https://api.example.com."),
		message: "An accepted origin has a path."
	}),
	unparseable: refusal("SRV-02", "unparseable", {
		advice: plainAdvice,
		element: "Accepted server",
		message: "An accepted default does not parse as an absolute URL."
	}),
	unsupportedForm: refusal("SRV-02", "unsupported-form", {
		element: "Accepted server",
		advice: advised("Write a relative server URL with a leading slash."),
		message: "A relative server URL must start with a slash."
	}),
	unsupportedScheme: refusal("SRV-02", "unsupported-scheme", {
		advice: plainAdvice,
		element: "Accepted server",
		message: "An accepted default must use https, or http with allowInsecure."
	}),
	userinfo: refusal("SRV-02", "userinfo", {
		element: "Accepted server",
		advice: advised("Remove the user and password from the server URL."),
		message: "An accepted default must not carry userinfo."
	}),
	valueLeavesAuthority: refusal("SRV-02", "value-leaves-authority", {
		element: "Accepted server",
		advice: advised("Keep path variable values to path text that stays under the server's origin."),
		message: "A path variable value moves an accepted server to another origin."
	}),
	variableNeedsEnum: refusal("SRV-05", "variable-needs-enum", {
		element: "Accepted server",
		advice: advised("Give the variable an enum, or list the server's origins in acceptedOrigins."),
		message: "A scheme or authority variable of an accepted server needs an enum."
	}),
	relativeNeedsRetrievalUri: refusal("SRV-17", "relative-needs-retrieval-uri", {
		element: "Accepted server",
		advice: advised("Set retrievalUri in the author config, or accept an absolute server."),
		message: "A relative server URL needs retrievalUri to become a default."
	}),
	queryOrFragment: refusal("SRV-18", "query-or-fragment", {
		element: "Accepted server",
		advice: advised("Remove the query or fragment."),
		message: "A server URL must not contain a query or a fragment."
	})
} as const

interface Site {
	readonly document: DocumentUri
	readonly pointer: JsonPointer
}

/** A refusal of the author config's servers or origins, which refuses the document. */
const diagnose = (context: ServersContext, found: Refusal, site: Site): Diagnostic => ({
	advice: found.advice,
	code: found.code,
	document: site.document,
	element: found.element,
	message: found.message,
	openapi: context.openapi,
	pointer: site.pointer,
	related: [],
	row: found.row,
	scope: documentScope,
	severity: "refusal",
	specSection: specSectionUrl(context.line, "server-url")
})

/**
 * A level refusal at its site in the spec: what refuses a servers level, before the operation it refuses is known.
 */
interface LevelRefused {
	readonly reason: keyof typeof levelRefusals
	readonly site: Site
}

/** A level refusal as the refusal of one operation that uses the level: operation scope, naming it. */
const operationRefusal = (
	context: ServersContext,
	refused: LevelRefused,
	operation: DiagnosticOperation
): Diagnostic => ({
	...diagnose(context, levelRefusals[refused.reason], refused.site),
	scope: { _tag: "operation", operation }
})

const specSite = (context: ServersContext, pointer: JsonPointer): Site => ({
	document: context.document,
	pointer
})

const configSite = (context: ServersContext, pointer: JsonPointer): Site => ({
	document: context.configDocument,
	pointer
})

/**
 * A server variable in a template: a brace pair around a name. Splitting a template at it yields
 * the text before the first variable, then each variable's name followed by the text after it, so
 * the names sit at the odd indices.
 */
const variableSplit = regex("\\{([^{}/?#\\s]+)\\}", "u")

const queryOrFragment = regex("[?#]", "u")

const authoritySpan = regex("^(?:[^/?#]*:)?//[^/?#]*", "u")

const schemePrefix = regex("^[^/?#]+://", "u")

const segmentsOf = (template: string): Arr.NonEmptyReadonlyArray<string> =>
	Str.split(template, variableSplit)

const isName = (_segment: string, index: number): boolean => index % 2 === 1

const variableNames = (text: string): readonly string[] =>
	Arr.dedupe(Arr.filter(segmentsOf(text), isName))

/**
 * The template with each variable replaced by the value `valueOf` gives its name.
 */
const fill = (template: string, valueOf: (name: string) => string): string =>
	Arr.join(
		Arr.map(segmentsOf(template), (segment, index) =>
			isName(segment, index) ? valueOf(segment) : segment
		),
		""
	)

/**
 * The prefix of a template that decides its origin: scheme and authority, or none for a relative
 * path.
 */
const originSpan = (template: string): Option.Option<string> =>
	Option.map(Str.match(authoritySpan)(template), (found) => found[0])

/** What a server URL is read against: the author config's retrievalUri, or nothing, the URL standing alone. */
type Base = Readonly<{ _tag: "Retrieval"; uri: string }> | Readonly<{ _tag: "Alone" }>

const alone: Base = { _tag: "Alone" }

/** The base of the author config's retrievalUri, where it gives one. */
const baseOf = (context: ServersContext): Base =>
	context.config.retrievalUri === undefined
		? alone
		: { _tag: "Retrieval", uri: context.config.retrievalUri }

/** A URL text parsed against its base. */
const urlAt = (text: string, base: Base) =>
	base._tag === "Retrieval" ? Url.fromString(text, base.uri) : Url.fromString(text)

/**
 * Judges one concrete origin text against the baked-default rules and returns its origin as the
 * URL parser reads it.
 */
const judge = (
	text: string,
	base: Base,
	allowInsecure: boolean
): Result.Result<DocumentUri, Refusal> => {
	if (queryOrFragment.test(text)) {
		return Result.fail(refusals.queryOrFragment)
	}

	const url = urlAt(text, base)

	if (Result.isFailure(url)) {
		return Result.fail(refusals.unparseable)
	}

	const parsed = url.success

	if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
		return Result.fail(refusals.unsupportedScheme)
	}

	if (parsed.protocol === "http:" && !allowInsecure) {
		return Result.fail(refusals.insecureScheme)
	}

	if (parsed.username !== "" || parsed.password !== "") {
		return Result.fail(refusals.userinfo)
	}

	return isDocumentUri(parsed.origin)
		? Result.succeed(parsed.origin)
		: Result.fail(refusals.unparseable)
}

const sortOrigins = (origins: readonly DocumentUri[]): readonly DocumentUri[] =>
	Arr.sort(Arr.dedupe(origins), Order.String)

/** Whether the server declares the variable `name` with an enum. */
const hasEnum = (variables: Readonly<Record<string, Variable>>, name: string): boolean =>
	Option.exists(Record.get(variables, name), (variable) => variable.kind === "enumerated")

/** The values a variable takes: its enum's and its default, or its default alone for a free one. */
const domainOf = (variable: Variable): readonly string[] => {
	switch (variable.kind) {
		case "free":
			return [variable.default]
		case "enumerated":
			return Arr.dedupe([...variable.values, variable.default])
	}
}

/**
 * The origins an accepted server expands to, or the rule that refuses it.
 */
type Expansion = Result.Result<readonly DocumentUri[], Refusal>

const assignments = (
	names: readonly string[],
	variables: Readonly<Record<string, Variable>>
): readonly ReadonlyMap<string, string>[] =>
	Arr.reduce(names, [new Map()], (acc: readonly ReadonlyMap<string, string>[], name) => {
		const values = domainOf(variables[name] ?? { default: "", kind: "free" })

		return Arr.flatMap(acc, (assignment) =>
			Arr.map(values, (value) => new Map<string, string>([...assignment, [name, value]]))
		)
	})

/**
 * Judges the values of the variables outside the origin span, one value at a time with the other
 * variables at their defaults: a value must not carry a query or fragment, and the full URL must
 * stay on one of the origins already accepted. Returns the refusal, if any.
 */
const judgePathValues = (
	raw: RawServer,
	spanNames: readonly string[],
	origins: readonly DocumentUri[],
	base: Base
): Option.Option<Refusal> => {
	const { variables } = raw
	const defaults = (name: string) => variables[name]?.default ?? ""

	for (const name of Arr.difference(variableNames(raw.url), spanNames)) {
		for (const value of domainOf(variables[name] ?? { default: "", kind: "free" })) {
			if (queryOrFragment.test(value)) {
				return Option.some(refusals.queryOrFragment)
			}

			const url = urlAt(
				fill(raw.url, (each) => (each === name ? value : defaults(each))),
				base
			)

			if (Result.isFailure(url)) {
				return Option.some(refusals.unparseable)
			}

			if (!Arr.contains(origins, url.success.origin)) {
				return Option.some(refusals.valueLeavesAuthority)
			}
		}
	}

	return Option.none()
}

const expandOrigins = (
	raw: RawServer,
	context: ServersContext,
	allowInsecure: boolean
): Expansion => {
	const span = originSpan(raw.url)
	const { retrievalUri } = context.config
	const { variables } = raw
	const names = Option.match(span, { onNone: () => [], onSome: variableNames })

	if (Option.isNone(span) && !Str.startsWith("/")(raw.url)) {
		return Result.fail(refusals.unsupportedForm)
	}

	if (!Option.exists(span, (text) => schemePrefix.test(text)) && retrievalUri === undefined) {
		return Result.fail(refusals.relativeNeedsRetrievalUri)
	}

	if (Arr.some(names, (name) => !hasEnum(variables, name))) {
		return Result.fail(refusals.variableNeedsEnum)
	}

	const verdicts = Arr.map(assignments(names, variables), (assignment) =>
		Option.match(span, {
			onNone: () => judge(retrievalUri ?? "", alone, allowInsecure),
			onSome: (text) =>
				judge(
					fill(text, (name) => assignment.get(name) ?? ""),
					baseOf(context),
					allowInsecure
				)
		})
	)
	const failure = Arr.findFirst(verdicts, Result.isFailure)

	if (Option.isSome(failure)) {
		return Result.fail(failure.value.failure)
	}

	const origins = sortOrigins(Arr.getSuccesses(verdicts))

	return Option.match(judgePathValues(raw, names, origins, baseOf(context)), {
		onNone: () => Result.succeed(origins),
		onSome: Result.fail
	})
}

const acceptedIndex = (
	raw: RawServer,
	line32: boolean,
	config: AuthorConfig
): Option.Option<number> =>
	Arr.findFirstIndex(
		config.servers?.accepted ?? [],
		(entry) =>
			entry === raw.url || (line32 && raw.naming.kind === "named" && raw.naming.name === entry)
	)

const rowsOf = (raw: RawServer, level: ServerLevel, implicit: boolean): readonly RowId[] => {
	const rows: readonly RowId[] = [
		"SRV-01",
		"SRV-02",
		...(Record.isEmptyRecord(raw.variables) ? [] : (["SRV-05", "SRV-11"] as const)),
		...(implicit ? (["SRV-10"] as const) : []),
		...(level === "root" ? [] : (["SRV-15"] as const))
	]

	return Arr.sort(rows, Order.String)
}

/**
 * One Server Object: built, with the diagnostics its acceptance raised; or refused (SRV-01, SRV-11, SRV-19), which
 * refuses its level.
 */
type Built =
	| { readonly _tag: "Built"; readonly diagnostics: readonly Diagnostic[]; readonly server: Server }
	| { readonly _tag: "Refused"; readonly refused: LevelRefused }

/**
 * A level as normalized: its servers and their diagnostics, or the refusals that refuse it and the diagnostics its
 * other servers raised.
 */
type LevelOutcome =
	| { readonly _tag: "Usable"; readonly result: ServersResult }
	| { readonly _tag: "Refused"; readonly built: readonly Built[] }

const refusedLevel = (refused: LevelRefused): LevelOutcome => ({
	_tag: "Refused",
	built: [{ _tag: "Refused", refused }]
})

/** A level's diagnostics in the order of its servers, each refusal as `refused` gives it. */
const diagnosticsOf = (
	built: readonly Built[],
	refused: (level: LevelRefused) => readonly Diagnostic[]
): readonly Diagnostic[] =>
	Arr.flatMap(built, (each) => (each._tag === "Built" ? each.diagnostics : refused(each.refused)))

/**
 * Where an accepted server's entry sits in the author config, and its expansion there.
 */
interface Acceptance {
	readonly expansion: Expansion
	readonly index: number
}

const nameOf = (raw: RawServer, line32: boolean): Option.Option<SafeText> =>
	line32 && raw.naming.kind === "named" && isSafeText(raw.naming.name)
		? Option.some(raw.naming.name)
		: Option.none()

const build = (
	raw: RawServer,
	level: ServerLevel,
	pointer: JsonPointer,
	implicit: boolean,
	context: ServersContext
): Built => {
	const site = specSite(context, pointer)
	const { url } = raw

	if (!isServerTemplate(url)) {
		return { _tag: "Refused", refused: { reason: "invalidTemplate", site } }
	}

	const { variables } = raw

	if (Arr.some(variableNames(url), (name) => !Record.has(variables, name))) {
		return { _tag: "Refused", refused: { reason: "undeclaredVariable", site } }
	}

	const line32 = context.line === "3.2"
	const acceptance = Option.map(
		acceptedIndex(raw, line32, context.config),
		(index): Acceptance => ({
			expansion: queryOrFragment.test(url)
				? Result.fail(refusals.queryOrFragment)
				: expandOrigins(raw, context, context.config.allowInsecure === true),
			index
		})
	)
	const name = nameOf(raw, line32)
	const server: Server = {
		accepted: Option.exists(acceptance, ({ expansion }) => Result.isSuccess(expansion)),
		level,
		label: Option.match(name, {
			onNone: (): ServerLabel => ({ _tag: "Template" }),
			onSome: (named): ServerLabel => ({ _tag: "Named", name: named })
		}),
		origin: { document: context.document, pointer },
		origins: Option.match(acceptance, {
			onNone: () => [],
			onSome: ({ expansion }) => Result.getOrElse(expansion, () => [])
		}),
		rows: rowsOf(raw, level, implicit),
		template: url,
		variables: Arr.sort(
			Arr.map(Record.toEntries(variables), ([variable, declared]): ServerVariable => {
				switch (declared.kind) {
					case "free":
						return { _tag: "Open", default: declared.default, name: variable }
					case "enumerated":
						return {
							_tag: "Enumerated",
							default: declared.default,
							name: variable,
							values: declared.values
						}
				}
			}),
			Order.mapInput(Order.String, (variable: { readonly name: string }) => variable.name)
		)
	}

	return {
		_tag: "Built",
		diagnostics: Option.match(acceptance, {
			onNone: () => [],
			onSome: ({ expansion, index }) =>
				Result.match(expansion, {
					onFailure: (code) => [
						diagnose(
							context,
							code,
							configSite(context, formatPointer(["servers", "accepted", String(index)]))
						)
					],
					onSuccess: () => []
				})
		}),
		server
	}
}

/** The outcome of a level of built servers: usable when none is refused. */
const levelOf = (built: readonly Built[]): LevelOutcome =>
	Arr.some(built, (each) => each._tag === "Refused")
		? { _tag: "Refused", built }
		: {
				_tag: "Usable",
				result: {
					diagnostics: diagnosticsOf(built, () => []),
					servers: Arr.flatMap(built, (each) => (each._tag === "Built" ? [each.server] : []))
				}
			}

const implicitLevel = (
	pointer: JsonPointer,
	level: ServerLevel,
	context: ServersContext
): LevelOutcome =>
	levelOf([
		build({ naming: { kind: "unnamed" }, url: "/", variables: {} }, level, pointer, true, context)
	])

const declaredLevel = (
	value: Json,
	tokens: readonly string[],
	level: ServerLevel,
	context: ServersContext
): LevelOutcome => {
	const pointer = formatPointer(tokens)

	if (!isArray(value)) {
		return refusedLevel({ reason: "invalidServer", site: specSite(context, pointer) })
	}

	if (!Arr.isReadonlyArrayNonEmpty(value)) {
		return level === "root"
			? implicitLevel(pointer, level, context)
			: refusedLevel({ reason: "emptyOverride", site: specSite(context, pointer) })
	}

	return levelOf(
		Arr.map(value, (entry, index): Built => {
			const itemPointer = formatPointer([...tokens, String(index)])

			return Option.match(rawServerOf(entry), {
				onNone: (): Built => ({
					_tag: "Refused",
					refused: { reason: "invalidServer", site: specSite(context, itemPointer) }
				}),
				onSome: (raw) => build(raw, level, itemPointer, false, context)
			})
		})
	)
}

/**
 * Chooses the servers an operation uses (operation, then path item, then root) and normalizes that
 * level. An empty override at the operation or path item is refused; an absent or empty root means
 * the single server `/`. A spec server is accepted only when the author config lists it. A refused
 * level refuses the operation: each of its refusals names `operation`, beside the diagnostics its
 * other servers raised.
 */
export const effectiveServers = (
	declared: ReadonlyArray<DeclaredServers>,
	context: ServersContext,
	operation: DiagnosticOperation
): ServersOutcome => {
	const outcome = Option.match(Arr.head(declared), {
		onNone: () => implicitLevel(formatPointer(["servers"]), "root", context),
		onSome: (nearest) => declaredLevel(nearest.value, nearest.tokens, nearest.level, context)
	})

	return outcome._tag === "Usable"
		? ServersOutcome.Usable(outcome.result)
		: ServersOutcome.Refused({
				diagnostics: diagnosticsOf(outcome.built, (refused) => [
					operationRefusal(context, refused, operation)
				])
			})
}

/**
 * The root's servers, the document's own (design 6.4): the servers table of every operation that inherits them, and
 * the origins they bind. A refused root has none: its refusals are each inheriting operation's, which
 * `effectiveServers` reports with it, so the root reports only the diagnostics its other servers raised.
 */
export const rootServers = (root: Json, context: ServersContext): ServersResult => {
	const outcome = Option.match(isObject(root) ? Record.get(root, "servers") : Option.none(), {
		onNone: () => implicitLevel(formatPointer(["servers"]), "root", context),
		onSome: (value) => declaredLevel(value, ["servers"], "root", context)
	})

	return outcome._tag === "Usable"
		? outcome.result
		: { diagnostics: diagnosticsOf(outcome.built, () => []), servers: [] }
}

/**
 * One `acceptedOrigins` entry: its origin, or the diagnostic that refuses it.
 */
const acceptedOrigin = (
	entry: string,
	index: number,
	context: ServersContext
): Result.Result<DocumentUri, Diagnostic> => {
	const site = configSite(context, formatPointer(["acceptedOrigins", String(index)]))
	const verdict = judge(entry, alone, context.config.allowInsecure === true)

	if (Result.isFailure(verdict)) {
		return Result.fail(diagnose(context, verdict.failure, site))
	}

	const parsed = new URL(entry)

	return parsed.pathname === "/" && parsed.search === "" && parsed.hash === ""
		? Result.succeed(verdict.success)
		: Result.fail(diagnose(context, refusals.notAnOrigin, site))
}

/**
 * The bound origin set (design 6.4, 9 I3): the origins of the accepted servers' expansions plus the
 * author's `acceptedOrigins`, each checked against the baked-default rules.
 */
export const boundOrigins = (servers: readonly Server[], context: ServersContext): BoundOrigins => {
	const listed = Arr.map(context.config.acceptedOrigins ?? [], (entry, index) =>
		acceptedOrigin(entry, index, context)
	)

	return {
		diagnostics: Arr.getFailures(listed),
		origins: sortOrigins([
			...Arr.flatMap(servers, (server) => (server.accepted ? server.origins : [])),
			...Arr.getSuccesses(listed)
		])
	}
}
