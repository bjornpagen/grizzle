/** The first end-to-end refusal of grizzle v2: a base relation keyed by a text past the 2,704 bytes PostgreSQL's index entry holds, which the engine refuses at the relation's line; no flow, no pattern. */

<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import * as g from "@bjornpagen/grizzle-schema"

export const Wide = g.schema("Wide")

export const Note = Wide.relation("Note", { body: g.str.bytes(4000) }, ["body"])
=======
import * as g from "@bjornpagen/grizzle/schema"

const Note = g.relation("Note", { body: g.str.bytes(4000) }, (n) => [n.body])

export const Wide = g.schema("Wide", [Note], [])
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
