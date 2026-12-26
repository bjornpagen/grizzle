/**
 * Mutable relations holding `g.transactionTime` attributes (`timestamp`, `int8`, and a refinement over `int8`),
 * updated via `u.update` (full, partial, and key-only), beside a timestamp-only mutable relation so both the 42703
 * crash on `int8`/refined transaction time and the stale-timestamp omission on `timestamp` are exercised directly.
 */
import * as g from "@bjornpagen/grizzle/schema"

const Keys = g.lockGroup("Keys", { k: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)

export const EpochMicros = g.checkedRefinement("EpochMicros", g.int8, (v) => g.ge(v, 0n))

const StampBoth = g.mutable(
	Keys,
	"StampBoth",
	g.withComputed(
		{
			k: g.int8,
			note: g.str.bytes(32),
			tag: g.str.bytes(16),
			at: g.transactionTime(g.timestamp),
			micros: g.transactionTime(g.int8),
			refinedMicros: g.transactionTime(EpochMicros)
		},
		(r) => ({ digest: g.computed(g.sha256, g.sha256Of(r.note)) })
	),
	(t) => [t.k]
)

const StampTsOnly = g.mutable(
	Keys,
	"StampTsOnly",
	{
		k: g.int8,
		note: g.str.bytes(32),
		at: g.transactionTime(g.timestamp)
	},
	(t) => [t.k]
)

export const Stamps = g.schema(
	"Stamps",
	[StampBoth, StampTsOnly],
	[Keys, g.tupleConstraint("microsPositive", g.hidden, StampBoth, (r) => g.gt(r.micros, 0n))]
)

export const insertBoth = g.updateProgram(
	"insertBoth",
	Stamps,
	g.call,
	g
		.transition(Stamps)
		.params({ rows: g.tuplesOf(StampBoth) })
		.changes((u, p) => [u.insert(StampBoth, p.rows)]),
	[],
	[],
	() => []
)

export const updateBoth = g.updateProgram(
	"updateBoth",
	Stamps,
	g.call,
	g
		.transition(Stamps)
		.params({ rows: g.tuplesOf(StampBoth) })
		.changes((u, p) => [u.update(StampBoth, p.rows)]),
	[],
	[],
	() => []
)

export const patchBoth = g.updateProgram(
	"patchBoth",
	Stamps,
	g.call,
	g
		.transition(Stamps)
		.params({ rows: g.relationParam({ k: g.int8, note: g.str.bytes(32) }) })
		.changes((u, p) => [u.update(StampBoth, p.rows)]),
	[],
	[],
	() => []
)

export const touchBoth = g.updateProgram(
	"touchBoth",
	Stamps,
	g.call,
	g
		.transition(Stamps)
		.params({ rows: g.keysOf(StampBoth) })
		.changes((u, p) => [u.update(StampBoth, p.rows)]),
	[],
	[],
	() => []
)

export const insertTsOnly = g.updateProgram(
	"insertTsOnly",
	Stamps,
	g.call,
	g
		.transition(Stamps)
		.params({ rows: g.tuplesOf(StampTsOnly) })
		.changes((u, p) => [u.insert(StampTsOnly, p.rows)]),
	[],
	[],
	() => []
)

export const updateTsOnly = g.updateProgram(
	"updateTsOnly",
	Stamps,
	g.call,
	g
		.transition(Stamps)
		.params({ rows: g.tuplesOf(StampTsOnly) })
		.changes((u, p) => [u.update(StampTsOnly, p.rows)]),
	[],
	[],
	() => []
)

export const writer = g.principal(
	"writer",
	Stamps,
	[],
	[],
	[insertBoth, updateBoth, patchBoth, touchBoth, insertTsOnly, updateTsOnly],
	[],
	[],
	[g.policy(StampBoth, g.allTuples), g.policy(StampTsOnly, g.allTuples)],
	[],
	[]
)

export const stamps_app = g.loginRole("stamps_app", Stamps, [writer], 4, 10_000)
