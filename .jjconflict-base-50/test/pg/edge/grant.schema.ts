/**
 * metis's G13 on a generated module (test/pg/edge/grant.test.ts): a principal whose claims read the token's
 * `Grant.client_id` beside its `Session.sub`, as metis's publisher does, and one HTTP route reading the items.
 */

import * as g from "@bjornpagen/grizzle/schema"

const Item = g.relation("Item", { id: g.str.bytes(64), title: g.str.bytes(200) }, (i) => [i.id])

const Session = g.claims("Session", { sub: g.str.bytes(64) }, g.fromToken)
const Grant = g.claims("Grant", { client_id: g.str.bytes(64) }, g.fromToken)

export const Shop = g.schema("Shop", [Item], [Session, Grant])

/** Every item. */
export const items = g
	.query("items", Shop)
	.scans(Item)
	.rule((r) => {
		const { i } = r.vars({ i: Item })
		return r.atom(Item, { id: i.id, title: i.title }).project({ id: i.id, title: i.title })
	})

export const publisher = g.principal(
	"publisher",
	Shop,
	[Session, Grant],
	[items],
	[],
	[],
	[],
	[g.policy(Item, g.allTuples)],
	[],
	[]
)
export const app = g.loginRole("app", Shop, [publisher], 4, 2_000)
export const api = g.http("api", Shop, app, publisher, [g.route(g.GET, items, () => ["items"])])
