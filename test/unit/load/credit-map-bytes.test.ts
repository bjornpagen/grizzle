/**
 * A document's rows never take more of any map their statement builds than ingest counts them at (load/ingest.ts
 * mapBytesOf), so an apply cut within creditMapMostBytes by their sum, and a document refused alone past it, never
 * builds a jsonb object past the bytes one holds: a credit map (load/visible.ts changeMap: jsonb_object_agg of each
 * key's jsonb_build_array text to its least document), or a least-row map (load/stage.ts leastOf: each key's text to
 * `[document, ordinal, [traced…]]`, its traced columns here its key's).
 *
 * Each case, one stage's rows of one document, its key of one to three columns of a drawn type each (text, int4, int8,
 * bool), each row its values and its least document: a text of any Unicode scalar values, control characters, quotes and
 * backslashes among them, an integer of any value of its type.
 *
 * Oracle: PostgreSQL's spelling and layout, restated: an entry's data is its key's text, as json_build_array spells it
 * (json.c escape_json: `"` and `\` escaped by a backslash, \b \f \n \r \t, every other byte below 0x20 \u00XX, every other
 * byte itself; `, ` between elements; integers in decimal; booleans as true or false), and its value, the document an
 * int4 jsonb numeric (a 4-byte varlena header, a 2-byte short header, a 2-byte base-10000 digit each four decimal
 * digits) after at most 3 bytes of int alignment (jsonb_util.c convertJsonbScalar); a least-row entry's value, after at
 * most 3 bytes of padding, an array's 4-byte header and three 4-byte JEntries, the document's and the ordinal's numerics
 * each after at most 3 bytes of padding, then after at most 3 the nested array's 4-byte header and each column's
 * 4-byte JEntry, at most 3 bytes of padding and its jsonb value (a text's raw bytes, an integer's numeric, a boolean's
 * none).
 */
import { assert } from "@bjornpagen/testing/assert"
import { array, codePoint, element, int, oneOf, string, unicodeScalar } from "@bjornpagen/testing/gen"
import type { Gen } from "@bjornpagen/testing/gen"
import { property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Number as Num, Option, String as Str } from "effect"
import type { StagedDocument } from "#compiler/codec/binary.ts"
import { type KeyRead, mapBytesOf } from "#compiler/load/ingest.ts"

/** A key column's type, as its stage holds it. */
type Kind = "text" | "int4" | "int8" | "bool"

/** A key column's value of its kind. */
type Value =
	| { readonly kind: "text"; readonly text: string }
	| { readonly kind: "int4" | "int8"; readonly value: bigint }
	| { readonly kind: "bool"; readonly value: boolean }

/** One row of the stage: its key's values and its least document. */
interface Row {
	readonly values: ReadonlyArray<Value>
	readonly document: number
}

const encoder = new TextEncoder()

/** The bytes a value takes in its stage column, as its binary COPY sends it. */
const stageBytes = (v: Value): number => {
	switch (v.kind) {
		case "text":
			return encoder.encode(v.text).length
		case "int4":
			return 4
		case "int8":
			return 8
		case "bool":
			return 1
	}
}

/** A character as json.c escape_json spells it. */
const escaped = (ch: string): string => {
	switch (ch) {
		case '"':
			return '\\"'
		case "\\":
			return "\\\\"
		case "\b":
			return "\\b"
		case "\f":
			return "\\f"
		case "\n":
			return "\\n"
		case "\r":
			return "\\r"
		case "\t":
			return "\\t"
		default: {
			const point = Option.getOrElse(Str.charCodeAt(0)(ch), () => 0)
			return point < 0x20 ? `\\u${Str.padStart(4, "0")(point.toString(16))}` : ch
		}
	}
}

/** A value as json_build_array spells it. */
const spelled = (v: Value): string => {
	switch (v.kind) {
		case "text":
			return `"${Arr.join(Arr.map(Arr.filter(Str.split("")(v.text), Str.isNonEmpty), escaped), "")}"`
		case "int4":
		case "int8":
			return v.value.toString()
		case "bool":
			return v.value ? "true" : "false"
	}
}

/** An integer's bytes as a jsonb numeric: varlena header, short header, a base-10000 digit each four decimal digits. */
const numericBytes = (n: number | bigint): number =>
	4 + 2 + 2 * Math.ceil(Str.replace("-", "")(n.toString()).length / 4)

/** A value's bytes as a jsonb scalar: a text's raw bytes, an integer's numeric, a boolean's none. */
const jsonbBytes = (v: Value): number => {
	switch (v.kind) {
		case "text":
			return encoder.encode(v.text).length
		case "int4":
		case "int8":
			return numericBytes(v.value)
		case "bool":
			return 0
	}
}

/** The most bytes of one entry's data in its least-row map: its key's text, then its value, `[d, o, [key…]]`. */
const leastData = (row: Row): number =>
	encoder.encode(`[${Arr.join(Arr.map(row.values, spelled), ", ")}]`).length +
	3 +
	(4 + 3 * 4) +
	2 * (numericBytes(row.document) + 3) +
	3 +
	4 +
	Num.sumAll(Arr.map(row.values, (v) => 4 + 3 + jsonbBytes(v)))

/** The most bytes of one entry's data in its credit map: its key's text, then its value after int alignment. */
const entryData = (row: Row): number =>
	encoder.encode(`[${Arr.join(Arr.map(row.values, spelled), ", ")}]`).length + 3 + numericBytes(row.document)

const kindGen: Gen<Kind> = element(["text", "int4", "int8", "bool"] as const)

/** A text of any scalar values, control characters, quotes and backslashes drawn often. */
const textGen: Gen<string> = string(
	oneOf([unicodeScalar, codePoint(0, 0x1f), element(['"', "\\", "é", "\u{1F600}"] as const)]),
	{ min: 0, max: 12 }
)

const valueGen =
	(kind: Kind): Gen<Value> =>
	(source) => {
		switch (kind) {
			case "text":
				return { kind, text: textGen(source) }
			case "int4":
				return { kind, value: BigInt(int(-(2 ** 31), 2 ** 31 - 1)(source)) }
			case "int8":
				return {
					kind,
					value: BigInt(int(-(2 ** 31), 2 ** 31 - 1)(source)) * BigInt(int(-(2 ** 31), 2 ** 31)(source))
				}
			case "bool":
				return { kind, value: int(0, 1)(source) === 1 }
		}
	}

/** A stage's key kinds and its rows. */
const caseGen: Gen<{ readonly kinds: ReadonlyArray<Kind>; readonly rows: ReadonlyArray<Row> }> = (source) => {
	const kinds = array(kindGen, { min: 1, max: 3 })(source)
	const rows = array(
		(s): Row => ({
			values: Arr.map(kinds, (k) => valueGen(k)(s)),
			document: int(0, 2 ** 31 - 1)(s)
		}),
		{ min: 1, max: 8 }
	)(source)
	return { kinds, rows }
}

/** The rows as their stage holds them: each key column's length a row. */
const stagedOf = (kinds: ReadonlyArray<Kind>, rows: ReadonlyArray<Row>): StagedDocument => ({
	document: 0,
	count: rows.length,
	columns: Arr.map(kinds, (_, column) => ({
		length: (at: number) => {
			const value = rows[at]?.values[column]
			return value === undefined ? -1 : stageBytes(value)
		},
		write: () => assert.fail("a key's bytes are counted, never written")
	}))
})

/** Ingest counts a document's keys at no fewer bytes than its credit map entries hold. */
export const aDocumentsKeysTakeNoMoreOfItsCreditMapThanIngestCounts = property.explore(caseGen, {
	needs: {},
	situations: [],
	check: () => (drawn) =>
		Effect.sync(() => {
			const read = Arr.map(drawn.kinds, (_, column) => ({ kind: "column" as const, column }))
			const [first, ...rest] = read
			if (first === undefined) {
				return assert.fail("a key has a column")
			}
			const reads: ReadonlyArray<KeyRead> = [{ key: [first, ...rest], image: [first, ...rest] }]
			const counted = mapBytesOf(stagedOf(drawn.kinds, drawn.rows), reads)
			const credit = Num.sumAll(Arr.map(drawn.rows, entryData))
			const least = Num.sumAll(Arr.map(drawn.rows, leastData))
			assert.ok(
				counted >= credit && counted >= least,
				`ingest counts ${counted} bytes of rows whose credit map entries hold ${credit} and least-row entries ${least}`
			)
		}),
	oracle: {
		kind: "second-implementation",
		name: "PostgreSQL 19.0 json.c escape_json and json_build_array's text, jsonb_util.c convertJsonbScalar's numeric and alignment, restated"
	},
	kept: [
		{
			token: ReplayToken(
				"test/unit/load/credit-map-bytes.test.ts#aDocumentsKeysTakeNoMoreOfItsCreditMapThanIngestCounts:-:3.0.0.0.1.0.0.0.0"
			),
			reason: "a key of three empty texts at document 0: its quotes and separators outweigh its entry's own bytes",
			since: "2026-12-13"
		}
	],
	kills: [
		{
			file: "packages/engine/src/load/ingest.ts",
			original: "const entryBytes = 2 + 3 + (4 + 3 * 4) + 2 * int4Numeric + 3 + 4\n",
			replacement: "const entryBytes = 2 + int4Numeric\n",
			why: "An entry counted as a credit map's alone: a least-row map's value, its array's header and JEntries and its document's and ordinal's numerics, uncounted, so a document of many small keys passes the bound in its least-row map."
		},
		{
			file: "packages/engine/src/load/ingest.ts",
			original: "const imageColumnBytes = 4 + 3 + 2\n",
			replacement: "const imageColumnBytes = 0\n",
			why: "A least-row image column's JEntry and padding uncounted: a document of keys of empty texts passes the bound in its least-row map."
		},
	]
})
