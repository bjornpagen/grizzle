/**
 * A load's packer (adapter/load/size.ts): its pace sizes each apply from the session's own measured applies so that,
 * under the model F + c·b of an apply's round trip, no apply's pass outlasts its share of the login's SLA and the
 * applies converge on the largest that share carries, from one document, with no caller's count and no growth factor;
 * an apply abandoned at its SLA halves the next; its cut takes the longest run of documents within the bytes, at least
 * one; and a load program whose apply's lock entries pass the server's max_locks_per_transaction is refused.
 *
 * Box: drawn servers (SLA 1 to 120 s, fixed cost up to a quarter of it, 1 to 50,000 µs a byte, 0 to 1,000 documents at
 * the fixed point), and drawn cuts (budgets of one document or 0 to 60 bytes, runs of 1 to 8 documents of 0 to 20
 * bytes).
 * Oracle: specification, the fixed point F + c·b = sla / 2 (load-size.fixtures.ts fixedPointBytes) and brute-force cuts
 * (specifiedCut).
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { array, finite, followed, int, map } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Number as Num, String as Str } from "effect"
import {
	applyBytes,
	applyMostBytes,
	applyPasses,
	cut,
	LoadLocksShort,
	locksFit,
	type Pace,
	paceOf,
	unmeasured
} from "#adapter/load/size.ts"
import {
	type CutFeature,
	cutCase,
	cutFeatures,
	cutFeaturesOf,
	fixedPointBytes,
	type PacedServer,
	type PaceFeature,
	paceFeatures,
	paceFeaturesOf,
	pacedServer,
	passMillis,
	specifiedCut
} from "#test/unit/adapter/load-size.fixtures.ts"

/**
 * The applies a paced load is followed over: below half the fixed point each apply grows by at least a third (its fixed
 * cost at most a quarter of the SLA), so log(1,000 documents) / log(4/3), 25 applies, reach it from one document, and
 * past it the error at least halves, 10 more over 1,000 documents; four times that.
 */
const applies = 140

const nanosOf = (millis: number): bigint => BigInt(Math.ceil(millis * 1_000_000))

/**
 * The documents a paced load offers each apply, by their bytes: two past the fixed point's, each of the server's
 * bytes, so an apply the pace sizes within its share never reads them all.
 */
const documents = (server: PacedServer): ReadonlyArray<number> =>
	Array.from(
		{ length: Math.floor(fixedPointBytes(server) / server.documentBytes) + 2 },
		() => server.documentBytes
	)

/**
 * A load paced by its own applies keeps each apply's pass within half its SLA, wherever it holds more than one
 * document, and settles where one more document would no longer grow it: an apply of k documents whose pass takes at
 * least k / (k + 1) of its share, the ratio the pace's floor to whole documents leaves (the pace grows an apply of k
 * only where its share over its pass is at least 1 + 1/k); an apply abandoned at its SLA halves the next.
 */
export const aPacedLoadKeepsEveryApplyWithinItsShareAndConvergesOnTheLargestItCarries =
	property.explore(pacedServer, {
		needs: {},
		situations: paceFeatures satisfies ReadonlyArray<Reached<PaceFeature>>,
		check: (_, c: Case<PaceFeature>) => (server) =>
			Effect.sync(() => {
				c.noteAll(paceFeaturesOf(server))
				const budget = { slaNanos: nanosOf(server.slaMillis) }
				const share = server.slaMillis / applyPasses
				const offered = documents(server)
				let pace: Pace = unmeasured
				let taken = 0
				for (let n = 0; n < applies; n += 1) {
					taken = cut(applyBytes(budget, pace), offered)
					const millis = passMillis(server, taken * server.documentBytes)
					if (taken > 1) {
						assert.ok(
							millis <= share * (1 + 1e-9),
							`apply ${n} of ${taken} documents takes ${millis} ms a pass, within half the SLA, ${share} ms`
						)
					}
					pace = paceOf({ bytes: taken * server.documentBytes, nanos: nanosOf(millis) })
				}
				const last = taken * server.documentBytes
				if (fixedPointBytes(server) >= server.documentBytes) {
					assert.ok(
						passMillis(server, last) >=
							(share * last) / ((taken + 1) * server.documentBytes + 1) - 1e-6,
						`after ${applies} applies an apply of ${taken} documents takes ${passMillis(server, last)} ms a pass, at least ${taken}/${taken + 1} of its share ${share} ms`
					)
				}
				const abandoned = applyBytes(budget, paceOf({ bytes: last, nanos: budget.slaNanos }))
				assert.ok(
					abandoned.kind === "bytes" && abandoned.bytes <= last / 2,
					`an apply of ${last} bytes abandoned at its SLA leaves the next at most half of them`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the pace's fixed point F + c·b = sla / applyPasses, reached from below under an apply's round trip F + c·b"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/load/size.ts",
				original: "/ nanosPerMilli / applyPasses)",
				replacement: "/ nanosPerMilli)",
				why: "Each apply sized to the whole SLA for one pass: its second pass, a refusal's rewrite, outlasts the SLA; the property sees a pass past half the SLA."
			},
			{
				file: "packages/grizzle/src/adapter/load/size.ts",
				original: '\t\t\treturn { kind: "one" }',
				replacement: '\t\t\treturn { kind: "bytes", bytes: 1e12 }',
				why: "An unmeasured session's first apply takes every document it is offered: a pass past half the SLA."
			}
		]
	})

/** A cut is the longest run of documents within the bytes, at least one document. */
export const aCutTakesTheLongestRunOfDocumentsWithinItsBytesAndAtLeastOne = property.explore(
	cutCase,
	{
		needs: {},
		situations: cutFeatures satisfies ReadonlyArray<Reached<CutFeature>>,
		check: (_, c: Case<CutFeature>) => (given) =>
			Effect.sync(() => {
				c.noteAll(cutFeaturesOf(given))
				assert.equal(cut(given.bytes, given.sizes), specifiedCut(given))
			}),
		oracle: { kind: "specification", name: "brute-force cuts (specifiedCut)" },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/load/size.ts",
				original: '\t\tif (taken > 0 && (bytes.kind === "one" || sum + size > bytes.bytes)) {',
				replacement: '\t\tif (bytes.kind === "one" || sum + size > bytes.bytes) {',
				why: "A first document past the budget is cut to no apply at all, and the load never moves; the cut takes 0 where the brute force takes 1."
			},
			{
				file: "packages/grizzle/src/adapter/load/size.ts",
				original: '\t\tif (taken > 0 && (bytes.kind === "one" || sum + size > bytes.bytes)) {',
				replacement: '\t\tif (taken > 0 && (bytes.kind === "one" || sum + size >= bytes.bytes)) {',
				why: "A run whose bytes are exactly the budget is cut one document short; the cut disagrees with the brute force."
			}
		]
	}
)

/**
 * An apply's cut bytes stay within jsonb's bound for the keys its checks gather (applyMostBytes), whatever its SLA and
 * pace: the bytes applyBytes gives never pass it, and a cut of more than one document holds at most that many bytes.
 */
export const anApplyNeverCarriesMoreThanJsonbsBoundForItsKeysWhateverItsSlaAndPace =
	property.explore(
		map(
			followed(int(1, 2_147_483_646), () =>
				followed(int(0, 1_000_000_000), () => array(int(0, 50_000_000), { min: 1, max: 6 }))
			),
			([slaMillis, [bytesPerMilli, sizes]]) => ({ slaMillis, bytesPerMilli, sizes })
		),
		{
			needs: {},
			situations: [],
			check: () => (given) =>
				Effect.sync(() => {
					const bytes = applyBytes(
						{ slaNanos: BigInt(given.slaMillis) * 1_000_000n },
						{ kind: "paced", bytesPerMilli: given.bytesPerMilli }
					)
					assert.ok(
						bytes.kind === "bytes" && bytes.bytes <= applyMostBytes,
						`${bytes.kind === "bytes" ? bytes.bytes : "one"} bytes within ${applyMostBytes}`
					)
					const taken = cut(bytes, given.sizes)
					const sum = Num.sumAll(given.sizes.slice(0, taken))
					assert.ok(
						taken === 1 || sum <= applyMostBytes,
						`a cut of ${taken} documents holds ${sum} bytes, within ${applyMostBytes}`
					)
				}),
			oracle: {
				kind: "specification",
				name: "jsonb's 2^28 - 1 bytes over JSON's 6 bytes a control character"
			},
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/adapter/load/size.ts",
					original: "\t\t\t\tbytes: Math.min(\n\t\t\t\t\tapplyMostBytes,\n",
					replacement: "\t\t\t\tbytes: Math.max(\n\t\t\t\t\t0,\n",
					why: "An apply carries whatever its SLA and pace allow: a fast server's apply gathers its keys into a jsonb past 2^28 - 1 bytes, and the statement fails."
				}
			]
		}
	)

/** A load program's apply fits a server exactly where its entries are within max_locks_per_transaction. */
export const aLoadProgramFitsExactlyWhereItsApplysLockEntriesAreWithinMaxLocksPerTransaction =
	property.exhaust(finite(int(0, 8)), {
		needs: {},
		situations: [],
		check: () => (entries) =>
			Effect.sync(() => {
				const fit = locksFit("loadItemPublished", entries, 4)
				assert.equal(fit.kind, entries <= 4 ? "fits" : "short", `${entries} entries against 4`)
				if (fit.kind === "short") {
					assert.ok(fit.refusal instanceof LoadLocksShort, "its refusal is a LoadLocksShort")
					assert.ok(
						Str.includes(`max_locks_per_transaction to ${entries} or more`)(fit.refusal.message),
						"its refusal names the setting and the value that holds the apply"
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "one transaction holds at most max_locks_per_transaction entries"
		},
		box: "applies of 0 to 8 entries against a server of 4",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/load/size.ts",
				original: "\tentries <= maxLocksPerTransaction",
				replacement: "\tentries < maxLocksPerTransaction",
				why: "An apply of exactly max_locks_per_transaction entries, which the server holds, is refused at 4."
			}
		]
	})
