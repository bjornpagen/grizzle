/**
 * A claims-scoped write whose described source states only facts the role's world holds compiles with no claims
 * precheck (write/frontend/compile.ts claimedRows, ir/derived.ts claimedColumn): provable checks emit nothing. Each
 * node of the source proves, one-sided, that every row holds the unit's key the world binds at a column: a group at
 * its key, its groups the input's rows there, and a Base over a live derived relation through its definition, read in
 * its place, beside a member read directly.
 *
 * - **Property:** a coach's insert of tallies, each source's child a member's, compiles to no claims check.
 * - **Oracle:** the specification: a fact every row of whose source the world holds at the owner's keys lies in the
 *   world, so a check of it refuses nothing.
 * - **Box, exhausted:** the source, a member, a group over a member, or a live derived relation over a member.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile, writeOver } from "#test/support/compile.ts"
import { descOf } from "#test/support/unit/write/changeset/fixtures.ts"
import {
	coach,
	OpenSession,
	type TallySource,
	tallySourceGen,
	tallying
} from "#test/unit/write/claimed-sources.fixtures.ts"

/** What the coach's writes compile against: its world. */
const world = Object.freeze(
	(() => {
		const artifacts = succeeded(testArtifacts(coach, testCompile))
		const role = artifacts.world
		if (role.kind !== "role") {
			return assert.fail("the coach's artifacts hold its world")
		}
		return { checked: role.checked, options: writeOver(artifacts) }
	})()
)

/** A claims-scoped write whose source's every fact lies in the world compiles with no claims precheck. */
export const aClaimsScopedWriteWhoseSourceTheWorldHoldsCompilesWithNoClaimsPrecheck =
	property.exhaust(finite(tallySourceGen), {
		needs: {},
		situations: ["a member", "a group over a member", "a live derived relation"],
		check: (_, c: Case<TallySource>) => (source: TallySource) =>
			Effect.sync(() => {
				assert.equal(
					world.checked.holding(OpenSession.name)?.kind,
					"live",
					"OpenSession is read through its definition"
				)
				const program = succeeded(
					compileWrite(world.checked, descOf(tallying(source)), world.options)
				)
				const claims = Arr.filter(
					program.plan.steps,
					(step) => step.kind === "check" && step.check.kind === "claimed"
				)
				assert.equal(claims.length, 0, `${source}: no claims precheck`)
				c.note(source)
			}),
		oracle: {
			kind: "specification",
			name: "a fact every row of whose source the world holds at the owner's keys lies in the world"
		},
		box: "a coach's insert of tallies from a member, a group over a member, or a live derived relation over a member",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/derived.ts",
				original:
					'\t\t\t\tnode.over.kind === "groups" &&\n\t\t\t\tnode.keys.includes(column) &&\n\t\t\t\tclaimedColumn(rows, unit, node.input, column)\n',
				replacement: "\t\t\t\tfalse\n",
				why: "A group over a member proves nothing of its keys: a coach's tally of each child's sessions is prechecked against the claims, a check that refuses nothing."
			},
			{
				file: "packages/engine/src/ir/derived.ts",
				original:
					'\t\t\t\t(node.relationKind === "derived" &&\n\t\t\t\t\t!tableServes(rows, node.relation) &&\n\t\t\t\t\tclaimedColumn(rows, unit, rows.definition(node.relation).dag.root, column))\n',
				replacement: "\t\t\t\tfalse\n",
				why: "A live derived relation's rows prove nothing: a tally of the sessions OpenSession copies is prechecked against the claims, a check that refuses nothing."
			},
			{
				file: "packages/engine/src/ir/derived.ts",
				original:
					"\t\t\t\t\t(r) => r.owner.unit === unit && r.on.some((p) => p.left.name === column)\n",
				replacement: "\t\t\t\t\t() => false\n",
				why: "A member's rows prove nothing at its unit's columns: every tally is prechecked against the claims, a check that refuses nothing."
			}
		]
	})
