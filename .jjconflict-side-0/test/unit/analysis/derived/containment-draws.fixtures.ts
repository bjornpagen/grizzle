/** What containment-draws.test.ts reads: its schemas, its boxes, and the dependencies each case is read with. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { declaredDependencies, schemaContainments } from "#compiler/analysis/derived/drawn.ts"
import { statedFieldName } from "#compiler/core/field-name.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import type { ContainedDependency } from "#compiler/ir/keys.ts"
import { natural, int8 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { contained, derived, on, pred, relation, schema } from "#compiler/public/schema.ts"
import type { FixtureSchema } from "#test/support/compile.ts"
import { checking, owning } from "#test/support/policy.ts"

/** How a side of A's containment in B reads its third field: as itself, or as pred of it. */
const termKinds = ["field", "pred"] as const

type TermKind = (typeof termKinds)[number]

/** A containment of A(k, v, i) in B(k, v, j), B keyed by k, its sides' third terms each a field or pred of it. */
interface PredCase {
	readonly left: TermKind
	readonly right: TermKind
}

export const predCaseGen: Gen<PredCase> = (source) => ({
	left: source.draw(element(termKinds)),
	right: source.draw(element(termKinds))
})

const A = relation("A", { k: int8, v: int8, i: natural }, ["k", "v", "i"])
const B = relation("B", { k: int8, v: int8, j: natural }, ["k"])

/** The case's schema: A's (k, v, i) contained in B's (k, v, j), each third term as the case reads it. */
const predSchema = (c: PredCase): FixtureSchema =>
	schema(
		"PredContainment",
		[A, B],
		[
			contained(
				on(A, "k", "v", c.left === "pred" ? pred("i") : "i"),
				on(B, "k", "v", c.right === "pred" ? pred("j") : "j")
			)
		]
	)

/** Whether the case's declared containments give A the dependency of v on k, B's key's. */
export const predDetermines = (c: PredCase): boolean =>
	Arr.some(
		declaredDependencies(schemaContainments(owning(predSchema(c)))).get("A") ?? [],
		(d) => Arr.join(d.by, ",") === "k" && d.fields.includes(statedFieldName("v"))
	)

/** Which of an edge's two ends are declared contained in a node, keyed by its id: one, the other, or both, in either order. */
const declaredEnds = ["from", "to", "from then to", "to then from"] as const

/** Which end of the edge a view projects: its source's id and label, or its target's. */
const projectedEnds = ["from", "to"] as const

interface EdgeCase {
	readonly declared: (typeof declaredEnds)[number]
	readonly projected: (typeof projectedEnds)[number]
}

export const edgeCaseGen: Gen<EdgeCase> = (source) => ({
	declared: source.draw(element(declaredEnds)),
	projected: source.draw(element(projectedEnds))
})

/** Whether the case declares the containment of the end its view projects. */
export const projectsDeclaredEnd = (c: EdgeCase): boolean =>
	c.declared === "from then to" || c.declared === "to then from" || c.declared === c.projected

const Node = relation("Node", { id: int8, label: int8 }, ["id"])
const Edge = relation("Edge", { fromId: int8, fromLabel: int8, toId: int8, toLabel: int8 }, [
	"fromId",
	"toId"
])

const fromEnd = contained(on(Edge, "fromId", "fromLabel"), on(Node, "id", "label"))
const toEnd = contained(on(Edge, "toId", "toLabel"), on(Node, "id", "label"))

const Ends = schema("EdgeEnds", [Node, Edge], [])

/** The views of an edge's ends, each its id and label. */
const FromEnd = derived(
	"FromEnd",
	query(Ends).rule((r) => {
		const { fromId, fromLabel, toId, toLabel } = v(Edge, "edge")
		return r
			.match(Edge, { fromId, fromLabel, toId, toLabel })
			.find({ id: fromId, label: fromLabel })
	})
)
const ToEnd = derived(
	"ToEnd",
	query(Ends).rule((r) => {
		const { fromId, fromLabel, toId, toLabel } = v(Edge, "edge")
		return r.match(Edge, { fromId, fromLabel, toId, toLabel }).find({ id: toId, label: toLabel })
	})
)

/** The dependencies of the case's view, as the checked schema reads it (drawn.ts viewDependencies). */
export const edgeViewDependencies = (c: EdgeCase): ReadonlyArray<ContainedDependency> => {
	const ends =
		c.declared === "from"
			? [fromEnd]
			: c.declared === "to"
				? [toEnd]
				: c.declared === "from then to"
					? [fromEnd, toEnd]
					: [toEnd, fromEnd]
	const view = c.projected === "from" ? FromEnd : ToEnd
	const relation = checking(schema.extend([Ends], "EdgeEnds_1", [view], ends)).relation(
		view.name,
		SourceLoc("containment draws", [view.name])
	)
	return relation.kind === "derived" ? relation.analysis.read.determined : []
}

/** Whether the view's id determines its label. */
export const idDeterminesLabel = (deps: ReadonlyArray<ContainedDependency>): boolean =>
	Arr.some(deps, (d) => Arr.join(d.by, ",") === "id" && d.fields.includes(statedFieldName("label")))
