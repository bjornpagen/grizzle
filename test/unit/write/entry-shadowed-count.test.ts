/**
 * A query entry over a family's owner names its fields as it will (docs/access.md "Writing through a role": its columns
 * come straight from one table), but an immutable owner's insert through it carries the owner's counts and ends beside
 * them by theirs (write/frontend/compile.ts `owned`), so an entry over an immutable owner with a field named as one of
 * them is refused when its role is built (RoleRefused writeUnwritable, headNamedAsOwnedField), naming the field, where the
 * slot would hold two columns of one name; a mutable owner's insert carries none, so the field is the entry's like any
 * other. Before, the slot's columns were read off the target's fields by their names, so the field named `members` was
 * read as the owner's count, set to its start, and the call died writing it as the key it binds
 * (test/pg/write/entry-owner-append/shadowed-count.test.ts); then the refusal waited for a ChangeSet that inserts
 * through the entry to compile, though the role's entries and the schema decide it.
 *
 * The box, exhausted: Owner(o, by) owning a counted family of Member by `o` at `members`, immutable or mutable inside a
 * unit; the writer inserting it through the query entry Named, which names `o` either `members` or `key`, beside
 * Members in one stratum. Each case's login is built by role(...) and login(...) and compiled as `grizzle generate`
 * compiles it (test/support/change-login.ts).
 *
 * Property, per case: the write compiles, except the immutable owner's entry naming `o` `members`, whose role is
 * refused as a field named as Owner's members. Oracle: specification, docs/access.md ("An entry over a family's owner
 * writes the owner as a write of the table does": no row states its counts and ends) and docs/schema.md ("A closed
 * owner's family is fixed when the owner is inserted", so its insert carries them). Kill: the refusal dropped.
 *
 * Features: each mutability and naming; a role refused.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Formatter, Result } from "effect"
import { CompileError } from "#compiler/core/errors.ts"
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
	| "a role refused"

/** What a case's compile gives: compiled, refused as an entry field named as the owner's count, or another refusal by
 * its message. */
type Outcome =
	| { readonly kind: "compiled" }
	| { readonly kind: "shadow refused" }
	| { readonly kind: "other"; readonly message: string }

const outcomeOf = (c: ShadowCase): Outcome => {
	const built = Result.try({ try: () => loginOf(c), catch: (e) => e })
	if (Result.isFailure(built)) {
		const e = built.failure
		return e instanceof CompileError &&
			e.reason._tag === "RoleRefused" &&
			e.reason.rule.kind === "writeUnwritable" &&
			e.reason.rule.why.kind === "headNamedAsOwnedField" &&
			e.reason.rule.why.field === "members"
			? { kind: "shadow refused" }
			: { kind: "other", message: String(e) }
	}
	const planned = changeLoginOrRefused(built.success)
	const compiled = planned.ok ? membersOrRefused(planned.value) : planned
	if (compiled.ok) {
		return { kind: "compiled" }
	}
	return { kind: "other", message: compiled.error.error.message }
}

/** An immutable owner's query entry field named as the owner's count is refused when its role is built, and a mutable owner's is the entry's own field. */
export const anEntryFieldNamedAsItsImmutableOwnersCountIsRefusedWhenItsRoleIsBuiltAndAMutableOnesIsItsOwn =
	property.exhaust(finite(shadowGen), {
		needs: {},
		situations: [
			"an owner immutable",
			"an owner mutable",
			"its key named members",
			"its key named key",
			"a role refused"
		] satisfies ReadonlyArray<Feature>,
		check: (_, k: Case<Feature>) => (c) =>
			Effect.sync(() => {
				k.note(`an owner ${c.mutability}`)
				k.note(`its key named ${c.naming}`)
				const refused = shadowRefused(c)
				assert.deepEqual(
					outcomeOf(c),
					refused ? { kind: "shadow refused" } : { kind: "compiled" },
					`${Formatter.format(c)}: the outcome is the specification's`
				)
				if (refused) {
					k.note("a role refused")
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
				file: "packages/engine/src/schema/entry.ts",
				original:
					"\t\t\t? [...head.keys()].find((headField) => family(target, headField))\n",
				replacement: "\t\t\t? undefined\n",
				why: "No entry field is checked against the counts an immutable owner's slot carries: the role is built, and its slot holds the entry's `members` beside Owner's count of that name."
			}
		]
	})
