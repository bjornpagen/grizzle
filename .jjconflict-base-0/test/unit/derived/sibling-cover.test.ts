/**
 * A stored relation's upkeep prunes a holder's probe only where a sibling that covers it is probed itself
 * (analysis/theory/query.ts CoverFacts `probed`): a cover proves that a fact gained through the holder's added rows
 * beside a sibling row that stood is one held before, and one beside a row the sibling gained is the sibling's own
 * probe's, so a sibling no probe reads, a relation read by reference (ir/unit.ts StoredUnit `references`), covers none.
 * metis's blueprint level: a compile of an owner names a package (one compile a package, a key law), the package's
 * picked rows sit in a unit sealed at founding, each picked row's package is a compiled one, and Drawn, the compile
 * joined to its package's picked rows, is stored for a law over it in the owner's unit, Picked read by reference. Picked
 * covered Compiled, so no rule read Compiled's added rows and the upkeep had no gained rule at all, an internal compiler
 * error ("the gained rules of stored relation Drawn, one for each holder no sibling covers").
 *
 * The box is Drawn's heading in its order or another, the package unit sealed at founding or only declared. The oracle
 * is the rule restated: sealed, Drawn is stored in the owner's unit, Picked read by reference, and its upkeep's gained
 * rules read Compiled's added rows and no delta of Picked's; declared only, Drawn compiles, live for its unit key.
 *
 * Features: each heading order, sealed and not.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option } from "effect"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	contained,
	derived,
	key,
	law,
	on,
	relation,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { succeeded } from "#test/support/assert.ts"
import { compiledOf } from "#test/support/unit/analysis/theory/rule-query.fixtures.ts"
import { deltasReadIn } from "#test/unit/derived/sealed-reference.fixtures.ts"

/** Drawn's heading: the owner first, as metis's blueprint level delivers it, or last. */
type Heading = "owner first" | "owner last"

/** Whether the package unit is sealed at founding, so Picked is read by reference, or only declared. */
type Sealing = "sealed" | "unsealed"

interface CoverCase {
	readonly heading: Heading
	readonly sealing: Sealing
}

const coverCase: Gen<CoverCase> = (s) => ({
	heading: s.draw(element<Heading>(["owner first", "owner last"])),
	sealing: s.draw(element<Sealing>(["sealed", "unsealed"]))
})

type CoverFeature = `stored, ${Heading}` | "live, unsealed"

const Pkg = relation("Pkg", { package: int4 }, ["package"])
const Picked = relation("Picked", { package: int4, x: int4 }, ["package", "x"])
const Compiled = relation("Compiled", { owner: int4, at: int4, package: int4 }, ["owner", "at"])
const Member = relation("Member", { owner: int4, x: int4 }, ["owner", "x"])

/** The case's schema: the package's picked rows, an owner's compiles of a package and its members, and Drawn's law. */
const schemaOf = (c: CoverCase) => {
	const Base = schema(
		"CoverBase",
		[Pkg, Picked, Compiled, Member],
		[
			c.sealing === "sealed"
				? unit.sealed("Pkg", { package: int4 }, "keyed")
				: unit("Pkg", { package: int4 }, "keyed"),
			unit("Owner", { owner: int4 }, "keyed"),
			contained(on(Picked, "package"), on(Compiled, "package")),
			contained(on(Compiled, "package"), on(Pkg, "package")),
			law({ name: "OnePerPackage", source: "sibling-cover" }, key(on(Compiled, "package")))
		]
	)
	const Drawn = derived(
		"Drawn",
		query(Base).rule((r) => {
			const { owner, package: p } = v(Compiled, "compile")
			const { x } = v(Picked, "picked")
			const matched = r.match(Compiled, { owner, package: p }).match(Picked, { package: p, x })
			return c.heading === "owner first"
				? matched.find({ owner, package: p, x })
				: matched.find({ package: p, x, owner })
		})
	)
	return schema.extend(
		[Base],
		"CoverLaws",
		[Drawn],
		[
			law(
				{ name: "DrawnMember", source: "sibling-cover" },
				contained(on(Drawn, "owner", "x"), on(Member, "owner", "x"))
			)
		]
	)
}

/**
 * A stored relation whose holder's every sibling that covers it is read by reference has an upkeep whose gained rules
 * read the holder's added rows.
 */
export const aStoredRelationsUpkeepReadsAHoldersAddedRowsWhereOnlyASiblingNoProbeReadsCoversIt =
	property.exhaust(finite(coverCase), {
		needs: {},
		situations: [
			"stored, owner first",
			"stored, owner last",
			"live, unsealed"
		] satisfies ReadonlyArray<Reached<CoverFeature>>,
		check: (_, c: Case<CoverFeature>) => (drawn) =>
			Effect.sync(() => {
				const artifacts = succeeded(compiledOf(schemaOf(drawn)), "every schema of the box compiles")
				const holding = artifacts.laws.checked.holding("Drawn")?.kind
				switch (drawn.sealing) {
					case "sealed": {
						c.note(`stored, ${drawn.heading}`)
						assert.equal(holding, "stored", `${Formatter.format(drawn)}: Drawn is stored`)
						const upkeep = defined(
							Option.getOrUndefined(
								Arr.findFirst(artifacts.laws.theory.upkeeps, (u) => u.relation === "Drawn")
							),
							"Drawn's upkeep"
						)
						assert.deepEqual(
							upkeep.stored.references,
							["Picked"],
							`${Formatter.format(drawn)}: Drawn reads Picked by reference`
						)
						assert.equal(
							upkeep.form.kind,
							"delta",
							`${Formatter.format(drawn)}: Drawn's upkeep is a delta form`
						)
						if (upkeep.form.kind === "delta") {
							assert.deepEqual(
								[...deltasReadIn(upkeep.form.gained)],
								["Compiled"],
								`${Formatter.format(drawn)}: its gained rules read Compiled's added rows, no delta of Picked's`
							)
						}
						break
					}
					case "unsealed":
						c.note("live, unsealed")
						assert.equal(
							holding,
							"live",
							`${Formatter.format(drawn)}: Drawn is live for its unit key`
						)
						break
				}
			}),
		oracle: {
			kind: "specification",
			name: "the rule restated: a sibling covers a holder only where a probe reads it, so where Picked is read by reference, Compiled's added rows are read"
		},
		box: "Drawn's heading with its owner first or last, the package unit sealed at founding or only declared",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/query.ts",
				original: "\tif (!laws.probed(s.relation)) {\n",
				replacement: "\tif (false) {\n",
				why: "A sibling no probe reads covers: Picked, read by reference, covers Compiled, so no gained rule reads Compiled's added rows and the upkeep has none, an internal compiler error at metis's blueprint level."
			}
		]
	})
