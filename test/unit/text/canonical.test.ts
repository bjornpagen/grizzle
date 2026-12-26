/**
 * Single-pass canonical JSON verification and parsing (packages/text/src/protocol.ts readCanonical), held by
 * differential testing against the reference AST implementation (readJson + canonicalJson === text + plainOf).
 *
 * Oracle: reference implementation built from @bjornpagen/grizzle-text/json readJson and canonicalJson.
 */

import {
	canonicalJson,
	type Json,
	jsonArray,
	jsonNull,
	jsonNumber,
	jsonObject,
	readJson
} from "@bjornpagen/grizzle-text/json"
import { type Read, readCanonical, textOf } from "@bjornpagen/grizzle-text/protocol"
import { assert } from "@bjornpagen/testing/assert"
import {
	aimed,
	array,
	boolean,
	codePoint,
	element,
	finite,
	type Gen,
	int,
	weighted
} from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec, String as Str } from "effect"

/** Reference NFC predicate matching the original protocol.ts reader. */
const refIsNfc = (text: string): boolean =>
	text.isWellFormed() && Str.normalize("NFC")(text) === text

/** Reference canonical safe-integer predicate matching the original protocol.ts reader. */
const refIsCanonicalInteger = (text: string): boolean => {
	const n = Number(text)
	return Number.isSafeInteger(n) && `${n}` === text && text !== "-0"
}

/** Reference AST-to-plain conversion matching the original protocol.ts `plainOf`. */
const refPlainOf = (v: Json, path: string): Read<unknown> => {
	if (typeof v === "boolean") {
		return { kind: "read", value: v }
	}
	if (typeof v === "string") {
		return refIsNfc(v)
			? { kind: "read", value: v }
			: { kind: "malformed", detail: `${path} is no NFC string` }
	}
	switch (v.tag) {
		case "JsonNull":
			return { kind: "malformed", detail: `${path} is null` }
		case "JsonNumber":
			return refIsCanonicalInteger(v.text)
				? { kind: "read", value: Number(v.text) }
				: { kind: "malformed", detail: `${path} is no safe integer` }
		case "JsonArray": {
			const items: Array<unknown> = []
			for (let i = 0; i < v.items.length; i += 1) {
				const item = v.items[i]
				if (item === undefined) {
					continue
				}
				const one = refPlainOf(item, `${path}[${i}]`)
				if (one.kind === "malformed") {
					return one
				}
				items.push(one.value)
			}
			return { kind: "read", value: items }
		}
		case "JsonObject": {
			const entries: Array<readonly [string, unknown]> = []
			for (const [k, member] of v.members) {
				if (!refIsNfc(k)) {
					return { kind: "malformed", detail: `${path} holds a key that is no NFC string` }
				}
				const one = refPlainOf(member, `${path}.${k}`)
				if (one.kind === "malformed") {
					return one
				}
				entries.push([k, one.value])
			}
			return { kind: "read", value: Rec.fromEntries(entries) }
		}
	}
}

/** Reference oracle: original `readJson` + `canonicalJson === text` + `plainOf`. */
const referenceReadCanonical = (text: string): Read<unknown> => {
	const parsed = readJson(text)
	if (parsed.tag === "Refused") {
		return { kind: "malformed", detail: `not JSON: ${parsed.fault.fault} at ${parsed.fault.at}` }
	}
	return canonicalJson(parsed.value) === text
		? refPlainOf(parsed.value, "$")
		: { kind: "malformed", detail: "not canonical JSON" }
}

/** Whether a value is a plain non-array record object. */
const isPlainRecord = (v: unknown): v is Readonly<Record<string, unknown>> =>
	typeof v === "object" && v !== null && !Arr.isArray(v)

/** Recursively checks that every plain object has Object.prototype and identical own properties to the oracle. */
const assertPlainStructureMatches = (actual: unknown, expected: unknown, path: string): void => {
	if (Arr.isArray(expected)) {
		assert.equal(Arr.isArray(actual), true, `${path}: expected array`)
		if (Arr.isArray(actual)) {
			assert.equal(actual.length, expected.length, `${path}: array length`)
			for (let i = 0; i < expected.length; i += 1) {
				assertPlainStructureMatches(actual[i], expected[i], `${path}[${i}]`)
			}
		}
		return
	}
	if (isPlainRecord(expected)) {
		assert.equal(isPlainRecord(actual), true, `${path}: expected plain object`)
		if (isPlainRecord(actual)) {
			assert.equal(
				Object.getPrototypeOf(actual),
				Object.prototype,
				`${path}: prototype is Object.prototype`
			)
			const actualKeys = Rec.keys(actual)
			const expectedKeys = Rec.keys(expected)
			assert.equal(actualKeys.length, expectedKeys.length, `${path}: own key count`)
			for (const k of expectedKeys) {
				assert.equal(Rec.has(actual, k), true, `${path}: own property ${k}`)
				assertPlainStructureMatches(
					Reflect.get(actual, k),
					Reflect.get(expected, k),
					`${path}.${k}`
				)
			}
		}
		return
	}
	assert.equal(Object.is(actual, expected), true, `${path}: scalar value`)
}

type CanonicalSituation =
	| "admitted canonical"
	| "admitted proto key"
	| "admitted surrogate key order"
	| "admitted escape before combining mark"
	| "refused whitespace"
	| "refused non-nfc value"
	| "refused non-nfc key"
	| "refused surrogate key order"
	| "refused duplicate or unsorted key"
	| "refused escaped solidus"
	| "refused non-canonical escape"
	| "refused lone surrogate value"
	| "refused lone surrogate key"
	| "refused 16-digit unsafe integer"
	| "refused non-canonical number"
	| "refused null"

/** Draws a single character covering ASCII, escapes, controls, BMP boundary, astral scalars, and combining marks. */
const charGen: Gen<string> = weighted([
	[8, codePoint(0x20, 0x7e)],
	[3, element(['"', "\\", "\b", "\f", "\n", "\r", "\t", "/"] as const)],
	[2, codePoint(0x00, 0x1f)],
	[2, element(["\u00e9", "\u0301", "\u212b", "\ud7ff", "\ue000", "\uffff"] as const)],
	[2, element(["\u{10000}", "\u{10001}", "\u{1f600}", "\u{1d15e}", "\u{10ffff}"] as const)]
])

/** Draws a short NFC string, possibly empty or holding escapes, BMP non-ASCII, or astral characters. */
const nfcStringGen: Gen<string> = (source) =>
	Str.normalize("NFC")(Arr.join(source.draw(array(charGen, { min: 0, max: 6 })), ""))

/** Draws an object key, giving extra weight to `"__proto__"`, BMP/astral boundary keys, and escaped keys. */
const keyGen: Gen<string> = weighted([
	[6, nfcStringGen],
	[
		2,
		element([
			"",
			"__proto__",
			"a",
			"Z",
			"\n",
			"\u0000",
			"\uE000",
			"\u{10000}",
			"\u{10001}"
		] as const)
	]
])

/** Draws a canonical safe integer as a JSON number AST node. */
const safeIntGen: Gen<Json> = (source) => {
	const n = source.draw(
		weighted([
			[3, int(-200, 200)],
			[
				2,
				element([
					0, 1, -1, 999_999_999_999_999, -999_999_999_999_999, 9_007_199_254_740_990,
					9_007_199_254_740_991, -9_007_199_254_740_991
				] as const)
			]
		])
	)
	return jsonNumber(`${n}`)
}

/** Draws a valid canonical JSON tree of bounded depth. */
const jsonTreeGen = (depth: number): Gen<Json> => {
	const scalar: Gen<Json> = weighted([
		[3, nfcStringGen],
		[3, safeIntGen],
		[2, boolean]
	])
	if (depth <= 0) {
		return scalar
	}
	return weighted([
		[4, scalar],
		[2, (source) => jsonArray(source.draw(array(jsonTreeGen(depth - 1), { min: 0, max: 4 })))],
		[
			3,
			(source) => {
				const count = source.draw(int(0, 4))
				const entries: Array<readonly [string, Json]> = []
				for (let i = 0; i < count; i += 1) {
					entries.push([source.draw(keyGen), source.draw(jsonTreeGen(depth - 1))])
				}
				return jsonObject(entries)
			}
		]
	])
}

type CaseKind =
	| "canonical"
	| "proto-key"
	| "surrogate-key-order"
	| "escape-before-combining"
	| "whitespace"
	| "non-nfc-value"
	| "non-nfc-key"
	| "surrogate-key-reversed"
	| "duplicate-or-unsorted-key"
	| "escaped-solidus"
	| "non-canonical-escape"
	| "lone-surrogate-value"
	| "lone-surrogate-key"
	| "unsafe-16-digit-integer"
	| "bad-number"
	| "null-value"
	| "truncated-or-trailing"

interface CanonicalCase {
	readonly kind: CaseKind
	readonly text: string
}

const caseKindGen: Gen<CaseKind> = weighted([
	[4, element(["canonical"] as const)],
	[2, element(["proto-key", "surrogate-key-order", "escape-before-combining"] as const)],
	[
		5,
		element([
			"whitespace",
			"non-nfc-value",
			"non-nfc-key",
			"surrogate-key-reversed",
			"duplicate-or-unsorted-key",
			"escaped-solidus",
			"non-canonical-escape",
			"lone-surrogate-value",
			"lone-surrogate-key",
			"unsafe-16-digit-integer",
			"bad-number",
			"null-value",
			"truncated-or-trailing"
		] as const)
	]
])

const caseForKind =
	(kind: CaseKind): Gen<CanonicalCase> =>
	(source) => {
		const base = source.draw(jsonTreeGen(3))
		const baseText = canonicalJson(base)
		switch (kind) {
			case "canonical":
				return { kind, text: baseText }
			case "proto-key": {
				const otherKey = source.draw(element(["a", "0", "z", "\u00e9"] as const))
				const obj = jsonObject([
					["__proto__", source.draw(jsonTreeGen(1))],
					[otherKey, source.draw(safeIntGen)]
				])
				return { kind, text: canonicalJson(obj) }
			}
			case "surrogate-key-order": {
				const obj = jsonObject([
					["\uE000", source.draw(safeIntGen)],
					["\u{10000}", source.draw(safeIntGen)],
					["\u{10001}", source.draw(safeIntGen)]
				])
				return { kind, text: canonicalJson(obj) }
			}
			case "escape-before-combining": {
				const esc = source.draw(element(["\\n", "\\r", "\\t", "\\u000e", "\\u001e"] as const))
				const suffix = source.draw(element(["\u0301", "\u0301a", "\u0301\u00e9"] as const))
				const asKey = source.draw(boolean)
				const literal = `"${esc}${suffix}"`
				return { kind, text: asKey ? `{${literal}:1}` : literal }
			}
			case "whitespace": {
				const ws = source.draw(element([" ", "\t", "\n", "\r"] as const))
				const where = source.draw(int(0, 3))
				if (where === 0) {
					return { kind, text: `${ws}${baseText}` }
				}
				if (where === 1) {
					return { kind, text: `${baseText}${ws}` }
				}
				if (where === 2) {
					return { kind, text: `{"a":${ws}${baseText}}` }
				}
				return { kind, text: `[${baseText},${ws}1]` }
			}
			case "non-nfc-value": {
				const bad = source.draw(element(["e\u0301", "\u212b", "\u{1d15e}", "a\u0300"] as const))
				const withEscape = source.draw(boolean)
				return { kind, text: withEscape ? `{"a":"\\n${bad}"}` : `"${bad}"` }
			}
			case "non-nfc-key": {
				const bad = source.draw(element(["e\u0301", "\u212b", "\u{1d15e}", "a\u0300"] as const))
				return { kind, text: `{"${bad}":1}` }
			}
			case "surrogate-key-reversed": {
				const first = source.draw(element(["\u{10000}", "\u{1f600}", "\u{10ffff}"] as const))
				const second = source.draw(element(["\uE000", "\uFFFF"] as const))
				return { kind, text: `{"${first}":1,"${second}":2}` }
			}
			case "duplicate-or-unsorted-key": {
				const mode = source.draw(int(0, 3))
				if (mode === 0) {
					const k = source.draw(element(["a", "", "__proto__", "\n", "\u{10000}"] as const))
					const lit = canonicalJson(k)
					return { kind, text: `{${lit}:1,${lit}:2}` }
				}
				if (mode === 1) {
					return { kind, text: `{"b":1,"a":2}` }
				}
				if (mode === 2) {
					return { kind, text: `{"Z":1,"\\n":2}` }
				}
				return { kind, text: `{"a":1,"__proto__":2}` }
			}
			case "escaped-solidus": {
				const asKey = source.draw(boolean)
				const literal = '"a\\/b"'
				return { kind, text: asKey ? `{${literal}:1}` : literal }
			}
			case "non-canonical-escape": {
				const esc = source.draw(
					element([
						"\\u0041",
						"\\u0020",
						"\\u0008",
						"\\u0009",
						"\\u000a",
						"\\u000A",
						"\\u000B",
						"\\u000c",
						"\\u000d",
						"\\u000E",
						"\\u001F",
						"\\x",
						"\u0000",
						"\u000a",
						"\u001f"
					] as const)
				)
				const asKey = source.draw(boolean)
				const literal = `"a${esc}b"`
				return { kind, text: asKey ? `{${literal}:1}` : literal }
			}
			case "lone-surrogate-value": {
				const surr = source.draw(
					element(["\ud800", "\udbff", "\udc00", "\udfff", "\ud800\ud800\udc00"] as const)
				)
				return { kind, text: `"${surr}"` }
			}
			case "lone-surrogate-key": {
				const surr = source.draw(
					element(["\ud800", "\udbff", "\udc00", "\udfff", "\ud800\ud800\udc00"] as const)
				)
				return { kind, text: `{"${surr}":1}` }
			}
			case "unsafe-16-digit-integer": {
				const bad = source.draw(
					element(["9007199254740992", "-9007199254740992", "9007199254740999"] as const)
				)
				const wrap = source.draw(int(0, 2))
				if (wrap === 0) {
					return { kind, text: bad }
				}
				if (wrap === 1) {
					return { kind, text: `[${bad}]` }
				}
				return { kind, text: `{"n":${bad}}` }
			}
			case "bad-number": {
				const bad = source.draw(
					element([
						"-0",
						"00",
						"01",
						"-01",
						"+1",
						"-",
						"1.0",
						"0.5",
						"1e5",
						"1E0",
						"10000000000000000"
					] as const)
				)
				const wrap = source.draw(int(0, 2))
				if (wrap === 0) {
					return { kind, text: bad }
				}
				if (wrap === 1) {
					return { kind, text: `[${bad}]` }
				}
				return { kind, text: `{"n":${bad}}` }
			}
			case "null-value": {
				const wrap = source.draw(int(0, 2))
				if (wrap === 0) {
					return { kind, text: canonicalJson(jsonNull) }
				}
				if (wrap === 1) {
					return { kind, text: canonicalJson(jsonArray([jsonNull])) }
				}
				return { kind, text: canonicalJson(jsonObject([["a", jsonNull]])) }
			}
			case "truncated-or-trailing": {
				const mode = source.draw(int(0, 3))
				if (mode === 0) {
					const cut = source.draw(int(0, Math.max(0, baseText.length - 1)))
					return { kind, text: Str.slice(0, cut)(baseText) }
				}
				if (mode === 1) {
					return { kind, text: `${baseText}1` }
				}
				if (mode === 2) {
					return { kind, text: `[${baseText},]` }
				}
				return { kind, text: `{"a":${baseText},}` }
			}
		}
	}

const canonicalCaseGen: Gen<CanonicalCase> = (source) =>
	caseForKind(source.draw(caseKindGen))(source)

const aimedCanonicalCases = aimed<CanonicalCase, CanonicalSituation>(canonicalCaseGen, {
	"admitted canonical": caseForKind("canonical"),
	"admitted proto key": caseForKind("proto-key"),
	"admitted surrogate key order": caseForKind("surrogate-key-order"),
	"admitted escape before combining mark": caseForKind("escape-before-combining"),
	"refused whitespace": caseForKind("whitespace"),
	"refused non-nfc value": caseForKind("non-nfc-value"),
	"refused non-nfc key": caseForKind("non-nfc-key"),
	"refused surrogate key order": caseForKind("surrogate-key-reversed"),
	"refused duplicate or unsorted key": caseForKind("duplicate-or-unsorted-key"),
	"refused escaped solidus": caseForKind("escaped-solidus"),
	"refused non-canonical escape": caseForKind("non-canonical-escape"),
	"refused lone surrogate value": caseForKind("lone-surrogate-value"),
	"refused lone surrogate key": caseForKind("lone-surrogate-key"),
	"refused 16-digit unsafe integer": caseForKind("unsafe-16-digit-integer"),
	"refused non-canonical number": caseForKind("bad-number"),
	"refused null": caseForKind("null-value")
})

/**
 * Single-pass `readCanonical` matches the reference `readJson + canonicalJson === text + plainOf` oracle across valid
 * canonical JSON trees and every class of whitespace, ordering, escape, NFC, surrogate, integer, null, and syntax
 * violation.
 */
export const readCanonicalAgreesWithReferenceOracleAcrossCanonicalAndMutatedTexts =
	property.explore(aimedCanonicalCases, {
		needs: {},
		check: (_, k: Case<CanonicalSituation>) => (c) =>
			Effect.sync(() => {
				const actual = readCanonical(c.text)
				const expected = referenceReadCanonical(c.text)
				assert.equal(
					actual.kind,
					expected.kind,
					`kind mismatch for (${c.kind}) ${JSON.stringify(c.text)}: actual=${JSON.stringify(actual)} expected=${JSON.stringify(expected)}`
				)
				if (actual.kind === "read" && expected.kind === "read") {
					assertPlainStructureMatches(actual.value, expected.value, "$")
					if (c.kind === "canonical") {
						k.note("admitted canonical")
					} else if (c.kind === "proto-key") {
						k.note("admitted proto key")
					} else if (c.kind === "surrogate-key-order") {
						k.note("admitted surrogate key order")
					} else if (c.kind === "escape-before-combining") {
						k.note("admitted escape before combining mark")
					}
				} else {
					if (c.kind === "whitespace") {
						k.note("refused whitespace")
					} else if (c.kind === "non-nfc-value") {
						k.note("refused non-nfc value")
					} else if (c.kind === "non-nfc-key") {
						k.note("refused non-nfc key")
					} else if (c.kind === "surrogate-key-reversed") {
						k.note("refused surrogate key order")
					} else if (c.kind === "duplicate-or-unsorted-key") {
						k.note("refused duplicate or unsorted key")
					} else if (c.kind === "escaped-solidus") {
						k.note("refused escaped solidus")
					} else if (c.kind === "non-canonical-escape") {
						k.note("refused non-canonical escape")
					} else if (c.kind === "lone-surrogate-value") {
						k.note("refused lone surrogate value")
					} else if (c.kind === "lone-surrogate-key") {
						k.note("refused lone surrogate key")
					} else if (c.kind === "unsafe-16-digit-integer") {
						k.note("refused 16-digit unsafe integer")
					} else if (c.kind === "bad-number") {
						k.note("refused non-canonical number")
					} else if (c.kind === "null-value") {
						k.note("refused null")
					}
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "reference readJson + canonicalJson === text + plainOf oracle"
		},
		kept: [],
		kills: [
			{
				file: "packages/text/src/protocol.ts",
				original:
					'\t\t\t\tconst decoded = hasEscape ? unescapeCanonical(text, start, at) : text.slice(start, at)\n\t\t\t\tif (decoded.normalize("NFC") !== decoded) {\n\t\t\t\t\treturn -5\n\t\t\t\t}',
				replacement:
					"\t\t\t\tconst decoded = hasEscape ? unescapeCanonical(text, start, at) : text.slice(start, at)\n\t\t\t\tif (decoded.length < 0) {\n\t\t\t\t\treturn -5\n\t\t\t\t}",
				why: "Skipping the NFC check on non-ASCII string values admits decomposed Unicode strings."
			},
			{
				file: "packages/text/src/protocol.ts",
				original:
					'\t\t\t\tdecoded = hasEscape ? unescapeCanonical(text, start, end) : text.slice(start, end)\n\t\t\t\tif (decoded.normalize("NFC") !== decoded) {\n\t\t\t\t\treturn -5\n\t\t\t\t}',
				replacement:
					"\t\t\t\tdecoded = hasEscape ? unescapeCanonical(text, start, end) : text.slice(start, end)\n\t\t\t\tif (decoded.length < 0) {\n\t\t\t\t\treturn -5\n\t\t\t\t}",
				why: "Skipping the NFC check on non-ASCII object keys admits decomposed Unicode keys."
			},
			{
				file: "packages/text/src/protocol.ts",
				original: "\t\t\t\t\t\tif (compareCodePoints(prevStr, curStr) >= 0) {",
				replacement: "\t\t\t\t\t\tif (prevStr >= curStr) {",
				why: "UTF-16 code-unit comparison disagrees with Unicode code-point order between U+E000..U+FFFF and astral pairs U+10000..U+10FFFF."
			},
			{
				file: "packages/text/src/protocol.ts",
				original: "\t\t\t\t\t\tif (!isSliceLess(text, pStart, pEnd, key.start, key.end)) {",
				replacement: "\t\t\t\t\t\tif (false) {",
				why: "Skipping the in-place key order check admits duplicate and unsorted object keys."
			},
			{
				file: "packages/text/src/protocol.ts",
				original: "\t\t\t\t\t\t(hi15 === maxSafeIntegerPrefix && last > maxSafeIntegerLastDigit)",
				replacement: "\t\t\t\t\t\t(hi15 === maxSafeIntegerPrefix && last > 9)",
				why: "Relaxing the 16-digit safe-integer bound admits unsafe integers such as 9007199254740992."
			},
			{
				file: "packages/text/src/protocol.ts",
				original: "\t\tnext === 0x22 ||\n\t\tnext === 0x5c ||",
				replacement: "\t\tnext === 0x22 ||\n\t\tnext === 0x2f ||\n\t\tnext === 0x5c ||",
				why: "Admitting \\/ accepts a non-canonical escape that canonicalJson prints as /."
			},
			{
				file: "packages/text/src/protocol.ts",
				original:
					"\t\t\treturn -3\n\t\t}\n\t\tat += 1\n\t}\n\treturn -1\n}\n\n/**\n * Validates one canonical NFC JSON object key",
				replacement:
					"\t\t\tat += 1\n\t\t\tcontinue\n\t\t}\n\t\tat += 1\n\t}\n\treturn -1\n}\n\n/**\n * Validates one canonical NFC JSON object key",
				why: "Skipping lone-surrogate rejection on string values lets JSON.parse admit ill-formed strings holding lone surrogates."
			},
			{
				file: "packages/text/src/protocol.ts",
				original:
					"\t\t\treturn -3\n\t\t}\n\t\tat += 1\n\t}\n\treturn -1\n}\n\n/**\n * Verifies in one iterative zero-AST pass",
				replacement:
					"\t\t\tat += 1\n\t\t\tcontinue\n\t\t}\n\t\tat += 1\n\t}\n\treturn -1\n}\n\n/**\n * Verifies in one iterative zero-AST pass",
				why: "Skipping lone-surrogate rejection on object keys lets JSON.parse admit ill-formed keys holding lone surrogates."
			}
		]
	})

type DeepShape = "array" | "object" | "alternating"

const deepShapes: ReadonlyArray<DeepShape> & { readonly 0: DeepShape } = [
	"array",
	"object",
	"alternating"
]

const deepDepths = [0, 1, 3, 5_000] as const

const deepCanonicalText = (shape: DeepShape, depth: number): string => {
	let open = ""
	let close = ""
	for (let i = 0; i < depth; i += 1) {
		const isArray = shape === "array" || (shape === "alternating" && i % 2 === 0)
		if (isArray) {
			open = `[${open}`
			close = `${close}]`
		} else {
			open = `{"a":${open}`
			close = `${close}}`
		}
	}
	return `${open}1${close}`
}

/** `readCanonical` handles deeply nested canonical arrays and objects iteratively without overflowing the stack. */
export const readCanonicalHandlesDeepNestingWithoutStackOverflow = property.exhaust(
	finite((source) => ({
		shape: source.draw(element(deepShapes)),
		depth: source.draw(element(deepDepths))
	})),
	{
		needs: {},
		situations: [],
		check:
			() =>
			({ shape, depth }) =>
				Effect.sync(() => {
					const text = deepCanonicalText(shape, depth)
					const res = readCanonical(text)
					assert.equal(res.kind, "read", `readCanonical parses ${shape} depth ${depth}`)
					if (res.kind === "read" && depth <= 3) {
						assert.equal(textOf(res.value), text, `textOf round-trips ${shape} depth ${depth}`)
					}
					const withSpace = ` ${text}`
					assert.equal(
						readCanonical(withSpace).kind,
						"malformed",
						`leading whitespace refused at ${shape} depth ${depth}`
					)
				}),
		oracle: {
			kind: "specification",
			name: "iterative stack-safe canonical verification across nested arrays and objects up to depth 5,000"
		},
		box: "array, object, and alternating nesting at depths 0, 1, 3, and 5,000",
		kept: [],
		kills: []
	}
)
