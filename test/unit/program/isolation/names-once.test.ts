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
 */

import { assert, nonEmpty } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { silentPhases } from "#compiler/core/phase.ts"
import { installationWrites, installedBorrows } from "#compiler/program/isolation/borrows.ts"
import { loginChanges, noneKept } from "#compiler/program/workload/change.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Crypto } from "#compiler/public/compute.ts"
import { generated, int4, sha256 } from "#compiler/public/fields.ts"
import { query } from "#compiler/public/query.ts"
import { login, relation, role, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import { succeeded } from "#test/support/assert.ts"
import { changeLogin } from "#test/support/change-login.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import type { CountedFunction } from "#test/support/kernel/coverage.ts"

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
			role(Notes, `writer${String(at)}`, { Note }, { insert: ["Note"] })
		),
		"the login's roles"
	)
	return changeLogin(
		login(Notes, "app", writers, {
			workload: Arr.map(writers, (writer, at) =>
				workload(writer, {
					[`add${String(at)}`]: ChangeSet.empty(writer).insert(
						writer.relations.Note,
						query(writer).rule((r) => r.find({ id: r.param("id", int4), p: r.param("p", Text) }))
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
		needs: {},
		situations: [],
		check: () => (roles: number) =>
			Effect.gen(function* () {
				const changes = loginOf(roles)
				const installation = installedBorrows(
					changes.artifacts,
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
