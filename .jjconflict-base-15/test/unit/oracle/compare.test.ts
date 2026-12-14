/**
 * How the oracle reads and compares what the two sides answer (packages/oracle): the event stream of an answer
 * (workload/call.ts eventsOf) and the multiset difference of two catalogs' or states' lines (databases.ts linesDiff).
 *
 * - Property: over drawn lists of events (names and data texts, multi-line data among them), framed as the WHATWG event
 *   stream format frames them, with comments (heartbeats) interleaved and CRLF line ends now and then, the events read
 *   back are the events written, in order. Oracle: the specification, the WHATWG HTML event stream format.
 * - Property: over drawn pairs of line lists, the difference holds, for each line, exactly its surplus copies on the
 *   side that holds more of it, whatever order either list is in. Oracle: a second implementation, counting each
 *   line's copies in a Map.
 *
 * Features: a heartbeat between events, an event of several data lines, CRLF line ends, a line both sides hold
 * different counts of.
 */

import { eventsOf } from "@bjornpagen/grizzle-oracle/call"
import { linesDiff } from "@bjornpagen/grizzle-oracle/databases"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { array, type Gen, int } from "@bjornpagen/testing/gen"
import { assertThat, isSortedBy, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Order, String as Str } from "effect"

type StreamSituation =
	| "a heartbeat between events"
	| "an event of several data lines"
	| "CRLF line ends"

/** An event: a name of letters and data of one to three lines of letters and spaces. */
const word: Gen<string> = (source) =>
	Arr.join(
		Array.from({ length: source.draw(int(1, 6)) }, () =>
			String.fromCodePoint(source.draw(int(0x61, 0x7a)))
		),
		""
	)

const eventGen: Gen<{ readonly event: string; readonly data: string }> = (source) => ({
	event: source.draw(word),
	data: Arr.join(source.draw(array(word, { min: 1, max: 3 })), "\n")
})

const streamGen: Gen<{
	readonly events: ReadonlyArray<{ readonly event: string; readonly data: string }>
	readonly heartbeats: boolean
	readonly crlf: boolean
}> = (source) => ({
	events: source.draw(array(eventGen, { min: 0, max: 6 })),
	heartbeats: source.draw(int(0, 1)) === 1,
	crlf: source.draw(int(0, 1)) === 1
})

/** The events read back from their event stream are the events written, in order. */
export const theEventsOfAStreamAreTheEventsWritten = property.explore(streamGen, {
	needs: {},
	situations: [
		"a heartbeat between events",
		"an event of several data lines",
		"CRLF line ends"
	] satisfies ReadonlyArray<Reached<StreamSituation>>,
	check: (_, c: Case<StreamSituation>) => (k) =>
		Effect.sync(() => {
			const blocks = Arr.map(k.events, (e) => {
				const lines = [
					`event: ${e.event}`,
					...Arr.map(Str.split(e.data, "\n"), (line) => `data: ${line}`)
				]
				if (Str.includes("\n")(e.data)) {
					c.note("an event of several data lines")
				}
				return Arr.join(k.heartbeats ? [": heartbeat", ...lines] : lines, "\n")
			})
			if (k.heartbeats && k.events.length > 0) {
				c.note("a heartbeat between events")
			}
			const text = `${Arr.join(blocks, "\n\n")}\n\n`
			if (k.crlf) {
				c.note("CRLF line ends")
			}
			const read = eventsOf(k.crlf ? Str.replaceAll("\n", "\r\n")(text) : text)
			assert.deepEqual(read, k.events)
		}),
	oracle: { kind: "specification", name: "the WHATWG HTML event stream format" },
	kept: [],
	kills: [
		{
			file: "packages/oracle/src/workload/call.ts",
			original: '\t\t\t\tdata.push(Str.startsWith(" ")(value) ? Str.slice(1)(value) : value)',
			replacement: "\t\t\t\tdata.push(value)",
			why: "A data line keeps the space after its colon, so every event's data reads one space too long."
		}
	]
})

const linesGen: Gen<{ readonly r: ReadonlyArray<string>; readonly c: ReadonlyArray<string> }> = (
	source
) => {
	const line: Gen<string> = (inner) => `line ${String(inner.draw(int(0, 4)))}`
	return {
		r: source.draw(array(line, { min: 0, max: 8 })),
		c: source.draw(array(line, { min: 0, max: 8 }))
	}
}

/** Each line's copies, counted. */
const counts = (lines: ReadonlyArray<string>): ReadonlyMap<string, number> => {
	const out = new Map<string, number>()
	for (const line of lines) {
		out.set(line, (out.get(line) ?? 0) + 1)
	}
	return out
}

/** The surplus copies of each line one side holds over the other. */
const surplus = (
	a: ReadonlyMap<string, number>,
	b: ReadonlyMap<string, number>
): ReadonlyArray<string> =>
	Arr.flatMap([...a.entries()], ([line, n]) =>
		Array.from({ length: Math.max(0, n - (b.get(line) ?? 0)) }, () => line)
	)

/** The difference of two line lists holds each line's surplus copies on the side holding more of it. */
export const theDifferenceOfTwoLineListsIsEachLinesSurplus = property.explore(linesGen, {
	needs: {},
	situations: ["a line both sides hold different counts of"] satisfies ReadonlyArray<
		Reached<"a line both sides hold different counts of">
	>,
	check: (_, c: Case<"a line both sides hold different counts of">) => (k) =>
		Effect.sync(() => {
			const r = counts(k.r)
			const cc = counts(k.c)
			if (Arr.some([...r.keys()], (line) => cc.has(line) && cc.get(line) !== r.get(line))) {
				c.note("a line both sides hold different counts of")
			}
			const diff = linesDiff(Arr.join(k.r, "\n"), Arr.join(k.c, "\n"))
			assertThat(diff.onlyReference, multisetOf(surplus(r, cc)))
			assertThat(diff.onlyCandidate, multisetOf(surplus(cc, r)))
			assertThat(diff.onlyReference, isSortedBy(Order.String))
			assertThat(diff.onlyCandidate, isSortedBy(Order.String))
		}),
	oracle: { kind: "second-implementation", name: "each line's copies counted in a Map" },
	kept: [],
	kills: [
		{
			file: "packages/oracle/src/databases.ts",
			original: "\t\t} else {\n\t\t\ti++\n\t\t\tj++\n\t\t}",
			replacement: "\t\t} else {\n\t\t\ti++\n\t\t}",
			why: "A line both sides hold is consumed on the reference's side alone, so the candidate's copy reads as its surplus."
		}
	]
})
