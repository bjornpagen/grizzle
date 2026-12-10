/**
 * An insert of a closed owner through a query entry beside its family's members in one stratum compiles exactly where
 * the host can draw the fresh owner's counts from the rows the call states: the entry fixes to a claim no field its
 * family groups its members by and none they copy. The host draws a fresh owner's counts from the call's own rows
 * (runtime/write/bind.ts freshOwners), and no row the host holds holds a claim, which the entry's statement reads as it
 * writes the row (write/frontend/compile.ts freshFillOf, SlotGroup `claimed`). An owner field fixed to a claim that the
 * family reads is refused: a group field as UnsupportedOperation, the host matching members to their owner by it, and
 * a field the members copy as UnfillableField (`claimed`), the host filling the copy from it. One the family does not
 * read is left to the statement (metis's blueprint level, BP-LEVEL item 4). Before, the host read the claimed field
 * off the owner's row, which holds none, and the call died (grizzle internal invariant: the caller's `by` of Owner,
 * admitted), once a role writing a closed owner through such an entry and its members whole was installed.
 *
 * The box, exhausted: the closed Owner owning a counted family of Member, the field MyOwner fixes to the session's sub
 * none the family reads, its group field or a field its members copy (entry-owner-claimed.fixtures.ts); the writer
 * inserting Owner whole or through MyOwner beside Members whole in one stratum. Each case's login is compiled as
 * `grizzle generate` compiles it (test/support/change-login.ts).
 *
 * Property, per case: the write compiles, but through MyOwner where the claimed field is the group field, refused as
 * UnsupportedOperation naming it, or a copied one, refused as UnfillableField of Member's copy, its source Owner's `by`,
 * filled later for `claimed`. Oracle: specification, docs/access.md ("Writing through a role": an insert of a closed
 * owner through an entry takes its families' appends in its stratum as an insert of the table does, but where it fixes
 * to a claim a field its family groups by or copies). Kills: the group field's refusal dropped; the claimed fields
 * left out of what the host leaves to the statement.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Formatter, String as Str } from "effect"
import { fieldColumnKey } from "#compiler/ir/law.ts"
import { changeLoginOrRefused, membersOrRefused } from "#test/support/change-login.ts"
import {
	type ClaimedCase,
	claimedGen,
	loginOf
} from "#test/unit/write/entry-owner-claimed.fixtures.ts"

type Feature =
	| `the claimed field ${ClaimedCase["claimed"]}`
	| `the owner inserted ${ClaimedCase["owner"]}`
	| "a group field claimed, refused"
	| "a copied field claimed, refused"

/** What a case's compile gives: compiled; refused as a group field fixed to a claim, or as Member's copy of a claimed
 * field; or another refusal by its message. */
type Outcome =
	| { readonly kind: "compiled" }
	| { readonly kind: "group refused" }
	| { readonly kind: "copy refused" }
	| { readonly kind: "other"; readonly message: string }

const outcomeOf = (c: ClaimedCase): Outcome => {
	const planned = changeLoginOrRefused(loginOf(c))
	const compiled = planned.ok ? membersOrRefused(planned.value) : planned
	if (compiled.ok) {
		return { kind: "compiled" }
	}
	const { reason, message } = compiled.error.error
	if (
		reason._tag === "UnsupportedOperation" &&
		Str.includes("through a query entry that fixes by to a claim")(message)
	) {
		return { kind: "group refused" }
	}
	if (
		reason._tag === "UnfillableField" &&
		reason.relation === "Member" &&
		reason.field === "by" &&
		reason.source.relation === "Owner" &&
		reason.source.column === fieldColumnKey({ name: "by" }) &&
		reason.later.kind === "claimed"
	) {
		return { kind: "copy refused" }
	}
	return { kind: "other", message }
}

/** The specification's outcome of a case. */
const expectedOf = (c: ClaimedCase): Outcome => {
	if (c.owner === "whole") {
		return { kind: "compiled" }
	}
	switch (c.claimed) {
		case "none":
			return { kind: "compiled" }
		case "the group field":
			return { kind: "group refused" }
		case "a copied field":
			return { kind: "copy refused" }
	}
}

/** A closed owner inserted through a query entry beside its members compiles exactly where the entry fixes to a claim no field its family groups by or copies. */
export const aClosedOwnerInsertedThroughAnEntryBesideItsMembersCompilesExactlyWhereTheEntryClaimsNoFieldItsFamilyReads =
	property.exhaust(claimedGen, {
		needs: {},
		situations: [
			"the claimed field none",
			"the claimed field the group field",
			"the claimed field a copied field",
			"the owner inserted whole",
			"the owner inserted entry",
			"a group field claimed, refused",
			"a copied field claimed, refused"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: Case<Feature>) => (c) =>
			Effect.sync(() => {
				k.note(`the claimed field ${c.claimed}`)
				k.note(`the owner inserted ${c.owner}`)
				const expected = expectedOf(c)
				assert.deepEqual(
					outcomeOf(c),
					expected,
					`${Formatter.format(c)}: the compile is the specification's`
				)
				if (expected.kind === "group refused") {
					k.note("a group field claimed, refused")
				}
				if (expected.kind === "copy refused") {
					k.note("a copied field claimed, refused")
				}
			}),
		box: "the closed Owner owning a counted family of Member, MyOwner fixing to the session's sub a field the family does not read, its group field or a field its members copy; Owner inserted whole or through MyOwner beside Members whole in one stratum",
		oracle: {
			kind: "specification",
			name: `an insert of a closed owner through a query entry takes its families' appends in its stratum as an insert of the table does, but where the entry fixes to a claim a field its family groups its members by or copies (docs/access.md "Writing through a role")`
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original: "\t\t\tif (sources.some((r) => r.claimed.some((c) => c.name === field))) {\n",
				replacement: "\t\t\tif (sources.length < 0) {\n",
				why: "A fresh owner's group field fixed to a claim is matched by the host as a stated one: the host groups the members by a field no owner row it holds holds, and the write compiles."
			},
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original:
					"\t\t\t\t\t\t\t...r.claimed.map((c) => [fieldColumnKey(c), claimedLater] as const)\n",
				replacement: "",
				why: "The fields a query entry fixes to a claim are not left to the statement: the host fills a member's copy of one off an owner row that holds none, and the write compiles to a call that dies."
			}
		]
	})
