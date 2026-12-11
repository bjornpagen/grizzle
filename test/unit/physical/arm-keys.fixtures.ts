/**
 * What arm-keys.test.ts reads: a relation holding two variant columns whose arms name their fields alike, one arm's
 * field a digest, which a bound sizes, the other's a text no pattern bounds, and a containment into the scripts of each,
 * judged by a probe of the relation at that column's arm's field.
 */

import { Array as Arr, String as Str } from "effect"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { int4, sha256, variant } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { closed, contained, derived, on, relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { succeeded } from "#test/support/assert.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { owning } from "#test/support/policy.ts"

/** A text no pattern bounds. */
const Unbounded = str.regex("^.*$", "su")

const Kind = closed.unordered("Kind", ["none", "some"])
/** Two variants of one roster, so the field `x` of each one's arm `some` is the same attribute of each composite. */
const Digested = variant("Digested", Kind, { none: {}, some: { x: sha256 } })
const Texted = variant("Texted", Kind, { none: {}, some: { x: Unbounded } })

/** A part holding one of each, the digest's column `a`, the text's `b`. */
const Part = relation("Part", { id: int4, a: Digested, b: Texted }, ["id"])
const Take = relation("Take", { take: int4, x: sha256 }, ["take"])
const Note = relation("Note", { note: int4, y: Unbounded }, ["note"])

const Base = schema("ArmKeys", [Kind, Digested, Texted, Part, Take, Note], [])

/** The digests the parts' `a` holds, and the texts their `b` holds, each through its arm `some`. */
const Digests = derived(
	"Digests",
	query(Base).rule((r) => {
		const { a } = v(Part, "p")
		const { x } = v(Digested.arm(a, "some"), "some")
		return r.match(Part, { a }).match(Digested.arm(a, "some"), { x }).find({ x })
	})
)
const Texts = derived(
	"Texts",
	query(Base).rule((r) => {
		const { b } = v(Part, "p")
		const { x } = v(Texted.arm(b, "some"), "some")
		return r.match(Part, { b }).match(Texted.arm(b, "some"), { x }).find({ x })
	})
)

const ArmKeys = schema.extend(
	[Base],
	"ArmKeys_1",
	[Digests, Texts],
	[contained(on(Take, "x"), on(Digests, "x")), contained(on(Note, "y"), on(Texts, "x"))]
)

/** Each index the installation creates on Part, as its CREATE INDEX prints. */
export const partIndexes = (): ReadonlyArray<string> => {
	const owned = owning(ArmKeys)
	return Arr.filter(
		Arr.map(
			succeeded(fixtureInstallation(owned, installOptions(owned, "pinned")), "ArmKeys installs")
				.statements,
			printStatement
		),
		(t) => Str.startsWith("CREATE INDEX")(t) && Str.includes(`."part" USING`)(t)
	)
}
