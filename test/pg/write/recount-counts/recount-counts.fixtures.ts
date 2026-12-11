/** What recount-counts.test.ts reads: its fixture, its space and its model. */

import { element, type Gen, int } from "@bjornpagen/testing/gen"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { drawn, int8, natural } from "#compiler/public/fields.ts"
import { counted, fin, mutable, on, relation, schema, unit } from "#compiler/public/schema.ts"
import { fixtureTemplate } from "#test/support/pg/reads/support.ts"

/** An owner, mutable in its unit, with the count of its members, which its writes draw. */
const Owner = relation("Owner", { id: int8, v: int8, n: drawn(natural) }, ["id"])

/** An owner's members, insert-only, counted into the owner's `n`. */
const Member = relation("Member", { id: int8, name: int8 }, ["id", "name"])

export const Recounted = schema(
	"Recounted",
	[Owner, Member],
	[unit("Owner", { id: int8 }, "keyed"), mutable(Owner), counted(on(Member, "id"), fin(Owner, "n"))]
)

/**
 * The programs a case runs: an owner put whole, then a member inserted into its family in a later stratum, whose
 * recount changes the owner's count; the same two in one stratum; and an owner inserted beside its members.
 */
const programs = Object.freeze({
	sequenced: ChangeSet.sequence(
		ChangeSet.empty(Recounted).put(Owner, []),
		ChangeSet.empty(Recounted).insert(Member, [])
	),
	together: ChangeSet.empty(Recounted).put(Owner, []).insert(Member, []),
	inserted: ChangeSet.empty(Recounted).insert(Owner, []).insert(Member, [])
})

/** How the module's fixture is installed: its label and the programs its login's workload holds. */
export const recountInstall = Object.freeze({ label: "recount-counts", programs })

/** Recounted installed as `grizzle generate` drafts it, once per member: the template every case clones. */
export const recountTemplate = fixtureTemplate(import.meta, Recounted, recountInstall)

/** Which program a case runs: the put and the insert in two strata, or in one. */
type Shape = keyof typeof programs

/** A case: whether the owner is stored before, at value 0 with no member, the value its put states, the members its
 * insert adds, and its program. */
export interface Drawn {
	readonly stored: boolean
	readonly v: bigint
	readonly members: number
	readonly shape: Shape
}

export const drawnGen: Gen<Drawn> = (source) => {
	const shape = source.draw(element(["sequenced", "together", "inserted"] as const))
	return {
		stored: shape === "inserted" ? false : source.draw(element([true, false] as const)),
		v: BigInt(source.draw(int(0, 1))),
		members: source.draw(int(1, 2)),
		shape
	}
}

export type Feature =
	| `${Exclude<Shape, "inserted">}, the owner ${"stored" | "new"}`
	| `${Exclude<Shape, "inserted">}, the owner's value kept`
	| "inserted, the owner new"
