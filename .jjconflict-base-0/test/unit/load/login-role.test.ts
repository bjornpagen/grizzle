/**
 * A load's apply is callable by its login's installed role, and its replay of a refused document runs as that role in
 * the login's own session (load/compile.ts loginRoleOf): over an installation of two logins, the load of either reads
 * that login's own role, never the other's, and a load of a login the installation does not install is an internal
 * compiler error.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { LoginName } from "#compiler/core/ids.ts"
import { loginRoleOf } from "#compiler/load/compile.ts"
import { throwsDefect } from "#test/support/assert.ts"

type Situation = "the first login" | "the second login" | "no such login"

const situations = ["the first login", "the second login", "no such login"] as const satisfies ReadonlyArray<
	Reached<Situation>
>

const logins = [
	{ name: LoginName("desk"), role: "desk_login" },
	{ name: LoginName("shelf"), role: "shelf_login" }
] as const

export const aLoadIsOfItsOwnLoginsInstalledRole = property.exhaust(
	finite((source) => source.draw(element(situations))),
	{
		needs: {},
		situations,
		check: (_, c: Case<Situation>) => (situation) =>
			Effect.sync(() => {
				c.note(situation)
				switch (situation) {
					case "the first login":
						assert.equal(loginRoleOf(logins, LoginName("desk")), "desk_login")
						return
					case "the second login":
						assert.equal(loginRoleOf(logins, LoginName("shelf")), "shelf_login")
						return
					case "no such login":
						throwsDefect(() => loginRoleOf(logins, LoginName("till")), situation)
						return
				}
			}),
		oracle: { kind: "specification", name: "a load's role is its own login's installed role (BULK-SET LANDING 2)" },
		box: "two installed logins, a load of either or of one not installed",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/load/compile.ts",
				original: "		logins.find((l) => l.name === login),",
				replacement: "		logins[0],",
				why: "Every load of the first login's role: the second login's apply is callable by, and replays as, a role not its own."
			}
		]
	}
)
