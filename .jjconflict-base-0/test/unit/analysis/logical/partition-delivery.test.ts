/**
 * An attachment's child whose rules partition its parent at the parent's key delivers the bare child (logical/attach.ts
 * partitionCover): each rule a read of one source at the parent's values beside negations of sources there, at most one
 * child per parent by the union's separations, and at least one, some rule's read holding a row at every parent row (the
 * parent's own fact, or a containment from it) and each of its negations drawn by a rule that holds a row wherever the
 * negated source does. edullm's coding (ItemCode's code at the item, beside the item where ItemCode holds none) and
 * qti-pie's openness (ItemSessionOpen's row at the session, beside the session's control where it holds none, both
 * derived) are of this box's shapes.
 *
 * The box, exhausted (partition-delivery.fixtures.ts): a parent of P's keys, stored or derived, and a child of one rule,
 * two, or a chain of three, each a read of P, DP, C, S, DS, Q or V at the parent's k beside negations of S, DS, Q, V or W
 * there. Oracle: a reference model of the box, every parent row's child rows on every database of P, C, S, V and W over
 * {1, 2} with P's keys among C's: a bare child only where every parent row has exactly one, on every database; and
 * wherever it does, a bare child, but over sources the analysis reads as different rows that hold the same (owed).
 */

import { finite, element } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	cases,
	checkCase,
	type Partitioned,
	printed,
	type Situation,
	situations
} from "#test/unit/analysis/logical/partition-delivery.fixtures.ts"

/** A child whose rules partition its parent delivers the bare child, and no other does. */
export const aChildWhoseRulesPartitionItsParentAtItsKeyDeliversTheBareChildAndNoOtherDoes =
	property.exhaust(
		finite((s) => s.draw(element<Partitioned>(cases))),
		{
			needs: {},
			situations,
			show: printed,
			check: (_, k: Case<Situation>) => (c) =>
				Effect.sync(() => {
					for (const reached of checkCase(c)) {
						k.note(reached)
					}
				}),
			oracle: {
				kind: "second-implementation",
				name: "every parent row's child rows on every database of the box, a model of each rule's read and negations"
			},
			box: "a parent of P's keys, stored or derived; a child of one rule, two, or a chain of three, each a read of P, DP, C, S, DS, Q or V at k beside negations of S, DS, Q, V or W at k; databases of P, C, S, V and W over {1, 2}, P among C",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/logical/attach.ts",
					original:
						"\t\tconst next = read.filter((a) => !drawing.includes(a) && a.absent.every(drawn))\n",
					replacement: "\t\tconst next = read.filter((a) => !drawing.includes(a))\n",
					why: "An arm's negations need no rule drawing them: the parent's own row where S holds none, alone, is no bare child (a gap wherever S holds the parent's k)."
				},
				{
					file: "packages/engine/src/logical/attach.ts",
					original: "\t\tgrew = next.length > 0\n",
					replacement: "\t\tgrew = false\n",
					why: "Drawn negations read in one round: the chain's third rule negates V, drawn only once S is, so the chain is a bare child the analysis must find."
				},
				{
					file: "packages/engine/src/logical/attach.ts",
					original: "\treturn sameRows && atWithin(read.at, absence.at)\n",
					replacement: "\treturn true\n",
					why: "Any rule draws any negation: the chain whose third rule negates W too, which no rule draws, has a gap where W holds alone."
				},
				{
					file: "packages/engine/src/logical/attach.ts",
					original:
						"\t\t\t: source.fixed.length === 0 && storedRelationOf(p) === source.relation\n",
					replacement: "\t\t\t: source.fixed.length === 0 && storedRelationOf(p) !== undefined\n",
					why: "The parent's fact witnesses a read of any stored relation: S's row alone under P is no bare child."
				},
				{
					file: "packages/engine/src/logical/attach.ts",
					original: '\treflexive(read, parent) ? "queryLocal" : contained(read, parent, env)\n',
					replacement: '\treflexive(read, parent) ? "queryLocal" : undefined\n',
					why: "No containment witnesses a read: C's row under P, which P's containment into C proves, is a bare child the analysis must find."
				},
				{
					file: "packages/engine/src/logical/attach.ts",
					original: '\t\t\t? r.kind === "node" && r.node === a.node\n',
					replacement: "\t\t\t? false\n",
					why: "A query's negation drawn by no rule: Q's row beside the parent's own where Q holds none is a bare child the analysis must find."
				},
				{
					file: "packages/engine/src/logical/props.ts",
					original:
						"\t\t\t\tif (absence.at.every((e) => cs.includes(e.column)) && draws(drawer, absence)) {\n",
					replacement: "\t\t\t\tif (absence.at.every((e) => cs.includes(e.column))) {\n",
					why: "An absence separates its arm from any other, drawing its source or not (logical/absence.ts absencesOf): S's row beside the parent's own where V holds none, two children wherever S and P hold the parent's k, is a bare child."
				},
				{
					file: "packages/engine/src/logical/props.ts",
					original:
						"\t\t\t\tif (absence.at.every((e) => cs.includes(e.column)) && draws(drawer, absence)) {\n",
					replacement: "\t\t\t\tif (false) {\n",
					why: "No absence separates two arms: S's row beside the parent's own where S holds none, at most one by S's absence, is no bare child, which the analysis must find."
				}
			]
		}
	)
