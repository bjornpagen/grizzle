/** What the property of claims.test.ts reads: its space of a node's key claims and the columns a reader holds. */

import { defined } from "@bjornpagen/testing/assert"
import { aimed, type Aimed, array, constant, type Gen, int, subset } from "@bjornpagen/testing/gen"
import { Array as Arr, String as Str } from "effect"
import { type FieldName, statedFieldName } from "#compiler/core/field-name.ts"
import type { KeyClasses, KeyFactors } from "#compiler/ir/keys.ts"
import type { KeySet } from "#compiler/ir/rel.ts"

/** The columns a claim states and a reader holds. */
const [a, b, c, d, e] = [
	statedFieldName("a"),
	statedFieldName("b"),
	statedFieldName("c"),
	statedFieldName("d"),
	statedFieldName("e")
] as const

const pool = [a, b, c, d, e] as const

/** A non-empty run of drawn values, as the generator's size of at least one gives it. */
const nonEmpty = <A>(values: ReadonlyArray<A>): Arr.NonEmptyReadonlyArray<A> => {
	const [first, ...rest] = values
	return [defined(first, "a drawn run of at least one"), ...rest]
}

/** One of the claim's classes: some of the pool's columns, the first the one the class is stated by. */
const aClass: Gen<Arr.NonEmptyReadonlyArray<FieldName>> = (source) =>
	nonEmpty(source.draw(subset(pool, { min: 1, max: 3 })))

/** One minimal key of a choice: its classes. */
const aKey: Gen<KeyClasses> = array(aClass, { min: 1, max: 2 })

/** A claim's choices, each its minimal keys, the first the one it is stated by (ir/keys.ts KeyFactors). */
const choices: Gen<KeyFactors> = array(
	(source) => nonEmpty(source.draw(array(aKey, { min: 1, max: 3 }))),
	{ min: 0, max: 3 }
)

/** A node's claim's choices, and the columns of its heading a reader holds (a narrowing's, an order's). */
interface ClaimCase {
	readonly choices: KeyFactors
	readonly held: ReadonlyArray<string>
}

/** What the claims property must reach. */
export type ClaimFeature =
	| "a key kept only through another minimal key of its choice"
	| "a key kept only through another column of its class"
	| "a claim held by none of its keys"
	| "a claim kept whole"

/** A case: drawn choices, some of the pool held. */
const cases: Gen<ClaimCase> = (source) => ({
	choices: source.draw(choices),
	held: source.draw(subset(pool, { min: 0, max: pool.length }))
})

/** A case whose drawn claim gains one choice before its drawn ones, under the held columns `held` and its own. */
const leading =
	(choice: Arr.NonEmptyReadonlyArray<KeyClasses>, held: ReadonlyArray<string>): Gen<ClaimCase> =>
	(source) => {
		const drawn = source.draw(cases)
		return { choices: [choice, ...drawn.choices], held: Arr.dedupe([...held, ...drawn.held]) }
	}

/**
 * The claims property's space: drawn cases, and a steered case aimed at each situation: a choice whose stated key's
 * column is dropped while another minimal key's is held; a class whose stated column is dropped while another is held;
 * a claim of one key none of whose columns are held; and one whose every column is held.
 */
export const claimSpace: Aimed<ClaimCase, ClaimFeature> = aimed(cases, {
	"a key kept only through another minimal key of its choice": leading([[[a]], [[b]]], [b]),
	"a key kept only through another column of its class": leading([[[c, d]]], [d]),
	"a claim held by none of its keys": constant({ choices: [[[[e]]]], held: [] }),
	"a claim kept whole": (source) => ({
		choices: [[[[a, b]], [[c]]]],
		held: source.draw(int(0, 1)) === 0 ? pool : [a, b, c]
	})
})

/** A key's columns as one value: in name order, each once. */
export const keyText = (key: KeySet): string => Arr.join(Arr.sort(Arr.dedupe(key), Str.Order), ",")

/**
 * Every key the choices state (a specification): of each choice one minimal key, of each of its classes one column,
 * together.
 */
export const statedKeys = (of: KeyFactors): ReadonlyArray<KeySet> =>
	Arr.reduce(of, [[]], (chosen: ReadonlyArray<KeySet>, alternatives) =>
		Arr.flatMap(chosen, (key) =>
			Arr.flatMap(alternatives, (classes) =>
				Arr.map(
					Arr.reduce(classes, [[]], (picked: ReadonlyArray<KeySet>, members) =>
						Arr.flatMap(picked, (p) => Arr.map(members, (m) => [...p, m]))
					),
					(columns) => [...key, ...columns]
				)
			)
		)
	)
