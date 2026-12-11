import { nonEmpty } from "@bjornpagen/testing/assert"
import { dictionary, word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { budgetMembersItems } from "#test/types/examples/budgets.fixtures.ts"

/** Every member of every README login, a box: each held at its budgets' counts, on every run. */
export const budgetMembers = finite(
	word(dictionary(nonEmpty(budgetMembersItems, "the README's program exports logins with members")))
)
