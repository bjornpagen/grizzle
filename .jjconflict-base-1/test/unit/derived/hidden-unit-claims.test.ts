/**
 * A role whose claims bind a unit reads every stored relation of that unit at the owner's keys (analysis/schema.ts
 * claimedRows, ir/derived.ts servedDag), a relation whose head hides its unit among them: its table holds the unit's
 * fields beside its head (analysis/theory/unit.ts HiddenUnit), so the world restricts it at those columns of its
 * table, which no reader's heading holds. The read binds them beside the heading, where it died an internal compiler
 * error naming "a variable of each column of a restricted relation", refusing every read of such a relation, metis's
 * DashboardEntry's shape, by a role scoped to the learners its claims grant.
 *
 * The box is hidden-unit-claims.fixtures.ts: a coach scoped to the Learner unit at the children it is granted, and
 * Linked, each link of a target at least 0, its head delivering its child or hiding it, read whole or at a place.
 *
 * The oracle is the scope's rule restated: the read compiles, and reads Linked's table in a region that joins it, at
 * its child column, to the owner's child, so it holds the granted learners' rows alone.
 *
 * Features: each head and read.
 */

import { assert, assertVariant } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option } from "effect"
import { topoOrder } from "#compiler/ir/dag.ts"
import { servedQuery } from "#compiler/ir/derived.ts"
import { succeeded } from "#test/support/assert.ts"
import { compileTemplate, testArtifacts, testCompile } from "#test/support/compile.ts"
import {
	type Head,
	hiddenCaseGen,
	hiddenCaseOf,
	linkedName,
	type Read
} from "#test/unit/derived/hidden-unit-claims.fixtures.ts"

type HiddenFeature = `${Head}, read ${Read}`

/** A scoped role's read of a stored relation of its unit, its head hiding the unit or not, reads its table at the
 * owner's keys. */
export const aScopedRolesReadOfAStoredRelationWhoseHeadHidesItsUnitReadsItsTableAtTheOwnersKeys =
	property.exhaust(finite(hiddenCaseGen), {
		needs: {},
		situations: [
			"delivers its unit, read whole",
			"delivers its unit, read at a place",
			"hides its unit, read whole",
			"hides its unit, read at a place"
		] satisfies ReadonlyArray<Reached<HiddenFeature>>,
		check: (_, c: Case<HiddenFeature>) => (k) =>
			Effect.sync(() => {
				const { coach, read } = hiddenCaseOf(k)
				const artifacts = succeeded(testArtifacts(coach, testCompile), "the coach's artifacts")
				const { world } = artifacts
				assertVariant(world, "kind", "role", "the coach's artifacts hold its world")
				assert.equal(
					world.checked.holding(linkedName)?.kind,
					"stored",
					"Linked is stored in its table"
				)
				const template = succeeded(
					compileTemplate(read, coach, testCompile),
					`${Formatter.format(k)}: the coach's read compiles`
				)
				const served = servedQuery(template.programs.checked, world.checked.rows(new Set()))
				const regions = Arr.flatMap(topoOrder(served.dag), (node) => {
					if (node.kind !== "MatchRegion") {
						return []
					}
					return Option.match(
						Arr.findFirst(
							node.occurrences,
							(o) => o.source.kind === "Base" && o.source.relation === linkedName
						),
						{
							onNone: () => [],
							onSome: (table) =>
								Option.match(
									Arr.findFirst(table.bindings, (b) => b.column === "child"),
									{
										onNone: () => [],
										onSome: (child) => [
											Arr.some(
												node.occurrences,
												(o) => o !== table && Arr.some(o.bindings, (b) => b.var === child.var)
											)
										]
									}
								)
						}
					)
				})
				assert.deepEqual(
					regions,
					[true],
					"one region reads Linked's table, its child joined to the owner's"
				)
				c.note(`${k.head}, read ${k.read}`)
			}),
		oracle: {
			kind: "specification",
			name: "schema/scope.ts: a role's world holds of each stored relation of a unit its claims bind the rows at the owner's keys, at the columns of its table that carry the unit's key"
		},
		box: "a coach scoped to the Learner unit, over Linked delivering or hiding its child, read whole or at a place",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/derived.ts",
				original: "\t\t\tif (!names.has(p.left.name)) {\n",
				replacement: "\t\t\tif (false) {\n",
				why: "A hidden unit column read as the reader's heading holds it: the table's child is bound by no column of the Base, so every scoped read of a relation hiding its unit dies an internal compiler error."
			}
		]
	})
