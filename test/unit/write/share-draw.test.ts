/**
 * A write whose facts may be drawn in shares compiles to a draw (runtime/write/binding.ts ShareDraw, write/program/
 * decide.ts shareDrawOf) under which every fact a share sends finds each fact it references by an immediate foreign key
 * in its own share or an earlier one, PostgreSQL checking an immediate key at the end of each share's statements: never
 * an internal compiler error, whatever its immediate references.
 *
 * - **Property:** over each shape, the write compiles; a reference from one slot into another orders the referenced
 *   slot's unit first, neither drawn whole; a tree's nodes nested in their roots reference their parents within each
 *   fact, so their slot is drawn fact by fact, not whole; and of two counted families' grouped slots, the referenced
 *   family's slot is listed first in their one unit, which numbers its groups first, neither drawn whole.
 * - **Oracle:** the specification, each shape's draw.
 * - **Box, exhausted:** a label and its asks; a tree of nodes nested in their roots (test/unit/program/decode's Node,
 *   whose write the first draw refused as an internal compiler error at grizzle 38cc6bbc); two counted families, a
 *   citation of one referencing a verse of the other (qti-pie pantry's FragmentTemplateRef into FragmentTemplateName,
 *   refused alike), the referencing family's names sorting first.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option, String as Str } from "effect"
import { drawn, int8, natural } from "#compiler/public/fields.ts"
import { contained, counted, fin, on, relation, schema, tree } from "#compiler/public/schema.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile, writeOver } from "#test/support/compile.ts"
import { checking } from "#test/support/policy.ts"
import { descOf } from "#test/support/unit/write/changeset/fixtures.ts"

/** A label, every field of it its asks reference: an immediate containment, its name sorting after theirs. */
const Zone = relation("Zone", { doc: int8, label: int8 }, ["doc", "label"])
const Ask = relation("Ask", { ask: int8, doc: int8, label: int8 }, ["ask"])

/** A tree's node, its children nested in it, as test/unit/program/decode's Node. */
const Node = relation(
	"Node",
	{
		root: int8,
		start: drawn(natural),
		end: drawn(natural),
		parent: drawn(natural),
		at: drawn(natural),
		children: drawn(natural),
		name: int8
	},
	["root", "start"]
)

/** Two counted families, a citation of a desk's naming a verse of a shelf's by every field of it: an immediate
 * containment between two families' members, the citing family's names sorting first, as FragmentTemplateRef's before
 * FragmentTemplateName's. */
const Shelf = relation("Shelf", { shelf: int8, verses: drawn(natural) }, ["shelf"])
const Verse = relation("Verse", { shelf: int8, verse: int8 }, ["shelf", "verse"])
const Desk = relation("Desk", { desk: int8, cites: drawn(natural) }, ["desk"])
const Cite = relation("Cite", { desk: int8, shelf: int8, verse: int8 }, ["desk", "shelf", "verse"])

const Drawn = schema(
	"ShareDraw",
	[Zone, Ask, Node, Shelf, Verse, Desk, Cite],
	[
		contained(on(Ask, "doc", "label"), on(Zone, "doc", "label")),
		tree(on(Node, "parent", "at"), fin(Node, "children"), { root: ["root"] }),
		counted(on(Verse, "shelf"), fin(Shelf, "verses")),
		counted(on(Cite, "desk"), fin(Desk, "cites")),
		contained(on(Cite, "shelf", "verse"), on(Verse, "shelf", "verse"))
	]
)

const reality = writeOver(succeeded(testArtifacts(Drawn, testCompile), "the schema compiles"))

type Shape = "a label and its asks" | "a tree" | "two families"

const changeOf = (shape: Shape) => {
	switch (shape) {
		case "a label and its asks":
			return ChangeSet.empty(Drawn).insert(Ask, []).insert(Zone, [])
		case "a tree":
			return ChangeSet.empty(Drawn).insertAll({ Node: [] })
		case "two families":
			return ChangeSet.empty(Drawn).insertAll({ Cite: [], Desk: [], Shelf: [], Verse: [] })
	}
}

/** The place in `slots` of the slot that inserts `relation`. */
const placeOf = (slots: ReadonlyArray<string>, relation: string): Option.Option<number> =>
	Arr.findFirstIndex(slots, (slot) => Str.endsWith(`:${relation}`)(slot))

/** Whether `first` and `then` are both places, `first` the earlier. */
const earlier = (first: Option.Option<number>, then: Option.Option<number>): boolean =>
	Option.exists(first, (a) => Option.exists(then, (b) => a < b))

/** Every drawable write's draw keeps its immediate references, and none is an internal compiler error. */
export const aWriteDrawnInSharesDrawsEveryReferencedFactNoLaterThanTheFactsReferencingIt =
	property.exhaust(
		finite((source) =>
			source.draw(element<Shape>(["a label and its asks", "a tree", "two families"]))
		),
		{
			needs: {},
			situations: ["a label and its asks", "a tree", "two families"] satisfies ReadonlyArray<Shape>,
			check: (_, k: Case<Shape>) => (shape) =>
				Effect.sync(() => {
					k.note(shape)
					const program = succeeded(
						compileWrite(checking(Drawn), descOf(changeOf(shape)), reality),
						`${shape}: the write compiles`
					)
					const draw = program.binding.draw
					const units = Arr.map(draw, (unit) => unit.slots)
					const unitOf = (relation: string): Option.Option<number> =>
						Arr.findFirstIndex(units, (slots) => Option.isSome(placeOf(slots, relation)))
					assert.ok(
						Arr.every(draw, (unit) => !unit.whole),
						`${shape}: no unit is drawn whole, ${Formatter.format(draw)}`
					)
					switch (shape) {
						case "a label and its asks":
							assert.ok(
								earlier(unitOf("Zone"), unitOf("Ask")),
								`the labels are drawn before their asks, ${Formatter.format(draw)}`
							)
							return
						case "a tree":
							assert.ok(
								Option.isSome(unitOf("Node")),
								`the nodes are drawn, ${Formatter.format(draw)}`
							)
							return
						case "two families": {
							assert.ok(
								Option.exists(
									Option.flatMap(unitOf("Verse"), (at) => Arr.get(units, at)),
									(unit) => earlier(placeOf(unit, "Verse"), placeOf(unit, "Cite"))
								),
								`the verses' slot is listed before the citations' in the families' unit, ${Formatter.format(draw)}`
							)
						}
					}
				}),
			box: "a label and its asks, a tree of nodes nested in their roots, and two counted families one of whose members references the other's",
			oracle: { kind: "specification", name: "each shape's draw" },
			kept: [],
			kills: [
				{
					file: "packages/engine/src/write/program/decide.ts",
					original: "\t\t\t\t\tbefore.get(from)?.add(to)\n",
					replacement: "\t\t\t\t\tvoid to\n",
					why: "A reference between two slots orders nothing: the asks are drawn before their labels, in the members' canonical order."
				},
				{
					file: "packages/engine/src/write/program/decide.ts",
					original: "\t\t\t\t\tgroupedBefore.get(f.slot)?.add(t.slot)\n",
					replacement: "\t\t\t\t\tvoid t\n",
					why: "A reference between two families' grouped slots orders nothing: the citations' groups are numbered before the verses' they reference, as FragmentTemplateRef's before FragmentTemplateName's."
				},
				{
					file: "packages/engine/src/write/program/decide.ts",
					original: "\t\t\t\t\tif (!(nesting.has(from) && inFamily(r.from, r.to))) {\n",
					replacement: "\t\t\t\t\tif (true) {\n",
					why: "A tree's nodes referencing their parents within each nested fact are drawn whole, every node of the call in one share, where each fact keeps its own nodes' references."
				}
			]
		}
	)
