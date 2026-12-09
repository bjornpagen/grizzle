import { census } from "@bjornpagen/testing/census"
import { isolate } from "@bjornpagen/testing/isolate"
import { Array as Arr } from "effect"
import { trusted } from "#compiler/core/trusted.ts"
import { type Spec, tableOf } from "#test/unit/analysis/physical/dependency-table.fixtures.ts"

/**
 * What table-retention.test.ts reads off a heap, run in an isolate of its own (`@bjornpagen/testing/isolate`), which
 * holds the table code (analysis/physical/fds.ts, through dependency-table.fixtures.ts) and the case's tables alone, so
 * its count scans that heap and nothing its worker ran before.
 */

/**
 * The CPU the isolate's open may spend (property.ts Need budget): its thread started and this module imported there,
 * the table code and effect.
 *
 * @limitKind measured
 * @owner test/unit/analysis/physical/table-retention.test.ts's isolate
 * @unit milliseconds of CPU
 * @scope each open of the isolate on a worker
 * @evidence ~/.cache/grizzle/T-HEAPISO-scratch/probe2.mjs over packages/engine/src/analysis/physical/fds.ts (lane
 *   T-HEAPISO): an isolate importing the table code holds a 5.2 MB heap; a worker thread importing grizzle's whole
 *   closed-index test module spent 3.6 s of CPU at load average ~400
 * @observed 2026-12-02 02:40 UTC
 * @environment cassowary, Ubuntu 26.04 on arm64 in AWS, 64 cores and 247 GiB, shared (load average ~400), Node 26.13.1
 * @workload one thread started and this module imported in it
 * @result the table code's closure is a small part of the 3.6 s the whole test module took
 * @decision 10 s: past it the open is a runaway, at any load the machine has shown
 * @revalidate a change to what this module imports, a Node upgrade, another machine
 */
const isolateBudgetMillis = 10_000

/** The isolate. */
export const tableRetention = isolate(import.meta.url, isolateBudgetMillis)

/** How many copies of a drawn table the batch holds. */
const batch = 64

/**
 * What a batch of a spec's tables showed: how many tables it held alive through its second count, its tables' empty
 * lists, whether they are one frozen list, and the counts.
 */
interface Asked {
	readonly tables: number
	readonly empties: number
	readonly oneFrozen: boolean
	readonly before: number
	readonly after: number
}

/** The Int32Arrays alive after a full collection. */
const liveCounts = (): number => census({ int32Array: Int32Array }).int32Array

/**
 * A batch of the spec's tables, kept alive: their dependencies' empty lists, whether they are one frozen list, and the
 * Int32Arrays alive before every table is asked its keys and after. Its spec and answer are the test's own data,
 * through the trusted door both ways.
 */
export const askedBatch = tableRetention.entry(
	{ value: trusted<Spec>, answer: trusted<Asked> },
	(s) => {
		const tables = Array.from({ length: batch }, () => tableOf(s))
		const empties = Arr.flatMap(tables, (t) =>
			Arr.flatMap(t.implications, (i) =>
				Arr.filter([i.from, i.at, i.join], (list) => list.length === 0)
			)
		)
		const before = liveCounts()
		for (const t of tables) {
			t.keyAmong(t.columns)
		}
		const after = liveCounts()
		return {
			tables: tables.length,
			empties: empties.length,
			oneFrozen: new Set(empties).size <= 1 && Arr.every(empties, (list) => Object.isFrozen(list)),
			before,
			after
		}
	}
)
