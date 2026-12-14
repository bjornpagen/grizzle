import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { CompileError } from "#compiler/core/errors.ts"
import { type Fitted, identifierOf, type InstallationKey } from "#compiler/core/identity.ts"

/**
 * A login's or a role's stem in one installation, the PostgreSQL role its identity spells under the client schema of
 * the level it is over, `<key>_<level>__<name>`, which `grizzle generate` commits: an installation installs it under its
 * role prefix (roleNameOf). Its refusal, a declared name the naming door refuses or a role past PostgreSQL's 63 bytes,
 * is kept as the stem, for roleNameOf to throw and generate to report.
 */
export type WorldStem = Result.Result<string, CompileError>

/** A role's identity in one installation, its theory role (schema/stem.ts theoryRole), or its refusal. */
export type RoleIdentity = Result.Result<Fitted<"role">, CompileError>

/**
 * A login's or a role's identity as its builder recorded it: a function of the installation's key, since the value is
 * built before any installation names it (core/identity.ts InstallationKey), its value for each key computed once.
 */
type Keyed<T> = (key: InstallationKey) => T

/** `of` read once for each key it is called with. */
const keyedOnce = <T>(of: Keyed<T>): Keyed<T> => {
	const read = new Map<InstallationKey, T>()
	return (key) => read.getOrInsertComputed(key, of)
}

/**
 * Each login's and role's identity, by the value its builder made (schema/world.ts), each computed once per key: the
 * builders' own bookkeeping, which roleNameOf and roleSchemaNameOf read and no type of the value states, so a caller
 * reads a role's PostgreSQL role through roleNameOf alone. A WeakMap holds nothing alive and is never enumerated, so it
 * is no cache.
 */
const stems = new WeakMap<object, Keyed<WorldStem>>()
const roles = new WeakMap<object, Keyed<RoleIdentity>>()

/** Records the identity of `value`, a login its builder has just made (schema/stem.ts loginStem). */
export const recordLogin = (
	value: object,
	identity: Keyed<Result.Result<Fitted<"login">, CompileError>>
): void => {
	stems.set(
		value,
		keyedOnce((key) => Result.map(identity(key), identifierOf))
	)
}

/** Records the identity of `value`, a role its builder has just made, and its stem, the identity's identifier. */
export const recordRole = (value: object, identity: Keyed<RoleIdentity>): void => {
	const once = keyedOnce(identity)
	roles.set(value, once)
	stems.set(value, (key) => Result.map(once(key), identifierOf))
}

/** The stem of a login or a role in the installation of key `key`, as its builder recorded it. */
export const worldStemOf = (value: object, key: InstallationKey): WorldStem =>
	defined(
		stems.get(value),
		"a login or a role login(...) or role(...) built, which recorded its stem"
	)(key)

/** The identity of a role in the installation of key `key`, as role(...) recorded it. */
export const roleIdentityOf = (value: object, key: InstallationKey): RoleIdentity =>
	defined(roles.get(value), "a role role(...) built, which recorded its identity")(key)
