/**
 * An insert of a family's owner through a query entry is an insert of the entry's target in its stratum
 * (write/frontend/compile.ts `strataInserting`): a stratum that inserts an immutable owner through the entry appends
 * its families' members, inserted themselves or nested under another relation's insert, as one that inserts the owner
 * whole does, and only an append in a stratum that inserts no owner is refused, an immutable owner's families being
 * fixed when it is inserted. docs/reads-and-writes.md ("A row holds the fields its caller writes"): a family's member is
 * written whole from an array, and "its owner may be written through a query entry". Before, the stratum's inserts were
 * read by the names their facts are stated in, so the entry's insert inserted MyOwner, no owner, and every append to
 * an immutable owner written through an entry was refused as appending to an owner the stratum does not insert (metis,
 * BP-LEVEL, a session-owned family's owner).
 *
 * The box, exhausted: Owner(o, by) owning a counted family of Member and one of Line, Sheet the owner of the ordered
 * family of Line, so a Sheet's insert nests Lines appended to their Owner; Owner immutable or mutable inside a unit;
 * the writer inserting Owner whole or through the query entry MyOwner, which fixes `by` to the session's sub; and
 * Members inserted whole, or a Sheet nesting Lines, in Owner's own stratum or the next (ChangeSet.sequence). Each case's
 * login is compiled as `grizzle generate` compiles it (test/support/change-login.ts).
 *
 * Property, per case: the write compiles, except an immutable owner's appends in the stratum after its insert, refused
 * (UnsupportedOperation) as appending to an owner this stratum does not insert, whichever path inserted it. Oracle:
 * specification, docs/reads-and-writes.md and docs/schema.md ("A closed owner's family is fixed when the owner is
 * inserted"), a closed owner being an immutable one. Kills: the stratum's inserts read by the names their facts are
 * stated in, at the member's own insert and at a nesting insert.
 *
 * Features: each mutability, owner path, append and placement; an append refused.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Formatter, String as Str } from "effect"
import { changeLoginOrRefused, membersOrRefused } from "#test/support/change-login.ts"
import {
	type AppendCase,
	appendGen,
	appendRefused
} from "#test/support/families/entry-owner-append.ts"
import { loginOf } from "#test/unit/write/entry-owner-append.fixtures.ts"

type Feature =
	| `an owner ${AppendCase["mutability"]}`
	| `the owner inserted ${AppendCase["owner"]}`
	| `appends ${AppendCase["appended"]}`
	| `appended ${AppendCase["placement"]}`
	| "an append refused"

/** What a case's compile gives: compiled, refused as an append to an owner its stratum does not insert, or another
 * refusal by its message. */
type Outcome =
	| { readonly kind: "compiled" }
	| { readonly kind: "append refused" }
	| { readonly kind: "other"; readonly message: string }

const outcomeOf = (c: AppendCase): Outcome => {
	const planned = changeLoginOrRefused(loginOf(c))
	const compiled = planned.ok ? membersOrRefused(planned.value) : planned
	if (compiled.ok) {
		return { kind: "compiled" }
	}
	const { reason, message } = compiled.error.error
	return reason._tag === "UnsupportedOperation" &&
		Str.includes("appending to an owner this stratum does not insert")(message)
		? { kind: "append refused" }
		: { kind: "other", message }
}

/** An immutable owner inserted through a query entry takes its families' appends in its own stratum, as one inserted whole does, and only an append in a stratum inserting no owner is refused. */
export const anOwnerInsertedThroughAQueryEntryTakesItsFamiliesAppendsInItsStratumAsOneInsertedWholeDoes =
	property.exhaust(finite(appendGen), {
		needs: {},
		situations: [
			"an owner immutable",
			"an owner mutable",
			"the owner inserted whole",
			"the owner inserted entry",
			"appends members",
			"appends nested lines",
			"appended together",
			"appended later",
			"an append refused"
		] satisfies ReadonlyArray<Feature>,
		check: (_, k: Case<Feature>) => (c) =>
			Effect.sync(() => {
				k.note(`an owner ${c.mutability}`)
				k.note(`the owner inserted ${c.owner}`)
				k.note(`appends ${c.appended}`)
				k.note(`appended ${c.placement}`)
				const refused = appendRefused(c)
				assert.deepEqual(
					outcomeOf(c),
					refused ? { kind: "append refused" } : { kind: "compiled" },
					`${Formatter.format(c)}: the compile is the specification's`
				)
				if (refused) {
					k.note("an append refused")
				}
			}),
		box: "Owner owning a counted family of Member and one of Line, Sheet owning the ordered family of Line; Owner immutable or mutable inside a unit, inserted whole or through the query entry MyOwner fixing its `by` to the session's sub; Members inserted whole or a Sheet nesting Lines, in Owner's stratum or the next",
		oracle: {
			kind: "specification",
			name: `an entry over a family's owner writes the owner as a write of the table does, an insert of a closed owner through it taking its families' appends in its stratum (docs/access.md "Writing through a role"); an immutable (closed) owner's family is fixed when it is inserted, so an append in a stratum inserting no owner is refused (docs/schema.md "A closed owner's family is fixed when the owner is inserted")`
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original:
					'\t\t\t\tfixed !== undefined && member.op === "insert" && !inserted.has(fixed.owner.name)\n',
				replacement:
					'\t\t\t\tfixed !== undefined &&\n\t\t\t\tmember.op === "insert" &&\n\t\t\t\t!members.some((m) => m.op === "insert" && m.relation === fixed.owner.name)\n',
				why: "A member's own insert reads its stratum's inserts by the names their facts are stated in: the insert through MyOwner inserts no Owner, so a Member appended beside it to the immutable Owner is refused as appending to an owner the stratum does not insert, as metis's was."
			},
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original: "\t\t\t\t\t\t\t\t\t!inserted.has(f.owner.name)\n",
				replacement:
					'\t\t\t\t\t\t\t\t\t!members.some((m) => m.op === "insert" && m.relation === f.owner.name)\n',
				why: "A nesting insert reads its stratum's inserts by the names their facts are stated in: a Sheet nesting Lines beside the insert through MyOwner appends them to an Owner the stratum is read to insert none of, and is refused."
			}
		]
	})
