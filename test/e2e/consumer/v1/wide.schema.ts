/** The end-to-end consumer's intentional compile refusal: a key over a text past PostgreSQL's 2,704-byte index entry. */

import * as g from "@bjornpagen/grizzle-schema"

const Note = g.relation("Note", { body: g.str.bytes(4000) }, (n) => [n.body])

export const Wide = g.schema("Wide", [Note], [])
