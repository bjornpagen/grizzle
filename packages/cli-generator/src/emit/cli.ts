import { jsonText, type Json } from "@bjornpagen/grizzle-text/utf8"
import {
	Array as Arr,
	Data,
	Effect,
	JsonPointer,
	Option,
	Order,
	Predicate,
	Record,
	Result,
	String as Str
} from "effect"
import {
	bodySelection,
	buildsParameter,
	encodesByKey,
	formParts,
	inputKeys,
	isRange,
	isScalarArraySchema,
	mixedParts,
	scalarTypeOf,
	takesJsonContent
} from "#emit/api.ts"
import type { BodySelection, FormPart, NestedFormPart, PartHeader } from "#emit/api.ts"
import { operationHelp } from "#emit/help.ts"
import type { HelpBodyField, HelpFlag, HelpPartOption } from "#emit/help.ts"
import type { EmittedFile } from "#emit/package.ts"
import {
	arr,
	arrow,
	bool,
	call,
	dynamicImport,
	fixedMemberName,
	fixedModuleSpecifier,
	fn,
	ident,
	isMemberName,
	isModuleSpecifier,
	member,
	newExpr,
	num,
	obj,
	path,
	printModule,
	str,
	typeKeyword,
	typeReadonlyArray
} from "#emit/printer.ts"
import type {
	Expr,
	Import,
	MemberName,
	ModuleSpecifier,
	PrinterError,
	Statement
} from "#emit/printer.ts"
import {
	NameClash,
	type OperationReason,
	operationRules,
	ReservedSegment,
	UnknownParent,
	UnknownPrimary,
	UnplannedParameter,
	UnprintableName,
	UnresolvedSchema,
	UnsafeCommandsModule,
	UnsupportedBody,
	UnsupportedFlag,
	UnsupportedParameter
} from "#emit/reasons.ts"
import type { AuthorConfig } from "#model/author-config.ts"
import { stripUnsafeText } from "#model/brands.ts"
import { defsKeyOf } from "#model/defs-ref.ts"
import type { Diagnostic } from "#model/diagnostic.ts"
import type { Api, MediaAlternative, Operation, Parameter } from "#model/entities.ts"
import { isArray, isObject, type JsonObject } from "#model/json-tree.ts"
import { formatPointer } from "#model/pointer.ts"
import type { SpecLine } from "#model/spec-section.ts"
import { constantOf } from "#names/constant.ts"
import {
	domainSchemasNamespace,
	packageImports,
	rootNamespaceImports,
	rootRenamedImports,
	runtimeNamespaces
} from "#names/domain.ts"
import type { BodyConstant } from "#names/flatten.ts"
import { flattenBody, isBooleanSchema, isPositionalBody } from "#names/flatten.ts"
import { fixedIdentifier, foldIdentifier, type Identifier, isIdentifier } from "#names/fold.ts"
import type {
	ApiNames,
	NamePlan,
	PlannedCommand,
	PlannedFlag,
	PlannedGroup,
	PlannedPositional
} from "#names/index.ts"
import { envPrefixOf, rootNamespace } from "#names/plan.ts"
import { removesNonconformingDefault } from "#normalize/schemas.ts"
import type { SchemaEdit } from "#normalize/schemas.ts"
import type { FieldEncoding, NumericKind } from "#runtime-src/runtime/input.ts"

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
type PackageReason =
	| NameClash
	| ReservedSegment
	| UnknownParent
	| UnknownPrimary
	| UnplannedParameter
	| UnprintableName
	| UnresolvedSchema
	| UnsafeCommandsModule

/**
 * The plan, model or author config holds something the `cli/` layer cannot express. An SSE body is
 * UnsupportedBody, and so is a multipart body the runtime writer cannot send exactly
 * (`formParts` names why), alone or beside other media; an XML body is opaque `--body-file` bytes,
 * like a binary one, and a text or sequential body is the operator's `--body` text or
 * `--body-file` stream (design 6.3).
 * UnsupportedFlag is a flag with no call-expression form today: an integer field whose width the
 * walk cannot settle, and a required boolean parameter (absent would send `false`).
 * UnsupportedParameter is a parameter the `api/` layer does not build (`buildsParameter`), a
 * boolean path parameter, or a path array before another positional (a repeated argument would take
 * the later ones). Those three refuse one operation (`CliRefusal`); every other reason fails
 * `emitCli`.
 */
export class CliEmitError extends Data.TaggedError("CliEmitError")<{
	readonly reason: OperationReason | PackageReason
	readonly subject: string
}> {}

/** Whether a reason refuses its operation alone. */
const isOperationReason = (reason: CliEmitError["reason"]): reason is OperationReason =>
	reason._tag === "UnsupportedBody" ||
	reason._tag === "UnsupportedFlag" ||
	reason._tag === "UnsupportedParameter"

/**
 * An operation-scope refusal: the operation's command is not emitted, the rest of the package
 * is. `reason` is its reason's EMT-1 rule and `subject` names the parameter, flag or media type.
 */
export interface CliRefusal {
	readonly operation: Operation["key"]
	readonly reason: (typeof operationRules)[OperationReason["_tag"]]
	readonly scope: "operation"
	readonly subject: string
}

/**
 * What `cli/root.ts` exports as `root`, which `main.ts` runs: with a top-level group, `lazy`, a
 * function of the arguments that loads the groups they select (design 4.1 Lazy root); with none,
 * `whole`, the root command itself, as there is no group to load.
 */
export type RootShape = "lazy" | "whole"

/**
 * The emitted `cli/` files, sorted by path, the operations refused in operation order, and the
 * shape of the root `cli/root.ts` exports.
 */
interface CliEmitOutput {
	readonly files: readonly EmittedFile[]
	readonly refusals: readonly CliRefusal[]
	readonly root: RootShape
}

type Entry = readonly [string, Expr]

const refuse = (reason: CliEmitError["reason"], subject: string) =>
	new CliEmitError({ reason, subject })

const identifier = (name: string): Effect.Effect<Identifier, CliEmitError> =>
	isIdentifier(name) ? Effect.succeed(name) : Effect.fail(refuse(new UnprintableName(), name))

const memberName = (name: string): Effect.Effect<MemberName, CliEmitError> =>
	isMemberName(name) ? Effect.succeed(name) : Effect.fail(refuse(new UnprintableName(), name))

const specifier = (
	value: string,
	reason: CliEmitError["reason"]
): Effect.Effect<ModuleSpecifier, CliEmitError> =>
	isModuleSpecifier(value) ? Effect.succeed(value) : Effect.fail(refuse(reason, value))

const pipe = (head: Expr, args: readonly Expr[]): Expr =>
	args.length === 0 ? head : call(member(head, fixedMemberName("pipe")), args)

const flags = path("flags")

/**
 * Segments of the modules every package has (`api/servers.ts`, `api/security.ts`, `api/root.ts`
 * and `cli/root.ts`). The names plan refuses them first (`TAG-02/reserved-segment`).
 */
const reservedSegments: ReadonlySet<string> = new Set(["root", "security", "servers"])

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
 * `Argument.withDescription`), or none when the description has no text.
 */
const descriptionStep = (combinator: string, description: string): readonly Expr[] =>
	Option.toArray(Option.map(describedBy(description), (text) => fn(combinator, text)))

/**
 * A secret flag's description argument: `Option.some` of the sanitized description, or
 * `Option.none()` when the property has none.
 */
const secretDescription = (description: string): Expr =>
	Option.match(describedBy(description), {
		onNone: () => fn("Option.none"),
		onSome: (text) => fn("Option.some", text)
	})

const own = (record: JsonObject, key: string): Json | undefined =>
	Record.has(record, key) ? record[key] : undefined

/** A bound outside the safe-integer range makes an integer field a digit string (design 4.5). */
const boundKeywords: readonly string[] = [
	"exclusiveMaximum",
	"exclusiveMinimum",
	"maximum",
	"minimum"
]

interface FieldNode {
	readonly allOf: readonly Json[]
	readonly contentEncoding: string | undefined
	readonly contentMediaType: string | undefined
	readonly default: Option.Option<Json>
	readonly deprecated: boolean
	readonly enum: Option.Option<readonly Json[]>
	readonly format: string | undefined
	readonly int64: boolean
	readonly items: Json | undefined
	readonly maxLength: Option.Option<number>
	readonly prose: Option.Option<string>
	readonly properties: JsonObject | undefined
	readonly readOnly: boolean
	readonly ref: string | undefined
}

/**
 * One node of the walk, read shallowly: only the keywords `FieldNode` holds, never its subtree.
 * `None` for a node the walk cannot read: not an object, or a `$ref` that is not a string. A
 * `default` normalize refused reads as absent.
 */
const fieldNode = (json: Json, refusedDefaults: ReadonlySet<Json>): Option.Option<FieldNode> => {
	if (!isObject(json)) {
		return Option.none()
	}

	const ref = own(json, "$ref")
	if (ref !== undefined && !Predicate.isString(ref)) {
		return Option.none()
	}

	const allOf = own(json, "allOf")
	const values = own(json, "enum")
	const properties = own(json, "properties")
	const maxLength = own(json, "maxLength")
	const unsafe = Arr.some(boundKeywords, (keyword) => {
		const bound = own(json, keyword)

		return Predicate.isNumber(bound) && Math.abs(bound) > Number.MAX_SAFE_INTEGER
	})

	const text = (key: string): string | undefined => {
		const value = own(json, key)

		return Predicate.isString(value) ? value : undefined
	}

	return Option.some({
		allOf: isArray(allOf) ? allOf : [],
		contentEncoding: text("contentEncoding"),
		contentMediaType: text("contentMediaType"),
		default: refusedDefaults.has(json) ? Option.none() : Record.get<string, Json>(json, "default"),
		deprecated: own(json, "deprecated") === true,
		enum: isArray(values) ? Option.some(values) : Option.none(),
		format: text("format"),
		int64: own(json, "format") === "int64" || unsafe,
		items: own(json, "items"),
		maxLength:
			Predicate.isNumber(maxLength) && Number.isSafeInteger(maxLength) && maxLength >= 0
				? Option.some(maxLength)
				: Option.none(),
		properties: isObject(properties) ? properties : undefined,
		prose: Arr.findFirst([own(json, "description"), own(json, "title")], Predicate.isString),
		readOnly: own(json, "readOnly") === true,
		ref
	})
}

/**
 * Which flag an integer field takes: `int64` (`Input.int64Flag`) when a node on its scalar's `$ref`
 * chain (an array's `items` for a repeated flag) is `int64` or has an unsafe bound, `safe`
 * (`Input.numericFlag`) otherwise, and `unsettled` when the walk cannot reach that scalar (an
 * unreadable node or a cycle).
 */
type IntegerWidth = "int64" | "safe" | "unsettled"

interface FieldSchema {
	readonly description: string
	/**
	 * The text encoding of a base64 string field (3.0 `format: byte`; 3.1+ `contentEncoding`),
	 * read from the end of the `$ref` chain as the name plan's walk reads it.
	 */
	readonly encoding: FieldEncoding | undefined
	readonly integer: IntegerWidth
	/**
	 * The tightest `maxLength` on the `$ref` chain: for a binary body, its byte limit (MED-21).
	 */
	readonly maxLength: Option.Option<number>
	readonly mediaType: string | undefined
	/**
	 * The annotations help notes (SCH-29, 49, 50, 51): the first `enum` and `default` on the `$ref`
	 * chain (an array's `items` too, for `enum`), and whether any node is read-only or deprecated.
	 */
	readonly notes: HelpBodyField
	/**
	 * Whether any node on the scalar's `$ref` chain (an array's `items` for a repeated flag) is
	 * `format: password`, so a multipart file part's flag reads as a secret (ruling DR4).
	 */
	readonly password: boolean
}

/**
 * The node chain a schema reaches through `$ref`, starting at the schema itself; `settled` when
 * it ends at a node without `$ref`.
 */
interface Chain {
	readonly nodes: readonly FieldNode[]
	readonly settled: boolean
}

type Work =
	| { readonly _tag: "Direct"; readonly node: FieldNode }
	| { readonly _tag: "Expand"; readonly json: Json }

/**
 * The text encoding of a base64 string node: `contentEncoding` on every line, or `format: byte`
 * without one on 3.0 only (FMT-10), as `flattenBody` reads it.
 */
const encodingOf = (node: FieldNode, line: SpecLine): FieldEncoding | undefined => {
	if (node.contentEncoding === "base64" || node.contentEncoding === "base64url") {
		return node.contentEncoding
	}

	return line === "3.0" && node.contentEncoding === undefined && node.format === "byte"
		? "base64"
		: undefined
}

/**
 * The stored `$defs`, the nodes among them whose `default` normalize refused (S30-27), and the
 * OpenAPI line, which decides whether `format: byte` is a base64 encoding.
 */
interface FieldStore {
	readonly defs: JsonObject
	readonly line: SpecLine
	readonly refusedDefaults: ReadonlySet<Json>
}

/**
 * A body field's schema: the property a field flag writes, for its description and `int64` check.
 * The walk follows `$ref`, `properties`, `allOf` members and an array's `items`, each node once
 * per pointer token, so a cycle ends.
 */
const fieldSchema = (
	{ defs, line, refusedDefaults }: FieldStore,
	rootKey: string,
	pointer: string,
	repeated: boolean
): FieldSchema => {
	const chain = (start: Json | undefined): Chain => {
		const nodes: FieldNode[] = []
		const seen = new Set<Json>()
		let current = start
		while (current !== undefined && !seen.has(current)) {
			seen.add(current)

			const node = fieldNode(current, refusedDefaults)
			if (Option.isNone(node)) {
				break
			}

			nodes.push(node.value)

			const { ref } = node.value
			if (ref === undefined) {
				return { nodes, settled: true }
			}

			const key = defsKeyOf(ref)
			current = key === undefined ? undefined : own(defs, key)
		}

		return { nodes, settled: false }
	}
	/** Depth first, in declaration order: a node's own `properties`, then its `allOf` members. */
	const property = (start: Json, name: string): Json | undefined => {
		const seen = new Set<Json>([start])
		const pending: Work[] = [{ _tag: "Expand", json: start }]
		for (let work = pending.pop(); work !== undefined; work = pending.pop()) {
			if (work._tag === "Direct") {
				const found =
					work.node.properties === undefined ? undefined : own(work.node.properties, name)
				if (found !== undefined) {
					return found
				}

				continue
			}

			const later: Work[] = []
			for (const node of chain(work.json).nodes) {
				later.push({ _tag: "Direct", node })
				for (const part of node.allOf) {
					if (!seen.has(part)) {
						seen.add(part)
						later.push({ _tag: "Expand", json: part })
					}
				}
			}

			for (const next of Arr.reverse(later)) {
				pending.push(next)
			}
		}

		return undefined
	}
	let target = own(defs, rootKey)
	for (const token of Arr.map(Arr.drop(Str.split(pointer, "/"), 1), JsonPointer.unescapeToken)) {
		target = target === undefined ? undefined : property(target, token)
	}

	const field = chain(target)
	const items = repeated ? chain(field.nodes.at(-1)?.items) : { nodes: [], settled: true }
	const reached = Arr.appendAll(field.nodes, items.nodes)
	const width = (): IntegerWidth => {
		if (Arr.some(reached, (node) => node.int64)) {
			return "int64"
		}

		return field.settled && items.settled ? "safe" : "unsettled"
	}

	const last = field.nodes.at(-1)
	const encoding = last === undefined ? undefined : encodingOf(last, line)

	const bounds = Arr.getSomes(Arr.map(field.nodes, (node) => node.maxLength))

	const notes: HelpBodyField = {
		default: Arr.findFirst(field.nodes, (node) => node.default),
		deprecated: Arr.some(field.nodes, (node) => node.deprecated),
		enum: Option.getOrUndefined(Arr.findFirst(reached, (node) => node.enum)),
		readOnly: Arr.some(field.nodes, (node) => node.readOnly)
	}

	return {
		description: Option.getOrElse(
			Arr.findFirst(field.nodes, (node) => node.prose),
			() => ""
		),
		encoding,
		integer: width(),
		maxLength: Arr.isReadonlyArrayNonEmpty(bounds)
			? Option.some(Arr.min(bounds, Order.Number))
			: Option.none(),
		mediaType: last?.contentMediaType,
		notes,
		password: Arr.some((repeated ? items : field).nodes, (node) => node.format === "password")
	}
}

const unknownField: FieldSchema = {
	description: "",
	encoding: undefined,
	integer: "unsettled",
	maxLength: Option.none(),
	mediaType: undefined,
	notes: { default: Option.none(), deprecated: false, enum: undefined, readOnly: false },
	password: false
}

type BodyFlagSource = Extract<PlannedFlag["source"], { readonly _tag: "Body" }>

/** The body alternative a field flag writes into, and that field's schema. */
const bodyField = (operation: Operation, source: BodyFlagSource, store: FieldStore) => {
	const alternative = Arr.findFirst(operation.body?.alternatives ?? [], (candidate) =>
		source.media.includes(candidate.mediaType)
	)
	const schema = Option.match(
		Option.flatMap(alternative, (found) => Option.fromUndefinedOr(found.schema)),
		{
			onNone: () => unknownField,
			onSome: ({ key }) => fieldSchema(store, key, source.wireName, source.repeated)
		}
	)

	return { alternative, schema }
}

/**
 * Where an operation's builder and meta live: its primary command's `api/` module (design 4.4), as
 * the namespace binding a module calling it imports.
 */
interface Target {
	readonly api: Binding
	readonly names: ApiNames
}

interface CommandContext extends FieldStore {
	readonly api: Api
	readonly diagnostics: readonly Diagnostic[]
	readonly domain: NamePlan["domain"]
	/** The author config's environment prefix, which each command's run record reads. */
	readonly envPrefix: string
	readonly plan: NamePlan
	readonly targets: ReadonlyMap<Operation, Target>
}

const parameterOf = (
	operation: Operation,
	location: string,
	wireName: string
): Option.Option<Parameter> =>
	Arr.findFirst(
		operation.parameters,
		(parameter) => parameter.location === location && parameter.wireName === wireName
	)

/** What typing a header-shaped value reads: a parameter, or a part header typed as one (ENC-03). */
type Typed = Pick<Parameter, "location" | "schema" | "serialization">

/**
 * Whether a styled parameter is an array of scalar items, given once per item (design 6.1). A
 * `content` parameter is one value, whatever its schema.
 */
const isArrayParameter = (
	parameter: Pick<Typed, "schema" | "serialization">,
	context: CommandContext
) =>
	Effect.gen(function* scalarArray() {
		if (parameter.serialization.kind === "content") {
			return false
		}

		const array = isScalarArraySchema(context.defs, parameter.schema.key)
		if (Result.isFailure(array)) {
			return yield* refuse(new UnresolvedSchema(), array.failure)
		}

		return array.success
	})

/**
 * Whether a styled parameter takes JSON (design 6.1): an object, or a union the scalar switch
 * covers (`nonStandardScalars`, design 6.1 Scalar switch). The operator gives it as JSON, which the
 * builder hands to the style serializer. A `content` parameter is one value whatever its schema.
 */
const isObjectParameter = ({ serialization }: Pick<Typed, "serialization">): boolean =>
	serialization.kind === "style" &&
	(serialization.objectValued || serialization.nonStandardScalars !== undefined)

/**
 * Whether a parameter flag takes JSON text: an object parameter, or a JSON content one. Its help
 * names the value json; the callers add that metavar as a step of the flag's one chain.
 */
const takesJsonText = (parameter: Typed): boolean =>
	isObjectParameter(parameter) ||
	(parameter.serialization.kind === "content" &&
		takesJsonContent(parameter.location, parameter.serialization.mediaType))

/**
 * The numeric kind of an `integer` or `number` parameter, or of its items for an array (design
 * 6.1): the runtime checks the operator's text against that grammar and sends it unchanged. A
 * `content` parameter is one value whatever its schema, so it has none.
 */
const numericKindOf = (parameter: Typed, context: CommandContext) =>
	Effect.gen(function* numeric() {
		let kind: NumericKind | undefined
		if (parameter.serialization.kind === "style") {
			const type = scalarTypeOf(context.defs, parameter.schema.key)
			if (Result.isFailure(type)) {
				return yield* refuse(new UnresolvedSchema(), type.failure)
			}

			if (type.success === "integer" || type.success === "number") {
				kind = type.success
			}
		}

		return kind
	})

const parameterDescription = (parameter: Parameter): string =>
	parameter.docs.description ?? parameter.docs.summary ?? ""

/** The notice step of a deprecated parameter's flag or argument (PRM-07); none for any other. */
const deprecation = (parameter: Parameter, combinator: string, name: string): readonly Expr[] =>
	parameter.deprecated ? [fn(combinator, str(name))] : []

const positionalEntry = (
	operation: Operation,
	positional: PlannedPositional,
	last: boolean,
	context: CommandContext
) =>
	Effect.gen(function* entry() {
		const planned = parameterOf(operation, "path", positional.wireName)
		if (Option.isNone(planned)) {
			return yield* refuse(new UnplannedParameter(), `path:${positional.wireName}`)
		}

		const parameter = planned.value
		if (isBooleanSchema(context.defs, context.line, parameter.schema.key)) {
			return yield* refuse(new UnsupportedParameter(), `path:${positional.wireName}`)
		}

		const array = yield* isArrayParameter(parameter, context)
		if (array && !last) {
			return yield* refuse(new UnsupportedParameter(), `path:${positional.wireName}`)
		}

		const object = isObjectParameter(parameter)
		const numeric = yield* numericKindOf(parameter, context)
		let head = fn("Argument.String", str(positional.name))
		if (object) {
			head = fn("Input.jsonArgument", str(positional.name))
		} else if (numeric !== undefined) {
			head = fn("Input.numericArgument", str(positional.name), str(numeric))
		}

		const value = pipe(head, [
			...(object ? [fn("Argument.withMetavar", str("json"))] : []),
			...(array ? [fn("Argument.atLeast", num(1))] : []),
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
	arrow([{ name: fixedIdentifier("text") }], newExpr(path("Input.JsonNumber"), [path("text")]))
)

/** A body field flag's constructor and the steps before its presence wrapper. */
interface BodyFlagHead {
	readonly head: Expr
	readonly steps: readonly Expr[]
}

/**
 * An `integer` or `number` field is checked against the same grammar as an `integer` or `number`
 * parameter (an `int64` one as digits by `Input.int64Flag`), never parsed to a JavaScript number.
 * A JSON-valued field takes JSON text, named in help as an object parameter's is, and a multipart
 * `file` part flag carries a path, or `-` for stdin.
 */
const bodyFlagHead = (flag: PlannedFlag, kind: string, integer: IntegerWidth): BodyFlagHead => {
	if (kind === "json") {
		return {
			head: fn("Input.jsonFlag", str(flag.name)),
			steps: [fn("Flag.withMetavar", str("json"))]
		}
	}

	if (kind === "integer" && integer === "int64") {
		return { head: fn("Input.int64Flag", str(flag.name)), steps: [] }
	}

	if (kind === "string" || kind === "file") {
		return { head: fn("Flag.String", str(flag.name)), steps: [] }
	}

	if (flag.boolean || kind === "boolean") {
		return { head: fn("Flag.Boolean", str(flag.name)), steps: [] }
	}

	return {
		head: fn("Input.numericFlag", str(flag.name), str(kind === "integer" ? "integer" : "number")),
		steps: [asJsonNumber]
	}
}

/**
 * A JSON or form body property the runtime reads from a file and encodes (design 6.3 Binary): its
 * flag is a `file` flag inside a JSON or form alternative, where a multipart part flag of the same
 * kind is a part.
 */
const isEncodedField = (flag: PlannedFlag, alternative: MediaAlternative): boolean =>
	(alternative.codec === "json" || alternative.codec === "form") &&
	flag.source._tag === "Body" &&
	flag.source.kind === "file" &&
	!flag.source.repeated

const fileDescription = ({ description, encoding, mediaType }: FieldSchema): string =>
	Arr.join(
		Arr.filter(
			[
				description,
				`File path, or - for stdin; the ${encoding ?? "base64"} encoding is applied for you.`,
				...(mediaType === undefined ? [] : [`Content type: ${mediaType}.`])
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
	flag: PlannedFlag,
	alternative: Option.Option<MediaAlternative>
): Option.Option<FieldEncoding> => {
	const { source } = flag
	if (source._tag !== "Body" || source.kind !== "file") {
		return Option.none()
	}

	return Option.flatMap(
		Option.filter(alternative, ({ codec }) => codec === "multipart"),
		({ encoding }) =>
			Option.flatMap(
				Arr.findFirst(
					encoding,
					(rule) =>
						rule.target.kind === "property" && formatPointer([rule.target.name]) === source.wireName
				),
				(rule) => Option.fromUndefinedOr(rule.contentEncoding)
			)
	)
}

/** A field flag's help text; an encoded field the walk cannot settle an encoding for is refused. */
const fieldDescription = (
	flag: PlannedFlag,
	alternative: Option.Option<MediaAlternative>,
	schema: FieldSchema
) =>
	Effect.gen(function* described() {
		const encoding = partEncoding(flag, alternative)
		if (Option.isSome(encoding)) {
			return fileDescription({ ...schema, encoding: encoding.value })
		}

		if (!Option.exists(alternative, (found) => isEncodedField(flag, found))) {
			return schema.description
		}

		if (schema.encoding === undefined) {
			return yield* refuse(new UnsupportedFlag(), flag.name)
		}

		return fileDescription(schema)
	})

/**
 * A parameter flag's constructor. A `content` parameter's value (any location, `querystring`
 * included) is JSON data under JSON media and form querystring media (design 6.1), decoded the way
 * a non-flattened JSON field flag is, and the operator's string under any other media; a boolean
 * styled parameter is negatable, an object one takes JSON, and an `integer` or `number` one (per
 * item for an array) is checked against its grammar.
 */
const parameterFlagHead = (
	flag: PlannedFlag,
	parameter: Typed,
	object: boolean,
	numeric: NumericKind | undefined
): Expr => {
	const { location, serialization } = parameter
	if (serialization.kind === "content") {
		return takesJsonContent(location, serialization.mediaType)
			? fn("Input.jsonFlag", str(flag.name))
			: fn("Flag.String", str(flag.name))
	}

	if (object) {
		return fn("Input.jsonFlag", str(flag.name))
	}

	if (flag.boolean) {
		return fn("Flag.Boolean", str(flag.name))
	}

	return numeric === undefined
		? fn("Flag.String", str(flag.name))
		: fn("Input.numericFlag", str(flag.name), str(numeric))
}

type PartOptionSource = Extract<PlannedFlag["source"], { readonly _tag: "PartOption" }>

/**
 * The Encoding header a part header option sets, from the first multipart alternative it applies
 * to.
 */
const partHeaderOf = (operation: Operation, source: PartOptionSource) => {
	const { option } = source
	const applying = Arr.filter(operation.body?.alternatives ?? [], (alternative) =>
		source.media.includes(alternative.mediaType)
	)
	const rules = Arr.flatMap(applying, (alternative) => alternative.encoding)

	return Option.flatMap(
		Arr.findFirst(
			rules,
			({ target }) => target.kind === "property" && formatPointer([target.name]) === source.part
		),
		(rule) =>
			Arr.findFirst(
				rule.headers,
				(header) => option.kind === "header" && header.name === option.name
			)
	)
}

/**
 * A content type option takes one of the listed values, with no default (ENC-10). A part header
 * option is typed as a header parameter of its schema or content is, and is optional at parse:
 * `Input.partOptions` requires it only when its part is sent (ENC-03).
 */
const partOptionEntry = (
	flag: PlannedFlag,
	source: PartOptionSource,
	operation: Operation,
	context: CommandContext
) =>
	Effect.gen(function* entry() {
		if (source.option.kind === "content-type") {
			const choices = arr(Arr.map(source.option.choices, (choice) => str(choice)))

			return [
				flag.identifier,
				pipe(fn("Flag.Literals", str(flag.name), choices), [path("Flag.optional")])
			] as const
		}

		const found = partHeaderOf(operation, source)
		if (Option.isNone(found)) {
			return yield* refuse(new UnsupportedFlag(), flag.name)
		}

		const header = found.value
		const typed: Typed = { ...header, location: "header" }
		const array = yield* isArrayParameter(typed, context)
		const object = isObjectParameter(typed)
		const numeric = yield* numericKindOf(typed, context)
		const head = parameterFlagHead(flag, typed, object, numeric)
		const steps = [
			...(takesJsonText(typed) ? [fn("Flag.withMetavar", str("json"))] : []),
			array ? fn("Flag.atLeast", num(0)) : path("Flag.optional"),
			...(header.deprecated ? [fn("Input.deprecated", str(flag.name))] : [])
		]

		return [flag.identifier, pipe(head, steps)] as const
	})

/**
 * The flag of a whole-body input: `--body`, `--body-file`, or a positional body's `--part`
 * (HT:B15), repeated and kept in invocation order, each a path or `-`; `undefined` for any other.
 */
const wholeBodyEntry = (flag: PlannedFlag): Expr | undefined => {
	const { source } = flag
	if (source._tag !== "Body") {
		return undefined
	}

	if (source.kind === "body") {
		return path("Input.bodyFlag")
	}

	if (source.kind === "body-file") {
		return path("Input.bodyFileFlag")
	}

	return source.kind === "part"
		? pipe(fn("Flag.String", str(flag.name)), [
				fn("Flag.withMetavar", str("path|-")),
				fn("Flag.atLeast", num(0)),
				fn(
					"Flag.withDescription",
					str("Ordered multipart/mixed part from a file or stdin; repeat in order")
				)
			])
		: undefined
}

/**
 * A multipart `format: password` part is a file part (ruling DR4) whose help reads as the
 * secret-file flag's: `Input.secretPartFlag` carries the `path|-` metavar and the note.
 */
const isSecretPart = (
	source: BodyFlagSource,
	alternative: Option.Option<MediaAlternative>,
	schema: FieldSchema
): boolean =>
	source.kind === "file" &&
	Option.exists(alternative, ({ codec }) => codec === "multipart") &&
	schema.password

const secretPartEntry = (
	flag: PlannedFlag,
	alternative: Option.Option<MediaAlternative>,
	schema: FieldSchema
) =>
	Effect.gen(function* secretPart() {
		const text = yield* fieldDescription(flag, alternative, schema)
		const description = secretDescription(text)
		const repeated = flag.source._tag === "Body" && flag.source.repeated
		const presence = repeated ? fn("Flag.atLeast", num(0)) : path("Flag.optional")

		return [
			flag.identifier,
			pipe(fn("Input.secretPartFlag", str(flag.name), description), [presence])
		] as const
	})

/**
 * A flag's config entry. A `format: password` property's secret-file flag (design 13.1 R4) is the
 * m3-pw2 helper's, which carries its presence and its help note, after the property's sanitized
 * description when it has one.
 */
const flagEntry = (flag: PlannedFlag, operation: Operation, context: CommandContext) =>
	Effect.gen(function* entry() {
		const { source } = flag
		const whole = wholeBodyEntry(flag)
		if (whole !== undefined) {
			return [flag.identifier, whole] as const
		}

		if (source._tag === "Parameter") {
			const planned = parameterOf(operation, source.location, source.wireName)
			if (Option.isNone(planned)) {
				return yield* refuse(new UnplannedParameter(), `${source.location}:${source.wireName}`)
			}

			const parameter = planned.value
			/** A `content` parameter is one value, whatever its schema: never negatable, never repeated. */
			const styled = parameter.serialization.kind === "style"
			if (styled && parameter.required && flag.boolean) {
				return yield* refuse(new UnsupportedFlag(), flag.name)
			}

			const array = yield* isArrayParameter(parameter, context)
			const object = isObjectParameter(parameter)
			const numeric = yield* numericKindOf(parameter, context)
			const head = parameterFlagHead(flag, parameter, object, numeric)
			const presence = parameter.required ? [] : [path("Flag.optional")]
			/**
			 * A deprecated parameter's notice goes outside the presence wrapper, which settles whether
			 * the operator gave the flag (PRM-07).
			 */
			const steps = [
				...(takesJsonText(parameter) ? [fn("Flag.withMetavar", str("json"))] : []),
				...(array ? [fn("Flag.atLeast", num(parameter.required ? 1 : 0))] : presence),
				...deprecation(parameter, "Input.deprecated", flag.name),
				...descriptionStep("Flag.withDescription", parameterDescription(parameter))
			]

			return [flag.identifier, pipe(head, steps)] as const
		}

		if (source._tag === "PartOption") {
			return yield* partOptionEntry(flag, source, operation, context)
		}

		const { alternative, schema } = bodyField(operation, source, context)

		if (source.kind === "secret-file") {
			const text = yield* fieldDescription(flag, alternative, schema)
			const description = secretDescription(text)

			return [flag.identifier, fn("Input.secretFileFlag", str(flag.name), description)] as const
		}

		if (isSecretPart(source, alternative, schema)) {
			return yield* secretPartEntry(flag, alternative, schema)
		}

		if (source.kind === "integer" && schema.integer === "unsettled") {
			return yield* refuse(new UnsupportedFlag(), flag.name)
		}

		const description = yield* fieldDescription(flag, alternative, schema)
		const { head, steps: carried } = bodyFlagHead(flag, source.kind, schema.integer)
		const steps = [
			...carried,
			source.repeated ? fn("Flag.atLeast", num(0)) : path("Flag.optional"),
			...descriptionStep("Flag.withDescription", description)
		]

		return [flag.identifier, pipe(head, steps)] as const
	})

const flagValue = (key: string) => memberName(key).pipe(Effect.map((name) => member(flags, name)))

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

const wholeBody = (
	command: PlannedCommand,
	kind: "body" | "body-file"
): Effect.Effect<Expr, CliEmitError> =>
	Option.match(
		Arr.findFirst(
			command.flags,
			(candidate) => candidate.source._tag === "Body" && candidate.source.kind === kind
		),
		{
			onNone: () => Effect.succeed(fn("Option.none")),
			onSome: (flag) => flagValue(flag.identifier)
		}
	)

/** `--body` and `--body-file`: the operator's whole body, as given or beneath the field flags. */
const bodySources = (command: PlannedCommand) =>
	Effect.gen(function* sources() {
		const entries: readonly Entry[] = [
			["body", yield* wholeBody(command, "body")],
			["bodyFile", yield* wholeBody(command, "body-file")]
		]

		return entries
	})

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
) =>
	Effect.map(bodySources(command), (sources): AlternativePlan => ({
		head: fn(builder, obj([...sources, ...bound, ["required", bool(required)]])),
		parameter: "loaded",
		steps: []
	}))

/** MED-21: a binary body's `maxLength` counts its octets, so it bounds the upload. */
const byteBound = (alternative: MediaAlternative, context: CommandContext): readonly Entry[] =>
	alternative.schema === undefined
		? []
		: Option.toArray(
				Option.map(
					fieldSchema(context, alternative.schema.key, "", false).maxLength,
					(bytes): Entry => ["maxBytes", num(bytes)]
				)
			)

/**
 * The schema a JSON or form body is asserted against (design 4.5): its domain schema, or none when
 * its media type declares no schema, so any JSON value passes.
 */
type BodySchema =
	| { readonly _tag: "Declared"; readonly key: string; readonly reader: Expr }
	| { readonly _tag: "Undeclared" }

const domainNamespace = fixedIdentifier(domainSchemasNamespace[0])

/** A domain schema's reader, read through the `Domain` namespace every module imports `domain/schemas.ts` under. */
const domainReader = (name: Identifier): Effect.Effect<Expr, CliEmitError> =>
	Effect.map(memberName(name), (declared) => member(ident(domainNamespace), declared))

const bodySchemaOf = (
	alternative: MediaAlternative,
	context: CommandContext
): Effect.Effect<BodySchema, CliEmitError> => {
	const { schema } = alternative
	if (schema === undefined) {
		return Effect.succeed({ _tag: "Undeclared" })
	}

	const name = context.domain.get(schema.key)

	return name === undefined
		? Effect.fail(refuse(new UnresolvedSchema(), alternative.mediaType))
		: Effect.map(domainReader(name), (reader): BodySchema => ({
				_tag: "Declared",
				key: schema.key,
				reader
			}))
}

/** The reader the merged body is asserted by: the domain schema's, or `Read.anything`. */
const readerOf = (schema: BodySchema): Expr =>
	schema._tag === "Declared" ? schema.reader : path("Read.anything")

/**
 * The text encoding of an encoded field, from the body's schema; none for a body that declares no
 * schema, whose flags the walk never makes fields.
 */
const fieldEncoding = (
	schema: BodySchema,
	wireName: string,
	context: CommandContext
): FieldEncoding | undefined =>
	schema._tag === "Declared"
		? fieldSchema(context, schema.key, wireName, false).encoding
		: undefined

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
		const sources = yield* bodySources(command)
		const schema = yield* bodySchemaOf(alternative, context)
		const fields: Entry[] = []
		for (const flag of Arr.filter(command.flags, isFieldFlag)) {
			const { source } = flag
			if (source._tag !== "Body" || !source.media.includes(alternative.mediaType)) {
				continue
			}

			const value = yield* flagValue(flag.identifier)
			if (source.kind === "secret-file") {
				fields.push([
					source.wireName,
					fn(
						"Option.map",
						value,
						arrow(
							[{ name: fixedIdentifier("path") }],
							newExpr(path("Input.SecretField"), [
								obj([
									["flag", str(flag.name)],
									["path", path("path")]
								])
							])
						)
					)
				])
				continue
			}

			if (!isEncodedField(flag, alternative)) {
				fields.push([source.wireName, value])
				continue
			}

			const encoding = fieldEncoding(schema, source.wireName, context)
			if (encoding === undefined) {
				return yield* refuse(new UnsupportedFlag(), flag.name)
			}

			fields.push([
				source.wireName,
				fn(
					"Option.map",
					value,
					arrow(
						[{ name: fixedIdentifier("path") }],
						newExpr(path("Input.FileField"), [
							obj([
								["encoding", str(encoding)],
								["flag", str(flag.name)],
								["path", path("path")]
							])
						])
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
						Arr.map(bodyConstantsOf(context, alternative), (constant) => [
							constant.pointer,
							str(jsonText(constant.value))
						])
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
const flagValues = (flag: PlannedFlag, name: string) =>
	Effect.gen(function* values() {
		const repeated = flag.source._tag === "Body" && flag.source.repeated
		const value = yield* flagValue(flag.identifier)
		if (flag.source._tag === "Body" && flag.source.kind === "json" && !repeated) {
			return fn(
				"Effect.succeed",
				fn("Option.toArray", fn("Option.map", value, path("Serialize.jsonPart")))
			)
		}

		const list = repeated ? value : fn("Option.toArray", value)
		if (flag.source._tag !== "Body" || flag.source.kind !== "file") {
			return fn("Effect.succeed", list)
		}

		const source = path("source")
		const file = obj([
			["filename", fn("Multipart.partFilename", source, str(name))],
			["stream", path("bytes")]
		])

		return fn(
			"Effect.forEach",
			list,
			arrow(
				[{ name: fixedIdentifier("source") }],
				fn(
					"Effect.map",
					fn("Multipart.fileBody", str(flag.name), source),
					arrow([{ name: fixedIdentifier("bytes") }], file)
				)
			)
		)
	})

/**
 * A part's values: its flag's, or for a part nested by name (HT:B16) its nested parts' values,
 * each as a part's, gathered by `Serialize.nestedValues`.
 */
const partValues = (part: FormPart) =>
	Effect.gen(function* values() {
		if (part.nested === undefined) {
			return yield* flagValues(part.flag, part.name)
		}

		const members: Entry[] = []
		for (const inner of part.nested.parts) {
			members.push([inner.name, yield* flagValues(inner.flag, inner.name)])
		}

		return fn("Effect.map", fn("Effect.all", obj(members)), path("Serialize.nestedValues"))
	})

const isRepeatedPart = (flag: PlannedFlag): boolean =>
	flag.source._tag === "Body" && flag.source.repeated

/** The names of the parts among `parts` whose flag repeats. */
const repeatedNames = (parts: readonly { readonly flag: PlannedFlag; readonly name: string }[]) =>
	arr(
		Arr.map(
			Arr.filter(parts, (part) => isRepeatedPart(part.flag)),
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
		const { body } = command.operation
		const key = alternative.schema?.key
		if (body === undefined || key === undefined) {
			return { steps: [] }
		}

		const schemaName = context.domain.get(key)
		if (schemaName === undefined) {
			return yield* refuse(new UnresolvedSchema(), "multipart/form-data")
		}

		/**
		 * A part nested by name is asserted as its object, its nested parts by their own flags; it
		 * is named by its first nested flag when missing (HT:B16).
		 */
		const nested = Arr.flatMap(parts, (part) =>
			part.nested === undefined ? [] : [[part.name, partFlags(part.nested.parts)] as const]
		)
		/**
		 * A part nested by position with no item rule takes as many files as its positions; the
		 * assertion refuses one more, naming the part's flag, which only this layer spells.
		 */
		const positional = Arr.flatMap(parts, (part) =>
			part.positions === undefined || part.positions.item !== undefined
				? []
				: [
						[
							part.name,
							obj([
								["files", num(part.positions.positions.length)],
								["flag", str(part.flag.name)]
							])
						] as const
					]
		)
		const options = obj([
			["flags", obj(Arr.map(parts, (part) => [part.name, str(part.flag.name)] as const))],
			...(nested.length === 0 ? [] : ([["nested", obj(nested)]] as const)),
			...(positional.length === 0 ? [] : ([["positional", obj(positional)]] as const)),
			["repeated", repeatedNames(Arr.filter(parts, (part) => part.nested === undefined))],
			["required", bool(body.required)],
			["schema", yield* domainReader(schemaName)]
		])

		return {
			steps: [fn("Effect.flatMap", fn("Serialize.assertFormData", options))]
		}
	})

/** Whether the operator gave a flag at least once; a repeated flag's value is a list. */
const gaveFlag = (flag: PlannedFlag, repeated: boolean) =>
	Effect.map(flagValue(flag.identifier), (value) =>
		repeated ? fn("Option.isSome", fn("Option.fromIterable", value)) : fn("Option.isSome", value)
	)

/**
 * One part header's value as a header parameter (ENC-03, HDR-01), serialized by its style or
 * content as a header parameter is, and never required on its own: `Input.partOptions` settles
 * whether the sent part needs it. An array header's flag repeats, and its list is the value.
 */
const headerValue = (entry: PartHeader, array: boolean) =>
	Effect.gen(function* value() {
		const { flag, header } = entry
		const raw = yield* flagValue(flag.identifier)
		const { serialization } = header
		if (serialization.kind === "content") {
			return fn(
				"Serialize.headerContent",
				str(header.name),
				str(serialization.mediaType),
				fn("Option.getOrUndefined", raw),
				obj([["required", bool(false)]])
			)
		}

		const options = obj([
			["explode", bool(serialization.explode)],
			["required", bool(false)]
		])

		return fn(
			"Serialize.header",
			str(header.name),
			array ? raw : fn("Option.getOrUndefined", raw),
			options
		)
	})

interface KeyedPart {
	readonly check: Expr
	readonly choice: readonly [string, Expr]
}

/**
 * A keyed part (ENC-10, ENC-03): `Input.partOptions` refuses an option flag without the part and a
 * sent part without a required option, before any request, and `Serialize.chooseParts` moves the
 * sent part's values beside its type and header parameters under its key in the builder's form.
 */
const keyedPart = (part: FormPart, context: CommandContext) =>
	Effect.gen(function* keyed() {
		const { contentType, key } = part
		if (key === undefined) {
			return Option.none<KeyedPart>()
		}

		const options: Expr[] = []
		let type: Expr
		if (contentType._tag === "Declared") {
			type = str(contentType.mediaType)
		} else {
			type = yield* flagValue(contentType.flag.identifier)
			options.push(arr([str(contentType.flag.name), fn("Option.isSome", type), bool(true)]))
		}

		const headers: Expr[] = []
		for (const entry of part.headers) {
			const { header } = entry
			const array = yield* isArrayParameter(header, context)
			const given = yield* gaveFlag(entry.flag, array)
			options.push(arr([str(entry.flag.name), given, bool(header.required)]))
			const value = yield* headerValue(entry, array)
			headers.push(value)
		}

		const sent = yield* gaveFlag(part.flag, isRepeatedPart(part.flag))
		const choice = arr([str(part.name), type, ...(headers.length === 0 ? [] : [arr(headers)])])

		return Option.some<KeyedPart>({
			check: fn("Input.partOptions", str(part.flag.name), sent, arr(options)),
			choice: [key, choice]
		})
	})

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
			return yield* refuse(new UnsupportedBody(), parts.failure)
		}

		const entries: Entry[] = []
		const checks: Expr[] = []
		const choices: Entry[] = []
		for (const part of parts.success) {
			entries.push([part.name, yield* partValues(part)])

			const keyed = yield* keyedPart(part, context)
			if (Option.isSome(keyed)) {
				checks.push(keyed.value.check)
				choices.push(keyed.value.choice)
			}
		}

		const assertion = yield* formAssertion(command, alternative, parts.success, context)
		const values = fn("Effect.all", obj(entries))
		const [check, ...more] = checks
		const ordered = Arr.map(Arr.append(more, values), (next) => fn("Effect.andThen", next))
		const split =
			choices.length === 0 ? [] : [fn("Effect.flatMap", fn("Serialize.chooseParts", obj(choices)))]

		return {
			head: check ?? values,
			parameter: "parts",
			steps: [...(check === undefined ? [] : ordered), ...assertion.steps, ...split]
		} satisfies AlternativePlan
	})

/** The media alternatives a body or part option flag applies to; a parameter applies to none. */
const sourceMedia = (flag: PlannedFlag): readonly string[] =>
	flag.source._tag === "Parameter" ? [] : flag.source.media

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
			return yield* refuse(new UnsupportedBody(), mixed.failure)
		}

		const flag = Arr.findFirst(
			command.flags,
			(candidate) => isPartFlag(candidate) && sourceMedia(candidate).includes(alternative.mediaType)
		)
		if (Option.isNone(flag)) {
			return yield* refuse(new UnsupportedBody(), `a --part flag for ${alternative.mediaType}`)
		}

		const source = path("source")
		const sources = yield* flagValue(flag.value.identifier)

		return {
			head: fn(
				"Effect.forEach",
				sources,
				arrow(
					[{ name: fixedIdentifier("source") }],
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
const foreignFlags = (command: PlannedCommand, alternative: MediaAlternative) =>
	Effect.gen(function* foreign() {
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
					: source.media.includes(alternative.mediaType)
			if (applies) {
				continue
			}

			const value = yield* flagValue(flag.identifier)
			const repeated = source._tag === "Body" && source.repeated
			const given = repeated ? fn("Option.fromIterable", value) : value
			entries.push([flag.name, fn("Option.isSome", given)])
		}

		return entries
	})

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
): Effect.Effect<AlternativePlan, CliEmitError> => {
	switch (alternative.codec) {
		case "binary": {
			return loadedBody(command, "Input.binaryBody", byteBound(alternative, context), required)
		}
		case "xml": {
			return loadedBody(command, "Input.binaryBody", [], required)
		}
		case "jsonseq":
		case "ndjson":
		case "text": {
			return loadedBody(command, "Input.sequentialBody", [], required)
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
				refuse(new UnsupportedBody(), `${alternative.codec}:${alternative.mediaType}`)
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
				fn(wrapper, str(alternative.mediaType), pipe(built.head, built.steps))
			])
			const misplaced = yield* foreignFlags(command, alternative)
			if (misplaced.length > 0) {
				foreign.push([alternative.mediaType, obj(misplaced)])
			}
		}

		const selected = path("selected")
		const options: Entry[] = [
			["alternatives", obj(table)],
			["chosen", path("flags.contentType")],
			["media", member(meta, fixedMemberName("media"))]
		]
		if (foreign.length > 0) {
			options.push(["foreign", obj(foreign)])
		}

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
): Effect.Effect<Option.Option<BodyPlan>, CliEmitError> => {
	switch (selection._tag) {
		case "None": {
			return Effect.succeedNone
		}
		case "Single": {
			return Effect.asSome(
				Effect.map(
					alternativePlan(command, selection.alternative, selection.required, context),
					(plan): BodyPlan => ({
						...plan,
						args: [["body", ident(fixedIdentifier(plan.parameter))]]
					})
				)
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
	if (option.kind === "content-type") {
		return Option.some(option)
	}

	const part = Arr.findFirst(
		command.flags,
		(flag) => flag.source._tag === "Body" && flag.source.wireName === source.part
	)

	return Option.zipWith(
		partHeaderOf(command.operation, source),
		part,
		(header, partFlag): HelpPartOption => ({
			deprecated: header.deprecated,
			kind: "header",
			name: header.name,
			partFlag: partFlag.name,
			required: header.required
		})
	)
}

/** What help says of `--part`: each position's content type, then every later part's. */
const partsHelp = (
	command: PlannedCommand,
	flag: PlannedFlag,
	store: FieldStore
): Option.Option<HelpFlag["source"]> =>
	Option.flatMap(
		Arr.findFirst(
			command.operation.body?.alternatives ?? [],
			(candidate) => isPositionalBody(candidate) && sourceMedia(flag).includes(candidate.mediaType)
		),
		(alternative) =>
			Option.map(
				Result.getSuccess(mixedParts(alternative, store.defs)),
				({ item, prefix }): HelpFlag["source"] => {
					const types = Arr.map(prefix, (rule) => rule.contentType)

					return item === undefined
						? { _tag: "Parts", prefix: types }
						: { _tag: "Parts", item: item.contentType, prefix: types }
				}
			)
	)

const helpFlags = (command: PlannedCommand, store: FieldStore): readonly HelpFlag[] => {
	const { operation } = command
	const positionals = Arr.flatMap(command.positionals, (positional) =>
		Option.toArray(
			Option.map(parameterOf(operation, "path", positional.wireName), (parameter): HelpFlag => ({
				name: positional.name,
				source: { _tag: "Parameter", negatable: false, parameter }
			}))
		)
	)
	const partFlagsOf = Arr.filter(command.flags, isPartFlag)
	const parts = Arr.flatMap(partFlagsOf, (flag) =>
		Option.toArray(
			Option.map(partsHelp(command, flag, store), (source): HelpFlag => ({
				name: flag.name,
				source
			}))
		)
	)
	const valued = Arr.filter(command.flags, (flag) => !isWholeBody(flag))
	const named = Arr.flatMap(valued, (flag): readonly HelpFlag[] => {
		const { source } = flag
		if (source._tag === "Body") {
			const field = bodyField(operation, source, store).schema.notes

			return [{ name: flag.name, source: { _tag: "Body", field, pointer: source.wireName } }]
		}

		if (source._tag === "PartOption") {
			return Option.toArray(
				Option.map(helpPartOption(command, source), (option): HelpFlag => ({
					name: flag.name,
					source: { _tag: "PartOption", option, part: source.part }
				}))
			)
		}

		return Option.toArray(
			Option.map(
				parameterOf(operation, source.location, source.wireName),
				(parameter): HelpFlag => ({
					name: flag.name,
					source: { _tag: "Parameter", negatable: flag.boolean, parameter }
				})
			)
		)
	})

	return [...positionals, ...parts, ...named]
}

const record = (entries: Record.ReadonlyRecord<string, string>): Expr =>
	obj(Arr.map(Record.toEntries(entries), ([key, value]) => [key, str(value)] as const))

/**
 * The body members of a JSON or form alternative that admit one value (`flattenBody`'s constants), which its merge sends
 * with no flag; none for any other alternative, or one whose schema the walk cannot follow.
 */
const bodyConstantsOf = (
	store: FieldStore,
	alternative: MediaAlternative
): ReadonlyArray<BodyConstant> =>
	alternative.codec === "json" || alternative.codec === "form"
		? Result.match(flattenBody(store.defs, alternative, store.line), {
				onFailure: () => [],
				onSuccess: (flattened) => flattened.constants
			})
		: []

/** A value a command sends with no flag: where it goes, its use site, its name on the wire and its value as JSON text. */
interface ConstantSite {
	readonly location: string
	readonly pointer: string
	readonly value: string
	readonly wireName: string
}

/**
 * Every value the command sends with no flag: each constant parameter, in parameter order, then each body member that
 * admits one value, in media order then `flattenBody`'s (its members in key order), a member two alternatives share once. Each is where it goes, its use
 * site, its name on the wire (a body member's RFC 6901 pointer) and its value as JSON text.
 */
const constantsOf = (command: PlannedCommand, store: FieldStore): ReadonlyArray<ConstantSite> => {
	const parameters = Arr.flatMap(command.operation.parameters, (parameter) =>
		Option.match(constantOf(store.defs, parameter), {
			onNone: (): ReadonlyArray<ConstantSite> => [],
			onSome: (value): ReadonlyArray<ConstantSite> => [
				{
					location: parameter.location,
					pointer: parameter.origin.pointer,
					value: jsonText(value),
					wireName: parameter.wireName
				}
			]
		})
	)
	const body = Arr.dedupeWith(
		Arr.flatMap(command.operation.body?.alternatives ?? [], (alternative) =>
			Arr.map(bodyConstantsOf(store, alternative), (constant): ConstantSite => ({
				location: "body",
				pointer: alternative.origin.pointer,
				value: jsonText(constant.value),
				wireName: constant.pointer
			}))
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
const describeConstants = (command: PlannedCommand, store: FieldStore): Expr =>
	arr(
		Arr.map(constantsOf(command, store), (constant) =>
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
	command: PlannedCommand,
	store: FieldStore
): Option.Option<readonly [string, string]> => {
	const lines = Arr.map(
		constantsOf(command, store),
		(constant) => `${constant.location} ${constant.wireName} = ${constant.value}`
	)

	return Arr.isReadonlyArrayNonEmpty(lines)
		? Option.some(["CONSTANTS", Arr.join(lines, "; ")] as const)
		: Option.none()
}

const describeParameters = (command: PlannedCommand): Expr =>
	obj([
		...Arr.map(
			command.positionals,
			(positional) =>
				[positional.name, bindingOf("path", positional.pointer, positional.wireName)] as const
		),
		...Arr.map(
			Arr.filter(command.flags, (flag) => !isWholeBody(flag)),
			(flag) => {
				const { source } = flag
				const location = source._tag === "Parameter" ? source.location : "body"
				const wireName = source._tag === "PartOption" ? source.part : source.wireName

				return [flag.name, bindingOf(location, source.pointer, wireName)] as const
			}
		)
	])

const distinct = (values: readonly string[]): readonly string[] => [...new Set(values)]

interface Choices {
	readonly accepts: boolean
	readonly follows: boolean
}

/**
 * Whether a response key can match a 2xx status: a code from 200 to 299, the `2XX` range, or `default`.
 */
const matchesSuccess = (key: Operation["responses"][number]["key"]): boolean => {
	switch (key._tag) {
		case "Code":
			return key.code >= 200 && key.code <= 299
		case "Range":
			return key.range === 2
		case "Default":
			return true
	}
}

/**
 * Whether a command reads a stream with a stop point before its end: some response a 2xx status can match offers a
 * `text/event-stream` alternative whose event contract names a `ready` event, so `--follow` can read past it.
 */
const followsOf = (operation: Operation): boolean =>
	Arr.some(
		Arr.filter(operation.responses, (response) => matchesSuccess(response.key)),
		(response) =>
			Arr.some(response.alternatives, (alternative) =>
				Arr.some(alternative.events?.events ?? [], (event) => event._tag === "Ready")
			)
	)

const choicesOf = (operation: Operation): Choices => {
	const responseTypes = distinct(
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
const configOf = (
	command: PlannedCommand,
	choices: Choices,
	selection: BodySelection,
	context: CommandContext
) =>
	Effect.gen(function* config() {
		const { operation } = command
		const positionals = yield* Effect.forEach(command.positionals, (positional, index) =>
			positionalEntry(operation, positional, index === command.positionals.length - 1, context)
		)
		const named = yield* Effect.forEach(command.flags, (flag) =>
			flagEntry(flag, operation, context)
		)
		const entries: Entry[] = [...positionals, ...named]

		if (selection._tag === "Select") {
			entries.push(["contentType", path("Negotiate.contentTypeFlag")])
		}

		if (choices.accepts) {
			entries.push(["accept", path("Negotiate.acceptFlag")])
		}

		if (choices.follows) {
			entries.push(["follow", path("Sse.followFlag")])
		}

		return entries
	})

/**
 * The builder's argument entries for the operation's parameters, keyed by `inputKeys`. An array
 * parameter's flag or argument already yields the array, empty when an optional one is absent.
 */
const parameterInputs = (command: PlannedCommand, context: CommandContext) =>
	Effect.gen(function* inputs() {
		const entries: Entry[] = []
		for (const { key, parameter } of inputKeys(command.operation)) {
			if (Option.isSome(constantOf(context.defs, parameter))) {
				continue
			}

			const owner =
				parameter.location === "path"
					? Option.map(
							Arr.findFirst(
								command.positionals,
								(candidate) => candidate.wireName === parameter.wireName
							),
							(positional) => positional.identifier
						)
					: Option.map(
							Arr.findFirst(
								command.flags,
								(candidate) =>
									candidate.source._tag === "Parameter" &&
									candidate.source.location === parameter.location &&
									candidate.source.wireName === parameter.wireName
							),
							(flag) => flag.identifier
						)
			if (Option.isNone(owner)) {
				return yield* refuse(
					new UnplannedParameter(),
					`${parameter.location}:${parameter.wireName}`
				)
			}

			const value = yield* flagValue(owner.value)
			const passed = parameter.required || (yield* isArrayParameter(parameter, context))
			entries.push([key, passed ? value : fn("Option.getOrUndefined", value)])
		}

		return entries
	})

const annotationsOf = (command: PlannedCommand, meta: Expr, context: CommandContext) => {
	const help = operationHelp({
		certificates: context.plan.certificates,
		credentials: context.plan.credentials,
		diagnostics: context.diagnostics,
		flags: helpFlags(command, context),
		operation: command.operation,
		schemes: context.api.securitySchemes
	})

	return [
		...(help.description === "" ? [] : [fn("Command.withDescription", str(help.description))]),
		...(help.summary === "" || help.summary === help.description
			? []
			: [fn("Command.withShortDescription", str(help.summary))]),
		fn(
			"Command.annotate",
			path("Describe.Binding"),
			obj([
				["constants", describeConstants(command, context)],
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
							[...help.sections, ...Option.toArray(constantsHelp(command, context))],
							([label, text]) => arr([str(label), str(text)])
						)
					)
				]
			])
		)
	]
}

const commandStatement = (
	command: PlannedCommand,
	context: CommandContext
): Effect.Effect<Statement, CliEmitError> =>
	Effect.gen(function* statement() {
		/** The `api/` layer emits no builder for an operation with a parameter it does not build. */
		const unbuilt = Arr.findFirst(
			command.operation.parameters,
			(parameter) => !buildsParameter(parameter)
		)
		if (Option.isSome(unbuilt)) {
			return yield* refuse(
				new UnsupportedParameter(),
				`${unbuilt.value.location}:${unbuilt.value.wireName}`
			)
		}

		/**
		 * Every command of an operation, alias or not, calls the primary's builder and meta, so each
		 * sends the same bytes and binds the same operation.
		 */
		const target = context.targets.get(command.operation)
		if (target === undefined) {
			return yield* refuse(new UnknownPrimary(), command.name)
		}

		const namespace = ident(target.api.name)
		const name = command.identifier
		const metaName = yield* memberName(target.names.meta)
		const meta = member(namespace, metaName)
		const choices = choicesOf(command.operation)
		const selection = bodySelection(command.operation)
		const config = yield* configOf(command, choices, selection, context)
		const body = yield* bodyPlan(command, meta, selection, context)
		const inputs: Entry[] = [
			...Option.match(body, { onNone: () => [], onSome: (plan) => plan.args }),
			...(yield* parameterInputs(command, context))
		]
		const builderName = yield* memberName(target.names.builder)
		const builder = member(namespace, builderName)
		/** A builder with no input is the request itself (`api.ts`), so it is read, not called. */
		const built = inputs.length === 0 ? builder : call(builder, [obj(inputs)])
		const send = fn(
			"Effect.flatMap",
			fn("Output.send", meta, choices.accepts ? path("flags.accept") : fn("Option.none"))
		)
		const stopPoint = choices.follows
			? [fn("Effect.provideService", path("Sse.StopPoint"), path("flags.follow"))]
			: []
		const handled = Option.match(body, {
			onNone: () => pipe(built, [send, ...stopPoint]),
			onSome: (plan) =>
				pipe(plan.head, [
					...plan.steps,
					fn("Effect.flatMap", arrow([{ name: fixedIdentifier(plan.parameter) }], built)),
					send,
					...stopPoint
				])
		})
		const handler = arrow(config.length === 0 ? [] : [{ name: fixedIdentifier("flags") }], handled)
		const make = fn("Command.make", str(command.name), obj(config), handler)
		/**
		 * The run's error format is recorded after parsing and before the handler's first fallible
		 * step, so an error raised before `send` renders in it (design 7.4 revision 31b).
		 */
		const recording = fn(
			"Command.provideEffectDiscard",
			fn("Output.recordRun", str(context.envPrefix))
		)

		return {
			_tag: "Const",
			exported: true,
			name,
			value: pipe(make, [recording, ...annotationsOf(command, meta, context)])
		}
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
				new Set([...bound, ...Arr.map(expr.params, (param) => param.name)]),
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
	readonly refusals: readonly CliRefusal[]
	readonly statements: readonly Statement[]
}

/** The commands a module emits; an operation-scope refusal drops its command and is recorded. */
const commandsOf = (
	commands: readonly PlannedCommand[],
	context: CommandContext
): Effect.Effect<Commands, CliEmitError> =>
	Effect.gen(function* emit() {
		const statements: Statement[] = []
		const emitted: PlannedCommand[] = []
		const refusals: CliRefusal[] = []
		for (const command of commands) {
			const built = yield* Effect.result(commandStatement(command, context))
			if (Result.isSuccess(built)) {
				statements.push(built.success)
				emitted.push(command)
				continue
			}

			const { reason, subject } = built.failure
			if (!isOperationReason(reason)) {
				return yield* built.failure
			}

			refusals.push({
				operation: command.operation.key,
				reason: operationRules[reason._tag],
				scope: "operation",
				subject
			})
		}

		return { emitted, refusals, statements }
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
				exported: true,
				name: fixedIdentifier("group"),
				value: pipe(fn("Command.make", str(headerOf(group).name)), [
					fn("Command.withSubcommands", arr(subcommands))
				])
			}
		]
		yield* checkDistinct(declaredNames(all))

		const imports = yield* moduleImports(all, [...namespaces, ...modules])
		const content = yield* printModule({ imports, statements: all })

		return { content, path: `src/cli/${group.segment}.ts` }
	})

/**
 * `commands.module` is relative to the package root and must stay inside it: `./` then plain
 * segments, no `..`, `.` or empty segment, no absolute path.
 */
const commandsModule = (module: string) =>
	Effect.gen(function* resolveModule() {
		const [lead, ...rest] = Str.split(module, "/")
		if (
			lead !== "." ||
			rest.length === 0 ||
			Arr.some(rest, (part) => part === "" || part === "." || part === "..")
		) {
			return yield* refuse(new UnsafeCommandsModule(), module)
		}

		return yield* specifier(`../../${Arr.join(rest, "/")}`, new UnsafeCommandsModule())
	})

const authorCommands = (config: AuthorConfig) =>
	Effect.gen(function* commands() {
		const declared = config.commands
		if (declared === undefined) {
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
		const prefix = str(envPrefixOf(config))
		const commands = Arr.map(emitted, (command) => ident(command.identifier))
		const others = [...commands, ...Arr.map(author.names, ident)]
		const files: readonly Statement[] =
			plan.credentials.length === 0
				? []
				: [
						{
							_tag: "Const",
							exported: false,
							name: fixedIdentifier("credentialFiles"),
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
			pipe(fn("Command.make", str(config.binName)), [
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
						{ _tag: "Const", exported: true, name: fixedIdentifier("table"), value: arr(entries) },
						{
							_tag: "Const",
							exported: true,
							name: fixedIdentifier("root"),
							value: arrow(
								[{ name: fixedIdentifier("args"), type: typeReadonlyArray(typeKeyword("string")) }],
								fn(
									"Groups.root",
									path("table"),
									arrow([{ name: fixedIdentifier("groups") }], header(subcommands)),
									path("args")
								)
							)
						}
					]
				case "whole":
					return [
						{
							_tag: "Const",
							exported: true,
							name: fixedIdentifier("root"),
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
				exported: true,
				name: fixedIdentifier("services"),
				value: fn(
					"Layer.mergeAll",
					fn("BaseUrl.layer", path("servers"), prefix),
					fn("Auth.layer", path("security"), prefix, credentialFiles),
					fn("Auth.redactedNames", path("security")),
					path("Input.stdinClaimLayer")
				)
			}
		]
		yield* checkDistinct([...declaredNames(all), ...author.names, ...rootParameters])

		const imports = yield* moduleImports(all, [...namespaces, ...rootBindings, ...author.bindings])
		const content = yield* printModule({ imports, statements: all })
		const printed: EmittedFile = { content, path: "src/cli/root.ts" }

		return { file: printed, shape }
	})

const byPath = Order.mapInput(Order.String, (file: EmittedFile) => file.path)

/** The member of an object, or the element of an array, that one path token names. */
const childAt = (json: Json | undefined, token: string): Json | undefined => {
	if (isObject(json)) {
		return own(json, token)
	}

	return isArray(json) ? json[Number(token)] : undefined
}

/**
 * The stored nodes whose `default` normalize refused (S30-27, D-OC3: a refused default is not
 * shown): the validation copy's edits under that code, located in `defs`, so help reads the one
 * fact normalize records rather than re-checking conformance. Only the 3.0 line records one.
 */
const refusedDefaultsOf = (edits: readonly SchemaEdit[], defs: JsonObject): ReadonlySet<Json> => {
	const nodes = new Set<Json>()
	for (const edit of edits) {
		if (!removesNonconformingDefault(edit)) {
			continue
		}

		let node: Json | undefined = own(defs, edit.key)
		for (const token of edit.path.slice(0, -1)) {
			node = childAt(node, token)
		}

		if (node !== undefined) {
			nodes.add(node)
		}
	}

	return nodes
}

/**
 * Emits the V1 `cli/` layer (design 4.1, 4.4, 4.6, 4.8, 5, 6.6, 8.3; §14 D4, D5): `cli/<group>.ts`
 * per planned group with one `Command.make` per planned command (inline `Flag` and `Argument`
 * constructors, three-state booleans, a handler that builds the body, calls the operation's one
 * `api/` builder, in its primary command's module, with `inputKeys` and runs `Output.send`), its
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
		const reserved = Arr.findFirst(plan.groups, (group) => reservedSegments.has(group.segment))
		if (Option.isSome(reserved)) {
			return yield* refuse(new ReservedSegment(), reserved.value.segment)
		}

		const tags = new Set(Arr.map(plan.groups, (group) => group.tag))
		const orphan = Arr.findFirst(
			plan.groups,
			(group) => group.parent !== undefined && !tags.has(group.parent)
		)
		if (Option.isSome(orphan)) {
			return yield* refuse(new UnknownParent(), orphan.value.tag)
		}

		const { namespaces, targets } = yield* targetsOf(plan)
		const defs = api.schemas.defs
		const context: CommandContext = {
			api,
			defs,
			diagnostics: input.diagnostics,
			domain: plan.domain,
			envPrefix: envPrefixOf(config),
			line: api.line,
			plan,
			refusedDefaults: refusedDefaultsOf(input.validationEdits, defs),
			targets
		}
		const built = yield* Effect.forEach(plan.groups, (group) =>
			Effect.map(commandsOf(group.commands, context), (commands) => ({ commands, group }))
		)
		const rootCommands = yield* commandsOf(plan.root, context)
		/** A group is emitted when it keeps a command or has an emitted child group. */
		const emitted = new Set<string>()
		let grew = true
		while (grew) {
			grew = false
			for (const { commands, group } of built) {
				const hasChild = Arr.some(
					plan.groups,
					(child) => child.parent === group.tag && emitted.has(child.tag)
				)
				if (!emitted.has(group.tag) && (commands.emitted.length > 0 || hasChild)) {
					emitted.add(group.tag)
					grew = true
				}
			}
		}

		const kept = Arr.filter(built, ({ group }) => emitted.has(group.tag))
		const groups = Arr.map(kept, ({ group }) => group)
		const groupFiles = yield* Effect.forEach(kept, ({ commands, group }) =>
			groupFile(
				group,
				commands,
				Arr.filter(groups, (child) => child.parent === group.tag),
				namespaces
			)
		)
		const rootModule = yield* rootFile(
			Arr.filter(groups, (group) => group.parent === undefined),
			rootCommands,
			plan,
			config,
			namespaces
		)

		return {
			files: Arr.sort(Arr.append(groupFiles, rootModule.file), byPath),
			refusals: [
				...Arr.flatMap(built, ({ commands }) => commands.refusals),
				...rootCommands.refusals
			],
			root: rootModule.shape
		}
	})
