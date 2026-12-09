/**
 * The spaces of keys.test.ts's explored properties, each aimed at every situation. An aim is a generator built to reach
 * its situation where its reaching is the sketch's to state (a level over a derived relation beneath a negation, a key
 * of two factors, a crosswise key, four factors of two minimal keys each, one fact keyed past its first column);
 * elsewhere, where the analysis's proven keys decide it, the situation's witness (keys-witnesses.fixtures.ts,
 * test/unit/witnesses/write.child.ts's output), a case of the property's own space a deterministic search found reaching it
 * (test/support/witnesses/search.ts).
 */

import {
	type Aimed,
	aimed,
	constant,
	type Gen,
	steeredAtList,
	type Steered
} from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import {
	type CaseSketch,
	unitLocalCondNegationSketchGen,
	unitLocalSketchGen
} from "#test/support/pg/derived/oracle/gen.ts"
import { witnessAim } from "#test/support/witnesses/search.ts"
import {
	joinWitnesses,
	productWitnesses,
	storableWitnesses,
	unitLocalWitnesses
} from "#test/unit/derived/keys-witnesses.fixtures.ts"
import {
	type Above,
	crosswiseSketchGen,
	type JoinRelation,
	type JoinFeature,
	type JoinSketch,
	joinSituations,
	joinSketchGen,
	type KeyFeature,
	keySituations,
	pastFirstColumnCaseGen,
	type ProductFeature,
	type ProductSketch,
	productSituations,
	productSketchGen,
	type StorableCase,
	type StorableFeature,
	storableCaseGen,
	storableSituations,
	twoFactorSketchGen
} from "#test/unit/derived/keys.fixtures.ts"

/** The module the witnesses are read from. */
const witnessesModule = "test/unit/derived/keys-witnesses.fixtures.ts"

/**
 * A unit-local case that reaches `situation` on every draw: a level reading a derived relation whose conditional count
 * is numeric beneath a negation (unitLocalCondNegationSketchGen), or the situation's witness.
 */
const keyAim = (situation: (typeof keySituations)[number]): Gen<CaseSketch> => {
	switch (situation) {
		case "a level over a derived relation":
		case "a negation over a level whose conditional count is numeric":
			return unitLocalCondNegationSketchGen
		case "the whole heading":
		case "at most one fact":
			return witnessAim(unitLocalWitnesses, situation, witnessesModule)
	}
}

/** The unit-local keys property's space: unitLocalSketchGen, each situation aimed (keyAim). */
export const unitLocalSpace: Aimed<CaseSketch, KeyFeature> = aimed(unitLocalSketchGen, {
	"the whole heading": keyAim("the whole heading"),
	"at most one fact": keyAim("at most one fact"),
	"a level over a derived relation": keyAim("a level over a derived relation"),
	"a negation over a level whose conditional count is numeric": keyAim(
		"a negation over a level whose conditional count is numeric"
	)
})

/** A join that reaches `situation` on every draw: a key of two factors (twoFactorSketchGen), or its witness. */
const joinAim = (situation: (typeof joinSituations)[number]): Gen<JoinSketch> => {
	if (typeof situation !== "string") {
		return witnessAim(joinWitnesses, situation, witnessesModule)
	}
	switch (situation) {
		case "a key of two factors, each with an alternative":
			return twoFactorSketchGen
		case "the whole heading":
		case "a key narrower than the heading":
		case "several keys":
		case "a candidate key determines":
		case "a join of several relations":
		case "a head out of its variables' order":
			return witnessAim(joinWitnesses, situation, witnessesModule)
	}
}

/** The join keys property's space: joinSketchGen, each situation aimed (joinAim). */
export const joinSpace: Steered<JoinSketch, JoinFeature> = steeredAtList(
	joinSketchGen,
	Arr.map(joinSituations, (situation) => [situation, joinAim(situation)] as const)
)

/**
 * Four relations of two fields each, keyed by either, every field bound to a variable of its own and every variable in
 * the head in its order, so the view's minimal keys are one field of each relation, four factors of two minimal keys
 * each; `further` rules keying every relation alike, and `above` what reads the view a level above.
 */
const fourFactors = (further: number, above: Above): Gen<ProductSketch> => {
	const either: JoinRelation = { width: 2, keys: [1, 2] }
	const relations = [either, either, either, either] as const
	return constant<ProductSketch>({
		join: {
			matched: Arr.map(relations, (relation, r) => ({
				relation,
				bindings: [
					{ kind: "bound", variable: 2 * r },
					{ kind: "bound", variable: 2 * r + 1 }
				]
			})),
			head: 2 ** 8 - 1,
			order: Arr.range(0, 7)
		},
		rules: Array.from({ length: further }, () => Arr.map(relations, (relation) => relation.keys)),
		above
	})
}

/**
 * A product that reaches `situation` on every draw: the planted crosswise key (crosswiseSketchGen), four factors of two
 * minimal keys each (fourFactors), alone, beside a further rule keying alike, or read whole a level above; or its
 * witness.
 */
const productAim = (situation: (typeof productSituations)[number]): Gen<ProductSketch> => {
	if (typeof situation !== "string") {
		return situation[0] === "four factors of two minimal keys each"
			? fourFactors(0, { kind: "whole" })
			: witnessAim(productWitnesses, situation, witnessesModule)
	}
	switch (situation) {
		case "a key no rule's keys hold alone":
			return crosswiseSketchGen
		case "four factors of two minimal keys each":
			return fourFactors(0, { kind: "none" })
		case "several rules of four factors of two minimal keys each":
			return fourFactors(1, { kind: "none" })
		case "a factor's minimal key of several columns":
		case "a projection dropping a column":
		case "relations joined on a variable":
		case "a level reading the view whole":
		case "a level reading the view beside one of its relations":
		case "several rules":
		case "rules keying a relation apart":
			return witnessAim(productWitnesses, situation, witnessesModule)
	}
}

/** The product keys property's space: productSketchGen, each situation aimed (productAim). */
export const productSpace: Steered<ProductSketch, ProductFeature> = steeredAtList(
	productSketchGen,
	Arr.map(productSituations, (situation) => [situation, productAim(situation)] as const)
)

/**
 * A storable case that reaches `situation` on every draw: one fact keyed past its first column
 * (pastFirstColumnCaseGen), or the situation's witness, read by storableModel.
 */
const storableAim = (situation: (typeof storableSituations)[number]): Gen<StorableCase> => {
	switch (situation) {
		case "one fact keyed past its first column":
			return pastFirstColumnCaseGen
		case "attachment":
		case "headingGroups":
		case "emptyHeading":
		case "wholeHeading":
		case "inheritedKey":
		case "oneFact":
		case "admitted":
		case "fault unboundedText":
		case "fault btreeEntry":
		case "fault columns":
			return witnessAim(storableWitnesses, situation, witnessesModule)
	}
}

/** The storable property's space: storableCaseGen, each situation aimed (storableAim). */
export const storableSpace: Aimed<StorableCase, StorableFeature> = aimed(storableCaseGen, {
	attachment: storableAim("attachment"),
	headingGroups: storableAim("headingGroups"),
	emptyHeading: storableAim("emptyHeading"),
	wholeHeading: storableAim("wholeHeading"),
	inheritedKey: storableAim("inheritedKey"),
	oneFact: storableAim("oneFact"),
	admitted: storableAim("admitted"),
	"fault unboundedText": storableAim("fault unboundedText"),
	"fault btreeEntry": storableAim("fault btreeEntry"),
	"fault columns": storableAim("fault columns"),
	"one fact keyed past its first column": storableAim("one fact keyed past its first column")
})
