/**
 * A data step's read through a key reads the key its request lands on (deploy/render/advise.ts StepReading `resolve`),
 * whichever other key holds more of the columns the step reads: a key need not stand wherever another does, since one
 * the migration adds by a plain ADD CONSTRAINT stands only once that runs, a key a conversion took away added again
 * in structure.constraints, after Structure's data steps, and a range key in publish.attach, after Validate's
 * (deploy/diff/diff.ts ownConstraint), where a read that landed on one before it stands would name an index the
 * database does not hold yet, an internal compiler error (advise.ts advisedFiles). So the read keeps the request's own
 * landing among keys, even where the other key stands, as a B-tree key's index stands from the CREATE INDEX that builds
 * it: a heap fetch for each row the step reads, which landing among the indexes that stand at the step's place in the
 * plan would spare (STEP-STANDING-INDEXES).
 *
 * The box is exhausted: a migration adds a check over D, whose rule reads S(doc, at, ref, a, b) at the value of ref a
 * row of X names, S keyed by (doc, at), (ref, a) and (ref, b); its rule reads S's a or S's b beside ref; and S's key
 * over (ref, b) is the first version's, standing before the migration, or one the migration adds, which its Indexes
 * file builds before Validate's steps run. The check's violation reads S at a value of ref, which both keys over ref
 * serve.
 *
 * Oracle: the specification, a request's own landing among the keys that serve it (physical/indexes/coverage.ts
 * hostOrder, indexOrder: a key before another by its keys, then its name): S's key over (ref, a), which the index order
 * puts before the one over (ref, b), whatever the step reads; read off the draft's advice, each key of S by its
 * columns among the installation's indexes.
 *
 * Features: a step reading a and a step reading b, beside a key over (ref, b) held and one added.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { type Shape, shapeGen, stepKeys } from "#test/unit/deploy/step-keys.fixtures.ts"

type Feature = `reads ${Shape["reads"]}, (ref, b) ${Shape["other"]}`

/** A data step's read through a key reads the key its request lands on, whichever key holds the columns it reads. */
export const aDataStepReadsThroughTheKeyItsRequestLandsOnWhicheverKeyHoldsTheColumnsItReads =
	property.exhaust(finite(shapeGen), {
		box: "a check's violation reading S(doc, at, ref, a, b) at a value of ref for a or for b, S keyed by (ref, a) and by (ref, b), the latter the first version's or one the migration adds",
		needs: {},
		situations: [
			"reads a, (ref, b) held",
			"reads a, (ref, b) added",
			"reads b, (ref, b) held",
			"reads b, (ref, b) added"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (shape: Shape) =>
			Effect.sync(() => {
				c.note(`reads ${shape.reads}, (ref, b) ${shape.other}`)
				const through = stepKeys(shape)
				assert.ok(
					Arr.isReadonlyArrayNonEmpty(through) && Arr.every(through, (column) => column === "a"),
					`a step reading S's ${shape.reads} at a value of ref reads S through its key over (ref, a), its request's own landing, beside a key over (ref, b) ${shape.other}: it reads S through the keys over ${Arr.join(
						Arr.map(through, (column) => `(ref, ${column})`),
						", "
					)}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a request's own landing among the keys that serve it (coverage.ts hostOrder): S's key over (ref, a), whatever the step reads"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/render/advise.ts",
				original:
					"\t\t\treturn created.has(nameKey(covering.name)) ? covering : landing(request, undefined)\n",
				replacement: "\t\t\treturn covering\n",
				why: "A step's read lands among keys by the columns it reads: the step reading S's b reads S through the key over (ref, b), which holds b, where a key a conversion took away, added again after Structure's data steps, would be read before it stands, an internal compiler error."
			}
		]
	})
