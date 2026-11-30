/**
 * A closed member copies only a closed owner's columns: a closed relation's rows never change, and a copy of a mutable
 * owner's column changes on its member's row whenever the owner's write changes it (write/family/copies.ts). So a
 * counted family whose closed member holds a copy of its mutable owner's field along the owner axis is refused when the
 * schema compiles (UnsupportedLawFamily, naming the member, the owner's column and the axis, laws/model/plan.ts
 * FamilyPlanner.plan), and the same family compiles where its member is mutable too, or its owner closed.
 *
 * Oracle: specification, the closed-relation ruling (a closed relation's facts are never changed) read as a checker:
 * refused exactly where the owner is mutable and the member closed.
 *
 * Bound: the owner mutable or closed, the member mutable or closed, exhausted.
 *
 * Features: a closed member of a mutable owner refused, a mutable member of a mutable owner, a closed owner's member.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { boolean, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, String as Str } from "effect"
import { refused } from "#test/support/assert.ts"
import {
	contained,
	counted,
	f,
	fin,
	mutable,
	on,
	relation,
	unit
} from "#test/support/fixtures/ir/desc.ts"
import { compiledModel, modelOf } from "#test/support/unit/laws/model/natives.ts"

const features = [
	"a closed member of a mutable owner refused",
	"a mutable member of a mutable owner",
	"a closed owner's member"
] as const

type Feature = (typeof features)[number]

/** The schema of a counted family whose member copies its owner's `v`, each relation mutable as drawn. */
const schemaOf = (owner: boolean, member: boolean) => ({
	name: "Copies",
	relations: [
		relation("Owner", { owner: f.bigint, v: f.bigint, n: f.drawn }, ["owner"]),
		relation("Item", { owner: f.bigint, k: f.bigint, pv: f.accumulated(f.bigint, 0n) }, [
			"owner",
			"k"
		])
	],
	statements: [
		counted(on("Item", ["owner"]), fin("Owner", "n")),
		contained(on("Item", ["owner", "pv"]), on("Owner", ["owner", "v"])),
		unit("P", { owner: f.bigint }),
		...(owner ? [mutable("Owner")] : []),
		...(member ? [mutable("Item")] : [])
	],
	bases: [] as const
})

/** A closed member's copy of a mutable owner's column is refused when the schema compiles, and no other shape is. */
export const aClosedMembersCopyOfAMutableOwnersColumnIsRefusedWhenTheSchemaCompiles =
	property.exhaust(
		finite((s) => ({ owner: s.draw(boolean), member: s.draw(boolean) })),
		{
			needs: {},
			box: "the owner mutable or closed, the member mutable or closed",
			situations: features satisfies ReadonlyArray<Reached<Feature>>,
			check: (_, c: Case<Feature>) => (s) =>
				Effect.sync(() => {
					const desc = schemaOf(s.owner, s.member)
					if (s.owner && !s.member) {
						c.note("a closed member of a mutable owner refused")
						const reason = refused(compiledModel(desc), "UnsupportedLawFamily").reason
						assert.ok(
							reason._tag === "UnsupportedLawFamily" &&
								reason.capability.kind === "prose" &&
								Str.includes("declare Item mutable")(reason.capability.sentence),
							"the refusal names the closed member to open"
						)
						return
					}
					c.note(s.owner ? "a mutable member of a mutable owner" : "a closed owner's member")
					modelOf(desc)
				}),
			oracle: {
				kind: "specification",
				name: "a closed relation's facts are never changed: refused exactly where the owner is mutable and its member closed"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/laws/model/plan.ts",
					original:
						"\t\tif (copied !== undefined && tree === undefined && owner.mutable && !member.mutable) {",
					replacement:
						"\t\tif (copied !== undefined && tree === undefined && owner.mutable && member.mutable) {",
					why: "The refusal falls on the open member instead of the closed one: a closed Item copying a mutable Owner's v compiles, its copy changing on a closed row, and an open one is refused; the property fails at both."
				}
			]
		}
	)
