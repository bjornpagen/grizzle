/** Generated races on the timekeeping family's laws. */

import { raceSuite } from "#test/schedules/laws/races.ts"
import { timekeepingHistory } from "#test/support/history/families.ts"

export const timekeepingRaces = raceSuite(
	import.meta,
	timekeepingHistory,
	[],
	[
		{
			file: "packages/engine/src/analysis/isolation/borrows.ts",
			original: '\t\t\t\ttake(lock, "exclusive", unfounded(at, lock, w.relation, site))\n',
			replacement: '\t\t\t\ttake(lock, "shared", unfounded(at, lock, w.relation, site))\n',
			why: "A write borrows its own unit shared: an Employment, a Shift and a Timesheet at one employee sit in that employee's unit, which every write of them then holds beside the others, so a Shift insert's PERIOD check of the Employment covering it runs beside a served deletion of it and an insertion that covers it again, waits on the deleted fact and under READ COMMITTED misses the new one, and the insert is refused by the coverage where no serial order explains it."
		}
	]
)
