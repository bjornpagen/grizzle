/**
 * The dependencies a schema's declared containments give, and those a view inherits through them (analysis/derived/drawn.ts
 * declaredDependencies, viewDependencies), hold exactly where the containment reads every fact of its side and every
 * containment a draw rides on carries it.
 *
 * - A containment of A(k, v, i) in B(k, v, j), keyed by k, gives A the dependency of v on k exactly where its left side
 *   reads i as itself: pred(i) is defined only where i is above zero, so the facts at i = 0 are none of the
 *   containment's, and two of them may agree on k and differ in v. A pred term on the right side reads B's rows still.
 * - A view of an edge's end, its id and label, keyed by its id where that end is contained in a node keyed by its id,
 *   inherits the dependency of the label on the id exactly where the end it projects is declared contained, whatever
 *   other containment of the edge into the node the schema declares, and in whichever order: each containment carries
 *   a draw of its own, two facts of two rows of one node.
 *
 * The boxes, exhausted: each term kind on each side; each set of declared ends, in each order, with each end projected.
 *
 * Oracle: specification, the rules above.
 *
 * Features: a left term a field or pred; an end declared or not.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import {
	edgeCaseGen,
	edgeViewDependencies,
	idDeterminesLabel,
	predCaseGen,
	predDetermines,
	projectsDeclaredEnd
} from "#test/unit/analysis/derived/containment-draws.fixtures.ts"

type PredFeature = "left field" | "left pred"

/** A containment gives its target key's dependency exactly where its left side reads its every fact, no pred term on it. */
export const aContainmentGivesItsKeysDependencyExactlyWhereItsLeftSideReadsEveryFact =
	property.exhaust(finite(predCaseGen), {
		needs: {},
		situations: ["left field", "left pred"] satisfies ReadonlyArray<PredFeature>,
		check: (_, k: Case<PredFeature>) => (c) =>
			Effect.sync(() => {
				k.note(c.left === "pred" ? "left pred" : "left field")
				assert.equal(
					predDetermines(c),
					c.left === "field",
					`${Formatter.format(c)}: A's k determines its v`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the containment gives k -> v exactly where its left side holds no pred term"
		},
		box: "a containment of A(k, v, i) in B(k, v, j), each third term a field or pred of it",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/derived/drawn.ts",
				original: '\t\t\ts.pairs.some((p) => p.left.kind === "pred")\n',
				replacement: "\t\t\tfalse\n",
				why: "A containment whose left side reads pred(i) is taken as one over every row of A: A's v is said to depend on k where the rows at i = 0, which the containment never constrains, may differ in v at one k."
			}
		]
	})

type EdgeFeature = "end declared" | "end undeclared"

/** A view of an edge's end inherits its node key's dependency exactly where that end is declared contained in the node. */
export const aViewOfAnEdgesEndInheritsItsNodesKeyExactlyWhereThatEndIsContainedInIt =
	property.exhaust(finite(edgeCaseGen), {
		needs: {},
		situations: ["end declared", "end undeclared"] satisfies ReadonlyArray<EdgeFeature>,
		check: (_, k: Case<EdgeFeature>) => (c) =>
			Effect.sync(() => {
				const declared = projectsDeclaredEnd(c)
				k.note(declared ? "end declared" : "end undeclared")
				assert.equal(
					idDeterminesLabel(edgeViewDependencies(c)),
					declared,
					`${Formatter.format(c)}: the view's id determines its label`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the view's id determines its label exactly where the end it projects is contained in the node"
		},
		box: "an edge whose ends, one, the other or both in either order, are declared contained in a node, with each end projected by a view",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/derived/drawn.ts",
				original: "\t\t\tconst key = drawKey(next)\n",
				replacement: "\t\t\tconst key = next.relation\n",
				why: "The draws are met by their target alone: the second containment of the edge into the node carries no draw, and a view of that end loses the dependency its node's key gives it."
			}
		]
	})
