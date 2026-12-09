/**
 * Two operands meet only where their types are of one identity (scalar/compute/types.ts compatible, ir/scalar.ts
 * samePlainIdentity): one carrier and, of it, one variant, one search configuration, one roster, one vector dimension count
 * or one range endpoint; refinements apart. So a conditional over two variants of different identities, or over two
 * search documents parsed under different configurations, is refused, where one branch was restated at the other's type
 * with no node, and two variants or two documents of one identity meet.
 *
 * The box, exhausted: Logic.cond of a test over every pair of a column of variant Left, of variant Right (Left's roster
 * and arms under another name), of a search document under simple and of one under english. The oracle: the conditional
 * is typed exactly where both branches are of one type, which the box states by name.
 *
 * Features: one identity typed, two variants refused, two configurations refused, a variant and a document refused.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { catchCompileError } from "#compiler/core/canonical.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { int4, variant } from "#compiler/public/fields.ts"
import { closed } from "#compiler/public/schema.ts"
import { computeCore } from "#compiler/scalar/compute/builders.ts"
import { describeFieldOrThrow } from "#compiler/scalar/registry.ts"
import { field, testPg, type TestOperand, v } from "#test/support/unit/compute/support.ts"

const kinds = ["Left", "Right", "simple", "english"] as const
type Kind = (typeof kinds)[number]

type Feature =
	| "one identity typed"
	| "two variants refused"
	| "two configurations refused"
	| "a variant and a document refused"

/** The roster both variants are tagged by. */
const Side = closed.ordered("Side", ["l", "r"])

/** A column of each type: two variants of one roster and arms under two names, and documents of two configurations. */
const operands: { readonly [K in Kind]: TestOperand } = {
	Left: describeFieldOrThrow(
		variant("Left", Side, { l: { x: int4 }, r: { x: int4 } }, undefined),
		SourceLoc("type identity", [])
	),
	Right: describeFieldOrThrow(
		variant("Right", Side, { l: { x: int4 }, r: { x: int4 } }, undefined),
		SourceLoc("type identity", [])
	),
	simple: field({ kind: "search", configuration: "simple" }, "tsvector"),
	english: field({ kind: "search", configuration: "english" }, "tsvector")
}

const isVariant = (k: Kind): boolean => k === "Left" || k === "Right"

const box = finite((source) => ({
	first: source.draw(element(kinds)),
	other: source.draw(element(kinds))
}))

/** Two operands meet only where their types are of one identity. */
export const twoOperandsMeetOnlyWhereTheirTypesAreOfOneIdentityAVariantsAndASearchConfigurationsAmongThem =
	property.exhaust(box, {
		box: "Logic.cond over every pair of columns of variants Left and Right and of documents under simple and english",
		needs: {},
		situations: [
			"one identity typed",
			"two variants refused",
			"two configurations refused",
			"a variant and a document refused"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (drawn) =>
			Effect.sync(() => {
				const typed = catchCompileError(() =>
					computeCore.cond(
						computeCore.eq(v("n", testPg.integer), 1),
						v("a", operands[drawn.first]),
						v("b", operands[drawn.other])
					)
				)
				const one = drawn.first === drawn.other
				c.note(
					one
						? "one identity typed"
						: isVariant(drawn.first) && isVariant(drawn.other)
							? "two variants refused"
							: !isVariant(drawn.first) && !isVariant(drawn.other)
								? "two configurations refused"
								: "a variant and a document refused"
				)
				assert.equal(
					typed.ok,
					one,
					`a conditional over ${drawn.first} and ${drawn.other} is ${one ? "typed" : "refused"}`
				)
			}),
		oracle: { kind: "specification", name: "the branches' types by name, one identity or two" },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/scalar.ts",
				original: '\t\t\treturn b.carrier === "tsvector" && a.configuration === b.configuration\n',
				replacement: '\t\t\treturn b.carrier === "tsvector"\n',
				why: "Two search documents of two configurations meet, so a conditional over them is typed at one configuration and holds the other's."
			},
			{
				file: "packages/engine/src/ir/scalar.ts",
				original: '\t\t\treturn b.carrier === "variant" && sameVariant(a.variant, b.variant)\n',
				replacement: '\t\t\treturn b.carrier === "variant"\n',
				why: "Two variants of different identities meet, so a conditional over them is typed at one and holds the other's values."
			}
		]
	})
