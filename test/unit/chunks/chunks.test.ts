/**
 * The leaf chunks a generated module carries (compiler/lower/chunks), run as the module runs them: their JavaScript
 * text, imported from one module (test/support/chunks.ts). A transaction-time timestamp written as a parameter's text
 * (UTC stated) or as JSON's (no offset) reads back as itself, and read under any UTC offset PostgreSQL prints, shifted
 * by it; a JSON timestamp carrying an offset is refused; a date reads back as itself; and an array, composite or sum
 * literal and a cursor read back as their items, whatever quotes, commas, braces and backslashes the items hold.
 *
 * Oracle: a second implementation each way, each reader against its writer, and for an offset the arithmetic shift in
 * microseconds. PostgreSQL's own texts are the PG19 vectors (test/support/wire-vectors.ts, NEXT-RUN's checker).
 *
 * Features: BC, a year past 9999, before 1970, a fraction, west of UTC, offset seconds, a quote or a comma.
 */
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { array, element, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { bigintOf, callEmitted, emittedTimestamps, stringOf } from "#test/support/chunks.ts"

type TimeFeature =
	| "BC"
	| "a year past 9999"
	| "before 1970"
	| "a fraction"
	| "west of UTC"
	| "offset seconds"

/** PostgreSQL's timestamptz range: 4713-11-24 BC 00:00:00 UTC to 294276-12-31 23:59:59.999999 UTC, in microseconds. */
const earliestMicros = -210_866_803_200_000_000n
const latestMicros = 9_224_318_015_999_999_999n

const spanGen =
	(low: bigint, high: bigint): Gen<bigint> =>
	(source) => {
		const seconds = source.draw(int(Number(low / 1_000_000n), Number(high / 1_000_000n)))
		return BigInt(seconds) * 1_000_000n + BigInt(source.draw(int(0, 999_999)))
	}

/** An moment anywhere in range, weighted to BC, to the common era's four-digit years, and past 9999. */
const microsGen: Gen<bigint> = weighted([
	[2, spanGen(earliestMicros, -62_135_596_800_000_000n)],
	[6, spanGen(-62_135_596_800_000_000n, 253_402_300_799_999_999n)],
	[2, spanGen(253_402_300_800_000_000n, latestMicros)]
])

/** An offset as PostgreSQL prints one: whole hours, minutes or seconds, up to 15:59:59 either way. */
const offsetGen: Gen<number> = (source) => {
	const stride = 60 ** source.draw(int(0, 2))
	const limit = Math.floor(57_599 / stride)
	return source.draw(int(-limit, limit)) * stride
}

const zoneOf = (offset: number): string => {
	const two = (n: number): string => Str.padStart(2, "0")(String(Math.floor(n)))
	const seconds = Math.abs(offset)
	const minutes = seconds % 3600 === 0 && seconds % 60 === 0 ? "" : `:${two((seconds % 3600) / 60)}`
	const rest = seconds % 60 === 0 ? "" : `:${two(seconds % 60)}`
	return `${offset < 0 ? "-" : "+"}${two(seconds / 3600)}${minutes}${rest}`
}

interface DrawnTime {
	readonly micros: bigint
	readonly offset: number
}

const drawnTimeGen: Gen<DrawnTime> = (source) => ({
	micros: source.draw(microsGen),
	offset: source.draw(offsetGen)
})

const { readTimestamp, writeTimestamp, jsonTimestamp, readJsonTimestamp } = emittedTimestamps

/**
 * A timestamp's parameter text (UTC stated) and its JSON text (no offset) read back as itself; the same wall-clock
 * text under an offset reads as the moment shifted by it; JSON refuses a text with an offset.
 */
export const aTimestampWrittenReadsBackAsItselfAndAnOffsetShiftsIt = property.explore(
	drawnTimeGen,
	{
		needs: {},
		situations: [
			"BC",
			"a year past 9999",
			"before 1970",
			"a fraction",
			"west of UTC",
			"offset seconds"
		] satisfies ReadonlyArray<Reached<TimeFeature>>,
		check: (_, c: Case<TimeFeature>) => (d) =>
			Effect.sync(() => {
				const text = writeTimestamp(d.micros)
				assert.equal(readTimestamp(text), d.micros, text)
				const json = jsonTimestamp(d.micros)
				assert.equal(readJsonTimestamp(json), d.micros, json)
				const era = Str.endsWith(" BC")(json) ? " BC" : ""
				const wall = era === "" ? json : Str.slice(0, -3)(json)
				assert.equal(text, `${wall}+00${era}`, "a parameter states UTC before the era")
				assert.throws(() => readJsonTimestamp(text), RangeError, "JSON refuses an offset")
				const zone = zoneOf(d.offset)
				const shifted = d.micros - BigInt(d.offset) * 1_000_000n
				assert.equal(readTimestamp(`${wall}${zone}${era}`), shifted, `${wall}${zone}${era}`)
				const fraction = ((d.micros % 1_000_000n) + 1_000_000n) % 1_000_000n
				assert.equal(
					readTimestamp(`${Str.slice(0, 19 + (wall.length - 26))(wall)}${zone}${era}`),
					shifted - fraction,
					"whole seconds and an offset"
				)
				if (era !== "") {
					c.note("BC")
				}
				if (d.micros >= 253_402_300_800_000_000n) {
					c.note("a year past 9999")
				}
				if (d.micros < 0n) {
					c.note("before 1970")
				}
				if (fraction !== 0n) {
					c.note("a fraction")
				}
				if (d.offset < 0) {
					c.note("west of UTC")
				}
				if (d.offset % 60 !== 0) {
					c.note("offset seconds")
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "each reader against its writer, an offset against the shift in microseconds"
		},
		kept: [],
		kills: [
			{
				file: "compiler/lower/chunks/read-timestamp.ts",
				original: '(sign === "-" ? -1n : 1n)',
				replacement: '(sign === "+" ? -1n : 1n)',
				why: "An offset applied the wrong way reads every non-UTC text an offset's width away from its moment."
			},
			{
				file: "compiler/lower/chunks/read-civil.ts",
				original: 'era === " BC" ? 1n - written : written',
				replacement: 'era === " BC" ? -written : written',
				why: "A BC year read as its negation, not 1 - year, puts every BC moment a year late (PostgreSQL's 1 BC is year 0)."
			},
			{
				file: "compiler/lower/chunks/read-json-timestamp.ts",
				original: "(?:\\.\\d{1,6})?(?: BC)?$/",
				replacement: "(?:\\.\\d{1,6})?(?:[+-]\\d{2})?(?: BC)?$/",
				why: "A JSON reader that admits an offset reads a text as another moment than JSON's form names."
			}
		]
	}
)

/**
 * Days in PostgreSQL's date range, 4713-01-01 BC (Julian day 0) to 5874897-12-31 (Julian day 2147483494), weighted
 * to BC (before 0001-01-01, day -719162) and the common era's four-digit years, which a uniform draw would miss.
 */
const dayGen: Gen<number> = weighted([
	[1, int(-2_440_588, -719_163)],
	[1, int(-719_162, 2_932_896)],
	[1, int(2_932_897, 2_147_483_494 - 2_440_588)]
])

/** A date's text reads back as its day. */
export const aDateWrittenReadsBackAsItself = property.explore(dayGen, {
	needs: {},
	situations: ["BC", "a year past 9999"] satisfies ReadonlyArray<Reached<TimeFeature>>,
	check: (_, c: Case<TimeFeature>) => (days) =>
		Effect.sync(() => {
			const text = stringOf("writeDate", callEmitted("writeDate", [days]))
			assert.equal(callEmitted("readDate", [text]), days, text)
			if (Str.endsWith(" BC")(text)) {
				c.note("BC")
			}
			if (/^\d{5,}-/.test(text)) {
				c.note("a year past 9999")
			}
		}),
	oracle: { kind: "second-implementation", name: "the date reader against its writer" },
	kept: [],
	kills: [
		{
			file: "compiler/lower/chunks/civil-text.ts",
			original: "year > 0n ? year : 1n - year",
			replacement: "year > 0n ? year : -year",
			why: "A BC year printed as the negated astronomical year names the year after it."
		}
	]
})

type ItemFeature = "a quote or a comma" | "a backslash" | "an empty item" | "a NULL slot"

const itemGen: Gen<string> = (source) =>
	Arr.join(
		source.draw(
			array(element(["a", "N", '"', ",", "{", "}", "\\", "(", ")", " ", "é"] as const), {
				min: 0,
				max: 6
			})
		),
		""
	)

interface DrawnItems {
	readonly items: ReadonlyArray<string>
	readonly before: number
	readonly after: number
}

const drawnItemsGen: Gen<DrawnItems> = (source) => ({
	items: source.draw(array(itemGen, { min: 1, max: 4 })),
	before: source.draw(int(0, 3)),
	after: source.draw(int(0, 3))
})

const textsOf = (name: string, value: unknown): ReadonlyArray<string> => {
	if (!Arr.isArray(value)) {
		throw new Error(`${name} answered no array`)
	}
	return Arr.map(value, (v) => stringOf(name, v))
}

/** Fields `from` to `from + count - 1` of a composite's items, read by the emitted itemText. */
const fieldTexts = (items: unknown, from: number, count: number): ReadonlyArray<string> =>
	Arr.map(Arr.take(Arr.range(0, count), count), (i) =>
		stringOf("itemText", callEmitted("itemText", [items, from + i]))
	)

/** An array, composite or sum literal and a cursor read back as their items. */
export const aLiteralAndACursorReadBackAsTheirItems = property.explore(drawnItemsGen, {
	needs: {},
	situations: [
		"a quote or a comma",
		"a backslash",
		"an empty item",
		"a NULL slot"
	] satisfies ReadonlyArray<Reached<ItemFeature>>,
	check: (_, c: Case<ItemFeature>) => (d) =>
		Effect.sync(() => {
			const array = stringOf("arrayLiteral", callEmitted("arrayLiteral", [d.items]))
			assert.deepEqual(
				textsOf("arrayElements", callEmitted("arrayElements", [array])),
				d.items,
				array
			)
			const composite = stringOf("compositeLiteral", callEmitted("compositeLiteral", [d.items]))
			const fields = callEmitted("compositeItems", [composite])
			assert.deepEqual(fieldTexts(fields, 0, d.items.length), d.items, composite)
			const [tag = "", ...rest] = d.items
			const sum = stringOf("sumLiteral", callEmitted("sumLiteral", [tag, d.before, rest, d.after]))
			const slots = callEmitted("compositeItems", [sum])
			assert.equal(callEmitted("itemText", [slots, 0]), tag, sum)
			assert.deepEqual(fieldTexts(slots, 1 + d.before, rest.length), rest, sum)
			if (d.before > 0) {
				assert.throws(
					() => callEmitted("itemText", [slots, 1]),
					RangeError,
					"another arm's slot is NULL"
				)
				c.note("a NULL slot")
			}
			const cursor = stringOf("cursorOf", callEmitted("cursorOf", [d.items]))
			assert.ok(/^[A-Za-z0-9_-]*$/.test(cursor), "a cursor is URL-safe")
			assert.deepEqual(
				textsOf("cursorParts", callEmitted("cursorParts", [cursor])),
				d.items,
				cursor
			)
			if (Arr.some(d.items, (t) => Str.includes('"')(t) || Str.includes(",")(t))) {
				c.note("a quote or a comma")
			}
			if (Arr.some(d.items, Str.includes("\\"))) {
				c.note("a backslash")
			}
			if (Arr.some(d.items, (t) => t === "")) {
				c.note("an empty item")
			}
		}),
	oracle: { kind: "second-implementation", name: "each literal's reader against its writer" },
	kept: [],
	kills: [
		{
			file: "compiler/lower/chunks/quoted-item.ts",
			original: ".replaceAll('\"', '\\\\\"')",
			replacement: "",
			why: "An item's quote left unescaped ends the item early, so the literal reads as other items."
		},
		{
			file: "compiler/lower/chunks/literal-items.ts",
			original: "item === nullWord && !wasQuoted",
			replacement: "item === nullWord",
			why: "A quoted empty text read as NULL loses an empty item of a composite."
		}
	]
})

/** A bigint's emitted readers agree with BigInt on an integer's text. */
export const anIntegerReadsAsItsValue = property.explore(
	(source) =>
		BigInt(source.draw(int(-2_147_483_648, 2_147_483_647))) *
		BigInt(source.draw(int(-4_294_967_296, 4_294_967_296))),
	{
		needs: {},
		situations: [],
		check: () => (n) =>
			Effect.sync(() => {
				assert.equal(bigintOf("readBigInteger", callEmitted("readBigInteger", [n.toString()])), n)
				assert.throws(
					() => callEmitted("readBigInteger", [`${n.toString()}.0`]),
					RangeError,
					"a fraction is no integer"
				)
			}),
		oracle: { kind: "second-implementation", name: "BigInt's reading of the same text" },
		kept: [],
		kills: []
	}
)
