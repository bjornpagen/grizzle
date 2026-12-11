/**
 * What laws-alone.test.ts reads: a document's places and notes under the unit of the document, open or sealed at
 * founding, beside Held, each place of a value not below zero, read by the readers of a case: no law, a check, a
 * containment into it or out of it, or a check beside Over, a derived relation over Held read by a check of its own
 * or by no law; and where the installation keeps Held, as the rule restated holds it and as the compile states it.
 */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import type { SchemaArtifacts } from "#compiler/program/schema.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { check, contained, derived, on, relation, schema, unit } from "#compiler/public/schema.ts"
import type { FixtureSchema } from "#test/support/compile.ts"

/** A document's place and its value. */
const Doc = relation("Doc", { doc: int4, at: int4, v: int4 }, ["doc", "at"])
/** A note at a document's place. */
const Note = relation("Note", { doc: int4, at: int4 }, ["doc", "at"])

/**
 * Who reads Held: `none`, no law; `check`, a check of its rows; `into`, a containment of Note's places in its places;
 * `out of`, a containment of its places in Note's; `beside a lawful reader`, a check of its rows and Over, read by a
 * check of its own; `beside a lawless reader`, a check of its rows and Over, read by no law; `through a lawful reader
 * alone`, no law of its own and Over, read by a check of its own; `a count under a check`, Held each document's count
 * of places, kept by its count's form, under a check.
 */
export type Readers =
	| "none"
	| "check"
	| "into"
	| "out of"
	| "beside a lawful reader"
	| "beside a lawless reader"
	| "through a lawful reader alone"
	| "a count under a check"

/** The unit of the document: `open`, each write writing what it writes; `sealed`, every row of a document written by
 * the one transaction that founds it. */
export type Founding = "open" | "sealed"

interface LawsAloneCase {
	readonly readers: Readers
	readonly founding: Founding
}

export const lawsAloneCase: Gen<LawsAloneCase> = (s) => ({
	readers: s.draw(
		element<Readers>([
			"none",
			"check",
			"into",
			"out of",
			"beside a lawful reader",
			"beside a lawless reader",
			"through a lawful reader alone",
			"a count under a check"
		])
	),
	founding: s.draw(element<Founding>(["open", "sealed"]))
})

/** The derived relation whose holding a case decides. */
const heldName = "Held"

/** Where the installation keeps Held: `stored`, in a table its upkeep keeps; `live`, in its definition, and why. */
type Holding = { readonly kind: "stored" } | { readonly kind: "live"; readonly why: string }

/**
 * The rule restated (analysis/derived/storage.ts DerivedReaders): Held, stored by its unit wherever a reader beside the
 * laws would read it, is live where its schema's laws alone read it, directly or through Over read by a law alone, and
 * its upkeep would run at served writes, its unit open; over a sealed unit its upkeep runs at the founding write alone,
 * and it stays stored, and so does a count, whose upkeep moves a group's count by each row a write adds or removes where
 * a law judged on its definition would count the group again.
 */
export const holdingOf = (c: LawsAloneCase): Holding => {
	const lawsAlone =
		c.readers === "check" ||
		c.readers === "into" ||
		c.readers === "out of" ||
		c.readers === "beside a lawful reader" ||
		c.readers === "through a lawful reader alone"
	return lawsAlone && c.founding === "open"
		? { kind: "live", why: "lawsAlone" }
		: { kind: "stored" }
}

/** The holding the compile states for Held (`Holding`), and whether the theory keeps an upkeep of it. */
export const holdingStated = (
	artifacts: SchemaArtifacts
): { readonly holding: Holding | "none"; readonly upkept: boolean } => {
	const holding = artifacts.laws.checked.holding(heldName)
	return {
		holding:
			holding === undefined
				? "none"
				: holding.kind === "stored"
					? { kind: "stored" }
					: { kind: "live", why: holding.why.kind },
		upkept: Arr.some(artifacts.laws.theory.upkeeps, (u) => u.relation === heldName)
	}
}

/** The case's schema: the base under its unit, Held above it, Over where the case reads Held through it, and the case's
 * laws. */
export const lawsAloneSchemaOf = (c: LawsAloneCase): FixtureSchema => {
	const document = { doc: int4 }
	const base = schema(
		"LawsAlone",
		[Doc, Note],
		[
			c.founding === "sealed"
				? unit.sealed("Document", document, "keyed")
				: unit("Document", document, "keyed")
		]
	)
	const Held = derived(
		heldName,
		query(base).rule((r) => {
			const { doc, at, v: x } = v(Doc, "d")
			return r.match(Doc, { doc, at, v: x }).where(Logic.ge(x, 0)).find({ doc, at, v: x })
		})
	)
	const held = schema.extend([base], "LawsAloneHeld", [Held], [])
	const Over = derived(
		"Over",
		query(held).rule((r) => {
			const { doc, at, v: x } = v(Held, "h")
			return r.match(Held, { doc, at, v: x }).where(Logic.ge(x, 1)).find({ doc, at, v: x })
		})
	)
	const small = check("HeldSmall", Held, (h) => Logic.le(h.v, 100))
	switch (c.readers) {
		case "none":
			return schema.extend([held], "LawsAloneTop", [], [])
		case "check":
			return schema.extend([held], "LawsAloneTop", [], [small])
		case "into":
			return schema.extend(
				[held],
				"LawsAloneTop",
				[],
				[contained(on(Note, "doc", "at"), on(Held, "doc", "at"))]
			)
		case "out of":
			return schema.extend(
				[held],
				"LawsAloneTop",
				[],
				[contained(on(Held, "doc", "at"), on(Note, "doc", "at"))]
			)
		case "beside a lawful reader":
			return schema.extend(
				[held],
				"LawsAloneTop",
				[Over],
				[small, check("OverSmall", Over, (o) => Logic.le(o.v, 50))]
			)
		case "beside a lawless reader":
			return schema.extend([held], "LawsAloneTop", [Over], [small])
		case "through a lawful reader alone":
			return schema.extend(
				[held],
				"LawsAloneTop",
				[Over],
				[check("OverSmall", Over, (o) => Logic.le(o.v, 50))]
			)
		case "a count under a check": {
			const Counted = derived(
				heldName,
				query(base).rule((r) => {
					const { doc, at } = v(Doc, "d")
					return r.match(Doc, { doc, at }).find({ doc, n: r.count() })
				})
			)
			return schema.extend(
				[base],
				"LawsAloneTop",
				[Counted],
				[check("CountedSmall", Counted, (h) => Logic.le(h.n, 100n))]
			)
		}
	}
}
