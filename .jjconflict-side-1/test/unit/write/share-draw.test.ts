/**
 * A write whose facts may be drawn in shares compiles to a draw (runtime/write/binding.ts ShareDraw, write/program/
 * decide.ts shareDrawOf) under which every fact a share sends finds each fact it references by an immediate foreign key
 * in its own share or an earlier one, PostgreSQL checking an immediate key at the end of each share's statements: never
 * an internal compiler error, whatever its immediate references, and never a unit drawn whole where an order keeps
 * every reference.
 *
 * - **Property:** over each shape, the write compiles, and its call drawn in shares of one byte, every group or unit a
 *   share of its own (adapter/apply/shares.ts drawShares), sends every fact once and every fact a fact references in
 *   its own share or an earlier one; where an order of its slots or groups keeps every reference, the call is several
 *   shares and no unit is drawn whole.
 * - **Oracle:** the specification: each fact's immediate references, read from the call's facts, against the shares
 *   sent at or before it.
 * - **Box, exhausted:** a label and its asks; a tree of nodes nested in their roots (test/unit/program/decode's Node,
 *   whose write the first draw refused as an internal compiler error at grizzle 38cc6bbc); two counted families, a
 *   citation of one referencing a verse of the other (qti-pie pantry's FragmentTemplateRef into FragmentTemplateName,
 *   refused alike), the referencing family's member sorting first, and again its owner sorting first; and two counted
 *   families of one owner, a member of one naming another group's member of the other. The last two sent a fact before
 *   the fact it references at grizzle 57673671 (Neon write-runtime.1 finding 1): every counted family's slots stood as
 *   one node whose groups were numbered in its slots' order, the facts of a slot joining the groups an earlier slot's
 *   facts opened, so the citing owner's groups, holding its tags, went before the bins' items they name, and a hall's
 *   group, holding its passes, before the next hall's seats they name.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { drawnShares, type Shape, shapes } from "#test/unit/write/share-draw.fixtures.ts"

/** Every drawable write's draw keeps its immediate references, and none is an internal compiler error. */
export const aWriteDrawnInSharesDrawsEveryReferencedFactNoLaterThanTheFactsReferencingIt =
	property.exhaust(
		finite((source) => source.draw(element<Shape>(shapes))),
		{
			needs: {},
			situations: shapes,
			check: (_, k: Case<Shape>) => (shape) =>
				Effect.sync(() => {
					k.note(shape)
					const drawn = drawnShares(shape)
					assert.deepEqual(drawn.unkept, [], `${shape}: ${Formatter.format(drawn.draw)}`)
					if (drawn.whole === "never") {
						assert.ok(
							drawn.shares > 1,
							`${shape}: the call is drawn in several shares, ${Formatter.format(drawn.draw)}`
						)
						assert.ok(
							drawn.draw.kind === "shared" &&
								Arr.every(drawn.draw.units, (unit) => unit.kind !== "whole"),
							`${shape}: no unit is drawn whole, ${Formatter.format(drawn.draw)}`
						)
					}
				}),
			box: "a label and its asks, a tree of nodes nested in their roots, two counted families one of whose members references the other's, either family's slots met first, and two counted families of one owner, a member of one naming another group's member of the other",
			oracle: {
				kind: "specification",
				name: "each fact's immediate references against the shares sent at or before it"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/write/program/decide.ts",
					original:
						"\t\t\tconst meets = linked.filter((l) => holders.some((h) => l.slots.has(h)))\n",
					replacement: "\t\t\tconst meets = linked\n",
					why: "Every counted family's slots are one node, as at 57673671: a tag's aisle and the item it names are one node's groups, so the reference is unkept within it and the unit is drawn whole where ordering the bins' node first keeps it."
				},
				{
					file: "packages/engine/src/write/program/decide.ts",
					original: "\treturn rest.length === 0 && !looped.has(node)\n",
					replacement: "\treturn rest.length === 0\n",
					why: "A node whose facts reference facts of its own it does not keep is drawn as its groups all the same, as the one counted node was at 57673671: a hall's group, holding its pass, is sent before the next hall's group, holding the seat the pass names."
				},
				{
					file: "packages/engine/src/write/program/decide.ts",
					original: "\t\t\t\t\tbefore.getOrInsertComputed(f, () => new Set()).add(t)\n",
					replacement: "",
					why: "No reference between nodes orders them: the nodes are drawn in the members' order, so an ask is sent before the label it names, a tag before the item."
				}
			]
		}
	)
