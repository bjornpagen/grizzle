/**
 * A read of a roster's constants is a constant read wherever it stands (physical/ddl/names.ts
 * InstallNames `constants`, which program/isolation/member-facts.ts installedNames reads): a roster's names constant and its live-codes constant are IMMUTABLE functions of no argument
 * that read no table (physical/ddl/constants.ts addRosters), so a read of either holds no row a borrow holds, directly,
 * through a role's view or through a query entry. At grizzle a5b86abd the isolation certifier read only a closed
 * relation's constants so, and a roster's as functions that may read any table, so a write whose rule matched a
 * query entry with a closed-id field, whose view decodes the id by its roster's names constant, faulted `facts`:
 * metis's reviewer_app (52fa4e28), judgeTask statement 1, `?function:"qti"."__policy_version_names_dbpfs7ynbr"`,
 * through Reviewer.relations.ReviewedCompile, where matching Compiled itself passed.
 *
 * The box: Grant (clerk, power), Compiled (package, policy closed id) and Judgment, the reviewer's query entry over
 * Compiled gated on the session's power or not, and one ChangeSet inserting Judgment through a rule matching the entry
 * or Compiled, compiled as generate compiles it.
 *
 * Oracle: the specification: no fault the borrow rules give the member names an object they read no fact of, and none
 * is `facts`.
 *
 * Features: the entry matched or Compiled, and the power's gate.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { compiledMembers, factlessFaults } from "#test/support/change-login.ts"
import {
	type Drawn,
	drawnGen,
	reviewLoginOf
} from "#test/unit/program/isolation/closed-constant-reads.fixtures.ts"

/** What a case reaches: Compiled matched, alone or with a closed relation, the query entry matched, and the entry gated
 * on the session's power. */
type Feature = "the relation itself" | "a closed relation" | "the query entry" | "a gated entry"

/** What each case reaches. */
const reached: { readonly [D in Drawn]: Feature } = {
	relation: "the relation itself",
	closed: "a closed relation",
	entry: "the query entry",
	gated: "a gated entry"
}

/** A write whose rule matches a query entry with a closed-id field reads the roster's names constant as a constant. */
export const aWriteThroughAQueryEntryWithAClosedIdFieldReadsItsRostersNamesConstantAsAConstant =
	property.exhaust(finite(drawnGen), {
		box: "Judgment inserted by a rule matching Compiled (policy a closed id), alone or with the closed relation Weight, or the reviewer's entry over it, gated on the session's power or not",
		needs: {},
		situations: [
			"the relation itself",
			"a closed relation",
			"the query entry",
			"a gated entry"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (drawn: Drawn) =>
			Effect.sync(() => {
				c.note(reached[drawn])
				assert.deepEqual(
					factlessFaults(compiledMembers(reviewLoginOf(drawn))),
					[],
					`${reached[drawn]}: no fault names an object the borrow rules read no fact of`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a write's every object named by a relation, a roster's constant among the functions that read none"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/names.ts",
				original: "\t\t\t\tObject.values(c).map((id) => ({ schema, name: identifierOf(id) }))",
				replacement:
					"\t\t\t\tObject.values(c).slice(0, 0).map((id) => ({ schema, name: identifierOf(id) }))",
				why: "A roster's constants read as functions that may read any table, as at a5b86abd: a write matching the entry faults `facts` at the policy roster's names constant, which the entry's view decodes the closed id by; the property fails."
			},
			{
				file: "packages/engine/src/physical/ddl/names.ts",
				original: "\t\t\t...[...input.closed.values()].flatMap((c) => c.functions),",
				replacement: "\t\t\t...[...input.closed.values()].flatMap((c) => c.functions.slice(0, 0)),",
				why: "A closed relation's constants read as functions that may read any table: a write whose rule matches Weight faults `facts` at its cells' constant; the property fails."
			}
		]
	})
