/** Generated races on the range coverage family's laws. */

import { raceSuite } from "#test/schedules/laws/races.ts"
import { rangeCoverageHistory } from "#test/support/history/families.ts"

export const rangeCoverageRaces = raceSuite(
	import.meta,
	rangeCoverageHistory,
	[],
	[
		{
			file: "packages/engine/src/analysis/isolation/borrows.ts",
			original: '\t\t\t\ttake(lock, "exclusive", unfounded(at, lock, w.relation, site))\n',
			replacement: '\t\t\t\ttake(lock, "shared", unfounded(at, lock, w.relation, site))\n',
			why: "A write borrows its own unit shared, so two writes of one site's rota no longer exclude each other: each withdrawing one of two adjacent ranges that cover a visit only together, [0, 5) and [5, 10) under [3, 7), each checks under READ COMMITTED that the visit stays covered while the other's range still stands, both commit, and the visit is covered by neither."
		},
		{
			file: "packages/engine/src/write/borrow/function.ts",
			original:
				'\t\t\t\twhens: [{ when: exclusive, result: call("pg_advisory_xact_lock", [id]) }],\n',
			replacement:
				'\t\t\t\twhens: [{ when: exclusive, result: call("pg_advisory_xact_lock_shared", [id]) }],\n',
			why: "Every borrow is taken shared, the borrow function's exclusive branch taking pg_advisory_xact_lock_shared, so two writes of one site's rota no longer exclude each other: each withdrawing one of two adjacent ranges that cover a visit only together, each checks under READ COMMITTED that the visit stays covered while the other's range still stands, both commit, and the visit is covered by neither."
		}
	]
)
