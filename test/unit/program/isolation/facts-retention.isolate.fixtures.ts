import { census } from "@bjornpagen/testing/census"
import type { GenValue } from "@bjornpagen/testing/gen"
import { isolate } from "@bjornpagen/testing/isolate"
import { Array as Arr } from "effect"
import { trusted } from "#compiler/core/trusted.ts"
import { memberFacts, Statement } from "#compiler/program/isolation/extract.ts"
import {
	buildStatement,
	type cteStoredGen,
	NAMES,
	slotFill
} from "#test/unit/program/isolation/extract.fixtures.ts"

/**
 * What facts-retention.test.ts reads off a heap, run in an isolate of its own (`@bjornpagen/testing/isolate`), which
 * holds the extraction (program/isolation/extract.ts) and the statements extract.fixtures.ts builds alone, so its count
 * scans that heap and nothing its worker ran before.
 */

/**
 * The CPU the isolate's open may spend (property.ts Need budget): its thread started and this module imported there,
 * the extraction, the statements' builders and effect.
 *
 * @limitKind measured
 * @owner test/unit/program/isolation/facts-retention.test.ts's isolate
 * @unit milliseconds of CPU
 * @scope each open of the isolate on a worker
 * @evidence ~/.cache/grizzle/T-HEAPISO-scratch/probe2.mjs over this module (lane P-HEAPMODS): imported, it holds a
 *   17.4 MB heap, a count over it 221 ms of CPU at load average ~50; a worker thread importing grizzle's whole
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
export const factsRetention = isolate(import.meta.url, isolateBudgetMillis)

/** What an extraction showed: the Statements alive just before it and after it, and its statements' and facts' counts. */
interface Extracted {
	readonly before: number
	readonly after: number
	readonly statements: number
	readonly facts: number
}

/**
 * A member's statements built and extracted, the Statements alive counted just before the extraction and after it, its
 * facts alive at the second count. Both counts follow a full collection and the extraction between them is synchronous,
 * so the difference is exactly what it left alive. Its member and answer are the test's own data, through the trusted
 * door both ways.
 */
export const extracted = factsRetention.entry(
	{ value: trusted<GenValue<typeof cteStoredGen>>, answer: trusted<Extracted> },
	(drawn) => {
		const statements = Arr.map(drawn.statements, buildStatement)
		const before = census({ statement: Statement }).statement
		const facts = memberFacts("member", statements, NAMES, (_s, n) => slotFill(n))
		const after = census({ statement: Statement }).statement
		return { before, after, statements: statements.length, facts: facts.statements.length }
	}
)
