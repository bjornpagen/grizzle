import { census } from "@bjornpagen/testing/census"
import { isolate } from "@bjornpagen/testing/isolate"
import { trusted } from "#compiler/core/trusted.ts"
import type { ValidDag } from "#compiler/ir/rel.ts"
import { analyzeLogical, checkerEvidence, keptNodes } from "#compiler/logical/annotate.ts"
import { succeeded } from "#test/support/assert.ts"
import { sharedChain } from "#test/unit/analysis/logical/shared-chain.fixtures.ts"

/**
 * What closure-cost.test.ts's heap property reads off a heap, run in an isolate of its own
 * (`@bjornpagen/testing/isolate`), which holds the logical analysis (logical/annotate.ts), the IR builder and the case's
 * chains alone (shared-chain.fixtures.ts), so its counts scan that heap and nothing its worker ran before.
 */

/**
 * The CPU the isolate's open may spend (property.ts Need budget): its thread started and this module imported there,
 * the logical analysis, the IR builder, the work model and effect.
 *
 * @limitKind measured
 * @owner test/unit/analysis/logical/closure-cost.test.ts's isolate
 * @unit milliseconds of CPU
 * @scope each open of the isolate on a worker
 * @evidence ~/.cache/grizzle/T-HEAPISO-scratch/probe2.mjs over this module (lane P-HEAPMODS): imported, it holds a
 *   32.4 MB heap, a count over it 462 ms of CPU at load average ~50; a worker thread importing grizzle's whole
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
export const closureCost = isolate(import.meta.url, isolateBudgetMillis)

/**
 * The functions alive, counted by V8 after a full collection (a census of the heap, @bjornpagen/testing/census): a node's logical properties hold
 * their key functions (logical/props.ts Props prove, whole) and the closures those read, so the functions an analysis
 * holds grow with the properties it holds.
 */
const functionsAlive = (): number => census({ functions: Function }).functions

/**
 * A first analysis of `dag`, uncounted, made in a frame of its own before a count of its twin: it reads its relation's
 * reading every later analysis shares (logical/props.ts leafProps), and it runs every function the count reads; an
 * interpreted frame holds a value it no longer reads until it returns, so one made in the caller's frame would stay
 * alive beside the analysis the caller counts.
 */
const analyzedOnce = (dag: ValidDag): void => {
	succeeded(analyzeLogical(dag, checkerEvidence, keptNodes(dag.roots)), "a first analysis")
}

/** What an analysis of a chain held: the functions alive with it held beyond those before it, and its kept properties. */
interface Held {
	readonly functions: number
	readonly props: number
}

/** The functions an analysis of a chain of n projections holds, its root's properties kept, after a first analysis. */
const heldAt = (n: number): Held => {
	const dag = sharedChain(n).queries[0]
	analyzedOnce(dag)
	const before = functionsAlive()
	const held = succeeded(
		analyzeLogical(dag, checkerEvidence, keptNodes(dag.roots)),
		"the analysis held"
	)
	const functions = functionsAlive() - before
	return { functions, props: held.props.size }
}

/**
 * What analyses of chains of 30s and 20s projections hold, s the case's step. Its step and answer are the test's own
 * data, through the trusted door both ways.
 */
export const heldByChains = closureCost.entry(
	{
		value: trusted<number>,
		answer: trusted<{ readonly longer: Held; readonly shorter: Held }>
	},
	(step) => ({ longer: heldAt(30 * step), shorter: heldAt(20 * step) })
)
