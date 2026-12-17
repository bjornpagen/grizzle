/**
 * Unit properties for the parallel crossing executor (packages/cli/src/parallel-cross.ts):
 *
 * 1. `isParallelCrossing` requires both `01-cross.sql` and `02-verify.sql` plus the exact protocol header.
 * 2. `parseCrossingPhases` preserves `DO $grizzle$ ... END $grizzle$;` blocks across embedded semicolons, quotes,
 *    escape strings, and comments, and fails closed on unknown phase markers, unphased SQL, or unterminated blocks.
 * 3. `ctidSlicesOf` exhaustively partitions every block `b in [0, totalPages + 10)` into exactly one half-open
 *    `(lo,1)..(hi,1)` slice with zero gaps, zero overlaps, and an unbounded final slice `(last,1)`.
 * 4. `parseCopyInsert` extracts outer `dest` and `src` across quoted identifiers and correlated subquery `FROM`s.
 * 5. `computeWorkerSizing` respects `max_parallel_workers`, `max_connections - 4`, `workers >= 1`, `toastSliceLimit`,
 *    Wave 1 (`<= 4` builders × `<= 3` parallel workers × `<= 4 GiB` = `<= 16 GiB`) and Wave 2 (`W` builders × `<= 1 GiB`)
 *    sort memory caps, and safe memory scaling down on small `shared_buffers`.
 * 6. `partitionIndexWaves` and `groupStatementsByTable` group sibling indexes per table largest-first into Wave 1
 *    (`heap > 256 MiB`) vs Wave 2 and keep per-table `ALTER TABLE` statements sequential while separating tables.
 *
 * Oracle: the specification of packages/cli/src/parallel-cross.ts.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { array, boolean, element, finite, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Number as Num, Result, String as Str } from "effect"
import {
	computeWorkerSizing,
	type CopyTask,
	type CtidSlice,
	ctidSlicesOf,
	defaultPagesPerSlice,
	extractAlterTableTarget,
	extractCreateIndexTable,
	groupStatementsByTable,
	isParallelCrossing,
	parallelCrossingHeader,
	parseCopyInsert,
	parseCrossingPhases,
	partitionIndexWaves,
	type PhaseTag,
	pickReadyCopyTask,
	type RefillPhaseKind,
	type ServerCapabilities,
	sliceCopySql,
	type StaticCrossPhase,
	type WorkerLimit
} from "#cli/parallel-cross.ts"

const headerVariants = ["valid", "wrongVersion", "missingHeader", "noNewline"] as const

/** `isParallelCrossing` holds iff both files exist and `01-cross.sql` starts with `-- grizzle-crossing-parallel: 1\n`. */
export const parallelHeaderRequiresBothFilesAndExactMarker = property.exhaust(
	finite((source) => ({
		hasCross: source.draw(boolean),
		hasVerify: source.draw(boolean),
		header: source.draw(element(headerVariants))
	})),
	{
		needs: {},
		situations: [],
		check:
			() =>
			({ hasCross, hasVerify, header }) =>
				Effect.sync(() => {
					const crossText =
						header === "valid"
							? `${parallelCrossingHeader}-- grizzle-phase: prepare\n`
							: header === "wrongVersion"
								? "-- grizzle-crossing-parallel: 2\n-- grizzle-phase: prepare\n"
								: header === "noNewline"
									? "-- grizzle-crossing-parallel: 1"
									: "-- grizzle crossing of a v1 installation\n"
					const files = [
						...(hasCross ? [{ file: "01-cross.sql", text: crossText }] : []),
						...(hasVerify
							? [
									{
										file: "02-verify.sql",
										text: `${parallelCrossingHeader}-- grizzle-phase: verify\n`
									}
								]
							: [])
					]
					const expected = hasCross && hasVerify && header === "valid"
					assert.equal(isParallelCrossing({ files }), expected)
				}),
		oracle: {
			kind: "specification",
			name: "packages/cli/src/parallel-cross.ts isParallelCrossing"
		},
		box: "presence of 01-cross.sql, presence of 02-verify.sql, and header marker variant",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/parallel-cross.ts",
				original:
					"\treturn (\n\t\thasVerify && Option.isSome(cross) && Str.startsWith(parallelCrossingHeader)(cross.value.text)\n\t)",
				replacement:
					"\treturn Option.isSome(cross) && Str.startsWith(parallelCrossingHeader)(cross.value.text)",
				why: "Ignoring 02-verify.sql admits incomplete folders missing the verification file."
			}
		]
	}
)

const staticPhases: Arr.NonEmptyReadonlyArray<StaticCrossPhase> = [
	"prepare",
	"copy",
	"indexes",
	"attach-keys",
	"attach-not-valid",
	"validate",
	"analyze",
	"seeds",
	"seed-analyze",
	"verify",
	"finalize"
]

const refillPhases: Arr.NonEmptyReadonlyArray<RefillPhaseKind> = [
	"refill-drop",
	"refill-copy",
	"refill-indexes",
	"refill-analyze"
]

const phaseTagGen: Gen<PhaseTag> = (source) =>
	source.draw(boolean)
		? { kind: source.draw(element(staticPhases)) }
		: { kind: source.draw(element(refillPhases)), wave: source.draw(int(0, 25)) }

const phaseHeaderOf = (tag: PhaseTag): string =>
	tag.kind === "refill-drop" ||
	tag.kind === "refill-copy" ||
	tag.kind === "refill-indexes" ||
	tag.kind === "refill-analyze"
		? `-- grizzle-phase: ${tag.kind} ${String(tag.wave)}`
		: `-- grizzle-phase: ${tag.kind}`

const statementKindGen: Gen<"plain" | "dollarDo" | "escapeString" | "quotedSemi"> = (source) =>
	source.draw(element(["plain", "dollarDo", "escapeString", "quotedSemi"] as const))

const statementForKind = (
	kind: "plain" | "dollarDo" | "escapeString" | "quotedSemi",
	idx: number
): string => {
	switch (kind) {
		case "plain":
			return `ANALYZE "S"."T${String(idx)}";`
		case "dollarDo":
			return Arr.join(
				[
					"DO $grizzle$ DECLARE differs text; BEGIN",
					`  IF EXISTS (SELECT FROM "S"."T${String(idx)}" WHERE "note" <> 'semi; ''quoted''') THEN`,
					"    -- comment inside dollar body; not a phase marker",
					"    SELECT pg_catalog.string_agg(r::text, E'\\n') INTO differs FROM (SELECT 1) AS r;",
					"    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'mismatch;' || E'\\n' || differs;",
					"  END IF;",
					"END $grizzle$;"
				],
				"\n"
			)
		case "escapeString":
			return `INSERT INTO "S"."T${String(idx)}" ("msg") SELECT E'line1;\\'line2' FROM "v1"."t${String(idx)}";`
		case "quotedSemi":
			return `ALTER TABLE "S"."T;${String(idx)}" VALIDATE CONSTRAINT "c""${String(idx)}";`
	}
}

interface GeneratedPhaseFile {
	readonly sections: ReadonlyArray<{
		readonly tag: PhaseTag
		readonly statements: ReadonlyArray<string>
	}>
}

const phaseFileGen: Gen<GeneratedPhaseFile> = (source) => {
	const count = source.draw(int(1, 6))
	const sections: Array<{ readonly tag: PhaseTag; readonly statements: ReadonlyArray<string> }> = []
	for (let s = 0; s < count; s += 1) {
		const tag = source.draw(phaseTagGen)
		const stmts = Arr.map(source.draw(array(statementKindGen, { min: 0, max: 3 })), (k, j) =>
			statementForKind(k, s * 10 + j)
		)
		sections.push({ tag, statements: stmts })
	}
	return { sections }
}

type ParseSituation = "dollar-quoted DO block" | "refill wave phase" | "empty phase section"

/** `parseCrossingPhases` round-trips every valid phase marker and statement verbatim without splitting dollar quotes. */
export const parseCrossingPhasesPreservesAllStatementsVerbatim = property.explore(phaseFileGen, {
	needs: {},
	situations: [
		"dollar-quoted DO block",
		"refill wave phase",
		"empty phase section"
	] satisfies ReadonlyArray<Reached<ParseSituation>>,
	check:
		(_, c: Case<ParseSituation>) =>
		({ sections }) =>
			Effect.sync(() => {
				if (Arr.some(sections, (s) => Arr.some(s.statements, Str.includes("$grizzle$")))) {
					c.note("dollar-quoted DO block")
				}
				if (Arr.some(sections, (s) => "wave" in s.tag)) {
					c.note("refill wave phase")
				}
				if (Arr.some(sections, (s) => s.statements.length === 0)) {
					c.note("empty phase section")
				}
				const lines: Array<string> = [
					"-- grizzle-crossing-parallel: 1",
					"-- ordinary leading comment ignored"
				]
				for (const sec of sections) {
					lines.push(phaseHeaderOf(sec.tag))
					for (const stmt of sec.statements) {
						lines.push(stmt)
					}
				}
				const parsed = parseCrossingPhases("01-cross.sql", `${Arr.join(lines, "\n")}\n`)
				assert.ok(Result.isSuccess(parsed), "valid parallel crossing file parses cleanly")
				if (Result.isSuccess(parsed)) {
					assert.deepEqual(
						parsed.success,
						sections,
						"exact phases and statements preserved verbatim"
					)
				}
			}),
	oracle: { kind: "specification", name: "packages/cli/src/parallel-cross.ts parseCrossingPhases" },
	kept: [],
	kills: [
		{
			file: "packages/cli/src/parallel-cross.ts",
			original: '\t\tif (ch === "$") {\n\t\t\tconst tag = dollarTagAt(text, i)',
			replacement: '\t\tif (ch === "$") {\n\t\t\tconst tag = Option.none<string>()',
			why: "Disabling dollar-quote scanning splits DO $grizzle$ ... END $grizzle$; on internal semicolons."
		}
	]
})

const invalidPhaseCases = [
	"unknownPhase",
	"emptyPhase",
	"missingColon",
	"badWaveText",
	"leadingZeroWave",
	"negativeWave",
	"statementBeforePhase",
	"phaseInsideStatement",
	"unterminatedDollarQuote",
	"unterminatedString",
	"unterminatedStatement"
] as const

const invalidSqlFor = (kind: (typeof invalidPhaseCases)[number]): string => {
	switch (kind) {
		case "unknownPhase":
			return `${parallelCrossingHeader}-- grizzle-phase: bogus-phase\nSELECT 1;\n`
		case "emptyPhase":
			return `${parallelCrossingHeader}-- grizzle-phase:\nSELECT 1;\n`
		case "missingColon":
			return `${parallelCrossingHeader}-- grizzle-phase copy\nSELECT 1;\n`
		case "badWaveText":
			return `${parallelCrossingHeader}-- grizzle-phase: refill-copy abc\nSELECT 1;\n`
		case "leadingZeroWave":
			return `${parallelCrossingHeader}-- grizzle-phase: refill-copy 01\nSELECT 1;\n`
		case "negativeWave":
			return `${parallelCrossingHeader}-- grizzle-phase: refill-copy -1\nSELECT 1;\n`
		case "statementBeforePhase":
			return `${parallelCrossingHeader}ANALYZE "S"."T";\n-- grizzle-phase: analyze\n`
		case "phaseInsideStatement":
			return `${parallelCrossingHeader}-- grizzle-phase: analyze\nANALYZE "S"."T"\n-- grizzle-phase: seeds\n;\n`
		case "unterminatedDollarQuote":
			return `${parallelCrossingHeader}-- grizzle-phase: verify\nDO $grizzle$ BEGIN NULL;\n`
		case "unterminatedString":
			return `${parallelCrossingHeader}-- grizzle-phase: prepare\nSELECT 'unterminated;\n`
		case "unterminatedStatement":
			return `${parallelCrossingHeader}-- grizzle-phase: analyze\nANALYZE "S"."T"\n`
	}
}

/** `parseCrossingPhases` fails closed (`Diverged`) on every malformed phase marker or unphased/unterminated SQL. */
export const parseCrossingPhasesFailsClosedOnInvalidInput = property.exhaust(
	finite((source) => source.draw(element(invalidPhaseCases))),
	{
		needs: {},
		situations: [],
		check: () => (kind) =>
			Effect.sync(() => {
				const parsed = parseCrossingPhases("01-cross.sql", invalidSqlFor(kind))
				assert.ok(Result.isFailure(parsed), `${kind}: must fail closed`)
				if (Result.isFailure(parsed)) {
					assert.equal(parsed.failure.reason._tag, "Diverged", `${kind}: fails as Diverged`)
				}
			}),
		oracle: {
			kind: "specification",
			name: "packages/cli/src/parallel-cross.ts parseCrossingPhases fail-closed"
		},
		box: "unknown, empty, malformed, and wave-invalid phase markers plus unphased and unterminated SQL",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/parallel-cross.ts",
				original:
					'\t\t\tif (activeTag.kind === "none") {\n\t\t\t\treturn parseFail(fileName, "SQL statement outside any -- grizzle-phase: section")\n\t\t\t}',
				replacement: "",
				why: "Omitting the activeTag check silently drops SQL statements written before any -- grizzle-phase: marker."
			},
			{
				file: "packages/cli/src/parallel-cross.ts",
				original: '\t\t!Str.startsWith("0")(text) &&',
				replacement: "\t\ttrue &&",
				why: "Accepting leading zeros on refill wave numbers aliases refill-copy 01 with refill-copy 1."
			}
		]
	}
)

const sliceContainsBlock = (slice: CtidSlice, block: number): boolean => {
	switch (slice.kind) {
		case "whole":
			return block >= 0
		case "bounded":
			return block >= slice.startPage && block < slice.endPage
		case "tail":
			return block >= slice.startPage
	}
}

const sliceCaseGen: Gen<Readonly<{ totalPages: number; pagesPerSlice: number }>> = weighted([
	[2, (s) => ({ totalPages: 0, pagesPerSlice: s.draw(int(1, 50)) })],
	[5, (s) => ({ totalPages: s.draw(int(1, 80)), pagesPerSlice: s.draw(int(1, 25)) })],
	[3, (s) => ({ totalPages: s.draw(int(81, 400)), pagesPerSlice: s.draw(int(5, 80)) })],
	[
		2,
		(s) => ({
			totalPages: s.draw(int(10_000, 100_000)),
			pagesPerSlice: s.draw(int(1_000, defaultPagesPerSlice))
		})
	]
])

type SliceSituation = "whole table" | "multi-slice exact multiple" | "multi-slice with remainder"

/**
 * Exhaustive partition proof for `ctidSlicesOf`: every block `b in [0, totalPages + 10)` belongs to **exactly one**
 * half-open `(lo,1)..(hi,1)` slice, with zero gaps, zero overlaps, and an unbounded final slice `(last,1)`.
 */
export const ctidSlicesExhaustivelyPartitionAllBlocks = property.explore(sliceCaseGen, {
	needs: {},
	situations: [
		"whole table",
		"multi-slice exact multiple",
		"multi-slice with remainder"
	] satisfies ReadonlyArray<Reached<SliceSituation>>,
	check:
		(_, c: Case<SliceSituation>) =>
		({ totalPages, pagesPerSlice }) =>
			Effect.sync(() => {
				const src = '"v1_schema"."big_table"'
				const slices = ctidSlicesOf(src, totalPages, pagesPerSlice)
				if (totalPages <= pagesPerSlice) {
					c.note("whole table")
					assert.deepEqual(
						slices,
						[{ kind: "whole" }],
						"single whole slice when totalPages <= pagesPerSlice"
					)
				} else {
					if (totalPages % pagesPerSlice === 0) {
						c.note("multi-slice exact multiple")
					} else {
						c.note("multi-slice with remainder")
					}
					assert.ok(slices.length >= 2, "multi-slice produces at least 2 slices")
					const last = slices[slices.length - 1]
					assert.ok(last?.kind === "tail", "final slice is unbounded tail")
					assert.ok(
						last.startPage < totalPages,
						`final tail slice startPage (${String(last.startPage)}) must be strictly below totalPages (${String(totalPages)})`
					)
					for (let idx = 0; idx < slices.length - 1; idx += 1) {
						const sl = slices[idx]
						assert.ok(sl?.kind === "bounded", "prefix slices are bounded")
						assert.equal(
							sl.predicate,
							`WHERE ${src}.ctid >= '(${String(sl.startPage)},1)'::tid AND ${src}.ctid < '(${String(sl.endPage)},1)'::tid`
						)
					}
					assert.equal(last.predicate, `WHERE ${src}.ctid >= '(${String(last.startPage)},1)'::tid`)
				}
				const probeBlocks: Array<number> = []
				const denseLimit = Math.min(totalPages + 10, 410)
				for (let b = 0; b < denseLimit; b += 1) {
					probeBlocks.push(b)
				}
				for (const sl of slices) {
					if (sl.kind === "bounded") {
						if (sl.startPage > 0) {
							probeBlocks.push(sl.startPage - 1)
						}
						probeBlocks.push(sl.startPage, sl.endPage - 1, sl.endPage)
					} else if (sl.kind === "tail") {
						if (sl.startPage > 0) {
							probeBlocks.push(sl.startPage - 1)
						}
						probeBlocks.push(sl.startPage, sl.startPage + 1, totalPages, totalPages + 9)
					}
				}
				const uniqueProbes = Arr.dedupe(probeBlocks)
				for (const b of uniqueProbes) {
					const matching = Arr.filter(slices, (sl) => sliceContainsBlock(sl, b))
					assert.equal(
						matching.length,
						1,
						`block ${String(b)} (totalPages=${String(totalPages)}, P=${String(pagesPerSlice)}) must match exactly 1 slice, matched ${String(matching.length)}`
					)
				}
				const sampleCopy = {
					dest: '"Next"."BigTable"',
					src,
					sql: `INSERT INTO "Next"."BigTable" ("id") SELECT "id"::int8 FROM ${src};`
				}
				for (const sl of slices) {
					const sql = sliceCopySql(sampleCopy, sl)
					assert.ok(Str.endsWith(";")(sql), "sliced SQL ends with semicolon")
					if (sl.kind === "whole") {
						assert.equal(sql, sampleCopy.sql)
					} else {
						assert.ok(Str.includes(sl.predicate)(sql), "sliced SQL carries exact ctid predicate")
					}
				}
			}),
	oracle: { kind: "specification", name: "packages/cli/src/parallel-cross.ts ctidSlicesOf" },
	kept: [],
	kills: [
		{
			file: "packages/cli/src/parallel-cross.ts",
			original: "\twhile (start + step < pages) {",
			replacement: "\twhile (start + step <= pages) {",
			why: "Using <= shifts the tail past totalPages on exact multiples instead of covering the final chunk in the tail."
		},
		{
			file: "packages/cli/src/parallel-cross.ts",
			original:
				"\t\t\tpredicate: `WHERE ${src}.ctid >= '(${String(start)},1)'::tid AND ${src}.ctid < '(${String(end)},1)'::tid`",
			replacement:
				"\t\t\tpredicate: `WHERE ${src}.ctid >= '(${String(start)},1)'::tid AND ${src}.ctid <= '(${String(end)},1)'::tid`",
			why: "Inclusive upper bound causes duplicate row reads on boundary pages."
		}
	]
})

/** `parseCopyInsert` extracts outer `dest` and `src` across quoted identifiers and correlated subquery `FROM`s. */
export const parseCopyInsertHandlesCorrelatedSubqueriesAndRejectsFiltered = property.exhaust(
	finite((source) => ({
		hasAccumulatorSubquery: source.draw(boolean),
		hasOuterWhere: source.draw(boolean),
		tableIdx: source.draw(int(0, 20))
	})),
	{
		needs: {},
		situations: [],
		check:
			() =>
			({ hasAccumulatorSubquery, hasOuterWhere, tableIdx }) =>
				Effect.sync(() => {
					const dest = `"NextSchema"."Rel""${String(tableIdx)}"`
					const src = `"v1_schema"."rel_${String(tableIdx)}"`
					const accExpr = hasAccumulatorSubquery
						? `, coalesce((SELECT pg_catalog.count(*) FROM "v1_schema"."member_tbl" AS m WHERE m."id" = ${src}."id"), 0)::int8`
						: ""
					const whereClause = hasOuterWhere ? ` WHERE ${src}."id" > 0` : ""
					const sql = `INSERT INTO ${dest} ("id"${hasAccumulatorSubquery ? ', "cnt"' : ""}) SELECT "id"::int8${accExpr} FROM ${src}${whereClause};`
					const parsed = parseCopyInsert(sql)
					if (hasOuterWhere) {
						assert.equal(parsed.kind, "other", "existing WHERE disables ctid predicate injection")
					} else {
						assert.equal(parsed.kind, "copy", "simple copy INSERT parses cleanly")
						if (parsed.kind === "copy") {
							assert.equal(parsed.copy.dest, dest)
							assert.equal(parsed.copy.src, src)
							assert.equal(parsed.copy.sql, sql)
						}
					}
				}),
		oracle: { kind: "specification", name: "packages/cli/src/parallel-cross.ts parseCopyInsert" },
		box: "with and without correlated accumulator subquery, with and without outer WHERE, across 21 quoted table identifiers",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/parallel-cross.ts",
				original: "\t\tif (depth === 0 && isIdentStart(ch)) {",
				replacement: "\t\tif (isIdentStart(ch)) {",
				why: "Ignoring parenthesis depth picks an inner correlated subquery's FROM table as the outer copy source."
			},
			{
				file: "packages/cli/src/parallel-cross.ts",
				original: '\tif (tail !== ";") {\n\t\treturn { kind: "other" }\n\t}',
				replacement: "",
				why: "Accepting trailing SQL after FROM <src> appends a duplicate WHERE clause to an already-filtered query."
			}
		]
	}
)

const sizingInputGen: Gen<Readonly<{ server: ServerCapabilities; limit: WorkerLimit }>> = (
	source
) => {
	const maxConnections = source.draw(
		weighted([
			[2, (s) => s.draw(int(1, 10))],
			[4, (s) => s.draw(int(11, 200))],
			[2, (s) => s.draw(int(201, 1000))]
		])
	)
	const activeConnections = source.draw(int(0, maxConnections))
	const maxParallelWorkers = source.draw(
		weighted([
			[1, () => 0],
			[4, (s) => s.draw(int(1, 16))],
			[2, (s) => s.draw(int(17, 64))]
		])
	)
	const sharedBuffersBytes = source.draw(
		weighted([
			[2, (s) => s.draw(int(16, 128)) * 1024 * 1024],
			[3, (s) => s.draw(int(1, 24)) * 1024 * 1024 * 1024],
			[2, (s) => s.draw(int(25, 128)) * 1024 * 1024 * 1024]
		])
	)
	const limit: WorkerLimit = source.draw(boolean)
		? { kind: "server" }
		: { kind: "bounded", maxWorkers: source.draw(int(0, 32)) }
	return {
		server: { maxParallelWorkers, maxConnections, activeConnections, sharedBuffersBytes },
		limit
	}
}

type SizingSituation =
	| "tight connection headroom"
	| "tiny shared_buffers"
	| "PS-1280 scale host"
	| "explicit worker cap"

/**
 * `computeWorkerSizing` stays strictly within server parallel worker and connection bounds, caps TOAST slice width,
 * bounds Wave 1 (`<= 4` sessions × `<= 4 GiB` = `<= 16 GiB`) and Wave 2 (`W` sessions × `<= 1 GiB`) sort RAM, and
 * scales `work_mem` safely down on small `shared_buffers`.
 */
export const workerSizingRespectsAllServerAndMemoryBounds = property.explore(sizingInputGen, {
	needs: {},
	situations: [
		"tight connection headroom",
		"tiny shared_buffers",
		"PS-1280 scale host",
		"explicit worker cap"
	] satisfies ReadonlyArray<Reached<SizingSituation>>,
	check:
		(_, c: Case<SizingSituation>) =>
		({ server, limit }) =>
			Effect.sync(() => {
				const available = Math.max(0, server.maxConnections - server.activeConnections)
				if (available <= 6) {
					c.note("tight connection headroom")
				}
				if (server.sharedBuffersBytes <= 128 * 1024 * 1024) {
					c.note("tiny shared_buffers")
				}
				if (
					server.maxParallelWorkers >= 16 &&
					server.sharedBuffersBytes >= 24 * 1024 * 1024 * 1024
				) {
					c.note("PS-1280 scale host")
				}
				if (limit.kind === "bounded") {
					c.note("explicit worker cap")
				}
				const s = computeWorkerSizing(server, limit)
				assert.ok(s.workers >= 1, "at least 1 worker")
				if (server.maxParallelWorkers >= 1) {
					assert.ok(
						s.workers <= server.maxParallelWorkers,
						`workers ${String(s.workers)} <= max_parallel_workers ${String(server.maxParallelWorkers)}`
					)
				}
				if (available - 4 >= 1) {
					assert.ok(
						s.workers <= available - 4,
						`workers ${String(s.workers)} <= available - 4 (${String(available - 4)})`
					)
				}
				if (limit.kind === "bounded" && limit.maxWorkers >= 1) {
					assert.ok(s.workers <= limit.maxWorkers, "respects bounded maxWorkers")
				}
				assert.ok(
					Num.between(s.toastSliceLimit, { minimum: 1, maximum: Math.min(6, s.workers) }),
					"toastSliceLimit in [1, min(6, workers)]"
				)
				assert.ok(
					Num.between(s.workMemKib, { minimum: 64, maximum: 256 * 1024 }),
					"work_mem in [64 kB, 256 MiB]"
				)
				const sharedKib = Math.floor(server.sharedBuffersBytes / 1024)
				if (sharedKib >= 64 * s.workers * 4) {
					assert.ok(
						s.workMemKib * s.workers * 4 <= sharedKib,
						"work_mem scales proportionally below shared_buffers"
					)
				}
				const expectedWave1Max = Num.clamp(Math.floor(s.workers / 4), { minimum: 1, maximum: 4 })
				assert.ok(
					Num.between(s.wave1Slots, { minimum: 1, maximum: expectedWave1Max }),
					"wave1Slots in [1, clamp(1, 4, floor(workers / 4))]"
				)
				assert.ok(
					Num.between(s.wave1ParallelMaintenanceWorkers, { minimum: 0, maximum: 3 }),
					"wave1ParallelMaintenanceWorkers in [0, 3]"
				)
				assert.ok(
					Num.between(s.wave1MaintenanceWorkMemKib, {
						minimum: 64 * 1024,
						maximum: 4 * 1024 * 1024
					}),
					"wave1 maintenance_work_mem in [64 MiB, 4 GiB]"
				)
				assert.ok(
					s.wave1MaintenanceWorkMemKib * s.wave1Slots <= 16 * 1024 * 1024,
					"Wave 1 peak sort RAM <= 16 GiB"
				)
				assert.equal(s.wave2Slots, s.workers, "Wave 2 runs across full worker count")
				assert.ok(
					Num.between(s.wave2MaintenanceWorkMemKib, { minimum: 64 * 1024, maximum: 1024 * 1024 }),
					"wave2 maintenance_work_mem in [64 MiB, 1 GiB]"
				)
				assert.ok(
					Num.between(s.maxParallelWorkersPerGather, { minimum: 1, maximum: 4 }),
					"max_parallel_workers_per_gather in [1, 4]"
				)
			}),
	oracle: { kind: "specification", name: "packages/cli/src/parallel-cross.ts computeWorkerSizing" },
	kept: [],
	kills: [
		{
			file: "packages/cli/src/parallel-cross.ts",
			original:
				"\tconst connectionCap = Math.max(1, availableConnections - reservedConnectionHeadroom)",
			replacement: "\tconst connectionCap = Math.max(1, availableConnections)",
			why: "Omitting the 4-connection reserve lets parallel workers exhaust max_connections."
		},
		{
			file: "packages/cli/src/parallel-cross.ts",
			original:
				"\tconst toastSliceLimit = Num.clamp(workers, { minimum: 1, maximum: maxConcurrentToastSlices })",
			replacement: "\tconst toastSliceLimit = workers",
			why: "Uncapped TOAST slices let >6 writers contend on pg_toast_*_index simultaneously."
		}
	]
})

/**
 * `partitionIndexWaves` groups sibling indexes per table largest-first into Wave 1 (`heap > 256 MiB`) vs Wave 2, and
 * `groupStatementsByTable` keeps same-table `ALTER TABLE` statements sequential while separating distinct tables.
 */
export const indexWavePartitionAndTableGroupingPreserveOrderAndLocality = property.exhaust(
	finite((source) => ({
		largeTableB: source.draw(boolean),
		extraIndexOnA: source.draw(boolean)
	})),
	{
		needs: {},
		situations: [],
		check:
			() =>
			({ largeTableB, extraIndexOnA }) =>
				Effect.sync(() => {
					const ixA1 = 'CREATE UNIQUE INDEX "ix_a_pk" ON "S"."A" USING btree ("id");'
					const ixA2 = 'CREATE INDEX "ix_a_lookup" ON "S"."A" USING btree ("k");'
					const ixB1 = 'CREATE UNIQUE INDEX "ix_b_pk" ON "S"."B" USING btree ("id");'
					assert.deepEqual(extractCreateIndexTable(ixA1), { kind: "table", table: '"S"."A"' })
					assert.deepEqual(
						extractAlterTableTarget('ALTER TABLE "S"."A" VALIDATE CONSTRAINT "fk_1";'),
						{ kind: "table", table: '"S"."A"' }
					)

					const stmts = [ixB1, ixA1, ...(extraIndexOnA ? [ixA2] : [])]
					const sizes = new Map([
						['"S"."A"', { mainBytes: 512 * 1024 * 1024, totalBytes: 900 * 1024 * 1024 }],
						[
							'"S"."B"',
							{
								mainBytes: largeTableB ? 300 * 1024 * 1024 : 10 * 1024 * 1024,
								totalBytes: largeTableB ? 400 * 1024 * 1024 : 20 * 1024 * 1024
							}
						]
					])
					const waves = partitionIndexWaves(stmts, sizes)
					const expectedA = extraIndexOnA ? [ixA1, ixA2] : [ixA1]
					if (largeTableB) {
						assert.deepEqual(
							waves.wave1,
							[...expectedA, ixB1],
							"largest table A's indexes come adjacent first in Wave 1"
						)
						assert.deepEqual(waves.wave2, [])
					} else {
						assert.deepEqual(waves.wave1, expectedA, "only >256 MiB table A enters Wave 1")
						assert.deepEqual(waves.wave2, [ixB1], "smaller table B runs in Wave 2")
					}

					const byTable = groupStatementsByTable([
						'ALTER TABLE "S"."A" VALIDATE CONSTRAINT "fk_1";',
						'ALTER TABLE "S"."B" VALIDATE CONSTRAINT "fk_2";',
						'ALTER TABLE "S"."A" VALIDATE CONSTRAINT "fk_3";'
					])
					assert.equal(byTable.length, 2, "two distinct child tables form two parallel groups")
					assert.deepEqual(byTable[0]?.statements, [
						'ALTER TABLE "S"."A" VALIDATE CONSTRAINT "fk_1";',
						'ALTER TABLE "S"."A" VALIDATE CONSTRAINT "fk_3";'
					])
				}),
		oracle: {
			kind: "specification",
			name: "packages/cli/src/parallel-cross.ts partitionIndexWaves and groupStatementsByTable"
		},
		box: "second table above/below 256 MiB heap threshold and sibling index adjacency on largest table",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/parallel-cross.ts",
				original: "\t\tconst dest = mainBytes > largeIndexTableBytes ? wave1 : wave2",
				replacement: "\t\tconst dest = wave2",
				why: "Routing all indexes to Wave 2 starves multi-GiB tables of parallel maintenance workers and 4 GiB sort buffers."
			}
		]
	}
)

/**
 * `pickReadyCopyTask` never head-of-line blocks behind a TOASTed table at `toastSliceLimit`: idle workers immediately
 * skip capped TOAST slices and steal slices from subsequent uncapped or under-cap tables, returning `"blocked"` only
 * when every remaining slice belongs to a TOAST table already at its cap.
 */
export const workStealingCopyQueueSkipsCappedToastTables = property.exhaust(
	finite((source) => ({
		toastCap: source.draw(element([1, 2, 6] as const)),
		hasSecondTable: source.draw(boolean),
		secondIsToast: source.draw(boolean)
	})),
	{
		needs: {},
		situations: [],
		check:
			() =>
			({ toastCap, hasSecondTable, secondIsToast }) =>
				Effect.sync(() => {
					const toastA = '"Revisions"."SourceBytes"'
					const tableB = secondIsToast ? '"Revisions"."ContentJson"' : '"Documents"."Scope"'
					const slicesA: ReadonlyArray<CopyTask> = Array.from({ length: toastCap + 3 }, (_, i) => ({
						sql: `A_${String(i)}`,
						toastTable: toastA
					}))
					const slicesB: ReadonlyArray<CopyTask> = hasSecondTable
						? Array.from({ length: 4 }, (_, i) => ({
								sql: `B_${String(i)}`,
								toastTable: secondIsToast ? tableB : ""
							}))
						: []
					let pending: ReadonlyArray<CopyTask> = [...slicesA, ...slicesB]
					const active = new Map<string, number>()

					for (let i = 0; i < toastCap; i += 1) {
						const p = pickReadyCopyTask(pending, active, toastCap)
						assert.equal(p.kind, "task")
						if (p.kind !== "task") {
							return
						}
						assert.equal(p.task.sql, `A_${String(i)}`)
						active.set(toastA, (active.get(toastA) ?? 0) + 1)
						pending = p.remaining
					}

					const next = pickReadyCopyTask(pending, active, toastCap)
					if (hasSecondTable) {
						assert.equal(
							next.kind,
							"task",
							"idle worker steals table B instead of head-of-line blocking behind capped table A"
						)
						if (next.kind === "task") {
							assert.equal(next.task.sql, "B_0")
							assert.equal(next.remaining.length, pending.length - 1)
						}
					} else {
						assert.equal(next.kind, "blocked", "only capped table A slices remain -> blocked")
					}

					assert.deepEqual(pickReadyCopyTask([], active, toastCap), { kind: "done" })
				}),
		oracle: {
			kind: "specification",
			name: "packages/cli/src/parallel-cross.ts pickReadyCopyTask zero head-of-line blocking"
		},
		box: "capped TOAST table followed by uncapped or distinct TOAST table, or alone",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/parallel-cross.ts",
				original:
					'\tconst readyIdx = Arr.findFirstIndex(\n\t\tpending,\n\t\t(t) => t.toastTable === "" || (activePerToast.get(t.toastTable) ?? 0) < toastSliceLimit\n\t)',
				replacement:
					'\tconst readyIdx = (pending[0]?.toastTable === "" || (activePerToast.get(pending[0]?.toastTable ?? "") ?? 0) < toastSliceLimit) ? Option.some(0) : Option.none()',
				why: "Checking only the head task causes head-of-line blocking whenever a TOAST table reaches toastSliceLimit."
			}
		]
	}
)
