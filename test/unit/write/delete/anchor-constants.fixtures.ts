/** What the property of anchor-constants.test.ts reads: its schema, its box and a case's ChangeSet. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { int4 } from "#compiler/public/fields.ts"
import { param } from "#compiler/public/query.ts"
import { mutable, relation, schema, unit } from "#compiler/public/schema.ts"
import { type QueryValue, queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { changeSetOver as ChangeSet, type ChangeSetValue } from "#compiler/write/changeset/value.ts"

/** A child's items, each with its due, under the child's unit. */
const Item = relation("Item", { child: int4, n: int4, due: int4 }, ["child", "n"])

export const Anchored = schema(
	"AnchorConstants",
	[Item],
	[unit("Learner", { child: int4 }, "keyed"), mutable(Item)]
)

/** Which of the deleted facts' fields the member's match fixes by a parameter, the rest bound to its variables: none,
 * the child, or the child and n, the whole key. */
export type Fixed = "none" | "child" | "key"

export const fixedGen: Gen<Fixed> = (source) =>
	source.draw(element(["none", "child", "key"] as const))

/** The member: Item's facts matched with the fixed fields at parameters, found as the whole fact, each fixed field the
 * parameter the match fixes it to. */
const memberOf = (fixed: Fixed): QueryValue =>
	queryOver(Anchored).rule((r: RuleValue) => {
		const item = varsOver(Item, "item")
		const child = fixed === "none" ? item["child"] : param("child", int4)
		const n = fixed === "key" ? param("n", int4) : item["n"]
		return r.match(Item, { child, n, due: item["due"] }).find({ child, n, due: item["due"] })
	})

/** The case's ChangeSet: a deletion of the member's facts. */
export const changeOf = (fixed: Fixed): ChangeSetValue =>
	ChangeSet.empty(Anchored).delete(Item, memberOf(fixed))
