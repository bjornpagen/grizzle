/**
 * Lock-table footprint accounting (`packages/run/src/locks.ts`):
 * - `entriesOf`, `admit`, `admitDocuments`, and `pack` account for distinct lock keys per lock group across rows,
 *   sibling relation inputs, and staged load documents (matching PostgreSQL's `SELECT DISTINCT ON (__k.__id)`),
 *   while remaining 100% backward-compatible with legacy footprints omitting `groups`.
 * - Composite keys and every Grizzle host value type (string, number including -0/NaN, bigint, boolean, Uint8Array /
 *   Sha256, nested sum objects regardless of key insertion order, and ranges) deduplicate equal keys without ever
 *   colliding distinct keys.
 * - `pack` splits batches greedily in input order so every chunk fits `share` under `entriesOf` / `admit`, or refuses
 *   `NoRowFits` when a single row exceeds `share`.
 *
 * Oracle: independent reference distinct-key counting over PostgreSQL's single-transaction union semantics.
 */
import {
	admit,
	admitDocuments,
	entriesOf,
	type LockFootprint,
	pack,
	Sha256
} from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { array, boolean, element, finite, type Gen, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Exit, Result } from "effect"

const BUNDLE_TABLES = [
	"t01",
	"t02",
	"t03",
	"t04",
	"t05",
	"t06",
	"t07",
	"t08",
	"t09",
	"t10",
	"t11",
	"t12",
	"t13",
	"t14",
	"t15",
	"t16",
	"t17"
] as const

type BundleTable = (typeof BUNDLE_TABLES)[number]

interface StudentRow {
	readonly studentId: string
	readonly seq: number
}

type BundleDoc = { readonly [K in BundleTable]: ReadonlyArray<StudentRow> }

const bundleFootprint: LockFootprint<BundleDoc> = {
	fixed: 6,
	perRow: Arr.map(BUNDLE_TABLES, (input) => ({ input, entries: 1 })),
	groups: [Arr.map(BUNDLE_TABLES, (input) => ({ input, fields: ["studentId"] }))]
}

const makeBundleDoc = (studentIds: ReadonlyArray<string>, rowsPerStudent: number): BundleDoc => {
	const rows: Array<StudentRow> = []
	let seq = 0
	for (const studentId of studentIds) {
		for (let i = 0; i < rowsPerStudent; i++) {
			rows.push({ studentId, seq: seq++ })
		}
	}
	return {
		t01: rows,
		t02: rows,
		t03: rows,
		t04: rows,
		t05: rows,
		t06: rows,
		t07: rows,
		t08: rows,
		t09: rows,
		t10: rows,
		t11: rows,
		t12: rows,
		t13: rows,
		t14: rows,
		t15: rows,
		t16: rows,
		t17: rows
	}
}

type BundleScenario =
	| "1 student x 120 rows across 17 tables fits"
	| "500 students x 10 rows across 17 tables fits"
	| "1100 distinct students refused OverShare"
	| "10 documents sharing 5 students across 17 tables fits"
	| "10 documents with 1500 disjoint students refused OverShare"

const bundleScenarios = [
	"1 student x 120 rows across 17 tables fits",
	"500 students x 10 rows across 17 tables fits",
	"1100 distinct students refused OverShare",
	"10 documents sharing 5 students across 17 tables fits",
	"10 documents with 1500 disjoint students refused OverShare"
] as const

/** A 17-table loadD4SittingBundle-shaped footprint deduplicates shared student locks across tables and documents. */
export const multiTableBatchFieldLoaderDeduplicatesSharedStudentLocks = property.exhaust(
	finite((source) => source.draw(element(bundleScenarios))),
	{
		box: "17-table StudentLockGroup footprint across single-call and multi-document loads",
		needs: {},
		situations: bundleScenarios satisfies ReadonlyArray<Reached<BundleScenario>>,
		check: (_, c: Case<BundleScenario>) => (scenario) =>
			Effect.sync(() => {
				c.note(scenario)
				const share = 1024
				switch (scenario) {
					case "1 student x 120 rows across 17 tables fits": {
						const doc = makeBundleDoc(["student-1"], 120)
						assert.equal(entriesOf(bundleFootprint, doc), 7, "6 fixed + 1 distinct student")
						const admitted = Effect.runSyncExit(admit(bundleFootprint, share, doc))
						assert.equal(Exit.isSuccess(admitted), true, "single-student bundle admitted")
						const loaded = Effect.runSyncExit(admitDocuments(bundleFootprint, share, [doc]))
						assert.equal(Exit.isSuccess(loaded), true, "single-student load admitted")
						const packed = pack(bundleFootprint, share, doc, "t01")
						assert.equal(Result.isSuccess(packed), true, "pack succeeds")
						if (Result.isSuccess(packed)) {
							assert.equal(packed.success.length, 1, "entire batch fits in 1 call")
						}
						break
					}
					case "500 students x 10 rows across 17 tables fits": {
						const students = Array.from({ length: 500 }, (_, i) => `student-${i}`)
						const doc = makeBundleDoc(students, 10)
						assert.equal(entriesOf(bundleFootprint, doc), 506, "6 fixed + 500 distinct students")
						const admitted = Effect.runSyncExit(admit(bundleFootprint, share, doc))
						assert.equal(Exit.isSuccess(admitted), true, "500-student bundle admitted")
						break
					}
					case "1100 distinct students refused OverShare": {
						const students = Array.from({ length: 1100 }, (_, i) => `student-${i}`)
						const doc = makeBundleDoc(students, 1)
						assert.equal(entriesOf(bundleFootprint, doc), 1106, "6 fixed + 1100 distinct students")
						const exit = Effect.runSyncExit(admit(bundleFootprint, share, doc))
						assert.equal(Exit.isFailure(exit), true, "1100 distinct students refused OverShare")
						const loadExit = Effect.runSyncExit(admitDocuments(bundleFootprint, share, [doc]))
						assert.equal(Exit.isFailure(loadExit), true, "load also refuses 1100 distinct students")
						break
					}
					case "10 documents sharing 5 students across 17 tables fits": {
						const students = ["s-0", "s-1", "s-2", "s-3", "s-4"]
						const docs = Array.from({ length: 10 }, () => makeBundleDoc(students, 20))
						const exit = Effect.runSyncExit(admitDocuments(bundleFootprint, share, docs))
						assert.equal(
							Exit.isSuccess(exit),
							true,
							"10 documents sharing 5 students take 11 entries <= 1024"
						)
						break
					}
					case "10 documents with 1500 disjoint students refused OverShare": {
						const docs = Array.from({ length: 10 }, (_, d) =>
							makeBundleDoc(
								Array.from({ length: 150 }, (_, s) => `doc-${d}-student-${s}`),
								1
							)
						)
						const exit = Effect.runSyncExit(admitDocuments(bundleFootprint, share, docs))
						assert.equal(
							Exit.isFailure(exit),
							true,
							"1500 distinct students across 10 documents refused OverShare"
						)
						break
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "PostgreSQL SELECT DISTINCT ON (__k.__id) advisory lock count over 17 relation params"
		},
		kept: [],
		kills: [
			{
				file: "packages/run/src/locks.ts",
				original:
					"\tconst groups = footprint.groups\n\tif (groups === undefined) {\n\t\treturn Arr.reduce(documents, footprint.fixed,",
				replacement:
					"\tconst groups = footprint.groups\n\tif (groups !== undefined || groups === undefined) {\n\t\treturn Arr.reduce(documents, footprint.fixed,",
				why: "Ignoring groups reverts to linear counting and falsely rejects 1 student x 120 rows across 17 tables."
			}
		]
	}
)

interface TwoTableInput {
	readonly a: ReadonlyArray<{ readonly k: string; readonly g2: string; readonly id: number }>
	readonly b: ReadonlyArray<{ readonly k: string; readonly id: number }>
}

interface PackSample {
	readonly fixed: number
	readonly share: number
	readonly withGroups: boolean
	readonly input: TwoTableInput
	readonly extraDocs: ReadonlyArray<TwoTableInput>
}

const keyPool = ["alpha", "beta", "gamma", "delta", "epsilon", "zeta"] as const

const twoTableGen: Gen<TwoTableInput> = (source) => ({
	a: Arr.map(
		source.draw(
			array(
				(s) => ({
					k: s.draw(element(keyPool)),
					g2: s.draw(element(["x", "y", "z"] as const))
				}),
				{ min: 0, max: 14 }
			)
		),
		(row, id) => ({ ...row, id })
	),
	b: Arr.map(
		source.draw(array((s) => ({ k: s.draw(element(keyPool)) }), { min: 0, max: 8 })),
		(row, id) => ({ ...row, id })
	)
})

const packSampleGen: Gen<PackSample> = (source) => ({
	fixed: source.draw(int(3, 6)),
	share: source.draw(int(4, 14)),
	withGroups: source.draw(boolean),
	input: source.draw(twoTableGen),
	extraDocs: source.draw(array(twoTableGen, { min: 0, max: 3 }))
})

type PackFeature =
	| "legacy linear footprint"
	| "grouped footprint"
	| "empty batch"
	| "fits in one chunk"
	| "splits across multiple chunks"
	| "refused NoRowFits"

/** Reference distinct-key lock count for TwoTableInput with two groups: G1=(a.k ∪ b.k), G2=(a.g2). */
const oracleEntries = (
	fixed: number,
	withGroups: boolean,
	docs: ReadonlyArray<TwoTableInput>
): number => {
	if (!withGroups) {
		return Arr.reduce(docs, fixed, (sum, doc) => sum + 2 * doc.a.length + doc.b.length)
	}
	const g1 = new Set<string>()
	const g2 = new Set<string>()
	for (const doc of docs) {
		for (const row of doc.a) {
			g1.add(row.k)
			g2.add(row.g2)
		}
		for (const row of doc.b) {
			g1.add(row.k)
		}
	}
	return fixed + g1.size + g2.size
}

/** entriesOf, admit, admitDocuments, and pack satisfy soundness, exactness, and chunk-admission laws. */
export const entriesOfAdmitAndPackHoldForGroupedAndLegacyFootprints = property.explore(
	packSampleGen,
	{
		needs: {},
		situations: [
			"legacy linear footprint",
			"grouped footprint",
			"empty batch",
			"fits in one chunk",
			"splits across multiple chunks",
			"refused NoRowFits"
		] satisfies ReadonlyArray<Reached<PackFeature>>,
		check: (_, c: Case<PackFeature>) => (sample) =>
			Effect.sync(() => {
				c.note(sample.withGroups ? "grouped footprint" : "legacy linear footprint")
				const fp: LockFootprint<TwoTableInput> = sample.withGroups
					? {
							fixed: sample.fixed,
							perRow: [
								{ input: "a", entries: 2 },
								{ input: "b", entries: 1 }
							],
							groups: [
								[
									{ input: "a", fields: ["k"] },
									{ input: "b", fields: ["k"] }
								],
								[{ input: "a", fields: ["g2"] }]
							]
						}
					: {
							fixed: sample.fixed,
							perRow: [
								{ input: "a", entries: 2 },
								{ input: "b", entries: 1 }
							]
						}

				const expectedSingle = oracleEntries(sample.fixed, sample.withGroups, [sample.input])
				const actualSingle = entriesOf(fp, sample.input)
				assert.equal(actualSingle, expectedSingle, "entriesOf matches reference oracle")

				const linearUpper = sample.fixed + 2 * sample.input.a.length + sample.input.b.length
				assert.equal(actualSingle <= linearUpper, true, "grouped entries never exceed linear bound")

				const allDocs = [sample.input, ...sample.extraDocs]
				const expectedDocs = oracleEntries(sample.fixed, sample.withGroups, allDocs)
				const loadExit = Effect.runSyncExit(admitDocuments(fp, sample.share, allDocs))
				assert.equal(
					Exit.isSuccess(loadExit),
					expectedDocs <= sample.share,
					"admitDocuments agrees with reference union oracle"
				)

				const packed = pack(fp, sample.share, sample.input, "a")
				if (sample.input.a.length === 0) {
					c.note("empty batch")
					assert.equal(Result.isSuccess(packed), true, "empty batch succeeds")
					if (Result.isSuccess(packed)) {
						assert.equal(packed.success.length, 0, "empty batch yields no calls")
					}
					return
				}

				if (Result.isSuccess(packed)) {
					const chunks = packed.success
					c.note(chunks.length === 1 ? "fits in one chunk" : "splits across multiple chunks")
					const rebuilt: ReadonlyArray<TwoTableInput["a"][number]> = Arr.flatMap(
						chunks,
						(chunk) => chunk.a
					)
					assert.deepEqual(rebuilt, sample.input.a, "packed chunks preserve every row in order")
					for (const chunk of chunks) {
						assert.equal(chunk.a.length > 0, true, "every chunk is non-empty")
						assert.deepEqual(chunk.b, sample.input.b, "sibling relation input rides unchanged")
						const taking = entriesOf(fp, chunk)
						assert.equal(taking <= sample.share, true, "every chunk fits share")
						assert.equal(
							Exit.isSuccess(admit(fp, sample.share, chunk).pipe(Effect.runSyncExit)),
							true,
							"every chunk is admitted"
						)
					}
				} else {
					c.note("refused NoRowFits")
					assert.equal(packed.failure._tag, "NoRowFits", "failure is NoRowFits")
					assert.equal(packed.failure.along, "a", "failure names along input")
					assert.equal(packed.failure.taking > sample.share, true, "taking exceeds share")
					const someRowExceeds = Arr.some(
						sample.input.a,
						(row) => entriesOf(fp, { ...sample.input, a: [row] }) > sample.share
					)
					assert.equal(someRowExceeds, true, "at least one individual row genuinely exceeds share")
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "independent Set-based distinct key oracle over two lock groups"
		},
		kept: [],
		kills: [
			{
				file: "packages/run/src/locks.ts",
				original: "total += seen.size",
				replacement: "total += 0",
				why: "Dropping distinct group counts undercounts locks and violates the oracle."
			}
		]
	}
)

type ValueTypeScenario =
	| "composite tuple prefix-free boundary"
	| "primitive type separation (string vs number vs bigint vs boolean)"
	| "number canonicalization (-0 == +0, NaN == NaN)"
	| "Uint8Array and Sha256 byte equality and subarray"
	| "nested sum objects independent of key insertion order"
	| "same input feeding one group twice (transfers from/to)"
	| "partial groups with uncovered linear perRow fallback"

const valueTypeScenarios = [
	"composite tuple prefix-free boundary",
	"primitive type separation (string vs number vs bigint vs boolean)",
	"number canonicalization (-0 == +0, NaN == NaN)",
	"Uint8Array and Sha256 byte equality and subarray",
	"nested sum objects independent of key insertion order",
	"same input feeding one group twice (transfers from/to)",
	"partial groups with uncovered linear perRow fallback"
] as const

/** Canonical key encoding preserves exact value equality across every Grizzle host value type without collisions. */
export const canonicalKeyEncodingHandlesAllValueTypesWithoutCollisions = property.exhaust(
	finite((source) => source.draw(element(valueTypeScenarios))),
	{
		box: "canonical key equality and collision-freedom across Grizzle host value types",
		needs: {},
		situations: valueTypeScenarios satisfies ReadonlyArray<Reached<ValueTypeScenario>>,
		check: (_, c: Case<ValueTypeScenario>) => (scenario) =>
			Effect.sync(() => {
				c.note(scenario)
				switch (scenario) {
					case "composite tuple prefix-free boundary": {
						interface Input {
							readonly rows: ReadonlyArray<{ readonly a: string; readonly b: string }>
						}
						const fp: LockFootprint<Input> = {
							fixed: 3,
							perRow: [{ input: "rows", entries: 1 }],
							groups: [[{ input: "rows", fields: ["a", "b"] }]]
						}
						const input: Input = {
							rows: [
								{ a: "ab", b: "c" },
								{ a: "a", b: "bc" },
								{ a: "a:b", b: "c;d" },
								{ a: "a:b", b: "c;d" },
								{ a: "", b: "abc" },
								{ a: "abc", b: "" }
							]
						}
						assert.equal(entriesOf(fp, input), 3 + 5, "distinct composite splits never collide")
						break
					}
					case "primitive type separation (string vs number vs bigint vs boolean)": {
						interface Input {
							readonly rows: ReadonlyArray<{ readonly v: unknown }>
						}
						const fp: LockFootprint<Input> = {
							fixed: 3,
							perRow: [{ input: "rows", entries: 1 }],
							groups: [[{ input: "rows", fields: ["v"] }]]
						}
						const input: Input = {
							rows: [
								{ v: "1" },
								{ v: 1 },
								{ v: 1n },
								{ v: true },
								{ v: "true" },
								{ v: false },
								{ v: 0 },
								{ v: 0n },
								{ v: null },
								{ v: undefined }
							]
						}
						assert.equal(entriesOf(fp, input), 3 + 10, "distinct JS types never collide")
						break
					}
					case "number canonicalization (-0 == +0, NaN == NaN)": {
						interface Input {
							readonly rows: ReadonlyArray<{ readonly n: number }>
						}
						const fp: LockFootprint<Input> = {
							fixed: 3,
							perRow: [{ input: "rows", entries: 1 }],
							groups: [[{ input: "rows", fields: ["n"] }]]
						}
						const input: Input = {
							rows: [
								{ n: 0 },
								{ n: -0 },
								{ n: Number.NaN },
								{ n: Number.NaN },
								{ n: Number.POSITIVE_INFINITY },
								{ n: Number.NEGATIVE_INFINITY }
							]
						}
						assert.equal(
							entriesOf(fp, input),
							3 + 4,
							"-0/+0 and NaN deduplicate; +-Inf stay distinct"
						)
						break
					}
					case "Uint8Array and Sha256 byte equality and subarray": {
						interface Input {
							readonly a: ReadonlyArray<{ readonly digest: Uint8Array }>
							readonly b: ReadonlyArray<{ readonly digest: Uint8Array }>
						}
						const fp: LockFootprint<Input> = {
							fixed: 3,
							perRow: [
								{ input: "a", entries: 1 },
								{ input: "b", entries: 1 }
							],
							groups: [
								[
									{ input: "a", fields: ["digest"] },
									{ input: "b", fields: ["digest"] }
								]
							]
						}
						const d1 = Sha256.ofBytes(Uint8Array.of(1, 2, 3))
						const d1Copy = Sha256.ofBytes(Uint8Array.of(1, 2, 3))
						const d2 = Sha256.ofBytes(Uint8Array.of(4, 5, 6))
						const backing = Uint8Array.of(99, 1, 2, 3, 99)
						const sub1 = backing.subarray(1, 4)
						const sub2 = Uint8Array.of(1, 2, 3)
						const input: Input = {
							a: [{ digest: d1 }, { digest: d2 }, { digest: sub1 }],
							b: [{ digest: d1Copy }, { digest: sub2 }]
						}
						assert.equal(
							entriesOf(fp, input),
							3 + 3,
							"equal Sha256 copies and equal subarray slices deduplicate across sources"
						)
						break
					}
					case "nested sum objects independent of key insertion order": {
						interface Input {
							readonly rules: ReadonlyArray<{ readonly target: unknown }>
							readonly metas: ReadonlyArray<{ readonly target: unknown }>
						}
						const fp: LockFootprint<Input> = {
							fixed: 3,
							perRow: [
								{ input: "rules", entries: 1 },
								{ input: "metas", entries: 1 }
							],
							groups: [
								[
									{ input: "rules", fields: ["target"] },
									{ input: "metas", fields: ["target"] }
								]
							]
						}
						const input: Input = {
							rules: [
								{ target: { tag: "global" } },
								{ target: { tag: "nested", orgId: "acme", scope: { tag: "region", code: "us" } } },
								{ target: { tag: "nested", orgId: "acme", scope: { tag: "region", code: "eu" } } }
							],
							metas: [
								{ target: { tag: "global" } },
								{ target: { scope: { code: "us", tag: "region" }, orgId: "acme", tag: "nested" } }
							]
						}
						assert.equal(
							entriesOf(fp, input),
							3 + 3,
							"nested sums deduplicate regardless of key order while keeping distinct scopes separate"
						)
						break
					}
					case "same input feeding one group twice (transfers from/to)": {
						interface Input {
							readonly transfers: ReadonlyArray<{
								readonly fromAccount: string
								readonly toAccount: string
							}>
						}
						const fp: LockFootprint<Input> = {
							fixed: 3,
							perRow: [{ input: "transfers", entries: 2 }],
							groups: [
								[
									{ input: "transfers", fields: ["fromAccount"] },
									{ input: "transfers", fields: ["toAccount"] }
								]
							]
						}
						const input: Input = {
							transfers: Array.from({ length: 100 }, (_, i) => ({
								fromAccount: i % 2 === 0 ? "acct-A" : "acct-B",
								toAccount: i % 2 === 0 ? "acct-B" : "acct-A"
							}))
						}
						assert.equal(
							entriesOf(fp, input),
							3 + 2,
							"100 transfers between 2 accounts take 5 entries"
						)
						const singleSelfTransfer: Input = {
							transfers: [{ fromAccount: "acct-A", toAccount: "acct-A" }]
						}
						const packedSelf = pack(fp, 4, singleSelfTransfer, "transfers")
						assert.equal(
							Result.isSuccess(packedSelf),
							true,
							"self-transfer adds only 1 distinct account key and fits share=4"
						)
						const singlePairTransfer: Input = {
							transfers: [{ fromAccount: "acct-A", toAccount: "acct-B" }]
						}
						const packedPair = pack(fp, 4, singlePairTransfer, "transfers")
						assert.equal(
							Result.isFailure(packedPair),
							true,
							"distinct from/to pair needs 5 entries and refuses NoRowFits at share=4"
						)
						break
					}
					case "partial groups with uncovered linear perRow fallback": {
						interface Input {
							readonly a: ReadonlyArray<{ readonly k: string }>
							readonly b: ReadonlyArray<{ readonly x: number }>
						}
						const fp: LockFootprint<Input> = {
							fixed: 3,
							perRow: [
								{ input: "a", entries: 1 },
								{ input: "b", entries: 2 }
							],
							groups: [[{ input: "a", fields: ["k"] }]]
						}
						const input: Input = {
							a: [{ k: "same" }, { k: "same" }, { k: "same" }],
							b: [{ x: 1 }, { x: 2 }]
						}
						assert.equal(
							entriesOf(fp, input),
							3 + 1 + 4,
							"grouped input deduplicates while uncovered perRow still counts linearly"
						)
						break
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "injective prefix-free canonicalization over Grizzle wire value types"
		},
		kept: [],
		kills: [
			{
				file: "packages/run/src/locks.ts",
				original: "return `s${value.length}:${value}`",
				replacement: "return `s:${value}`",
				why: "Without length framing, composite tuple ('ab','c') collides with ('a','bc')."
			}
		]
	}
)
