/** What the property of edits.test.ts reads: its space, schema and fixture. */

import { defined, nonEmpty } from "@bjornpagen/testing/assert"
import { array, element, type Gen, int } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { accumulated, drawn, natural, range, int4 } from "#compiler/public/fields.ts"
import {
	counted,
	fin,
	fold,
	Monoid,
	mutable,
	on,
	relation,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { type RangeKeyedOwner, rangeOwnersGen } from "#test/support/families/generate.ts"
import { fixtureTemplate } from "#test/support/pg/reads/support.ts"

export const RangeOwner = relation(
	"RangeOwner",
	{
		id: int4,
		during: range(int4),
		label: int4,
		n: drawn(natural),
		end: accumulated(int4, 0)
	},
	["id", "during"]
)

/** A member of a range-keyed owner's counted family, keyed by its owner's id first, so it sits in its owner's unit. */
export const RangeMember = relation(
	"RangeMember",
	{ id: int4, member: int4, gd: range(int4), x: int4 },
	["id", "member"]
)

const rangeFamily = counted(on(RangeMember, "id", "gd"), fin(RangeOwner, "n"))

/**
 * The int4 sum over a counted family whose owner is keyed by an id and a range WITHOUT OVERLAPS, both mutable, an owner
 * and its members under the unit of their id.
 */
export const RangeEdited = schema(
	"fin_range_edits",
	[RangeOwner, RangeMember],
	[
		rangeFamily,
		fold(
			rangeFamily,
			Monoid.sum,
			on(RangeMember, "id", "gd", "x"),
			on(RangeOwner, "id", "during", "end")
		),
		mutable(RangeOwner),
		mutable(RangeMember),
		unit("Ranged", { id: int4 }, "keyed")
	]
)

/** The range-keyed owners' workload: their insert with their members, and an owner's put, each from its call's facts. */
const rangePrograms = Object.freeze({
	insertOwners: ChangeSet.empty(RangeEdited).insert(RangeOwner, []).insert(RangeMember, []),
	putOwner: ChangeSet.empty(RangeEdited).put(RangeOwner, [])
})

/** Range-keyed owners with their families, each owner's label, each member's step value, and the put: one owner's
 * new label, another than its own. */
interface RangeSketch {
	readonly owners: Arr.NonEmptyReadonlyArray<RangeKeyedOwner>
	readonly labels: ReadonlyArray<number>
	readonly xs: ReadonlyArray<number>
	readonly put: { readonly at: number; readonly label: number }
}

export const rangeSketchGen: Gen<RangeSketch> = (source) => {
	const owners = nonEmpty(
		source.draw(rangeOwnersGen({ owners: { min: 1, max: 3 }, long: { min: 3, max: 4 } }))
	)
	const labels = source.draw(array(int(0, 4), { min: owners.length, max: owners.length }))
	const total = Arr.reduce(owners, 0, (sum, owner) => sum + owner.members.length)
	const xs = source.draw(array(int(0, 4), { min: total, max: total }))
	const at = source.draw(int(0, owners.length - 1))
	const from = defined(labels[at], "the put owner's label")
	const label = source.draw(element(nonEmpty(Arr.filter([0, 1, 2, 3, 4], (l) => l !== from))))
	return { owners, labels, xs, put: { at, label } }
}

export type RangeFeature =
	| "a range-keyed owner put in place"
	| "a range-keyed owner put in place over its family's members"
	| "a range-keyed owner put in place beside an owner of its id over another range"

/** How the module's fixture is installed: its label and the programs its login's workload holds. */
export const rangedInstall = Object.freeze({ label: "range_edits", programs: rangePrograms })

/** RangeEdited installed as `grizzle generate` drafts it, once per member: the template every case clones. */
export const rangedTemplate = fixtureTemplate(import.meta, RangeEdited, rangedInstall)
