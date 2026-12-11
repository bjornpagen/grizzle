/**
 * What the property of unit-places.test.ts reads: a package's own references and its references to other packages'
 * documents, each keyed (package, path, start) in the unit of the package, and a derived union of item references whose
 * own rule names its package at two head fields, `package` and a second, stated before or after the rest of its head,
 * the second named to sort before or after `package`, beside a rule of the other references that names its package at
 * `package` alone, or alone.
 */

import { element, type Gen } from "@bjornpagen/testing/gen"
import type { SchemaArtifacts } from "#compiler/program/schema.ts"
import { bool, int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { derived, relation, schema, unit } from "#compiler/public/schema.ts"

/**
 * The name of the own rule's second head field holding its package: `itemPackage`, before `package` in name order, or
 * `zPackage`, after it.
 */
type Second = "itemPackage" | "zPackage"

/** Where the own rule's head states its second package field: before the rest of its head, or after. */
type Order = "first" | "last"

/**
 * The rules of the union: the own rule alone, the own rule and then the other references' rule, or the other
 * references' rule and then the own rule.
 */
type Arms = "own" | "own, other" | "other, own"

/** A case of the box (`Second`, `Order`, `Arms`). */
interface PlacesCase {
	readonly second: Second
	readonly order: Order
	readonly arms: Arms
}

export const placesCase: Gen<PlacesCase> = (s) => ({
	second: s.draw(element<Second>(["itemPackage", "zPackage"])),
	order: s.draw(element<Order>(["first", "last"])),
	arms: s.draw(element<Arms>(["own", "own, other", "other, own"]))
})

/** The name of the box's derived relation, whose holding a case reads. */
const derivedName = "Items"

/** A document of a package, scored or not. */
const Doc = relation("Doc", { package: int4, path: int4, scored: bool }, ["package", "path"])
/** A reference of a package's document to another document of its own package, which the union reads where it is
 * scored, so the union is no copy of it. */
const Own = relation("Own", { package: int4, path: int4, start: int4, target: int4 }, [
	"package",
	"path",
	"start"
])
/** A reference of a package's document to a document of the package it names, `itemPackage`. */
const Ref = relation(
	"Ref",
	{ itemPackage: int4, itemPath: int4, package: int4, path: int4, start: int4 },
	["package", "path", "start"]
)

/** The schema of a case: the package's relations in its unit, and the union of item references above them. */
export const placesSchemaOf = (c: PlacesCase) => {
	const base = schema("UnitPlaces", [Doc, Own, Ref], [unit("Package", { package: int4 }, "keyed")])
	/** A rule's head: `pkg` at the second package field, before or after `rest` as the case states it. */
	const head = <P, T extends object>(pkg: P, rest: T) =>
		c.order === "first" ? { [c.second]: pkg, ...rest } : { ...rest, [c.second]: pkg }
	const own = query(base).rule((r) => {
		const { package: p, path, start, target } = v(Own, "own")
		return r
			.match(Own, { package: p, path, start, target })
			.match(Doc, { package: p, path: target, scored: true })
			.find(head(p, { itemPath: target, package: p, path, start }))
	})
	const union = (() => {
		switch (c.arms) {
			case "own":
				return own
			case "own, other":
				return own.rule((r) => {
					const { itemPackage, itemPath, package: p, path, start } = v(Ref, "other")
					return r
						.match(Ref, { itemPackage, itemPath, package: p, path, start })
						.find(head(itemPackage, { itemPath, package: p, path, start }))
				})
			case "other, own":
				return query(base)
					.rule((r) => {
						const { itemPackage, itemPath, package: p, path, start } = v(Ref, "other")
						return r
							.match(Ref, { itemPackage, itemPath, package: p, path, start })
							.find(head(itemPackage, { itemPath, package: p, path, start }))
					})
					.rule((r) => {
						const { package: p, path, start, target } = v(Own, "own")
						return r
							.match(Own, { package: p, path, start, target })
							.match(Doc, { package: p, path: target, scored: true })
							.find(head(p, { itemPath: target, package: p, path, start }))
					})
		}
	})()
	return schema.extend([base], "UnitPlacesTop", [derived(derivedName, union)], [])
}

/** Where the installation keeps the case's derived relation: stored, at its table's unit fields, or live. */
type Holding =
	| { readonly kind: "stored"; readonly fields: ReadonlyArray<string>; readonly declared: string }
	| { readonly kind: "live" }

/**
 * The holding every case has: stored in the package's unit at `package`, every rule of the union delivering its
 * package there, whatever other field its head also names it at and in whatever order.
 */
export const holdingOf: Holding = {
	kind: "stored",
	fields: ["package"],
	declared: "Package"
}

/** The holding the compile states (`Holding`). */
export const holdingStated = (artifacts: SchemaArtifacts): Holding => {
	const holding = artifacts.laws.checked.holding(derivedName)
	return holding?.kind === "stored" && holding.relation.unit.kind === "unit"
		? {
				kind: "stored",
				fields: holding.relation.unit.fields,
				declared: holding.relation.unit.declared.unit
			}
		: { kind: "live" }
}
