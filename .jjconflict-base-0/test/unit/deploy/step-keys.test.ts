/**
 * A data step's read through a key lands among the indexes that stand where the step runs (deploy/render/advise.ts
 * StepReading `at`) on the one the coverage rule puts first with the columns it reads (physical/indexes/coverage.ts
 * hostOrder): a key holding every column it reads before one that does not, so its scan is index-only, and never a key
 * that stands only once a later statement of the migration adds it, a key a conversion took away added again in
 * structure.constraints, after Structure's data steps (deploy/diff/diff.ts ownConstraint), where a read that landed on
 * it would name an index the database does not hold yet, an internal compiler error (advise.ts advisedFiles), and a
 * read that fell back to its whole table would read it again for each row its partner reads.
 *
 * The first box is exhausted: a migration adds a check over D, whose rule reads S(doc, at, ref, a, b) at the value of
 * ref a row of X names, S keyed by (doc, at), (ref, a) and (ref, b); its rule reads S's a or S's b beside ref; and S's
 * key over (ref, b) is the first version's, standing before the migration, or one the migration adds, which its Indexes
 * file builds before Validate's steps run. The check's violation reads S at a value of ref, which both keys over ref
 * serve.
 *
 * The second box is exhausted: a migration converts S's a from an int4 to an int8, S closed and keyed by (ref, a) and
 * by (ref, b), and a check over D, whose rule reads S at X's p for a, or for a and b, so the check's violation is
 * checked again in Structure (structure.recheck), after the conversion took S's key over (ref, a) away and before
 * structure.constraints adds it again.
 *
 * The third box is one migration: it moves R(a, b)'s primary key from a to b under its own name, which the draft builds
 * under a temporary and swaps in at Publish (diff/plan.ts Swap), and contains Q's b in R's b, whose check, a data step
 * of Validate, reads R at b while the key's name still names its previous index, over a.
 *
 * Oracle: the specification, a read's landing among the standing keys that serve it by the columns it reads
 * (coverage.ts hostOrder): in the first box S's key over the column the rule reads beside ref, which holds every column
 * the read reads; in the second S's key over (ref, b), the one key over ref standing in Structure, whatever the rule
 * reads; in the third none of R's, the key's name holding the previous definition where the check runs, so it reads R
 * whole. Read off the draft's advice, each key by its columns among the installation's indexes.
 *
 * Features: a step reading a and a step reading b, beside a key over (ref, b) held and one added; a re-check reading a
 * and one reading a and b beside the converted key.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	type Column,
	columnGen,
	convertedKeys,
	type Shape,
	shapeGen,
	stepKeys,
	swappedKeyReads
} from "#test/unit/deploy/step-keys.fixtures.ts"

type Feature = `reads ${Shape["reads"]}, (ref, b) ${Shape["other"]}`

/** The keys a step's advice reads S through, each by its column beside ref, as a message names them. */
const named = (through: ReadonlyArray<Column>): string =>
	Arr.join(
		Arr.map(through, (column) => `(ref, ${column})`),
		", "
	)

/** A data step's read through a key reads the standing key that holds every column it reads. */
export const aDataStepReadsThroughTheKeyThatHoldsTheColumnsItReads = property.exhaust(
	finite(shapeGen),
	{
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
					Arr.isReadonlyArrayNonEmpty(through) &&
						Arr.every(through, (column) => column === shape.reads),
					`a step reading S's ${shape.reads} at a value of ref reads S through its key over (ref, ${shape.reads}), which holds every column it reads, beside a key over (ref, b) ${shape.other}: it reads S through the keys over ${named(through)}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a read's landing among the standing keys that serve it by the columns it reads (coverage.ts hostOrder): S's key over the column the rule reads beside ref"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/render/advise.ts",
				original: "\t\t\t\tresolve: resolverOf(standing, installedAs)\n",
				replacement:
					'\t\t\t\tresolve: { ...resolverOf(standing, installedAs), index: (request) => resolverOf(standing, installedAs).index(request, "planning") }\n',
				why: "A step's read lands by its request alone: the step reading S's b reads S through the key over (ref, a), the request's own landing, with a heap fetch for each row, where the key over (ref, b) holds every column it reads."
			}
		]
	}
)

type ConvertedFeature = "re-check reads a" | "re-check reads a and b"

/** A data step whose request's own landing is a key a conversion took away reads through a key that stands. */
export const aDataStepReadsThroughAKeyThatStandsWhereItsRequestsOwnLandingIsAConvertedKey =
	property.exhaust(finite(columnGen), {
		box: "a migration converting S's a from an int4 to an int8, S closed and keyed by (ref, a) and by (ref, b), and a check over D whose rule reads S at a value of ref for a, or for a and b, checked again in Structure",
		needs: {},
		situations: ["re-check reads a", "re-check reads a and b"] satisfies ReadonlyArray<
			Reached<ConvertedFeature>
		>,
		check: (_, c: Case<ConvertedFeature>) => (reads: Column) =>
			Effect.sync(() => {
				c.note(reads === "a" ? "re-check reads a" : "re-check reads a and b")
				const through = convertedKeys(reads)
				assert.ok(
					Arr.isReadonlyArrayNonEmpty(through) && Arr.every(through, (column) => column === "b"),
					`the re-check of Positive in Structure reads S at a value of ref through S's key over (ref, b), the one key over ref standing there, S's key over (ref, a) taken away by the conversion of a until structure.constraints: it reads S through the keys over ${through.length === 0 ? "none, reading S whole" : named(through)}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a read's landing among the keys that stand where its step runs (advise.ts StepReading `at`): S's key over (ref, b) in Structure, whatever the rule reads"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/render/advise.ts",
				original: "\t\t\tconst standing = admitting(hosts, (i) => readable(i.ref.name))\n",
				replacement: "\t\t\tconst standing = hosts\n",
				why: "A step's read lands among every index of the installation: the re-check lands on S's key over (ref, a), which the conversion took away and structure.constraints adds again after it, naming an index the database does not hold yet, an internal compiler error."
			}
		]
	})

/** A data step reads through no key a swap builds under a temporary, whose name names its previous index until Publish. */
export const aDataStepReadsThroughNoKeyASwapRebuildsUnderItsName = property.exhaust(
	finite(() => "R's primary key moved from a to b" as const),
	{
		box: "a migration moving R(a, b)'s primary key from a to b under its own name and containing Q's b in R's b",
		needs: {},
		situations: [],
		check: () => (shape) =>
			Effect.sync(() => {
				assert.deepEqual(
					swappedKeyReads(),
					[],
					`with ${shape}, Validate's check of Q's b in R's b reads R at b before Publish swaps R's primary key in, while the key's name names its previous index, over a: it reads R whole, through no index of that name`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a read's landing among the indexes that hold the target's definition where its step runs (advise.ts StepReading, a swap's name holding the previous definition until Publish): none of R's, R read whole"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/render/advise.ts",
				original: "\t\t(i) => !swapped.has(nameKey(i.ref.name))\n",
				replacement: "\t\t() => true\n",
				why: "A data step reads through a key the target redefines under its own name: Validate's check of Q's b in R's b reads R at b through R's primary key, whose name names the previous index, over a, until Publish swaps the new one in, so its advice names an index of the old definition for a read at b."
			}
		]
	}
)
