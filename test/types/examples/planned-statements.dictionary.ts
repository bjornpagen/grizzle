import { nonEmpty } from "@bjornpagen/testing/assert"
import { dictionary, word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { plannedMembersItems } from "#test/types/examples/planned-statements.fixtures.ts"

/** Every member of every README login, a box: each held at its count of statements, on every run. */
export const plannedMembers = finite(
	word(
		dictionary(nonEmpty(plannedMembersItems, "the README's program exports logins with members"))
	)
)
