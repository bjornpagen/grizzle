/**
 * The Allen table: every mask's entry, its cover by key arms or its formula over the eleven range-operator atoms
 * (allen/table.generated.ts), and the verification universes it is checked against (test/support/oracle/allen.ts):
 *
 * - Committed: the committed table is the offline minimization's (scripts/gen/allen/generate.ts), regenerated, entry
 *   for entry. Oracle: the specification, the generator.
 * - Entries: every mask's entry denotes it exactly, in canonical form (each disjunct's codes ascending, the disjuncts
 *   ascending and distinct), no disjunct droppable; each key arm one B-tree of either range's keys seeks, each range
 *   disjunct naming each atom once with an unnegated indexable atom. Oracle: the specification, the entry's meaning over
 *   the literals' relation sets.
 * - Exact cost: every nonempty mask's entry is a key cover exactly where one exists, of the fewest arms and then
 *   literals, and else a range formula of the minimal atom count, against an exhaustive search over every arm's shape
 *   and every assignment of the atoms to a disjunct. Oracle: a second implementation.
 * - Converse: the swapped pair is the converse relation. Oracle: the specification.
 * - Atom sets: each atom's relation set is PostgreSQL's operator, its truth on every pair evaluated by the operators
 *   transcribed from rangetypes.c. Oracle: a second implementation.
 * - Key literal sets: each key literal's relation set is PostgreSQL's comparison, its truth on every pair evaluated by
 *   lower(), upper() and range_cmp transcribed from rangetypes.c. Oracle: a second implementation.
 * - Entries over the universe: every mask's entry holds of exactly the pairs whose relation it holds. Oracle: the
 *   specification, the pair's relation.
 *
 * Every box is exhausted: every mask, every ordered pair. Features, required in each space, name the
 * situations each check could silently stop reaching.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { allenAtoms, literalNegated } from "#compiler/allen/atoms.ts"
import { keyCodes, keyLiteral, keyLiteralMask } from "#compiler/allen/endpoints.ts"
import { allenEntry } from "#compiler/allen/lower.ts"
import { AllenMask, allenMaskOf, converseMask, fullAllenMask } from "#compiler/allen/mask.ts"
import { allenTable } from "#compiler/allen/table.generated.ts"
import { type AllenRelation, allenRelations } from "#compiler/core/allen.ts"
import {
	disjunctHolds,
	entryHolds,
	everyDisjunctIndexable,
	formulaAtomCount,
	keyLiteralText,
	type RangeType,
	rangeTypes,
	relationsHolding,
	rangeText,
	verifyEntries
} from "#test/support/oracle/allen.ts"
import {
	armCost,
	at,
	type AtomFeature,
	codeOrder,
	comparesRanges,
	type CostFeature,
	covered,
	type EntryFeature,
	exactCover,
	exactFormula,
	generated,
	type KeyFeature,
	pairs,
	seekable,
	typedPairs
} from "#test/unit/allen/table.fixtures.ts"

/** The committed Allen table is the offline minimization's table, entry for entry, when regenerated. */
export const theCommittedAllenTableIsTheOfflineMinimizationsTableEntryForEntryWhenRegenerated =
	property.exhaust(finite(int(0, fullAllenMask)), {
		needs: {},
		situations: ["the empty mask", "a mask", "the full mask"] satisfies ReadonlyArray<
			Reached<"the empty mask" | "a mask" | "the full mask">
		>,
		check: (_, c: Case<"the empty mask" | "a mask" | "the full mask">) => (mask) =>
			Effect.sync(() => {
				c.note(mask === 0 ? "the empty mask" : mask === fullAllenMask ? "the full mask" : "a mask")
				assert.deepEqual(at(allenTable, mask), at(generated, mask))
			}),
		oracle: {
			kind: "specification",
			name: "the offline minimization the table is written from (scripts/gen/allen/generate.ts), regenerated"
		},
		box: "every mask over the thirteen basic relations, the empty and the full one included",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/allen/atoms.ts",
				original:
					"export const atomIndexable = (atom: AllenAtom): boolean =>\n\trangeOpsServes(atom.op, operandOfA[atom.first])\n",
				replacement: "export const atomIndexable = (atom: AllenAtom): boolean => true\n",
				why: 'Operator mutant (boolean-return) at packages/engine/src/allen/atoms.ts:69 in atomIndexable: `rangeOpsServes(atom.op, operandOfA[atom.first])` becomes `true`; the property fails (lane CATCH, grizzle 0baff5d6, its original `atom.first === "A"` since read from the operands range_ops serves, core/opclass.ts rangeOpsServes, lane G-SERVE).'
			}
		]
	})

/** The generated Allen table gives every mask an entry that denotes it exactly, in canonical form, each key arm seekable from either range and each range disjunct with an indexable atom. */
export const theGeneratedAllenTableGivesEveryMaskAnEntryThatDenotesItExactlyInCanonicalFormEachKeyArmSeekableFromEitherRangeAndEachRangeDisjunctWithAnIndexableAtom =
	property.exhaust(finite(int(0, fullAllenMask)), {
		needs: {},
		situations: [
			"the empty mask",
			"a key cover of one arm",
			"a key cover of several arms",
			"a comparison of the ranges",
			"a range formula of one disjunct",
			"a range formula of several disjuncts",
			"a negated literal",
			"the full mask"
		] satisfies ReadonlyArray<Reached<EntryFeature>>,
		check: (_, c: Case<EntryFeature>) => (mask) =>
			Effect.sync(() => {
				const entry = allenEntry(AllenMask(mask))
				assert.equal(entryHolds(entry), AllenMask(mask), "the entry denotes its mask")
				if (mask === 0) {
					c.note("the empty mask")
				}
				if (mask === fullAllenMask) {
					c.note("the full mask")
				}
				const disjuncts: ReadonlyArray<ReadonlyArray<number>> =
					"seeks" in entry ? entry.seeks : entry
				if ("seeks" in entry) {
					if (entry.seeks.length === 1) {
						c.note("a key cover of one arm")
					}
					if (entry.seeks.length > 1) {
						c.note("a key cover of several arms")
					}
					if (Arr.some(entry.seeks, comparesRanges)) {
						c.note("a comparison of the ranges")
					}
					for (const arm of entry.seeks) {
						assert.ok(seekable(arm, "x"), "a B-tree of A's keys seeks every arm")
						assert.ok(seekable(arm, "y"), "a B-tree of B's keys seeks every arm")
					}
				} else {
					if (entry.length === 1) {
						c.note("a range formula of one disjunct")
					}
					if (entry.length > 1) {
						c.note("a range formula of several disjuncts")
					}
					if (Arr.some(entry, (conjunction) => Arr.some(conjunction, literalNegated))) {
						c.note("a negated literal")
					}
					assert.ok(everyDisjunctIndexable(entry), "every disjunct has an unnegated indexable atom")
					for (const conjunction of entry) {
						const atoms = Arr.map(conjunction, (literal) => literal >> 1)
						assert.equal(new Set(atoms).size, atoms.length, "a disjunct names each atom once")
					}
				}
				for (const disjunct of disjuncts) {
					assert.ok(
						Arr.every(disjunct, (code, i) => i === 0 || at(disjunct, i - 1) < code),
						"a disjunct's codes ascend"
					)
				}
				assert.ok(
					Arr.every(
						disjuncts,
						(disjunct, i) => i === 0 || codeOrder(at(disjuncts, i - 1), disjunct) < 0
					),
					"the disjuncts ascend, each distinct"
				)
				const parts = disjunctHolds(entry)
				for (const [i, part] of parts.entries()) {
					const others = Arr.reduce(Arr.remove(parts, i), 0, (union, other) => union | other)
					assert.notEqual(part & ~others, 0, "no disjunct can be dropped")
				}
			}),
		oracle: {
			kind: "specification",
			name: "the entry's meaning over the literals' relation sets, and the table's canonical form"
		},
		box: "every mask over the thirteen basic relations",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/allen/table.generated.ts",
				original: "\t{ seeks: [[10]] },",
				replacement: "\t{ seeks: [[10, 11]] },",
				why: "Mask 1's arm ranges both of B's endpoints, which no one B-tree of B's keys seeks; the entries and the exact cost properties fail."
			}
		]
	})

/** The generated Allen table gives every nonempty mask a key cover exactly where one exists, of the exact minimal cost, and else a range formula of the exact minimal atom count. */
export const theGeneratedAllenTableGivesEveryNonemptyMaskAKeyCoverExactlyWhereOneExistsOfTheExactMinimalCostAndElseARangeFormulaOfTheExactMinimalAtomCount =
	property.exhaust(finite(int(1, fullAllenMask)), {
		needs: {},
		situations: [
			"a cover of one arm",
			"a cover of several arms",
			"a formula of at most three atoms",
			"a formula of four atoms",
			"a formula of more than four atoms"
		] satisfies ReadonlyArray<Reached<CostFeature>>,
		check: (_, c: Case<CostFeature>) => (mask) =>
			Effect.sync(() => {
				const entry = allenEntry(AllenMask(mask))
				assert.equal("seeks" in entry, covered(mask), "a key cover exactly where one exists")
				if ("seeks" in entry) {
					c.note(entry.seeks.length === 1 ? "a cover of one arm" : "a cover of several arms")
					assert.equal(
						Arr.reduce(entry.seeks, 0, (cost, arm) => cost + armCost(arm)),
						at(exactCover, mask),
						"the fewest arms, then literals"
					)
				} else {
					const cost = at(exactFormula, mask)
					c.note(
						cost <= 3
							? "a formula of at most three atoms"
							: cost === 4
								? "a formula of four atoms"
								: "a formula of more than four atoms"
					)
					assert.equal(formulaAtomCount(entry), cost, "the fewest atoms")
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "an exhaustive search over every key arm's shape and every assignment of the eleven atoms to a disjunct"
		},
		box: "every nonempty mask over the thirteen basic relations",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/allen/table.generated.ts",
				original: "\t{ seeks: [[10]] },",
				replacement: "\t{ seeks: [[10, 11]] },",
				why: "Mask 1's arm carries a literal more than its cover needs; the entries and the exact cost properties fail."
			},
			{
				file: "packages/engine/src/allen/table.generated.ts",
				original: "\t{ seeks: [[10]] },",
				replacement: "\t[[6, 15]],",
				why: "Mask 1 spelled by its range formula though an arm covers it; the exact cost property fails."
			}
		]
	})

/** The verification universe maps the converse relation to the swapped pair. */
export const theVerificationUniverseMapsTheConverseRelationToTheSwappedPair = property.exhaust(
	finite(typedPairs),
	{
		needs: {},
		situations: Arr.flatMap(rangeTypes, (type) =>
			Arr.map(allenRelations, (r): `${RangeType} ${AllenRelation}` => `${type} ${r}`)
		) satisfies ReadonlyArray<Reached<`${RangeType} ${AllenRelation}`>>,
		check:
			(_, c: Case<`${RangeType} ${AllenRelation}`>) =>
			({ type, pair }) =>
				Effect.sync(() => {
					c.note(`${type} ${pair.relation}`)
					assert.deepEqual(
						Arr.map(relationsHolding(pair.b, pair.a), (r) => allenMaskOf([r])),
						[converseMask(allenMaskOf([pair.relation]))]
					)
				}),
		oracle: { kind: "specification", name: "the converse of the pair's relation" },
		box: "every ordered pair of both verification universes",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/allen/mask.ts",
				original: '\tstarts: "startedBy",',
				replacement: '\tstarts: "finishedBy",',
				why: "starts' converse read as finishedBy (allen/mask.ts allenConverseRelation); the converse property fails."
			}
		]
	}
)

/** The exhaustive check against the brute-force classifier transcribes each atom's relation set as PostgreSQL's operator evaluates it. */
export const theExhaustiveCheckAgainstTheBruteForceClassifierTranscribesEachAtomsRelationSetAsPostgreSQLsOperatorEvaluatesIt =
	property.exhaust(finite(typedPairs), {
		needs: {},
		situations: Arr.flatMap(allenAtoms, (atom): Arr.NonEmptyReadonlyArray<AtomFeature> => [
			`${atom.text} held`,
			`${atom.text} failed`
		]) satisfies ReadonlyArray<Reached<AtomFeature>>,
		check:
			(_, c: Case<AtomFeature>) =>
			({ pair }) =>
				Effect.sync(() => {
					for (const [i, atom] of allenAtoms.entries()) {
						const truth = (pair.atoms & (1 << i)) !== 0
						c.note(truth ? `${atom.text} held` : `${atom.text} failed`)
						assert.equal(
							(atom.holds & allenMaskOf([pair.relation])) !== 0,
							truth,
							`atom ${atom.text} on ${rangeText(pair.a)} and ${rangeText(pair.b)}: PostgreSQL says ${truth}`
						)
					}
				}),
		oracle: {
			kind: "second-implementation",
			name: "PostgreSQL's range operators transcribed from rangetypes.c, evaluated on every pair"
		},
		box: "every ordered pair of both verification universes",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/allen/atoms.ts",
				original: '\taFirst("=", operatorHolds["="]),',
				replacement: '\taFirst("=", operatorHolds["@>"]),',
				why: "= given @>'s relations (allen/atoms.ts); the atom sets property fails."
			}
		]
	})

/** The exhaustive check against the brute-force classifier transcribes each key literal's relation set as PostgreSQL's comparison evaluates it. */
export const theExhaustiveCheckAgainstTheBruteForceClassifierTranscribesEachKeyLiteralsRelationSetAsPostgreSQLsComparisonEvaluatesIt =
	property.exhaust(finite(typedPairs), {
		needs: {},
		situations: Arr.flatMap(keyCodes, (code): Arr.NonEmptyReadonlyArray<KeyFeature> => [
			`${keyLiteralText(keyLiteral(code))} held`,
			`${keyLiteralText(keyLiteral(code))} failed`
		]) satisfies ReadonlyArray<Reached<KeyFeature>>,
		check:
			(_, c: Case<KeyFeature>) =>
			({ pair }) =>
				Effect.sync(() => {
					for (const code of keyCodes) {
						const text = keyLiteralText(keyLiteral(code))
						const truth = (pair.keys & (1 << code)) !== 0
						c.note(truth ? `${text} held` : `${text} failed`)
						assert.equal(
							(keyLiteralMask(keyLiteral(code)) & allenMaskOf([pair.relation])) !== 0,
							truth,
							`${text} on ${rangeText(pair.a)} and ${rangeText(pair.b)}: PostgreSQL says ${truth}`
						)
					}
				}),
		oracle: {
			kind: "second-implementation",
			name: "lower(), upper() and range_cmp transcribed from rangetypes.c, evaluated on every pair"
		},
		box: "every ordered pair of both verification universes",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/allen/endpoints.ts",
				original: "\t\treturn comparisons[cmp](2 * lower + upper)",
				replacement: "\t\treturn comparisons[cmp](lower + 2 * upper)",
				why: "range_ops' B-tree order read by the upper endpoints first (allen/endpoints.ts rangeOrderMask); the key literal sets property fails."
			}
		]
	})

/** The exhaustive check against the brute-force classifier gives every mask's entry the pairs whose relation it holds, over every ordered pair of both universes. */
export const theExhaustiveCheckAgainstTheBruteForceClassifierGivesEveryMasksEntryThePairsWhoseRelationItHoldsOverEveryOrderedPairOfBothUniverses =
	property.exhaust(
		finite(
			(source) => [source.draw(element(rangeTypes)), source.draw(int(0, fullAllenMask))] as const
		),
		{
			needs: {},
			situations: Arr.flatMap(rangeTypes, (type) => [
				`${type} the empty mask` as const,
				`${type} the full mask` as const,
				`${type} a mask` as const
			]) satisfies ReadonlyArray<
				Reached<`${RangeType} ${"the empty mask" | "the full mask" | "a mask"}`>
			>,
			check:
				(_, c: Case<`${RangeType} ${"the empty mask" | "the full mask" | "a mask"}`>) =>
				([type, mask]) =>
					Effect.sync(() => {
						c.note(
							`${type} ${mask === 0 ? "the empty mask" : mask === fullAllenMask ? "the full mask" : "a mask"}`
						)
						const result = verifyEntries((m) => allenEntry(AllenMask(m)), [mask], pairs(type))
						assert.deepEqual(result.mismatches, [])
					}),
			oracle: { kind: "specification", name: "the relation of each pair of the universe" },
			box: "every mask of each range type, over every ordered pair of its universe",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/allen/table.generated.ts",
					original: "\t{ seeks: [[10]] },",
					replacement: "\t{ seeks: [[12]] },",
					why: "Mask 1 read as mask 3 in the table; the entries over the universe property fails."
				}
			]
		}
	)
