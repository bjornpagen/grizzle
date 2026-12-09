/**
 * The programs level-domains.test.ts exhausts: a schema, and a schema.extend over it where the case needs one, whose
 * relations declare fields of domains and of a variant at each place a field holds one: a root relation's field, a
 * base's under an extension that declares none, an extension's, both levels' alike, another domain's base, a range's
 * endpoint and a variant's arm's field. And what each level's content holds of its domains and its variants beside
 * what its ownership holds.
 */

import { defined } from "@bjornpagen/testing/assert"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Order, Record as Rec } from "effect"
import { domain, range, variant, bool, int4, int8 } from "#compiler/public/fields.ts"
import { closed, relation, schema } from "#compiler/public/schema.ts"
import { levelOf } from "#compiler/schema/level.ts"
import type { AnySchema } from "#compiler/types/schema/schema.ts"
import { succeeded } from "#test/support/assert.ts"

/** Where a program's relations declare a field of a domain and of a variant. */
type DomainPlace =
	| "a root relation's field"
	| "a base's relation's field, under an extension"
	| "an extension's relation's field"
	| "both levels' fields alike"
	| "another domain's base"
	| "a range's endpoint"
	| "a variant's arm's field"

const placeGen: Gen<DomainPlace> = element([
	"a root relation's field",
	"a base's relation's field, under an extension",
	"an extension's relation's field",
	"both levels' fields alike",
	"another domain's base",
	"a range's endpoint",
	"a variant's arm's field"
] as const)

export const places = finite(placeGen)

const outerKey = Symbol("Outer")
const scoreKey = Symbol("Score")
const tickKey = Symbol("Tick")
/** A program of the place, built fresh: its schema values, root first. */
const programOf = (place: DomainPlace): Arr.NonEmptyReadonlyArray<AnySchema> => {
	const Score = domain(scoreKey, "Score", int4, undefined, undefined)
	const Tick = domain(tickKey, "Tick", int8, undefined, undefined)
	const Outer = domain(outerKey, "Outer", Score, undefined, undefined)
	const Side = closed.unordered("Side", ["least", "most"])
	/** A variant of an arm's check, qti-pie's QtiValue's shape: a level's content holds it with its check. */
	const Mark = variant(
		"Mark",
		Side,
		{ least: { low: int4, high: int4 }, most: { flag: bool } },
		{ least: (a) => a.le(a.low, a.high) }
	)
	/** A variant whose arm's field is a domain, which a level's content holds beside the variant. */
	const Scored = variant("Scored", Side, { least: { score: Score }, most: {} })
	switch (place) {
		case "a root relation's field":
			return [
				schema(
					"DomainRoot",
					[Side, Mark, relation("Unit", { id: int4, score: Score, mark: Mark }, ["id"])],
					[]
				)
			]
		case "a base's relation's field, under an extension": {
			const Base = schema(
				"DomainBase",
				[Side, Mark, relation("Unit", { id: int4, score: Score, mark: Mark }, ["id"])],
				[]
			)
			return [
				Base,
				schema.extend([Base], "DomainTop", [relation("Extra", { id: int4 }, ["id"])], [])
			]
		}
		case "an extension's relation's field": {
			const Base = schema("DomainBase", [Side, relation("Unit", { id: int4 }, ["id"])], [])
			return [
				Base,
				schema.extend(
					[Base],
					"DomainTop",
					[Mark, relation("Extra", { id: int4, score: Score, mark: Mark }, ["id"])],
					[]
				)
			]
		}
		case "both levels' fields alike": {
			const Base = schema(
				"DomainBase",
				[Side, Mark, relation("Unit", { id: int4, score: Score, mark: Mark }, ["id"])],
				[]
			)
			return [
				Base,
				schema.extend(
					[Base],
					"DomainTop",
					[relation("Extra", { id: int4, score: Score, mark: Mark }, ["id"])],
					[]
				)
			]
		}
		case "another domain's base":
			return [schema("DomainNested", [relation("Unit", { id: int4, outer: Outer }, ["id"])], [])]
		case "a range's endpoint":
			return [
				schema(
					"DomainRange",
					[relation("Unit", { id: int4, during: range(Tick, undefined) }, ["id"])],
					[]
				)
			]
		case "a variant's arm's field":
			return [
				schema(
					"DomainVariant",
					[Side, Scored, relation("Unit", { id: int4, scored: Scored }, ["id"])],
					[]
				)
			]
	}
}

/** Declarations by name, in name order, each with its descriptor. */
const byName = <D>(
	declarations: Iterable<readonly [string, D]>
): ReadonlyArray<readonly [string, D]> =>
	Arr.sort(
		[...declarations],
		Order.mapInput(Order.String, ([name]: readonly [string, unknown]) => name)
	)

/**
 * Each schema value of the place's program, root first: the domains and the variants its content holds from its build
 * (levels.ts SchemaContent domains and variants) and those its ownership holds (own.ts Owned domains and
 * variants), each by name with its descriptor.
 */
export const declarationsOf = (place: DomainPlace) =>
	Arr.map(programOf(place), (value, at) => {
		const level = defined(levelOf(value), `schema ${String(at)}, a built level`)
		if (level.kind !== "schema") {
			throw new Error(`schema ${String(at)} is a schema's level`)
		}
		const owned = succeeded(level.content.owned(), `schema ${String(at)}'s Owned`)
		return {
			held: {
				domains: byName(level.content.domains),
				variants: byName(level.content.variants)
			},
			owned: {
				domains: byName(Arr.map(Rec.values(owned.domains), (c) => [c.name, c.desc] as const)),
				variants: byName(Arr.map(Rec.values(owned.variants), (c) => [c.name, c.desc] as const))
			}
		}
	})
