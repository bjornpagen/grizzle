/** A ledger: marks per sitting, read through a level function as qti-pie's ledger reads its levels. */

import * as g from "@bjornpagen/grizzle/schema"

const Kind = g.enumeration("Kind", ["practice", "test", "retake"])
export const kinds = ["test", "retake"] as const
export const markKey = ["child", "at"] as const

export const Mark = g.relation("Mark", { child: g.int8, at: g.natural, kind: Kind.one, marks: g.int8, cap: g.int8 }, (r) => [r.child, r.at])
export const Graded = g.relation("Graded", { child: g.int8, kind: Kind.only(["test", "retake"]) }, (r) => [r.child])

export const Ledger = g.schema("ledger", [Mark, Graded], [])

/** The share a line names, as a float8. */
const lineOf = (basisPoints: bigint) => g.float8.of(String(Number(basisPoints) / 10000))

/** The level's reads: a sitting's marks over its cap, as a level function builds them. */
export const readsOf = (ledger: typeof Ledger) => {
	const counted = g.query("counted", ledger).rule((r) => {
		const { child, marks, cap, kind } = r.vars({ counted: Mark }).counted
		return r.atom(Mark, { child, marks, cap, kind }).select(g.isIn(kind, [Kind.value.test, Kind.value.retake])).project({ child, marks, cap })
	})
	const over = g.query("over", ledger).rule((r) => {
		const { child, marks, cap } = r.vars({ over: counted.bind({}) }).over
		return r
			.atom(counted.bind({}), { child, marks, cap })
			.select(g.and(g.gt(g.sub(g.cast(g.int8, g.greatest(marks, cap)), cap), 0n), g.ge(g.float8.of("1"), lineOf(8950n))))
			.project({ child })
	})
	return { over }
}

export const ledgerReads = readsOf(Ledger)
