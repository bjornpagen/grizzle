import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { CompileError } from "#compiler/core/errors.ts"
import { type Fitted, identifierOf } from "#compiler/core/identity.ts"

/**
 * A login's or a role's stem, the PostgreSQL role its identity spells, which `grizzle generate` commits, computed once
 * as login(...) or role(...) builds the value (schema/stem.ts): an installation installs it under its role prefix
 * (roleNameOf). Its refusal, a declared name the naming door refuses or a role past PostgreSQL's 63 bytes, is kept as
 * the stem, for roleNameOf to throw and generate to report.
 */
export type WorldStem = Result.Result<string, CompileError>

/** A role's identity, its theory role (schema/stem.ts theoryRole), or its refusal, as role(...) computed it once. */
export type RoleIdentity = Result.Result<Fitted<"role">, CompileError>

/**
 * Each login's and role's stem, and each role's identity, by the value its builder made (schema/world.ts), each
 * computed once: the builders' own bookkeeping, which roleNameOf and roleSchemaNameOf read and no type of the value
 * states, so a caller reads a role's PostgreSQL role through roleNameOf alone. A WeakMap holds nothing alive and is
 * never enumerated, so it is no cache.
 */
const stems = new WeakMap<object, WorldStem>()
const roles = new WeakMap<object, RoleIdentity>()

/** Records the stem of `value`, a login its builder has just made, from its identity (schema/stem.ts loginStem). */
export const recordLogin = (
	value: object,
	identity: Result.Result<Fitted<"login">, CompileError>
): void => {
	stems.set(value, Result.map(identity, identifierOf))
}

/** Records the identity of `value`, a role its builder has just made, and its stem, the identity's identifier. */
export const recordRole = (value: object, identity: RoleIdentity): void => {
	roles.set(value, identity)
	stems.set(value, Result.map(identity, identifierOf))
}

/** The stem of a login or a role, as its builder recorded it. */
export const worldStemOf = (value: object): WorldStem =>
	defined(
		stems.get(value),
		"a login or a role login(...) or role(...) built, which recorded its stem"
	)

/** The identity of a role, as role(...) recorded it. */
export const roleIdentityOf = (value: object): RoleIdentity =>
	defined(roles.get(value), "a role role(...) built, which recorded its identity")
