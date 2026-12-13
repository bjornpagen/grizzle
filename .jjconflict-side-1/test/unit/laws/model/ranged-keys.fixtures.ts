/**
 * A box of range keys the properties over a relation's unique objects read: a relation R keyed by id with one or two
 * keys, and its facts, every two of which an oracle reads each unique object over.
 */

import { defined } from "@bjornpagen/testing/assert"
import { boolean, type Gen, subset } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import type { LawField } from "#compiler/ir/law.ts"
import type { PrimaryKeyObject, UniqueGuard, UniqueObject } from "#compiler/laws/model/uniques.ts"
import { int8, range } from "#compiler/public/fields.ts"
import { logicValue } from "#compiler/query/build/logic.ts"
import { int4 } from "#compiler/scalar/pg.ts"
import { relationBuilder as relation } from "#compiler/schema/relation.ts"
import { schemaBuilder as schema } from "#compiler/schema/schema.ts"
import {
	containedBuilder,
	keyBuilder,
	onBuilder,
	selectBuilder
} from "#compiler/schema/statements.ts"
import type { RowTerm } from "#compiler/schema/terms.ts"
import type { Statement } from "#compiler/types/schema/statements.ts"
import { Id } from "#test/support/ids.ts"

/**
 * A key of R: the scalars it compares, among id, a and b in field order, beside its range `during` when it is a range
 * key, over every fact or over the facts of kind 1; and for a scalar key whether a relation's `t`, or (t, u), is
 * contained in it, which places its UNIQUE where another key implies it (laws/model/plan.ts impliedKeysOf,
 * #targetUnique), the only way an object of one key's implies another's.
 */
interface RangedKey {
	readonly scalars: ReadonlyArray<"id" | "a" | "b">
	readonly range: boolean
	readonly selected: boolean
	readonly referenced: boolean
}

/**
 * A key of R: a scalar key over a, b or both, referenced or not, or a range key over `during` beside any of id, a and
 * b, each over every fact or over the facts of kind 1, but a range key over the facts of kind 1 comparing its range
 * alone, which the law model refuses (laws/model/uniques.ts rangeObject).
 */
const rangedKeyGen: Gen<RangedKey> = (source) => {
	const range = source.draw(boolean)
	const selected = source.draw(boolean)
	return range
		? {
				scalars: source.draw(subset(["id", "a", "b"] as const, { min: selected ? 1 : 0, max: 3 })),
				range,
				selected,
				referenced: false
			}
		: {
				scalars: source.draw(subset(["a", "b"] as const, { min: 1, max: 2 })),
				range,
				selected,
				referenced: source.draw(boolean)
			}
}

/** Whether two keys of R are one statement, referenced or not: one key, which the schema refuses to state twice. */
const sameRangedKey = (x: RangedKey, y: RangedKey): boolean =>
	x.range === y.range &&
	x.selected === y.selected &&
	Arr.join(x.scalars, ",") === Arr.join(y.scalars, ",")

/** One key of R (rangedKeyGen), or two, in either order. */
export const rangedCaseGen: Gen<ReadonlyArray<RangedKey>> = (source) => {
	const first = source.draw(rangedKeyGen)
	return source.draw(boolean)
		? Arr.dedupeWith([first, source.draw(rangedKeyGen)], sameRangedKey)
		: [first]
}

/** A key's text: its scalars, its range, its selection, and whether it is referenced. */
export const rangedKeyText = (k: RangedKey): string =>
	`${k.range ? "range" : "key"} (${Arr.join(k.range ? [...k.scalars, "during"] : k.scalars, ", ")})${k.selected ? " over kind 1" : ""}${k.referenced ? " referenced" : ""}`

type RRow = { readonly kind: RowTerm }

/** The schema whose relation R, keyed by id, states `keys`, each referenced one by a relation S of its own whose `t`,
 * or (t, u), is contained in it. */
export const rangedSchemaOf = (keys: ReadonlyArray<RangedKey>) => {
	const R = relation("R", { id: Id, a: Id, b: Id, kind: int4, during: range(int8) }, ["id"], [])
	const kindOne = selectBuilder(R, (r: RRow) => logicValue.eq(r.kind, 1), [])
	const sources = Arr.map(keys, (k, i) =>
		k.referenced ? [relation(`S${i}`, { id: Id, t: Id, u: Id }, ["id"], [])] : []
	)
	const statements: ReadonlyArray<Statement> = Arr.flatMap(keys, (k, i) => [
		keyBuilder(
			onBuilder(k.selected ? kindOne : R, k.range ? [...k.scalars, "during"] : k.scalars),
			[]
		),
		...Arr.map(defined(sources[i], "a key's sources"), (from) =>
			containedBuilder(
				onBuilder(from, k.scalars.length === 1 ? ["t"] : ["t", "u"]),
				onBuilder(k.selected ? kindOne : R, k.scalars),
				[]
			)
		)
	])
	return schema("RangedKeys", [R, ...Arr.flatten(sources)], statements, [])
}

/**
 * A fact of R the oracle reads: the scalars a unique object may compare, kind among them where a reference into the
 * facts of kind 1 lands on a superkey that fixes it (laws/model/plan.ts fixedTargetOf), its kind, and its range
 * `during`, a half-open [lower, upper).
 */
interface RangedFact {
	readonly scalars: Readonly<Record<string, number>>
	readonly kind: number
	readonly during: readonly [number, number]
}

/**
 * Every fact of R whose id, a and b are each 1 or 2, kind 0 or 1, and `during` [1, 3), [2, 4) or [3, 5), which
 * overlap but the first and the last: two facts equal at any set of R's scalars and unequal at the rest, of any two
 * kinds, whose ranges overlap or do not.
 */
const rangedFacts: ReadonlyArray<RangedFact> = Arr.flatMap([1, 2], (id) =>
	Arr.flatMap([1, 2], (a) =>
		Arr.flatMap([1, 2], (b) =>
			Arr.flatMap([0, 1], (kind) =>
				Arr.map(
					[
						[1, 3],
						[2, 4],
						[3, 5]
					] as const,
					(during) => ({ scalars: { id, a, b, kind }, kind, during })
				)
			)
		)
	)
)

/** Every two facts of R (rangedFacts). */
const factPairs: ReadonlyArray<readonly [RangedFact, RangedFact]> = Arr.flatMap(
	rangedFacts,
	(x, i) => Arr.map(Arr.drop(rangedFacts, i + 1), (y) => [x, y] as const)
)

/** A fact's value at a field a unique object of R compares: its id, a, b or kind. */
const scalarOf = (x: RangedFact, f: LawField): number =>
	defined(x.scalars[f.name], `R's scalar ${f.name}, a field its unique objects compare`)

/** The guards a unique object's two facts must both meet, read off the object: none for a key over every fact. */
const guardsOf = (u: UniqueObject | PrimaryKeyObject): ReadonlyArray<UniqueGuard> =>
	u.kind === "key" ? [] : u.within

/**
 * Whether the unique object `u` holds the facts `x` and `y` apart, read off what it is, not off how the law model
 * decides between objects: both meet its guards, each R's selection of kind 1, they are equal at every field it
 * compares, and where it is a range object their ranges overlap.
 */
const holdsApart = (
	u: UniqueObject | PrimaryKeyObject,
	[x, y]: readonly [RangedFact, RangedFact]
): boolean =>
	(guardsOf(u).length === 0 || (x.kind === 1 && y.kind === 1)) &&
	Arr.every(u.equal, (f) => scalarOf(x, f) === scalarOf(y, f)) &&
	(u.kind !== "range" || (x.during[0] < y.during[1] && y.during[0] < x.during[1]))

/** Whether some object of `holders` holds every two facts apart `u` does. */
export const heldBy = (
	u: UniqueObject | PrimaryKeyObject,
	holders: ReadonlyArray<UniqueObject | PrimaryKeyObject>
): boolean =>
	Arr.every(factPairs, (p) => !holdsApart(u, p) || Arr.some(holders, (w) => holdsApart(w, p)))

/** The guards of a unique object of R, each the selection of kind 1, read: kind. */
export const guardReads = (u: UniqueObject): ReadonlyArray<ReadonlyArray<string>> =>
	Arr.map(guardsOf(u), (g) => Arr.map(g.reads, (f) => f.name))

/** Whether a unique object of R holds apart only facts of kind 1. */
export const selective = (u: UniqueObject | PrimaryKeyObject): boolean => guardsOf(u).length > 0
