/**
 * The stored side of QTI's list filters (qti-pie qti-history/src/schema.ts), cut to what ownerMeets reads: each key's
 * owner at each change, and each live key with whether it has an owner and the change its owner is read at.
 */

import * as g from "@bjornpagen/grizzle/schema"

/** Any text of at most `bytes` bytes. */
const within = (bytes: number) => g.str.matchingWithin(g.regexDotAll("^.*$"), bytes)

/** Each owner value of a key's change. */
export const DocumentOwner = g.relation(
	"DocumentOwner",
	{ identifier: within(64), owner: within(64), seq: g.int8 },
	(d) => [d.identifier, d.seq]
)

/** Each live key, whether it has an owner, and the change its owner is read at. */
export const LiveEntry = g.relation(
	"LiveEntry",
	{ identifier: within(64), hasOwner: g.bool, ownerSeq: g.int8 },
	(e) => [e.identifier]
)

export const FilterStored = g.schema("FilterStored", [DocumentOwner, LiveEntry], [])
