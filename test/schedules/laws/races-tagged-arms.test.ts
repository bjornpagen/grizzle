/**
 * Generated races on the tagged arms family's laws (test/schedules/laws/races.ts raceSuite).
 */

import { raceSuite } from "#test/schedules/laws/races.ts"
import { taggedArmsHistory } from "#test/support/history/families.ts"

export const taggedArmsRaces = raceSuite(
	import.meta,
	taggedArmsHistory,
	[],
	[
		{
			file: "packages/engine/src/write/borrow/function.ts",
			original:
				'\t\t\t\twhens: [{ when: exclusive, result: call("pg_advisory_xact_lock", [id]) }],\n',
			replacement:
				'\t\t\t\twhens: [{ when: exclusive, result: call("pg_advisory_xact_lock_shared", [id]) }],\n',
			why: "Every borrow is taken shared, the borrow function's exclusive branch taking pg_advisory_xact_lock_shared, so a write of a run and a write of an arm's payment at it, each borrowing the run's unit at the run's id, no longer exclude each other: each judges the arm's containments under READ COMMITTED before the other commits, and both commit a payment beside a run at a stage its arm does not hold, or a run at an armed stage without its payment."
		}
	]
)
