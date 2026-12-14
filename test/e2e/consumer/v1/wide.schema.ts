/** The end-to-end consumer's intentional compile refusal: a key over a text past PostgreSQL's 2,704-byte index entry. */

import * as g from "@bjornpagen/grizzle-schema"

export const Wide = g.schema("Wide")

export const Note = Wide.relation(g.noLockGroup, "Note", { body: g.str.bytes(4000) }, ["body"])
