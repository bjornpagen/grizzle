/** What the properties of refinement-casts.test.ts read: its box of text refinements, their model and its schemas. */

import { defined, nonEmpty } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Option } from "effect"
import { once } from "#compiler/core/lazy.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { fieldColumnType } from "#compiler/ir/physical.ts"
import { domain } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile } from "#test/support/compile.ts"
import { Id } from "#test/support/ids.ts"

/** The patterns of the box, each by what its language is: lowercase letters, one or more or any; any characters, alike. */
const lowerPlus = str.regex("^[a-z]+$", "su")
const lowerStar = str.regex("^[a-z]*$", "su")
const anyPlus = str.regex("^.+$", "su")
const anyStar = str.regex("^.*$", "su")

type Pattern = "lowerPlus" | "lowerStar" | "anyPlus" | "anyStar"

/** Which patterns' languages hold each one's: the empty text is no member of a `+`, and every letter is a character. */
const heldBy: { readonly [P in Pattern]: ReadonlySet<Pattern> } = {
	lowerPlus: new Set(["lowerPlus", "lowerStar", "anyPlus", "anyStar"]),
	lowerStar: new Set(["lowerStar", "anyStar"]),
	anyPlus: new Set(["anyPlus", "anyStar"]),
	anyStar: new Set(["anyStar"])
}

/** A text refinement of the box: its pattern, and the most UTF-8 bytes str.bytes bounds it to, none for its own. */
interface Refinement {
	readonly pattern: Pattern
	readonly bytes: number | undefined
}

/**
 * Each text refinement of the box, by the field of T that is of it: every pattern within 8 or 16 bytes, those of
 * lowercase letters or of any characters one or more, of their own language too, and any characters within 8 bytes,
 * within 16 or of no bound, the last the wildcard, which names no domain and is no member.
 */
const refinements = {
	lowerPlus: { pattern: "lowerPlus", bytes: undefined },
	lowerPlus8: { pattern: "lowerPlus", bytes: 8 },
	lowerStar8: { pattern: "lowerStar", bytes: 8 },
	lowerStar16: { pattern: "lowerStar", bytes: 16 },
	anyPlus8: { pattern: "anyPlus", bytes: 8 },
	anyPlus16: { pattern: "anyPlus", bytes: 16 },
	anyPlus: { pattern: "anyPlus", bytes: undefined },
	anyStar8: { pattern: "anyStar", bytes: 8 },
	anyStar16: { pattern: "anyStar", bytes: 16 }
} as const satisfies Readonly<Record<string, Refinement>>

type RefinedName = keyof typeof refinements

/** Each refinement's field type, str.bytes's bound over str.regex's pattern where it has one, as `refinements` states it. */
const fields = {
	lowerPlus,
	lowerPlus8: str.and(str.bytes(8), lowerPlus),
	lowerStar8: str.and(str.bytes(8), lowerStar),
	lowerStar16: str.and(str.bytes(16), lowerStar),
	anyPlus8: str.and(str.bytes(8), anyPlus),
	anyPlus16: str.and(str.bytes(16), anyPlus),
	anyPlus,
	anyStar8: str.and(str.bytes(8), anyStar),
	anyStar16: str.and(str.bytes(16), anyStar)
} as const satisfies { readonly [N in RefinedName]: unknown }

/** A member of the box: a text refinement's domain, or Slug's, a declared domain over lowercase letters. */
type Member = RefinedName | "slug"

const refinedNames = [
	"lowerPlus",
	"lowerPlus8",
	"lowerStar8",
	"lowerStar16",
	"anyPlus8",
	"anyPlus16",
	"anyPlus",
	"anyStar8",
	"anyStar16"
] as const satisfies ReadonlyArray<RefinedName>

const members = [...refinedNames, "slug"] as const satisfies ReadonlyArray<Member>

/** The domain Slug's base: the refinement of lowercase letters of no bound, Slug's one ancestor along its chain. */
const slugBase: RefinedName = "lowerPlus"

const slugKey = Symbol("Slug")
/** Slug: a declared domain over lowercase letters, of no predicate of its own. */
const Slug = domain(slugKey, "Slug", fields[slugBase])

/** Whether a text of `a` bytes at most is one of `b` at most: none is no bound. */
const within = (a: number | undefined, b: number | undefined): boolean =>
	b === undefined || (a !== undefined && a <= b)

/**
 * The model: whether every value of `sub`'s domain is a value of `sup`'s. Slug's are its own and its base's; a text
 * refinement's, every text refinement's whose pattern's language holds its own (`heldBy`) and whose bound holds its
 * bound, each of the box's patterns of members of every byte length to its bound; no declared domain's but its own.
 */
export const holds = (sup: Member, sub: Member): boolean => {
	if (sub === "slug") {
		return sup === "slug" || sup === slugBase
	}
	if (sup === "slug") {
		return false
	}
	return (
		heldBy[refinements[sub].pattern].has(refinements[sup].pattern) &&
		within(refinements[sub].bytes, refinements[sup].bytes)
	)
}

/** An ordered pair of the box's domains, `sup` asked whether it holds `sub`'s values. */
interface Pair {
	readonly sup: Member
	readonly sub: Member
}

export const pairGen: Gen<Pair> = (source) => ({
	sup: source.draw(element(members)),
	sub: source.draw(element(members))
})

/** T: a field of each member of the box. */
const T = relation(
	"T",
	{
		id: Id,
		lowerPlus: fields.lowerPlus,
		lowerPlus8: fields.lowerPlus8,
		lowerStar8: fields.lowerStar8,
		lowerStar16: fields.lowerStar16,
		anyPlus8: fields.anyPlus8,
		anyPlus16: fields.anyPlus16,
		anyPlus: fields.anyPlus,
		anyStar8: fields.anyStar8,
		anyStar16: fields.anyStar16,
		slug: Slug
	},
	["id"]
)

/** The artifacts of the schema of T alone, computed where first read. */
const artifacts = once(() =>
	succeeded(testArtifacts(schema("refinement_casts", [T], []), testCompile), "T's artifacts")
)

/** The installed type of the column of T that is of `member`, its domain's, as a cast to it and the column name it. */
const typeOf = (member: Member): TypeRef => {
	const field = defined(
		Arr.findFirst(
			defined(artifacts().laws.theory.relations["T"], "T").fields,
			(f) => f.name === member
		).pipe(Option.getOrUndefined),
		`T's field ${member}`
	)
	return fieldColumnType(artifacts().names, field.type).type
}

/** Whether the catalog T's artifacts bind over judges every value of `sub`'s domain one of `sup`'s. */
export const catalogHolds = (p: Pair): boolean =>
	artifacts().catalog.domainContains(typeOf(p.sup), typeOf(p.sub))

/**
 * An ordered pair of the box's text refinements of a byte bound, `inner` held by `outer` and not `outer` itself
 * (`holds`), with which arm of the union reads the inner one's relation first: a text of no bound is no key an index
 * holds (physical/indexes/engine.ts refusedUndigested), so a read at it is refused whatever its casts.
 */
interface Arms {
	readonly inner: RefinedName
	readonly outer: RefinedName
	readonly innerFirst: boolean
}

const nested = nonEmpty(
	Arr.flatMap(refinedNames, (inner: RefinedName) =>
		Arr.flatMap(refinedNames, (outer: RefinedName) =>
			outer !== inner &&
			holds(outer, inner) &&
			refinements[inner].bytes !== undefined &&
			refinements[outer].bytes !== undefined
				? [{ inner, outer }]
				: []
		)
	),
	"the pairs of the box's bounded refinements one of which holds the other"
)

export const armsGen: Gen<Arms> = (source) => ({
	...source.draw(element(nested)),
	innerFirst: source.draw(element([true, false]))
})

/**
 * The schema and program of `arms`: A's child of the inner refinement, B's of the outer, W the union of a rule reading
 * each, its child the outer's (check/refinement/index.ts combine), and the program reading W's ids at a child its
 * parameter, of the outer refinement, names.
 */
export const unionOf = (arms: Arms) => {
	const A = relation("A", { id: Id, child: fields[arms.inner] }, ["id"])
	const B = relation("B", { id: Id, child: fields[arms.outer] }, ["id"])
	const Top = schema("refinement_union", [A, B], [])
	const [first, second] = arms.innerFirst ? [A, B] : [B, A]
	const W = query(Top)
		.rule((r) => {
			const { id, child } = v(first, "first")
			return r.match(first, { id, child }).find({ id, child })
		})
		.rule((r) => {
			const { id, child } = v(second, "second")
			return r.match(second, { id, child }).find({ id, child })
		})
	const program = query(Top).rule((r) => {
		const { id } = v(W, "w")
		return r.match(W, { id, child: param("c", fields[arms.outer]) }).find({ id })
	})
	return { Top, program }
}
