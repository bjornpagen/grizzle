/**
 * What the properties of json.test.ts read: JSON texts drawn beside the values RFC 8259 spells them as and the calls
 * a reviver receives (ECMAScript's JSON.parse with source text access), texts spoiled where the grammar refuses them,
 * and texts of every length up to 2^17 in each shape a scan meets, whose values are known by their length.
 */

import {
	type Aimed,
	aimed,
	array,
	constant,
	element,
	finite,
	type FiniteSpace,
	type Gen,
	int,
	map,
	oneOf,
	recursive,
	weighted
} from "@bjornpagen/testing/gen"
import { Array as Arr, Option, Predicate, Record as Rec, Result, String as Str } from "effect"
import {
	type InvalidJsonText,
	isJsonText,
	type JsonReviver,
	parseJson,
	parseRevivedJson
} from "#runtime-src/runtime/json.ts"

/** A JSON value as drawn: each scalar's text as written beside its value, each member's key as written beside the key. */
type Tree =
	| Readonly<{ _tag: "Scalar"; source: string; value: null | boolean | number | string }>
	| Readonly<{ _tag: "Items"; items: ReadonlyArray<Tree> }>
	| Readonly<{ _tag: "Members"; members: ReadonlyArray<readonly [Key, Tree]> }>

/** A member's key as written, its escapes among it, and the key it spells. */
type Key = Readonly<{ source: string; key: string }>

/**
 * Numbers as written beside the values ECMAScript reads them as: zero and negative zero, a fraction and exponents of
 * both cases and signs, an integer past 2^53, which rounds to it, and values past double's range either way.
 */
const NUMBERS: Arr.NonEmptyReadonlyArray<readonly [string, number]> = [
	["0", 0],
	["-0", -0],
	["7", 7],
	["-12", -12],
	["1.50", 1.5],
	["2e10", 2e10],
	["-1.5E+3", -1500],
	["1e-7", 1e-7],
	["123.456e-2", 1.23456],
	["9007199254740993", 2 ** 53],
	["1e400", Number.POSITIVE_INFINITY],
	["-1e400", Number.NEGATIVE_INFINITY],
	["4.9e-325", 0]
]

/**
 * A string's pieces as written beside what they read as: plain characters, a wide and an astral one, a raw U+2028 and
 * U+007F, every two-character escape, and `\u` escapes of either case, a pair's and each lone surrogate's among them.
 */
const STRING_PARTS: Arr.NonEmptyReadonlyArray<readonly [string, string]> = [
	["a", "a"],
	[" ", " "],
	["é", "é"],
	["😀", "😀"],
	[" ", " "],
	["\u007f", "\u007f"],
	['\\"', '"'],
	["\\\\", "\\"],
	["\\/", "/"],
	["\\b", "\b"],
	["\\f", "\f"],
	["\\n", "\n"],
	["\\r", "\r"],
	["\\t", "\t"],
	["\\u0041", "A"],
	["\\u00E9", "é"],
	["\\ud83d\\ude00", "😀"],
	["\\ud800", "\ud800"],
	["\\uDC00", "\udc00"]
]

/** Member keys as written: a duplicate spelled twice ways, `__proto__`, integer-like keys, which order first, the empty key. */
const KEYS: Arr.NonEmptyReadonlyArray<Key> = [
	{ source: '"a"', key: "a" },
	{ source: '"b"', key: "b" },
	{ source: '"\\u0061"', key: "a" },
	{ source: '"__proto__"', key: "__proto__" },
	{ source: '"1"', key: "1" },
	{ source: '"0"', key: "0" },
	{ source: '""', key: "" },
	{ source: '"constructor"', key: "constructor" }
]

/** The whitespace between two tokens: none, and runs of JSON's four characters. */
const GAPS: Arr.NonEmptyReadonlyArray<string> = ["", " ", "\n", "\t", "\r\n", "  \n\t "]

/** A string of drawn pieces: its literal as written and the string it reads as. */
const stringScalar: Gen<Tree> = map(array(element(STRING_PARTS), { min: 0, max: 5 }), (parts) => ({
	_tag: "Scalar",
	source: `"${Arr.join(
		Arr.map(parts, ([written]) => written),
		""
	)}"`,
	value: Arr.join(
		Arr.map(parts, ([, read]) => read),
		""
	)
}))

/** A scalar: a number, a string or a literal. */
const scalar: Gen<Tree> = oneOf<Tree>([
	map(element(NUMBERS), ([source, value]) => ({ _tag: "Scalar", source, value })),
	stringScalar,
	map(
		element([
			["true", true],
			["false", false],
			["null", null]
		] as const),
		([source, value]) => ({ _tag: "Scalar", source, value })
	)
])

/** A value up to three containers deep: arrays and objects of up to four items or members. */
const tree: Gen<Tree> = recursive(
	scalar,
	(inner) =>
		oneOf<Tree>([
			map(array(inner, { min: 0, max: 4 }), (items) => ({ _tag: "Items", items })),
			(source) => ({
				_tag: "Members",
				members: array((s) => [element(KEYS)(s), inner(s)] as const, { min: 0, max: 4 })(source)
			})
		]),
	3
)

/** A tree's text, `gap()` between every two tokens. */
const writtenWith = (node: Tree, gap: () => string): string => {
	switch (node._tag) {
		case "Scalar":
			return node.source
		case "Items":
			return `[${gap()}${Arr.join(
				Arr.map(node.items, (item) => `${writtenWith(item, gap)}${gap()}`),
				`,${gap()}`
			)}]`
		case "Members":
			return `{${gap()}${Arr.join(
				Arr.map(
					node.members,
					([key, member]) => `${key.source}${gap()}:${gap()}${writtenWith(member, gap)}${gap()}`
				),
				`,${gap()}`
			)}}`
	}
}

/** A tree's text, a drawn gap between every two tokens and around the whole. */
const rendered =
	(value: Tree): Gen<string> =>
	(source) => {
		const gap = () => element(GAPS)(source)
		return `${gap()}${writtenWith(value, gap)}${gap()}`
	}

/** A tree's compact text, no whitespace between its tokens. */
const compactOf = (value: Tree): string => writtenWith(value, () => "")

/**
 * The ways a text is spoiled where RFC 8259 refuses it, each around any JSON text: a container left open, a value or
 * a character after the whole, a trailing comma, a raw control in a string, an escape JSON has not, a leading zero, a malformed
 * number, a misspelt literal, a member with no colon, a key that is no string, a byte order mark or whitespace JSON
 * has not before it, an unclosed string, single quotes, and no value at all.
 */
const SPOILS = [
	"a container left open",
	"text after the value",
	"a trailing comma",
	"a raw control in a string",
	"an escape JSON has not",
	"a leading zero",
	"a malformed number",
	"a misspelt literal",
	"a member with no colon",
	"a key that is no string",
	"a byte order mark",
	"whitespace JSON has not",
	"an unclosed string",
	"single quotes",
	"no value"
] as const

type Spoil = (typeof SPOILS)[number]

/** A text spoiled by `spoil` around the valid text `text`. */
const spoiledBy = (spoil: Spoil, text: string): Gen<string> => {
	switch (spoil) {
		case "a container left open":
			return map(element(["[", '{"a":', "[1,"]), (open) => `${open}${text}`)
		case "text after the value":
			return map(element(["x", "]", "}", ",", "0", '"a"', "[]"]), (after) => `${text} ${after}`)
		case "a trailing comma":
			return map(element(["[", '{"a":']), (open) => `${open}${text},${open === "[" ? "]" : "}"}`)
		case "a raw control in a string":
			return map(int(0, 0x1f), (unit) => `[${text},"a${String.fromCharCode(unit)}b"]`)
		case "an escape JSON has not":
			return map(
				element(["x", "U0041", "u00G1", "u12", "'", "0", "v", "\n", ""]),
				(escape) => `[${text},"\\${escape}"]`
			)
		case "a leading zero":
			return map(element(["01", "-01", "00", "007.5"]), (written) => `[${text},${written}]`)
		case "a malformed number":
			return map(
				element([
					"-",
					"1.",
					"1.e5",
					".5",
					"+1",
					"1e",
					"1e+",
					"0x1",
					"Infinity",
					"NaN",
					"1_0",
					"--1"
				]),
				(written) => `[${text},${written}]`
			)
		case "a misspelt literal":
			return map(
				element(["tru", "True", "nul", "fals", "undefined", "nulll", "NULL"]),
				(written) => `[${text},${written}]`
			)
		case "a member with no colon":
			return constant(`{"a" ${text}}`)
		case "a key that is no string":
			return map(element(["1", "a", "'a'", "null", "true", "[]"]), (key) => `{${key}:${text}}`)
		case "a byte order mark":
			return constant(`﻿${text}`)
		case "whitespace JSON has not":
			return map(element([" ", "\u000b", "\u000c", " ", "　"]), (space) => `${space}${text}`)
		case "an unclosed string":
			return constant(`[${text},"abc]`)
		case "single quotes":
			return constant(`['a',${text}]`)
		case "no value":
			return element(["", " ", "\n\t"])
	}
}

/** A case: a drawn value and its text, and, where it is spoiled, how and the text spoiled. */
type JsonCase = Readonly<{
	tree: Tree
	text: string
	spoiled: Option.Option<Readonly<{ spoil: Spoil; text: string }>>
}>

/** A case of `value` rendered, spoiled where `spoil` is drawn. */
const caseOf =
	(value: Gen<Tree>, spoil: Gen<Option.Option<Spoil>>): Gen<JsonCase> =>
	(source) => {
		const drawn = value(source)
		const text = rendered(drawn)(source)
		const how = spoil(source)
		return {
			tree: drawn,
			text,
			spoiled: Option.map(how, (kind) => ({ spoil: kind, text: spoiledBy(kind, text)(source) }))
		}
	}

/** A case as drawn: a value of any shape, spoiled one case in four. */
const drawnCase: Gen<JsonCase> = caseOf(
	tree,
	weighted<Option.Option<Spoil>>([
		[3, constant(Option.none())],
		[1, map(element(SPOILS), Option.some)]
	])
)

/** The value a tree spells: each object's members defined in order, a duplicated key's last value at its first place. */
export const valueOf = (value: Tree): unknown => {
	switch (value._tag) {
		case "Scalar":
			return value.value
		case "Items":
			return Arr.map(value.items, valueOf)
		case "Members":
			return Rec.fromEntries(
				Arr.map(value.members, ([key, member]) => [key.key, valueOf(member)] as const)
			)
	}
}

/** The value a tree spells with every member named `name` deleted, as a reviver answering undefined for it leaves it. */
export const valueWithout = (value: Tree, name: string): unknown => {
	switch (value._tag) {
		case "Scalar":
			return value.value
		case "Items":
			return Arr.map(value.items, (item) => valueWithout(item, name))
		case "Members":
			return Rec.fromEntries(
				Arr.filterMap(value.members, ([key, member]) =>
					key.key === name
						? Result.failVoid
						: Result.succeed([key.key, valueWithout(member, name)] as const)
				)
			)
	}
}

/** A value as held: each array's items and each object's members in their order, and whether its prototype is Object's. */
type Held =
	| Readonly<{ kind: "primitive"; value: unknown }>
	| Readonly<{ kind: "array"; items: ReadonlyArray<Held> }>
	| Readonly<{ kind: "object"; plain: boolean; members: ReadonlyArray<readonly [string, Held]> }>

/** A value as held (Held), so two are equal where their members' order and their prototypes are too. */
export const held = (value: unknown): Held =>
	Arr.isArray(value)
		? { kind: "array", items: Arr.map(value, held) }
		: Predicate.isObject(value)
			? {
					kind: "object",
					plain: Reflect.getPrototypeOf(value) === Reflect.getPrototypeOf({}),
					members: Arr.map(Rec.keys(value), (key) => [key, held(Reflect.get(value, key))] as const)
				}
			: { kind: "primitive", value }

/** One call of a reviver: the key, the value as it reads (a container by its kind), and the source text it was given. */
type Visit = Readonly<{ key: string; value: unknown; source: Option.Option<string> }>

/** The value a reviver's call is told of, a container by its kind. */
const told = (value: unknown): unknown =>
	Arr.isArray(value) ? "an array" : Predicate.isObject(value) ? "an object" : value

/**
 * The calls a reviver that answers each value as it is receives, innermost first: each array's items by index, each
 * object's members in the order its keys are held (integer-like first), a duplicated key's last value alone, then the
 * container itself, and each primitive with its text as written.
 */
export const visitsOf = (value: Tree, key: string): ReadonlyArray<Visit> => {
	switch (value._tag) {
		case "Scalar":
			return [{ key, value: value.value, source: Option.some(value.source) }]
		case "Items":
			return [
				...Arr.flatMap(value.items, (item, at) => visitsOf(item, `${at}`)),
				{ key, value: "an array", source: Option.none() }
			]
		case "Members": {
			const last = Rec.fromEntries(
				Arr.map(value.members, ([member, node]) => [member.key, node] as const)
			)
			return [
				...Arr.flatMap(Rec.keys(last), (member) =>
					Option.match(Rec.get(last, member), {
						onNone: () => [],
						onSome: (node) => visitsOf(node, member)
					})
				),
				{ key, value: "an object", source: Option.none() }
			]
		}
	}
}

/** What the parse reads of a text: its value as held, or its refusal. */
export const parsedOf = (text: string): Result.Result<Held, InvalidJsonText> =>
	Result.map(parseJson(text), held)

/** Whether the text is one JSON text, as the door judges it. */
export const judgedOf = (text: string): boolean => isJsonText(text)

/** The value of a text a reviver rebuilt, as held, and the calls it received, or the refusal. */
export const revivedOf = (
	text: string,
	reviver: (key: string, value: unknown) => unknown
): Result.Result<readonly [Held, ReadonlyArray<Visit>], InvalidJsonText> => {
	const visits: Array<Visit> = []
	const logged: JsonReviver = (key, value, context) => {
		visits.push({
			key,
			value: told(value),
			source: context._tag === "Sourced" ? Option.some(context.source) : Option.none<string>()
		})
		return reviver(key, value)
	}
	return Result.map(parseRevivedJson(text, logged), (value) => [held(value), visits] as const)
}

/** The features a case reaches. */
export type JsonFeature =
	| "an object"
	| "an array"
	| "a container in a container"
	| "an empty container"
	| "a duplicated key"
	| "a member named __proto__"
	| "an integer-like key"
	| "an escape"
	| "an escaped solidus"
	| "a lone surrogate escape"
	| "a number past double's range"
	| "negative zero"
	| "whitespace between tokens"
	| Spoil

/** Every node of a tree, itself first. */
const nodesOf = (value: Tree): ReadonlyArray<Tree> => {
	switch (value._tag) {
		case "Scalar":
			return [value]
		case "Items":
			return [value, ...Arr.flatMap(value.items, nodesOf)]
		case "Members":
			return [value, ...Arr.flatMap(value.members, ([, member]) => nodesOf(member))]
	}
}

/** The keys of every object of a value read, at any depth: a member a later duplicate replaced holds none. */
const keysRead = (value: unknown): ReadonlyArray<string> =>
	Arr.isArray(value)
		? Arr.flatMap(value, keysRead)
		: Predicate.isObject(value)
			? Arr.flatMap(Rec.keys(value), (key) => [key, ...keysRead(Reflect.get(value, key))])
			: []

/**
 * The features a case reaches: a spoiled case its spoil alone, since its text is only refused, so each feature of a
 * value is witnessed by a text that reads.
 */
export const jsonFeaturesOf = (c: JsonCase): ReadonlyArray<JsonFeature> => {
	const nodes = nodesOf(c.tree)
	const containers = Arr.filter(nodes, (node) => node._tag !== "Scalar")
	const members = Arr.flatMap(nodes, (node) => (node._tag === "Members" ? [node.members] : []))
	const keys = Arr.flatMap(members, (held) => Arr.map(held, ([key]) => key.key))
	const sources = Arr.flatMap(nodes, (node) => (node._tag === "Scalar" ? [node.source] : []))
	const facts: ReadonlyArray<readonly [boolean, JsonFeature]> = [
		[Arr.some(nodes, (node) => node._tag === "Members"), "an object"],
		[Arr.some(nodes, (node) => node._tag === "Items"), "an array"],
		[containers.length > 1, "a container in a container"],
		[
			Arr.some(nodes, (node) =>
				node._tag === "Items"
					? node.items.length === 0
					: node._tag === "Members" && node.members.length === 0
			),
			"an empty container"
		],
		[
			Arr.some(
				members,
				(held) => Arr.dedupe(Arr.map(held, ([key]) => key.key)).length < held.length
			),
			"a duplicated key"
		],
		[Arr.contains(keysRead(valueOf(c.tree)), "__proto__"), "a member named __proto__"],
		[Arr.some(keys, (key) => key === "0" || key === "1"), "an integer-like key"],
		[Arr.some(sources, (source) => Str.includes("\\")(source)), "an escape"],
		[Arr.some(sources, (source) => Str.includes("\\/")(source)), "an escaped solidus"],
		[
			Arr.some(
				sources,
				(source) => Str.includes("\\ud800")(source) || Str.includes("\\uDC00")(source)
			),
			"a lone surrogate escape"
		],
		[Arr.some(sources, (source) => Str.includes("e400")(source)), "a number past double's range"],
		[Arr.contains(sources, "-0"), "negative zero"],
		[c.text !== compactOf(c.tree), "whitespace between tokens"]
	]
	return Option.match(c.spoiled, {
		onNone: () =>
			Arr.map(
				Arr.filter(facts, ([holds]) => holds),
				([, feature]) => feature
			),
		onSome: ({ spoil }) => [spoil]
	})
}

/** A scalar of `source` and `value`. */
const scalarOf = (source: string, value: null | boolean | number | string): Tree => ({
	_tag: "Scalar",
	source,
	value
})

/** A valid case of `value`, drawn as a whole case is. */
const validOf = (value: Gen<Tree>): Gen<JsonCase> => caseOf(value, constant(Option.none()))

/** Each situation's aim: a value built to reach it, rendered as drawn, and each spoil around a drawn value. */
export const jsonSpace: Aimed<JsonCase, JsonFeature> = aimed(drawnCase, {
	"an object": validOf(
		constant({ _tag: "Members", members: [[{ source: '"a"', key: "a" }, scalarOf("1", 1)]] })
	),
	"an array": validOf(
		map(array(scalar, { min: 1, max: 3 }), (items) => ({ _tag: "Items", items }))
	),
	"a container in a container": validOf(
		constant({
			_tag: "Items",
			items: [
				{
					_tag: "Members",
					members: [
						[
							{ source: '"b"', key: "b" },
							{ _tag: "Items", items: [] }
						]
					]
				}
			]
		})
	),
	"an empty container": validOf(
		element<Tree>([
			{ _tag: "Items", items: [] },
			{ _tag: "Members", members: [] }
		])
	),
	"a duplicated key": validOf(
		constant({
			_tag: "Members",
			members: [
				[{ source: '"a"', key: "a" }, scalarOf("1", 1)],
				[{ source: '"b"', key: "b" }, scalarOf("2", 2)],
				[{ source: '"\\u0061"', key: "a" }, scalarOf('"x"', "x")]
			]
		})
	),
	"a member named __proto__": validOf(
		constant({
			_tag: "Members",
			members: [
				[
					{ source: '"__proto__"', key: "__proto__" },
					{ _tag: "Members", members: [] }
				]
			]
		})
	),
	"an integer-like key": validOf(
		constant({
			_tag: "Members",
			members: [
				[{ source: '"b"', key: "b" }, scalarOf("true", true)],
				[{ source: '"1"', key: "1" }, scalarOf("null", null)],
				[{ source: '"0"', key: "0" }, scalarOf("false", false)]
			]
		})
	),
	"an escape": validOf(constant(scalarOf('"a\\n\\"b\\\\"', 'a\n"b\\'))),
	"an escaped solidus": validOf(constant(scalarOf('"a\\/b"', "a/b"))),
	"a lone surrogate escape": validOf(
		constant({ _tag: "Items", items: [scalarOf('"\\ud800x\\uDC00"', "\ud800x\udc00")] })
	),
	"a number past double's range": validOf(constant(scalarOf("-1e400", Number.NEGATIVE_INFINITY))),
	"negative zero": validOf(constant({ _tag: "Items", items: [scalarOf("-0", -0)] })),
	"whitespace between tokens": (source) => {
		const drawn = caseOf(tree, constant(Option.none()))(source)
		return { ...drawn, text: `\n${drawn.text} \r\n\t` }
	},
	...Rec.fromEntries(
		Arr.map(SPOILS, (spoil) => [spoil, caseOf(tree, constant(Option.some(spoil)))] as const)
	)
})

/**
 * The shapes a scan meets at length: arrays nested in arrays, objects nested in objects, a string of escapes, an array
 * of items and an object of members, each `2^exponent` long.
 */
const SHAPES = ["nested arrays", "nested objects", "escapes", "items", "members"] as const

/** A text of one shape at one length. */
type LongCase = Readonly<{ shape: (typeof SHAPES)[number]; length: number }>

/** Every shape at every length from 1 to 2^17, doubling. */
export const longSpace: FiniteSpace<LongCase> = finite((source) => ({
	shape: element(SHAPES)(source),
	length: 2 ** int(0, 17)(source)
}))

/** A long case's text. */
export const longText = (c: LongCase): string => {
	switch (c.shape) {
		case "nested arrays":
			return `${Str.repeat(c.length)("[")}${Str.repeat(c.length)("]")}`
		case "nested objects":
			return `${Str.repeat(c.length)('{"a":')}0${Str.repeat(c.length)("}")}`
		case "escapes":
			return `"${Str.repeat(c.length)("\\n")}"`
		case "items":
			return `[${Arr.join(
				Array.from({ length: c.length }, () => "0"),
				","
			)}]`
		case "members":
			return `{${Arr.join(
				Array.from({ length: c.length }, (_, at) => `"${at}":0`),
				","
			)}}`
	}
}

/** What a long case's text reads as, measured: its depth, or its string's or container's length. */
export const measured = (c: LongCase, value: unknown): number => {
	switch (c.shape) {
		case "nested arrays":
		case "nested objects": {
			let depth = 0
			let at = value
			while (Arr.isArray(at) || Predicate.isObject(at)) {
				depth += 1
				at = Arr.isArray(at) ? Option.getOrUndefined(Arr.get(at, 0)) : Reflect.get(at, "a")
			}
			return depth
		}
		case "escapes":
			return Predicate.isString(value) && Str.replaceAll("\n", "")(value) === "" ? value.length : -1
		case "items":
			return Arr.isArray(value) ? value.length : -1
		case "members":
			return Predicate.isObject(value) ? Rec.keys(value).length : -1
	}
}
