/** Generated races on the timekeeping family's laws. */

import { ReplayToken } from "@bjornpagen/testing/property"
import { raceSuite } from "#test/schedules/laws/races.ts"
import { timekeepingHistory } from "#test/support/history/families.ts"

export const timekeepingRaces = raceSuite(
	import.meta,
	timekeepingHistory,
	[
		{
			token: ReplayToken(
				"test/schedules/laws/races-timekeeping.test.ts#timekeepingRaces:1fffff.3:1.3o.0.0.0.0.0.0.0"
			),
			reason:
				"INSERT-BORROW's NoSerialOrder (census FOUND.md): a direct writer replaces an Employment anchor, a deletion and an insertion at its key, beside a grizzle Shift insert, refused by __shift_approved_in_employment where no serial order explains it until the direct writer borrows the employee's unit",
			since: "2026-12-01"
		}
	],
	[
		{
			file: "test/support/history/run.ts",
			original: "\t\tborrow === undefined\n",
			replacement: "\t\ttrue\n",
			why: "A direct writer takes no borrow of the units its rows sit in: its replacement of an Employment anchor, a deletion and an insertion at its key, runs beside a grizzle Shift insert whose coverage check, under its borrow of the employee's unit, waits on the deleted row and under READ COMMITTED misses its reinsertion, so the insert is refused by __shift_approved_in_employment where no serial order explains it."
		}
	]
)
