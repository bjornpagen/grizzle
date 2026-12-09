/**
 * A stored relation that reads a sealed unit's content by reference is read under a role whose claims bind that unit
 * from its table, restricted at the column its definition carries the unit's key to (analysis/schema.ts worldTables,
 * ir/derived.ts carriedRestrictions), wherever every row of it carries that key: a union's rows are each arm's, so it
 * carries a restriction at a column exactly where every arm carries it there, and a union whose arms carry different
 * ones is read through its definition. A union was read through its definition whatever its arms carried, so a stored
 * relation of several rules under such a role read its content's rows again at every call.
 *
 * The box is union-scope.fixtures.ts: an author scoped to the sealed Package unit, over Credit, each attempt with its
 * item's maximum, one rule, a union of two arms each reading the content at the package, or one whose second arm reads
 * no content.
 *
 * The oracle is the scope's rule restated: Credit is stored, and the author's read reads its table where every arm
 * carries the package to its column, else its definition.
 *
 * Features: each shape.
 */

import { assert, assertVariant } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { topoOrder } from "#compiler/ir/dag.ts"
import { servedQuery } from "#compiler/ir/derived.ts"
import { succeeded } from "#test/support/assert.ts"
import { compileTemplate, testArtifacts, testCompile } from "#test/support/compile.ts"
import {
	creditName,
	type Shape,
	shapeGen,
	unionCaseOf
} from "#test/unit/derived/union-scope.fixtures.ts"

/** A scoped role reads a stored union from its table exactly where every arm carries the unit's key to one column. */
export const aScopedRoleReadsAStoredUnionFromItsTableExactlyWhereEveryArmCarriesTheSameRestriction =
	property.exhaust(finite(shapeGen), {
		needs: {},
		situations: ["one rule", "two arms alike", "two arms apart"] satisfies ReadonlyArray<
			Reached<Shape>
		>,
		check: (_, c: Case<Shape>) => (shape) =>
			Effect.sync(() => {
				const { author, read } = unionCaseOf(shape)
				const { world } = succeeded(testArtifacts(author, testCompile), "the author's artifacts")
				assertVariant(world, "kind", "role", "the author's artifacts hold its world")
				assert.equal(world.checked.holding(creditName)?.kind, "stored", "Credit is stored")
				const template = succeeded(
					compileTemplate(read, author, testCompile),
					`${shape}: the author's read compiles`
				)
				const served = servedQuery(template.programs.checked, world.checked.rows(new Set()))
				const bases = Arr.flatMap(topoOrder(served.dag), (node) =>
					node.kind === "Base" ? [node.relation] : []
				)
				assert.equal(
					bases.includes(creditName),
					shape !== "two arms apart",
					`${shape}: the read reads Credit's table where every arm carries the package`
				)
				c.note(shape)
			}),
		oracle: {
			kind: "specification",
			name: "ir/derived.ts carriedRestrictions: a union's rows over the world are its table's under a restriction exactly where every arm carries that restriction at the same column"
		},
		box: "an author scoped to a sealed Package unit, over Credit of one rule, two arms carrying the package, or two arms one of which does not",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/derived.ts",
				original: "\t\t\t\treturn isNonEmpty(arms) ? carriedAlike(arms) : opaqueRows\n",
				replacement: "\t\t\t\treturn opaqueRows\n",
				why: "A union read through its definition whatever its arms carry: a stored relation of several rules under a scoped role reads its content's rows again at every call."
			},
			{
				file: "packages/engine/src/ir/derived.ts",
				original:
					"\t\tif (other.size !== set.size || [...other.keys()].some((k) => !set.has(k))) {\n",
				replacement: "\t\tif (false) {\n",
				why: "A union whose arms carry different restrictions read from its table under the first arm's: an arm reading no content holds a learner's attempts at every package, and its table read at the granted packages drops the rest."
			}
		]
	})
