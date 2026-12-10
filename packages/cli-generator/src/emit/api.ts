import type { Json } from "@bjornpagen/grizzle-text/utf8"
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
	String as Str,
	pipe
} from "effect"
import { isJsDocText } from "#emit/escape.ts"
import type { JsDocText } from "#emit/escape.ts"
import type { LaterParts } from "#emit/help.ts"
import type { EmittedFile } from "#emit/package.ts"
import {
	declared,
	importedOnly,
	inferred,
	param,
	typedParam,
	arr,
	arrow,
	bool,
	call,
	fixedMemberName,
	fixedModuleSpecifier,
	ident,
	isMemberName,
	member,
	num,
	obj,
	printModule,
	str,
	typeKeyword,
	typeLiteral,
	typeApply,
	typedArrow,
	typeName,
	typeReadonlyArray,
	typeRef,
	typeUnion
} from "#emit/printer.ts"
import type {
	Expr,
	Field,
	Import,
	MemberName,
	Param,
	PrinterError,
	Statement,
	TypeExpr
} from "#emit/printer.ts"
import {
	UnknownScheme,
	UnprintableName,
	UnresolvedSchema,
	UnsupportedParameter
} from "#emit/reasons.ts"
import { defsKeyOf } from "#model/defs-ref.ts"
import {
	bodyAlternatives,
	nestedItemOf,
	nestedRulesOf,
	responseKeyText,
	streamRoleOf
} from "#model/entities.ts"
import type {
	Api,
	EncodingRule,
	EventContract,
	MediaAlternative,
	NonStandard,
	Operation,
	Parameter,
	SecurityScheme,
	Server,
	ServerVariable,
	TokenSchemeKind
} from "#model/entities.ts"
import { isArray, isObject } from "#model/json-tree.ts"
import type { JsonObject } from "#model/json-tree.ts"
import { formatPointer } from "#model/pointer.ts"
import { documentLabel } from "#model/uri.ts"
import type { ConstantValue } from "#names/constant.ts"
import { domainSchemasNamespace } from "#names/domain.ts"
import { isPasswordSchema, isPositionalBody } from "#names/flatten.ts"
import { fixedIdentifier, type Identifier } from "#names/fold.ts"
import type { SafeIdentifier } from "#names/fold.ts"
import type {
	ApiNames,
	FormNames,
	NamePlan,
	PlannedCertificate,
	PlannedCommand,
	PlannedFlag,
	PlannedGroup
} from "#names/index.ts"
import { formMedia } from "#names/parameter-input.ts"
import type { ParameterInput } from "#names/parameter-input.ts"
import { parentGroup, readingOf } from "#names/plan.ts"
import type { FlagSource, PartOptionKind, PlannedParameter } from "#names/plan.ts"
import { mediaEssence } from "#runtime-src/runtime/sequential.ts"

/**
 * What the `api/` layer is emitted from: the normalized `Api`, its name plan, the bound origin
 * set of a servers level (design 6.4: that level's accepted servers' expansions plus the author's
 * `acceptedOrigins`), and the operations whose commands `emitCli` emitted, each of which gets a builder; a refused
 * one has no command and so no builder. Each servers table binds the set of its own servers only.
 */
interface ApiEmitInput {
	readonly api: Api
	readonly boundOrigins: (servers: readonly Server[]) => readonly string[]
	readonly emitted: readonly Operation[]
	readonly plan: NamePlan
}

/**
 * The plan or model holds something the `api/` layer cannot express. Earlier stages refuse every
 * input that reaches this.
 */
export class ApiEmitError extends Data.TaggedError("ApiEmitError")<{
	readonly reason: UnknownScheme | UnprintableName | UnresolvedSchema | UnsupportedParameter
	readonly subject: string
}> {}

const isNode = (json: Json): json is JsonObject => isObject(json)

/**
 * The node a schema reaches after its `$ref` chain through the store, or the key that does not
 * resolve; a chain back to a node it has passed is a cycle, which resolves to none, so it ends.
 */
const settle = (
	defs: JsonObject,
	start: Json,
	subject: string
): Result.Result<JsonObject, string> => {
	const passed = new Set<JsonObject>()
	let current = start
	let key = subject
	while (isNode(current) && !passed.has(current)) {
		passed.add(current)

		const ref = Record.get(current, "$ref")
		if (Option.isNone(ref)) {
			return Result.succeed(current)
		}

		const next = Predicate.isString(ref.value) ? defsKeyOf(ref.value) : undefined
		if (next === undefined) {
			return Result.fail(key)
		}

		key = next
		const target = Record.get(defs, key)
		if (Option.isNone(target)) {
			return Result.fail(key)
		}

		current = target.value
	}

	return Result.fail(key)
}
const refuse = (reason: ApiEmitError["reason"], subject: string) =>
	new ApiEmitError({ reason, subject })

const memberName = (name: string): Effect.Effect<MemberName, ApiEmitError> =>
	isMemberName(name) ? Effect.succeed(name) : Effect.fail(refuse(new UnprintableName(), name))

const docText = (text: string): Effect.Effect<JsDocText, ApiEmitError> =>
	isJsDocText(text) ? Effect.succeed(text) : Effect.fail(refuse(new UnprintableName(), text))

const serialize = ident(fixedIdentifier("Serialize"))

const fn = (name: string, args: readonly Expr[]) =>
	call(member(serialize, fixedMemberName(name)), args)

const strings = (values: readonly string[]) => arr(Arr.map(values, str))

/** A runtime value `Serialize` exports, by name. */
const serializeMember = (name: string): Expr => member(serialize, fixedMemberName(name))

const inputArgument = ident(fixedIdentifier("input"))

const valueParameter = fixedIdentifier("value")

/**
 * A parameter's serializer calls: `sent`, its descriptor over the value it sends, and `leftOut`, its descriptor when an
 * optional one's `Input` key is left out.
 */
interface ParameterCalls {
	readonly leftOut: Expr
	readonly sent: (value: Expr) => Expr
}

/** The descriptor a builder passes for an `Input` key always held: `sent` over its value; the key is a member name. */
const heldCall = (key: string, sent: (value: Expr) => Expr): Effect.Effect<Expr, ApiEmitError> =>
	Effect.map(memberName(key), (slot) => sent(member(inputArgument, slot)))

/**
 * The descriptor a given parameter's builder passes: a required one's key is held (`heldCall`); an optional one's is
 * `Serialize.stated`, `sent` over the value the key holds or its left-out descriptor where the key is left out.
 */
const givenCall = (
	key: string,
	parameter: Parameter,
	calls: ParameterCalls
): Effect.Effect<Expr, ApiEmitError> =>
	parameter.required
		? heldCall(key, calls.sent)
		: Effect.as(
				memberName(key),
				fn("stated", [
					inputArgument,
					str(key),
					arrow([param(valueParameter)], calls.sent(ident(valueParameter))),
					calls.leftOut
				])
			)

const optionalOf = (type: TypeExpr) => typeUnion([type, typeKeyword("undefined")])

const groupImports: readonly Import[] = [
	{
		_tag: "Named",
		from: fixedModuleSpecifier("../runtime/auth.ts"),
		names: [fixedIdentifier("SecurityRequirement")],
		typeOnly: true
	},
	{
		_tag: "Named",
		from: fixedModuleSpecifier("../runtime/negotiate.ts"),
		names: [fixedIdentifier("MediaDeclaration")],
		typeOnly: true
	},
	{
		_tag: "Named",
		from: fixedModuleSpecifier("../runtime/output.ts"),
		names: [fixedIdentifier("OperationMeta")],
		typeOnly: true
	},
	{
		_tag: "Namespace",
		from: fixedModuleSpecifier("../runtime/serialize.ts"),
		name: fixedIdentifier("Serialize"),
		typeOnly: false
	}
]

/**
 * The import of a module whose operations' metas hold an event table.
 */
const eventTableImport: Import = {
	_tag: "Named",
	from: fixedModuleSpecifier("../runtime/sse.ts"),
	names: [fixedIdentifier("EventTable")],
	typeOnly: true
}

/** Whether a media key is a range (`image/*`), under which the operator names the type sent. */
export const isRange = (mediaType: string): boolean => Str.endsWith("/*")(mediaEssence(mediaType))

/**
 * How a command's request body is chosen (design 6.6): none; a lone alternative under a concrete
 * media type, sent as it is; or several, or one under a range key, chosen by `--content-type`.
 * The `api/` builder's input and the `cli/` command's body both follow it.
 */
export type BodySelection =
	| { readonly _tag: "None" }
	| {
			readonly _tag: "Select"
			readonly alternatives: Arr.NonEmptyReadonlyArray<MediaAlternative>
			readonly required: boolean
	  }
	| {
			readonly _tag: "Single"
			readonly alternative: MediaAlternative
			readonly required: boolean
	  }

export const bodySelection = (operation: Operation): BodySelection => {
	if (
		operation.body._tag === "NoBody" ||
		!Arr.isReadonlyArrayNonEmpty(operation.body.body.alternatives)
	) {
		return { _tag: "None" }
	}

	const { alternatives } = operation.body.body
	const required = operation.body._tag === "RequiredBody"
	const [only, ...more] = alternatives

	return more.length === 0 && !isRange(only.mediaType)
		? { _tag: "Single", alternative: only, required }
		: { _tag: "Select", alternatives, required }
}

const mediaTypes = (alternatives: readonly MediaAlternative[]) =>
	Arr.map(alternatives, (alternative) => alternative.mediaType)

const refusedFieldsOf = (alternative: MediaAlternative): readonly string[] =>
	alternative.refusedFields

/**
 * The `refused` entry of an operation's media declaration: each request key with refused fields,
 * in alternative order (design 8.5 rule 6). `None` when no alternative refuses one, so a spec
 * without a field refusal emits what it emitted before.
 */
const refusedEntry = (alternatives: readonly MediaAlternative[]): Expr =>
	obj(
		Arr.flatMap(alternatives, (alternative) => {
			const refused = refusedFieldsOf(alternative)

			return refused.length === 0 ? [] : [[alternative.mediaType, strings(refused)] as const]
		})
	)

/** The domain module's namespace in an api module whose event rows check their data against its schemas. */
const domainNamespace = fixedIdentifier(domainSchemasNamespace[0])

/**
 * How an event row's data reads, as the runtime's `EventData` holds it: `text` or `json`, or `{ json }` holding the
 * domain module's schema of its `contentSchema`, which the runtime checks the data against.
 */
const eventDataExpr = (
	data: EventContract["events"][number]["data"],
	domain: ReadonlyMap<string, SafeIdentifier>
): Effect.Effect<Expr, ApiEmitError> => {
	if (typeof data === "string") {
		return Effect.succeed(str(data))
	}

	const name = domain.get(data.json)

	return name === undefined
		? Effect.fail(refuse(new UnresolvedSchema(), data.json))
		: Effect.succeed(obj([["json", member(ident(domainNamespace), fixedMemberName(name))]]))
}

/**
 * One event row of a contract as the runtime's `EventRow` holds it: its data, its retry rule or the one event that
 * follows it when it has one, its role.
 */
const eventRowExpr = (event: EventContract["events"][number], data: Expr): Expr =>
	obj([["data", data], ...eventRowFields(event), ["role", str(streamRoleOf(event))]])

/** The fields an event's row holds by its role beside its data and role: a retry rule, or the one event after it. */
const eventRowFields = (
	event: EventContract["events"][number]
): readonly (readonly [string, Expr])[] => {
	switch (event._tag) {
		case "RetriedError": {
			const { equals, pointer } = event.retryWhen
			const value =
				typeof equals === "string"
					? str(equals)
					: typeof equals === "number"
						? num(equals)
						: bool(equals)

			return [
				[
					"retryWhen",
					obj([
						["equals", value],
						["pointer", str(pointer)]
					])
				]
			]
		}
		case "ReadyThen":
			return [["next", str(event.next)]]
		case "Item":
		case "End":
		case "Error":
		case "Ready":
			return []
	}
}

/**
 * An event contract as the runtime's `EventContract` holds it: its rows by event name, and what other events are.
 */
const eventContractExpr = (
	contract: EventContract,
	domain: ReadonlyMap<string, SafeIdentifier>
): Effect.Effect<Expr, ApiEmitError> =>
	Effect.map(
		Effect.forEach(contract.events, (event) =>
			Effect.map(
				eventDataExpr(event.data, domain),
				(data) => [event.name, eventRowExpr(event, data)] as const
			)
		),
		(rows) => contractExpr(contract, rows)
	)

const contractExpr = (
	contract: EventContract,
	rows: ReadonlyArray<readonly [string, Expr]>
): Expr =>
	obj([
		["events", obj(rows)],
		[
			"otherwise",
			contract.otherwise._tag === "Closed"
				? obj([["_tag", str("Closed")]])
				: obj([
						["_tag", str("Open")],
						["data", str(contract.otherwise.data)]
					])
		]
	])

/**
 * The operation's event table (`EventTable`): the contract of each response alternative that carries one, by response
 * key and then media key; empty when none does.
 */
const eventTableOf = (
	responses: Operation["responses"],
	domain: ReadonlyMap<string, SafeIdentifier>
): Effect.Effect<ReadonlyArray<readonly [string, Expr]>, ApiEmitError> =>
	Effect.map(
		Effect.forEach(responses, (response) =>
			Effect.map(
				Effect.forEach(
					Arr.flatMap(response.alternatives, (alternative) =>
						alternative.events._tag === "Uncontracted"
							? []
							: [[alternative.mediaType, alternative.events.contract] as const]
					),
					([mediaType, events]) =>
						Effect.map(
							eventContractExpr(events, domain),
							(contract) => [mediaType, contract] as const
						)
				),
				(byMedia): ReadonlyArray<readonly [string, Expr]> =>
					byMedia.length === 0 ? [] : [[responseKeyText(response.key), obj(byMedia)]]
			)
		),
		Arr.flatten
	)

/** The event contracts an operation's responses carry. */
const contractsOf = (operation: Operation): ReadonlyArray<EventContract> =>
	Arr.flatMap(operation.responses, (response) =>
		Arr.flatMap(response.alternatives, (alternative) =>
			alternative.events._tag === "Uncontracted" ? [] : [alternative.events.contract]
		)
	)

/**
 * Whether an operation's emitted meta holds an event table.
 */
const hasEventTable = (operation: Operation): boolean => contractsOf(operation).length > 0

/** Whether an operation's event table checks some event's data against a domain schema. */
const checksEventData = (operation: Operation): boolean =>
	Arr.some(contractsOf(operation), (contract) =>
		Arr.some(contract.events, (event) => typeof event.data !== "string")
	)

/** The import of the domain module, as `Domain`, by a module whose event rows check their data. */
const domainImport: Import = {
	_tag: "Namespace",
	from: fixedModuleSpecifier(domainSchemasNamespace[1]),
	name: domainNamespace,
	typeOnly: false
}

/** The bracket convention option, `brackets`: whether the model marks the entry (design 6.1). */
const brackets = (switches: NonStandard): readonly [string, Expr] => [
	"brackets",
	bool(switches.deepObjectBrackets)
]

/** The scalar switch's option, `scalars`: whether the model marks the entry (design 6.1 Scalar switch). */
const scalars = (switches: NonStandard): readonly [string, Expr] => [
	"scalars",
	bool(switches.deepObjectScalars)
]

/**
 * The list of the request a parameter's serializer call joins: its location's, and `query` for a
 * `querystring` parameter.
 */
type ParameterList = "cookies" | "headers" | "path" | "query"

/**
 * What one parameter adds to its operation's builder: the input field it reads, none for a
 * constant, and the serializer call of its location, in the list it joins.
 */
interface ParameterParts {
	readonly call: Expr
	readonly input: InputField
	readonly list: ParameterList
}

/** Where a parameter's value comes from in its operation's `Input` type: a field the operator gives, or none, a constant. */
type InputField = { readonly field: Field; readonly kind: "given" } | { readonly kind: "constant" }

const pathStyles: ReadonlySet<string> = new Set(["label", "matrix", "simple"])

const queryStyles: ReadonlySet<string> = new Set([
	"deepObject",
	"form",
	"pipeDelimited",
	"spaceDelimited"
])

interface ObjectSchemas {
	readonly properties: ReadonlyMap<string, Json>
	readonly required: ReadonlySet<string>
}

/**
 * The nodes of a stored schema and of its `allOf` members, each settled through its `$ref` chain:
 * its own, then its members', in document order, each node read once. A member that does not
 * resolve has none.
 */
const allOfNodes = (defs: JsonObject, key: string): readonly JsonObject[] => {
	const nodes: JsonObject[] = []
	const seen = new Set<JsonObject>()
	const pending: Json[] = Option.toArray(Record.get(defs, key))
	for (let top = pending.pop(); top !== undefined; top = pending.pop()) {
		const node = settle(defs, top, key)
		if (Result.isFailure(node) || seen.has(node.success)) {
			continue
		}

		seen.add(node.success)
		nodes.push(node.success)

		const listed = Record.get(node.success, "allOf").pipe(
			Option.filter(isArray),
			Option.match({ onNone: () => [], onSome: (members) => Arr.filter(members, isNode) })
		)
		for (const next of Arr.reverse(listed)) {
			pending.push(next)
		}
	}

	return nodes
}

/** The `allOf` nodes of a body alternative's schema (`allOfNodes`); none when it has no schema. */
const bodyNodes = (defs: JsonObject, alternative: MediaAlternative): readonly JsonObject[] =>
	alternative.schema._tag === "Schemaless" ? [] : allOfNodes(defs, alternative.schema.key)

/**
 * The properties and `required` names of an object root (a multipart or form body, a form
 * querystring) from its `allOf` nodes: its own, then those of its `allOf` members, in document
 * order.
 */
const objectSchemas = (nodes: readonly JsonObject[]): ObjectSchemas => {
	const properties = new Map<string, Json>()
	const required = new Set<string>()
	for (const node of nodes) {
		const stated = Option.filter(Record.get(node, "properties"), isNode)
		for (const [name, schema] of Option.match(stated, {
			onNone: () => [],
			onSome: Record.toEntries
		})) {
			properties.getOrInsert(name, schema)
		}

		const names = Record.get(node, "required").pipe(
			Option.filter(isArray),
			Option.match({ onNone: () => [], onSome: (listed) => Arr.filter(listed, Predicate.isString) })
		)
		for (const name of names) {
			required.add(name)
		}
	}

	return { properties, required }
}

const cookieStyles: ReadonlySet<string> = new Set(["cookie", "form"])

const headerStyles: ReadonlySet<string> = new Set(["simple"])

/** The styles each location's builder writes; a `querystring` parameter is written by content. */
const locationStyles: Readonly<
	Record<Exclude<Parameter["location"], "querystring">, ReadonlySet<string>>
> = { cookie: cookieStyles, header: headerStyles, path: pathStyles, query: queryStyles }

/**
 * The constructor that writes a `content` parameter in each location that takes one (PRM-15), and
 * the list its call joins.
 */
const contentConstructors: Readonly<
	Partial<
		Record<
			Parameter["location"],
			{
				readonly leftOut: (wire: Expr) => Expr
				readonly list: ParameterList
				readonly writer: string
			}
		>
	>
> = {
	cookie: {
		leftOut: (wire) => fn("cookieContentLeftOut", [wire]),
		list: "cookies",
		writer: "cookieContent"
	},
	header: {
		leftOut: (wire) => fn("headerLeftOut", [wire, str("content")]),
		list: "headers",
		writer: "headerContent"
	},
	query: {
		leftOut: (wire) => fn("queryLeftOut", [wire, str("content")]),
		list: "query",
		writer: "queryContent"
	}
}

/**
 * Whether the `api/` layer builds a parameter: a `querystring` parameter in `content` form, a
 * query, header or cookie parameter in `content` form under any media but form-urlencoded, or any
 * other in a style its location takes. An operation with any other parameter (path content among
 * them) gets no builder, and `emitCli` refuses it alone (`unsupported-parameter`).
 */
export const buildsParameter = (parameter: Parameter): boolean => {
	const { location, serialization } = parameter
	if (serialization.kind === "content") {
		return (
			location === "querystring" ||
			(contentConstructors[location] !== undefined &&
				mediaEssence(serialization.mediaType) !== formMedia)
		)
	}

	return location !== "querystring" && locationStyles[location].has(serialization.style)
}

interface ParameterContext {
	readonly defs: JsonObject
	readonly line: Api["line"]
}

/** The type of a JSON value the runtime serializes, `Serialize.Json`. */
const jsonType = typeRef(fixedIdentifier("Serialize"), [fixedMemberName("Json")])

/**
 * A styled parameter's value type in its operation's `Input`: JSON data for JSON input, a boolean
 * for a boolean, a list of the operator's texts for an input given once per item, and the
 * operator's text for any other.
 */
const inputType = (input: ParameterInput): TypeExpr => {
	switch (input._tag) {
		case "Boolean": {
			return typeKeyword("boolean")
		}
		case "Json": {
			return jsonType
		}
		case "Numeric":
		case "String": {
			return input.repeated ? typeReadonlyArray(typeKeyword("string")) : typeKeyword("string")
		}
	}
}

/** A parameter's field in its operation's `Input` type, optional when the parameter is. */
const parameterField = (key: string, parameter: Parameter, type: TypeExpr): Field => ({
	key,
	optional: !parameter.required,
	type: parameter.required ? type : optionalOf(type)
})

/**
 * A `querystring` parameter (design 6.1): its value is JSON data the runtime serializes by its one
 * media type. Form content declares the object's properties in document order, each with the
 * Encoding Object fields of its rule, as a form body's properties are (design 6.3).
 */
const querystringParts = (
	planned: PlannedParameter,
	defs: JsonObject
): Effect.Effect<ParameterParts, ApiEmitError> =>
	Effect.gen(function* parts() {
		const { key, parameter } = planned
		const { serialization } = parameter
		if (serialization.kind !== "content") {
			return yield* refuse(new UnsupportedParameter(), `querystring:${parameter.wireName}`)
		}

		const { mediaType } = serialization
		const properties =
			mediaEssence(mediaType) === formMedia
				? formProperties(serialization, allOfNodes(defs, serialization.schema.key))
				: arr([])
		const wire = str(parameter.wireName)
		const descriptor = yield* givenCall(key, parameter, {
			leftOut: fn("querystringLeftOut", [wire]),
			sent: (value) =>
				fn("querystring", [wire, str(mediaType), value, obj([["properties", properties]])])
		})

		return {
			call: descriptor,
			input: { field: parameterField(key, parameter, jsonType), kind: "given" },
			list: "query"
		}
	})

/**
 * A query, header or cookie `content` parameter (design 6.1): JSON data the runtime serializes by
 * its one media type, through the location's content constructor.
 */
const contentParts = (planned: PlannedParameter): Effect.Effect<ParameterParts, ApiEmitError> =>
	Effect.gen(function* parts() {
		const { key, parameter } = planned
		const { location, serialization } = parameter
		const constructor = contentConstructors[location]
		if (serialization.kind !== "content" || constructor === undefined) {
			return yield* refuse(new UnsupportedParameter(), `${location}:${parameter.wireName}`)
		}

		const wire = str(parameter.wireName)
		const descriptor = yield* givenCall(key, parameter, {
			leftOut: constructor.leftOut(wire),
			sent: (value) => fn(constructor.writer, [wire, str(serialization.mediaType), value])
		})

		return {
			call: descriptor,
			input: { field: parameterField(key, parameter, jsonType), kind: "given" },
			list: constructor.list
		}
	})

/**
 * A constant parameter's value as the builder passes it: a boolean as itself, any other value as
 * the text the operator would have typed.
 */
const constantExpr = (value: ConstantValue): Expr =>
	typeof value === "boolean" ? bool(value) : str(typeof value === "number" ? String(value) : value)

/** A styled parameter's field in its operation's `Input` type, if it has one, and the descriptor its builder passes. */
interface StyledInput {
	readonly call: Expr
	readonly input: InputField
}

/** How a styled parameter's builder reads its `Input` key: held (`heldCall`) or given (`givenCall`). */
type InputCall = (key: string, parameter: Parameter) => Effect.Effect<Expr, ApiEmitError>

/** A styled parameter in a location that may leave it out: its key read by `givenCall` over its calls. */
const givenBy =
	(calls: ParameterCalls): InputCall =>
	(key, parameter) =>
		givenCall(key, parameter, calls)

/** A parameter the operator gives: its field, typed by its input, and its descriptor as `readKey` reads its key. */
const givenInput = (
	key: string,
	parameter: Parameter,
	input: ParameterInput,
	readKey: InputCall
): Effect.Effect<StyledInput, ApiEmitError> =>
	Effect.map(readKey(key, parameter), (built) => ({
		call: built,
		input: { field: parameterField(key, parameter, inputType(input)), kind: "given" }
	}))

/**
 * A styled parameter's input: a constant has no field and its descriptor is `sent` over its value, a positional's or
 * flag's is given, its key read by `readKey`.
 */
const styledInput = (
	planned: PlannedParameter,
	sent: (value: Expr) => Expr,
	readKey: InputCall
): Effect.Effect<StyledInput, ApiEmitError> => {
	switch (planned._tag) {
		case "Constant": {
			return Effect.succeed({
				call: sent(constantExpr(planned.value)),
				input: { kind: "constant" }
			})
		}
		case "Positional": {
			return givenInput(planned.key, planned.parameter, planned.positional.input, readKey)
		}
		case "Flag": {
			return givenInput(planned.key, planned.parameter, planned.input, readKey)
		}
	}
}

/**
 * What one parameter adds to its operation's builder: a `querystring` or `content` parameter's
 * parts are its own builder's, and any other's are its style's, as its location's serializer
 * writes them. An object's value is JSON data, as a `content` parameter's is; the runtime refuses a
 * member that is itself an object or array. A scalar-marked union is one JSON value too (design 6.1
 * Scalar switch). Every parameter here is one `buildsParameter` admits: `emitCli` refuses an
 * operation with any other, and no operation it refused has a builder.
 */
const parameterParts = (
	planned: PlannedParameter,
	context: ParameterContext
): Effect.Effect<ParameterParts, ApiEmitError> =>
	Effect.gen(function* parts() {
		const { parameter } = planned
		const { serialization } = parameter
		if (parameter.location === "querystring") {
			return yield* querystringParts(planned, context.defs)
		}

		if (serialization.kind === "content") {
			return yield* contentParts(planned)
		}

		const { allowReserved, explode, style } = serialization
		const wire = str(parameter.wireName)
		const required = bool(parameter.required)
		if (parameter.location === "path") {
			const options = obj([
				["allowReserved", bool(allowReserved)],
				["explode", bool(explode)]
			])
			const sent = (value: Expr) => fn(style, [wire, value, options])
			const { call: descriptor, input } = yield* styledInput(planned, sent, (key) =>
				heldCall(key, sent)
			)

			return { call: descriptor, input, list: "path" }
		}

		if (parameter.location === "query") {
			const options = obj([
				["allowReserved", bool(allowReserved)],
				brackets(serialization.nonStandard),
				["explode", bool(explode)],
				["required", required],
				scalars(serialization.nonStandard)
			])
			const sent = (value: Expr) => fn(style, [wire, value, options])
			const { call: descriptor, input } = yield* styledInput(
				planned,
				sent,
				givenBy({ leftOut: fn("queryLeftOut", [wire, str(style)]), sent })
			)

			return { call: descriptor, input, list: "query" }
		}

		if (parameter.location === "header") {
			const options = obj([
				["explode", bool(explode)],
				["required", required]
			])
			const sent = (value: Expr) => fn("header", [wire, value, options])
			const { call: descriptor, input } = yield* styledInput(
				planned,
				sent,
				givenBy({ leftOut: fn("headerLeftOut", [wire, str("simple")]), sent })
			)

			return { call: descriptor, input, list: "headers" }
		}

		const options = obj([
			["allowReserved", bool(allowReserved)],
			["explode", bool(explode)],
			["line", str(context.line)],
			["required", required],
			["style", str(style)]
		])
		const sent = (value: Expr) => fn("cookie", [wire, value, options])
		const { call: descriptor, input } = yield* styledInput(
			planned,
			sent,
			givenBy({ leftOut: fn("cookieLeftOut", [wire, options]), sent })
		)

		return { call: descriptor, input, list: "cookies" }
	})

/**
 * A part's `Content-Type`: the one media type its Encoding `contentType` lists, or the operator's
 * choice among several (design 6.3, ENC-10), with the listed types and the `--<part>-content-type`
 * flag.
 */
type PartType =
	| { readonly _tag: "Declared"; readonly mediaType: string }
	| {
			readonly _tag: "Chosen"
			readonly choices: readonly string[]
			readonly flag: PlannedFlag
	  }

/**
 * One declared header of a part (ENC-03, HDR-01) and its `--<part>-<header>` flag.
 */
export interface PartHeader {
	readonly flag: PlannedFlag
	readonly header: EncodingRule["headers"][number]
}

/**
 * One nested part of a by-name nested part (design 6.3, HT:B16, ENC-07): its dotted part flag, its
 * nested name and the one `Content-Type` its nested rule gives.
 */
export interface NestedFormPart {
	readonly contentType: string
	readonly flag: PlannedFlag
	readonly name: string
}

/**
 * The nested body of a part by name: its kind, from the part's Encoding `contentType`, and its
 * nested parts in nested property order.
 */
interface NestedParts {
	readonly kind: "form-data" | "mixed"
	readonly parts: Arr.NonEmptyReadonlyArray<NestedFormPart>
}

/**
 * The nested body of a part by position (design 6.3, HT:B16, ENC-08, ENC-09): one
 * `multipart/mixed` nested part from the part's repeated file flag, file `i` under
 * `positions[i]` and every later file under `item`.
 */
interface NestedPositions {
	readonly item: LaterParts
	readonly positions: readonly string[]
}

/**
 * How a part travels: base64 encoded, as its Encoding `contentEncoding` (or its position rule's) states, or as is
 * (`verbatim`) where none is stated.
 */
type PartTransfer = "base64" | "verbatim"

/** The transfer of the part `rule` encodes: base64 where its `contentEncoding` says so, else verbatim. */
const transferOf = (rule: EncodingRule): PartTransfer =>
	rule.contentEncoding === "base64" ? "base64" : "verbatim"

/**
 * A part that travels as a `Serialize.ChosenPart` beside `fields` (ENC-10, ENC-03), because it
 * lists several types or declares a header: its key in the builder's form, its `Content-Type`
 * and its declared headers.
 */
export interface PartKeying {
	readonly contentType: PartType
	readonly headers: readonly PartHeader[]
	readonly key: string
}

/**
 * How a part flag's own part is sent: in `fields` under its one declared `Content-Type`
 * (`Declared`), keyed in the builder's form (`Keyed`), or by position as one nested part from
 * its repeated file flag (`Positions`).
 */
type LeafSending =
	| { readonly _tag: "Declared"; readonly mediaType: string }
	| { readonly _tag: "Keyed"; readonly keying: PartKeying }
	| { readonly _tag: "Positions"; readonly positions: NestedPositions }

/**
 * One `multipart/form-data` part a command sends, by its part name: a part flag's own part
 * (`Leaf`), with its transfer encoding from its Encoding rule, or a part nested by name (`Nested`),
 * sent as one nested part from its nested parts' flags, which keys no type and declares no header.
 */
export type FormPart =
	| {
			readonly _tag: "Leaf"
			readonly contentEncoding: PartTransfer
			readonly flag: PlannedFlag
			readonly name: string
			readonly sending: LeafSending
	  }
	| { readonly _tag: "Nested"; readonly name: string; readonly nested: NestedParts }

type PartFlag = PlannedFlag & { readonly source: Extract<FlagSource, { readonly _tag: "Body" }> }

const isPartFlag = (flag: PlannedFlag, mediaType: string): flag is PartFlag =>
	flag.source._tag === "Body" &&
	flag.source.kind !== "body" &&
	flag.source.kind !== "body-file" &&
	Option.isSome(readingOf(flag.source.readings, mediaType))

/** A part with the index of its Encoding rule. */
interface OrderedPart {
	readonly order: number
	readonly part: FormPart
}

/** A nested part with its index among its part's nested rules. */
interface NestedMember {
	readonly order: number
	readonly part: NestedFormPart
}

/** A part flag of a part nested by name, with the nested name its pointer's second token gives. */
interface NestedFlag {
	readonly flag: PartFlag
	readonly nestedName: string
}

interface PartContext {
	readonly alternative: MediaAlternative
	readonly flags: readonly PlannedFlag[]
	readonly keys: ReadonlyMap<string, string>
	readonly schemas: ObjectSchemas
}

/** The unescaped tokens of a part flag's JSON Pointer: the part's name, then a nested part's. */
const pointerTokens = (pointer: string): readonly string[] =>
	Arr.map(Arr.drop(Str.split("/")(pointer), 1), JsonPointer.unescapeToken)

/** The first of a part's rules that encodes the property `name`, with its index among them. */
const ruleNamed = <Rule extends { readonly target: EncodingRule["target"] }>(
	rules: readonly Rule[],
	name: string
): Option.Option<[Rule, number]> =>
	Arr.findFirstWithIndex(
		rules,
		(rule) => rule.target.kind === "property" && rule.target.name === name
	)

/**
 * The part option flag of kind `kind` (and header `header`) of the part at `pointer` under the
 * context's alternative.
 */
const optionFlag = (
	context: PartContext,
	pointer: string,
	matches: (option: PartOptionKind) => boolean
): Option.Option<PlannedFlag> =>
	Arr.findFirst(
		context.flags,
		({ source }) =>
			source._tag === "PartOption" &&
			source.part === pointer &&
			matches(source.option) &&
			source.media.includes(context.alternative.mediaType)
	)

/** The flag that chooses a part's `Content-Type` among `choices` under the context's alternative. */
const choiceOf = (
	context: PartContext,
	pointer: string,
	choices: readonly string[]
): Option.Option<PartType> =>
	Option.map(
		optionFlag(context, pointer, (option) => option.kind === "content-type"),
		(flag): PartType => ({ _tag: "Chosen", choices, flag })
	)

/** Each declared header of a part with its `--<part>-<header>` flag, or the first header with none. */
const headersOf = (
	context: PartContext,
	pointer: string,
	rule: EncodingRule
): Result.Result<readonly PartHeader[], string> => {
	const headers: PartHeader[] = []
	for (const header of rule.headers) {
		const flag = optionFlag(
			context,
			pointer,
			(option) => option.kind === "header" && option.header.name === header.name
		)
		if (Option.isNone(flag)) {
			return Result.fail(`a flag for header ${header.name} of multipart part ${pointer}`)
		}

		headers.push({ flag: flag.value, header })
	}

	return Result.succeed(headers)
}

/** The reason a body's multipart alternative is not one the writer sends, if it is not. */
const alternativeProblem = (alternative: MediaAlternative): Option.Option<string> => {
	const { mediaType } = alternative
	if (isRange(mediaType) || mediaEssence(mediaType) !== "multipart/form-data") {
		return Option.some(`a ${mediaType} request body`)
	}

	const positional =
		alternative.itemSchema._tag === "Schema" ||
		alternative.later._tag === "ItemRule" ||
		alternative.prefixEncoding.length > 0 ||
		Arr.some(alternative.encoding, (rule) => rule.target.kind === "position")

	return positional ? Option.some(`positional parts of ${mediaType}`) : Option.none()
}

/** The kind of nested body a part's one Encoding `contentType` names, if the writer nests it. */
const nestedKind = (contentType: readonly string[]): NestedParts["kind"] | undefined => {
	const [only, ...more] = contentType
	const named = only === undefined || more.length > 0 ? undefined : mediaEssence(only)
	if (named === "multipart/mixed") {
		return "mixed"
	}

	return named === "multipart/form-data" ? "form-data" : undefined
}

type NestedRule = ReturnType<typeof nestedRulesOf>[number]

/**
 * The one concrete type a nested rule gives its nested part, or the reason the writer cannot send
 * it: a nested part has no part headers, no style but exploded `form`, and one listed type.
 */
const nestedType = (rule: NestedRule, subject: string): Result.Result<string, string> => {
	if (rule.headers.length > 0) {
		return Result.fail(`part headers of ${subject}`)
	}

	const [only, ...more] = rule.contentType
	if (only === undefined || more.length > 0 || Str.includes("*")(only)) {
		return Result.fail(`one content type for ${subject}`)
	}

	return Result.succeed(only)
}

/** Whether a part's rule nests by position: a nested `prefixEncoding` or `itemEncoding`. */
const nestsByPosition = (rule: EncodingRule): boolean =>
	Option.isSome(nestedItemOf(rule)) ||
	Arr.some(nestedRulesOf(rule), (nested) => nested.target.kind === "position")

/**
 * A part nested by position (design 6.3, HT:B16, ENC-08, ENC-09): its Encoding `contentType` is one
 * `multipart/mixed`, whose parts need no name (form-data would), it declares no part header or
 * transfer encoding and does not also nest by name, and each nested position rule gives one
 * concrete type. Its flag is the part's repeated file flag. Refused otherwise.
 */
const positionalPartOf = (
	flag: PartFlag,
	name: string,
	rule: EncodingRule,
	order: number
): Result.Result<OrderedPart, string> => {
	const pointer = flag.source.wireName
	const kind = nestedKind(rule.contentType)
	const [contentType] = rule.contentType
	if (kind !== "mixed" || contentType === undefined) {
		return Result.fail(`nested parts by position in multipart part ${pointer}`)
	}

	if (rule.headers.length > 0 || rule.contentEncoding === "base64") {
		return Result.fail(`part headers of multipart part ${pointer}, which nests parts`)
	}

	const nested = nestedRulesOf(rule)
	if (Arr.some(nested, (candidate) => candidate.target.kind === "property")) {
		return Result.fail(`nested parts by name and by position in multipart part ${pointer}`)
	}

	const positions: string[] = []
	for (const [index, position] of nested.entries()) {
		const type = nestedType(position, `nested position ${index + 1} of multipart part ${pointer}`)
		if (Result.isFailure(type)) {
			return Result.fail(type.failure)
		}

		positions.push(type.success)
	}

	const item: Result.Result<LaterParts, string> = Option.match(nestedItemOf(rule), {
		onNone: () => Result.succeed({ kind: "closed" }),
		onSome: (nestedItem) =>
			Result.map(
				nestedType(nestedItem, `the nested items of multipart part ${pointer}`),
				(itemType): LaterParts => ({ contentType: itemType, kind: "repeated" })
			)
	})
	if (Result.isFailure(item)) {
		return Result.fail(item.failure)
	}

	return Result.succeed({
		order,
		part: {
			_tag: "Leaf",
			contentEncoding: "verbatim",
			flag,
			name,
			sending: { _tag: "Positions", positions: { item: item.success, positions } }
		}
	})
}

/**
 * How a part flag's own part is sent by its `Content-Type` and headers: keyed under `key` when it
 * lists several types or declares a header, else in `fields` under its one type; none for a keyed
 * part with no form key.
 */
const sendingOf = (
	contentType: PartType,
	headers: readonly PartHeader[],
	keys: ReadonlyMap<string, string>,
	name: string
): Option.Option<LeafSending> => {
	if (contentType._tag === "Declared" && headers.length === 0) {
		return Option.some({ _tag: "Declared", mediaType: contentType.mediaType })
	}

	return Option.map(Option.fromUndefinedOr(keys.get(name)), (key): LeafSending => ({
		_tag: "Keyed",
		keying: { contentType, headers, key }
	}))
}

/**
 * One part flag's part, the part `name`, with the index of its Encoding rule, or the reason it is
 * refused. A part nested by name is an object part whose nested parts have the flags
 * (`nestedPartOf`). A style the writer sends (ENC-40) arrives typed `text/plain`; normalize refuses
 * any other, and the names plan gives that part no flag.
 */
const partOf = (
	flag: PartFlag,
	name: string,
	context: PartContext
): Result.Result<OrderedPart, string> => {
	const pointer = flag.source.wireName
	const found = ruleNamed(context.alternative.encoding, name)
	if (Option.isNone(found)) {
		return Result.fail(`an encoding for multipart part ${pointer}`)
	}

	const [rule, order] = found.value
	if (nestsByPosition(rule)) {
		return positionalPartOf(flag, name, rule, order)
	}

	if (rule.nesting._tag !== "Flat") {
		return Result.fail(`nested parts in multipart part ${pointer}`)
	}

	const [first] = rule.contentType
	if (first === undefined || Arr.some(rule.contentType, Str.includes("*"))) {
		return Result.fail(`one content type for multipart part ${pointer}`)
	}

	const contentType =
		rule.contentType.length === 1
			? Option.some<PartType>({ _tag: "Declared", mediaType: first })
			: choiceOf(context, pointer, rule.contentType)
	if (Option.isNone(contentType)) {
		return Result.fail(`a content type flag for multipart part ${pointer}`)
	}

	const headers = headersOf(context, pointer, rule)
	if (Result.isFailure(headers)) {
		return Result.fail(headers.failure)
	}

	const sending = sendingOf(contentType.value, headers.success, context.keys, name)
	if (Option.isNone(sending)) {
		return Result.fail(`a form key for multipart part ${pointer}`)
	}

	return Result.succeed({
		order,
		part: {
			_tag: "Leaf",
			contentEncoding: transferOf(rule),
			flag,
			name,
			sending: sending.value
		}
	})
}

const byOrder = Order.mapInput(Order.Number, (entry: { readonly order: number }) => entry.order)

/**
 * One nested part's flag with its nested name and the one concrete type its nested rule gives, and
 * its index among the nested rules, or the reason the writer cannot send it.
 */
const nestedMemberOf = (
	nestedFlag: NestedFlag,
	rules: readonly NestedRule[]
): Result.Result<NestedMember, string> => {
	const { flag, nestedName } = nestedFlag
	const pointer = flag.source.wireName
	const found = ruleNamed(rules, nestedName)
	if (Option.isNone(found)) {
		return Result.fail(`an encoding for nested multipart part ${pointer}`)
	}

	const [rule, order] = found.value

	return Result.map(nestedType(rule, `nested multipart part ${pointer}`), (contentType) => ({
		order,
		part: { contentType, flag, name: nestedName }
	}))
}

/**
 * A part nested by name (design 6.3, HT:B16, ENC-07): its Encoding `contentType` is one
 * `multipart/mixed` or `multipart/form-data`, it declares no part header or transfer encoding, and
 * each nested part with a flag has one concrete type and no part header. Refused otherwise. Its
 * nested parts are in nested rule order.
 */
const nestedPartOf = (
	name: string,
	members: Arr.NonEmptyReadonlyArray<NestedFlag>,
	context: PartContext
): Result.Result<OrderedPart, string> => {
	const pointer = formatPointer([name])
	const found = Option.flatMap(ruleNamed(context.alternative.encoding, name), ([rule, order]) =>
		rule.nesting._tag === "Flat"
			? Option.none()
			: Option.some({ nested: rule.nesting.rules, order, rule })
	)
	if (Option.isNone(found)) {
		return Result.fail(`an encoding for nested multipart part ${pointer}`)
	}

	const { nested, order, rule } = found.value
	const kind = nestedKind(rule.contentType)
	const [contentType] = rule.contentType
	if (kind === undefined || contentType === undefined) {
		return Result.fail(`nested parts in multipart part ${pointer}`)
	}

	if (rule.headers.length > 0 || rule.contentEncoding === "base64") {
		return Result.fail(`part headers of multipart part ${pointer}, which nests parts`)
	}

	const built = Result.all(Arr.map(members, (entry) => nestedMemberOf(entry, nested)))
	if (Result.isFailure(built)) {
		return Result.fail(built.failure)
	}

	const parts = Arr.map(Arr.sort(built.success, byOrder), ({ part }) => part)

	return Result.succeed({ order, part: { _tag: "Nested", name, nested: { kind, parts } } })
}

/**
 * The parts a `multipart/form-data` command sends, in Encoding order, or the reason the runtime
 * writer cannot send it exactly (design 6.3; a `CliRefusal` subject). `alternative` is one of the
 * command's request media alternatives; the part flags are those whose media lists it. A part
 * nested by name is one nested part from its dotted part flags (HT:B16, ENC-07), and a part nested
 * by position one `multipart/mixed` nested part from its repeated file flag (ENC-08, ENC-09).
 * Refused, not guessed: a multipart alternative under a range key, another multipart subtype, 3.2
 * positional parts, a nested part under any other `contentType` or with part headers, a part nested
 * both by name and by position, a part style other than exploded `form`, a part whose `contentType`
 * lists a range, a part listing several types with no `--<part>-content-type` flag, a part header
 * the names plan gave no `--<part>-<header>` flag, and a required part the names plan gave no flag.
 * Normalize keeps the headers the writer owns out of the rule (ENC-03).
 */
export const formParts = (
	command: PlannedCommand,
	alternative: MediaAlternative,
	defs: JsonObject
): Result.Result<readonly FormPart[], string> => {
	const problem = alternativeProblem(alternative)
	if (Option.isSome(problem)) {
		return Result.fail(problem.value)
	}

	const context: PartContext = {
		alternative,
		flags: command.flags,
		keys: command.partKeys,
		schemas: objectSchemas(bodyNodes(defs, alternative))
	}
	const parts: OrderedPart[] = []
	const nested = new Map<string, Arr.NonEmptyReadonlyArray<NestedFlag>>()
	for (const flag of command.flags) {
		if (!isPartFlag(flag, alternative.mediaType)) {
			continue
		}

		const [name, nestedName, ...rest] = pointerTokens(flag.source.wireName)
		if (name === undefined || rest.length > 0) {
			return Result.fail(`the nested multipart part ${flag.source.wireName}`)
		}

		if (nestedName !== undefined) {
			const entry: NestedFlag = { flag, nestedName }
			const prior = nested.get(name)
			nested.set(name, prior === undefined ? [entry] : Arr.append(prior, entry))
			continue
		}

		const part = partOf(flag, name, context)
		if (Result.isFailure(part)) {
			return Result.fail(part.failure)
		}

		parts.push(part.success)
	}

	for (const [name, members] of nested) {
		const part = nestedPartOf(name, members, context)
		if (Result.isFailure(part)) {
			return Result.fail(part.failure)
		}

		parts.push(part.success)
	}

	const sent = new Set(Arr.map(parts, ({ part }) => part.name))
	const missing = Arr.findFirst(context.schemas.required, (name) => !sent.has(name))
	if (Option.isSome(missing)) {
		return Result.fail(`a flag for multipart part ${formatPointer([missing.value])}`)
	}

	return Result.succeed(Arr.map(Arr.sort(parts, byOrder), ({ part }) => part))
}

/**
 * One position rule of a positional body as the writer takes it: one concrete content type and its transfer.
 */
interface PositionRule {
	readonly contentEncoding: PartTransfer
	readonly contentType: string
}

/**
 * The parts a positional body takes after its prefix: every later part under the rule its `itemEncoding` states
 * (`repeated`), or none, the body closed at its prefix where it states no `itemEncoding` (`closed`).
 */
type ItemRule =
	| { readonly kind: "closed" }
	| { readonly kind: "repeated"; readonly rule: PositionRule }

/** A bound the schema states on a positional body's part count: its most parts or its fewest, and the count. */
interface PartBound {
	readonly bound: "maxParts" | "minParts"
	readonly count: number
}

/**
 * A positional `multipart/mixed` body's rules (design 6.3, HT:B15): `prefix[i]` for part `i`,
 * `item` for every later part, and the schema's bounds on the part count.
 */
interface MixedPlan {
	readonly bounds: readonly PartBound[]
	readonly item: ItemRule
	readonly prefix: readonly PositionRule[]
}

/**
 * One position rule the writer sends exactly, or the reason it does not: a rule that does not nest,
 * giving the one concrete type a nested rule would (`nestedType`), whose part headers are named
 * before its nesting.
 */
const positionRule = (rule: EncodingRule, index: number): Result.Result<PositionRule, string> => {
	const at = `positional part ${index + 1}`
	if (rule.nesting._tag !== "Flat" && rule.headers.length === 0) {
		return Result.fail(`nested parts in ${at}`)
	}

	return Result.map(nestedType(rule, at), (contentType) => ({
		contentEncoding: transferOf(rule),
		contentType
	}))
}

/**
 * The part count bounds of a positional body's array schema, from its `allOf` nodes: the tightest
 * `minItems` and `maxItems`, and `items: false`, which admits no part beyond `prefixItems`.
 */
const partBounds = (nodes: readonly JsonObject[]): readonly PartBound[] => {
	const maxima = Arr.flatMap(nodes, ({ items, maxItems, prefixItems }) => [
		...(Predicate.isNumber(maxItems) ? [maxItems] : []),
		...(items === false ? [Arr.isArray(prefixItems) ? prefixItems.length : 0] : [])
	])
	const minima = Arr.flatMap(nodes, ({ minItems }) =>
		Predicate.isNumber(minItems) ? [minItems] : []
	)

	return [
		...(Arr.isReadonlyArrayNonEmpty(maxima)
			? [{ bound: "maxParts", count: Arr.min(maxima, Order.Number) } as const]
			: []),
		...(Arr.isReadonlyArrayNonEmpty(minima)
			? [{ bound: "minParts", count: Arr.max(minima, Order.Number) } as const]
			: [])
	]
}

/**
 * The rules a positional `multipart/mixed` command sends (design 6.3, HT:B15), or the reason the
 * writer cannot send them exactly (a `CliRefusal` subject). Refused, not guessed: a position with
 * part headers (a stretch HT:B15 does not commit), a nested part (M3-MP3), a style other than
 * exploded `form`, and a rule whose `contentType` lists several types or a range.
 */
export const mixedParts = (
	alternative: MediaAlternative,
	defs: JsonObject
): Result.Result<MixedPlan, string> => {
	const prefix: PositionRule[] = []
	for (const [index, rule] of alternative.prefixEncoding.entries()) {
		const built = positionRule(rule, index)
		if (Result.isFailure(built)) {
			return Result.fail(built.failure)
		}

		prefix.push(built.success)
	}

	const bounds = partBounds(bodyNodes(defs, alternative))
	if (alternative.later._tag === "DefaultRule") {
		return Result.succeed({ bounds, item: { kind: "closed" }, prefix })
	}

	return Result.map(positionRule(alternative.later.rule, prefix.length), (rule) => ({
		bounds,
		item: { kind: "repeated", rule },
		prefix
	}))
}

/** A part's transfer as the writer takes it: `Serialize.base64`, or `Serialize.identity` sent verbatim. */
const transferExpr = (transfer: PartTransfer): Expr =>
	serializeMember(transfer === "verbatim" ? "identity" : "base64")

/**
 * A positional body's count bounds as `Serialize.mixed` takes them: `maxParts`, `Serialize.partsAtMost` of the
 * schema's `maxItems` or `Serialize.noPartLimit`, and `minParts`, its `minItems`, 0 where it states none.
 */
const boundEntries = (bounds: readonly PartBound[]): readonly (readonly [string, Expr])[] => {
	const most = Arr.findFirst(bounds, ({ bound }) => bound === "maxParts")
	const least = Arr.findFirst(bounds, ({ bound }) => bound === "minParts")

	return [
		[
			"maxParts",
			Option.match(most, {
				onNone: () => serializeMember("noPartLimit"),
				onSome: ({ count }) => fn("partsAtMost", [num(count)])
			})
		],
		["minParts", num(least.pipe(Option.match({ onNone: () => 0, onSome: ({ count }) => count })))]
	]
}

/** A position rule as the writer takes it: its transfer, its one type and no header lines. */
const positionEntry = (rule: PositionRule): Expr =>
	obj([
		["contentEncoding", transferExpr(rule.contentEncoding)],
		["contentType", str(rule.contentType)],
		["headers", arr([])]
	])

/**
 * What an operation's body adds to its builder: its declarations, its `Input` fields and its request's `body` part,
 * `noBody` for an operation with no body.
 */
interface BodyParts {
	readonly declarations: readonly Statement[]
	readonly entry: readonly [string, Expr]
	readonly fields: readonly Field[]
}

/** A property encoded by its default `contentType` (`runtime/serialize.ts` `byContentType`). */
const byContentType = obj([["_tag", str("ByContentType")]])

/**
 * One form-urlencoded property's encoding (`runtime/serialize.ts` `FormEncoding`): by its default `contentType` where
 * its rule sets none of `style`, `explode` and `allowReserved` or it has no rule, else styled by the fields its rule
 * sets and the query defaults for the rest (style `form`, explode exactly for `form`, allowReserved off), a style
 * always a query style, since normalize refuses any other (parameters.ts formStyleRefusal, design 6.3). An explicit
 * Encoding `contentType` has no runtime input yet.
 */
const formEncoding = (alternative: Pick<MediaAlternative, "encoding">, name: string): Expr =>
	Option.match(ruleNamed(alternative.encoding, name), {
		onNone: () => byContentType,
		onSome: ([rule]) => {
			const { sending } = rule
			if (sending._tag === "ByType") {
				return byContentType
			}

			const { allowReserved, explode, style } = sending.style

			return obj([
				["_tag", str("Styled")],
				["allowReserved", bool(allowReserved)],
				brackets(rule.nonStandard),
				["explode", bool(explode)],
				scalars(rule.nonStandard),
				["style", str(style)]
			])
		}
	})

/**
 * The `properties` option of a form object (design 6.3): each property of its object root, from
 * its `allOf` nodes in document order, with the Encoding Object fields of its rule.
 */
const formProperties = (
	alternative: Pick<MediaAlternative, "encoding">,
	nodes: readonly JsonObject[]
): Expr =>
	arr(
		Arr.map([...objectSchemas(nodes).properties.keys()], (name) =>
			arr([str(name), formEncoding(alternative, name)])
		)
	)

/**
 * Whether a body with several media alternatives is encoded per alternative: one of them is form
 * or multipart, so its bytes depend on the key the operator chose (design 6.6). The `api/` builder
 * then takes the whole `Serialize.Chosen`, and the `cli/` command passes `Input.selectBody`'s
 * choice to it unchanged.
 */
export const encodesByKey = (alternatives: readonly MediaAlternative[]): boolean =>
	alternatives.length > 1 &&
	Arr.some(
		alternatives,
		(alternative) => alternative.codec === "form" || alternative.codec === "multipart"
	)

/**
 * How one alternative's body value is typed and sent: `encode` takes the value and the
 * `Content-Type` expressions; `typed` is whether it reads the second; `declarations` declare the
 * value's type when the encoder names one.
 */
interface Encoder {
	readonly declarations: readonly Statement[]
	readonly encode: (value: Expr, contentType: Expr) => Expr
	readonly type: TypeExpr
	readonly typed: boolean
}

const bytesEncoder: Encoder = {
	declarations: [],
	encode: (value, contentType) => fn("body", [contentType, value]),
	type: typeRef(fixedIdentifier("Serialize"), [fixedMemberName("Body")]),
	typed: true
}

/**
 * What a body's encoders are built from: its command, the schema store, the operation's media
 * declaration, and the body's `required` mark as the builder passes it.
 */
interface EncoderContext {
	readonly command: PlannedCommand
	readonly defs: JsonObject
	readonly media: Identifier
	readonly names: ApiNames
	readonly required: Expr
}

/**
 * The names the plan gave a multipart alternative's form (`apiNamesOf` names every multipart alternative that is not
 * positional), so one it did not name is a defect.
 */
const formNamesOf = (names: ApiNames, alternative: MediaAlternative): Effect.Effect<FormNames> =>
	Option.match(Option.fromUndefinedOr(names.forms.get(alternative.mediaType)), {
		onNone: () => Effect.die(`the plan names no form for ${alternative.mediaType}`),
		onSome: Effect.succeed
	})

/** The alias of a part's chosen content types (the plan names one for each part whose Encoding lists several). */
const contentTypeAliasOf = (names: FormNames, part: string): Effect.Effect<SafeIdentifier> =>
	Option.match(Option.fromUndefinedOr(names.contentTypes.get(part)), {
		onNone: () => Effect.die(`the plan names no content type alias for the part ${part}`),
		onSome: Effect.succeed
	})

/**
 * A positional `multipart/mixed` body's encoder (HT:B15): its part bodies in order, sent by
 * `Serialize.mixed` under the position rules and the schema's count bounds, or none when the writer
 * cannot send the rules exactly.
 */
const mixedEncoder = (
	alternative: MediaAlternative,
	defs: JsonObject,
	required: Expr
): Option.Option<Encoder> => {
	const mixed = mixedParts(alternative, defs)
	if (Result.isFailure(mixed)) {
		return Option.none()
	}

	const { bounds, item, prefix } = mixed.success
	const options = obj([
		[
			"item",
			item.kind === "closed"
				? serializeMember("noItem")
				: fn("itemRule", [positionEntry(item.rule)])
		],
		...boundEntries(bounds),
		["prefixEncoding", arr(Arr.map(prefix, positionEntry))],
		["required", required]
	])

	return Option.some<Encoder>({
		declarations: [],
		encode: (value) => fn("mixed", [value, options]),
		type: typeRef(fixedIdentifier("Serialize"), [fixedMemberName("MixedParts")]),
		typed: false
	})
}

/**
 * A by-position part's `Serialize.FormPartEntry` rule, its `PositionalForm`: its position types
 * (HT:B16).
 */
const positionalForm = ({ item, positions }: NestedPositions): Expr =>
	obj([
		[
			"item",
			item.kind === "closed"
				? serializeMember("noNestedItem")
				: fn("nestedItem", [str(item.contentType)])
		],
		["kind", str("mixed")],
		["positions", arr(Arr.map(positions, (type) => str(type)))]
	])

/**
 * A by-name part's `Serialize.FormPartEntry` rule, its `NestedForm`: its nested parts' names and
 * types (HT:B16).
 */
const nestedForm = (nested: NestedParts): Expr =>
	obj([
		["kind", str(nested.kind)],
		["parts", arr(Arr.map(nested.parts, (inner) => arr([str(inner.name), str(inner.contentType)])))]
	])

/**
 * One alternative's encoder (design 4.5, 6.3). A form body is its merged JSON value, or `NoInput` for
 * no body input, encoded by `Serialize.urlEncoded` over the schema's properties in document order;
 * a form alternative with refused fields passes its operation's `media` declaration's `refused`
 * list, the one list `--describe` also reads (design 8.5 rule 6). A positional multipart body is
 * its parts' bytes in order, streamed by `Serialize.mixed`. Any other multipart body the writer can
 * send is its part values, streamed by `Serialize.formData`: a keyed part travels with its type and
 * header values in the form, so a part not sent has no type or header to give (ENC-10, ENC-03),
 * and a chosen type's union is its own alias, named after the form and the part's key, so the field
 * line stays short however many types it lists. Any other body is an `HttpBody` that
 * `Serialize.body` sends. A multipart body the writer cannot send has no encoder (`None`); `cli/`
 * refuses its operation. A multipart body with a chosen part type is its form's interface, under the
 * names the plan gave the alternative (FormNames).
 */
const encoderOf = (
	context: EncoderContext,
	alternative: MediaAlternative
): Effect.Effect<Option.Option<Encoder>, ApiEmitError> =>
	Effect.gen(function* encoder() {
		const { command, defs, media, required } = context
		if (alternative.codec === "form" && !isRange(alternative.mediaType)) {
			const properties = formProperties(alternative, bodyNodes(defs, alternative))
			const options = obj([
				["properties", properties],
				["refused", member(ident(media), fixedMemberName("refused"))],
				["required", required]
			])

			return Option.some<Encoder>({
				declarations: [],
				encode: (value, contentType) => fn("urlEncoded", [contentType, value, options]),
				type: typeRef(fixedIdentifier("Serialize"), [fixedMemberName("FormInput")]),
				typed: true
			})
		}

		if (alternative.codec !== "multipart") {
			return Option.some(bytesEncoder)
		}

		if (isPositionalBody(alternative)) {
			return mixedEncoder(alternative, defs, required)
		}

		const parts = formParts(command, alternative, defs)
		if (Result.isFailure(parts)) {
			return Option.none()
		}

		const names = yield* formNamesOf(context.names, alternative)

		const aliases: Statement[] = []
		const keyed: Field[] = []
		const sends: ((form: Expr) => Expr)[] = []
		for (const part of parts.success) {
			const { name } = part
			if (part._tag === "Nested") {
				const nesting = nestedForm(part.nested)
				sends.push(() => fn("nestedEntry", [str(name), nesting]))
				continue
			}

			const { contentEncoding, sending } = part
			const encoding = transferExpr(contentEncoding)
			switch (sending._tag) {
				case "Positions": {
					const nesting = positionalForm(sending.positions)
					sends.push(() => fn("positionalEntry", [str(name), nesting]))
					break
				}
				case "Declared": {
					sends.push(() => fn("declaredEntry", [str(name), str(sending.mediaType), encoding]))
					break
				}
				case "Keyed": {
					const { contentType, key } = sending.keying
					let typeArgument: TypeExpr
					if (contentType._tag === "Declared") {
						typeArgument = typeLiteral(contentType.mediaType)
					} else {
						const alias = yield* contentTypeAliasOf(names, name)
						const aliasDoc = yield* docText(
							"The content types the operator may choose for one multipart part."
						)
						aliases.push({
							_tag: "TypeAlias",
							docs: [aliasDoc],
							name: alias,
							type: typeUnion(Arr.map(contentType.choices, (choice) => typeLiteral(choice)))
						})
						typeArgument = typeName(alias)
					}

					keyed.push({
						key,
						optional: true,
						type: optionalOf(
							typeApply(
								fixedIdentifier("Serialize"),
								[fixedMemberName("ChosenPart")],
								[typeArgument]
							)
						)
					})

					const slot = yield* memberName(key)
					sends.push((form) => fn("keyedEntry", [str(name), member(form, slot), encoding]))
					break
				}
			}
		}

		const options = (form: Expr) =>
			obj([
				["parts", arr(Arr.map(sends, (send) => send(form)))],
				["required", required]
			])
		const fields = typeRef(fixedIdentifier("Serialize"), [fixedMemberName("FormFields")])
		if (keyed.length === 0) {
			return Option.some<Encoder>({
				declarations: [],
				encode: (value) => fn("formData", [value, options(value)]),
				type: fields,
				typed: false
			})
		}

		const { form: name } = names
		const doc = yield* docText(
			"The multipart parts: fields holds each part with one listed content type and no declared header; each other part carries its content type and header values, or is absent when not sent."
		)

		return Option.some<Encoder>({
			declarations: [
				...aliases,
				{
					_tag: "Interface",
					docs: [doc],
					fields: [{ key: "fields", optional: false, type: fields }, ...keyed],
					name
				}
			],
			encode: (value) => fn("formData", [member(value, fixedMemberName("fields")), options(value)]),
			type: typeName(name),
			typed: false
		})
	})

/**
 * A body encoded per alternative (`encodesByKey`): the `<Op>Bodies` interface maps each key the
 * builder sends to its value type, the input is the choice `Input.selectBody` made, and
 * `Serialize.alternatives` calls the chosen key's encoder, with annotated parameters. A multipart
 * alternative the writer cannot send is left out, so no builder sends multipart without its
 * boundary; `cli/` refuses that operation.
 */
const chosenParts = (context: EncoderContext, alternatives: readonly MediaAlternative[]) =>
	Effect.gen(function* chosen() {
		const declarations: Statement[] = []
		const fields: Field[] = []
		const table: (readonly [string, Expr])[] = []
		for (const alternative of alternatives) {
			const found = yield* encoderOf(context, alternative)
			if (Option.isNone(found)) {
				return yield* Effect.die(
					"api/ has no encoder for a body alternative of an operation cli/ emitted: cli/ refuses every body the writer cannot send"
				)
			}

			const encoder = found.value
			const { mediaType } = alternative
			const sent = isRange(mediaType) ? typeKeyword("string") : typeLiteral(mediaType)
			const params: Param[] = [typedParam(fixedIdentifier("body"), encoder.type)]
			if (encoder.typed) {
				params.push(typedParam(fixedIdentifier("contentType"), sent))
			}

			for (const declaration of encoder.declarations) {
				declarations.push(declaration)
			}

			fields.push({ key: mediaType, optional: false, type: encoder.type })
			table.push([
				mediaType,
				arrow(
					params,
					encoder.encode(ident(fixedIdentifier("body")), ident(fixedIdentifier("contentType")))
				)
			])
		}

		const value = member(ident(fixedIdentifier("input")), fixedMemberName("body"))

		return {
			declarations: [
				...declarations,
				{ _tag: "Interface", docs: [], fields, name: context.names.bodies }
			],
			entry: ["body", fn("alternatives", [value, obj(table)])],
			fields: [
				{
					key: "body",
					optional: false,
					type: typeApply(
						fixedIdentifier("Serialize"),
						[fixedMemberName("Chosen")],
						[typeName(context.names.bodies)]
					)
				}
			]
		} satisfies BodyParts
	})

/**
 * The body is always present in `Input` when the operation declares one: an optional body with
 * no input is `HttpBody.empty`, which `Serialize.request` sends without `Content-Type`. A lone
 * alternative is sent by its own encoder under its media type. The content type is an input when
 * the operator chooses it among bytes alternatives, or under a range key; a body with a form or
 * multipart alternative among several is encoded per key (`chosenParts`). `names` holds the
 * `Bodies` interface's name and each multipart alternative's form names.
 */
const bodyParts = (
	command: PlannedCommand,
	defs: JsonObject,
	names: ApiNames,
	media: Identifier
): Effect.Effect<BodyParts, ApiEmitError> =>
	Effect.gen(function* parts() {
		const selection = bodySelection(command.operation)
		const input = ident(fixedIdentifier("input"))
		const value = member(input, fixedMemberName("body"))
		switch (selection._tag) {
			case "None": {
				return {
					declarations: [],
					entry: ["body", member(serialize, fixedMemberName("noBody"))],
					fields: []
				}
			}
			case "Single": {
				const { alternative, required } = selection
				const context: EncoderContext = { command, defs, media, names, required: bool(required) }
				const found = yield* encoderOf(context, alternative)
				if (Option.isNone(found)) {
					return yield* Effect.die(
						"api/ has no encoder for the body of an operation cli/ emitted: cli/ refuses every body the writer cannot send"
					)
				}

				const encoder = found.value

				return {
					declarations: encoder.declarations,
					entry: ["body", encoder.encode(value, str(alternative.mediaType))],
					fields: [{ key: "body", optional: false, type: encoder.type }]
				}
			}
			case "Select": {
				const { alternatives, required } = selection
				const context: EncoderContext = { command, defs, media, names, required: bool(required) }
				if (encodesByKey(alternatives)) {
					return yield* chosenParts(context, alternatives)
				}

				const types = mediaTypes(alternatives)
				const contentType: Field = {
					key: "contentType",
					optional: false,
					type: Arr.some(types, isRange)
						? typeKeyword("string")
						: typeUnion(Arr.map(types, (type) => typeLiteral(type)))
				}

				return {
					declarations: [],
					entry: [
						"body",
						bytesEncoder.encode(value, member(input, fixedMemberName("contentType")))
					],
					fields: [{ key: "body", optional: false, type: bytesEncoder.type }, contentType]
				}
			}
		}
	})

/** A server variable's entry (`runtime/base-url.ts` `ServerVariable`): open, or enumerated by its `enum`. */
const serverVariable = (variable: ServerVariable): Expr =>
	variable._tag === "Open"
		? obj([
				["_tag", str("Open")],
				["default", str(variable.default)]
			])
		: obj([
				["_tag", str("Enumerated")],
				["default", str(variable.default)],
				["enum", strings(variable.values)]
			])

/** A server's entry (`runtime/base-url.ts` `ServerEntry`): named where the document names it, else unnamed. */
const serverEntry = (server: Server): Expr => {
	const fields: readonly (readonly [string, Expr])[] = [
		["url", str(server.template)],
		[
			"variables",
			obj(
				Arr.map(server.variables, (variable) => [variable.name, serverVariable(variable)] as const)
			)
		]
	]

	return server.label._tag === "Template"
		? obj([["_tag", str("Unnamed")], ...fields])
		: obj([["_tag", str("Named")], ["name", str(server.label.name)], ...fields])
}

/**
 * The servers table: every server of the level, the first accepted one as the default (none accepted when the level
 * accepts none), and the bound origin set of that level's servers (design 6.4).
 */
const serversTable = (servers: readonly Server[], bound: ApiEmitInput["boundOrigins"]): Expr =>
	obj([
		[
			"accepted",
			Option.match(
				Arr.findFirstIndex(servers, (server) => server.accepted),
				{
					onNone: () => obj([["_tag", str("NoneAccepted")]]),
					onSome: (index) =>
						obj([
							["_tag", str("Accepted")],
							["index", num(index)]
						])
				}
			)
		],
		["boundOrigins", strings(bound(servers))],
		["servers", arr(Arr.map(servers, serverEntry))]
	])

const requestIdNames: ReadonlySet<string> = new Set([
	"request-id",
	"x-request-id",
	"x-correlation-id"
])

/**
 * The first declared response header, in response-key then document order, named `request-id`,
 * `x-request-id` or `x-correlation-id` in any case (design 7.1), with its declared spelling.
 */
const requestIdHeaderOf = (responses: Operation["responses"]): Option.Option<string> =>
	Option.map(
		Arr.findFirst(
			Arr.flatMap(responses, (response) => response.headers),
			(header) => requestIdNames.has(Str.toLowerCase(header.name))
		),
		(header) => header.name
	)

/**
 * The required response headers of each case that declares any, keyed as the media table keys the
 * case, each list in document order (design 7.3; HDR-03).
 */
const requiredHeadersOf = (responses: Operation["responses"]): (readonly [string, Expr])[] =>
	Arr.flatMap(responses, (response) => {
		const names = Arr.map(
			Arr.filter(response.headers, (header) => header.required),
			(header) => header.name
		)

		return names.length === 0 ? [] : [[responseKeyText(response.key), strings(names)] as const]
	})

/**
 * The header parameters and multipart part headers the document marks sensitive, by `x-sensitive:
 * true` or a password schema (`isPasswordSchema`), each name once in document order: the runtime's
 * `--dry-run` and `--verbose` redact their values (`Auth.sensitiveHeaderNames`).
 */
const sensitiveHeadersOf = (
	operation: Operation,
	defs: JsonObject,
	line: Api["line"]
): readonly string[] => {
	const marked = (sensitive: boolean, schemaKey: string): boolean =>
		sensitive || isPasswordSchema(defs, line, schemaKey)
	const parameters = pipe(
		operation.parameters,
		Arr.filter(
			(parameter) =>
				parameter.location === "header" && marked(parameter.sensitive, parameter.schema.key)
		),
		Arr.map((parameter) => parameter.wireName)
	)
	const parts = pipe(
		bodyAlternatives(operation),
		Arr.filter((alternative) => alternative.codec === "multipart"),
		Arr.flatMap((alternative) => alternative.encoding),
		Arr.flatMap((rule): readonly NestedRule[] => [
			rule,
			...nestedRulesOf(rule),
			...Option.toArray(nestedItemOf(rule))
		]),
		Arr.flatMap((rule) => rule.headers),
		Arr.filter((header) => marked(header.sensitive, header.schema.key)),
		Arr.map((header) => header.name)
	)

	return Arr.dedupe([...parameters, ...parts])
}

const requirementOf = (operation: Operation, schemes: ReadonlySet<string>) =>
	Effect.gen(function* requirement() {
		const alternatives = Arr.map(operation.security.alternatives, (alternative) =>
			Arr.map(alternative.uses, (use) => use.scheme)
		)
		const unknown = Arr.findFirst(Arr.flatten(alternatives), (scheme) => !schemes.has(scheme))
		if (Option.isSome(unknown)) {
			return yield* refuse(new UnknownScheme(), unknown.value)
		}

		return arr(Arr.map(alternatives, strings))
	})

interface CommandContext extends ParameterContext {
	readonly bound: ApiEmitInput["boundOrigins"]
	readonly document: (uri: string) => string
	readonly domain: ReadonlyMap<string, SafeIdentifier>
	readonly schemes: ReadonlySet<string>
}

/**
 * An operation's statements: its body's declarations and its `Input` interface, its builder, its
 * media declaration, its security requirement, its event table when it has one, and its meta. Only
 * an operation with cookie parameters names `cookies`, and only one that declares a request id
 * candidate names it, so M1 output is unchanged (C16); only one that declares a required response
 * header names that table (HDR-03), and only one with a header the document marks sensitive names
 * that list. An operation with no input takes no argument: an empty interface and an unused
 * parameter fail the package's own lint.
 */
const commandStatements = (
	{ command, names }: Primary,
	path: string,
	context: CommandContext
): Effect.Effect<readonly Statement[], ApiEmitError> =>
	Effect.gen(function* statements() {
		const { operation } = command
		const name = names.builder
		const inputName = names.input
		const mediaName = names.media
		const securityName = names.security
		const eventsName = names.events
		const eventTable = yield* eventTableOf(operation.responses, context.domain)
		const parameters = yield* Effect.forEach(command.parameters, (planned) =>
			parameterParts(planned, context)
		)
		const body = yield* bodyParts(command, context.defs, names, mediaName)
		const callsIn = (list: ParameterList): readonly Expr[] =>
			Arr.flatMap(parameters, (part) => (part.list === list ? [part.call] : []))
		const cookies = callsIn("cookies")
		const parts: (readonly [string, Expr])[] = [
			["headers", arr(callsIn("headers"))],
			["path", fn("path", [str(operation.key.path), arr(callsIn("path"))])],
			["query", arr(callsIn("query"))],
			body.entry,
			["cookies", arr(cookies)]
		]

		const fields = [
			...body.fields,
			...Arr.flatMap(parameters, ({ input }) => (input.kind === "given" ? [input.field] : []))
		]
		const requestType = typeRef(fixedIdentifier("Serialize"), [fixedMemberName("Request")])
		const built = fn("request", [str(operation.key.method), obj(parts)])
		/** With no input the builder is the request itself: an Effect is already lazy, so no thunk wraps it. */
		const builder: Pick<
			Extract<Statement, { readonly _tag: "Const" }>,
			"type" | "value"
		> = fields.length === 0
			? { type: declared(requestType), value: built }
			: {
					type: inferred,
					value: typedArrow(
						[typedParam(fixedIdentifier("input"), typeName(inputName))],
						built,
						requestType
					)
				}
		const requested = bodyAlternatives(operation)
		const media = obj([
			["refused", refusedEntry(requested)],
			["request", strings(mediaTypes(requested))],
			[
				"responses",
				obj(
					Arr.map(
						operation.responses,
						(response) =>
							[responseKeyText(response.key), strings(mediaTypes(response.alternatives))] as const
					)
				)
			]
		])
		const requestId = requestIdHeaderOf(operation.responses)
		const meta: readonly (readonly [string, Expr])[] = [
			["deprecated", bool(operation.deprecated)],
			[
				"displayName",
				str(
					operation.name._tag === "OperationId"
						? operation.name.operationId
						: `${operation.key.method} ${operation.key.path}`
				)
			],
			["events", eventTable.length === 0 ? obj([]) : ident(eventsName)],
			["media", ident(mediaName)],
			["method", str(operation.key.method)],
			[
				"origin",
				obj([
					["document", str(context.document(operation.origin.document))],
					["pointer", str(operation.origin.pointer)]
				])
			],
			["pathTemplate", str(operation.key.path)],
			[
				"requestIdHeader",
				Option.match(requestId, {
					onNone: () => obj([["_tag", str("Undeclared")]]),
					onSome: (header) =>
						obj([
							["_tag", str("Declared")],
							["name", str(header)]
						])
				})
			],
			["requiredHeaders", obj(requiredHeadersOf(operation.responses))],
			["security", ident(securityName)],
			["sensitiveHeaders", strings(sensitiveHeadersOf(operation, context.defs, context.line))],
			[
				"servers",
				Arr.some(operation.servers, (server) => server.level !== "root")
					? obj([
							["_tag", str("Overridden")],
							["table", serversTable(operation.servers, context.bound)]
						])
					: obj([["_tag", str("Inherited")]])
			]
		]

		const declarations: readonly Statement[] = [
			...body.declarations,
			...(fields.length === 0
				? []
				: [{ _tag: "Interface", docs: [], fields, name: inputName } as const])
		]
		const builderDoc = yield* docText(`Request builder for ${path}, not an HttpApi definition.`)
		const requirement = yield* requirementOf(operation, context.schemes)
		const metaName = names.meta

		return [
			...declarations,
			{
				_tag: "Const",
				asConst: false,
				docs: [builderDoc],
				exported: true,
				name,
				...builder
			},
			{
				_tag: "Const",
				asConst: false,
				docs: [],
				exported: false,
				name: mediaName,
				type: declared(typeName(fixedIdentifier("MediaDeclaration"))),
				value: media
			},
			{
				_tag: "Const",
				asConst: false,
				docs: [],
				exported: false,
				name: securityName,
				type: declared(typeName(fixedIdentifier("SecurityRequirement"))),
				value: requirement
			},
			...(eventTable.length === 0
				? []
				: [
						{
							_tag: "Const",
							asConst: false,
							docs: [],
							exported: false,
							name: eventsName,
							type: declared(typeName(fixedIdentifier("EventTable"))),
							value: obj(eventTable)
						} as const
					]),
			{
				_tag: "Const",
				asConst: false,
				docs: [],
				exported: true,
				name: metaName,
				type: declared(typeName(fixedIdentifier("OperationMeta"))),
				value: obj(meta)
			}
		]
	})

/** A primary command and the names its api module declares for its operation. */
interface Primary {
	readonly command: PlannedCommand
	readonly names: ApiNames
}

/**
 * An operation's builder, `Meta`, `Media`, `Security` and `Input` belong to its primary command
 * alone; its alias commands call them (design 4.4). An operation `emitCli` refused (a parameter or
 * body this package cannot send, among them every one whose body api/ has no encoder for) has none.
 */
const primariesOf = (
	commands: readonly PlannedCommand[],
	emitted: ReadonlySet<Operation>
): readonly Primary[] =>
	Arr.flatMap(commands, (command) =>
		command.role._tag === "Primary" && emitted.has(command.operation)
			? [{ command, names: command.role.api }]
			: []
	)

/**
 * One `api/` module: the statements of each of its primary commands, each declaration under the
 * name the plan gave it (ApiNames), which the plan claimed for that command alone.
 */
const moduleFile = (
	segment: string,
	primaries: readonly Primary[],
	prefix: string,
	context: CommandContext
) =>
	Effect.gen(function* file() {
		const byCommand = yield* Effect.forEach(primaries, (primary) =>
			commandStatements(primary, `${prefix}${primary.command.name}`, context)
		)
		const statements = Arr.flatten(byCommand)
		const commands = Arr.map(primaries, (primary) => primary.command)

		const content = yield* printModule({
			start: importedOnly,
			imports: [
				...groupImports,
				...(Arr.some(commands, (command) => hasEventTable(command.operation))
					? [eventTableImport]
					: []),
				...(Arr.some(commands, (command) => checksEventData(command.operation))
					? [domainImport]
					: [])
			],
			statements
		})

		return { content, path: `src/api/${segment}.ts` }
	})

/** The visible command path of a group, parents first, followed by a space. */
const groupPrefix = (group: PlannedGroup, byTag: ReadonlyMap<string, PlannedGroup>): string => {
	const names = [group.name]
	const seen = new Set([group.tag])
	let parent = parentGroup(group.parent, byTag)
	while (Option.isSome(parent) && !seen.has(parent.value.tag)) {
		names.unshift(parent.value.name)
		seen.add(parent.value.tag)
		parent = parentGroup(parent.value.parent, byTag)
	}

	return `${Arr.join(names, " ")} `
}

/** A scheme's `deprecated` member: whether the document marks it deprecated. */
const deprecation = (scheme: SecurityScheme): readonly [string, Expr] => [
	"deprecated",
	bool(scheme.deprecated)
]

const runtimeScheme = (scheme: SecurityScheme, kind: TokenSchemeKind, env: string): Expr => {
	switch (kind.type) {
		case "apiKey":
			return obj([
				deprecation(scheme),
				["env", str(env)],
				["in", str(kind.in)],
				["kind", str("apiKey")],
				["name", str(kind.name)]
			])
		case "http":
			return obj([
				deprecation(scheme),
				["env", str(env)],
				["kind", str("http")],
				["scheme", str(kind.scheme)]
			])
		case "oauth2Token":
			return obj([deprecation(scheme), ["env", str(env)], ["kind", str("oauth2")]])
		case "oidcToken":
			return obj([deprecation(scheme), ["env", str(env)], ["kind", str("openIdConnect")]])
	}
}

/**
 * A `mutualTLS` scheme's descriptor: the certificate environment names the plan derived (design
 * 4.4), which the runtime reads `Config` by; never a header.
 */
const certificateScheme = (scheme: SecurityScheme, names: PlannedCertificate): Expr =>
	obj([
		["caEnv", str(names.caEnv)],
		["certEnv", str(names.certEnv)],
		deprecation(scheme),
		["keyEnv", str(names.keyEnv)],
		["kind", str("mutualTLS")]
	])

const byEntryScheme = Order.mapInput(
	Order.String,
	(entry: { readonly scheme: string }) => entry.scheme
)

const securityFile = (api: Api, plan: NamePlan) =>
	Effect.gen(function* file() {
		const entries = Arr.sort(
			[
				...Arr.map(plan.credentials, (credential) => ({
					describe: (scheme: SecurityScheme) =>
						Effect.succeed(runtimeScheme(scheme, credential.kind, credential.env)),
					scheme: credential.scheme
				})),
				...Arr.map(plan.certificates, (names) => ({
					describe: (scheme: SecurityScheme) => Effect.succeed(certificateScheme(scheme, names)),
					scheme: names.scheme
				}))
			],
			byEntryScheme
		)
		const schemes = yield* Effect.forEach(entries, (entry) =>
			Option.match(
				Arr.findFirst(api.securitySchemes, (candidate) => candidate.name === entry.scheme),
				{
					onNone: () => Effect.fail(refuse(new UnknownScheme(), entry.scheme)),
					onSome: (scheme) =>
						Effect.map(entry.describe(scheme), (value) => [entry.scheme, value] as const)
				}
			)
		)
		const content = yield* printModule({
			start: importedOnly,
			imports: [
				{
					_tag: "Named",
					from: fixedModuleSpecifier("../runtime/auth.ts"),
					names: [fixedIdentifier("SecurityTable")],
					typeOnly: true
				}
			],
			statements: [
				{
					_tag: "Const",
					asConst: false,
					docs: [],
					exported: true,
					name: fixedIdentifier("security"),
					type: declared(typeName(fixedIdentifier("SecurityTable"))),
					value: obj([["schemes", obj(schemes)]])
				}
			]
		})

		return { content, path: "src/api/security.ts" }
	})

const serversFile = (api: Api, bound: ApiEmitInput["boundOrigins"]) =>
	printModule({
		start: importedOnly,
		imports: [
			{
				_tag: "Named",
				from: fixedModuleSpecifier("../runtime/base-url.ts"),
				names: [fixedIdentifier("ServersTable")],
				typeOnly: true
			}
		],
		statements: [
			{
				_tag: "Const",
				asConst: false,
				docs: [],
				exported: true,
				name: fixedIdentifier("servers"),
				type: declared(typeName(fixedIdentifier("ServersTable"))),
				value: serversTable(api.servers, bound)
			}
		]
	}).pipe(Effect.map((content) => ({ content, path: "src/api/servers.ts" })))

const byPath = Order.mapInput(Order.String, (file: EmittedFile) => file.path)

/**
 * Emits the V1 `api/` layer (design 4.1, 4.4, 4.8, 6.4, 6.5; §14 D1, D6): `api/<group>.ts` per
 * planned group and `api/root.ts` for untagged commands that hold a primary command, each
 * operation once, under its primary command, with its `Input` type, a pure request builder over
 * `runtime/serialize`, its media declaration, its security requirement and its meta (servers only
 * when the operation or path item overrides them); `api/servers.ts`; and `api/security.ts` with
 * every scheme the planned operations use. Builders read no flag. Files are sorted by path.
 */
export const emitApi = (
	input: ApiEmitInput
): Effect.Effect<readonly EmittedFile[], ApiEmitError | PrinterError> =>
	Effect.gen(function* emit() {
		const { api, plan } = input
		const context: CommandContext = {
			bound: input.boundOrigins,
			defs: api.schemas.defs,
			document: (uri) => documentLabel(api.entry, uri),
			domain: plan.domain,
			line: api.line,
			schemes: new Set(
				Arr.map([...plan.credentials, ...plan.certificates], (credential) => credential.scheme)
			)
		}
		const byTag = new Map(Arr.map(plan.groups, (group) => [group.tag, group] as const))
		const emitted = new Set(input.emitted)
		const withPrimaries = Arr.filter(
			plan.groups,
			(group) => primariesOf(group.commands, emitted).length > 0
		)
		const groups = yield* Effect.forEach(withPrimaries, (group) =>
			moduleFile(
				group.segment,
				primariesOf(group.commands, emitted),
				groupPrefix(group, byTag),
				context
			)
		)
		const rootPrimaries = primariesOf(plan.root, emitted)
		const root =
			rootPrimaries.length === 0 ? [] : [yield* moduleFile("root", rootPrimaries, "", context)]
		const security = yield* securityFile(api, plan)
		const servers = yield* serversFile(api, input.boundOrigins)

		return Arr.sort([...groups, ...root, security, servers], byPath)
	})
