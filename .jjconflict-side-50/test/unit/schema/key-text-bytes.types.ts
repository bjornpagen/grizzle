/**
 * keyTextBytes, held by the type checker: it names at least one field, each a field type, and bounds a text only (a
 * byte string states its bound in bytes). Each `@ts-expect-error` states a form tsc must refuse (an unused directive
 * is itself an error, so a form that loosens fails the typecheck).
 */

import * as g from "@bjornpagen/grizzle-schema"

const KgId = g.refinement("KgId", g.uuid)

export const accepted = [
	g.str.bytes(g.keyTextBytes([KgId])),
	g.str.matchingWithin(g.regexDotAll("^.+$"), g.keyTextBytes([KgId, g.int8])),
	g.str.matchingAllWithin([g.regexDotAll("^.+$"), g.regexDotAll("^a")], g.keyTextBytes([g.int8]))
]

// @ts-expect-error a bound beside no field
g.keyTextBytes([])
// @ts-expect-error a field is a field type, never a name
g.keyTextBytes(["KgId"])
// @ts-expect-error a byte string states its bound in bytes
g.bytea.bytes(g.keyTextBytes([KgId]))
