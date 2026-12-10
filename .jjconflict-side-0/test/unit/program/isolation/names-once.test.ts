/**
 * The names the extractor reads a role's statements back by are an installation's facts, stated once for every role
 * over it (program/isolation/member-facts.ts installedOf): its tables' relations, its columns' fields, its functions
 * that read no table and its relations' generations, each generated field lowered once; a role's own are its world's
 * alone (roleWorld, its views). Before, each role's change compile read them all again (extractNames per role in
 * program/workload/change.ts membersOf), every generated field lowered again for each role: 14.1 s of metis's suite
 * generate, its 90 roles.
 *
 * The box: a schema of one relation with a generated field, and a login of 1 to 8 roles, each inserting into it.
 *
 * Oracle: the counted statements of an installation's names (kernel/calls.ts callCounts of installedNames) over the
 * login's change compile: one, whatever the roles.
 *
 * A role's artifacts and the names its statements are read back by are its login's facts too (program/workload/change.ts
 * compilingLogin): every pass over the login's roles (program/isolation/borrows.ts regroupedChanges compiles twice where
 * a pass grouped a foreign key) reads one base per role, so its read-backs are lowered under one PhysicalNames
 * (write/readback/lower.ts `Lowered`). Before, each pass made each role's again: 24 names objects on metis's suite
 * generate where its read-backs met, 134 of 201 read-back lowerings a repeat. Oracle: over two passes, the counted
 * statements of roleArtifacts and extractNames, one each a role.
 */

import { assert, nonEmpty } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { silentPhases } from "#compiler/core/phase.ts"
import {
	borrowFacts,
	installationWrites,
	installedBorrows
} from "#compiler/program/isolation/borrows.ts"
import { loginChanges, noneKept } from "#compiler/program/workload/change.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Crypto } from "#compiler/public/compute.ts"
import { generated, int4, sha256 } from "#compiler/public/fields.ts"
import { param, query } from "#compiler/public/query.ts"
import { login, relation, role, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import { succeeded } from "#test/support/assert.ts"
import { changeLogin } from "#test/support/change-login.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import type { CountedFunction } from "#test/support/kernel/coverage.ts"

/** The functions that make a role's artifacts and the names its statements are read back by. */
const roleSites = Object.freeze({
	roleArtifacts: {
		file: "packages/engine/src/program/schema.ts",
		name: "roleArtifacts"
	} satisfies CountedFunction,
	extractNames: {
		file: "packages/engine/src/program/isolation/member-facts.ts",
		name: "extractNames"
	} satisfies CountedFunction
})

/** The one function that reads an installation's names off its artifacts. */
const nameSites = Object.freeze({
	installedNames: {
		file: "packages/engine/src/program/isolation/member-facts.ts",
		name: "installedNames"
	} satisfies CountedFunction
})

/** A text of any length, which a generated digest stands for. */
const Text = str.regex("^.*$", "su")

const Note = relation.generated("Note", { id: int4, p: Text }, ["id"], (row) => ({
	h: generated(sha256, Crypto.sha256(row.p))
}))

const Notes = schema("NamesOnce", [Note], [])

/** The login of `roles` roles, each inserting a Note from its parameters. */
const loginOf = (roles: number) => {
	const writers = nonEmpty(
		Array.from({ length: roles }, (_, at) =>
			role(
				Notes,
				`writer${String(at)}`,
				{ Note },
				{ writes: { Note: "insert" }, contexts: [], scope: {} }
			)
		),
		"the login's roles"
	)
	return changeLogin(
		login(Notes, "app", writers, {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: Arr.map(writers, (writer, at) =>
				workload(writer, {
					[`add${String(at)}`]: ChangeSet.empty(writer).insert(
						writer.relations.Note,
						query(writer).rule((r) => r.find({ id: param("id", int4), p: param("p", Text) }))
					)
				})
			)
		})
	)
}

/** A login's change compile states its installation's names once, whatever its roles. */
export const anInstallationsNamesAreStatedOnceForEveryRoleOverIt = property.exhaust(
	finite((source) => source.draw(element([1, 2, 4, 8]))),
	{
		box: "one relation with a generated field, a login of 1, 2, 4 or 8 roles each inserting into it",
		needs: { calls: callCounting },
		situations: [],
		check: () => (roles: number) =>
			Effect.gen(function* () {
				const changes = loginOf(roles)
				const installation = installedBorrows(
					borrowFacts(changes.artifacts),
					succeeded(installationWrites(changes.artifacts, [changes]), "the login's writes")
				)
				const [compiled, counted] = yield* callCounts(
					Effect.sync(() => loginChanges(changes, installation, silentPhases, noneKept)),
					nameSites
				)
				assert.equal(succeeded(compiled, "the login's compile").size, roles, "every role compiled")
				assert.equal(
					counted.installedNames,
					1,
					`a login of ${String(roles)} roles states its installation's names once`
				)
			}),
		oracle: { kind: "specification", name: "the counted statements of the installation's names" },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/member-facts.ts",
				original: "\tconst installed = installedOf(artifacts)\n",
				replacement: "\tconst installed = installedNames(artifacts)\n",
				why: "Each role states its installation's names again, as before: a login of k roles states them k times, each generated field lowered k times, and the property fails."
			}
		]
	}
)

/** Two passes over a login's roles read one base for each role: its artifacts and its names made once. */
export const aRolesBaseIsMadeOnceOverEveryPass = property.exhaust(
	finite((source) => source.draw(element([1, 2, 4]))),
	{
		box: "one relation with a generated field, a login of 1, 2 or 4 roles each inserting into it, compiled twice",
		needs: { calls: callCounting },
		situations: [],
		check: () => (roles: number) =>
			Effect.gen(function* () {
				const changes = loginOf(roles)
				const installation = installedBorrows(
					borrowFacts(changes.artifacts),
					succeeded(installationWrites(changes.artifacts, [changes]), "the login's writes")
				)
				const pass = () => loginChanges(changes, installation, silentPhases, noneKept)
				const [compiled, counted] = yield* callCounts(
					Effect.sync(() => [pass(), pass()] as const),
					roleSites
				)
				for (const each of compiled) {
					assert.equal(succeeded(each, "the login's compile").size, roles, "every role compiled")
				}
				assert.equal(
					counted.roleArtifacts,
					roles,
					"each role's artifacts made once over two passes"
				)
				assert.equal(counted.extractNames, roles, "each role's names made once over two passes")
			}),
		oracle: {
			kind: "specification",
			name: "the counted statements of a role's artifacts and names over two passes"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/workload/change.ts",
				original:
					"\t\tbase: (role) => bases.getOrInsertComputed(role, () => roleBase(role, login, views))\n",
				replacement: "\t\tbase: (role) => roleBase(role, login, new RoleViews(input.artifacts))\n",
				why: "Each pass makes each role's base and its view again, as before: two passes make each role's artifacts and names twice, and the property fails."
			}
		]
	}
)
