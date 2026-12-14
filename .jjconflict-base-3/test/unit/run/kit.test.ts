/**
 * The codec kit's round trips (packages/run/src/kit.ts, wire.ts): a transaction-time timestamp an encoder writes as ISO
 * text reads back, through the timestamp reader, as the same microseconds; a page cursor of key texts reads back as the
 * same texts, whatever quotes, commas, braces and backslashes they hold.
 *
 * Oracle: a second implementation each way: the reader against the writer (and the writer's text against
 * JavaScript's Date for the whole-second part).
 *
 * Features: a timestamp before 1970, a leap day, a fraction of a second, a cursor text holding a quote or a comma.
 */

import { kit, wire } from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { array, element, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"

type Feature = "before 1970" | "a leap day" | "a fraction" | "a quote or a comma"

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
 * and encodes rows that are all distinct; a load's COPY stream refuses the same rows at the same index.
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
				const copied = kit.copy(rows, ["xs"], 4096, (row, kk) => [kk.textNfc(row, 64, ["xs"])])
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
						{ tag: "InputRefused", fault },
						"the COPY stream refuses the first repeat"
					)
				} else {
					c.note("distinct rows")
					assert.equal(encoded.tag, "Encoded", "distinct rows encode")
					assert.equal(copied.tag, "Encoded", "distinct rows stream")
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
