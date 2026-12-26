/**
 * Benchmark for reading an ~80 MB canonical v5 snapshot (`readCanonical` and `readSnapshot` against native
 * `JSON.parse` via `jsonValue`):
 *
 *   node bench/snapshot-read.ts                     synthesizes a realistic ~80 MB canonical v5 snapshot
 *   node bench/snapshot-read.ts <snapshot.json>     measures an existing committed snapshot file on disk
 *
 * Prints wall time (ms), process CPU time (ms via `process.cpuUsage()`), throughput (MB/s), and the ratio to native
 * `JSON.parse`.
 */

import { runDevtool } from "@bjornpagen/devtools/run"
import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { readCanonical, textOf } from "@bjornpagen/grizzle-text/protocol"
import { jsonValue } from "@bjornpagen/grizzle-text/utf8"
import { Array as Arr, Console, Effect, FileSystem, Number as Num, String as Str } from "effect"
import { readSnapshot } from "#cli/snapshot.ts"

/** Target synthetic snapshot size in ASCII characters, matching an ~80 MB installation snapshot. */
const syntheticTargetChars = 80_000_000

/** Number of synthetic `writeFunction` objects holding large PL/pgSQL bodies. */
const writeFunctionCount = 240

/** Number of synthetic `function` objects holding medium SQL bodies. */
const helperFunctionCount = 1_700

/** Number of measured warm iterations after the initial cold run. */
const measuredRuns = 3

/** One timed invocation of a reader on the snapshot text. */
interface Timing {
	readonly wallMillis: number
	readonly cpuMillis: number
	readonly megabytesPerSecond: number
}

/** Measures wall time and process CPU time for one synchronous call over `bytes` UTF-8 bytes. */
const measure = (bytes: number, run: () => void): Timing => {
	const cpuStart = process.cpuUsage()
	const wallStart = performance.now()
	run()
	const wallMillis = performance.now() - wallStart
	const cpuDelta = process.cpuUsage(cpuStart)
	const cpuMillis = (cpuDelta.user + cpuDelta.system) / 1_000
	const megabytesPerSecond = cpuMillis > 0 ? bytes / 1_000_000 / (cpuMillis / 1_000) : 0
	return { wallMillis, cpuMillis, megabytesPerSecond }
}

/** Formats one timing row with fixed decimal places. */
const formatTiming = (label: string, t: Timing): string =>
	`${Str.padEnd(28)(label)} wall=${t.wallMillis.toFixed(1)} ms  cpu=${t.cpuMillis.toFixed(1)} ms  (${t.megabytesPerSecond.toFixed(1)} MB/s)`

/** Builds a valid canonical `SemanticDesc` holding relations, keys, derived relations, and constraints. */
const syntheticDescription = () => {
	const Box = g.relation(
		"Box",
		{ id: g.int4, label: g.str.bytes(64), size: g.accumulated(g.natural, g.Monoid.count) },
		(b) => [b.id]
	)
	const Item = g.relation("Item", { box: g.int4, id: g.int4, note: g.str.bytes(128) }, (i) => [
		i.box,
		i.id
	])
	const Boxes = g.derivedRelation("Boxes", (r) => {
		const { b } = r.vars({ b: Box })
		return r.atom(Box, { id: b.id, label: b.label }).project({ id: b.id, label: b.label })
	})
	const size = g.counted(
		"size",
		g.hidden,
		g.on(Item, (i) => [i.box]),
		g.slots(Box, (b) => b.size)
	)
	const Bench = g.schema("Bench", [Box, Item, Boxes], [size])
	const described = descOf(process.cwd(), [
		{ module: "bench.schema.ts", export: "Bench", value: Bench }
	])
	if (described.kind === "refused") {
		return Effect.die(`synthetic description refused: ${textOf(described.refusals)}`)
	}
	const [input] = described.inputs
	return input === undefined
		? Effect.die("synthetic description produced no installation")
		: Effect.succeed(input.description)
}

/** Synthesizes a realistic ~80 MB canonical v5 snapshot dominated by PL/pgSQL `writeFunction` and `function` statements. */
const synthesizeSnapshot = Effect.gen(function* () {
	const description = yield* syntheticDescription()
	const sqlLine =
		'  IF EXISTS (SELECT 1 FROM "Bench"."Item" AS i WHERE i."box" = p_box AND i."id" = p_id) THEN\n' +
		"    PERFORM pg_advisory_xact_lock(42, p_box);\n" +
		'    INSERT INTO "Bench"."Item" ("box", "id", "note") VALUES (p_box, p_id, p_note);\n' +
		"  END IF;\n"
	const helperBody = `CREATE OR REPLACE FUNCTION "__grizzle__Bench"."fn_helper"(p_box int4, p_id int4, p_note text) RETURNS void LANGUAGE plpgsql AS $f$\nBEGIN\n${Str.repeat(24)(sqlLine)}END;\n$f$;`
	const remainingForWrites = Math.max(
		1_000_000,
		syntheticTargetChars - helperFunctionCount * helperBody.length
	)
	const perWriteChars = Math.ceil(remainingForWrites / writeFunctionCount)
	const writeRepeats = Math.max(1, Math.ceil(perWriteChars / sqlLine.length))
	const writeBody = `CREATE OR REPLACE FUNCTION "__grizzle__Bench"."fn_write"(p_box int4, p_id int4, p_note text) RETURNS void LANGUAGE plpgsql AS $f$\nBEGIN\n${Str.repeat(writeRepeats)(sqlLine)}END;\n$f$;`
	const objects: Array<Readonly<Record<string, unknown>>> = []
	for (let i = 0; i < writeFunctionCount; i += 1) {
		objects.push({
			key: {
				class: "function",
				parts: ["__grizzle__Bench", `write_${Str.padStart(4, "0")(`${i}`)}`]
			},
			kind: "writeFunction",
			statements: [writeBody]
		})
	}
	for (let i = 0; i < helperFunctionCount; i += 1) {
		objects.push({
			key: {
				class: "function",
				parts: ["__grizzle__Bench", `helper_${Str.padStart(4, "0")(`${i}`)}`]
			},
			kind: "function",
			statements: [helperBody]
		})
	}
	objects.push({
		key: { class: "index", parts: ["Bench", "Item_box"] },
		kind: "index",
		owner: { key: { class: "typeRel", parts: ["Bench", "Item"] }, kind: "ownedBy" },
		statements: ['CREATE INDEX "Item_box" ON "Bench"."Item" ("box");']
	})
	return textOf({
		description,
		format: "grizzle.snapshot",
		generation: { ordinal: 0 },
		objects,
		root: description.root,
		version: 5
	})
})

/** Computes the median timing by CPU milliseconds from a non-empty list of timings. */
const medianTiming = (timings: Arr.NonEmptyReadonlyArray<Timing>): Timing => {
	const sorted = Arr.sort(timings, (a: Timing, b: Timing) => Num.Order(a.cpuMillis, b.cpuMillis))
	return sorted[Math.floor(sorted.length / 2)] ?? sorted[0]
}

const main = Effect.gen(function* () {
	const fs = yield* FileSystem.FileSystem
	const args = yield* Effect.sync((): ReadonlyArray<string> => process.argv.slice(2))
	const [inputPath] = args
	const text =
		inputPath !== undefined ? yield* fs.readFileString(inputPath) : yield* synthesizeSnapshot
	const label = inputPath ?? "synthetic ~80 MB v5 snapshot"
	const bytes = new TextEncoder().encode(text).byteLength
	yield* Console.log(
		`Snapshot: ${label} (${text.length.toLocaleString("en-US")} chars, ${(bytes / 1_000_000).toFixed(2)} MB)`
	)

	const runJsonParse = () => {
		const value = jsonValue(text)
		if (typeof value !== "object" || value === null) {
			throw new Error("jsonValue did not return an object")
		}
	}
	const runReadCanonical = () => {
		const res = readCanonical(text)
		if (res.kind !== "read") {
			throw new Error(`readCanonical failed: ${res.detail}`)
		}
	}
	const runReadSnapshot = () => {
		const res = readSnapshot(text)
		if (res.kind !== "read") {
			throw new Error(`readSnapshot failed: ${res.detail}`)
		}
	}

	const coldParse = measure(bytes, runJsonParse)
	const coldCanonical = measure(bytes, runReadCanonical)
	const coldSnapshot = measure(bytes, runReadSnapshot)

	const warmParse: Array<Timing> = []
	const warmCanonical: Array<Timing> = []
	const warmSnapshot: Array<Timing> = []
	for (let i = 0; i < measuredRuns; i += 1) {
		warmParse.push(measure(bytes, runJsonParse))
		warmCanonical.push(measure(bytes, runReadCanonical))
		warmSnapshot.push(measure(bytes, runReadSnapshot))
	}

	yield* Console.log("Cold run:")
	yield* Console.log(`  ${formatTiming("jsonValue (JSON.parse)", coldParse)}`)
	yield* Console.log(`  ${formatTiming("readCanonical", coldCanonical)}`)
	yield* Console.log(`  ${formatTiming("readSnapshot", coldSnapshot)}`)

	if (
		Arr.isReadonlyArrayNonEmpty(warmParse) &&
		Arr.isReadonlyArrayNonEmpty(warmCanonical) &&
		Arr.isReadonlyArrayNonEmpty(warmSnapshot)
	) {
		const medParse = medianTiming(warmParse)
		const medCanonical = medianTiming(warmCanonical)
		const medSnapshot = medianTiming(warmSnapshot)
		yield* Console.log(`Warm median (${measuredRuns} runs):`)
		yield* Console.log(`  ${formatTiming("jsonValue (JSON.parse)", medParse)}`)
		yield* Console.log(
			`  ${formatTiming("readCanonical", medCanonical)}  [${(medCanonical.cpuMillis / medParse.cpuMillis).toFixed(2)}x JSON.parse]`
		)
		yield* Console.log(
			`  ${formatTiming("readSnapshot", medSnapshot)}  [${(medSnapshot.cpuMillis / medParse.cpuMillis).toFixed(2)}x JSON.parse]`
		)
	}
	return 0
})

runDevtool(main)
