/**
 * The CTE policy's classes of copies (lower/optimize/cte-policy/index.ts copyClasses, rule 3d) key only the candidates
 * whose outline (ir/dag-digest.ts shareOutlines) another candidate shares: copies of one sub-query are one class, and a
 * candidate no other could equal is a class of one, its share key never worked out. Keying every candidate wrote the
 * template of every node and expression of the DAG (ir/dag-digest.ts DagTemplates) for each compile: on metis's suite
 * installation at grizzle 7235ddbb, 28 s of its judge's 190 s of CPU, where one candidate in nine shares its outline
 * with another.
 *
 * Oracle: a specification: every copy of the fold over Task is of the first copy's class, every other fold is its own
 * class's first, and the templates written are the copies' alone, as many beside one, two or four other folds as beside
 * none, and none for a single copy.
 *
 * Features: one copy; several copies; no other fold; other folds beside them.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { unnarrowed } from "#compiler/ir/narrowing.ts"
import { copyClassesOf } from "#compiler/lower/optimize/cte-policy/index.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import { type Box, boxGen, built } from "#test/unit/lower/copy-classes.fixtures.ts"

type Feature = "one copy" | "several copies" | "no other fold" | "other folds beside them"

/** What the property counts: the templates the classing writes, a node's or an expression's. */
const templateSites = {
	nodes: { file: "packages/engine/src/ir/dag-digest.ts", name: "nodeTemplateOf" },
	exprs: { file: "packages/engine/src/ir/dag-digest.ts", name: "exprTemplateOf" }
} as const

/** The classes of a case's DAG, and the templates working them out wrote. */
const classed = (box: Box) =>
	Effect.gen(function* () {
		const b = built(box)
		const [first, counts] = yield* callCounts(
			Effect.sync(() => copyClassesOf(b.dag, unnarrowed)),
			templateSites
		)
		return { built: b, first, templates: counts.nodes + counts.exprs }
	})

/**
 * Copies of one fold are one class, every other fold a class of its own, and the templates the classing writes are the
 * copies' alone: as many beside other folds as beside none, and none for one copy.
 */
export const copiesOfOneSubQueryAreOneClassAndTheClassingWritesTheTemplatesOfTheCopiesAlone =
	property.exhaust(finite(boxGen), {
		needs: { calls: callCounting },
		situations: [
			"one copy",
			"several copies",
			"no other fold",
			"other folds beside them"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (box) =>
			Effect.gen(function* () {
				c.note(box.copies === 1 ? "one copy" : "several copies")
				c.note(box.others === 0 ? "no other fold" : "other folds beside them")
				const at = yield* classed(box)
				const lead = defined(at.built.copies[0], "the first copy")
				for (const copy of at.built.copies) {
					assert.equal(at.first(copy), lead, `${copy.id} is of the first copy's class`)
				}
				for (const other of at.built.others) {
					assert.equal(at.first(other), other, `${other.id} is a class of its own`)
				}
				if (box.copies === 1) {
					assert.equal(at.templates, 0, "a single copy shares its outline with no candidate")
				}
				const alone = yield* classed({ copies: box.copies, others: 0 })
				assert.equal(
					at.templates,
					alone.templates,
					`${box.copies} copies beside ${box.others} other folds write ${at.templates} templates, beside none ${alone.templates}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the copies of the fold over Task, one class; every other fold, its own; the templates, the copies' alone"
		},
		box: "one to three copies of one fold over Task beside none, one or four folds over other relations",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
				original: '"a candidate\'s outline, counted") < 2',
				replacement: '"a candidate\'s outline, counted") < 1',
				why: "Every candidate is keyed, as before outlines: each other fold's block is written too, so the templates grow with the folds beside the copies, and one copy writes its own."
			},
			{
				file: "packages/engine/src/ir/dag-digest.ts",
				original: '\t\t\tnode.kind,\n\t\t\tnode.kind === "Base"',
				replacement: '\t\t\tnode.id,\n\t\t\tnode.kind === "Base"',
				why: "An outline names its node, so no two copies share one: none is keyed, and each copy is a class of its own."
			}
		]
	})
