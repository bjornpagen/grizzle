/**
 * A relation read by name (test/pg/cli/access.test.ts, "relation read"; qti-pie's author_app `packageOf:
 * level.relations.Package`, refused GZ0718 at v40): `reader` names Thing among its reads, no program, under a policy
 * of every tuple. The read is a touch of Thing's every column, so the policy is live and grants SELECT on them.
 */

import * as g from "@bjornpagen/grizzle/schema"

const Thing = g.relation("Thing", { id: g.int8, label: g.str.bytes(64) }, (t) => [t.id])

export const Catalog = g.schema("Catalog", [Thing], [])

export const reader = g.principal(
	"reader",
	Catalog,
	[],
	[Thing],
	[],
	[],
	[],
	[g.policy(Thing, g.allTuples)],
	[],
	[]
)
export const readerApp = g.loginRole("readerApp", Catalog, [reader], 1, 1_000)
