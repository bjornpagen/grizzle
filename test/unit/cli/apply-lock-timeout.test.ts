/**
 * Per-attempt PostgreSQL `lock_timeout` clamping for `grizzle migrate` (packages/cli/src/apply.ts): every transaction
 * attempt bounds its lock wait to at least 1 ms (never 0, which disables PostgreSQL's `lock_timeout` and lets an
 * `ACCESS EXCLUSIVE` DDL request wedge PostgreSQL's FIFO lock queue indefinitely) and at most 1_000 ms.
 *
 * Oracle: the specification, apply.ts's `attemptLockTimeoutMillis` (strictly positive clamp `[1, 1000]` over integer
 * milliseconds, monotone in the remaining budget).
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { attemptLockTimeoutMillis } from "#cli/apply.ts"

type LockTimeoutSituation =
	| "below or at 1 ms"
	| "strictly inside (1, 1000) ms"
	| "at or above 1000 ms"

const remainingNanosGen: Gen<bigint> = weighted([
	[2, (source) => -BigInt(source.draw(int(0, 10_000_000))) * 1_000n],
	[2, (source) => BigInt(source.draw(int(0, 999_999)))],
	[
		4,
		(source) =>
			BigInt(source.draw(int(1, 1_000))) * 1_000_000n + BigInt(source.draw(int(0, 999_999)))
	],
	[
		3,
		(source) =>
			BigInt(source.draw(int(1_001, 600_000))) * 1_000_000n + BigInt(source.draw(int(0, 999_999)))
	],
	[1, (source) => BigInt(source.draw(int(1, 1_000_000))) * 1_000_000_000_000n]
])

const pairGen: Gen<Readonly<{ a: bigint; b: bigint }>> = (source) => ({
	a: source.draw(remainingNanosGen),
	b: source.draw(remainingNanosGen)
})

const expectedMillis = (remainingNanos: bigint): number => {
	const wholeMillis = remainingNanos / 1_000_000n
	if (wholeMillis <= 1n) {
		return 1
	}
	return wholeMillis >= 1_000n ? 1_000 : Number(wholeMillis)
}

/** Every attempt's `SET LOCAL lock_timeout` stays strictly in `[1, 1000]` ms and monotone in remaining budget. */
export const eachAttemptLockTimeoutIsPositiveCappedAndMonotone = property.explore(pairGen, {
	needs: {},
	situations: [
		"below or at 1 ms",
		"strictly inside (1, 1000) ms",
		"at or above 1000 ms"
	] satisfies ReadonlyArray<Reached<LockTimeoutSituation>>,
	check:
		(_, c: Case<LockTimeoutSituation>) =>
		({ a, b }) =>
			Effect.sync(() => {
				const gotA = attemptLockTimeoutMillis(a)
				const gotB = attemptLockTimeoutMillis(b)
				if (a <= 1_999_999n) {
					c.note("below or at 1 ms")
				} else if (a < 1_000_000_000n) {
					c.note("strictly inside (1, 1000) ms")
				} else {
					c.note("at or above 1000 ms")
				}
				assert.ok(
					Number.isInteger(gotA) && gotA >= 1 && gotA <= 1_000,
					`a=${String(a)}: must stay in [1, 1000] ms, got ${String(gotA)}`
				)
				assert.equal(gotA, expectedMillis(a), `a=${String(a)}: exact clamped milliseconds`)
				assert.equal(gotB, expectedMillis(b), `b=${String(b)}: exact clamped milliseconds`)
				if (a <= b) {
					assert.ok(
						gotA <= gotB,
						`monotone: ${String(a)} <= ${String(b)} => ${String(gotA)} <= ${String(gotB)}`
					)
				} else {
					assert.ok(
						gotB <= gotA,
						`monotone: ${String(b)} <= ${String(a)} => ${String(gotB)} <= ${String(gotA)}`
					)
				}
			}),
	oracle: {
		kind: "specification",
		name: "packages/cli/src/apply.ts attemptLockTimeoutMillis"
	},
	kept: [],
	kills: [
		{
			file: "packages/cli/src/apply.ts",
			original: "if (remainingMillis <= 1n) {\n\t\treturn 1\n\t}",
			replacement: "if (remainingMillis < 0n) {\n\t\treturn 0\n\t}",
			why: "Returning 0 disables PostgreSQL's lock_timeout instead of bounding the lock wait."
		},
		{
			file: "packages/cli/src/apply.ts",
			original: "return Number(remainingMillis < maxMillis ? remainingMillis : maxMillis)",
			replacement: "return Number(remainingMillis)",
			why: "Dropping the per-attempt cap lets an ACCESS EXCLUSIVE DDL request hold PostgreSQL's FIFO lock queue for the full --lock-wait."
		}
	]
})
