import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { regex } from "arkregex"
import {
	Array as Arr,
	Brand,
	Data,
	Effect,
	Option,
	Predicate,
	Record,
	Result,
	String as Str
} from "effect"
import { Url } from "effect/http"
import { isDocumentUri } from "#model/brands.ts"
import type { DocumentUri } from "#model/brands.ts"
import { documentScope, makeDiagnostic, plainAdvice, sortDiagnostics } from "#model/diagnostic.ts"
import type { Diagnostic } from "#model/diagnostic.ts"
import { strict } from "#model/entities.ts"
import type { NonStandard } from "#model/entities.ts"
import { isJson } from "#model/json-tree.ts"
import { formatPointer, isJsonPointer, nonEmptyPointerPattern } from "#model/pointer.ts"
import {
	all,
	anything,
	array,
	boolean,
	check,
	member,
	members,
	optionalMember,
	record,
	refine,
	string,
	struct
} from "#runtime/read.ts"
import type { Members, Reader, ReadIssue, ReadIssues, Refusal } from "#runtime/read.ts"

const binNamePattern = regex("^[a-z][a-z0-9-]*$", "u")

/**
 * The command a generated package installs: a lowercase letter, then lowercase letters, digits and
 * hyphens.
 */
type BinName = string & Brand.Brand<"BinName">

const isBinName = (value: unknown): value is BinName =>
	Predicate.isString(value) && binNamePattern.test(value)

const environmentNamePattern = regex("^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*$", "u")

const flagNamePattern = regex(
	"^[a-z][a-z0-9]*(?:-[a-z0-9]+)*(?:\\.[a-z][a-z0-9]*(?:-[a-z0-9]+)*)*$",
	"u"
)

/**
 * A flag name as the kebab fold writes one: dot-separated kebab segments, each led by a letter.
 */
type FlagName = string & Brand.Brand<"FlagName">

const isFlagName = (value: unknown): value is FlagName =>
	Predicate.isString(value) && flagNamePattern.test(value)

const rowId = "CFG-1"

/**
 * A semver 2.0.0 version core number: no leading zero.
 */
const semverNumber = "(?:0|[1-9]\\d*)"

/**
 * A semver 2.0.0 pre-release identifier: a number with no leading zero, or alphanumerics and
 * hyphens with at least one non-digit.
 */
const semverPreRelease = "(?:0|[1-9]\\d*|\\d*[a-zA-Z-][0-9a-zA-Z-]*)"

/**
 * A semver 2.0.0 build identifier: alphanumerics and hyphens.
 */
const semverBuild = "[0-9a-zA-Z-]+"

/**
 * semver 2.0.0 (semver.org), whose grammar is visible ASCII with no whitespace, so the version is
 * safe as a header value and an emitted literal. arkregex cannot infer a pattern this deep (its
 * type-level parse is circular to TypeScript), so it is typed as matching any string.
 */
const semverPattern = regex.as(
	`^${semverNumber}\\.${semverNumber}\\.${semverNumber}(?:-${semverPreRelease}(?:\\.${semverPreRelease})*)?(?:\\+${semverBuild}(?:\\.${semverBuild})*)?$`,
	"u"
)

/**
 * A version as semver 2.0.0 writes one (`semverPattern`).
 */
type PackageVersion = string & Brand.Brand<"PackageVersion">

const isPackageVersion = (value: unknown): value is PackageVersion =>
	Predicate.isString(value) && semverPattern.test(value)

/**
 * A new package's name as npm admits one, each of its parts led by a letter, a digit or `-`: an optional `@scope/`,
 * then lowercase ASCII letters, digits, `-`, `.` and `_`.
 */
const packageNamePattern = regex("^(?:@[a-z0-9-][a-z0-9._-]*/)?[a-z0-9-][a-z0-9._-]*$", "u")

/**
 * The most characters npm admits in a package's name.
 */
const packageNameLimit = 214

/**
 * A package name as npm admits a new one (`packageNamePattern`, at most `packageNameLimit` characters): what the
 * generated manifest names and what every service key of the generated runtime begins with (emit/runtime.ts), spliced
 * into a string literal as written, since the grammar admits no quote, backslash or line terminator.
 */
export type PackageName = string & Brand.Brand<"PackageName">

const isPackageName = (value: unknown): value is PackageName =>
	Predicate.isString(value) && value.length <= packageNameLimit && packageNamePattern.test(value)

/**
 * `commands.module`: a path relative to the package root that stays inside it, `./` then plain
 * segments, no `.`, `..` or empty segment, no absolute path, no backslash.
 */
type CommandsModule = string & Brand.Brand<"CommandsModule">

const isCommandsModule = (value: unknown): value is CommandsModule => {
	if (!Predicate.isString(value)) {
		return false
	}
	const [lead, ...rest] = Str.split(value, "/")

	return (
		lead === "." &&
		rest.length > 0 &&
		!Str.includes("\\")(value) &&
		Arr.every(rest, (part) => part !== "" && part !== "." && part !== "..")
	)
}

/** The text members of a Security Scheme Object that normalize reads. */
export type SchemeText = "in" | "name" | "oauth2MetadataUrl" | "openIdConnectUrl" | "scheme"

/**
 * The members of a Security Scheme Object that normalize reads: its `type`; whether it is deprecated, false where it
 * says nothing, as the specification defaults it; its `flows`, none where it states none; and the text members it
 * states, each under its member name, a member it leaves out not among them. A declared scheme is read into it by
 * normalize/security.ts, an added one by the author config's reader.
 */
export interface SchemeFields {
	readonly deprecated: boolean
	readonly flows: Readonly<Record<string, unknown>>
	readonly texts: ReadonlyMap<SchemeText, string>
	readonly type: string
}

/**
 * What `security.add` adds (D-OQ3 (b)): its schemes, by name, and the requirement naming them, which replaces the
 * document's own (`Supplied`); or nothing, the document's schemes and requirements standing as they are
 * (`Unsupplied`).
 */
export type AddedSecurity =
	| { readonly _tag: "Unsupplied" }
	| {
			readonly _tag: "Supplied"
			readonly requirement: ReadonlyArray<Readonly<Record<string, ReadonlyArray<string>>>>
			readonly schemes: Readonly<Record<string, SchemeFields>>
	  }

/**
 * The environment variable a declared scheme's credential is read from (D-AD11).
 */
interface CredentialVariable {
	readonly env: string
}

/**
 * `security` as the generator reads it: `add`, the scheme and requirement an author adds (D-OQ3
 * (b)), apart from `credentials`, every other key of the config's `security`, each a declared
 * scheme's name with its credential environment variable (D-AD11); so no scheme is named `add`.
 */
interface AuthorSecurity {
	readonly add: AddedSecurity
	readonly credentials: Readonly<Record<string, CredentialVariable>>
}

/** A name the author config gives (`Named`), or none, the name the document's own keys derive (`Derived`). */
type AuthorName = { readonly _tag: "Derived" } | { readonly _tag: "Named"; readonly name: string }

const derived: AuthorName = { _tag: "Derived" }

/**
 * One alias command for an operation, named like the extension keys (design 4.4): in a group, its segments (a dotted
 * string split at `.`, or an array whose elements are kept whole; no segment is empty), with its method named or
 * derived; or at the root by its method alone.
 */
export type ConfigAlias =
	| {
			readonly _tag: "Grouped"
			readonly method: AuthorName
			readonly segments: Arr.NonEmptyReadonlyArray<string>
	  }
	| { readonly _tag: "Method"; readonly method: string }

/** An operation's alias commands: its `x-forge-aliases` (`Kept`), or the author config's list (`Replaced`; `[]` drops them). */
type AliasOverride =
	| { readonly _tag: "Kept" }
	| { readonly _tag: "Replaced"; readonly aliases: ReadonlyArray<ConfigAlias> }

/**
 * A renamed body field's flag.
 */
interface FieldOverride {
	readonly flag: FlagName
}

/** A parameter's location, as a Parameter Object's `in` names it. */
type ParameterLocation = "cookie" | "header" | "path" | "query" | "querystring"

const parameterLocations: ReadonlyArray<ParameterLocation> = [
	"cookie",
	"header",
	"path",
	"query",
	"querystring"
]

/**
 * One parameter override, keyed `<in>:<name>` in the config: the parameter it names, by its location and wire name,
 * and its flag, renamed by the author (`Renamed`) or named by its wire name (`Wire`).
 */
export interface ParameterOverride {
	readonly flag: { readonly _tag: "Renamed"; readonly flag: string } | { readonly _tag: "Wire" }
	readonly location: ParameterLocation
	readonly name: string
}

/**
 * The naming an author gives one operation (design 4.4): its aliases, its command and group names, its body fields'
 * and parameters' flags, and whether it is skipped. An operation the config names nothing for has `noOverride`.
 */
export interface OperationOverride {
	readonly aliases: AliasOverride
	readonly command: AuthorName
	/**
	 * Renames a body field's flag, keyed by the field's pointer relative to the body root.
	 */
	readonly fields: Readonly<Record<string, FieldOverride>>
	readonly group: AuthorName
	readonly parameters: ReadonlyArray<ParameterOverride>
	readonly skip: boolean
}

/** The override of an operation the author config has no entry for: it renames, groups and skips nothing. */
export const noOverride: OperationOverride = {
	aliases: { _tag: "Kept" },
	command: derived,
	fields: {},
	group: derived,
	parameters: [],
	skip: false
}

/** The commands an author module adds beside the generated ones (`Declared`), or none (`GeneratedOnly`). */
type AuthorCommands =
	| { readonly _tag: "GeneratedOnly" }
	| {
			readonly _tag: "Declared"
			readonly module: CommandsModule
			readonly names: ReadonlyArray<string>
	  }

/** What a server URL is read against: the author config's `retrievalUri` (`Retrieval`), or nothing (`Alone`). */
export type RetrievalBase =
	| { readonly _tag: "Alone" }
	| { readonly _tag: "Retrieval"; readonly uri: DocumentUri }

/**
 * An origin `acceptedOrigins` binds (design 6.4): `https://` (or `http://` under `allowInsecure`), a host and a port
 * where it states one, and nothing else, as the URL parser serializes it.
 */
type AcceptedOrigin = DocumentUri & Brand.Brand<"AcceptedOrigin">

/** Mints an accepted origin from the origin the URL parser serialized, once `origin` has judged it. */
const acceptedOriginOf = Brand.nominal<AcceptedOrigin>()

/**
 * The author config (design 4.8, D-AD11); `decodeAuthorConfig` is the only constructor, and it decodes what each key's
 * absence means: no accepted origin, no insecure origin, no naming override, strict serialization, the document's own
 * security, no accepted server, and the environment prefix folded from `binName`. Overrides are keyed by
 * `operationId`, or by JSON Pointer for operations that have none.
 */
export interface AuthorConfig {
	readonly acceptedOrigins: ReadonlyArray<AcceptedOrigin>
	readonly allowInsecure: boolean
	readonly binName: BinName
	readonly commands: AuthorCommands
	/** The environment prefix: `envPrefix`, else `binName` in SCREAMING_SNAKE (design D-AD11). */
	readonly envPrefix: string
	readonly naming: {
		readonly byPointer: Readonly<Record<string, OperationOverride>>
		readonly operations: Readonly<Record<string, OperationOverride>>
	}
	/**
	 * Opt-in switches for behavior outside the OpenAPI specification (D-AD11, D-OQ1), each separate
	 * and never inferred from the other: `deepObjectBrackets` for nested members in the bracket
	 * convention, `deepObjectScalars` for a scalar `deepObject` value as `name=value` (design 6.1
	 * Scalar switch). An absent switch is `false`, strict.
	 */
	readonly nonStandard: NonStandard
	readonly package: { readonly name: PackageName; readonly version: PackageVersion }
	readonly retrievalUri: RetrievalBase
	readonly security: AuthorSecurity
	readonly servers: { readonly accepted: ReadonlyArray<string> }
	/**
	 * The generated package's `tsconfig.json` `extends`: the consumer's base config, whose compiler
	 * options and language service plugins the package checks under, declaring none of its own.
	 */
	readonly tsconfig: { readonly extends: string }
}

/**
 * The author config was refused; every diagnostic is a `document`-scope refusal, sorted by pointer.
 */
class AuthorConfigRefused extends Data.TaggedError("AuthorConfigRefused")<{
	readonly diagnostics: ReadonlyArray<Diagnostic>
}> {}

/**
 * Where the config was read from.
 */
export interface AuthorConfigContext {
	readonly document: DocumentUri
}

/**
 * The rules a refusal names after `CFG-1/` (design 4.8).
 */
const rules = [
	"invalid-bin-name",
	"invalid-field-flag",
	"invalid-field-pointer",
	"insecure-origin",
	"invalid-origin",
	"invalid-package-name",
	"invalid-version",
	"invalid-value",
	"missing-bin-name",
	"missing-key",
	"unknown-key",
	"unsafe-commands-module"
] as const

type Rule = (typeof rules)[number]

/**
 * The reason a reader of this module gives the keyword it refuses for: the rule the value breaks.
 */
const because = (rule: Rule): string => rule

/**
 * A refusal at the read value's own place, for `rule`.
 */
const refusedFor = (rule: Rule): Result.Result<never, ReadIssues> =>
	Result.fail([{ path: [], refusal: { _tag: "Keyword", reason: because(rule) } }])

/**
 * The member `key` of `object`, read by `reader`, or `absent`, what the author config means where it leaves the key
 * out.
 */
const defaulted = <A>(
	object: Members,
	key: string,
	reader: Reader<A>,
	absent: A
): Result.Result<A, ReadIssues> =>
	Result.map(
		optionalMember(object, key, reader),
		Option.getOrElse(() => absent)
	)

const nonEmptyText = check(string, Str.isNonEmpty, because("invalid-value"))

const documentUri = refine(string, isDocumentUri, because("invalid-value"))

const json = refine(anything, isJson, because("invalid-value"))

const environmentName = check(
	string,
	(name) => environmentNamePattern.test(name),
	because("invalid-value")
)

/**
 * A key the map does not admit is a stray key, refused under `rule`.
 */
const keyWhere = (admits: (key: string) => boolean, rule: Rule): Reader<string> =>
	check(string, admits, because(rule))

/**
 * A dotted alias group admits no empty segment.
 */
const dottedGroup = check(
	string,
	(group) => Arr.every(Str.split(group, "."), Str.isNonEmpty),
	because("invalid-value")
)

const groupList = refine(array(nonEmptyText), Arr.isReadonlyArrayNonEmpty, because("invalid-value"))

/** An alias group's segments: an array's elements whole, or a dotted string split at `.`. */
const aliasSegments: Reader<Arr.NonEmptyReadonlyArray<string>> = (value) =>
	Arr.isArray(value)
		? groupList(value)
		: Result.map(dottedGroup(value), (group) => Str.split(group, "."))

/** A name the config may give: `Named` where it states one, else `Derived`. */
const authorName = (object: Members, key: string): Result.Result<AuthorName, ReadIssues> =>
	Result.map(
		optionalMember(object, key, nonEmptyText),
		Option.match({
			onNone: (): AuthorName => derived,
			onSome: (name): AuthorName => ({ _tag: "Named", name })
		})
	)

const configAlias: Reader<ConfigAlias> = (value) =>
	Result.flatMap(members(value), (object) =>
		Result.flatMap(
			struct(
				object,
				{
					group: optionalMember(object, "group", aliasSegments),
					method: authorName(object, "method")
				},
				false
			),
			({ group, method }): Result.Result<ConfigAlias, ReadIssues> =>
				Option.match(group, {
					onNone: () =>
						method._tag === "Named"
							? Result.succeed({ _tag: "Method", method: method.name })
							: refusedFor("invalid-value"),
					onSome: (segments) => Result.succeed({ _tag: "Grouped", method, segments })
				})
		)
	)

const fieldOverride: Reader<FieldOverride> = (value) =>
	Result.flatMap(members(value), (object) =>
		struct(
			object,
			{ flag: member(object, "flag", refine(anything, isFlagName, because("invalid-field-flag"))) },
			false
		)
	)

/** A parameter override's flag: `Renamed` where it states one, else its wire name. */
const parameterFlag: Reader<ParameterOverride["flag"]> = (value) =>
	Result.flatMap(members(value), (object) =>
		Result.map(
			struct(object, { flag: optionalMember(object, "flag", nonEmptyText) }, false),
			({ flag }) =>
				Option.match(flag, {
					onNone: (): ParameterOverride["flag"] => ({ _tag: "Wire" }),
					onSome: (renamed): ParameterOverride["flag"] => ({ _tag: "Renamed", flag: renamed })
				})
		)
	)

/** A parameter override's key, `<in>:<name>`, as the location and wire name it names; any other key is unknown. */
const parameterKeyOf = (key: string): Option.Option<Omit<ParameterOverride, "flag">> =>
	Option.flatMap(Str.indexOf(":")(key), (at) => {
		const name = Str.slice(at + 1)(key)

		return Option.flatMap(
			Arr.findFirst(parameterLocations, (each) => each === Str.slice(0, at)(key)),
			(location) => (Str.isNonEmpty(name) ? Option.some({ location, name }) : Option.none())
		)
	})

/** `parameters`: each key decoded to the parameter it names, beside its flag. */
const parameterOverrides: Reader<ReadonlyArray<ParameterOverride>> = (value) =>
	Result.map(
		record(
			keyWhere((key) => Option.isSome(parameterKeyOf(key)), "unknown-key"),
			parameterFlag
		)(value),
		(read) =>
			Arr.flatMap(Record.toEntries(read), ([key, flag]) =>
				Option.match(parameterKeyOf(key), {
					onNone: () => [],
					onSome: (named) => [{ ...named, flag }]
				})
			)
	)

const operationOverride: Reader<OperationOverride> = (value) =>
	Result.flatMap(members(value), (object) =>
		struct(
			object,
			{
				aliases: Result.map(
					optionalMember(object, "aliases", array(configAlias)),
					Option.match({
						onNone: (): AliasOverride => noOverride.aliases,
						onSome: (aliases): AliasOverride => ({ _tag: "Replaced", aliases })
					})
				),
				command: authorName(object, "command"),
				fields: defaulted(
					object,
					"fields",
					record(
						keyWhere((pointer) => nonEmptyPointerPattern.test(pointer), "invalid-field-pointer"),
						fieldOverride
					),
					noOverride.fields
				),
				group: authorName(object, "group"),
				parameters: defaulted(object, "parameters", parameterOverrides, noOverride.parameters),
				skip: defaulted(object, "skip", boolean, noOverride.skip)
			},
			false
		)
	)

/** No naming override: what an absent `naming` or either of its maps means. */
const noNaming: AuthorConfig["naming"] = { byPointer: {}, operations: {} }

const naming: Reader<AuthorConfig["naming"]> = (value) =>
	Result.flatMap(members(value), (object) =>
		struct(
			object,
			{
				byPointer: defaulted(
					object,
					"byPointer",
					record(keyWhere(isJsonPointer, "unknown-key"), operationOverride),
					noNaming.byPointer
				),
				operations: defaulted(
					object,
					"operations",
					record(keyWhere(Str.isNonEmpty, "unknown-key"), operationOverride),
					noNaming.operations
				)
			},
			false
		)
	)

/** The texts an added scheme may state, each under its member name. */
const addedTexts = ["in", "name", "scheme"] as const satisfies ReadonlyArray<SchemeText>

const addedScheme: Reader<SchemeFields> = (value) =>
	Result.flatMap(members(value), (object) =>
		Result.map(
			struct(
				object,
				{
					deprecated: defaulted(object, "deprecated", boolean, false),
					flows: defaulted(object, "flows", record(string, json), {}),
					in: optionalMember(object, "in", string),
					name: optionalMember(object, "name", string),
					scheme: optionalMember(object, "scheme", string),
					type: member(object, "type", string)
				},
				false
			),
			(read): SchemeFields => ({
				deprecated: read.deprecated,
				flows: read.flows,
				texts: new Map(
					Arr.flatMap(addedTexts, (text) =>
						Option.match(read[text], {
							onNone: () => [],
							onSome: (stated) => [[text, stated] as const]
						})
					)
				),
				type: read.type
			})
		)
	)

const addedSecurity: Reader<AddedSecurity> = (value) =>
	Result.flatMap(members(value), (object) =>
		Result.map(
			struct(
				object,
				{
					requirement: member(object, "requirement", array(record(string, array(string)))),
					schemes: member(
						object,
						"schemes",
						record(keyWhere(Str.isNonEmpty, "unknown-key"), addedScheme)
					)
				},
				false
			),
			(read): AddedSecurity => ({ _tag: "Supplied", ...read })
		)
	)

/** The document's own security, unchanged: what an absent `security` or `security.add` means. */
const unsupplied: AddedSecurity = { _tag: "Unsupplied" }

const credentialVariable: Reader<CredentialVariable> = (value) =>
	Result.flatMap(members(value), (object) =>
		struct(object, { env: member(object, "env", environmentName) }, false)
	)

/**
 * `security`: `add`, and every other key a credential's scheme.
 */
const security: Reader<AuthorSecurity> = (value) =>
	Result.flatMap(members(value), (object) =>
		all({
			add: defaulted(object, "add", addedSecurity, unsupplied),
			credentials: record(
				keyWhere(Str.isNonEmpty, "unknown-key"),
				credentialVariable
			)(Record.remove(object, "add"))
		})
	)

const commands: Reader<AuthorCommands> = (value) =>
	Result.flatMap(members(value), (object) =>
		Result.map(
			struct(
				object,
				{
					module: member(
						object,
						"module",
						refine(anything, isCommandsModule, because("unsafe-commands-module"))
					),
					names: member(object, "names", array(nonEmptyText))
				},
				false
			),
			(read): AuthorCommands => ({ _tag: "Declared", ...read })
		)
	)

/** `retrievalUri`, the base a relative server URL is read against. */
const retrieval: Reader<RetrievalBase> = (value) =>
	Result.map(documentUri(value), (uri): RetrievalBase => ({ _tag: "Retrieval", uri }))

const nonStandard: Reader<AuthorConfig["nonStandard"]> = (value) =>
	Result.flatMap(members(value), (object) =>
		struct(
			object,
			{
				deepObjectBrackets: defaulted(
					object,
					"deepObjectBrackets",
					boolean,
					strict.deepObjectBrackets
				),
				deepObjectScalars: defaulted(object, "deepObjectScalars", boolean, strict.deepObjectScalars)
			},
			false
		)
	)

const authorPackage: Reader<AuthorConfig["package"]> = (value) =>
	Result.flatMap(members(value), (object) =>
		struct(
			object,
			{
				name: member(
					object,
					"name",
					refine(anything, isPackageName, because("invalid-package-name"))
				),
				version: member(
					object,
					"version",
					refine(anything, isPackageVersion, because("invalid-version"))
				)
			},
			false
		)
	)

const servers: Reader<AuthorConfig["servers"]> = (value) =>
	Result.flatMap(members(value), (object) =>
		struct(object, { accepted: member(object, "accepted", array(nonEmptyText)) }, false)
	)

const tsconfig: Reader<AuthorConfig["tsconfig"]> = (value) =>
	Result.flatMap(members(value), (object) =>
		struct(object, { extends: member(object, "extends", nonEmptyText) }, false)
	)

/**
 * An `acceptedOrigins` entry (design 6.4): an absolute `https` URL, or `http` under `allowInsecure`, naming a host and
 * at most a port, written as its origin; userinfo, a path other than `/`, a query or a fragment is refused.
 */
const origin =
	(allowInsecure: boolean): Reader<AcceptedOrigin> =>
	(value) =>
		Result.flatMap(string(value), (text) => {
			const url = Url.fromString(text)
			if (Result.isFailure(url)) {
				return refusedFor("invalid-origin")
			}

			const parsed = url.success
			const bare =
				parsed.username === "" &&
				parsed.password === "" &&
				parsed.pathname === "/" &&
				parsed.search === "" &&
				parsed.hash === "" &&
				!Str.includes("?")(text) &&
				!Str.includes("#")(text)
			if (!bare || (parsed.protocol !== "https:" && parsed.protocol !== "http:")) {
				return refusedFor("invalid-origin")
			}

			if (parsed.protocol === "http:" && !allowInsecure) {
				return refusedFor("insecure-origin")
			}

			return isDocumentUri(parsed.origin)
				? Result.succeed(acceptedOriginOf(parsed.origin))
				: refusedFor("invalid-origin")
		})

/**
 * `binName` in SCREAMING_SNAKE: the environment prefix where the config states none (design D-AD11).
 */
const foldedPrefix = (binName: BinName): string =>
	Str.replaceAll("-", "_")(Str.toUpperCase(binName))

/**
 * `binName`, whose absence is a rule of its own.
 */
const binNameOf = (object: Readonly<Record<string, unknown>>): Result.Result<BinName, ReadIssues> =>
	Result.flatMap(
		optionalMember(object, "binName", refine(anything, isBinName, because("invalid-bin-name"))),
		Option.match({
			onNone: () =>
				Result.fail([
					{ path: ["binName"], refusal: { _tag: "Keyword", reason: because("missing-bin-name") } }
				]),
			onSome: Result.succeed
		})
	)

/**
 * The author config, each key's absence decoded to what it means. `acceptedOrigins` is judged under `allowInsecure`
 * as the config states it: an unreadable `allowInsecure` is refused itself and admits no `http` origin.
 */
const authorConfig: Reader<AuthorConfig> = (value) =>
	Result.flatMap(members(value), (object) => {
		const allowInsecure = defaulted(object, "allowInsecure", boolean, false)
		const insecure = Result.isSuccess(allowInsecure) && allowInsecure.success

		return Result.map(
			struct(
				object,
				{
					acceptedOrigins: defaulted(object, "acceptedOrigins", array(origin(insecure)), []),
					allowInsecure,
					binName: binNameOf(object),
					commands: defaulted(object, "commands", commands, { _tag: "GeneratedOnly" }),
					envPrefix: optionalMember(object, "envPrefix", environmentName),
					naming: defaulted(object, "naming", naming, noNaming),
					nonStandard: defaulted(object, "nonStandard", nonStandard, strict),
					package: member(object, "package", authorPackage),
					retrievalUri: defaulted(object, "retrievalUri", retrieval, { _tag: "Alone" }),
					security: defaulted(object, "security", security, { add: unsupplied, credentials: {} }),
					servers: defaulted(object, "servers", servers, { accepted: [] }),
					tsconfig: member(object, "tsconfig", tsconfig)
				},
				false
			),
			(read) => ({
				acceptedOrigins: read.acceptedOrigins,
				allowInsecure: read.allowInsecure,
				binName: read.binName,
				commands: read.commands,
				envPrefix: Option.getOrElse(read.envPrefix, () => foldedPrefix(read.binName)),
				naming: read.naming,
				nonStandard: read.nonStandard,
				package: read.package,
				retrievalUri: read.retrievalUri,
				security: read.security,
				servers: read.servers,
				tsconfig: read.tsconfig
			})
		)
	})

const messages: Readonly<Record<Rule, string>> = {
	"invalid-bin-name": `binName must match ${binNamePattern.source}.`,
	"invalid-field-flag":
		"A body field flag must be a kebab name such as foo-bar, with dots between nested segments.",
	"invalid-field-pointer":
		"A fields key must be the body field's RFC 6901 pointer from the body root, such as /meta/name.",
	"insecure-origin":
		"An acceptedOrigins entry must use https; set allowInsecure for an http origin such as a local fixture's.",
	"invalid-origin":
		"An acceptedOrigins entry must be an origin: https://, a host and at most a port, such as https://api.example.com.",
	"invalid-package-name": `package.name must be an npm package name of at most ${String(packageNameLimit)} characters, such as weather-cli or @forecast/weather-cli: lowercase letters, digits, -, . and _.`,
	"invalid-value": "An author config value is not valid.",
	"invalid-version": "package.version must be a semver 2.0.0 version such as 1.2.3.",
	"missing-bin-name": "The author config has no binName.",
	"missing-key": "A required author config key is missing.",
	"unknown-key": "The author config has a key this generator does not define.",
	"unsafe-commands-module":
		"commands.module must be ./ followed by plain path segments inside the package."
}

/**
 * The rule a refusal breaks: a keyword's reason, which every reader here words as its rule; a
 * missing member's, a stray member's, or a value of the wrong kind's.
 */
const ruleOf = (refusal: Refusal): Effect.Effect<Rule> => {
	switch (refusal._tag) {
		case "Keyword":
			return Option.match(
				Arr.findFirst(rules, (rule) => rule === refusal.reason),
				{
					onNone: () =>
						Effect.die(`no reader of the author config refuses for "${refusal.reason}"`),
					onSome: Effect.succeed
				}
			)
		case "Required":
			return Effect.succeed("missing-key")
		case "AdditionalProperties":
			return Effect.succeed("unknown-key")
		case "Type":
		case "Const":
		case "Enum":
		case "AdditionalItems":
		case "False":
		case "Limit":
		case "UniqueItems":
		case "NoAlternative":
		case "ManyAlternatives":
			return Effect.succeed("invalid-value")
	}
}

const diagnose = (issue: ReadIssue, context: AuthorConfigContext): Effect.Effect<Diagnostic> =>
	Effect.flatMap(ruleOf(issue.refusal), (rule) =>
		makeDiagnostic({
			advice: plainAdvice,
			code: `${rowId}/${rule}`,
			document: context.document,
			element: "Author config",
			message: messages[rule],
			openapi: "",
			pointer: formatPointer(Arr.map(issue.path, String)),
			related: [],
			scope: documentScope,
			severity: "refusal",
			specSection: context.document
		})
	)

/**
 * The refusal of a config for every issue its reading met, in pointer order (design 3.7).
 */
const refusalOf = (
	issues: ReadIssues,
	context: AuthorConfigContext
): Effect.Effect<never, AuthorConfigRefused> =>
	Effect.flatMap(
		Effect.forEach(issues, (issue) => diagnose(issue, context)),
		(diagnostics) =>
			Effect.fail(
				new AuthorConfigRefused({ diagnostics: sortDiagnostics([context.document], diagnostics) })
			)
	)

/**
 * Reads untrusted author config JSON into an `AuthorConfig`, or the refusals that explain why not.
 * Every problem is reported at once; unknown keys are refused.
 */
export const decodeAuthorConfig = Effect.fnUntraced(function* decodeAuthorConfig(
	input: Json,
	context: AuthorConfigContext
): Effect.fn.Return<AuthorConfig, AuthorConfigRefused> {
	return yield* Result.match(authorConfig(input), {
		onFailure: (issues) => refusalOf(issues, context),
		onSuccess: Effect.succeed
	})
})
