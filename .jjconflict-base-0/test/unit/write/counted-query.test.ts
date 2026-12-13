/**
 * A counted family's member is inserted by a query (grizzle-findings row 74, qti-pie Timeback's numbered change): a key's
 * next change numbered from its stored one inside the statement, its tag set `Tags` and each `Tag` keyed by that
 * number, which no host knows before the write. The compile admits it, and one family statement inserts the owner and
 * its members (write/frontend/compile.ts strataScanned): the family's scan draws its members from the query's rows, and
 * the owner, whether a query or the call's array states it, closed or mutable, is inserted there with its count drawn
 * from them, so count and members agree by construction. Before, the compile refused the member's insert
 * (UnsupportedOperation, "grizzle draws its family's values from its rows on the host").
 *
 * Oracle: specification, docs/reads-and-writes.md ("Writes": a counted family's member may be inserted by a query, its
 * owner the stratum inserts inserted by the same statement). test/pg/write/fresh-groups runs such writes on the cluster.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Order } from "effect"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile, writeOver } from "#test/support/compile.ts"
import { numberedOf, ownerGen } from "#test/support/families/numbered.ts"
import { checking } from "#test/support/policy.ts"
import { descOf } from "#test/support/unit/write/changeset/fixtures.ts"

/** A counted member inserted by a query compiles, one family statement inserting it beside its owner. */
export const aCountedMemberInsertedByAQueryCompilesOneFamilyStatementInsertingItBesideItsOwner =
	property.exhaust(finite(ownerGen), {
		box: "the tag set's owner written by a query or an array, closed or mutable",
		needs: {},
		situations: [],
		check: () => (owner) =>
			Effect.sync(() => {
				const numbered = numberedOf(owner, "Numbered")
				const artifacts = succeeded(testArtifacts(numbered.schema, testCompile), "the artifacts")
				const written = succeeded(
					compileWrite(
						checking(numbered.schema),
						descOf(numbered.changeSet()),
						writeOver(artifacts)
					),
					"the numbered change compiles"
				)
				/** The relations each statement inserts, a family statement's by its parts. */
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
				assert.deepEqual(
					inserting,
					[["Tag", "Tags"]],
					"one family statement inserts the tag set and its tags"
				)
			}),
		oracle: {
			kind: "specification",
			name: "a counted member inserted by a query, its owner inserted by its family statement"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original:
					'\t\t\t\t\t(managed(relation.name) || (op === "insert" && foldsOwner(s, relation.name))) &&',
				replacement: "\t\t\t\t\tmanaged(relation.name) &&",
				why: "The tag set is inserted by a statement of its own, at its starts, before its family statement appends its tags."
			},
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original: "\t\t\t\t\t...foldedKeys(member),",
				replacement: "",
				why: "The tag set and its tags are written by two family statements, the owner's insert reading no scan of its family."
			}
		]
	})
