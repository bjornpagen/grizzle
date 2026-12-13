/** What the properties of load-size.test.ts read: their spaces, their specifications and their features. */

import { array, element, followed, int, map, weighted } from "@bjornpagen/testing/gen"
import type { Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Number as Num } from "effect"
import type { ApplyBytes } from "#adapter/load/size.ts"

/**
 * A server an apply is timed on, as the pace's model states it: an apply of b bytes takes `fixedMillis + b ×
 * microsPerByte / 1000` ms of round trip, its login's SLA is `slaMillis`, and every document is `documentBytes`. Its
 * fixed cost is at most a quarter of the SLA, so each apply below half the fixed point grows by at least a third and
 * the fixed point's error at least halves past it; its documents are drawn by how many the fixed point holds, 0 to
 * 1,000, so a case follows its load through every apply without walking millions of documents.
 */
export interface PacedServer {
	readonly fixedMillis: number
	readonly microsPerByte: number
	readonly slaMillis: number
	readonly documentBytes: number
}

/**
 * The bytes of the largest apply whose one pass ends within half the SLA (`applyPasses`), the pace's fixed point:
 * F + c·b = sla / 2, so b = (sla / 2 - F) / c.
 */
const fixedPointOf = (slaMillis: number, fixedMillis: number, microsPerByte: number): number =>
	((slaMillis / 2 - fixedMillis) * 1000) / microsPerByte

export const fixedPointBytes = (server: PacedServer): number =>
	fixedPointOf(server.slaMillis, server.fixedMillis, server.microsPerByte)

export const pacedServer: Gen<PacedServer> = map(
	followed(int(1_000, 120_000), (slaMillis) =>
		followed(int(0, Math.floor(slaMillis / 4)), () => followed(int(1, 50_000), () => int(0, 1_000)))
	),
	([slaMillis, [fixedMillis, [microsPerByte, documentsAtFixedPoint]]]) => {
		const fixed = fixedPointOf(slaMillis, fixedMillis, microsPerByte)
		return {
			slaMillis,
			fixedMillis,
			microsPerByte,
			documentBytes: Math.max(
				1,
				documentsAtFixedPoint === 0
					? Math.ceil(fixed) + 1
					: Math.floor(fixed / documentsAtFixedPoint)
			)
		}
	}
)

/** The milliseconds `server` takes over one pass of an apply of `bytes`. */
export const passMillis = (server: PacedServer, bytes: number): number =>
	server.fixedMillis + (bytes * server.microsPerByte) / 1000

/** Why a paced load's case reaches what it does. */
export type PaceFeature =
	| "a fixed point of several documents"
	| "a fixed point under one document"
	| "a load of no fixed cost"

export const paceFeatures = [
	"a fixed point of several documents",
	"a fixed point under one document",
	"a load of no fixed cost"
] as const

export const paceFeaturesOf = (server: PacedServer): ReadonlyArray<PaceFeature> => [
	fixedPointBytes(server) >= 2 * server.documentBytes
		? "a fixed point of several documents"
		: "a fixed point under one document",
	...(server.fixedMillis === 0 ? (["a load of no fixed cost"] as const) : [])
]

/** A cut's case: the budget the next apply has, and the bytes of the documents after it. */
interface CutCase {
	readonly bytes: ApplyBytes
	readonly sizes: ReadonlyArray<number>
}

export const cutCase: Gen<CutCase> = map(
	followed(
		weighted([
			[1, element([-1] as const)],
			[3, int(0, 60)]
		]),
		() => array(int(0, 20), { min: 1, max: 8 })
	),
	([budget, sizes]) => ({
		bytes: budget < 0 ? { kind: "one" } : { kind: "bytes", bytes: budget },
		sizes
	})
)

/**
 * The specification of a cut, by brute force: the longest prefix, at least one document, whose bytes past its first
 * document's are within the budget, none past the first where the budget is one document.
 */
export const specifiedCut = (c: CutCase): number => {
	let taken = 1
	for (; taken < c.sizes.length; taken += 1) {
		const sum = Num.sumAll(c.sizes.slice(0, taken + 1))
		if (c.bytes.kind === "one" || sum > c.bytes.bytes) {
			return taken
		}
	}
	return taken
}

/** Why a cut's case reaches what it does. */
export type CutFeature =
	| "a cut by the bytes"
	| "a cut at the end"
	| "a first document past the budget taken alone"
	| "a single document by an unmeasured pace"

export const cutFeatures = [
	"a cut by the bytes",
	"a cut at the end",
	"a first document past the budget taken alone",
	"a single document by an unmeasured pace"
] as const

export const cutFeaturesOf = (c: CutCase): ReadonlyArray<CutFeature> => {
	const first = Arr.getUnsafe(c.sizes, 0)
	return [
		specifiedCut(c) < c.sizes.length ? "a cut by the bytes" : "a cut at the end",
		...(c.bytes.kind === "bytes" && first > c.bytes.bytes
			? (["a first document past the budget taken alone"] as const)
			: []),
		...(c.bytes.kind === "one" && c.sizes.length > 1
			? (["a single document by an unmeasured pace"] as const)
			: [])
	]
}
