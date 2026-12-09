import { dictionary } from "@bjornpagen/testing/dictionary"
import { Array as Arr } from "effect"
import { admittedNames } from "#test/support/kernel/dict.ts"
import { Desk, deskRoles } from "#test/unit/client/document.fixtures.ts"

/** The names of Desk's roles, each a role the client holds an entry for, as Desk declares them. */
export const roleNames = dictionary(Arr.map(deskRoles, (declared) => declared.role))

/**
 * The names a client is opened under over Desk's document: Desk's own, then every declared name the naming door admits
 * (test/support/kernel/dict.ts admittedNames), the logins a document may be read as. The door's own verdicts are the
 * domain, never cases a person chose.
 */
export const openedNames = dictionary([
	Desk.name,
	...Arr.filter(
		Arr.map(admittedNames, (n) => n.declared),
		(n) => n !== Desk.name
	)
])

/**
 * The frames an answer to a read may hold after its reset, each as the client meets it: the events a read's answer is
 * made of and ends with (live/events.ts events), and the frames no server writes, which a broken exchange may: one of a
 * kind no shape has, one whose data is no JSON text, and one holding no member its event's payload names.
 */
export const answerFrames = dictionary([
	"reset",
	"ready",
	"end",
	"error",
	"unknown",
	"unparsable",
	"memberless"
] as const)

/** The media types a 200 answer may name: the event stream's, with a parameter and in another case, and another. */
export const answerMediaTypes = dictionary([
	"text/event-stream",
	"Text/Event-Stream; charset=utf-8",
	"text/html"
] as const)
