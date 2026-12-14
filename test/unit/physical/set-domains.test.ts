/**
 * A set's bits domain in an installation (physical/ddl/constants.ts addRosters): an installation creates a roster's bits
 * domain exactly where a set over the roster is typed, a stored field's type or the type of a field of a variant's arm
 * a stored field holds, and before every statement that names it, the variant's domain's CHECK, which casts its arm's
 * present field to it, among them.
 *
 * The property: over a schema whose relation Cells holds a set over roster Tag as its own field, as the field of an arm
 * of a variant it holds, or nowhere, the installation creates Tag's bits domain once where a set is typed and never
 * where none is, and every statement that names the domain comes after its CREATE.
 *
 * Oracle: the installation's own statements, read for the domain's name.
 *
 * Features: each place a set over the roster is typed, and none.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { completeInstallOptions } from "#compiler/physical/complete.ts"
import { bit, int4, variant } from "#compiler/public/fields.ts"
import { closed, relation, schema } from "#compiler/public/schema.ts"
import { rostersOf } from "#compiler/schema/own.ts"
import type { SqlStatement } from "#compiler/sql/ast.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { owning } from "#test/support/policy.ts"

/** Where the schema types a set over Tag. */
type Place = "a stored field" | "a variant's arm's field" | "nowhere"

const places: Arr.NonEmptyReadonlyArray<Place> = [
	"a stored field",
	"a variant's arm's field",
	"nowhere"
]

/** The roster the set is over. */
const Tag = closed.unordered("Tag", ["red", "blue"])

/** The roster of the variant's arms. */
const Kind = closed.unordered("Kind", ["tagged", "bare"])

/** A variant one of whose arms holds a set over Tag. */
const Marked = variant("Marked", Kind, { tagged: { tags: bit(Tag) }, bare: {} })

/** The schema, its Cells relation typing a set over Tag at `place`. */
const built = (place: Place) => {
	switch (place) {
		case "a stored field":
			return schema("Sets", [Tag, relation("Cells", { id: int4, tags: bit(Tag) }, ["id"])], [])
		case "a variant's arm's field":
			return schema(
				"Sets",
				[Tag, Kind, Marked, relation("Cells", { id: int4, mark: Marked }, ["id"])],
				[]
			)
		case "nowhere":
			return schema("Sets", [Tag, relation("Cells", { id: int4 }, ["id"])], [])
	}
}

/** A roster's bits domain is created exactly where a set over it is typed, before every statement that names it. */
export const aRostersBitsDomainIsCreatedExactlyWhereASetOverItIsTypedBeforeEveryStatementThatNamesIt =
	property.exhaust(
		finite((source) => source.draw(element(places))),
		{
			box: "each place a set over the roster is typed, and none",
			needs: {},
			situations: places satisfies ReadonlyArray<Reached<Place>>,
			check: (_, c: Case<Place>) => (place) =>
				Effect.sync(() => {
					c.note(place)
					const owned = owning(built(place))
					const compiled = fixtureInstallation(
						owned,
						completeInstallOptions(
							owned,
							testKey,
							[],
							[],
							firstCodebook(rostersOf(owned)),
							"pinned"
						)
					)
					const i = compiled.ok ? compiled.value : assert.fail(compiled.error.message)
					const name = i.names.bitsDomain(
						defined(owned.relations["Tag"], "the roster Tag").name
					).name
					const creates = (s: SqlStatement): boolean =>
						s.kind === "createDomain" && s.name.name === name
					const created = Arr.filter(i.statements, creates)
					if (place === "nowhere") {
						assert.equal(created.length, 0, "no set typed creates no bits domain")
						return
					}
					assert.equal(created.length, 1, `a set as ${place} creates Tag's bits domain once`)
					const at = Option.getOrThrow(Arr.findFirstIndex(i.statements, creates))
					const quoted = `"${name}"`
					Arr.forEach(i.statements, (s, index) => {
						if (!creates(s) && Str.includes(quoted)(printStatement(s))) {
							assert.ok(at < index, `created before ${printStatement(s)}`)
						}
					})
				}),
			oracle: {
				kind: "specification",
				name: "the installation's statements, read for the bits domain's name"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/ir/scalar.ts",
					original:
						"\t\t? [base, ...base.variant.arms.flatMap((arm) => arm.fields.flatMap((f) => heldBases(f.type)))]",
					replacement: "\t\t? [base]",
					why: "A set an arm of a stored variant holds types no bits domain, so the variant's domain's CHECK casts to a domain the installation never creates (42704)."
				}
			]
		}
	)
