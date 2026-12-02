/** Generated races on the range coverage family's laws. */

import { ReplayToken } from "@bjornpagen/testing/property"
import { raceSuite } from "#test/schedules/laws/races.ts"
import { rangeCoverageHistory } from "#test/support/history/families.ts"

export const rangeCoverageRaces = raceSuite(
	import.meta,
	rangeCoverageHistory,
	[
		{
			token: ReplayToken(
				"test/schedules/laws/races-range-coverage.test.ts#rangeCoverageRaces:-:1.1b.0.0.0.0.0.0.0"
			),
			reason:
				"INSERT-BORROW's NoSerialOrder (census FOUND.md): a direct writer replaces a Rota anchor, a deletion and an insertion at its key, beside a grizzle Visit insert, refused by __visit_in_rota where no serial order explains it until the direct writer borrows the site's unit",
			since: "2026-12-01"
		}
	],
	[
		{
			file: "test/support/history/run.ts",
			original: "\t\tborrow === undefined\n",
			replacement: "\t\ttrue\n",
			why: "A direct writer takes no borrow of the units its rows sit in: its replacement of a Rota anchor, a deletion and an insertion at its key, runs beside a grizzle Visit insert whose coverage check, under its borrow of the site's unit, waits on the deleted row and under READ COMMITTED misses its reinsertion, so the insert is refused by __visit_in_rota where no serial order explains it."
		}
	]
)
