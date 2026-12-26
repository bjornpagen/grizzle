/** Gap 3: a put into a relation one of whose attributes the database fills. */
import * as g from "@bjornpagen/grizzle/schema"

const Keys = g.lockGroup("Keys", { k: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const Seen = g.mutable(Keys, "Seen", { k: g.int8, at: g.transactionTime(g.timestamp) }, (t) => [
	t.k
])

export const Sights = g.schema("Sights", [Seen], [Keys])

/** Records that `k` was seen: the first call writes the row, a later one replaces it. */
export const see = g.updateProgram(
	"see",
	Sights,
	g.call,
	g
		.transition(Sights)
		.params({ k: g.int8 })
		.changes((u, p) => [u.put(Seen, (r) => r.select(g.eq(p.k, p.k)).project({ k: p.k }))]),
	[],
	[],
	() => []
)

export const writer = g.principal(
	"writer",
	Sights,
	[],
	[],
	[see],
	[],
	[],
	[g.policy(Seen, g.allTuples)],
	[],
	[]
)
export const sights_app = g.loginRole("sights_app", Sights, [writer], 4, 10_000)
