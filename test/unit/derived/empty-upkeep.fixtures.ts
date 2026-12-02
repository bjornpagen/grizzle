/** What empty-upkeep.test.ts reads: a stored relation joined to a closed relation of no row or of one. */

import * as Result from "@bjornpagen/grizzle-text/base/result"
import { element, type FiniteSpace, finite } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import type { CompileError } from "#compiler/core/errors.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { compileInstallation } from "#compiler/program/install.ts"
import { closedId, int8 } from "#compiler/public/fields.ts"
import { closed, relation, schema, sealed, unit } from "#compiler/public/schema.ts"
import { queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { derivedBuilder } from "#compiler/schema/relation.ts"
import { ownedInput } from "#test/support/policy.ts"

/**
 * A case: whether the closed relation Use holds a row, and whether the unit that stores W is sealed at founding, so W's
 * upkeep is its founded form (analysis/theory/upkeep.ts storedUpkeep), else its delta form. A roster of no row is
 * edullm's, whose rubric uses are none, so qti-pie's rubric operands join a closed relation of no row.
 */
export interface Shape {
	readonly used: boolean
	readonly sealed: boolean
}

export const shapeGen: FiniteSpace<Shape> = finite((source) => ({
	used: source.draw(element([false, true])),
	sealed: source.draw(element([false, true]))
}))

/**
 * The installation of a schema whose derived relation W is Item's rows at a lexical Use holds: Item keyed by its child
 * and a number, the child a unit the schema declares, sealed at founding where the case seals it, so W is unit-local
 * there and the installation stores it (analysis/derived/storage.ts); Use a closed relation of each use the roster
 * holds at its lexical, the roster of one use or of none, as qti-pie's RubricUseText of its roster's rubric uses.
 */
export const installationOf = (shape: Shape): Result.Result<Installation, CompileError> => {
	const Item = relation("Item", { child: int8, number: int8, lexical: int8 }, ["child", "number"])
	const uses: ReadonlyArray<string> = shape.used ? ["scorer"] : []
	const Roster = closed.ordered("Roster", uses)
	const Use = closed.relation(
		"Use",
		{ lexical: int8, use: closedId(Roster) },
		["use"],
		Arr.map(uses, (use) => ({ lexical: 1n, use }))
	)
	const kid = unit("Kid", { child: int8 })
	const base = schema("Base", [Item, Roster, Use], [shape.sealed ? sealed(kid) : kid])
	const definition = queryOver(base).rule((r: RuleValue) => {
		const { child, number, lexical } = varsOver(Item, "i")
		const { use } = varsOver(Use, "u")
		return r
			.match(Item, { child, number, lexical })
			.match(Use, { lexical, use })
			.find({ child, number, use })
	})
	const top = schema.extend([base], "Top", [derivedBuilder("W", definition, [])], [])
	return Result.flatMap(ownedInput(top), (owned) =>
		compileInstallation(owned, installOptions(owned))
	)
}

/** The names of the routines the installation installs. */
export const routineNames = (installation: Installation): ReadonlyArray<string> =>
	Arr.map(installation.routines, (r) => r.fn.name)
