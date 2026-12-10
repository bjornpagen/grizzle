import { Brand, Result } from "effect"
import { type ParsedRouting, parseRouting } from "#adapter/connection/config.ts"
import type { SettingFault } from "#adapter/errors/failures.ts"
import type { StartupUser } from "#adapter/types/driver.ts"
import type { Routing } from "#adapter/types/layer.ts"

/** The one maker of a StartupUser (types/driver.ts): this module's alone. */
const startupUser = Brand.nominal<StartupUser>()

/** The startup packet's `user` of a session of `role` with no router between it and its server: the role itself. */
export const unroutedUser = (role: string): StartupUser => startupUser(role)

/**
 * The name `routing` sends `role` under in a startup packet (types/layer.ts Routing): the role itself, directly;
 * `<role>.<branch>` to a branch, which the router strips before the server reads it. The one rule of it: every session
 * grizzle opens names its role by it (wire/session.ts startupUserOf), and so does startupUserFor.
 */
export const routedUser = (routing: ParsedRouting, role: string): StartupUser => {
	switch (routing.kind) {
		case "direct":
			return unroutedUser(role)
		case "branch":
			return startupUser(`${role}.${routing.branch}`)
	}
}

/**
 * The startup packet's `user` a connection of `routing` names `role` by, for a session grizzle does not open (an
 * application's own pg.Client over the same network transport, such as an installation's owner's): `routing` parsed as
 * a transport's is (a branch id of lowercase ASCII letters and digits, nonempty), then named as every session of
 * grizzle's names it (routedUser). `role` is the role the server signs the session in as, which every comparison with
 * the server's names (current_user, session_user); the result is for the startup packet alone. A routing that is no
 * Routing is refused, naming the setting `startupUserFor.routing` (or the key of it) and the rule it breaks.
 */
export const startupUserFor = (
	routing: Routing,
	role: string
): Result.Result<string, SettingFault> =>
	Result.map(parseRouting(routing, ["startupUserFor"]), (parsed): string =>
		routedUser(parsed, role)
	)
