#!/usr/bin/env -S node
import { regexDfaLimits } from "@bjornpagen/grizzle-text/regex/limits"
import { buildNfa } from "@bjornpagen/grizzle-text/regex/nfa"
import { WholeMatcher } from "@bjornpagen/grizzle-text/regex/whole"
import { xsdPattern } from "@bjornpagen/grizzle-text/regex/xsd"
import * as NodeRuntime from "@effect/platform-node/NodeRuntime"
import * as NodeServices from "@effect/platform-node/NodeServices"
import { Array as Arr, Console, Data, DateTime, Effect, pipe, String as Str } from "effect"
import {
	type RunIdentity,
	runIdentity,
	sourceIdentity,
	writeRunRecord
} from "#bench/cold/identity.ts"
import { type Summary, summarize } from "#bench/cold/stats.ts"
import { type Admitted, type Refused, wholeCases } from "#test/support/text/whole-cases.ts"

/**
 * The whole matcher's benchmark, `pnpm bench whole`: packages/text/src/regex/whole.ts WholeMatcher.of on every case of
 * test/support/text/whole-cases.ts wholeCases, and, of each it admits, its membership of the case's text, up to
 * one MiB, the time the test states as counts (the states a refusal stops at, one table cell a code point) and never
 * measures itself. Each case's NFA is built once, untimed; the construction runs `runs` times, then the membership
 * `runs` times, one after another in this one process, the first of each cold, each timed by its user-mode CPU
 * (process.cpuUsage), which counts this thread's own instructions and, on a shared host, what contends for its caches.
 * The record, with its full identity, goes to bench/results/whole/whole-<time>.json, one file a run, and a table is
 * printed: a refusal's CPU against the bounded work it stops at, and a read's against the cold submit budget of 250 ms
 * a MiB. The machine is a virtual one, its timings noisy: the record is information, and the exit status reports only
 * whether the run completed with every case as the test states it.
 */
const runs = 7

/** One case's construction and, where it is admitted, its membership: each run's milliseconds, the first cold. */
interface WholeCase {
	readonly label: string
	readonly kind: "refused" | "admitted"
	readonly states: number
	readonly constructMs: Summary
	readonly readMs: Summary | "refused"
	readonly codePoints: number
}

/** One run's record: its identity, the bounds the construction runs under, and every case. */
interface WholeRecord {
	readonly identity: RunIdentity
	readonly limits: typeof regexDfaLimits
	readonly cases: ReadonlyArray<WholeCase>
}

/** A case the matcher does not construct or refuse as the test states it. */
class CaseMoved extends Data.TaggedError("CaseMoved")<{
	readonly label: string
	readonly reason: string
}> {}

/** The user-mode CPU `run` takes, in milliseconds. */
const userMs = (run: () => unknown): number => {
	const before = process.cpuUsage()
	run()
	return process.cpuUsage(before).user / 1000
}

const runCase = Effect.fn("runCase")(function* (c: Refused | Admitted) {
	const parsed = xsdPattern(c.xsd)
	if (!parsed.ok) {
		return yield* new CaseMoved({ label: c.label, reason: "its pattern does not parse" })
	}
	const nfa = buildNfa(parsed.value)
	const constructMs = summarize(Arr.makeBy(runs, () => userMs(() => WholeMatcher.of(nfa))))
	const made = WholeMatcher.of(nfa)
	switch (c.kind) {
		case "refused": {
			if (made.ok || made.error.spent.work !== c.spent.work) {
				return yield* new CaseMoved({ label: c.label, reason: "not refused at its stated spend" })
			}
			return {
				label: c.label,
				kind: c.kind,
				states: c.spent.states,
				constructMs,
				readMs: "refused",
				codePoints: 0
			} satisfies WholeCase
		}
		case "admitted": {
			if (!made.ok) {
				return yield* new CaseMoved({ label: c.label, reason: "refused" })
			}
			const readMs = summarize(Arr.makeBy(runs, () => userMs(() => made.value.matches(c.text))))
			return {
				label: c.label,
				kind: c.kind,
				states: made.value.states,
				constructMs,
				readMs,
				codePoints: c.text.length
			} satisfies WholeCase
		}
	}
})

const scope =
	"packages/text/src/regex/whole.ts WholeMatcher.of and its matches, each timed by user-mode CPU around one call; the pattern's parse and NFA build are outside it, and memory is not measured"

const row = (c: WholeCase): string =>
	Arr.join(
		[
			`  ${pipe(c.label, Str.padEnd(56))}`,
			`${c.kind} at ${pipe(String(c.states), Str.padStart(5))} states`,
			`construct p50 ${pipe(c.constructMs.p50.toFixed(1), Str.padStart(8))} ms`,
			c.readMs === "refused"
				? ""
				: `read p50 ${pipe(c.readMs.p50.toFixed(1), Str.padStart(8))} ms over ${String(c.codePoints)} code points`
		],
		"  "
	)

const main = Effect.gen(function* () {
	const source = yield* sourceIdentity
	const startedAt = yield* DateTime.now
	const cases = yield* Effect.forEach(wholeCases, (c) =>
		Effect.tap(runCase(c), (w) => Console.info(row(w)))
	)
	const identity = yield* runIdentity({
		benchmark: "whole",
		phases: ["WholeMatcher.of", "matches"],
		scope,
		options: { runs, startedAt: DateTime.formatIso(startedAt) },
		source
	})
	const record: WholeRecord = { identity, limits: regexDfaLimits, cases }
	yield* writeRunRecord(startedAt, record)
})

NodeRuntime.runMain(
	main.pipe(
		Effect.catchTags({
			CaseMoved: (e) =>
				Effect.andThen(
					Console.error(`${e.label}: ${e.reason}`),
					Effect.sync(() => {
						process.exitCode = 1
					})
				)
		}),
		Effect.provide(NodeServices.layer)
	)
)
