/**
 * A put into a relation the database fills, beside its control: `Seen` is written by a put, `SeenControl` by the forms
 * the engine took before a put could (a delete by key, then an insert beside an antijoin). Each holds the writing
 * transaction's time twice (a timestamp, and microseconds in an int8), a computed digest, and a tuple constraint over
 * the time the database fills.
 */
import * as g from "@bjornpagen/grizzle/schema"

const Keys = g.lockGroup("Keys", { k: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)

/** What the caller gives (`k`, `note`, `due`), what the database fills (`at`, `micros`), and the digest it computes. */
const sighting = () =>
	g.withComputed(
		{
			k: g.int8,
			note: g.str.bytes(32),
			due: g.timestamp,
			at: g.transactionTime(g.timestamp),
			micros: g.transactionTime(g.int8)
		},
		(r) => ({ digest: g.computed(g.sha256, g.sha256Of(r.note)) })
	)

const Seen = g.mutable(Keys, "Seen", sighting(), (t) => [t.k])
const SeenControl = g.mutable(Keys, "SeenControl", sighting(), (t) => [t.k])

export const Lookouts = g.schema(
	"Lookouts",
	[Seen, SeenControl],
	[
		Keys,
		g.tupleConstraint("seenAfterDue", g.hidden, Seen, (r) => g.lt(r.due, r.at)),
		g.tupleConstraint("controlAfterDue", g.hidden, SeenControl, (r) => g.lt(r.due, r.at))
	]
)

/** Records each sighting: a new key's row is written, a stored key's replaced, its time the call's on both. */
export const see = g.updateProgram(
	"see",
	Lookouts,
	g.call,
	g
		.transition(Lookouts)
		.params({ rows: g.tuplesOf(Seen) })
		.changes((u, p) => [u.put(Seen, p.rows)]),
	[],
	[],
	() => []
)

/** The control's first half: the stored rows of the keys leave. */
export const forgetControl = g.updateProgram(
	"forgetControl",
	Lookouts,
	g.call,
	g
		.transition(Lookouts)
		.params({ keys: g.keysOf(SeenControl) })
		.changes((u, p) => [
			u.delete(SeenControl, (r) => {
				const { n } = r.vars({ n: p.keys })
				return r.atom(p.keys, { k: n.k }).atom(SeenControl, { k: n.k }).project({ k: n.k })
			})
		]),
	[],
	[],
	() => []
)

/** The control's second half: each sighting whose key holds no row is inserted. */
export const firstControl = g.updateProgram(
	"firstControl",
	Lookouts,
	g.call,
	g
		.transition(Lookouts)
		.params({ rows: g.tuplesOf(SeenControl) })
		.changes((u, p) => [
			u.insert(SeenControl, (r) => {
				const { n } = r.vars({ n: p.rows })
				return r
					.atom(p.rows, { k: n.k, note: n.note, due: n.due })
					.select(r.antijoin(SeenControl, { k: n.k }))
					.project({ k: n.k, note: n.note, due: n.due })
			})
		]),
	[],
	[],
	() => []
)

export const writer = g.principal(
	"writer",
	Lookouts,
	[],
	[],
	[see, forgetControl, firstControl],
	[],
	[],
	[g.policy(Seen, g.allTuples), g.policy(SeenControl, g.allTuples)],
	[],
	[]
)
export const lookouts_app = g.loginRole("lookouts_app", Lookouts, [writer], 4, 10_000)
