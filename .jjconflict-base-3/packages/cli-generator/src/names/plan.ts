import { jsonText } from "@bjornpagen/grizzle-text/utf8"
import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { Array as Arr, Effect, Option, Order, Record, Result, String as Str } from "effect"
import { expression, expressionsOf } from "#check/path-items.ts"
import { noOverride } from "#model/author-config.ts"
import type {
	AuthorConfig,
	ConfigAlias,
	OperationOverride,
	ParameterOverride
} from "#model/author-config.ts"
import { advised, documentScope, operationOf, plainAdvice } from "#model/diagnostic.ts"
import type { Advice, DiagnosticScope } from "#model/diagnostic.ts"
import type {
	EncodingRule,
	MediaAlternative,
	NamingAlias,
	Operation,
	Parameter,
	SecurityScheme,
	TokenSchemeKind
} from "#model/entities.ts"
import { bodyAlternatives, firstMethod } from "#model/entities.ts"
import type { JsonObject } from "#model/json-tree.ts"
import { escapeToken, formatPointer } from "#model/pointer.ts"
import type { SpecLine } from "#model/spec-section.ts"
import { constantOf } from "#names/constant.ts"
import type { ConstantValue } from "#names/constant.ts"
import type { FieldFacts } from "#names/field-facts.ts"
import { flattenBody, isPositionalBody } from "#names/flatten.ts"
import type { BodyFlag, BodyFlagKind, FieldText, SkippedProperty } from "#names/flatten.ts"
import type { EmptyFold, FoldNote, Folded, SafeFileSegment, SafeIdentifier } from "#names/fold.ts"
import {
	fixedSafeIdentifier,
	foldIdentifier,
	foldKebab,
	isSafeIdentifier,
	words
} from "#names/fold.ts"
import { parameterInput, sameInput } from "#names/parameter-input.ts"
import type { ParameterInput } from "#names/parameter-input.ts"
import { reservedFlagNames } from "#names/reserved.ts"
import { defaultEnvName, schemeSlug } from "#runtime-src/runtime/auth.ts"

/**
 * A path parameter as a positional argument; `name` is its metavar and `input` what the operator
 * gives for it.
 */
export interface PlannedPositional {
	readonly identifier: SafeIdentifier
	readonly input: ParameterInput
	readonly name: string
	readonly parameter: Parameter
	readonly pointer: string
}

/** A part header of an Encoding rule (ENC-03), typed and serialized as a header parameter is. */
type EncodingHeader = EncodingRule["headers"][number]

/**
 * What a multipart part option flag sets on its part: the part's `Content-Type`, one of `choices`,
 * the media types its Encoding `contentType` lists (design 6.3, ENC-10), or the value of its
 * Encoding `header` (ENC-03), from the first alternative that declares it, given as `input`.
 */
export type PartOptionKind =
	| { readonly choices: readonly string[]; readonly kind: "content-type" }
	| { readonly header: EncodingHeader; readonly input: ParameterInput; readonly kind: "header" }

/**
 * One media alternative's reading of a body flag: the alternative, the field's text encoding there
 * (`BodyFlag.encoding`: some for a JSON or form base64 field) and what its schema declares there
 * (`BodyFlag.facts`).
 */
export interface BodyReading {
	readonly alternative: MediaAlternative
	readonly encoding: FieldText
	readonly facts: FieldFacts
}

/** The media types a body flag's readings are of, in the body's media order. */
export const readingMedia = (readings: ReadonlyArray<BodyReading>): readonly string[] =>
	Arr.map(readings, ({ alternative }) => alternative.mediaType)

/** A body flag's reading under the media type `mediaType`; none when the flag does not apply there. */
export const readingOf = (
	readings: ReadonlyArray<BodyReading>,
	mediaType: string
): Option.Option<BodyReading> =>
	Arr.findFirst(readings, ({ alternative }) => alternative.mediaType === mediaType)

/**
 * Where a flag's value goes: a parameter, with what the operator gives for it, a body field by its
 * RFC 6901 pointer relative to the body root (`""` for `--body` and `--body-file`), read under
 * each media alternative it applies to, in media order, or an option of the multipart part at
 * `part` (the part flag's body pointer) for the listed media. `pointer` is what `--describe`
 * reports: the parameter's source pointer, a body field's declaring property schema
 * (`BodyFlag.schemaPointer`, from the first media alternative that has the flag), the request body
 * for `--body` and `--body-file`, or a part option's Encoding Object (a header option's Encoding
 * header).
 */
export type FlagSource =
	| {
			readonly _tag: "Parameter"
			readonly input: ParameterInput
			readonly parameter: Parameter
			readonly pointer: string
	  }
	| {
			readonly _tag: "Body"
			readonly kind: BodyFlagKind
			readonly pointer: string
			readonly readings: Arr.NonEmptyReadonlyArray<BodyReading>
			readonly repeated: boolean
			readonly wireName: string
	  }
	| {
			readonly _tag: "PartOption"
			readonly media: readonly string[]
			readonly option: PartOptionKind
			readonly part: string
			readonly pointer: string
	  }

/**
 * One visible flag (`name`, without `--`) and its internal identifier. A boolean also owns
 * `no-<name>`.
 */
export interface PlannedFlag {
	readonly boolean: boolean
	readonly identifier: SafeIdentifier
	readonly name: string
	readonly source: FlagSource
}

/**
 * Where a command name came from (design 8.1 `commandNames`, D-NAME4). `tag` and `none` name groups
 * only, so a command never carries them.
 */
export const commandNameSources = ["config", "operationId", "route", "x-fern", "x-forge"] as const

export type CommandNameSource = (typeof commandNameSources)[number]

/**
 * Where a command's group name came from (design 8.1 `commandNames`): the first tag, or `none` for
 * a root command. `operationId` and `route` name commands only, so a group never carries them.
 */
const groupNameSources = ["config", "none", "tag", "x-fern", "x-forge"] as const

export type GroupNameSource = (typeof groupNameSources)[number]

/**
 * The sources of one command's group and command name.
 */
interface NameSources {
	readonly command: CommandNameSource
	readonly group: GroupNameSource
}

/**
 * A value the request sends with no flag: a required parameter written by style whose schema
 * admits one value (`constantOf`, PRM-01), or a required JSON or form body member whose schema
 * does (`flattenBody`'s constants), under one media alternative, at its RFC 6901 pointer inside
 * the body.
 */
type PlannedConstant =
	| {
			readonly _tag: "Body"
			readonly alternative: MediaAlternative
			readonly pointer: string
			readonly value: Json
	  }
	| { readonly _tag: "Parameter"; readonly parameter: Parameter; readonly value: ConstantValue }

/**
 * One parameter of a command and its key in its operation's `Input` type (`inputKeysOf`): a constant, which the
 * request sends with no flag; a path parameter's positional; or any other's flag, with what the operator gives for it.
 */
export type PlannedParameter =
	| {
			readonly _tag: "Constant"
			readonly key: string
			readonly parameter: Parameter
			readonly value: ConstantValue
	  }
	| {
			readonly _tag: "Positional"
			readonly key: string
			readonly parameter: Parameter
			readonly positional: PlannedPositional
	  }
	| {
			readonly _tag: "Flag"
			readonly flag: PlannedFlag
			readonly input: ParameterInput
			readonly key: string
			readonly parameter: Parameter
	  }

/**
 * One generated command; `configKey` is the author-config key that renames the operation's
 * primary command. `alias` is an alias command's index in the author-config `aliases`, when given,
 * else in `x-forge-aliases`; an operation's commands are its primary followed by its aliases, each
 * sending the same request (design 4.4). `constants` are its operation's, its parameters' in
 * parameter order, then its body members' in media order and each alternative's member order.
 * `parameters` are its operation's, every one in parameter order, each holding the positional or the
 * flag that `positionals` and `flags` hold for it.
 */
export interface PlannedCommand {
	readonly configKey: string
	readonly constants: readonly PlannedConstant[]
	readonly flags: readonly PlannedFlag[]
	readonly identifier: SafeIdentifier
	readonly name: string
	readonly operation: Operation
	readonly parameters: readonly PlannedParameter[]
	/** Each multipart part's key in its builder's form, by part name: the parts sent as a `Serialize.ChosenPart`. */
	readonly partKeys: ReadonlyMap<string, string>
	readonly positionals: readonly PlannedPositional[]
	readonly role: CommandRole
	readonly sources: NameSources
}

/**
 * Whether a command is its operation's primary, whose api module declares the operation's builder and every name
 * derived from it, or an alias, the index of its `aliases` entry, which calls its primary's (design 4.4).
 */
export type CommandRole =
	| { readonly _tag: "Primary"; readonly api: ApiNames }
	| { readonly _tag: "Alias"; readonly index: number }

/**
 * A multipart alternative's names in its api module: the interface of its builder's form, and the type alias of each
 * part's chosen content types, by part name.
 */
export interface FormNames {
	readonly contentTypes: ReadonlyMap<string, SafeIdentifier>
	readonly form: SafeIdentifier
}

/**
 * Every name a primary command's api module declares for its operation, composed from the command identifier by one
 * roster (`apiNamesOf`): the builder, its `Meta`, `Media`, `Security` and `Events` tables, the `Input` and `Bodies`
 * interfaces, and each multipart alternative's form names by media type. The plan claims them together, so no two
 * commands of a module declare one name.
 */
export interface ApiNames {
	readonly bodies: SafeIdentifier
	readonly builder: SafeIdentifier
	readonly events: SafeIdentifier
	readonly forms: ReadonlyMap<string, FormNames>
	readonly input: SafeIdentifier
	readonly media: SafeIdentifier
	readonly meta: SafeIdentifier
	readonly security: SafeIdentifier
}

/**
 * The api namespace alias of `api/root.ts`; no group's planned `namespace` takes it.
 */
export const rootNamespace: SafeIdentifier = fixedSafeIdentifier("Root")

/**
 * Where a group sits: at the top level, under the root command (`top`), or nested under the group of its parent
 * tag (`nested`), a 3.2 tag `parent` or the segment before it in a naming extension's path.
 */
export type GroupParent =
	| { readonly kind: "nested"; readonly tag: string }
	| { readonly kind: "top" }

/** The place of a top-level group. */
export const topLevel: GroupParent = { kind: "top" }

/** Whether a group sits directly under the group keyed `tag`. */
export const isChildOf = (group: { readonly parent: GroupParent }, tag: string): boolean =>
	group.parent.kind === "nested" && group.parent.tag === tag

/** The group a group sits under, among `byTag`; none for a top-level group. */
export const parentGroup = <Group>(
	parent: GroupParent,
	byTag: ReadonlyMap<string, Group>
): Option.Option<Group> =>
	parent.kind === "top" ? Option.none() : Option.fromUndefinedOr(byTag.get(parent.tag))

/**
 * One command group from a tag; `parent` is where it sits and `namespace` the api namespace alias the group's `cli/`
 * modules import, planned once and unique across api modules.
 */
export interface PlannedGroup {
	readonly commands: readonly PlannedCommand[]
	readonly name: string
	readonly namespace: SafeIdentifier
	readonly parent: GroupParent
	readonly segment: SafeFileSegment
	readonly tag: string
}

/**
 * A security scheme's credential names: the `--<scheme>-file` flag and the environment variable.
 */
export interface PlannedCredential {
	readonly env: string
	readonly flag: string
	/** The scheme's kind, which a token is given for. */
	readonly kind: TokenSchemeKind
	readonly scheme: string
}

/**
 * A `mutualTLS` scheme's client certificate names: the environment variables holding the
 * certificate, key and CA paths. It has no flag (design 6.5, D-SEC3).
 */
export interface PlannedCertificate {
	readonly caEnv: string
	readonly certEnv: string
	readonly keyEnv: string
	readonly scheme: string
}

/**
 * The names a used scheme's credential is read by: a token scheme's `<scheme>-file` flag and
 * environment name, a `mutualTls` scheme's certificate environment names and no flag, or none for a
 * scheme whose name folds to nothing (`Unnamed`), which the plan refuses.
 */
export type CredentialNames =
	| {
			readonly _tag: "Token"
			readonly env: string
			readonly flag: string
			readonly kind: TokenSchemeKind
	  }
	| {
			readonly _tag: "Certificate"
			readonly caEnv: string
			readonly certEnv: string
			readonly keyEnv: string
	  }
	| { readonly _tag: "Unnamed" }

/**
 * The author-config entry for one operation: `operations[<operationId>]`, or `byPointer[<pointer>]`
 * only when the operation has no `operationId` (design D-AD11). `configKey` is the entry's path
 * whether or not the entry exists, so hints can name it. An operation the config has no entry for
 * is overridden by `noOverride`, which renames nothing.
 */
export interface OverrideSite {
	readonly configKey: string
	readonly configPointer: string
	readonly override: OperationOverride
}

/**
 * The override `record` holds at `key`, `noOverride` where it holds none. Keys come from untrusted documents, so
 * `Record.get` reads own members only, never the prototype chain.
 */
const overrideAt = (record: Readonly<Record<string, OperationOverride>>, key: string) =>
	Option.getOrElse(Record.get(record, key), () => noOverride)

export const overrideSite = (config: AuthorConfig, operation: Operation): OverrideSite => {
	if (operation.name._tag === "OperationId") {
		const id = operation.name.operationId

		return {
			configKey: `naming.operations[${jsonText(id)}]`,
			configPointer: `/naming/operations/${escapeToken(id)}`,
			override: overrideAt(config.naming.operations, id)
		}
	}

	const { pointer } = operation.origin

	return {
		configKey: `naming.byPointer[${jsonText(pointer)}]`,
		configPointer: `/naming/byPointer/${escapeToken(pointer)}`,
		override: overrideAt(config.naming.byPointer, pointer)
	}
}

/**
 * Who names one planned command: the operation itself, through the author config and its own
 * extensions, one of its `x-forge-aliases` entries, through that entry's keys only, or one of its
 * author-config `aliases`, which replace the extension's.
 */
export type Namer =
	| { readonly _tag: "Primary"; readonly override: OperationOverride }
	| { readonly _tag: "Alias"; readonly alias: NamingAlias }
	| { readonly _tag: "ConfigAlias"; readonly alias: ConfigAlias }

interface SourcedName {
	readonly folded: Folded<string>
	readonly source: CommandNameSource
}

const sourced = (
	folded: Result.Result<Folded<string>, EmptyFold>,
	source: CommandNameSource
): Result.Result<SourcedName, EmptyFold> =>
	Result.isFailure(folded)
		? Result.fail(folded.failure)
		: Result.succeed({ folded: folded.success, source })

/**
 * The `operationId` fold: a leading word run equal to the group's words is dropped, unless the
 * drop would leave nothing.
 */
const foldOperationId = (
	operationId: string,
	groupLabels: readonly string[]
): Result.Result<Folded<string>, EmptyFold> => {
	const idWords = words(operationId)
	const group = Option.match(Arr.last(groupLabels), {
		onNone: () => [],
		onSome: (label) => Arr.map(words(label), Str.toLowerCase)
	})
	const leads =
		group.length > 0 &&
		idWords.length > group.length &&
		Arr.every(group, (word, index) =>
			Option.exists(Arr.get(idWords, index), (idWord) => Str.toLowerCase(idWord) === word)
		)

	return foldKebab(leads ? Arr.join(Arr.drop(idWords, group.length), " ") : operationId)
}

/** The name without a naming key: the `operationId` fold, else the route form. */
const foldedDefault = (
	operation: Operation,
	groupLabels: readonly string[]
): Result.Result<SourcedName, EmptyFold> => {
	if (operation.name._tag === "Route") {
		const route = Str.replaceAll(expression, " by $1 ")(operation.key.path)

		return sourced(foldKebab(`${operation.key.method} ${route}`), "route")
	}

	return sourced(foldOperationId(operation.name.operationId, groupLabels), "operationId")
}

/**
 * The command name before collision checks (design 4.4), per source: for the primary, the author
 * config, else `x-forge-method-name`, else `x-fern-sdk-method-name`, else the `operationId` fold
 * with the group-word drop, else `<method>` and the path's literal words with `by-<param>` for each
 * template expression, in template order. An alias takes its own Forge, else Fern, method name,
 * else the fold of its own `operationId`, never the operation's. An author-config alias takes its
 * own method, else the operation's `operationId` fold or route form. An extension or config name
 * folds without the drop. The route form applies only without an `operationId`, never when its fold
 * is empty. `groupLabels` are the unfolded names of the command's groups, outermost first, none at the root: the
 * group-word drop compares the innermost.
 */
export const commandName = (
	operation: Operation,
	namer: Namer,
	groupLabels: readonly string[]
): Result.Result<SourcedName, EmptyFold> => {
	if (namer._tag === "Alias") {
		const { name } = namer.alias

		return name._tag === "Method"
			? sourced(foldKebab(name.method), name.source)
			: sourced(foldOperationId(name.operationId, groupLabels), "operationId")
	}

	if (namer._tag === "ConfigAlias") {
		const { alias } = namer
		if (alias._tag === "Method") {
			return sourced(foldKebab(alias.method), "config")
		}

		return alias.method._tag === "Named"
			? sourced(foldKebab(alias.method.name), "config")
			: foldedDefault(operation, groupLabels)
	}

	const { command } = namer.override
	if (command._tag === "Named") {
		return sourced(foldKebab(command.name), "config")
	}

	return Option.match(firstMethod(operation.naming.keys), {
		onNone: () => foldedDefault(operation, groupLabels),
		onSome: (key) => sourced(foldKebab(key.method), key.source)
	})
}

/** A parameter override's key as the config writes it: `<in>:<name>`. */
const overrideKey = (override: Pick<ParameterOverride, "location" | "name">): string =>
	`${override.location}:${override.name}`

/** The key a hint names for a parameter: its first override's, else the key an override of it would take. */
const overrideKeyOf = (overrides: readonly ParameterOverride[], parameter: Parameter): string =>
	overrideKey(
		Arr.head(overrides).pipe(
			Option.getOrElse(() => ({ location: parameter.location, name: parameter.wireName }))
		)
	)

/**
 * The parameter overrides that name `parameter`: its location and exact name, and for headers every name equal
 * ignoring case (design 2.2 compares header names case-insensitively).
 */
const overridesFor = (
	override: OperationOverride,
	parameter: Parameter
): readonly ParameterOverride[] =>
	Arr.filter(
		override.parameters,
		(named) =>
			named.location === parameter.location &&
			(parameter.location === "header"
				? Str.toLowerCase(named.name) === Str.toLowerCase(parameter.wireName)
				: named.name === parameter.wireName)
	)

/**
 * The visible name of a parameter: the flag the first of its `overrides` renames it to, else its wire name, through
 * the kebab fold.
 */
const parameterName = (
	overrides: readonly ParameterOverride[],
	parameter: Parameter
): Result.Result<Folded<string>, EmptyFold> =>
	foldKebab(
		Arr.head(overrides).pipe(
			Option.match({
				onNone: () => parameter.wireName,
				onSome: ({ flag }) => (flag._tag === "Renamed" ? flag.flag : parameter.wireName)
			})
		)
	)

/**
 * The environment names of a `mutualTls` scheme's client certificate: `<PREFIX>_<SCHEME>_CERT`,
 * `_KEY` and `_CA` (design 4.4). The one derivation: the reserved names and the plan entry both
 * read it, and the runtime reads `Config` by the names the plan emits.
 */
const certificateEnvNames = (
	envPrefix: string,
	scheme: string
): Omit<PlannedCertificate, "scheme"> => {
	const stem = `${envPrefix}_${Str.replaceAll("-", "_")(Str.toUpperCase(schemeSlug(scheme)))}`

	return { caEnv: `${stem}_CA`, certEnv: `${stem}_CERT`, keyEnv: `${stem}_KEY` }
}

/**
 * The credential names of a used scheme. A scheme the runtime sends as a token (`apiKey`, `http`,
 * `oauth2Token` and `oidcToken`, whose operator-supplied token is passed through; design D-SEC1)
 * gets `<scheme>-file` and `<PREFIX>_<SCHEME>` unless `security.<scheme>.env` overrides it (design
 * 6.5), through the runtime's own `schemeSlug` and `defaultEnvName`. A `mutualTls` scheme gets its
 * `certificateEnvNames` and no flag. A scheme name that folds to nothing names nothing (`Unnamed`);
 * the caller refuses that.
 */
export const credentialNames = (
	config: AuthorConfig,
	envPrefix: string,
	scheme: SecurityScheme
): CredentialNames => {
	const slug = schemeSlug(scheme.name)
	const { kind } = scheme
	if (Str.isEmpty(slug)) {
		return { _tag: "Unnamed" }
	}

	if (kind.type === "mutualTls") {
		return { _tag: "Certificate", ...certificateEnvNames(envPrefix, scheme.name) }
	}

	return {
		_tag: "Token",
		env: Record.get(config.security.credentials, scheme.name).pipe(
			Option.flatMap(({ env }) => Option.fromUndefinedOr(env)),
			Option.getOrElse(() => defaultEnvName(envPrefix, scheme.name))
		),
		flag: `${slug}-file`,
		kind
	}
}

/**
 * The reserved environment names after the prefix (design 4.4), including `<SCHEME>_CERT`,
 * `_KEY` and `_CA` for each mutual TLS scheme.
 */
export const reservedEnvNames = (
	envPrefix: string,
	suffixes: readonly string[],
	schemes: readonly SecurityScheme[]
): ReadonlySet<string> =>
	new Set([
		...Arr.map(suffixes, (suffix) => `${envPrefix}_${suffix}`),
		...Arr.flatMap(
			Arr.filter(schemes, (scheme) => scheme.kind.type === "mutualTls"),
			(scheme: SecurityScheme) => {
				const names = certificateEnvNames(envPrefix, scheme.name)

				return [names.caEnv, names.certEnv, names.keyEnv]
			}
		)
	])

/**
 * The keys in the builder's form of the parts that travel as a `Serialize.ChosenPart` (ENC-10,
 * ENC-03), by part name: each multipart part whose Encoding `contentType` lists several types or
 * whose rule declares a header, folded to camel case and renamed by numeric suffix past `fields`
 * and each other. Keys never depend on flag spelling.
 */
export const partKeysOf = (operation: Operation): ReadonlyMap<string, string> => {
	const taken = new Set(["fields"])
	const keys = new Map<string, string>()
	for (const alternative of bodyAlternatives(operation)) {
		for (const { contentType, headers, target } of alternative.encoding) {
			if (
				alternative.codec !== "multipart" ||
				target.kind !== "property" ||
				(contentType.length < 2 && headers.length === 0) ||
				keys.has(target.name)
			) {
				continue
			}

			const folded = foldIdentifier(target.name, "camel")
			const base = Result.isSuccess(folded) ? folded.success.name : "part"
			const key = taken.has(base) ? suffixed(base, (candidate) => taken.has(candidate)) : base
			taken.add(key)
			keys.set(target.name, key)
		}
	}

	return keys
}

/** A composed name as a SafeIdentifier, or none when the composition is a reserved word. */
const composed = (name: string): Option.Option<SafeIdentifier> =>
	Option.liftPredicate(name, isSafeIdentifier)

/**
 * The names a primary command `identifier` declares in its api module for `operation` (ApiNames), or none when one
 * composition is no SafeIdentifier: the plan then takes the next suffix. Each multipart alternative that is not
 * positional is a form, the first `<Cmd>Form`, the n-th `<Cmd>Form<n>`, and each of its parts whose Encoding lists
 * several content types names their alias `<Form><Key>ContentType` after its form key (`partKeys`, which holds every
 * such part).
 */
export const apiNamesOf = (
	identifier: SafeIdentifier,
	operation: Operation,
	partKeys: ReadonlyMap<string, string>
): Option.Option<ApiNames> => {
	const capitalized = Str.capitalize(identifier)
	const forms = Arr.filter(
		bodyAlternatives(operation),
		(alternative) => alternative.codec === "multipart" && !isPositionalBody(alternative)
	)
	const formNames = Option.all(
		Arr.map(forms, (alternative, index) =>
			Option.gen(function* () {
				const form = yield* composed(`${capitalized}Form${index === 0 ? "" : String(index + 1)}`)
				const choices = Arr.flatMap(alternative.encoding, ({ contentType, target }) => {
					if (target.kind !== "property" || contentType.length < 2) {
						return []
					}

					const key = partKeys.get(target.name)

					return key === undefined ? [] : [[target.name, key] as const]
				})
				const contentTypes = yield* Option.all(
					Arr.map(choices, ([part, key]) =>
						Option.map(
							composed(`${form}${Str.capitalize(key)}ContentType`),
							(alias) => [part, alias] as const
						)
					)
				)

				return [alternative.mediaType, { contentTypes: new Map(contentTypes), form }] as const
			})
		)
	)

	return Option.gen(function* () {
		return {
			bodies: yield* composed(`${capitalized}Bodies`),
			builder: identifier,
			events: yield* composed(`${identifier}Events`),
			forms: new Map(yield* formNames),
			input: yield* composed(`${capitalized}Input`),
			media: yield* composed(`${identifier}Media`),
			meta: yield* composed(`${identifier}Meta`),
			security: yield* composed(`${identifier}Security`)
		}
	})
}

/** Every name an api module declares for one primary command, in one list. */
export const apiNameList = (names: ApiNames): readonly SafeIdentifier[] => [
	names.builder,
	names.meta,
	names.media,
	names.security,
	names.events,
	names.input,
	names.bodies,
	...Arr.flatMap([...names.forms.values()], ({ contentTypes, form }) => [
		form,
		...contentTypes.values()
	])
]

/** The first `<base><n>` for `n >= 2` that `admit` admits (design D-NAME1: fold plus a numeric suffix). */
const firstSuffixed = <Name>(
	base: string,
	admit: (candidate: string) => Option.Option<Name>
): Name => {
	for (let index = 2; ; index += 1) {
		const admitted = admit(`${base}${index}`)
		if (Option.isSome(admitted)) {
			return admitted.value
		}
	}
}

/**
 * The first free `<base><n>` for `n >= 2` (design D-NAME1: fold plus a numeric suffix).
 */
const suffixed = (base: string, taken: (candidate: string) => boolean): string =>
	firstSuffixed(
		base,
		Option.liftPredicate((candidate: string) => !taken(candidate))
	)

/** The members of an operation's `Input` type no parameter takes: its body and its body's content type. */
const reservedInputKeys: readonly string[] = ["body", "contentType"]

/**
 * Each parameter's key in its operation's `Input` type, in parameter order: the wire name folded to camel case, renamed
 * by numeric suffix on a repeat. `body` and `contentType` are reserved. Keys never depend on flag spelling, so an
 * author-config rename leaves the `api/` layer unchanged.
 */
const inputKeysOf = (parameters: readonly Parameter[]): readonly string[] => {
	const taken = new Set(reservedInputKeys)

	return Arr.map(parameters, (parameter) => {
		const folded = foldIdentifier(parameter.wireName, "camel")
		const base = Result.isSuccess(folded) ? folded.success.name : "parameter"
		const key = taken.has(base) ? suffixed(base, (candidate) => taken.has(candidate)) : base
		taken.add(key)

		return key
	})
}

/**
 * The first free `<base><n>` for `n >= 2` that is a SafeIdentifier (design D-NAME1). A digit after a SafeIdentifier
 * keeps it identifier-shaped and no reserved word ends in one, so every candidate is one, and the name is the one
 * `suffixed` gives.
 */
export const suffixedIdentifier = (
	base: SafeIdentifier,
	taken: (candidate: string) => boolean
): SafeIdentifier =>
	suffixedAdmitted(base, (free) => Option.liftPredicate(free, (name) => !taken(name)))

/**
 * What `admit` gives the first `<base><n>` for `n >= 2` it admits, each candidate a SafeIdentifier (design D-NAME1).
 */
export const suffixedAdmitted = <Admitted>(
	base: SafeIdentifier,
	admit: (candidate: SafeIdentifier) => Option.Option<Admitted>
): Admitted =>
	firstSuffixed(base, (candidate) =>
		Option.flatMap(Option.liftPredicate(candidate, isSafeIdentifier), admit)
	)

const byName = Order.mapInput(Order.String, (flag: { readonly name: string }) => flag.name)

type Severity = "notice" | "refusal"

/**
 * A document and an RFC 6901 pointer, as a diagnostic's `related` entry.
 */
interface Site {
	readonly document: string
	readonly pointer: string
}

/**
 * What a finding cites: a section of its line's specification page, by its anchor, or the author config, the document
 * that holds the finding.
 */
type Citation = { readonly anchor: string; readonly kind: "spec" } | { readonly kind: "config" }

const spec = (anchor: string): Citation => ({ anchor, kind: "spec" })

/**
 * The rows the names plan reports under, each with what it cites: a spec row's section, the author config for its
 * own row. One closed table, so every finding's citation is its row's and a row the table does not hold does not
 * compile.
 */
const rowSections = {
	"CFG-1": { kind: "config" },
	"FMT-05": spec("data-type-format"),
	"OPR-06": spec("operation-object"),
	"PRM-01": spec("parameter-object"),
	"PRM-02": spec("parameter-object"),
	"RQB-03": spec("request-body-object"),
	"SSC-01": spec("security-scheme-object"),
	"TAG-02": spec("tag-object"),
	"TAG-06": spec("tag-object")
} as const satisfies Record<string, Citation>

/** A row the names plan reports under. */
export type Row = keyof typeof rowSections

/** A finding's code: its row and the rule within it, printed `<row>/<rule>`. */
export interface Code {
	readonly row: Row
	readonly rule: string
}

export const code = (row: Row, rule: string): Code => ({ row, rule })

/**
 * A diagnostic before decoding; `citation` is what its row cites.
 */
export interface Finding {
	readonly advice: Advice
	readonly citation: Citation
	readonly code: string
	readonly document: string
	readonly element: string
	readonly message: string
	readonly pointer: string
	readonly related: readonly Site[]
	readonly scope: DiagnosticScope
	readonly severity: Severity
}

/**
 * How an operation's finding is reported: its advice, its pointer, the other places it concerns (none for most), the
 * reach of its scope, the whole operation or one element of it, and its severity. A refusal of the whole operation
 * refuses it.
 */
interface ReportOptions {
	readonly advice: Advice
	readonly pointer: string
	readonly related: readonly Site[]
	readonly scope: "element" | "operation"
	readonly severity: Severity
}

/**
 * Accumulates the plan's findings. A refusal at `operation` scope marks the operation refused.
 */
export interface Collector {
	readonly findings: readonly Finding[]
	readonly folded: (
		operation: Operation,
		row: Row,
		element: string,
		pointer: string,
		notes: readonly FoldNote[]
	) => void
	readonly refused: ReadonlySet<Operation>
	readonly report: (
		operation: Operation,
		code: Code,
		element: string,
		message: string,
		options: ReportOptions
	) => void
	readonly unmatched: (pointer: string, message: string) => void
}

export const siteOf = (operation: Operation, pointer: string): Site => ({
	document: operation.origin.document,
	pointer
})

/**
 * A collector whose unmatched-override findings are notices, or `document` refusals under
 * `--strict` (design D-AD11, R16).
 */
export const makeCollector = (configDocument: string, strict: boolean): Collector => {
	const findings: Finding[] = []
	const refused = new Set<Operation>()
	const report: Collector["report"] = (operation, cited, element, message, options) => {
		const { scope, severity } = options
		if (severity === "refusal" && scope === "operation") {
			refused.add(operation)
		}

		findings.push({
			advice: options.advice,
			citation: rowSections[cited.row],
			code: `${cited.row}/${cited.rule}`,
			document: operation.origin.document,
			element,
			message,
			pointer: options.pointer,
			related: options.related,
			scope:
				scope === "operation"
					? { _tag: "operation", operation: operationOf(operation) }
					: { _tag: "operationElement", operation: operationOf(operation) },
			severity
		})
	}

	return {
		findings,
		folded: (operation, row, element, pointer, notes) => {
			if (notes.length > 0) {
				report(
					operation,
					code(row, "folded"),
					element,
					"The fold added a fixed prefix or suffix.",
					{ advice: plainAdvice, pointer, related: [], scope: "element", severity: "notice" }
				)
			}
		},
		refused,
		report,
		unmatched: (pointer, message) => {
			findings.push({
				advice: plainAdvice,
				citation: rowSections["CFG-1"],
				code: "CFG-1/unmatched-override",
				document: configDocument,
				element: "Author config",
				message,
				pointer,
				related: [],
				scope: documentScope,
				severity: strict ? "refusal" : "notice"
			})
		}
	}
}

/**
 * A flag before identifiers are assigned; `pointer` is the parameter or media alternative.
 */
export interface DraftFlag {
	readonly boolean: boolean
	readonly name: string
	readonly notes: readonly FoldNote[]
	readonly pointer: string
	readonly source: FlagSource
}

export interface DraftPositional {
	readonly input: ParameterInput
	readonly name: string
	readonly notes: readonly FoldNote[]
	readonly parameter: Parameter
	readonly pointer: string
}

/** A parameter's draft: its positional, for a path parameter, or its flag and what the operator gives for it. */
type DraftParameter =
	| { readonly _tag: "Flag"; readonly flag: DraftFlag; readonly input: ParameterInput }
	| { readonly _tag: "Positional"; readonly positional: DraftPositional }

/**
 * One parameter of a drafted command and its `Input` key, as `PlannedParameter` holds it: its constant, or its
 * draft, the very positional or flag `Draft` holds.
 */
type DraftedParameter =
	| Extract<PlannedParameter, { readonly _tag: "Constant" }>
	| {
			readonly _tag: "Positional"
			readonly key: string
			readonly parameter: Parameter
			readonly positional: DraftPositional
	  }
	| {
			readonly _tag: "Flag"
			readonly flag: DraftFlag
			readonly input: ParameterInput
			readonly key: string
			readonly parameter: Parameter
	  }

/**
 * One operation's draft. `parameters` are its parameters in parameter order, each but one whose drafting is refused,
 * which refuses the operation, so every planned command's are all of its operation's.
 */
export interface Draft {
	readonly constants: readonly PlannedConstant[]
	readonly flags: readonly DraftFlag[]
	readonly parameters: readonly DraftedParameter[]
	readonly positionals: readonly DraftPositional[]
}

/**
 * What flag drafting reads: the store's `$defs`, the credential flags every command must avoid,
 * and the OpenAPI line, which decides whether a read-only body property is offered (S30-31).
 */
export interface DraftContext {
	readonly collector: Collector
	readonly credentialFlags: ReadonlySet<string>
	readonly defs: JsonObject
	readonly line: SpecLine
}

interface Subject {
	readonly operation: Operation
	readonly site: OverrideSite
}

/**
 * What a body owner writes: a body field at its RFC 6901 pointer relative to the body root (`field`), its collision
 * resolvable by a rename (`renamable`) or split by a reason no field rename resolves (`split`, the refusal then hints
 * only a skip); or a part, which names no field (`part`).
 */
type OwnedField =
	| { readonly kind: "field"; readonly pointer: string; readonly split: Split }
	| { readonly kind: "part" }

type Split = { readonly kind: "renamable" } | { readonly kind: "split"; readonly reason: string }

/**
 * `pointer` is the parameter or media alternative; a body owner also names what it writes. A positional owns its
 * metavar: `--describe` keys positionals and flags in one object, so a metavar equal to a flag name collides
 * (design 4.4, FU:CF).
 */
type Owner =
	| { readonly hint: string; readonly kind: "parameter" | "positional"; readonly pointer: string }
	| {
			readonly field: OwnedField
			readonly hint: string
			readonly kind: "body"
			readonly pointer: string
	  }

/** The owner of a body field at `field` a rename can separate. */
const fieldOwner = (hint: string, pointer: string, field: string): Owner => ({
	field: { kind: "field", pointer: field, split: { kind: "renamable" } },
	hint,
	kind: "body",
	pointer
})

type Owners = Map<string, Owner[]>

const addOwner = (owners: Owners, name: string, owner: Owner): void => {
	owners.getOrInsertComputed(name, () => []).push(owner)
}

const parameterHint = (site: OverrideSite, key: string): string =>
	`${site.configKey}.parameters[${jsonText(key)}].flag`

const draftParameter = (
	subject: Subject,
	context: DraftContext,
	parameter: Parameter,
	overrides: readonly ParameterOverride[]
): Option.Option<DraftParameter> => {
	const { operation, site } = subject
	const { collector } = context
	const { pointer } = parameter.origin
	const hint = parameterHint(site, overrideKeyOf(overrides, parameter))
	if (overrides.length > 1) {
		collector.report(
			operation,
			code("CFG-1", "ambiguous-override"),
			"Parameter",
			"Several overrides name this header.",
			{ advice: advised(hint), pointer, related: [], scope: "operation", severity: "refusal" }
		)

		return Option.none()
	}

	const name = parameterName(overrides, parameter)
	if (Result.isFailure(name)) {
		collector.report(
			operation,
			code("PRM-02", "empty-name"),
			"Parameter",
			"The parameter name folds to nothing.",
			{ advice: advised(hint), pointer, related: [], scope: "operation", severity: "refusal" }
		)

		return Option.none()
	}

	const { name: flag, notes } = name.success
	const input = parameterInput(context.defs, context.line, parameter)
	if (parameter.location === "path") {
		return Option.some<DraftParameter>({
			_tag: "Positional",
			positional: { input, name: flag, notes, parameter, pointer }
		})
	}

	const source: FlagSource = { _tag: "Parameter", input, parameter, pointer }
	const boolean = input._tag === "Boolean"

	return Option.some<DraftParameter>({
		_tag: "Flag",
		flag: { boolean, name: flag, notes, pointer, source },
		input
	})
}

const draftParameters = (subject: Subject, context: DraftContext, owners: Owners): Draft => {
	const { operation, site } = subject
	const constants: PlannedConstant[] = []
	const flags: DraftFlag[] = []
	const parameters: DraftedParameter[] = []
	const positionals: DraftPositional[] = []
	const used = new Set<ParameterOverride>()
	for (const [parameter, key] of Arr.zip(operation.parameters, inputKeysOf(operation.parameters))) {
		const overrides = overridesFor(site.override, parameter)
		for (const named of overrides) {
			used.add(named)
		}

		const constant = constantOf(context.defs, parameter)
		if (Option.isSome(constant)) {
			constants.push({ _tag: "Parameter", parameter, value: constant.value })
			parameters.push({ _tag: "Constant", key, parameter, value: constant.value })
			context.collector.report(
				operation,
				code("PRM-01", "constant"),
				"Parameter",
				"The parameter admits one value, so the request sends it and no flag reads one.",
				{
					advice: plainAdvice,
					pointer: parameter.origin.pointer,
					related: [],
					scope: "element",
					severity: "notice"
				}
			)
			continue
		}

		const found = draftParameter(subject, context, parameter, overrides)
		if (Option.isNone(found)) {
			continue
		}

		const hint = parameterHint(site, overrideKeyOf(overrides, parameter))
		switch (found.value._tag) {
			case "Positional": {
				const { positional } = found.value
				if (!Arr.some(positionals, (known) => known.name === positional.name)) {
					addOwner(owners, positional.name, {
						hint,
						kind: "positional",
						pointer: positional.pointer
					})
				}

				positionals.push(positional)
				parameters.push({ _tag: "Positional", key, parameter, positional })
				break
			}
			case "Flag": {
				const { flag, input } = found.value
				flags.push(flag)
				parameters.push({ _tag: "Flag", flag, input, key, parameter })

				const owner: Owner = { hint, kind: "parameter", pointer: flag.pointer }
				addOwner(owners, flag.name, owner)
				if (flag.boolean) {
					addOwner(owners, `no-${flag.name}`, owner)
				}
				break
			}
		}
	}

	for (const named of site.override.parameters) {
		if (!used.has(named)) {
			context.collector.unmatched(
				`${site.configPointer}/parameters/${escapeToken(overrideKey(named))}`,
				"The operation has no such parameter."
			)
		}
	}

	return { constants, flags, parameters, positionals }
}

interface Merged {
	readonly flag: BodyFlag
	readonly pointer: string
	readonly readings: [BodyReading, ...BodyReading[]]
}

const sameFlag = (left: BodyFlag, right: BodyFlag): boolean =>
	left.pointer === right.pointer && left.kind === right.kind && left.repeated === right.repeated

/** `--part` is the whole input of a positional body (HT:B15), so it is never renamed. */
const isWholeBody = (kind: BodyFlagKind): boolean =>
	kind === "body" || kind === "body-file" || kind === "part"

/**
 * A skipped property's notice. A multipart body has no whole-body flag, so a part whose name
 * folds to nothing is not reachable at all.
 */
const skippedNotice = (skipped: SkippedProperty, multipart: boolean): string => {
	if (skipped.reason === "UnsupportedPart") {
		return `The multipart part at ${skipped.pointer} has no flag; its shape is not supported.`
	}

	return multipart
		? `The multipart part at ${skipped.pointer} has no flag and is not reachable; a multipart body has no --body or --body-file.`
		: `The property at ${skipped.pointer} has no flag; --body and --body-file reach it.`
}

/** A body field flag collision is resolved by renaming the field's flag, or by skipping the operation. */
const fieldHint = (site: OverrideSite, field: string): string =>
	`Rename the flag with ${site.configKey}.fields[${jsonText(field)}].flag, or skip the operation with ${site.configKey}.skip.`

const kindOf = (flag: BodyFlag): string => (flag.repeated ? `repeated ${flag.kind}` : flag.kind)

/**
 * One body field that is a different kind of flag in two media alternatives (a plain value in one,
 * a file part in another) keeps one name: fields[...].flag renames it in every alternative.
 */
const splitReason = (field: string, left: Merged, right: BodyFlag, media: string): string =>
	` The body field ${field} is a ${kindOf(left.flag)} flag in ${Arr.join(readingMedia(left.readings), ", ")} and a ${kindOf(right)} flag in ${media}. A rename cannot separate them: fields[...].flag renames the field in every media type.`

/**
 * The hint for a collision that only skipping the operation resolves.
 */
export const skipHint = (site: OverrideSite): string =>
	`Skip the operation with ${site.configKey}.skip.`

/**
 * A field flag takes its configured name, verbatim: the config decoder admits only fold-shaped
 * names. The config is never inferred.
 */
const renamed = (site: OverrideSite, flag: BodyFlag): BodyFlag =>
	isWholeBody(flag.kind)
		? flag
		: Option.match(Record.get(site.override.fields, flag.pointer), {
				onNone: () => flag,
				onSome: (configured) => ({ ...flag, name: configured.flag, notes: [] })
			})

interface DraftedOption {
	readonly choices: readonly string[]
	readonly media: string[]
	readonly part: string
	readonly pointer: string
	readonly rule: string
}

const sameChoices = (left: readonly string[], right: readonly string[]): boolean =>
	left.length === right.length && Arr.every(left, (choice, index) => choice === right[index])

/**
 * The `--<part>-content-type` choice flag of each multipart part whose Encoding `contentType`
 * lists several concrete media types (design 6.3, ENC-10): named after the part flag, so renaming
 * the part flag renames it, and offered over the listed types with no default. Alternatives that
 * list the same types share it; a part listing other types elsewhere collides on the name.
 */
const draftContentTypes = (
	subject: Subject,
	parts: readonly Merged[],
	owners: Owners
): readonly DraftFlag[] => {
	const { operation, site } = subject
	const drafted = new Map<string, DraftedOption>()
	for (const { flag, readings } of parts) {
		for (const alternative of bodyAlternatives(operation)) {
			if (
				alternative.codec !== "multipart" ||
				Option.isNone(readingOf(readings, alternative.mediaType))
			) {
				continue
			}

			const found = Arr.findFirst(
				alternative.encoding,
				(candidate) =>
					candidate.target.kind === "property" &&
					formatPointer([candidate.target.name]) === flag.pointer
			)
			if (Option.isNone(found)) {
				continue
			}

			const rule = found.value
			const choices = rule.contentType
			if (
				rule.nesting._tag !== "Flat" ||
				choices.length < 2 ||
				Arr.some(choices, Str.includes("*"))
			) {
				continue
			}

			const name = `${flag.name}-content-type`
			const { pointer } = alternative.origin
			const known = drafted.get(name)
			if (known === undefined) {
				const hint = fieldHint(site, flag.pointer)
				addOwner(owners, name, fieldOwner(hint, pointer, flag.pointer))
				drafted.set(name, {
					choices,
					media: [alternative.mediaType],
					part: flag.pointer,
					pointer,
					rule: rule.origin.pointer
				})
			} else if (known.part === flag.pointer && sameChoices(known.choices, choices)) {
				known.media.push(alternative.mediaType)
			} else {
				const hint = fieldHint(site, flag.pointer)
				addOwner(owners, name, fieldOwner(hint, pointer, flag.pointer))
			}
		}
	}

	return Arr.map([...drafted], ([name, option]): DraftFlag => ({
		boolean: false,
		name,
		notes: [],
		pointer: option.pointer,
		source: {
			_tag: "PartOption",
			media: option.media,
			option: { choices: option.choices, kind: "content-type" },
			part: option.part,
			pointer: option.rule
		}
	}))
}

interface DraftedHeader {
	readonly header: EncodingHeader
	readonly input: ParameterInput
	readonly media: string[]
	readonly notes: readonly FoldNote[]
	readonly part: string
	readonly pointer: string
	readonly rule: string
}

/**
 * A part header flag collision: the part flag's rename renames it. The config key for the Encoding
 * header itself is not settled yet, so the hint names the header's pointer.
 */
const headerHint = (site: OverrideSite, part: string, header: string): string =>
	`Rename the part flag with ${site.configKey}.fields[${jsonText(part)}].flag (no config key renames the Encoding header at ${header} yet), or skip the operation with ${site.configKey}.skip.`

/**
 * One `--<part>-<header>` flag per declared header of each multipart part's Encoding rule (design
 * 6.3, ENC-03): named after the part flag and the header name folded, typed as a header parameter
 * is, so a boolean header is negatable. Alternatives that declare the same header on the same part,
 * written in one form (a style's text, or content's document) and given as one input, share it;
 * any other owner of the name collides.
 */
const draftPartHeaders = (
	subject: Subject,
	context: DraftContext,
	parts: readonly Merged[],
	owners: Owners
): readonly DraftFlag[] => {
	const { operation, site } = subject
	const drafted = new Map<string, DraftedHeader>()
	for (const { flag, readings } of parts) {
		for (const alternative of bodyAlternatives(operation)) {
			if (
				alternative.codec !== "multipart" ||
				Option.isNone(readingOf(readings, alternative.mediaType))
			) {
				continue
			}

			const found = Arr.findFirst(
				alternative.encoding,
				(candidate) =>
					candidate.target.kind === "property" &&
					formatPointer([candidate.target.name]) === flag.pointer
			)
			if (Option.isNone(found) || found.value.nesting._tag !== "Flat") {
				continue
			}

			const rule = found.value
			for (const header of rule.headers) {
				const at = `${rule.origin.pointer}/headers/${escapeToken(header.name)}`
				const hint = headerHint(site, flag.pointer, at)
				const folded = foldKebab(header.name)
				if (Result.isFailure(folded)) {
					context.collector.report(
						operation,
						code("RQB-03", "empty-name"),
						"Request body",
						`The multipart part header ${header.name} folds to no flag name.`,
						{
							advice: advised(hint),
							pointer: at,
							related: [],
							scope: "operation",
							severity: "refusal"
						}
					)
					continue
				}

				const name = `${flag.name}-${folded.success.name}`
				const { pointer } = alternative.origin
				const owner = fieldOwner(hint, pointer, flag.pointer)
				const input = parameterInput(context.defs, context.line, { ...header, location: "header" })
				const known = drafted.get(name)
				if (
					known !== undefined &&
					known.part === flag.pointer &&
					known.header.name === header.name &&
					known.header.serialization.kind === header.serialization.kind &&
					sameInput(known.input, input)
				) {
					known.media.push(alternative.mediaType)
					continue
				}

				addOwner(owners, name, owner)
				if (known !== undefined) {
					continue
				}

				if (input._tag === "Boolean") {
					addOwner(owners, `no-${name}`, owner)
				}

				drafted.set(name, {
					header,
					input,
					media: [alternative.mediaType],
					notes: folded.success.notes,
					part: flag.pointer,
					pointer,
					rule: at
				})
			}
		}
	}

	return Arr.map([...drafted], ([name, option]): DraftFlag => ({
		boolean: option.input._tag === "Boolean",
		name,
		notes: option.notes,
		pointer: option.pointer,
		source: {
			_tag: "PartOption",
			media: option.media,
			option: { header: option.header, input: option.input, kind: "header" },
			part: option.part,
			pointer: option.rule
		}
	}))
}

/**
 * Every media alternative's body flags merged by name, each with its reading under every
 * alternative it applies to, with the part option and header flags of its multipart parts, and
 * the body members each alternative sends as constants. `--part` is no reserved name, so a field
 * or parameter flag of that name collides with it rather than shadowing it; the flag cannot be
 * renamed, so only a skip resolves it.
 */
const draftBody = (
	subject: Subject,
	context: DraftContext,
	owners: Owners
): Effect.Effect<Pick<Draft, "constants" | "flags">> =>
	Effect.gen(function* draft() {
		const { operation, site } = subject
		const { collector } = context
		const constants: PlannedConstant[] = []
		const merged = new Map<string, Merged>()
		const fields = new Set<string>()
		const passwordArrays = new Set<string>()
		for (const alternative of bodyAlternatives(operation)) {
			const { pointer } = alternative.origin
			const flattened = flattenBody(context.defs, alternative, context.line)
			if (Result.isFailure(flattened)) {
				return yield* Effect.die(flattened.failure)
			}

			for (const constant of flattened.success.constants) {
				constants.push({
					_tag: "Body",
					alternative,
					pointer: constant.pointer,
					value: constant.value
				})
			}

			for (const skipped of flattened.success.skipped) {
				collector.report(
					operation,
					code("RQB-03", "unnamed-property"),
					"Request body",
					skippedNotice(skipped, alternative.codec === "multipart"),
					{ advice: plainAdvice, pointer, related: [], scope: "element", severity: "notice" }
				)
			}

			for (const found of flattened.success.passwordArrays) {
				if (!passwordArrays.has(found.schemaPointer)) {
					passwordArrays.add(found.schemaPointer)
					collector.report(
						operation,
						code("FMT-05", "password-array"),
						"Request body",
						`The property at ${found.pointer} is an array of password strings and has no flag.`,
						{
							advice: advised(
								"Send it in a --body-file document, which keeps the values out of argv."
							),
							pointer: found.schemaPointer,
							related: [],
							scope: "element",
							severity: "refusal"
						}
					)
				}
			}

			for (const found of flattened.success.flags) {
				const flag = renamed(site, found)
				fields.add(flag.pointer)

				const reading: BodyReading = { alternative, encoding: found.encoding, facts: found.facts }
				const known = merged.get(flag.name)
				if (known === undefined) {
					merged.set(flag.name, { flag, pointer, readings: [reading] })
				} else if (sameFlag(known.flag, flag)) {
					known.readings.push(reading)
				} else if (known.flag.pointer === flag.pointer) {
					const split = splitReason(flag.pointer, known, flag, alternative.mediaType)
					const hint = skipHint(site)
					addOwner(owners, flag.name, {
						field: {
							kind: "field",
							pointer: flag.pointer,
							split: { kind: "split", reason: split }
						},
						hint,
						kind: "body",
						pointer
					})
				} else {
					const hint = fieldHint(site, flag.pointer)
					addOwner(owners, flag.name, fieldOwner(hint, pointer, flag.pointer))
				}
			}
		}

		for (const field of Record.keys(site.override.fields)) {
			if (!fields.has(field)) {
				collector.unmatched(
					`${site.configPointer}/fields/${escapeToken(field)}`,
					"The operation's request body has no field flag at this pointer."
				)
			}
		}

		const options = draftContentTypes(subject, [...merged.values()], owners)
		const headers = draftPartHeaders(subject, context, [...merged.values()], owners)
		const fieldFlags = Arr.map([...merged.values()], ({ flag, pointer, readings }): DraftFlag => {
			const boolean = flag.kind === "boolean" && !flag.repeated
			if (flag.kind === "part") {
				addOwner(owners, flag.name, {
					field: { kind: "part" },
					hint: skipHint(site),
					kind: "body",
					pointer
				})
			}

			if (!isWholeBody(flag.kind)) {
				const owner = fieldOwner(fieldHint(site, flag.pointer), pointer, flag.pointer)
				addOwner(owners, flag.name, owner)
				if (boolean) {
					addOwner(owners, `no-${flag.name}`, owner)
				}
			}

			const source: FlagSource = {
				_tag: "Body",
				kind: flag.kind,
				pointer: isWholeBody(flag.kind)
					? operation.body._tag !== "NoBody"
						? operation.body.body.origin.pointer
						: pointer
					: flag.schemaPointer,
				readings,
				repeated: flag.repeated,
				wireName: flag.pointer
			}

			return { boolean, name: flag.name, notes: flag.notes, pointer, source }
		})

		return { constants, flags: [...fieldFlags, ...options, ...headers] }
	})

/** The body field an owner writes, none for a parameter, a positional or a part. */
const ownedFieldOf = (owner: Owner): Option.Option<string> =>
	owner.kind === "body" && owner.field.kind === "field"
		? Option.some(owner.field.pointer)
		: Option.none()

const ownerRank: Readonly<Record<Owner["kind"], number>> = { body: 2, parameter: 1, positional: 0 }

const positionalFirst = Order.mapInput(Order.Number, (owner: Owner) => ownerRank[owner.kind])

/**
 * Refuses each name more than one owner claims, and each reserved or credential name a flag takes:
 * those are flags, so a positional alone may use one as its metavar.
 */
const checkFlags = (subject: Subject, context: DraftContext, owners: Owners): void => {
	const { operation } = subject
	for (const [name, list] of owners) {
		const reserved =
			Arr.some(list, (owner) => owner.kind !== "positional") &&
			(reservedFlagNames.has(name) || context.credentialFlags.has(name))
		const [primary, ...rest] = Arr.sort(list, positionalFirst)
		if (primary === undefined || (rest.length === 0 && !reserved)) {
			continue
		}

		const isParameter = primary.kind !== "body"
		const summary =
			primary.kind === "positional"
				? `The positional ${name} collides with the flag --${name}.`
				: `The flag --${name} collides with another flag or a reserved name.`
		const related = Arr.map(
			Arr.filter(
				[...new Set(Arr.map(rest, (owner) => owner.pointer))],
				(pointer) => pointer !== primary.pointer
			),
			(pointer) => siteOf(operation, pointer)
		)
		const fields = [...new Set(Arr.flatMap(list, (owner) => Option.toArray(ownedFieldOf(owner))))]
		const named = fields.length === 0 ? "" : ` Body fields: ${Arr.join(fields, ", ")}.`
		const split = Arr.findFirst(list, (owner) =>
			owner.kind === "body" && owner.field.kind === "field" && owner.field.split.kind === "split"
				? Option.some({ hint: owner.hint, reason: owner.field.split.reason })
				: Option.none()
		)
		context.collector.report(
			operation,
			code(isParameter ? "PRM-02" : "RQB-03", "flag-collision"),
			isParameter ? "Parameter" : "Request body",
			`${summary}${named}${Option.match(split, { onNone: () => "", onSome: ({ reason }) => reason })}`,
			{
				advice: split.pipe(
					Option.match({ onNone: () => primary.hint, onSome: ({ hint }) => hint }),
					advised
				),
				pointer: primary.pointer,
				related,
				scope: "operation",
				severity: "refusal"
			}
		)
	}
}

const orderPositionals = (
	subject: Subject,
	context: DraftContext,
	positionals: readonly DraftPositional[]
): readonly DraftPositional[] => {
	const { operation, site } = subject
	const order = expressionsOf(operation.key.path)
	const rank = (positional: DraftPositional): number => {
		const index = order.indexOf(positional.parameter.wireName)

		return index === -1 ? order.length : index
	}
	const sorted = Arr.sort(positionals, Order.mapInput(Order.Number, rank))
	const seen = new Map<string, DraftPositional>()
	for (const positional of sorted) {
		const first = seen.get(positional.name)
		if (first === undefined) {
			seen.set(positional.name, positional)
			continue
		}

		context.collector.report(
			operation,
			code("PRM-02", "flag-collision"),
			"Parameter",
			`The positional ${positional.name} collides.`,
			{
				advice: advised(parameterHint(site, `path:${positional.parameter.wireName}`)),
				pointer: positional.pointer,
				related: [siteOf(operation, first.pointer)],
				scope: "operation",
				severity: "refusal"
			}
		)
	}

	return sorted
}

/**
 * Drafts one operation's positionals (template order), flags (parameters, then every media
 * alternative's body flags merged by name) and parameters (parameter order), refusing at `operation`
 * scope any two flags that share a name or a boolean's `no-` negation, any flag equal to a reserved
 * or credential flag name (design 4.4 first collision row), and any positional whose metavar equals
 * a flag name. A property whose name folds to nothing is a notice.
 */
export const draftFlags = (subject: Subject, context: DraftContext): Effect.Effect<Draft> =>
	Effect.gen(function* draft() {
		const owners: Owners = new Map()
		const parameters = draftParameters(subject, context, owners)
		const body = yield* draftBody(subject, context, owners)
		checkFlags(subject, context, owners)

		return {
			constants: [...parameters.constants, ...body.constants],
			flags: Arr.sort([...parameters.flags, ...body.flags], byName),
			parameters: parameters.parameters,
			positionals: orderPositionals(subject, context, parameters.positionals)
		}
	})

export const isWholeBodyFlag = (flag: DraftFlag): boolean =>
	flag.source._tag === "Body" && isWholeBody(flag.source.kind)
