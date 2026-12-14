// LIVE red-team: a watch keyed by a timestamptz never hears its row's delete.
// The hub keys a change by pgoutput's tuple text (PostgreSQL's timestamptz_out under the walsender's TimeZone); the
// watch holds keys by kit.keyPart.timestamp of the decoded row. reread() removes `k` from `held` only if the two agree.
import { Hub } from "#run/live/handoff.ts"
import { keyPart } from "#run/kit.ts"
import * as wire from "#run/wire.ts"

const pgText = process.argv[2] ?? "" // the text PostgreSQL sends for the stored value (from the probe)
const decoded = wire.timestamp(pgText) // what the snapshot read decodes
const heldKey = wire.recordLiteral([keyPart.timestamp(decoded)]) // keyOf(row)
const held = new Set([heldKey])

const hub = new Hub()
const sub = hub.subscribe({ relation: "s.event", key: [0], holding: () => held.size }, () => {})
// the delete's old-key tuple as pgoutput decodes it: the key column's text
hub.publish([{ tag: "Row", relation: "s.event", tuple: [{ kind: "text", text: pgText }] as never }])
const taken = sub.take()
const keys = taken.tag === "Keys" ? [...taken.keys] : []
// reread(keys): the refresh answers no row (deleted), so each k is a removal iff held.delete(k)
const removals = keys.filter((k) => held.delete(k))
console.log(JSON.stringify({ pgText, heldKey, hubKeys: keys, removalsEmitted: removals.length, stillHeld: [...held] }))
