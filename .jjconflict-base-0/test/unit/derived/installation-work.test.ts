/**
 * The work of installing stored derived relations is linear in the installation, never a product of two of its sizes:
 * each derived key's proof resolves its premises against the law model's constraints and the derived relations' keys
 * indexed once an installation (physical/derived/objects.ts proofLaws), and every evidence catalog reads the closed relations' evidence the law
 * model indexed once (laws/model/model.ts LawModel `catalog`, analysis/physical/evidence.ts theoryIndex).
 *
 * Budget, counted work (kernel/calls.ts callCounts), never time. The box: a level over a base of r keyed relations (Org
 * and r - 1 others none reads) holding s stored derived relations, each a selection of Org's rows keyed by Org's id
 * (installation-work.fixtures.ts schemaOf), r and s each 1, 2, 4 or 8. Oracle: a specification over the counts of the
 * installation's calls.
 *
 * - The proofs' index is built once an installation, however many relations and stored relations it holds
 *   (proofLaws), and the stored key premises it spells (logical/props.ts storedKeyPremise) have no r × s term:
 *   f(r, s) - f(r, 1) - f(1, s) + f(1, 1) is 0. Where each proof's premise scanned every key law of the theory again,
 *   metis's suite installation (1,878 tables, 520 stored derived relations) spent 14 s of its 51 s of stored relations
 *   there.
 * - The closed relations' evidence is built as often for s stored relations as for one: the law model's once. Where
 *   every evidence catalog built it again over every relation of the theory, one catalog for each stored relation's
 *   definition and one for each compiled statement, metis's suite generate spent 10 s there.
 */
import { assert } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { callCounts } from "#test/support/kernel/calls.ts"
import { installed, workSites } from "#test/unit/derived/installation-work.fixtures.ts"

/** The work counts of the box's installation of `relations` keyed relations and `stored` stored relations. */
const workOf = (relations: number, stored: number) =>
	Effect.map(callCounts(installed(relations, stored), workSites), ([, counted]) => counted)

/**
 * A stored relation's key proof costs its premises: the stored key premises an installation spells have no term in the
 * product of its keyed relations and its stored relations.
 *
 * Budget: every pair of 2, 4 and 8, each counted against the installations of one keyed relation and one stored relation.
 */
export const aStoredRelationsKeyProofCostsItsPremisesNeverTheTheorysKeyLawsAgain = property.exhaust(
	finite((source) => [source.draw(element([2, 4, 8])), source.draw(element([2, 4, 8]))] as const),
	{
		needs: { calls: callCounting },
		situations: [],
		check: () => (pair) =>
			Effect.gen(function* () {
				const [r, s] = pair
				const both = yield* workOf(r, s)
				const relationsAlone = yield* workOf(r, 1)
				const storedAlone = yield* workOf(1, s)
				const neither = yield* workOf(1, 1)
				assert.deepEqual(
					[both.proofLaws, relationsAlone.proofLaws, storedAlone.proofLaws],
					[neither.proofLaws, neither.proofLaws, neither.proofLaws],
					`${String(r)} keyed relations and ${String(s)} stored relations index the proofs once, as one of each does`
				)
				assert.equal(
					both.storedKeyPremise -
						relationsAlone.storedKeyPremise -
						storedAlone.storedKeyPremise +
						neither.storedKeyPremise,
					0,
					`${String(r)} keyed relations and ${String(s)} stored relations spell no premise per pair of them`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the counted calls of the installation's stored key premises"
		},
		box: "a base of 2, 4 or 8 keyed relations under a level of 2, 4 or 8 stored selections of Org, each counted against one",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/derived/objects.ts",
				original: "\t\t\tconst proofs = proofLaws(b.model, b.checked)\n",
				replacement:
					"\t\t\tconst proofs = { get constraints() { return proofLaws(b.model, b.checked).constraints }, get indexes() { return proofLaws(b.model, b.checked).indexes }, get named() { return proofLaws(b.model, b.checked).named } }\n",
				why: "Each premise resolves against the proofs' index built again: every stored relation's proof indexes every constraint of the law model again, metis's suite installation 14 s of its stored relations."
			}
		]
	}
)

/**
 * Every evidence catalog reads the closed relations' evidence the law model built: an installation builds it as often
 * for any number of stored relations, each lowered against a catalog of its own, as for one.
 *
 * Budget: 2, 4 and 8 stored relations, each counted against one.
 */
export const everyEvidenceCatalogReadsTheClosedEvidenceTheLawModelBuiltOnce = property.exhaust(
	finite((source) => source.draw(element([2, 4, 8]))),
	{
		needs: { calls: callCounting },
		situations: [],
		check: () => (stored) =>
			Effect.gen(function* () {
				const many = yield* workOf(1, stored)
				const one = yield* workOf(1, 1)
				assert.equal(
					many.closedEvidence,
					one.closedEvidence,
					`${String(stored)} stored relations build the closed evidence as often as one`
				)
			}),
		oracle: { kind: "specification", name: "the counted calls of the closed relations' evidence" },
		box: "a level of 2, 4 or 8 stored selections of Org over one keyed relation, each counted against one",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/physical/evidence.ts",
				original: "\t\tclosed: (relation) => theory.closed.get(relation)\n",
				replacement:
					"\t\tclosed: ((rebuilt) => (relation: string) => rebuilt.get(relation) ?? theory.closed.get(relation))(closedEvidence({}))\n",
				why: "Every evidence catalog builds the closed relations' evidence again over every relation of the theory: metis's suite generate 10 s."
			}
		]
	}
)
