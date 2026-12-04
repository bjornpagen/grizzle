/**
 * A node's row expressions read its input alone (ir/rel.ts rowExprsOf): a filter's predicate, a projection's outputs, a
 * group's aggregates' arguments, every expression a node evaluates over its one input's rows. Outer values enter a node
 * only through its scope expressions, a take's correlation and a region's constants and correlated variables (ir/dag.ts
 * nodeScopes), so the logical analysis reads every column a row expression names as its input's: a filter's equality of
 * two columns states a dependency between two of its attributes (logical/props.ts filterDependencies). A filter over a
 * region's lateral source that compared its column with the region's own column, read as an outer column, was built,
 * and its equality named the region's column as a determinant of the filter, which no attribute of the filter is: the
 * analysis died on "a dependency's determinant is an attribute of its node" (logical/closure.ts rowsOf), the shape lane
 * TC13's fork G3 built aiming a case at a lateral source, where the same comparison as the source's correlated take
 * analysed. The one constructor refuses it now (ir/dag.ts relNode), a MalformedDescription at the node, so no analysis
 * reads one.
 *
 * The box, exhausted: a filter, a projection and a group (its aggregate's argument) over TaskNote, each evaluating
 * TaskNote's task compared with a uuid read from its input (its own task), from an enclosing region reserved for it
 * (the region's id, read as an outer column, the shape G3 built), or from a node built before it that it does not read
 * (Task's id).
 *
 * Property, per case: the node is built where its expression reads its input, and its DAG analyses; it is refused at
 * construction as a MalformedDescription at its own label, naming the node it read, where it reads any other. Oracle:
 * specification. Kill: the constructor refuses nothing, and the filter reading its region is built (and dies in the
 * analysis, as G3's did).
 *
 * Features: each kind reading each source.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, String as Str } from "effect"
import { catchRefusal } from "#compiler/core/canonical.ts"
import type { ScalarExpr } from "#compiler/ir/expr.ts"
import { conservativeMeta, type RelNode } from "#compiler/ir/rel.ts"
import { analyzeLogical, everyNode } from "#compiler/logical/annotate.ts"
import { refusalLoc, refused, succeeded } from "#test/support/assert.ts"
import { Ir } from "#test/support/fixtures/ir/build.ts"
import { workModel } from "#test/support/fixtures/ir/work.ts"

const kinds = ["filter", "projection", "group"] as const
const sources = ["its input", "an enclosing region", "an earlier node"] as const

type Kind = (typeof kinds)[number]
type Source = (typeof sources)[number]
type Feature = `a ${Kind} reading ${Source}`

/** A case: which node evaluates the comparison, and where the uuid it compares TaskNote's task with is read from. */
interface Reading {
	readonly kind: Kind
	readonly source: Source
}

const readingGen: Gen<Reading> = (source) => ({
	kind: source.draw(element(kinds)),
	source: source.draw(element(sources))
})

const situations = [
	"a filter reading its input",
	"a filter reading an enclosing region",
	"a filter reading an earlier node",
	"a projection reading its input",
	"a projection reading an enclosing region",
	"a projection reading an earlier node",
	"a group reading its input",
	"a group reading an enclosing region",
	"a group reading an earlier node"
] as const satisfies ReadonlyArray<Reached<Feature>>

const env = { context: "transaction", containments: [], keyedViews: false } as const

/** A node's row expressions read its input alone: one that reads any other node is refused where the node is built. */
export const aNodesRowExpressionsReadItsInputAloneOneThatReadsAnyOtherNodeIsRefusedWhereTheNodeIsBuilt =
	property.exhaust(finite(readingGen), {
		needs: {},
		situations,
		check: (_, c: Case<Feature>) => (reading) =>
			Effect.sync(() => {
				c.note(`a ${reading.kind} reading ${reading.source}`)
				const q = new Ir(workModel())
				const region = q.b.reserve()
				const task = q.base("Task")
				const notes = q.base("TaskNote")
				const uuid = q.column(task, "id").type
				const read: { readonly expr: ScalarExpr; readonly node: string } =
					reading.source === "its input"
						? { expr: q.col(notes, "task"), node: notes.id }
						: reading.source === "an enclosing region"
							? { expr: q.outerCol(region, "id", uuid), node: region }
							: { expr: q.col(task, "id"), node: task.id }
				const compared = q.eq(q.col(notes, "task"), read.expr)
				const build = (): RelNode => {
					switch (reading.kind) {
						case "filter":
							return q.filter(notes, compared)
						case "projection":
							return q.project(notes, [["same", compared]], conservativeMeta)
						case "group":
							return q.group(
								notes,
								["task", "note"],
								[],
								[{ name: "every", agg: "min", arg: compared }],
								conservativeMeta
							)
					}
				}
				const built = catchRefusal(build)
				if (reading.source === "its input") {
					const node = succeeded(built, "a node reading its input is built")
					succeeded(analyzeLogical(q.build(node).dag, env, everyNode), "and its DAG analyses")
					return
				}
				const error = refused(built, "MalformedDescription", "a node reading another is refused")
				const at = refusalLoc(error).path
				assert.equal(at[0], "nodes", "refused at a node")
				assert.ok(
					error.reason._tag === "MalformedDescription" &&
						error.reason.what.kind === "prose" &&
						Str.includes(`not ${read.node}`)(error.reason.what.sentence),
					`the refusal names ${read.node}, the node read: ${error.message}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "outer values enter a node only through its scope expressions"
		},
		box: "a filter, a projection and a group over TaskNote comparing its task with its input's, an enclosing region's or an earlier node's uuid",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/dag.ts",
				original:
					"\t\t\tconst outside = e.deps.nodes.find((n) => n !== rows.input.id)\n\t\t\tif (outside !== undefined) {\n",
				replacement:
					"\t\t\tconst outside = e.deps.nodes.find((n) => n !== rows.input.id)\n\t\t\tif (outside === rows.input.id) {\n",
				why: "The constructor refuses no row expression: a filter comparing its column with its region's is built, and its analysis dies on a determinant that is no attribute of the filter (logical/closure.ts rowsOf)."
			}
		]
	})
