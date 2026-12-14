/** What the properties of request.test.ts read: its spaces, models and helpers. */

import { nonEmpty } from "@bjornpagen/testing/assert"
import {
	array,
	boolean,
	codePoint,
	constant,
	element,
	type Gen,
	int,
	map,
	string,
	weighted
} from "@bjornpagen/testing/gen"
import { regex } from "arkregex"
import { Array as Arr, Option, String as Str } from "effect"
import type { PageCall } from "#adapter/page/execute.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import type { ParamText } from "#compiler/plan/common.ts"
import type { InputShape } from "#compiler/plan/runtime.ts"
import { boolType, int4Type, int8Type, scalarOfSpec } from "#test/support/oracle/gen/domain.ts"
import { isStorableText } from "#test/support/storable.ts"
import { paramText } from "#test/support/wire.ts"

/** The carriers a comparator is drawn from: each one's admission and canonical text restated below. */
type Comparator = "int4" | "int8" | "bool" | "uuid" | "text"

export const comparatorNames: Arr.NonEmptyReadonlyArray<Comparator> = [
	"int4",
	"int8",
	"bool",
	"uuid",
	"text"
]

export const comparatorTypes: { readonly [C in Comparator]: ScalarType } = {
	int4: int4Type,
	int8: int8Type,
	bool: boolType,
	uuid: scalarOfSpec({ carrier: "uuid" }),
	text: scalarOfSpec({ carrier: "text" })
}

const uuidSyntax = regex(
	"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"
)

/**
 * Each comparator's codec, restated: the canonical text of a value it admits, none for a value it refuses. An int4 is
 * an integer number of 32 bits, -0 its one zero; an int8 a bigint of 64 bits; a bool a boolean; a uuid 32 hex digits
 * hyphenated 8-4-4-4-12, either case, written lowercase; a text a well-formed string with no NUL.
 */
const admittedText: { readonly [C in Comparator]: (value: unknown) => Option.Option<string> } = {
	int4: (value) =>
		typeof value === "number" &&
		Number.isInteger(value) &&
		value >= -(2 ** 31) &&
		value <= 2 ** 31 - 1
			? Option.some(String(value === 0 ? 0 : value))
			: Option.none(),
	int8: (value) =>
		typeof value === "bigint" && value >= -(2n ** 63n) && value <= 2n ** 63n - 1n
			? Option.some(String(value))
			: Option.none(),
	bool: (value) =>
		typeof value === "boolean" ? Option.some(value ? "true" : "false") : Option.none(),
	uuid: (value) =>
		typeof value === "string" && uuidSyntax.test(value)
			? Option.some(Str.toLowerCase(value))
			: Option.none(),
	text: (value) =>
		typeof value === "string" && isStorableText(value) ? Option.some(value) : Option.none()
}

/** The values the codecs branch on: every comparator's edges, its neighbours past them, and other carriers' values. */
const valueDictionary: Arr.NonEmptyReadonlyArray<unknown> = [
	0,
	-0,
	1,
	-1,
	1.5,
	2 ** 31 - 1,
	2 ** 31,
	-(2 ** 31),
	-(2 ** 31) - 1,
	Number.MAX_SAFE_INTEGER,
	Number.NaN,
	Number.POSITIVE_INFINITY,
	0n,
	-1n,
	2n ** 63n - 1n,
	2n ** 63n,
	-(2n ** 63n),
	-(2n ** 63n) - 1n,
	true,
	false,
	"",
	"0",
	"true",
	"\u{1D518}nicode",
	"a\u0000b",
	"\uD800",
	"00000000-0000-4000-8000-00000000000a",
	"00000000-0000-4000-8000-00000000000A",
	"00000000-0000-4000-8000-00000000000g",
	"00000000000040008000-0000-00000000000a",
	"00000000-0000-4000-8000-00000000000",
	null,
	undefined,
	{},
	[]
]

const hexDigit = element([
	"0",
	"1",
	"2",
	"3",
	"4",
	"5",
	"6",
	"7",
	"8",
	"9",
	"a",
	"b",
	"c",
	"d",
	"e",
	"f",
	"A",
	"B",
	"C",
	"D",
	"E",
	"F"
])

/** A uuid's text in either case: 32 hex digits hyphenated 8-4-4-4-12. */
const uuidGen: Gen<string> = (source) =>
	Arr.join(
		Arr.map([8, 4, 4, 4, 12], (n) => source.draw(string(hexDigit, { min: n, max: n }))),
		"-"
	)

/** Each comparator's own values: what a key of a row of its column holds. */
const liveValue: { readonly [C in Comparator]: Gen<unknown> } = {
	int4: int(-(2 ** 31), 2 ** 31 - 1),
	int8: map(int(-Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER), BigInt),
	bool: boolean,
	uuid: uuidGen,
	text: string(codePoint(0, 0x10_ffff), { min: 0, max: 4 })
}

/** A key value at a comparator: mostly its own, else one of the dictionary's. */
const keyValueGen = (comparator: Comparator): Gen<unknown> =>
	weighted([
		[4, liveValue[comparator]],
		[1, element(valueDictionary)]
	])

/** A member's presence: absent, own, or inherited from the prototype. */
type Presence = "absent" | "own" | "inherited"

const presenceGen: Gen<Presence> = weighted<Presence>([
	[1, constant("absent")],
	[4, constant("own")],
	[1, constant("inherited")]
])

/** A member besides the record's own: none, a string key or a symbol key. */
type Extra = "none" | "a string key" | "a symbol key"

const extraGen: Gen<Extra> = weighted<Extra>([
	[4, constant("none")],
	[1, constant("a string key")],
	[1, constant("a symbol key")]
])

const sizeGen: Gen<unknown> = weighted([
	[4, int(1, 7)],
	[1, int(1, Number.MAX_SAFE_INTEGER)],
	[
		2,
		element<unknown>([
			Number.MAX_SAFE_INTEGER,
			0,
			-0,
			-1,
			1.5,
			Number.NaN,
			Number.POSITIVE_INFINITY,
			Number.MAX_SAFE_INTEGER + 1,
			1n,
			"3",
			null,
			undefined
		])
	]
])

/** Values that are no record: what a window or an anchor drawn as no object is. */
const notRecordGen: Gen<unknown> = element<unknown>([null, undefined, 3, "start", ["start"]])

const kindGen: Gen<unknown> = weighted([
	[5, element<unknown>(["start", "after", "end", "before", "at"])],
	[1, element<unknown>(["first", "last", "Start", "position", 0, null])]
])

/** A position: mostly a small one, sometimes any safe integer of at least 0, else one of its edges or another value. */
const positionGen: Gen<unknown> = weighted([
	[4, int(0, 7)],
	[1, int(0, Number.MAX_SAFE_INTEGER)],
	[
		2,
		element<unknown>([
			0,
			-0,
			Number.MAX_SAFE_INTEGER,
			-1,
			1.5,
			Number.NaN,
			Number.POSITIVE_INFINITY,
			Number.MAX_SAFE_INTEGER + 1,
			0n,
			"3",
			null,
			undefined
		])
	]
])

/** A position's presence: drawn as any member's beside the kind at, mostly absent beside any other. */
const positionPresenceGen = (kind: unknown): Gen<Presence> =>
	kind === "at"
		? presenceGen
		: weighted<Presence>([
				[6, constant("absent")],
				[1, constant("own")],
				[1, constant("inherited")]
			])

/** An anchor's key: a list one shorter than, as long as or one longer than the comparators, or no list. */
type KeyShape =
	| { readonly kind: "a list"; readonly delta: -1 | 0 | 1; readonly values: ReadonlyArray<unknown> }
	| { readonly kind: "no list"; readonly value: unknown }

interface AnchorCase {
	readonly shape: "an object" | "no object"
	readonly notObject: unknown
	readonly kind: { readonly presence: Presence; readonly value: unknown }
	readonly key: { readonly presence: Presence; readonly value: KeyShape }
	readonly position: { readonly presence: Presence; readonly value: unknown }
	readonly extra: Extra
}

interface WindowCase {
	readonly comparators: Arr.NonEmptyReadonlyArray<Comparator>
	readonly shape: "an object" | "no object"
	readonly notObject: unknown
	readonly size: { readonly presence: Presence; readonly value: unknown }
	readonly anchor: { readonly presence: Presence; readonly value: AnchorCase }
	readonly extra: Extra
}

const keyShapeGen =
	(comparators: ReadonlyArray<Comparator>): Gen<KeyShape> =>
	(source) =>
		source.draw(
			weighted<KeyShape>([
				[
					6,
					(inner) => ({
						kind: "a list",
						delta: inner.draw(
							weighted<-1 | 0 | 1>([
								[1, constant(-1)],
								[6, constant(0)],
								[1, constant(1)]
							])
						),
						values: [
							...Arr.map(comparators, (c) => inner.draw(keyValueGen(c))),
							inner.draw(element(valueDictionary))
						]
					})
				],
				[1, (inner) => ({ kind: "no list", value: inner.draw(element(valueDictionary)) })]
			])
		)

const anchorCaseGen =
	(comparators: ReadonlyArray<Comparator>): Gen<AnchorCase> =>
	(source) => {
		const shape = source.draw(
			weighted<AnchorCase["shape"]>([
				[6, constant("an object")],
				[1, constant("no object")]
			])
		)
		const notObject = source.draw(notRecordGen)
		const kind = { presence: source.draw(presenceGen), value: source.draw(kindGen) }
		return {
			shape,
			notObject,
			kind,
			key: { presence: source.draw(presenceGen), value: source.draw(keyShapeGen(comparators)) },
			position: {
				presence: source.draw(positionPresenceGen(kind.value)),
				value: source.draw(positionGen)
			},
			extra: source.draw(extraGen)
		}
	}

export const windowCaseGen: Gen<WindowCase> = (source) => {
	const comparators: Arr.NonEmptyReadonlyArray<Comparator> = [
		source.draw(element(comparatorNames)),
		...source.draw(array(element(comparatorNames), { min: 0, max: 2 }))
	]
	return {
		comparators,
		shape: source.draw(
			weighted<WindowCase["shape"]>([
				[6, constant("an object")],
				[1, constant("no object")]
			])
		),
		notObject: source.draw(notRecordGen),
		size: { presence: source.draw(presenceGen), value: source.draw(sizeGen) },
		anchor: { presence: source.draw(presenceGen), value: source.draw(anchorCaseGen(comparators)) },
		extra: source.draw(extraGen)
	}
}

/** An anchor's kind the rule admits. */
type Kind = "start" | "after" | "end" | "before" | "at"

/** One to three comparators, the first drawn by `lead`. */
const comparatorsLed =
	(lead: Gen<Comparator>): Gen<Arr.NonEmptyReadonlyArray<Comparator>> =>
	(source) => [
		source.draw(lead),
		...source.draw(array(element(comparatorNames), { min: 0, max: 2 }))
	]

/**
 * A window the rule reads down to its key or its position: exactly its own anchor and size, a size of 1 to 7, and an
 * anchor of exactly its own `kind` and, for after and before, its own key, a list as long as the comparators whose value
 * at each is drawn by `valueOf`, and, for at, its own position, drawn by `position`. Every refusal before the key's
 * values or the position is out of its reach, so its admission, or the refusal of its first key value or of its
 * position, is the situation it is drawn for.
 */
const keyedWindow =
	(
		kind: Kind,
		comparators: Gen<Arr.NonEmptyReadonlyArray<Comparator>>,
		valueOf: (comparator: Comparator) => Gen<unknown>,
		position: Gen<unknown>
	): Gen<WindowCase> =>
	(source) => {
		const drawn = source.draw(comparators)
		return {
			comparators: drawn,
			shape: "an object",
			notObject: null,
			size: { presence: "own", value: source.draw(int(1, 7)) },
			anchor: {
				presence: "own",
				value: {
					shape: "an object",
					notObject: null,
					kind: { presence: "own", value: kind },
					key: {
						presence: kind === "after" || kind === "before" ? "own" : "absent",
						value: {
							kind: "a list",
							delta: 0,
							values: [...Arr.map(drawn, (comparator) => source.draw(valueOf(comparator))), null]
						}
					},
					position: { presence: kind === "at" ? "own" : "absent", value: source.draw(position) },
					extra: "none"
				}
			},
			extra: "none"
		}
	}

/** A value of the dictionary's that a comparator's codec refuses. */
const refusedBy = (comparator: Comparator): Gen<unknown> =>
	element(
		nonEmpty(
			Arr.filter(valueDictionary, (value) => Option.isNone(admittedText[comparator](value))),
			"a value the comparator refuses"
		)
	)

/** A comparator's own value. */
const live = (comparator: Comparator): Gen<unknown> => liveValue[comparator]

/**
 * The windows that reach each admitted kind and each comparator's key value admitted or refused, which a window drawn
 * whole reaches only past a run of refusals: what the window property is aimed with.
 */
export const windowAims: ReadonlyArray<readonly [WindowFeature, Gen<WindowCase>]> = [
	...Arr.map(
		["start", "after", "end", "before", "at"] as const,
		(kind) =>
			[kind, keyedWindow(kind, comparatorsLed(element(comparatorNames)), live, int(0, 7))] as const
	),
	[
		"the first position",
		keyedWindow("at", comparatorsLed(element(comparatorNames)), live, constant(0))
	],
	[
		"a refused position",
		keyedWindow(
			"at",
			comparatorsLed(element(comparatorNames)),
			live,
			element<unknown>([-1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1, 0n, "3", null])
		)
	],
	...Arr.flatMap(comparatorNames, (comparator) => [
		[
			`an admitted ${comparator} value`,
			keyedWindow("after", comparatorsLed(constant(comparator)), live, int(0, 7))
		] as const,
		[
			`a refused ${comparator} value`,
			keyedWindow("before", constant([comparator]), refusedBy, int(0, 7))
		] as const
	])
]

/** The values of a key list: its comparators' count, shifted by its delta. */
const keyValues = (
	shape: Extract<KeyShape, { readonly kind: "a list" }>,
	comparators: ReadonlyArray<Comparator>
): ReadonlyArray<unknown> => shape.values.slice(0, comparators.length + shape.delta)

/**
 * A record of `members`, each own or inherited by its presence, an absent one left out, with the extra member drawn:
 * own members on the record, inherited ones on its prototype.
 */
const recordOf = (
	members: ReadonlyArray<readonly [string, Presence, unknown]>,
	extra: Extra
): unknown => {
	const proto: Record<string, unknown> = {}
	const own: Record<string | symbol, unknown> = {}
	for (const [name, presence, value] of members) {
		if (presence === "own") {
			own[name] = value
		}
		if (presence === "inherited") {
			proto[name] = value
		}
	}
	if (extra === "a string key") {
		own["total"] = true
	}
	if (extra === "a symbol key") {
		own[Symbol("x")] = 1
	}
	return Object.assign(Object.create(proto), own)
}

const keyOf = (c: WindowCase): unknown => {
	const key = c.anchor.value.key.value
	return key.kind === "a list" ? keyValues(key, c.comparators) : key.value
}

const anchorOf = (c: WindowCase): unknown => {
	const a = c.anchor.value
	return a.shape === "no object"
		? a.notObject
		: recordOf(
				[
					["kind", a.kind.presence, a.kind.value],
					["key", a.key.presence, keyOf(c)],
					["position", a.position.presence, a.position.value]
				],
				a.extra
			)
}

/** The window a case builds. */
export const windowOf = (c: WindowCase): unknown =>
	c.shape === "no object"
		? c.notObject
		: recordOf(
				[
					["anchor", c.anchor.presence, anchorOf(c)],
					["size", c.size.presence, c.size.value]
				],
				c.extra
			)

export type WindowFeature =
	| "start"
	| "after"
	| "end"
	| "before"
	| "at"
	| InputShape
	| "the first position"
	| "a refused position"
	| "an inherited member"
	| "a key of another length"
	| `an admitted ${Comparator} value`
	| `a refused ${Comparator} value`

/** What the rule answers: the call, or the refusal with its fault, with what the case reached on the way. */
type Expected =
	| {
			readonly kind: "admitted"
			readonly call: PageCall
			readonly reached: ReadonlyArray<WindowFeature>
	  }
	| {
			readonly kind: "refused"
			readonly fault: InputShape
			readonly reached: ReadonlyArray<WindowFeature>
	  }

const refusedFor = (fault: InputShape, reached: ReadonlyArray<WindowFeature>): Expected => ({
	kind: "refused",
	fault,
	reached: [fault, ...reached]
})

/** Whether the members of a drawn record are exactly `names`, each own, with no extra. */
const exactly = (
	extra: Extra,
	members: ReadonlyArray<readonly [string, Presence]>,
	names: ReadonlyArray<string>
): boolean =>
	extra === "none" &&
	Arr.every(members, ([name, presence]) => (presence === "own") === names.includes(name))

const templates = {
	start: "first",
	after: "after",
	end: "last",
	before: "before",
	at: "at"
} as const

const isKind = (value: unknown): value is keyof typeof templates =>
	value === "start" || value === "after" || value === "end" || value === "before" || value === "at"

/** The members an anchor of each kind holds beside nothing else: its kind, and a key or a position. */
const carried = {
	start: ["kind"],
	after: ["kind", "key"],
	end: ["kind"],
	before: ["kind", "key"],
	at: ["kind", "position"]
} as const satisfies { readonly [K in Kind]: ReadonlyArray<string> }

/**
 * The rule, restated (see the header): the window's own members, then its size, then its anchor's kind, own members and
 * key, each key value by its comparator's codec in order.
 */
export const expectedOf = (c: WindowCase): Expected => {
	if (
		c.shape === "no object" ||
		!exactly(
			c.extra,
			[
				["anchor", c.anchor.presence],
				["size", c.size.presence]
			],
			["anchor", "size"]
		)
	) {
		return refusedFor("window", [])
	}
	const size = c.size.value
	if (typeof size !== "number" || !Number.isSafeInteger(size) || size < 1) {
		return refusedFor("size", [])
	}
	const a = c.anchor.value
	if (a.shape === "no object" || a.kind.presence !== "own" || !isKind(a.kind.value)) {
		return refusedFor("anchor", [])
	}
	const kind = a.kind.value
	const members: ReadonlyArray<readonly [string, Presence]> = [
		["kind", a.kind.presence],
		["key", a.key.presence],
		["position", a.position.presence]
	]
	if (!exactly(a.extra, members, carried[kind])) {
		return refusedFor("anchor", [])
	}
	if (kind === "start" || kind === "end") {
		return { kind: "admitted", call: { variant: templates[kind], size }, reached: [kind] }
	}
	if (kind === "at") {
		const position = a.position.value
		return typeof position === "number" && Number.isSafeInteger(position) && position >= 0
			? {
					kind: "admitted",
					call: { variant: "at", size, position },
					reached: position === 0 ? [kind, "the first position"] : [kind]
				}
			: refusedFor("anchor", ["a refused position"])
	}
	const key = a.key.value
	if (key.kind === "no list") {
		return refusedFor("anchor", [])
	}
	if (key.delta !== 0) {
		return refusedFor("anchor", ["a key of another length"])
	}
	const boundary: Array<ParamText> = []
	const admitted: Array<WindowFeature> = []
	for (const [at, comparator] of c.comparators.entries()) {
		const text = admittedText[comparator](key.values[at])
		if (Option.isNone(text)) {
			return refusedFor("anchor", [`a refused ${comparator} value`])
		}
		boundary.push(paramText(text.value))
		admitted.push(`an admitted ${comparator} value`)
	}
	return {
		kind: "admitted",
		call: { variant: templates[kind], size, boundary },
		reached: [kind, ...admitted]
	}
}

export const presences = (c: WindowCase): ReadonlyArray<Presence> => [
	c.size.presence,
	c.anchor.presence,
	c.anchor.value.kind.presence,
	c.anchor.value.key.presence,
	c.anchor.value.position.presence
]
