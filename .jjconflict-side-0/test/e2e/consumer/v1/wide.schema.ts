/** The end-to-end consumer's intentional compile refusal: a key over a text past PostgreSQL's 2,704-byte index entry. */

<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import * as g from "@bjornpagen/grizzle-schema"

export const Wide = g.schema("Wide")

export const Note = Wide.relation("Note", { body: g.str.bytes(4000) }, ["body"])
=======
import * as g from "@bjornpagen/grizzle/schema"

const Note = g.relation("Note", { body: g.str.bytes(4000) }, (n) => [n.body])

export const Wide = g.schema("Wide", [Note], [])
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
