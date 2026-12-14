/** What empty-upkeep.test.ts reads: a derived relation joined to a closed relation of no row or of one, and a law over it. */

import * as Result from "@bjornpagen/grizzle-text/base/result"
import { element, type FiniteSpace, finite } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import type { CompileError } from "#compiler/core/errors.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { Logic } from "#compiler/public/compute.ts"
import { closedId, int8 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	check,
	closed,
	contained,
	derived,
	on,
	relation,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { ownedInput } from "#test/support/policy.ts"

/**
 * A case: whether the closed relation Use holds a row; how W is held: stored in a unit sealed at founding, so its upkeep
 * is its founded form (analysis/theory/upkeep.ts storedUpkeep), stored in a unit not sealed, its delta form, or a view,
 * where the schema declares no unit; and the law over W: none; a containment of W's (child, number) in Held's, which a
 * view's judge holds over its units, Item's key; one of W's number in Held's, which it holds by probes of Item's rows;
 * or a check of W's rows, over its units. A
 * roster of no row is edullm's, whose rubric uses are none, so qti-pie's rubric operands join a closed relation of no
 * row; metis's blueprint level held a law over a view joining a roster of no rule.
 */
interface Shape {
	readonly used: boolean
	readonly held: "founded" | "delta" | "view"
	readonly law: "none" | "contained" | "probed" | "check"
}

export const shapeGen: FiniteSpace<Shape> = finite((source) => ({
	used: source.draw(element([false, true])),
	held: source.draw(element(["founded", "delta", "view"] as const)),
	law: source.draw(element(["none", "contained", "probed", "check"] as const))
}))

/**
 * The installation of a schema whose derived relation W is Item's rows at a lexical Use holds: Item keyed by its child
 * and a number, the child a unit the schema declares, sealed at founding where the case seals it, so W is unit-local
 * there and the installation stores it (analysis/derived/storage.ts), none where W is a view; Use a closed relation of
 * each use the roster holds at its lexical, the roster of one use or of none, as qti-pie's RubricUseText of its
 * roster's rubric uses; the case's law over W (Shape `law`); and above them Seen, a copy of W's rows, a reader besides
 * the law, so a table serves W.
 */
export const installationOf = (shape: Shape): Result.Result<Installation, CompileError> => {
	const Item = relation("Item", { child: int8, number: int8, lexical: int8 }, ["child", "number"])
	const Held = relation("Held", { child: int8, number: int8 }, ["child", "number"])
	const uses: ReadonlyArray<string> = shape.used ? ["scorer"] : []
	const Roster = closed.ordered("Roster", uses)
	const Use = closed.relation(
		"Use",
		{ lexical: int8, use: closedId(Roster) },
		["use"],
		Arr.map(uses, (use) => ({ lexical: 1n, use }))
	)
	const units = {
		founded: [unit.sealed("Kid", { child: int8 }, "keyed")],
		delta: [unit("Kid", { child: int8 }, "keyed")],
		view: []
	}[shape.held]
	const base = schema("Base", [Item, Held, Roster, Use], units)
	const definition = query(base).rule((r) => {
		const { child, number, lexical } = v(Item, "i")
		const { use } = v(Use, "u")
		return r
			.match(Item, { child, number, lexical })
			.match(Use, { lexical, use })
			.find({ child, number, use })
	})
	const W = derived("W", definition)
	const laws = {
		none: [],
		contained: [contained(on(W, "child", "number"), on(Held, "child", "number"))],
		probed: [contained(on(W, "number"), on(Held, "number"))],
		check: [check("Small", W, (t) => Logic.lt(t.number, 10n))]
	}[shape.law]
	const top = schema.extend([base], "Top", [W], laws)
	/** W's rows as they are, a reader of W besides its law, so a table serves W (analysis/derived/storage.ts
	 * DerivedReaders), live itself as a copy of them. */
	const Seen = derived(
		"Seen",
		query(top).rule((r) => {
			const { child, number, use } = v(W, "w")
			return r.match(W, { child, number, use }).find({ child, number, use })
		})
	)
	const read = schema.extend([top], "Read", [Seen], [])
	return Result.flatMap(ownedInput(read), (owned) =>
		fixtureInstallation(owned, installOptions(owned, testKey, "pinned"))
	)
}

/** The names of the routines the installation installs. */
export const routineNames = (installation: Installation): ReadonlyArray<string> =>
	Arr.map(installation.routines, (r) => r.fn.name)
