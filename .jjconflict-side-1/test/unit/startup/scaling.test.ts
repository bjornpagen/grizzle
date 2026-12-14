/**
 * The installation's compile does per-relation work linear in the schema: over the compile benchmark's generated
 * schema (bench/compile/schema.ts), shaped as a downstream grammar is, at half, one and twice a scale, every count of
 * which doubles from each to the next, the compile (the checked schema, the theory and the law model lawsOf reads, and
 * the installation) makes no more than 2.1 times the calls at twice the schema in each
 * module whose work for a relation once scanned the whole schema: the schema's builders make no more than 2.1 times the
 * calls in scalar/closed-id.ts, whose closed id over a roster once copied the roster's handles it holds for each field,
 * though it restricted none (closedIdField); and the installation makes no more than
 * 2.1 times the calls in ir/cells.ts and core/hex.ts, which encode its closed relations' constants: a constant once
 * held a cell for every point of its key space, the product of its key's rosters, so its encoding wrote and its hex
 * spelled every cell (ir/cells.ts literalOf, core/hex.ts setBit), where it now holds its rows alone. Those two are held
 * from the base scale up: below it the containments read fewer of the closed relations' sides than there are closed
 * relations, so the rows the constants encode grow faster than the schema to the base (the sides are encoded once a
 * side, physical/ddl/constants.ts planSides, and packed once a constant, physical/ddl/context.ts addConstant). A scan of
 * the schema for each relation grows with the square of the schema, four times the calls at twice it, and so does a key
 * space of two rosters.
 *
 * The count is work, never time: V8's precise coverage counts every function's calls in each module (kernel/calls.ts
 * everyCallCount). The box is exhausted: the scale at its base and at twice the base.
 *
 * Features: the base scale, twice the base.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import type { Reached } from "@bjornpagen/testing/features"
import { finite, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Number as Num, String as Str } from "effect"
import { generatedSchema, type Scale } from "#bench/compile/schema.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { completeInstallOptions } from "#compiler/physical/complete.ts"
import { rostersOf } from "#compiler/schema/own.ts"
import { succeeded } from "#test/support/assert.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { everyCallCount } from "#test/support/kernel/calls.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { ownedInput } from "#test/support/policy.ts"

type ScaleFeature = "the base scale" | "twice the base"

/** The modules whose per-relation work the property counts, each by its path in the repository. */
const counted = {
	closedId: "packages/engine/src/scalar/closed-id.ts",
	cells: "packages/engine/src/ir/cells.ts",
	hex: "packages/engine/src/core/hex.ts"
} as const

/**
 * The scale at `base` times the least: closed relations of at most as many rows as their two rosters' handles pair at
 * half the scale, so every row is a pair of handles.
 */
const scaleAt = (base: number, factor: number): Scale => ({
	handles: 40 * base * factor,
	relations: 12 * base * factor,
	rows: 800 * base * factor,
	patterns: 12 * base * factor
})

/** The calls the installation's compile of the generated schema at `scale` makes in each counted module. */
const callsAt = (scale: Scale) =>
	Effect.gen(function* () {
		const [built, closedIds] = yield* everyCallCount(
			Effect.sync(() => generatedSchema(scale)),
			(file) => file === counted.closedId
		)
		const owned = succeeded(ownedInput(built), "the generated schema owns")
		const [, counts] = yield* everyCallCount(
			Effect.sync(() =>
				succeeded(
					fixtureInstallation(
						owned,
						completeInstallOptions(
							owned,
							testKey,
							[],
							[],
							firstCodebook(rostersOf(owned)),
							"pinned"
						)
					),
					"the generated schema compiles"
				)
			),
			(file) => file === counted.cells || file === counted.hex
		)
		const callsIn = (file: string): number =>
			Arr.reduce(
				Arr.filter([...counts], ([key]) => Str.startsWith(`${file}:`)(key)),
				0,
				(n, [, k]) => n + k
			)
		return {
			closedId: Num.sumAll(closedIds.values()),
			cells: callsIn(counted.cells),
			hex: callsIn(counted.hex)
		}
	})

/** The installation's compile makes no more than 2.1 times the calls in each counted module at twice the schema. */
export const theInstallationsCompileDoesPerRelationWorkLinearInTheSchema = property.exhaust(
	finite(int(1, 2)),
	{
		needs: { calls: callCounting },
		box: "the generated schema's scale at its base and at twice it, each at half, one and twice the scale",
		situations: ["the base scale", "twice the base"] satisfies ReadonlyArray<Reached<ScaleFeature>>,
		check: (_, c: Case<ScaleFeature>) => (base) =>
			Effect.gen(function* () {
				c.note(base === 1 ? "the base scale" : "twice the base")
				const [half, once, twice] = yield* Effect.forEach([0.5, 1, 2], (factor) =>
					callsAt(scaleAt(base, factor))
				)
				for (const module of ["closedId"] as const) {
					const at = (calls: typeof once) => defined(calls, "a scale's calls")[module]
					assert.ok(
						at(once) <= 2.1 * at(half) && at(twice) <= 2.1 * at(once),
						`${counted[module]}'s calls at half, one and twice the scale: ${at(half)}, ${at(once)}, ${at(twice)}`
					)
				}
				for (const module of ["cells", "hex"] as const) {
					const at = (calls: typeof once) => defined(calls, "a scale's calls")[module]
					assert.ok(
						at(twice) <= 2.1 * at(once),
						`${counted[module]}'s calls at one and twice the scale: ${at(once)}, ${at(twice)}`
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "each counted module's calls (kernel/calls.ts everyCallCount) at most 2.1 times as many at twice the schema"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/cells.ts",
				original: "\tliteralWithin(thresholdsOf(indexesOf(constant)), limit)",
				replacement:
					"\tliteralWithin(thresholdsOf(Array.from({ length: Number(constant.cells) }, (_, i) => BigInt(i)).filter((i) => constant.entries.some((entry) => entry.index === i))), limit)",
				why: "A constant's cells are written by a scan of every point of its key space, the product of its key's rosters: ir/cells.ts's calls grow with the square of the schema, and the property fails."
			},
			{
				file: "packages/engine/src/scalar/closed-id.ts",
				original: "codeHandles(parts)",
				replacement:
					"codeHandles({ only: parts.only, roster: { handles: parts.roster.handles.filter((handle) => handle.length > 0) } })",
				why: "Each closed id over a roster copies the roster's handles it holds, though it restricts none: the builders' calls in scalar/closed-id.ts grow with the fields times the handles, the square of the schema, and the property fails."
			}
		]
	}
)
