/** The first end-to-end refusal of grizzle v2: a base relation keyed by a text past the 2,704 bytes PostgreSQL's index entry holds, which the engine refuses at the relation's line; no flow, no pattern. */

import * as g from "@bjornpagen/grizzle-schema"

export const Wide = g.schema("Wide")

export const Note = Wide.relation(g.noLockGroup, "Note", { body: g.str.bytes(4000) }, ["body"])
