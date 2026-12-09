/** Generated races on the work queue family's laws. */

import { ReplayToken } from "@bjornpagen/testing/property"
import { raceSuite } from "#test/schedules/laws/races.ts"
import { queueHistory } from "#test/support/history/families.ts"

export const queueRaces = raceSuite(
	import.meta,
	queueHistory,
	[
		{
			token: ReplayToken(
				"test/schedules/laws/races-queue.test.ts#queueRaces:4.2:0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.14gd.0.0.pa8.0.0.0.0.0.0.0.0.3.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.4.0.1.0.1.1.0.0.1.1.0.0.5.1.5"
			),
			reason:
				"the blocker held the table while g, i and h queued behind it, so h's put of item 1 at resource 1 waited on the borrow of i's put moving item 1 to resource 2: h's borrow statement read item 1's lease at its snapshot, i committed the move before h took its lock, and h's guard found the lease at a resource h did not hold, a LookupMoved, so h ran again and was accepted after i, one serial order (seed 0x31c98355, case 9); the history check named every LookupMoved one no law family's write meets, though core/errors.ts says a concurrent transaction's commit makes it, so it now admits one where an operation overlaps",
			since: "2026-12-03"
		}
	],
	[
		{
			file: "packages/engine/src/write/borrow/statement.ts",
			original: "\t\t\t\ta.exclusive ? col(borrowed, exclusive) : undefined\n",
			replacement:
				'\t\t\t\ta.exclusive ? { kind: "not", expr: col(borrowed, exclusive) } : undefined\n',
			why: "The guard refuses an exclusive borrow's site where its row keys a lock the call holds exclusively, and passes one it does not: every put of a lease whose row its borrow statement found is refused as a LookupMoved no other call made, and run again meets it again, while a lease a concurrent put moved goes unseen."
		}
	]
)
