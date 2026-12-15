/**
 * The codec kit's round trips (packages/run/src/kit.ts, wire.ts): a transaction-time timestamp an encoder writes as ISO
 * text reads back, through the timestamp reader, as the same microseconds; a page cursor of key texts reads back as the
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * same texts, whatever quotes, commas, braces and backslashes they hold.
=======
 * same texts, whatever quotes, commas, braces and backslashes they hold; a natural is an int8 of at least 0 to the
 * encoder, the JSON reader and the cell reader alike.
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
 * same texts, whatever quotes, commas, braces and backslashes they hold; a natural is an int8 of at least 0 to the
 * encoder, the JSON reader and the cell reader alike.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 * same texts, whatever quotes, commas, braces and backslashes they hold; a natural is an int8 of at least 0 to the
 * encoder, the JSON reader and the cell reader alike.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
 * same texts, whatever quotes, commas, braces and backslashes they hold; a natural is an int8 of at least 0 to the
 * encoder, the JSON reader and the cell reader alike.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 *
 * Oracle: a second implementation each way: the reader against the writer (and the writer's text against
 * JavaScript's Date for the whole-second part).
 *
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * Features: a timestamp before 1970, a leap day, a fraction of a second, a cursor text holding a quote or a comma.
 */

import { kit, wire } from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { array, element, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * Features: a timestamp before 1970, a leap day, a fraction of a second, a cursor text holding a quote or a comma; a
 * natural at 0, at 2^63 - 1, below 0 and past 2^63 - 1.
 */

import { json, kit, wire } from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { array, element, finite, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec, String as Str } from "effect"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9

type Feature = "before 1970" | "a leap day" | "a fraction" | "a quote or a comma"

=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

type Feature = "before 1970" | "a leap day" | "a fraction" | "a quote or a comma"

/** The characters an array literal's element quotes: a double quote, a brace, a comma and a backslash. */
const ARRAY_SPECIALS: ReadonlyArray<string> = ['"', "{", "}", ",", "\\"]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** Seconds from 0001-01-01 to 9999-12-31, the years an ISO year field of four digits holds. */
const earliestSeconds = -62_135_596_800
const latestSeconds = 253_402_300_799

const microsGen: Gen<bigint> = (source) => {
	const seconds = source.draw(int(earliestSeconds, latestSeconds))
	return BigInt(seconds) * 1_000_000n + BigInt(source.draw(int(0, 999_999)))
}

/** Leap days' starts, in seconds since the Unix epoch: 1904-02-29, 2000-02-29, 2024-02-29. */
const leapDays = [-2_077_574_400, 951_782_400, 1_709_164_800] as const

const leapGen: Gen<bigint> = (source) =>
	BigInt(source.draw(element(leapDays)) + source.draw(int(0, 86_399))) * 1_000_000n +
	BigInt(source.draw(int(0, 999_999)))

const textGen: Gen<string> = (source) =>
	Arr.join(
		source.draw(
			array(element(["a", "b", '"', ",", "{", "}", "\\", "(", " "] as const), { min: 0, max: 6 })
		),
		""
	)

interface Drawn {
	readonly micros: bigint
	readonly texts: ReadonlyArray<string>
}

const drawnGen: Gen<Drawn> = (source) => ({
	micros: source.draw(
		weighted([
			[1, leapGen],
			[9, microsGen]
		])
	),
	texts: source.draw(array(textGen, { min: 1, max: 3 }))
})

/** A timestamp written as ISO text reads back as itself, and a cursor's texts read back as themselves. */
export const aTimestampWrittenAsIsoTextReadsBackAsItselfAndACursorsTextsReadBackAsThemselves =
	property.explore(drawnGen, {
		needs: {},
		situations: [
			"before 1970",
			"a leap day",
			"a fraction",
			"a quote or a comma"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (d) =>
			Effect.sync(() => {
				const written = kit.encode(64, (k) => k.timestamp(d.micros, []))
				assert.equal(written.tag, "Encoded", "a timestamp in range encodes")
				const text = written.tag === "Encoded" ? written.value : ""
				assert.equal(wire.timestamp(text), d.micros, text)
				if (d.micros < 0n) {
					c.note("before 1970")
				}
				if (Str.includes("-02-29 ")(text)) {
					c.note("a leap day")
				}
				if (d.micros % 1_000_000n !== 0n) {
					c.note("a fraction")
				}
				assert.deepEqual(kit.cursorParts(kit.cursor(d.texts)), d.texts, "a cursor's texts")
				if (Arr.some(d.texts, (t) => Str.includes('"')(t) || Str.includes(",")(t))) {
					c.note("a quote or a comma")
				}
			}),
		oracle: { kind: "second-implementation", name: "each reader against its writer" },
		kept: [],
		kills: []
	})
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

type RowsFeature = "a repeated row" | "distinct rows" | "the repeat far from its first"

/** A relation input's rows: short texts, often repeating one. */
const rowsGen: Gen<ReadonlyArray<string>> = (source) =>
	source.draw(
		array(element(["a", "b", "c", "d", "e", "f", 'g"', "h,"] as const), { min: 0, max: 8 })
	)

/**
 * A relation input is a set: an encoder refuses the first row equal to an earlier one at its index, naming the earlier,
 * and encodes rows that are all distinct; a load's COPY stream refuses the same rows at the same index of their document,
 * and streams the same distinct rows in two documents (two documents' rows, which the load's laws judge).
 */
export const aRelationInputRefusesItsFirstRepeatedRowAndEncodesDistinctRows = property.explore(
	rowsGen,
	{
		needs: {},
		situations: [
			"a repeated row",
			"distinct rows",
			"the repeat far from its first"
		] satisfies ReadonlyArray<Reached<RowsFeature>>,
		check: (_, c: Case<RowsFeature>) => (rows) =>
			Effect.sync(() => {
				const firstAt = new Map<string, number>()
				const repeat = Arr.findFirstIndex(rows, (row, i) => {
					const earlier = firstAt.get(row)
					if (earlier === undefined) {
						firstAt.set(row, i)
						return false
					}
					return true
				})
				const encoded = kit.encode(4096, (k) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
					k.columns(rows, ["xs"], 1, (row, kk, p) => [kk.textNfc(row, 64, p)])
=======
					k.rows(rows, ["xs"], (row, kk, p) => [kk.textNfc(row, 64, p)])
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
					k.rows(rows, ["xs"], (row, kk, p) => [kk.textNfc(row, 64, p)])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				)
				const copied = kit.copy(
					[rows, rows],
					(d) => d,
					["xs"],
					4096,
					(row, kk, p) => [kk.textNfc(row, 64, p)]
				)
				if (repeat._tag === "Some") {
					const later = repeat.value
					const first = firstAt.get(rows[later] ?? "") ?? -1
					c.note("a repeated row")
					if (later - first > 2) {
						c.note("the repeat far from its first")
					}
					const fault = {
						path: ["xs", String(later)],
						fault: `a row equal to row ${first} (a relation input is a set)`
					}
					assert.deepEqual(
						encoded,
						{ tag: "InputRefused", fault },
						"the encoder refuses the first repeat"
					)
					assert.deepEqual(
						copied,
						{ tag: "InputRefused", fault: { ...fault, path: ["0", ...fault.path] } },
						"the COPY stream refuses the first repeat of its first document"
					)
				} else {
					c.note("distinct rows")
					assert.equal(encoded.tag, "Encoded", "distinct rows encode")
					assert.equal(
						copied.tag,
						"Encoded",
						"distinct rows stream, the same rows in two documents too"
					)
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "the first index whose row a map of earlier rows holds"
		},
		kept: [],
		kills: []
	}
)

type EnumFeature = "a live handle" | "a retired code" | "a foreign handle"

/** An enumerated type of up to six codes, some retired, and a handle or code drawn from it or outside it. */
interface EnumCase {
	readonly live: ReadonlyArray<readonly [number, string]>
	readonly retired: ReadonlyArray<number>
	readonly pick: number
}

/** An enumerated type of three to six codes, the first live and the second retired, the rest either. */
const enumCodesOf: Gen<Omit<EnumCase, "pick">> = (source) => {
	const rest = source.draw(array(element([true, false] as const), { min: 1, max: 4 }))
	const flags = [true, false, ...rest]
	return {
		live: Arr.flatMap(flags, (isLive, code) => (isLive ? [[code, `h${code}`] as const] : [])),
		retired: Arr.flatMap(flags, (isLive, code) => (isLive ? [] : [code]))
	}
}

const enumGen: Gen<EnumCase> = (source) => {
	const drawn = source.draw(enumCodesOf)
	const codes = drawn.live.length + drawn.retired.length
	const which = source.draw(int(0, 3))
	const at = source.draw(int(0, codes + 2))
	const live = drawn.live[at % drawn.live.length]?.[0] ?? 0
	const retired = drawn.retired[at % drawn.retired.length] ?? 1
	return { ...drawn, pick: which < 2 ? live : which === 2 ? retired : codes + (at % 3) }
}

/**
 * An enumeration's handle crosses the wire by its enumeration code: an encoder writes a live handle's code and refuses any
 * other text, the decoder reads a live code's handle, and a retired or unknown code is a defect, never a handle.
 */
export const anEnumerationsHandleIsItsLiveCodeAndNoOther = property.explore(enumGen, {
	needs: {},
	situations: ["a live handle", "a retired code", "a foreign handle"] satisfies ReadonlyArray<
		Reached<EnumFeature>
	>,
	check: (_, c: Case<EnumFeature>) => (r) =>
		Effect.sync(() => {
			const codes: Record<string, number> = Rec.fromEntries(
				Arr.map(r.live, ([code, h]): [string, number] => [h, code])
			)
			const names: Record<string, string> = Rec.fromEntries(
				Arr.map(r.live, ([code, h]): [string, string] => [String(code), h])
			)
			const handle = `h${r.pick}`
			const encoded = kit.encode(64, (k) => k.handle(handle, codes, ["kind"]))
			const live = Arr.some(r.live, ([code]) => code === r.pick)
			if (live) {
				c.note("a live handle")
				assert.deepEqual(
					encoded,
					{ tag: "Encoded", value: String(r.pick) },
					"a live handle encodes as its code"
				)
				assert.equal(kit.handleOf(String(r.pick), names), handle, "its code decodes as the handle")
			} else {
				c.note(Arr.contains(r.retired, r.pick) ? "a retired code" : "a foreign handle")
				assert.deepEqual(
					encoded,
					{
						tag: "InputRefused",
						fault: { path: ["kind"], fault: "one of its enumeration's handles" }
					},
					"a handle no live code holds is refused"
				)
				assert.throwsAny(
					() => kit.handleOf(String(r.pick), names),
					"a code no live handle holds is a defect"
				)
			}
		}),
	oracle: {
		kind: "second-implementation",
		name: "the enumerated type's live codes as a list of pairs"
	},
	kept: [],
	kills: []
})

type NaturalFeature = "zero" | "the largest int8" | "a negative" | "past the largest int8"

/** An integer near a natural's edges (0, 2^63) or anywhere in or past the int8 range. */
const naturalGen: Gen<bigint> = (source) =>
	source.draw(
		weighted([
			[3, (s) => BigInt(s.draw(int(-2, 2)))],
			[3, (s) => 2n ** 63n + BigInt(s.draw(int(-2, 1)))],
			[4, (s) => BigInt(s.draw(int(-1_000_000, 1_000_000))) * 2n ** 43n]
		])
	)

/**
 * A natural is an int8 of at least 0: an encoder writes it as its decimal text and refuses a negative or a value past
 * the int8 range before any call, the JSON reader agrees with the encoder, and a cell reads back as the value, a
 * negative cell a defect.
 */
export const aNaturalIsAnInt8OfAtLeastZeroAndNoOther = property.explore(naturalGen, {
	needs: {},
	situations: [
		"zero",
		"the largest int8",
		"a negative",
		"past the largest int8"
	] satisfies ReadonlyArray<Reached<NaturalFeature>>,
	check: (_, c: Case<NaturalFeature>) => (n) =>
		Effect.sync(() => {
			const natural = n >= 0n && n <= 9_223_372_036_854_775_807n
			if (n === 0n) {
				c.note("zero")
			}
			if (n === 9_223_372_036_854_775_807n) {
				c.note("the largest int8")
			}
			if (n < 0n) {
				c.note("a negative")
			}
			if (n > 9_223_372_036_854_775_807n) {
				c.note("past the largest int8")
			}
			const encoded = kit.encode(64, (k) => k.natural(n, ["n"]))
			const read = json.decode(64, (k) => k.natural(json.of.natural(n), ["n"]))
			if (natural) {
				assert.deepEqual(
					encoded,
					{ tag: "Encoded", value: n.toString() },
					"a natural encodes as its text"
				)
				assert.deepEqual(read, { tag: "Encoded", value: n }, "the JSON reader takes it")
				assert.equal(wire.natural(n.toString()), n, "its cell reads back as itself")
			} else {
				const refused = {
					tag: "InputRefused",
					fault: { path: ["n"], fault: "a natural, at least 0" }
				} as const
				assert.deepEqual(encoded, refused, "the encoder refuses it")
				assert.deepEqual(read, refused, "the JSON reader refuses it")
				if (n < 0n) {
					assert.throwsAny(() => wire.natural(n.toString()), "a negative cell is a defect")
				}
			}
		}),
	oracle: {
		kind: "second-implementation",
		name: "the definition, 0 <= n <= 2^63 - 1, as bigint bounds"
	},
	kept: [],
	kills: []
})

/** Texts no date or timestamp is: each a form PostgreSQL never prints and the JSON reader must not normalize. */
const notDates = [
	"2025-02-29",
	"2024/12/31",
	"2024-01-01wrong",
	"2024-13-01",
	"0000-01-01",
	"4714-11-23 BC",
	"5874898-01-01",
	"24-01-01"
] as const
const notTimestamps = [
	"1970-01-01 00:00:00.1234567",
	"1970-01-01 00:00:00.123456+00",
	"1970-01-01 00:00:00+01",
	"1970-01-01 24:00:00",
	"1970-01-01 00:60:00",
	"1970-01-01 00:00:60",
	"294277-01-01 00:00:00",
	"4714-11-23 23:59:59.999999 BC"
] as const

type RefusedFeature = "a date" | "a timestamp"

/**
 * A JSON date or timestamp is exactly a finite PostgreSQL value's ISO text: an impossible day, another separator,
 * trailing text, a year of fewer than four digits or zero, a seventh fractional digit, an offset, an hour of 24, a
 * minute or second of 60, and a value past either end are refused, never normalized into a nearby value.
 */
export const aJsonDateOrTimestampIsExactlyAFiniteValuesIsoText = property.exhaust(
	finite((source) =>
		source.draw(
			element([
				...Arr.map(notDates, (t) => ({ kind: "a date" as const, text: t })),
				...Arr.map(notTimestamps, (t) => ({ kind: "a timestamp" as const, text: t }))
			])
		)
	),
	{
		needs: {},
		situations: ["a date", "a timestamp"] satisfies ReadonlyArray<Reached<RefusedFeature>>,
		check: (_, c: Case<RefusedFeature>) => (d) =>
			Effect.sync(() => {
				const read =
					d.kind === "a date"
						? json.decode(64, (k) => k.date(d.text, ["at"]))
						: json.decode(64, (k) => k.timestamp(d.text, ["at"]))
				assert.equal(read.tag, "InputRefused", `${d.text} is refused`)
				c.note(d.kind)
			}),
		oracle: {
			kind: "specification",
			name: "PostgreSQL 19's finite date and timestamp range and its ISO output form"
		},
		box: "eight texts no finite date is and eight no finite timestamp is",
		kept: [],
		kills: [
			{
				file: "packages/run/src/calendar.ts",
				original:
					'	if (Option.isNone(days) || hour >= "24" || minute >= "60" || second >= "60") {',
				replacement: "	if (Option.isNone(days)) {",
				why: "An hour of 24 or a minute or second of 60 is read as the next day, minute or hour instead of refused."
			},
			{
				file: "packages/run/src/calendar.ts",
				original:
					"	return Num.between({ minimum: firstDay, maximum: lastDay })(days) && dateOf(days) === text",
				replacement: "	return Num.between({ minimum: firstDay, maximum: lastDay })(days)",
				why: "A date past its month's end, such as 2025-02-29, is normalized to the next month's day instead of refused."
			}
		]
	}
)

type BackFeature = "no row" | "some rows" | "a quote, a comma or a brace"

/** A read-back's rows of two text columns, some holding the characters an array literal quotes. */
const backGen: Gen<ReadonlyArray<readonly [string, string]>> = (source) =>
	source.draw(array((s) => [s.draw(textGen), s.draw(textGen)] as const, { min: 0, max: 5 }))

/**
 * A write's read-back rows read back from its call's one row: the commit mark at column 0, then each column of the
 * read-back an array of its values (as the write function's OUT parameters answer them, array_out's text), and
 * kit.back(rows, 1, width) answers the rows themselves, in order, whatever their texts hold.
 */
export const aReadBacksArraysInTheCallsRowReadBackAsItsRows = property.explore(backGen, {
	needs: {},
	situations: ["no row", "some rows", "a quote, a comma or a brace"] satisfies ReadonlyArray<
		Reached<BackFeature>
	>,
	check: (_, c: Case<BackFeature>) => (rows) =>
		Effect.sync(() => {
			const column = (k: 0 | 1) => wire.arrayLiteral(Arr.map(rows, (row) => row[k]))
			const answered = kit.back([["42", column(0), column(1)]], 1, 2)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			assert.deepEqual(answered, Arr.map(rows, (row) => [row[0], row[1]]), "the read-back's rows")
			c.note(rows.length === 0 ? "no row" : "some rows")
			if (Arr.some(rows, (row) => Arr.some(row, (t) => /["{},\\]/.test(t)))) {
				c.note("a quote, a comma or a brace")
			}
		}),
	oracle: { kind: "second-implementation", name: "the array literal writer against kit.back's reader" },
	kept: [],
	kills: []
})
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			assert.deepEqual(
				answered,
				Arr.map(rows, (row) => [row[0], row[1]]),
				"the read-back's rows"
			)
			c.note(rows.length === 0 ? "no row" : "some rows")
			if (
				Arr.some(rows, (row) =>
					Arr.some(row, (t) => Arr.some(ARRAY_SPECIALS, (ch) => Str.includes(ch)(t)))
				)
			) {
				c.note("a quote, a comma or a brace")
			}
		}),
	oracle: {
		kind: "second-implementation",
		name: "the array literal writer against kit.back's reader"
	},
	kept: [],
	kills: []
})
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
