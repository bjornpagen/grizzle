/**
 * A transaction time's one form, `g.transactionTime(type)`: the writing transaction's instant at its declared type, a
 * timestamp as itself and an int8 or a refinement over int8 as epoch microseconds (QTI-service's A1). Each
 * `@ts-expect-error` states a type tsc must refuse (an unused directive is itself an error).
 */

import * as g from "@bjornpagen/grizzle-schema"

const Micros = g.refinement("Micros", g.int8)
const Code = g.refinement("Code", g.str.bytes(8))

export const Stamped = g.relation(
	"Stamped",
	{
		id: g.int8,
		at: g.transactionTime(g.timestamp),
		micros: g.transactionTime(g.int8),
		seen: g.transactionTime(Micros)
	},
	(s) => [s.id]
)
export const row: g.CallerRow<typeof Stamped> = { id: 1n }

// @ts-expect-error a transaction time is a timestamp or epoch microseconds, never a text
export const text = g.transactionTime(g.str.bytes(8))
// @ts-expect-error nor a refinement over a text
export const coded = g.transactionTime(Code)
// @ts-expect-error nor an int4
export const narrow = g.transactionTime(g.int4)
// @ts-expect-error a transaction time's constructor is no type until called (g.transactionTime(g.timestamp))
export const Uncalled = g.relation("Uncalled", { id: g.int8, at: g.transactionTime }, (s) => [s.id])

/** A clock stamp's one form, `g.stamp(type)`: microseconds in an int8 or a refinement over int8, never its caller's. */
export const Snapshot = g.relation("Snapshot", { child: g.int8, at: g.stamp(Micros) }, (s) => [
	s.child,
	s.at
])
export const snapshotRow: g.CallerRow<typeof Snapshot> = { child: 1n }
// @ts-expect-error a stamp is microseconds, never a timestamp
export const stampedTime = g.stamp(g.timestamp)
// @ts-expect-error nor a refinement over a text
export const stampedCode = g.stamp(Code)
