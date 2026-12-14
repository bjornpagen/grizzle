/**
 * A `reached` reading of a schema (analysis/schema.ts RealityReading), the host evaluator's (program/schema.ts
 * reachedSchema), holds each derived relation as the compile holds it, whatever order its reads come in: each is
 * admitted by the one admission the compile runs level by level, over the derived relations it reads, admitted before
 * it, and its form named by the first relation in level and name order whose definition it is (`nameOf`), so the
 * evaluator's views of a schema are the compile's by construction. The evaluator reads a few relations of a schema of
 * hundreds, each admitted where it is first read, where it compiled every one (metis's BlueprintLaws, 6.6 seconds of
 * CPU an evaluator, now 1.9).
 *
 * Property: over the box (reached-views.fixtures.ts), each schema beneath an empty level, so a reached reading admits
 * every derived relation of it where a read first names it, its derived relations read in every order, each relation's
 * view as a Base over it reads it (its heading, its keys on their grounds, the dependencies its columns hold and its
 * unit), its canonical relation's subject and form and its holding, read through a reading of its own, are the
 * compile's. Oracle: the compiled schema's checked schema (program/schema.ts compiledSchema), which admits every derived
 * relation level by level where it is built.
 *
 * Features: a copy read before the first copy, a joined relation read after the import of its form, a derived relation
 * read before the relations it reads, a stored derived relation, a live derived relation.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import { type CheckedSchema, checkedReality } from "#compiler/analysis/schema.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { parseBuiltSchema } from "#compiler/program/input.ts"
import { compiledSchema } from "#compiler/program/schema.ts"
import { succeeded } from "#test/support/assert.ts"
import {
	orderFeatures,
	schemaOf,
	type ViewsFeature,
	viewsCases
} from "#test/unit/program/reached-views.fixtures.ts"

const loc = SourceLoc("a reached view", [])

/**
 * What a reading holds of the derived relation `name`, read first: its view, as a Base over it reads it, its canonical
 * relation's subject, the relation whose definition its form is, where it stands and what it reads, its form, and its
 * holding.
 */
const heldOf = (checked: CheckedSchema, name: string) => {
	const relation = checked.relation(name, loc)
	const canonical = checked.canonicalNamed(name)
	return {
		view: relation.kind === "derived" ? relation.analysis.read : relation.kind,
		subject:
			canonical === undefined
				? undefined
				: {
						name: canonical.subject.name,
						loc: canonical.subject.loc,
						level: canonical.subject.level,
						reads: canonical.subject.reads
					},
		form: canonical?.digest,
		holding: canonical?.holding.kind
	}
}

/**
 * A reached reading holds each derived relation as the compile holds it, its view, its canonical relation and its
 * holding, whatever order its reads come in.
 */
export const aReachedReadingHoldsEachDerivedRelationAsTheCompileHoldsItWhateverOrderItsReadsComeIn =
	property.exhaust(viewsCases, {
		needs: {},
		situations: [
			"a copy read before the first copy",
			"a joined relation read after the import of its form",
			"a derived relation read before the relations it reads",
			"a stored derived relation",
			"a live derived relation"
		] satisfies ReadonlyArray<Reached<ViewsFeature>>,
		check: (_, k: Case<ViewsFeature>) => (c) =>
			Effect.sync(() => {
				for (const feature of orderFeatures(c)) {
					k.note(feature)
				}
				const at = Formatter.format(c)
				const model = succeeded(
					compiledSchema(succeeded(parseBuiltSchema(schemaOf(c.schema), loc), at)),
					`${at} compiles`
				).model
				const reached = succeeded(checkedReality(model.owned, { kind: "reached" }), `${at} is read`)
				for (const name of c.order) {
					const compiled = heldOf(model.checked, name)
					k.note(
						compiled.holding === "stored" ? "a stored derived relation" : "a live derived relation"
					)
					assert.deepEqual(
						heldOf(reached, name),
						compiled,
						`${name} of ${at}, as the compile holds it`
					)
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "the compiled schema's checked schema, every derived relation admitted level by level where it is built (program/schema.ts compiledSchema)"
		},
		box: "copies of one definition beneath another form, a live relation importing a join beside no relation of it, its very query or the join spelled anew, two relations, a chain of three each over the one before it, the middle one importing the first's definition spelled anew, four storage shapes, and a selection of a sealed unit a check keeps stored for its laws, each schema beneath an empty level, its derived relations read in every order",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/schema.ts",
				original: "\t\t\t\tconst formed = formOfNamed(r)\n\t\t\t\tconst relation =\n",
				replacement:
					"\t\t\t\tconst formed = formOfNamed(r)\n\t\t\t\tif (!namedForms.has(formed.form.digest)) {\n\t\t\t\t\tnamedForms.set(formed.form.digest, r)\n\t\t\t\t}\n\t\t\t\tconst relation =\n",
				why: "A form named by the first relation of it admitted, not the first in level and name order: a copy read before D1 names the copies' canonical relation, which the compile names D1."
			},
			{
				file: "packages/engine/src/analysis/schema.ts",
				original: "\t\t\t\t\tloc: named?.loc ?? at.loc,\n",
				replacement: "\t\t\t\t\tloc: at.loc,\n",
				why: "A named form placed where its first reader reads it: an import of Joined's form read first places Joined's canonical relation at Linked, which the compile places at Joined."
			}
		]
	})
