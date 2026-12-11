import { jsonText } from "@bjornpagen/grizzle-text/utf8"
import {
	Array as Arr,
	Data,
	Effect,
	Number as Num,
	Option,
	Order,
	Record,
	Result,
	String as Str
} from "effect"
import {
	bodySelection,
	buildsParameter,
	encodesByKey,
	formParts,
	isRange,
	mixedParts
} from "#emit/api.ts"
import type { BodySelection, FormPart, NestedFormPart, PartHeader, PartKeying } from "#emit/api.ts"
import { type CommandProse, operationHelp } from "#emit/help.ts"
import type { HelpBodyField, HelpFlag, HelpPartOption } from "#emit/help.ts"
import type { EmittedFile } from "#emit/package.ts"
import {
	importedOnly,
	inferred,
	param,
	typedParam,
	applied,
	arr,
	arrow,
	bool,
	call,
	dynamicImport,
	fixedMemberName,
	fixedModuleSpecifier,
	fn,
	ident,
	identifierMember,
	isModuleSpecifier,
	member,
	newExpr,
	num,
	obj,
	path,
	piped,
	printModule,
	str,
	typeKeyword,
	typeReadonlyArray
} from "#emit/printer.ts"
import type { Expr, Import, ModuleSpecifier, PrinterError, Statement } from "#emit/printer.ts"
import {
	NameClash,
	type OperationReason,
	operationRules,
	UnknownPrimary,
	UnprintableName,
	UnresolvedSchema,
	UnsupportedBody,
	UnsupportedFlag,
	UnsupportedParameter
} from "#emit/reasons.ts"
import type { AuthorConfig } from "#model/author-config.ts"
import { stripUnsafeText } from "#model/brands.ts"
import type { Diagnostic } from "#model/diagnostic.ts"
import { bodyAlternatives, docsProse } from "#model/entities.ts"
import type { Api, MediaAlternative, Operation, Parameter, ResponseCase } from "#model/entities.ts"
import type { JsonObject } from "#model/json-tree.ts"
import { formatPointer } from "#model/pointer.ts"
import {
	domainSchemasNamespace,
	packageImports,
	rootNamespaceImports,
	rootRenamedImports,
	runtimeNamespaces
} from "#names/domain.ts"
import type { FieldFacts } from "#names/field-facts.ts"
import type { BodyFlagKind, FieldText } from "#names/flatten.ts"
import { isPositionalBody, placeOf } from "#names/flatten.ts"
import {
	fixedIdentifier,
	foldIdentifier,
	type Identifier,
	isIdentifier,
	type SafeIdentifier
} from "#names/fold.ts"
import type {
	ApiNames,
	NamePlan,
	PlannedCommand,
	PlannedFlag,
	PlannedGroup,
	PlannedPositional
} from "#names/index.ts"
import { inputRepeats } from "#names/parameter-input.ts"
import type { ParameterInput } from "#names/parameter-input.ts"
import { readingMedia, readingOf, rootNamespace } from "#names/plan.ts"
import type { BodyReading, FlagSource } from "#names/plan.ts"
import type { RuntimeFlagKey } from "#names/reserved.ts"
import { removesNonconformingDefault } from "#normalize/schemas.ts"
import type { SchemaEdit } from "#normalize/schemas.ts"
import type { FieldEncoding } from "#runtime-src/runtime/input.ts"

/**
 * What the `cli/` layer is emitted from: the normalized `Api`, its name plan, the author config
 * (bin name, environment prefix and the author-owned commands module), every diagnostic of the run so far (help's
 * REFUSED line reads them: normalize's element and field refusals and the plan's own), and the edits normalize
 * recorded deriving the schemas' validation copy, from which help learns the defaults it refused
 * (S30-27). Required: a spec with no refused default passes an empty list, written explicitly.
 */
interface CliEmitInput {
	readonly api: Api
	readonly config: AuthorConfig
	readonly diagnostics: readonly Diagnostic[]
	readonly plan: NamePlan
	readonly validationEdits: readonly SchemaEdit[]
}

/** The reasons that fail `emitCli` whole. */
type PackageReason = NameClash | UnknownPrimary | UnprintableName | UnresolvedSchema

/** The plan, model or author config holds something the `cli/` layer cannot express: no package. */
export class CliEmitError extends Data.TaggedError("CliEmitError")<{
	readonly reason: PackageReason
	readonly subject: string
}> {}

/**
 * One operation the `cli/` layer cannot express: none of its commands is emitted, the rest of the
 * package is, and it is refused once (`CliRefusal`); it never leaves `emitCli`. An SSE body is
 * UnsupportedBody, and so is a multipart body the runtime writer cannot send exactly
 * (`formParts` names why), alone or beside other media; an XML body is opaque `--body-file` bytes,
 * like a binary one, and a text or sequential body is the operator's `--body` text or
 * `--body-file` stream (design 6.3).
 * UnsupportedFlag is a flag with no call-expression form today: an integer field whose width the
 * walk cannot settle, and a required boolean parameter (absent would send `false`).
 * UnsupportedParameter is a parameter the `api/` layer does not build (`buildsParameter`), a
 * boolean path parameter, or a path array before another positional (a repeated argument would take
 * the later ones).
 */
class OperationRefusal extends Data.TaggedError("OperationRefusal")<{
	readonly reason: OperationReason
	readonly subject: string
}> {}

/**
 * An operation-scope refusal, one per refused operation: its commands are not emitted, the rest
 * of the package is. `operation` is the model's operation itself, `reason` its reason's EMT-1 rule and `subject` names
 * the parameter, flag or media type.
 */
export interface CliRefusal {
	readonly operation: Operation
	readonly reason: (typeof operationRules)[OperationReason["_tag"]]
	readonly subject: string
}

/**
 * What `cli/root.ts` exports as `root`, which `main.ts` runs: with a top-level group, `lazy`, a
 * function of the arguments that loads the groups they select (design 4.1 Lazy root); with none,
 * `whole`, the root command itself, as there is no group to load.
 */
export type RootShape = "lazy" | "whole"

/**
 * The emitted `cli/` files, sorted by path; the planned operations partitioned, those whose commands are emitted in
 * model order and the refused ones, each once, in the order of their first commands (the groups' in plan order, then
 * the root's); and the shape of the root `cli/root.ts` exports. An operation the author config skips has no command,
 * so it is in neither part. Every later stage reads the emitted part, so none sees a refused operation.
 */
interface CliEmitOutput {
	readonly emitted: readonly Operation[]
	readonly files: readonly EmittedFile[]
	readonly refusals: readonly CliRefusal[]
	readonly root: RootShape
}

type Entry = readonly [string, Expr]

const refuse = (reason: PackageReason, subject: string) => new CliEmitError({ reason, subject })

const refuseOperation = (reason: OperationReason, subject: string) =>
	new OperationRefusal({ reason, subject })

const identifier = (name: string): Effect.Effect<Identifier, CliEmitError> =>
	isIdentifier(name) ? Effect.succeed(name) : Effect.fail(refuse(new UnprintableName(), name))

const specifier = (
	value: string,
	reason: PackageReason
): Effect.Effect<ModuleSpecifier, CliEmitError> =>
	isModuleSpecifier(value) ? Effect.succeed(value) : Effect.fail(refuse(reason, value))

const flags = path("flags")

/** A runtime flag's config entry, under the key the names plan holds for it (`runtimeFlagKeys`). */
const runtimeEntry = (key: RuntimeFlagKey, flag: Expr): Entry => [key, flag]

/** A runtime flag's value in the handler, read under its config key. */
const runtimeFlag = (key: RuntimeFlagKey): Expr => member(flags, fixedMemberName(key))

const isWholeBody = (flag: PlannedFlag): boolean =>
	flag.source._tag === "Body" &&
	(flag.source.kind === "body" || flag.source.kind === "body-file" || flag.source.kind === "part")

const isPartFlag = (flag: PlannedFlag): boolean =>
	flag.source._tag === "Body" && flag.source.kind === "part"

const isFieldFlag = (flag: PlannedFlag): boolean =>
	flag.source._tag === "Body" && !isWholeBody(flag)

/** A description as a printed string, or none when sanitizing leaves no text. */
const describedBy = (description: string): Option.Option<Expr> => {
	const text = stripUnsafeText(description)

	return Str.isEmpty(text) ? Option.none() : Option.some(str(text))
}

/**
 * The step that sets a flag's or argument's help text (`combinator` is `Flag.withDescription` or
 * `Argument.withDescription`) from the first of its prose, or none when it has none or the first has no text.
 */
const descriptionStep = (combinator: string, prose: ReadonlyArray<string>): readonly Expr[] =>
	Arr.head(prose).pipe(
		Option.flatMap(describedBy),
		Option.map((text) => fn(combinator, text)),
		Option.toArray
	)

/**
 * A secret flag's help argument: `Input.secretHelp` of the first of its prose, sanitized, or
 * `Input.secretFileNote` when the property has none with text.
 */
const secretDescription = (prose: ReadonlyArray<string>): Expr =>
	Arr.head(prose).pipe(
		Option.flatMap(describedBy),
		Option.match({
			onNone: () => path("Input.secretFileNote"),
			onSome: (text) => fn("Input.secretHelp", text)
		})
	)

/**
 * Which flag an integer field takes: `int64` (`Input.int64Flag`) when its schema under some media
 * alternative it applies to (its items', for a repeated flag) is `int64` or has a bound outside
 * the safe-integer range (design 4.5), `safe` (`Input.numericFlag`) when every one was read whole,
 * and `unsettled` when one was not (an unreadable node, a `$ref` the store cannot follow, a cycle,
 * or a repeated flag's schema with no `items`), so its width is unknown.
 */
type IntegerWidth = "int64" | "safe" | "unsettled"

const integerWidth = (readings: ReadonlyArray<BodyReading>): IntegerWidth => {
	if (Arr.some(readings, ({ facts }) => facts.int64)) {
		return "int64"
	}

	return Arr.every(readings, ({ facts }) => facts.complete) ? "safe" : "unsettled"
}

type BodyFlagSource = Extract<PlannedFlag["source"], { readonly _tag: "Body" }>

/**
 * Where an operation's builder and meta live: its primary command's `api/` module (design 4.4), as
 * the namespace binding a module calling it imports.
 */
interface Target {
	readonly api: Binding
	readonly names: ApiNames
}

interface CommandContext {
	readonly api: Api
	/** The stored `$defs`, which a multipart body's parts are read from (`formParts`, `mixedParts`). */
	readonly defs: JsonObject
	readonly diagnostics: readonly Diagnostic[]
	readonly domain: NamePlan["domain"]
	/** The author config's environment prefix, which each command's run record reads. */
	readonly envPrefix: string
	readonly plan: NamePlan
	/**
	 * The places (`placeOf`) of the stored schema objects whose `default` normalize refused
	 * (`refusedDefaultsOf`), which help does not show.
	 */
	readonly refusedDefaults: ReadonlySet<string>
	readonly targets: ReadonlyMap<Operation, Target>
}

/** A parameter's prose, its description, then its summary, each where it states it: the first is its help text. */
const parameterDescription = (parameter: Parameter): ReadonlyArray<string> =>
	docsProse(parameter.docs)

/** The notice step of a deprecated parameter's flag or argument (PRM-07); none for any other. */
const deprecation = (parameter: Parameter, combinator: string, name: string): readonly Expr[] =>
	parameter.deprecated ? [fn(combinator, str(name))] : []

/**
 * A positional's constructor and the steps before its count, by its input (design 6.1). The `api/`
 * builder types a boolean path parameter as `boolean`, and an argument is a string, so a boolean
 * has none.
 */
const argumentHead = (input: ParameterInput, name: string): Option.Option<Head> => {
	switch (input._tag) {
		case "Boolean": {
			return Option.none()
		}
		case "Json": {
			return Option.some({
				head: fn("Input.jsonArgument", str(name)),
				steps: [fn("Argument.withMetavar", str("json"))]
			})
		}
		case "Numeric": {
			return Option.some({
				head: fn("Input.numericArgument", str(name), str(input.kind)),
				steps: []
			})
		}
		case "String": {
			return Option.some({ head: fn("Argument.String", str(name)), steps: [] })
		}
	}
}

/**
 * A path parameter's argument. One given once per item takes every later argument, so it must be
 * the last positional.
 */
const positionalEntry = (positional: PlannedPositional, last: boolean) =>
	Effect.gen(function* entry() {
		const { input, parameter } = positional
		const subject = `path:${parameter.wireName}`
		const typed = argumentHead(input, positional.name)
		if (Option.isNone(typed)) {
			return yield* refuseOperation(new UnsupportedParameter(), subject)
		}

		const repeated = inputRepeats(input)
		if (repeated && !last) {
			return yield* refuseOperation(new UnsupportedParameter(), subject)
		}

		const value = piped(typed.value.head, [
			...typed.value.steps,
			...(repeated ? [fn("Argument.atLeast", num(1))] : []),
			...deprecation(parameter, "Input.deprecatedArgument", positional.name),
			...descriptionStep("Argument.withDescription", parameterDescription(parameter))
		])

		return [positional.identifier, value] as const
	})

/**
 * The step that carries a numeric flag's checked text as a `JsonNumber`, so the JSON body or the
 * multipart part sends the operator's digits unchanged (FMT-04).
 */
const asJsonNumber = fn(
	"Flag.map",
	arrow([param(fixedIdentifier("text"))], newExpr(path("Input.JsonNumber"), [path("text")]))
)

/** A flag's or argument's constructor and the steps before its presence wrapper. */
interface Head {
	readonly head: Expr
	readonly steps: readonly Expr[]
}

/** The kind of a body flag that carries one field, not the whole body or a secret file. */
type FieldKind = Exclude<BodyFlagKind, "body" | "body-file" | "part" | "secret-file">

/** A numeric field's flag: its text is checked against its grammar and sent as a `JsonNumber`. */
const numericHead = (flag: PlannedFlag, kind: "integer" | "number"): Head => ({
	head: fn("Input.numericFlag", str(flag.name), str(kind)),
	steps: [asJsonNumber]
})

/**
 * A field flag's constructor and the steps before its presence wrapper, by its kind. An `integer`
 * or `number` field is checked against the same grammar as an `integer` or `number` parameter (an
 * `int64` one as digits by `Input.int64Flag`), never parsed to a JavaScript number; an integer the
 * walk cannot settle a width for is refused. A JSON-valued field takes JSON text, named in help as
 * an object parameter's is, and a multipart `file` part flag carries a path, or `-` for stdin.
 */
const bodyFlagHead = (
	flag: PlannedFlag,
	kind: FieldKind,
	integer: IntegerWidth
): Effect.Effect<Head, OperationRefusal> => {
	switch (kind) {
		case "boolean": {
			return Effect.succeed({ head: fn("Flag.Boolean", str(flag.name)), steps: [] })
		}
		case "file":
		case "string": {
			return Effect.succeed({ head: fn("Flag.String", str(flag.name)), steps: [] })
		}
		case "integer": {
			switch (integer) {
				case "int64": {
					return Effect.succeed({ head: fn("Input.int64Flag", str(flag.name)), steps: [] })
				}
				case "safe": {
					return Effect.succeed(numericHead(flag, "integer"))
				}
				case "unsettled": {
					return Effect.fail(refuseOperation(new UnsupportedFlag(), flag.name))
				}
			}
		}
		case "json": {
			return Effect.succeed({
				head: fn("Input.jsonFlag", str(flag.name)),
				steps: [fn("Flag.withMetavar", str("json"))]
			})
		}
		case "number": {
			return Effect.succeed(numericHead(flag, "number"))
		}
	}
}

/** An encoded file flag's help text: its description, how its value is read, and its content type. */
const fileDescription = (
	prose: ReadonlyArray<string>,
	encoding: FieldEncoding,
	mediaTypes: ReadonlyArray<string>
): string =>
	Arr.join(
		Arr.filter(
			[
				...Option.toArray(Arr.head(prose)),
				`File path, or - for stdin; the ${encoding} encoding is applied for you.`,
				...Arr.head(mediaTypes).pipe(
					Option.map((type) => `Content type: ${type}.`),
					Option.toArray
				)
			],
			Str.isNonEmpty
		),
		" "
	)

/**
 * The transfer encoding of a multipart `file` part flag, from its Encoding rule and never its
 * schema (design 6.3 Multipart transfer encoding): the runtime encodes the file's bytes.
 */
const partEncoding = (
	source: BodyFlagSource,
	alternative: MediaAlternative
): Option.Option<FieldEncoding> =>
	source.kind === "file"
		? Option.flatMap(
				Arr.findFirst(
					alternative.encoding,
					(rule) =>
						rule.target.kind === "property" && formatPointer([rule.target.name]) === source.wireName
				),
				(rule) =>
					rule.contentEncoding === "base64" ? Option.some(rule.contentEncoding) : Option.none()
			)
		: Option.none()

/** A field's text encoding where its text is encoded; none where it travels verbatim. */
const textEncoding = (text: FieldText): Option.Option<FieldEncoding> => {
	switch (text.kind) {
		case "encoded":
			return Option.some(text.encoding)
		case "verbatim":
			return Option.none()
	}
}

/**
 * The encoding the runtime applies to a body flag's file under one reading: a multipart part's
 * transfer encoding (`partEncoding`), or a JSON or form base64 field's text encoding, which the
 * names plan read from its schema (design 6.3 Binary).
 */
const readingEncoding = (
	source: BodyFlagSource,
	reading: BodyReading
): Option.Option<FieldEncoding> =>
	reading.alternative.codec === "multipart"
		? partEncoding(source, reading.alternative)
		: textEncoding(reading.encoding)

/**
 * A field flag's help text: under the first reading, in media order, that encodes the flag's file,
 * that reading's description with how the file is read and its content type; else the first
 * reading's description.
 */
const fieldDescription = (source: BodyFlagSource): ReadonlyArray<string> => {
	const [first] = source.readings

	return Option.match(
		Arr.findFirst(source.readings, (reading) =>
			Option.map(readingEncoding(source, reading), (encoding) => ({
				encoding,
				facts: reading.facts
			}))
		),
		{
			onNone: () => first.facts.prose,
			onSome: ({ encoding, facts }) => [fileDescription(facts.prose, encoding, facts.mediaTypes)]
		}
	)
}

/**
 * A parameter or part header flag's constructor and the steps before its presence wrapper, by its
 * input (design 6.1): a boolean is negatable, JSON input takes JSON text, named json in help, and a
 * number (per item for an input given once per item) is checked against its grammar.
 */
const inputFlagHead = (flag: PlannedFlag, input: ParameterInput): Head => {
	switch (input._tag) {
		case "Boolean": {
			return { head: fn("Flag.Boolean", str(flag.name)), steps: [] }
		}
		case "Json": {
			return {
				head: fn("Input.jsonFlag", str(flag.name)),
				steps: [fn("Flag.withMetavar", str("json"))]
			}
		}
		case "Numeric": {
			return { head: fn("Input.numericFlag", str(flag.name), str(input.kind)), steps: [] }
		}
		case "String": {
			return { head: fn("Flag.String", str(flag.name)), steps: [] }
		}
	}
}

/**
 * Whether a flag is given once per value, so its value is a list, empty when absent; every other
 * flag's value is an Option. A part header repeats when its input does, as a parameter's. Every
 * flag's entry and every read of its value take its cardinality from here.
 */
const repeats = ({ source }: PlannedFlag): boolean => {
	switch (source._tag) {
		case "Body": {
			return source.repeated
		}
		case "Parameter": {
			return inputRepeats(source.input)
		}
		case "PartOption": {
			switch (source.option.kind) {
				case "content-type": {
					return false
				}
				case "header": {
					return inputRepeats(source.option.input)
				}
			}
		}
	}
}

/** An optional flag's presence step: any number of values when it repeats, else an Option. */
const presence = (flag: PlannedFlag): Expr =>
	repeats(flag) ? fn("Flag.atLeast", num(0)) : path("Flag.optional")

type PartOptionSource = Extract<PlannedFlag["source"], { readonly _tag: "PartOption" }>

/**
 * A content type option takes one of the listed values, with no default (ENC-10). A part header
 * option is typed as a header parameter of its schema or content is, and is optional at parse:
 * `Input.partOptions` requires it only when its part is sent (ENC-03).
 */
const partOptionEntry = (flag: PlannedFlag, source: PartOptionSource) => {
	const { option } = source
	switch (option.kind) {
		case "content-type": {
			const choices = arr(Arr.map(option.choices, (choice) => str(choice)))

			return [
				flag.identifier,
				piped(fn("Flag.Literals", str(flag.name), choices), [presence(flag)])
			] as const
		}
		case "header": {
			const { head, steps: carried } = inputFlagHead(flag, option.input)
			const steps = [
				...carried,
				presence(flag),
				...(option.header.deprecated ? [fn("Input.deprecated", str(flag.name))] : [])
			]

			return [flag.identifier, piped(head, steps)] as const
		}
	}
}

/**
 * A multipart `format: password` part is a file part (ruling DR4) whose help reads as the
 * secret-file flag's: `Input.secretPartFlag` carries the `path|-` metavar and the note. A file
 * flag is one when some multipart alternative it applies to reads its part as a password.
 */
const isSecretPart = (source: BodyFlagSource): boolean =>
	source.kind === "file" &&
	Arr.some(
		source.readings,
		({ alternative, facts }) => alternative.codec === "multipart" && facts.password
	)

const secretPartEntry = (flag: PlannedFlag, source: BodyFlagSource): Entry => [
	flag.identifier,
	piped(fn("Input.secretPartFlag", str(flag.name), secretDescription(fieldDescription(source))), [
		presence(flag)
	])
]

type ParameterSource = Extract<PlannedFlag["source"], { readonly _tag: "Parameter" }>

/**
 * A parameter's flag, typed by its input (design 6.1). A required boolean is refused: it has no
 * call-expression form, since absent would send `false`. A deprecated parameter's notice goes
 * outside the presence wrapper, which settles whether the operator gave the flag (PRM-07).
 */
const parameterEntry = (flag: PlannedFlag, source: ParameterSource) => {
	const { input, parameter } = source
	if (parameter.required && input._tag === "Boolean") {
		return Effect.fail(refuseOperation(new UnsupportedFlag(), flag.name))
	}

	const { head, steps: carried } = inputFlagHead(flag, input)
	const given = parameter.required ? [] : [path("Flag.optional")]
	const steps = [
		...carried,
		...(repeats(flag) ? [fn("Flag.atLeast", num(parameter.required ? 1 : 0))] : given),
		...deprecation(parameter, "Input.deprecated", flag.name),
		...descriptionStep("Flag.withDescription", parameterDescription(parameter))
	]

	return Effect.succeed([flag.identifier, piped(head, steps)] as const)
}

/**
 * A body flag's config entry, by its kind: `--body` and `--body-file`; a positional body's
 * `--part` (HT:B15), repeated and kept in invocation order, each a path or `-`; a `format:
 * password` property's secret-file flag (design 13.1 R4), the m3-pw2 helper's, which carries its
 * presence and its help note after the property's sanitized description when it has one; and a
 * field's flag, typed by its kind.
 */
const bodyEntry = (flag: PlannedFlag, source: BodyFlagSource) =>
	Effect.gen(function* entry() {
		const { kind } = source
		switch (kind) {
			case "body": {
				return [flag.identifier, path("Input.bodyFlag")] as const
			}
			case "body-file": {
				return [flag.identifier, path("Input.bodyFileFlag")] as const
			}
			case "part": {
				const steps = [
					fn("Flag.withMetavar", str("path|-")),
					presence(flag),
					fn(
						"Flag.withDescription",
						str("Ordered multipart/mixed part from a file or stdin; repeat in order")
					)
				]

				return [flag.identifier, piped(fn("Flag.String", str(flag.name)), steps)] as const
			}
			case "secret-file": {
				const [first] = source.readings
				const description = secretDescription(first.facts.prose)

				return [flag.identifier, fn("Input.secretFileFlag", str(flag.name), description)] as const
			}
			case "boolean":
			case "file":
			case "integer":
			case "json":
			case "number":
			case "string": {
				if (isSecretPart(source)) {
					return secretPartEntry(flag, source)
				}

				const { head, steps: carried } = yield* bodyFlagHead(
					flag,
					kind,
					integerWidth(source.readings)
				)
				const steps = [
					...carried,
					presence(flag),
					...descriptionStep("Flag.withDescription", fieldDescription(source))
				]

				return [flag.identifier, piped(head, steps)] as const
			}
		}
	})

/** A flag's config entry, by where its value goes. */
const flagEntry = (flag: PlannedFlag) => {
	const { source } = flag
	switch (source._tag) {
		case "Body": {
			return bodyEntry(flag, source)
		}
		case "Parameter": {
			return parameterEntry(flag, source)
		}
		case "PartOption": {
			return Effect.succeed(partOptionEntry(flag, source))
		}
	}
}

/** A flag's or argument's value in the handler, read under its planned identifier. */
const flagValue = (key: SafeIdentifier): Expr => member(flags, identifierMember(key))

/**
 * One alternative's body as the handler builds it before the builder call: `head` piped through
 * `steps` is the effect that yields it, which the handler binds to `parameter`.
 */
interface AlternativePlan {
	readonly head: Expr
	readonly parameter: string
	readonly steps: readonly Expr[]
}

/** The command's body: its effect, and the builder's input entries that read its value. */
interface BodyPlan extends AlternativePlan {
	readonly args: readonly Entry[]
}

const wholeBody = (command: PlannedCommand, kind: "body" | "body-file"): Expr =>
	Option.match(
		Arr.findFirst(
			command.flags,
			(candidate) => candidate.source._tag === "Body" && candidate.source.kind === kind
		),
		{
			onNone: () => path("Input.unstated"),
			onSome: (flag) => flagValue(flag.identifier)
		}
	)

/** `--body` and `--body-file`: the operator's whole body, as given or beneath the field flags. */
const bodySources = (command: PlannedCommand): readonly Entry[] => [
	["body", wholeBody(command, "body")],
	["bodyFile", wholeBody(command, "body-file")]
]

/**
 * A body sent as the operator's bytes, never parsed or framed (design 6.3), which the builder takes
 * as an `HttpBody`: `Input.binaryBody` for binary, and for XML, which is never built from its XML
 * Object; `Input.sequentialBody` for text and sequential uploads, whose media type the builder's
 * `Serialize.body` sets as `Content-Type`. `bound` is a binary body's byte limit.
 */
const loadedBody = (
	command: PlannedCommand,
	builder: "Input.binaryBody" | "Input.sequentialBody",
	bound: readonly Entry[],
	required: boolean
): AlternativePlan => ({
	head: fn(builder, obj([...bodySources(command), ...bound, ["required", bool(required)]])),
	parameter: "loaded",
	steps: []
})

/**
 * MED-21: a binary body's `maxLength` counts its octets, so it bounds the upload: the tightest the
 * names plan read under the alternative for `--body-file`, which uploads it, else `Input.unbounded`.
 */
const byteBound = (command: PlannedCommand, alternative: MediaAlternative): readonly Entry[] => [
	[
		"limit",
		Option.match(
			Arr.findFirst(command.flags, ({ source }) =>
				source._tag === "Body" && source.kind === "body-file"
					? readingOf(source.readings, alternative.mediaType).pipe(
							Option.flatMap(({ facts }) =>
								facts.maxLength.kind === "bounded"
									? Option.some(facts.maxLength.length)
									: Option.none()
							)
						)
					: Option.none()
			),
			{ onNone: () => path("Input.unbounded"), onSome: (bytes) => fn("Input.atMost", num(bytes)) }
		)
	]
]

/**
 * The schema a JSON or form body is asserted against (design 4.5): its domain schema, or none when
 * its media type declares no schema, so any JSON value passes.
 */
type BodySchema =
	| { readonly _tag: "Declared"; readonly key: string; readonly reader: Expr }
	| { readonly _tag: "Undeclared" }

const domainNamespace = fixedIdentifier(domainSchemasNamespace[0])

/** A domain schema's reader, read through the `Domain` namespace every module imports `domain/schemas.ts` under. */
const domainReader = (name: Identifier): Expr =>
	member(ident(domainNamespace), identifierMember(name))

const bodySchemaOf = (
	alternative: MediaAlternative,
	context: CommandContext
): Effect.Effect<BodySchema, CliEmitError> => {
	const { schema } = alternative
	if (schema._tag === "Schemaless") {
		return Effect.succeed({ _tag: "Undeclared" })
	}

	const name = context.domain.get(schema.key)

	return name === undefined
		? Effect.fail(refuse(new UnresolvedSchema(), alternative.mediaType))
		: Effect.succeed({ _tag: "Declared", key: schema.key, reader: domainReader(name) })
}

/** The reader the merged body is asserted by: the domain schema's, or `Read.anything`. */
const readerOf = (schema: BodySchema): Expr =>
	schema._tag === "Declared" ? schema.reader : path("Read.anything")

/**
 * A JSON or form-urlencoded body, merged from the JSON body sources and the field flags into the
 * value the `api/` builder sends (`Input.mergeBody`) or encodes (`Input.structuredBody`), asserted
 * against its schema. A secret-file field flag stays a path string at parse, which the runtime
 * reads, bounded, and scrubs from every error path (m3-pw2); an encoded field's flag stays a path
 * string at parse, which the runtime reads and encodes (m2-b64a).
 */
const mergedBody = (
	command: PlannedCommand,
	alternative: MediaAlternative,
	required: boolean,
	context: CommandContext,
	builder: "Input.mergeBody" | "Input.structuredBody"
) =>
	Effect.gen(function* merged() {
		const sources = bodySources(command)
		const schema = yield* bodySchemaOf(alternative, context)
		const fields: Entry[] = []
		for (const flag of Arr.filter(command.flags, isFieldFlag)) {
			const { source } = flag
			if (source._tag !== "Body") {
				continue
			}

			const reading = readingOf(source.readings, alternative.mediaType)
			if (Option.isNone(reading)) {
				continue
			}

			const value = flagValue(flag.identifier)
			/** A single flag's field: kept where the operator gave none, else overridden by its value as `given` reads it. */
			const given = (overriding: Expr): Expr =>
				fn(
					"Option.match",
					value,
					obj([
						["onNone", arrow([], path("Input.keptField"))],
						["onSome", overriding]
					])
				)
			if (source.kind === "secret-file") {
				fields.push([
					source.wireName,
					given(
						arrow(
							[param(fixedIdentifier("path"))],
							fn(
								"Input.overriddenField",
								newExpr(path("Input.SecretField"), [
									obj([
										["flag", str(flag.name)],
										["path", path("path")]
									])
								])
							)
						)
					)
				])
				continue
			}

			const { encoding: text } = reading.value
			if (text.kind === "verbatim") {
				fields.push([
					source.wireName,
					repeats(flag) ? fn("Input.repeatedField", value) : given(path("Input.overriddenField"))
				])
				continue
			}

			fields.push([
				source.wireName,
				given(
					arrow(
						[param(fixedIdentifier("path"))],
						fn(
							"Input.overriddenField",
							newExpr(path("Input.FileField"), [
								obj([
									["encoding", str(text.encoding)],
									["flag", str(flag.name)],
									["path", path("path")]
								])
							])
						)
					)
				)
			])
		}

		const head = fn(
			builder,
			obj([
				...sources,
				[
					"constants",
					obj(
						Arr.flatMap(command.constants, (constant) =>
							constant._tag === "Body" && constant.alternative.mediaType === alternative.mediaType
								? [[constant.pointer, str(jsonText(constant.value))] as const]
								: []
						)
					)
				],
				["fields", obj(fields)],
				["required", bool(required)],
				["schema", readerOf(schema)]
			])
		)

		return {
			head,
			parameter: "merged",
			steps: []
		} satisfies AlternativePlan
	})

/**
 * One part flag's values as `Serialize.FormFields` takes them: a list, empty when the flag is
 * absent. A JSON part's value is `Serialize.jsonPart`'s (ENC-22). A file part opens each path, or
 * stdin for `-` under the invocation's one stdin claim; `name` is the filename `-` gives.
 */
const flagValues = (flag: PlannedFlag, name: string): Expr => {
	const repeated = repeats(flag)
	const value = flagValue(flag.identifier)
	if (flag.source._tag === "Body" && flag.source.kind === "json" && !repeated) {
		return applied(
			value,
			[fn("Option.map", path("Serialize.jsonPart")), path("Option.toArray")],
			"Effect.succeed",
			[]
		)
	}

	/** The steps that make the flag's value a list: none for a repeated flag's, which is one. */
	const listed = repeated ? [] : [path("Option.toArray")]
	if (flag.source._tag !== "Body" || flag.source.kind !== "file") {
		return applied(value, listed, "Effect.succeed", [])
	}

	const source = path("source")
	const file = obj([
		["filename", fn("Multipart.partFilename", source, str(name))],
		["stream", path("bytes")]
	])

	return applied(value, listed, "Effect.forEach", [
		arrow(
			[param(fixedIdentifier("source"))],
			fn(
				"Effect.map",
				fn("Multipart.fileBody", str(flag.name), source),
				arrow([param(fixedIdentifier("bytes"))], file)
			)
		)
	])
}

/**
 * A part's values: its flag's, or for a part nested by name (HT:B16) its nested parts' values,
 * each as a part's, gathered by `Serialize.nestedValues`.
 */
const partValues = (part: FormPart): Expr => {
	switch (part._tag) {
		case "Leaf": {
			return flagValues(part.flag, part.name)
		}
		case "Nested": {
			return fn(
				"Effect.map",
				fn(
					"Effect.all",
					obj(
						Arr.map(part.nested.parts, (inner): Entry => [
							inner.name,
							flagValues(inner.flag, inner.name)
						])
					)
				),
				path("Serialize.nestedValues")
			)
		}
	}
}

/** The flag a part is named by when missing: its own, or a nested part's first nested flag. */
const namingFlag = (part: FormPart): PlannedFlag => {
	switch (part._tag) {
		case "Leaf": {
			return part.flag
		}
		case "Nested": {
			return Arr.headNonEmpty(part.nested.parts).flag
		}
	}
}

/** The names of the parts among `parts` whose flag repeats. */
const repeatedNames = (parts: readonly { readonly flag: PlannedFlag; readonly name: string }[]) =>
	arr(
		Arr.map(
			Arr.filter(parts, (part) => repeats(part.flag)),
			(part) => str(part.name)
		)
	)

/**
 * A nested body's `Serialize.FormPartFlags`: each nested part's flag and the nested parts that
 * repeat.
 */
const partFlags = (parts: readonly NestedFormPart[]): Expr =>
	obj([
		["flags", obj(Arr.map(parts, (part) => [part.name, str(part.flag.name)] as const))],
		["repeated", repeatedNames(parts)]
	])

/**
 * The step that asserts the part values against the body's schema before the request (design
 * 4.5, C2); none for a multipart body that declares no schema.
 */
const formAssertion = (
	command: PlannedCommand,
	alternative: MediaAlternative,
	parts: readonly FormPart[],
	context: CommandContext
) =>
	Effect.gen(function* assertion() {
		const { body: requestBody } = command.operation
		const { schema } = alternative
		if (requestBody._tag === "NoBody" || schema._tag === "Schemaless") {
			return { steps: [] }
		}

		const { key } = schema

		const schemaName = context.domain.get(key)
		if (schemaName === undefined) {
			return yield* refuse(new UnresolvedSchema(), "multipart/form-data")
		}

		/**
		 * A part nested by name is asserted as its object, its nested parts by their own flags; it
		 * is named by its first nested flag when missing (HT:B16).
		 */
		const nested = Arr.flatMap(parts, (part) =>
			part._tag === "Nested" ? [[part.name, partFlags(part.nested.parts)] as const] : []
		)
		const leaves = Arr.flatMap(parts, (part) => (part._tag === "Leaf" ? [part] : []))
		/**
		 * A part nested by position with no item rule takes as many files as its positions; the
		 * assertion refuses one more, naming the part's flag, which only this layer spells.
		 */
		const positional = Arr.flatMap(leaves, ({ flag, name, sending }) =>
			sending._tag !== "Positions" || sending.positions.item.kind === "repeated"
				? []
				: [
						[
							name,
							obj([
								["files", num(sending.positions.positions.length)],
								["flag", str(flag.name)]
							])
						] as const
					]
		)
		const options = obj([
			["flags", obj(Arr.map(parts, (part) => [part.name, str(namingFlag(part).name)] as const))],
			["nested", obj(nested)],
			["positional", obj(positional)],
			["repeated", repeatedNames(leaves)],
			["required", bool(requestBody._tag === "RequiredBody")],
			["schema", domainReader(schemaName)]
		])

		return {
			steps: [fn("Effect.flatMap", fn("Serialize.assertFormData", options))]
		}
	})

/** Whether the operator gave a flag at least once; a repeated flag's value is a list. */
const gaveFlag = (flag: PlannedFlag): Expr => {
	const value = flagValue(flag.identifier)
	if (
		flag.source._tag === "Body" &&
		(flag.source.kind === "body" || flag.source.kind === "body-file")
	) {
		return fn("Input.stated", value)
	}

	return repeats(flag)
		? fn("Option.isSome", fn("Option.fromIterable", value))
		: fn("Option.isSome", value)
}

/**
 * A single part header flag's header parameter: `sent` over the value the operator gave, or, where they gave none, the
 * header the part does not send (`Serialize.headerLeftOut`, its name checked as `sent`'s is).
 */
const flagHeader = (
	raw: Expr,
	name: string,
	style: "content" | "simple",
	sent: (value: Expr) => Expr
): Expr =>
	fn(
		"Option.match",
		raw,
		obj([
			["onNone", arrow([], fn("Serialize.headerLeftOut", str(name), str(style)))],
			["onSome", arrow([param(fixedIdentifier("value"))], sent(path("value")))]
		])
	)

/**
 * One part header's value as a header parameter (ENC-03, HDR-01), serialized by its style or
 * content as a header parameter is, and never required on its own: `Input.partOptions` settles
 * whether the sent part needs it. An array header's flag repeats, and its list, empty when absent,
 * is the value given.
 */
const headerValue = (entry: PartHeader): Expr => {
	const { flag, header } = entry
	const raw = flagValue(flag.identifier)
	const { serialization } = header
	if (serialization.kind === "content") {
		return flagHeader(raw, header.name, "content", (value) =>
			fn("Serialize.headerContent", str(header.name), str(serialization.mediaType), value)
		)
	}

	const options = obj([
		["explode", bool(serialization.explode)],
		["required", bool(false)]
	])
	const sent = (value: Expr) => fn("Serialize.header", str(header.name), value, options)

	return repeats(flag) ? sent(raw) : flagHeader(raw, header.name, "simple", sent)
}

interface KeyedPart {
	readonly check: Expr
	readonly choice: readonly [string, Expr]
}

/**
 * A keyed part (ENC-10, ENC-03): `Input.partOptions` refuses an option flag without the part and a
 * sent part without a required option, before any request, and `Serialize.chooseParts` moves the
 * sent part's values beside its type and header parameters under its key in the builder's form.
 */
const keyedPart = (part: FormPart): Option.Option<KeyedPart> =>
	part._tag === "Leaf" && part.sending._tag === "Keyed"
		? Option.some(keyedChoice(part.flag, part.name, part.sending.keying))
		: Option.none()

/**
 * A keyed part's `Input.partOptions` check and its `Serialize.chooseParts` entry: its type and
 * header values under its key.
 */
const keyedChoice = (flag: PlannedFlag, name: string, keying: PartKeying): KeyedPart => {
	const { contentType, headers: declared, key } = keying
	const headerOptions = Arr.map(declared, (entry) =>
		arr([str(entry.flag.name), gaveFlag(entry.flag), bool(entry.header.required)])
	)
	const typed = (type: Expr) =>
		fn("Serialize.typedChoice", str(name), type, arr(Arr.map(declared, headerValue)))
	const check = (options: readonly Expr[]) =>
		fn("Input.partOptions", str(flag.name), gaveFlag(flag), arr(options))
	switch (contentType._tag) {
		case "Declared": {
			return { check: check(headerOptions), choice: [key, typed(str(contentType.mediaType))] }
		}
		case "Chosen": {
			const chosen = flagValue(contentType.flag.identifier)
			const typeOption = arr([str(contentType.flag.name), fn("Option.isSome", chosen), bool(true)])
			const choice = fn(
				"Option.match",
				chosen,
				obj([
					["onNone", arrow([], fn("Serialize.untypedChoice", str(name)))],
					["onSome", arrow([param(fixedIdentifier("contentType"))], typed(path("contentType")))]
				])
			)
			return { check: check([typeOption, ...headerOptions]), choice: [key, choice] }
		}
	}
}

/**
 * A `multipart/form-data` alternative's body: the part values, asserted against its schema and
 * then streamed by the `api/` builder through the runtime writer (design 6.3). There is no
 * whole-body flag (D-ENC1 a). A part with a chosen type leaves the values for the builder's form.
 */
const formBody = (
	command: PlannedCommand,
	alternative: MediaAlternative,
	context: CommandContext
) =>
	Effect.gen(function* form() {
		const parts = formParts(command, alternative, context.defs)
		if (Result.isFailure(parts)) {
			return yield* refuseOperation(new UnsupportedBody(), parts.failure)
		}

		const entries: Entry[] = []
		const checks: Expr[] = []
		const choices: Entry[] = []
		for (const part of parts.success) {
			entries.push([part.name, partValues(part)])

			const keyed = keyedPart(part)
			if (Option.isSome(keyed)) {
				checks.push(keyed.value.check)
				choices.push(keyed.value.choice)
			}
		}

		const assertion = yield* formAssertion(command, alternative, parts.success, context)
		/** The keyed parts' checks run first, in part order, then the values are gathered. */
		const [head, ...rest] = Arr.append(checks, fn("Effect.all", obj(entries)))
		const split =
			choices.length === 0 ? [] : [fn("Effect.flatMap", fn("Serialize.chooseParts", obj(choices)))]

		return {
			head,
			parameter: "parts",
			steps: [...Arr.map(rest, (next) => fn("Effect.andThen", next)), ...assertion.steps, ...split]
		} satisfies AlternativePlan
	})

/** The media alternatives a body or part option flag applies to; a parameter applies to none. */
const sourceMedia = ({ source }: PlannedFlag): readonly string[] => {
	switch (source._tag) {
		case "Body": {
			return readingMedia(source.readings)
		}
		case "Parameter": {
			return []
		}
		case "PartOption": {
			return source.media
		}
	}
}

/**
 * A positional `multipart/mixed` alternative's body (design 6.3, HT:B15): each `--part` path
 * opened in invocation order, or stdin for `-` under the invocation's one stdin claim, for the
 * `api/` builder's `Serialize.mixed`. Part bytes are never parsed or asserted against the schema.
 */
const positionalBody = (
	command: PlannedCommand,
	alternative: MediaAlternative,
	context: CommandContext
) =>
	Effect.gen(function* positional() {
		const mixed = mixedParts(alternative, context.defs)
		if (Result.isFailure(mixed)) {
			return yield* refuseOperation(new UnsupportedBody(), mixed.failure)
		}

		const flag = Arr.findFirst(
			command.flags,
			(candidate) => isPartFlag(candidate) && sourceMedia(candidate).includes(alternative.mediaType)
		)
		if (Option.isNone(flag)) {
			return yield* refuseOperation(
				new UnsupportedBody(),
				`a --part flag for ${alternative.mediaType}`
			)
		}

		const source = path("source")
		const sources = flagValue(flag.value.identifier)

		return {
			head: fn(
				"Effect.forEach",
				sources,
				arrow(
					[param(fixedIdentifier("source"))],
					fn("Multipart.fileBody", str(flag.value.name), source)
				)
			),
			parameter: "parts",
			steps: []
		} satisfies AlternativePlan
	})

/**
 * The body flags that do not apply to one alternative, each mapped to whether the operator gave
 * it (`Input.selectBody`'s `foreign`): a field, part or part option flag whose media does not list
 * the key, and `--body` and `--body-file` for a multipart key (D-ENC1 a). A binary or XML key keeps
 * its own `--body` refusal.
 */
const foreignFlags = (command: PlannedCommand, alternative: MediaAlternative): readonly Entry[] => {
	const entries: Entry[] = []
	for (const flag of command.flags) {
		const { source } = flag
		if (source._tag === "Parameter") {
			continue
		}

		/**
		 * `--part` applies to its positional key alone, `--body` and `--body-file` to no multipart
		 * key, and every other body flag to the keys its media lists.
		 */
		const applies =
			isWholeBody(flag) && !isPartFlag(flag)
				? alternative.codec !== "multipart"
				: sourceMedia(flag).includes(alternative.mediaType)
		if (applies) {
			continue
		}

		entries.push([flag.name, gaveFlag(flag)])
	}

	return entries
}

/**
 * One alternative's body, by its codec: the operator's bytes for binary, XML, text and sequential
 * bodies; the merged JSON value for JSON and form bodies; a positional `multipart/mixed` body's
 * opened parts, or another multipart body's part values. An SSE body is refused.
 */
const alternativePlan = (
	command: PlannedCommand,
	alternative: MediaAlternative,
	required: boolean,
	context: CommandContext
): Effect.Effect<AlternativePlan, CliEmitError | OperationRefusal> => {
	switch (alternative.codec) {
		case "binary": {
			return Effect.succeed(
				loadedBody(command, "Input.binaryBody", byteBound(command, alternative), required)
			)
		}
		case "xml": {
			return Effect.succeed(
				loadedBody(command, "Input.binaryBody", [["limit", path("Input.unbounded")]], required)
			)
		}
		case "jsonseq":
		case "ndjson":
		case "text": {
			return Effect.succeed(loadedBody(command, "Input.sequentialBody", [], required))
		}
		case "json": {
			return mergedBody(command, alternative, required, context, "Input.mergeBody")
		}
		case "form": {
			return mergedBody(command, alternative, required, context, "Input.structuredBody")
		}
		case "multipart": {
			return isPositionalBody(alternative)
				? positionalBody(command, alternative, context)
				: formBody(command, alternative, context)
		}
		case "sse": {
			return Effect.fail(
				refuseOperation(new UnsupportedBody(), `${alternative.codec}:${alternative.mediaType}`)
			)
		}
	}
}

/**
 * The `Input.selectBody` table: each alternative's unevaluated body under its key, with each key's
 * foreign flags; the builder takes the whole choice when it encodes per key (`encodesByKey`), else
 * the chosen body and its `Content-Type`.
 */
const selectPlan = (
	command: PlannedCommand,
	meta: Expr,
	alternatives: Arr.NonEmptyReadonlyArray<MediaAlternative>,
	required: boolean,
	context: CommandContext
) =>
	Effect.gen(function* select() {
		const table: Entry[] = []
		const foreign: Entry[] = []
		for (const alternative of alternatives) {
			const built = yield* alternativePlan(command, alternative, required, context)
			const wrapper = isRange(alternative.mediaType) ? "Input.rangeBody" : "Input.exactBody"
			table.push([
				alternative.mediaType,
				fn(wrapper, str(alternative.mediaType), piped(built.head, built.steps))
			])
			foreign.push([alternative.mediaType, obj(foreignFlags(command, alternative))])
		}

		const selected = path("selected")
		const options: readonly Entry[] = [
			["alternatives", obj(table)],
			["chosen", runtimeFlag("contentType")],
			["media", member(meta, fixedMemberName("media"))],
			["foreign", obj(foreign)]
		]

		return {
			args: encodesByKey(alternatives)
				? [["body", selected]]
				: [
						["body", member(selected, fixedMemberName("body"))],
						["contentType", member(selected, fixedMemberName("contentType"))]
					],
			head: fn("Input.selectBody", obj(options)),
			parameter: "selected",
			steps: []
		} satisfies BodyPlan
	})

/** The command's body by its selection: none, a lone alternative built directly, or the table. */
const bodyPlan = (
	command: PlannedCommand,
	meta: Expr,
	selection: BodySelection,
	context: CommandContext
): Effect.Effect<Option.Option<BodyPlan>, CliEmitError | OperationRefusal> => {
	switch (selection._tag) {
		case "None": {
			return Effect.succeedNone
		}
		case "Single": {
			return alternativePlan(command, selection.alternative, selection.required, context).pipe(
				Effect.map((plan): BodyPlan => ({
					...plan,
					args: [["body", ident(fixedIdentifier(plan.parameter))]]
				})),
				Effect.asSome
			)
		}
		case "Select": {
			return Effect.asSome(
				selectPlan(command, meta, selection.alternatives, selection.required, context)
			)
		}
	}
}

const bindingOf = (location: string, pointer: string, wireName: string): Expr =>
	obj([
		["location", str(location)],
		["pointer", str(pointer)],
		["wireName", str(wireName)]
	])

/** What help says of a part option: its choices, or its header's marks and its part flag. */
const helpPartOption = (
	command: PlannedCommand,
	source: PartOptionSource
): Option.Option<HelpPartOption> => {
	const { option } = source
	switch (option.kind) {
		case "content-type": {
			return Option.some(option)
		}
		case "header": {
			const { header } = option

			return Option.map(
				Arr.findFirst(
					command.flags,
					(flag) => flag.source._tag === "Body" && flag.source.wireName === source.part
				),
				(partFlag): HelpPartOption => ({
					deprecated: header.deprecated,
					kind: "header",
					name: header.name,
					partFlag: partFlag.name,
					required: header.required
				})
			)
		}
	}
}

/** What help says of `--part`: each position's content type, then every later part's. */
const partsHelp = (
	command: PlannedCommand,
	flag: PlannedFlag,
	defs: JsonObject
): Option.Option<HelpFlag["source"]> =>
	Option.flatMap(
		Arr.findFirst(
			bodyAlternatives(command.operation),
			(candidate) => isPositionalBody(candidate) && sourceMedia(flag).includes(candidate.mediaType)
		),
		(alternative) =>
			mixedParts(alternative, defs).pipe(
				Result.getSuccess,
				Option.map(({ item, prefix }): HelpFlag["source"] => ({
					_tag: "Parts",
					item:
						item.kind === "closed"
							? item
							: { contentType: item.rule.contentType, kind: "repeated" },
					prefix: Arr.map(prefix, (rule) => rule.contentType)
				}))
			)
	)

/**
 * What help notes of a body field (SCH-29, 49, 50, 51), as the names plan read its schema under
 * the first media alternative it applies to: the `default`s normalize did not refuse, the first
 * `enum`, and whether it is read-only or deprecated.
 */
const helpField = (facts: FieldFacts, refusedDefaults: ReadonlySet<string>): HelpBodyField => ({
	defaults: Arr.map(
		Arr.filter(facts.defaults, ({ at }) => !refusedDefaults.has(at)),
		({ value }) => value
	),
	deprecated: facts.deprecated,
	enums: facts.enums,
	readOnly: facts.readOnly
})

const helpFlags = (command: PlannedCommand, context: CommandContext): readonly HelpFlag[] => {
	const positionals = Arr.map(command.positionals, (positional): HelpFlag => ({
		name: positional.name,
		source: { _tag: "Parameter", negatable: false, parameter: positional.parameter }
	}))
	const partFlagsOf = Arr.filter(command.flags, isPartFlag)
	const parts = Arr.flatMap(partFlagsOf, (flag) =>
		partsHelp(command, flag, context.defs).pipe(
			Option.map((source): HelpFlag => ({
				name: flag.name,
				source
			})),
			Option.toArray
		)
	)
	const valued = Arr.filter(command.flags, (flag) => !isWholeBody(flag))
	const named = Arr.flatMap(valued, (flag): readonly HelpFlag[] => {
		const { source } = flag
		if (source._tag === "Body") {
			const [first] = source.readings
			const field = helpField(first.facts, context.refusedDefaults)

			return [{ name: flag.name, source: { _tag: "Body", field, pointer: source.wireName } }]
		}

		if (source._tag === "PartOption") {
			return helpPartOption(command, source).pipe(
				Option.map((option): HelpFlag => ({
					name: flag.name,
					source: { _tag: "PartOption", option, part: source.part }
				})),
				Option.toArray
			)
		}

		return [
			{
				name: flag.name,
				source: { _tag: "Parameter", negatable: flag.boolean, parameter: source.parameter }
			}
		]
	})

	return [...positionals, ...parts, ...named]
}

const record = (entries: Record.ReadonlyRecord<string, string>): Expr =>
	obj(Arr.map(Record.toEntries(entries), ([key, value]) => [key, str(value)] as const))

/** A value a command sends with no flag: where it goes, its use site, its name on the wire and its value as JSON text. */
interface ConstantSite {
	readonly location: string
	readonly pointer: string
	readonly value: string
	readonly wireName: string
}

/**
 * Every value the command sends with no flag (`PlannedCommand.constants`): each constant
 * parameter, in parameter order, then each body member that admits one value, in media order then
 * each alternative's member order, a member two alternatives share once. Each is where it goes,
 * its use site, its name on the wire (a body member's RFC 6901 pointer) and its value as JSON
 * text.
 */
const constantsOf = (command: PlannedCommand): ReadonlyArray<ConstantSite> => {
	const parameters = Arr.flatMap(command.constants, (constant): ReadonlyArray<ConstantSite> => {
		if (constant._tag !== "Parameter") {
			return []
		}

		const { parameter } = constant

		return [
			{
				location: parameter.location,
				pointer: parameter.origin.pointer,
				value: jsonText(constant.value),
				wireName: parameter.wireName
			}
		]
	})
	const body = Arr.dedupeWith(
		Arr.flatMap(command.constants, (constant): ReadonlyArray<ConstantSite> =>
			constant._tag === "Body"
				? [
						{
							location: "body",
							pointer: constant.alternative.origin.pointer,
							value: jsonText(constant.value),
							wireName: constant.pointer
						}
					]
				: []
		),
		(one: ConstantSite, two: ConstantSite) =>
			one.wireName === two.wireName && one.value === two.value
	)

	return [...parameters, ...body]
}

/**
 * The `--describe` binding of each constant: where it goes, its name and use site, and its value
 * as JSON text.
 */
const describeConstants = (constants: ReadonlyArray<ConstantSite>): Expr =>
	arr(
		Arr.map(constants, (constant) =>
			obj([
				["location", str(constant.location)],
				["pointer", str(constant.pointer)],
				["value", str(constant.value)],
				["wireName", str(constant.wireName)]
			])
		)
	)

/**
 * The help line of the constants: each one's location, name and value, in `constantsOf`'s order.
 */
const constantsHelp = (
	constants: ReadonlyArray<ConstantSite>
): Option.Option<readonly [string, string]> => {
	const lines = Arr.map(
		constants,
		(constant) => `${constant.location} ${constant.wireName} = ${constant.value}`
	)

	return Arr.isReadonlyArrayNonEmpty(lines)
		? Option.some(["CONSTANTS", Arr.join(lines, "; ")] as const)
		: Option.none()
}

/** A flag's `--describe` binding: its parameter's, or the body member or part it sets. */
const sourceBinding = (source: FlagSource): Expr => {
	switch (source._tag) {
		case "Body": {
			return bindingOf("body", source.pointer, source.wireName)
		}
		case "Parameter": {
			const { parameter } = source

			return bindingOf(parameter.location, source.pointer, parameter.wireName)
		}
		case "PartOption": {
			return bindingOf("body", source.pointer, source.part)
		}
	}
}

const describeParameters = (command: PlannedCommand): Expr =>
	obj([
		...Arr.map(
			command.positionals,
			(positional) =>
				[
					positional.name,
					bindingOf("path", positional.pointer, positional.parameter.wireName)
				] as const
		),
		...Arr.map(
			Arr.filter(command.flags, (flag) => !isWholeBody(flag)),
			(flag) => [flag.name, sourceBinding(flag.source)] as const
		)
	])

interface Choices {
	readonly accepts: boolean
	readonly follows: boolean
}

/** The 2xx statuses, each of which the runtime matches to a response. */
const successStatuses = Arr.range(200, 299)

/** The 2xx statuses a response key names itself: its code, the whole `2XX` range, or none. */
const namedSuccesses = (key: ResponseCase["key"]): readonly number[] => {
	switch (key._tag) {
		case "Code":
			return Num.between(key.code, { minimum: 200, maximum: 299 }) ? [key.code] : []
		case "Range":
			return key.range === 2 ? successStatuses : []
		case "Default":
			return []
	}
}

/**
 * The responses a 2xx status can be matched to, as the runtime matches one (design 7.3: its code,
 * then its range, then `default`): each whose key names a 2xx status, and `default` while some 2xx
 * status is named by no other key, which a `2XX` range never leaves.
 */
const successResponses = (operation: Operation): readonly ResponseCase[] => {
	const named = new Set(Arr.flatMap(operation.responses, ({ key }) => namedSuccesses(key)))
	const reachesDefault = !Arr.every(successStatuses, (status) => named.has(status))

	return Arr.filter(operation.responses, ({ key }) => {
		switch (key._tag) {
			case "Code":
			case "Range":
				return Arr.isReadonlyArrayNonEmpty(namedSuccesses(key))
			case "Default":
				return reachesDefault
		}
	})
}

/**
 * Whether a command reads a stream with a stop point before its end: some response a 2xx status can match offers a
 * `text/event-stream` alternative whose event contract names a `ready` event, so `--follow` can read past it.
 */
const followsOf = (operation: Operation): boolean =>
	Arr.some(successResponses(operation), (response) =>
		Arr.some(
			response.alternatives,
			({ events }) =>
				events._tag === "Contracted" &&
				Arr.some(events.contract.events, (event) => event._tag === "Ready")
		)
	)

const choicesOf = (operation: Operation): Choices => {
	const responseTypes = Arr.dedupe(
		Arr.flatMap(operation.responses, (response) =>
			Arr.map(response.alternatives, (alternative) => alternative.mediaType)
		)
	)

	return {
		accepts: responseTypes.length > 1,
		follows: followsOf(operation)
	}
}

/**
 * The command's config object: arguments, flags, then the negotiation flags it needs, `--content-type`
 * when the operator chooses the body's alternative.
 */
const configOf = (command: PlannedCommand, choices: Choices, selection: BodySelection) =>
	Effect.gen(function* config() {
		const positionals = yield* Effect.forEach(command.positionals, (positional, index) =>
			positionalEntry(positional, index === command.positionals.length - 1)
		)
		const named = yield* Effect.forEach(command.flags, (flag) => flagEntry(flag))
		const entries: Entry[] = [...positionals, ...named]

		if (selection._tag === "Select") {
			entries.push(runtimeEntry("contentType", path("Negotiate.contentTypeFlag")))
		}

		if (choices.accepts) {
			entries.push(runtimeEntry("accept", path("Negotiate.acceptFlag")))
		}

		if (choices.follows) {
			entries.push(runtimeEntry("follow", path("Sse.followFlag")))
		}

		return entries
	})

/**
 * A given parameter's argument entry at its `Input` key: its argument's or flag's value, passed as it is when the
 * parameter is required or given once per item (an array parameter's flag or argument already yields the array,
 * empty when an optional one is absent), else as the value or undefined.
 */
const inputEntry = (
	key: string,
	parameter: Parameter,
	given: SafeIdentifier,
	input: ParameterInput
): Entry => {
	const value = flagValue(given)

	return [
		key,
		parameter.required || inputRepeats(input) ? value : fn("Option.getOrUndefined", value)
	]
}

/**
 * The builder's argument entries for the operation's parameters, in parameter order: a positional's or a parameter
 * flag's at its key, a constant's none.
 */
const parameterInputs = (command: PlannedCommand): readonly Entry[] =>
	Arr.flatMap(command.parameters, (planned): readonly Entry[] => {
		switch (planned._tag) {
			case "Constant": {
				return []
			}
			case "Positional": {
				const { positional } = planned

				return [inputEntry(planned.key, planned.parameter, positional.identifier, positional.input)]
			}
			case "Flag": {
				return [inputEntry(planned.key, planned.parameter, planned.flag.identifier, planned.input)]
			}
		}
	})

/** The annotations a command's prose states: its help as its description, its table line as its short one. */
const proseAnnotations = (prose: CommandProse): ReadonlyArray<Expr> => {
	switch (prose.kind) {
		case "neither":
			return []
		case "description":
			return [fn("Command.withDescription", str(prose.description))]
		case "summary":
			return [fn("Command.withShortDescription", str(prose.summary))]
		case "both":
			return [
				fn("Command.withDescription", str(prose.description)),
				fn("Command.withShortDescription", str(prose.summary))
			]
	}
}

const annotationsOf = (command: PlannedCommand, meta: Expr, context: CommandContext) => {
	const constants = constantsOf(command)
	const help = operationHelp({
		certificates: context.plan.certificates,
		credentials: context.plan.credentials,
		diagnostics: context.diagnostics,
		flags: helpFlags(command, context),
		operation: command.operation,
		schemes: context.api.securitySchemes
	})

	return [
		...proseAnnotations(help.prose),
		fn(
			"Command.annotate",
			path("Describe.Binding"),
			obj([
				["constants", describeConstants(constants)],
				["operation", meta],
				["parameters", describeParameters(command)]
			])
		),
		fn(
			"Command.annotate",
			path("Output.Help"),
			obj([
				["arguments", record(help.arguments)],
				["flags", record(help.flags)],
				[
					"sections",
					arr(
						Arr.map(
							[...help.sections, ...Option.toArray(constantsHelp(constants))],
							([label, text]) => arr([str(label), str(text)])
						)
					)
				]
			])
		)
	]
}

/**
 * What every command of one operation shares, since each has the operation's flags, positionals
 * and constants (`makeFlagPlans`): its `Command.make` config and handler, and the steps piped after
 * it (the run record, then the describe binding and help).
 */
interface OperationParts {
	readonly config: readonly Entry[]
	readonly handler: Expr
	readonly steps: readonly Expr[]
}

/** An operation's commands: each emitted from the operation's parts, or none, refused once. */
type OperationOutcome =
	| { readonly _tag: "Emitted"; readonly parts: OperationParts }
	| { readonly _tag: "Refused"; readonly refusal: CliRefusal }

/**
 * An operation's parts, from a command of it: every command of an operation, alias or not, calls
 * its primary's builder and meta, so each sends the same bytes and binds the same operation.
 */
const operationParts = (
	command: PlannedCommand,
	target: Target,
	context: CommandContext
): Effect.Effect<OperationParts, CliEmitError | OperationRefusal> =>
	Effect.gen(function* parts() {
		/** The `api/` layer emits no builder for an operation with a parameter it does not build. */
		const unbuilt = Arr.findFirst(
			command.operation.parameters,
			(parameter) => !buildsParameter(parameter)
		)
		if (Option.isSome(unbuilt)) {
			return yield* refuseOperation(
				new UnsupportedParameter(),
				`${unbuilt.value.location}:${unbuilt.value.wireName}`
			)
		}

		const namespace = ident(target.api.name)
		const meta = member(namespace, identifierMember(target.names.meta))
		const choices = choicesOf(command.operation)
		const selection = bodySelection(command.operation)
		const config = yield* configOf(command, choices, selection)
		const body = yield* bodyPlan(command, meta, selection, context)
		const inputs: Entry[] = [
			...Option.match(body, { onNone: () => [], onSome: (plan) => plan.args }),
			...parameterInputs(command)
		]
		const builder = member(namespace, identifierMember(target.names.builder))
		/** A builder with no input is the request itself (`api.ts`), so it is read, not called. */
		const built = inputs.length === 0 ? builder : call(builder, [obj(inputs)])
		const send = fn(
			"Effect.flatMap",
			fn(
				"Output.send",
				meta,
				choices.accepts ? runtimeFlag("accept") : path("Negotiate.byDeclaration")
			)
		)
		const stopPoint = choices.follows
			? [fn("Effect.provideService", path("Sse.StopPoint"), runtimeFlag("follow"))]
			: []
		const handled = Option.match(body, {
			onNone: () => piped(built, [send, ...stopPoint]),
			onSome: (plan) =>
				piped(plan.head, [
					...plan.steps,
					fn("Effect.flatMap", arrow([param(fixedIdentifier(plan.parameter))], built)),
					send,
					...stopPoint
				])
		})
		/**
		 * The run's error format is recorded after parsing and before the handler's first fallible
		 * step, so an error raised before `send` renders in it (design 7.4 revision 31b).
		 */
		const recording = fn(
			"Command.provideEffectDiscard",
			fn("Output.recordRun", str(context.envPrefix))
		)

		return {
			config,
			handler: arrow(config.length === 0 ? [] : [param(fixedIdentifier("flags"))], handled),
			steps: [recording, ...annotationsOf(command, meta, context)]
		}
	})

/**
 * An operation's outcome, from a command of it: refused when an `OperationRefusal` stops its parts,
 * which no other failure does.
 */
const operationOutcome = (
	command: PlannedCommand,
	context: CommandContext
): Effect.Effect<OperationOutcome, CliEmitError> => {
	const { operation } = command
	const target = context.targets.get(operation)
	if (target === undefined) {
		return Effect.fail(refuse(new UnknownPrimary(), command.name))
	}

	return operationParts(command, target, context).pipe(
		Effect.map((parts): OperationOutcome => ({ _tag: "Emitted", parts })),
		Effect.catchTag("OperationRefusal", ({ reason, subject }): Effect.Effect<OperationOutcome> =>
			Effect.succeed({
				_tag: "Refused",
				refusal: { operation, reason: operationRules[reason._tag], subject }
			})
		)
	)
}

/** A command of an emitted operation: its `Command.make` under its own name, from the operation's parts. */
const commandStatement = (command: PlannedCommand, parts: OperationParts): Statement => ({
	_tag: "Const",
	asConst: false,
	docs: [],
	exported: true,
	name: command.identifier,
	type: inferred,
	value: piped(fn("Command.make", str(command.name), obj(parts.config), parts.handler), parts.steps)
})

/**
 * Every name an expression reads free: an identifier at the head of a reference that no enclosing
 * arrow binds, so a handler's `flags`, a body step's parameter and the root's `args` and `groups`
 * are never module bindings.
 */
const freeNames = (expr: Expr, bound: ReadonlySet<string>, into: Set<string>): void => {
	switch (expr._tag) {
		case "Identifier": {
			if (!bound.has(expr.name)) {
				into.add(expr.name)
			}

			return
		}
		case "Member": {
			freeNames(expr.object, bound, into)
			return
		}
		case "Object": {
			for (const [, value] of expr.entries) {
				freeNames(value, bound, into)
			}

			return
		}
		case "Array": {
			for (const element of expr.elements) {
				freeNames(element, bound, into)
			}

			return
		}
		case "Call":
		case "New": {
			freeNames(expr.callee, bound, into)
			for (const arg of expr.args) {
				freeNames(arg, bound, into)
			}

			return
		}
		case "Arrow": {
			freeNames(
				expr.body,
				new Set([...bound, ...Arr.map(expr.params, (parameter) => parameter.name)]),
				into
			)
			return
		}
		case "Conditional": {
			freeNames(expr.test, bound, into)
			freeNames(expr.consequent, bound, into)
			freeNames(expr.alternate, bound, into)
			return
		}
		case "Plus": {
			freeNames(expr.left, bound, into)
			freeNames(expr.right, bound, into)
			return
		}
		case "Boolean":
		case "DynamicImport":
		case "Number":
		case "String":
		case "Undefined": {
			return
		}
	}
}

/**
 * One name a cli module may import, and where from, minted once where it is planned: an export under its own name, a
 * namespace, or an export under another name (`imported`).
 */
type Binding =
	| {
			readonly from: ModuleSpecifier
			readonly kind: "Named" | "Namespace"
			readonly name: Identifier
	  }
	| {
			readonly from: ModuleSpecifier
			readonly kind: "Renamed"
			readonly imported: Identifier
			readonly name: Identifier
	  }

const fixedBinding =
	(kind: "Named" | "Namespace") =>
	([name, from]: readonly [string, string]): Binding => ({
		from: fixedModuleSpecifier(from),
		kind,
		name: fixedIdentifier(name)
	})

const renamedBinding = ([name, imported, from]: readonly [string, string, string]): Binding => ({
	from: fixedModuleSpecifier(from),
	imported: fixedIdentifier(imported),
	kind: "Renamed",
	name: fixedIdentifier(name)
})

/** The bindings every cli module may read: the package imports and the runtime namespaces. */
const fixedBindings: readonly Binding[] = [
	...Arr.map(packageImports, fixedBinding("Named")),
	...Arr.map(runtimeNamespaces, fixedBinding("Namespace"))
]

/** The bindings `cli/root.ts` may read besides the fixed ones and its commands' own. */
const rootBindings: readonly Binding[] = [
	fixedBinding("Named")(["security", "../api/security.ts"]),
	fixedBinding("Named")(["servers", "../api/servers.ts"]),
	...Arr.map(rootNamespaceImports, fixedBinding("Namespace")),
	...Arr.map(rootRenamedImports, renamedBinding)
]

/** What a binding imports, whatever name it binds: two bindings of one name agree exactly when this is one text. */
const sourceOf = (binding: Binding): string => {
	switch (binding.kind) {
		case "Named":
		case "Namespace": {
			return `${binding.kind} ${binding.from}`
		}

		case "Renamed": {
			return `${binding.kind} ${binding.imported} ${binding.from}`
		}
	}
}

const importOf = (binding: Binding): Import => {
	switch (binding.kind) {
		case "Named": {
			return { _tag: "Named", from: binding.from, names: [binding.name], typeOnly: false }
		}

		case "Namespace": {
			return { _tag: "Namespace", from: binding.from, name: binding.name, typeOnly: false }
		}

		case "Renamed": {
			return {
				_tag: "Renamed",
				from: binding.from,
				imported: binding.imported,
				local: binding.name,
				typeOnly: false
			}
		}
	}
}

const declaredNames = (statements: readonly Statement[]): readonly string[] =>
	Arr.flatMap(statements, (statement) => (statement._tag === "Expression" ? [] : [statement.name]))

/**
 * The imports a module's statements read, from the fixed sources and the module's own bindings:
 * its commands' api namespaces, its domain names and its child modules, never another module's.
 * Two bindings of one name from different places are refused, never aliased.
 */
const moduleImports = (
	statements: readonly Statement[],
	bindings: readonly Binding[]
): Effect.Effect<readonly Import[], CliEmitError> =>
	Effect.gen(function* imports() {
		const used = new Set<string>()
		const none: ReadonlySet<string> = new Set()
		for (const statement of statements) {
			switch (statement._tag) {
				case "Const":
				case "Expression": {
					freeNames(statement.value, none, used)
					break
				}
				case "Interface":
				case "TypeAlias": {
					break
				}
			}
		}

		const declared = new Set<string>(declaredNames(statements))
		const chosen = new Map<string, Binding>()
		for (const binding of Arr.filter([...fixedBindings, ...bindings], (candidate) =>
			used.has(candidate.name)
		)) {
			const known = chosen.get(binding.name)
			if (known !== undefined && sourceOf(known) !== sourceOf(binding)) {
				return yield* refuse(new NameClash(), binding.name)
			}

			if (declared.has(binding.name)) {
				return yield* refuse(new NameClash(), binding.name)
			}

			chosen.set(binding.name, binding)
		}

		return Arr.map([...chosen.values()], importOf)
	})

const cliAlias = (group: PlannedGroup): string => `${group.namespace}Cli`

const checkDistinct = (names: readonly string[]) => {
	const seen = new Set<string>()
	for (const name of names) {
		if (seen.has(name)) {
			return Effect.fail(refuse(new NameClash(), name))
		}

		seen.add(name)
	}

	return Effect.void
}

interface Commands {
	readonly emitted: readonly PlannedCommand[]
	readonly statements: readonly Statement[]
}

type OutcomeOf = (command: PlannedCommand) => Effect.Effect<OperationOutcome, CliEmitError>

/** The commands a module emits: each of an emitted operation, none of a refused one. */
const commandsOf = (
	commands: readonly PlannedCommand[],
	outcomeOf: OutcomeOf
): Effect.Effect<Commands, CliEmitError> =>
	Effect.gen(function* emit() {
		const statements: Statement[] = []
		const emitted: PlannedCommand[] = []
		for (const command of commands) {
			const outcome = yield* outcomeOf(command)
			switch (outcome._tag) {
				case "Emitted": {
					statements.push(commandStatement(command, outcome.parts))
					emitted.push(command)
					break
				}
				case "Refused": {
					break
				}
			}
		}

		return { emitted, statements }
	})

/**
 * Where each operation's builder and meta live, its primary command's api module bound under the
 * namespace the names plan gave that module (`targets`), and every api module's namespace binding
 * (`namespaces`), which every cli module is offered: the plan makes each namespace unique across
 * the modules and apart from every name a cli module binds (domain schemas are read through the
 * one `Domain` namespace), so a module imports the namespaces it calls and no other.
 */
interface ApiTargets {
	readonly namespaces: readonly Binding[]
	readonly targets: ReadonlyMap<Operation, Target>
}

const targetsOf = (plan: NamePlan): Effect.Effect<ApiTargets, CliEmitError> =>
	Effect.gen(function* targets() {
		const groups = yield* Effect.forEach(plan.groups, (group) =>
			Effect.map(
				specifier(`../api/${group.segment}.ts`, new UnprintableName()),
				(from) => [group.commands, { from, kind: "Namespace", name: group.namespace }] as const
			)
		)
		const root = {
			from: fixedModuleSpecifier("../api/root.ts"),
			kind: "Namespace",
			name: rootNamespace
		} as const
		const modules: readonly (readonly [readonly PlannedCommand[], Binding])[] = [
			...groups,
			[plan.root, root]
		]

		return {
			namespaces: Arr.map(modules, ([, api]) => api),
			targets: new Map(
				Arr.flatMap(modules, ([commands, api]) =>
					Arr.flatMap(commands, (command) =>
						command.role._tag === "Primary"
							? [[command.operation, { api, names: command.role.api }] as const]
							: []
					)
				)
			)
		}
	})

/**
 * The header fields a group module's `Command.make` sets, which its root table entry carries
 * (`runtime/groups.ts` `Header`): today the name only.
 */
interface GroupHeader {
	readonly name: string
}

const headerOf = (group: PlannedGroup): GroupHeader => ({ name: group.name })

/** A child group's cli module, bound in its parent's module under `<Namespace>Cli`. */
const childBinding = (child: PlannedGroup): Effect.Effect<Binding, CliEmitError> =>
	Effect.gen(function* binding() {
		const name = yield* identifier(cliAlias(child))
		const from = yield* specifier(`./${child.segment}.ts`, new UnprintableName())

		return { from, kind: "Namespace", name }
	})

const groupFile = (
	group: PlannedGroup,
	built: Commands,
	children: readonly PlannedGroup[],
	namespaces: readonly Binding[]
) =>
	Effect.gen(function* file() {
		const { emitted, statements } = built
		const commands = Arr.map(emitted, (command) => ident(command.identifier))
		const modules = yield* Effect.forEach(children, childBinding)
		const nested = Arr.map(modules, (module) =>
			member(ident(module.name), fixedMemberName("group"))
		)
		const subcommands = [...commands, ...nested]
		const all: Statement[] = [
			...statements,
			{
				_tag: "Const",
				asConst: false,
				docs: [],
				exported: true,
				name: fixedIdentifier("group"),
				type: inferred,
				value: piped(fn("Command.make", str(headerOf(group).name)), [
					fn("Command.withSubcommands", arr(subcommands))
				])
			}
		]
		yield* checkDistinct(declaredNames(all))

		const imports = yield* moduleImports(all, [...namespaces, ...modules])
		const content = yield* printModule({ imports, start: importedOnly, statements: all })

		return { content, path: `src/cli/${group.segment}.ts` }
	})

/**
 * `commands.module` as the config read it: `./` then plain segments inside the package root.
 */
type CommandsModule = Extract<AuthorConfig["commands"], { _tag: "Declared" }>["module"]

/** `commands.module` as `cli/root.ts` imports it: its segments under `../../`. */
const commandsModule = (module: CommandsModule) =>
	specifier(`../../${Str.slice(2)(module)}`, new UnprintableName())

const authorCommands = (config: AuthorConfig) =>
	Effect.gen(function* commands() {
		const declared = config.commands
		if (declared._tag === "GeneratedOnly") {
			return { bindings: [], names: [] }
		}

		const from = yield* commandsModule(declared.module)
		const names: Array<Identifier> = []
		for (const name of declared.names) {
			const folded = foldIdentifier(name, "camel")
			if (Result.isFailure(folded)) {
				return yield* refuse(new UnprintableName(), name)
			}

			names.push(folded.success.name)
		}

		return {
			bindings: Arr.map(names, (name): Binding => ({ from, kind: "Named", name })),
			names
		}
	})

const globalSettings: readonly string[] = [
	"BaseUrl.baseUrlSetting",
	"BaseUrl.serverSetting",
	"BaseUrl.serverVariableSetting",
	"Auth.allowCredentialsForBaseUrl",
	"Output.OutputPath",
	"Output.Force",
	"Describe.describeFlag",
	"Client.timeoutSetting",
	"Output.idleTimeoutSetting",
	"Client.retriesSetting",
	"Client.retryUnsafeSetting",
	"Client.verboseSetting",
	"Output.Raw",
	"Output.MaxRecordBytes",
	"Output.errorFormatSetting",
	"Output.dryRunSetting"
]

/**
 * One table row per top-level group: its header and a thunk importing its module by a literal
 * specifier, so the module loads only when `Groups.root` selects it (design 4.1 Lazy root).
 */
const tableEntry = (group: PlannedGroup) =>
	specifier(`./${group.segment}.ts`, new UnprintableName()).pipe(
		Effect.map((from) =>
			obj([
				["load", arrow([], dynamicImport(from))],
				["name", str(headerOf(group).name)]
			])
		)
	)

/** The root's parameters, `args` and `groups`: a command of either name would be shadowed. */
const rootParameters: readonly string[] = ["args", "groups"]

const rootFile = (
	topLevel: readonly PlannedGroup[],
	built: Commands,
	plan: NamePlan,
	config: AuthorConfig,
	namespaces: readonly Binding[]
) =>
	Effect.gen(function* file() {
		const { emitted, statements } = built
		const author = yield* authorCommands(config)
		const prefix = str(config.envPrefix)
		const commands = Arr.map(emitted, (command) => ident(command.identifier))
		const others = [...commands, ...Arr.map(author.names, ident)]
		const files: readonly Statement[] =
			plan.credentials.length === 0
				? []
				: [
						{
							_tag: "Const",
							asConst: false,
							docs: [],
							exported: false,
							name: fixedIdentifier("credentialFiles"),
							type: inferred,
							value: arr(
								Arr.map(plan.credentials, (credential) =>
									fn("Auth.credentialFileSetting", str(credential.scheme))
								)
							)
						}
					]
		const globals = arr(Arr.map(globalSettings, (setting) => path(setting)))
		const settings =
			plan.credentials.length === 0
				? globals
				: fn("Arr.appendAll", globals, path("credentialFiles"))
		const credentialFiles = plan.credentials.length === 0 ? arr([]) : path("credentialFiles")
		/** The loaded groups come first, then the untagged and author commands, as the eager order was. */
		const subcommands =
			others.length === 0 ? path("groups") : fn("Arr.appendAll", path("groups"), arr(others))
		const header = (children: Expr) =>
			piped(fn("Command.make", str(config.binName)), [
				fn("Command.withSubcommands", children),
				fn("Command.withGlobalFlags", settings)
			])
		const entries = yield* Effect.forEach(topLevel, tableEntry)
		/**
		 * With no top-level group there is nothing to load, and an empty table would infer `unknown`
		 * requirements, so the root is the header over the other commands, a value.
		 */
		const shape: RootShape = topLevel.length === 0 ? "whole" : "lazy"
		const rootDeclarations = (): Statement[] => {
			switch (shape) {
				case "lazy":
					return [
						{
							_tag: "Const",
							asConst: false,
							docs: [],
							exported: true,
							name: fixedIdentifier("table"),
							type: inferred,
							value: arr(entries)
						},
						{
							_tag: "Const",
							asConst: false,
							docs: [],
							exported: true,
							name: fixedIdentifier("root"),
							type: inferred,
							value: arrow(
								[typedParam(fixedIdentifier("args"), typeReadonlyArray(typeKeyword("string")))],
								fn(
									"Groups.root",
									path("table"),
									arrow([param(fixedIdentifier("groups"))], header(subcommands)),
									path("args")
								)
							)
						}
					]
				case "whole":
					return [
						{
							_tag: "Const",
							asConst: false,
							docs: [],
							exported: true,
							name: fixedIdentifier("root"),
							type: inferred,
							value: header(arr(others))
						}
					]
			}
		}
		const all: Statement[] = [
			...statements,
			...files,
			...rootDeclarations(),
			{
				_tag: "Const",
				asConst: false,
				docs: [],
				exported: true,
				name: fixedIdentifier("services"),
				type: inferred,
				value: fn(
					"Layer.mergeAll",
					fn("BaseUrl.layer", path("servers"), prefix),
					fn("Auth.layer", path("security"), credentialFiles),
					fn("Auth.redactedNames", path("security")),
					path("Input.stdinClaimLayer")
				)
			}
		]
		yield* checkDistinct([...declaredNames(all), ...author.names, ...rootParameters])

		const imports = yield* moduleImports(all, [...namespaces, ...rootBindings, ...author.bindings])
		const content = yield* printModule({ imports, start: importedOnly, statements: all })
		const printed: EmittedFile = { content, path: "src/cli/root.ts" }

		return { file: printed, shape }
	})

const byPath = Order.mapInput(Order.String, (file: EmittedFile) => file.path)

/** A group's built commands, and once it is kept, its kept child groups in plan order. */
interface BuiltGroup {
	readonly commands: Commands
	readonly group: PlannedGroup
}

interface KeptGroup extends BuiltGroup {
	readonly children: readonly PlannedGroup[]
}

/**
 * The groups emitted, in plan order, each with its emitted child groups: a group is emitted when
 * it keeps a command or has an emitted child group. The plan holds groups parents before children
 * and plans every parent (`TAG-06`), so one pass from the last group settles each group's
 * children before the group.
 */
const keptGroups = (built: readonly BuiltGroup[]): readonly KeptGroup[] => {
	/** Each group's kept children, last first, gathered as the pass reaches them. */
	const childrenOf = new Map<string, PlannedGroup[]>()
	const kept: KeptGroup[] = []
	for (const { commands, group } of Arr.reverse(built)) {
		const children = childrenOf.getOrInsertComputed(group.tag, () => [])
		if (commands.emitted.length === 0 && children.length === 0) {
			continue
		}

		kept.push({ children: Arr.reverse(children), commands, group })
		if (group.parent.kind === "nested") {
			childrenOf.getOrInsertComputed(group.parent.tag, () => []).push(group)
		}
	}

	return Arr.reverse(kept)
}

/**
 * The places (`placeOf`) of the stored schema objects whose `default` normalize refused (S30-27,
 * D-OC3: a refused default is not shown): each validation-copy edit under that code removes the
 * `default` member of the object at its key and path, so help reads the one fact normalize
 * records rather than re-checking conformance. Only the 3.0 line records one.
 */
const refusedDefaultsOf = (edits: readonly SchemaEdit[]): ReadonlySet<string> =>
	new Set(
		Arr.flatMap(edits, (edit) =>
			removesNonconformingDefault(edit)
				? [placeOf({ key: edit.key, tokens: edit.path.slice(0, -1) })]
				: []
		)
	)

/**
 * Emits the V1 `cli/` layer (design 4.1, 4.4, 4.6, 4.8, 5, 6.6, 8.3; §14 D4, D5): `cli/<group>.ts`
 * per planned group with one `Command.make` per planned command (inline `Flag` and `Argument`
 * constructors, three-state booleans, a handler that builds the body, calls the operation's one
 * `api/` builder, in its primary command's module, at its parameters' keys and runs `Output.send`), its
 * describe binding and help notes, and `group`, so an alias is a full command for its operation;
 * and `cli/root.ts` with the untagged commands, the header table that loads each top-level group
 * by a literal `import()`, `root` building the root command and its global settings through
 * `Groups.root` from the arguments (or, with no top-level group, `root` the root command itself,
 * the output's `root` shape saying which, for `main.ts`), the author-owned commands, and
 * `services`. Files are sorted by
 * path. An operation the layer cannot express is refused alone (`CliRefusal`), and a group left
 * with no command and no emitted child group is not emitted.
 */
export const emitCli = (
	input: CliEmitInput
): Effect.Effect<CliEmitOutput, CliEmitError | PrinterError> =>
	Effect.gen(function* emit() {
		const { api, config, plan } = input
		const { namespaces, targets } = yield* targetsOf(plan)
		const context: CommandContext = {
			api,
			defs: api.schemas.defs,
			diagnostics: input.diagnostics,
			domain: plan.domain,
			envPrefix: config.envPrefix,
			plan,
			refusedDefaults: refusedDefaultsOf(input.validationEdits),
			targets
		}
		/**
		 * Each operation's outcome, built once, at its first command: every command of it has its
		 * flags, positionals and constants (`makeFlagPlans`), so the outcome is each one's, and a
		 * refused operation is refused once however many commands it has.
		 */
		const outcomes = new Map<Operation, OperationOutcome>()
		const outcomeOf: OutcomeOf = (command) =>
			Effect.gen(function* outcome() {
				const known = outcomes.get(command.operation)
				if (known !== undefined) {
					return known
				}

				const made = yield* operationOutcome(command, context)
				outcomes.set(command.operation, made)

				return made
			})
		const built = yield* Effect.forEach(plan.groups, (group) =>
			Effect.map(commandsOf(group.commands, outcomeOf), (commands) => ({ commands, group }))
		)
		const rootCommands = yield* commandsOf(plan.root, outcomeOf)
		const kept = keptGroups(built)
		const groupFiles = yield* Effect.forEach(kept, ({ children, commands, group }) =>
			groupFile(group, commands, children, namespaces)
		)
		const rootModule = yield* rootFile(
			Arr.flatMap(kept, ({ group }) => (group.parent.kind === "top" ? [group] : [])),
			rootCommands,
			plan,
			config,
			namespaces
		)

		const emitted = new Set(
			Arr.flatMap([...outcomes], ([operation, outcome]) =>
				outcome._tag === "Emitted" ? [operation] : []
			)
		)

		return {
			emitted: Arr.filter(api.operations, (operation) => emitted.has(operation)),
			files: Arr.sort(Arr.append(groupFiles, rootModule.file), byPath),
			refusals: Arr.flatMap([...outcomes.values()], (outcome) =>
				outcome._tag === "Refused" ? [outcome.refusal] : []
			),
			root: rootModule.shape
		}
	})
