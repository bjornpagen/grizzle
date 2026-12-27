/**
 * The host values of `numeric` and `sha256`, held by the type checker: a Decimal and a Sha256 are minted only by their
 * operations (a text read, a message digested, bytes checked), so a plain text is never a Decimal and plain bytes
 * never a Sha256, a digest of a text takes only a well-formed text (no unpaired surrogate, which no PostgreSQL text
 * holds), and a read's outcome is a value or its closed fault, never an absent value (an unused directive is itself an
 * error, so a type that loosens fails the typecheck).
 */

import * as g from "@bjornpagen/grizzle-schema"
import { isWellFormedText } from "@bjornpagen/grizzle-text/decode"

const text = "abc"

const read = g.Decimal.fromText("1.50")
const integerRead = g.Decimal.ofInteger(3n)
const integerValue: g.Decimal = integerRead.tag === "Read" ? integerRead.value : g.Decimal.zero
const hex = g.Sha256.fromHex("00")

const abcHex = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"

/** The Decimal an outcome that holds one carries: only a Read does. */
const valueOf = (outcome: { readonly value: g.Decimal }): g.Decimal => outcome.value

export const accepted = {
	numericLiteral: g.numeric.of(integerValue),
	digestLiteral: g.sha256.of(g.Sha256.ofBytes(new Uint8Array(0))),
	zero: g.Decimal.zero satisfies g.Decimal,
	integer: integerRead satisfies g.DecimalRead,
	equal: g.Decimal.equals(g.Decimal.zero, integerValue) satisfies boolean,
	read: (read.tag === "Read" ? read.value : g.Decimal.zero) satisfies g.Decimal,
	fault: (read.tag === "Refused" ? read.fault : "decimalSyntax") satisfies g.DecimalFault,
	digest: g.Sha256.ofBytes(new Uint8Array(0)) satisfies g.Sha256,
	digestOfText: isWellFormedText(text) ? g.Sha256.toHex(g.Sha256.ofText(text)) : "",
	hexFault: (hex.tag === "Refused" ? hex.fault : "notDigestHex") satisfies g.Sha256Fault,
	asBytes: g.Sha256.ofBytes(new Uint8Array(0)) satisfies Uint8Array
} as const

export const refused = {
	// @ts-expect-error a text is a Decimal only once read as one (Decimal.fromText)
	plainText: "1.50" satisfies g.Decimal,
	// @ts-expect-error bytes are a Sha256 only once checked or digested (Sha256.fromBytes, Sha256.ofBytes)
	plainBytes: new Uint8Array(32) satisfies g.Sha256,
	// @ts-expect-error a digest of a text takes a well-formed text, never one that may hold an unpaired surrogate
	unformedText: g.Sha256.ofText(text),
	// @ts-expect-error a read's outcome is the value or its fault: the value is read only where it was read
	unread: valueOf(read),
	// @ts-expect-error ofInteger can refuse numericRange past 131,072 digits, so its outcome is never a bare Decimal
	unreadInteger: integerRead satisfies g.Decimal,
	// @ts-expect-error a numeric literal takes a checked Decimal, never an unnarrowed ofInteger outcome
	numericLiteralIntegerRead: g.numeric.of(g.Decimal.ofInteger(1n)),
	// @ts-expect-error a numeric's fault is one of its closed set, never another text
	otherFault: "overflow" satisfies g.DecimalFault,
	// @ts-expect-error two digests are compared by Sha256.equals, which takes digests, never their hexes
	hexEquals: g.Sha256.equals("00", "00"),
	// @ts-expect-error a numeric literal is written from a Decimal, never from a text no read checked
	numericLiteralText: g.numeric.of("1.5"),
	// @ts-expect-error a digest literal is written from a Sha256, never from its hex
	digestLiteralHex: g.sha256.of(abcHex)
} as const
