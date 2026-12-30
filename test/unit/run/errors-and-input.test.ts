/**
 * Runtime error diagnostics and input boundaries (packages/run/src/errors.ts, kit.ts, json.ts):
 * - Every runtime error class exposes a non-empty, deterministic `message` naming its tag and structured facts.
 * - Text, textNfc, inet, cidr and money inputs holding U+0000 are refused at every input boundary (`kit.encode`,
 *   `kit.copy`, `json.decode`) with `InputRefused` (`fault: "text with no NUL"`), never reaching PostgreSQL `22021`.
 * - `json.decode` refuses unknown properties on closed objects (`record`, `sum`, `page`, `pageBidirectional`,
 *   `dateRange`) with `InputRefused` naming the offending property path, while keeping `firstArm` claims decoding open.
 *
 * Oracle: specification of the runtime error contracts, PostgreSQL UTF-8 NUL rejection, and closed JSON Schema objects.
 */

import * as R from "@bjornpagen/grizzle-run"
import { jsonObject } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { array, element, finite, type Gen, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"

const errorTags = [
	"InputRefused-missing",
	"InputRefused-unknown",
	"InputRefused-nul",
	"InputRefused-other",
	"DomainRefused",
	"NotPermitted",
	"OverShare",
	"NoRowFits",
	"Stale",
	"EngineFault",
	"Unavailable",
	"CommitUnknown",
	"Refused-confirmed-one",
	"Refused-confirmed-many",
	"Refused-concurrent",
	"Refused-not-reported"
] as const

type ErrorTag = (typeof errorTags)[number]

/** Constructs one concrete runtime error for `tag` with the expected diagnostic fragments its message must hold. */
const errorFor = (
	tag: ErrorTag
): { readonly error: Error; readonly mustInclude: ReadonlyArray<string> } => {
	switch (tag) {
		case "InputRefused-missing":
			return {
				error: new R.InputRefused({ fault: { path: ["items", "0", "points"], fault: "a member" } }),
				mustInclude: ["InputRefused", "missing required property", "items.0.points"]
			}
		case "InputRefused-unknown":
			return {
				error: new R.InputRefused({ fault: { path: ["extra"], fault: "unknown property" } }),
				mustInclude: ["InputRefused", "unknown property", "extra"]
			}
		case "InputRefused-nul":
			return {
				error: new R.InputRefused({ fault: { path: ["body"], fault: "text with no NUL" } }),
				mustInclude: ["InputRefused", "NUL", "body"]
			}
		case "InputRefused-other":
			return {
				error: new R.InputRefused({ fault: { path: ["count"], fault: "an int4" } }),
				mustInclude: ["InputRefused", "count", "an int4"]
			}
		case "DomainRefused":
			return {
				error: new R.DomainRefused({
					schema: "Blueprint",
					domain: "Points",
					constraint: "Points_predicate"
				}),
				mustInclude: ["DomainRefused", "Blueprint.Points", "Points_predicate"]
			}
		case "NotPermitted":
			return {
				error: new R.NotPermitted(),
				mustInclude: ["NotPermitted"]
			}
		case "OverShare":
			return {
				error: new R.OverShare({ taking: 120, share: 64 }),
				mustInclude: ["OverShare", "120", "64"]
			}
		case "NoRowFits":
			return {
				error: new R.NoRowFits({ along: "items", taking: 80, share: 64 }),
				mustInclude: ["NoRowFits", "items", "80", "64"]
			}
		case "Stale":
			return {
				error: new R.Stale({ reason: "Migrated" }),
				mustInclude: ["Stale", "Migrated"]
			}
		case "EngineFault":
			return {
				error: new R.EngineFault({ sqlstate: "42P01", message: "relation does not exist" }),
				mustInclude: ["relation does not exist"]
			}
		case "Unavailable":
			return {
				error: new R.Unavailable({ retry: "safe", phase: "deadline", detail: "timed out" }),
				mustInclude: ["Unavailable", "deadline", "timed out"]
			}
		case "CommitUnknown":
			return {
				error: new R.CommitUnknown({ retry: "never", phase: "connection" }),
				mustInclude: ["CommitUnknown", "connection", "never"]
			}
		case "Refused-confirmed-one":
			return {
				error: R.refused("Version.superseded", [{ id: "v1" }], (k) =>
					R.json.object([["id", R.json.of.text(k.id)]])
				),
				mustInclude: ["Refused", "Version.superseded", "v1"]
			}
		case "Refused-confirmed-many":
			return {
				error: R.refused("Item.key", [{ id: "i1" }, { id: "i2" }], (k) =>
					R.json.object([["id", R.json.of.text(k.id)]])
				),
				mustInclude: ["Refused", "Item.key", "i1", "+1 more"]
			}
		case "Refused-concurrent":
			return {
				error: new R.Refused({
					constraint: "Item.key",
					violating: { tag: "ConcurrentChange" }
				}),
				mustInclude: ["Refused", "Item.key", "concurrent change"]
			}
		case "Refused-not-reported":
			return {
				error: new R.Refused({
					constraint: "Item.period",
					violating: { tag: "NotReported" }
				}),
				mustInclude: ["Refused", "Item.period"]
			}
	}
}

/** Every runtime error class exposes a non-empty deterministic `message` naming its tag and structured facts. */
export const everyRuntimeErrorExposesAnInformativeNonEmptyMessage = property.exhaust(
	finite((source) => source.draw(element(errorTags))),
	{
		needs: {},
		situations: [],
		check: () => (tag) =>
			Effect.sync(() => {
				const { error, mustInclude } = errorFor(tag)
				assert.ok(error.message.length > 0, `${tag}: error.message is non-empty`)
				for (const fragment of mustInclude) {
					assert.ok(
						Str.includes(fragment)(error.message),
						`${tag}: expected "${error.message}" to include "${fragment}"`
					)
				}
			}),
		show: (tag) => tag,
		oracle: {
			kind: "specification",
			name: "every runtime error class exposes a non-empty message naming its tag and facts"
		},
		box: "every error class and refusal variant in packages/run/src/errors.ts",
		kept: [],
		kills: [
			{
				file: "packages/run/src/errors.ts",
				original: '\t\treturn "NotPermitted: caller is not permitted to run this program"',
				replacement: '\t\treturn ""',
				why: "NotPermitted produces an empty message."
			}
		]
	}
)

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
			const cleanFor = (): string => {
				switch (d.kind) {
					case "inet":
						return "192.0.2.1/24"
					case "cidr":
						return "192.0.2.0/24"
					case "text":
					case "textNfc":
					case "money":
						return `${d.before}${d.after}`
				}
			}
			const value = d.withNul ? `${d.before}\u0000${d.after}` : cleanFor()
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
				const copyKind = d.kind
				if (copyKind !== "money") {
					const copied = R.kit.copy(
						[{ rows: [value] }],
						(doc) => doc.rows,
						["rows"],
						256,
						(r, k, p) => {
							switch (copyKind) {
								case "text":
									return [k.text(r, 128, p)]
								case "textNfc":
									return [k.textNfc(r, 128, p)]
								case "inet":
									return [k.inet(r, p)]
								case "cidr":
									return [k.cidr(r, p)]
							}
						}
					)
					assert.deepEqual(
						copied,
						{
							tag: "InputRefused",
							fault: { path: ["0", "rows", "0"], fault: "text with no NUL" }
						},
						`kit.copy ${copyKind} refuses NUL`
					)
				}
			} else {
				assert.equal(enc.tag, "Encoded", `kit.encode ${d.kind} accepts clean text`)
				assert.equal(dec.tag, "Encoded", `json.decode ${d.kind} accepts clean text`)
				const copyKind = d.kind
				if (copyKind !== "money") {
					const copied = R.kit.copy(
						[{ rows: [value] }],
						(doc) => doc.rows,
						["rows"],
						256,
						(r, k, p) => {
							switch (copyKind) {
								case "text":
									return [k.text(r, 128, p)]
								case "textNfc":
									return [k.textNfc(r, 128, p)]
								case "inet":
									return [k.inet(r, p)]
								case "cidr":
									return [k.cidr(r, p)]
							}
						}
					)
					assert.equal(copied.tag, "Encoded", `kit.copy ${copyKind} accepts clean value`)
				}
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
	"int4-range",
	"int8-range",
	"date-range",
	"timestamp-range"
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
							case "int4-range":
								return {
									decoded: R.json.decode(1024, (c) =>
										c.int4Range(
											jsonObject([
												["start", R.json.of.int4(1)],
												["end", R.json.of.int4(2)],
												[extra, "x"]
											]),
											["band"]
										)
									),
									expectedPath: ["band", extra]
								}
							case "int8-range":
								return {
									decoded: R.json.decode(1024, (c) =>
										c.int8Range(
											jsonObject([
												["start", R.json.of.int8(1n)],
												["end", R.json.of.int8(2n)],
												[extra, "x"]
											]),
											["span"]
										)
									),
									expectedPath: ["span", extra]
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
							case "timestamp-range":
								return {
									decoded: R.json.decode(1024, (c) =>
										c.timestampRange(
											jsonObject([
												["start", "2024-01-01 00:00:00.000000"],
												["end", "2024-01-02 00:00:00.000000"],
												[extra, "x"]
											]),
											["during"]
										)
									),
									expectedPath: ["during", extra]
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
