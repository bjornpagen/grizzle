/**
 * Runtime input boundaries (packages/run/src/kit.ts, json.ts):
 * - Text, textNfc, inet, cidr and money inputs holding U+0000 are refused at every input boundary (`kit.encode`,
 *   `kit.copy`, `json.decode`) with `InputRefused` (`fault: "text with no NUL"`), never reaching PostgreSQL `22021`.
 * - `json.decode` refuses unknown properties on closed objects (`record`, `sum`, `page`, `pageBidirectional`,
 *   `dateRange`) with `InputRefused` naming the offending property path, while keeping `firstArm` claims decoding open.
 *
 * Oracle: specification of PostgreSQL UTF-8 NUL rejection and closed JSON Schema objects.
 */

import * as R from "@bjornpagen/grizzle-run"
import { jsonObject } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { array, element, finite, type Gen, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"

type NulFeature = "leading NUL" | "interior NUL" | "trailing NUL" | "clean text"

interface NulInput {
	readonly before: string
	readonly after: string
	readonly withNul: boolean
	readonly kind: "text" | "textNfc" | "inet" | "cidr" | "money"
}

const chunkGen: Gen<string> = (source) =>
	Arr.join(source.draw(array(element(["a", "b", "1", "-", "é"] as const), { min: 0, max: 4 })), "")

const nulGen: Gen<NulInput> = (source) => ({
	before: source.draw(chunkGen),
	after: source.draw(chunkGen),
	withNul: source.draw(element([true, false] as const)),
	kind: source.draw(element(["text", "textNfc", "inet", "cidr", "money"] as const))
})

/**
 * Every text-carrying codec (`text`, `textNfc`, `inet`, `cidr`, `money`) refuses any string containing U+0000 at
 * `kit.encode`, `kit.copy` (for text/textNfc) and `json.decode` with `InputRefused` (`fault: "text with no NUL"`).
 */
export const nulBytesAreRefusedAtEveryTextCodecBoundary = property.explore(nulGen, {
	needs: {},
	situations: ["leading NUL", "interior NUL", "trailing NUL", "clean text"] satisfies ReadonlyArray<
		Reached<NulFeature>
	>,
	check: (_, c: Case<NulFeature>) => (d) =>
		Effect.sync(() => {
			const value = d.withNul ? `${d.before}\u0000${d.after}` : `${d.before}${d.after}`
			if (!d.withNul) {
				c.note("clean text")
			} else if (d.before === "") {
				c.note("leading NUL")
			} else if (d.after === "") {
				c.note("trailing NUL")
			} else {
				c.note("interior NUL")
			}
			const path = ["field"] as const
			const enc = R.kit.encode(256, (k) => {
				switch (d.kind) {
					case "text":
						return k.text(value, 128, path)
					case "textNfc":
						return k.textNfc(value, 128, path)
					case "inet":
						return k.inet(value, path)
					case "cidr":
						return k.cidr(value, path)
					case "money":
						return k.money(value, path)
				}
			})
			const dec = R.json.decode(256, (k) => {
				switch (d.kind) {
					case "text":
						return k.text(value, 128, path)
					case "textNfc":
						return k.textNfc(value, 128, path)
					case "inet":
						return k.inet(value, path)
					case "cidr":
						return k.cidr(value, path)
					case "money":
						return k.money(value, path)
				}
			})
			if (d.withNul) {
				const expected = {
					tag: "InputRefused",
					fault: { path, fault: "text with no NUL" }
				} as const
				assert.deepEqual(enc, expected, `kit.encode ${d.kind} refuses NUL`)
				assert.deepEqual(dec, expected, `json.decode ${d.kind} refuses NUL`)
				if (d.kind === "text" || d.kind === "textNfc") {
					const copied = R.kit.copy(
						[{ rows: [value] }],
						(doc) => doc.rows,
						["rows"],
						256,
						(r, k, p) => [d.kind === "text" ? k.text(r, 128, p) : k.textNfc(r, 128, p)]
					)
					assert.deepEqual(
						copied,
						{
							tag: "InputRefused",
							fault: { path: ["0", "rows", "0"], fault: "text with no NUL" }
						},
						`kit.copy ${d.kind} refuses NUL`
					)
				}
			} else {
				assert.equal(enc.tag, "Encoded", `kit.encode ${d.kind} accepts clean text`)
				assert.equal(dec.tag, "Encoded", `json.decode ${d.kind} accepts clean text`)
			}
		}),
	oracle: {
		kind: "specification",
		name: "PostgreSQL text forbids U+0000; clean NFC text encodes and decodes"
	},
	kept: [],
	kills: [
		{
			file: "packages/run/src/kit.ts",
			original: '\tStr.includes("\\u0000")(value) ? refuse(path, "text with no NUL") : value',
			replacement: "\tvalue",
			why: "NUL byte escapes text/textNfc/inet/cidr/money validation into PostgreSQL 22021."
		}
	]
})

const unknownShapes = [
	"empty-record",
	"flat-record",
	"nested-record",
	"array-of-records",
	"sum-fieldless-arm",
	"sum-slotted-arm",
	"page-top",
	"page-from-first",
	"page-from-after",
	"page-bidirectional-last",
	"date-range"
] as const

/**
 * `json.decode` enforces closed objects (`additionalProperties: false`) across records, nested records, arrays of
 * records, sum arms, page requests (root and `from`), and date ranges, naming the exact unknown property path.
 */
export const jsonDecodeRefusesUnknownPropertiesAcrossEveryClosedObjectShape = property.exhaust(
	finite((source) => ({
		shape: source.draw(element(unknownShapes)),
		extra: `bogus_${source.draw(int(1, 3))}`
	})),
	{
		needs: {},
		situations: [],
		check:
			() =>
			({ shape, extra }) =>
				Effect.sync(() => {
					const decodeFor = (): {
						readonly decoded: R.Encoded<unknown>
						readonly expectedPath: ReadonlyArray<string>
					} => {
						switch (shape) {
							case "empty-record":
								return {
									decoded: R.json.decode(1024, (c) =>
										c.record(jsonObject([[extra, "x"]]), [], () => ({}))
									),
									expectedPath: [extra]
								}
							case "flat-record":
								return {
									decoded: R.json.decode(1024, (c) =>
										c.record(
											jsonObject([
												["id", "a"],
												[extra, "x"]
											]),
											[],
											(o, k) => ({ id: k.text(k.member(o, "id", []), 64, ["id"]) })
										)
									),
									expectedPath: [extra]
								}
							case "nested-record":
								return {
									decoded: R.json.decode(1024, (c) =>
										c.record(
											jsonObject([
												[
													"meta",
													jsonObject([
														["lang", "en"],
														[extra, "x"]
													])
												]
											]),
											[],
											(o, k) => ({
												meta: k.record(k.member(o, "meta", []), ["meta"], (m, kk) => ({
													lang: kk.text(kk.member(m, "lang", ["meta"]), 16, ["meta", "lang"])
												}))
											})
										)
									),
									expectedPath: ["meta", extra]
								}
							case "array-of-records":
								return {
									decoded: R.json.decode(1024, (c) =>
										c.record(
											jsonObject([
												[
													"items",
													R.json.list([
														jsonObject([["id", "a"]]),
														jsonObject([
															["id", "b"],
															[extra, "x"]
														])
													])
												]
											]),
											[],
											(o, k) => ({
												items: k.array(k.member(o, "items", []), ["items"], (e, kk) =>
													kk.record(e, ["items"], (row, kkk) => ({
														id: kkk.text(kkk.member(row, "id", ["items"]), 64, ["items", "id"])
													}))
												)
											})
										)
									),
									expectedPath: ["items", extra]
								}
							case "sum-fieldless-arm":
								return {
									decoded: R.json.decode(1024, (c) =>
										c.sum(
											jsonObject([
												["tag", "free"],
												[extra, "x"]
											]),
											["plan"],
											{ free: () => ({ tag: "free" as const }) }
										)
									),
									expectedPath: ["plan", extra]
								}
							case "sum-slotted-arm":
								return {
									decoded: R.json.decode(1024, (c) =>
										c.sum(
											jsonObject([
												["tag", "paid"],
												["cents", R.json.of.int4(10)],
												[extra, "x"]
											]),
											["plan"],
											{
												paid: (p, k) => ({
													tag: "paid" as const,
													cents: k.int4(k.member(p, "cents", ["plan"]), ["plan", "cents"])
												})
											}
										)
									),
									expectedPath: ["plan", extra]
								}
							case "page-top":
								return {
									decoded: R.json.decode(1024, (c) =>
										c.page(
											jsonObject([
												["input", jsonObject([])],
												["size", R.json.of.int4(10)],
												["from", jsonObject([["tag", "First"]])],
												[extra, "x"]
											]),
											(e, k) => k.record(e, ["input"], () => ({}))
										)
									),
									expectedPath: [extra]
								}
							case "page-from-first":
								return {
									decoded: R.json.decode(1024, (c) =>
										c.page(
											jsonObject([
												["input", jsonObject([])],
												["size", R.json.of.int4(10)],
												[
													"from",
													jsonObject([
														["tag", "First"],
														[extra, "x"]
													])
												]
											]),
											(e, k) => k.record(e, ["input"], () => ({}))
										)
									),
									expectedPath: ["from", extra]
								}
							case "page-from-after":
								return {
									decoded: R.json.decode(1024, (c) =>
										c.page(
											jsonObject([
												["input", jsonObject([])],
												["size", R.json.of.int4(10)],
												[
													"from",
													jsonObject([
														["tag", "After"],
														["cursor", "abc"],
														[extra, "x"]
													])
												]
											]),
											(e, k) => k.record(e, ["input"], () => ({}))
										)
									),
									expectedPath: ["from", extra]
								}
							case "page-bidirectional-last":
								return {
									decoded: R.json.decode(1024, (c) =>
										c.pageBidirectional(
											jsonObject([
												["input", jsonObject([])],
												["size", R.json.of.int4(10)],
												[
													"from",
													jsonObject([
														["tag", "Last"],
														[extra, "x"]
													])
												]
											]),
											(e, k) => k.record(e, ["input"], () => ({}))
										)
									),
									expectedPath: ["from", extra]
								}
							case "date-range":
								return {
									decoded: R.json.decode(1024, (c) =>
										c.dateRange(
											jsonObject([
												["start", "2024-01-01"],
												["end", "2024-01-02"],
												[extra, "x"]
											]),
											["window"]
										)
									),
									expectedPath: ["window", extra]
								}
						}
					}
					const { decoded, expectedPath } = decodeFor()
					assert.deepEqual(
						decoded,
						{ tag: "InputRefused", fault: { path: expectedPath, fault: "unknown property" } },
						`${shape} rejects unknown property ${extra}`
					)
				}),
		show: ({ shape, extra }) => `${shape} (${extra})`,
		oracle: {
			kind: "specification",
			name: "closed object decoding refuses every undeclared key with its path"
		},
		box: "every closed JSON object shape with generated unknown keys",
		kept: [],
		kills: [
			{
				file: "packages/run/src/json.ts",
				original: "\t\tif (!entry.open) {\n\t\t\tcheckClosed(obj, entry.keys, path)\n\t\t}",
				replacement: "\t\tif (false) {\n\t\t\tcheckClosed(obj, entry.keys, path)\n\t\t}",
				why: "Closed records and sums silently ignore unknown properties."
			}
		]
	}
)
