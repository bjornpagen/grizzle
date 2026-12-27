/**
 * `g.base64` matches exactly RFC 4648's canonical padded base64 (sections 4 and 3.5, the standard alphabet): whole
 * quanta of four characters, the last of two or three characters and `=` padding, the empty text among them, and a
 * final character whose unused bits are zero, so no two texts decode to one byte string.
 *
 * - Property `base64MatchesPaddedBase64`: exhausts the 15 pinned RFC 4648 cases (including `QQ=` and `Q===`).
 * - Property `base64ExploreMatchesNodeAcrossGeneratedPayloadsAndCorruptions`: explores generated `Uint8Array` payloads
 *   (`0..256` bytes, all byte values `0..255`, lengths mod 3 = 0/1/2) against Node's `Buffer.from(...).toString("base64")`
 *   round-trip and single-edit corruptions (non-canonical unused trailing bits, bad alphabet chars / base64url,
 *   whitespace, wrong padding, truncated length).
 *
 * Oracle: the specification, RFC 4648 sections 3.5 & 4, and Node's Buffer canonical base64 encoder.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { assert } from "@bjornpagen/testing/assert"
import { aimed, bytes, element, finite, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Effect, Option, String as Str } from "effect"

const cases = [
	{ text: "", base64: true },
	{ text: Buffer.from("A").toString("base64"), base64: true },
	{ text: Buffer.from("AB").toString("base64"), base64: true },
	{ text: Buffer.from("ABC").toString("base64"), base64: true },
	{ text: Buffer.from([0xfb, 0xff]).toString("base64"), base64: true },
	{ text: "QQ=", base64: false },
	{ text: "QQ===", base64: false },
	{ text: "Q===", base64: false },
	{ text: "QUJD QUJD", base64: false },
	{ text: "QUJ", base64: false },
	{ text: Buffer.from([0xfb, 0xff]).toString("base64url"), base64: false },
	{ text: "QR==", base64: false },
	{ text: "QUJ=", base64: false },
	{ text: "QQ==", base64: true },
	{ text: "QUI=", base64: true }
] as const
type CaseItem = (typeof cases)[number]

export const base64MatchesPaddedBase64 = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: CaseItem) =>
			Effect.sync(() => {
				const re = regex.as(g.base64.pattern.source, "u")
				assert.equal(re.test(c.text), c.base64, `"${c.text}" is base64: ${c.base64}`)
			}),
		oracle: { kind: "specification", name: "RFC 4648 section 4" },
		box: "the empty text, each padding, the standard alphabet's last two, texts no encoder writes, and a final character of unused bits set (two texts of one byte string)",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/index.ts",
				original:
					'"^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/][AQgw]==|[A-Za-z0-9+/]{2}[AEIMQUYcgkosw048]=)?$"',
				replacement: '"^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$"',
				why: "QR== and QQ== decode to one byte, so a key over the text holds that byte twice."
			}
		]
	}
)

const standardAlphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"

type Base64Situation =
	| "empty buffer"
	| "length mod 3 = 0"
	| "length mod 3 = 1 (== padding)"
	| "length mod 3 = 2 (= padding)"
	| "uses + and / from standard alphabet"
	| "non-canonical unused bits refused"
	| "bad alphabet char refused"
	| "wrong padding refused"
	| "truncated length refused"

type CorruptionKind = "unusedBits" | "badChar" | "whitespace" | "wrongPadding" | "truncated"

interface Base64Case {
	readonly payload: Uint8Array
	readonly corruption: CorruptionKind
	readonly corruptPos: number
	readonly badChar: string
	readonly unusedBitOffset: number
	readonly truncateBy: number
	readonly wrongPadVariant: number
}

const badChars = ["-", "_", " ", "\n", "\t", "!", "@", "*", ".", "$", "#"] as const

const buildCase =
	(payloadGen: Gen<Uint8Array>, corruptionGen: Gen<CorruptionKind>): Gen<Base64Case> =>
	(source) => ({
		payload: source.draw(payloadGen),
		corruption: source.draw(corruptionGen),
		corruptPos: source.draw(int(0, 512)),
		badChar: source.draw(element(badChars)),
		unusedBitOffset: source.draw(int(1, 3)),
		truncateBy: source.draw(int(1, 3)),
		wrongPadVariant: source.draw(int(0, 3))
	})

const bytesWithLength =
	(lenGen: Gen<number>): Gen<Uint8Array> =>
	(source) => {
		const len = source.draw(lenGen)
		return source.draw(bytes({ min: len, max: len }))
	}

const allCorruptions = element([
	"unusedBits",
	"badChar",
	"whitespace",
	"wrongPadding",
	"truncated"
] as const)

const base64Space = aimed<Base64Case, Base64Situation>(
	buildCase(
		bytesWithLength(
			weighted([
				[1, int(0, 0)],
				[5, int(1, 18)],
				[3, int(19, 64)],
				[2, int(65, 256)]
			])
		),
		allCorruptions
	),
	{
		"empty buffer": buildCase(bytes({ min: 0, max: 0 }), allCorruptions),
		"length mod 3 = 0": buildCase(
			bytesWithLength((source) => source.draw(int(1, 24)) * 3),
			allCorruptions
		),
		"length mod 3 = 1 (== padding)": buildCase(
			bytesWithLength((source) => source.draw(int(0, 24)) * 3 + 1),
			allCorruptions
		),
		"length mod 3 = 2 (= padding)": buildCase(
			bytesWithLength((source) => source.draw(int(0, 24)) * 3 + 2),
			allCorruptions
		),
		"uses + and / from standard alphabet": buildCase((source) => {
			const prefix = source.draw(bytes({ min: 0, max: 6 }))
			const suffix = source.draw(bytes({ min: 0, max: 6 }))
			return Uint8Array.from([...prefix, 0xfb, 0xff, ...suffix])
		}, allCorruptions),
		"non-canonical unused bits refused": buildCase(
			bytesWithLength((source) => source.draw(int(0, 12)) * 3 + source.draw(int(1, 2))),
			element(["unusedBits"] as const)
		),
		"bad alphabet char refused": buildCase(
			bytesWithLength(int(1, 64)),
			element(["badChar", "whitespace"] as const)
		),
		"wrong padding refused": buildCase(
			bytesWithLength(int(1, 64)),
			element(["wrongPadding"] as const)
		),
		"truncated length refused": buildCase(
			bytesWithLength(int(1, 64)),
			element(["truncated"] as const)
		)
	}
)

const replaceChar = (text: string, index: number, ch: string): string =>
	`${Str.slice(0, index)(text)}${ch}${Str.slice(index + 1)(text)}`

const corruptEncoding = (
	encoded: string,
	mod3: number,
	k: Base64Case
): { readonly mutated: string; readonly kind: CorruptionKind } => {
	if (encoded.length === 0) {
		return k.corruption === "wrongPadding"
			? { mutated: "====", kind: "wrongPadding" }
			: k.corruption === "truncated"
				? { mutated: "A", kind: "truncated" }
				: { mutated: `${k.badChar}AAA`, kind: "badChar" }
	}
	if (k.corruption === "unusedBits" && mod3 !== 0) {
		const targetIndex = mod3 === 1 ? encoded.length - 3 : encoded.length - 2
		const curChar = Option.getOrElse(Str.charAt(encoded, targetIndex), () => "A")
		const curVal = Option.getOrElse(Str.indexOf(curChar)(standardAlphabet), () => 0)
		const mask = mod3 === 1 ? 0x0f : 0x03
		const nextLow = ((curVal & mask) + k.unusedBitOffset) & mask
		const flippedVal = (curVal & ~mask) | (nextLow === 0 ? 1 : nextLow)
		const flippedChar = Option.getOrElse(Str.charAt(standardAlphabet, flippedVal), () => "B")
		return {
			mutated: replaceChar(encoded, targetIndex, flippedChar),
			kind: "unusedBits"
		}
	}
	if (k.corruption === "badChar") {
		const pos = k.corruptPos % encoded.length
		return { mutated: replaceChar(encoded, pos, k.badChar), kind: "badChar" }
	}
	if (k.corruption === "whitespace") {
		const pos = k.corruptPos % encoded.length
		return {
			mutated: `${Str.slice(0, pos)(encoded)} ${Str.slice(pos)(encoded)}`,
			kind: "whitespace"
		}
	}
	if (k.corruption === "truncated") {
		return {
			mutated: Str.slice(0, encoded.length - k.truncateBy)(encoded),
			kind: "truncated"
		}
	}
	if (k.wrongPadVariant === 0) {
		return { mutated: `${encoded}=`, kind: "wrongPadding" }
	}
	if (k.wrongPadVariant === 1) {
		return {
			mutated: `${Str.slice(0, encoded.length - 3)(encoded)}===`,
			kind: "wrongPadding"
		}
	}
	if (k.wrongPadVariant === 2) {
		return {
			mutated: replaceChar(encoded, 0, "="),
			kind: "wrongPadding"
		}
	}
	return {
		mutated: Str.endsWith("==")(encoded)
			? Str.slice(0, encoded.length - 1)(encoded)
			: `${encoded}=`,
		kind: "wrongPadding"
	}
}

export const base64ExploreMatchesNodeAcrossGeneratedPayloadsAndCorruptions = property.explore(
	base64Space,
	{
		needs: {},
		check: (_, c: Case<Base64Situation>) => (k: Base64Case) =>
			Effect.sync(() => {
				const re = regex.as(g.base64.pattern.source, "u")
				const buf = Buffer.from(k.payload)
				const encoded = buf.toString("base64")
				assert.equal(
					re.test(encoded),
					true,
					`Buffer base64 of ${String(k.payload.length)} bytes matches g.base64`
				)
				assert.deepEqual<Uint8Array>(
					Uint8Array.from(Buffer.from(encoded, "base64")),
					k.payload,
					"decoded bytes round-trip identically"
				)

				if (Str.includes("+")(encoded) || Str.includes("/")(encoded)) {
					const urlEncoded = buf.toString("base64url")
					assert.equal(re.test(urlEncoded), false, `base64url encoding "${urlEncoded}" is refused`)
					c.note("uses + and / from standard alphabet")
				}

				const mod3 = k.payload.length % 3
				const { mutated, kind } = corruptEncoding(encoded, mod3, k)
				assert.equal(
					re.test(mutated),
					false,
					`corrupted base64 (${kind}): ${JSON.stringify(mutated)} is refused`
				)

				if (k.payload.length === 0) {
					c.note("empty buffer")
				} else if (mod3 === 0) {
					c.note("length mod 3 = 0")
				} else if (mod3 === 1) {
					c.note("length mod 3 = 1 (== padding)")
				} else {
					c.note("length mod 3 = 2 (= padding)")
				}

				if (kind === "unusedBits") {
					c.note("non-canonical unused bits refused")
				} else if (kind === "badChar" || kind === "whitespace") {
					c.note("bad alphabet char refused")
				} else if (kind === "wrongPadding") {
					c.note("wrong padding refused")
				} else {
					c.note("truncated length refused")
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "RFC 4648 sections 3.5 & 4 and Node Buffer base64 canonical encoding"
		},
		kept: [],
		kills: [
			{
				file: "packages/schema/src/index.ts",
				original:
					'"^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/][AQgw]==|[A-Za-z0-9+/]{2}[AEIMQUYcgkosw048]=)?$"',
				replacement: '"^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$"',
				why: "Non-zero unused trailing bits would be accepted, allowing two texts for one byte string."
			}
		]
	}
)
