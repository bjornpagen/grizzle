/** A till: its sales, the clerk who reads them and the one who rings them up. */

import * as g from "@bjornpagen/grizzle/schema"

export const Sale = g.relation("Sale", { till: g.int8, at: g.natural, amount: g.int8 }, (r) => [r.till, r.at])
const TillLockGroup = g.lockGroup("Till", { till: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)

export const Open = g.mutable(TillLockGroup, "Open", { till: g.int8 }, (r) => [r.till])

export const Till = g.schema("till", [Sale, Open], [TillLockGroup, ])

/** A till's sales. */
export const sales = g.query("sales", Till).params({ till: g.int8 }).rule((r, p) => {
	const { till, at, amount } = r.vars({ sale: Sale }).sale
	return r.atom(Sale, { till, at, amount }).select(g.eq(till, p.till)).project({ at, amount })
})

export const ClerkWork = { sales: sales }

/** The till's calls' deadline. */
const SLA = { millis: 500 }

/** The principal clerk of "till_app": the queries it reads and the programs it updates. */
export const clerkPrincipal = g.principal("clerk", Till, [], [ClerkWork.sales], [], [], [], [g.policy(Sale, g.allTuples), g.policy(Open, g.allTuples)], [], [])

/** The till's one login. */
export const TillLogin = g.loginRole("till_app", Till, [clerkPrincipal], 2, (SLA).millis)

