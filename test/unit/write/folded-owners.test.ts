/**
 * A counted family's members inserted by a query beside an owner its stratum puts from an array, inserts nesting a
 * sequence, or nests under another insert compile, the owner written by the family statement that appends the members
 * (write/frontend/compile.ts strataScanned `folded`): a put's facts at no stored key are that statement's insert
 * (write/frontend/schedule.ts PutInsert), a nesting root's row is, and a nested owner's rows are drawn from its nested
 * rows there. Before, each was refused (UnsupportedOperation): a put, a nesting and a nested row were written by
 * statements of their own, before the family statement drew the members from the query's rows.
 *
 * Oracle: specification, docs/reads-and-writes.md ("Writes": a counted family's member may be inserted by a query, its
 * owner the stratum writes written by the same statement). test/pg/write/folded-owners runs each on the cluster.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Order } from "effect"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile, writeOver } from "#test/support/compile.ts"
import { foldedOf, foldedShapeGen } from "#test/support/families/folded.ts"
import { checking } from "#test/support/policy.ts"
import { descOf } from "#test/support/unit/write/changeset/fixtures.ts"

/** The owner each shape writes beside the members its query inserts, and those members. */
const insertedBy = {
	put: ["Tag", "TagSet"],
	nesting: ["Tag", "TagSet"],
	nested: ["Attr", "Node"]
} as const

/** An owner put, nesting a sequence or nested beside a query's appends to its counted family compiles, the family statement writing it. */
export const anOwnerPutNestingASequenceOrNestedBesideAQuerysAppendsToItsCountedFamilyCompilesTheFamilyStatementWritingIt =
	property.exhaust(finite(foldedShapeGen), {
		box: "a mutable owner put from an array, an owner inserted nesting its ordered family, a nested owner",
		needs: {},
		situations: [],
		check: () => (shape) =>
			Effect.sync(() => {
				const folded = foldedOf(shape, "Folded")
				const artifacts = succeeded(testArtifacts(folded.schema, testCompile), "the artifacts")
				const written = succeeded(
					compileWrite(checking(folded.schema), descOf(folded.changeSet()), writeOver(artifacts)),
					"the write compiles"
				)
				/** The relations each family statement inserts. */
				const inserting = Arr.flatMap(written.artifact.statements, ({ step }) =>
					step.kind === "familyWrite"
						? [
								Arr.dedupe(
									Arr.sort(
										Arr.flatMap(step.parts, (p) =>
											p.result.kind === "insert" ? [String(p.relation)] : []
										),
										Order.String
									)
								)
							]
						: []
				)
				assert.ok(
					Arr.some(inserting, (relations) =>
						Arr.every(insertedBy[shape], (name) => relations.includes(name))
					),
					`one family statement inserts ${Arr.join(insertedBy[shape], " and ")}: ${Formatter.format(inserting)}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a counted member inserted by a query, its owner the stratum writes written by its family statement"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original: "\t\t\t\t...putInserting.map((p) => p.relation)\n",
				replacement: "",
				why: "The put's facts at no stored key are inserted by its own statement, at their starts, before the family statement appends the tags: no family statement inserts the tag set."
			},
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original: "\t\t\t\t\t\t\t\t\tif (stamps !== undefined || foldsOwner(s, relation.name)) {\n",
				replacement: "\t\t\t\t\t\t\t\t\tif (stamps !== undefined) {\n",
				why: "The nesting root is inserted by a statement of its own, before the family statement appends its tags."
			}
		]
	})
