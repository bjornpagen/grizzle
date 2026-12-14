/**
 * The codec kit's round trips (packages/run/src/kit.ts, wire.ts): a transaction-time timestamp an encoder writes as ISO
 * text reads back, through the timestamp reader, as the same microseconds; a page cursor of key texts reads back as the
 * same texts, whatever quotes, commas, braces and backslashes they hold.
 *
 * Oracle: the reader against the writer and the arithmetic shift in microseconds when a UTC offset is supplied.
 *
 * Features: a timestamp before 1970, a leap day, a fraction, a westward offset, offset seconds, a quote or a comma.
 */

import { json, kit, wire } from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { array, element, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"

type Feature =
	| "before 1970"
	| "a leap day"
	| "a fraction"
	| "west of UTC"
	| "offset seconds"
	| "a quote or a comma"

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
	readonly offset: number
	readonly texts: ReadonlyArray<string>
}

/** PostgreSQL prints whole hours, adding minutes and seconds only as needed. */
const offsetGen: Gen<number> = (source) => {
	const grainSeconds = 60 ** source.draw(int(0, 2))
	const limit = Math.floor(57_599 / grainSeconds)
	return source.draw(int(-limit, limit)) * grainSeconds
}

const zoneOf = (offset: number): string => {
	const part = (n: number): string => Str.padStart(2, "0")(String(Math.floor(n)))
	const seconds = Math.abs(offset)
	const minutesPart = seconds % 3600 === 0 ? "" : `:${part((seconds % 3600) / 60)}`
	const secondsPart = seconds % 60 === 0 ? "" : `:${part(seconds % 60)}`
	return `${offset < 0 ? "-" : "+"}${part(seconds / 3600)}${minutesPart}${secondsPart}`
}

const drawnGen: Gen<Drawn> = (source) => ({
	micros: source.draw(
		weighted([
			[1, leapGen],
			[9, microsGen]
		])
	),
	offset: source.draw(offsetGen),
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
			"west of UTC",
			"offset seconds",
			"a quote or a comma"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (d) =>
			Effect.sync(() => {
				const written = kit.encode(64, (k) => k.timestamp(d.micros, []))
				assert.equal(written.tag, "Encoded", "a timestamp in range encodes")
				const text = written.tag === "Encoded" ? written.value : ""
				assert.equal(wire.timestamp(text), d.micros, text)
				const local = Str.slice(0, -3)(text)
				assert.equal(text, `${local}+00`, "SQL states UTC explicitly")
				assert.equal(json.of.timestamp(d.micros), local, "JSON uses zone-free UTC")
				assert.equal(
					json.decode(64, (k) => k.timestamp(text, [])).tag,
					"InputRefused",
					"JSON excludes offsets"
				)
				const zone = zoneOf(d.offset)
				const shifted = d.micros - BigInt(d.offset) * 1_000_000n
				const fraction = ((d.micros % 1_000_000n) + 1_000_000n) % 1_000_000n
				assert.equal(wire.timestamp(local + zone), shifted, "a fraction and an offset")
				assert.equal(
					wire.timestamp(Str.slice(0, 19)(local) + zone),
					shifted - fraction,
					"whole seconds and an offset"
				)
				if (d.offset < 0) {
					c.note("west of UTC")
				}
				if (d.offset % 60 !== 0) {
					c.note("offset seconds")
				}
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
