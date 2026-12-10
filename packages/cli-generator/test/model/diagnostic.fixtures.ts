/**
 * What the properties of diagnostic.test.ts read: diagnostic sketches, faults planted in them, and a
 * model of design 3.7's diagnostic order written apart from the module's own.
 */

import type { Json } from "@bjornpagen/grizzle-text/utf8"
import {
	array,
	constant,
	element,
	type Gen,
	int,
	map,
	option,
	shuffled,
	weighted,
	steeredAt,
	type Steered,
	steeredAtList
} from "@bjornpagen/testing/gen"
import { regex } from "arkregex"
import { Array as Arr, Effect, Option, Order, Predicate, Record, String as Str } from "effect"
import {
	advised,
	diagnosticJson,
	documentScope,
	elementScope,
	isDocumentRefusal,
	isRefusal,
	makeDiagnostic,
	plainAdvice,
	readDiagnostic,
	sortDiagnostics
} from "#model/diagnostic.ts"
import type {
	Diagnostic,
	DiagnosticInput,
	DiagnosticOperation,
	DiagnosticScope
} from "#model/diagnostic.ts"

type Scope = "document" | "operation" | "element" | "field"

type Severity = "refusal" | "notice"

/**
 * Where an element or a field stands: outside every operation, in one, in one by its name on the wire, or outside
 * every operation by its name on the wire (a path item's shared parameter or content). A field always has its wire
 * name, and stands in its operation unless shared.
 */
type ElementPlace = "outside" | "operation" | "wire" | "sharedWire"

/** A fault planted in a diagnostic's JSON form, each of which readDiagnostic must refuse. */
type DiagnosticFault =
	| "a code naming another row"
	| "a malformed code"
	| "an unknown scope"
	| "a pointer that is no RFC 6901 text"
	| "a field without its wire name"

/**
 * A diagnostic as drawn: its row, code slug, pointer, scope and severity, where an element stands, the operation and
 * wire name its scope may stand at, its hint and related places where it states them, and one fault or none.
 */
type DiagnosticSketch = Readonly<{
	prefix: string
	number: number
	slug: string
	document: string
	pointer: string
	scope: Scope
	severity: Severity
	place: ElementPlace
	operation: Readonly<{ method: string; path: string; operationId: Option.Option<string> }>
	wire: string
	hint: Option.Option<string>
	related: ReadonlyArray<Readonly<{ document: string; pointer: string }>>
	fault: Option.Option<DiagnosticFault>
}>

export type CodecFeature =
	| `${DiagnosticFault} refused`
	| "a diagnostic stating every choice"
	| "a diagnostic stating no choice"
	| "a row whose prefix holds a digit"
	| `a ${Scope} ${Severity}`

const documents = ["file:///a.json", "file:///b.json", "file:///z.json"] as const

const faults: Arr.NonEmptyReadonlyArray<DiagnosticFault> = [
	"a code naming another row",
	"a malformed code",
	"an unknown scope",
	"a pointer that is no RFC 6901 text",
	"a field without its wire name"
]

const pointerGen = element([
	"",
	"/paths/~1x/get",
	"/paths/~1x/get/parameters/2",
	"/paths/~1x/get/parameters/10",
	"/paths/~1x",
	"/info",
	"/a~0b",
	"/components/schemas/A"
])

const sketchGen =
	(fault: Gen<Option.Option<DiagnosticFault>>): Gen<DiagnosticSketch> =>
	(s) => ({
		prefix: s.draw(element(["PRM", "S30", "CFG", "RQB", "A1B"])),
		number: s.draw(int(1, 30)),
		slug: s.draw(element(["compound-nested", "a", "array-without-items", "x1-y2"])),
		document: s.draw(element(documents)),
		pointer: s.draw(pointerGen),
		scope: s.draw(element<Scope>(["document", "operation", "element", "field"])),
		severity: s.draw(element<Severity>(["refusal", "notice"])),
		place: s.draw(element<ElementPlace>(["outside", "operation", "wire", "sharedWire"])),
		operation: {
			method: s.draw(element(["GET", "POST"])),
			path: s.draw(element(["/x", "/users/{id}"])),
			operationId: s.draw(option(element(["users-update", "list"])))
		},
		wire: s.draw(element(["session", "X-Trace"])),
		hint: s.draw(option(element(["h", 'naming.operations["x"].skip']))),
		related: s.draw(
			array(
				(inner) => ({
					document: inner.draw(element(documents)),
					pointer: inner.draw(pointerGen)
				}),
				{ min: 0, max: 2 }
			)
		),
		fault: s.draw(fault)
	})

const noFault: Gen<Option.Option<DiagnosticFault>> = constant(Option.none())

const anyFault: Gen<Option.Option<DiagnosticFault>> = weighted<Option.Option<DiagnosticFault>>([
	[3, noFault],
	[1, map(element(faults), Option.some)]
])

const rowOf = (sketch: DiagnosticSketch): string => `${sketch.prefix}-${sketch.number}`

/** A code off `^[A-Z][A-Z0-9]*-[0-9]+/<kebab>$`, built from the sketch's own row. */
const malformedCode = (sketch: DiagnosticSketch): string =>
	[
		`${Str.toLowerCase(sketch.prefix)}-${sketch.number}/${sketch.slug}`,
		rowOf(sketch),
		`${sketch.prefix}${sketch.number}/${sketch.slug}`,
		`${rowOf(sketch)}/${Str.toUpperCase(sketch.slug)}`,
		`${rowOf(sketch)}/-${sketch.slug}`
	][sketch.number % 5] ?? rowOf(sketch)

/** Whether the sketch's scope stands in its operation: an operation's and a field's always, an element's by place. */
const inOperation = (sketch: DiagnosticSketch): boolean =>
	sketch.scope === "operation" ||
	(sketch.scope === "field" && sketch.place !== "sharedWire") ||
	(sketch.scope === "element" && (sketch.place === "operation" || sketch.place === "wire"))

/** Whether the sketch's scope names its wire name: a field's always, an element's placed by it. */
const byWire = (sketch: DiagnosticSketch): boolean =>
	sketch.scope === "field" ||
	(sketch.scope === "element" && (sketch.place === "wire" || sketch.place === "sharedWire"))

const operationOfSketch = (sketch: DiagnosticSketch): DiagnosticOperation =>
	Option.match(sketch.operation.operationId, {
		onNone: () => ({
			_tag: "routed",
			method: sketch.operation.method,
			path: sketch.operation.path
		}),
		onSome: (operationId) => ({
			_tag: "named",
			method: sketch.operation.method,
			operationId,
			path: sketch.operation.path
		})
	})

const scopeOfSketch = (sketch: DiagnosticSketch): DiagnosticScope => {
	const operation = operationOfSketch(sketch)

	switch (sketch.scope) {
		case "document":
			return documentScope
		case "operation":
			return { _tag: "operation", operation }
		case "field":
			return sketch.place === "sharedWire"
				? { _tag: "sharedField", wire: sketch.wire }
				: { _tag: "field", operation, wire: sketch.wire }
		case "element":
			switch (sketch.place) {
				case "outside":
					return elementScope
				case "operation":
					return { _tag: "operationElement", operation }
				case "wire":
					return { _tag: "wireElement", operation, wire: sketch.wire }
				case "sharedWire":
					return { _tag: "sharedWireElement", wire: sketch.wire }
			}
	}
}

/** The sketch's encoded form, each choice's keys present or absent, its fault planted. */
const encodedOf = (sketch: DiagnosticSketch): Json => {
	const fault = Option.getOrUndefined(sketch.fault)
	const row = rowOf(sketch)
	const code = fault === "a malformed code" ? malformedCode(sketch) : `${row}/${sketch.slug}`
	const scope = fault === "a field without its wire name" ? "field" : sketch.scope
	const wired = byWire(sketch) && fault !== "a field without its wire name"
	const operation = Record.fromEntries([
		["method", sketch.operation.method],
		...sketch.operation.operationId.pipe(
			Option.map((id) => ["operationId", id] as const),
			Option.toArray
		),
		["path", sketch.operation.path]
	])

	return Record.fromEntries([
		["code", code],
		["document", sketch.document],
		["element", "Parameter style deepObject"],
		...sketch.hint.pipe(
			Option.map((hint) => ["hint", hint] as const),
			Option.toArray
		),
		["message", "deepObject value has nested objects"],
		["openapi", "3.0.3"],
		...(inOperation(sketch) || fault === "a field without its wire name"
			? [["operation", operation] as const]
			: []),
		["pointer", fault === "a pointer that is no RFC 6901 text" ? "#/paths" : sketch.pointer],
		...(Arr.isReadonlyArrayNonEmpty(sketch.related) ? [["related", sketch.related] as const] : []),
		["row", fault === "a code naming another row" ? `${sketch.prefix}-${sketch.number + 1}` : row],
		["scope", fault === "an unknown scope" ? "property" : scope],
		["severity", sketch.severity],
		["specSection", "https://spec.openapis.org/oas/v3.0.4.html#style-values"],
		...(wired ? [["wire", sketch.wire] as const] : [])
	])
}

/** The factory's input for a sketch: its encoded form without `row`, each choice stated as its variant. */
const inputOf = (sketch: DiagnosticSketch): DiagnosticInput => ({
	advice: Option.match(sketch.hint, { onNone: () => plainAdvice, onSome: advised }),
	code: `${rowOf(sketch)}/${sketch.slug}`,
	document: sketch.document,
	element: "Parameter style deepObject",
	message: "deepObject value has nested objects",
	openapi: "3.0.3",
	pointer: sketch.pointer,
	related: sketch.related,
	scope: scopeOfSketch(sketch),
	severity: sketch.severity,
	specSection: "https://spec.openapis.org/oas/v3.0.4.html#style-values"
})

/** A diagnostic in the JSON form the report and a child process write, its documents as they are. */
const written = (diagnostic: Diagnostic): Json => diagnosticJson(diagnostic, (document) => document)

/** What the reader, the factory and the predicates answer for one sketch. */
type CodecAnswer =
	| Readonly<{ kind: "refused" }>
	| Readonly<{
			kind: "read"
			value: Json
			built: Json
			builtKeys: ReadonlyArray<string>
			refusal: boolean
			documentRefusal: boolean
	  }>

const keysOf = (value: unknown): ReadonlyArray<string> =>
	Predicate.isReadonlyObject(value) ? Record.keys(value) : []

/**
 * The reader's and factory's answer: a refusal, or the value read written back, the factory's diagnostic from the same
 * fields written, and the predicates over the value read.
 */
export const codecAnswerOf = (sketch: DiagnosticSketch): Effect.Effect<CodecAnswer> =>
	Option.match(readDiagnostic(encodedOf(sketch)), {
		onNone: () => Effect.succeed<CodecAnswer>({ kind: "refused" }),
		onSome: (read) =>
			Effect.map(makeDiagnostic(inputOf(sketch)), (built): CodecAnswer => ({
				kind: "read",
				value: written(read),
				built: written(built),
				builtKeys: keysOf(written(built)),
				refusal: isRefusal(read),
				documentRefusal: isDocumentRefusal(read)
			}))
	})

/** The order the written form lists a diagnostic's members in: by name, the keys of choices it leaves out absent. */
const declared = [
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
] as const

/**
 * The model's answer: a faulty sketch refused; a sound one read as it is, and the factory builds the same diagnostic
 * with its members in the model's order.
 */
export const expectedCodecOf = (sketch: DiagnosticSketch): CodecAnswer => {
	if (Option.isSome(sketch.fault)) {
		return { kind: "refused" }
	}
	const value = encodedOf(sketch)
	return {
		kind: "read",
		value,
		built: value,
		builtKeys: Arr.filter(declared, (key) => Arr.contains(keysOf(value), key)),
		refusal: sketch.severity === "refusal",
		documentRefusal: sketch.severity === "refusal" && sketch.scope === "document"
	}
}

export const codecFeaturesOf = (sketch: DiagnosticSketch): ReadonlyArray<CodecFeature> => {
	const stated = [
		Option.isSome(sketch.hint),
		Option.isSome(sketch.operation.operationId),
		Arr.isReadonlyArrayNonEmpty(sketch.related),
		byWire(sketch)
	]
	return Option.match(sketch.fault, {
		onSome: (fault): ReadonlyArray<CodecFeature> => [`${fault} refused`],
		onNone: (): ReadonlyArray<CodecFeature> => [
			`a ${sketch.scope} ${sketch.severity}`,
			...(Arr.every(stated, (each) => each) ? ["a diagnostic stating every choice" as const] : []),
			...(Arr.every(stated, (each) => !each) && !inOperation(sketch)
				? ["a diagnostic stating no choice" as const]
				: []),
			...(Str.includes("3")(sketch.prefix) || Str.includes("1")(sketch.prefix)
				? ["a row whose prefix holds a digit" as const]
				: [])
		]
	})
}

const scoped =
	(scope: Scope, severity: Severity): Gen<DiagnosticSketch> =>
	(s) => ({ ...s.draw(sketchGen(noFault)), scope, severity })

/** Diagnostic sketches, aimed at each fault, each scope and severity, and at every choice stated and none. */
export const diagnosticSpace: Steered<DiagnosticSketch, CodecFeature> = steeredAtList(
	sketchGen(anyFault),
	[
		...Arr.map(
			faults,
			(fault) => [`${fault} refused`, sketchGen(constant(Option.some(fault)))] as const
		),
		...Arr.flatMap(["document", "operation", "element", "field"] as const, (scope) =>
			Arr.map(
				["refusal", "notice"] as const,
				(severity) => [`a ${scope} ${severity}`, scoped(scope, severity)] as const
			)
		),
		[
			"a diagnostic stating every choice",
			(s) => ({
				...s.draw(sketchGen(noFault)),
				scope: "field",
				place: "wire",
				hint: Option.some("h"),
				operation: { method: "GET", path: "/x", operationId: Option.some("list") },
				related: [{ document: "file:///b.json", pointer: "/info" }]
			})
		],
		[
			"a diagnostic stating no choice",
			(s) => ({
				...s.draw(sketchGen(noFault)),
				scope: "document",
				hint: Option.none(),
				operation: { method: "GET", path: "/x", operationId: Option.none() },
				related: []
			})
		],
		["a row whose prefix holds a digit", (s) => ({ ...s.draw(sketchGen(noFault)), prefix: "S30" })]
	]
)

/** A diagnostic list to sort: sound sketches, the documents the set lists, and the order the list arrives in. */
type SortCase = Readonly<{
	listed: ReadonlyArray<string>
	sketches: ReadonlyArray<DiagnosticSketch>
	arrival: ReadonlyArray<number>
}>

export type OrderFeature =
	| "two pointers differing in an array index"
	| "a document outside the set"
	| "two diagnostics at one place told apart by code"
	| "a pointer and its own descendant"

const sortGen =
	(sketch: Gen<DiagnosticSketch>): Gen<SortCase> =>
	(s) => {
		const sketches = s.draw(array(sketch, { min: 0, max: 6 }))
		return {
			listed: s.draw(shuffled(["file:///a.json", "file:///b.json"], { min: 1, max: 2 })),
			sketches,
			arrival: s.draw(
				shuffled(
					Array.from({ length: sketches.length }, (_, index) => index),
					{
						min: sketches.length,
						max: sketches.length
					}
				)
			)
		}
	}

const indexToken = regex("^(?:0|[1-9][0-9]*)$", "u")

/** Design 3.7's order on pointer text, token by token: two array indices by number, other tokens by code units. */
const pointerTokens = (pointer: string): ReadonlyArray<string> =>
	Arr.drop(Str.split("/")(pointer), 1)

const tokenOrder: Order.Order<string> = Order.make((left, right) =>
	indexToken.test(left) && indexToken.test(right)
		? Order.Number(Number(left), Number(right))
		: Order.String(left, right)
)

/** A diagnostic as an order sees it: its document, pointer and code. */
type Placed = Readonly<{ document: string; pointer: string; code: string }>

/** The model's order: the document's place in the set (any other last), then pointer, then code. */
const modelOrder = (listed: ReadonlyArray<string>): Order.Order<Placed> =>
	Order.combineAll<Placed>([
		Order.mapInput(Order.Number, (d: Placed) =>
			Option.getOrElse(
				Arr.findFirstIndex(listed, (document) => document === d.document),
				() => listed.length
			)
		),
		Order.mapInput(Order.Array(tokenOrder), (d: Placed) => pointerTokens(d.pointer)),
		Order.mapInput(Order.String, (d: Placed) => d.code)
	])

const placedOf = (d: Readonly<{ document: string; pointer: string; code: string }>): Placed => ({
	document: d.document,
	pointer: d.pointer,
	code: d.code
})

/** The diagnostics a sort case holds, in arrival order. */
const arrivedOf = (c: SortCase): Effect.Effect<ReadonlyArray<Diagnostic>> =>
	Effect.forEach(
		Arr.getSomes(Arr.map(c.arrival, (index) => Arr.get(c.sketches, index))),
		(sketch) => makeDiagnostic(inputOf(sketch))
	)

/** What sortDiagnostics answers: its order once, and again over its own output. */
export const sortedOf = (
	c: SortCase
): Effect.Effect<Readonly<{ once: ReadonlyArray<Placed>; twice: ReadonlyArray<Placed> }>> =>
	Effect.map(arrivedOf(c), (arrived) => {
		const once = sortDiagnostics(c.listed, arrived)
		return {
			once: Arr.map(once, placedOf),
			twice: Arr.map(sortDiagnostics(c.listed, once), placedOf)
		}
	})

/**
 * The model's sort: the same, whatever the arrival order, and a fixed point. Diagnostics the order holds equal (two
 * documents outside the set at one pointer and code) keep the order they arrived in.
 */
export const expectedSortOf = (
	c: SortCase
): Readonly<{ once: ReadonlyArray<Placed>; twice: ReadonlyArray<Placed> }> => {
	const arrived = Arr.getSomes(Arr.map(c.arrival, (index) => Arr.get(c.sketches, index)))
	const sorted = Arr.sort(
		Arr.map(arrived, (sketch) => ({
			document: sketch.document,
			pointer: sketch.pointer,
			code: `${rowOf(sketch)}/${sketch.slug}`
		})),
		modelOrder(c.listed)
	)
	return { once: sorted, twice: sorted }
}

export const orderFeaturesOf = (c: SortCase): ReadonlyArray<OrderFeature> => {
	const pairs = Arr.flatMap(c.sketches, (left, i) =>
		Arr.map(Arr.drop(c.sketches, i + 1), (right) => [left, right] as const)
	)
	const differInIndex = Arr.some(pairs, ([left, right]) => {
		const l = pointerTokens(left.pointer)
		const r = pointerTokens(right.pointer)
		return Arr.some(l, (token, at) =>
			Option.exists(
				Arr.get(r, at),
				(other) =>
					other !== token &&
					indexToken.test(other) &&
					indexToken.test(token) &&
					other.length !== token.length
			)
		)
	})
	return [
		...(differInIndex ? ["two pointers differing in an array index" as const] : []),
		...(Arr.some(c.sketches, (sketch) => !Arr.contains(c.listed, sketch.document))
			? ["a document outside the set" as const]
			: []),
		...(Arr.some(
			pairs,
			([l, r]) => l.document === r.document && l.pointer === r.pointer && l.slug !== r.slug
		)
			? ["two diagnostics at one place told apart by code" as const]
			: []),
		...(Arr.some(
			pairs,
			([l, r]) =>
				l.document === r.document &&
				l.pointer !== r.pointer &&
				(Str.startsWith(`${l.pointer}/`)(r.pointer) || Str.startsWith(`${r.pointer}/`)(l.pointer))
		)
			? ["a pointer and its own descendant" as const]
			: [])
	]
}

const sound = sketchGen(noFault)

const at =
	(document: string, pointer: string, slug: string): Gen<DiagnosticSketch> =>
	(s) => ({ ...s.draw(sound), document, pointer, slug })

/** Lists to sort, aimed at array indices, strays, codes at one place and descendants. */
export const sortSpace: Steered<SortCase, OrderFeature> = steeredAt(sortGen(sound), {
	"two pointers differing in an array index": (s) => ({
		...s.draw(sortGen(sound)),
		sketches: [
			s.draw(at("file:///a.json", "/p/2", "a")),
			s.draw(at("file:///a.json", "/p/10", "a"))
		],
		arrival: [1, 0]
	}),
	"a document outside the set": (s) => ({
		listed: ["file:///a.json", "file:///b.json"],
		sketches: [s.draw(at("file:///z.json", "/a", "a")), s.draw(at("file:///b.json", "/z", "a"))],
		arrival: [0, 1]
	}),
	"two diagnostics at one place told apart by code": (s) => ({
		...s.draw(sortGen(sound)),
		sketches: [s.draw(at("file:///a.json", "/x", "b")), s.draw(at("file:///a.json", "/x", "a"))],
		arrival: [0, 1]
	}),
	"a pointer and its own descendant": (s) => ({
		...s.draw(sortGen(sound)),
		sketches: [
			s.draw(at("file:///a.json", "/paths/~1x/get", "a")),
			s.draw(at("file:///a.json", "/paths/~1x", "a"))
		],
		arrival: [0, 1]
	})
})
