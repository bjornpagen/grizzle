/**
 * A load's replay of a refused document enters its login's role as the login's session does (load/served.ts
 * ServedLoadCall `role`), which the installation's owner may only where the installation adopts that role to it
 * (sql/ast.ts AdoptRole). So the load's compile proves it (load/compile.ts adoptedRole): over every installation of one
 * login whose statements adopt its role, another role, or none, the compile reads the login's role where its role is
 * adopted, and is an internal compiler error naming the role, "no adoptRole", wherever it is not.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { LoginName } from "#compiler/core/ids.ts"
import { adoptedRole } from "#compiler/load/compile.ts"
import type { SqlStatement } from "#compiler/sql/ast.ts"
import { throwsDefect } from "#test/support/assert.ts"

type Situation = "its role adopted" | "another role adopted" | "no role adopted"

const login = LoginName("shelf")
const role = "shelf_login"
const logins = [{ name: login, role }] as const

/** The installation's statements of each situation: the login's role adopted, another's alone, or none. */
const statementsOf: { readonly [S in Situation]: ReadonlyArray<SqlStatement> } = {
	"its role adopted": [
		{ kind: "adoptRole", role: "another_login" },
		{ kind: "adoptRole", role }
	],
	"another role adopted": [{ kind: "adoptRole", role: "another_login" }],
	"no role adopted": []
}

const situations = [
	"its role adopted",
	"another role adopted",
	"no role adopted"
] as const satisfies ReadonlyArray<Reached<Situation>>

export const aLoadEntersItsLoginsRoleOnlyWhereTheInstallationAdoptsIt = property.exhaust(
	finite((source) => source.draw(element(situations))),
	{
		needs: {},
		situations,
		check: (_, c: Case<Situation>) => (situation) =>
			Effect.sync(() => {
				c.note(situation)
				const statements = statementsOf[situation]
				if (situation === "its role adopted") {
					assert.equal(adoptedRole(statements, logins, login), role)
					return
				}
				const [met] = throwsDefect(
					() => adoptedRole(statements, logins, login),
					`a login whose role the installation does not adopt, ${situation}`
				)
				assert.equal(met.what, `the load's owner is no member of login ${role}: no adoptRole`)
			}),
		oracle: {
			kind: "specification",
			name: "BULK-B's replay conditions: the owner enters the login's role only where the installation adopts it"
		},
		box: "one login, its role adopted beside another's, another's alone, or none",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/load/compile.ts",
				original: 'statements.some((s) => s.kind === "adoptRole" && s.role === role)',
				replacement: 'statements.some((s) => s.kind === "adoptRole")',
				why: "Any adopted role taken as the login's: a login whose own role the installation never adopts compiles, and its replay's SET ROLE fails at run time."
			},
			{
				file: "packages/engine/src/load/compile.ts",
				original: '		? role\n		: defect(`the load\'s owner is no member of login ${role}: no adoptRole`)',
				replacement: "		? role\n		: role",
				why: "The proof dropped: every login's role taken as adopted."
			}
		]
	}
)
