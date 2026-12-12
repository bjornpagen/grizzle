/**
 * What utf8-bytea.test.ts reads: a schema of UTF-8 bytes (bytea.utf8), its reads and writes, the byte strings its
 * agreement draws, valid UTF-8 and every way bytes fail to be, and the texts and patterns its match draws.
 */

import { codePointsText } from "@bjornpagen/grizzle-text/text"
import { array, element, type Gen, int, map, weighted } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { admitIr } from "#compiler/ir/pattern.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Bytes, Text } from "#compiler/public/compute.ts"
import { bytea, int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import type { bodyWidths } from "#test/pg/fields/utf8-bytea.dictionary.ts"
import { fixtureTemplate } from "#test/support/pg/reads/support.ts"
import { jsMatcher } from "#test/support/regex.ts"
import { patternOver } from "#test/support/unit/text/generators.ts"

/**
 * The most bytes a document's body holds: small enough that a drawn string often passes it, so the bound's refusal is
 * reached beside the encoding's.
 */
export const bodyBytes = 24

/** The most bytes a document's stamp holds: a bytea.within bound, half the body's, so drawn strings pass it often. */
export const stampBytes = 12

/** A document: its id, its source, UTF-8 bytes of at most bodyBytes, and its stamp, any bytes of at most stampBytes. */
export const Doc = relation(
	"Doc",
	{ id: int4, body: bytea.utf8(bodyBytes), stamp: bytea.within(stampBytes) },
	["id"]
)

export const Docs = schema("Utf8Docs", [Doc], [])

/** The documents whose body's text holds a match of the call's source `q`, under the flags isu. */
const matched = query(Docs).rule((r) => {
	const { id, body } = v(Doc, "doc")
	return r
		.match(Doc, { id, body })
		.where(Text.matches(Bytes.utf8Text(body), Text.patternParam("q", "isu")))
		.find({ id })
})

/** The workload: documents written with the facts each call gives, and the documents a source matches. */
const programs = Object.freeze({
	store: ChangeSet.empty(Docs).insert(Doc, []),
	matched
})

/** How the module's fixture is installed: its label and the programs its login's workload holds. */
export const utf8Install = Object.freeze({ label: "utf8_bytea", programs })

/** Docs installed as `grizzle generate` drafts it, once per member: the template every case clones. */
export const utf8Template = fixtureTemplate(import.meta, Docs, utf8Install)

/** The UTF-8 bytes of a JavaScript string of Unicode scalars. */
const encoded = (text: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(text)

/**
 * The most bytes a Timeback metadata or source body holds, qti-pie's maxBodyBytes (packages/timeback/src/source-bound.ts):
 * 50 MiB, the largest request body upstream accepted, which qti-pie stores as the UTF-8 bytes the call sent
 * (bytea.utf8), never as an NFC text, so a body reads back as the bytes it was sent in.
 */
export const metadataBodyBytes = 52_428_800

/** A metadata body: its id and its UTF-8 bytes, of at most metadataBodyBytes. */
export const Body = relation("Body", { id: int4, body: bytea.utf8(metadataBodyBytes) }, ["id"])

export const Bodies = schema("Utf8Bodies", [Body], [])

/** The workload: bodies written with the facts each call gives, every body read back, and the bodies a source matches. */
const bodiesPrograms = Object.freeze({
	store: ChangeSet.empty(Bodies).insert(Body, []),
	bodies: query(Bodies).rule((r) => {
		const { id, body } = v(Body, "body")
		return r.match(Body, { id, body }).find({ id, body })
	}),
	found: query(Bodies).rule((r) => {
		const { id, body } = v(Body, "body")
		return r
			.match(Body, { id, body })
			.where(Text.matches(Bytes.utf8Text(body), Text.patternParam("q", "isu")))
			.find({ id })
	})
})

/** How the metadata-bound fixture is installed: its label and the programs its login's workload holds. */
export const bodiesInstall = Object.freeze({ label: "utf8_bodies", programs: bodiesPrograms })

/** Bodies installed as `grizzle generate` drafts it, once per member: the template every case clones. */
export const bodiesTemplate = fixtureTemplate(import.meta, Bodies, bodiesInstall)

/**
 * The letter a body of each width is filled with, of that many UTF-8 bytes, and its upper case, which a source states,
 * so a match reads the width's bytes decoded and folded: q, e acute, Greek alpha with psili, Deseret long i.
 */
const widthLetters: Readonly<
	Record<BodyWidth, { readonly lower: string; readonly upper: string }>
> = {
	"one byte": { lower: "q", upper: "Q" },
	"two bytes": { lower: "\u00e9", upper: "\u00c9" },
	"three bytes": { lower: "\u1f00", upper: "\u1f08" },
	"four bytes": { lower: "\u{10428}", upper: "\u{10400}" }
}

/** A body's first characters: e and a combining acute, in no NFC, so a body reads back as sent, never normalized. */
const bodyHead = "e\u0301"

/** The text a full body ends in, in lower case, after the width's letter: the sources match it by case folding alone. */
const bodyNeedle = "metaend7"

/**
 * The sources a body of `width` is matched by, each with whether its text holds a match: its last letter and the needle
 * in upper case (held), the same with the needle's last character changed (not held), and its decomposed head at the
 * text's start, upper case (held), so a match reads the whole text decoded, from its first byte to its last.
 */
export const bodySources = (
	width: BodyWidth
): ReadonlyArray<{ readonly source: string; readonly held: boolean }> => [
	{ source: `${widthLetters[width].upper}METAEND7`, held: true },
	{ source: `${widthLetters[width].upper}METAEND8`, held: false },
	{ source: "^E\u0301", held: true }
]

/**
 * A body of exactly metadataBodyBytes bytes: its decomposed head, ASCII x up to a whole number of the width's letters,
 * the letter as often as fits, then the needle, so the needle's match ends at the bound's last byte.
 */
export const metadataBody = (width: BodyWidth): Uint8Array<ArrayBuffer> => {
	const letter = widthLetters[width].lower
	const letterBytes = encoded(letter).length
	const room = metadataBodyBytes - encoded(bodyHead).length - bodyNeedle.length
	const count = Math.floor(room / letterBytes)
	return encoded(
		`${bodyHead}${"x".repeat(room - count * letterBytes)}${letter.repeat(count)}${bodyNeedle}`
	)
}

/** A body one byte past the bound: the bound's body and one more ASCII byte. */
export const pastTheBound = (body: Uint8Array): Uint8Array<ArrayBuffer> => {
	const past = new Uint8Array(body.length + 1)
	past.set(body, 0)
	past[body.length] = 0x78
	return past
}

/**
 * The scalars where UTF-8 turns: each length's least and greatest (U+0001, U+007F, U+0080, U+07FF, U+0800, U+FFFF,
 * U+10000, U+10FFFF), the edges of the surrogates (U+D7FF, U+E000), the byte order mark and the noncharacters, which
 * are UTF-8 like any scalar, and ASCII letters.
 */
const edgeScalar: Gen<string> = weighted([
	[3, map(int(0x61, 0x7a), (cp) => String.fromCodePoint(cp))],
	[
		2,
		element([
			"\u0001",
			"\u007f",
			"\u0080",
			"߿",
			"ࠀ",
			"퟿",
			"",
			"﻿",
			"￾",
			"￿",
			"\u{10000}",
			"\u{10ffff}",
			"é",
			"日"
		])
	]
])

/** A string of up to sixteen edge scalars, its UTF-8 the bytes of a valid case, often past bodyBytes. */
const validText: Gen<string> = map(array(edgeScalar, { min: 0, max: 16 }), Arr.join(""))

/**
 * The byte sequences that are no UTF-8 of PostgreSQL's encoding, each with what it is: NUL, which text holds none; a
 * continuation byte alone; the overlong forms (C0 and C1 lead nothing; E0 80-9F and F0 80-8F are a shorter form's);
 * the surrogates (ED A0-BF); past U+10FFFF (F4 90-BF, F5-FF); and a sequence cut short.
 */
const brokenParts = [
	{ bytes: [0x00], kind: "a NUL" },
	{ bytes: [0x80], kind: "a continuation alone" },
	{ bytes: [0xbf], kind: "a continuation alone" },
	{ bytes: [0xc0, 0x80], kind: "an overlong form" },
	{ bytes: [0xc1, 0xbf], kind: "an overlong form" },
	{ bytes: [0xe0, 0x80, 0x80], kind: "an overlong form" },
	{ bytes: [0xe0, 0x9f, 0xbf], kind: "an overlong form" },
	{ bytes: [0xf0, 0x80, 0x80, 0x80], kind: "an overlong form" },
	{ bytes: [0xf0, 0x8f, 0xbf, 0xbf], kind: "an overlong form" },
	{ bytes: [0xed, 0xa0, 0x80], kind: "a surrogate" },
	{ bytes: [0xed, 0xbf, 0xbf], kind: "a surrogate" },
	{ bytes: [0xf4, 0x90, 0x80, 0x80], kind: "past U+10FFFF" },
	{ bytes: [0xf5, 0x80, 0x80, 0x80], kind: "past U+10FFFF" },
	{ bytes: [0xff], kind: "past U+10FFFF" },
	{ bytes: [0xe2, 0x82], kind: "a cut sequence" },
	{ bytes: [0xf0, 0x9f, 0x98], kind: "a cut sequence" },
	{ bytes: [0xc3], kind: "a cut sequence" }
] as const

/** A byte string an agreement case reads, with how it was drawn. */
interface DrawnBytes {
	readonly bytes: Uint8Array<ArrayBuffer>
	readonly drawn: "valid UTF-8" | (typeof brokenParts)[number]["kind"] | "arbitrary bytes"
}

/** Bytes of two valid texts with one broken part between them. */
const brokenBytes: Gen<DrawnBytes> = (source) => {
	const part = source.draw(element(brokenParts))
	const before = encoded(source.draw(validText))
	const after = encoded(source.draw(validText))
	const bytes = new Uint8Array(before.length + part.bytes.length + after.length)
	bytes.set(before, 0)
	bytes.set(part.bytes, before.length)
	bytes.set(after, before.length + part.bytes.length)
	return { bytes, drawn: part.kind }
}

/** Bytes drawn whole, each of every value. */
const arbitraryBytes: Gen<DrawnBytes> = map(array(int(0, 255), { min: 0, max: 12 }), (bs) => ({
	bytes: Uint8Array.from(bs),
	drawn: "arbitrary bytes"
}))

/** One byte string: valid UTF-8, broken where UTF-8 turns, or arbitrary. */
const drawnBytes: Gen<DrawnBytes> = weighted([
	[2, map(validText, (t) => ({ bytes: encoded(t), drawn: "valid UTF-8" }))],
	[2, brokenBytes],
	[1, arbitraryBytes]
])

/** An agreement case: the byte strings whose verdicts it compares, and the one of them it writes. */
export interface AgreementCase {
	readonly strings: Arr.NonEmptyReadonlyArray<DrawnBytes>
}

export const agreementCaseGen: Gen<AgreementCase> = (source) => {
	const first = source.draw(drawnBytes)
	return { strings: [first, ...source.draw(array(drawnBytes, { min: 0, max: 15 }))] }
}

/** What an agreement case reaches. */
export type AgreementFeature =
	| "valid UTF-8 admitted"
	| "valid UTF-8 past the bound"
	| "a NUL"
	| "a continuation alone"
	| "an overlong form"
	| "a surrogate"
	| "past U+10FFFF"
	| "a cut sequence"
	| "arbitrary bytes"
	| "a stamp within its bound"
	| "a stamp past its bound"

/**
 * The alphabet of the match's texts and patterns: letters whose case folding holds more than their two cases (k and the
 * Kelvin sign, s and the long s, the sigmas), letters past ASCII, a decomposed e acute (e and U+0301, in no NFC, which a
 * stored text never is but a decoded one may be), a newline and the byte order mark.
 */
const matchAlphabet = [
	0x6b, 0x4b, 0x212a, 0x73, 0x53, 0x17f, 0x3c3, 0x3c2, 0x3a3, 0x65, 0x301, 0xe9, 0x0a, 0xfeff, 0x30
] as const

/** A body's text: up to six characters of the alphabet, so at most 18 UTF-8 bytes, within bodyBytes. */
const bodyText: Gen<string> = map(array(element(matchAlphabet), { min: 0, max: 6 }), codePointsText)

/** A match case: the documents' texts, stored as their UTF-8, and the source the call states. */
export interface MatchCase {
	readonly texts: ReadonlyArray<string>
	readonly source: string
}

export const matchCaseGen: Gen<MatchCase> = (source) => ({
	texts: source.draw(array(bodyText, { min: 0, max: 8 })),
	source: source.draw(patternOver(matchAlphabet))
})

/** What a match case reaches. */
export type MatchFeature = "a text matched" | "a text refused" | "a source refused"

/** Whether grizzle admits the source under isu. */
export const admittedSource = (c: MatchCase): boolean => admitIr(c.source, "isu").ok

/** The texts' indexes whose text ECMAScript's RegExp under isu finds a match in: the model's rows. */
export const matchedTexts = (c: MatchCase): ReadonlyArray<number> => {
	const test = jsMatcher(c.source, "isu")
	return Arr.flatMap(c.texts, (text, i) => (test(text) ? [i] : []))
}

/** The UTF-8 of a body's text, as the document stores it. */
export const bodyOf = encoded
