/** What the property of computed-binding.test.ts reads: its box, each case's schema, and its judgement. */

import { assert, defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Order } from "effect"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { Logic, Num, Text, Type } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { contained, derived, on, relation, schema, unit } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { keyTermText } from "#compiler/sql/requests.ts"
import type { FieldBase } from "#compiler/types/fields/field.ts"
import { succeeded } from "#test/support/assert.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { type Openable, opened } from "#test/support/open.ts"
import { owning } from "#test/support/policy.ts"

/** The term a step binds U's g to, of T's x: a sum, a conditional, or a bounded text's guarded cast. */
const terms = ["a sum", "a conditional", "a bounded text's guarded cast"] as const
/**
 * Where U is read: by the upkeep of D, stored in the sealed unit of T's and U's package, over the units a transaction
 * founds; or by the probes of the containment over D, live over mutable relations.
 */
const judgements = ["upkeep", "probes"] as const

interface Case {
	readonly term: (typeof terms)[number]
	readonly judged: (typeof judgements)[number]
}

export const caseGen: Gen<Case> = (s) => ({
	term: s.draw(element(terms)),
	judged: s.draw(element(judgements))
})

export type Feature = Case["term"] | "read by D's upkeep" | "read by the rule's probes"

/** Any text. */
const anyText = str.regex("^.*$", "su")

/** A text of at most 40 bytes, the cast's target, and one of at most 60, U's g: the cast's type is not g's. */
const short = str.and(str.bytes(40), anyText)
const wider = str.and(str.bytes(60), anyText)

/**
 * A case's reader of U as its schema's statements: every relation open, mutable inside the unit of its key's first
 * field, T's and U's package and S's pack, two units, where the rule's probes read it; T and U in the sealed unit of
 * their package, S in none, where D's upkeep reads it.
 */
const mutability = (c: Case, relations: ReadonlyArray<Openable<FieldBase>>) =>
	c.judged === "probes" ? opened(relations) : [unit.sealed("Package", { package: int4 }, "keyed")]

/**
 * Each term's schema: T(package, id, x) and U(package, id, g, w), keyed by package first, and S(pack, w); D, the w
 * of each U row of a T row's package whose g is the term of the T row's x; and D contained in S.
 */
const schemaOf = (c: Case) => {
	switch (c.term) {
		case "a sum": {
			const T = relation("T", { package: int4, id: int4, x: int4 }, ["package", "id"])
			const U = relation("U", { package: int4, id: int4, g: int4, w: int4 }, ["package", "id"])
			const S = relation("S", { pack: int4, w: int4 }, ["pack", "w"])
			const Base = schema("computed_binding", [T, U, S], mutability(c, [T, U, S]))
			const D = derived(
				"D",
				query(Base).rule((r) => {
					const { package: unit, x } = v(T, "t")
					const { w } = v(U, "u")
					return r
						.match(T, { package: unit, x })
						.match(U, { package: unit, g: Num.add(x, 1), w })
						.find({ package: unit, w })
				})
			)
			return schema.extend(
				[Base],
				"computed_binding_1",
				[D],
				[contained(on(D, "package", "w"), on(S, "pack", "w"))]
			)
		}
		case "a conditional": {
			const T = relation("T", { package: int4, id: int4, x: int4 }, ["package", "id"])
			const U = relation("U", { package: int4, id: int4, g: int4, w: int4 }, ["package", "id"])
			const S = relation("S", { pack: int4, w: int4 }, ["pack", "w"])
			const Base = schema("computed_binding", [T, U, S], mutability(c, [T, U, S]))
			const D = derived(
				"D",
				query(Base).rule((r) => {
					const { package: unit, x } = v(T, "t")
					const { w } = v(U, "u")
					return r
						.match(T, { package: unit, x })
						.match(U, { package: unit, g: Logic.cond(Logic.le(x, 10), x, 0), w })
						.find({ package: unit, w })
				})
			)
			return schema.extend(
				[Base],
				"computed_binding_1",
				[D],
				[contained(on(D, "package", "w"), on(S, "pack", "w"))]
			)
		}
		case "a bounded text's guarded cast": {
			const T = relation("T", { package: int4, id: int4, x: anyText }, ["package", "id"])
			const U = relation("U", { package: int4, id: int4, g: wider, w: int4 }, ["package", "id"])
			const S = relation("S", { pack: int4, w: int4 }, ["pack", "w"])
			const Base = schema("computed_binding", [T, U, S], mutability(c, [T, U, S]))
			const D = derived(
				"D",
				query(Base).rule((r) => {
					const { package: unit, x } = v(T, "t")
					const { w } = v(U, "u")
					return r
						.match(T, { package: unit, x })
						.match(U, {
							package: unit,
							g: Logic.when(
								Num.within(Text.octetLength(x), 0, 40),
								() => Type.cast(x, short),
								Type.literal(short, "")
							),
							w
						})
						.find({ package: unit, w })
				})
			)
			return schema.extend(
				[Base],
				"computed_binding_1",
				[D],
				[contained(on(D, "package", "w"), on(S, "pack", "w"))]
			)
		}
	}
}

/**
 * The columns a case's reader binds U by: the probes' step, package and g, g the term of the channel it passes T's x in
 * by; D's upkeep's step the same, its removal reading U at a stored row's w too, so one index of package, g and w
 * serves both.
 */
const boundOf = (c: Case): ReadonlyArray<string> =>
	c.judged === "upkeep" ? ["g", "package", "w"] : ["g", "package"]

/**
 * One case: the installation plans an index of U whose keys are exactly the columns its reader binds (`boundOf`), g
 * among them; the upkeep's led by its unit's key, package.
 */
export const judged = (c: Case, note: (f: Feature) => void): void => {
	const owned = owning(schemaOf(c))
	const installation = succeeded(fixtureInstallation(owned, installOptions(owned, "pinned")))
	assert.equal(
		Arr.some(installation.laws.theory.upkeeps, (u) => String(u.relation) === "D"),
		c.judged === "upkeep",
		`D is ${c.judged === "upkeep" ? "stored in the sealed unit and kept by its upkeep" : "live, read by the rule's probes"}`
	)
	const serving = Arr.filter(
		installation.indexes,
		(index) =>
			index.relation === "U" &&
			index.method === "btree" &&
			Arr.join(
				Arr.sort(
					Arr.map(index.keys, (k) => keyTermText(k.column)),
					Order.String
				),
				","
			) === Arr.join(boundOf(c), ",")
	)
	const [first] = serving
	if (first === undefined) {
		return assert.fail(
			`U is read by (${Arr.join(boundOf(c), ", ")}), g bound to ${c.term} of T's x, so an index of exactly those columns serves it`
		)
	}
	if (c.judged === "upkeep") {
		assert.equal(
			keyTermText(defined(first.keys[0], "an index's first key").column),
			"package",
			"the upkeep's index leads with its unit's key"
		)
	}
	note(c.term)
	note(c.judged === "upkeep" ? "read by D's upkeep" : "read by the rule's probes")
}
