import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { CallCounter, processCalls } from "@bjornpagen/testing/calls"
import { census } from "@bjornpagen/testing/census"
import { isolate } from "@bjornpagen/testing/isolate"
import { Effect } from "effect"
import { PropsUnder } from "#compiler/analysis/physical/analyze.ts"
import type { Phases } from "#compiler/core/phase.ts"
import { trusted } from "#compiler/core/trusted.ts"
import { noneKept, servableChanges } from "#compiler/program/workload/change.ts"
import { PreparedWrite } from "#compiler/write/program/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import {
	changeLoginOf,
	installationOf,
	type Program
} from "#test/unit/program/prepared-once.fixtures.ts"

/**
 * What prepared-once.test.ts reads off a heap, run in an isolate of its own (`@bjornpagen/testing/isolate`), which
 * holds the login's compile (program/workload/change.ts and what it reads, through prepared-once.fixtures.ts) and the
 * case's login alone, so its counts scan that heap and nothing its worker ran before.
 */

/**
 * The CPU the isolate's open may spend (property.ts Need budget): its thread started and this module imported there,
 * the compiler's change compile, the call counter and effect.
 *
 * @limitKind measured
 * @owner test/unit/program/prepared-once.test.ts's isolate
 * @unit milliseconds of CPU
 * @scope each open of the isolate on a worker
 * @evidence ~/.cache/grizzle/T-HEAPISO-scratch/probe2.mjs over this module (lane P-HEAPMODS): imported, it holds a
 *   44.9 MB heap, a count over it 586 ms of CPU at load average ~50; a worker thread importing grizzle's whole
 *   closed-index test module spent 3.6 s of CPU at load average ~400 (lane T-HEAPISO)
 * @observed 2026-12-02 05:40 UTC
 * @environment cassowary, Ubuntu 26.04 on arm64 in AWS, 64 cores and 247 GiB, shared, Node 26.13.1
 * @workload one thread started and this module imported in it
 * @result this module's closure is a part of the 3.6 s a whole test module took
 * @decision 10 s: past it the open is a runaway, at any load the machine has shown
 * @revalidate a change to what this module imports, a Node upgrade, another machine
 */
const isolateBudgetMillis = 10_000

/** The isolate. */
export const preparedOnce = isolate(import.meta.url, isolateBudgetMillis)

/**
 * The physical analyses (one for each placement held) and the prepared writes alive, after a full collection: one census
 * of the heap for both.
 */
const aliveAt = () => census({ analyses: PropsUnder, prepared: PreparedWrite })

/** Nothing counted: what callCounts runs a measured effect under, code the restart of its counting leaves cold. */
const cold = {} as const

/** The heap around a login's compile (heapOverCompile), and how many roles its compile holds. */
interface HeapOverCompile {
	readonly analysesBefore: number
	readonly preparedBefore: number
	readonly atEach: ReadonlyArray<number>
	readonly atLast: number
	readonly analysesAfter: number
	readonly preparedAfter: number
	readonly roles: number
}

/**
 * The login's compile as generate compiles it (servableChanges) and the heap around it, read in one synchronous run of the
 * compile, so no other code of the isolate runs between two counts and each count's difference from the ones before it
 * is exactly what this compile left alive (each count a census of the heap after a full collection, one for every class it
 * counts, @bjornpagen/testing/census): the physical
 * analyses and the prepared writes alive before the compile; at each of its one role's ChangeSets' start, the prepared
 * writes alive (its member's own alone); at its last ChangeSet's start, where each earlier member has compiled, the
 * analyses alive (none past the compile that read it); and both once the login compiled, its compile held.
 */
const heapOverCompile = (
	login: ReturnType<typeof changeLoginOf>,
	members: number
): HeapOverCompile => {
	const before = aliveAt()
	const atEach: Array<number> = []
	let atLast = -1
	const phases: Phases = {
		report: (phase, edge) => {
			if (phase.name !== "changeSet" || edge !== "start") {
				return
			}
			const at = aliveAt()
			atEach.push(at.prepared)
			if (atEach.length === members) {
				atLast = at.analyses
			}
		}
	}
	const roles = succeeded(
		servableChanges(login, installationOf(login), phases, noneKept),
		"the login's compile"
	)
	const after = aliveAt()
	return {
		analysesBefore: before.analyses,
		preparedBefore: before.prepared,
		atEach,
		atLast,
		analysesAfter: after.analyses,
		preparedAfter: after.prepared,
		roles: roles.size
	}
}

/**
 * A one-role login's compile and the heap around it (heapOverCompile), on code the restart of this thread's call counter
 * left cold (@bjornpagen/testing/calls processCalls, which counts as its worker does, prepared-once.test.ts's property
 * holding callCounting among its needs). Its login and answer are the test's own data, through the trusted door both
 * ways.
 */
export const compiledHeap = preparedOnce.entry(
	{
		value: trusted<NonEmptyReadonlyArray<ReadonlyArray<Program>>>,
		answer: trusted<HeapOverCompile>
	},
	(drawn) =>
		Effect.runSync(
			Effect.map(
				callCounts(
					Effect.sync(() => heapOverCompile(changeLoginOf(drawn), drawn[0].length)),
					cold
				),
				([heap]) => heap
			).pipe(Effect.provideService(CallCounter, processCalls))
		)
)
