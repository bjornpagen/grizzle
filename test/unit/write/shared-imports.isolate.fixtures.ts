import { census } from "@bjornpagen/testing/census"
import { isolate } from "@bjornpagen/testing/isolate"
import { CheckSession } from "#compiler/check/session.ts"
import { trusted } from "#compiler/core/trusted.ts"
import { topoOrder } from "#compiler/ir/dag.ts"
import { compiled } from "#test/support/unit/write/changeset/fixtures.ts"
import {
	type Readers,
	readersOf,
	Shared
} from "#test/support/unit/write/shared-imports.fixtures.ts"

/**
 * What shared-imports.test.ts's heap property reads off a heap, run in an isolate of its own
 * (`@bjornpagen/testing/isolate`), which holds the front end's compile, Shared and the case's write alone, so its counts
 * scan that heap and nothing its worker ran before.
 */

/**
 * The CPU the isolate's open may spend (property.ts Need budget): its thread started and this module imported there,
 * the front end's compile, Shared and effect.
 *
 * @limitKind measured
 * @owner test/unit/write/shared-imports.test.ts's isolate
 * @unit milliseconds of CPU
 * @scope each open of the isolate on a worker
 * @evidence ~/.cache/grizzle/T-HEAPISO-scratch/probe2.mjs over this module (lane P-HEAPMODS): imported, it holds a
 *   46.0 MB heap, a count over it 639 ms of CPU at load average ~50; a worker thread importing grizzle's whole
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
export const sharedImports = isolate(import.meta.url, isolateBudgetMillis)

/** The checks' sessions alive, counted by V8 after a full collection. */
const sessionsAlive = (): number => census({ checkSession: CheckSession }).checkSession

/** What a compile showed: the sessions alive before it and once its write is compiled and held, and its DAG's nodes. */
interface Sessions {
	readonly before: number
	readonly after: number
	readonly nodes: number
}

/**
 * A write of `members` readers of one call compiled, the checks' sessions alive counted before its compile and once it
 * is compiled, its front end held. Its count and answer are the test's own data, through the trusted door both ways.
 */
export const sessionsOverCompile = sharedImports.entry(
	{ value: trusted<Readers>, answer: trusted<Sessions> },
	(members) => {
		const before = sessionsAlive()
		const frontend = compiled(Shared, readersOf(members))
		const after = sessionsAlive()
		return { before, after, nodes: topoOrder(frontend.ir.dag).length }
	}
)
