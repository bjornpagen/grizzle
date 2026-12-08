import { CallCounter, processCalls } from "@bjornpagen/testing/calls"
import { census } from "@bjornpagen/testing/census"
import { isolate } from "@bjornpagen/testing/isolate"
import { Effect } from "effect"
import { trusted } from "#compiler/core/trusted.ts"
import { Fold } from "#compiler/ir/fold.ts"
import { analyzeLogical, everyNode } from "#compiler/logical/annotate.ts"
import { compileChangeSet } from "#compiler/write/frontend/compile.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import {
	type FixtureSchema,
	frontendOptions,
	writeOver,
	testArtifacts,
	testCompile
} from "#test/support/compile.ts"
import { Work } from "#test/support/fixtures/api/work.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import { checking } from "#test/support/policy.ts"
import { descOf, switchToManual } from "#test/support/unit/write/changeset/fixtures.ts"
import {
	boundTakeWriteOf,
	chainWriteOf,
	readersOf,
	Shared
} from "#test/support/unit/write/shared-imports.fixtures.ts"

/**
 * What compiled-holds.test.ts reads off a heap, run in an isolate of its own (`@bjornpagen/testing/isolate`), which
 * holds the write's compile, the box's writes and the case's compile alone, so its counts scan that heap and nothing its
 * worker ran before.
 */

/**
 * The CPU the isolate's open may spend (property.ts Need budget): its thread started and this module imported there,
 * the write's compile, the box's writes, the call counter and effect.
 *
 * @limitKind measured
 * @owner test/unit/write/compiled-holds.test.ts's isolate
 * @unit milliseconds of CPU
 * @scope each open of the isolate on a worker
 * @evidence ~/.cache/grizzle/T-HEAPISO-scratch/probe2.mjs over this module (lane P-HEAPMODS): imported, it holds a
 *   46.0 MB heap, a count over it 574 ms of CPU at load average ~50; a worker thread importing grizzle's whole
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
export const compiledHolds = isolate(import.meta.url, isolateBudgetMillis)

/** A case's write: the shared-imports writes over Shared, or the worked example over Work. */
export type Shape =
	| "one reader of a call"
	| "eight readers of a call"
	| "a chain of eight levels"
	| "the worked example"
	| "eight readers of a bound take"

/** A case's schema, its ChangeSet and how many members it writes. */
export interface Written {
	readonly schema: FixtureSchema
	readonly change: unknown
	readonly members: number
}

export const writtenOf = (shape: Shape): Written => {
	switch (shape) {
		case "one reader of a call":
			return { schema: Shared, change: readersOf(1), members: 1 }
		case "eight readers of a call":
			return { schema: Shared, change: readersOf(8), members: 8 }
		case "a chain of eight levels":
			return { schema: Shared, change: chainWriteOf(8), members: 1 }
		case "the worked example":
			return { schema: Work, change: switchToManual(), members: 3 }
		case "eight readers of a bound take":
			return { schema: Shared, change: boundTakeWriteOf(8), members: 8 }
	}
}

/** The folds alive, counted by V8 after a full collection. */
const foldsAlive = (): number => census({ fold: Fold }).fold

/**
 * `measure`, run on cold code: the restart of this thread's call counter (test/support/kernel/calls.ts callCounts,
 * @bjornpagen/testing/calls processCalls, which counts as its worker does, the properties reading this isolate holding
 * callCounting among their needs) deoptimizes every function and clears its invocation counts first, and nothing is
 * counted, so a case's folds are read over a compile
 * whose frames are the interpreter's whatever the worker ran before it. A fold a frame no longer reads is otherwise kept
 * or dropped as the worker's optimizing compilers left the frames that held it: the unit tier on 0be68193 read one
 * analysis's two folds alive at the restatement's start (0 then 2, an analysis 2) where a worker that had run nothing
 * else read 0 then 1.
 */
const onColdCode = <A>(measure: () => A): Effect.Effect<A> =>
	Effect.map(callCounts(Effect.sync(measure), {}), ([measured]) => measured).pipe(
		Effect.provideService(CallCounter, processCalls)
	)

/**
 * The folds alive before a write's frontend compiles and at each read of the evidence its analyses are made under as it
 * does, and the folds one analysis holds: alive with an analysis of the compiled write's DAG held, less those alive
 * before it, the analysis held through its count.
 */
const foldsAtAnalyses = (
	written: Written
): {
	readonly before: number
	readonly counts: ReadonlyArray<number>
	readonly held: number
	readonly analyzed: boolean
} => {
	const options = frontendOptions(written.schema)
	const { theory } = options.laws
	const counts: Array<number> = []
	const watched = {
		...theory,
		get evidence() {
			counts.push(foldsAlive())
			return theory.evidence
		}
	}
	const checked = checking(written.schema)
	const desc = descOf(written.change)
	const compiled = foldsAlive()
	const frontend = succeeded(
		compileChangeSet(checked, desc, {
			...options,
			laws: { ...options.laws, theory: watched }
		})
	)
	const before = foldsAlive()
	const analysis = succeeded(
		analyzeLogical(
			frontend.ir.dag,
			{ context: "transaction", containments: [], keyedViews: true },
			everyNode
		)
	)
	const held = foldsAlive() - before
	return { before: compiled, counts, held, analyzed: analysis.dag.roots.length >= 0 }
}

/** What a case's compile showed: the folds alive before it and once compiled, and the nodes its write names. */
interface FoldsOverCompile {
	readonly before: number
	readonly after: number
	readonly restated: number
}

/**
 * A case's write compiled on cold code, the folds alive counted before its compile and once it is compiled, its program
 * held. Its shape and answer are the test's own data, through the trusted door both ways.
 */
export const foldsOverCompile = compiledHolds.entry(
	{ value: trusted<Shape>, answer: trusted<FoldsOverCompile> },
	(shape) => {
		const written = writtenOf(shape)
		const reality = writeOver(succeeded(testArtifacts(written.schema, testCompile)))
		const desc = descOf(written.change)
		return Effect.runSync(
			onColdCode(() => {
				const before = foldsAlive()
				const program = succeeded(compileWrite(checking(written.schema), desc, reality))
				const after = foldsAlive()
				return { before, after, restated: program.frontend.restate.size }
			})
		)
	}
)

/**
 * The folds alive over a compile of `members` readers of a bound take (foldsAtAnalyses), on cold code. Its count and
 * answer are the test's own data, through the trusted door both ways.
 */
export const foldsOverAnalyses = compiledHolds.entry(
	{ value: trusted<1 | 8>, answer: trusted<ReturnType<typeof foldsAtAnalyses>> },
	(members) =>
		Effect.runSync(
			onColdCode(() =>
				foldsAtAnalyses({ schema: Shared, change: boundTakeWriteOf(members), members })
			)
		)
)
