import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { regex } from "arkregex"
import { Array as Arr, Data, Effect, Option, Order, Predicate, Record, String as Str } from "effect"
import { type DocumentUri, isDocumentUri } from "#model/brands.ts"
import { isRowId, type Operation, type Origin, type RowId } from "#model/entities.ts"
import { isJsonPointer, type JsonPointer } from "#model/pointer.ts"

const codePattern = regex("^(?<row>[A-Z][A-Z0-9]*-[0-9]+)/[a-z][a-z0-9]*(?:-[a-z0-9]+)*$", "u")

/** The row a code names, its prefix before the slash, when the code has the code grammar. */
const rowOfCode = (code: string): Option.Option<RowId> =>
	Option.flatMap(
		Option.fromUndefinedOr(codePattern.exec(code)?.groups.row),
		Option.liftPredicate(isRowId)
	)

/**
 * The name of how much a diagnostic covers, as the report writes it: the whole document, one operation, one element,
 * or one `field` (design 8.5): a property of a request body alternative that stays generated.
 */
export const diagnosticScopes = ["document", "operation", "element", "field"] as const

export type ScopeName = (typeof diagnosticScopes)[number]

/** Whether a diagnostic stops what it covers from being generated (`refusal`) or only reports (`notice`). */
export const diagnosticSeverities = ["refusal", "notice"] as const

type DiagnosticSeverity = (typeof diagnosticSeverities)[number]

/**
 * The operation a diagnostic concerns: one its document names by its `operationId`, or one known by its route alone,
 * its method and path, where it declares none.
 */
export type DiagnosticOperation =
	| Readonly<{ _tag: "named"; method: string; operationId: string; path: string }>
	| Readonly<{ _tag: "routed"; method: string; path: string }>

/** The operation a diagnostic about `operation` concerns: named by its `operationId` where it declares one. */
export const operationOf = (operation: Operation): DiagnosticOperation => {
	switch (operation.name._tag) {
		case "Route":
			return { _tag: "routed", method: operation.key.method, path: operation.key.path }
		case "OperationId":
			return {
				_tag: "named",
				method: operation.key.method,
				operationId: operation.name.operationId,
				path: operation.key.path
			}
	}
}

/**
 * How much a diagnostic covers, and where: the whole document; one operation; one element outside every operation (a
 * component, a document-level object, an author-config key); one element of an operation; one element named on the
 * wire (a parameter), of an operation or of a path item its operations share; or one `field` of a request body named
 * on the wire, of an operation's or of a path item's shared `querystring` content.
 */
export type DiagnosticScope =
	| Readonly<{ _tag: "document" }>
	| Readonly<{ _tag: "operation"; operation: DiagnosticOperation }>
	| Readonly<{ _tag: "element" }>
	| Readonly<{ _tag: "operationElement"; operation: DiagnosticOperation }>
	| Readonly<{ _tag: "wireElement"; operation: DiagnosticOperation; wire: string }>
	| Readonly<{ _tag: "sharedWireElement"; wire: string }>
	| Readonly<{ _tag: "field"; operation: DiagnosticOperation; wire: string }>
	| Readonly<{ _tag: "sharedField"; wire: string }>

/** The scope of the whole document. */
export const documentScope: DiagnosticScope = { _tag: "document" }

/** The scope of one element outside every operation. */
export const elementScope: DiagnosticScope = { _tag: "element" }

/** The name the report writes for a scope. */
export const scopeName = (scope: DiagnosticScope): ScopeName => {
	switch (scope._tag) {
		case "document":
			return "document"
		case "operation":
			return "operation"
		case "element":
		case "operationElement":
		case "wireElement":
		case "sharedWireElement":
			return "element"
		case "field":
		case "sharedField":
			return "field"
	}
}

/** The operation a scope stands in, none for the document's scope and for one outside every operation. */
export const operationOfScope = (scope: DiagnosticScope): Option.Option<DiagnosticOperation> => {
	switch (scope._tag) {
		case "document":
		case "element":
		case "sharedWireElement":
		case "sharedField":
			return Option.none()
		case "operation":
		case "operationElement":
		case "wireElement":
		case "field":
			return Option.some(scope.operation)
	}
}

/** Whether a scope stands in the operation of `method` and `path`. */
export const concerns = (
	scope: DiagnosticScope,
	key: Readonly<{ method: string; path: string }>
): boolean =>
	Option.exists(
		operationOfScope(scope),
		(operation) => operation.method === key.method && operation.path === key.path
	)

/** The name a diagnostic gives what it covers: its name on the wire where its scope has one, else its element. */
export const subjectName = (
	diagnostic: Readonly<{ element: string; scope: DiagnosticScope }>
): string => {
	switch (diagnostic.scope._tag) {
		case "wireElement":
		case "sharedWireElement":
		case "field":
		case "sharedField":
			return diagnostic.scope.wire
		case "document":
		case "operation":
		case "element":
		case "operationElement":
			return diagnostic.element
	}
}

/**
 * What a rule advises its author beyond its message: a hint's text, or nothing, its message being all it says.
 */
export type Advice = Readonly<{ kind: "advised"; hint: string }> | Readonly<{ kind: "plain" }>

/** The advice of a rule whose message is all it says. */
export const plainAdvice: Advice = { kind: "plain" }

/** The advice `hint`. */
export const advised = (hint: string): Advice => ({ hint, kind: "advised" })

/**
 * One refusal or notice, shared by the report, the verdict file and `--describe` (design 8.1). Its row is its code's
 * prefix, which makeDiagnostic derives, so the two never disagree. `related` lists the other places it concerns,
 * none when it is empty.
 */
export type Diagnostic = Readonly<{
	advice: Advice
	code: string
	document: DocumentUri
	element: string
	message: string
	openapi: string
	pointer: JsonPointer
	related: ReadonlyArray<Origin>
	row: RowId
	scope: DiagnosticScope
	severity: DiagnosticSeverity
	specSection: DocumentUri
}>

/**
 * A diagnostic's fields as the code that finds it states them: its texts unbranded and its row left out, since
 * makeDiagnostic derives the row from the code and brands the rest.
 */
export type DiagnosticInput = Readonly<{
	advice: Advice
	code: string
	document: string
	element: string
	message: string
	openapi: string
	pointer: string
	related: ReadonlyArray<Readonly<{ document: string; pointer: string }>>
	scope: DiagnosticScope
	severity: DiagnosticSeverity
	specSection: string
}>

/** A diagnostic the code built breaks the model: a code outside the grammar, a text no brand. */
class MalformedDiagnostic extends Data.TaggedError("MalformedDiagnostic")<{
	readonly code: string
}> {}

/** An origin's texts as their brands, when both are. */
const originOf = (origin: Readonly<{ document: string; pointer: string }>): Option.Option<Origin> =>
	isDocumentUri(origin.document) && isJsonPointer(origin.pointer)
		? Option.some({ document: origin.document, pointer: origin.pointer })
		: Option.none()

/**
 * The diagnostic its fields describe, or `None` when they break the model: a code outside the code grammar, a
 * document, section or pointer that is no URI or pointer.
 */
const diagnosticOf = (input: DiagnosticInput): Option.Option<Diagnostic> =>
	Option.map(
		Option.all({
			document: Option.liftPredicate(input.document, isDocumentUri),
			pointer: Option.liftPredicate(input.pointer, isJsonPointer),
			related: Option.all(Arr.map(input.related, originOf)),
			row: rowOfCode(input.code),
			specSection: Option.liftPredicate(input.specSection, isDocumentUri)
		}),
		(branded): Diagnostic => ({
			advice: input.advice,
			code: input.code,
			document: branded.document,
			element: input.element,
			message: input.message,
			openapi: input.openapi,
			pointer: branded.pointer,
			related: branded.related,
			row: branded.row,
			scope: input.scope,
			severity: input.severity,
			specSection: branded.specSection
		})
	)

/**
 * Builds a Diagnostic from its fields, the row its code's prefix. The fields are the generator's own, so fields that
 * break the model are a defect (MalformedDiagnostic), never a failure a caller handles.
 */
export const makeDiagnostic = (input: DiagnosticInput): Effect.Effect<Diagnostic> =>
	Option.match(diagnosticOf(input), {
		onNone: () => Effect.die(new MalformedDiagnostic({ code: input.code })),
		onSome: Effect.succeed
	})

/** The JSON form of one of a diagnostic's choices: its members, none where the diagnostic states nothing. */
type Members = Readonly<Record<string, Json>>

const operationJson = (operation: DiagnosticOperation): Json => {
	switch (operation._tag) {
		case "named":
			return { method: operation.method, operationId: operation.operationId, path: operation.path }
		case "routed":
			return { method: operation.method, path: operation.path }
	}
}

/** A scope's `operation` member: the operation it stands in, none where it stands in no one operation. */
const operationMembers = (scope: DiagnosticScope): Members =>
	Option.match(operationOfScope(scope), {
		onNone: () => ({}),
		onSome: (operation) => ({ operation: operationJson(operation) })
	})

/** A scope's `wire` member: the wire name an element or a field is named by, none where it is named by its element. */
const wireMembers = (scope: DiagnosticScope): Members => {
	switch (scope._tag) {
		case "wireElement":
		case "sharedWireElement":
		case "field":
		case "sharedField":
			return { wire: scope.wire }
		case "document":
		case "operation":
		case "element":
		case "operationElement":
			return {}
	}
}

const adviceJson = (advice: Advice): Members => {
	switch (advice.kind) {
		case "advised":
			return { hint: advice.hint }
		case "plain":
			return {}
	}
}

/**
 * A diagnostic as the report and a child process write it (design 8.1): each choice as the members it states, a
 * plain advice as no `hint`, a scope's operation and wire name where it has them, and `related` only where it lists a
 * place; `document` and each related origin's document written by `label`. The printers sort its members by name.
 */
export const diagnosticJson = (
	diagnostic: Diagnostic,
	label: (document: DocumentUri) => string
): Json => ({
	code: diagnostic.code,
	document: label(diagnostic.document),
	element: diagnostic.element,
	...adviceJson(diagnostic.advice),
	message: diagnostic.message,
	openapi: diagnostic.openapi,
	...operationMembers(diagnostic.scope),
	pointer: diagnostic.pointer,
	...(Arr.isReadonlyArrayNonEmpty(diagnostic.related)
		? {
				related: Arr.map(diagnostic.related, (origin) => ({
					document: label(origin.document),
					pointer: origin.pointer
				}))
			}
		: {}),
	row: diagnostic.row,
	scope: scopeName(diagnostic.scope),
	severity: diagnostic.severity,
	specSection: diagnostic.specSection,
	...wireMembers(diagnostic.scope)
})

/** Every member a diagnostic's JSON form may hold, so a value read back holds no other. */
const diagnosticKeys: ReadonlyArray<string> = [
	"code",
	"document",
	"element",
	"hint",
	"message",
	"openapi",
	"operation",
	"pointer",
	"related",
	"row",
	"scope",
	"severity",
	"specSection",
	"wire"
]

type Value = Readonly<{ [key: PropertyKey]: unknown }>

/** Whether an object holds only the given members. */
const holdsOnly = (value: Value, keys: ReadonlyArray<string>): boolean =>
	Arr.every(Record.keys(value), (key) => Arr.contains(keys, key))

const textOf = (value: unknown): Option.Option<string> =>
	Option.liftPredicate(value, Predicate.isString)

const brandedText = <A extends string>(
	value: unknown,
	is: (text: string) => text is A
): Option.Option<A> => Option.flatMap(textOf(value), Option.liftPredicate(is))

const originRead = (value: unknown): Option.Option<Origin> =>
	Predicate.isReadonlyObject(value) && holdsOnly(value, ["document", "pointer"])
		? Option.flatMap(
				Option.all({ document: textOf(value["document"]), pointer: textOf(value["pointer"]) }),
				originOf
			)
		: Option.none()

/** A written `related`: a list of one place or more, as the writer writes it only then. */
const relatedRead = (value: Value): Option.Option<ReadonlyArray<Origin>> => {
	if (!Predicate.hasProperty(value, "related")) {
		return Option.some([])
	}

	const related = value.related

	return Arr.isArray(related) && Arr.isReadonlyArrayNonEmpty(related)
		? Option.all(Arr.map(related, originRead))
		: Option.none()
}

const adviceRead = (value: Value): Option.Option<Advice> =>
	Predicate.hasProperty(value, "hint")
		? Option.map(textOf(value.hint), advised)
		: Option.some(plainAdvice)

const operationRead = (value: unknown): Option.Option<DiagnosticOperation> => {
	if (!(Predicate.isReadonlyObject(value) && holdsOnly(value, ["method", "operationId", "path"]))) {
		return Option.none()
	}

	const route = Option.all({ method: textOf(value["method"]), path: textOf(value["path"]) })

	return Predicate.hasProperty(value, "operationId")
		? Option.flatMap(
				Option.all({ operationId: textOf(value.operationId), route }),
				({ operationId, route: { method, path } }): Option.Option<DiagnosticOperation> =>
					Option.some({ _tag: "named", method, operationId, path })
			)
		: Option.map(route, ({ method, path }): DiagnosticOperation => ({
				_tag: "routed",
				method,
				path
			}))
}

/**
 * A written scope: its name, the operation it stands in where it has one, and the wire name an element or a field is
 * named by where it has one. The document's scope holds neither, an operation's its operation alone, a field's a wire
 * name; any other combination is no scope the writer writes.
 */
const scopeRead = (value: Value): Option.Option<DiagnosticScope> => {
	const name = Arr.findFirst(diagnosticScopes, (scope) => scope === value["scope"])
	const operation = Predicate.hasProperty(value, "operation")
		? Option.map(operationRead(value.operation), (read) => [read])
		: Option.some<ReadonlyArray<DiagnosticOperation>>([])
	const wire = Predicate.hasProperty(value, "wire")
		? Option.map(textOf(value.wire), (read) => [read])
		: Option.some<ReadonlyArray<string>>([])

	return Option.flatMap(Option.all({ name, operation, wire }), (read) => {
		const [stated] = read.operation
		const [named] = read.wire

		switch (read.name) {
			case "document":
				return stated === undefined && named === undefined
					? Option.some(documentScope)
					: Option.none()
			case "operation":
				return stated !== undefined && named === undefined
					? Option.some({ _tag: "operation", operation: stated })
					: Option.none()
			case "element":
				return Option.some(elementRead(read.operation, read.wire))
			case "field":
				return Option.map(Option.fromUndefinedOr(named), (field): DiagnosticScope =>
					stated === undefined
						? { _tag: "sharedField", wire: field }
						: { _tag: "field", operation: stated, wire: field }
				)
		}
	})
}

/** A written element's scope by what it holds: an operation and a wire name, either alone, or neither. */
const elementRead = (
	operation: ReadonlyArray<DiagnosticOperation>,
	wire: ReadonlyArray<string>
): DiagnosticScope => {
	const [stated] = operation
	const [named] = wire

	if (stated === undefined) {
		return named === undefined ? elementScope : { _tag: "sharedWireElement", wire: named }
	}

	return named === undefined
		? { _tag: "operationElement", operation: stated }
		: { _tag: "wireElement", operation: stated, wire: named }
}

/**
 * The diagnostic a value is in the JSON form `diagnosticJson` writes with its documents unlabelled, such as one a
 * child process wrote: every member the model holds, each of its type and brand, the row its code's prefix, and no
 * other member; none for any other value.
 */
export const readDiagnostic = (value: unknown): Option.Option<Diagnostic> => {
	if (!(Predicate.isReadonlyObject(value) && holdsOnly(value, diagnosticKeys))) {
		return Option.none()
	}

	return Option.all({
		advice: adviceRead(value),
		code: textOf(value["code"]),
		document: brandedText(value["document"], isDocumentUri),
		element: textOf(value["element"]),
		message: textOf(value["message"]),
		openapi: textOf(value["openapi"]),
		pointer: brandedText(value["pointer"], isJsonPointer),
		related: relatedRead(value),
		row: textOf(value["row"]),
		scope: scopeRead(value),
		severity: Arr.findFirst(diagnosticSeverities, (severity) => severity === value["severity"]),
		specSection: brandedText(value["specSection"], isDocumentUri)
	}).pipe(
		Option.flatMap((read) =>
			rowOfCode(read.code).pipe(
				Option.filter((row) => row === read.row),
				Option.map((row): Diagnostic => ({ ...read, row }))
			)
		)
	)
}

const indexToken = regex("^(?:0|[1-9][0-9]*)$", "u")

const isIndex = (token: string): boolean => indexToken.test(token)

const tokenOrder = Order.make<string>((left, right) =>
	isIndex(left) && isIndex(right)
		? Order.Number(Number(left), Number(right))
		: Order.String(left, right)
)

/**
 * Whether a diagnostic is a refusal; the only other severity is `notice`.
 */
export const isRefusal = (diagnostic: Diagnostic): boolean => diagnostic.severity === "refusal"

/**
 * Whether a diagnostic is a refusal of the whole document.
 */
export const isDocumentRefusal: (diagnostic: Diagnostic) => boolean = Predicate.and(
	isRefusal,
	(diagnostic) => diagnostic.scope._tag === "document"
)

/**
 * Diagnostic pointer order (design 3.7): JSON Pointers compare token by token, array indices
 * numerically and every other token as a string.
 */
export const pointerOrder: Order.Order<string> = Order.mapInput(
	Order.Array(tokenOrder),
	(pointer: string): readonly string[] => Arr.drop(Str.split(pointer, "/"), 1)
)

/**
 * Orders diagnostics by document index in `documents`, then pointer, then code (design 3.7).
 * Pointers compare token by token, array indices numerically. A document outside `documents` sorts
 * last.
 */
export const sortDiagnostics = (
	documents: readonly string[],
	diagnostics: readonly Diagnostic[]
): readonly Diagnostic[] => {
	const documentIndex = (diagnostic: Diagnostic): number => {
		const index = documents.indexOf(diagnostic.document)

		return index === -1 ? documents.length : index
	}

	const order = Order.combineAll([
		Order.mapInput(Order.Number, documentIndex),
		Order.mapInput(pointerOrder, (diagnostic: Diagnostic) => diagnostic.pointer),
		Order.mapInput(Order.String, (diagnostic: Diagnostic) => diagnostic.code)
	])

	return Arr.sort(diagnostics, order)
}
