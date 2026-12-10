import { nonEmpty } from "@bjornpagen/testing/assert"
import { dictionary, word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { lockedMembersItems } from "#test/types/examples/locked-relations.fixtures.ts"

/** Every member of every README login, a box: each held at its count of locked relations, on every run. */
export const lockedMembers = finite(
	word(dictionary(nonEmpty(lockedMembersItems, "the README's program exports logins with members")))
)
