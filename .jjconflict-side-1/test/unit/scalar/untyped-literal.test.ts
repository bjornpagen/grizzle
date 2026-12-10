/**
 * A literal with no type to adopt, an operand of a term whose type its builder does not know (scalar/literal.ts
 * readUntypedLiteral), is read by the reader a typed literal of its host kind takes (literalDescFor): a number as a
 * float8's, wrapping NaN, the infinities and -0, which canonical JSON writes as none of themselves; a bigint as an
 * int8's; a string as a text's; a range as an integer range's, an object of exactly start and end; a 32-byte array as a
 * SHA-256 digest's. It is read once through hostRead, so a value whose reading throws is refused as untypedLiteral, never
 * escaping as the caller's throw. Before, schema/literal.ts read it apart: -0 travelled as a bare number, whose
 * Description text is 0's; a range read its start and end and dropped any other key; a digest was refused; and a
 * throwing getter escaped raw.
 *
 * The space: a value of each host kind, drawn: any double, its specials among them, and a zero of either sign; a bigint
 * past int8; a string of scalars; a range of integer endpoints, with or without a key beside them; 32 bytes; and a range
 * whose start throws as it is read. Oracle: each one's literal stated apart from the readers (a text's by the typed
 * reader of text), untypedLiteral for the throwing read. Kills: -0 travelling bare; a range of other keys read as its start and end.
 */

import * as Result from "@bjornpagen/grizzle-text/base/result"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import {
	boolean,
	bytes,
	type Gen,
	int,
	map,
	oneOf,
	string,
	unicodeScalar
} from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { bigint, doubleOrSpecial } from "@bjornpagen/testing/values"
import { Array as Arr, Effect, String as Str } from "effect"
import type { ValueFault } from "#compiler/core/errors.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import type { LiteralDesc } from "#compiler/ir/desc.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import { str } from "#compiler/public/text.ts"
import { literalDescFor, readUntypedLiteral } from "#compiler/scalar/literal.ts"
import { describeFieldOrThrow } from "#compiler/scalar/registry.ts"

type Situation =
	| "a number"
	| "-0"
	| "a bigint"
	| "a text"
	| "a range"
	| "a range of another key"
	| "a digest"
	| "a throwing read"

/**
 * A drawn host value, its situation, and the literal it is: stated by the rule here (`stated`), the specification of a
 * number's, a range's, a digest's and a throwing read's literal; or, for a text, the typed reader's of text.
 */
interface Drawn {
	readonly what: Situation
	readonly value: unknown
	readonly literal:
		| { readonly kind: "stated"; readonly literal: Result.Result<LiteralDesc, ValueFault> }
		| { readonly kind: "typed"; readonly type: ScalarType }
}

const stated = (literal: Result.Result<LiteralDesc, ValueFault>): Drawn["literal"] => ({
	kind: "stated",
	literal
})

/** A number's literal by the rule: NaN, the infinities and -0 wrapped, which canonical JSON writes as none of themselves. */
const numberLiteral = (x: number): LiteralDesc =>
	Number.isNaN(x)
		? { float: "NaN" }
		: x === Number.POSITIVE_INFINITY
			? { float: "Infinity" }
			: x === Number.NEGATIVE_INFINITY
				? { float: "-Infinity" }
				: Object.is(x, -0)
					? { float: "-0" }
					: x

/** A digest's text as a literal states it, bytea's hex form: \\x, then two lowercase digits a byte. */
const hexOf = (octets: Uint8Array): string =>
	`\\x${Arr.join(
		Arr.map(Array.from(octets), (b) => Str.padStart(2, "0")(b.toString(16))),
		""
	)}`

const textType = describeFieldOrThrow(
	str.regex("^.*$", "su"),
	SourceLoc("untyped-literal", [])
).scalar

/** A record whose start throws as it is read. */
const throwingRange = (end: number): unknown =>
	Object.defineProperty({ end }, "start", {
		enumerable: true,
		get: () => {
			throw new Error("a caller's getter")
		}
	})

const drawnGen: Gen<Drawn> = oneOf<Drawn>([
	map(doubleOrSpecial(-1e300, 1e300), (value) => ({
		what: Object.is(value, -0) ? "-0" : "a number",
		value,
		literal: stated(Result.ok(numberLiteral(value)))
	})),
	map(boolean, (negative) => ({
		what: negative ? "-0" : "a number",
		value: negative ? -0 : 0,
		literal: stated(Result.ok(negative ? { float: "-0" } : 0))
	})),
	map(bigint(-(2n ** 70n), 2n ** 70n), (value) => ({
		what: "a bigint",
		value,
		literal: stated(Result.ok(value))
	})),
	map(string(unicodeScalar, { min: 0, max: 6 }), (value) => ({
		what: "a text",
		value,
		literal: { kind: "typed", type: textType }
	})),
	map(
		(source) => ({
			start: int(-50, 50)(source),
			end: int(-50, 50)(source),
			extra: boolean(source)
		}),
		({ start, end, extra }) => ({
			what: extra ? "a range of another key" : "a range",
			value: extra ? { start, end, extra: 0 } : { start, end },
			literal: stated(extra ? Result.err("rangeType") : Result.ok({ range: { start, end } }))
		})
	),
	map(bytes({ min: 32, max: 32 }), (value) => ({
		what: "a digest",
		value,
		literal: stated(Result.ok({ sha256: hexOf(value) }))
	})),
	map(int(0, 9), (end) => ({
		what: "a throwing read",
		value: throwingRange(end),
		literal: stated(Result.err("untypedLiteral"))
	}))
])

/** An untyped literal is the literal its host kind's typed reader states, read once, its reading's throw refused. */
export const anUntypedLiteralIsTheLiteralItsHostKindsTypedReaderStatesReadOnceItsReadingsThrowRefused =
	property.explore(drawnGen, {
		needs: {},
		situations: [
			"a number",
			"-0",
			"a bigint",
			"a text",
			"a range",
			"a range of another key",
			"a digest",
			"a throwing read"
		] satisfies ReadonlyArray<Reached<Situation>>,
		check: (_, c: Case<Situation>) => (drawn) =>
			Effect.sync(() => {
				c.note(drawn.what)
				const expected =
					drawn.literal.kind === "typed"
						? literalDescFor(drawn.literal.type, drawn.value)
						: drawn.literal.literal
				assert.deepEqual(readUntypedLiteral(drawn.value), expected, drawn.what)
			}),
		oracle: {
			kind: "specification",
			name: "each host kind's literal stated apart from the readers: a number's, a range's, a digest's and a throwing read's; a text's by the typed reader of text"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/literal.ts",
				original:
					'\t\t\t\t: Object.is(value, -0)\n\t\t\t\t\t? { float: "-0" }\n\t\t\t\t\t: value\n',
				replacement: "\t\t\t\t: value\n",
				why: "-0 travels as a bare number, whose Description text is 0's: an untyped -0 reads back 0."
			},
			{
				file: "packages/engine/src/scalar/literal.ts",
				original:
					'\tif (keys.length !== 2 || !Object.hasOwn(value, "start") || !Object.hasOwn(value, "end")) {\n',
				replacement: '\tif (!Object.hasOwn(value, "start") || !Object.hasOwn(value, "end")) {\n',
				why: "A range of another key is read as its start and end, the other key dropped."
			}
		]
	})
