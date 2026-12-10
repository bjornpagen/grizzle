/**
 * A query entry over a family's owner names its fields as it will (docs/access.md "Writing through a role": its columns
 * come straight from one table), and its slot carries them by those names: an immutable owner's insert through it
 * carries the owner's counts and ends beside them by theirs (write/frontend/compile.ts `owned`), so an entry field named
 * as one of them is refused when the write compiles, naming the field, where the slot would hold two columns of one
 * name; a mutable owner's insert carries none, so the field is the entry's like any other. Before, the slot's columns
 * were read off the target's fields by their names, so the field named `members` was read as the owner's count, set to
 * its start, and the call died writing it as the key it binds (test/pg/write/entry-owner-append/shadowed-count.test.ts).
 *
 * The box, exhausted: Owner(o, by) owning a counted family of Member by `o` at `members`, immutable or mutable inside a
 * unit; the writer inserting it through the query entry Named, which names `o` either `members` or `key`, beside
 * Members in one stratum. Each case's login is compiled as `grizzle generate` compiles it (test/support/change-login.ts).
 *
 * Property, per case: the write compiles, except the immutable owner's entry naming `o` `members`, refused
 * (UnsupportedOperation) as a field named as Owner's members. Oracle: specification, docs/access.md ("An entry over a
 * family's owner writes the owner as a write of the table does": no row states its counts and ends) and
 * docs/schema.md ("A closed owner's family is fixed when the owner is inserted", so its insert carries them). Kill: the
 * refusal dropped.
 *
 * Features: each mutability and naming; a write refused.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Formatter, String as Str } from "effect"
import { changeLoginOrRefused, membersOrRefused } from "#test/support/change-login.ts"
import {
	loginOf,
	type ShadowCase,
	shadowGen,
	shadowRefused
} from "#test/unit/write/entry-shadowed-count.fixtures.ts"

type Feature =
	| `an owner ${ShadowCase["mutability"]}`
	| `its key named ${ShadowCase["naming"]}`
	| "a write refused"

/** What a case's compile gives: compiled, refused as an entry field named as the owner's count, or another refusal by
 * its message. */
type Outcome =
	| { readonly kind: "compiled" }
	| { readonly kind: "shadow refused" }
	| { readonly kind: "other"; readonly message: string }

const outcomeOf = (c: ShadowCase): Outcome => {
	const planned = changeLoginOrRefused(loginOf(c))
	const compiled = planned.ok ? membersOrRefused(planned.value) : planned
	if (compiled.ok) {
		return { kind: "compiled" }
	}
	const { reason, message } = compiled.error.error
	return reason._tag === "UnsupportedOperation" &&
		Str.includes("whose field members is named as Owner's members")(message)
		? { kind: "shadow refused" }
		: { kind: "other", message }
}

/** An immutable owner's query entry field named as the owner's count is refused when the write compiles, and a mutable owner's is the entry's own field. */
export const anEntryFieldNamedAsItsImmutableOwnersCountIsRefusedAndAMutableOnesIsItsOwn =
	property.exhaust(finite(shadowGen), {
		needs: {},
		situations: [
			"an owner immutable",
			"an owner mutable",
			"its key named members",
			"its key named key",
			"a write refused"
		] satisfies ReadonlyArray<Feature>,
		check: (_, k: Case<Feature>) => (c) =>
			Effect.sync(() => {
				k.note(`an owner ${c.mutability}`)
				k.note(`its key named ${c.naming}`)
				const refused = shadowRefused(c)
				assert.deepEqual(
					outcomeOf(c),
					refused ? { kind: "shadow refused" } : { kind: "compiled" },
					`${Formatter.format(c)}: the compile is the specification's`
				)
				if (refused) {
					k.note("a write refused")
				}
			}),
		box: "Owner(o, by) owning a counted family of Member at `members`, immutable or mutable inside a unit, inserted through the query entry Named naming `o` `members` or `key`, beside Members in one stratum",
		oracle: {
			kind: "specification",
			name: "an entry over a family's owner writes it as a write of the table does, no row stating its counts and ends (docs/access.md \"Writing through a role\"); a closed owner's family is fixed when it is inserted (docs/schema.md \"A closed owner's family is fixed when the owner is inserted\"), so its insert carries its counts beside the entry's fields by their names"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original:
					"\t\t\t\t\t\t? owned.find((c) => target.member.heading.some((h) => h.name === c.name))\n",
				replacement: "\t\t\t\t\t\t? undefined\n",
				why: "No entry field is checked against the counts its slot carries: the immutable owner's slot holds the entry's `members` beside Owner's count of that name, and the write compiles where it is refused."
			}
		]
	})
