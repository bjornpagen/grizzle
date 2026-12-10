/**
 * The tests' door to the two wire texts (packages/engine/src/core/wire.ts): a text a test states PostgreSQL wrote, an
 * OutputText, and a parameter a test sends on the wire itself, a ParamText or a ParamBinary, each minted here alone, so
 * a test that fabricates one says so by name; grizzle's own code mints none but at the wire and its encoders.
 *
 * `echoed` is the tests' model of what PostgreSQL answers for a value it read from a parameter text: the output text
 * of that value as a reader tells it, the text itself for every carrier whose input and output forms coincide, a
 * set's X and hex digits as bit_out's 0s and 1s, one per bit of the hex digits, and a digest's `\x` and hex digits as
 * its bytes' wire text, the base64url its delivery writes (core/wire.ts bytesWireAlphabet).
 */
import { utf8Text } from "@bjornpagen/grizzle-text/decode"
import { Array as Arr, String as Str } from "effect"
import { nominal } from "#compiler/core/brand.ts"
import { sha256FromText } from "#compiler/core/digest.ts"
import {
	bytesWireAlphabet,
	type OutputRows,
	type OutputText,
	type Param,
	type ParamBinary,
	type ParamText
} from "#compiler/core/wire.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"

/** A text a test states PostgreSQL wrote. */
export const outputText = nominal<string, OutputText>()

/** A test's rows of texts it states PostgreSQL wrote. */
export const outputRows = (rows: ReadonlyArray<ReadonlyArray<string>>): OutputRows =>
	Arr.map(rows, (row) => Arr.map(row, outputText))

/** A parameter text a test sends on the wire itself, or expects an encoder to write. */
export const paramText = nominal<string, ParamText>()

/** A binary parameter a test sends on the wire itself, whose bytes the driver sends with format code 1. */
export const paramBinary = nominal<Uint8Array<ArrayBuffer>, ParamBinary>()

/**
 * A placeholder's value as its text, for a test that reads a parameter its statement sends as text: one its statement
 * sends in binary (core/wire.ts Param) has no text, so reading one is the test's own error, and throws.
 */
export const textOfParam = (param: Param): ParamText => {
	if (typeof param !== "string") {
		throw new Error("a binary parameter where the test reads a parameter's text")
	}
	return param
}

/**
 * text's pg_type OID (pg_type.dat's `oid => '25'`), the element type a text column's binary array names
 * (codec/bytea.ts textArray).
 *
 * @formatConstant text's pg_type OID
 */
const textOid = 25

/**
 * bytea's pg_type OID (pg_type.dat's `oid => '17'`), the element type a bytes column's binary array names
 * (codec/bytea.ts byteaArray).
 *
 * @formatConstant bytea's pg_type OID
 */
const byteaOid = 17

/**
 * The width of each Int32 field of the array binary format (array_send).
 *
 * @formatConstant an Int32 field of the array binary format
 */
const int32Bytes = 4

/**
 * A binary parameter as the array literal PostgreSQL's input function reads into the array its receive function reads
 * from its bytes (src/backend/utils/adt/arrayfuncs.c array_in and array_recv): of no dimension, `{}`; of one, from 1,
 * each element between double quotes with its backslashes and double quotes escaped, a text[]'s element its UTF-8 text,
 * a bytea[]'s its bytes' `\x` hex, bytea's input form. grizzle sends no other binary parameter (codec/bytea.ts), and no
 * NULL in one, so any other bytes are the test's own error, and throw.
 */
const arrayInputText = (param: ParamBinary): ParamText => {
	const view = new DataView(param.buffer, param.byteOffset, param.byteLength)
	let at = 0
	const fail = (why: string): never => {
		throw new Error(`a binary parameter no text[] or bytea[] grizzle sends, at byte ${at}: ${why}`)
	}
	const field = (): number => {
		if (at + int32Bytes > param.length) {
			return fail("cut short")
		}
		const n = view.getInt32(at)
		at += int32Bytes
		return n
	}
	const dimensions = field()
	const flags = field()
	const oid = field()
	if (
		(dimensions !== 0 && dimensions !== 1) ||
		flags !== 0 ||
		(oid !== textOid && oid !== byteaOid)
	) {
		fail(`${dimensions} dimensions, flags ${flags}, element type ${oid}`)
	}
	const count = dimensions === 0 ? 0 : field()
	if (dimensions === 1 && field() !== 1) {
		fail("a lower bound other than 1")
	}
	const elements: Array<string> = []
	for (let i = 0; i < count; i++) {
		const length = field()
		if (length < 0 || at + length > param.length) {
			fail("a NULL element or one cut short")
		}
		const bytes = param.subarray(at, at + length)
		at += length
		const text = oid === byteaOid ? `\\x${bytes.toHex()}` : (utf8Text(bytes) ?? fail("no UTF-8"))
		elements.push(`"${Str.replaceAll('"', '\\"')(Str.replaceAll("\\", "\\\\")(text))}"`)
	}
	if (at !== param.length) {
		fail("bytes past its last element")
	}
	return paramText(`{${Arr.join(elements, ",")}}`)
}

/**
 * A placeholder's value as the text PostgreSQL's input function reads into the value its statement binds, for a test
 * that sends every placeholder as text, EXPLAIN EXECUTE's arguments among them: a text parameter as it is, a binary one
 * as its array literal (arrayInputText).
 */
export const paramInputText = (param: Param): ParamText =>
	typeof param === "string" ? param : arrayInputText(param)

/** Placeholder values as their texts (textOfParam). */
export const textsOfParams = (params: ReadonlyArray<Param>): ReadonlyArray<ParamText> =>
	Arr.map(params, textOfParam)

/** The bits one hex digit's value spells, most significant first. */
const digitBits = (digit: string): string =>
	Str.padStart(4, "0")(Number.parseInt(digit, 16).toString(2))

/** The output text PostgreSQL writes for the value it reads from `text`, a parameter text of `type` (see the header). */
export const echoed = (type: ScalarType, text: ParamText): OutputText =>
	type.carrier === "bits"
		? outputText(Arr.join(Arr.map(Str.split("")(Str.slice(1)(text)), digitBits), ""))
		: type.carrier === "sha256"
			? outputText(
					sha256FromText(text).toBase64({ alphabet: bytesWireAlphabet, omitPadding: true })
				)
			: outputText(text)
