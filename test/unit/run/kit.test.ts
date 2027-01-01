/**
 * The codec kit's round trips (packages/run/src/kit.ts, wire.ts): a transaction-time timestamp an encoder writes as ISO
 * text reads back, through the timestamp reader, as the same microseconds; a page cursor of key texts reads back as the
 * same texts, whatever quotes, commas, braces and backslashes they hold; a natural is an int8 of at least 0 to the
 * encoder, the JSON reader and the cell reader alike.
 *
 * Oracle: a second implementation each way: the reader against the writer (and the writer's text against
 * JavaScript's Date for the whole-second part).
 *
 * Features: a timestamp before 1970, a leap day, a fraction of a second, a cursor text holding a quote or a comma; a
 * natural at 0, at 2^63 - 1, below 0 and past 2^63 - 1.
 */

import { json, kit, wire } from "@bjornpagen/grizzle-run"
import { jsonArray } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import {
	array,
	bytes,
	codePoint,
	element,
	finite,
	type Gen,
	int,
	weighted
} from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Number as Num, Option, Record as Rec, String as Str } from "effect"

type Feature = "before 1970" | "a leap day" | "a fraction" | "a quote or a comma"

/** The characters an array literal's element quotes: a double quote, a brace, a comma and a backslash. */
const ARRAY_SPECIALS: ReadonlyArray<string> = ['"', "{", "}", ",", "\\"]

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
					k.rows(rows, ["xs"], (row, kk, p) => [kk.textNfc(row, 64, p)])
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

type EnumSetFeature =
	| "empty set"
	| "distinct handles in reversed order"
	| "duplicate handle refused"
	| "foreign or retired handle refused"

interface EnumSetCase {
	readonly live: ReadonlyArray<readonly [number, string]>
	readonly retired: ReadonlyArray<number>
	readonly handles: ReadonlyArray<string>
	readonly kind: EnumSetFeature
}

const enumSetGen: Gen<EnumSetCase> = (source) => {
	const drawn = source.draw(enumCodesOf)
	const liveHandles = Arr.map(drawn.live, ([, h]) => h)
	const kind = source.draw(
		element([
			"empty set",
			"distinct handles in reversed order",
			"duplicate handle refused",
			"foreign or retired handle refused"
		] as const)
	)
	if (kind === "empty set") {
		return { ...drawn, handles: [], kind }
	}
	const picked = Arr.filter(liveHandles, () => source.draw(int(0, 1)) === 1)
	const base = picked.length > 0 ? picked : Arr.take(liveHandles, 1)
	if (kind === "distinct handles in reversed order") {
		return { ...drawn, handles: Arr.reverse(base), kind }
	}
	if (kind === "duplicate handle refused") {
		const dup = base[source.draw(int(0, base.length - 1))] ?? liveHandles[0] ?? "h0"
		return { ...drawn, handles: [...base, dup], kind }
	}
	const bad =
		source.draw(int(0, 1)) === 0
			? `h${drawn.retired[0] ?? 1}`
			: `h${drawn.live.length + drawn.retired.length + source.draw(int(0, 3))}`
	return { ...drawn, handles: [...base, bad], kind }
}

/**
 * An enumeration set encodes distinct live handles in canonical ascending code order across `kit.encode`, `kit.copy`
 * (binary `int2[]` and arm `text[]`), and `json.decode`, refuses duplicate or unknown handles at the offending index,
 * and `kit.handleSetOf` decodes canonical cells while throwing on unsorted, duplicate, NULL or unknown codes.
 */
export const anEnumerationSetEncodesCanonicallyAndRefusesBadHandles = property.explore(enumSetGen, {
	needs: {},
	situations: [
		"empty set",
		"distinct handles in reversed order",
		"duplicate handle refused",
		"foreign or retired handle refused"
	] satisfies ReadonlyArray<Reached<EnumSetFeature>>,
	check: (_, c: Case<EnumSetFeature>) => (r) =>
		Effect.sync(() => {
			c.note(r.kind)
			const codes: Record<string, number> = Rec.fromEntries(
				Arr.map(r.live, ([code, h]): [string, number] => [h, code])
			)
			const names: Record<string, string> = Rec.fromEntries(
				Arr.map(r.live, ([code, h]): [string, string] => [String(code), h])
			)
			const encoded = kit.encode(256, (k) => k.handleSet(r.handles, codes, ["roles"]))
			const copied = kit.copy(
				[{ rows: [{ roles: r.handles }] }],
				(d) => d.rows,
				["rows"],
				256,
				(row, k, path) => [k.handleSet(row.roles, codes, Arr.append(path, "roles"))]
			)
			const copiedText = kit.copy(
				[{ rows: [{ roles: r.handles }] }],
				(d) => d.rows,
				["rows"],
				256,
				(row, k, path) => [k.handleSetText(row.roles, codes, Arr.append(path, "roles"))]
			)
			const decodedJson = json.decode(256, (k) =>
				k.handleSet(jsonArray(r.handles), codes, ["roles"])
			)
			if (r.kind === "empty set" || r.kind === "distinct handles in reversed order") {
				const expectedCodes = Arr.sort(
					Arr.map(r.handles, (h) => codes[h] ?? -1),
					Num.Order
				)
				const expectedHandles = Arr.map(expectedCodes, (code) => names[String(code)] ?? "")
				const expectedLiteral = wire.arrayLiteral(Arr.map(expectedCodes, String))
				assert.deepEqual(
					encoded,
					{ tag: "Encoded", value: expectedLiteral },
					"distinct handles encode as canonical ascending code array literal"
				)
				assert.deepEqual(
					kit.handleSetOf(expectedLiteral, names),
					expectedHandles,
					"canonical literal decodes back in ascending code order"
				)
				assert.deepEqual(
					decodedJson,
					{ tag: "Encoded", value: expectedHandles },
					"JSON set decoder agrees and returns ascending code order"
				)
				assert.equal(copied.tag, "Encoded", "COPY binary int2[] encodes valid set")
				assert.equal(copiedText.tag, "Encoded", "COPY text array literal encodes valid set")
				if (expectedCodes.length >= 2) {
					const reversed = wire.arrayLiteral(Arr.map(Arr.reverse(expectedCodes), String))
					assert.throwsAny(
						() => kit.handleSetOf(reversed, names),
						"unsorted cell is rejected by handleSetOf"
					)
				}
				if (expectedCodes.length >= 1) {
					const firstCode = String(expectedCodes[0] ?? 0)
					assert.throwsAny(
						() => kit.handleSetOf(`{${firstCode},${firstCode}}`, names),
						"duplicate cell is rejected by handleSetOf"
					)
					assert.throwsAny(
						() => kit.handleSetOf(`{${firstCode},NULL}`, names),
						"NULL element cell is rejected by handleSetOf"
					)
				}
				const sparse: Array<string> = []
				sparse.length = 2
				sparse[1] = r.live[0]?.[1] ?? "h0"
				const sparseEncoded = kit.encode(256, (k) => k.handleSet(sparse, codes, ["roles"]))
				assert.equal(
					sparseEncoded.tag,
					"InputRefused",
					"sparse array hole is refused, never skipped"
				)
				if (sparseEncoded.tag === "InputRefused") {
					assert.deepEqual(
						sparseEncoded.fault.path,
						["roles", "0"],
						"sparse hole fault names index 0"
					)
				}
			} else {
				const badIndex = String(r.handles.length - 1)
				assert.equal(encoded.tag, "InputRefused", "bad set is refused by kit.encode")
				if (encoded.tag === "InputRefused") {
					assert.deepEqual(encoded.fault.path, ["roles", badIndex], "encode fault names bad index")
				}
				assert.equal(decodedJson.tag, "InputRefused", "bad set is refused by json.decode")
				if (decodedJson.tag === "InputRefused") {
					assert.deepEqual(
						decodedJson.fault.path,
						["roles", badIndex],
						"json fault names bad index"
					)
				}
				assert.equal(copied.tag, "InputRefused", "bad set is refused by kit.copy handleSet")
				assert.equal(copiedText.tag, "InputRefused", "bad set is refused by kit.copy handleSetText")
			}
		}),
	oracle: {
		kind: "second-implementation",
		name: "sorted unique codebook codes from the generated enumeration"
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

type BackFeature =
	| "no row"
	| "some rows"
	| "a quote, a comma or a brace"
	| "unassigned commit mark 0"

interface BackCase {
	readonly mark: string
	readonly rows: ReadonlyArray<readonly [string, string]>
}

/** A write's commit mark (`0` when unassigned on a no-op write, or a positive `xid8`) and two text columns. */
const backGen: Gen<BackCase> = (source) => ({
	mark: source.draw(int(0, 1)) === 0 ? "0" : String(source.draw(int(3, 1_000_000))),
	rows: source.draw(array((s) => [s.draw(textGen), s.draw(textGen)] as const, { min: 0, max: 5 }))
})

/**
 * A write's read-back rows read back from its call's one row: the commit mark at column 0 (`0` for a no-op write with
 * no assigned `xid8`, or a positive `xid8`), then each column of the read-back an array of its values (as the write
 * function's OUT parameters answer them, array_out's text), and `kit.back(rows, 1, width)` / `kit.backRead` answer the
 * rows themselves, in order, whatever their texts hold.
 */
export const aReadBacksArraysInTheCallsRowReadBackAsItsRows = property.explore(backGen, {
	needs: {},
	situations: [
		"no row",
		"some rows",
		"a quote, a comma or a brace",
		"unassigned commit mark 0"
	] satisfies ReadonlyArray<Reached<BackFeature>>,
	check: (_, c: Case<BackFeature>) => (drawn) =>
		Effect.sync(() => {
			const column = (k: 0 | 1) => wire.arrayLiteral(Arr.map(drawn.rows, (row) => row[k]))
			const callRows: ReadonlyArray<ReadonlyArray<string>> = [[drawn.mark, column(0), column(1)]]
			const expected = Arr.map(drawn.rows, (row) => [row[0], row[1]])
			const answered = kit.back(callRows, 1, 2)
			assert.deepEqual(answered, expected, "the read-back's rows")
			assert.deepEqual(
				kit.backRead(callRows, 1, { width: 2, kids: [] }, (level) => level.rows),
				expected,
				"kit.backRead decodes the read-back's rows regardless of commit mark 0 or positive xid8"
			)
			c.note(drawn.rows.length === 0 ? "no row" : "some rows")
			if (drawn.mark === "0") {
				c.note("unassigned commit mark 0")
			}
			if (
				Arr.some(drawn.rows, (row) =>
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

type ArmCellFeature =
	| "zero elements"
	| "one element"
	| "two or more elements"
	| "a quote, a comma or a brace"

interface ArmCellCase {
	readonly col: number
	readonly elements: ReadonlyArray<string>
}

const armCellGen: Gen<ArmCellCase> = (source) => ({
	col: source.draw(int(0, 2)),
	elements: source.draw(array(textGen, { min: 0, max: 3 }))
})

/**
 * An armed write's scalar field column (`T[]`) holds exactly one element for the winning arm and zero for every other:
 * `kit.armCell` unpacks that single element verbatim and refuses zero elements, two or more elements, or an absent cell
 * with `WireUnreadable`.
 */
export const anArmedWritesFieldCellUnpacksOneElementAndRefusesAnyOtherCount = property.explore(
	armCellGen,
	{
		needs: {},
		situations: [
			"zero elements",
			"one element",
			"two or more elements",
			"a quote, a comma or a brace"
		] satisfies ReadonlyArray<Reached<ArmCellFeature>>,
		check: (_, c: Case<ArmCellFeature>) => (d) =>
			Effect.sync(() => {
				const cell = wire.arrayLiteral(d.elements)
				const row = Arr.makeBy(3, (i) => (i === d.col ? cell : "{}"))
				const [first, ...rest] = d.elements
				if (first !== undefined && rest.length === 0) {
					assert.equal(kit.armCell(row, d.col), first, "single element unpacks verbatim")
					c.note("one element")
					if (Arr.some(ARRAY_SPECIALS, (ch) => Str.includes(ch)(first))) {
						c.note("a quote, a comma or a brace")
					}
				} else {
					assert.throws(
						() => kit.armCell(row, d.col),
						wire.WireUnreadable,
						`refuse ${d.elements.length} elements`
					)
					c.note(d.elements.length === 0 ? "zero elements" : "two or more elements")
				}
				assert.throws(
					() => kit.armCell(row, row.length),
					wire.WireUnreadable,
					"refuse absent cell index"
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the array literal writer against kit.armCell's singleton reader"
		},
		kept: [],
		kills: [
			{
				file: "packages/run/src/kit.ts",
				original:
					"\tif (only === undefined) {\n\t\tthrow wire.unreadable(`an armed write's cell ${i} held 0 elements, not 1`)\n\t}",
				replacement: '\tif (only === undefined) {\n\t\treturn ""\n\t}',
				why: "An empty array cell `{}` (a non-winning arm's column) silently returns empty string instead of throwing WireUnreadable."
			},
			{
				file: "packages/run/src/kit.ts",
				original: "\tif (rest.length > 0) {",
				replacement: "\tif (rest.length > 1) {",
				why: "A two-element array cell silently drops its second element instead of throwing WireUnreadable."
			}
		]
	}
)

/** PostgreSQL 19 daterange_out and range_send, including the ISO era suffix and leap day. */
export const finiteDateRangeFitsThePostgresWire = property.exhaust(
	finite((source) =>
		source.draw(
			element([
				{
					text: '["0001-12-31 BC",0001-01-01)',
					start: -719163,
					end: -719162,
					hex: "0200000004fff4dbf800000004fff4dbf9"
				},
				{
					text: "[2000-01-01,2000-01-02)",
					start: 10957,
					end: 10958,
					hex: "0200000004000000000000000400000001"
				},
				{
					text: "[2024-02-29,2024-03-01)",
					start: 19782,
					end: 19783,
					hex: "020000000400002279000000040000227a"
				}
			])
		)
	),
	{
		needs: {},
		situations: [],
		check:
			() =>
			({ text, start, end, hex }) =>
				Effect.sync(() => {
					const value = { start, end }
					assert.deepEqual(wire.dateRange(text), value, "the cell preserves both days")
					assert.equal(
						wire.writeDateRange(value).toHex(),
						hex,
						"the binary value matches range_send"
					)
					assert.deepEqual(
						kit.encode(17, (c) => c.dateRange(value, [])),
						{ tag: "Encoded", value: text },
						"the text of both finite dates"
					)
					assert.deepEqual(
						json.decode(17, (c) => c.dateRange(json.of.dateRange(value), [])),
						{ tag: "Encoded", value },
						"the ISO JSON endpoints"
					)
					assert.equal(
						kit.encode(16, (c) => c.dateRange(value, [])).tag,
						"InputRefused",
						"charge the complete binary value"
					)
					for (const invalid of [
						{ start, end: start },
						{ start: end, end: start },
						{ start: start + 0.5, end }
					]) {
						assert.equal(
							kit.encode(17, (c) => c.dateRange(invalid, [])).tag,
							"InputRefused",
							"require ordered whole days"
						)
					}
					for (const invalid of [
						"empty",
						"(,)",
						"[2000-01-01,2000-01-02]",
						"[2000-02-30,2000-03-01)",
						"[2000-01-01,2000-01-01)"
					]) {
						assert.throws(
							() => wire.dateRange(invalid),
							wire.WireUnreadable,
							"refuse a noncanonical or empty range"
						)
					}
				}),
		oracle: {
			kind: "specification",
			name: "PostgreSQL 19's canonical daterange output and its binary range_send"
		},
		box: "one day across the BC boundary, at the PostgreSQL epoch and on leap day",
		kept: [],
		kills: []
	}
)

type IntRangeFeature = "negative bounds" | "zero boundary" | "extreme int4" | "extreme int8"

const int4Bounds = [-2_147_483_648, -1, 0, 1, 2_147_483_647] as const
const int8Bounds = [
	-9_223_372_036_854_775_808n,
	-2_147_483_649n,
	-1n,
	0n,
	1n,
	2_147_483_648n,
	9_223_372_036_854_775_807n
] as const

const int4BoundGen: Gen<number> = (source) =>
	source.draw(
		weighted([
			[3, element(int4Bounds)],
			[7, int(-2_147_483_648, 2_147_483_647)]
		])
	)

const int8BoundGen: Gen<bigint> = (source) =>
	source.draw(
		weighted([
			[3, element(int8Bounds)],
			[
				7,
				(s) =>
					(BigInt(s.draw(int(-2_147_483_648, 2_147_483_647))) << 32n) |
					BigInt(s.draw(int(0, 4_294_967_295)))
			]
		])
	)

interface DrawnIntRanges {
	readonly int4: { readonly start: number; readonly end: number }
	readonly int8: { readonly start: bigint; readonly end: bigint }
}

const intRangesGen: Gen<DrawnIntRanges> = (source) => {
	const a4 = source.draw(int4BoundGen)
	const b4 = source.draw(int4BoundGen)
	const lo4 = Math.min(a4, b4)
	const hi4 =
		lo4 === Math.max(a4, b4) ? (lo4 === 2_147_483_647 ? lo4 - 1 : lo4 + 1) : Math.max(a4, b4)
	const int4 = lo4 < hi4 ? { start: lo4, end: hi4 } : { start: hi4, end: lo4 }

	const a8 = source.draw(int8BoundGen)
	const b8 = source.draw(int8BoundGen)
	const lo8 = a8 < b8 ? a8 : b8
	const hi8Raw = a8 < b8 ? b8 : a8
	const hi8 = lo8 === hi8Raw ? (lo8 === 9_223_372_036_854_775_807n ? lo8 - 1n : lo8 + 1n) : hi8Raw
	const int8 = lo8 < hi8 ? { start: lo8, end: hi8 } : { start: hi8, end: lo8 }
	return { int4, int8 }
}

/** `int4Range` and `int8Range` round-trip text, JSON, binary `range_send`, budgets, and invalid refusals. */
export const finiteInt4AndInt8RangesFitThePostgresWire = property.explore(intRangesGen, {
	needs: {},
	situations: [
		"negative bounds",
		"zero boundary",
		"extreme int4",
		"extreme int8"
	] satisfies ReadonlyArray<Reached<IntRangeFeature>>,
	check: (_, c: Case<IntRangeFeature>) => (d) =>
		Effect.sync(() => {
			const i4Text = `[${d.int4.start},${d.int4.end})`
			assert.deepEqual(wire.int4Range(i4Text), d.int4, "int4Range text round-trips")
			assert.deepEqual(
				kit.encode(17, (k) => k.int4Range(d.int4, [])),
				{ tag: "Encoded", value: i4Text },
				"int4Range encodes at 17 bytes"
			)
			assert.equal(
				kit.encode(16, (k) => k.int4Range(d.int4, [])).tag,
				"InputRefused",
				"int4Range charges 17 bytes"
			)
			assert.deepEqual(
				json.decode(17, (k) => k.int4Range(json.of.int4Range(d.int4), [])),
				{ tag: "Encoded", value: d.int4 },
				"int4Range JSON round-trips"
			)
			const bin4 = wire.writeInt4Range(d.int4)
			const dv4 = new DataView(bin4.buffer, bin4.byteOffset, bin4.byteLength)
			assert.equal(bin4.byteLength, 17, "binary int4range is 17 bytes")
			assert.equal(dv4.getUint8(0), 2, "RANGE_LB_INC flag")
			assert.equal(dv4.getInt32(1), 4, "lower length 4")
			assert.equal(dv4.getInt32(5), d.int4.start, "binary lower int4")
			assert.equal(dv4.getInt32(9), 4, "upper length 4")
			assert.equal(dv4.getInt32(13), d.int4.end, "binary upper int4")

			const i8Text = `[${d.int8.start.toString()},${d.int8.end.toString()})`
			assert.deepEqual(wire.int8Range(i8Text), d.int8, "int8Range text round-trips")
			assert.deepEqual(
				kit.encode(25, (k) => k.int8Range(d.int8, [])),
				{ tag: "Encoded", value: i8Text },
				"int8Range encodes at 25 bytes"
			)
			assert.equal(
				kit.encode(24, (k) => k.int8Range(d.int8, [])).tag,
				"InputRefused",
				"int8Range charges 25 bytes"
			)
			assert.deepEqual(
				json.decode(25, (k) => k.int8Range(json.of.int8Range(d.int8), [])),
				{ tag: "Encoded", value: d.int8 },
				"int8Range JSON round-trips"
			)
			const bin8 = wire.writeInt8Range(d.int8)
			const dv8 = new DataView(bin8.buffer, bin8.byteOffset, bin8.byteLength)
			assert.equal(bin8.byteLength, 25, "binary int8range is 25 bytes")
			assert.equal(dv8.getUint8(0), 2, "RANGE_LB_INC flag")
			assert.equal(dv8.getInt32(1), 8, "lower length 8")
			assert.equal(dv8.getBigInt64(5), d.int8.start, "binary lower int8")
			assert.equal(dv8.getInt32(13), 8, "upper length 8")
			assert.equal(dv8.getBigInt64(17), d.int8.end, "binary upper int8")

			assert.equal(
				kit.encode(17, (k) => k.int4Range({ start: d.int4.start, end: d.int4.start }, [])).tag,
				"InputRefused",
				"empty int4Range refused"
			)
			assert.equal(
				kit.encode(17, (k) => k.int4Range({ start: d.int4.end, end: d.int4.start }, [])).tag,
				"InputRefused",
				"inverted int4Range refused"
			)
			assert.equal(
				kit.encode(25, (k) => k.int8Range({ start: d.int8.start, end: d.int8.start }, [])).tag,
				"InputRefused",
				"empty int8Range refused"
			)
			assert.equal(
				kit.encode(25, (k) => k.int8Range({ start: d.int8.end, end: d.int8.start }, [])).tag,
				"InputRefused",
				"inverted int8Range refused"
			)
			for (const bad of [
				"empty",
				"(,)",
				`[${d.int4.start},${d.int4.end}]`,
				`(${d.int4.start},${d.int4.end})`,
				`[${d.int4.start},${d.int4.start})`
			]) {
				assert.throws(() => wire.int4Range(bad), wire.WireUnreadable, `int4Range refuses ${bad}`)
			}
			for (const bad of [
				"empty",
				"(,)",
				`[${d.int8.start.toString()},${d.int8.end.toString()}]`,
				`(${d.int8.start.toString()},${d.int8.end.toString()})`,
				`[${d.int8.start.toString()},${d.int8.start.toString()})`
			]) {
				assert.throws(() => wire.int8Range(bad), wire.WireUnreadable, `int8Range refuses ${bad}`)
			}

			if (d.int4.start < 0 && d.int8.start < 0n) {
				c.note("negative bounds")
			}
			if (d.int4.start === 0 || d.int4.end === 0 || d.int8.start === 0n || d.int8.end === 0n) {
				c.note("zero boundary")
			}
			if (d.int4.start === -2_147_483_648 || d.int4.end === 2_147_483_647) {
				c.note("extreme int4")
			}
			if (
				d.int8.start === -9_223_372_036_854_775_808n ||
				d.int8.end === 9_223_372_036_854_775_807n
			) {
				c.note("extreme int8")
			}
		}),
	oracle: {
		kind: "specification",
		name: "PostgreSQL 19's canonical int4range/int8range text and binary range_send format"
	},
	kept: [],
	kills: []
})

type TsRangeFeature = "BC boundary" | "leap day" | "sub-second fraction" | "whole seconds"

const tsRangeSpecialMicros = [
	-210_866_803_200_000_000n,
	-62_135_596_800_000_001n,
	-62_135_596_800_000_000n,
	0n,
	946_684_800_000_000n,
	946_684_800_500_000n,
	1_709_164_800_000_000n,
	1_709_251_199_999_999n,
	9_224_318_015_999_999_999n
] as const

const tsBoundGen: Gen<bigint> = (source) =>
	source.draw(
		weighted([
			[3, element(tsRangeSpecialMicros)],
			[2, leapGen],
			[5, microsGen]
		])
	)

const tsRangeGen: Gen<{ readonly start: bigint; readonly end: bigint }> = (source) => {
	const a = source.draw(tsBoundGen)
	const b = source.draw(tsBoundGen)
	const lo = a < b ? a : b
	const hiRaw = a < b ? b : a
	const hi = lo === hiRaw ? (lo === 9_224_318_015_999_999_999n ? lo - 1n : lo + 1n) : hiRaw
	return lo < hi ? { start: lo, end: hi } : { start: hi, end: lo }
}

/** `timestampRange` round-trips parameter/cursor text, PG `+00` text, JSON, binary `range_send`, and refusals. */
export const finiteTimestampRangeFitsThePostgresWire = property.explore(tsRangeGen, {
	needs: {},
	situations: [
		"BC boundary",
		"leap day",
		"sub-second fraction",
		"whole seconds"
	] satisfies ReadonlyArray<Reached<TsRangeFeature>>,
	check: (_, c: Case<TsRangeFeature>) => (value) =>
		Effect.sync(() => {
			const encoded = kit.encode(25, (k) => k.timestampRange(value, []))
			assert.equal(encoded.tag, "Encoded", "timestampRange encodes at 25 bytes")
			const text = encoded.tag === "Encoded" ? encoded.value : ""
			assert.deepEqual(wire.timestampRange(text), value, "cursor/parameter text round-trips")
			assert.equal(
				kit.encode(24, (k) => k.timestampRange(value, [])).tag,
				"InputRefused",
				"timestampRange charges 25 bytes"
			)
			assert.deepEqual(
				json.decode(25, (k) => k.timestampRange(json.of.timestampRange(value), [])),
				{ tag: "Encoded", value },
				"timestampRange JSON round-trips"
			)
			const pgEpoch = 946_684_800_000_000n
			const bin = wire.writeTimestampRange(value)
			const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength)
			assert.equal(bin.byteLength, 25, "binary tstzrange is 25 bytes")
			assert.equal(dv.getUint8(0), 2, "RANGE_LB_INC flag")
			assert.equal(dv.getInt32(1), 8, "lower length 8")
			assert.equal(dv.getBigInt64(5), value.start - pgEpoch, "binary lower PG micros")
			assert.equal(dv.getInt32(13), 8, "upper length 8")
			assert.equal(dv.getBigInt64(17), value.end - pgEpoch, "binary upper PG micros")

			assert.equal(
				kit.encode(25, (k) => k.timestampRange({ start: value.start, end: value.start }, [])).tag,
				"InputRefused",
				"empty timestampRange refused"
			)
			assert.equal(
				kit.encode(25, (k) => k.timestampRange({ start: value.end, end: value.start }, [])).tag,
				"InputRefused",
				"inverted timestampRange refused"
			)
			for (const bad of [
				"empty",
				"(,)",
				'["2000-01-01 00:00:00+00","2000-01-02 00:00:00+00"]',
				'("2000-01-01 00:00:00+00","2000-01-02 00:00:00+00")',
				"[2000-01-01 00:00:00+00,2000-01-02 00:00:00+00)",
				'["2000-01-01 00:00:00+02","2000-01-02 00:00:00+00")',
				'["2000-01-01 00:00:00+00","2000-01-01 00:00:00+00")',
				'["-infinity","2000-01-01 00:00:00+00")',
				'["2000-01-01 00:00:00+00","infinity")'
			]) {
				assert.throws(
					() => wire.timestampRange(bad),
					wire.WireUnreadable,
					`tstzrange refuses ${bad}`
				)
			}

			if (value.start < -62_135_596_800_000_000n) {
				c.note("BC boundary")
			}
			if (Str.includes("-02-29 ")(text)) {
				c.note("leap day")
			}
			if (value.start % 1_000_000n !== 0n || value.end % 1_000_000n !== 0n) {
				c.note("sub-second fraction")
			}
			if (value.start % 1_000_000n === 0n || value.end % 1_000_000n === 0n) {
				c.note("whole seconds")
			}
		}),
	oracle: {
		kind: "specification",
		name: "PostgreSQL 19's tstzrange_out and binary range_send format"
	},
	kept: [],
	kills: []
})

type NfcFeature =
	| "pure ASCII"
	| "non-ASCII NFC"
	| "NFD or non-NFC"
	| "lone surrogate"
	| "supplementary code point"

const asciiCharGen: Gen<string> = (source) => String.fromCharCode(source.draw(int(0x00, 0x7f)))

const printableAsciiGen: Gen<string> = (source) => String.fromCharCode(source.draw(int(0x20, 0x7f)))

const boundaryCharGen: Gen<string> = (source) => String.fromCharCode(source.draw(int(0x7c, 0x83)))

const surrogateUnitGen: Gen<string> = (source) =>
	String.fromCharCode(source.draw(int(0xd800, 0xdfff)))

const bmpOrCombiningGen: Gen<string> = weighted([
	[3, printableAsciiGen],
	[3, codePoint(0x80, 0x24f)],
	[4, codePoint(0x300, 0x36f)],
	[2, codePoint(0x1100, 0x11ff)],
	[1, codePoint(0xac00, 0xd7a3)]
])

const supplementaryOrAsciiGen: Gen<string> = weighted([
	[2, printableAsciiGen],
	[3, codePoint(0x10000, 0x1ffff)],
	[3, codePoint(0x1d157, 0x1d165)]
])

const surrogateMixGen: Gen<string> = weighted([
	[3, printableAsciiGen],
	[4, surrogateUnitGen],
	[2, codePoint(0x80, 0x36f)]
])

const nfcTextGen: Gen<string> = (source) =>
	Arr.join(
		source.draw(
			weighted([
				[3, array(asciiCharGen, { min: 0, max: 16 })],
				[2, array(boundaryCharGen, { min: 1, max: 8 })],
				[4, array(bmpOrCombiningGen, { min: 1, max: 8 })],
				[2, array(supplementaryOrAsciiGen, { min: 1, max: 6 })],
				[2, array(surrogateMixGen, { min: 1, max: 6 })]
			])
		),
		""
	)

const hasOnlyAsciiUnits = (text: string): boolean => {
	for (let i = 0; i < text.length; i++) {
		if (Option.exists(Str.charCodeAt(i)(text), (unit) => unit >= 0x80)) {
			return false
		}
	}
	return true
}

const hasSupplementaryScalar = (text: string): boolean => {
	for (const scalar of text) {
		if (Option.exists(Str.codePointAt(0)(scalar), (point) => point > 0xffff)) {
			return true
		}
	}
	return false
}

/**
 * `kit.isNfc` (with its zero-allocation pure ASCII fast-path) agrees 100% with
 * `text.isWellFormed() && text === Str.normalize("NFC")(text)` over pure ASCII, the `0x7f`/`0x80` boundary, BMP and
 * combining marks, Hangul jamo/syllables, NFD/non-NFC sequences, lone surrogates, and supplementary code points; and
 * `kit.encode` / `json.decode` text checks accept or refuse identically (with U+0000 refused first).
 */
export const isNfcWithAsciiFastPathAgreesWithWellFormedNfc = property.explore(nfcTextGen, {
	needs: {},
	situations: [
		"pure ASCII",
		"non-ASCII NFC",
		"NFD or non-NFC",
		"lone surrogate",
		"supplementary code point"
	] satisfies ReadonlyArray<Reached<NfcFeature>>,
	check: (_, c: Case<NfcFeature>) => (text) =>
		Effect.sync(() => {
			const wellFormed = text.isWellFormed()
			const expected = wellFormed && text === Str.normalize("NFC")(text)
			const actual = kit.isNfc(text)
			assert.equal(actual, expected, "kit.isNfc agrees with isWellFormed && normalize('NFC')")
			const encoded = kit.encode(4096, (k) => k.text(text, 4096, ["t"]))
			const decodedJson = json.decode(4096, (k) => k.text(text, 4096, ["t"]))
			if (Str.includes("\u0000")(text)) {
				const nulRefused = {
					tag: "InputRefused",
					fault: { path: ["t"], fault: "text with no NUL" }
				} as const
				assert.deepEqual(encoded, nulRefused, "encoder refuses NUL before NFC check")
				assert.deepEqual(decodedJson, nulRefused, "json decoder refuses NUL before NFC check")
			} else if (expected) {
				assert.deepEqual(encoded, { tag: "Encoded", value: text }, "encoder accepts NFC text")
				assert.deepEqual(
					decodedJson,
					{ tag: "Encoded", value: text },
					"json decoder accepts NFC text"
				)
			} else {
				const nfcRefused = {
					tag: "InputRefused",
					fault: { path: ["t"], fault: "a well-formed NFC text" }
				} as const
				assert.deepEqual(encoded, nfcRefused, "encoder refuses ill-formed or non-NFC text")
				assert.deepEqual(decodedJson, nfcRefused, "json decoder refuses ill-formed or non-NFC text")
			}
			if (hasOnlyAsciiUnits(text)) {
				c.note("pure ASCII")
			} else if (expected) {
				c.note("non-ASCII NFC")
			}
			if (!wellFormed) {
				c.note("lone surrogate")
			} else if (!expected) {
				c.note("NFD or non-NFC")
			}
			if (wellFormed && hasSupplementaryScalar(text)) {
				c.note("supplementary code point")
			}
		}),
	oracle: {
		kind: "specification",
		name: "UAX #15 / ECMAScript text.isWellFormed() && text === text.normalize('NFC')"
	},
	kept: [],
	kills: [
		{
			file: "packages/run/src/kit.ts",
			original:
				"\tutf8Length(text) === text.length || (text.isWellFormed() && text === normalizeNfc(text))",
			replacement:
				"\tutf8Length(text) <= text.length * 2 || (text.isWellFormed() && text === normalizeNfc(text))",
			why: "Relaxing the pure ASCII byte-equality fast-path to allow 2-byte characters lets combining-mark NFD strings bypass normalization and falsely pass isNfc."
		},
		{
			file: "packages/run/src/kit.ts",
			original:
				"\tutf8Length(text) === text.length || (text.isWellFormed() && text === normalizeNfc(text))",
			replacement: "\tutf8Length(text) === text.length || text === normalizeNfc(text)",
			why: "Dropping isWellFormed() lets lone surrogates pass because Unicode NFC normalization leaves lone surrogates unchanged."
		}
	]
})

type WireDecodeFeature =
	| "empty collection"
	| "escaped quotes and backslashes"
	| "doubled quotes"
	| "unicode scalar"
	| "nested sum bytea"
	| "refused malformed cell"

const wireBodyCharGen: Gen<string> = weighted([
	[4, element(["a", "0", ",", '"', "\\", "N", "U", "L", "(", ")", "{", "}"] as const)],
	[1, codePoint(0x80, 0x24f)],
	[1, codePoint(0x1f300, 0x1f64f)]
])

const wireBodyGen: Gen<string> = (source) =>
	Arr.join(source.draw(array(wireBodyCharGen, { min: 0, max: 18 })), "")

const hexAlphabet = [
	"0",
	"1",
	"2",
	"3",
	"4",
	"5",
	"6",
	"7",
	"8",
	"9",
	"a",
	"b",
	"c",
	"d",
	"e",
	"f",
	"A",
	"B",
	"C",
	"D",
	"E",
	"F"
] as const

interface WireDecodeCase {
	readonly rawBody: string
	readonly fields: ReadonlyArray<string>
	readonly blobA: Uint8Array
	readonly blobB: Uint8Array
	readonly hexCase: string
}

const wireDecodeGen: Gen<WireDecodeCase> = (source) => ({
	rawBody: source.draw(wireBodyGen),
	fields: source.draw(
		array(
			(s) =>
				Arr.join(
					s.draw(
						array(
							weighted([
								[5, element(["a", "b", '"', "\\", ",", "(", ")", "{", "}", "NULL"] as const)],
								[1, codePoint(0x80, 0x24f)],
								[1, codePoint(0x1f300, 0x1f64f)]
							]),
							{ min: 0, max: 8 }
						)
					),
					""
				),
			{ min: 0, max: 4 }
		)
	),
	blobA: source.draw(bytes({ min: 0, max: 32 })),
	blobB: source.draw(bytes({ min: 0, max: 32 })),
	hexCase: Arr.join(source.draw(array(element(hexAlphabet), { min: 0, max: 16 })), "")
})

/** Reference char-by-char PostgreSQL composite/array item decoder used as the differential oracle. */
const referenceItems = (
	cell: string,
	open: string,
	close: string,
	nullWord: string
): Option.Option<ReadonlyArray<string>> => {
	if (!Str.startsWith(open)(cell) || !Str.endsWith(close)(cell)) {
		return Option.none()
	}
	const body = Str.slice(1, -1)(cell)
	const out: Array<string> = []
	if (body === "") {
		return Option.some(out)
	}
	let item = ""
	let quoted = false
	let wasQuoted = false
	for (let i = 0; i < body.length; i++) {
		const ch = body[i] ?? ""
		if (quoted) {
			if (ch === "\\") {
				item += body[i + 1] ?? ""
				i++
			} else if (ch === '"' && body[i + 1] === '"') {
				item += '"'
				i++
			} else if (ch === '"') {
				quoted = false
			} else {
				item += ch
			}
		} else if (ch === '"') {
			quoted = true
			wasQuoted = true
		} else if (ch === ",") {
			if (item === nullWord && !wasQuoted) {
				return Option.none()
			}
			out.push(item)
			item = ""
			wasQuoted = false
		} else {
			item += ch
		}
	}
	if (quoted || (item === nullWord && !wasQuoted)) {
		return Option.none()
	}
	out.push(item)
	return Option.some(out)
}

/**
 * `wire.record`, `wire.array`, and `wire.bytea` match the char-by-char PostgreSQL text format oracle and
 * `Uint8Array.fromHex` bit-for-bit across arbitrary escaping, doubled quotes, empty collections, Unicode, nested sum
 * bytea payloads, and malformed cells.
 */
export const wireRecordArrayAndByteaAgreeWithReferenceDecoder = property.explore(wireDecodeGen, {
	needs: {},
	situations: [
		"empty collection",
		"escaped quotes and backslashes",
		"doubled quotes",
		"unicode scalar",
		"nested sum bytea",
		"refused malformed cell"
	] satisfies ReadonlyArray<Reached<WireDecodeFeature>>,
	check: (_, c: Case<WireDecodeFeature>) => (d) =>
		Effect.sync(() => {
			const recordCell = `(${d.rawBody})`
			const arrayCell = `{${d.rawBody}}`
			const refRecord = referenceItems(recordCell, "(", ")", "")
			if (Option.isSome(refRecord)) {
				assert.deepEqual(wire.record(recordCell), refRecord.value, "wire.record matches oracle")
			} else {
				assert.throws(() => wire.record(recordCell), wire.WireUnreadable)
				c.note("refused malformed cell")
			}
			const refArray = referenceItems(arrayCell, "{", "}", "NULL")
			if (Option.isSome(refArray)) {
				assert.deepEqual(wire.array(arrayCell), refArray.value, "wire.array matches oracle")
			} else {
				assert.throws(() => wire.array(arrayCell), wire.WireUnreadable)
				c.note("refused malformed cell")
			}

			assert.deepEqual(
				wire.record(wire.recordLiteral(d.fields)),
				d.fields,
				"recordLiteral round-trips"
			)
			const pgDoubleQuotedRecord = `(${Arr.join(
				Arr.map(d.fields, (f) => `"${Str.replaceAll('"', '""')(Str.replaceAll("\\", "\\\\")(f))}"`),
				","
			)})`
			assert.deepEqual(
				wire.record(pgDoubleQuotedRecord),
				d.fields,
				"PostgreSQL doubled-quote record_out round-trips"
			)
			assert.deepEqual(
				wire.array(wire.arrayLiteral(d.fields)),
				d.fields,
				"arrayLiteral round-trips"
			)
			if (d.fields.length === 0) {
				c.note("empty collection")
			}
			if (Arr.some(d.fields, (f) => Str.includes('"')(f) && Str.includes("\\")(f))) {
				c.note("escaped quotes and backslashes")
			}
			if (Arr.some(d.fields, (f) => Str.includes('"')(f))) {
				c.note("doubled quotes")
			}
			if (Arr.some(d.fields, (f) => !hasOnlyAsciiUnits(f))) {
				c.note("unicode scalar")
			}

			const hexCell = `\\x${d.hexCase}`
			if (d.hexCase.length % 2 === 0) {
				const decoded = wire.bytea(hexCell)
				assert.equal(
					Object.getPrototypeOf(decoded),
					Uint8Array.prototype,
					"wire.bytea returns a plain Uint8Array"
				)
				assert.deepEqual(
					decoded,
					Uint8Array.fromHex(d.hexCase),
					"wire.bytea agrees bit-for-bit with Uint8Array.fromHex"
				)
			} else {
				assert.throws(() => wire.bytea(hexCell), wire.WireUnreadable)
				c.note("refused malformed cell")
			}

			type NestedSum =
				| {
						readonly tag: "made"
						readonly metadata: Uint8Array
						readonly report: Uint8Array
				  }
				| { readonly tag: "owed" }
			const encodeNestedSum = (sumValue: NestedSum) =>
				kit.encode(8192, (k) =>
					k.sumOf(sumValue, { made: 0, owed: 1 }, ["made"], {
						made: (arm, kk) => [
							kk.byteaText(arm.metadata, 4096, "opaque", ["metadata"]),
							kk.byteaText(arm.report, 4096, "opaque", ["report"])
						],
						owed: () => []
					})
				)
			const sumCell = encodeNestedSum({ tag: "made", metadata: d.blobA, report: d.blobB })
			assert.equal(sumCell.tag, "Encoded", "nested sum bytea encodes")
			if (sumCell.tag === "Encoded") {
				const decodedSum = kit.sum(sumCell.value, { "0": "made", "1": "owed" }, ["made"], {
					made: (a) => ({
						tag: "made" as const,
						metadata: wire.bytea(kit.at(a, 0)),
						report: wire.bytea(kit.at(a, 1))
					}),
					owed: () => ({ tag: "owed" as const })
				})
				assert.deepEqual(
					decodedSum,
					{ tag: "made", metadata: d.blobA, report: d.blobB },
					"nested sum bytea round-trips"
				)
				c.note("nested sum bytea")
			}
		}),
	oracle: {
		kind: "second-implementation",
		name: "char-by-char composite/array parser and Uint8Array.fromHex"
	},
	kept: [],
	kills: [
		{
			file: "packages/run/src/wire.ts",
			original: "\t\t\t} else if (stop + 1 < end && cell[stop + 1] === '\"') {",
			replacement: "\t\t\t} else if (false) {",
			why: "Dropping PostgreSQL's doubled-quote escape breaks nested quoted record fields."
		},
		{
			file: "packages/run/src/wire.ts",
			original: "\tif (hex.length % 2 !== 0) {",
			replacement: "\tif (false) {",
			why: "Odd-length hex payloads silently truncate the trailing nibble instead of throwing WireUnreadable."
		}
	]
})
